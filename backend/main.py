import os

import cv2
from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response

from edges import OutlineMode, extract_outline, outline_to_rgba
from fill import apply_fills, parse_fills
from frosting import TEXTURES, Texture, apply_frosting
from imaging import decode, encode_png, to_mask
from insertion import KINDS, insert_objects, parse_toppers
from trace_blend import METHODS, Method, trace_outline

load_dotenv()

app = FastAPI(title="Cake Planner API")

origins = os.environ.get("ALLOWED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in origins if o.strip()],
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Outline-Mode", "X-Light-Azimuth", "X-Light-Elevation"],
)


async def read_upload(upload: UploadFile, flags=cv2.IMREAD_COLOR):
    img = decode(await upload.read(), flags)
    if img is None:
        raise HTTPException(400, f"could not decode image {upload.filename!r}")
    return img


def png_response(img):
    return Response(content=encode_png(img), media_type="image/png")


@app.get("/")
def health():
    return {"status": "ok", "trace_methods": METHODS, "frosting_textures": TEXTURES, "object_kinds": KINDS}


@app.post("/edges")
async def edges(
    image: UploadFile = File(...),
    mode: OutlineMode = Form("auto"),
    detail: float = Form(0.5),
    smoothing: int = Form(5),
    min_length: int = Form(20),
):
    """
    Reference image -> outline PNG (black centerlines, transparent background, cropped).
    The `X-Outline-Mode` header says which mode ran ("edges" or "lineart") when mode=auto.
    """
    img = await read_upload(image, cv2.IMREAD_UNCHANGED)
    lines, used_mode = extract_outline(img, mode=mode, detail=detail, smoothing=smoothing, min_length=min_length)
    if not lines.any():
        raise HTTPException(422, "no lines found - try raising detail")
    response = png_response(outline_to_rgba(lines))
    response.headers["X-Outline-Mode"] = used_mode
    return response


@app.post("/trace")
async def trace(
    cake: UploadFile = File(...),
    mask: UploadFile = File(..., description="PNG same aspect as cake; alpha (or gray) 255 = outline"),
    method: Method = Form("transfer+mixed"),
    patch_size: int = Form(9),
    overlap: int = Form(3),
    tol: int = Form(5),
    alpha: float = Form(0.3),
    depth: float = Form(1.0),
    width: int = Form(3),
):
    """Cake photo + placed outline mask -> cake with the outline traced into the frosting."""
    if not 3 <= patch_size <= 41:
        raise HTTPException(400, "patch_size must be 3..41")
    if not 1 <= width <= 15:
        raise HTTPException(400, "width must be 1..15")

    cake_img = await read_upload(cake)
    mask_img = to_mask(await read_upload(mask, cv2.IMREAD_UNCHANGED))

    try:
        out = trace_outline(
            cake_img,
            mask_img,
            method=method,
            patch_size=patch_size,
            overlap=overlap,
            tol=tol,
            alpha=alpha,
            depth=depth,
            width=width,
        )
    except ValueError as e:
        raise HTTPException(422, str(e))
    return png_response(out)


@app.post("/frost")
async def frost(
    cake: UploadFile = File(...),
    color: str = Form("#f6d5e0", pattern=r"^#[0-9a-fA-F]{6}$"),
    texture: Texture = Form("buttercream"),
    depth: float = Form(1.0),
    scale: float = Form(1.0),
    seed: int = Form(0),
):
    """Plain top-down cake photo -> cake top covered in frosting of `color` and `texture`."""
    if not 0 <= depth <= 3:
        raise HTTPException(400, "depth must be 0..3")
    if not 0.3 <= scale <= 3:
        raise HTTPException(400, "scale must be 0.3..3")
    cake_img = await read_upload(cake)
    try:
        out = apply_frosting(cake_img, color=color, texture=texture, depth=depth, scale=scale, seed=seed)
    except ValueError as e:
        raise HTTPException(422, str(e))
    return png_response(out)


@app.post("/fill")
async def fill(
    cake: UploadFile = File(...),
    fills: str = Form(
        ..., description="JSON list of {x, y, color, texture, depth?, seed?}; x, y = click as image fractions"
    ),
    mask: UploadFile | None = File(
        None, description="placed outline (same as /trace); omit to fill the whole cake top"
    ),
    gap: int = Form(4),
    width: int = Form(3),
):
    """Cake photo + outline + click points -> each clicked area inside the outline frosted in its colour/texture."""
    if not 1 <= gap <= 15:
        raise HTTPException(400, "gap must be 1..15")
    if not 1 <= width <= 15:
        raise HTTPException(400, "width must be 1..15")
    cake_img = await read_upload(cake)
    mask_img = to_mask(await read_upload(mask, cv2.IMREAD_UNCHANGED)) if mask is not None else None
    try:
        out = apply_fills(cake_img, mask_img, parse_fills(fills), gap=gap, width=width)
    except ValueError as e:
        raise HTTPException(422, str(e))
    return png_response(out)


@app.post("/insert")
async def insert(
    cake: UploadFile = File(...),
    objects: str = Form(..., description="JSON list of {kind, cx, cy, size, rotation, color}"),
    plain: UploadFile | None = File(None, description="unfrosted photo to estimate the light from"),
    mesh: UploadFile | None = File(None, description=".obj for objects of kind 'mesh'"),
    azimuth: float | None = Form(None),
    elevation: float | None = Form(None),
    softness: float = Form(0.5),
    strength: float = Form(1.0),
    brightness: float = Form(1.0),
    fov: float = Form(55.0),
):
    """
    Cake photo + placed 3D toppers -> cake with the toppers rendered in, lit to match.
    Omit `azimuth` to estimate the light; the light used is returned in the
    `X-Light-Azimuth` / `X-Light-Elevation` headers (degrees).
    """
    if azimuth is not None and not -360 <= azimuth <= 360:
        raise HTTPException(400, "azimuth must be -360..360")
    if elevation is not None and not 10 <= elevation <= 90:
        raise HTTPException(400, "elevation must be 10..90")
    if not 0 <= softness <= 1:
        raise HTTPException(400, "softness must be 0..1")
    if not 0 <= strength <= 2:
        raise HTTPException(400, "strength must be 0..2")
    if not 0.2 <= brightness <= 3:
        raise HTTPException(400, "brightness must be 0.2..3")
    if not 20 <= fov <= 100:
        raise HTTPException(400, "fov must be 20..100")

    cake_img = await read_upload(cake)
    plain_img = await read_upload(plain) if plain is not None else None
    mesh_text = (await mesh.read()).decode("utf-8", errors="replace") if mesh is not None else None
    try:
        toppers = parse_toppers(objects)
        out, light = insert_objects(
            cake_img,
            toppers,
            azimuth=azimuth,
            elevation=elevation,
            softness=softness,
            strength=strength,
            brightness=brightness,
            fov=fov,
            mesh_text=mesh_text,
            light_from=plain_img,
        )
    except ValueError as e:
        raise HTTPException(422, str(e))
    response = png_response(out)
    response.headers["X-Light-Azimuth"] = f"{light.azimuth:.1f}"
    response.headers["X-Light-Elevation"] = f"{light.elevation:.1f}"
    return response
