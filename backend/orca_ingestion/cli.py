"""
JSON CLI entrypoint invoked by Express (server/satelliteRouter.ts) and background workers.
"""

from __future__ import annotations

import json
import sys
import uuid
from pathlib import Path
from typing import Any, Dict

from . import (
    JOBS_DIR,
    NASA_GRANULES_DIR,
    MOSDAC_GRANULES_DIR,
    PROCESSED_DIR,
    RATNAGIRI_BBOX,
    BoundingBox,
    IntegrationStatus,
    safe_resolve_under,
    utc_now_iso,
)
from .catalog import get_full_catalog
from .imd_adapter import fetch_imd_marine_bulletins
from .incois_adapter import (
    fetch_authorized_pfz_vectors,
    fetch_official_tide_gauges,
    probe_incois_services,
)
from .mosdac_worker import (
    check_e06ocm_l2c_ad_availability,
    check_mosdac_auth,
    create_mosdac_download_job,
    get_job_state,
    process_mosdac_product,
    run_mosdac_job_worker,
    save_job_state,
    search_mosdac_granules,
)
from .nasa_earthdata import (
    DEFAULT_RATNAGIRI_SERIES_PATH,
    build_ratnagiri_30d_chlorophyll,
    check_earthdata_auth,
    download_granule,
    extract_chlorophyll_xarray,
    search_cmr_granules,
)


def _bbox_from_args(args: Dict[str, Any]) -> BoundingBox:
    raw = args.get("bbox")
    if isinstance(raw, dict):
        return BoundingBox(**raw)
    return RATNAGIRI_BBOX


def _list_products() -> Dict[str, Any]:
    nasa_files = [
        {
            "provider": "nasa_earthdata",
            "filename": p.name,
            "path": str(p),
            "bytes": p.stat().st_size,
            "modified_at": utc_now_iso(),
        }
        for p in sorted(NASA_GRANULES_DIR.glob("*"))
        if p.is_file() and not p.name.endswith(".part")
    ]
    mosdac_files = [
        {
            "provider": "mosdac",
            "filename": p.name,
            "path": str(p),
            "bytes": p.stat().st_size,
        }
        for p in sorted(MOSDAC_GRANULES_DIR.rglob("*"))
        if p.is_file() and not p.name.endswith(".log")
    ]
    processed_files = [
        {
            "filename": p.name,
            "path": str(p),
            "bytes": p.stat().st_size,
        }
        for p in sorted(PROCESSED_DIR.glob("*.json"))
        if p.is_file()
    ]
    return {
        "nasa_granules": nasa_files,
        "mosdac_granules": mosdac_files,
        "processed_summaries": processed_files,
    }


def _start_nasa_download_job(args: Dict[str, Any]) -> Dict[str, Any]:
    job_id = f"nasa_{uuid.uuid4().hex[:12]}"
    auth = check_earthdata_auth(attempt_login=False)
    granule_url = args.get("download_url")
    granule_id = args.get("granule_id")
    short_name = str(args.get("short_name") or args.get("dataset_id") or "VIIRSJ1_L3m_CHL_NRT")

    job: Dict[str, Any] = {
        "job_id": job_id,
        "provider": "nasa_earthdata",
        "short_name": short_name,
        "granule_id": granule_id,
        "download_url": granule_url,
        "status": "queued",
        "earthdata_auth": auth,
        "created_at": utc_now_iso(),
        "updated_at": utc_now_iso(),
        "files_downloaded": [],
        "extracted_record": None,
        "error": None,
    }
    save_job_state(job)
    return job


def _run_nasa_job_worker(job_id: str) -> Dict[str, Any]:
    job = get_job_state(job_id)
    if not job:
        raise FileNotFoundError(f"Job not found: {job_id}")
    job["status"] = "running"
    job["updated_at"] = utc_now_iso()
    save_job_state(job)

    url = job.get("download_url")
    if not url:
        cmr = search_cmr_granules(
            short_name=job.get("short_name") or "VIIRSJ1_L3m_CHL_NRT",
            days_back=15,
            resolution_filter=".9km.",
        )
        hits = cmr.get("granules", [])
        if not hits or not hits[0].get("download_url"):
            job["status"] = IntegrationStatus.FAILED.value
            job["updated_at"] = utc_now_iso()
            job["error"] = "No matching NASA CMR granule with download URL found."
            save_job_state(job)
            return job
        url = hits[0]["download_url"]
        job["granule_id"] = hits[0]["granule_id"]
        job["download_url"] = url

    dl = download_granule(url, granule_id=job.get("granule_id"))
    job["updated_at"] = utc_now_iso()
    job["download_result"] = dl

    if dl.get("status") != IntegrationStatus.LIVE_VALIDATED.value or not dl.get("file_path"):
        job["status"] = dl.get("status", IntegrationStatus.FAILED.value)
        job["error"] = dl.get("error")
        save_job_state(job)
        return job

    job["files_downloaded"] = [dl["file_path"]]
    try:
        parsed = extract_chlorophyll_xarray(
            dl["file_path"],
            product_id=job.get("short_name"),
            granule_id=job.get("granule_id"),
        )
        job["extracted_record"] = parsed["record"]
        job["status"] = IntegrationStatus.LIVE_VALIDATED.value
    except Exception as exc:
        job["status"] = IntegrationStatus.FAILED.value
        job["error"] = f"xarray parsing failed: {exc}"

    save_job_state(job)
    return job


def main() -> int:
    if len(sys.argv) < 2:
        print(json.dumps({"error": "Missing CLI command"}))
        return 1

    cmd = sys.argv[1]
    raw_args = sys.argv[2] if len(sys.argv) > 2 else "{}"
    args: Dict[str, Any] = json.loads(raw_args) if raw_args.strip() else {}

    try:
        if cmd == "catalog":
            out = get_full_catalog(include_live_mosdac=bool(args.get("live", False)))
        elif cmd == "search":
            provider = str(args.get("provider") or "nasa_earthdata").lower()
            bbox = _bbox_from_args(args)
            if provider == "mosdac":
                out = search_mosdac_granules(
                    dataset_id=str(args.get("dataset_id") or "E06OCM_L3_LAC_CQ"),
                    start_time=args.get("start_date"),
                    end_time=args.get("end_date"),
                    bbox=bbox,
                    count=int(args.get("limit") or 10),
                )
            else:
                out = search_cmr_granules(
                    short_name=str(args.get("short_name") or args.get("dataset_id") or "VIIRSJ1_L3m_CHL_NRT"),
                    bbox=bbox,
                    days_back=int(args.get("days_back") or 30),
                    start_date=args.get("start_date"),
                    end_date=args.get("end_date"),
                    page_size=int(args.get("limit") or 20),
                    resolution_filter=args.get("resolution_filter"),
                )
        elif cmd == "create_download_job":
            provider = str(args.get("provider") or "nasa_earthdata").lower()
            bbox = _bbox_from_args(args)
            if provider == "mosdac":
                out = create_mosdac_download_job(
                    dataset_id=str(args.get("dataset_id") or "E06OCM_L3_LAC_CQ"),
                    start_time=args.get("start_date"),
                    end_time=args.get("end_date"),
                    bbox=bbox,
                    count=int(args.get("limit") or 3),
                    granule_id=args.get("granule_id"),
                )
            else:
                out = _start_nasa_download_job(args)
        elif cmd == "run_job":
            job_id = str(args["job_id"])
            if job_id.startswith("mosdac_"):
                out = run_mosdac_job_worker(job_id)
            else:
                out = _run_nasa_job_worker(job_id)
        elif cmd == "job_status":
            job = get_job_state(str(args["job_id"]))
            out = job if job else {"error": "Job not found", "job_id": args.get("job_id")}
        elif cmd == "products":
            out = _list_products()
        elif cmd == "chlorophyll":
            refresh = bool(args.get("refresh", False))
            cached_payload: Any = None
            if not refresh and DEFAULT_RATNAGIRI_SERIES_PATH.exists():
                try:
                    cached_payload = json.loads(
                        DEFAULT_RATNAGIRI_SERIES_PATH.read_text(encoding="utf-8")
                    )
                except Exception:
                    cached_payload = None
            auth_now = check_earthdata_auth(attempt_login=False)
            if (
                cached_payload
                and (
                    cached_payload.get("data_retrieval_status") == IntegrationStatus.LIVE_VALIDATED.value
                    or not auth_now["configured"]
                )
            ):
                out = cached_payload
            else:
                out = build_ratnagiri_30d_chlorophyll(
                    days_back=int(args.get("days_back") or 30),
                    max_granules_per_sensor=int(args.get("max_granules_per_sensor") or 10),
                    bbox=_bbox_from_args(args),
                )
        elif cmd == "warnings":
            out = {
                "imd": fetch_imd_marine_bulletins(
                    state=str(args.get("state") or "Maharashtra"),
                    district=str(args.get("district") or "Ratnagiri"),
                    lat=float(args.get("lat") or 16.9944),
                    lon=float(args.get("lon") or 73.2756),
                ),
                "incois_pfz_vector": fetch_authorized_pfz_vectors(
                    harbor_id=str(args.get("harbor_id") or "ratnagiri")
                ),
            }
        elif cmd == "tides":
            out = fetch_official_tide_gauges(
                harbor_name=str(args.get("harbor_name") or "Ratnagiri (Mirkarwada)"),
                latitude=float(args.get("lat") or 16.9944),
                longitude=float(args.get("lon") or 73.2756),
                tidal_amplitude_m=float(args.get("tidal_amplitude_m") or 1.42),
            )
        elif cmd == "status_audit":
            nasa_auth = check_earthdata_auth(attempt_login=bool(args.get("verify_nasa", True)))
            mosdac_auth = check_mosdac_auth()
            incois_probes = probe_incois_services()
            out = {
                "nasa_auth": nasa_auth,
                "mosdac_auth": mosdac_auth,
                "mosdac_e06ocm_l2c_ad_check": check_e06ocm_l2c_ad_availability(),
                "incois_probes": incois_probes,
                "optional_integrations": {
                    "mosdac_downloads": mosdac_auth["status"],
                    "incois_tide_gauges_series": IntegrationStatus.ACCESS_BLOCKED.value,
                    "imd_structured_bulletins": IntegrationStatus.AWAITING_CREDENTIALS.value,
                    "public_incois_wms_preserved": (
                        incois_probes.get("pfz_wms_capabilities", {}).get("http_status") == 200
                    ),
                },
            }
        elif cmd == "process_local":
            fpath = Path(str(args["file_path"]))
            # Confinement under NASA or MOSDAC granules dir
            try:
                safe_resolve_under(NASA_GRANULES_DIR, fpath.name)
            except ValueError:
                safe_resolve_under(MOSDAC_GRANULES_DIR, fpath.name)
            provider = str(args.get("provider") or "nasa_earthdata")
            if provider == "mosdac":
                out = process_mosdac_product(fpath, bbox=_bbox_from_args(args))
            else:
                out = extract_chlorophyll_xarray(fpath, bbox=_bbox_from_args(args))
        else:
            out = {"error": f"Unknown CLI command: {cmd}"}

        print(json.dumps(out))
        return 0
    except Exception as exc:
        print(json.dumps({"error": str(exc), "command": cmd}))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
