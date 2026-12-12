"""
Figures and numbers for the 3D object insertion section of the report.

    cd backend && python3 eval_insertion.py [--out ../report/figures]

1. Pipeline figure: input, estimated environment map, rendered objects + matte,
   shadow ratio R/E on the cake-top plane, final composite.
2. Ablation: flat overhead light with no shadows / our light with no shadows (c = 0) /
   full differential rendering / light from the opposite side.
3. Gallery: one row of the sample cakes, plain and smooth-frosted, with a set of toppers.
4. Light-estimate rotation test: rotating a photo by 90 degrees should rotate the
   estimated light by 90 degrees (no ground truth needed).
5. Differential-rendering check: pixels away from the objects and their shadows are
   unchanged; timing vs. number of objects.
"""

import argparse
import time
from pathlib import Path

import cv2
import numpy as np

from frosting import apply_frosting, cake_mask
from imaging import resize_max
from insertion import (
    Topper,
    angle_of,
    environment_map,
    estimate_light,
    insert_objects,
    light_azimuth_cues,
    linear_to_srgb,
    srgb_to_linear,
)

ROOT = Path(__file__).parent
SAMPLES = ROOT.parent / "frontend" / "public" / "samples" / "cakes"
CAKES = ["vanilla-in-pan", "victoria-sponge", "heart-in-pan"]
# top-down photos for the rotation test (the three samples + two real frosted cakes)
ROTATION_SET = [SAMPLES / f"{c}.jpg" for c in CAKES] + [
    ROOT / "eval_photos" / "ruffle_top191.jpg",
    ROOT / "eval_photos" / "smooth_top351.jpg",
]

TOPPERS = [
    Topper("candle", 0.38, 0.36, 0.2, 0, "#5b8def"),
    Topper("candle", 0.6, 0.38, 0.2, 40, "#ef5b8d"),
    Topper("rosette", 0.5, 0.52, 0.1, 0, "#f6c1d0"),
    Topper("cherry", 0.38, 0.62, 0.08),
    Topper("strawberry", 0.62, 0.64, 0.09),
    Topper("pearl", 0.3, 0.5, 0.035, 0, "#d8d8e0"),
    Topper("pearl", 0.7, 0.52, 0.035, 0, "#e0c070"),
]


def label(img, text):
    out = img.copy()
    cv2.rectangle(out, (0, 0), (out.shape[1], 26), (255, 255, 255), -1)
    cv2.putText(out, text, (6, 18), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (30, 30, 30), 1, cv2.LINE_AA)
    return out


def fit_h(img, h):
    return cv2.resize(img, (round(img.shape[1] * h / img.shape[0]), h), interpolation=cv2.INTER_AREA)


def row(imgs, h=360, gap=6, names=None):
    imgs = [fit_h(i, h) for i in imgs]
    if names:
        imgs = [label(i, n) for i, n in zip(imgs, names)]
    sep = np.full((h, gap, 3), 255, np.uint8)
    out = [imgs[0]]
    for i in imgs[1:]:
        out += [sep, i]
    return np.hstack(out)


def to_bgr8(lin, exposure=1.0):
    return np.clip(linear_to_srgb(lin * exposure), 0, 255).astype(np.uint8)


def pipeline_figure(cake, plain, out):
    res, light, layers, region = insert_objects(cake, TOPPERS, light_from=plain, return_layers=True)
    y0, y1, x0, x1 = layers["box"]
    small = resize_max(cake, 900)
    lin = srgb_to_linear(small).astype(np.float64)
    ground = lin[y0:y1, x0:x1].reshape(-1, 3).mean(0)
    env = environment_map(light, ground, h=64)
    env_img = to_bgr8(env / max(np.percentile(env, 99), 1e-6))
    env_img = cv2.resize(env_img, (512, 256), interpolation=cv2.INTER_NEAREST)
    cv2.line(env_img, (0, 128), (512, 128), (255, 255, 255), 1)
    obj = to_bgr8(layers["object"]) * (layers["mask"][:, :, None] > 0.01)
    ratio = np.clip(layers["shadow_ratio"], 0, 1.2) / 1.2
    ratio_img = cv2.applyColorMap((ratio * 255).astype(np.uint8), cv2.COLORMAP_BONE)
    crop_in = small[y0:y1, x0:x1]
    crop_out = res[y0:y1, x0:x1]
    top = row(
        [crop_in, env_img],
        300,
        names=["(a) input (crop)", f"(b) env map: sky + key light ({light.azimuth:.0f} deg) / ground"],
    )
    bottom = row(
        [obj.astype(np.uint8), ratio_img, crop_out],
        300,
        names=["(c) rendered objects R_obj", "(d) R_plane / E_plane", "(e) composite"],
    )
    w = max(top.shape[1], bottom.shape[1])
    pad = lambda a: cv2.copyMakeBorder(a, 0, 0, 0, w - a.shape[1], cv2.BORDER_CONSTANT, value=(255, 255, 255))
    cv2.imwrite(
        str(out / "insertion_pipeline.jpg"), np.vstack([pad(top), np.full((6, w, 3), 255, np.uint8), pad(bottom)])
    )
    return light


def ablation_figure(cake, plain, light, out):
    est = dict(light_from=plain)
    a, _ = insert_objects(cake, TOPPERS, azimuth=0, elevation=90, strength=0)
    b, _ = insert_objects(cake, TOPPERS, strength=0, **est)
    c, _, la, _ = insert_objects(cake, TOPPERS, return_layers=True, **est)
    d, _ = insert_objects(cake, TOPPERS, azimuth=light.azimuth + 180, elevation=light.elevation)
    y0, y1, x0, x1 = la["box"]
    crops = [im[y0:y1, x0:x1] for im in (a, b, c, d)]
    names = [
        "(a) flat overhead light, no shadows",
        "(b) estimated IBL, c = 0",
        "(c) full differential rendering",
        "(d) light flipped 180 deg",
    ]
    cv2.imwrite(str(out / "insertion_ablation.jpg"), row(crops, 330, names=names))


GALLERY_FROSTING = ("#fff1c9", "smooth", 1)  # colour, texture, source photo


def square(img):
    """Centre square crop (so a row of different photos lines up)."""
    h, w = img.shape[:2]
    s = min(h, w)
    return img[(h - s) // 2 : (h - s) // 2 + s, (w - s) // 2 : (w - s) // 2 + s]


def gallery_figure(out):
    """One row: each sample cake with the toppers, plain photo then smooth-frosted."""
    imgs, names = [], []
    color, texture, seed = GALLERY_FROSTING
    for name in CAKES:
        plain = cv2.imread(str(SAMPLES / f"{name}.jpg"))
        frosted = apply_frosting(plain, color, texture, seed=seed)
        p, _ = insert_objects(plain, TOPPERS)
        f, _ = insert_objects(frosted, TOPPERS, light_from=plain)
        imgs += [square(p), square(f)]
        names += [f"{name}: plain", f"{name}: frosted"]
    cv2.imwrite(str(out / "insertion_gallery.jpg"), row(imgs, 420, names=names))


def wrap(a):
    return (a + 180) % 360 - 180


def rotation_test():
    """Estimate on each photo and its 90/180/270 degree rotations; report the deviation."""
    rows, errs = [], []
    rotations = [None, cv2.ROTATE_90_CLOCKWISE, cv2.ROTATE_180, cv2.ROTATE_90_COUNTERCLOCKWISE]
    for path in ROTATION_SET:
        img = resize_max(cv2.imread(str(path)), 900)
        est = []
        for k, rot in enumerate(rotations):
            im = img if rot is None else cv2.rotate(img, rot)
            lin = srgb_to_linear(im).astype(np.float64)
            est.append(estimate_light(lin, cake_mask(im)).azimuth)
        dev = [abs(wrap(est[k] - (est[0] + 90 * k))) for k in range(1, 4)]
        errs += dev
        rows.append((path.stem, est, dev))
    return rows, float(np.mean(errs)), float(np.max(errs))


def cue_table():
    out = []
    for path in ROTATION_SET:
        img = resize_max(cv2.imread(str(path)), 900)
        lin = srgb_to_linear(img).astype(np.float64)
        shading, shadow = light_azimuth_cues(lin, cake_mask(img))
        both = shading + shadow
        out.append(
            (
                path.stem,
                angle_of(*shading),
                np.linalg.norm(shading),
                angle_of(*shadow),
                np.linalg.norm(shadow),
                angle_of(*both),
            )
        )
    return out


def unchanged_check(cake, plain):
    small = resize_max(cake, 900)
    res, light, layers, region = insert_objects(cake, TOPPERS[:1], light_from=plain, return_layers=True)
    y0, y1, x0, x1 = layers["box"]
    outside = np.ones(small.shape[:2], bool)
    outside[y0:y1, x0:x1] = False
    changed_outside = int((res[outside] != small[outside]).any(-1).sum())
    # inside the crop, how many pixels moved by more than 2/255 (objects + shadows + glow)
    diff = np.abs(res.astype(int) - small.astype(int)).max(-1)
    return changed_outside, int((diff > 2).sum()), int(outside.size)


def timing(cake, plain):
    out = []
    for n in (1, 4, 7):
        t = time.time()
        insert_objects(cake, TOPPERS[:n], light_from=plain)
        out.append((n, time.time() - t))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(ROOT.parent / "report" / "figures"))
    out = Path(ap.parse_args().out)
    out.mkdir(parents=True, exist_ok=True)

    plain = {c: cv2.imread(str(SAMPLES / f"{c}.jpg")) for c in CAKES}
    frosted = {c: apply_frosting(plain[c], "#fff1c9", "buttercream") for c in CAKES}
    main_cake, main_plain = frosted["vanilla-in-pan"], plain["vanilla-in-pan"]

    light = pipeline_figure(main_cake, main_plain, out)
    ablation_figure(main_cake, main_plain, light, out)
    gallery_figure(out)

    print("Light-direction cues (degrees clockwise from the top of the photo, strength):")
    for name, a1, s1, a2, s2, a in cue_table():
        print(f"  {name:22s} shading {a1:7.1f} ({s1:.2f})  shadow {a2:7.1f} ({s2:.2f})  combined {a:7.1f}")

    rows, mean_err, max_err = rotation_test()
    print("\nRotation test (estimate at 0/90/180/270 deg; deviation from est0 + k*90):")
    for name, est, dev in rows:
        print(f"  {name:22s} " + " ".join(f"{e:7.1f}" for e in est) + "   dev " + " ".join(f"{d:5.1f}" for d in dev))
    print(f"  mean deviation {mean_err:.1f} deg, max {max_err:.1f} deg")

    changed_outside, changed, total = unchanged_check(main_cake, main_plain)
    print(f"\nPixels changed outside the render crop: {changed_outside} of {total}")
    print(f"Pixels changed by > 2/255 anywhere (one candle): {changed} ({100 * changed / total:.2f}% of image)")

    print("\nRuntime (900px working image):")
    for n, t in timing(main_cake, main_plain):
        print(f"  {n} objects: {t:.2f} s")
    print(f"\nFigures written to {out}")


if __name__ == "__main__":
    main()
