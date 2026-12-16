# ORCA Official Marine Data Integration Guide

## Architecture Summary
ORCA preserves its single-port Node/TypeScript runtime (`tsx server.ts` on port `3000`, serving Vite React SPA + Express `/api/*`) and augments it with a modular Python geospatial package (`backend/orca_ingestion/`) invoked via `server/satelliteRouter.ts`, plus a standalone FastAPI mirror (`backend/app.py`).

## Python Environment Installation
```bash
python3 -m venv .venv
.venv/bin/pip install earthaccess xarray netCDF4 h5netcdf numpy requests fastapi pydantic pytest
```

## Backend-Only Credentials Configuration
Configure these in **AI Studio → Settings → Secrets** (or server `.env`, never in `VITE_*` variables). Startup **never blocks** when any variable is omitted:

- **NASA Earthdata (Active Primary):** `EARTHDATA_TOKEN` (generated from `urs.earthdata.nasa.gov`). Optional fallback: `EARTHDATA_USERNAME` + `EARTHDATA_PASSWORD` or `~/.netrc`.
- **ISRO MOSDAC (Optional):** `MOSDAC_USERNAME` and `MOSDAC_PASSWORD` (required only for authenticated `mdapi.py` downloads; catalog discovery remains active without keys).
- **INCOIS Partner API (Optional):** `INCOIS_API_KEY`, `INCOIS_PFZ_ENDPOINT`, `INCOIS_TIDE_ENDPOINT` (public INCOIS GeoServer WMS & THREDDS OSF remain active without keys).
- **IMD Marine API (Optional):** `IMD_API_KEY`, `IMD_MARINE_API_BASE` (GDACS active tropical cyclone feed & RSMC portal check remain active without keys).

## Verified Collection & Dataset Identifiers
### NASA Earthdata (`OB_CLOUD`)
- MODIS Aqua: `MODISA_L3m_CHL_NRT` (`C3380709124-OB_CLOUD`), `MODISA_L3m_CHL` (`C3380709133-OB_CLOUD`), `MODISA_L2_OC_NRT` (`C3380708978-OB_CLOUD`)
- VIIRS: `VIIRSJ1_L3m_CHL_NRT` (`C3396928934-OB_CLOUD`), `VIIRSJ2_L3m_CHL_NRT` (`C3779578837-OB_CLOUD`), `VIIRSN_L3m_CHL_NRT` (`C3388381583-OB_CLOUD`)
- PACE OCI: `PACE_OCI_L3M_BGC_NRT` (`C4184125829-OB_CLOUD`), `PACE_OCI_L2_BGC_NRT` (`C4124887054-OB_CLOUD`) *(PACE `chlor_a` is published in the BGC suite; `PACE_OCI_L3M_CHL` does not exist in CMR)*

### ISRO MOSDAC (`https://mosdac.gov.in/apios/`)
- Documented ID check: `E06OCM_L2C_AD` returns HTTP 500 (`Data unavailable for given parameters`) on `apios/datasets.json`.
- Verified live EOS-06 OCM catalog IDs (`apios/collections.json?satellite=EOS-06`): `E06OCM_L2C_LAC_AD` (AOD), `E06OCM_L3_LAC_CQ` (Daily Coastal Water Quality), `E06OCM_L4_AC` (Analyzed Chlorophyll), `E06OCM_L2C_LAC_OC` (IOP), `E06SCT_L4_UI` (Upwelling Index).

## API Endpoints (Express Port 3000 & FastAPI Mirror)
- `GET /api/satellite/catalog`
- `GET /api/satellite/status`
- `POST /api/satellite/search`
- `POST /api/satellite/download`
- `GET /api/satellite/jobs/:job_id`
- `GET /api/satellite/products`
- `GET /api/ocean/chlorophyll`
- `GET /api/marine/warnings`
- `GET /api/marine/tides`

## Running Tests
```bash
PYTHONPATH=backend .venv/bin/pytest -v backend/tests/test_ingestion.py
```
