# ORCA Data Quality & Provenance Audit Report

**Audit Date:** 2026-12-16  
**Primary Region:** Ratnagiri, Maharashtra, India (`16.9944°N, 73.2756°E`, Shelf BBox `72.3–73.5°E, 16.3–17.5°N`)  
**Manifest:** [`evaluation/datasets/historical_ratnagiri/ratnagiri_historical_manifest.json`](file:///D:/Swastik%20coding/AntiGravity/orca-%E2%80%94-marine-ecosystem-reasoning-with-collaborative-agents/evaluation/datasets/historical_ratnagiri/ratnagiri_historical_manifest.json)

---

## 1. Historical & Live Datasets Collected / Audited

| Source | Product / Endpoint | Time Range | Rows / Coverage | Null / Cloud Masking | Data Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Open-Meteo Marine & ERA5 Archive** | Hourly Marine + Weather (`ratnagiri_open_meteo_hourly_multiyear.csv`, `daily_multiyear.csv`) | `2024-01-01` to `2026-12-15` (1,080 days) | `25,920` hourly rows, `1,080` daily rows | `0` nulls across 14 variables | `model_estimate` (reanalysis/model) |
| **INCOIS GeoServer WMS** | `PFZ-TUNA-SST-CHL:sst` & `PFZ-TUNA-SST-CHL:chl` `GetFeatureInfo` (`ratnagiri_incois_wms_grid_snapshot.json`) | Snapshot `2026-12-16T13:42Z` | 3×3 Ratnagiri shelf grid (`9` points) | `9/9` valid SST (`27.4–29.4°C`), `9/9` valid Chl-a (`0.19–6.26 mg/m³`) | `official_observation` |
| **INCOIS THREDDS OSF** | `rsmc_coast_ww3_20261215.nc`, `CURRENTS_NIO_20261214.nc`, `SST_NIO_20261214.nc` | 5-day forecast (`2026-12-16`) | 3-hourly Ratnagiri shelf slice | NaNs preserved honestly | `official_forecast` |
| **NASA Earthdata CMR (`OB_CLOUD`)** | `VIIRSJ1_L3m_CHL_NRT`, `MODISA_L3m_CHL_NRT`, `PACE_OCI_L3M_BGC_NRT` (`ratnagiri_nasa_earthdata_audit.json`) | 45-day search window (`2026-11-01`..`2026-12-15`) | `30` CMR hits per sensor (`90` total) | `0` granules downloaded (`AWAITING_CREDENTIALS`: `EARTHDATA_TOKEN` absent) | `unavailable` (downloads blocked) |
| **INCOIS MFAS-PFZ WMS (`PFZ_Automation`, `PFZ_Sectors`, `PFZ_EEZ`, `BathymteryImage`)** | Public GeoServer WMS Layers | Live probe `2026-12-16` | All 8 MFAS-PFZ WMS layers return `200 image/png` | Visual PFZ lines, sectors, EEZ, bathymetry, SST, Chl-a, landing centres active | `official_observation` |
| **INCOIS Tide Gauges** | `TideGauges/wms` | Live probe `2026-12-16` | TideGauges WMS `1` station metadata only | Real-time water-level series unavailable | `ACCESS_BLOCKED` (`model_estimate` M2/S2/K1 used for tides) |
| **GDACS + IMD RSMC Delhi** | GDACS NIO TC Feed + RSMC HTML probe | Live probe `2026-12-16` | HTTP `200` (`0` active NIO cyclones) | Structured IMD JSON (`IMD_API_KEY`) absent | `official_observation` (GDACS) / `AWAITING_CREDENTIALS` (IMD JSON) |
| **ISRO MOSDAC (`EOS-06`)** | `apios/collections.json` + `datasets.json` | Live probe `2026-12-16` | OpenSearch `E06OCM_L3_LAC_CQ` HTTP `200` | Authenticated `mdapi.py` downloads blocked | `AWAITING_CREDENTIALS` (`MOSDAC_USERNAME`/`PASSWORD` absent) |
| **Fisheries Catch / CPUE Labels** | Repository & open APIs | N/A | **0 records** | Vessel catch logs, CPUE, and species landings absent | `unavailable` |

---

## 2. Quality Controls & Provenance Guarantees Verified

1. **Zero Fabrication:** Cloud-masked or credential-blocked satellite Chlorophyll-a fields remain strictly `null` (`unavailable`). Missing critical forecast inputs in `safetyEngine.ts` trigger `RULE_MISSING_CRITICAL_TELEMETRY` (`UNSAFE`) rather than defaulting to `SAFE`.
2. **Duplicate Prevention:** `collect_ratnagiri_historical.py` deduplicates hourly records by ISO timestamp and tracks `seen_ids` per NASA CMR granule.
3. **Synthetic Isolation:** All 1,000 synthetic evaluation scenarios and ORCA LAB Simulator runs are explicitly tagged (`synthetic_or_historical: "synthetic"`, `data_status: "synthetic_input"`) and stored solely under `evaluation/` without touching production endpoints or `data/`.
4. **Known Gaps:**
   - NASA Earthdata `OB_CLOUD` NetCDF granules require `EARTHDATA_TOKEN` in `.env` / environment to populate local `data/processed/ratnagiri_chlorophyll_30d.json`.
   - Official fisheries catch/CPUE labels are absent; therefore, supervised PFZ catch prediction cannot be validated until real landing/logbook data is acquired.
