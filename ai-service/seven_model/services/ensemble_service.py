"""Safe hierarchical multi-model ensemble engine (V3.1 primary gate + supporting votes)."""

import time
from typing import Dict, List, Optional, Tuple
import numpy as np

from seven_model.schemas.prediction import (
    DEFAULT_DISCLAIMER,
    ModelVote,
    PredictionResponse,
    TopPredictionItem,
)
from seven_model.services.class_mapping_service import (
    extract_crop_from_class,
    to_canonical_v31_label,
)
from seven_model.services.image_preprocessor import (
    decode_and_validate_image,
    preprocess_for_model,
)
from seven_model.services.model_loader import LoadedModel, ModelRegistryManager

PRIMARY_MODEL_ID = "v3_1"
DEFAULT_THRESHOLD = 0.26049057063460507


class PrimaryModelUnavailableError(RuntimeError):
    """Raised when V3.1 is required but unavailable."""


class CropMismatchError(ValueError):
    """Raised when explicitly selected crop conflicts with V3.1 identification."""


class UnsupportedCropError(ValueError):
    """Raised when requested crop is not supported by any loaded model."""


def _compute_agreement(primary_label: str, supporting_votes: List[ModelVote]) -> str:
    valid = [v for v in supporting_votes if v.error is None and not v.rejected and v.disease]
    if not valid:
        return "high"
    matches = sum(1 for v in valid if v.disease == primary_label)
    ratio = matches / len(valid)
    if ratio >= 0.75:
        return "high"
    if ratio >= 0.4:
        return "medium"
    return "low"


def _ensure_probs(vec: np.ndarray) -> np.ndarray:
    arr = np.asarray(vec, dtype=np.float64)
    if arr.ndim != 1 or arr.size == 0:
        return arr
    total = float(np.sum(arr))
    if np.all(arr >= 0.0) and np.all(arr <= 1.0) and abs(total - 1.0) <= 1e-3:
        return arr
    shifted = arr - float(np.max(arr))
    exp = np.exp(shifted)
    denom = float(np.sum(exp))
    return exp / denom if denom > 0.0 else arr


def _run_hierarchical_gated(model: LoadedModel, rgb: np.ndarray) -> Tuple[dict, float]:
    tensor = preprocess_for_model(rgb, model.config["preprocessing"])
    outputs, latency_ms = model.run_raw(tensor)
    # V3.1 gate head emits raw logits; normalize to probabilities safely if needed.
    gate_probs = _ensure_probs(outputs["gate"])
    crop_probs = _ensure_probs(outputs["crop"])
    rice_probs = _ensure_probs(outputs["rice"])
    tomato_probs = _ensure_probs(outputs["tomato"])

    gate_labels = model.class_names["gate"]
    crop_labels = model.class_names["crop"]
    unknown_idx = gate_labels.index("unknown")
    unknown_prob = float(gate_probs[unknown_idx])
    threshold = float(model.config.get("threshold") or DEFAULT_THRESHOLD)

    rice_idx = crop_labels.index("Rice")
    tomato_idx = crop_labels.index("Tomato")
    if float(crop_probs[rice_idx]) >= float(crop_probs[tomato_idx]):
        crop = "Rice"
        crop_conf = float(crop_probs[rice_idx])
        probs = rice_probs
        labels = model.class_names["rice"]
    else:
        crop = "Tomato"
        crop_conf = float(crop_probs[tomato_idx])
        probs = tomato_probs
        labels = model.class_names["tomato"]

    order = np.argsort(probs)[::-1]
    top3 = [(labels[int(i)], float(probs[int(i)])) for i in order[:3]]
    return {
        "crop": crop,
        "crop_confidence": crop_conf,
        "unknown_prob": unknown_prob,
        "threshold": threshold,
        "rejected": unknown_prob >= threshold,
        "top3": top3,
    }, latency_ms


def _run_flat_crop_restricted(model: LoadedModel, rgb: np.ndarray, crop: str) -> Tuple[Optional[dict], float]:
    tensor = preprocess_for_model(rgb, model.config["preprocessing"])
    outputs, latency_ms = model.run_raw(tensor)
    probs = outputs["logits"]
    labels: List[str] = model.class_names

    indices = [i for i, lbl in enumerate(labels) if (extract_crop_from_class(lbl) or "").lower() == crop.lower()]
    if not indices:
        return None, latency_ms
    sub_probs = np.array([float(probs[i]) for i in indices], dtype=np.float32)
    s = float(np.sum(sub_probs))
    if s > 0:
        sub_probs = sub_probs / s
    order = np.argsort(sub_probs)[::-1]
    top3 = [(labels[indices[int(k)]], float(sub_probs[int(k)])) for k in order[:3]]
    return {"crop": crop, "top3": top3}, latency_ms


def predict_image(
    manager: ModelRegistryManager,
    image_bytes: bytes,
    selected_crop: Optional[str] = None,
) -> PredictionResponse:
    t_start = time.perf_counter()
    rgb = decode_and_validate_image(image_bytes)
    crop_choice = selected_crop.strip() if selected_crop and selected_crop.strip() else None
    if crop_choice and crop_choice.lower() in ("auto", "auto detect", "auto_detect"):
        crop_choice = None

    # Non-Rice/Tomato explicit crop route -> V2.6 (with optional V2.5 support for Jute/Mango)
    if crop_choice and crop_choice.lower() not in ("rice", "tomato"):
        v26 = manager.models.get("v2_6")
        if v26 is None or not v26.loaded:
            raise UnsupportedCropError(f"Crop '{crop_choice}' requires model v2_6, which is not loaded.")
        supported = [c for c in v26.config.get("supported_crops", []) if c.lower() == crop_choice.lower()]
        if not supported:
            raise UnsupportedCropError(f"Unsupported crop: '{crop_choice}'.")
        canonical_crop = supported[0]
        res, lat = _run_flat_crop_restricted(v26, rgb, canonical_crop)
        if not res or not res["top3"]:
            raise UnsupportedCropError(f"No verified classes found for crop '{canonical_crop}'.")
        top_label, top_conf = res["top3"][0]
        votes = [
            ModelVote(
                model_id="v2_6",
                crop=canonical_crop,
                disease=top_label,
                confidence=top_conf,
                weight=float(v26.config.get("reliability_weight", 0.1)),
                rejected=False,
                latency_ms=round(lat, 2),
            )
        ]
        # Optional supporting vote from v2_5 for Jute/Mango only
        v25 = manager.models.get("v2_5")
        if v25 and v25.loaded and canonical_crop in ("Jute", "Mango"):
            try:
                r25, lat25 = _run_flat_crop_restricted(v25, rgb, canonical_crop)
                if r25 and r25["top3"]:
                    votes.append(
                        ModelVote(
                            model_id="v2_5",
                            crop=canonical_crop,
                            disease=r25["top3"][0][0],
                            confidence=r25["top3"][0][1],
                            weight=float(v25.config.get("reliability_weight", 0.15)),
                            latency_ms=round(lat25, 2),
                        )
                    )
            except Exception as exc:
                votes.append(ModelVote(model_id="v2_5", error=str(exc)))
        return PredictionResponse(
            crop=canonical_crop,
            crop_confidence=1.0,
            disease=top_label,
            confidence=top_conf,
            top3=[TopPredictionItem(**{"class": lbl, "confidence": conf}) for lbl, conf in res["top3"]],
            rejected=False,
            gate_unknown_prob=0.0,
            threshold=DEFAULT_THRESHOLD,
            agreement_level=_compute_agreement(top_label, votes[1:]),
            ensemble_used=False,
            experimental_warning="পরীক্ষামূলক এবং কম নির্ভরযোগ্য মডেল (V2.6 external Top-1: 30.85%)। বিশেষজ্ঞের সাথে পরামর্শ করুন।",
            model_votes=votes,
            latency_ms=round((time.perf_counter() - t_start) * 1000.0, 2),
            message=f"Experimental V2.6 screening for {canonical_crop}.",
            disclaimer=DEFAULT_DISCLAIMER,
        )

    # Primary Rice/Tomato route -> V3.1 runs FIRST (mandatory gate).
    v31 = manager.models.get(PRIMARY_MODEL_ID)
    if v31 is None or not v31.loaded:
        raise PrimaryModelUnavailableError("Primary model v3_1 is unavailable; Rice/Tomato inference is blocked.")

    primary_res, v31_lat = _run_hierarchical_gated(v31, rgb)
    votes: List[ModelVote] = [
        ModelVote(
            model_id="v3_1",
            crop=primary_res["crop"],
            disease=None if primary_res["rejected"] else primary_res["top3"][0][0],
            confidence=0.0 if primary_res["rejected"] else primary_res["top3"][0][1],
            weight=1.0,
            rejected=primary_res["rejected"],
            latency_ms=round(v31_lat, 2),
        )
    ]

    if primary_res["rejected"]:
        return PredictionResponse(
            crop=None,
            crop_confidence=0.0,
            disease=None,
            confidence=0.0,
            top3=[],
            rejected=True,
            gate_unknown_prob=primary_res["unknown_prob"],
            threshold=primary_res["threshold"],
            agreement_level="low",
            ensemble_used=False,
            model_votes=votes,
            latency_ms=round((time.perf_counter() - t_start) * 1000.0, 2),
            message="ছবিটি ধান বা টমেটো পাতার স্পষ্ট ছবি হিসেবে শনাক্ত করা যায়নি। অনুগ্রহ করে পাতার একটি পরিষ্কার ছবি আপলোড করুন।",
            disclaimer=DEFAULT_DISCLAIMER,
        )

    identified_crop = primary_res["crop"]
    if crop_choice and crop_choice.lower() != identified_crop.lower():
        raise CropMismatchError(
            f"Selected crop '{crop_choice}' conflicts with V3.1 identified crop '{identified_crop}'."
        )

    # Supporting models (V2.5 & V2.6) — mapped strictly to canonical V3.1 labels; never override V3.1.
    supporting_votes: List[ModelVote] = []
    for sup_id in ("v2_5", "v2_6"):
        sup = manager.models.get(sup_id)
        if not sup or not sup.voting_enabled:
            continue
        try:
            sup_res, sup_lat = _run_flat_crop_restricted(sup, rgb, identified_crop)
            if sup_res and sup_res["top3"]:
                raw_lbl, raw_conf = sup_res["top3"][0]
                mapped = to_canonical_v31_label(raw_lbl, identified_crop)
                vote = ModelVote(
                    model_id=sup_id,
                    crop=identified_crop,
                    disease=mapped,
                    confidence=raw_conf if mapped else 0.0,
                    weight=float(sup.config.get("reliability_weight", 0.0)) if mapped else 0.0,
                    latency_ms=round(sup_lat, 2),
                )
                supporting_votes.append(vote)
                votes.append(vote)
        except Exception as exc:
            votes.append(ModelVote(model_id=sup_id, error=str(exc)))

    primary_label, primary_conf = primary_res["top3"][0]
    agreement = _compute_agreement(primary_label, supporting_votes)
    # Without validation-calibrated probabilities, V3.1 remains the authoritative final prediction.
    return PredictionResponse(
        crop=identified_crop,
        crop_confidence=primary_res["crop_confidence"],
        disease=primary_label,
        confidence=primary_conf,
        top3=[TopPredictionItem(**{"class": lbl, "confidence": conf}) for lbl, conf in primary_res["top3"]],
        rejected=False,
        gate_unknown_prob=primary_res["unknown_prob"],
        threshold=primary_res["threshold"],
        agreement_level=agreement,
        ensemble_used=False,
        model_votes=votes,
        latency_ms=round((time.perf_counter() - t_start) * 1000.0, 2),
        message="V3.1 primary prediction with supporting diagnostic votes (uncalibrated raw averaging disabled).",
        disclaimer=DEFAULT_DISCLAIMER,
    )
