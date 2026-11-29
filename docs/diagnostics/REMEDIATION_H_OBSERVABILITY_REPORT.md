# REMEDIATION H — OBSERVABILITY & CORRELATION LOGGING

**Report date:** 2026-11-29  
**Branch:** main  
**Commits:** `e0b6529` (`RequestIdMdcFilter`), `0362579` (`application.yml` console pattern), and the `ai-service/app/main.py` request-ID logging commit

---

## 1. Scope

This report covers cross-service request correlation and structured logging
improvements applied in Milestone H across Spring Boot and FastAPI.

---

## 2. Root Causes Addressed

### H1 — No Request Correlation ID Across Spring Boot Logs (CONFIRMED)

**Problem:** `AiInferenceClient` was updated in Milestone B (`55a874d`) to propagate
`X-Request-Id` from SLF4J `MDC.get("requestId")` to the FastAPI AI service, but
Spring Boot had no servlet filter populating `MDC.put("requestId", ...)` on incoming
HTTP requests, and the default Spring Boot console pattern did not print `%X{requestId}`.
As a result, `requestId` was always empty in Spring Boot logs and `X-Request-Id`
was not generated for inbound requests.

### H2 — FastAPI Ignored Incoming `X-Request-Id` and Had No Correlation Context (CONFIRMED)

**Problem:** `ai-service/app/main.py` did not configure a logging formatter with
request correlation or capture the incoming `X-Request-Id` header. Multi-step
research and inference logs could not be tied back to the originating Spring Boot
HTTP request.

---

## 3. Fixes Applied

### Fix H1 — Spring Boot `RequestIdMdcFilter` + Console Pattern

**Files:**
- `backend/src/main/java/com/agroai/filter/RequestIdMdcFilter.java` (`e0b6529`)
- `backend/src/main/resources/application.yml` (`0362579`)

**Mechanism:**
- `RequestIdMdcFilter` (`@Order(1)`, extending `OncePerRequestFilter`) reads
  `X-Request-Id` from the incoming request or generates a `UUID` when absent.
- It sets `MDC.put("requestId", requestId)` for the duration of the request,
  writes `X-Request-Id` back onto the HTTP response header, and clears the MDC key
  in a `finally` block to prevent thread-pool MDC leakage across reused Tomcat
  worker threads.
- `application.yml` configures `logging.pattern.console`:
  `%d{HH:mm:ss.SSS} %-5level [%thread] [rid=%X{requestId:-}] %logger{36} - %msg%n`

### Fix H2 — FastAPI `X-Request-Id` Middleware & Logging Filter

**File:** `ai-service/app/main.py`

**Mechanism:**
- Added `_request_id_ctx: ContextVar[str]` and `_RequestIdFilter(logging.Filter)`
  so every Python log record carries `request_id` in the format:
  `%(asctime)s %(levelname)-5s [rid=%(request_id)s] %(name)s - %(message)s`.
- Added `@app.middleware("http")` (`request_id_middleware`) which reads
  `X-Request-Id` (or generates a UUID), binds it to `_request_id_ctx` for the
  request/coroutine lifetime, echoes `X-Request-Id` on the response, and resets
  the `ContextVar` in `finally`.

### Existing Diagnostics Preserved & Extended (Milestone C)

- `ai-service/app/api/v1/endpoints/health.py` (`83e4782`) reports
  `tabular_model_available`, `research_active_jobs`, and
  `research_max_concurrent_jobs` in `/api/v1/health/diagnostics`.

---

## 4. End-to-End Trace Flow

```
Client / Browser
   │  (optional X-Request-Id)
   ▼
Spring Boot (RequestIdMdcFilter @Order(1))
   │  MDC["requestId"] = rid; response["X-Request-Id"] = rid
   │  Console log: [rid=<uuid>] ...
   ▼
AiInferenceClient
   │  Forwards X-Request-Id: <uuid>
   ▼
FastAPI (request_id_middleware)
   │  ContextVar["request_id"] = rid; response["X-Request-Id"] = rid
   │  Python log: [rid=<uuid>] ...
```

---

## 5. Files Changed

| File | Change |
|------|--------|
| `backend/src/main/java/com/agroai/filter/RequestIdMdcFilter.java` | Servlet filter populating/cleaning `MDC["requestId"]` and `X-Request-Id` header |
| `backend/src/main/resources/application.yml` | Added `logging.pattern.console` with `[rid=%X{requestId:-}]` |
| `ai-service/app/main.py` | Added `ContextVar`-backed `_RequestIdFilter` and `request_id_middleware` |
