"""
Toothpick trace: score a placed outline into a cake photo as a shallow groove.

Two stages, each with a choice of method so they can be compared:

1. Groove source (what the trace looks like)
   - "transfer": texture transfer (CS445 proj 2). The cake's own surface is the
     texture sample and its luminance, darkened along the outline, is the
     guidance - so the groove is built from real frosting patches.
   - "shade": the cake itself, darkened/lit with a groove profile.
   Both get groove shading (light from the top-left) on top, applied to Lab
   lightness so the groove reads as shadowed cake rather than grey pencil.

The incoming outline mask is thinned to its centerline and re-widened to a fixed
toothpick width in cake pixels, so the groove width doesn't change when the
outline is scaled.

2. Blend (how it's put back onto the cake)
   - "alpha": soft matte composite.
   - "mixed": mixed-gradient Poisson blending (CS445 proj 3). The stronger of the
     groove / cake gradients wins per pixel, so the groove edges stay crisp while
     the frosting texture shows through and colours match at the boundary.

Methods exposed to the API:
   transfer        = transfer source + alpha blend
   mixed           = shade source    + mixed blend
   transfer+mixed  = transfer source + mixed blend   (default)
"""

from typing import Literal

import cv2
import numpy as np
from skimage.morphology import skeletonize

from imaging import bbox, center_crop, resize_max, to_uint8
from poisson import mixed_blend
from quilting import texture_transfer

Method = Literal["transfer", "mixed", "transfer+mixed"]
METHODS: tuple[Method, ...] = ("transfer", "mixed", "transfer+mixed")

WORK_MAX = 900  # cake photo is processed at most this size (cheap server)
SAMPLE_SIZE = 180  # texture sample window (working-res pixels); ssd_patch cost scales with this
MASK_THRESHOLD = 32  # low, so thin lines survive the canvas downscale's anti-aliasing
WARMTH = 0.6  # chroma boost in shadowed parts of the groove


def groove_lines(mask, shape, width):
    """Outline mask -> bool groove of `width` px at working resolution, along the mask's centerline."""
    H, W = shape[:2]
    interp = cv2.INTER_AREA if mask.shape[0] > H else cv2.INTER_LINEAR
    lines = cv2.resize(mask, (W, H), interpolation=interp) > MASK_THRESHOLD
    lines = skeletonize(lines).astype(np.uint8)
    if width > 1:
        lines = cv2.dilate(lines, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (width, width)))
    return lines.astype(bool)


def apply_shading(img, shade):
    """Scale Lab lightness by `shade`; darkened areas get a little more chroma (warm shadow)."""
    lab = cv2.cvtColor(np.clip(img, 0, 255).astype(np.float32) / 255, cv2.COLOR_BGR2LAB)
    lab[:, :, 0] = np.clip(lab[:, :, 0] * shade, 0, 100)
    lab[:, :, 1:] *= (1 + WARMTH * np.clip(1 - shade, -0.5, 1))[:, :, None]
    return cv2.cvtColor(lab, cv2.COLOR_LAB2BGR) * 255


def groove_shading(lines, depth):
    """
    Brightness multiplier for a V-shaped groove along `lines` (bool).
    Darker toward the centre line; inside a groove the wall facing the light
    (bottom-right wall, light from the top-left) is brighter, the other darker.
    """
    dist = cv2.distanceTransform(lines.astype(np.uint8), cv2.DIST_L2, 3)
    if not dist.max():
        return np.ones(lines.shape, np.float32)
    h = cv2.GaussianBlur(dist / dist.max(), (0, 0), 0.7)  # 0 at edge -> 1 at centre
    gy, gx = np.gradient(h)
    g = gx + gy
    g /= np.abs(g).max() + 1e-6
    return np.clip(1 - 0.25 * depth * h - 0.15 * depth * g, 0.3, 1.5).astype(np.float32)


def transfer_source(crop, region, shade, sample, patch_size, overlap, tol, alpha):
    """Texture-transfer groove: surface patches from `sample` matched to the shaded guidance."""
    if min(sample.shape[:2]) < 2 * patch_size:
        raise ValueError("outline area is too small for this patch size")

    lum = cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY).astype(np.float64)
    guidance = np.clip(lum * shade, 0, 255)
    synth = texture_transfer(sample, patch_size, min(overlap, patch_size - 1), tol, guidance, alpha, region=region)

    # outside the region keep the cake, so the source is valid around the mask boundary
    source = np.where(region[:, :, None], synth.astype(np.float32), crop.astype(np.float32))
    return apply_shading(source, shade)


def shade_source(crop, shade):
    """Groove made by shading the cake itself."""
    return apply_shading(crop.astype(np.float32), shade)


def alpha_blend(source, region, crop):
    matte = cv2.GaussianBlur(region.astype(np.float32), (0, 0), 0.8)[:, :, None]
    return crop.astype(np.float32) * (1 - matte) + source * matte


def trace_outline(
    cake,
    mask,
    method: Method = "transfer+mixed",
    patch_size=9,
    overlap=3,
    tol=5,
    alpha=0.3,
    depth=1.0,
    width=3,
):
    """
    :param cake: BGR uint8 cake photo
    :param mask: uint8 mask, any size with the cake's aspect ratio (255 = outline)
    :param width: toothpick groove width in working-resolution pixels
    :return: BGR uint8 traced cake (at working resolution)
    """
    if method not in METHODS:
        raise ValueError(f"unknown method {method!r}")

    cake = resize_max(cake, WORK_MAX)
    H, W = cake.shape[:2]
    lines = groove_lines(mask, cake.shape, width)
    if not lines.any():
        raise ValueError("outline is empty or outside the cake")

    # work slightly wider than the line so the disturbed frosting blends out
    region = cv2.dilate(lines.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool)

    y0, y1, x0, x1 = bbox(region, max(patch_size, 8), cake.shape)
    crop = cake[y0:y1, x0:x1]
    reg = region[y0:y1, x0:x1]
    shade = groove_shading(lines[y0:y1, x0:x1], depth)

    if method == "mixed":
        source = shade_source(crop, shade)
    else:
        # sample the surface at full working resolution, centred on the outline (so it's
        # on the cake, not the pan/board, and the texture keeps its real scale)
        sample = center_crop(cake, ((y0 + y1) // 2, (x0 + x1) // 2), SAMPLE_SIZE)
        source = transfer_source(crop, reg, shade, sample, patch_size, overlap, tol, alpha)

    if method == "transfer":
        blended = alpha_blend(source, reg, crop)
    else:
        blended = mixed_blend(source, reg, crop)

    out = cake.copy()
    out[y0:y1, x0:x1] = to_uint8(blended)
    return out
