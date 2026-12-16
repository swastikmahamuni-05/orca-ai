"""
NASA Earthdata Chlorophyll-a Ingestion & xarray NetCDF Processor.

Supports:
  - earthaccess authentication (EARTHDATA_TOKEN, EARTHDATA_USERNAME/PASSWORD, or ~/.netrc)
  - Verified MODIS Aqua, VIIRS NOAA-20/NOAA-21/SNPP, and PACE OCI BGC collections (OB_CLOUD)
  - CMR temporal & geographic filtering (default: Ratnagiri, Maharashtra)
  - Real NetCDF granule download (authenticated earthaccess OR public ob-cumulus-prod-public HTTPS)
  - xarray NetCDF validation, variable/dimension checks, quality-flag masking, and
    ORCA ObservationRecord generation.

Never prints or logs credentials. Never fabricates missing observations.
"""

from __future__ import annotations

import json
import logging
import os
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence
from urllib.parse import urlparse

import numpy as np
import requests
import xarray as xr

from . import (
    NASA_GRANULES_DIR,
    PROCESSED_DIR,
    RATNAGIRI_BBOX,
    BoundingBox,
    IntegrationStatus,
    ObservationRecord,
    QualityMetadata,
    safe_resolve_under,
    utc_now_iso,
)
from .catalog import NASA_VERIFIED_COLLECTIONS

logger = logging.getLogger("orca.nasa_earthdata")

CMR_GRANULES_URL = "https://cmr.earthdata.nasa.gov/search/granules.json"
DEFAULT_RATNAGIRI_SERIES_PATH = PROCESSED_DIR / "ratnagiri_chlorophyll_30d.json"


NASA_TRUSTED_AUTH_HOSTS = (
    "urs.earthdata.nasa.gov",
    "obdaac-tea.earthdatacloud.nasa.gov",
    "oceandata.sci.gsfc.nasa.gov",
    "archive.podaac.earthdata.nasa.gov",
)


class _EarthdataTokenSession(requests.Session):
    """
    Requests strips Authorization headers on cross-domain redirects (such as
    obdaac-tea.earthdatacloud.nasa.gov -> urs.earthdata.nasa.gov/oauth/authorize).
    Preserve the Bearer token ONLY for trusted NASA EDL/DAAC hosts and strip it
    before redirecting to AWS S3 / CloudFront presigned URLs.
    """

    def __init__(self, bearer_token: str) -> None:
        super().__init__()
        self._bearer_header = f"Bearer {bearer_token}"
        self.headers.update(
            {
                "User-Agent": "ORCA-Marine/1.0",
                "Authorization": self._bearer_header,
            }
        )

    def rebuild_auth(self, prepared_request: requests.PreparedRequest, response: requests.Response) -> None:
        super().rebuild_auth(prepared_request, response)
        host = (urlparse(prepared_request.url or "").hostname or "").lower()
        if any(host == h or host.endswith(f".{h}") for h in NASA_TRUSTED_AUTH_HOSTS):
            prepared_request.headers["Authorization"] = self._bearer_header
        else:
            prepared_request.headers.pop("Authorization", None)


def check_earthdata_auth(attempt_login: bool = False) -> Dict[str, Any]:
    """
    Inspect NASA Earthdata authentication readiness without ever revealing secret values.
    Prioritizes backend-only `EARTHDATA_TOKEN`, falling back to `EARTHDATA_USERNAME`/
    `EARTHDATA_PASSWORD` or `~/.netrc`.
    """
    token = os.environ.get("EARTHDATA_TOKEN", "").strip()
    has_token = bool(token)
    has_user_pass = bool(
        os.environ.get("EARTHDATA_USERNAME", "").strip()
        and os.environ.get("EARTHDATA_PASSWORD", "").strip()
    )
    has_netrc = (Path.home() / ".netrc").exists()

    strategy = (
        "environment_token"
        if has_token
        else "environment_credentials"
        if has_user_pass
        else "netrc"
        if has_netrc
        else "none"
    )

    if not attempt_login or strategy == "none":
        return {
            "status": (
                IntegrationStatus.IMPLEMENTED.value
                if strategy != "none"
                else IntegrationStatus.AWAITING_CREDENTIALS.value
            ),
            "configured": strategy != "none",
            "strategy": strategy,
            "authenticated": False,
            "note": (
                "No EARTHDATA_TOKEN (or optional EARTHDATA_USERNAME/EARTHDATA_PASSWORD or ~/.netrc) found. "
                "NASA CMR granule discovery is live; OB_CLOUD NetCDF downloads require EARTHDATA_TOKEN."
                if strategy == "none"
                else f"Backend credentials configured ({strategy}); ready for Earthdata Login session."
            ),
        }

    try:
        if strategy == "environment_token":
            session = _EarthdataTokenSession(token)
            verify_resp = session.get(
                "https://obdaac-tea.earthdatacloud.nasa.gov/ob-cumulus-prod-public/JPSS1_VIIRS.20261214.L3m.DAY.CHL.chlor_a.9km.NRT.nc",
                headers={"Range": "bytes=0-0"},
                timeout=12.0,
                allow_redirects=True,
                stream=True,
            )
            ct = verify_resp.headers.get("content-type", "").lower()
            if verify_resp.status_code in (200, 206) and "text/html" not in ct:
                verify_resp.close()
                return {
                    "status": IntegrationStatus.LIVE_VALIDATED.value,
                    "configured": True,
                    "strategy": strategy,
                    "authenticated": True,
                    "http_status": verify_resp.status_code,
                    "note": "Validated EARTHDATA_TOKEN end-to-end against NASA Earthdata Login & OB_CLOUD.",
                }
            status_code = verify_resp.status_code
            verify_resp.close()
            if status_code in (401, 403) or "text/html" in ct:
                return {
                    "status": IntegrationStatus.ACCESS_BLOCKED.value,
                    "configured": True,
                    "strategy": strategy,
                    "authenticated": False,
                    "http_status": status_code,
                    "note": (
                        "EARTHDATA_TOKEN was rejected or redirected to login/EULA gate by NASA EDL/OB_CLOUD "
                        f"(HTTP {status_code}). Ensure the token is valid/unexpired and OB.DAAC EULA is accepted."
                    ),
                }
            return {
                "status": IntegrationStatus.FAILED.value,
                "configured": True,
                "strategy": strategy,
                "authenticated": False,
                "http_status": status_code,
                "note": f"Unexpected HTTP {status_code} validating EARTHDATA_TOKEN against OB_CLOUD.",
            }

        import earthaccess

        auth = earthaccess.login(
            strategy="environment" if has_user_pass else "netrc",
            persist=False,
        )
        ok = bool(getattr(auth, "authenticated", False))

        return {
            "status": IntegrationStatus.LIVE_VALIDATED.value if ok else IntegrationStatus.FAILED.value,
            "configured": True,
            "strategy": strategy,
            "authenticated": ok,
            "note": (
                "Authenticated with NASA Earthdata Login via earthaccess."
                if ok
                else "earthaccess login returned unauthenticated."
            ),
        }
    except Exception as exc:
        return {
            "status": IntegrationStatus.FAILED.value,
            "configured": True,
            "strategy": strategy,
            "authenticated": False,
            "note": f"Earthdata authentication failed ({type(exc).__name__}).",
        }


def _request_with_retries(
    url: str,
    params: Optional[Dict[str, Any]] = None,
    timeout_s: float = 15.0,
    max_retries: int = 3,
    stream: bool = False,
) -> requests.Response:
    last_exc: Optional[Exception] = None
    for attempt in range(max_retries):
        try:
            resp = requests.get(
                url,
                params=params,
                timeout=timeout_s,
                stream=stream,
                headers={"User-Agent": "ORCA-Marine/1.0"},
            )
            if resp.status_code in (429, 500, 502, 503, 504) and attempt < max_retries - 1:
                time.sleep(0.8 * (attempt + 1))
                continue
            return resp
        except requests.RequestException as exc:
            last_exc = exc
            if attempt < max_retries - 1:
                time.sleep(0.8 * (attempt + 1))
    raise RuntimeError(f"HTTP GET failed after {max_retries} attempts: {last_exc}")


def search_cmr_granules(
    short_name: str = "VIIRSJ1_L3m_CHL_NRT",
    bbox: BoundingBox = RATNAGIRI_BBOX,
    days_back: int = 30,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    page_size: int = 50,
    resolution_filter: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Search NASA CMR for Ocean Biology Cloud (OB_CLOUD) granules matching collection,
    Ratnagiri bounding box, and temporal range.
    """
    end_dt = (
        datetime.fromisoformat(end_date.replace("Z", "+00:00"))
        if end_date
        else datetime.now(timezone.utc)
    )
    start_dt = (
        datetime.fromisoformat(start_date.replace("Z", "+00:00"))
        if start_date
        else end_dt - timedelta(days=days_back)
    )
    temporal = (
        f"{start_dt.strftime('%Y-%m-%dT00:00:00Z')},{end_dt.strftime('%Y-%m-%dT23:59:59Z')}"
    )

    params: Dict[str, Any] = {
        "short_name": short_name,
        "provider": "OB_CLOUD",
        "bounding_box": bbox.as_mosdac_str(),
        "temporal": temporal,
        "sort_key": "-start_date",
        "page_size": max(1, min(page_size, 200)),
    }

    resp = _request_with_retries(CMR_GRANULES_URL, params=params, timeout_s=15.0)
    if resp.status_code != 200:
        return {
            "status": IntegrationStatus.FAILED.value,
            "http_status": resp.status_code,
            "short_name": short_name,
            "granules": [],
            "error": resp.text[:300],
        }

    feed = resp.json().get("feed", {})
    entries = feed.get("entry", [])

    # Prefer daily L3m granules when multiple temporal composites exist in same collection
    granules: List[Dict[str, Any]] = []
    for e in entries:
        title = str(e.get("title") or e.get("producer_granule_id") or "")
        if resolution_filter and resolution_filter not in title:
            continue
        links = e.get("links", [])
        data_urls = [
            l.get("href")
            for l in links
            if isinstance(l, dict)
            and "data#" in str(l.get("rel", ""))
            and str(l.get("href", "")).endswith((".nc", ".nc4", ".hdf", ".h5"))
        ]
        if not data_urls:
            data_urls = [
                l.get("href")
                for l in links
                if isinstance(l, dict)
                and str(l.get("href", "")).startswith("https://")
                and str(l.get("href", "")).endswith((".nc", ".nc4", ".hdf", ".h5"))
            ]
        granules.append(
            {
                "granule_id": title,
                "concept_id": e.get("id"),
                "collection_concept_id": e.get("collection_concept_id"),
                "short_name": short_name,
                "time_start": e.get("time_start"),
                "time_end": e.get("time_end"),
                "granule_size_mb": float(e["granule_size"]) if e.get("granule_size") else None,
                "download_url": data_urls[0] if data_urls else None,
            }
        )

    return {
        "status": IntegrationStatus.LIVE_VALIDATED.value if granules else "NO_GRANULES_FOUND",
        "http_status": 200,
        "short_name": short_name,
        "bbox": bbox.model_dump(),
        "temporal": temporal,
        "count": len(granules),
        "granules": granules,
    }


def download_granule(
    download_url: str,
    granule_id: Optional[str] = None,
    timeout_s: float = 60.0,
    auth_session: Optional[requests.Session] = None,
) -> Dict[str, Any]:
    """
    Download a real NASA NetCDF granule locally under data/granules/nasa/.
    Uses authenticated EARTHDATA_TOKEN / earthaccess session when available.
    """
    parsed = urlparse(download_url)
    if parsed.scheme != "https":
        raise ValueError("Only HTTPS NASA granule URLs are permitted.")
    allowed_hosts = (
        "obdaac-tea.earthdatacloud.nasa.gov",
        "oceandata.sci.gsfc.nasa.gov",
        "archive.podaac.earthdata.nasa.gov",
    )
    if not any(parsed.netloc.endswith(h) for h in allowed_hosts):
        raise ValueError(f"Host not in NASA Earthdata allowlist: {parsed.netloc}")

    filename = Path(granule_id or Path(parsed.path).name).name
    if not filename.endswith((".nc", ".nc4", ".hdf", ".h5")):
        filename = f"{filename}.nc"
    dest_path = safe_resolve_under(NASA_GRANULES_DIR, filename)

    if dest_path.exists() and dest_path.stat().st_size > 1024:
        return {
            "status": IntegrationStatus.LIVE_VALIDATED.value,
            "cached": True,
            "file_path": str(dest_path),
            "bytes": dest_path.stat().st_size,
            "auth_used": "cached_local",
        }

    # Check if Earthdata credentials exist for authenticated download
    auth_info = check_earthdata_auth(attempt_login=False)
    auth_used = "public_ob_cumulus_https"
    tmp_path = dest_path.with_suffix(dest_path.suffix + ".part")

    if auth_session is not None or auth_info["configured"]:
        if auth_session is not None:
            session = auth_session
            auth_used = "earthdata_token_bearer_reused"
        else:
            login_res = check_earthdata_auth(attempt_login=True)
            if not login_res["authenticated"]:
                return {
                    "status": login_res.get("status", IntegrationStatus.ACCESS_BLOCKED.value),
                    "http_status": login_res.get("http_status", 401),
                    "file_path": None,
                    "auth_used": auth_info["strategy"],
                    "error": login_res.get("note", "Configured Earthdata credentials were rejected."),
                }
            token = os.environ.get("EARTHDATA_TOKEN", "").strip()
            if auth_info["strategy"] == "environment_token" and token:
                session = _EarthdataTokenSession(token)
                auth_used = "earthdata_token_bearer"
            else:
                import earthaccess

                session = earthaccess.get_requests_https_session()
                auth_used = "earthaccess_authenticated_session"

        try:

            resp = session.get(download_url, timeout=timeout_s, stream=True, allow_redirects=True)
            content_type = resp.headers.get("content-type", "")
            if resp.status_code in (401, 403) or "text/html" in content_type.lower():
                return {
                    "status": IntegrationStatus.ACCESS_BLOCKED.value,
                    "http_status": resp.status_code,
                    "file_path": None,
                    "auth_used": auth_used,
                    "error": (
                        "Earthdata rejected the request or redirected to login/EULA acceptance page "
                        "(ensure NASA OB.DAAC application/EULA is approved on urs.earthdata.nasa.gov)."
                    ),
                }
            if resp.status_code == 200:
                with open(tmp_path, "wb") as fh:
                    for chunk in resp.iter_content(chunk_size=65536):
                        if chunk:
                            fh.write(chunk)
                os.replace(tmp_path, dest_path)
                return {
                    "status": IntegrationStatus.LIVE_VALIDATED.value,
                    "http_status": 200,
                    "cached": False,
                    "file_path": str(dest_path),
                    "bytes": dest_path.stat().st_size,
                    "content_type": content_type,
                    "auth_used": auth_used,
                }
            return {
                "status": IntegrationStatus.FAILED.value,
                "http_status": resp.status_code,
                "file_path": None,
                "auth_used": auth_used,
                "error": f"Authenticated granule download returned HTTP {resp.status_code}",
            }
        except Exception as exc:
            return {
                "status": IntegrationStatus.FAILED.value,
                "http_status": None,
                "file_path": None,
                "auth_used": auth_used,
                "error": f"Authenticated NASA granule download failed ({type(exc).__name__}): {exc}",
            }

    # Unauthenticated direct check (OB_CLOUD returns 401/URS gate when no credentials exist)
    resp = _request_with_retries(download_url, timeout_s=timeout_s, stream=True)
    if resp.status_code in (401, 403):
        return {
            "status": IntegrationStatus.AWAITING_CREDENTIALS.value,
            "http_status": resp.status_code,
            "file_path": None,
            "auth_used": "none",
            "error": "Upstream NASA server requires EARTHDATA_TOKEN (Earthdata Login) for this granule.",
        }
    if resp.status_code != 200:
        return {
            "status": IntegrationStatus.FAILED.value,
            "http_status": resp.status_code,
            "file_path": None,
            "auth_used": auth_used,
            "error": f"Granule download returned HTTP {resp.status_code}",
        }

    content_type = resp.headers.get("content-type", "")
    if "text/html" in content_type.lower():
        return {
            "status": IntegrationStatus.AWAITING_CREDENTIALS.value,
            "http_status": resp.status_code,
            "file_path": None,
            "auth_used": "none",
            "error": "Redirected to NASA Earthdata Login HTML gate; EARTHDATA_TOKEN required.",
        }

    with open(tmp_path, "wb") as fh:
        for chunk in resp.iter_content(chunk_size=65536):
            if chunk:
                fh.write(chunk)

    os.replace(tmp_path, dest_path)
    return {
        "status": IntegrationStatus.LIVE_VALIDATED.value,
        "http_status": 200,
        "cached": False,
        "file_path": str(dest_path),
        "bytes": dest_path.stat().st_size,
        "content_type": content_type,
        "auth_used": auth_used,
    }


def _open_nc_flexible(file_path: Path, group: Optional[str] = None) -> xr.Dataset:
    last_err: Optional[Exception] = None
    for engine in ("netcdf4", "h5netcdf"):
        try:
            kwargs: Dict[str, Any] = {"engine": engine}
            if group:
                kwargs["group"] = group
            return xr.open_dataset(file_path, **kwargs)
        except Exception as exc:
            last_err = exc
    raise RuntimeError(f"Unable to open {file_path.name} with xarray: {last_err}")


def extract_chlorophyll_xarray(
    file_path: str | Path,
    bbox: BoundingBox = RATNAGIRI_BBOX,
    product_id: Optional[str] = None,
    granule_id: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Open a downloaded NASA Ocean Color NetCDF granule with xarray, inspect dimensions/
    variables/attributes, subset to bbox, mask invalid/fill values, and extract
    ORCA-compliant ObservationRecord statistics & grid samples.
    """
    fpath = Path(file_path).resolve()
    if not fpath.exists():
        raise FileNotFoundError(f"NetCDF granule not found: {fpath}")

    root_ds = _open_nc_flexible(fpath)
    try:
        attrs = dict(root_ds.attrs)
        root_vars = list(root_ds.data_vars)
        root_dims = {k: int(v) for k, v in root_ds.sizes.items()}

        resolved_product = (
            product_id
            or str(attrs.get("product_name") or attrs.get("title") or fpath.name)
        )
        sensor = str(attrs.get("instrument") or attrs.get("sensor") or "Ocean Color")
        platform = str(attrs.get("platform") or "NASA")
        processing_version = str(
            attrs.get("processing_version")
            or attrs.get("software_version")
            or attrs.get("pge_version")
            or "V2022.0/V3.2"
        )
        obs_ts = str(
            attrs.get("time_coverage_start")
            or attrs.get("time_coverage_end")
            or utc_now_iso()
        )

        # Case 1: Level-3 Mapped NetCDF (lat, lon, chlor_a directly at root)
        if "chlor_a" in root_ds and ("lat" in root_ds.coords or "lat" in root_ds.dims):
            da = root_ds["chlor_a"]
            lat_name = "lat" if "lat" in da.dims else "latitude"
            lon_name = "lon" if "lon" in da.dims else "longitude"

            lat_vals = root_ds[lat_name].values
            # Handle descending lat (90 -> -90) vs ascending (-90 -> 90)
            lat_slice = (
                slice(bbox.north, bbox.south)
                if lat_vals[0] > lat_vals[-1]
                else slice(bbox.south, bbox.north)
            )
            lon_slice = slice(bbox.west, bbox.east)

            sub = da.sel({lat_name: lat_slice, lon_name: lon_slice})
            units = str(da.attrs.get("units") or "mg m^-3")
            fill_val = da.attrs.get("_FillValue")
            vmin_attr = da.attrs.get("valid_min")
            vmax_attr = da.attrs.get("valid_max")

            arr = np.asarray(sub.values, dtype=np.float64)
            total_pixels = int(arr.size)
            valid_mask = np.isfinite(arr) & (arr > 0.0) & (arr <= 100.0)
            if vmin_attr is not None:
                valid_mask &= arr >= float(vmin_attr)
            if vmax_attr is not None:
                valid_mask &= arr <= float(vmax_attr)

            valid_vals = arr[valid_mask]
            valid_pixels = int(valid_vals.size)
            missing_pct = (
                round(((total_pixels - valid_pixels) / total_pixels) * 100.0, 2)
                if total_pixels > 0
                else 100.0
            )

            sub_lats = np.asarray(sub[lat_name].values, dtype=np.float64)
            sub_lons = np.asarray(sub[lon_name].values, dtype=np.float64)

            # Extract up to 24 valid spatial pixel observations
            grid_samples: List[Dict[str, Any]] = []
            if valid_pixels > 0:
                yi_arr, xi_arr = np.where(valid_mask)
                step = max(1, len(yi_arr) // 24)
                for yi, xi in zip(yi_arr[::step][:24], xi_arr[::step][:24]):
                    grid_samples.append(
                        {
                            "latitude": round(float(sub_lats[yi]), 4),
                            "longitude": round(float(sub_lons[xi]), 4),
                            "chlor_a": round(float(arr[yi, xi]), 4),
                        }
                    )

            center_lat = round((bbox.south + bbox.north) / 2.0, 4)
            center_lon = round((bbox.west + bbox.east) / 2.0, 4)

            qmeta = QualityMetadata(
                valid_pixels=valid_pixels,
                total_pixels=total_pixels,
                missing_data_pct=missing_pct,
                fill_value=float(fill_val) if fill_val is not None and np.isfinite(float(fill_val)) else None,
                valid_min=float(vmin_attr) if vmin_attr is not None else None,
                valid_max=float(vmax_attr) if vmax_attr is not None else None,
                l2_flags_present=False,
                cloud_masked=valid_pixels == 0 or missing_pct >= 80.0,
                notes=[
                    f"L3m grid subset lat=[{bbox.south},{bbox.north}] lon=[{bbox.west},{bbox.east}]",
                    f"Variables present: {', '.join(root_vars[:8])}",
                ],
            )

            record = ObservationRecord(
                source=f"NASA Earthdata ({platform} {sensor})",
                product_id=resolved_product,
                granule_id=granule_id or fpath.name,
                observation_timestamp=obs_ts,
                retrieval_timestamp=utc_now_iso(),
                latitude=center_lat,
                longitude=center_lon,
                parameter="chlor_a",
                value=round(float(np.mean(valid_vals)), 4) if valid_pixels > 0 else None,
                min_value=round(float(np.min(valid_vals)), 4) if valid_pixels > 0 else None,
                max_value=round(float(np.max(valid_vals)), 4) if valid_pixels > 0 else None,
                median_value=round(float(np.median(valid_vals)), 4) if valid_pixels > 0 else None,
                units=units,
                quality_flags=qmeta,
                processing_version=processing_version,
                data_status="official_observation" if valid_pixels > 0 else "unavailable",
                local_file_path=str(fpath),
                extra={
                    "root_dimensions": root_dims,
                    "root_variables": root_vars,
                    "subset_shape": list(arr.shape),
                    "grid_samples": grid_samples,
                },
            )
            return {
                "validation_status": IntegrationStatus.LIVE_VALIDATED.value,
                "level": "L3m",
                "record": record.model_dump(),
            }

        # Case 2: Level-2 Swath NetCDF (geophysical_data + navigation_data groups)
        geo_ds = _open_nc_flexible(fpath, group="geophysical_data")
        nav_ds = _open_nc_flexible(fpath, group="navigation_data")
        try:
            geo_vars = list(geo_ds.data_vars)
            if "chlor_a" not in geo_ds:
                raise KeyError(f"chlor_a not found in geophysical_data ({geo_vars})")

            chl = np.asarray(geo_ds["chlor_a"].values, dtype=np.float64)
            lats = np.asarray(nav_ds["latitude"].values, dtype=np.float64)
            lons = np.asarray(nav_ds["longitude"].values, dtype=np.float64)

            in_box = (
                (lats >= bbox.south)
                & (lats <= bbox.north)
                & (lons >= bbox.west)
                & (lons <= bbox.east)
            )
            total_pixels = int(np.sum(in_box))

            # Apply L2 quality flags if present (bits 0: ATMFAIL, 1: LAND, 3: HIGLINT, 4: HILT, 8: STRAYLIGHT, 9: CLDICE)
            l2_flags_present = "l2_flags" in geo_ds
            flag_mask = np.ones_like(chl, dtype=bool)
            if l2_flags_present:
                flags = np.asarray(geo_ds["l2_flags"].values, dtype=np.int64)
                # Standard OBPG L2 exclusion mask bits: ATMFAIL(1)|LAND(2)|CLDICE(512)
                flag_mask = (flags & (1 | 2 | 512)) == 0

            valid_mask = in_box & flag_mask & np.isfinite(chl) & (chl > 0.0) & (chl <= 100.0)
            valid_vals = chl[valid_mask]
            valid_pixels = int(valid_vals.size)
            missing_pct = (
                round(((total_pixels - valid_pixels) / total_pixels) * 100.0, 2)
                if total_pixels > 0
                else 100.0
            )

            qmeta = QualityMetadata(
                valid_pixels=valid_pixels,
                total_pixels=total_pixels,
                missing_data_pct=missing_pct,
                l2_flags_present=l2_flags_present,
                cloud_masked=valid_pixels == 0 or missing_pct >= 80.0,
                notes=[
                    f"L2 swath subset geo_vars={geo_vars[:6]}",
                    "Applied OBPG l2_flags mask (ATMFAIL | LAND | CLDICE)" if l2_flags_present else "No l2_flags variable found",
                ],
            )
            record = ObservationRecord(
                source=f"NASA Earthdata ({platform} {sensor})",
                product_id=resolved_product,
                granule_id=granule_id or fpath.name,
                observation_timestamp=obs_ts,
                retrieval_timestamp=utc_now_iso(),
                latitude=round((bbox.south + bbox.north) / 2.0, 4),
                longitude=round((bbox.west + bbox.east) / 2.0, 4),
                parameter="chlor_a",
                value=round(float(np.mean(valid_vals)), 4) if valid_pixels > 0 else None,
                min_value=round(float(np.min(valid_vals)), 4) if valid_pixels > 0 else None,
                max_value=round(float(np.max(valid_vals)), 4) if valid_pixels > 0 else None,
                median_value=round(float(np.median(valid_vals)), 4) if valid_pixels > 0 else None,
                units=str(geo_ds["chlor_a"].attrs.get("units") or "mg m^-3"),
                quality_flags=qmeta,
                processing_version=processing_version,
                data_status="official_observation" if valid_pixels > 0 else "unavailable",
                local_file_path=str(fpath),
                extra={
                    "geophysical_variables": geo_vars,
                    "navigation_variables": list(nav_ds.data_vars),
                },
            )
            return {
                "validation_status": IntegrationStatus.LIVE_VALIDATED.value,
                "level": "L2",
                "record": record.model_dump(),
            }
        finally:
            geo_ds.close()
            nav_ds.close()
    finally:
        root_ds.close()


def build_ratnagiri_30d_chlorophyll(
    short_names: Sequence[str] = (
        "VIIRSJ1_L3m_CHL_NRT",
        "MODISA_L3m_CHL_NRT",
        "PACE_OCI_L3M_BGC_NRT",
    ),
    days_back: int = 30,
    max_granules_per_sensor: int = 10,
    bbox: BoundingBox = RATNAGIRI_BBOX,
) -> Dict[str, Any]:
    """
    Search, download, and xarray-extract up to 30 days of daily 9km/0.1deg L3m
    Chlorophyll-a granules over the Ratnagiri coastal region.
    Persists processed output to data/processed/ratnagiri_chlorophyll_30d.json.
    """
    auth_state = check_earthdata_auth(attempt_login=True)
    reused_session: Optional[requests.Session] = None
    if auth_state.get("authenticated"):
        token_val = os.environ.get("EARTHDATA_TOKEN", "").strip()
        if auth_state.get("strategy") == "environment_token" and token_val:
            reused_session = _EarthdataTokenSession(token_val)
        else:
            import earthaccess

            reused_session = earthaccess.get_requests_https_session()

    sensors_checked: List[Dict[str, Any]] = []
    observations: List[Dict[str, Any]] = []
    any_awaiting_creds = False
    any_access_blocked = False
    first_download_error: Optional[str] = None

    for sn in short_names:
        # Use 9km (or 0p1deg for PACE) for fast multi-day NetCDF retrieval over 30 days
        res_filter = ".0p1deg." if "PACE_OCI_L3M" in sn else ".9km."
        cmr = search_cmr_granules(
            short_name=sn,
            bbox=bbox,
            days_back=days_back,
            page_size=min(200, max(60, days_back * 3)),
            resolution_filter=res_filter,
        )
        # Keep daily (L3m.DAY) granules cleanly ordered newest-first
        daily_granules = [
            g
            for g in cmr.get("granules", [])
            if ".L3m.DAY." in str(g.get("granule_id", "")) and g.get("download_url")
        ][:max_granules_per_sensor]

        sensor_summary = {
            "short_name": sn,
            "cmr_status": cmr.get("status"),
            "total_cmr_hits": cmr.get("count", 0),
            "daily_granules_selected": len(daily_granules),
            "latest_granule_id": daily_granules[0]["granule_id"] if daily_granules else None,
            "downloaded_ok": 0,
            "valid_observation_days": 0,
            "download_status": None,
        }

        for g in daily_granules:
            dl = download_granule(
                g["download_url"],
                granule_id=g["granule_id"],
                auth_session=reused_session,
            )
            if dl.get("status") != IntegrationStatus.LIVE_VALIDATED.value or not dl.get("file_path"):
                sensor_summary["download_status"] = dl.get("status")
                if dl.get("status") == IntegrationStatus.AWAITING_CREDENTIALS.value:
                    any_awaiting_creds = True
                    if not first_download_error:
                        first_download_error = dl.get("error")
                    break
                if dl.get("status") == IntegrationStatus.ACCESS_BLOCKED.value:
                    any_access_blocked = True
                    if not first_download_error:
                        first_download_error = dl.get("error")
                    break
                continue
            sensor_summary["download_status"] = IntegrationStatus.LIVE_VALIDATED.value
            sensor_summary["downloaded_ok"] += 1
            try:
                parsed = extract_chlorophyll_xarray(
                    dl["file_path"],
                    bbox=bbox,
                    product_id=sn,
                    granule_id=g["granule_id"],
                )
                rec = parsed["record"]
                observations.append(rec)
                if rec.get("value") is not None:
                    sensor_summary["valid_observation_days"] += 1
            except Exception as exc:
                logger.warning("Failed xarray parsing for %s: %s", g["granule_id"], exc)

        sensors_checked.append(sensor_summary)

    # Sort observations chronologically
    observations.sort(key=lambda r: str(r.get("observation_timestamp", "")))

    # Build daily merged Ratnagiri series (preserving null days honestly when cloud-masked)
    by_day: Dict[str, Dict[str, Any]] = {}
    for rec in observations:
        day_key = str(rec.get("observation_timestamp", ""))[:10]
        if not day_key:
            continue
        existing = by_day.get(day_key)
        # Prefer first valid non-null sensor value for that date, record all sensor values
        if not existing:
            by_day[day_key] = {
                "date": day_key,
                "chlor_a_mg_m3": rec.get("value"),
                "primary_product": rec.get("product_id"),
                "granule_id": rec.get("granule_id"),
                "valid_pixels": rec["quality_flags"]["valid_pixels"],
                "missing_data_pct": rec["quality_flags"]["missing_data_pct"],
                "data_status": rec.get("data_status"),
                "sensors": {
                    rec["product_id"]: {
                        "value": rec.get("value"),
                        "valid_pixels": rec["quality_flags"]["valid_pixels"],
                        "missing_data_pct": rec["quality_flags"]["missing_data_pct"],
                    }
                },
            }
        else:
            existing["sensors"][rec["product_id"]] = {
                "value": rec.get("value"),
                "valid_pixels": rec["quality_flags"]["valid_pixels"],
                "missing_data_pct": rec["quality_flags"]["missing_data_pct"],
            }
            if existing["chlor_a_mg_m3"] is None and rec.get("value") is not None:
                existing["chlor_a_mg_m3"] = rec.get("value")
                existing["primary_product"] = rec.get("product_id")
                existing["granule_id"] = rec.get("granule_id")
                existing["valid_pixels"] = rec["quality_flags"]["valid_pixels"]
                existing["missing_data_pct"] = rec["quality_flags"]["missing_data_pct"]
                existing["data_status"] = rec.get("data_status")

    daily_series = [by_day[k] for k in sorted(by_day.keys())]
    valid_series_vals = [
        d["chlor_a_mg_m3"] for d in daily_series if isinstance(d.get("chlor_a_mg_m3"), (int, float))
    ]

    retrieval_status = (
        IntegrationStatus.LIVE_VALIDATED.value
        if len(observations) > 0
        else IntegrationStatus.ACCESS_BLOCKED.value
        if any_access_blocked
        else IntegrationStatus.AWAITING_CREDENTIALS.value
        if any_awaiting_creds or not auth_state["configured"]
        else IntegrationStatus.FAILED.value
    )

    result = {
        "region": "Ratnagiri Coastal Shelf (Maharashtra)",
        "bbox": bbox.model_dump(),
        "retrieved_at": utc_now_iso(),
        "earthdata_auth": auth_state,
        "cmr_discovery_status": (
            IntegrationStatus.LIVE_VALIDATED.value
            if any(s["total_cmr_hits"] > 0 for s in sensors_checked)
            else IntegrationStatus.FAILED.value
        ),
        "data_retrieval_status": retrieval_status,
        "download_blocker": first_download_error,
        "sensors_summary": sensors_checked,
        "daily_series": daily_series,
        "summary": {
            "days_processed": len(daily_series),
            "days_with_valid_chlor_a": len(valid_series_vals),
            "mean_chlor_a_mg_m3": (
                round(float(np.mean(valid_series_vals)), 4) if valid_series_vals else None
            ),
            "latest_chlor_a_mg_m3": valid_series_vals[-1] if valid_series_vals else None,
        },
        "observations": observations,
    }

    DEFAULT_RATNAGIRI_SERIES_PATH.write_text(json.dumps(result, indent=2), encoding="utf-8")
    return result
