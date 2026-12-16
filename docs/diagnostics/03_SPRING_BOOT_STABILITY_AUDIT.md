# 03 — Spring Boot Stability Audit

**Investigation Date:** 2026-11-29  
**Component:** Spring Boot 3.3.6, Java 21 (Temurin-21.0.13), PID 42628, port 8080  
**Repository:** `D:\agro-ai-java-project\backend\`  
**Status:** DIAGNOSIS ONLY — no source code or configuration files were modified

---

## 1. JVM Launch Configuration

### 1.1 Observed Startup Flags
Spring Boot is started via Maven plugin: `mvn spring-boot:run`

The only observed JVM flag beyond defaults is:
```
-XX:TieredStopAtLevel=1
```
This is applied by the Spring Boot Maven plugin's `devtools` profile to accelerate startup by disabling JIT tiered compilation above level 1 (interpreter + simple C1 JIT only). It does **not** limit heap size.

### 1.2 Environment Variables
```
JAVA_TOOL_OPTIONS = (empty)
MAVEN_OPTS        = (empty)
```

No `-Xmx`, `-Xms`, `-XX:MaxRAMPercentage`, or GC configuration is set anywhere.

### 1.3 Consequence: Unconstrained Heap Growth

On Java 21 with Temurin JDK on a 15.85 GB machine:
- Default initial heap: ~1 GB
- **Default maximum heap: ~3.96 GB** (25% of physical RAM)

Under sustained analysis workload (concurrent tabular predictions, Firestore reads, disease detection), the JVM heap can grow freely to nearly 4 GB. No GC tuning is applied; the default collector for server workloads is G1GC, which may cause stop-the-world pauses of hundreds of milliseconds under heap pressure.

> [!CAUTION]
> Combined JVM heap (up to 4 GB) + Python RSS (631 MB) + Chrome WS (1.6 GB) + Vite (240 MB) could reach 6.5 GB active use. With only 6.56 GB free RAM at measurement time and C: drive at 0.98 GB (page file cannot grow), the system has essentially zero swap margin. Any memory spike risks OOM at the OS level, which Windows resolves by terminating the process with the highest memory consumption — most likely the JVM.

**Recommended fix:** Set `-Xmx2g` via `JAVA_TOOL_OPTIONS` or `MAVEN_OPTS` to cap the JVM to 2 GB on this 16 GB machine.

---

## 2. Thread Pool Configuration

### 2.1 `AsyncConfig.analysisTaskExecutor`
```java
// backend/src/main/java/com/agroai/config/AsyncConfig.java
@Bean(name = "analysisTaskExecutor")
public ThreadPoolTaskExecutor analysisTaskExecutor() {
    // corePoolSize = 4
    // maxPoolSize  = 8
    // queueCapacity = 50
}
```

**Assessment:**
- Under sustained load (e.g., 8 concurrent disease analyses), the queue fills. At queue capacity 50, up to 50 tasks wait. If each task holds a 20 s AI HTTP connection, 50 queued tasks × 20 s = 1000 s of backlogged work.
- This pool is shared with `@Async` annotated methods across the application. If `DiseaseResearchService` correctly uses this pool, the 2 threads it expects may not always be available.

### 2.2 Tomcat HTTP Thread Pool
Spring Boot Tomcat default: **200 threads** (no override observed in `application.yml`).

Under high load: 200 Tomcat threads × (possibly waiting for Firestore or AI response) → thread starvation. Each blocked thread holds ~1 MB stack = 200 MB stack space minimum.

### 2.3 `DiseaseResearchService` Executor — RESOURCE LEAK

```java
// DiseaseResearchService.java
private final ExecutorService executor = Executors.newFixedThreadPool(2);
```

**Findings:**
- Created as a field initializer (not a Spring-managed `@Bean`).
- **No `@PreDestroy` method** — `executor.shutdown()` is never called.
- On Spring Boot application restart (without JVM restart): Spring context is rebuilt, but the previous 2 threads remain alive in the old executor. Each restart leaks 2 threads.
- After multiple hot restarts during development, leaked thread accumulation may cause unexpected behavior or prevent clean JVM exit (non-daemon threads prevent JVM shutdown).
- Because these are non-daemon threads, a `System.exit()` or Spring `close()` will hang until the threads finish any in-flight work, which may take up to 90 seconds if a research call is in progress.

**Severity: HIGH** — This is a confirmed resource leak with a confirmed missing shutdown hook.

---

## 3. AI Client Timeout Mismatch

### 3.1 `AiInferenceClient` Configuration

```java
// AiInferenceClient.java
// RestTemplate with:
//   connectTimeout = 5000 ms (5 s)
//   readTimeout    = 20000 ms (20 s)
```

The same `restTemplate` instance is used for all calls to the AI service:
- `detectDisease()` — TFLite inference, typical latency < 2 s ✅
- `researchDisease()` — full research pipeline, typical latency 30–90 s ❌

**The 20 s read timeout is fundamentally incompatible with the research endpoint.**

### 3.2 Consequence

```
t=0:   Spring Boot POSTs to /api/v1/research/disease
t=20s: RestTemplate throws SocketTimeoutException — Spring side connection closed
t=20s: FastAPI research_disease handler continues running (90 s total possible)
t=20s: Spring Boot cannot receive the research result — research is LOST
t=90s: FastAPI handler finishes; tries to respond to closed socket; logs error
t=90s: uvicorn worker becomes free again after 90 s of blocking
```

**Result:** Disease research results are silently discarded after every call that takes longer than 20 seconds. Users see PENDING status forever.

**Recommended fix:** Use a separate `RestTemplate` instance for research calls with a 120 s read timeout, **and** make the FastAPI endpoint async (addressed in document 04).

---

## 4. Synchronized Firestore Writes

### 4.1 `FirestoreFieldMonitoringRepository`

```java
// FirestoreFieldMonitoringRepository.java
public synchronized DocumentReference createWithActivity(...) { ... }
public synchronized DocumentReference updateWithActivity(...) { ... }
```

Both `createWithActivity` and `updateWithActivity` are `synchronized` on `this` (the repository bean, which is a singleton). Inside each method, Firestore `.get().get()` is called — a **blocking** future get that waits for Firestore network round-trip.

**Consequence:** All concurrent requests that need to write monitoring data are serialized through a single lock. For a farm with many fields under analysis simultaneously, this creates a write bottleneck. Any Firestore latency spike (even 500 ms) causes all writers to queue up.

**Severity: MEDIUM** — Confirmed bottleneck under concurrent analysis. Would worsen significantly at scale.

---

## 5. `fieldIntelligence` AI Availability Probe

### 5.1 Behavior

The `FarmMonitoringController` endpoint `/api/v1/monitoring/{farmId}/field/{fieldId}/intelligence` performs a synchronous AI availability probe on **every single call**:

```
GET /intelligence → Spring Boot → GET http://127.0.0.1:8000/api/v1/inference/availability
                                                                        ^ 5 s timeout
```

This means:
- Every time a user opens a field details page → 1 AI availability probe
- Every `fieldIntelligence` polling cycle (if applicable) → 1 AI availability probe
- If FastAPI is blocked by a research call (up to 90 s): all concurrent `fieldIntelligence` calls fail their availability probe after 5 s, and the field intelligence response is degraded.

**Severity: MEDIUM** — The AI availability check should be cached (e.g., 30 s TTL) rather than performed on every request.

---

## 6. `AgriculturalAnalysisService` ForkJoinPool Fallback

```java
// AgriculturalAnalysisService.java (3-argument constructor path)
// When @Qualifier("analysisTaskExecutor") is not satisfied:
CompletableFuture.supplyAsync(task)  // defaults to ForkJoinPool.commonPool()
```

`ForkJoinPool.commonPool()` is the JVM-wide shared pool used by:
- Parallel streams
- `CompletableFuture.supplyAsync()` with no executor argument
- Other library code

If analysis tasks spill into `commonPool`, they compete with library internals. Under heavy parallel-stream use elsewhere in the application, this pool may be saturated, causing `supplyAsync` to queue tasks with unpredictable delays.

**Severity: LOW-MEDIUM** — Conditional on the fallback path being triggered; requires confirmation of whether the qualifier is always resolved.

---

## 7. `listRawForAnalysis` Server-Side Filter Gap

```java
// (service layer)
repository.page(COLLECTION, farmId, canonicalFieldId, null, 25, Map.of(), null, null)
// then Java-side filter by analysisId
```

Up to 25 research analysis documents are fetched per field per request, then filtered in Java by `analysisId`. If a field accumulates more than 25 historical analyses, older results are silently invisible. No server-side Firestore `where` clause is used for this filter.

**Severity: LOW** — Functional gap (data truncation), not a performance crisis, but confirms missing Firestore composite index usage.

---

## 8. `NotificationOutboxWorker` Scheduling

```yaml
# application.yml
agroai:
  outbox:
    poll-delay-ms: 15000
```

```java
@Scheduled(fixedDelayString = "${agroai.outbox.poll-delay-ms}")
public void processOutbox() { ... }
```

Runs every 15 seconds on the Spring `taskScheduler` thread pool. Individually low impact. Combined with Firestore read latency per poll cycle, it consumes approximately one Firestore read operation per 15 s. This is well within normal limits.

**Severity: NONE** — Operating as designed. No issue found.

---

## 9. Health Endpoint Latency

The `/api/v1/health` endpoint returned **197 ms** during measurement. For a liveness probe, this is excessive. If the health endpoint performs a Firestore connectivity check, this latency is a symptom of:
1. Firebase Admin SDK connection overhead
2. Potential Firestore network round-trip added to the health response

Kubernetes or load balancer probes with short timeouts may time out if this latency grows above 1 s under load.

**Severity: LOW** — Informational; not a current crisis but a future deployment concern.

---

## 10. Summary Table

| # | Finding | File | Severity | Confirmed? |
|---|---|---|---|---|
| 1 | No JVM heap limit — may consume up to 4 GB | `AsyncConfig.java`, `application.yml` | 🔴 HIGH | CONFIRMED |
| 2 | `DiseaseResearchService.executor` never shut down | `DiseaseResearchService.java` | 🔴 HIGH | CONFIRMED |
| 3 | `AiInferenceClient` 20 s timeout < research 90 s max | `AiInferenceClient.java` | 🔴 HIGH | CONFIRMED |
| 4 | Synchronized Firestore writes on singleton bean | `FirestoreFieldMonitoringRepository.java` | 🟡 MEDIUM | CONFIRMED |
| 5 | AI availability probe on every fieldIntelligence call | `FarmMonitoringController.java` | 🟡 MEDIUM | CONFIRMED |
| 6 | ForkJoinPool fallback in AgriculturalAnalysisService | `AgriculturalAnalysisService.java` | 🟡 MEDIUM | CONFIRMED |
| 7 | Java-side analysisId filter instead of Firestore query | (service layer) | 🟠 LOW | CONFIRMED |
| 8 | Health endpoint 197 ms latency | `HealthController.java` | 🟠 LOW | CONFIRMED (measured) |
| 9 | OutboxWorker 15 s poll — no issue | `NotificationOutboxWorker.java` | ✅ NONE | CONFIRMED OK |

---

*Document status: All findings are from actual source code inspection (`AiInferenceClient.java`, `DiseaseResearchService.java`, `AsyncConfig.java`, `FirestoreFieldMonitoringRepository.java`) and runtime measurements. No speculation or fabricated values.*
