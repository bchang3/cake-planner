"""
3D object insertion: render synthetic toppers (candles, fruit, piped rosettes, sugar
pearls, or an uploaded .obj) onto a top-down cake photo so their shading and shadows
match the photo.

This is the CS445 Project 4 (Image-Based Lighting) pipeline - environment map, render
the object, differential rendering - but with no light probe: like Karsch et al. 2011
("Rendering synthetic objects into legacy photographs", the "image as a virtual stage"
lecture) the lighting and the local scene are recovered from the single photo.

1. Camera (pinhole, lecture "The Pinhole Camera"): looking straight down at the cake
   top, the plane z = 0. World units are working-image pixels and the camera sits at
   height f, so the cake top maps 1:1 onto the photo and only things that stick up
   (a candle) get perspective: off-centre toppers show a bit of their side.
2. Light (estimated from the photo):
   - exposure / colour from a white patch (the brightest few % of the photo, assumed
     ~85% albedo) - the same white-patch idea as the colour-balance lecture;
   - key light direction from two cues on the cake: the large-scale shading gradient
     across the top, and where the cake's own drop shadow falls on the board/pan
     (the shadow is opposite the light). The user can override azimuth/elevation.
   - environment map (equirectangular, as in Project 4): a sky dome tinted by the
     photo's grey-world colour, a soft key-light lobe, and - below the horizon - the
     photo itself, since everything under a topper is the cake. Reflections in a
     glossy topper (the silver pearl) are the real cake around it.
3. Render: the toppers are triangle meshes (lathed surfaces of revolution, swept tubes,
   or the uploaded .obj), rasterized with a z-buffer (painter's order + perspective-
   correct barycentrics). Shading = diffuse irradiance from the env map + key light with
   a shadow map (self-shadowing) + Fresnel-weighted reflection of the env map. Candle
   flames are emissive and light the frosting around them.
4. Differential rendering (Debevec 1998, Project 4):
       I_final = M * R_obj + (1 - M) * (I + c * (R_plane - E_plane))
   where the local scene is the cake-top plane, E_plane is it rendered without the
   toppers and R_plane with them (soft shadows from the key light + occluded sky,
   computed by projecting a coarse proxy mesh along each light direction). The plane's
   albedo is solved from the photo (rho = I * pi / E), so E_plane reproduces the photo
   exactly and only the change - shadows, flame glow - is added. Shadows are limited
   to the cake top (the board is a different, lower plane).
All shading is done in linear RGB (the photo is de-gamma'd first).
"""

import json
import re
from dataclasses import dataclass, field
from typing import Callable, Literal

import cv2
import numpy as np

from frosting import cake_mask, hex_to_bgr
from imaging import resize_max, to_uint8

Kind = Literal["candle", "cherry", "strawberry", "rosette", "pearl", "mesh"]
KINDS: tuple[Kind, ...] = ("candle", "cherry", "strawberry", "rosette", "pearl", "mesh")

WORK_MAX = 900
SUPERSAMPLE = 2  # toppers are rendered at 2x and box-filtered down (anti-aliased edges)
WHITE_ALBEDO = 0.85  # assumed albedo of the photo's white patch
KEY_SHARE = 0.6  # fraction of the cake top's irradiance that comes from the key light
DEFAULT_ELEVATION = 55.0
ENV_H = 32  # equirectangular env map is ENV_H x 2*ENV_H
IRRADIANCE_CHUNK = 8192  # surface points per batch in diffuse_irradiance (bounds peak memory)
SKY_SAMPLES = 64  # occluded-sky directions for the plane's soft shadows
KEY_SAMPLES = 32  # jittered key-light directions (area light -> soft penumbra)
MAX_FACES = 60000  # cap for uploaded meshes


# ---------------------------------------------------------------- colour helpers


def srgb_to_linear(img):
    x = np.clip(img.astype(np.float32) / 255, 0, 1)
    return np.where(x <= 0.04045, x / 12.92, ((x + 0.055) / 1.055) ** 2.4)


def linear_to_srgb(x):
    x = np.clip(x, 0, 1)
    return 255 * np.where(x <= 0.0031308, 12.92 * x, 1.055 * x ** (1 / 2.4) - 0.055)


def luminance(lin):
    """Rec. 709 luminance of a linear BGR image (or (..., 3) array)."""
    return lin[..., 0] * 0.0722 + lin[..., 1] * 0.7152 + lin[..., 2] * 0.2126


def hex_to_linear(color):
    return srgb_to_linear(hex_to_bgr(color)[None])[0]


# ---------------------------------------------------------------- meshes


@dataclass
class Material:
    """`albedo` is a linear BGR colour or a function of the surface's (u, v) -> (N, 3)."""

    albedo: np.ndarray | Callable
    rough: float = 0.5  # 0 = mirror, 1 = matte
    metal: float = 0.0
    spec: float = 1.0  # scales the dielectric reflection
    emit: np.ndarray | None = None  # linear BGR radiance (flames)
    casts_shadow: bool = True


@dataclass
class Mesh:
    V: np.ndarray  # (n, 3) float, object space: base on z = 0, ~unit size
    F: np.ndarray  # (m, 3) int
    uv: np.ndarray  # (n, 2) surface coordinates for procedural albedo
    material: Material
    proxy: "Mesh | None" = field(default=None, repr=False)  # coarse copy for shadows


def lathe(radius, height, segments=64, rings=48, ripple=None):
    """
    Surface of revolution around z. `radius(t)` and `height(t)` give the profile for t in
    [0, 1] (bottom to top); `ripple(phi, t)` optionally multiplies the radius (piping ridges).
    Returns (V, F, uv) with outward-facing triangles; u = phi / 2pi, v = t.
    """
    t = np.linspace(0, 1, rings + 1)
    phi = np.linspace(0, 2 * np.pi, segments + 1)  # seam duplicated so uv doesn't wrap
    P, T = np.meshgrid(phi, t)
    r = radius(T) * (ripple(P, T) if ripple else 1)
    V = np.stack([r * np.cos(P), r * np.sin(P), height(T)], -1).reshape(-1, 3)
    uv = np.stack([P / (2 * np.pi), T], -1).reshape(-1, 2)
    i, j = np.meshgrid(np.arange(rings), np.arange(segments), indexing="ij")
    a = i * (segments + 1) + j
    b, c, d = a + 1, a + segments + 1, a + segments + 2
    F = np.concatenate([np.stack([a, b, d], -1).reshape(-1, 3), np.stack([a, d, c], -1).reshape(-1, 3)])
    return V, F, uv


def tube(points, radius, segments=12):
    """Sweep a circle of `radius` along a polyline (N, 3) - stems and wicks."""
    points = np.asarray(points, np.float64)
    tangents = np.gradient(points, axis=0)
    tangents /= np.linalg.norm(tangents, axis=1, keepdims=True)
    ref = np.array([1.0, 0, 0]) if abs(tangents[0, 0]) < 0.9 else np.array([0, 1.0, 0])
    phi = np.linspace(0, 2 * np.pi, segments + 1)
    rows = []
    for p, tg in zip(points, tangents):
        n1 = np.cross(tg, ref)
        n1 /= np.linalg.norm(n1)
        n2 = np.cross(tg, n1)
        rows.append(p + radius * (np.cos(phi)[:, None] * n1 + np.sin(phi)[:, None] * n2))
    V = np.concatenate(rows)
    n = len(points)
    i, j = np.meshgrid(np.arange(n - 1), np.arange(segments), indexing="ij")
    a = i * (segments + 1) + j
    b, c, d = a + 1, a + segments + 1, a + segments + 2
    F = np.concatenate([np.stack([a, d, b], -1).reshape(-1, 3), np.stack([a, c, d], -1).reshape(-1, 3)])
    uv = np.stack(np.meshgrid(np.linspace(0, 1, segments + 1), np.linspace(0, 1, n)), -1).reshape(-1, 2)
    return V, F, uv


def lathe_mesh(radius, height, material, ripple=None, segments=64, rings=48):
    """Lathed mesh plus a coarse proxy of the same shape for shadow projection."""
    mesh = Mesh(*lathe(radius, height, segments, rings, ripple), material)
    # enough segments that the proxy's footprint follows ridges (else it pokes out as dark shadow)
    mesh.proxy = Mesh(*lathe(radius, height, 48 if ripple else 20, 12, ripple), material)
    return mesh


def tube_mesh(points, radius, material, segments=12):
    mesh = Mesh(*tube(points, radius, segments), material)
    mesh.proxy = Mesh(*tube(points[:: max(1, len(points) // 4)], radius, 6), material)
    return mesh


def profile(points):
    """Piecewise-linear profile through (t, value) points -> function of t."""
    ts, vs = np.array(points, np.float64).T
    return lambda t: np.interp(t, ts, vs)


def candle(color):
    """Twisted-stripe birthday candle (height 1) with a wick and an emissive flame."""
    base = hex_to_linear(color)
    white = np.array([0.85, 0.85, 0.85])

    def stripes(uv):
        s = (np.mod(uv[:, 0] * 3 + uv[:, 1] * 2.5, 1) < 0.5)[:, None]
        return np.where(s, base, white)

    r = 0.045
    body = lathe_mesh(
        profile([(0, 0), (0.01, r), (0.98, r), (1, 0)]),
        profile([(0, 0), (0.01, 0), (0.98, 0.72), (1, 0.72)]),
        Material(stripes, rough=0.35, spec=0.6),
        segments=32,
        rings=40,
    )
    wick = tube_mesh(
        np.array([[0, 0, 0.71], [0, 0, 0.76], [0.004, 0, 0.79]]),
        0.006,
        Material(np.array([0.02, 0.02, 0.02]), rough=0.9),
    )
    flame_col = np.array([0.35, 1.2, 3.0])  # BGR: hot orange-yellow, > 1 so it blooms
    flame = lathe_mesh(
        profile([(0, 0.0), (0.15, 0.03), (0.4, 0.038), (0.7, 0.025), (1, 0)]),
        profile([(0, 0.77), (1, 0.98)]),
        Material(np.zeros(3), emit=flame_col, casts_shadow=False),
        segments=24,
        rings=16,
    )
    return [body, wick, flame]


def sphere_profile(radius=0.5):
    return (lambda t: radius * np.sin(np.pi * t)), (lambda t: radius * (1 - np.cos(np.pi * t)))


def cherry(_color):
    """Glossy cherry (diameter 1) with a curved stem."""
    rad, hgt = sphere_profile()
    dimple = lambda phi, t: 1 - 0.08 * np.exp(-(((1 - t) / 0.12) ** 2))  # dent at the stem
    body = lathe_mesh(rad, hgt, Material(np.array([0.02, 0.01, 0.30]), rough=0.12, spec=1.0), ripple=dimple)
    s = np.linspace(0, 1, 12)[:, None]
    stem_pts = np.hstack([0.25 * s**2, 0 * s, 0.92 + 0.6 * s - 0.15 * s**2])
    stem = tube_mesh(stem_pts, 0.025, Material(np.array([0.03, 0.12, 0.10]), rough=0.7, spec=0.3))
    return [body, stem]


def strawberry(_color):
    """Whole strawberry standing tip-up (height 1) with seeds and a green calyx."""
    red, seed = np.array([0.03, 0.02, 0.45]), np.array([0.10, 0.45, 0.55])
    radius = profile([(0, 0.0), (0.04, 0.32), (0.25, 0.44), (0.5, 0.40), (0.75, 0.26), (0.93, 0.09), (1, 0)])
    to3d = lambda phi, t: np.stack([radius(t) * np.cos(phi), radius(t) * np.sin(phi), t], -1)
    # seeds in a phyllotaxis spiral (golden angle), like a real strawberry
    k = np.arange(110)
    seeds = to3d(k * np.pi * (3 - np.sqrt(5)), 0.1 + 0.85 * (k + 0.5) / len(k))

    def albedo(uv):
        p = to3d(uv[:, 0] * 2 * np.pi, uv[:, 1])
        d = np.sqrt(((p[:, None] - seeds[None]) ** 2).sum(-1)).min(1)
        s = np.clip((0.028 - d) / 0.01, 0, 1)[:, None]
        return red * (1 - s) + seed * s

    body = lathe_mesh(radius, profile([(0, 0.0), (1, 1.0)]), Material(albedo, rough=0.3, spec=0.8))
    # calyx: a flat star of leaves draped just over the base
    leaves = lambda phi, t: 0.55 + 0.45 * np.abs(np.cos(3.5 * phi)) ** 2
    calyx = lathe_mesh(
        profile([(0, 0.30), (1, 0.62)]),
        profile([(0, 0.10), (1, 0.03)]),
        Material(np.array([0.03, 0.22, 0.06]), rough=0.6, spec=0.3),
        ripple=leaves,
        rings=6,
    )
    return [body, calyx]


def rosette(color):
    """Piped buttercream rosette (diameter 1): a dome with twisted star-tip ridges."""
    base = hex_to_linear(color)
    ridges = lambda phi, t: 1 + 0.14 * np.cos(8 * phi + 5 * t)
    return [
        lathe_mesh(
            profile([(0, 0.5), (0.35, 0.45), (0.7, 0.3), (0.9, 0.14), (1, 0)]),
            profile([(0, 0.0), (0.35, 0.2), (0.7, 0.36), (0.9, 0.44), (1, 0.47)]),
            Material(base, rough=0.65, spec=0.25),
            ripple=ridges,
            segments=96,
        )
    ]


def pearl(color):
    """Metallic sugar pearl / dragee (diameter 1): mirror-like, reflects the cake."""
    rad, hgt = sphere_profile()
    return [lathe_mesh(rad, hgt, Material(hex_to_linear(color), rough=0.08, metal=1.0))]


def parse_obj(text, color):
    """Wavefront .obj -> one mesh, Y-up converted to Z-up, base on z = 0, max size 1."""
    V, F = [], []
    for line in text.splitlines():
        parts = line.split()
        if not parts:
            continue
        if parts[0] == "v":
            V.append([float(x) for x in parts[1:4]])
        elif parts[0] == "f":
            idx = [int(p.split("/")[0]) for p in parts[1:]]
            idx = [i - 1 if i > 0 else len(V) + i for i in idx]
            F += [[idx[0], idx[k], idx[k + 1]] for k in range(1, len(idx) - 1)]  # fan
    if not V or not F:
        raise ValueError("the .obj has no faces")
    if len(F) > MAX_FACES:
        raise ValueError(f"the .obj has {len(F)} faces; at most {MAX_FACES} are supported")
    V = np.array(V)[:, [0, 2, 1]] * [1, -1, 1]  # (x, y, z) Y-up -> (x, -z, y) Z-up
    F = np.array(F)
    if F.max() >= len(V) or F.min() < 0:
        raise ValueError("the .obj has faces that point at missing vertices")
    lo, hi = V.min(0), V.max(0)
    V = (V - [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]]) / max((hi - lo).max(), 1e-9)
    uv = V[:, :2] + 0.5
    mat = Material(hex_to_linear(color), rough=0.5, spec=0.5)
    mesh = Mesh(V, F, uv, mat)
    # proxy: every k-th face is enough for soft shadows of a dense mesh
    mesh.proxy = Mesh(V, F[:: max(1, len(F) // 3000)], uv, mat) if len(F) > 3000 else mesh
    return [mesh]


BUILDERS: dict[str, Callable] = {
    "candle": candle,
    "cherry": cherry,
    "strawberry": strawberry,
    "rosette": rosette,
    "pearl": pearl,
}


@dataclass
class Topper:
    """One placed object, in the same units as the outline Placement in the frontend."""

    kind: Kind
    cx: float  # centre x, fraction of image width
    cy: float  # centre y, fraction of image height
    size: float  # largest dimension, fraction of image width
    rotation: float = 0.0  # degrees around the vertical axis
    color: str = "#f6c1d0"


def parse_toppers(text):
    """JSON list of {kind, cx, cy, size, rotation?, color?} -> [Topper]."""
    try:
        items = json.loads(text)
    except json.JSONDecodeError as e:
        raise ValueError(f"objects is not valid JSON: {e}")
    if not isinstance(items, list) or not items:
        raise ValueError("objects must be a non-empty list")
    out = []
    for it in items:
        if it.get("kind") not in KINDS:
            raise ValueError(f"unknown object kind {it.get('kind')!r}")
        color = it.get("color", "#f6c1d0")
        if not re.fullmatch(r"#[0-9a-fA-F]{6}", color):
            raise ValueError(f"bad colour {color!r}")
        t = Topper(it["kind"], float(it["cx"]), float(it["cy"]), float(it["size"]), float(it.get("rotation", 0)), color)
        if not 0.005 <= t.size <= 1:
            raise ValueError("object size must be 0.005..1")
        out.append(t)
    return out


def place(meshes, topper: Topper, W, H):
    """Object space -> world (image pixels, z up): scale to size, rotate about z, translate."""
    a = np.deg2rad(topper.rotation)
    rot = np.array([[np.cos(a), -np.sin(a), 0], [np.sin(a), np.cos(a), 0], [0, 0, 1]])
    ext = max(np.ptp(m.V, 0).max() for m in meshes)  # object's largest dimension
    s = topper.size * W / ext
    offset = np.array([topper.cx * W, topper.cy * H, 0])
    out = []
    for m in meshes:
        placed = Mesh((m.V @ rot.T) * s + offset, m.F, m.uv, m.material)
        p = m.proxy or m
        placed.proxy = Mesh((p.V @ rot.T) * s + offset, p.F, p.uv, p.material)
        out.append(placed)
    return out


# ---------------------------------------------------------------- camera + rasterizer


@dataclass
class Camera:
    """Pinhole camera at (W/2, H/2, f) looking down -z; the plane z = 0 maps 1:1 to pixels."""

    W: int
    H: int
    fov: float = 55.0  # degrees across the image's longer side

    @property
    def f(self):
        return max(self.W, self.H) / (2 * np.tan(np.deg2rad(self.fov) / 2))

    @property
    def center(self):
        return np.array([self.W / 2, self.H / 2, self.f])

    def project(self, P):
        """World points (N, 3) -> image (u, v) and the distance along the view axis."""
        w = self.f - P[:, 2]
        if (w <= 1).any():
            raise ValueError("an object is too tall: it reaches the camera")
        k = (self.f / w)[:, None]
        uv = self.center[:2] + (P[:, :2] - self.center[:2]) * k
        return uv, w


def raster_ids(xy, depth, F, shape):
    """
    Face-id buffer (-1 = empty): painter's algorithm, faces drawn far-to-near with
    sub-pixel precision. `xy` are vertex positions in buffer pixels, `depth` distance
    from the viewer.
    """
    H, W = shape
    ids = np.full((H, W), -1, np.int32)
    tri = xy[F]
    lo, hi = tri.min(1), tri.max(1)
    visible = (hi[:, 0] >= 0) & (hi[:, 1] >= 0) & (lo[:, 0] < W) & (lo[:, 1] < H)
    order = np.nonzero(visible)[0]
    order = order[np.argsort(-depth[F[order]].mean(1))]
    pts = np.round(tri * 16).astype(np.int32)
    for i in order:
        cv2.fillConvexPoly(ids, pts[i], int(i), lineType=cv2.LINE_8, shift=4)
    return ids


def barycentric(ids, xy, F):
    """For every covered pixel: (ys, xs, face, (k, 3) barycentric weights in screen space)."""
    ys, xs = np.nonzero(ids >= 0)
    face = ids[ys, xs]
    a, b, c = (xy[F[face, k]] for k in range(3))
    p = np.stack([xs, ys], -1).astype(np.float64)
    v0, v1, v2 = b - a, c - a, p - a
    den = v0[:, 0] * v1[:, 1] - v1[:, 0] * v0[:, 1]
    den = np.where(np.abs(den) < 1e-12, 1e-12, den)
    w1 = (v2[:, 0] * v1[:, 1] - v1[:, 0] * v2[:, 1]) / den
    w2 = (v0[:, 0] * v2[:, 1] - v2[:, 0] * v0[:, 1]) / den
    w = np.clip(np.stack([1 - w1 - w2, w1, w2], -1), 0, 1)
    return ys, xs, face, w / np.maximum(w.sum(1, keepdims=True), 1e-9)


def vertex_normals(V, F):
    """Area-weighted vertex normals."""
    fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    N = np.zeros_like(V)
    for k in range(3):
        np.add.at(N, F[:, k], fn)
    return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)


def merge(meshes, use_proxy=False):
    """Concatenate meshes -> V, F, uv, per-face material index, materials."""
    Vs, Fs, uvs, mids, n = [], [], [], [], 0
    for i, m in enumerate(meshes):
        m = (m.proxy or m) if use_proxy else m
        Vs.append(m.V)
        Fs.append(m.F + n)
        uvs.append(m.uv)
        mids.append(np.full(len(m.F), i))
        n += len(m.V)
    return np.concatenate(Vs), np.concatenate(Fs), np.concatenate(uvs), np.concatenate(mids)


def light_basis(d):
    """Two unit vectors perpendicular to direction `d`."""
    ref = np.array([0, 0, 1.0]) if abs(d[2]) < 0.9 else np.array([1.0, 0, 0])
    e1 = np.cross(d, ref)
    e1 /= np.linalg.norm(e1)
    return e1, np.cross(d, e1)


def shadow_map(V, F, d, texel):
    """Orthographic depth map seen from the key light: returns lookup(P) -> lit fraction."""
    e1, e2 = light_basis(d)
    xy = np.stack([V @ e1, V @ e2], -1) / texel
    lo = xy.min(0) - 2
    xy = xy - lo
    shape = (int(xy[:, 1].max()) + 3, int(xy[:, 0].max()) + 3)
    toward = V @ d  # larger = closer to the light
    ids = raster_ids(xy, -toward, F, shape)
    ys, xs, face, w = barycentric(ids, xy, F)
    depth = np.full(shape, -np.inf)
    depth[ys, xs] = (toward[F[face]] * w).sum(1)

    def lit(P, bias):
        q = np.stack([P @ e1, P @ e2], -1) / texel - lo
        mine = P @ d
        acc = np.zeros(len(P))
        for dy in (-1, 0, 1):  # 3x3 percentage-closer filtering
            for dx in (-1, 0, 1):
                x = np.clip(np.round(q[:, 0] + dx).astype(int), 0, shape[1] - 1)
                y = np.clip(np.round(q[:, 1] + dy).astype(int), 0, shape[0] - 1)
                acc += depth[y, x] <= mine + bias
        return acc / 9

    return lit


# ---------------------------------------------------------------- lighting


@dataclass
class Light:
    direction: np.ndarray  # unit vector toward the key light (z up, image x right, y down)
    azimuth: float  # degrees clockwise from the top of the photo
    elevation: float  # degrees above the cake top
    key: np.ndarray  # key light irradiance on a surface facing it, linear BGR
    sky: np.ndarray  # mean sky radiance, linear BGR
    estimated: bool


def direction(azimuth, elevation):
    """Compass azimuth (0 = light from the top of the photo, 90 = from the right) -> unit vector."""
    az, el = np.deg2rad(azimuth), np.deg2rad(elevation)
    return np.array([np.sin(az) * np.cos(el), -np.cos(az) * np.cos(el), np.sin(el)])


def angle_of(vx, vy):
    """Image-plane vector -> compass azimuth in degrees (-180, 180]."""
    return float(np.rad2deg(np.arctan2(vx, -vy)))


def light_azimuth_cues(lin, region):
    """
    Two estimates of where the key light comes from, as image-plane vectors (x, y):
    - shading: plane fit of the cake top's blurred luminance (the side facing the light is brighter);
    - shadow: the cake's drop shadow on the board, found as the darkest direction in a thin ring
      just outside the cake relative to a ring further out (cancels the board's own pattern).
    Each vector's length is how strong that cue is.
    """
    H, W = region.shape
    lum = luminance(lin)
    ys, xs = np.nonzero(region)
    c = np.array([xs.mean(), ys.mean()])
    radius = np.sqrt(region.sum() / np.pi)

    # shading cue: lum ~ a + b x + c y over the (eroded) cake top, in units of cake radii
    inner = cv2.erode(region.astype(np.uint8), np.ones((3, 3), np.uint8), iterations=max(1, int(radius / 12))) > 0
    blur = cv2.GaussianBlur(lum, (0, 0), radius / 8)
    yi, xi = np.nonzero(inner)
    A = np.stack([np.ones(len(xi)), (xi - c[0]) / radius, (yi - c[1]) / radius], 1)
    coef = np.linalg.lstsq(A, blur[yi, xi], rcond=None)[0]
    shading = coef[1:] / max(coef[0], 1e-6)

    # shadow cue
    k = lambda r: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
    m = region.astype(np.uint8)
    r1, r2 = max(2, int(radius / 12)), max(4, int(radius / 4))
    near = (cv2.dilate(m, k(r1)) > 0) & ~region
    far = (cv2.dilate(m, k(r2)) > 0) & ~(cv2.dilate(m, k(r2 // 2)) > 0)
    yy, xx = np.mgrid[0:H, 0:W]
    ang = np.arctan2(yy - c[1], xx - c[0])
    bins = ((ang + np.pi) / (2 * np.pi) * 16).astype(int) % 16
    shadow = np.zeros(2)
    for b in range(16):
        n, f = near & (bins == b), far & (bins == b)
        if n.sum() < 10 or f.sum() < 10:
            continue
        darkness = 1 - np.median(lum[n]) / max(np.median(lum[f]), 1e-6)
        a = (b + 0.5) / 16 * 2 * np.pi - np.pi
        shadow -= max(darkness, 0) * np.array([np.cos(a), np.sin(a)])  # light is opposite the shadow
    shadow /= 4
    return shading, shadow


def estimate_light(lin, region, azimuth=None, elevation=None, brightness=1.0):
    """Key light + sky from the photo; `azimuth`/`elevation` (degrees) override the estimate."""
    lum = luminance(lin)
    white = lin.reshape(-1, 3)[lum.ravel() >= np.percentile(lum, 98)].mean(0)
    # irradiance on the cake top that makes the white patch come out at WHITE_ALBEDO
    E_up = np.pi * white / WHITE_ALBEDO * brightness
    estimated = azimuth is None
    if estimated:
        shading, shadow = light_azimuth_cues(lin, region)
        v = shading + shadow
        azimuth = angle_of(*v) if np.linalg.norm(v) > 1e-3 else -45.0  # default: top-left
    if elevation is None:
        elevation = DEFAULT_ELEVATION
    d = direction(azimuth, elevation)
    grey = lin.reshape(-1, 3).mean(0)
    grey = grey / max(grey.mean(), 1e-6)
    sky_tint = 0.5 + 0.5 * grey / max(grey.max(), 1e-6)  # half white, half the room's cast
    key = KEY_SHARE * E_up / max(d[2], 0.1)
    sky = (1 - KEY_SHARE) * E_up / np.pi * sky_tint / sky_tint.mean()
    return Light(d, float(azimuth), float(elevation), key, sky, estimated)


def env_directions(h=ENV_H):
    """Unit directions and solid angles of an equirectangular map's texels (h x 2h)."""
    theta = (np.arange(h) + 0.5) / h * np.pi  # from straight up
    phi = (np.arange(2 * h) + 0.5) / (2 * h) * 2 * np.pi
    T, P = np.meshgrid(theta, phi, indexing="ij")
    dirs = np.stack([np.sin(T) * np.cos(P), np.sin(T) * np.sin(P), np.cos(T)], -1)
    domega = (np.pi / h) * (2 * np.pi / (2 * h)) * np.sin(T)
    return dirs, domega


def sky_radiance(dirs, light: Light, ground, lobe=True):
    """
    Environment radiance in `dirs`: a dome brighter overhead than at the horizon, the key
    light as a soft lobe (for reflections; diffuse uses it analytically), and `ground`
    (the cake around the object) below the horizon.
    """
    z = dirs[..., 2:3]
    up = np.clip(z, 0, 1)
    dome = light.sky * (0.75 + 0.5 * up)  # cos-weighted mean over the hemisphere ~ 1
    if lobe:
        cosang = dirs @ light.direction
        width = 0.02  # ~8 degrees
        lobe_val = np.exp((cosang[..., None] - 1) / width) * light.key / (2 * np.pi * width)
        dome = dome + lobe_val * (z > 0)
    return np.where(z > 0, dome, ground)


def environment_map(light: Light, ground, h=ENV_H):
    """Equirectangular env map (h x 2h, linear BGR) - for the report figure and the UI."""
    dirs, _ = env_directions(h)
    return sky_radiance(dirs, light, ground)


def fibonacci_hemisphere(n):
    """`n` cosine-weighted directions over the upper hemisphere (stratified)."""
    i = np.arange(n) + 0.5
    r = np.sqrt(i / n)
    phi = i * np.pi * (3 - np.sqrt(5))
    return np.stack([r * np.cos(phi), r * np.sin(phi), np.sqrt(1 - r**2)], -1)


def cone_samples(d, angle, n):
    """`n` directions spread inside a cone of half-angle `angle` (rad) around `d`."""
    if angle <= 0:
        return d[None]
    e1, e2 = light_basis(d)
    i = np.arange(n) + 0.5
    r = np.tan(angle) * np.sqrt(i / n)
    phi = i * np.pi * (3 - np.sqrt(5))
    out = d + r[:, None] * (np.cos(phi)[:, None] * e1 + np.sin(phi)[:, None] * e2)
    return out / np.linalg.norm(out, axis=1, keepdims=True)


# ---------------------------------------------------------------- local scene (plane)


def silhouette(V, F, d, shape, offset):
    """Mask of the cake-top points whose ray toward direction `d` hits the mesh."""
    if d[2] <= 0.02:
        return np.zeros(shape, bool)
    t = V[:, 2] / d[2]
    xy = V[:, :2] - t[:, None] * d[:2] - offset
    m = np.zeros(shape, np.uint8)
    pts = np.round(xy[F] * 16).astype(np.int32)
    for p in pts:
        cv2.fillConvexPoly(m, p, 1, lineType=cv2.LINE_8, shift=4)
    return m.astype(bool)


def plane_irradiance(V, F, light: Light, softness, shape, offset):
    """
    Irradiance on the cake top without (E) and with (R) the toppers, in the crop.
    Sky: cosine-weighted directions, each occluded by the toppers' projection;
    key: an area light (cone of jittered directions) -> soft penumbra.
    """
    sky_dirs = fibonacci_hemisphere(SKY_SAMPLES)
    sky_L = sky_radiance(sky_dirs, light, 0, lobe=False)  # (n, 3)
    E_sky = np.pi * sky_L.mean(0)
    vis = np.zeros(shape + (3,))
    for d, L in zip(sky_dirs, sky_L):
        vis += (~silhouette(V, F, d, shape, offset))[:, :, None] * L
    # a little blur hides the individual sample silhouettes (sky occlusion is smooth anyway)
    R_sky = cv2.GaussianBlur(np.pi * vis / SKY_SAMPLES, (0, 0), 2.0)

    cos_key = max(light.direction[2], 0)
    key_dirs = cone_samples(light.direction, np.deg2rad(2 + 10 * softness), KEY_SAMPLES)
    lit = np.zeros(shape)
    for d in key_dirs:
        lit += ~silhouette(V, F, d, shape, offset)
    lit = cv2.GaussianBlur(lit / len(key_dirs), (0, 0), 0.5 + 1.5 * softness)  # hide sample banding
    E = E_sky + light.key * cos_key
    R = R_sky + (lit * cos_key)[:, :, None] * light.key
    return E, R


# ---------------------------------------------------------------- render + composite


def blur_stack(img, sigmas=(0, 3, 10, 30)):
    """The photo at a few blur levels: rough reflections of the cake sample a blurrier copy."""
    return [img if s == 0 else cv2.GaussianBlur(img, (0, 0), s) for s in sigmas]


def reflect_env(P, R, rough, light: Light, photo_stack, W, H):
    """Radiance seen along reflection rays R from points P: the sky above, the photo below."""
    level = np.clip(np.round(rough * 6).astype(int), 0, len(photo_stack) - 1)
    out = sky_radiance(R, light, 0)
    down = R[:, 2] < -1e-3
    if down.any():
        t = -P[down, 2] / R[down, 2]
        hit = P[down, :2] + t[:, None] * R[down, :2]
        x = np.clip(np.round(hit[:, 0]).astype(int), 0, W - 1)
        y = np.clip(np.round(hit[:, 1]).astype(int), 0, H - 1)
        lv = level[down]
        vals = np.zeros((down.sum(), 3))
        for k, img in enumerate(photo_stack):
            sel = lv == k
            vals[sel] = img[y[sel], x[sel]]
        out[down] = vals
    return out


def diffuse_irradiance(N, light: Light, ground):
    """Irradiance from the env map (sky + ground bounce, no key lobe) for normals N."""
    dirs, domega = env_directions(16)
    dirs, domega = dirs.reshape(-1, 3), domega.ravel()
    L = sky_radiance(dirs, light, ground, lobe=False).reshape(-1, 3)
    out = np.empty((len(N), 3))
    # chunked: the full (k, n_dirs) cosine matrix is ~600 MB for a few toppers
    for i in range(0, len(N), IRRADIANCE_CHUNK):
        cos = np.clip(N[i : i + IRRADIANCE_CHUNK] @ dirs.T, 0, None) * domega  # (chunk, n_dirs)
        out[i : i + IRRADIANCE_CHUNK] = cos @ L
    return out


def shade(P, N, uv, mats, materials, light: Light, lit_key, cam: Camera, ground, photo_stack, W, H):
    """Outgoing radiance (linear BGR) at surface points P with normals N toward the camera."""
    V = cam.center - P
    V /= np.linalg.norm(V, axis=1, keepdims=True)
    flip = (N * V).sum(1) < 0  # two-sided: thin leaves and open .obj meshes
    N = np.where(flip[:, None], -N, N)

    albedo = np.zeros((len(P), 3))
    rough, metal, spec = np.zeros(len(P)), np.zeros(len(P)), np.zeros(len(P))
    emit = np.zeros((len(P), 3))
    for i, m in enumerate(materials):
        sel = mats == i
        if not sel.any():
            continue
        albedo[sel] = m.albedo(uv[sel]) if callable(m.albedo) else m.albedo
        rough[sel], metal[sel], spec[sel] = m.rough, m.metal, m.spec
        if m.emit is not None:
            emit[sel] = m.emit

    irr = diffuse_irradiance(N, light, ground)
    ndl = np.clip(N @ light.direction, 0, None)
    irr += (ndl * lit_key)[:, None] * light.key
    diffuse = albedo * irr / np.pi * (1 - metal)[:, None]

    ndv = np.clip((N * V).sum(1), 0, 1)
    R = 2 * ndv[:, None] * N - V
    F0 = np.where(metal[:, None] > 0, albedo, 0.04)
    fresnel = F0 + (1 - F0) * ((1 - ndv) ** 5)[:, None]
    fresnel *= np.where(metal > 0, 1, spec)[:, None] * (1 - 0.7 * rough)[:, None]
    env = reflect_env(P, R, rough, light, photo_stack, W, H)
    # the env lobe already gives the key highlight; the shadow map dims it when shadowed
    up = R[:, 2] > 0
    env[up] *= (0.25 + 0.75 * lit_key[up])[:, None]
    return diffuse + fresnel * env + emit


def render_toppers(lin, toppers, light: Light, cam: Camera, region, softness=0.5, strength=1.0, meshes_by_kind=None):
    """
    Differential rendering of `toppers` into the linear photo `lin`.
    Returns (composite, layers) - layers hold the intermediate images for the report.
    """
    H, W = lin.shape[:2]
    meshes = []
    for t in toppers:
        parts = (
            meshes_by_kind[t.kind](t.color)
            if meshes_by_kind and t.kind in meshes_by_kind
            else BUILDERS[t.kind](t.color)
        )
        meshes += place(parts, t, W, H)
    materials = [m.material for m in meshes]
    V, F, uv, fmat = merge(meshes)
    Vp, Fp, _, fmat_p = merge(meshes, use_proxy=True)
    casts = np.array([m.casts_shadow for m in materials])
    Fp = Fp[casts[fmat_p]]  # flames cast no shadow
    Fs = F[casts[fmat]]  # full-resolution casters for the self-shadow map

    # crop: everything the toppers or their shadows can touch
    uv_img, _ = cam.project(V)
    reach = Vp[:, 2].max() / max(np.tan(np.deg2rad(max(light.elevation - 12, 5))), 0.05)
    x0 = int(max(0, min(uv_img[:, 0].min(), Vp[:, 0].min() - reach) - 8))
    y0 = int(max(0, min(uv_img[:, 1].min(), Vp[:, 1].min() - reach) - 8))
    x1 = int(min(W, max(uv_img[:, 0].max(), Vp[:, 0].max() + reach) + 9))
    y1 = int(min(H, max(uv_img[:, 1].max(), Vp[:, 1].max() + reach) + 9))
    if x1 <= x0 or y1 <= y0:
        raise ValueError("objects are outside the photo")
    s = SUPERSAMPLE
    shape = ((y1 - y0) * s, (x1 - x0) * s)

    # 1. camera raster
    xy = (uv_img - [x0, y0]) * s
    w = cam.f - V[:, 2]
    ids = raster_ids(xy, w, F, shape)
    ys, xs, face, bw = barycentric(ids, xy, F)
    # perspective-correct interpolation: weight by 1/w
    pw = bw / w[F[face]]
    pw /= pw.sum(1, keepdims=True)
    P = (V[F[face]] * pw[:, :, None]).sum(1)
    Nv = vertex_normals(V, F)
    N = (Nv[F[face]] * pw[:, :, None]).sum(1)
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)
    UV = (uv[F[face]] * pw[:, :, None]).sum(1)

    # 2. key-light shadow map for self-shadowing
    size = np.ptp(V, 0).max()
    texel = max(size / 1024, 0.25)
    lit_key = (
        shadow_map(V, Fs, light.direction, texel)(P, bias=2.5 * texel + 0.004 * size) if len(Fs) else np.ones(len(P))
    )
    Ncheck = np.clip(N @ light.direction, 0, None)
    lit_key = np.where(Ncheck > 0, lit_key, 0)

    # 3. shade with the env map; "ground" = the cake right around the toppers
    crop_lin = lin[y0:y1, x0:x1]
    ground = crop_lin.reshape(-1, 3).mean(0)
    photo_stack = blur_stack(lin)
    radiance = shade(P, N, UV, fmat[face], materials, light, lit_key, cam, ground, photo_stack, W, H)

    obj = np.zeros(shape + (3,))
    obj[ys, xs] = radiance
    mask = np.zeros(shape)
    mask[ys, xs] = 1
    emit = np.zeros(shape + (3,))
    flame = np.array([materials[i].emit is not None for i in fmat[face]])
    emit[ys[flame], xs[flame]] = radiance[flame]
    small = lambda a: cv2.resize(a, (x1 - x0, y1 - y0), interpolation=cv2.INTER_AREA)
    obj, mask, emit = small(obj), small(mask)[:, :, None], small(emit)
    obj = np.where(mask > 1e-3, obj / np.maximum(mask, 1e-3), 0)  # un-premultiply

    # 4. local scene: cake-top plane without / with the toppers
    E, R = plane_irradiance(Vp, Fp, light, softness, (y1 - y0, x1 - x0), np.array([x0, y0]))
    # candle flames are point lights on the frosting (inverse-square, cosine falloff)
    for i, m in enumerate(materials):
        if m.emit is None:
            continue
        vm = meshes[i].V
        p = vm.mean(0)
        area = np.ptp(vm[:, 0]) * np.ptp(vm[:, 2])
        yy, xx = np.mgrid[y0:y1, x0:x1]
        d2 = (xx - p[0]) ** 2 + (yy - p[1]) ** 2 + p[2] ** 2
        R = R + (m.emit * area * 0.6)[None, None] * (p[2] / np.sqrt(d2) / d2)[:, :, None]

    # differential rendering, only on the cake top; albedo rho = I * pi / E so E reproduces I
    rho = crop_lin * np.pi / E
    plane_E = rho * E / np.pi
    plane_R = rho * R / np.pi
    on_cake = cv2.GaussianBlur(region[y0:y1, x0:x1].astype(np.float32), (0, 0), 1.5)[:, :, None]
    background = crop_lin + strength * on_cake * (plane_R - plane_E)
    composite_crop = mask * obj + (1 - mask) * background
    # flames bloom a little (they're brighter than the photo can show)
    composite_crop += cv2.GaussianBlur(emit, (0, 0), max(2, (x1 - x0) / 80)) * 0.5

    out = lin.copy()
    out[y0:y1, x0:x1] = composite_crop
    layers = {
        "box": (y0, y1, x0, x1),
        "object": obj,
        "mask": mask[:, :, 0],
        "plane_E": plane_E,
        "plane_R": plane_R,
        "shadow_ratio": luminance(R) / luminance(np.broadcast_to(E, R.shape)),
    }
    return out, layers


def insert_objects(
    cake,
    toppers,
    azimuth=None,
    elevation=None,
    softness=0.5,
    strength=1.0,
    brightness=1.0,
    fov=55.0,
    mesh_text=None,
    light_from=None,
    return_layers=False,
):
    """
    :param cake: BGR uint8 top-down cake photo (plain, frosted or traced)
    :param toppers: [Topper]
    :param azimuth: key light direction, degrees clockwise from the top of the photo; None = estimate
    :param elevation: key light height above the cake top, degrees; None = default
    :param softness: 0 = hard shadows, 1 = very soft
    :param strength: differential-rendering constant c (shadow/glow strength)
    :param brightness: scales the estimated lighting on the toppers
    :param fov: camera field of view across the longer side, degrees
    :param mesh_text: contents of an uploaded .obj (used by kind "mesh")
    :param light_from: optional BGR photo to estimate the light from - the plain cake, when
        `cake` has synthetic frosting whose shading came from a different photo
    :return: (BGR uint8 composite at working resolution, Light)
    """
    cake = resize_max(cake, WORK_MAX)
    lin = srgb_to_linear(cake).astype(np.float64)
    region = cake_mask(cake)
    if light_from is not None and azimuth is None:
        ref = cv2.resize(light_from, (cake.shape[1], cake.shape[0]), interpolation=cv2.INTER_AREA)
        ref_lin = srgb_to_linear(ref).astype(np.float64)
        azimuth = estimate_light(ref_lin, cake_mask(ref)).azimuth
        light = estimate_light(lin, region, azimuth, elevation, brightness)
        light.estimated = True
    else:
        light = estimate_light(lin, region, azimuth, elevation, brightness)
    cam = Camera(cake.shape[1], cake.shape[0], fov)
    kinds = {}
    if any(t.kind == "mesh" for t in toppers):
        if not mesh_text:
            raise ValueError("upload an .obj file to insert a custom mesh")
        parsed = parse_obj(mesh_text, "#ffffff")
        kinds["mesh"] = lambda color: [
            Mesh(m.V, m.F, m.uv, Material(hex_to_linear(color), 0.5, spec=0.5), m.proxy) for m in parsed
        ]
    out, layers = render_toppers(lin, toppers, light, cam, region, softness, strength, kinds)
    # only the crop changed: paste it back (rounded) so every other pixel is bit-identical
    y0, y1, x0, x1 = layers["box"]
    result = cake.copy()
    result[y0:y1, x0:x1] = to_uint8(np.rint(linear_to_srgb(out[y0:y1, x0:x1])))
    if return_layers:
        return result, light, layers, region
    return result, light
