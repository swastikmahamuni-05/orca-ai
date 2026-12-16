"""
INCOIS Adapters:
  1. Preserves existing INCOIS PFZ WMS & THREDDS OSF status (WW3, Currents, SST)
  2. Inspects PFZ WFS (403 Forbidden) & PFZ Text Advisory portals without fabricating coordinates
  3. Provides modular AuthorizedIncoisPfzConnector & AuthorizedIncoisTideGaugeConnector
  4. Preserves M2/S2/K1 astronomical harmonic tide predictions explicitly labeled `model_estimate`
"""

from __future__ import annotations

import math
import os
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

import requests

from . import IntegrationStatus, utc_now_iso


def probe_incois_services(timeout_s: float = 5.0) -> Dict[str, Any]:
    """Inspect live availability of INCOIS WMS, WFS, TextData portal, and TideGauges WMS."""
    checks: Dict[str, Any] = {}
    targets = {
        "pfz_wms_capabilities": "https://incois.gov.in/geoserver/wms?service=WMS&request=GetCapabilities",
        "pfz_wfs_capabilities": "https://incois.gov.in/geoserver/wfs?service=WFS&version=1.1.0&request=GetCapabilities",
        "pfz_text_portal": "https://incois.gov.in/MarineFisheries/TextData",
        "tide_gauges_wms_gfi": (
            "https://incois.gov.in/geoserver/TideGauges/wms?SERVICE=WMS&VERSION=1.1.1"
            "&REQUEST=GetFeatureInfo&LAYERS=TideGauges&QUERY_LAYERS=TideGauges"
            "&INFO_FORMAT=application/json&SRS=EPSG:4326&WIDTH=256&HEIGHT=256"
            "&X=128&Y=128&BBOX=72.5,16.5,73.5,19.5&FEATURE_COUNT=10"
        ),
    }

    for name, url in targets.items():
        try:
            r = requests.get(url, timeout=timeout_s, headers={"User-Agent": "ORCA-Marine/1.0"})
            entry: Dict[str, Any] = {
                "http_status": r.status_code,
                "content_type": r.headers.get("content-type"),
            }
            if name == "tide_gauges_wms_gfi" and r.status_code == 200:
                try:
                    j = r.json()
                    entry["features_returned"] = len(j.get("features", []))
                except Exception:
                    entry["features_returned"] = 0
            checks[name] = entry
        except requests.RequestException as exc:
            checks[name] = {"http_status": None, "error": str(exc)}

    return checks


def compute_astronomical_tide_estimates(
    harbor_name: str = "Ratnagiri (Mirkarwada)",
    latitude: float = 16.9944,
    longitude: float = 73.2756,
    tidal_amplitude_m: float = 1.42,
    hours: int = 48,
) -> Dict[str, Any]:
    """
    Generate M2 / S2 / K1 harmonic astronomical tide predictions.
    Explicitly labeled `data_status = "model_estimate"` and NEVER presented as official tide gauge observations.
    """
    ist = timezone(timedelta(hours=5, minutes=30))
    now_ist = datetime.now(ist).replace(minute=0, second=0, microsecond=0)

    M2_PERIOD_H = 12.4206
    S2_PERIOD_H = 12.0
    K1_PERIOD_H = 23.9345

    series: List[Dict[str, Any]] = []
    for h in range(hours):
        dt = now_ist + timedelta(hours=h)
        t = dt.timestamp() / 3600.0
        phase_shift = longitude * 0.038
        m2 = tidal_amplitude_m * 0.62 * math.sin((2 * math.pi * t) / M2_PERIOD_H + phase_shift)
        s2 = tidal_amplitude_m * 0.24 * math.sin((2 * math.pi * t) / S2_PERIOD_H + phase_shift * 0.8)
        k1 = tidal_amplitude_m * 0.14 * math.cos((2 * math.pi * t) / K1_PERIOD_H + phase_shift * 0.5)
        height_m = round(max(0.15, tidal_amplitude_m * 1.05 + m2 + s2 + k1), 2)
        series.append(
            {
                "timestamp": dt.isoformat(),
                "hour_label": dt.strftime("%d %b %H:%M IST"),
                "tide_height_m": height_m,
                "units": "m",
                "data_status": "model_estimate",
            }
        )

    return {
        "station_name": harbor_name,
        "latitude": latitude,
        "longitude": longitude,
        "source": "ORCA Harmonic Astronomical Model (M2/S2/K1 Constituents)",
        "product_id": "M2_S2_K1_HARMONIC_ESTIMATE",
        "observation_timestamp": series[0]["timestamp"],
        "retrieval_timestamp": utc_now_iso(),
        "units": "m",
        "processing_version": "harmonic-v1",
        "data_status": "model_estimate",
        "is_official_gauge_observation": False,
        "disclaimer": (
            "Astronomical harmonic prediction (M2/S2/K1 estimate) ONLY — NOT an official "
            "INCOIS or Survey of India real-time tide gauge observation."
        ),
        "series": series,
    }


def fetch_authorized_pfz_vectors(harbor_id: str = "ratnagiri") -> Dict[str, Any]:
    """
    Modular connector for authorized INCOIS PFZ vector/text advisory endpoints.
    Returns ACCESS_BLOCKED / AWAITING_CREDENTIALS when partner endpoint/key is absent.
    """
    endpoint = os.environ.get("INCOIS_PFZ_ENDPOINT", "").strip()
    api_key = os.environ.get("INCOIS_API_KEY", "").strip()
    if not endpoint or not api_key:
        return {
            "source": "INCOIS PFZ Vector / Text Advisory",
            "harbor_id": harbor_id,
            "status": IntegrationStatus.ACCESS_BLOCKED.value,
            "data_status": "unavailable",
            "wms_visual_layer_preserved": True,
            "wms_layer": "PFZ_Automation:pfzlines",
            "reason": (
                "Public INCOIS GeoServer WFS returns HTTP 403 Forbidden and MarineFisheries/TextData "
                "serves static portal HTML without structured Maharashtra/Ratnagiri advisory JSON. "
                "Configure INCOIS_PFZ_ENDPOINT and INCOIS_API_KEY for authorized vector access."
            ),
            "advisories": [],
        }

    try:
        resp = requests.get(
            endpoint,
            params={"harbor": harbor_id},
            headers={"Authorization": f"Bearer {api_key}", "User-Agent": "ORCA-Marine/1.0"},
            timeout=10.0,
        )
        if resp.status_code in (401, 403):
            return {
                "source": "INCOIS PFZ Vector / Text Advisory",
                "status": IntegrationStatus.ACCESS_BLOCKED.value,
                "http_status": resp.status_code,
                "data_status": "unavailable",
                "advisories": [],
            }
        resp.raise_for_status()
        return {
            "source": "INCOIS PFZ Authorized API",
            "status": IntegrationStatus.LIVE_VALIDATED.value,
            "http_status": resp.status_code,
            "data_status": "official_observation",
            "retrieval_timestamp": utc_now_iso(),
            "payload": resp.json(),
        }
    except Exception as exc:
        return {
            "source": "INCOIS PFZ Authorized API",
            "status": IntegrationStatus.FAILED.value,
            "data_status": "unavailable",
            "error": str(exc),
            "advisories": [],
        }


def fetch_official_tide_gauges(
    harbor_name: str = "Ratnagiri",
    latitude: float = 16.9944,
    longitude: float = 73.2756,
    tidal_amplitude_m: float = 1.42,
) -> Dict[str, Any]:
    """
    Combine authorized official tide gauge connector (when configured) with explicit
    M2/S2/K1 harmonic estimates labeled as `model_estimate`.
    """
    endpoint = os.environ.get("INCOIS_TIDE_ENDPOINT", "").strip()
    api_key = os.environ.get("INCOIS_API_KEY", "").strip()

    official_gauge_status: Dict[str, Any]
    if not endpoint or not api_key:
        official_gauge_status = {
            "status": IntegrationStatus.ACCESS_BLOCKED.value,
            "data_status": "unavailable",
            "reason": (
                "INCOIS TideGauges WMS GetFeatureInfo returns station location metadata only "
                "(e.g. Shrivardhan at 18.05°N, 73.00°E) without real-time water-level time-series, "
                "and no open JSON station telemetry endpoint is exposed. Set INCOIS_TIDE_ENDPOINT & "
                "INCOIS_API_KEY when authorized gauge telemetry becomes available."
            ),
            "observations": [],
        }
    else:
        try:
            r = requests.get(
                endpoint,
                params={"lat": latitude, "lon": longitude, "station": harbor_name},
                headers={"Authorization": f"Bearer {api_key}", "User-Agent": "ORCA-Marine/1.0"},
                timeout=10.0,
            )
            if r.status_code in (401, 403):
                official_gauge_status = {
                    "status": IntegrationStatus.ACCESS_BLOCKED.value,
                    "http_status": r.status_code,
                    "data_status": "unavailable",
                    "observations": [],
                }
            else:
                r.raise_for_status()
                official_gauge_status = {
                    "status": IntegrationStatus.LIVE_VALIDATED.value,
                    "http_status": r.status_code,
                    "data_status": "official_observation",
                    "retrieval_timestamp": utc_now_iso(),
                    "observations": r.json(),
                }
        except Exception as exc:
            official_gauge_status = {
                "status": IntegrationStatus.FAILED.value,
                "data_status": "unavailable",
                "error": str(exc),
                "observations": [],
            }

    harmonic = compute_astronomical_tide_estimates(
        harbor_name=harbor_name,
        latitude=latitude,
        longitude=longitude,
        tidal_amplitude_m=tidal_amplitude_m,
    )

    return {
        "official_tide_gauge": official_gauge_status,
        "astronomical_prediction": harmonic,
    }
