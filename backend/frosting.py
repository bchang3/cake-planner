"""
Frosting: cover the top of a plain (top-down) cake photo with frosting of a chosen
colour and texture, using photos of real frosted cakes.

1. Cake mask: GrabCut seeded with a centred rectangle (the cake fills the middle
   of a top-down photo), cleaned to the largest blob with holes filled, then grown
   a little so the frosting covers the sponge's edge.
2. Source: `cake_tops/<texture>/` holds photos of real frosting (see
   cake_tops/CREDITS.md); `tops.json` marks the frosted area of each as an ellipse.
   `seed` picks one.
3. Fit to the cake, by source:
   - close-ups of piping (swirl rosettes, ruffle stars; `tiles` in tops.json) are
     shrunk to real size and repeated over the cake with image quilting (CS445
     proj 2), with patches about one rosette wide so rosettes stay whole.
   - a whole ruffle cake top (the ring of rosettes is the look): a radial warp maps
     the source ellipse onto the plain cake's outline (any shape - each angle's
     radius is matched). An angled photo's elliptical top is stretched back to a
     circle by the same warp.
   - buttercream: the most even square of the source (no mound, rim or tool in it)
     is found automatically and the cake is covered with image quilting from it,
     so no single feature of the photo is stretched over the whole cake.
4. Recolour in Lab (colour transfer): the source's fine lightness detail is kept,
   its large tone differences are flattened so the result is the picked colour,
   and a/b are replaced by the picked colour plus a little of the source's own
   variation. Highlights are soft-clipped so pale colours keep their detail.
5. Composite with a feathered matte and a drop shadow on the board/pan.
   (Mixed-gradient blending was tried for the edge but the plain cake's crust
   gradients win there and leave a halo, so it isn't offered.)
"""

import json
from typing import Literal

import cv2
import numpy as np
from scipy import ndimage

from functools import lru_cache
from pathlib import Path

from imaging import bbox, resize_max, to_uint8
from quilting import texture_transfer

Texture = Literal["buttercream", "swirl", "ruffle"]
TEXTURES: tuple[Texture, ...] = ("buttercream", "swirl", "ruffle")

WORK_MAX = 900
MASK_MAX = 320  # GrabCut runs at this size
TOPS_DIR = Path(__file__).parent / "cake_tops"
# textures whose look is the whole top's layout (a ring of rosettes): warped onto the cake
# as one piece. The rest are re-synthesized from an even swatch.
WARPED: frozenset[Texture] = frozenset({"ruffle"})
SWATCH_FRAC = 0.33  # swatch half-size, as a fraction of the source ellipse's radii
SWATCHES_ACROSS = 2.0  # the swatch is scaled to this fraction of the cake's width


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
    inset = 0.015  # the cake can nearly fill the frame; a bigger inset cuts it off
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
    """
    (BGR image, (cx, cy, rx, ry) in pixels, options) for every source top of a texture.
    options["tiles"] is set for close-up photos (a few piped stars, not a whole cake): how
    many copies of the photo's ellipse fit across the cake at real size. options["fit"] =
    "warp" warps that top whole even for a quilted texture (e.g. a glossy ganache sheen).
    options["swatch"] overrides SWATCH_FRAC for a source that is clean frosting edge to edge.
    """
    entries = [t for t in json.loads((TOPS_DIR / "tops.json").read_text()) if t["style"] == texture]
    if not entries:
        raise ValueError(f"no cake tops for texture {texture!r}")
    out = []
    for t in entries:
        img = cv2.imread(str(TOPS_DIR / t["file"]))
        h, w = img.shape[:2]
        e = t["ellipse"]
        opts = {"tiles": t.get("tiles"), "fit": t.get("fit"), "swatch": t.get("swatch", SWATCH_FRAC)}
        out.append((img, (e["cx"] * w, e["cy"] * h, e["rx"] * w, e["ry"] * h), opts))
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


def quilt_top(src, ellipse, tiles, region, scale=1.0, seed=0):
    """
    Close-up source: crop its ellipse's bounding square, shrink it so `tiles` of them span
    the cake (bigger with `scale`), and cover the cake with image quilting (CS445 proj 2,
    alpha=1 so only the overlap seams matter). Returns a full-size image.
    """
    H, W = region.shape
    cx, cy, rx, ry = ellipse
    crop = src[int(cy - ry) : int(cy + ry), int(cx - rx) : int(cx + rx)]
    y0, y1, x0, x1 = bbox(region, 4, region.shape)
    size = max(48, round(max(y1 - y0, x1 - x0) / tiles * scale))
    sample = cv2.resize(crop, (round(size * crop.shape[1] / crop.shape[0]), size), interpolation=cv2.INTER_AREA)
    patch = max(15, size // 3) | 1
    np.random.seed(seed)
    out = texture_transfer(sample, patch, patch // 4, 3, np.zeros((y1 - y0, x1 - x0)), 1.0, region=region[y0:y1, x0:x1])
    full = np.zeros((H, W, 3), np.uint8)
    full[y0:y1, x0:x1] = out
    return full


def find_swatch(src, ellipse, frac=SWATCH_FRAC, steps=11):
    """
    The most even square of frosting inside the source top's ellipse: the window (in the
    top's own frame, so a square on the cake) with the least large-scale tone change -
    no mound, bowl rim or whisk - and no blown-out highlights.
    """
    cx, cy, rx, ry = ellipse
    hx, hy = rx * frac, ry * frac
    L = cv2.cvtColor(src, cv2.COLOR_BGR2LAB)[:, :, 0].astype(np.float32)
    broad = cv2.GaussianBlur(L, (0, 0), max(2.0, hy / 3))
    best = None
    for u in np.linspace(-1, 1, steps):
        for v in np.linspace(-1, 1, steps):
            # keep the window's corners inside the ellipse
            if (abs(u) * (1 - frac) + frac) ** 2 + (abs(v) * (1 - frac) + frac) ** 2 > 1:
                continue
            x, y = cx + u * (rx - hx), cy + v * (ry - hy)
            ys, xs = slice(int(y - hy), int(y + hy)), slice(int(x - hx), int(x + hx))
            score = broad[ys, xs].std() + 200 * (L[ys, xs] > 250).mean()
            if best is None or score < best[0]:
                best = (score, ys, xs)
    return src[best[1], best[2]]


def synth_top(src, ellipse, region, scale=1.0, seed=0, frac=SWATCH_FRAC):
    """
    Even-textured frosting for the whole cake by image quilting (CS445 proj 2) from the
    source's most even swatch, so no single mound or streak of the source is stretched
    over the cake. Returns a full-size image.
    """
    H, W = region.shape
    swatch = find_swatch(src, ellipse, frac)
    y0, y1, x0, x1 = bbox(region, 4, region.shape)
    size = max(48, round(max(y1 - y0, x1 - x0) / SWATCHES_ACROSS * scale))
    # square: undoes the foreshortening of an angled photo
    sample = cv2.resize(swatch, (size, size), interpolation=cv2.INTER_AREA)
    patch = max(15, size // 5) | 1
    np.random.seed(seed)
    out = texture_transfer(sample, patch, patch // 4, 10, np.zeros((y1 - y0, x1 - x0)), 1.0, region=region[y0:y1, x0:x1])
    full = np.zeros((H, W, 3), np.uint8)
    full[y0:y1, x0:x1] = out
    return full


def frosted_layer(cake, region, color, texture: Texture, depth, scale, seed):
    """Frosting image (BGR float 0..255) from a real frosted-cake photo, recoloured."""
    bank = tops(texture)
    src, ellipse, opts = bank[seed % len(bank)]
    if opts["tiles"]:
        fitted = quilt_top(src, ellipse, opts["tiles"], region, scale, seed)
    elif texture in WARPED or opts["fit"] == "warp":
        fitted, _ = warp_top(src, ellipse, region, scale)
    else:
        fitted = synth_top(src, ellipse, region, scale, seed, opts["swatch"])
    return recolor(fitted, region, color, depth)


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
    return to_uint8(out)
