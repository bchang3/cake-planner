"""
Outline extraction from a reference image -> 1px centerlines.

Two modes:
- "edges" (photos): bilateral filter -> per-pixel strongest Lab-channel gradient ->
  Canny with thresholds from the gradient distribution.
- "lineart" (drawings / colouring pages): select the dark strokes directly and thin
  them to their centerline. Running Canny on line art finds *both* sides of every
  stroke, which would give two parallel grooves instead of one.
- "auto" picks lineart when the image is a light background with thin dark strokes.

Both close small gaps, drop short fragments and return single-pixel lines. The
groove width is applied later, at the cake's scale (see trace_blend.py).
"""

from typing import Literal

import cv2
import numpy as np
from skimage.morphology import skeletonize

from imaging import flatten_alpha, resize_max

OutlineMode = Literal["auto", "edges", "lineart"]
OUTLINE_MODES: tuple[OutlineMode, ...] = ("auto", "edges", "lineart")

MAX_DIM = 1024
DISPLAY_THICKNESS = 3  # returned outline is drawn this thick so it's visible when scaled down


def _remove_small(mask, min_size):
    """Drop 8-connected components with fewer than `min_size` pixels."""
    n, labels, stats, _ = cv2.connectedComponentsWithStats(mask, connectivity=8)
    keep = np.zeros(n, dtype=bool)
    keep[1:] = stats[1:, cv2.CC_STAT_AREA] >= min_size
    return np.where(keep[labels], 255, 0).astype(np.uint8)


def _close_gaps(mask):
    return cv2.morphologyEx(mask, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)))


def _thin(mask):
    return np.where(skeletonize(mask > 0), 255, 0).astype(np.uint8)


# ---------- edges (photos) ----------


def _color_gradients(img):
    """Per-pixel Sobel gradient from whichever Lab channel changes most (catches hue-only edges)."""
    lab = cv2.cvtColor(img, cv2.COLOR_BGR2LAB)
    dxs = np.stack([cv2.Sobel(lab[:, :, c], cv2.CV_16S, 1, 0) for c in range(3)])
    dys = np.stack([cv2.Sobel(lab[:, :, c], cv2.CV_16S, 0, 1) for c in range(3)])
    mag2 = dxs.astype(np.int32) ** 2 + dys.astype(np.int32) ** 2
    best = mag2.argmax(axis=0)[None]
    dx = np.take_along_axis(dxs, best, 0)[0]
    dy = np.take_along_axis(dys, best, 0)[0]
    mag = np.sqrt(np.take_along_axis(mag2, best, 0)[0].astype(np.float32))
    return dx, dy, mag


def _edge_lines(img, detail, smoothing):
    if smoothing > 0:
        d = 2 * int(smoothing) + 1
        img = cv2.bilateralFilter(img, d, sigmaColor=10 * smoothing + 20, sigmaSpace=smoothing + 2)

    dx, dy, mag = _color_gradients(img)

    # thresholds from the distribution of non-trivial gradient strengths, so a mostly
    # flat (e.g. white) background doesn't drag them to zero or 255
    strong = mag[mag > 0.05 * mag.max()] if mag.max() > 0 else mag.ravel()
    pct = 90 - 70 * float(np.clip(detail, 0, 1))  # detail 0 -> 90th pct, detail 1 -> 20th
    high = max(float(np.percentile(strong, pct)), 20.0)
    edges = cv2.Canny(dx, dy, 0.4 * high, high, L2gradient=True)
    return _close_gaps(edges)


# ---------- line art (drawings) ----------


def _dark_strokes(gray, detail):
    """Pixels dark enough to be ink. Higher detail admits lighter (e.g. grey) strokes."""
    threshold = 50 + 110 * float(np.clip(detail, 0, 1))  # detail 0.5 -> 105
    return np.where(gray < threshold, 255, 0).astype(np.uint8)


def _lineart_lines(img, detail, smoothing):
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    if smoothing > 0:
        gray = cv2.medianBlur(gray, 3)
    return _close_gaps(_dark_strokes(gray, detail))


def looks_like_lineart(img):
    """Light background with thin dark strokes (a drawing or colouring page)."""
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    if np.median(gray) < 170:
        return False
    strokes = _dark_strokes(gray, 0.5) > 0
    if not 0.002 < strokes.mean() < 0.25:
        return False
    # stroke width = 2 * distance-to-background along the stroke centerline
    dist = cv2.distanceTransform(strokes.astype(np.uint8), cv2.DIST_L2, 3)
    widths = 2 * dist[skeletonize(strokes)]
    return bool(len(widths)) and float(np.median(widths)) <= max(12.0, 0.015 * max(gray.shape))


# ---------- public ----------


def extract_outline(img, mode: OutlineMode = "auto", detail=0.5, smoothing=5, min_length=20):
    """
    :param img: BGR / BGRA / gray uint8 image
    :param mode: "auto", "edges" or "lineart"
    :param detail: 0..1, higher keeps weaker edges / lighter strokes
    :param smoothing: noise suppression; higher removes more texture
    :param min_length: line fragments with fewer pixels are removed
    :return: (uint8 1px centerline mask, resolved mode)
    """
    if mode not in OUTLINE_MODES:
        raise ValueError(f"unknown mode {mode!r}")
    img = resize_max(flatten_alpha(img), MAX_DIM)

    if mode == "auto":
        mode = "lineart" if looks_like_lineart(img) else "edges"

    lines = _lineart_lines(img, detail, smoothing) if mode == "lineart" else _edge_lines(img, detail, smoothing)
    return _remove_small(_thin(lines), min_length), mode


def outline_to_rgba(lines, pad=8, thickness=DISPLAY_THICKNESS):
    """Black lines on a transparent background, thickened for display and cropped to the lines."""
    if thickness > 1:
        lines = cv2.dilate(lines, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (thickness, thickness)))
    ys, xs = np.nonzero(lines)
    if len(ys):
        y0, y1 = max(0, ys.min() - pad), min(lines.shape[0], ys.max() + pad + 1)
        x0, x1 = max(0, xs.min() - pad), min(lines.shape[1], xs.max() + pad + 1)
        lines = lines[y0:y1, x0:x1]
    rgba = np.zeros(lines.shape + (4,), dtype=np.uint8)
    rgba[:, :, 3] = lines
    return rgba
