"""
Standalone FastAPI Mirror for ORCA Official Marine Data Ingestion.

Exposes the exact same 8 modular endpoints as server/satelliteRouter.ts (Express port 3000):
  GET  /api/satellite/catalog
  POST /api/satellite/search
  POST /api/satellite/download
  GET  /api/satellite/jobs/{job_id}
  GET  /api/satellite/products
  GET  /api/ocean/chlorophyll
  GET  /api/marine/warnings
  GET  /api/marine/tides
"""

from __future__ import annotations

import json
from typing import Any, Dict, Optional

from fastapi import BackgroundTasks, FastAPI, HTTPException, Query
from pydantic import BaseModel, Field

from orca_ingestion import RATNAGIRI_BBOX, BoundingBox
from orca_ingestion.catalog import get_full_catalog
from orca_ingestion.cli import _list_products, _run_nasa_job_worker, _start_nasa_download_job
from orca_ingestion.imd_adapter import fetch_imd_marine_bulletins
from orca_ingestion.incois_adapter import (
    fetch_authorized_pfz_vectors,
    fetch_official_tide_gauges,
    probe_incois_services,
)
from orca_ingestion.mosdac_worker import (
    check_mosdac_auth,
    create_mosdac_download_job,
    get_job_state,
    run_mosdac_job_worker,
    search_mosdac_granules,
)
from orca_ingestion.nasa_earthdata import (
    DEFAULT_RATNAGIRI_SERIES_PATH,
    build_ratnagiri_30d_chlorophyll,
    check_earthdata_auth,
    search_cmr_granules,
)

app = FastAPI(
    title="ORCA Official Marine Data Ingestion API",
    version="1.0.0",
    description="Modular NASA Earthdata, ISRO MOSDAC, INCOIS, and IMD data ingestion service.",
)


class SearchRequest(BaseModel):
    provider: str = Field(default="nasa_earthdata", description="nasa_earthdata | mosdac")
    short_name: Optional[str] = "VIIRSJ1_L3m_CHL_NRT"
    dataset_id: Optional[str] = "E06OCM_L3_LAC_CQ"
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    days_back: int = 30
    limit: int = 15
    bbox: Optional[BoundingBox] = None
    resolution_filter: Optional[str] = None


class DownloadRequest(BaseModel):
    provider: str = Field(default="nasa_earthdata", description="nasa_earthdata | mosdac")
    short_name: Optional[str] = "VIIRSJ1_L3m_CHL_NRT"
    dataset_id: Optional[str] = "E06OCM_L3_LAC_CQ"
    granule_id: Optional[str] = None
    download_url: Optional[str] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    limit: int = 3
    bbox: Optional[BoundingBox] = None


@app.get("/api/satellite/catalog")
def get_satellite_catalog(live: bool = Query(default=False)) -> Dict[str, Any]:
    return get_full_catalog(include_live_mosdac=live)


@app.get("/api/satellite/status")
def get_integration_status(verify_nasa: bool = Query(default=True)) -> Dict[str, Any]:
    return {
        "nasa_auth": check_earthdata_auth(attempt_login=verify_nasa),
        "mosdac_auth": check_mosdac_auth(),
        "incois_probes": probe_incois_services(),
    }


@app.post("/api/satellite/search")
def search_satellite_products(body: SearchRequest) -> Dict[str, Any]:
    bbox = body.bbox or RATNAGIRI_BBOX
    if body.provider.lower() == "mosdac":
        return search_mosdac_granules(
            dataset_id=body.dataset_id or "E06OCM_L3_LAC_CQ",
            start_time=body.start_date,
            end_time=body.end_date,
            bbox=bbox,
            count=body.limit,
        )
    return search_cmr_granules(
        short_name=body.short_name or body.dataset_id or "VIIRSJ1_L3m_CHL_NRT",
        bbox=bbox,
        days_back=body.days_back,
        start_date=body.start_date,
        end_date=body.end_date,
        page_size=body.limit,
        resolution_filter=body.resolution_filter,
    )


@app.post("/api/satellite/download", status_code=202)
def enqueue_satellite_download(
    body: DownloadRequest, background_tasks: BackgroundTasks
) -> Dict[str, Any]:
    bbox = body.bbox or RATNAGIRI_BBOX
    if body.provider.lower() == "mosdac":
        job = create_mosdac_download_job(
            dataset_id=body.dataset_id or "E06OCM_L3_LAC_CQ",
            start_time=body.start_date,
            end_time=body.end_date,
            bbox=bbox,
            count=body.limit,
            granule_id=body.granule_id,
        )
        if job.get("status") == "queued":
            background_tasks.add_task(run_mosdac_job_worker, job["job_id"])
        return job

    job = _start_nasa_download_job(body.model_dump())
    background_tasks.add_task(_run_nasa_job_worker, job["job_id"])
    return job


@app.get("/api/satellite/jobs/{job_id}")
def get_satellite_job(job_id: str) -> Dict[str, Any]:
    job = get_job_state(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Satellite download job not found")
    return job


@app.get("/api/satellite/products")
def list_downloaded_products() -> Dict[str, Any]:
    return _list_products()


@app.get("/api/ocean/chlorophyll")
def get_ocean_chlorophyll(
    refresh: bool = Query(default=False),
    days_back: int = Query(default=30, ge=1, le=90),
) -> Dict[str, Any]:
    if not refresh and DEFAULT_RATNAGIRI_SERIES_PATH.exists():
        cached = json.loads(DEFAULT_RATNAGIRI_SERIES_PATH.read_text(encoding="utf-8"))
        if (
            cached.get("data_retrieval_status") == "LIVE_VALIDATED"
            or not check_earthdata_auth(attempt_login=False)["configured"]
        ):
            return cached
    return build_ratnagiri_30d_chlorophyll(days_back=days_back, bbox=RATNAGIRI_BBOX)


@app.get("/api/marine/warnings")
def get_marine_warnings(
    state: str = Query(default="Maharashtra"),
    district: str = Query(default="Ratnagiri"),
    harbor_id: str = Query(default="ratnagiri"),
    lat: float = Query(default=16.9944),
    lon: float = Query(default=73.2756),
) -> Dict[str, Any]:
    return {
        "imd": fetch_imd_marine_bulletins(state=state, district=district, lat=lat, lon=lon),
        "incois_pfz_vector": fetch_authorized_pfz_vectors(harbor_id=harbor_id),
    }


@app.get("/api/marine/tides")
def get_marine_tides(
    harbor_name: str = Query(default="Ratnagiri (Mirkarwada)"),
    lat: float = Query(default=16.9944),
    lon: float = Query(default=73.2756),
    tidal_amplitude_m: float = Query(default=1.42),
) -> Dict[str, Any]:
    return fetch_official_tide_gauges(
        harbor_name=harbor_name,
        latitude=lat,
        longitude=lon,
        tidal_amplitude_m=tidal_amplitude_m,
    )
