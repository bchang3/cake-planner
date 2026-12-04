"""
Frosting: cover the top of a plain (top-down) cake photo with frosting of a chosen
colour and texture, using photos of real frosted cakes.

1. Cake mask: GrabCut seeded with a centred rectangle (the cake fills the middle
   of a top-down photo), cleaned to the largest blob with holes filled, then grown
   a little so the frosting covers the sponge's edge.
2. Source: `cake_tops/<texture>/` holds photos of real frosted cakes (CC-licensed,
   see cake_tops/CREDITS.md); `tops.json` marks the ellipse of each frosted top.
   `seed` picks one.
3. Warp: a radial warp maps the source ellipse onto the plain cake's outline
   (any shape - each angle's radius is matched), so the real strokes, swirls,
   piping and lighting land on the cake at the right scale. An angled photo's
   elliptical top is stretched back to a circle by the same warp.
4. Recolour in Lab (colour transfer): the source's fine lightness detail is kept,
   its large tone differences are flattened so the result is the picked colour,
   and a/b are replaced by the picked colour plus a little of the source's own
   variation. Highlights are soft-clipped so pale colours keep their detail.
5. Composite with a drop shadow on the board/pan:
   - "alpha": feathered matte composite.
   - "mixed": mixed-gradient Poisson blending (CS445 proj 3) on a band along
     the cake edge, so the real cake edge stays crisp and the frosting rolls onto it.
"""

import json
from typing import Literal

import cv2
import numpy as np
from scipy import ndimage

from functools import lru_cache
from pathlib import Path

from imaging import resize_max, to_uint8
from poisson import mixed_blend

Texture = Literal["smooth", "buttercream", "swirl", "ruffle", "rustic"]
TEXTURES: tuple[Texture, ...] = ("smooth", "buttercream", "swirl", "ruffle", "rustic")
Blend = Literal["alpha", "mixed"]
BLENDS: tuple[Blend, ...] = ("alpha", "mixed")

WORK_MAX = 900
MASK_MAX = 320  # GrabCut runs at this size
TOPS_DIR = Path(__file__).parent / "cake_tops"


def hex_to_bgr(color: str):
    c = color.lstrip("#")
    if len(c) != 6:
        raise ValueError(f"bad colour {color!r}, expected #rrggbb")
    try:
        r, g, b = (int(c[i : i + 2], 16) for i in (0, 2, 4))
    except ValueError:
        raise ValueError(f"bad colour {color!r}, expected #rrggbb")
    return np.array([b, g, r], np.uint8)


def cake_mask(cake):
    """Bool mask of the cake top in a top-down photo."""
    H, W = cake.shape[:2]
    small = resize_max(cake, MASK_MAX)
    h, w = small.shape[:2]
    m = np.zeros((h, w), np.uint8)
    inset = 0.06
    rect = (int(w * inset), int(h * inset), int(w * (1 - 2 * inset)), int(h * (1 - 2 * inset)))
    bgd, fgd = np.zeros((1, 65), np.float64), np.zeros((1, 65), np.float64)
    cv2.grabCut(small, m, rect, bgd, fgd, 5, cv2.GC_INIT_WITH_RECT)
    fg = (m == cv2.GC_FGD) | (m == cv2.GC_PR_FGD)

    labels, n = ndimage.label(fg)
    if n == 0:
        raise ValueError("could not find the cake in the photo")
    sizes = ndimage.sum(fg, labels, range(1, n + 1))
    fg = labels == (np.argmax(sizes) + 1)
    fg = ndimage.binary_fill_holes(fg)
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))
    fg = cv2.morphologyEx(fg.astype(np.uint8), cv2.MORPH_OPEN, k)
    fg = cv2.morphologyEx(fg, cv2.MORPH_CLOSE, k)

    big = cv2.resize(fg.astype(np.float32), (W, H), interpolation=cv2.INTER_LINEAR)
    big = cv2.GaussianBlur(big, (0, 0), max(H, W) / 300)
    mask = big > 0.5
    if mask.sum() < 0.05 * H * W:
        raise ValueError("could not find the cake in the photo")
    return mask


@lru_cache
def tops(texture: Texture):
    """(BGR image, (cx, cy, rx, ry) in pixels) for every source top of a texture."""
    entries = [t for t in json.loads((TOPS_DIR / "tops.json").read_text()) if t["style"] == texture]
    if not entries:
        raise ValueError(f"no cake tops for texture {texture!r}")
    out = []
    for t in entries:
        img = cv2.imread(str(TOPS_DIR / t["file"]))
        h, w = img.shape[:2]
        e = t["ellipse"]
        out.append((img, (e["cx"] * w, e["cy"] * h, e["rx"] * w, e["ry"] * h)))
    return tuple(out)


def boundary_radius(region, center, n=720):
    """Distance from `center` (y, x) to the region's outline, sampled at `n` angles."""
    cnts, _ = cv2.findContours(region.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    pts = max(cnts, key=len)[:, 0, :].astype(np.float32)  # (x, y)
    dy, dx = pts[:, 1] - center[0], pts[:, 0] - center[1]
    bins = (((np.arctan2(dy, dx) + np.pi) / (2 * np.pi)) * n).astype(int) % n
    R = np.zeros(n)
    np.maximum.at(R, bins, np.hypot(dy, dx))
    idx = np.arange(n)
    return np.interp(idx, idx[R > 0], R[R > 0], period=n)


def warp_top(src, ellipse, region, scale=1.0):
    """
    Radially warp the source's frosted-top ellipse onto `region`: a pixel at angle t and
    fraction rho of the way to the region's outline samples the source at angle t, fraction
    rho / scale of the way to the ellipse. Returns the warped image and rho.
    """
    H, W = region.shape
    ys, xs = np.nonzero(region)
    c = (ys.mean(), xs.mean())
    R = boundary_radius(region, c)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    theta = np.arctan2(yy - c[0], xx - c[1])
    Rt = R[(((theta + np.pi) / (2 * np.pi)) * len(R)).astype(int) % len(R)]
    rho = np.hypot(yy - c[0], xx - c[1]) / np.maximum(Rt, 1)
    cx, cy, rx, ry = ellipse
    r = np.minimum(rho / scale, 1.0)  # zooming in (scale > 1) shows a central part, bigger
    mapx = (cx + r * rx * np.cos(theta)).astype(np.float32)
    mapy = (cy + r * ry * np.sin(theta)).astype(np.float32)
    return cv2.remap(src, mapx, mapy, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT), rho


def soft_clip(L, knee=84.0, top=99.0):
    """Compress lightness above `knee` so highlights roll off instead of blowing out."""
    over = np.maximum(L - knee, 0)
    return np.where(L > knee, knee + (top - knee) * np.tanh(over / (top - knee)), L)


def recolor(img, region, color, depth=1.0, flatten=0.35, tint=0.12):
    """
    Lab colour transfer: keep `img`'s fine lightness detail (x `depth`), keep only `flatten`
    of its large-scale tone changes, and move its colour to `color` (keeping `tint` of the
    source's own a/b variation).
    """
    lab = cv2.cvtColor(img.astype(np.float32) / 255, cv2.COLOR_BGR2LAB)
    radius = np.sqrt(region.sum() / np.pi)
    m = region.astype(np.float32)
    sigma = max(3.0, radius / 6)
    inside = (cv2.GaussianBlur(m, (0, 0), sigma) + 1e-6)
    L = lab[:, :, 0]
    broad = cv2.GaussianBlur(L * m, (0, 0), sigma) / inside
    med = [float(np.median(lab[:, :, i][region])) for i in range(3)]

    target = cv2.cvtColor(hex_to_bgr(color)[None, None].astype(np.float32) / 255, cv2.COLOR_BGR2LAB)[0, 0]
    out = np.empty_like(lab)
    Lf = min(float(target[0]), 93.0) + depth * (L - broad) + flatten * (broad - med[0])
    out[:, :, 0] = np.clip(soft_clip(Lf), 0, 100)
    out[:, :, 1] = target[1] + tint * (lab[:, :, 1] - med[1])
    out[:, :, 2] = target[2] + tint * (lab[:, :, 2] - med[2])
    return cv2.cvtColor(out, cv2.COLOR_LAB2BGR) * 255


def frosted_layer(cake, region, color, texture: Texture, depth, scale, seed):
    """Frosting image (BGR float 0..255): a real cake top warped onto the cake and recoloured."""
    bank = tops(texture)
    src, ellipse = bank[seed % len(bank)]
    warped, _ = warp_top(src, ellipse, region, scale)
    return recolor(warped, region, color, depth)


def drop_shadow(cake, region, strength=0.35):
    """Darken the board/pan just outside the frosting, offset away from the light."""
    radius = np.sqrt(region.sum() / np.pi)
    off = max(2, round(radius / 60))
    shifted = np.roll(region.astype(np.float32), (off, off), axis=(0, 1))
    sh = cv2.GaussianBlur(shifted, (0, 0), radius / 30) * (1 - region)
    return cake.astype(np.float32) * (1 - strength * sh)[:, :, None]


def apply_frosting(
    cake,
    color="#f6d5e0",
    texture: Texture = "buttercream",
    blend: Blend = "alpha",
    depth=1.0,
    scale=1.0,
    seed=0,
    mask=None,
):
    """
    :param cake: BGR uint8 top-down cake photo
    :param color: frosting colour "#rrggbb"
    :param depth: how strong the texture relief looks (0 = flat)
    :param scale: zoom into the source top (>1 = bigger strokes)
    :param seed: picks which real cake top is used
    :param mask: optional uint8/bool cake mask (any size, same aspect); auto-detected if None
    :return: BGR uint8 frosted cake at working resolution
    """
    if texture not in TEXTURES:
        raise ValueError(f"unknown texture {texture!r}")
    if blend not in BLENDS:
        raise ValueError(f"unknown blend {blend!r}")

    cake = resize_max(cake, WORK_MAX)
    H, W = cake.shape[:2]
    if mask is None:
        region = cake_mask(cake)
    else:
        region = cv2.resize(mask.astype(np.uint8), (W, H), interpolation=cv2.INTER_NEAREST) > 0
        if not region.any():
            raise ValueError("cake mask is empty")
    # grow slightly so the frosting covers the sponge edge GrabCut tends to leave out
    grow = max(1, round(np.sqrt(region.sum() / np.pi) / 80))
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * grow + 1, 2 * grow + 1))
    region = cv2.dilate(region.astype(np.uint8), k).astype(bool)

    frosting = frosted_layer(cake, region, color, texture, depth, scale, seed)
    shadowed = drop_shadow(cake, region)

    matte = cv2.GaussianBlur(region.astype(np.float32), (0, 0), 1.2)[:, :, None]
    out = shadowed * (1 - matte) + frosting * matte
    if blend == "mixed":
        # Poisson-solve only a band around the cake edge: inside the band the boundary is
        # the frosting (so its colour is kept), outside it's the photo; the stronger gradient
        # wins, so the real cake edge stays crisp and the frosting rolls onto it.
        r = max(3, round(max(H, W) / 120))
        k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
        reg8 = region.astype(np.uint8)
        band = (cv2.dilate(reg8, k) > 0) & ~(cv2.erode(reg8, k) > 0)
        ys, xs = np.nonzero(band)
        y0, y1 = max(0, ys.min() - 2), min(H, ys.max() + 3)
        x0, x1 = max(0, xs.min() - 2), min(W, xs.max() + 3)
        source = np.where(region[:, :, None], frosting, shadowed)
        out[y0:y1, x0:x1] = mixed_blend(source[y0:y1, x0:x1], band[y0:y1, x0:x1], out[y0:y1, x0:x1])
    return to_uint8(out)
