# Milestone A — System & JVM Stability Report

**Date:** 2026-11-29  
**Commit:** `0c3ea13` (`configure bounded jvm heap and gc settings`)

---

## 1. Windows Resource & Pagefile Verification

- **RAM:** 15.85 GB total, 6.18 GB free at baseline.
- **Disk:** `C:` 166.62 GB used / 0.95 GB free (critical low space); `D:` 50.38 GB used / 16.78 GB free.
- **Pagefile:** Verified via `Win32_PageFileUsage`: `D:\pagefile.sys` is active (`AllocatedBaseSize = 3712 MB`, `CurrentUsage = 98 MB`, `PeakUsage = 778 MB`). Pagefile is NOT disabled and resides on `D:`, not `C:`.
- **Safe Cleanup Recommendations (Manual / Non-destructive):**
  - Clear `%TEMP%` and `%LOCALAPPDATA%\Temp` stale installer/build files.
  - Note that Maven repository is already on `D:\.m2\repository` (observed in surefire output), not `C:`.

---

## 2. JVM Memory Management

- **Baseline Default:** `java -XshowSettings:vm -version` showed `Max. Heap Size (Estimated): 3.96G` (25% of 15.85 GB) with no explicit heap bounds.
- **Measured Application Footprint:** Spring Boot (`PID 42628`) used 120.6–251.1 MB WS and 343.5 MB PM with Firebase Admin SDK loaded.
- **Applied Configuration (`backend/pom.xml`):**
  - `spring-boot-maven-plugin`: `-Xms256m -Xmx1024m -XX:+UseG1GC -XX:MaxGCPauseMillis=100 -XX:+ExitOnOutOfMemoryError`
  - `maven-surefire-plugin`: `-Xms128m -Xmx768m`
- **Resource Budget (15.85 GB Host):**
  - Windows OS + desktop: ~5.5 GB
  - Spring Boot JVM (`-Xmx1024m`): <= 1.0 GB heap (~1.3 GB total process)
  - FastAPI + TFLite/Joblib: ~0.65 GB PM
  - Vite dev server + npm: ~0.30 GB PM
  - Browser / IDE headroom: ~4.0+ GB

---

## 3. Verification

- `.\mvnw.cmd test -Dtest=AgroAiApplicationTests -q` **PASS** (exit code 0) with `-Xms128m -Xmx768m`.
