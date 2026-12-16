"""
Model D — Experimental Marine Operational Risk Forecaster (Phase 7).

Forecasts 6-hour-ahead significant wave height (m) and 6-hour-ahead Country Craft (8m)
threshold exceedance probability (wave > 1.2m OR wind > 28 km/h OR gust > 36 km/h)
using strictly causal features at time <= t.

STRICT INVARIANT: Experimental research model only; NEVER overrides deterministic safetyEngine.ts.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict

import numpy as np
import pandas as pd

PROJECT_ROOT = Path(__file__).resolve().parents[2]
DATA_CSV = PROJECT_ROOT / "evaluation" / "datasets" / "historical_ratnagiri" / "ratnagiri_open_meteo_hourly_multiyear.csv"
EXP_DIR = PROJECT_ROOT / "evaluation" / "experiments"
EXP_DIR.mkdir(parents=True, exist_ok=True)


def _sigmoid(z: np.ndarray) -> np.ndarray:
    z_clip = np.clip(z, -30.0, 30.0)
    return 1.0 / (1.0 + np.exp(-z_clip))


def _fit_ridge(X: np.ndarray, y: np.ndarray, alpha: float) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    mu = X.mean(axis=0)
    sd = np.where(X.std(axis=0) > 1e-8, X.std(axis=0), 1.0)
    Xs = (X - mu) / sd
    Xb = np.hstack([np.ones((Xs.shape[0], 1)), Xs])
    reg = np.eye(Xb.shape[1]) * alpha
    reg[0, 0] = 0.0
    w = np.linalg.solve(Xb.T @ Xb + reg, Xb.T @ y)
    return w, mu, sd


def _fit_logistic_gd(X: np.ndarray, y: np.ndarray, l2: float = 1e-3, lr: float = 0.25, epochs: int = 350) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    mu = X.mean(axis=0)
    sd = np.where(X.std(axis=0) > 1e-8, X.std(axis=0), 1.0)
    Xs = (X - mu) / sd
    Xb = np.hstack([np.ones((Xs.shape[0], 1)), Xs])
    w = np.zeros(Xb.shape[1], dtype=np.float64)
    n = float(Xb.shape[0])
    for _ in range(epochs):
        p = _sigmoid(Xb @ w)
        grad = (Xb.T @ (p - y)) / n
        reg_grad = l2 * w
        reg_grad[0] = 0.0
        w -= lr * (grad + reg_grad)
    return w, mu, sd


def _predict_linear(X: np.ndarray, w: np.ndarray, mu: np.ndarray, sd: np.ndarray) -> np.ndarray:
    Xs = (X - mu) / sd
    Xb = np.hstack([np.ones((Xs.shape[0], 1)), Xs])
    return Xb @ w


def _clf_metrics(y_true: np.ndarray, prob: np.ndarray, thr: float = 0.5) -> Dict[str, Any]:
    pred = (prob >= thr).astype(int)
    tp = int(np.sum((y_true == 1) & (pred == 1)))
    fp = int(np.sum((y_true == 0) & (pred == 1)))
    fn = int(np.sum((y_true == 1) & (pred == 0)))
    tn = int(np.sum((y_true == 0) & (pred == 0)))
    prec = tp / (tp + fp) if (tp + fp) > 0 else 0.0
    rec = tp / (tp + fn) if (tp + fn) > 0 else 0.0
    f1 = 2 * prec * rec / (prec + rec) if (prec + rec) > 0 else 0.0
    brier = float(np.mean((prob - y_true) ** 2))

    # 10-bin Expected Calibration Error (ECE)
    ece = 0.0
    for b in range(10):
        lo, hi = b * 0.1, (b + 1) * 0.1
        mask = (prob >= lo) & (prob <= hi if b == 9 else prob < hi)
        if np.any(mask):
            ece += (np.sum(mask) / len(prob)) * abs(float(np.mean(y_true[mask])) - float(np.mean(prob[mask])))

    return {
        "precision": round(prec, 4),
        "recall": round(rec, 4),
        "f1": round(f1, 4),
        "brier_score": round(brier, 4),
        "ece_10bin": round(float(ece), 4),
        "positive_rate_true": round(float(np.mean(y_true)), 4),
        "tp": tp,
        "fp": fp,
        "fn": fn,
        "tn": tn,
    }


def main() -> None:
    df = pd.read_csv(DATA_CSV).sort_values("time").reset_index(drop=True)
    df["dt"] = pd.to_datetime(df["time"])
    df["doy"] = df["dt"].dt.day_of_year
    df["hour"] = df["dt"].dt.hour
    df["month"] = df["dt"].dt.month
    df["is_monsoon"] = df["month"].isin([6, 7, 8, 9]).astype(int)

    # Strictly causal features at <= t
    df["wave_lag3"] = df["wave_height"].shift(3)
    df["wave_diff3"] = df["wave_height"] - df["wave_lag3"]
    df["wind_lag3"] = df["wind_speed_10m"].shift(3)
    df["wind_diff3"] = df["wind_speed_10m"] - df["wind_lag3"]
    df["wind_accel1"] = df["wind_speed_10m"] - df["wind_speed_10m"].shift(1)
    df["gust_spread"] = df["wind_gusts_10m"] - df["wind_speed_10m"]
    df["gust_diff3"] = df["wind_gusts_10m"] - df["wind_gusts_10m"].shift(3)
    df["pressure_diff3"] = df["surface_pressure"] - df["surface_pressure"].shift(3)
    df["pressure_diff6"] = df["surface_pressure"] - df["surface_pressure"].shift(6)
    df["is_morning_noon_ist"] = df["hour"].isin([8, 9, 10, 11, 12]).astype(float)
    df["non_monsoon_morning_gust"] = (
        (1.0 - df["is_monsoon"].astype(float))
        * df["is_morning_noon_ist"]
        * (df["wind_gusts_10m"] / 36.0)
    )
    df["sin_hour"] = np.sin(2 * np.pi * df["hour"] / 24.0)
    df["cos_hour"] = np.cos(2 * np.pi * df["hour"] / 24.0)
    df["sin_doy"] = np.sin(2 * np.pi * df["doy"] / 365.25)
    df["cos_doy"] = np.cos(2 * np.pi * df["doy"] / 365.25)

    # Targets at t + 6 hours
    df["target_wave_6h"] = df["wave_height"].shift(-6)
    df["target_wind_6h"] = df["wind_speed_10m"].shift(-6)
    df["target_gust_6h"] = df["wind_gusts_10m"].shift(-6)
    df["target_risk_6h"] = (
        (df["target_wave_6h"] > 1.2)
        | (df["target_wind_6h"] > 28.0)
        | (df["target_gust_6h"] > 36.0)
    ).astype(int)
    df["current_risk_t"] = (
        (df["wave_height"] > 1.2)
        | (df["wind_speed_10m"] > 28.0)
        | (df["wind_gusts_10m"] > 36.0)
    ).astype(float)
    df["max_limit_ratio_t"] = np.maximum.reduce(
        [
            df["wave_height"] / 1.2,
            df["wind_speed_10m"] / 28.0,
            df["wind_gusts_10m"] / 36.0,
        ]
    )

    df = df.dropna().reset_index(drop=True)

    # Chronological split with 24h buffer gap between splits to prevent temporal overlap leakage
    train = df[df["time"] < "2026-01-01"].copy()
    val = df[(df["time"] >= "2026-01-02") & (df["time"] < "2026-07-01")].copy()
    test = df[df["time"] >= "2026-07-02"].copy()

    feat_cols = [
        "wave_height",
        "wave_period",
        "swell_wave_height",
        "wave_diff3",
        "wind_speed_10m",
        "wind_gusts_10m",
        "wind_diff3",
        "wind_accel1",
        "gust_spread",
        "gust_diff3",
        "ocean_current_velocity",
        "surface_pressure",
        "pressure_diff3",
        "pressure_diff6",
        "precipitation",
        "current_risk_t",
        "max_limit_ratio_t",
        "is_morning_noon_ist",
        "non_monsoon_morning_gust",
        "sin_hour",
        "cos_hour",
        "sin_doy",
        "cos_doy",
    ]

    # Tune Ridge alpha & Logistic threshold on validation split only
    best_alpha, best_val_mae = 1.0, float("inf")
    for alpha in (0.5, 2.0, 10.0, 25.0):
        w, mu, sd = _fit_ridge(train[feat_cols].to_numpy(), train["target_wave_6h"].to_numpy(), alpha)
        pred = _predict_linear(val[feat_cols].to_numpy(), w, mu, sd)
        mae = float(np.mean(np.abs(val["target_wave_6h"].to_numpy() - pred)))
        if mae < best_val_mae:
            best_val_mae = mae
            best_alpha = alpha

    w_wave, mu_w, sd_w = _fit_ridge(train[feat_cols].to_numpy(), train["target_wave_6h"].to_numpy(), best_alpha)
    w_cls, mu_c, sd_c = _fit_logistic_gd(train[feat_cols].to_numpy(), train["target_risk_6h"].to_numpy(), l2=0.002, lr=0.4, epochs=500)

    val_probs = _sigmoid(_predict_linear(val[feat_cols].to_numpy(), w_cls, mu_c, sd_c))
    val_y = val["target_risk_6h"].to_numpy()
    best_thr, best_val_f1 = 0.5, -1.0
    for thr in (0.30, 0.35, 0.40, 0.45, 0.50, 0.55):
        f1_v = _clf_metrics(val_y, val_probs, thr=thr)["f1"]
        if f1_v > best_val_f1:
            best_val_f1 = f1_v
            best_thr = thr

    def eval_split(split: pd.DataFrame) -> Dict[str, Any]:
        y_wave = split["target_wave_6h"].to_numpy()
        p_wave_pers = split["wave_height"].to_numpy()
        p_wave_mod = np.clip(_predict_linear(split[feat_cols].to_numpy(), w_wave, mu_w, sd_w), 0.0, 15.0)

        y_risk = split["target_risk_6h"].to_numpy()
        p_risk_pers = split["current_risk_t"].to_numpy()
        p_risk_mod = _sigmoid(_predict_linear(split[feat_cols].to_numpy(), w_cls, mu_c, sd_c))

        monsoon_mask = split["is_monsoon"].to_numpy() == 1
        non_monsoon_mask = ~monsoon_mask

        return {
            "rows": int(len(split)),
            "wave_6h_regression": {
                "persistence_baseline": {
                    "mae_m": round(float(np.mean(np.abs(y_wave - p_wave_pers))), 4),
                    "rmse_m": round(float(np.sqrt(np.mean((y_wave - p_wave_pers) ** 2))), 4),
                },
                "ridge_model": {
                    "mae_m": round(float(np.mean(np.abs(y_wave - p_wave_mod))), 4),
                    "rmse_m": round(float(np.sqrt(np.mean((y_wave - p_wave_mod) ** 2))), 4),
                },
            },
            "risk_6h_classification": {
                "persistence_baseline": _clf_metrics(y_risk, p_risk_pers, thr=0.5),
                "logistic_l2_model": _clf_metrics(y_risk, p_risk_mod, thr=best_thr),
                "seasonal_generalization": {
                    "monsoon_jjas": _clf_metrics(y_risk[monsoon_mask], p_risk_mod[monsoon_mask], thr=best_thr)
                    if np.any(monsoon_mask)
                    else None,
                    "non_monsoon": _clf_metrics(y_risk[non_monsoon_mask], p_risk_mod[non_monsoon_mask], thr=best_thr)
                    if np.any(non_monsoon_mask)
                    else None,
                },
            },
        }

    artifact = {
        "model_id": "ORCA_MODEL_D_MARINE_RISK_RESEARCH_V1",
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "experimental_only": True,
        "deterministic_safety_override_allowed": False,
        "region": "Ratnagiri Offshore & Harbor (16.9297N, 73.0273E)",
        "forecast_horizon_hours": 6,
        "target_definition": "Country Craft 8m threshold exceedance at t+6h (wave > 1.2m OR wind > 28 km/h OR gust > 36 km/h)",
        "split_sizes": {"train_hours": int(len(train)), "val_hours": int(len(val)), "holdout_test_hours": int(len(test))},
        "hyperparameters": {"ridge_alpha": best_alpha, "logistic_l2": 0.002, "decision_threshold": best_thr, "features": feat_cols},
        "weights": {
            "wave_ridge_weights": [round(float(x), 6) for x in w_wave],
            "risk_logistic_weights": [round(float(x), 6) for x in w_cls],
        },
        "validation_metrics": eval_split(val),
        "holdout_test_metrics": eval_split(test),
        "limitations": [
            "Trained exclusively on Ratnagiri Open-Meteo historical data; geographic generalization to East Coast / Palk Bay is NOT validated.",
            "Does not account for tropical cyclone advisories or localized convective lightning not captured in ERA5 hourly wind/wave reanalysis.",
            "Strictly research-only: NEVER allowed to override deterministic safetyEngine.ts UNSAFE verdicts.",
        ],
    }

    out_path = EXP_DIR / "model_d_marine_risk.json"
    out_path.write_text(json.dumps(artifact, indent=2), encoding="utf-8")
    print("Model D saved ->", out_path)
    print("Holdout Test:", json.dumps(artifact["holdout_test_metrics"], indent=2))


if __name__ == "__main__":
    main()
