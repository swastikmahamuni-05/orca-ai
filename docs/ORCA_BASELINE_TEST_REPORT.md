# ORCA Baseline Test Report (Phase 1)

**Executed:** 2026-12-16  
**Codebase State:** Unmodified repository after installing documented Node (`npm install --legacy-peer-deps`) and Python (`.venv`) dependencies.  
**Machine-Readable Report:** [`evaluation/reports/baseline_report.json`](file:///D:/Swastik%20coding/AntiGravity/orca-%E2%80%94-marine-ecosystem-reasoning-with-collaborative-agents/evaluation/reports/baseline_report.json)

---

## 1. Summary Matrix

| Suite / Check | Exit / Status | Duration / Latency | Classification | Notes |
| :--- | :--- | ---: | :--- | :--- |
| `pytest` (sandboxed) | `1` (4 passed, 3 failed) | 7.26 s | 2 App bugs, 1 Sandbox block | `safe_resolve_under` Windows `/` bug + sandbox HTTP 403 on CMR |
| `pytest` (live network) | `1` (5 passed, 2 failed) | 12.77 s | Application failure | `test_live_nasa_cmr_and_mosdac_opensearch` PASSED; 2 failed on `safe_resolve_under` Windows `/` bug |
| `npm run lint` (`tsc --noEmit`) | `0` (0 errors) | 2.56 s | PASS | TypeScript checks pass cleanly |
| `npm run build` (`vite build`) | `1` | 6.33 s | Application dependency failure | `Rolldown failed to resolve import "react-is"` from `recharts/es6/util/ReactUtils.js` |
| Express `GET /api/health` | `200` | 44 ms | PASS | `{"ok":true,"service":"orca-marine-agents"}` |
| Express `GET /api/satellite/status` | `500` | 1097 ms | Application failure | `server/satelliteRouter.ts` hardcodes `.venv/bin/python` and falls back to `python3` |
| Express `GET /api/satellite/catalog` | `500` | 1645 ms | Application failure | Same Windows Python path resolution failure in `server/satelliteRouter.ts` |
| Express `GET /api/eo/ocean-analysis` | `200` (run 2) / Timeout (run 1) | 6621 ms (run 2) | PASS (latency variance) | Timed out at 20s initially; returned 200 OK (8,580 B) in 6.6s on retry |
| Express `GET /api/incois/osf` | `200` | 15157 ms | PASS | Live INCOIS THREDDS datasets (`rsmc_coast_ww3_20261215.nc`, `CURRENTS_NIO_20261214.nc`, `SST_NIO_20261214.nc`) |
| Express `GET /api/imd/alerts` | `200` | 1251 ms | PASS | Live GDACS NIO TC filter + IMD RSMC check |
| FastAPI `GET /api/satellite/catalog` | `200` | 21 ms | PASS | Standalone `backend/app.py` works cleanly |
| FastAPI `GET /api/satellite/status` | `200` | 813 ms | PASS | Correctly reports NASA/MOSDAC `AWAITING_CREDENTIALS` & INCOIS probes |
| FastAPI `GET /api/marine/warnings` | `200` | 3169 ms | PASS | Honest `AWAITING_CREDENTIALS` (IMD) + `ACCESS_BLOCKED` (INCOIS WFS) + live GDACS |
| FastAPI `GET /api/marine/tides` | `200` | 28 ms | PASS | Honest `ACCESS_BLOCKED` gauge + `model_estimate` M2/S2/K1 |

---

## 2. Failure Root Causes & Distinction

1. **Application Bugs (3 confirmed):**
   - `backend/orca_ingestion/__init__.py` (`safe_resolve_under`): checks `str(candidate).startswith(str(base_resolved) + "/")`, rejecting valid Windows paths (`\`). Causes 2 of 7 existing pytest tests (`test_path_traversal_blocked`, `test_mosdac_sample_h5_processing_and_missing_credentials`) to fail.
   - `server/satelliteRouter.ts`: checks `.venv/bin/python` and falls back to `'python3'`, failing on Windows where `.venv\Scripts\python.exe` is used and `python3` resolves to the Windows Store stub. Causes `/api/satellite/*`, `/api/ocean/chlorophyll`, and `/api/marine/*` on Express port 3000 to return HTTP 500.
   - `package.json` / `node_modules`: `recharts@3.11.3` imports `react-is`, which is missing when installed with `--legacy-peer-deps` (and `esbuild@^0.25.0` conflicts with `vite@8.4.4`'s optional peer `esbuild@^0.27.0 || ^0.28.0`), breaking `vite build`.
2. **Missing Credentials (Expected non-blocking):**
   - `GEMINI_API_KEY`, `EARTHDATA_TOKEN`, `MOSDAC_USERNAME`/`PASSWORD`, `INCOIS_API_KEY`, `IMD_API_KEY` are absent. FastAPI endpoints accurately report `AWAITING_CREDENTIALS` / `ACCESS_BLOCKED` without crashing.
3. **Agent / Frontend Automated Coverage:**
   - Zero automated unit/integration/evaluation tests exist for `planner.ts`, `safetyEngine.ts`, `critic.ts`, `geofence.ts`, `astarRouter.ts`, `orchestrator.ts`, `synthesizer.ts`, or React UI components.
