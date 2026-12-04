"""
Frosting: cover the top of a plain (top-down) cake photo with frosting of a chosen
colour and texture.

1. Cake mask: GrabCut seeded with a centred rectangle (the cake fills the middle
   of a top-down photo), cleaned to the largest blob with holes filled.
2. Texture: a procedural height map for the chosen texture (smooth, buttercream
   strokes, swirl, ruffle rings, rustic), turned into shading with a light from
   the top-left.
3. Colour: built in Lab. Lightness = frosting colour's L x the photo's
   low-frequency lighting x texture shading; a/b = frosting colour. So the
   frosting keeps the scene's lighting but loses the sponge/crumb detail.
4. Blend back onto the photo:
   - "alpha": feathered matte composite.
   - "mixed": mixed-gradient Poisson blending (CS445 proj 3), so the edge of the
     frosting picks up the real cake edge and colours match at the boundary.
"""

from typing import Literal

import cv2
import numpy as np
from scipy import ndimage

from imaging import resize_max, to_uint8
from poisson import mixed_blend

Texture = Literal["smooth", "buttercream", "swirl", "ruffle", "rustic"]
TEXTURES: tuple[Texture, ...] = ("smooth", "buttercream", "swirl", "ruffle", "rustic")
Blend = Literal["alpha", "mixed"]
BLENDS: tuple[Blend, ...] = ("alpha", "mixed")

WORK_MAX = 900
MASK_MAX = 320  # GrabCut runs at this size
LIGHT = np.array([-1.0, -1.0]) / np.sqrt(2)  # (y, x) direction light comes from: top-left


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


def texture_shading(height, depth):
    """Lambert-ish brightness multiplier from the height field's slope, light from the top-left."""
    gy, gx = np.gradient(cv2.GaussianBlur(height, (0, 0), 1.0))
    g = gy * LIGHT[0] + gx * LIGHT[1]
    g /= np.percentile(np.abs(g), 99) + 1e-6
    return np.clip(1 + 0.35 * depth * g - 0.06 * depth * height, 0.4, 1.6).astype(np.float32)


def frosted_layer(cake, mask, color, height, depth):
    """Frosting image (BGR float 0..255) everywhere, coloured and shaded."""
    lab_cake = cv2.cvtColor(cake.astype(np.float32) / 255, cv2.COLOR_BGR2LAB)
    L = lab_cake[:, :, 0]
    # low-frequency lighting of the photo, relative to the cake's mean
    sigma = max(cake.shape[:2]) / 15
    m = mask.astype(np.float32)
    lit = cv2.GaussianBlur(L * m, (0, 0), sigma) / (cv2.GaussianBlur(m, (0, 0), sigma) + 1e-6)
    lighting = np.clip(lit / (L[mask].mean() + 1e-6), 0.6, 1.3) ** 0.6

    target = cv2.cvtColor(hex_to_bgr(color)[None, None].astype(np.float32) / 255, cv2.COLOR_BGR2LAB)[0, 0]
    lab = np.empty_like(lab_cake)
    lab[:, :, 0] = np.clip(target[0] * lighting * texture_shading(height, depth), 0, 100)
    lab[:, :, 1] = target[1]
    lab[:, :, 2] = target[2]
    return cv2.cvtColor(lab, cv2.COLOR_LAB2BGR) * 255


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

    height = height_map(texture, region, scale, seed).astype(np.float32)
    frosting = frosted_layer(cake, region, color, height, depth)

    matte = cv2.GaussianBlur(region.astype(np.float32), (0, 0), 1.5)[:, :, None]
    out = cake.astype(np.float32) * (1 - matte) + frosting * matte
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
        source = np.where(region[:, :, None], frosting, cake.astype(np.float32))
        out[y0:y1, x0:x1] = mixed_blend(source[y0:y1, x0:x1], band[y0:y1, x0:x1], out[y0:y1, x0:x1])
    return to_uint8(out)
