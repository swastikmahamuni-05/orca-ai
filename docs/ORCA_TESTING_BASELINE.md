# ORCA Testing Baseline (Phase 0 Audit)

**Audit Timestamp:** 2026-12-16T15:34:59+05:30  
**Workspace:** `orca-—-marine-ecosystem-reasoning-with-collaborative-agents`  
**OS / Runtime:** Windows, Node.js `v24.18.0`, npm `11.16.0`, Python `3.11.4` (`C:\Program Files\Python311\python.exe`)

---

## 1. Repository State (Unaltered Baseline)

- **Frontend / Server:** React 19 + TypeScript + Vite 8 + Express 4 (`server.ts`, `server/eoProxy.ts`, `server/satelliteRouter.ts`).
- **Node Dependencies (`node_modules`):** **Missing** on disk (`Test-Path node_modules` = `False`). `package.json` and `bun.lock` are present.
- **Python Environment (`.venv`):** **Missing** on disk (`Test-Path .venv` = `False`). Global Python 3.11.4 has `fastapi`, `pydantic`, `uvicorn`, `numpy`, `pandas`, `torch`, `transformers`, `httpx`, `psutil`, but is **missing** documented ingestion/test packages: `pytest`, `xarray`, `netCDF4`, `h5netcdf`, `earthaccess`, `requests`.
- **Data Directory (`data/`):** **Missing** on disk (`Test-Path data` = `False`). `data/processed/ratnagiri_chlorophyll_30d.json`, `data/granules/`, and `data/jobs/` are gitignored and not yet populated locally.

---

## 2. Environment Variable & Credential Availability (Presence Only)

Checked `.env*` files (`.env` and `.env.local` absent; only `.env.example` present) and Windows Process/User/Machine environment variables without exposing values:

| Variable | Present | Status / Impact |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | `False` | `/api/synthesize` will return HTTP 500 until configured |
| `EARTHDATA_TOKEN` | `False` | NASA CMR discovery & public `ob-cumulus-prod-public` L3m downloads do not require auth; authenticated `earthaccess`/L2/EDL token verification unavailable |
| `EARTHDATA_USERNAME` / `PASSWORD` | `False` | Optional fallback not configured |
| `MOSDAC_USERNAME` / `PASSWORD` | `False` | Expected: MOSDAC downloads return `AWAITING_CREDENTIALS` (OpenSearch catalog/search remains public) |
| `INCOIS_API_KEY` / `PFZ_ENDPOINT` / `TIDE_ENDPOINT` | `False` | Expected: WFS/tide gauge adapters return `ACCESS_BLOCKED`; public THREDDS OSF & WMS stay active |
| `IMD_API_KEY` / `IMD_MARINE_API_BASE` | `False` | Expected: structured IMD adapter returns `AWAITING_CREDENTIALS`; public GDACS & RSMC probe stay active |

---

## 3. Existing Tests & Coverage Audit

| Component | Existing Tests | Coverage Status |
| :--- | :--- | :--- |
| `backend/tests/test_ingestion.py` | 7 pytest tests (path traversal, catalog IDs, NASA L3m/L2 `xarray` extraction, MOSDAC H5 & missing creds, INCOIS/IMD honest labeling, live CMR & MOSDAC OpenSearch, `_EarthdataTokenSession`) | Present, cannot execute until `pytest` & `orca_ingestion` dependencies are installed |
| `src/agents/planner.ts` | None | **0% automated test coverage** |
| `src/agents/orchestrator.ts` | None | **0% automated test coverage** |
| `src/agents/critic.ts` | None | **0% automated test coverage** |
| `src/agents/synthesizer.ts` | None | **0% automated test coverage** |
| `src/tools/safetyEngine.ts` | None | **0% automated test coverage** |
| `src/tools/marineApi.ts` | None | **0% automated test coverage** |
| `src/tools/eoOcean.ts` | None | **0% automated test coverage** |
| `src/tools/geofence.ts` | None | **0% automated test coverage** |
| `src/tools/astarRouter.ts` | None | **0% automated test coverage** |
| `server.ts`, `server/eoProxy.ts`, `server/satelliteRouter.ts` | None | **0% automated test coverage** |
| Frontend React components (`src/components/**`) | None | **0% automated test coverage** (only `tsc --noEmit` & `vite build` scripts exist) |

---

## 4. Initial Pre-Install Execution Results (Unaltered Repo)

| Check | Command | Exit Code | Outcome |
| :--- | :--- | ---: | :--- |
| Python pytest | `python -m pytest -v backend/tests/test_ingestion.py` | `1` | `No module named pytest` |
| Backend FastAPI import | `python -c "import app"` (`PYTHONPATH=backend`) | `1` | `ModuleNotFoundError: No module named 'requests'` |
| TypeScript lint | `npm run lint` (`tsc --noEmit`) | `1` | `'tsc' is not recognized` (`node_modules` missing) |
| Vite production build | `npm run build` (`vite build`) | `1` | `'vite' is not recognized` (`node_modules` missing) |

---

## 5. Known Platform & Compatibility Findings from Static Inspection

1. **Windows path separator bug in `backend/orca_ingestion/__init__.py` (`safe_resolve_under`) & `test_ingestion.py`:** Line 41 checks `str(candidate).startswith(str(base_resolved) + "/")`, which uses `/` instead of `os.sep` or `Path.is_relative_to()` on Windows.
2. **Windows venv path in `server/satelliteRouter.ts`:** Line 10 checks `.venv/bin/python` (POSIX) and falls back to `'python3'` (which resolves to the Windows Store alias `Microsoft\WindowsApps\python3.exe` rather than `.venv\Scripts\python.exe` or `python`).
3. **Node `clean` script in `package.json`:** Uses `rm -rf dist server.js` (POSIX syntax, not Windows PowerShell compatible).
4. **No ESLint configuration:** `npm run lint` runs `tsc --noEmit` only; no ESLint config or dependency is present.
5. **Client-side agent orchestration:** `src/agents/*` and `src/tools/*` currently execute in the browser and call relative `/api/...` URLs and `window.setTimeout`, meaning standalone Node/CLI test runners need `globalThis.window` or URL/fetch shims or environment-agnostic helpers.

---

## 6. Reusable Existing Functions Identified

- `runPlannerAgent` (`src/agents/planner.ts`)
- `executeOrcaPipeline` (`src/agents/orchestrator.ts`)
- `runSafetyCriticAgent` (`src/agents/critic.ts`)
- `runGeminiSynthesizer` (`src/agents/synthesizer.ts`)
- `evaluateDeterministicSafety` (`src/tools/safetyEngine.ts`)
- `fetchMarineForecast` (`src/tools/marineApi.ts`)
- `analyzeOceanEO` (`src/tools/eoOcean.ts`)
- `evaluateGeofence`, `haversineKm`, `pointToSegmentDistanceKm`, `isPointInPolygon`, `distanceToPolylineKm`, `distanceToPolygonEdgeKm` (`src/tools/geofence.ts`)
- `computeSafeAStarRoute` (`src/tools/astarRouter.ts`)
- `INDIAN_HARBORS`, `getHarborById` (`src/data/harbors.ts`)
- `VESSEL_CLASSES`, `getVesselClass` (`src/data/vessels.ts`)
- `IMBL_SEGMENTS`, `MARINE_PROTECTED_AREAS` (`src/data/maritimeZones.ts`)
- `detectScriptLanguage`, `getLanguageConfig` (`src/data/languages.ts`)
- `backend/orca_ingestion` functions (`search_cmr_granules`, `download_granule`, `extract_chlorophyll_xarray`, `build_ratnagiri_30d_chlorophyll`, `search_mosdac_granules`, `fetch_imd_marine_bulletins`, `fetch_gdacs_active_cyclones`, `compute_astronomical_tide_estimates`, `probe_incois_services`)
