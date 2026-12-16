# ORCA Marine ML Model Cards

## 1. Model A — `ORCA_MODEL_A_SST_ANOMALY_V1`
- **Type:** Causal Ridge Regression + Seasonal Harmonic Residual Anomaly Detector
- **Intended Use:** Research & observatory monitoring of unusual sea-surface temperature departures near Ratnagiri, Maharashtra (`16.9297°N, 73.0273°E`).
- **Training Data:** `724` daily observations (`2024-01-01`..`2025-12-31`) from Open-Meteo Marine & ERA5 archive (`model_estimate`).
- **Evaluation:** Evaluated chronologically on `181` validation days and `168` untouched holdout days (`2026-07-01`..`2026-12-15`): Holdout MAE `0.0718°C`, RMSE `0.0968°C`, Anomaly F1 `0.8989`.
- **Limitations & Out-of-Scope:** Trained on model reanalysis for one Ratnagiri offshore cell; not validated against in-situ moorings or other Indian coasts.

---

## 2. Model D — `ORCA_MODEL_D_MARINE_RISK_RESEARCH_V1`
- **Type:** Experimental 6-hour-ahead Ridge Wave Forecaster + L2 Logistic Exceedance Classifier
- **Intended Use:** Strictly research-only probabilistic estimation of 6h-ahead Country Craft 8m limit exceedances (`wave > 1.2m OR wind > 28 km/h OR gust > 36 km/h`) near Ratnagiri.
- **Safety Constraint:** **PROHIBITED** from overriding deterministic `safetyEngine.ts` or `critic.ts` `UNSAFE` verdicts.
- **Training Data:** `17,538` hourly rows (`2024-01-01`..`2025-12-31`) with causal lag/pressure-tendency/cyclical features.
- **Evaluation:** Holdout (`4,002` hours): Overall F1 `0.9374`, Brier `0.0445`, ECE `0.0231`; Monsoon F1 `0.9586`; **Non-Monsoon rare-event Recall `0.0`** (`FN=64`).
- **Limitations & Ethical/Safety Warning:** Fails to anticipate rare non-monsoon afternoon wind spikes 6h ahead; does not incorporate cyclone advisories or lightning cells; Ratnagiri-only.

---

## 3. Model B (Chlorophyll-a Forecasting) & Model C (PFZ Exploratory)
- **Status:** Not trained as supervised production models due to missing NASA `OB_CLOUD` downloaded granules (`EARTHDATA_TOKEN` absent) and missing fisheries catch/CPUE ground-truth labels.
- **Critical Scientific Limitation:** Satellite Chlorophyll-a and SST gradients indicate primary productivity / thermal fronts, **not** fish presence or catchability.
