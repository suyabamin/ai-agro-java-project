# AgroAI — Disease Detection Benchmark Comparison

**Date:** 2026-11-30  
**Test Image:** `frontend/src/assets/landing/disease-leaf-scan.jpg` (`779.3 KB` JPEG)  
**Runtime:** `ai_edge_litert` with XNNPACK CPU delegate on Windows 11

---

## 1. End-to-End `DiseaseDetectionService.predict()` Comparison

| Configuration | Sequential Mean | Sequential P50 | Sequential P95 | Sequential Throughput | Concurrent 4w Mean | Concurrent 4w Throughput | Working Set | Peak WS | Private Mem | Decision |
|---|---|---|---|---|---|---|---|---|---|---|
| `num_threads=1` (Baseline) | `82.17 ms` | `81.43 ms` | `96.54 ms` | `12.17 req/s` | `222.07 ms` | `16.98 req/s` | `101.3 MB` | `126.3 MB` | `296.2 MB` | Baseline |
| `num_threads=2` | `72.37 ms` | `66.17 ms` | `129.61 ms` | `13.82 req/s` | `169.13 ms` | `22.75 req/s` | `100.4 MB` | `126.8 MB` | `295.2 MB` | Superseded |
| **`num_threads=4` (Selected)** | **`63.69 ms`** | **`61.74 ms`** | **`81.92 ms`** | **`15.70 req/s`** | **`131.65 ms`** | **`29.32 req/s`** | **`100.2 MB`** | **`127.1 MB`** | **`295.1 MB`** | **KEEP** |
| Bounded Pool (`2 × 1 thread`) | — | — | — | — | `143.22 ms` | `27.09 req/s` | `149.4 MB` | `163.2 MB` | `328.5 MB` | REVERT |

### Post-Change Verification (`DiseaseDetectionService()` Default `TFLITE_NUM_THREADS=4`)
- **Sequential (40 runs):** `mean=72.19 ms`, `p50=71.46 ms`, `p95=88.60 ms`
- **Concurrent 4-worker (40 runs):** `throughput=20.69 req/s`

---

## 2. Cold-Start Comparison

| Configuration | Model Load + `allocate_tensors()` | First Inference | Total Cold Start |
|---|---|---|---|
| `num_threads=1` | `108.02 ms` | `104.86 ms` | `212.88 ms` |
| `num_threads=2` | `68.21 ms` | `76.28 ms` | `144.49 ms` |
| `num_threads=4` | `81.25 ms` | `73.29 ms` | `154.54 ms` |

*(Startup warmup in `ai-service/app/main.py` eliminates cold-start latency on live requests.)*

---

## 3. Accuracy & Quantization Benchmarks

| Metric / Variant | Status | Notes |
|---|---|---|
| Overall Accuracy / Macro F1 / Per-Class Metrics | **UNVERIFIED / NOT EVALUABLE** | No labeled validation dataset exists in the repository. |
| FP16 (`8.33 MB`) vs FP32 (`15.76 MB`) | **PARTIAL** | Synthetic probe parity only in `conversion_report.json`; real leaf accuracy unverified. |
| Dynamic-Range / Full INT8 | **BLOCKED** | No representative calibration/evaluation dataset available. |
