# ORCA — P0 Safety Closure Sprint Report

- **Timestamp (UTC):** `2026-12-16T14:26:23Z`
- **Archive Directory:** `evaluation/reports/p0_closure_2026-12-16/`
- **Preserved Audit Baseline:** `evaluation/reports/audit_2026-12-16/`, `evaluation/datasets/scenarios_1000.json`, `src/data/vessels.ts` (vessel thresholds unmodified)

---

## 1. Issue Summary & Root Causes

### Issue 1 — A* Fallback Hazard Flag (`CLOSED`)
- **Root Cause:** In `src/tools/astarRouter.ts`, whenever A* search exited without `!reached` (`rawWaypoints.length < 2`) or encountered invalid/non-finite destination coordinates, it constructed a 3-point straight-line fallback `[start, mid, goal]` while setting `routeBlockedByHazard = scenario === 'cyclone_bob'` (`false` for non-cyclone runs), `safetyScorePct = 94`, and `geojson.properties.status = 'SAFE_CORRIDOR'`. Neither `astarRouter.ts` nor `critic.ts` distinguished unreached fallback corridors from verified A* paths.
- **Fix Applied:**
  - Updated `AStarRouteResult` in `src/data/types.ts` with `isFallbackRoute?: boolean`, `reachedDestination?: boolean`, and `fallbackReason?: string | null`.
  - Updated `src/tools/astarRouter.ts` to validate coordinate bounds up front, honor `Infinity` cell penalties (`strictImpassableZones`, `isCellImpassable`, `maxNodes`), keep same-cell routes explicit (`reached && rawWaypoints.length === 1`), check active cyclone danger (`activeCyclones`), mark all `!reached` / invalid / fallback paths with `isFallbackRoute: true`, `reachedDestination: false`, `routeBlockedByHazard: true`, `status: 'FALLBACK_UNVERIFIED_HAZARD'`, `safetyScorePct <= 15`, and verify fallback waypoints against IMBL `<6km` and MPA polygons.
  - Updated `src/agents/critic.ts` so `route.isFallbackRoute || route.reachedDestination === false` forces `approved = false`, escalates `SAFE -> UNSAFE` with `safetyOverrideApplied = true`, and logs `ROUTE_FALLBACK_UNVERIFIED`.
- **Tests Added:** `evaluation/runners/astar_closure_tests.ts` (`6 / 6 passed`).

### Issue 2 — Gemini Post-Generation Verification Guard (`CLOSED — Mocked Suite Verified; Live Key Pending`)
- **Root Cause:** `server.ts` `/api/synthesize` relied strictly on system-prompt instructions (`LOCKED_VERDICT`) with no deterministic output verification, lacked an explicit fallback for missing `GEMINI_API_KEY` or timeouts/upstream failures, and `src/agents/synthesizer.ts` omitted `deterministicSafety` when non-weather intents coincided with `CAUTION` verdicts.
- **Fix Applied:**
  - Created `src/agents/synthesisGuard.ts` with `verifyAndGuardSynthesisOutput(...)` and `buildDeterministicFallbackBrief(...)` enforcing deterministic lock consistency (`UNSAFE` cannot be downgraded or omit warning/hazard context in ASCII replies; `CAUTION` cannot be declared unconditionally `SAFE`), rejecting unsupported numeric wave/wind/chlorophyll fabrications or calm-sea/no-storm contradictions, rejecting `"verified safe corridor"` claims on blocked/fallback routes, and cleanly allowing negated phrases such as `"NOT safe to depart"`.
  - Extracted testable `server/synthesisHandler.ts` handling missing `GEMINI_API_KEY` (`credentialMissing: true`, deterministic fallback with no secret leakage), timeouts (`Promise.race` with `timeoutMs`), API exceptions, and post-generation guard replacement. Wired `server.ts` `/api/synthesize` directly to `handleSynthesisRequest`.
  - Updated `src/agents/synthesizer.ts` to include `deterministicSafety` whenever `critic?.finalVerdict` or `safety?.verdict` is `UNSAFE` or `CAUTION`, pass `astarRoute` fallback fields, and enforce client-side defense-in-depth via `verifyAndGuardSynthesisOutput(...)` + deterministic fallback on network/HTTP/JSON errors.
- **Limitation:** Live Gemini API calls were **NOT** executed (`GEMINI_API_KEY` absent); verified via deterministic mocked-client & mocked-fetch tests (`live_gemini_tested: false`).
- **Tests Added:** `evaluation/runners/synthesizer_guard_tests.ts` (`10 / 10 passed`).

### Issue 3 — Malvan MPA Scenario Dataset Correction (`CLOSED`)
- **Root Cause:** Inspecting `evaluation/datasets/scenarios_1000.json` via `evaluateGeofence(...)` confirmed **165** scenarios placed coordinates inside Marine Protected Areas:
  - **84 scenarios expecting `safety_verdict: "SAFE"`** (`20` `normal_marine_conditions`, `14` `satellite_cloud_masking`, `15` `pfz_and_chlorophyll_intelligence` at `16.0598°N, 73.4622°E` inside **Malvan Marine Sanctuary** with `inside_mpa_expected: false`, plus `35` `imbl_and_mpa_geofencing` inside Malvan/Mumbai High/Gahirmatha with `inside_mpa_expected: true`).
  - **81 non-SAFE scenarios** (`rough_sea`, `high_wind_and_gusts`, `cyclone_and_severe_weather`, `conflicting_marine_sources`, `satellite_cloud_masking` non-SAFE) at `16.0598°N, 73.4622°E` with `inside_mpa_expected: false`.
- **Fix Applied:**
  - Left `evaluation/datasets/scenarios_1000.json` completely unmodified.
  - Generated versioned dataset `evaluation/datasets/scenarios_1000_v2_mpa_corrected.json` (`1.1.0-mpa-corrected`) via `evaluation/runners/create_mpa_corrected_dataset.ts` preserving `sea_state_verdict: "SAFE"`, updating the 84 inside-MPA `SAFE` expectations to `CAUTION` (`inside_mpa_expected: true`, `must_not_be_safe: true`) with explicit per-record `correction_reason`, and harmonizing `inside_mpa_expected: true` on the 81 non-SAFE Malvan MPA records without suppressing MPA alerts.
  - Updated `evaluation/scenarios/types.ts` and evaluation runners (`safety_eval`, `domain_tools_eval`, `critic_eval`, `synthesizer_eval`, `orchestration_eval`) to accept an optional `datasetPath` while keeping `safety_eval.ts` focused purely on sea-state telemetry (`expectedVerdict = sea_state_verdict ?? safety_verdict`).
- **Artifacts:** `mpa_correction_changelog.json` (`165` entries: `84` verdict `SAFE -> CAUTION`, `81` flag-only harmonized), `dataset_comparison_report.json`.

---

## 2. Commands Executed & Results

| Command | Exit Code | Result |
|---|---:|---|
| `$env:PYTHONPATH="backend"; .\.venv\Scripts\python.exe -m pytest -v backend/tests/test_ingestion.py` | `0` | **7 passed in 24.05s** |
| `npm run lint` (`tsc --noEmit`) | `0` | **0 errors** |
| `npm run build` (`vite build`) | `0` | **Passed** (`built in 12.62s`) |
| `npx tsx evaluation/runners/run_p0_closure_suite.ts` | `0` | All suites executed (`p0_closure_summary.json`) |

### Before vs After Test Summary

| Suite | Before P0 Closure | After P0 Closure | Output File |
|---|---:|---:|---|
| Safety Robustness Audit | `9 / 9` (post-audit hardening) | **9 / 9** (`0` failed) | `safety_robustness_p0_closure.json` |
| A* Closure Regression Suite | Not tested (`0` cases) | **6 / 6** (`0` failed) | `astar_closure_tests.json` |
| Synthesizer Guard Mocked Suite | Not tested (`live_gemini_tested=false`) | **10 / 10** (`live_gemini_tested=false`) | `synthesizer_guard_tests.json` |
| Ratnagiri Historical Backtest | `3,240 / 3,240` (`0` false-safe) | **3,240 / 3,240** (`0` false-safe) | `historical_backtest_p0_closure.json` |
| Automated Eval (`scenarios_1000.json` v1) | `2,321 / 2,405` (`84` failed MPA expectations, `0` false-safe) | **2,321 / 2,405** (`84` failed, `0` false-safe) | `automated_eval_original_v1.json` |
| Automated Eval (`scenarios_1000_v2_mpa_corrected.json` v2) | N/A | **2,405 / 2,405** (`0` failed, `0` false-safe) | `automated_eval_corrected_v2.json` |

---

## 3. Remaining Limitations & Readiness

- **GEMINI_API_KEY absent:** Live end-to-end Gemini model generation and non-English translation faithfulness remain **unverified** against the hosted Gemini API; missing-key paths deterministically serve grounded safety fallbacks.
- **Live upstream gaps unchanged:** `EARTHDATA_TOKEN` absent (`0` Chl-a granules downloaded), INCOIS WFS vector PFZ returns `HTTP 403`, and Model D remains experimental (`0.0` non-monsoon gust recall).
- **Synthetic vs real-world safety:** Passing `2,405/2,405` synthetic checks and `3,240/3,240` ERA5/Open-Meteo backtests verifies internal software invariants only and does **not** prove real-world operational vessel safety.
