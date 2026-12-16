"""
Model A — Ratnagiri SST Anomaly Detection (Phase 7).

Data: evaluation/datasets/historical_ratnagiri/ratnagiri_open_meteo_daily_multiyear.csv
      (2024-01-01 to 2026-12-15, 1,080 daily rows, Open-Meteo Marine & ERA5 archive)
Chronological Split (zero future leakage):
  - Train:   2024-01-01 .. 2025-12-31
  - Val:     2026-01-01 .. 2026-06-30
  - Holdout: 2026-07-01 .. 2026-12-15
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

import numpy as np
import pandas as pd

PROJECT_ROOT = Path(__file__).resolve().parents[2]
DATA_CSV = PROJECT_ROOT / "evaluation" / "datasets" / "historical_ratnagiri" / "ratnagiri_open_meteo_daily_multiyear.csv"
EXP_DIR = PROJECT_ROOT / "evaluation" / "experiments"
EXP_DIR.mkdir(parents=True, exist_ok=True)


def _season_label(month: int) -> str:
    if 6 <= month <= 9:
        return "Monsoon (JJAS)"
    if 10 <= month <= 11:
        return "Post-Monsoon (ON)"
    if month == 12 or month <= 2:
        return "Winter (DJF)"
    return "Pre-Monsoon (MAM)"


def _build_features(df: pd.DataFrame) -> pd.DataFrame:
    d = df.copy()
    d["dt"] = pd.to_datetime(d["date"])
    d["doy"] = d["dt"].dt.day_of_year
    d["month"] = d["dt"].dt.month
    d["season"] = d["month"].map(_season_label)

    # Purely causal lagged & harmonic features (no future leakage)
    d["sin1"] = np.sin(2 * np.pi * d["doy"] / 365.25)
    d["cos1"] = np.cos(2 * np.pi * d["doy"] / 365.25)
    d["sin2"] = np.sin(4 * np.pi * d["doy"] / 365.25)
    d["cos2"] = np.cos(4 * np.pi * d["doy"] / 365.25)
    d["sst_lag1"] = d["sst_c_mean"].shift(1)
    d["sst_lag3"] = d["sst_c_mean"].shift(3)
    d["sst_lag7_mean"] = d["sst_c_mean"].shift(1).rolling(7).mean()
    d["wind_lag1"] = d["wind_kmh_mean"].shift(1)
    d["cloud_lag1"] = d["cloud_cover_pct_mean"].shift(1)
    d["pressure_lag1"] = d["pressure_hpa_mean"].shift(1)
    return d.dropna().reset_index(drop=True)


def _fit_ridge(X: np.ndarray, y: np.ndarray, alpha: float = 1.0) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    mu = X.mean(axis=0)
    sd = np.where(X.std(axis=0) > 1e-8, X.std(axis=0), 1.0)
    Xs = (X - mu) / sd
    Xb = np.hstack([np.ones((Xs.shape[0], 1)), Xs])
    reg = np.eye(Xb.shape[1]) * alpha
    reg[0, 0] = 0.0  # do not regularize intercept
    w = np.linalg.solve(Xb.T @ Xb + reg, Xb.T @ y)
    return w, mu, sd


def _predict_ridge(X: np.ndarray, w: np.ndarray, mu: np.ndarray, sd: np.ndarray) -> np.ndarray:
    Xs = (X - mu) / sd
    Xb = np.hstack([np.ones((Xs.shape[0], 1)), Xs])
    return Xb @ w


def _clf_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> Dict[str, Any]:
    tp = int(np.sum((y_true == 1) & (y_pred == 1)))
    fp = int(np.sum((y_true == 0) & (y_pred == 1)))
    fn = int(np.sum((y_true == 1) & (y_pred == 0)))
    tn = int(np.sum((y_true == 0) & (y_pred == 0)))
    prec = tp / (tp + fp) if (tp + fp) > 0 else 0.0
    rec = tp / (tp + fn) if (tp + fn) > 0 else 0.0
    f1 = 2 * prec * rec / (prec + rec) if (prec + rec) > 0 else 0.0
    return {
        "tp": tp,
        "fp": fp,
        "fn": fn,
        "tn": tn,
        "precision": round(prec, 4),
        "recall": round(rec, 4),
        "f1": round(f1, 4),
    }


def main() -> None:
    raw = pd.read_csv(DATA_CSV)
    df = _build_features(raw)

    train = df[df["date"] <= "2025-12-31"].copy()
    val = df[(df["date"] >= "2026-01-01") & (df["date"] <= "2026-06-30")].copy()
    test = df[df["date"] >= "2026-07-01"].copy()

    # 1. Seasonal Climatology Baseline (Harmonic DOY fit strictly on train)
    seas_cols = ["sin1", "cos1", "sin2", "cos2"]
    w_seas, mu_seas, sd_seas = _fit_ridge(train[seas_cols].to_numpy(), train["sst_c_mean"].to_numpy(), alpha=0.01)

    for split in (train, val, test):
        split["sst_seasonal_baseline"] = _predict_ridge(split[seas_cols].to_numpy(), w_seas, mu_seas, sd_seas)
        split["sst_anom_c"] = split["sst_c_mean"] - split["sst_seasonal_baseline"]

    # Anomaly event label: extreme seasonal departure beyond 90th percentile of train |anom| (objective statistical threshold)
    anom_threshold_c = float(np.quantile(np.abs(train["sst_anom_c"]), 0.90))
    for split in (train, val, test):
        split["is_anomaly_event"] = (np.abs(split["sst_anom_c"]) >= anom_threshold_c).astype(int)

    # 2. Model A: Causal Ridge SST Forecaster + Residual Anomaly Detector
    feat_cols = ["sin1", "cos1", "sin2", "cos2", "sst_lag1", "sst_lag3", "sst_lag7_mean", "wind_lag1", "cloud_lag1", "pressure_lag1"]
    best_alpha = 1.0
    best_val_rmse = float("inf")
    for alpha in (0.1, 1.0, 5.0, 15.0):
        w_try, mu_try, sd_try = _fit_ridge(train[feat_cols].to_numpy(), train["sst_c_mean"].to_numpy(), alpha=alpha)
        pred_v = _predict_ridge(val[feat_cols].to_numpy(), w_try, mu_try, sd_try)
        rmse_v = float(np.sqrt(np.mean((val["sst_c_mean"].to_numpy() - pred_v) ** 2)))
        if rmse_v < best_val_rmse:
            best_val_rmse = rmse_v
            best_alpha = alpha

    w_mod, mu_mod, sd_mod = _fit_ridge(train[feat_cols].to_numpy(), train["sst_c_mean"].to_numpy(), alpha=best_alpha)

    def eval_split(split: pd.DataFrame) -> Dict[str, Any]:
        y = split["sst_c_mean"].to_numpy()
        y_seas = split["sst_seasonal_baseline"].to_numpy()
        y_pers = split["sst_lag1"].to_numpy()
        y_mod = _predict_ridge(split[feat_cols].to_numpy(), w_mod, mu_mod, sd_mod)

        # Anomaly score from model: predicted anomaly relative to seasonal baseline OR shock residual
        pred_anom_flag = (np.abs(y_mod - y_seas) >= anom_threshold_c * 0.85).astype(int)
        pers_anom_flag = (np.abs(y_pers - y_seas) >= anom_threshold_c * 0.85).astype(int)
        y_anom = split["is_anomaly_event"].to_numpy()

        seasonal_perf: Dict[str, Any] = {}
        for s_name, grp in split.groupby("season"):
            idx = grp.index
            pos = split.index.get_indexer(idx)
            seasonal_perf[str(s_name)] = {
                "days": int(len(grp)),
                "mae_c": round(float(np.mean(np.abs(y[pos] - y_mod[pos]))), 4),
                "rmse_c": round(float(np.sqrt(np.mean((y[pos] - y_mod[pos]) ** 2))), 4),
                "anomaly_events": int(np.sum(y_anom[pos])),
            }

        return {
            "rows": int(len(split)),
            "baselines": {
                "seasonal_climatology": {
                    "mae_c": round(float(np.mean(np.abs(y - y_seas))), 4),
                    "rmse_c": round(float(np.sqrt(np.mean((y - y_seas) ** 2))), 4),
                },
                "persistence_lag1": {
                    "mae_c": round(float(np.mean(np.abs(y - y_pers))), 4),
                    "rmse_c": round(float(np.sqrt(np.mean((y - y_pers) ** 2))), 4),
                    "anomaly_detection": _clf_metrics(y_anom, pers_anom_flag),
                },
            },
            "model_a_ridge_detector": {
                "mae_c": round(float(np.mean(np.abs(y - y_mod))), 4),
                "rmse_c": round(float(np.sqrt(np.mean((y - y_mod) ** 2))), 4),
                "anomaly_detection": _clf_metrics(y_anom, pred_anom_flag),
                "seasonal_breakdown": seasonal_perf,
            },
        }

    artifact = {
        "model_id": "ORCA_MODEL_A_SST_ANOMALY_V1",
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "region": "Ratnagiri Offshore Shelf (16.9297N, 73.0273E)",
        "data_source": "Open-Meteo Marine & ERA5 Archive (model_estimate)",
        "split_sizes": {"train": int(len(train)), "val": int(len(val)), "holdout_test": int(len(test))},
        "anomaly_threshold_c": round(anom_threshold_c, 4),
        "hyperparameters": {"ridge_alpha": best_alpha, "features": feat_cols},
        "weights": {
            "model_weights": [round(float(x), 6) for x in w_mod],
            "seasonal_weights": [round(float(x), 6) for x in w_seas],
        },
        "validation_metrics": eval_split(val),
        "holdout_test_metrics": eval_split(test),
        "limitations": [
            "Trained on Open-Meteo Marine daily SST reanalysis/model output for a single Ratnagiri offshore cell; not cross-validated against in-situ buoy thermistors.",
            "Does not replace official INCOIS/NASA satellite SST observations.",
        ],
    }

    out_path = EXP_DIR / "model_a_sst_anomaly.json"
    out_path.write_text(json.dumps(artifact, indent=2), encoding="utf-8")
    print("Model A saved ->", out_path)
    print("Holdout Test:", json.dumps(artifact["holdout_test_metrics"], indent=2))


if __name__ == "__main__":
    main()
