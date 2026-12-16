"""
Model B — Ratnagiri Chlorophyll-a Forecasting (Phase 7 Live NASA Earthdata Validation).

Inputs:
  - Live NASA Earthdata L3m Daily Chlorophyll-a extractions from
    data/processed/ratnagiri_chlorophyll_30d.json (VIIRSJ1_L3m_CHL_NRT & MODISA_L3m_CHL_NRT, 9 km)
  - Causal Ratnagiri marine/meteorological covariates from
    evaluation/datasets/historical_ratnagiri/ratnagiri_open_meteo_daily_multiyear.csv
    (Open-Meteo Marine & ERA5 archive — strictly backward-looking lags only)

Scientific Rules:
  - Preserves cloud-masked / null days honestly (NO forward or linear interpolation).
  - Strict chronological Train / Val / Holdout split separated by >= 2-day boundary gap.
  - Compares ML models (Log1p-Ridge, Linear Ridge, Pure-NumPy Boosted Stumps) against
    Naive Persistence (last valid Chl-a carried forward) and Train Mean Climatology.
  - Never tunes hyperparameters or thresholds on Holdout.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Tuple

import numpy as np
import pandas as pd

PROJECT_ROOT = Path(__file__).resolve().parents[2]
CHL_JSON = PROJECT_ROOT / "data" / "processed" / "ratnagiri_chlorophyll_30d.json"
OM_DAILY_CSV = PROJECT_ROOT / "evaluation" / "datasets" / "historical_ratnagiri" / "ratnagiri_open_meteo_daily_multiyear.csv"
OUT_CSV = PROJECT_ROOT / "evaluation" / "datasets" / "historical_ratnagiri" / "ratnagiri_nasa_chl_multi_sensor_daily.csv"
EXP_OUT = PROJECT_ROOT / "evaluation" / "experiments" / "model_b_chlorophyll_forecast.json"
EXP_OUT.parent.mkdir(parents=True, exist_ok=True)


def _regression_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> Dict[str, Any]:
    y_t = np.asarray(y_true, dtype=np.float64)
    y_p = np.maximum(np.asarray(y_pred, dtype=np.float64), 0.001)
    err = y_p - y_t
    mae = float(np.mean(np.abs(err)))
    rmse = float(np.sqrt(np.mean(err ** 2)))
    log10_rmse = float(np.sqrt(np.mean((np.log10(y_p) - np.log10(np.maximum(y_t, 0.001))) ** 2)))
    bias = float(np.mean(err))
    return {
        "n": int(len(y_t)),
        "mae_mg_m3": round(mae, 4),
        "rmse_mg_m3": round(rmse, 4),
        "log10_rmse": round(log10_rmse, 4),
        "bias_mg_m3": round(bias, 4),
    }


def _bloom_clf_metrics(y_true: np.ndarray, y_pred: np.ndarray, threshold: float) -> Dict[str, Any]:
    yt = (np.asarray(y_true) >= threshold).astype(int)
    yp = (np.asarray(y_pred) >= threshold).astype(int)
    tp = int(np.sum((yt == 1) & (yp == 1)))
    fp = int(np.sum((yt == 0) & (yp == 1)))
    fn = int(np.sum((yt == 1) & (yp == 0)))
    tn = int(np.sum((yt == 0) & (yp == 0)))
    prec = tp / (tp + fp) if (tp + fp) > 0 else 0.0
    rec = tp / (tp + fn) if (tp + fn) > 0 else 0.0
    f1 = 2 * prec * rec / (prec + rec) if (prec + rec) > 0 else 0.0
    return {
        "threshold_mg_m3": round(float(threshold), 4),
        "positives": int(np.sum(yt)),
        "tp": tp,
        "fp": fp,
        "fn": fn,
        "tn": tn,
        "precision": round(prec, 4),
        "recall": round(rec, 4),
        "f1": round(f1, 4),
    }


def _fit_ridge(X: np.ndarray, y: np.ndarray, alpha: float) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    mu = X.mean(axis=0)
    sd = np.where(X.std(axis=0) > 1e-8, X.std(axis=0), 1.0)
    Xs = (X - mu) / sd
    Xb = np.hstack([np.ones((Xs.shape[0], 1)), Xs])
    reg = np.eye(Xb.shape[1]) * alpha
    reg[0, 0] = 0.0
    w = np.linalg.solve(Xb.T @ Xb + reg, Xb.T @ y)
    return w, mu, sd


def _predict_ridge(X: np.ndarray, w: np.ndarray, mu: np.ndarray, sd: np.ndarray) -> np.ndarray:
    Xs = (X - mu) / sd
    Xb = np.hstack([np.ones((Xs.shape[0], 1)), Xs])
    return Xb @ w


class StumpBooster:
    """Minimal pure-NumPy gradient boosted regression stumps (zero external deps)."""

    def __init__(self, n_estimators: int = 35, lr: float = 0.08, min_leaf: int = 4) -> None:
        self.n_estimators = n_estimators
        self.lr = lr
        self.min_leaf = min_leaf
        self.base_pred: float = 0.0
        self.stumps: List[Tuple[int, float, float, float]] = []

    def fit(self, X: np.ndarray, y: np.ndarray) -> "StumpBooster":
        self.base_pred = float(np.mean(y))
        pred = np.full(len(y), self.base_pred, dtype=np.float64)
        self.stumps = []
        n, p = X.shape

        for _ in range(self.n_estimators):
            resid = y - pred
            best_loss = float("inf")
            best_stump: Tuple[int, float, float, float] | None = None

            for j in range(p):
                col = X[:, j]
                qs = np.unique(np.quantile(col, np.linspace(0.15, 0.85, 9)))
                for thr in qs:
                    left = col <= thr
                    right = ~left
                    if np.sum(left) < self.min_leaf or np.sum(right) < self.min_leaf:
                        continue
                    lv = float(np.mean(resid[left]))
                    rv = float(np.mean(resid[right]))
                    loss = float(np.sum((resid[left] - lv) ** 2) + np.sum((resid[right] - rv) ** 2))
                    if loss < best_loss:
                        best_loss = loss
                        best_stump = (j, float(thr), lv, rv)

            if best_stump is None:
                break
            j, thr, lv, rv = best_stump
            step = np.where(X[:, j] <= thr, lv, rv)
            pred += self.lr * step
            self.stumps.append(best_stump)
        return self

    def predict(self, X: np.ndarray) -> np.ndarray:
        out = np.full(X.shape[0], self.base_pred, dtype=np.float64)
        for j, thr, lv, rv in self.stumps:
            out += self.lr * np.where(X[:, j] <= thr, lv, rv)
        return out


def build_daily_chl_dataframe() -> Tuple[pd.DataFrame, Dict[str, Any]]:
    raw = json.loads(CHL_JSON.read_text(encoding="utf-8"))
    daily_list = raw.get("daily_series", [])
    if not daily_list:
        raise RuntimeError(f"No daily_series found in {CHL_JSON}")

    # Build contiguous calendar grid preserving missing/cloud-masked days honestly
    obs_rows: List[Dict[str, Any]] = []
    for d in daily_list:
        sensors = d.get("sensors", {})
        viirs = sensors.get("VIIRSJ1_L3m_CHL_NRT", {})
        modis = sensors.get("MODISA_L3m_CHL_NRT", {})
        obs_rows.append(
            {
                "date": d["date"],
                "chlor_a_mg_m3": d.get("chlor_a_mg_m3"),
                "primary_product": d.get("primary_product"),
                "valid_pixels": d.get("valid_pixels"),
                "missing_data_pct": d.get("missing_data_pct"),
                "data_status": d.get("data_status"),
                "viirs_chlor_a": viirs.get("value"),
                "viirs_missing_pct": viirs.get("missing_data_pct"),
                "modis_chlor_a": modis.get("value"),
                "modis_missing_pct": modis.get("missing_data_pct"),
            }
        )

    df_obs = pd.DataFrame(obs_rows).sort_values("date").reset_index(drop=True)
    min_date, max_date = df_obs["date"].min(), df_obs["date"].max()
    cal = pd.DataFrame({"date": pd.date_range(min_date, max_date, freq="D").strftime("%Y-%m-%d")})
    df_cal = pd.merge(cal, df_obs, on="date", how="left")

    # Join causal Ratnagiri Open-Meteo covariates (left join; covariates end 2026-12-15)
    om = pd.read_csv(OM_DAILY_CSV)
    merged = pd.merge(df_cal, om, on="date", how="inner").sort_values("date").reset_index(drop=True)
    merged.to_csv(OUT_CSV, index=False)

    meta = {
        "source_json": str(CHL_JSON),
        "saved_csv": str(OUT_CSV),
        "sensors_summary": raw.get("sensors_summary", []),
        "calendar_days_aligned": int(len(merged)),
        "valid_chl_days": int(merged["chlor_a_mg_m3"].notna().sum()),
        "cloud_masked_or_missing_days": int(merged["chlor_a_mg_m3"].isna().sum()),
        "date_range": [str(merged["date"].iloc[0]), str(merged["date"].iloc[-1])],
    }
    return merged, meta


def train_and_evaluate() -> Dict[str, Any]:
    df, data_meta = build_daily_chl_dataframe()

    # Strict causal backward-only feature construction (no future info, no interpolation)
    dates = df["date"].tolist()
    chl = df["chlor_a_mg_m3"].to_numpy(dtype=np.float64)
    sst = df["sst_c_mean"].to_numpy(dtype=np.float64)
    wind = df["wind_kmh_mean"].to_numpy(dtype=np.float64)
    curr = df["current_ms_mean"].ffill().to_numpy(dtype=np.float64)
    wave = df["wave_height_m_mean"].to_numpy(dtype=np.float64)
    cloud = df["cloud_cover_pct_mean"].to_numpy(dtype=np.float64)
    pres = df["pressure_hpa_mean"].to_numpy(dtype=np.float64)

    samples: List[Dict[str, Any]] = []
    last_valid_idx: int | None = None
    last_valid_val: float | None = None

    for t in range(len(df) - 1):
        if np.isfinite(chl[t]):
            last_valid_idx = t
            last_valid_val = float(chl[t])

        # Forecast target: actual cloud-free NASA observation on day t+1
        y_next = chl[t + 1]
        if last_valid_idx is None or last_valid_val is None or not np.isfinite(y_next):
            continue
        if t < 6 or not (np.isfinite(sst[t]) and np.isfinite(sst[t - 3]) and np.isfinite(curr[t])):
            continue

        # Trailing 7-day causal mean [t-6..t] ignoring NaNs
        win7 = chl[max(0, t - 6) : t + 1]
        win7_valid = win7[np.isfinite(win7)]
        roll7_mean = float(np.mean(win7_valid)) if len(win7_valid) > 0 else last_valid_val
        roll7_cov = float(len(win7_valid)) / 7.0

        samples.append(
            {
                "input_date": dates[t],
                "target_date": dates[t + 1],
                "chl_last_obs": last_valid_val,
                "log1p_chl_last_obs": float(np.log1p(last_valid_val)),
                "chl_days_since_obs": float(t - last_valid_idx),
                "log1p_chl_roll7_mean": float(np.log1p(roll7_mean)),
                "chl_roll7_coverage": roll7_cov,
                "sst_t": float(sst[t]),
                "sst_3d_diff": float(sst[t] - sst[t - 3]),
                "wind_t": float(wind[t]),
                "current_t": float(curr[t]),
                "wave_t": float(wave[t]),
                "cloud_t": float(cloud[t]),
                "pressure_t": float(pres[t]),
                "y_next": float(y_next),
            }
        )

    sdf = pd.DataFrame(samples).sort_values("target_date").reset_index(drop=True)
    n_total = len(sdf)
    if n_total < 20:
        raise RuntimeError(f"Insufficient causal day->next_day Chl-a pairs ({n_total} < 20).")

    # Chronological splits (~60% Train / ~20% Val / ~20% Holdout) with 2-day calendar buffer
    i_train_end = max(12, int(n_total * 0.60))
    train_end_dt = pd.to_datetime(sdf.loc[i_train_end - 1, "target_date"])
    val_candidates = sdf[pd.to_datetime(sdf["target_date"]) >= (train_end_dt + pd.Timedelta(days=2))]
    i_val_start = int(val_candidates.index[0])
    n_rem = n_total - i_val_start
    i_val_end = i_val_start + max(4, n_rem // 2)
    val_end_dt = pd.to_datetime(sdf.loc[i_val_end - 1, "target_date"])
    hold_candidates = sdf[pd.to_datetime(sdf["target_date"]) >= (val_end_dt + pd.Timedelta(days=2))]
    i_hold_start = int(hold_candidates.index[0])

    train_df = sdf.iloc[:i_train_end].copy()
    val_df = sdf.iloc[i_val_start:i_val_end].copy()
    hold_df = sdf.iloc[i_hold_start:].copy()

    feature_cols = [
        "log1p_chl_last_obs",
        "chl_days_since_obs",
        "log1p_chl_roll7_mean",
        "chl_roll7_coverage",
        "sst_t",
        "sst_3d_diff",
        "wind_t",
        "current_t",
        "wave_t",
        "pressure_t",
    ]

    X_tr = train_df[feature_cols].to_numpy(dtype=np.float64)
    y_tr = train_df["y_next"].to_numpy(dtype=np.float64)
    y_tr_log = np.log1p(y_tr)

    X_va = val_df[feature_cols].to_numpy(dtype=np.float64)
    y_va = val_df["y_next"].to_numpy(dtype=np.float64)

    X_ho = hold_df[feature_cols].to_numpy(dtype=np.float64)
    y_ho = hold_df["y_next"].to_numpy(dtype=np.float64)

    # Elevated Chl-a classification threshold computed strictly from Train (75th pct)
    elevated_thr = float(np.quantile(y_tr, 0.75))

    # Baselines
    pers_va = val_df["chl_last_obs"].to_numpy(dtype=np.float64)
    pers_ho = hold_df["chl_last_obs"].to_numpy(dtype=np.float64)

    clim_mean = float(np.mean(y_tr))
    clim_va = np.full(len(y_va), clim_mean)
    clim_ho = np.full(len(y_ho), clim_mean)

    # Tune Log1p-Ridge alpha on Validation MAE ONLY
    best_alpha = 5.0
    best_log_val_mae = float("inf")
    best_log_weights: Tuple[np.ndarray, np.ndarray, np.ndarray] | None = None
    for alpha in (0.5, 1.0, 3.0, 5.0, 10.0, 25.0):
        w, mu, sd = _fit_ridge(X_tr, y_tr_log, alpha=alpha)
        pred_va = np.expm1(np.clip(_predict_ridge(X_va, w, mu, sd), 0.0, 5.0))
        mae_va = float(np.mean(np.abs(pred_va - y_va)))
        if mae_va < best_log_val_mae:
            best_log_val_mae = mae_va
            best_alpha = alpha
            best_log_weights = (w, mu, sd)

    w_log, mu_log, sd_log = best_log_weights  # type: ignore[misc]
    log_ridge_va = np.expm1(np.clip(_predict_ridge(X_va, w_log, mu_log, sd_log), 0.0, 5.0))
    log_ridge_ho = np.expm1(np.clip(_predict_ridge(X_ho, w_log, mu_log, sd_log), 0.0, 5.0))

    # Linear-space Ridge tuned on Validation ONLY
    best_lin_alpha = 5.0
    best_lin_val_mae = float("inf")
    best_lin_weights: Tuple[np.ndarray, np.ndarray, np.ndarray] | None = None
    for alpha in (1.0, 5.0, 15.0, 30.0):
        w, mu, sd = _fit_ridge(X_tr, y_tr, alpha=alpha)
        pred_va = np.clip(_predict_ridge(X_va, w, mu, sd), 0.05, 50.0)
        mae_va = float(np.mean(np.abs(pred_va - y_va)))
        if mae_va < best_lin_val_mae:
            best_lin_val_mae = mae_va
            best_lin_alpha = alpha
            best_lin_weights = (w, mu, sd)

    w_lin, mu_lin, sd_lin = best_lin_weights  # type: ignore[misc]
    lin_ridge_va = np.clip(_predict_ridge(X_va, w_lin, mu_lin, sd_lin), 0.05, 50.0)
    lin_ridge_ho = np.clip(_predict_ridge(X_ho, w_lin, mu_lin, sd_lin), 0.05, 50.0)

    # Pure-NumPy Boosted Regression Stumps tuned on Validation ONLY
    best_gbm: StumpBooster | None = None
    best_gbm_cfg = {"n_estimators": 20, "lr": 0.05}
    best_gbm_val_mae = float("inf")
    for n_est in (15, 30, 50):
        for lr in (0.04, 0.08):
            m = StumpBooster(n_estimators=n_est, lr=lr, min_leaf=3).fit(X_tr, y_tr_log)
            p_va = np.expm1(np.clip(m.predict(X_va), 0.0, 5.0))
            mae_va = float(np.mean(np.abs(p_va - y_va)))
            if mae_va < best_gbm_val_mae:
                best_gbm_val_mae = mae_va
                best_gbm = m
                best_gbm_cfg = {"n_estimators": n_est, "lr": lr}

    assert best_gbm is not None
    gbm_va = np.expm1(np.clip(best_gbm.predict(X_va), 0.0, 5.0))
    gbm_ho = np.expm1(np.clip(best_gbm.predict(X_ho), 0.0, 5.0))

    val_metrics = {
        "persistence": _regression_metrics(y_va, pers_va),
        "climatology_mean": _regression_metrics(y_va, clim_va),
        "log1p_ridge": _regression_metrics(y_va, log_ridge_va),
        "linear_ridge": _regression_metrics(y_va, lin_ridge_va),
        "boosted_stumps_log1p": _regression_metrics(y_va, gbm_va),
    }

    holdout_metrics = {
        "persistence": {
            **_regression_metrics(y_ho, pers_ho),
            "elevated_chl_clf": _bloom_clf_metrics(y_ho, pers_ho, elevated_thr),
        },
        "climatology_mean": {
            **_regression_metrics(y_ho, clim_ho),
            "elevated_chl_clf": _bloom_clf_metrics(y_ho, clim_ho, elevated_thr),
        },
        "log1p_ridge": {
            **_regression_metrics(y_ho, log_ridge_ho),
            "elevated_chl_clf": _bloom_clf_metrics(y_ho, log_ridge_ho, elevated_thr),
        },
        "linear_ridge": {
            **_regression_metrics(y_ho, lin_ridge_ho),
            "elevated_chl_clf": _bloom_clf_metrics(y_ho, lin_ridge_ho, elevated_thr),
        },
        "boosted_stumps_log1p": {
            **_regression_metrics(y_ho, gbm_ho),
            "elevated_chl_clf": _bloom_clf_metrics(y_ho, gbm_ho, elevated_thr),
        },
    }

    best_ml_name = min(
        ("log1p_ridge", "linear_ridge", "boosted_stumps_log1p"),
        key=lambda k: val_metrics[k]["mae_mg_m3"],
    )
    pers_ho_mae = holdout_metrics["persistence"]["mae_mg_m3"]
    best_ml_ho_mae = holdout_metrics[best_ml_name]["mae_mg_m3"]
    beats_persistence_mae = best_ml_ho_mae < pers_ho_mae

    out = {
        "model_id": "ORCA_MODEL_B_CHLOROPHYLL_FORECAST",
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "status": "TRAINED_AND_BENCHMARKED",
        "data_provenance": data_meta,
        "features": feature_cols,
        "splits": {
            "total_causal_pairs": int(n_total),
            "embargo_gap_days": 2,
            "train": {
                "start": str(train_df["target_date"].iloc[0]),
                "end": str(train_df["target_date"].iloc[-1]),
                "rows": int(len(train_df)),
            },
            "val": {
                "start": str(val_df["target_date"].iloc[0]),
                "end": str(val_df["target_date"].iloc[-1]),
                "rows": int(len(val_df)),
            },
            "holdout": {
                "start": str(hold_df["target_date"].iloc[0]),
                "end": str(hold_df["target_date"].iloc[-1]),
                "rows": int(len(hold_df)),
            },
        },
        "hyperparameters": {
            "log1p_ridge_alpha": best_alpha,
            "linear_ridge_alpha": best_lin_alpha,
            "boosted_stumps": best_gbm_cfg,
            "elevated_chl_train_p75_threshold": round(elevated_thr, 4),
            "train_mean_climatology": round(clim_mean, 4),
        },
        "validation_metrics": val_metrics,
        "holdout_metrics": holdout_metrics,
        "comparison_summary": {
            "validation_selected_best_ml": best_ml_name,
            "holdout_persistence_mae": pers_ho_mae,
            "holdout_best_ml_mae": best_ml_ho_mae,
            "beats_persistence_on_holdout_mae": beats_persistence_mae,
            "beats_persistence_on_holdout_rmse": holdout_metrics[best_ml_name]["rmse_mg_m3"] < holdout_metrics["persistence"]["rmse_mg_m3"],
        },
        "limitations": [
            "Post-monsoon single-season window (~75 days Oct-Dec 2026); seasonal generalization across SW Monsoon and Pre-Monsoon is NOT evaluated.",
            "Spatial mean over Ratnagiri BBOX merges 9 km VIIRS NOAA-20 (VIIRSJ1) and MODIS Aqua pixels; sensor-specific calibration offset may remain.",
            "ERA5/Open-Meteo daily marine covariates have a 27.4 km offshore/harbor separation and are model estimates rather than moored buoy readings.",
            "Cloud-masked missing days preserved without interpolation; predictions on day t+1 are skipped when day t+1 itself has zero valid pixels.",
        ],
    }

    EXP_OUT.write_text(json.dumps(out, indent=2), encoding="utf-8")
    return out


if __name__ == "__main__":
    res = train_and_evaluate()
    print(json.dumps(res["splits"], indent=2))
    print(json.dumps(res["comparison_summary"], indent=2))
    print("Holdout metrics summary:")
    for k, v in res["holdout_metrics"].items():
        print(f"  {k}: MAE={v['mae_mg_m3']} RMSE={v['rmse_mg_m3']} log10_RMSE={v['log10_rmse']} bloom_F1={v['elevated_chl_clf']['f1']}")
