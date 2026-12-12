"""
Proposal metrics for the frosting features, plus report figures.

    cd backend && python3 eval_frosting.py [--out ../report/figures]

1. Frosting Color Modifier - "Recolor ~20 frosting images to target colors. Measure the
   colour difference (dE) between each target colour and the average colour of the
   recoloured frosting. Success: average dE <= 10 with the texture still visible."
   - every real frosting photo in cake_tops/ (its frosted-top ellipse) x the 8 palette
     colours, recoloured with frosting.recolor; dE = CIEDE2000 between the target and the
     mean Lab colour of the region;
   - end to end: the 3 sample cakes x 5 textures x 8 colours through apply_frosting;
   - texture still visible: the recoloured region keeps >= 50% of the original's fine
     lightness detail (std of L* minus its Gaussian blur, sigma 3 px).
2. Frosting Texture Blending - "Apply frosting textures onto outlined designs. Measure
   the gradient magnitude along region boundaries compared to the frosting interior.
   Success: boundary gradients within 20% of interior gradients."
   Region fill (fill.py) on the sample references traced onto the frosted sample cakes;
   gradient = Sobel magnitude of L*.
   - seam test: every area of the design filled with the same colour, texture and source
     photo as the cake around it, so with perfect blending nothing changes and any extra
     gradient at the boundary is an artefact of the fill (matte, warp, recolour). Band =
     pixels within 3 px of a fill's edge (both sides); interior = pixels >= 10 px from any
     edge.
   - edge test: contrasting colours and textures (the real use). The colour step itself is
     meant to be sharp, so each side is checked on its own: the 2-6 px just inside each fill
     vs the fill's interior (no dark ring or smear), and the 2-6 px just outside vs the
     frosting's interior (no halo).
   Control: where a fill sits already changes the ratio (the design is in the middle of the
   cake, where the source frosting photo is smoother than at its rim), so every ratio is
   also measured on the same pixels of the cake *before* filling; "normalised" = filled
   ratio / unfilled ratio, i.e. how much the fill itself changes the boundary.
   Both are also run with texture_scale="region" (the source warped onto each area) as
   an ablation.
"""

import argparse
from pathlib import Path

import cv2
import numpy as np
from skimage.color import deltaE_ciede2000, rgb2lab

import fill as fill_module
from edges import extract_outline, outline_to_rgba
from fill import Fill, apply_fills, fill_regions
from frosting import TEXTURES, apply_frosting, cake_mask, recolor, tops
from imaging import resize_max

ROOT = Path(__file__).parent
SAMPLES = ROOT.parent / "frontend" / "public" / "samples"
CAKES = ["vanilla-in-pan", "victoria-sponge", "heart-in-pan"]
REFERENCES = ["psyduck", "happy-birthday", "soccer-ball", "snoopy-woodstock"]
PALETTE = {  # the frontend's FROSTING_COLORS
    "Vanilla": "#fff1c9",
    "White": "#fbfaf7",
    "Strawberry": "#f6c1d0",
    "Chocolate": "#6b3e26",
    "Mint": "#bfe3c0",
    "Lemon": "#fbe77a",
    "Blueberry": "#9fb4e8",
    "Lavender": "#cdb6e6",
}
BASE_COLOR, BASE_TEXTURE = "#fff1c9", "buttercream"
CONTRAST = ["#fbe77a", "#9fb4e8", "#6b3e26", "#f6c1d0", "#bfe3c0"]
MIN_AREA = 400  # px; smaller enclosed areas (inside letters' dots etc.) are skipped
DE_GOAL, DETAIL_GOAL, GRAD_GOAL = 10.0, 0.5, 0.2


def lab(bgr):
    return rgb2lab(bgr[..., ::-1].astype(np.float64) / 255)


def hex_lab(color):
    rgb = np.array([int(color[i : i + 2], 16) for i in (1, 3, 5)], np.float64) / 255
    return rgb2lab(rgb[None, None])[0, 0]


def detail(L, region):
    """Fine lightness detail: std of L* minus its blur, inside the region."""
    hp = L - cv2.GaussianBlur(L, (0, 0), 3)
    return float(hp[region].std())


def label(img, text, scale=0.45):
    out = img.copy()
    h = 22 if scale >= 0.45 else 16
    cv2.rectangle(out, (0, 0), (out.shape[1], h), (255, 255, 255), -1)
    cv2.putText(out, text, (4, h - 6), cv2.FONT_HERSHEY_SIMPLEX, scale, (30, 30, 30), 1, cv2.LINE_AA)
    return out


# ---------------------------------------------------------------- 1. colour


def colour_on_photos():
    """recolor() on each real frosting photo's top ellipse x each palette colour."""
    rows, tiles = [], []
    for texture in TEXTURES:
        for k, (img, (cx, cy, rx, ry), _) in enumerate(tops(texture)):
            region = np.zeros(img.shape[:2], np.uint8)
            cv2.ellipse(region, (int(cx), int(cy)), (int(0.9 * rx), int(0.9 * ry)), 0, 0, 360, 1, -1)
            region = region > 0
            L0 = lab(img)[:, :, 0]
            y0, y1 = max(0, int(cy - ry)), int(cy + ry)
            x0, x1 = max(0, int(cx - rx)), int(cx + rx)
            tile = lambda im: cv2.resize(im[y0:y1, x0:x1], (110, 110), interpolation=cv2.INTER_AREA)
            strip = [label(tile(img), f"{texture} (src)", 0.35)]
            for name, color in PALETTE.items():
                out = np.clip(recolor(img, region, color), 0, 255).astype(np.uint8)
                L = lab(out)
                de = float(deltaE_ciede2000(L[region].mean(0), hex_lab(color)))
                pix = float(np.median(deltaE_ciede2000(L[region], hex_lab(color)[None])))
                keep = detail(L[:, :, 0], region) / max(detail(L0, region), 1e-6)
                rows.append((f"{texture}/{k}", name, de, pix, keep))
                if k == 0:
                    crop = tile(out)
                    crop[-14:] = np.array([int(color[i : i + 2], 16) for i in (5, 3, 1)], np.uint8)  # target chip
                    strip.append(label(crop, f"{name} dE {de:.1f}", 0.35))
            if k == 0:
                tiles.append(np.hstack(strip))
    return rows, np.vstack(tiles)


def colour_end_to_end():
    rows = []
    for name in CAKES:
        cake = cv2.imread(str(SAMPLES / "cakes" / f"{name}.jpg"))
        region = cake_mask(resize_max(cake, 900))
        for texture in TEXTURES:
            for cname, color in PALETTE.items():
                out = apply_frosting(cake, color=color, texture=texture, mask=region)
                L = lab(out)
                de = float(deltaE_ciede2000(L[region].mean(0), hex_lab(color)))
                rows.append((f"{name}/{texture}", cname, de))
    return rows


# ---------------------------------------------------------------- 2. fill boundaries


def place_outline(rgba, shape, width=0.55):
    """The frontend's renderMask: outline alpha, centred, `width` of the cake's width."""
    H, W = shape[:2]
    a = rgba[:, :, 3]
    ow = int(width * W)
    oh = int(ow * a.shape[0] / a.shape[1])
    m = np.zeros((H, W), np.uint8)
    x0, y0 = int(W / 2 - ow / 2), int(H / 2 - oh / 2)
    s = cv2.resize(a, (ow, oh), interpolation=cv2.INTER_AREA)
    ys, xs = max(0, -y0), max(0, -x0)
    m[max(0, y0) : y0 + oh, max(0, x0) : x0 + ow] = s[ys : ys + min(oh, H - y0), xs : xs + min(ow, W - x0)]
    return m


def design_points(outline, cake_region, gap=4, width=3):
    """One click per enclosed area of the design (not the cake background), centre-most pixel."""
    H, W = cake_region.shape
    regions, groove = fill_regions(outline, cake_region, [], gap, width)
    barrier = cv2.dilate(groove.astype(np.uint8), fill_module.disc(gap)) > 0
    free = (cake_region & ~barrier).astype(np.uint8)
    n, labels, stats, _ = cv2.connectedComponentsWithStats(free, connectivity=4)
    if n <= 1:
        return []
    background = 1 + np.argmax(stats[1:, cv2.CC_STAT_AREA])
    points = []
    for i in range(1, n):
        if i == background or stats[i, cv2.CC_STAT_AREA] < MIN_AREA:
            continue
        dist = cv2.distanceTransform((labels == i).astype(np.uint8), cv2.DIST_L2, 3)
        y, x = np.unravel_index(np.argmax(dist), dist.shape)
        points.append((x / W, y / H))
    return points


def gradient(img):
    L = lab(img)[:, :, 0]
    return np.hypot(cv2.Sobel(L, cv2.CV_64F, 1, 0, ksize=3), cv2.Sobel(L, cv2.CV_64F, 0, 1, ksize=3)) / 8


def boundary_ratios(out, regions, cake_region, groove):
    """Mean gradient magnitude ratios vs interior: (across edges, just inside fills, just outside)."""
    g = gradient(out)
    union = np.zeros_like(cake_region)
    for r in regions:
        union |= r
    edge = cv2.morphologyEx(union.astype(np.uint8), cv2.MORPH_GRADIENT, np.ones((3, 3), np.uint8)) > 0
    d_edge = cv2.distanceTransform((~edge).astype(np.uint8), cv2.DIST_L2, 3)
    usable = cake_region & ~(cv2.dilate(groove.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0)
    usable &= cv2.erode(cake_region.astype(np.uint8), fill_module.disc(12)) > 0  # away from the cake's rim
    band = usable & (d_edge <= 3)
    inner_band = usable & union & (d_edge >= 2) & (d_edge <= 6)
    outer_band = usable & ~union & (d_edge >= 2) & (d_edge <= 6)
    interior = usable & (d_edge >= 10)
    inner_interior = interior & union
    outer_interior = interior & ~union
    if band.sum() < 50 or inner_interior.sum() < 50:
        return None
    return (
        g[band].mean() / g[interior].mean(),
        g[inner_band].mean() / g[inner_interior].mean(),
        g[outer_band].mean() / g[outer_interior].mean(),
    )


def fill_tests(scale):
    seam, edge, example = [], [], None
    for cname in CAKES:
        plain = resize_max(cv2.imread(str(SAMPLES / "cakes" / f"{cname}.jpg")), 900)
        region = cake_mask(plain)
        frosted = apply_frosting(plain, BASE_COLOR, BASE_TEXTURE, mask=region)
        for ref in REFERENCES:
            lines, _ = extract_outline(cv2.imread(str(SAMPLES / "references" / f"{ref}.png"), cv2.IMREAD_UNCHANGED))
            outline = place_outline(outline_to_rgba(lines), frosted.shape)
            pts = design_points(outline, region)
            if not pts:
                continue
            same = [Fill(x, y, BASE_COLOR, BASE_TEXTURE, seed=0) for x, y in pts]  # = the base frosting
            out, regs = apply_fills(frosted, outline, same, mask=region, texture_scale=scale, return_regions=True)
            _, groove = fill_regions(outline, region, [], 4, 3)
            r = boundary_ratios(out, regs, region, groove)
            base = boundary_ratios(frosted, regs, region, groove)  # control: same pixels, not filled
            if r:
                seam.append((f"{cname}/{ref}", r[0], r[0] / base[0]))
            mixed = [
                Fill(x, y, CONTRAST[i % len(CONTRAST)], TEXTURES[i % len(TEXTURES)]) for i, (x, y) in enumerate(pts)
            ]
            out2, regs2 = apply_fills(frosted, outline, mixed, mask=region, texture_scale=scale, return_regions=True)
            r = boundary_ratios(out2, regs2, region, groove)
            if r:
                edge.append((f"{cname}/{ref}", r[1], r[2], r[1] / base[1], r[2] / base[2]))
            if cname == "vanilla-in-pan" and ref == "psyduck":
                example = (frosted, out, out2)
    return seam, edge, example


def summarize(name, values, goal):
    v = np.array(values)
    ok = np.abs(v - 1) <= goal
    print(
        f"  {name}: mean ratio {v.mean():.3f}, median {np.median(v):.3f}, range {v.min():.3f}-{v.max():.3f}, "
        f"within +-{int(goal * 100)}%: {ok.sum()}/{len(v)}"
    )


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(ROOT.parent / "report" / "figures"))
    out = Path(ap.parse_args().out)
    out.mkdir(parents=True, exist_ok=True)

    print("1. Frosting colour modifier (CIEDE2000)")
    rows, sheet = colour_on_photos()
    de = np.array([r[2] for r in rows])
    pix = np.array([r[3] for r in rows])
    keep = np.array([r[4] for r in rows])
    n_photos = len({r[0] for r in rows})
    print(f"  real frosting photos: {n_photos} photos x {len(PALETTE)} colours = {len(rows)} recolourings")
    print(f"  dE (target vs mean colour): mean {de.mean():.2f}, max {de.max():.2f}  (goal mean <= {DE_GOAL:g})")
    print(f"  per-pixel dE median: mean {pix.mean():.2f}")
    print(
        f"  fine detail kept: mean {keep.mean():.2f}, min {keep.min():.2f}; >= {DETAIL_GOAL:g} in {(keep >= DETAIL_GOAL).sum()}/{len(keep)}"
    )
    for r in rows:
        if r[4] < DETAIL_GOAL:
            print(f"    below: {r[0]} {r[1]} kept {r[4]:.2f}")
    for cname in PALETTE:
        sel = [r for r in rows if r[1] == cname]
        print(
            f"    {cname:10s} dE mean {np.mean([r[2] for r in sel]):5.2f}  max {np.max([r[2] for r in sel]):5.2f}"
            f"  detail kept {np.mean([r[4] for r in sel]):.2f}"
        )
    cv2.imwrite(str(out / "frosting_recolor_grid.jpg"), sheet)
    e2e = np.array([r[2] for r in colour_end_to_end()])
    print(
        f"  end to end (3 cakes x {len(TEXTURES)} textures x {len(PALETTE)} colours = {len(e2e)}): "
        f"dE mean {e2e.mean():.2f}, max {e2e.max():.2f}"
    )

    print("\n2. Region fill boundaries (|grad L*| near fill edges / interior; goal within +-20%)")
    results = {}
    for scale in ("cake", "region"):
        seam, edge, example = fill_tests(scale)
        results[scale] = example
        print(
            f" texture_scale = {scale}"
            + (" (used)" if scale == "cake" else " (ablation: source warped onto each area)")
        )
        print("  raw ratio (proposal metric as written):")
        summarize("  seam test, same frosting   ", [r[1] for r in seam], GRAD_GOAL)
        summarize("  contrasting, inside edge   ", [r[1] for r in edge], GRAD_GOAL)
        summarize("  contrasting, outside edge  ", [r[2] for r in edge], GRAD_GOAL)
        print("  normalised by the unfilled cake (change caused by the fill):")
        summarize("  seam test, same frosting   ", [r[2] for r in seam], GRAD_GOAL)
        summarize("  contrasting, inside edge   ", [r[3] for r in edge], GRAD_GOAL)
        summarize("  contrasting, outside edge  ", [r[4] for r in edge], GRAD_GOAL)
        print("  per case (raw / normalised):")
        for (n1, s0, s), (_, e0, o0, e, o) in zip(seam, edge):
            print(f"    {n1:34s} seam {s0:.3f}/{s:.3f}  inside {e0:.3f}/{e:.3f}  outside {o0:.3f}/{o:.3f}")

    frosted, same, mixed = results["cake"]
    _, same_region, mixed_region = results["region"]
    crop = lambda im: im[200:640, 130:560]
    tiles = [
        label(crop(same), "seam test (cake-scale texture)"),
        label(crop(same_region), "seam test (region-scale, ablation)"),
        label(crop(mixed), "contrasting fills (cake-scale)"),
        label(crop(mixed_region), "contrasting (region-scale, ablation)"),
    ]
    sep = np.full((tiles[0].shape[0], 6, 3), 255, np.uint8)
    cv2.imwrite(str(out / "fill_boundaries.jpg"), np.hstack([t for p in zip(tiles, [sep] * 4) for t in p][:-1]))
    print("\nFigures written to report/figures")


if __name__ == "__main__":
    main()
