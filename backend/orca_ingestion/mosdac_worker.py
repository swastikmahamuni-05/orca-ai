"""
ISRO MOSDAC OpenSearch Discovery, Official mdapi.py Background Worker, and HDF5/NetCDF Processor.

Official API manual: https://mosdac.gov.in/downloadapi-manual
Official utility:    https://www.mosdac.gov.in/software/mdapi.zip (vendored at vendor/mdapi.py)

Never prints, logs, or persists MOSDAC credentials.
Marks authenticated download AWAITING_CREDENTIALS when MOSDAC_USERNAME / MOSDAC_PASSWORD are absent.
"""

from __future__ import annotations

import json
import logging
import os
import subprocess
import sys
import tempfile
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional

import numpy as np
import requests
import xarray as xr

from . import (
    JOBS_DIR,
    MOSDAC_GRANULES_DIR,
    RATNAGIRI_BBOX,
    BoundingBox,
    IntegrationStatus,
    ObservationRecord,
    QualityMetadata,
    safe_resolve_under,
    utc_now_iso,
)

logger = logging.getLogger("orca.mosdac")

MOSDAC_SEARCH_URL = "https://mosdac.gov.in/apios/datasets.json"
MOSDAC_COLLECTIONS_URL = "https://mosdac.gov.in/apios/collections.json"
VENDOR_MDAPI_PATH = Path(__file__).resolve().parent / "vendor" / "mdapi.py"


def check_mosdac_auth() -> Dict[str, Any]:
    """Check MOSDAC backend-only environment variable presence without exposing values."""
    has_user = bool(os.environ.get("MOSDAC_USERNAME", "").strip())
    has_pass = bool(os.environ.get("MOSDAC_PASSWORD", "").strip())
    configured = has_user and has_pass
    return {
        "status": (
            IntegrationStatus.IMPLEMENTED.value
            if configured
            else IntegrationStatus.AWAITING_CREDENTIALS.value
        ),
        "configured": configured,
        "mdapi_vendored": VENDOR_MDAPI_PATH.exists(),
        "note": (
            "MOSDAC_USERNAME and MOSDAC_PASSWORD configured on backend."
            if configured
            else "IMPLEMENTED — AWAITING CREDENTIALS: Set MOSDAC_USERNAME and MOSDAC_PASSWORD on the backend to enable authenticated mdapi.py downloads."
        ),
    }


def search_mosdac_granules(
    dataset_id: str = "E06OCM_L3_LAC_CQ",
    start_time: Optional[str] = None,
    end_time: Optional[str] = None,
    bbox: BoundingBox = RATNAGIRI_BBOX,
    count: int = 10,
    start_index: int = 1,
    timeout_s: float = 12.0,
) -> Dict[str, Any]:
    """
    Search MOSDAC's official OpenSearch endpoint (apios/datasets.json).
    No credentials are required for catalog/granule discovery.
    """
    params: Dict[str, Any] = {
        "datasetId": dataset_id,
        "count": max(1, min(int(count), 50)),
        "startIndex": max(1, int(start_index)),
    }
    if start_time:
        params["startTime"] = start_time
    if end_time:
        params["endTime"] = end_time
    if bbox:
        params["boundingBox"] = bbox.as_mosdac_str()

    try:
        resp = requests.get(
            MOSDAC_SEARCH_URL,
            params=params,
            timeout=timeout_s,
            headers={"User-Agent": "ORCA-Marine/1.0"},
        )
        if resp.status_code != 200:
            err_detail = resp.text[:350]
            try:
                err_json = resp.json()
                err_detail = "; ".join(err_json.get("message", [])) or err_detail
            except Exception:
                pass
            return {
                "status": "DATASET_UNAVAILABLE" if resp.status_code == 500 else IntegrationStatus.FAILED.value,
                "http_status": resp.status_code,
                "dataset_id": dataset_id,
                "query_params": params,
                "total_results": 0,
                "entries": [],
                "error": err_detail,
            }

        data = resp.json()
        entries = []
        for item in data.get("entries", []):
            entries.append(
                {
                    "record_id": item.get("id"),
                    "identifier": item.get("identifier"),
                    "updated": item.get("updated"),
                    "dataset_id": dataset_id,
                    "bounding_box": item.get("box") or item.get("boundbox"),
                }
            )
        return {
            "status": IntegrationStatus.LIVE_VALIDATED.value,
            "http_status": 200,
            "dataset_id": dataset_id,
            "query_params": params,
            "total_results": int(data.get("totalResults", len(entries))),
            "total_size_mb": data.get("totalSizeMB"),
            "entries": entries,
        }
    except requests.RequestException as exc:
        return {
            "status": IntegrationStatus.FAILED.value,
            "http_status": None,
            "dataset_id": dataset_id,
            "query_params": params,
            "total_results": 0,
            "entries": [],
            "error": str(exc),
        }


def check_e06ocm_l2c_ad_availability() -> Dict[str, Any]:
    """
    Explicitly test documented dataset ID `E06OCM_L2C_AD` against MOSDAC's
    official catalogue & OpenSearch endpoints and compare with exact catalogued LAC IDs.
    """
    doc_res = search_mosdac_granules(
        dataset_id="E06OCM_L2C_AD",
        start_time="2025-01-01",
        end_time="2026-12-16",
        bbox=RATNAGIRI_BBOX,
        count=5,
    )
    alt_ad = search_mosdac_granules(
        dataset_id="E06OCM_L2C_LAC_AD",
        start_time="2026-11-15",
        end_time="2026-12-15",
        bbox=RATNAGIRI_BBOX,
        count=3,
    )
    alt_cq = search_mosdac_granules(
        dataset_id="E06OCM_L3_LAC_CQ",
        start_time="2026-11-15",
        end_time="2026-12-15",
        bbox=RATNAGIRI_BBOX,
        count=3,
    )
    return {
        "documented_id_tested": "E06OCM_L2C_AD",
        "documented_id_result": doc_res,
        "catalogued_equivalent_ad": alt_ad,
        "catalogued_coastal_water_quality": alt_cq,
        "conclusion": (
            "MOSDAC apios/datasets.json rejects `E06OCM_L2C_AD` with HTTP 500 "
            "('Data unavailable for given parameters'). Exact catalogued EOS-06 OCM-3 "
            "IDs returned by apios/collections.json include `E06OCM_L2C_LAC_AD` "
            "(AOD), `E06OCM_L3_LAC_CQ` (Daily Coastal Water Quality), and `E06OCM_L4_AC` (Analyzed Chl)."
        ),
    }


def _job_file(job_id: str) -> Path:
    return safe_resolve_under(JOBS_DIR, f"{Path(job_id).name}.json")


def save_job_state(job: Dict[str, Any]) -> None:
    _job_file(job["job_id"]).write_text(json.dumps(job, indent=2), encoding="utf-8")


def get_job_state(job_id: str) -> Optional[Dict[str, Any]]:
    try:
        jf = _job_file(job_id)
        if not jf.exists():
            return None
        return json.loads(jf.read_text(encoding="utf-8"))
    except Exception:
        return None


def create_mosdac_download_job(
    dataset_id: str,
    start_time: Optional[str] = None,
    end_time: Optional[str] = None,
    bbox: BoundingBox = RATNAGIRI_BBOX,
    count: int = 5,
    granule_id: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Create and validate a MOSDAC download job using official mdapi.py config structure.
    When MOSDAC credentials are absent, fails fast and records status AWAITING_CREDENTIALS
    without writing secrets or executing unauthenticated download attempts.
    """
    job_id = f"mosdac_{uuid.uuid4().hex[:12]}"
    auth = check_mosdac_auth()
    created_at = utc_now_iso()

    sanitized_config_preview = {
        "user_credentials": {
            "username/email": "<REDACTED_ENV:MOSDAC_USERNAME>",
            "password": "<REDACTED_ENV:MOSDAC_PASSWORD>",
        },
        "search_parameters": {
            "datasetId": dataset_id,
            "startTime": start_time or "",
            "endTime": end_time or "",
            "count": str(count),
            "boundingBox": bbox.as_mosdac_str(),
            "gId": granule_id or "",
        },
        "download_settings": {
            "download_path": str(MOSDAC_GRANULES_DIR),
            "organize_by_date": True,
            "skip_user_input": True,
            "generate_error_logs": True,
            "error_logs_dir": str(MOSDAC_GRANULES_DIR / "logs"),
        },
    }

    if not auth["configured"]:
        job = {
            "job_id": job_id,
            "provider": "mosdac",
            "status": IntegrationStatus.AWAITING_CREDENTIALS.value,
            "dataset_id": dataset_id,
            "created_at": created_at,
            "updated_at": utc_now_iso(),
            "mdapi_script": str(VENDOR_MDAPI_PATH),
            "config_preview": sanitized_config_preview,
            "files_downloaded": [],
            "error": "MOSDAC_USERNAME and MOSDAC_PASSWORD are not set in backend environment. Register at mosdac.gov.in and configure Secrets before launching authenticated mdapi.py downloads.",
        }
        save_job_state(job)
        return job

    if not VENDOR_MDAPI_PATH.exists():
        job = {
            "job_id": job_id,
            "provider": "mosdac",
            "status": IntegrationStatus.FAILED.value,
            "dataset_id": dataset_id,
            "created_at": created_at,
            "updated_at": utc_now_iso(),
            "files_downloaded": [],
            "error": "Official mdapi.py script missing in vendor directory.",
        }
        save_job_state(job)
        return job

    job = {
        "job_id": job_id,
        "provider": "mosdac",
        "status": "queued",
        "dataset_id": dataset_id,
        "created_at": created_at,
        "updated_at": utc_now_iso(),
        "mdapi_script": str(VENDOR_MDAPI_PATH),
        "config_preview": sanitized_config_preview,
        "files_downloaded": [],
        "error": None,
    }
    save_job_state(job)
    return job


def run_mosdac_job_worker(job_id: str, timeout_s: int = 300) -> Dict[str, Any]:
    """
    Execute the official vendored mdapi.py inside an isolated temporary working directory
    with a short-lived config.json populated strictly from backend env vars, then delete
    the temp config immediately after execution.
    """
    job = get_job_state(job_id)
    if not job:
        raise FileNotFoundError(f"Job not found: {job_id}")
    if job.get("status") == IntegrationStatus.AWAITING_CREDENTIALS.value:
        return job

    username = os.environ.get("MOSDAC_USERNAME", "").strip()
    password = os.environ.get("MOSDAC_PASSWORD", "").strip()
    if not username or not password:
        job["status"] = IntegrationStatus.AWAITING_CREDENTIALS.value
        job["updated_at"] = utc_now_iso()
        job["error"] = "MOSDAC credentials missing at worker execution time."
        save_job_state(job)
        return job

    job["status"] = "running"
    job["updated_at"] = utc_now_iso()
    save_job_state(job)

    search_params = job["config_preview"]["search_parameters"]
    dl_settings = job["config_preview"]["download_settings"]
    (MOSDAC_GRANULES_DIR / "logs").mkdir(parents=True, exist_ok=True)

    before_files = set(str(p) for p in MOSDAC_GRANULES_DIR.rglob("*") if p.is_file())

    with tempfile.TemporaryDirectory(prefix="orca_mdapi_") as tmpdir:
        tmp_path = Path(tmpdir)
        cfg_file = tmp_path / "config.json"
        cfg_payload = {
            "user_credentials": {
                "username/email": username,
                "password": password,
            },
            "search_parameters": search_params,
            "download_settings": dl_settings,
        }
        cfg_file.write_text(json.dumps(cfg_payload), encoding="utf-8")

        try:
            proc = subprocess.run(
                [sys.executable, str(VENDOR_MDAPI_PATH)],
                cwd=str(tmp_path),
                capture_output=True,
                text=True,
                timeout=timeout_s,
            )
            after_files = set(str(p) for p in MOSDAC_GRANULES_DIR.rglob("*") if p.is_file())
            new_files = sorted(
                f for f in (after_files - before_files) if not f.endswith(".log")
            )

            # Scrub any potential username echo from captured output
            safe_stdout = proc.stdout.replace(username, "<USER>").replace(password, "<PASS>")[-1500:]
            safe_stderr = proc.stderr.replace(username, "<USER>").replace(password, "<PASS>")[-1000:]

            job["updated_at"] = utc_now_iso()
            job["files_downloaded"] = new_files
            job["stdout_tail"] = safe_stdout
            job["stderr_tail"] = safe_stderr
            job["exit_code"] = proc.returncode
            if proc.returncode == 0:
                job["status"] = IntegrationStatus.LIVE_VALIDATED.value if new_files else "completed_no_files"
            else:
                job["status"] = IntegrationStatus.FAILED.value
                job["error"] = f"mdapi.py exited with status {proc.returncode}"
        except subprocess.TimeoutExpired:
            job["status"] = IntegrationStatus.FAILED.value
            job["updated_at"] = utc_now_iso()
            job["error"] = f"mdapi.py timed out after {timeout_s}s"

    save_job_state(job)
    return job


def process_mosdac_product(
    file_path: str | Path,
    bbox: BoundingBox = RATNAGIRI_BBOX,
    dataset_id: Optional[str] = None,
    data_status: str = "official_observation",
) -> Dict[str, Any]:
    """
    Process a MOSDAC HDF5 or NetCDF-4 file (EOS-06 OCM, INSAT-3DR SST, etc.) via xarray/h5netcdf/netCDF4.
    Inspects root & nested HDF5 groups, auto-detects geophysical ocean variables (chlor_a, sst, aod, cdom, etc.),
    applies _FillValue/range masking, subsets to bbox, and emits an ORCA ObservationRecord.
    """
    fpath = Path(file_path).resolve()
    if not fpath.exists():
        raise FileNotFoundError(f"MOSDAC product file not found: {fpath}")

    candidate_groups = [None, "/Science_Data", "/geophysical_data", "/Data"]
    ds: Optional[xr.Dataset] = None
    opened_group: Optional[str] = None
    last_err: Optional[Exception] = None

    for grp in candidate_groups:
        for engine in ("h5netcdf", "netcdf4"):
            try:
                kwargs: Dict[str, Any] = {"engine": engine}
                if grp:
                    kwargs["group"] = grp
                trial = xr.open_dataset(fpath, **kwargs)
                if len(trial.data_vars) > 0:
                    ds = trial
                    opened_group = grp
                    break
                trial.close()
            except Exception as exc:
                last_err = exc
        if ds is not None:
            break

    if ds is None:
        raise RuntimeError(f"Unable to read variables from {fpath.name}: {last_err}")

    try:
        vars_list = list(ds.data_vars)
        target_candidates = [
            "chlor_a",
            "CHL",
            "Analyzed_Chlorophyll",
            "SST",
            "sst",
            "AOD",
            "aod",
            "cdom",
            "water_quality",
        ]
        var_name = next((v for v in target_candidates if v in ds.data_vars), vars_list[0])
        da = ds[var_name]

        lat_name = next((c for c in ("lat", "latitude", "Latitude") if c in ds.coords or c in ds.dims), None)
        lon_name = next((c for c in ("lon", "longitude", "Longitude") if c in ds.coords or c in ds.dims), None)

        sub = da
        if lat_name and lon_name and lat_name in da.dims and lon_name in da.dims:
            lats = np.asarray(ds[lat_name].values, dtype=np.float64)
            lat_slice = (
                slice(bbox.north, bbox.south)
                if lats[0] > lats[-1]
                else slice(bbox.south, bbox.north)
            )
            sub = da.sel({lat_name: lat_slice, lon_name: slice(bbox.west, bbox.east)})

        arr = np.asarray(sub.values, dtype=np.float64)
        total_pixels = int(arr.size)
        fill_attr = da.attrs.get("_FillValue")
        vmin_attr = da.attrs.get("valid_min")
        vmax_attr = da.attrs.get("valid_max")

        mask = np.isfinite(arr)
        if fill_attr is not None and np.isfinite(float(fill_attr)):
            mask &= arr != float(fill_attr)
        if vmin_attr is not None:
            mask &= arr >= float(vmin_attr)
        if vmax_attr is not None:
            mask &= arr <= float(vmax_attr)

        valid_vals = arr[mask]
        valid_pixels = int(valid_vals.size)
        missing_pct = round(((total_pixels - valid_pixels) / total_pixels) * 100.0, 2) if total_pixels > 0 else 100.0

        resolved_ds_id = dataset_id or str(ds.attrs.get("dataset_id") or ds.attrs.get("title") or fpath.stem)
        obs_ts = str(ds.attrs.get("time_coverage_start") or ds.attrs.get("Observation_Date") or utc_now_iso())

        qmeta = QualityMetadata(
            valid_pixels=valid_pixels,
            total_pixels=total_pixels,
            missing_data_pct=missing_pct,
            fill_value=float(fill_attr) if fill_attr is not None and np.isfinite(float(fill_attr)) else None,
            valid_min=float(vmin_attr) if vmin_attr is not None else None,
            valid_max=float(vmax_attr) if vmax_attr is not None else None,
            cloud_masked=valid_pixels == 0 or missing_pct >= 80.0,
            notes=[
                f"Opened group={opened_group or 'root'}; variables={vars_list}",
            ],
        )

        record = ObservationRecord(
            source="ISRO MOSDAC",
            product_id=resolved_ds_id,
            granule_id=fpath.name,
            observation_timestamp=obs_ts,
            retrieval_timestamp=utc_now_iso(),
            latitude=round((bbox.south + bbox.north) / 2.0, 4),
            longitude=round((bbox.west + bbox.east) / 2.0, 4),
            parameter=var_name,
            value=round(float(np.mean(valid_vals)), 4) if valid_pixels > 0 else None,
            min_value=round(float(np.min(valid_vals)), 4) if valid_pixels > 0 else None,
            max_value=round(float(np.max(valid_vals)), 4) if valid_pixels > 0 else None,
            median_value=round(float(np.median(valid_vals)), 4) if valid_pixels > 0 else None,
            units=str(da.attrs.get("units") or "unknown"),
            quality_flags=qmeta,
            processing_version=str(ds.attrs.get("processing_version") or "MOSDAC-L2/L3"),
            data_status=data_status,  # caller specifies official_observation vs sample test
            local_file_path=str(fpath),
            extra={
                "dimensions": {k: int(v) for k, v in ds.sizes.items()},
                "variables": vars_list,
            },
        )
        return {
            "status": "OK",
            "record": record.model_dump(),
        }
    finally:
        ds.close()
