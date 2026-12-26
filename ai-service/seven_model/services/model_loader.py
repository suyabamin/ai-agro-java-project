"""Startup-once TFLite interpreter loader with name-based output tensor resolution."""

import json
import os
import pathlib
import threading
import time
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional

import numpy as np
from ai_edge_litert.interpreter import Interpreter

REGISTRY_PATH = pathlib.Path(__file__).resolve().parents[1] / "config" / "model_registry.json"


def _parse_bool_env(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None or raw.strip() == "":
        return default
    return raw.strip().lower() in ("1", "true", "yes", "on")


Tuple_Dict = tuple[Dict[str, np.ndarray], float]


@dataclass
class LoadedModel:
    config: Dict[str, Any]
    enabled: bool = False
    loaded: bool = False
    load_error: Optional[str] = None
    interpreter: Any = None
    input_index: int = -1
    output_indices_by_role: Dict[str, int] = field(default_factory=dict)
    class_names: Any = None
    metadata: Dict[str, Any] = field(default_factory=dict)
    load_time_ms: float = 0.0
    lock: threading.Lock = field(default_factory=threading.Lock)

    @property
    def model_id(self) -> str:
        return self.config["model_id"]

    @property
    def voting_enabled(self) -> bool:
        return bool(self.config.get("voting_enabled", False)) and self.enabled and self.loaded

    @property
    def diagnostic_only(self) -> bool:
        return bool(self.config.get("diagnostic_only", False))

    @property
    def class_count(self) -> Any:
        if isinstance(self.class_names, list):
            return len(self.class_names)
        if isinstance(self.class_names, dict):
            return {k: len(v) for k, v in self.class_names.items() if isinstance(v, list)}
        return 0

    def run_raw(self, batch_tensor: np.ndarray) -> Tuple_Dict:
        if not self.loaded or self.interpreter is None:
            raise RuntimeError(f"Model '{self.model_id}' is not loaded.")
        t0 = time.perf_counter()
        with self.lock:
            self.interpreter.set_tensor(self.input_index, batch_tensor)
            self.interpreter.invoke()
            outputs = {
                role: self.interpreter.get_tensor(idx)[0].copy()
                for role, idx in self.output_indices_by_role.items()
            }
        return outputs, (time.perf_counter() - t0) * 1000.0


class ModelRegistryManager:
    def __init__(self, registry_path: pathlib.Path = REGISTRY_PATH):
        self.registry_path = registry_path
        self.raw_registry: Dict[str, Any] = json.loads(registry_path.read_text(encoding="utf-8"))
        base_env = self.raw_registry.get("models_base_dir_env", "AGROAI_MODELS_BASE_DIR")
        self.base_dir = pathlib.Path(
            os.getenv(base_env) or self.raw_registry.get("default_models_base_dir", "")
        )
        self.models: Dict[str, LoadedModel] = {}
        self._load_all()

    def _load_all(self) -> None:
        for cfg in self.raw_registry.get("models", []):
            mid = cfg["model_id"]
            enabled = _parse_bool_env(cfg.get("enabled_env", ""), bool(cfg.get("enabled_default", False)))
            lm = LoadedModel(config=cfg, enabled=enabled)
            self.models[mid] = lm
            if not enabled:
                continue
            self._load_one(lm)

    def _load_one(self, lm: LoadedModel) -> None:
        t0 = time.perf_counter()
        try:
            folder = self.base_dir / lm.config["folder_path"]
            model_path = folder / lm.config["model_file"]
            class_path = folder / lm.config["class_names_file"]
            meta_path = folder / lm.config["metadata_file"]
            if not model_path.is_file():
                raise FileNotFoundError(f"Model file missing: {lm.config['folder_path']}/{lm.config['model_file']}")
            if class_path.is_file():
                lm.class_names = json.loads(class_path.read_text(encoding="utf-8"))
            if meta_path.is_file():
                lm.metadata = json.loads(meta_path.read_text(encoding="utf-8"))

            interp = Interpreter(model_path=str(model_path))
            interp.allocate_tensors()
            inputs = interp.get_input_details()
            outputs = interp.get_output_details()
            lm.input_index = int(inputs[0]["index"])

            # Resolve output indices strictly by tensor NAME (never assumed list order).
            name_to_idx = {d["name"]: int(d["index"]) for d in outputs}
            for role, tensor_name in lm.config.get("output_mapping", {}).items():
                if tensor_name not in name_to_idx:
                    raise KeyError(f"Output tensor '{tensor_name}' for role '{role}' not found in {list(name_to_idx.keys())}")
                lm.output_indices_by_role[role] = name_to_idx[tensor_name]

            lm.interpreter = interp
            lm.loaded = True
            lm.load_time_ms = (time.perf_counter() - t0) * 1000.0
        except Exception as exc:
            lm.loaded = False
            lm.load_error = str(exc)

    def loaded_ids(self) -> List[str]:
        return [mid for mid, m in self.models.items() if m.loaded]

    def disabled_ids(self) -> List[str]:
        return [mid for mid, m in self.models.items() if not m.enabled]

    def failed_ids(self) -> List[str]:
        return [mid for mid, m in self.models.items() if m.enabled and not m.loaded]

    def supported_crops(self) -> List[str]:
        crops = set()
        for m in self.models.values():
            if m.loaded and not m.diagnostic_only:
                crops.update(m.config.get("supported_crops", []))
        return sorted(crops)
