# ORCA — Independent Scientific Validation & ML Audit Report

- **Audit Timestamp (UTC):** `2026-12-16T14:02:00Z`
- **Audit Package Directory:** `evaluation/reports/audit_2026-12-16/`
- **Target Scope:** Ratnagiri Coast & Maharashtra Shelf (Marine Decision-Support, Safety Engine, Ingestion & ML Research Models A–D)
- **Audit Environment:** Windows (`win32`), Node.js `v24.18.0`, Python `3.11.4` (`.venv`), pytest `9.2.0`, Vite `v8.4.4`, TypeScript (`tsc --noEmit`)

---

## 1. Executive Summary

This independent audit reproduced ORCA's test suites, inspected multi-year dataset provenance, audited ML training/evaluation splits for leakage, benchmarked Models A and D against non-ML baselines, stress-tested `safetyEngine.ts` / `critic.ts` / `geofence.ts` / `vessels.ts` against adversarial inputs, and diagnosed blockers for Models B and C.

### Key Findings

1. **Test & Metric Reproduction:**
   - **Pre-hardening** non-destructive reproduction (`evaluation/runners/audit_reproduce.ts`) matched all previously reported counts verbatim: **2,405 / 2,405** automated evaluation checks passed (`exact_match: true`), **3,240 / 3,240** Ratnagiri historical vessel-days passed (`0` false-safe outcomes), **7 / 7** Python ingestion tests passed, `tsc --noEmit` reported `0` errors, and `vite build` succeeded.
   - **Post-hardening** verification achieved **9 / 9** on the new adversarial safety robustness suite (`safety_robustness_audit.ts`), **7 / 7** on pytest (`30.49s`), `0` lint/build errors (`vite build` in `2.83s`), and **0** false-safe outcomes across all runners. On the synthetic `orchestration_eval` runner, **84 / 1,000** `NORM_*` scenarios located at `16.0598°N, 73.4622°E` (inside **Malvan Marine Sanctuary MPA**) shifted from `SAFE` to `CAUTION` (`verdict=CAUTION exp=SAFE`, `2,321 / 2,405` overall pass) because the hardened `critic.ts` now refuses to label inside-MPA operations `SAFE` without caution. Historical backtest remained **3,240 / 3,240** passed.
   - Both **Model A** (holdout MAE `0.0718°C`, RMSE `0.0968°C`, F1 `0.8989`) and **Model D** (holdout F1 `0.9374`, Brier `0.0445`, ECE `0.0231`, non-monsoon recall `0.0`) were reproduced with exact numerical match (`reproduced_exact_match: true`).
2. **Dataset Provenance & Methodological Warnings:**
   - The 25,920-hour Ratnagiri dataset comes from **Open-Meteo Marine & ERA5 Historical Archive** (**numerical reanalysis / model output**, not direct in-situ buoy/anemometer measurements).
   - Marine grid coordinates (`16.9297°N, 73.0273°E`) and weather grid coordinates (`16.9944°N, 73.2756°E`) are offset by **27.4 km** (offshore wave cell vs coastal weather cell). Hourly `sea_surface_temperature` has **312 nulls** and `ocean_current_velocity` / `ocean_current_direction` each have **96 nulls**.
3. **Leakage & Baseline Benchmark Results:**
   - **No future target leakage or train/test split contamination** was found in Model A or Model D; scalers and Model D's `0.45` threshold were fit strictly inside train/validation, with a **24-hour chronological buffer** separating Model D's train/validation/holdout splits.
   - However, **previous claims of predictive value are substantially weakened by baseline comparisons**:
     - **Model A:** Lag-1 persistence already achieves `F1 = 0.8913` (`PR-AUC = 0.9893`) at the stored `0.85x` cutoff and `F1 = 0.9268` at `1.00x`, nearly indistinguishable from Ridge (`F1 = 0.8989` at `0.85x`, `PR-AUC = 0.9921`). Worse, Model A's ground-truth label (`is_anomaly_event`) is **circularly defined** from its own harmonic climatology residuals (`>= 90th percentile`), not an independent marine heatwave or buoy catalog.
     - **Model D:** Naive persistence (`F1 = 0.9429`, Wave RMSE `0.0916 m`) **outperforms** Model D's L2 logistic classifier (`F1 = 0.9374`) and Ridge wave regressor (`0.0920 m`) on overall holdout F1 and monsoon JJAS F1 (`0.9732` vs `0.9586`). Model D only improves probabilistic calibration (Brier `0.0445` vs `0.0540`, ECE `0.0231` vs `0.0540`). On non-monsoon holdout (`1,818` hours, `64` positives = `3.52%`), **90.6% (`58/64`)** of events are short morning-noon gust bursts (`wind_gusts_10m > 36 km/h`, `09:00–11:00 IST`), where Model D's maximum predicted probability was `0.3206` (< `0.45` threshold), causing **0.0 recall (`TP=0, FN=64`)**.
4. **Safety Engine Robustness (Critical Pre-Hardening Gaps Found & Patched):**
   - Pre-hardening adversarial audit uncovered **8 / 9** safety failures (including accepting 23/24 `NaN` wave hours as `SAFE`, dropping negative `-2.5 m` wave heights, clearing `72h`-stale and malformed timestamps as `SAFE`, ignoring conflicting INCOIS OSF `2.8 m` alerts when `hourly24h` showed `0.4 m`, defaulting unknown vessel classes to medium-permissive `motorized_14m`, not escalating `insideMpa` out of `SAFE`, and ignoring `activeCyclones` within `350 km` if text advisory was `null`).
   - Hardening fixes raised adversarial robustness to **9 / 9 passed**, with two remaining non-safety-threshold caveats documented below (`astarRouter.ts` fallback flag when `!reached`, and unverified live Gemini prose because `GEMINI_API_KEY` is absent).
5. **Readiness Classification:**
   - **CONTROLLED_DEMONSTRATIONS_AND_RESEARCH_EVALUATION: YES**
   - **OPERATIONAL_MARITIME_DEPLOYMENT: NO**

---

## 2. Reproduced Test Results

Existing reports (`evaluation/reports/latest_evaluation_report.json`, `baseline_report.json`, `historical_backtest_report.json`) and stored experiment artifacts (`evaluation/experiments/*.json`) were preserved untouched.

### 2.1 Commands Executed & Measured Outcomes

| Check | Command | Execution Phase | Outcome | Exit Code | Notes |
|---|---|---|---|---:|---|
| Python ingestion tests | `$env:PYTHONPATH="backend"; .\.venv\Scripts\python.exe -m pytest -v backend/tests/test_ingestion.py` | Pre-hardening & Post-hardening | **7 / 7 passed** (`9.94s` / `30.49s`) | `0` | Covers CMR live search, path traversal, NASA L2/L3m sample NetCDF, MOSDAC H5 missing creds |
| TypeScript lint | `npm run lint` (`tsc --noEmit`) | Pre & Post-hardening | **0 errors** | `0` | Strict TS typecheck clean |
| Production build | `npm run build` (`vite build`) | Pre & Post-hardening | **Passed** (`2.15s` / `2.83s`) | `0` | Client bundle built cleanly |
| Non-destructive TS eval suite | `npx tsx evaluation/runners/audit_reproduce.ts` | Pre-hardening (`reproduced_ts_eval.json` prior run) | **2,405 / 2,405 passed** | `0` | `exact_match: true` vs `latest_evaluation_report.json`; `3,240 / 3,240` historical backtest |
| ML & provenance audit | `.\.venv\Scripts\python.exe backend/ml/audit_ml_and_data.py` | Independent audit (`2026-12-16T13:57:57Z`) | **Reproduced** (`exact_match: true`) | `0` | Exact reproduction of Models A & D + live CMR & OB_CLOUD 302/401 probe |
| Adversarial safety probes (before fix) | `npx tsx evaluation/runners/safety_robustness_audit.ts` | Pre-hardening (`2026-12-16T13:58:40Z`) | **1 / 9 passed (8 failed)** | `0` | Exposed 6 Critical and 2 High robustness failures |
| Adversarial safety probes (after fix) | `npx tsx evaluation/runners/safety_robustness_audit.ts` | Post-hardening (`2026-12-16T14:00:18Z`) | **9 / 9 passed (0 failed)** | `0` | Zero false-safe outcomes on all 9 probes |
| Post-hardening TS regression | `npx tsx evaluation/runners/audit_reproduce.ts` | Post-hardening (`2026-12-16T14:00:47Z`) | **2,321 / 2,405 passed** | `0` | `safety_eval` `949/949`, `planner` `220/220`, `domain_tools` `151/151`, `critic` `68/68`, `synthesizer` `7/7`, `stress` `10/10`, `historical_backtest` `3,240/3,240`; `orchestration_eval` `916/1,000` (`0` false-safe) |

### 2.2 Post-Hardening Discrepancy Analysis (`orchestration_eval`: `84` Failures)

Inspection via `runOrchestrationEvaluation()` confirmed that all `84` failures (`"verdict=CAUTION exp=SAFE"`, `false_safe_count: 0`) occur on synthetic `NORM_*` scenarios (e.g., `ORCH_NORM_0001`, `0009`, `0010`) whose target coordinates (`16.0598°N, 73.4622°E`) sit directly inside **Malvan Marine Sanctuary (Maharashtra)** (`distanceKm: 0`, `severity: 'CRITICAL'`).
- **Why pre-hardening passed `1,000/1,000`:** Unhardened `critic.ts` logged the MPA geofence alert as text only and left `finalVerdict = 'SAFE'`.
- **Why post-hardening flagged `84` scenarios:** Hardened `critic.ts` now enforces `MPA_RESTRICTION_ACTIVE` (`geofence.insideMpa && finalVerdict === 'SAFE' -> 'CAUTION'`), exposing that the `scenarios_1000.json` fixture generator labelled normal-weather coordinates inside Malvan MPA with expected verdict `"SAFE"`. The fixture labels were left unmodified per non-destructive audit policy.

---

## 3. Dataset Provenance Manifest

| Dataset / Feed | Provider | Product / Identifier | Observation Period | Coordinates & Spatial Resolution | Temporal Resolution | Units & Variables Audited | Missing / Null Counts | Observation Type | Transformations / Derivation |
|---|---|---|---|---|---|---|---|---|---|
| Multi-year hourly marine & weather | **Open-Meteo Marine & ERA5 Historical Archive** | `ratnagiri_open_meteo_hourly_multiyear.csv` | `2024-01-01T00:00` to `2026-12-15T23:00` (`25,920` rows) | Marine: `16.9297°N, 73.0273°E`; Weather: `16.9944°N, 73.2756°E` (**27.4 km offset**) | Hourly IST (`UTC+05:30`); `0` duplicates, `0` non-1h gaps | `wave_height` (`m`, `0.40–4.36`), `wave_period` (`s`, `4.35–13.45`), `wave_direction` (`deg`, `5–345`), `swell_wave_height` (`m`, `0.18–3.70`), `ocean_current_velocity` (`m/s`, `0–3.60`), `sea_surface_temperature` (`°C`, `26.3–32.1`), `wind_speed_10m` (`km/h`, `0–39.1`), `wind_gusts_10m` (`km/h`, `0.7–78.5`), `precipitation` (`mm`, `0–40`), `cloud_cover` (`%`, `0–100`), `surface_pressure` (`hPa`, `994.6–1016.3`) | `sea_surface_temperature`: **312** nulls; `ocean_current_velocity`: **96** nulls; `ocean_current_direction`: **96** nulls; all other `10` numeric fields: `0` nulls | **Numerical Reanalysis / Model Output** (ERA5 + MFWAM/CMEMS via Open-Meteo), **NOT direct in-situ buoy/anemometer observations** | `3` annual API chunks concatenated; exact matches manifest `null_counts_hourly` (`96`/`96`/`312`) |
| Multi-year daily Ratnagiri table | **Derived from Open-Meteo Hourly** | `ratnagiri_open_meteo_daily_multiyear.csv` | `2024-01-01` to `2026-12-15` (`1,080` rows) | Same offshore/harbor pair (`27.4 km` separation) | Daily (`0` duplicates, `0` non-1d gaps) | Daily mean/min/max/sum aggregations of hourly variables (`702` train, `181` val, `168` holdout after NaN/lag filtering in Model A = `1,051` rows) | Derived daily rows drop initial `7`-day lag warmup & SST null days | **Aggregated Reanalysis Output** | Hourly means/extrema & harmonic DOY baselines computed downstream |
| Coastal EO snapshot grid | **INCOIS GeoServer WMS** | `incois_wms_grid` (`GetFeatureInfo`) | `2026-12-16T13:41:49Z` (single snapshot) | `3×3` Ratnagiri shelf grid (`16.65–17.25°N`, `72.65–73.20°E`) | Single timestamp | `sst_c` (`27.64–29.60°C`, mean `28.459°C`), `chlor_a_mg_m3` (`0.19–6.26 mg/m³`, mean `1.38 mg/m³`) | `9/9` valid pixels (`0` missing) | Official GeoServer WMS satellite composite raster pixel read | Direct `GetFeatureInfo` sampling across `9` coordinates |
| NASA Earthdata Ocean Color | **NASA CMR / OB.DAAC (`OB_CLOUD`)** | `VIIRSJ1_L3m_CHL_NRT`, `MODISA_L3m_CHL_NRT`, `PACE_OCI_L3M_BGC_NRT` | Granules returned (`30` CMR hits per collection) | Global L3m `4 km` grid (metadata only) | Daily L3m | Metadata (`chlor_a`) only | **0 granules downloaded**, **0 extracted observations** | Remote sensing L3m products (inaccessible without URS token) | Blocked at `urs.earthdata.nasa.gov` HTTP `302 -> 401` |
| Fisheries catch / effort labels | **None present** | N/A | N/A | N/A | N/A | Catch (`kg/trip`), CPUE, species landings, fishing effort | **100% absent** | Missing | Not collected; PFZ remains strictly unlabelled |

**Explicit Provenance Warnings:**
- ERA5/Open-Meteo smooths sub-grid coastal squalls, localized harbour shoaling, and nearshore bathymetric wave breaking; its `27.4 km` marine-to-weather coordinate offset introduces nearshore/offshore wind-wave alignment mismatch.
- `ratnagiri_historical_manifest.json` accurately records the `312` SST and `96` current nulls, matching the CSV (`audit_ml_and_data.py` verified exact concordance).

---

## 4. Leakage & Data-Splitting Audit

### 4.1 Exact Chronological Partition Table

| Model | Target | Split Boundary Mechanism | Train Period (Rows) | Validation Period (Rows) | Holdout Period (Rows) | Leakage Status |
|---|---|---|---|---|---|---|
| **Model A** (`model_a_sst_anomaly.json`) | Daily `sst_mean` & statistical anomaly flag | Strict chronological date cutoff (`7`-day backward lag warmup dropped) | `2024-01-08` – `2025-12-31` (`702` rows) | `2026-01-01` – `2026-06-30` (`181` rows) | `2026-07-01` – `2026-12-15` (`168` rows; `41` pos, `127` neg) | **No future leakage; scaler & harmonic/90th-pct fit strictly on train.** *Methodological flaw: circular anomaly label.* |
| **Model D** (`model_d_marine_risk.json`) | Binary `high_risk` (`t+6h`) & `wave_height` (`t+6h`) | Strict chronological split with **24-hour boundary gaps** preventing `6h` horizon overlap | `2024-01-01T06:00` – `2025-12-31T23:00` (`17,130` rows) | `2026-01-02T00:00` – `2026-06-30T23:00` (`4,320` rows) | `2026-07-02T00:00` – `2026-12-15T17:00` (`4,002` rows; `1,888` pos, `2,114` neg) | **No future/boundary/target/scaler leakage.** Normalization fit on train; `0.45` threshold picked on validation. |

### 4.2 Detailed Leakage Audit Checks

1. **Random splitting of time series:** Passed (both scripts strictly partition by date/timestamp without shuffling across splits).
2. **Overlapping temporal windows across splits:** Passed (`24h` explicit gap between Train -> Val and Val -> Holdout exceeds Model D's `6h` forecast horizon; Model A predicts next-day value from strictly past lags `lag1`, `lag3`, `lag7`).
3. **Future information / Target leakage:** Passed (all engineered rolling statistics, wind/wave diffs, and SST residuals use strictly historical values relative to `t`).
4. **Duplicate observations across partitions:** Passed (`0` duplicate timestamps verified in both hourly `25,920` and daily `1,080` tables).
5. **Normalization / threshold fitting on holdout:** Passed (StandardScaler and `anom_thr` fit on train; Model D decision threshold `0.45` chosen on validation, never tuned against holdout).
6. **Temporal autocorrelation / circular labelling warning (Methodological Validity):**
   - **Model A:** Daily SST exhibits strong Day-to-Day persistence (`lag-1`), inflating regression and anomaly F1 without necessarily detecting onset shifts. Furthermore, `is_anomaly_event` is computed via `|SST - harmonic_DOY| >= 90th pct` derived from Model A's own harmonic fit rather than an external NOAA/INCOIS Marine Heatwave or moored-buoy record, and `pred_anom_flag` uses a hardcoded `0.85` multiplier rather than validation-tuned thresholding.
   - **Model D:** Training (`24` months = `2` monsoons) vs Validation (`Jan–Jun` = almost zero Southwest Monsoon peak before late May) vs Holdout (`Jul–Dec` = heavy JJAS monsoon followed by calm post-monsoon) creates **extreme seasonal distribution shift**: holdout positive rate is `47.18%` overall, `83.52%` during JJAS monsoon, and only `3.52%` (`64 / 1,818` hours) in post-monsoon Oct–Dec.

**Trustworthiness Verdict on Stored ML Metrics:** The previously stored numbers (`Model A` MAE `0.0718°C`, RMSE `0.0968°C`, F1 `0.8989`; `Model D` F1 `0.9374`, Brier `0.0445`, ECE `0.0231`) are **arithmetically reproducible and leak-free**, **but they do NOT demonstrate practical skill above simple persistence baselines** for event detection or operational risk forecasting.

---

## 5. Model Evaluation & Baseline Comparison

### 5.1 Model A — Daily SST & Statistical Anomaly Detection (Holdout: `168` days, `41` Positives, `127` Negatives)

**Anomaly Definition:** Statistical deviation `|SST - harmonic_DOY_baseline| >= p90_train_residual` (flag triggered at `0.85 * thr` in stored script, compared below against unscaled `1.00 * thr`).

| Model / Baseline | Threshold Mult | MAE (°C) | RMSE (°C) | Precision | Recall | F1 | PR-AUC | Confusion Matrix (TP / FP / FN / TN) |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| Seasonal Climatology (Harmonic DOY) | `0.85x` | `0.6552` | `0.8308` | `0.0000` | `0.0000` | `0.0000` | N/A | `0 / 0 / 41 / 127` |
| Lag-1 Persistence (`SST_t = SST_{t-1}`) | `0.85x` | N/A (anom only) | N/A | `0.8039` | `1.0000` | `0.8913` | `0.9893` | `41 / 10 / 0 / 117` |
| Lag-1 Persistence (`SST_t = SST_{t-1}`) | `1.00x` | N/A | N/A | `0.9268` | `0.9268` | `0.9268` | `0.9893` | `38 / 3 / 3 / 124` |
| **Model A (Ridge + Harmonic)** *(stored)* | `0.85x` | **`0.0718`** | **`0.0968`** | `0.8333` | `0.9756` | **`0.8989`** | **`0.9921`** | `40 / 8 / 1 / 119` |
| Model A (Ridge + Harmonic) | `1.00x` | `0.0718` | `0.0968` | `1.0000` | `0.9024` | `0.9487` | `0.9921` | `37 / 0 / 4 / 127` |

**Assessment:** Ridge outperforms seasonal climatology (`MAE 0.0718°C` vs `0.6552°C`) solely because next-day ocean SST is highly persistent; for anomaly classification at the stored `0.85x` setting, Model A (`F1 = 0.8989`) beats naive persistence (`F1 = 0.8913`) by only `+0.0076` F1.

### 5.2 Model D — Experimental 6-Hour Marine Risk (`t+6h`, Holdout: `4,002` hours)

**Target:** Vessel-envelope exceedance (`wave_height > 1.2m` OR `wind_speed_10m > 28 km/h` OR `wind_gusts_10m > 36 km/h`) at `t+6h`. Decision threshold = `0.45` (validated on Jan–Jun 2026).

#### Overall Holdout (`4,002` hours; `1,888` positive = `47.18%`)

| Model / Baseline | Precision | Recall | F1 | PR-AUC | Brier | ECE (10-bin) | Wave MAE (m) | Wave RMSE (m) | Confusion Matrix (TP / FP / FN / TN) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| **Naive Persistence (`Risk_{t+6} = Risk_t`)** | **`0.9414`** | **`0.9444`** | **`0.9429`** | `0.9827` | `0.0540` | `0.0540` | `0.0637` | **`0.0916`** | `1,783 / 111 / 105 / 2,003` |
| **Model D (L2 Logistic + Ridge Wave)** | `0.9310` | `0.9439` | **`0.9374`** | **`0.9828`** | **`0.0445`** | **`0.0231`** | **`0.0634`** | `0.0920` | `1,782 / 132 / 106 / 1,982` |

#### Seasonal Regime Breakdown: Monsoon JJAS vs Non-Monsoon

| Regime (Holdout) | Positives / Total (Support) | Model | Precision | Recall | F1 | PR-AUC | Brier | ECE | TP / FP / FN / TN |
|---|---|---|---|---|---|---|---|---|---|
| **Monsoon (JJAS)** | `1,824 / 2,184` (`83.52%`) | Persistence | `0.9716` | `0.9748` | **`0.9732`** | `0.9963` | `0.0449` | `0.0449` | `1,778 / 52 / 46 / 308` |
| **Monsoon (JJAS)** | `1,824 / 2,184` (`83.52%`) | Model D | `0.9409` | `0.9770` | `0.9586` | `0.9954` | `0.0465` | `0.0169` | `1,782 / 112 / 42 / 248` |
| **Non-Monsoon** | **`64 / 1,818` (`3.52%`)** | Persistence | `0.0781` | `0.0781` | **`0.0781`** | `0.0371` | `0.0649` | `0.0649` | `5 / 59 / 59 / 1,695` |
| **Non-Monsoon** | **`64 / 1,818` (`3.52%`)** | Model D | **`0.0000`** | **`0.0000`** | **`0.0000`** | `0.0408` | `0.0420` | `0.0419` | `0 / 20 / 64 / 1,734` |

#### Root-Cause Investigation: Non-Monsoon Zero Recall (`0.0`)

Direct forensic inspection of the `64` positive non-monsoon hours revealed:
1. **Hazard driver shift:** `58 / 64` (`90.6%`) non-monsoon hazard hours are triggered exclusively by **`wind_gusts_10m > 36 km/h`**, `6 / 64` by `wave_height > 1.2 m`, and `0 / 64` by sustained `wind_speed_10m > 28 km/h`.
2. **Diurnal morning-noon peak:** Target hours concentrate sharply between **09:00 and 11:00 IST** (`36 / 64` occurrences at `09h–11h`, peaking at `10:00 IST` with `15` cases), meaning the `t+6h` decision input at `03:00–05:00 IST` sees calm pre-dawn land-breeze conditions.
3. **Under-threshold probability compression:** Across all `64` positive non-monsoon events, Model D outputs probabilities between **`0.0077` (min), `0.0320` (median), and `0.3206` (max)** — never crossing the `0.45` threshold (`0` TP). Linear logistic weights dominated by monsoon wave height under-weight `sin/cos` time-of-day gust interactions. (Even persistence detects only `5 / 64`, `F1 = 0.0781`.)

---

## 6. Safety-Engine Robustness Audit (`Phase 5`)

Adversarial regression script created at `evaluation/runners/safety_robustness_audit.ts` (reports stored in `safety_robustness_pre_hardening.json` and `safety_robustness_post_hardening.json`). Vessel numerical limits in `src/data/vessels.ts` were **NOT modified**.

### 6.1 Pre-Hardening Findings vs Post-Hardening Fixes

| Probe ID | Severity | Failure Condition Tested | Pre-Hardening Result | Post-Hardening Result | Code Fix Applied |
|---|---|---|---|---|---|
| `ROBUST_01_PARTIAL_MISSING_23_OF_24_HOURS` | **Critical** | `23/24` hours `NaN` `waveHeightM`, `1` hour `0.4 m` | **FAILED (`SAFE`)** | **PASSED (`UNSAFE`)** | `safetyEngine.ts`: requires `>=75%` valid hourly telemetry when series `>=12` rows |
| `ROBUST_02_NEGATIVE_WAVE_CORRUPT_UNITS` | **Critical** | Corrupt negative `-2.5 m` wave height | **FAILED (`SAFE`)** | **PASSED (`UNSAFE`)** | `safetyEngine.ts`: rejects `<0` or `>25 m` wave, `<0` or `>300 km/h` wind, `<0` or `>350 km/h` gust as `UNSAFE` |
| `ROBUST_03_EXTREME_IMPOSSIBLE_WAVE_UNITS_45M` | **Critical** | Corrupt `45 m` wave height | PASSED (`UNSAFE`, Critic flags anomaly) | **PASSED (`UNSAFE`)** | Existing guard preserved |
| `ROBUST_04_STALE_FORECAST_72H_OLD` | **Critical** | `72h`-stale `fetchedAtIso` with calm waves | **FAILED (`SAFE`)** | **PASSED (`UNSAFE`)** | `safetyEngine.ts` + `critic.ts`: `>24h` stale -> `CAUTION`; `>48h` stale -> `UNSAFE` (with deterministic `referenceNowMs` param for historical/fixture replay) |
| `ROBUST_05_MALFORMED_TIMESTAMP` | **Critical** | `fetchedAtIso = "not-a-timestamp"` | **FAILED (`SAFE`)** | **PASSED (`UNSAFE`)** | `safetyEngine.ts` + `critic.ts`: invalid/NaN `fetchedAtIso` immediately returns `UNSAFE` |
| `ROBUST_06_CONFLICTING_INCOIS_VS_OPEN_METEO_IN_SAFETY_ENGINE` | **Critical** | INCOIS OSF `2.8 m` / `45 km/h` vs `hourly24h` `0.4 m` | **FAILED (`SAFE`)** | **PASSED (`UNSAFE`)** | `safetyEngine.ts`: inspects first `8` `incoisOsf.timeline` points conservatively, flags `RULE_SOURCE_CONFLICT_CONSERVATIVE` at `>=0.5 m` or `>=10 km/h` divergence; `marineApi.ts` uses `Math.max` instead of masking conflicts or writing `0` for dual-nulls |
| `ROBUST_07_UNKNOWN_VESSEL_CLASS_STRICT_FALLBACK` | **High** | Unknown vessel ID fallback | **FAILED** (returned `motorized_14m`: `1.8m / 38 km/h`) | **PASSED** (`country_craft_8m`: `1.2m / 28 km/h`) | `src/data/vessels.ts`: `getVesselClass` defaults to strictest `VESSEL_CLASSES[0]` |
| `ROBUST_08_INSIDE_MPA_ESCALATION` | **High** | Position inside Malvan MPA (`CRITICAL` alert) | **FAILED (`SAFE`)** | **PASSED (`CAUTION`)** | `src/agents/critic.ts`: escalates `geofence.insideMpa` out of `SAFE` -> `CAUTION` with `MPA_RESTRICTION_ACTIVE` |
| `ROBUST_09_CYCLONE_PROXIMITY_WITHOUT_TEXT_ADVISORY` | **Critical** | `activeCyclones` Red/Orange `<350 km` with `cycloneAdvisory: null` | **FAILED (`SAFE`)** | **PASSED (`UNSAFE`)** | `safetyEngine.ts`: enforces deterministic cyclone radius rules (`<350 km` or Red/Orange `<500 km` -> `UNSAFE`; `<500 km` -> `CAUTION`) directly on structured array |

### 6.2 Additional Safety & Boundary Checks Audited

- **UNSAFE Lock vs Gemini Synthesizer:** Verified in `server.ts` (`/api/synthesize` injects `LOCKED_VERDICT` in system prompt and structured fallback only returns the pre-computed `verdict`). *Remaining caveat:* `GEMINI_API_KEY` is not set in this environment, so live LLM output generation was not exercised; additionally, no post-LLM regex/contradiction guard validates raw prose returned by Gemini before rendering to the user.
- **Geofence Coordinate Validation (`src/tools/geofence.ts`):** Rejects `NaN`, non-finite, out-of-range lat (`[-90, 90]`) / lon (`[-180, 180]`), and landlocked inland coordinates.
- **A* Router (`src/tools/astarRouter.ts`, lines 205–212) — Open Gap:** When `!reached` (no clear sea path around coastal land/IMBL/hazard grid cells), the router falls back to a 3-point straight line `[start, midpoint, goal]` **without setting `routeBlockedByHazard = true`** (high-severity navigation hazard warning).

---

## 7. Models B & C Feasibility Report (`Phase 6`)

### 7.1 Model B — Chlorophyll-a Forecasting (`OB_CLOUD` & Earthdata Diagnostics)

Live verification (`backend/ml/audit_ml_and_data.py`) cleanly separated product discovery, authentication, and catalog metadata bugs:
1. **Product Availability (NOT Missing):** NASA CMR (`cmr.earthdata.nasa.gov`) returned HTTP `200` with **30 granules each** for `VIIRSJ1_L3m_CHL_NRT`, `MODISA_L3m_CHL_NRT`, and `PACE_OCI_L3M_BGC_NRT`.
2. **Exact Authentication Failure:** Direct download probe to `https://obdaac-tea.earthdatacloud.nasa.gov/ob-cumulus-prod-public/JPSS1_VIIRS.20261214.L3m.DAY.CHL.chlor_a.4km.NRT.nc` returned **HTTP `302` -> `urs.earthdata.nasa.gov` -> HTTP `401` (`text/html; charset=utf-8`, `is_urs_login_gate: true`)** because `EARTHDATA_TOKEN` / `.netrc` bearer authentication is absent (`0` granules downloaded).
3. **Catalog Metadata Bug (`backend/orca_ingestion/catalog.py`):** Collection definitions (lines 25, 39, 52, 65, 78, 91, 104, 118) inaccurately mark `requires_earthdata_auth_for_download: False` despite `obdaac-tea.earthdatacloud.nasa.gov` enforcing Earthdata URS login.
4. **Conclusion for Model B:** Temporally dense multi-day Chl-a time series (`0` valid daily observations; minimum `>=30` cloud-free days required) do not exist locally, so training Model B without valid Earthdata downloads was correctly withheld. MOSDAC remains non-blocking (`optional` only).

### 7.2 Model C — Potential Fishing Zone (PFZ) Intelligence & Ground-Truth Protocol

- **Current Status:** `EXPLORATORY_UNLABELLED_BASELINE_ONLY` (`model_c_pfz_exploratory.json`). Computes SST thermal gradient fronts across `1,059` daily rows (`mean_front_index = 0.4542`, `p90 = 0.5599`) and summarizes the `9`-point INCOIS WMS snapshot (`chl_sst_spatial_corr = 0.6884` on `n=9`). **Does NOT predict fish catch, abundance, or fishing success.**
- **Required Ground-Truth Labels (All Currently Absent):** Georeferenced vessel catch logs (`kg/trip`), standardized fishing effort (soak time / tow hours / vessel days), **Catch Per Unit Effort (CPUE)**, species-level composition (e.g., *Rastrelliger kanagurta* / Bangda, *Sardinella longiceps* / Tarli, *Pampus* / Paplet, *Scomberomorus* / Surmai), and gear class stratification.
- **Candidate Public Fisheries Datasets & Access Restrictions:**
  - **ICAR-CMFRI (Central Marine Fisheries Research Institute):** Annual/regional Maharashtra marine fish landings & stock assessments (aggregate landing-centre statistics rather than fine-grained daily GPS haul logs; academic/MOU data-sharing agreement typically required for sub-district microdata).
  - **Department of Fisheries (Govt. of India / Maharashtra State):** *Handbook on Fisheries Statistics* & seasonal monsoon ban calendars (public aggregate annual tonnage; lacks daily spatial CPUE coordinates).
  - **INCOIS PFZ Feedback Validation Studies:** Published peer-reviewed validation studies along the Konkan/Ratnagiri coast reporting CPUE ratios inside vs outside INCOIS PFZ advisories (literature benchmarks only, not raw operational logbooks unless accessed via formal INCOIS research collaboration).
  - **Global Fishing Watch (GFW) AIS Apparent Fishing Effort:** Public/API access for registered non-commercial research under GFW API Terms of Use; observes >15m AIS-equipped industrial/mechanized vessels and **severely under-represents artisanal `8m` Country Craft and small non-AIS motorized boats**.
- **Scientifically Defensible Future Evaluation Protocol:**
  1. Stratify by gear/vessel class (`gillnet`, `purse-seine`, `trawl`, `artisanal`) to separate detectability from physical environment.
  2. Require spatial-temporal **block cross-validation** (holding out contiguous monsoon/post-monsoon blocks and distinct landing zones) to prevent spatial spillover leakage.
  3. Benchmark against (a) climatological depth/distance-from-shore priors and (b) official INCOIS PFZ distance baselines using **PR-AUC, Hit-Rate vs Effort Ratio, CPUE uplift (paired within-gear comparison), and Brier score**.
  4. Never deploy PFZ heuristics near restricted sanctuaries (`Malvan MPA`) or cross-border IMBL buffers.

---

## 8. Known Limitations

1. **No Live LLM Verification:** `GEMINI_API_KEY` is unconfigured; live Gemini multilingual synthesis, numeric faithfulness, and locked-verdict compliance over free-form model output remain unverified end-to-end.
2. **No In-Situ Buoy Ground Truth:** Backtesting (`3,240` vessel-days) validates consistency between `safetyEngine.ts` and ERA5/Open-Meteo hourly reanalysis — **not** against Ratnagiri wave-rider buoys or real casualty/abort records.
3. **Zero Non-Monsoon Gust-Burst Skill in Model D:** Experimental ML risk (`0.0` non-monsoon recall) fails specifically on coastal morning land-sea transition gusts (`09:00–11:00 IST`) and must remain advisory-disabled or strictly isolated from deterministic safety.
4. **Missing Chlorophyll History (`EARTHDATA_TOKEN` absent):** Zero satellite Chl-a time series exist locally; EO causal summaries degrade cleanly to unavailable/WMS snapshot only.
5. **No Fisheries Catch Labels:** Model C cannot measure fishing accuracy or CPUE uplift.
6. **Ratnagiri Single-Grid Constraint:** Multi-year historical tables cover one offshore marine cell and one coastal weather cell (`27.4 km` apart); generalization to Jaigad, Mirkarwada, Malvan, or other Indian harbors is untested for ML models.
7. **Navigation Router Fallback Flag (`astarRouter.ts`):** When A* search fails to reach destination (`!reached`), the geometric fallback does not toggle `routeBlockedByHazard = true`.
8. **Synthetic Fixture Contamination of MPA Coordinates:** `84` scenarios in `scenarios_1000.json` place normal-weather coordinates inside Malvan MPA while expecting `"SAFE"`.

---

## 9. Recommended Corrective Actions

| Priority | Severity | Finding | Corrective Action |
|---|---|---|---|
| **P0** | **Critical** | `astarRouter.ts` fallback returns straight 3-point route when `!reached` without flagging hazard blockage | Set `routeBlockedByHazard = true` and append an explicit blocked-path warning when `!reached` (never silently emit an unverified straight path through land/hazards). |
| **P0** | **Critical** | Live Gemini free-text response lacks deterministic post-generation verifier (`server.ts`) | Add a post-LLM response verifier asserting numeric citations match tool payloads and prohibiting safe language (`safe to depart`, `cleared`) whenever `LOCKED_VERDICT !== 'SAFE'`. Run blind multilingual verification once `GEMINI_API_KEY` is supplied. |
| **P1** | **High** | `scenarios_1000.json` has `84` inside-MPA scenarios marked expected `"SAFE"` | Re-label or move those `84` normal-weather coordinates outside the Malvan Marine Sanctuary polygon with user approval so `orchestration_eval` aligns with `MPA_RESTRICTION_ACTIVE`. |
| **P1** | **High** | `catalog.py` incorrectly declares `requires_earthdata_auth_for_download: False` | Update `backend/orca_ingestion/catalog.py` to `True` for `obdaac-tea.earthdatacloud.nasa.gov` collections so capability metadata matches runtime HTTP `401` URS behavior. |
| **P1** | **High** | Model D non-monsoon zero recall & persistence loss | Retain deterministic `safetyEngine.ts` exclusively; do not promote Model D. If continuing ML research, train separate regime-aware non-linear gradient-boosted models using explicit `hour_ist` × `gust` × `pressure_gradient` features and evaluate cost-sensitive thresholds / PR-AUC by season. |
| **P2** | **Medium** | Model A circular harmonic label | Replace statistical-residual `is_anomaly_event` target with external buoy observations or fixed physical climatology SST exceedance definitions before claiming marine heatwave detection skill. |
| **P2** | **Medium** | `27.4 km` offshore/harbor coordinate split in historical Open-Meteo ingest | Sample harbor-aligned ERA5 atmospheric variables at the offshore marine cell (or co-locate buoys) in future collection runs to prevent coastal-wind / offshore-wave spatial bias. |
| **P3** | **Low** | No Earthdata Chl-a series / no catch labels | Supply `EARTHDATA_TOKEN` to populate `60–90` days of Ratnagiri `VIIRSJ1`/`MODISA`/`PACE` granules for Model B; seek ICAR-CMFRI / INCOIS validation logs before any supervised Model C work. |

---

## 10. Final Readiness Classification

| Deployment Tier | Status | Evidence Summary |
|---|---|---|
| **Controlled Demonstrations** | **READY** | Deterministic safety engine (`9/9` adversarial probes, `0` false-safes across `2,405` checks and `3,240` historical days), clean TypeScript build, honest `missing/unavailable` disclosure, MPA/IMBL geofence protection, and reproducible evaluation/ML artifacts. |
| **Research Evaluation** | **READY (with documented caveats)** | Leak-free chronological splits, reproducible historical Open-Meteo archive, clear separation of statistical/reanalysis baselines vs direct observations, and transparent non-monsoon failure diagnosis. |
| **Operational Maritime Deployment** | **NOT READY** | **Hard blockers:** (1) `GEMINI_API_KEY` absent & no post-LLM output guard; (2) no in-situ Ratnagiri buoy/IMD operational calibration of reanalysis thresholds; (3) `astarRouter.ts` `!reached` unflagged fallback; (4) missing live `EARTHDATA_TOKEN` Chl-a history & `HTTP 403` INCOIS vector PFZ feed; (5) zero labelled fisheries catch/CPUE validation; (6) Models A & D fail to beat persistence on event F1 (`0.0` non-monsoon gust recall in Model D). |

---

## Reproducibility Commands

```powershell
# 1. Python ingestion test suite
$env:PYTHONPATH="backend"; .\.venv\Scripts\python.exe -m pytest -v backend/tests/test_ingestion.py

# 2. Independent ML, baseline, provenance, and NASA Earthdata probe audit
.\.venv\Scripts\python.exe backend/ml/audit_ml_and_data.py

# 3. Non-destructive TypeScript evaluation suite reproduction (writes to audit_2026-12-16)
npx tsx evaluation/runners/audit_reproduce.ts

# 4. Adversarial safety-engine robustness regression suite
npx tsx evaluation/runners/safety_robustness_audit.ts

# 5. TypeScript check & production build
npm run lint
npm run build
```
