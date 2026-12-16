"""
Pytest verification suite for ORCA modular marine data ingestion.

Tests:
  - Path traversal protection & provenance metadata enforcement
  - NASA CMR live catalog & Ratnagiri 30-day granule discovery
  - NASA L3m & L2 xarray Chlorophyll-a extraction, quality-flag masking & missing-data %
  - MOSDAC OpenSearch live search + E06OCM_L2C_AD verification + missing-credential graceful handling
  - MOSDAC HDF5/NetCDF-4 sample product processing via xarray/h5netcdf
  - INCOIS harmonic estimate labeling (`model_estimate`) + IMD/GDACS adapter schemas
"""

from __future__ import annotations

import os
from pathlib import Path

import numpy as np
import pytest
import xarray as xr

from orca_ingestion import (
    NASA_GRANULES_DIR,
    RATNAGIRI_BBOX,
    IntegrationStatus,
    safe_resolve_under,
)
from orca_ingestion.catalog import get_full_catalog
from orca_ingestion.imd_adapter import fetch_imd_marine_bulletins
from orca_ingestion.incois_adapter import (
    compute_astronomical_tide_estimates,
    fetch_authorized_pfz_vectors,
    fetch_official_tide_gauges,
)
from orca_ingestion.mosdac_worker import (
    check_mosdac_auth,
    create_mosdac_download_job,
    process_mosdac_product,
    search_mosdac_granules,
)
from orca_ingestion.nasa_earthdata import (
    check_earthdata_auth,
    extract_chlorophyll_xarray,
    search_cmr_granules,
)


def test_path_traversal_blocked():
    with pytest.raises(ValueError):
        safe_resolve_under(NASA_GRANULES_DIR, "../../etc/passwd")
    resolved = safe_resolve_under(NASA_GRANULES_DIR, "test_granule.nc")
    assert resolved.is_relative_to(NASA_GRANULES_DIR.resolve())


def test_catalog_contains_verified_collections():
    cat = get_full_catalog(include_live_mosdac=False)
    nasa_names = {c["short_name"] for c in cat["nasa_earthdata"]}
    assert {"MODISA_L3m_CHL_NRT", "VIIRSJ1_L3m_CHL_NRT", "PACE_OCI_L3M_BGC_NRT"}.issubset(
        nasa_names
    )
    assert all(c["requires_earthdata_auth_for_download"] is True for c in cat["nasa_earthdata"])
    mosdac_ids = {c["dataset_id"] for c in cat["mosdac_documented"]}
    assert "E06OCM_L2C_AD" in mosdac_ids
    assert "E06OCM_L3_LAC_CQ" in mosdac_ids


def test_nasa_xarray_l3m_and_l2_sample_extraction(tmp_path: Path):
    # 1. Legitimate CF-compliant L3m NetCDF sample matching NASA OBPG schema
    lats = np.linspace(18.0, 15.8, 12)
    lons = np.linspace(71.8, 74.0, 12)
    chl = np.full((12, 12), 1.45, dtype=np.float32)
    chl[0:3, 0:3] = np.nan  # cloud masked cells
    chl[4, 4] = -32767.0  # invalid fill value masked out

    l3_file = tmp_path / "SAMPLE_VIIRSJ1_L3m_DAY_CHL_chlor_a_9km.nc"
    ds_l3 = xr.Dataset(
        {"chlor_a": (("lat", "lon"), chl, {"units": "mg m^-3", "valid_min": 0.001, "valid_max": 100.0, "_FillValue": np.float32(-32767.0)})},
        coords={"lat": lats, "lon": lons},
        attrs={
            "product_name": l3_file.name,
            "instrument": "VIIRS",
            "platform": "NOAA-20",
            "processing_version": "2022.0",
            "time_coverage_start": "2026-12-14T00:00:00Z",
        },
    )
    ds_l3.to_netcdf(l3_file, engine="netcdf4")

    res_l3 = extract_chlorophyll_xarray(l3_file, bbox=RATNAGIRI_BBOX)
    rec = res_l3["record"]
    assert res_l3["level"] == "L3m"
    assert rec["parameter"] == "chlor_a"
    assert rec["units"] == "mg m^-3"
    assert rec["data_status"] == "official_observation"
    assert rec["value"] == pytest.approx(1.45, rel=1e-3)
    assert rec["quality_flags"]["valid_pixels"] > 0
    assert rec["quality_flags"]["missing_data_pct"] is not None

    # 2. Legitimate L2 swath NetCDF sample with geophysical_data/l2_flags & navigation_data
    import netCDF4

    l2_file = tmp_path / "SAMPLE_MODISA_L2_OC.nc"
    with netCDF4.Dataset(l2_file, "w", format="NETCDF4") as nc:
        nc.instrument = "MODIS"
        nc.platform = "Aqua"
        nc.processing_version = "2022.0"
        nc.time_coverage_start = "2026-12-15T08:10:00Z"
        nav = nc.createGroup("navigation_data")
        geo = nc.createGroup("geophysical_data")
        for grp in (nav, geo):
            grp.createDimension("number_of_lines", 4)
            grp.createDimension("pixels_per_line", 4)
        v_lat = nav.createVariable("latitude", "f4", ("number_of_lines", "pixels_per_line"))
        v_lon = nav.createVariable("longitude", "f4", ("number_of_lines", "pixels_per_line"))
        v_chl = geo.createVariable("chlor_a", "f4", ("number_of_lines", "pixels_per_line"))
        v_flg = geo.createVariable("l2_flags", "i4", ("number_of_lines", "pixels_per_line"))
        v_chl.units = "mg m^-3"

        v_lat[:] = np.full((4, 4), 16.95, dtype=np.float32)
        v_lon[:] = np.full((4, 4), 72.90, dtype=np.float32)
        chl_vals = np.full((4, 4), 2.1, dtype=np.float32)
        chl_vals[0, 0] = 99.0  # flagged cloud pixel should be excluded by l2_flags!
        v_chl[:] = chl_vals
        flg_vals = np.zeros((4, 4), dtype=np.int32)
        flg_vals[0, 0] = 512  # CLDICE bit
        v_flg[:] = flg_vals

    res_l2 = extract_chlorophyll_xarray(l2_file, bbox=RATNAGIRI_BBOX)
    assert res_l2["level"] == "L2"
    assert res_l2["record"]["quality_flags"]["l2_flags_present"] is True
    assert res_l2["record"]["quality_flags"]["valid_pixels"] == 15
    assert res_l2["record"]["value"] == pytest.approx(2.1, rel=1e-3)


def test_mosdac_sample_h5_processing_and_missing_credentials(tmp_path: Path, monkeypatch):
    monkeypatch.delenv("MOSDAC_USERNAME", raising=False)
    monkeypatch.delenv("MOSDAC_PASSWORD", raising=False)

    auth = check_mosdac_auth()
    assert auth["configured"] is False
    assert auth["status"] == IntegrationStatus.AWAITING_CREDENTIALS.value
    assert auth["mdapi_vendored"] is True

    job = create_mosdac_download_job(dataset_id="E06OCM_L3_LAC_CQ", bbox=RATNAGIRI_BBOX)
    assert job["status"] == IntegrationStatus.AWAITING_CREDENTIALS.value
    assert "<REDACTED_ENV:MOSDAC_PASSWORD>" in str(job["config_preview"])

    # Create sample HDF5 / NetCDF-4 EOS-06 coastal water quality file
    sample_h5 = tmp_path / "SAMPLE_E06OCM_L3_LAC_CQ.h5"
    lats = np.linspace(16.2, 17.6, 8)
    lons = np.linspace(72.2, 73.6, 8)
    arr = np.full((8, 8), 1.85, dtype=np.float32)
    arr[0, :] = -999.0
    ds = xr.Dataset(
        {
            "chlor_a": (
                ("lat", "lon"),
                arr,
                {"units": "mg m^-3", "_FillValue": np.float32(-999.0), "valid_min": 0.0, "valid_max": 80.0},
            )
        },
        coords={"lat": lats, "lon": lons},
        attrs={"dataset_id": "E06OCM_L3_LAC_CQ", "Observation_Date": "2026-12-14T06:00:00Z"},
    )
    ds.to_netcdf(sample_h5, engine="h5netcdf")

    parsed = process_mosdac_product(sample_h5, bbox=RATNAGIRI_BBOX, data_status="model_estimate")
    assert parsed["status"] == "OK"
    assert parsed["record"]["source"] == "ISRO MOSDAC"
    assert parsed["record"]["value"] == pytest.approx(1.85, rel=1e-3)
    assert parsed["record"]["quality_flags"]["valid_pixels"] > 0


def test_incois_and_imd_honest_labeling_and_adapters(monkeypatch):
    monkeypatch.delenv("INCOIS_API_KEY", raising=False)
    monkeypatch.delenv("INCOIS_PFZ_ENDPOINT", raising=False)
    monkeypatch.delenv("INCOIS_TIDE_ENDPOINT", raising=False)
    monkeypatch.delenv("IMD_API_KEY", raising=False)
    monkeypatch.delenv("IMD_MARINE_API_BASE", raising=False)

    pfz = fetch_authorized_pfz_vectors("ratnagiri")
    assert pfz["status"] == IntegrationStatus.ACCESS_BLOCKED.value
    assert pfz["data_status"] == "unavailable"
    assert pfz["advisories"] == []

    tides = fetch_official_tide_gauges()
    assert tides["official_tide_gauge"]["status"] == IntegrationStatus.ACCESS_BLOCKED.value
    assert tides["astronomical_prediction"]["data_status"] == "model_estimate"
    assert tides["astronomical_prediction"]["is_official_gauge_observation"] is False
    assert "NOT an official" in tides["astronomical_prediction"]["disclaimer"]

    imd = fetch_imd_marine_bulletins(state="Maharashtra", district="Ratnagiri")
    assert imd["imd_structured_adapter"]["status"] == IntegrationStatus.AWAITING_CREDENTIALS.value


def test_live_nasa_cmr_and_mosdac_opensearch():
    # Real live CMR search for Ratnagiri
    cmr = search_cmr_granules("VIIRSJ1_L3m_CHL_NRT", bbox=RATNAGIRI_BBOX, days_back=15)
    assert cmr["http_status"] == 200
    assert cmr["count"] > 0

    # Real live MOSDAC OpenSearch check
    mosdac_cq = search_mosdac_granules("E06OCM_L3_LAC_CQ", start_time="2026-11-15", end_time="2026-12-15", count=2)
    assert mosdac_cq["http_status"] == 200
    assert mosdac_cq["total_results"] > 0


def test_earthdata_token_session_and_optional_env_nonblocking(monkeypatch):
    import requests
    from orca_ingestion.nasa_earthdata import _EarthdataTokenSession

    # 1. EARTHDATA_TOKEN detected cleanly without MOSDAC/INCOIS/IMD credentials
    monkeypatch.setenv("EARTHDATA_TOKEN", "sample_dummy_token_for_unit_test")
    monkeypatch.delenv("MOSDAC_USERNAME", raising=False)
    monkeypatch.delenv("MOSDAC_PASSWORD", raising=False)
    monkeypatch.delenv("INCOIS_API_KEY", raising=False)
    monkeypatch.delenv("IMD_API_KEY", raising=False)

    auth = check_earthdata_auth(attempt_login=False)
    assert auth["configured"] is True
    assert auth["strategy"] == "environment_token"
    assert auth["status"] == IntegrationStatus.IMPLEMENTED.value

    # 2. _EarthdataTokenSession preserves Bearer ONLY for NASA hosts and strips for S3/CloudFront
    sess = _EarthdataTokenSession("sample_dummy_token_for_unit_test")
    dummy_resp = requests.Response()
    dummy_resp.request = requests.Request("GET", "https://obdaac-tea.earthdatacloud.nasa.gov/granule.nc").prepare()

    edl_req = requests.Request("GET", "https://urs.earthdata.nasa.gov/oauth/authorize").prepare()
    sess.rebuild_auth(edl_req, dummy_resp)
    assert edl_req.headers.get("Authorization") == "Bearer sample_dummy_token_for_unit_test"

    s3_req = requests.Request("GET", "https://d1234cloudfront.cloudfront.net/presigned.nc").prepare()
    sess.rebuild_auth(s3_req, dummy_resp)
    assert "Authorization" not in s3_req.headers

    # 3. Optional agencies remain non-blocking
    assert check_mosdac_auth()["status"] == IntegrationStatus.AWAITING_CREDENTIALS.value
    assert fetch_authorized_pfz_vectors("ratnagiri")["status"] == IntegrationStatus.ACCESS_BLOCKED.value

