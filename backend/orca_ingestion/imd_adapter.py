"""
IMD Marine Bulletins Adapter + Retained GDACS Active Tropical Cyclone Source.

Covers modular adapter interfaces for:
  - Fishermen Warning
  - Coastal Bulletin
  - Sea Area Bulletin
  - Port Warning
  - Cyclone Warnings

Never invents undocumented IMD API endpoints or synthetic warnings.
"""

from __future__ import annotations

import math
import os
import re
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

import requests

from . import IntegrationStatus, utc_now_iso

GDACS_TC_URL = (
    "https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH"
    "?eventlist=TC&alertlevel=Green;Orange;Red"
)
IMD_RSMC_URL = "https://rsmcnewdelhi.imd.gov.in/"
IMD_CYCLONE_PAGE_URL = "https://mausam.imd.gov.in/responsive/cycloneinformation.php"

IMD_WARNING_CATEGORIES = [
    "fishermen_warning",
    "coastal_bulletin",
    "sea_area_bulletin",
    "port_warning",
    "cyclone_warning",
]


def _haversine_km(lon1: float, lat1: float, lon2: float, lat2: float) -> float:
    r = 6371.0
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = (
        math.sin(dlat / 2) ** 2
        + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(dlon / 2) ** 2
    )
    return 2.0 * r * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))


def fetch_gdacs_active_cyclones(
    lat: float = 16.9944,
    lon: float = 73.2756,
    timeout_s: float = 7.0,
) -> Dict[str, Any]:
    """Query GDACS strictly filtering for active, non-expired North Indian Ocean tropical cyclones."""
    try:
        resp = requests.get(
            GDACS_TC_URL,
            timeout=timeout_s,
            headers={"User-Agent": "ORCA-Marine/1.0"},
        )
        if resp.status_code != 200:
            return {
                "source": "GDACS Active TC Feed",
                "status": IntegrationStatus.FAILED.value,
                "http_status": resp.status_code,
                "data_status": "unavailable",
                "cyclones": [],
            }

        data = resp.json()
        now_ts = datetime.now(timezone.utc).timestamp()
        cyclones: List[Dict[str, Any]] = []

        for f in data.get("features", []):
            props = f.get("properties") or {}
            is_cur = str(props.get("iscurrent", "")).lower() == "true" or props.get("iscurrent") is True
            todate = props.get("todate")
            not_expired = True
            if todate:
                try:
                    dt = datetime.fromisoformat(str(todate).replace("Z", "+00:00"))
                    not_expired = dt.timestamp() >= (now_ts - 86400)
                except Exception:
                    pass
            if not is_cur or not not_expired:
                continue

            coords = (f.get("geometry") or {}).get("coordinates") or []
            if len(coords) < 2:
                continue
            clon, clat = float(coords[0]), float(coords[1])
            if 0.0 <= clat <= 28.0 and 48.0 <= clon <= 102.0:
                cyclones.append(
                    {
                        "source": "GDACS",
                        "product_id": "GDACS_TC_ACTIVE",
                        "id": str(props.get("eventid") or f"{clon}_{clat}"),
                        "name": str(props.get("name") or "North Indian Ocean System"),
                        "alert_level": str(props.get("alertlevel") or "Green"),
                        "latitude": clat,
                        "longitude": clon,
                        "distance_km": round(_haversine_km(lon, lat, clon, clat), 1),
                        "observation_timestamp": props.get("fromdate") or utc_now_iso(),
                        "retrieval_timestamp": utc_now_iso(),
                        "data_status": "official_observation",
                        "description": str(props.get("description") or ""),
                    }
                )

        cyclones.sort(key=lambda c: c["distance_km"])
        return {
            "source": "GDACS Active Tropical Cyclone Feed (NIO 0-28N, 48-102E)",
            "status": IntegrationStatus.LIVE_VALIDATED.value,
            "http_status": 200,
            "retrieval_timestamp": utc_now_iso(),
            "data_status": "official_observation",
            "cyclones": cyclones,
        }
    except Exception as exc:
        return {
            "source": "GDACS Active TC Feed",
            "status": IntegrationStatus.FAILED.value,
            "data_status": "unavailable",
            "cyclones": [],
            "error": str(exc),
        }


def fetch_imd_marine_bulletins(
    state: str = "Maharashtra",
    district: str = "Ratnagiri",
    lat: float = 16.9944,
    lon: float = 73.2756,
) -> Dict[str, Any]:
    """
    Check authorized IMD marine API adapter (when IMD_MARINE_API_BASE + IMD_API_KEY configured)
    alongside verified public RSMC HTML reachability and live GDACS active cyclone feed.
    """
    gdacs = fetch_gdacs_active_cyclones(lat=lat, lon=lon)

    rsmc_status: Dict[str, Any] = {}
    try:
        r = requests.get(IMD_RSMC_URL, timeout=6.0, headers={"User-Agent": "ORCA-Marine/1.0"})
        title_m = re.search(r"<title>([^<]+)</title>", r.text, re.I)
        rsmc_status = {
            "url": IMD_RSMC_URL,
            "http_status": r.status_code,
            "title": title_m.group(1).strip() if title_m else "IMD RSMC New Delhi",
            "format": "HTML portal (no structured JSON/CAP feed)",
        }
    except Exception as exc:
        rsmc_status = {"url": IMD_RSMC_URL, "http_status": None, "error": str(exc)}

    imd_base = os.environ.get("IMD_MARINE_API_BASE", "").strip()
    imd_key = os.environ.get("IMD_API_KEY", "").strip()

    if not imd_base or not imd_key:
        imd_structured = {
            "status": IntegrationStatus.AWAITING_CREDENTIALS.value,
            "data_status": "unavailable",
            "categories_prepared": IMD_WARNING_CATEGORIES,
            "region": f"{district}, {state}",
            "reason": (
                "IMD public web portals serve HTML/PDF bulletins without open structured JSON APIs for "
                "Fishermen Warning, Coastal Bulletin, Sea Area Bulletin, or Port Warning. "
                "Configure IMD_MARINE_API_BASE and IMD_API_KEY when authorized IMD API credentials are issued."
            ),
            "warnings": [],
        }
    else:
        category_results: Dict[str, Any] = {}
        for cat in IMD_WARNING_CATEGORIES:
            try:
                url = f"{imd_base.rstrip('/')}/{cat}"
                res = requests.get(
                    url,
                    params={"state": state, "district": district},
                    headers={"Authorization": f"Bearer {imd_key}", "User-Agent": "ORCA-Marine/1.0"},
                    timeout=8.0,
                )
                if res.status_code in (401, 403):
                    category_results[cat] = {
                        "status": IntegrationStatus.ACCESS_BLOCKED.value,
                        "http_status": res.status_code,
                    }
                elif res.ok:
                    category_results[cat] = {
                        "status": IntegrationStatus.LIVE_VALIDATED.value,
                        "http_status": res.status_code,
                        "payload": res.json(),
                    }
                else:
                    category_results[cat] = {
                        "status": IntegrationStatus.FAILED.value,
                        "http_status": res.status_code,
                    }
            except Exception as exc:
                category_results[cat] = {
                    "status": IntegrationStatus.FAILED.value,
                    "error": str(exc),
                }
        imd_structured = {
            "status": IntegrationStatus.IMPLEMENTED.value,
            "categories": category_results,
            "retrieval_timestamp": utc_now_iso(),
        }

    return {
        "region": {"state": state, "district": district, "latitude": lat, "longitude": lon},
        "retrieval_timestamp": utc_now_iso(),
        "imd_structured_adapter": imd_structured,
        "imd_rsmc_portal_probe": rsmc_status,
        "gdacs_active_cyclones": gdacs,
    }
