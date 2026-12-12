"""
Region fill: frost the areas inside a traced outline - the "fill it in with yellow
frosting" step after the toothpick outline.

1. Barrier: the placed outline mask is reduced to its centerline and widened to the
   toothpick groove (same as trace_blend), then dilated by `gap` px so small breaks
   in the extracted outline don't let a fill leak out.
2. Region: the 4-connected component of (cake top minus barrier) under each click,
   grown back by `gap` so it reaches the groove's edge. Clicking outside the design
   fills the rest of the cake top.
3. Frosting: the same pipeline as whole-cake frosting (frosting.py) - a real frosted
   cake top warped onto the *whole cake top* and Lab-recoloured to the picked colour -
   then kept only inside the region. Warping the source onto each region instead
   ("region" scale, kept for the evaluation) squeezes a whole cake's strokes into a
   duck's arm: the texture becomes several times finer and busier than the frosting
   around it. The warp samples only the inner EDGE_INSET of the source top, whose very
   edge is the source cake's rim (a dark ring where a fill meets the cake's edge).
4. Blend: feathered matte (a sharp colour edge is the point, so gradient-domain
   blending, which drags the fill's colour toward its surroundings, isn't used).
   Fills are applied in order; the groove itself is never painted, so a traced
   outline stays visible between regions.
"""

import json
import re
from dataclasses import dataclass
from typing import Literal

import cv2
import numpy as np

from frosting import TEXTURES, Texture, cake_mask, frosted_layer
from imaging import resize_max, to_uint8
from trace_blend import groove_lines

WORK_MAX = 900
EDGE_INSET = 0.85  # fraction of the source top's radius that is sampled
FEATHER = 1.0  # matte blur (px)

TextureScale = Literal["cake", "region"]


@dataclass
class Fill:
    x: float  # click, fraction of image width
    y: float  # click, fraction of image height
    color: str = "#fbe77a"
    texture: Texture = "buttercream"
    depth: float = 1.0
    seed: int = 0


def parse_fills(text):
    """JSON list of {x, y, color?, texture?, depth?, seed?} -> [Fill]."""
    try:
        items = json.loads(text)
    except json.JSONDecodeError as e:
        raise ValueError(f"fills is not valid JSON: {e}")
    if not isinstance(items, list) or not items:
        raise ValueError("fills must be a non-empty list")
    out = []
    for it in items:
        f = Fill(
            float(it["x"]),
            float(it["y"]),
            it.get("color", "#fbe77a"),
            it.get("texture", "buttercream"),
            float(it.get("depth", 1.0)),
            int(it.get("seed", 0)),
        )
        if not re.fullmatch(r"#[0-9a-fA-F]{6}", f.color):
            raise ValueError(f"bad colour {f.color!r}")
        if f.texture not in TEXTURES:
            raise ValueError(f"unknown texture {f.texture!r}")
        if not (0 <= f.x <= 1 and 0 <= f.y <= 1):
            raise ValueError("fill point is outside the photo")
        out.append(f)
    return out


def disc(r):
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))


def fill_regions(outline, cake_region, points, gap=4, width=3):
    """
    Bool region per click point (y, x), plus the groove mask.
    :param outline: uint8 outline mask, any size with the cake's aspect ratio
    :param cake_region: bool cake-top mask at working resolution
    """
    H, W = cake_region.shape
    groove = groove_lines(outline, (H, W), width) if outline is not None else np.zeros((H, W), bool)
    barrier = cv2.dilate(groove.astype(np.uint8), disc(gap)) > 0 if groove.any() else groove
    free = (cake_region & ~barrier).astype(np.uint8)
    n, labels = cv2.connectedComponents(free, connectivity=4)
    regions = []
    for y, x in points:
        lab = labels[y, x]
        if lab == 0:
            # clicked on a line: take the nearest free pixel within a few px
            ys, xs = np.nonzero(free[max(0, y - 3 * gap) : y + 3 * gap + 1, max(0, x - 3 * gap) : x + 3 * gap + 1])
            if not len(ys):
                raise ValueError("a fill point is on the outline or off the cake - click inside an area")
            k = np.argmin((ys + max(0, y - 3 * gap) - y) ** 2 + (xs + max(0, x - 3 * gap) - x) ** 2)
            lab = labels[ys[k] + max(0, y - 3 * gap), xs[k] + max(0, x - 3 * gap)]
        core = labels == lab
        region = (cv2.dilate(core.astype(np.uint8), disc(gap)) > 0) & cake_region & ~groove
        regions.append(region)
    return regions, groove


def apply_fills(
    cake, outline, fills, gap=4, width=3, mask=None, texture_scale: TextureScale = "cake", return_regions=False
):
    """
    :param cake: BGR uint8 cake photo (frosted or traced)
    :param outline: uint8 outline mask (alpha of the placed outline), same aspect as cake; None = no outline
    :param fills: [Fill]
    :param gap: px of outline break that still keeps a region closed
    :param width: groove width (px) - left unpainted so the trace shows
    :param mask: optional cake-top mask; auto-detected (GrabCut) if None
    :param texture_scale: "cake" = strokes at the cake's scale (used); "region" = source warped
        onto each region (ablation)
    :return: BGR uint8 filled cake at working resolution
    """
    cake = resize_max(cake, WORK_MAX)
    H, W = cake.shape[:2]
    if mask is None:
        cake_region = cake_mask(cake)
    else:
        cake_region = cv2.resize(mask.astype(np.uint8), (W, H), interpolation=cv2.INTER_NEAREST) > 0
    points = [(min(H - 1, int(f.y * H)), min(W - 1, int(f.x * W))) for f in fills]
    regions, _ = fill_regions(outline, cake_region, points, gap, width)

    out = cake.astype(np.float32)
    layers = {}  # fills with the same look share one cake-wide layer
    for f, region in zip(fills, regions):
        if texture_scale == "region":
            layer = frosted_layer(cake, region, f.color, f.texture, f.depth, 1 / EDGE_INSET, f.seed)
        else:
            key = (f.color, f.texture, f.depth, f.seed)
            if key not in layers:
                layers[key] = frosted_layer(cake, cake_region, f.color, f.texture, f.depth, 1 / EDGE_INSET, f.seed)
            layer = layers[key]
        matte = cv2.GaussianBlur(region.astype(np.float32), (0, 0), FEATHER)[:, :, None]
        out = out * (1 - matte) + layer * matte
    result = to_uint8(np.rint(out))
    if return_regions:
        return result, regions
    return result
