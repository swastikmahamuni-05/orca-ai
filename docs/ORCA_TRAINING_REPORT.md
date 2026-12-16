# ORCA Marine Machine Learning Training & Feasibility Report (Phase 7)

**Generated:** 2026-12-16  
**Target Region:** Ratnagiri, Maharashtra, India (`16.9297°N, 73.0273°E` offshore / `16.9944°N, 73.2756°E` harbor)  
**Reproducible Scripts:** `backend/ml/train_sst_anomaly.py`, `backend/ml/train_marine_risk.py`, `backend/ml/analyze_pfz_and_chl_feasibility.py`

---

## 1. Summary of Models & Status

| Model | Task | Data Available | Execution Status | Key Holdout Result |
| :--- | :--- | :--- | :--- | :--- |
| **Model A** (`ORCA_MODEL_A_SST_ANOMALY_V1`) | Daily SST & Thermal Anomaly Detection | `1,080` daily rows (`2024-01-01`..`2026-12-15`, Open-Meteo Marine + ERA5) | **TRAINED & EVALUATED** | RMSE `0.0968°C`, Anomaly F1 `0.8989` (beats Climatology `0.8308°C` & Persistence F1 `0.8913`) |
| **Model B** (`ORCA_MODEL_B_CHLOROPHYLL_FORECAST`) | Daily Chlorophyll-a Forecasting | `0` downloaded NASA NetCDF granules (`EARTHDATA_TOKEN` absent) | **FEASIBILITY ONLY (BLOCKED)** | Refused training on fabricated data; pipeline ready once `>=30` cloud-free days collected |
| **Model C** (`ORCA_MODEL_C_PFZ_EXPLORATORY_UNLABELLED`) | Potential Fishing Zone Intelligence | `0` catch/CPUE labels; `9` INCOIS WMS points + `1,080` daily ocean features | **EXPLORATORY BASELINE ONLY** | Feature pipeline + 9-pt INCOIS spatial audit (`chl_sst_corr = 0.6884`); **no validated catch model claimed** |
| **Model D** (`ORCA_MODEL_D_MARINE_RISK_RESEARCH_V1`) | Experimental 6h-Ahead Wave & Risk Forecast | `25,920` hourly rows (`2024-01-01`..`2026-12-15`) | **TRAINED & EVALUATED (RESEARCH ONLY)** | Overall Risk F1 `0.9374`, Brier `0.0445`, ECE `0.0231`; Non-monsoon rare-event recall `0.0` (proves deterministic safety rules cannot be replaced) |

---

## 2. Chronological Validation Splits (Zero Future Leakage)

- **Model A (Daily):** Train `2024-01-01..2025-12-31` (`724` days after 7-day lag warmup), Validation `2026-01-01..2026-06-30` (`181` days), Untouched Holdout `2026-07-01..2026-12-15` (`168` days).
- **Model D (Hourly, 24h buffer gaps between splits):** Train `< 2026-01-01` (`17,538` hours), Validation `2026-01-02..2026-06-30` (`4,320` hours), Untouched Holdout `2026-07-02..2026-12-15` (`4,002` hours).

---

## 3. Detailed Quantitative Results (Untouched Holdout)

### Model A — SST Anomaly Detector
Saved artifact: [`evaluation/experiments/model_a_sst_anomaly.json`](file:///D:/Swastik%20coding/AntiGravity/orca-%E2%80%94-marine-ecosystem-reasoning-with-collaborative-agents/evaluation/experiments/model_a_sst_anomaly.json)
- **Seasonal Climatology Baseline:** MAE `0.6552°C`, RMSE `0.8308°C`
- **Persistence (Lag-1) Baseline:** MAE `0.0762°C`, RMSE `0.1010°C`, Anomaly Precision `0.8039`, Recall `1.0000`, F1 `0.8913`
- **Model A (Causal Ridge + Residual Detector, `alpha=15.0`):** MAE **`0.0718°C`**, RMSE **`0.0968°C`**, Anomaly Precision **`0.8333`**, Recall `0.9756`, F1 **`0.8989`** (`TP=40, FP=8, FN=1, TN=119`).
- **Seasonal Breakdown (Holdout):**
  - Monsoon (JJAS, `92` days): MAE `0.0698°C`, RMSE `0.0899°C`, `6` anomaly events
  - Post-Monsoon (ON, `61` days): MAE `0.0828°C`, RMSE `0.1127°C`, `35` anomaly events
  - Winter (DJF, `15` days): MAE `0.0394°C`, RMSE `0.0616°C`, `0` anomaly events

### Model D — Experimental 6h-Ahead Marine Risk Forecaster (Research Only)
Saved artifact: [`evaluation/experiments/model_d_marine_risk.json`](file:///D:/Swastik%20coding/AntiGravity/orca-%E2%80%94-marine-ecosystem-reasoning-with-collaborative-agents/evaluation/experiments/model_d_marine_risk.json)
- **Wave Height (t+6h) Regression:** Persistence MAE `0.0637m` / RMSE `0.0916m` vs Ridge (`alpha=25.0`) MAE `0.0634m` / RMSE `0.0920m`.
- **Country Craft 8m Threshold Exceedance (t+6h):**
  - Persistence Baseline: Precision `0.9414`, Recall `0.9444`, F1 `0.9429`, Brier `0.0540`, ECE `0.0540`
  - Logistic L2 (`l2=0.002`, `thr=0.45` tuned on validation): Precision `0.9310`, Recall `0.9439`, F1 `0.9374`, **Brier `0.0445`**, **ECE `0.0231`**
- **Seasonal Generalization (Critical Finding):**
  - Monsoon (JJAS, `83.52%` positive rate): Precision `0.9409`, Recall `0.9770`, F1 `0.9586`, ECE `0.0169`
  - Non-Monsoon (`3.52%` positive rate, `64` brief wind/squall exceedances): **Precision `0.0`, Recall `0.0`, F1 `0.0`** (`TP=0, FP=20, FN=64, TN=1734`).
  - **Engineering Conclusion:** Because rare non-monsoon afternoon wind spikes are missed at 6h horizon, Model D is strictly kept as an experimental calibration/research artifact and **MUST NEVER override deterministic `safetyEngine.ts`**.

### Model B & Model C — Feasibility & Exploratory Results
- **Model B (`model_b_chlorophyll_feasibility.json`):** Blocked by missing `EARTHDATA_TOKEN` (`0` extracted NetCDF records). Feature pipeline (`lag1`, `lag3`, `7d mean`, SST, Ekman wind-stress proxy, cloud%) implemented and ready.
- **Model C (`model_c_pfz_exploratory.json`):** Unlabelled physical ocean front index (`mean=0.1456`, `p90=0.3372` over `1,077` days) + 9-point INCOIS GeoServer WMS spatial snapshot (`sst_mean=28.459°C`, `chl_mean=1.38 mg/m³`, spatial `r=0.6884`). **No fisheries catch prediction claimed.**
