import json
import pathlib
import sys
import numpy as np
import cv2
import pytest
from fastapi.testclient import TestClient

AI_SERVICE_ROOT = pathlib.Path(__file__).resolve().parents[2]
if str(AI_SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(AI_SERVICE_ROOT))

from seven_model import app as seven_app
from seven_model.services.class_mapping_service import to_canonical_v31_label
from seven_model.services.image_preprocessor import preprocess_for_model
from seven_model.services.model_loader import ModelRegistryManager


def _make_png_bytes(seed: int = 42, size: int = 224) -> bytes:
    rng = np.random.default_rng(seed)
    img = rng.integers(0, 256, size=(size, size, 3), dtype=np.uint8)
    ok, buf = cv2.imencode(".png", img)
    assert ok
    return buf.tobytes()


@pytest.fixture(scope="module")
def manager():
    return ModelRegistryManager()


@pytest.fixture(scope="module")
def client():
    return TestClient(seven_app.app)


def test_registry_discovers_all_seven_models_and_loads_defaults(manager):
    assert len(manager.models) == 7
    assert set(manager.models.keys()) == {"v3_1", "v2_6", "v2_5", "v2_9", "v3_0", "v2_8", "v2_7_a"}
    assert "v3_1" in manager.loaded_ids()
    assert "v2_6" in manager.loaded_ids()
    assert "v2_5" in manager.loaded_ids()
    for diag_id in ("v2_9", "v3_0", "v2_8", "v2_7_a"):
        assert diag_id in manager.disabled_ids()
        assert manager.models[diag_id].diagnostic_only is True
        assert manager.models[diag_id].voting_enabled is False


def test_v31_output_tensor_mapping_by_name(manager):
    v31 = manager.models["v3_1"]
    assert v31.loaded is True
    assert set(v31.output_indices_by_role.keys()) == {"crop", "gate", "rice", "tomato"}


def test_preprocessor_preserves_0_255_float32_range():
    rgb = np.full((300, 300, 3), 200, dtype=np.uint8)
    tensor = preprocess_for_model(rgb, {"size": [224, 224], "divide_by_255": False})
    assert tensor.shape == (1, 224, 224, 3)
    assert tensor.dtype == np.float32
    assert float(tensor.mean()) == pytest.approx(200.0, abs=1e-3)


def test_canonical_class_mapping_handles_aliases_and_non_overlapping_labels():
    assert to_canonical_v31_label("Rice__Blast", "Rice") == "Rice__Rice_Blast"
    assert to_canonical_v31_label("Rice__Brown_spot", "Rice") == "Rice__Brown_Spot"
    assert to_canonical_v31_label("Tomato__Healthy", "Tomato") == "Tomato__Healthy"
    assert to_canonical_v31_label("Tomato__Leaf_Curl", "Tomato") is None
    assert to_canonical_v31_label("Rice__Blast", "Tomato") is None


def test_health_and_models_endpoints_expose_safe_summary(client):
    h = client.get("/health")
    assert h.status_code == 200
    body = h.json()
    assert body["status"] == "UP"
    assert "v3_1" in body["loaded_models"]
    assert "v2_9" in body["disabled_models"]
    assert "D:\\" not in json.dumps(body)

    m = client.get("/models")
    assert m.status_code == 200
    models = m.json()
    assert len(models) == 7
    assert "D:\\" not in json.dumps(models)


def test_invalid_image_returns_400(client):
    resp = client.post("/predict", files={"file": ("bad.txt", b"not-an-image", "text/plain")})
    assert resp.status_code == 400


def test_real_model_inference_random_noise_and_other_crop(client):
    png = _make_png_bytes(7)
    # Default V3.1 route (may reject random noise — verify contract strictly!)
    r_auto = client.post("/predict", files={"file": ("leaf.png", png, "image/png")})
    assert r_auto.status_code == 200
    data = r_auto.json()
    if data["rejected"]:
        assert data["disease"] is None
        assert data["confidence"] == 0.0
        assert data["top3"] == []
    else:
        assert data["crop"] in ("Rice", "Tomato")
        assert all(item["class"].startswith(data["crop"] + "__") for item in data["top3"])

    # Explicit non-Rice/Tomato crop uses V2.6 and restricts classes strictly to that crop.
    r_mango = client.post(
        "/predict",
        files={"file": ("mango.png", png, "image/png")},
        data={"selected_crop": "Mango"},
    )
    assert r_mango.status_code == 200
    mango = r_mango.json()
    assert mango["crop"] == "Mango"
    assert mango["experimental_warning"]
    assert all(item["class"].startswith("Mango__") for item in mango["top3"])


WORKTREE_ROOT = AI_SERVICE_ROOT.parent


def test_real_non_leaf_images_are_rejected_without_supporting_models(client):
    cases = [
        ("agroai_field_history_dashboard_ui.jpg", "image/jpeg"),
        ("skills/unslop/references/refs/beacon-engraving.webp", "image/webp"),
        ("skills/unslop/references/refs/meadow-3d.webp", "image/webp"),
        ("frontend/src/assets/landing/hero-agriculture.jpg", "image/jpeg"),
        ("frontend/src/assets/landing/paddy-harvest.jpg", "image/jpeg"),
    ]
    for rel, mime in cases:
        img_path = WORKTREE_ROOT / rel
        if not img_path.is_file():
            pytest.skip(f"Fixture not present: {rel}")
        resp = client.post("/predict", files={"file": (img_path.name, img_path.read_bytes(), mime)})
        assert resp.status_code == 200
        body = resp.json()
        assert body["rejected"] is True, f"Expected rejection for {rel}, got {body}"
        assert body["crop"] is None
        assert body["disease"] is None
        assert body["confidence"] == 0.0
        assert body["top3"] == []
        assert 0.0 <= body["gate_unknown_prob"] <= 1.0
        assert body["gate_unknown_prob"] >= body["threshold"]
        assert [v["model_id"] for v in body["model_votes"]] == ["v3_1"]


def test_aerial_crop_field_known_ood_baseline_contract(client):
    # Documents current V3.1 OOD limitation on wide green canopy scenes (no threshold/weight hack applied).
    img_path = WORKTREE_ROOT / "frontend/src/assets/login/aerial-crop-field.jpg"
    if not img_path.is_file():
        pytest.skip("aerial-crop-field.jpg not present")
    resp = client.post("/predict", files={"file": (img_path.name, img_path.read_bytes(), "image/jpeg")})
    assert resp.status_code == 200
    body = resp.json()
    assert 0.0 <= body["gate_unknown_prob"] <= 1.0
    assert body["ensemble_used"] is False


def test_supporting_models_never_run_or_override_when_primary_rejects(monkeypatch):
    from seven_model.services import ensemble_service

    called = {"supporting": False}

    def fake_gate(_model, _rgb):
        return (
            {
                "crop": "Tomato",
                "crop_confidence": 0.99,
                "unknown_prob": 0.95,
                "threshold": 0.26049057063460507,
                "rejected": True,
                "top3": [("Tomato__Healthy", 0.99)],
            },
            12.0,
        )

    def fail_if_called(*_args, **_kwargs):
        called["supporting"] = True
        raise AssertionError("Supporting model must never execute when V3.1 rejects!")

    monkeypatch.setattr(ensemble_service, "_run_hierarchical_gated", fake_gate)
    monkeypatch.setattr(ensemble_service, "_run_flat_crop_restricted", fail_if_called)

    mgr = ModelRegistryManager()
    res = ensemble_service.predict_image(mgr, _make_png_bytes(11))
    assert called["supporting"] is False
    assert res.rejected is True
    assert res.crop is None
    assert res.disease is None
    assert res.top3 == []
    assert [v.model_id for v in res.model_votes] == ["v3_1"]


def test_unsupported_crop_returns_400(client):
    resp = client.post(
        "/predict",
        files={"file": ("leaf.png", _make_png_bytes(13), "image/png")},
        data={"selected_crop": "Wheat"},
    )
    assert resp.status_code == 400


def test_v31_unavailable_returns_503_without_fallback(monkeypatch):
    from importlib import reload

    monkeypatch.setenv("AGROAI_ENABLE_MODEL_V3_1", "false")
    reload(seven_app)
    with TestClient(seven_app.app) as c:
        resp = c.post("/predict", files={"file": ("leaf.png", _make_png_bytes(15), "image/png")})
        assert resp.status_code == 503
    monkeypatch.delenv("AGROAI_ENABLE_MODEL_V3_1", raising=False)
    reload(seven_app)
