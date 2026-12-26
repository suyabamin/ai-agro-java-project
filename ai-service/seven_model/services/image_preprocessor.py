"""Model-specific image validation and preprocessing (preserves 0-255 float32 when required)."""

from typing import Any, Dict, Tuple
import cv2
import numpy as np

MAX_IMAGE_BYTES = 8 * 1024 * 1024
MIN_SIDE = 32
MAX_SIDE = 10000


class InvalidImageError(ValueError):
    """Raised when uploaded bytes are not a valid, supported leaf image."""


def _sniff_mime(data: bytes) -> str:
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    raise InvalidImageError("Unsupported image format. Upload PNG, JPEG, or WebP.")


def decode_and_validate_image(image_bytes: bytes) -> np.ndarray:
    if not image_bytes:
        raise InvalidImageError("Image file is empty.")
    if len(image_bytes) > MAX_IMAGE_BYTES:
        raise InvalidImageError("Image exceeds maximum size limit of 8 MB.")
    _sniff_mime(image_bytes)
    buf = np.frombuffer(image_bytes, dtype=np.uint8)
    bgr = cv2.imdecode(buf, cv2.IMREAD_COLOR)
    if bgr is None or bgr.size == 0:
        raise InvalidImageError("Image bytes could not be decoded.")
    h, w = bgr.shape[:2]
    if min(w, h) < MIN_SIDE or max(w, h) > MAX_SIDE:
        raise InvalidImageError(f"Image dimensions ({w}x{h}) are outside allowed bounds.")
    rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
    return rgb


def preprocess_for_model(rgb: np.ndarray, preprocessing_cfg: Dict[str, Any]) -> np.ndarray:
    """
    Build [1, H, W, 3] float32 input tensor according to the model's verified preprocessing config.
    NEVER divides by 255 when divide_by_255 is False.
    """
    size = preprocessing_cfg.get("size", [224, 224])
    target_w, target_h = int(size[0]), int(size[1])
    resized = cv2.resize(rgb, (target_w, target_h), interpolation=cv2.INTER_LINEAR)
    tensor = resized.astype(np.float32)
    if bool(preprocessing_cfg.get("divide_by_255", False)):
        tensor = tensor / 255.0
    return np.expand_dims(tensor, axis=0)


def validate_and_preprocess(image_bytes: bytes, preprocessing_cfg: Dict[str, Any]) -> Tuple[np.ndarray, Tuple[int, int]]:
    rgb = decode_and_validate_image(image_bytes)
    h, w = rgb.shape[:2]
    return preprocess_for_model(rgb, preprocessing_cfg), (w, h)
