"""
Controlled Historical Data Collector for Ratnagiri, Maharashtra (Phase 6).

Sources queried:
  1. Open-Meteo Historical Marine & ERA5 Weather Archives (2024-01-01 to 2026-12-15)
     for Ratnagiri Harbor (16.9944N, 73.2756E) & Offshore Shelf (16.9297N, 73.0273E)
  2. NASA Earthdata CMR + OB_CLOUD (MODISA_L3m_CHL_NRT, VIIRSJ1_L3m_CHL_NRT, PACE_OCI_L3M_BGC_NRT)
  3. INCOIS GeoServer WMS GetFeatureInfo 3x3 Ratnagiri shelf snapshot + THREDDS/WFS probes
  4. GDACS Active Tropical Cyclone Feed + IMD RSMC probe

Strictly preserves null/fill values, tracks provenance, avoids duplicate downloads,
and writes exclusively under evaluation/datasets/historical_ratnagiri/.
"""

from __future__ import annotations

import json
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List

import numpy as np
import pandas as pd
import requests

PROJECT_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(PROJECT_ROOT / "backend"))

from orca_ingestion import RATNAGIRI_BBOX, IntegrationStatus, utc_now_iso  # noqa: E402
from orca_ingestion.imd_adapter import fetch_imd_marine_bulletins  # noqa: E402
from orca_ingestion.incois_adapter import probe_incois_services  # noqa: E402
from orca_ingestion.nasa_earthdata import (  # noqa: E402
    check_earthdata_auth,
    download_granule,
    extract_chlorophyll_xarray,
    search_cmr_granules,
)

OUT_DIR = PROJECT_ROOT / "evaluation" / "datasets" / "historical_ratnagiri"
OUT_DIR.mkdir(parents=True, exist_ok=True)

RATNAGIRI_HARBOR = {"lat": 16.9944, "lon": 73.2756}
RATNAGIRI_OFFSHORE = {"lat": 16.9297, "lon": 73.0273}


def _fetch_open_meteo_chunk(start_str: str, end_str: str) -> pd.DataFrame:
    marine_url = "https://marine-api.open-meteo.com/v1/marine"
    marine_params = {
        "latitude": RATNAGIRI_OFFSHORE["lat"],
        "longitude": RATNAGIRI_OFFSHORE["lon"],
        "start_date": start_str,
        "end_date": end_str,
        "hourly": "wave_height,wave_period,wave_direction,swell_wave_height,ocean_current_velocity,ocean_current_direction,sea_surface_temperature",
        "timezone": "Asia/Kolkata",
    }
    weather_url = "https://archive-api.open-meteo.com/v1/archive"
    weather_params = {
        "latitude": RATNAGIRI_HARBOR["lat"],
        "longitude": RATNAGIRI_HARBOR["lon"],
        "start_date": start_str,
        "end_date": end_str,
        "hourly": "wind_speed_10m,wind_gusts_10m,wind_direction_10m,precipitation,cloud_cover,surface_pressure",
        "timezone": "Asia/Kolkata",
    }

    m_resp = requests.get(marine_url, params=marine_params, timeout=40)
    w_resp = requests.get(weather_url, params=weather_params, timeout=40)
    m_resp.raise_for_status()
    w_resp.raise_for_status()

    df_m = pd.DataFrame(m_resp.json().get("hourly", {}))
    df_w = pd.DataFrame(w_resp.json().get("hourly", {}))
    return pd.merge(df_m, df_w, on="time", how="inner")


def collect_open_meteo_multiyear() -> Dict[str, Any]:
    """
    Collect controlled ~3-year (2024-01-01 to 2026-12-15) hourly marine & weather
    observations for Ratnagiri in yearly chunks.
    """
    chunks = [
        ("2024-01-01", "2024-12-31"),
        ("2025-01-01", "2025-12-31"),
        ("2026-01-01", "2026-12-15"),
    ]
    frames: List[pd.DataFrame] = []
    chunk_summaries: List[Dict[str, Any]] = []
    for s, e in chunks:
        try:
            df_c = _fetch_open_meteo_chunk(s, e)
            frames.append(df_c)
            chunk_summaries.append({"start": s, "end": e, "rows": int(len(df_c)), "status": "OK"})
        except Exception as exc:
            chunk_summaries.append({"start": s, "end": e, "rows": 0, "status": "FAILED", "error": str(exc)})

    if not frames:
        return {"status": "FAILED", "chunks": chunk_summaries}

    df = pd.concat(frames, ignore_index=True).drop_duplicates(subset=["time"]).sort_values("time")
    hourly_path = OUT_DIR / "ratnagiri_open_meteo_hourly_multiyear.csv"
    df.to_csv(hourly_path, index=False)

    df["date"] = df["time"].str.slice(0, 10)
    daily = (
        df.groupby("date", as_index=False)
        .agg(
            sst_c_mean=("sea_surface_temperature", "mean"),
            sst_c_min=("sea_surface_temperature", "min"),
            sst_c_max=("sea_surface_temperature", "max"),
            wave_height_m_mean=("wave_height", "mean"),
            wave_height_m_max=("wave_height", "max"),
            swell_height_m_mean=("swell_wave_height", "mean"),
            wave_period_s_mean=("wave_period", "mean"),
            current_ms_mean=("ocean_current_velocity", "mean"),
            wind_kmh_mean=("wind_speed_10m", "mean"),
            wind_kmh_max=("wind_speed_10m", "max"),
            gust_kmh_max=("wind_gusts_10m", "max"),
            precip_mm_sum=("precipitation", "sum"),
            cloud_cover_pct_mean=("cloud_cover", "mean"),
            pressure_hpa_mean=("surface_pressure", "mean"),
            hourly_rows=("time", "count"),
        )
        .sort_values("date")
    )
    daily_path = OUT_DIR / "ratnagiri_open_meteo_daily_multiyear.csv"
    daily.to_csv(daily_path, index=False)

    null_counts = {col: int(df[col].isna().sum()) for col in df.columns if col != "date"}
    return {
        "status": "LIVE_VALIDATED",
        "source": "Open-Meteo Marine & ERA5 Historical Archive",
        "data_status": "model_estimate",
        "start_date": str(df["date"].iloc[0]),
        "end_date": str(df["date"].iloc[-1]),
        "coordinates": {"offshore": RATNAGIRI_OFFSHORE, "harbor": RATNAGIRI_HARBOR},
        "hourly_rows": int(len(df)),
        "daily_rows": int(len(daily)),
        "null_counts_hourly": null_counts,
        "chunks": chunk_summaries,
        "hourly_csv": str(hourly_path),
        "daily_csv": str(daily_path),
    }


def collect_incois_wms_ratnagiri_grid() -> Dict[str, Any]:
    """Sample INCOIS GeoServer WMS GetFeatureInfo across a 3x3 Ratnagiri coastal shelf grid."""
    lats = [16.65, 16.95, 17.25]
    lons = [72.65, 72.95, 73.20]
    samples: List[Dict[str, Any]] = []
    wms_base = "https://incois.gov.in/geoserver/wms"

    for lat in lats:
        for lon in lons:
            bbox = f"{lon - 0.25:.4f},{lat - 0.25:.4f},{lon + 0.25:.4f},{lat + 0.25:.4f}"
            row: Dict[str, Any] = {"lat": lat, "lon": lon, "sst_c": None, "chlor_a_mg_m3": None}
            for field, layer in (("sst_c", "PFZ-TUNA-SST-CHL:sst"), ("chlor_a_mg_m3", "PFZ-TUNA-SST-CHL:chl")):
                try:
                    r = requests.get(
                        wms_base,
                        params={
                            "SERVICE": "WMS",
                            "VERSION": "1.1.1",
                            "REQUEST": "GetFeatureInfo",
                            "LAYERS": layer,
                            "QUERY_LAYERS": layer,
                            "INFO_FORMAT": "application/json",
                            "SRS": "EPSG:4326",
                            "WIDTH": 101,
                            "HEIGHT": 101,
                            "X": 50,
                            "Y": 50,
                            "BBOX": bbox,
                        },
                        timeout=6,
                        headers={"User-Agent": "ORCA-Marine/1.0"},
                    )
                    if r.ok:
                        val = (r.json().get("features") or [{}])[0].get("properties", {}).get("GRAY_INDEX")
                        if isinstance(val, (int, float)) and np.isfinite(val):
                            if field == "sst_c" and 15 < val < 38:
                                row[field] = round(float(val), 2)
                            elif field == "chlor_a_mg_m3" and 0 < val < 50:
                                row[field] = round(float(val), 2)
                except Exception:
                    pass
            samples.append(row)

    grid_path = OUT_DIR / "ratnagiri_incois_wms_grid_snapshot.json"
    payload = {
        "retrieved_at": utc_now_iso(),
        "source": "INCOIS GeoServer WMS GetFeatureInfo",
        "data_status": "official_observation",
        "grid_points": len(samples),
        "valid_sst_points": sum(1 for s in samples if s["sst_c"] is not None),
        "valid_chl_points": sum(1 for s in samples if s["chlor_a_mg_m3"] is not None),
        "samples": samples,
    }
    grid_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return payload


def collect_nasa_earthdata_ratnagiri(days_back: int = 45, max_per_sensor: int = 15) -> Dict[str, Any]:
    collections = ("VIIRSJ1_L3m_CHL_NRT", "MODISA_L3m_CHL_NRT", "PACE_OCI_L3M_BGC_NRT")
    auth = check_earthdata_auth(attempt_login=bool(check_earthdata_auth(attempt_login=False)["configured"]))

    catalog_summary: List[Dict[str, Any]] = []
    granule_records: List[Dict[str, Any]] = []
    seen_ids = set()

    for sn in collections:
        res_filter = ".0p1deg." if "PACE_OCI_L3M" in sn else ".9km."
        cmr = search_cmr_granules(
            short_name=sn,
            bbox=RATNAGIRI_BBOX,
            days_back=days_back,
            page_size=60,
            resolution_filter=res_filter,
        )
        daily_hits = [
            g for g in cmr.get("granules", []) if ".L3m.DAY." in str(g.get("granule_id", "")) and g.get("download_url")
        ][:max_per_sensor]

        downloaded = 0
        valid_days = 0
        dl_statuses: Dict[str, int] = {}

        for g in daily_hits:
            gid = g["granule_id"]
            if gid in seen_ids:
                continue
            seen_ids.add(gid)

            dl = download_granule(g["download_url"], granule_id=gid)
            st = str(dl.get("status", "UNKNOWN"))
            dl_statuses[st] = dl_statuses.get(st, 0) + 1

            if st != IntegrationStatus.LIVE_VALIDATED.value or not dl.get("file_path"):
                if st in (IntegrationStatus.AWAITING_CREDENTIALS.value, IntegrationStatus.ACCESS_BLOCKED.value):
                    break
                continue

            downloaded += 1
            parsed = extract_chlorophyll_xarray(
                dl["file_path"],
                bbox=RATNAGIRI_BBOX,
                product_id=sn,
                granule_id=gid,
            )
            rec = parsed["record"]
            rec["acquisition_time"] = g.get("time_start")
            rec["granule_size_mb"] = g.get("granule_size_mb")
            granule_records.append(rec)
            if rec.get("value") is not None:
                valid_days += 1

        catalog_summary.append(
            {
                "short_name": sn,
                "cmr_http_status": cmr.get("http_status"),
                "cmr_hits": cmr.get("count", 0),
                "daily_selected": len(daily_hits),
                "downloaded_ok": downloaded,
                "valid_observation_days": valid_days,
                "download_statuses": dl_statuses,
                "sample_cmr_granules": [
                    {
                        "granule_id": g.get("granule_id"),
                        "time_start": g.get("time_start"),
                        "time_end": g.get("time_end"),
                        "granule_size_mb": g.get("granule_size_mb"),
                    }
                    for g in daily_hits[:5]
                ],
            }
        )

    out_payload = {
        "retrieved_at": utc_now_iso(),
        "region": "Ratnagiri Coastal Shelf",
        "bbox": RATNAGIRI_BBOX.model_dump(),
        "earthdata_auth": auth,
        "collections": catalog_summary,
        "extracted_observations_count": len(granule_records),
        "extracted_observations": granule_records,
    }
    nasa_path = OUT_DIR / "ratnagiri_nasa_earthdata_audit.json"
    nasa_path.write_text(json.dumps(out_payload, indent=2), encoding="utf-8")
    return out_payload


def main() -> None:
    print("1. Collecting Open-Meteo multi-year (2024-2026) historical marine & weather for Ratnagiri...")
    om = collect_open_meteo_multiyear()
    print("Open-Meteo status:", om.get("status"), "hourly_rows:", om.get("hourly_rows"), "daily_rows:", om.get("daily_rows"))

    print("2. Sampling INCOIS GeoServer WMS 3x3 Ratnagiri shelf grid...")
    wms = collect_incois_wms_ratnagiri_grid()
    print("INCOIS WMS valid SST:", wms["valid_sst_points"], "valid Chl:", wms["valid_chl_points"])

    print("3. Auditing NASA Earthdata OB_CLOUD for Ratnagiri...")
    nasa = collect_nasa_earthdata_ratnagiri(days_back=45, max_per_sensor=15)
    print("NASA auth:", nasa["earthdata_auth"]["status"], "extracted_obs:", nasa["extracted_observations_count"])

    print("4. Capturing INCOIS & IMD/GDACS Ratnagiri baseline probes...")
    incois = probe_incois_services()
    imd = fetch_imd_marine_bulletins(
        state="Maharashtra",
        district="Ratnagiri",
        lat=RATNAGIRI_HARBOR["lat"],
        lon=RATNAGIRI_HARBOR["lon"],
    )

    manifest = {
        "generated_at": utc_now_iso(),
        "target_region": "Ratnagiri, Maharashtra, India",
        "open_meteo_historical": om,
        "incois_wms_grid": {
            "grid_points": wms["grid_points"],
            "valid_sst_points": wms["valid_sst_points"],
            "valid_chl_points": wms["valid_chl_points"],
        },
        "nasa_earthdata": {
            "auth_status": nasa["earthdata_auth"]["status"],
            "extracted_observations_count": nasa["extracted_observations_count"],
            "collections": nasa["collections"],
        },
        "incois_probes": incois,
        "imd_gdacs": imd,
        "fisheries_catch_labels": {
            "available": False,
            "reason": "No verified vessel catch logs, CPUE, or species landing observations are present in the repository or accessible open APIs.",
        },
    }
    manifest_path = OUT_DIR / "ratnagiri_historical_manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"Saved manifest -> {manifest_path}")


if __name__ == "__main__":
    main()
