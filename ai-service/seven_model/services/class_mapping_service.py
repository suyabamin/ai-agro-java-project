"""Verified canonical label mapping across V3.1, V2.5, V2.6, and diagnostic models."""

from typing import Optional

# Canonical V3.1 labels mapped from verified alias labels in V2.5 / V2.6.
RICE_TOMATO_ALIASES = {
    "Rice__Brown_Spot": "Rice__Brown_Spot",
    "Rice__Brown_spot": "Rice__Brown_Spot",
    "Rice__Healthy": "Rice__Healthy",
    "Rice__Rice_Blast": "Rice__Rice_Blast",
    "Rice__Blast": "Rice__Rice_Blast",
    "Tomato__Healthy": "Tomato__Healthy",
    "Tomato__Septoria_Leaf_Spot": "Tomato__Septoria_Leaf_Spot",
    "Tomato__Verticillium_Wilt": "Tomato__Verticillium_Wilt",
}

V3_1_RICE_CLASSES = frozenset(["Rice__Brown_Spot", "Rice__Healthy", "Rice__Rice_Blast"])
V3_1_TOMATO_CLASSES = frozenset(["Tomato__Healthy", "Tomato__Septoria_Leaf_Spot", "Tomato__Verticillium_Wilt"])


def extract_crop_from_class(class_name: str) -> Optional[str]:
    if not class_name or "__" not in class_name:
        return None
    return class_name.split("__", 1)[0].strip()


def to_canonical_v31_label(class_name: str, crop: str) -> Optional[str]:
    """Return canonical V3.1 disease label if and only if genuinely overlapping."""
    canonical = RICE_TOMATO_ALIASES.get(class_name)
    if canonical is None:
        return None
    if crop == "Rice" and canonical in V3_1_RICE_CLASSES:
        return canonical
    if crop == "Tomato" and canonical in V3_1_TOMATO_CLASSES:
        return canonical
    return None
