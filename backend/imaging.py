"""Small image helpers shared by the pipelines and the API."""

import cv2
import numpy as np


def resize_max(img, max_dim, interp=cv2.INTER_AREA):
    """Downscale so the longest side is at most `max_dim` (never upscales)."""
    h, w = img.shape[:2]
    s = max_dim / max(h, w)
    if s >= 1:
        return img
    return cv2.resize(img, (round(w * s), round(h * s)), interpolation=interp)


def flatten_alpha(img, background=255):
    """Return a 3-channel BGR image; RGBA is composited onto `background`, gray is expanded."""
    if img.ndim == 2:
        return cv2.cvtColor(img, cv2.COLOR_GRAY2BGR)
    if img.shape[2] == 4:
        a = img[:, :, 3:4].astype(np.float32) / 255
        rgb = img[:, :, :3].astype(np.float32)
        return (rgb * a + background * (1 - a)).astype(np.uint8)
    return img


def to_mask(img):
    """Single-channel mask from an uploaded image: alpha if present, else grayscale."""
    if img.ndim == 2:
        return img
    if img.shape[2] == 4:
        return img[:, :, 3]
    return cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)


def bbox(mask, pad, shape):
    """(y0, y1, x0, x1) bounding box of a non-empty bool mask, padded and clipped to `shape`."""
    ys, xs = np.nonzero(mask)
    H, W = shape[:2]
    return (
        max(0, ys.min() - pad),
        min(H, ys.max() + pad + 1),
        max(0, xs.min() - pad),
        min(W, xs.max() + pad + 1),
    )


def center_crop(img, center, size):
    """`size` x `size` window around `center` (y, x), shifted to stay inside the image."""
    H, W = img.shape[:2]
    h, w = min(size, H), min(size, W)
    y0 = int(np.clip(center[0] - h // 2, 0, H - h))
    x0 = int(np.clip(center[1] - w // 2, 0, W - w))
    return img[y0 : y0 + h, x0 : x0 + w]


def to_uint8(img):
    return np.clip(img, 0, 255).astype(np.uint8)


def decode(data, flags=cv2.IMREAD_COLOR):
    """Bytes -> image, or None if the bytes aren't a readable image."""
    return cv2.imdecode(np.frombuffer(data, np.uint8), flags)


def encode_png(img):
    ok, buf = cv2.imencode(".png", img)
    if not ok:
        raise ValueError("failed to encode PNG")
    return buf.tobytes()
