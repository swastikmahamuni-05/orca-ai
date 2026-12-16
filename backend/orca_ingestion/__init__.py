"""
ORCA Official Marine Data Ingestion Package.

Strictly enforces provenance, quality flags, path confinement, and explicit
distinction between:
  1. official_observation
  2. official_forecast
  3. model_estimate
  4. unavailable
"""

from __future__ import annotations

from datetime import datetime, timezone
from enum import Enum
from pathlib import Path
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field


PROJECT_ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = PROJECT_ROOT / "data"
GRANULES_DIR = DATA_DIR / "granules"
NASA_GRANULES_DIR = GRANULES_DIR / "nasa"
MOSDAC_GRANULES_DIR = GRANULES_DIR / "mosdac"
PROCESSED_DIR = DATA_DIR / "processed"
JOBS_DIR = DATA_DIR / "jobs"

for _d in (NASA_GRANULES_DIR, MOSDAC_GRANULES_DIR, PROCESSED_DIR, JOBS_DIR):
    _d.mkdir(parents=True, exist_ok=True)


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def safe_resolve_under(base_dir: Path, relative_or_name: str) -> Path:
    """Confine resolved filesystem paths strictly within base_dir."""
    base_resolved = base_dir.resolve()
    candidate = (base_resolved / relative_or_name).resolve()
    if candidate != base_resolved and not str(candidate).startswith(str(base_resolved) + "/"):
        raise ValueError(f"Path traversal blocked outside {base_resolved}")
    return candidate


class IntegrationStatus(str, Enum):
    IMPLEMENTED = "IMPLEMENTED"
    AWAITING_CREDENTIALS = "AWAITING_CREDENTIALS"
    ACCESS_BLOCKED = "ACCESS_BLOCKED"
    TESTED_WITH_SAMPLE_DATA = "TESTED_WITH_SAMPLE_DATA"
    LIVE_VALIDATED = "LIVE_VALIDATED"
    FAILED = "FAILED"


DataCategory = Literal[
    "official_observation",
    "official_forecast",
    "model_estimate",
    "unavailable",
]


class BoundingBox(BaseModel):
    west: float
    south: float
    east: float
    north: float

    def as_tuple(self) -> tuple[float, float, float, float]:
        return (self.west, self.south, self.east, self.north)

    def as_mosdac_str(self) -> str:
        return f"{self.west},{self.south},{self.east},{self.north}"


# Ratnagiri (Mirkarwada Harbor & Konkan inner/outer shelf)
RATNAGIRI_BBOX = BoundingBox(west=72.3, south=16.3, east=73.5, north=17.5)
MAHARASHTRA_BBOX = BoundingBox(west=71.5, south=15.6, east=73.8, north=20.2)


class QualityMetadata(BaseModel):
    valid_pixels: int = 0
    total_pixels: int = 0
    missing_data_pct: Optional[float] = None
    fill_value: Optional[float] = None
    valid_min: Optional[float] = None
    valid_max: Optional[float] = None
    l2_flags_present: bool = False
    cloud_masked: bool = False
    notes: List[str] = Field(default_factory=list)


class ObservationRecord(BaseModel):
    source: str
    product_id: str
    granule_id: Optional[str] = None
    observation_timestamp: str
    retrieval_timestamp: str
    latitude: float
    longitude: float
    parameter: str
    value: Optional[float] = None
    min_value: Optional[float] = None
    max_value: Optional[float] = None
    median_value: Optional[float] = None
    units: str
    quality_flags: QualityMetadata
    processing_version: str
    data_status: DataCategory
    local_file_path: Optional[str] = None
    extra: Dict[str, Any] = Field(default_factory=dict)
