"""
Frosting: cover the top of a plain (top-down) cake photo with frosting of a chosen
colour and texture.

1. Cake mask: GrabCut seeded with a centred rectangle (the cake fills the middle
   of a top-down photo), cleaned to the largest blob with holes filled, then grown
   a little so the frosting covers the sponge's edge.
2. Surface relief from real frosting photos: `textures/<texture>/` holds 256px
   swatches cropped from CC-licensed photos (see textures/CREDITS.md). One is
   picked (by `seed`) and quilted over the cake with texture transfer (CS445
   proj 2). For "swirl" and "ruffle" the transfer is guided by a procedural
   spiral / ring pattern, so real frosting patches get laid out along piped
   lines; the other textures are plain quilting (guidance ignored).
3. Colour and lighting in Lab: lightness = frosting colour's L x the photo's
   low-frequency lighting x relief (the swatch luminance) x pattern shading,
   plus a soft specular sheen; a/b = frosting colour. Highlights are soft-clipped
   so pale frostings keep their detail.
4. Edge: the frosting rolls off at the cake edge (darker, lit on the top-left
   rim) and casts a soft shadow onto the board/pan.
5. Blend back onto the photo:
   - "alpha": feathered matte composite.
   - "mixed": mixed-gradient Poisson blending (CS445 proj 3) on a band along
     the cake edge, so the real cake edge stays crisp and the frosting rolls onto it.
"""

from typing import Literal

import cv2
import numpy as np
from scipy import ndimage

from functools import lru_cache
from pathlib import Path

from imaging import bbox, resize_max, to_uint8
from poisson import mixed_blend
from quilting import texture_transfer

Texture = Literal["smooth", "buttercream", "swirl", "ruffle", "rustic"]
TEXTURES: tuple[Texture, ...] = ("smooth", "buttercream", "swirl", "ruffle", "rustic")
Blend = Literal["alpha", "mixed"]
BLENDS: tuple[Blend, ...] = ("alpha", "mixed")

WORK_MAX = 900
MASK_MAX = 320  # GrabCut runs at this size
LIGHT = np.array([-1.0, -1.0]) / np.sqrt(2)  # (y, x) direction light comes from: top-left
TEXTURE_DIR = Path(__file__).parent / "textures"

# per texture: weight of the procedural pattern shading, swatch relief strength,
# specular sheen, and texture-transfer alpha (1 = plain quilting, lower = follow the pattern)
STYLE = {
    "smooth": dict(pattern=0.0, relief=0.03, sheen=0.12, alpha=0.95),
    "buttercream": dict(pattern=0.0, relief=0.14, sheen=0.18, alpha=0.95),
    "swirl": dict(pattern=0.8, relief=0.10, sheen=0.22, alpha=0.4),
    "ruffle": dict(pattern=0.9, relief=0.10, sheen=0.18, alpha=0.4),
    "rustic": dict(pattern=0.0, relief=0.12, sheen=0.10, alpha=0.95),
}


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


def _noise(shape, sigma, rng):
    n = cv2.GaussianBlur(rng.standard_normal(shape).astype(np.float32), (0, 0), sigma)
    return n / (n.std() + 1e-6)


def height_map(texture: Texture, mask, scale=1.0, seed=0):
    """Height field in roughly [-1, 1] over the image; `scale` multiplies feature size."""
    H, W = mask.shape
    rng = np.random.default_rng(seed)
    ys, xs = np.nonzero(mask)
    cy, cx = ys.mean(), xs.mean()
    radius = np.sqrt(mask.sum() / np.pi)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    r = np.hypot(yy - cy, xx - cx) / radius  # 0 centre -> 1 edge
    theta = np.arctan2(yy - cy, xx - cx)
    s = scale * radius / 300  # feature size relative to the cake

    if texture == "smooth":
        return 0.06 * _noise((H, W), 25 * s, rng)

    if texture == "buttercream":
        # short spatula strokes: noise smeared along a slowly varying direction
        angle = _noise((H, W), 60 * s, rng) * 1.2
        out = np.zeros((H, W), np.float32)
        base = rng.standard_normal((H, W)).astype(np.float32)
        n_dirs = 6
        for i in range(n_dirs):
            a = np.pi * i / n_dirs
            L = max(3, int(30 * s)) | 1
            k = np.zeros((L, L), np.float32)
            c = L // 2
            cv2.line(k, (int(c - c * np.cos(a)), int(c - c * np.sin(a))),
                     (int(c + c * np.cos(a)), int(c + c * np.sin(a))), 1.0, 1)
            k /= k.sum()
            streak = cv2.GaussianBlur(cv2.filter2D(base, -1, k), (0, 0), 1.5 * s + 0.5)
            wgt = np.exp(4 * np.cos(2 * (angle - a)))
            out += wgt * streak
            if i == 0:
                total = wgt.copy()
            else:
                total += wgt
        out /= total
        out /= out.std() + 1e-6
        return np.clip(0.6 * out + 0.2 * _noise((H, W), 8 * s, rng), -2, 2) / 2

    if texture == "swirl":
        warp = 0.6 * _noise((H, W), 40 * s, rng)
        turns = 9 / scale
        return np.sin(2 * np.pi * turns * r + 2 * theta + warp)

    if texture == "ruffle":
        rings = 7 / scale
        wobble = 0.15 * np.sin(14 * theta) + 0.3 * _noise((H, W), 40 * s, rng)
        return np.sign(np.sin(2 * np.pi * rings * r + wobble)) * np.abs(np.sin(2 * np.pi * rings * r + wobble)) ** 0.5

    if texture == "rustic":
        out = sum(_noise((H, W), sg * s, rng) / (i + 1) for i, sg in enumerate((30, 12, 5)))
        return np.tanh(out / 1.5)

    raise ValueError(f"unknown texture {texture!r}")


@lru_cache
def swatches(texture: Texture):
    """Grayscale swatches (uint8) for a texture, sorted by filename."""
    files = sorted((TEXTURE_DIR / texture).glob("*.jpg"))
    if not files:
        raise ValueError(f"no swatches for texture {texture!r}")
    return tuple(cv2.imread(str(f), cv2.IMREAD_GRAYSCALE) for f in files)


def synth_relief(swatch, region, pattern, alpha, scale=1.0, seed=0, patch=36, overlap=10):
    """
    Quilt `swatch` over `region` (texture transfer, guided by `pattern` when alpha < 1).
    Synthesis runs at reduced resolution (features get bigger with `scale`) and is
    upsampled. Returns zero-mean, unit-std float32 relief (0 outside the region's bbox).
    """
    H, W = region.shape
    y0, y1, x0, x1 = bbox(region, 4, region.shape)
    radius = np.sqrt(region.sum() / np.pi)
    work = float(np.clip(0.3 * (radius / 350) / scale, 0.12, 1.0))
    h, w = max(patch + 1, round((y1 - y0) * work)), max(patch + 1, round((x1 - x0) * work))

    reg = cv2.resize(region[y0:y1, x0:x1].astype(np.uint8), (w, h), interpolation=cv2.INTER_NEAREST).astype(bool)
    pat = cv2.resize(pattern[y0:y1, x0:x1].astype(np.float32), (w, h), interpolation=cv2.INTER_AREA)
    m, sd = float(swatch.mean()), float(swatch.std()) + 1e-6
    guidance = np.clip(m + 1.5 * sd * pat / (np.abs(pat).max() + 1e-6), 0, 255)

    np.random.seed(seed)  # quilting picks among the best patches with np.random
    out = texture_transfer(swatch, patch, overlap, 10, guidance, alpha, region=reg).astype(np.float32)
    out = cv2.resize(out, (x1 - x0, y1 - y0), interpolation=cv2.INTER_CUBIC)
    out = cv2.GaussianBlur(out, (0, 0), 1.2)  # creamy, not grainy

    relief = np.zeros((H, W), np.float32)
    relief[y0:y1, x0:x1] = out
    vals = relief[region]
    relief = (relief - vals.mean()) / (vals.std() + 1e-6)
    relief[~region] = 0
    # keep the swatch's relief but drop its large-scale shading (that comes from the photo)
    relief = relief - cv2.GaussianBlur(relief, (0, 0), max(H, W) / 20)
    return 1.5 * np.tanh(relief / 1.5)  # tame specks so no single swatch feature dominates


def lambert(height, depth, floor=1e-6):
    """
    Brightness change from a height field's slope, light from the top-left.
    Slopes are normalized by their 99th percentile, but never by less than `floor`,
    so a nearly flat surface stays nearly flat instead of being stretched to full contrast.
    """
    gy, gx = np.gradient(cv2.GaussianBlur(height, (0, 0), 1.0))
    g = gy * LIGHT[0] + gx * LIGHT[1]
    g /= max(np.percentile(np.abs(g), 99), floor)
    return np.clip(0.35 * depth * g, -0.6, 0.6).astype(np.float32), g


def soft_clip(L, knee=84.0, top=99.0):
    """Compress lightness above `knee` so highlights roll off instead of blowing out."""
    over = np.maximum(L - knee, 0)
    return np.where(L > knee, knee + (top - knee) * np.tanh(over / (top - knee)), L)


def frosted_layer(cake, region, color, texture: Texture, depth, scale, seed):
    """Frosting image (BGR float 0..255), coloured, textured and lit."""
    st = STYLE[texture]
    lab_cake = cv2.cvtColor(cake.astype(np.float32) / 255, cv2.COLOR_BGR2LAB)
    L = lab_cake[:, :, 0]
    # low-frequency lighting of the photo, relative to the cake's mean
    sigma = max(cake.shape[:2]) / 15
    m = region.astype(np.float32)
    lit = cv2.GaussianBlur(L * m, (0, 0), sigma) / (cv2.GaussianBlur(m, (0, 0), sigma) + 1e-6)
    lighting = np.clip(lit / (L[region].mean() + 1e-6), 0.6, 1.3) ** 0.5

    pattern = height_map(texture, region, scale, seed).astype(np.float32)
    bank = swatches(texture)
    swatch = bank[seed % len(bank)]
    relief = synth_relief(swatch, region, pattern, st["alpha"], scale, seed)

    # pattern shading (piped structure) + relief detail (real frosting surface)
    pat_shade, _ = lambert(pattern, depth * st["pattern"])
    rel_shade = st["relief"] * depth * relief
    height = st["pattern"] * pattern + 0.25 * cv2.GaussianBlur(relief, (0, 0), 6)  # sheen follows broad shapes, not grain
    _, g = lambert(height, 1.0, floor=0.08)
    sheen = st["sheen"] * np.clip(g, 0, None) ** 3 * min(depth, 1.5)

    # frosting rolls off at the cake edge: darker, with a lit rim on the top-left
    radius = np.sqrt(region.sum() / np.pi)
    rim_w = max(4.0, radius / 25)
    d = cv2.distanceTransform(region.astype(np.uint8), cv2.DIST_L2, 5)
    roll = np.clip(d / rim_w, 0, 1)
    my, mx = np.gradient(cv2.GaussianBlur(m, (0, 0), rim_w / 2))
    facing = -(my * LIGHT[0] + mx * LIGHT[1]) * rim_w * 2  # >0 where the rim faces the light
    edge = (0.82 + 0.18 * np.sqrt(roll)) * (1 + 0.12 * np.clip(facing, -1, 1) * (1 - roll))

    target = cv2.cvtColor(hex_to_bgr(color)[None, None].astype(np.float32) / 255, cv2.COLOR_BGR2LAB)[0, 0]
    base = min(float(target[0]), 92.0)
    Lf = base * lighting * (1 + pat_shade + rel_shade) * edge + 100 * sheen
    lab = np.empty_like(lab_cake)
    lab[:, :, 0] = np.clip(soft_clip(Lf), 0, 100)
    # chroma follows the colour, a bit richer in shadow like real frosting
    rich = np.clip(1 - 0.8 * pat_shade, 0.8, 1.4)
    lab[:, :, 1] = target[1] * rich
    lab[:, :, 2] = target[2] * rich
    return cv2.cvtColor(lab, cv2.COLOR_LAB2BGR) * 255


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
    :param scale: texture feature size multiplier
    :param seed: picks the swatch and the quilting layout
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
