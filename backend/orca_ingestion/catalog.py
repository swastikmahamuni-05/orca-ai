"""
Verified Satellite Collection Catalog for NASA Earthdata (OB_CLOUD) and ISRO MOSDAC.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional
import logging
import requests

logger = logging.getLogger("orca.catalog")

NASA_VERIFIED_COLLECTIONS: List[Dict[str, Any]] = [
    {
        "provider": "nasa_earthdata",
        "daac": "OB_CLOUD",
        "short_name": "MODISA_L3m_CHL_NRT",
        "concept_id": "C3380709124-OB_CLOUD",
        "version": "2022.0",
        "sensor": "MODIS Aqua",
        "parameter": "chlor_a",
        "units": "mg m^-3",
        "cadence": "Daily / 8-Day / Monthly L3 Mapped (4km & 9km)",
        "format": "NetCDF-4",
        "requires_earthdata_auth_for_download": True,
        "notes": "ob-cumulus-prod-public redirects to NASA Earthdata Login (urs.earthdata.nasa.gov); EARTHDATA_TOKEN or Netrc bearer auth required.",
    },
    {
        "provider": "nasa_earthdata",
        "daac": "OB_CLOUD",
        "short_name": "MODISA_L3m_CHL",
        "concept_id": "C3380709133-OB_CLOUD",
        "version": "2022.0",
        "sensor": "MODIS Aqua",
        "parameter": "chlor_a",
        "units": "mg m^-3",
        "cadence": "Science-quality Reprocessed L3 Mapped",
        "format": "NetCDF-4",
        "requires_earthdata_auth_for_download": True,
    },
    {
        "provider": "nasa_earthdata",
        "daac": "OB_CLOUD",
        "short_name": "MODISA_L2_OC_NRT",
        "concept_id": "C3380708978-OB_CLOUD",
        "version": "2022.0",
        "sensor": "MODIS Aqua",
        "parameter": "chlor_a, l2_flags",
        "units": "mg m^-3",
        "cadence": "5-minute L2 Swath (~1 km)",
        "format": "NetCDF-4",
        "requires_earthdata_auth_for_download": True,
    },
    {
        "provider": "nasa_earthdata",
        "daac": "OB_CLOUD",
        "short_name": "VIIRSJ1_L3m_CHL_NRT",
        "concept_id": "C3396928934-OB_CLOUD",
        "version": "2022.0",
        "sensor": "NOAA-20 VIIRS",
        "parameter": "chlor_a",
        "units": "mg m^-3",
        "cadence": "Daily L3 Mapped (4km & 9km)",
        "format": "NetCDF-4",
        "requires_earthdata_auth_for_download": True,
    },
    {
        "provider": "nasa_earthdata",
        "daac": "OB_CLOUD",
        "short_name": "VIIRSJ2_L3m_CHL_NRT",
        "concept_id": "C3779578837-OB_CLOUD",
        "version": "2025.0",
        "sensor": "NOAA-21 VIIRS",
        "parameter": "chlor_a",
        "units": "mg m^-3",
        "cadence": "Daily L3 Mapped (4km & 9km)",
        "format": "NetCDF-4",
        "requires_earthdata_auth_for_download": True,
    },
    {
        "provider": "nasa_earthdata",
        "daac": "OB_CLOUD",
        "short_name": "VIIRSN_L3m_CHL_NRT",
        "concept_id": "C3388381583-OB_CLOUD",
        "version": "2022.0",
        "sensor": "Suomi-NPP VIIRS",
        "parameter": "chlor_a",
        "units": "mg m^-3",
        "cadence": "Daily L3 Mapped (4km & 9km)",
        "format": "NetCDF-4",
        "requires_earthdata_auth_for_download": True,
    },
    {
        "provider": "nasa_earthdata",
        "daac": "OB_CLOUD",
        "short_name": "PACE_OCI_L3M_BGC_NRT",
        "concept_id": "C4184125829-OB_CLOUD",
        "version": "3.2",
        "sensor": "PACE OCI",
        "parameter": "chlor_a, carbon_phyto, poc (Biogeochemical BGC suite)",
        "units": "mg m^-3",
        "cadence": "Daily L3 Mapped (4km & 0.1deg)",
        "format": "NetCDF-4",
        "requires_earthdata_auth_for_download": True,
        "notes": "PACE_OCI_L3M_CHL does not exist in CMR; PACE chlorophyll_a is inside PACE_OCI_L3M_BGC / BGC_NRT.",
    },
    {
        "provider": "nasa_earthdata",
        "daac": "OB_CLOUD",
        "short_name": "PACE_OCI_L2_BGC_NRT",
        "concept_id": "C4124887054-OB_CLOUD",
        "version": "3.2",
        "sensor": "PACE OCI",
        "parameter": "chlor_a, l2_flags",
        "units": "mg m^-3",
        "cadence": "5-minute L2 Swath",
        "format": "NetCDF-4",
        "requires_earthdata_auth_for_download": True,
    },
]

MOSDAC_DOCUMENTED_DATASETS: List[Dict[str, Any]] = [
    {
        "provider": "mosdac",
        "dataset_id": "E06OCM_L2C_AD",
        "documented_in_brief": True,
        "live_opensearch_status": "UNAVAILABLE_ON_APIOS (HTTP 500: Data unavailable for given parameters)",
        "sensor": "EOS-06 OCM-3",
        "notes": "Verified via https://mosdac.gov.in/apios/datasets.json?datasetId=E06OCM_L2C_AD; exact catalogued LAC dataset ID is E06OCM_L2C_LAC_AD.",
    },
    {
        "provider": "mosdac",
        "dataset_id": "E06OCM_L2C_LAC_AD",
        "sensor": "EOS-06 OCM-3",
        "parameter": "Aerosol Optical Depth over Land (LAC)",
        "format": "HDF5 / NetCDF",
        "requires_mosdac_auth_for_download": True,
    },
    {
        "provider": "mosdac",
        "dataset_id": "E06OCM_L3_LAC_CQ",
        "sensor": "EOS-06 OCM-3",
        "parameter": "Daily Coastal Water Quality (Indian subcontinent)",
        "format": "HDF5 / NetCDF",
        "requires_mosdac_auth_for_download": True,
    },
    {
        "provider": "mosdac",
        "dataset_id": "E06OCM_L4_AC",
        "sensor": "EOS-06 OCM-3 + MOM5/TOPAZ",
        "parameter": "Analyzed Chlorophyll",
        "format": "HDF5 / NetCDF",
        "requires_mosdac_auth_for_download": True,
    },
    {
        "provider": "mosdac",
        "dataset_id": "E06OCM_L2C_LAC_OC",
        "sensor": "EOS-06 OCM-3",
        "parameter": "Inherent Optical Properties (IOP)",
        "format": "HDF5 / NetCDF",
        "requires_mosdac_auth_for_download": True,
    },
    {
        "provider": "mosdac",
        "dataset_id": "E06OCM_L2C_LAC_RT",
        "sensor": "EOS-06 OCM-3",
        "parameter": "Red Tide Index",
        "format": "HDF5 / NetCDF",
        "requires_mosdac_auth_for_download": True,
    },
    {
        "provider": "mosdac",
        "dataset_id": "E06SCT_L4_UI",
        "sensor": "EOS-06 Scatterometer",
        "parameter": "Upwelling Index over Indian Ocean",
        "format": "NetCDF / HDF5",
        "requires_mosdac_auth_for_download": True,
    },
    {
        "provider": "mosdac",
        "dataset_id": "3RIMG_L2B_SST",
        "sensor": "INSAT-3DR Imager",
        "parameter": "Sea Surface Temperature (TIR1/TIR2)",
        "format": "HDF5",
        "requires_mosdac_auth_for_download": True,
    },
]


def discover_mosdac_live_collections(
    satellite: str = "EOS-06",
    keyword: Optional[str] = None,
    timeout_s: float = 8.0,
) -> Dict[str, Any]:
    """Query MOSDAC's official public OpenSearch collections endpoint."""
    params: Dict[str, Any] = {"count": 50}
    if satellite:
        params["satellite"] = satellite
    if keyword:
        params["keyword"] = keyword

    try:
        resp = requests.get(
            "https://mosdac.gov.in/apios/collections.json",
            params=params,
            timeout=timeout_s,
            headers={"User-Agent": "ORCA-Marine/1.0"},
        )
        if resp.status_code != 200:
            return {
                "status": "ERROR",
                "http_status": resp.status_code,
                "entries": [],
                "error": resp.text[:300],
            }
        data = resp.json()
        entries = [
            {
                "dataset_id": e.get("identifier"),
                "catalog_id": e.get("id"),
                "date_range": e.get("dcDate"),
                "summary": e.get("summary"),
                "bounding_box": e.get("boundbox"),
            }
            for e in data.get("entries", [])
        ]
        return {
            "status": "OK",
            "http_status": 200,
            "count": len(entries),
            "entries": entries,
        }
    except Exception as exc:
        logger.warning("MOSDAC live collection lookup failed: %s", exc)
        return {
            "status": "ERROR",
            "http_status": None,
            "entries": [],
            "error": str(exc),
        }


def get_full_catalog(include_live_mosdac: bool = False) -> Dict[str, Any]:
    result: Dict[str, Any] = {
        "nasa_earthdata": NASA_VERIFIED_COLLECTIONS,
        "mosdac_documented": MOSDAC_DOCUMENTED_DATASETS,
    }
    if include_live_mosdac:
        result["mosdac_live_eos06"] = discover_mosdac_live_collections(satellite="EOS-06")
    return result
