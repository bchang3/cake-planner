import os

import cv2
from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response

from edges import OutlineMode, extract_outline, outline_to_rgba
from frosting import BLENDS, TEXTURES, Blend, Texture, apply_frosting
from imaging import decode, encode_png, to_mask
from trace_blend import METHODS, Method, trace_outline

load_dotenv()

app = FastAPI(title="Cake Planner API")

origins = os.environ.get("ALLOWED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in origins if o.strip()],
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Outline-Mode"],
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
    return {"status": "ok", "trace_methods": METHODS, "frosting_textures": TEXTURES, "frosting_blends": BLENDS}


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
    blend: Blend = Form("alpha"),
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
        out = apply_frosting(cake_img, color=color, texture=texture, blend=blend, depth=depth, scale=scale, seed=seed)
    except ValueError as e:
        raise HTTPException(422, str(e))
    return png_response(out)
