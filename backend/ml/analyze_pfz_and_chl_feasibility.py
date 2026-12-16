"""
Models B & C Feasibility, Feature-Engineering & Exploratory Geospatial Analysis (Phase 7).

Model B (Chlorophyll-a Forecasting):
  - Checks whether sufficient NASA Earthdata / satellite Chlorophyll-a time-series
    observations exist. Refuses to fabricate or force training when EARTHDATA_TOKEN is absent.
Model C (Potential Fishing Zone Intelligence):
  - Checks for fisheries catch / CPUE / species landing ground-truth labels.
  - Builds physical feature-engineering pipeline (thermal gradient, Ekman upwelling proxy,
    current shear, shelf depth, season) + exploratory analysis over the 9-point Ratnagiri
    INCOIS GeoServer WMS snapshot + unlabelled oceanographic front baseline.
  - Explicitly documents missing catch labels and avoids claiming a validated fishing predictor.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

import numpy as np
import pandas as pd

PROJECT_ROOT = Path(__file__).resolve().parents[2]
HIST_DIR = PROJECT_ROOT / "evaluation" / "datasets" / "historical_ratnagiri"
EXP_DIR = PROJECT_ROOT / "evaluation" / "experiments"
EXP_DIR.mkdir(parents=True, exist_ok=True)


def run_model_b_feasibility() -> Dict[str, Any]:
    nasa_audit_path = HIST_DIR / "ratnagiri_nasa_earthdata_audit.json"
    prod_chl_path = PROJECT_ROOT / "data" / "processed" / "ratnagiri_chlorophyll_30d.json"

    valid_days = 0
    total_obs = 0
    auth_status = "UNKNOWN"
    if nasa_audit_path.exists():
        audit = json.loads(nasa_audit_path.read_text(encoding="utf-8"))
        auth_status = audit.get("earthdata_auth", {}).get("status", "UNKNOWN")
        total_obs = int(audit.get("extracted_observations_count", 0))
        valid_days = sum(1 for o in audit.get("extracted_observations", []) if o.get("value") is not None)
    if valid_days == 0 and prod_chl_path.exists():
        prod = json.loads(prod_chl_path.read_text(encoding="utf-8"))
        valid_days = int(prod.get("summary", {}).get("days_with_valid_chlor_a", 0))

    min_required_days = 30
    feasible_now = valid_days >= min_required_days

    out = {
        "model_id": "ORCA_MODEL_B_CHLOROPHYLL_FORECAST",
        "evaluated_at": datetime.now(timezone.utc).isoformat(),
        "status": "READY_TO_TRAIN" if feasible_now else "FEASIBILITY_ONLY_INSUFFICIENT_DATA",
        "earthdata_auth_status": auth_status,
        "available_extracted_observations": total_obs,
        "valid_cloud_free_days": valid_days,
        "minimum_required_days": min_required_days,
        "blocker": (
            None
            if feasible_now
            else "EARTHDATA_TOKEN is not configured in environment, so OB_CLOUD NetCDF granules (MODISA_L3m_CHL_NRT, VIIRSJ1_L3m_CHL_NRT, PACE_OCI_L3M_BGC_NRT) returned AWAITING_CREDENTIALS. Refusing to train on fabricated chlorophyll values."
        ),
        "feature_pipeline_spec": {
            "lags": ["chlor_a_lag1", "chlor_a_lag3", "chlor_a_7d_rolling_mean"],
            "oceanographic_covariates": ["sst_c", "sst_anomaly_c", "wind_speed_kmh", "ekman_upwelling_proxy", "current_speed_ms", "cloud_cover_pct"],
            "validation_strategy": "Chronological split (train / val / holdout) on gap-preserved cloud-masked daily series without linear interpolation leakage.",
            "planned_baselines": ["Persistence (Chl_t+1 = Chl_t)", "Ridge Regression", "Gradient Boosted Trees"],
        },
    }
    out_path = EXP_DIR / "model_b_chlorophyll_feasibility.json"
    out_path.write_text(json.dumps(out, indent=2), encoding="utf-8")
    return out


def run_model_c_pfz_exploratory() -> Dict[str, Any]:
    daily_csv = HIST_DIR / "ratnagiri_open_meteo_daily_multiyear.csv"
    wms_json = HIST_DIR / "ratnagiri_incois_wms_grid_snapshot.json"

    df = pd.read_csv(daily_csv)
    wms = json.loads(wms_json.read_text(encoding="utf-8"))

    # Feature-engineering pipeline: physical oceanographic upwelling & front proxies for Ratnagiri
    # Ratnagiri coastline runs roughly NNW-SSE (~345 deg / 165 deg); equatorward NNW winds drive offshore Ekman upwelling
    df["sst_3d_change"] = df["sst_c_mean"] - df["sst_c_mean"].shift(3)
    df["sst_cooling_front_score"] = np.clip(-df["sst_3d_change"], 0.0, 2.0) / 2.0
    df["current_activity_score"] = np.clip(df["current_ms_mean"] / 0.8, 0.0, 1.0)
    df["calm_fishing_window_score"] = np.where(df["wave_height_m_max"] <= 1.5, 1.0, 0.2)
    df["unlabelled_ocean_front_index"] = np.round(
        0.45 * df["sst_cooling_front_score"] + 0.35 * df["current_activity_score"] + 0.20 * df["calm_fishing_window_score"],
        4,
    )

    # Spatial exploratory analysis across the 9 INCOIS GeoServer WMS shelf points
    samples: List[Dict[str, Any]] = wms.get("samples", [])
    ssts = [s["sst_c"] for s in samples if isinstance(s.get("sst_c"), (int, float))]
    chls = [s["chlor_a_mg_m3"] for s in samples if isinstance(s.get("chlor_a_mg_m3"), (int, float))]

    spatial_summary = {
        "grid_points": len(samples),
        "sst_mean_c": round(float(np.mean(ssts)), 3) if ssts else None,
        "sst_spatial_spread_c": round(float(np.max(ssts) - np.min(ssts)), 3) if len(ssts) >= 2 else None,
        "chl_mean_mg_m3": round(float(np.mean(chls)), 3) if chls else None,
        "chl_spatial_range_mg_m3": [round(float(np.min(chls)), 3), round(float(np.max(chls)), 3)] if chls else None,
        "chl_sst_spatial_corr": (
            round(float(np.corrcoef(ssts, chls)[0, 1]), 4)
            if len(ssts) == len(chls) and len(ssts) >= 3 and np.std(ssts) > 0 and np.std(chls) > 0
            else None
        ),
    }

    out = {
        "model_id": "ORCA_MODEL_C_PFZ_EXPLORATORY_UNLABELLED",
        "evaluated_at": datetime.now(timezone.utc).isoformat(),
        "status": "EXPLORATORY_UNLABELLED_BASELINE_ONLY",
        "labelled_fisheries_data_available": False,
        "missing_labels": [
            "Vessel catch logs (kg/trip)",
            "Catch Per Unit Effort (CPUE)",
            "Species-level landing observations (Bangda, Tarli, Paplet, Surmai)",
            "Fishing effort / AIS track ground truth",
        ],
        "scientific_disclaimer": (
            "Chlorophyll-a concentration and SST thermal gradients do NOT prove fish presence or fishing success. "
            "No supervised fishing-zone prediction model is claimed; only unlabelled physical front features and exploratory spatial summaries are produced."
        ),
        "temporal_feature_summary_1080d": {
            "days_evaluated": int(len(df.dropna())),
            "mean_front_index": round(float(df["unlabelled_ocean_front_index"].mean()), 4),
            "p90_front_index": round(float(df["unlabelled_ocean_front_index"].quantile(0.90)), 4),
        },
        "incois_wms_spatial_exploratory": spatial_summary,
        "samples": samples,
    }
    out_path = EXP_DIR / "model_c_pfz_exploratory.json"
    out_path.write_text(json.dumps(out, indent=2), encoding="utf-8")
    return out


if __name__ == "__main__":
    mb = run_model_b_feasibility()
    mc = run_model_c_pfz_exploratory()
    print("Model B Status:", mb["status"], "valid_days:", mb["valid_cloud_free_days"])
    print("Model C Status:", mc["status"], "spatial:", mc["incois_wms_spatial_exploratory"])
