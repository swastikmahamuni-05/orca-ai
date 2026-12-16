# ORCA — Marine Ecosystem Reasoning with Collaborative Agents

**Project:** ORCA (`ISRO SIH26176` Marine AI Decision-Support Platform)  
**Target Domain:** Indian Coastal Fisheries, Departure Safety, Earth Observation Analytics & Maritime Routing  
**Runtime Stack:** Node.js + Express + Vite + React 19 + TypeScript (Port `3000`), backed by a Python Geospatial Ingestion Worker (`.venv` / `backend/orca_ingestion`) and FastAPI Mirror (`backend/app.py`)

---

## 1. Executive Summary

ORCA is an AI-assisted marine decision-support web application designed for Indian coastal fishers, vessel operators, and fisheries analysts. It combines **deterministic maritime safety rules**, **official oceanographic and satellite data feeds** (INCOIS, NASA Earthdata, Open-Meteo, GDACS, IMD), **A\* hazard-avoiding offshore routing**, and **grounded Gemini natural-language synthesis** in 10 Indian languages.

ORCA enforces strict **data-provenance honesty**:
- Distinguishes **official observations**, **official forecasts**, **model-derived estimates** (e.g., M2/S2/K1 astronomical tide estimates), and **unavailable/cloud-masked data** (`null` values are preserved rather than fabricated).
- Deterministic vessel safety verdicts (`SAFE`, `CAUTION`, `UNSAFE`) and `IMBL` sea-border overrides are locked *before* natural-language generation.
- General or un-harbored questions answer directly in plain language without silently defaulting to any port or popping open unrequested graphs or 3D simulations.

---

## 2. Project Scope & Coastal Coverage

### 2.1 Supported Indian Coastal Harbors (13)

| Coastline / Basin | Harbor | State | Shelf Depth (30 km) | Key Target Species |
| :--- | :--- | :--- | :--- | :--- |
| **West Coast (Arabian Sea)** | **Porbandar** (Okha, Dwarka, Kutch) | Gujarat | 52 m | Ribbonfish, Cuttlefish, Silver Pomfret, Tuna |
| **West Coast (Arabian Sea)** | **Veraval** (Somnath, Mangrol, Diu) | Gujarat | 54 m | Indian Squid, Ribbonfish, Threadfin Bream, Croakers |
| **West Coast (Arabian Sea)** | **Mumbai** (Sassoon Dock, Versova, Alibaug) | Maharashtra | 48 m | Bombay Duck, Silver Pomfret, King Seer, Black Pomfret |
| **West Coast (Arabian Sea)** | **Ratnagiri** (Konkan, Mirkarwada, Malvan, Jaigad) | Maharashtra | 52 m | Indian Mackerel (*Bangda*), Oil Sardine (*Tarli*), Silver Pomfret (*Paplet*), King Seer (*Surmai*), Ribbonfish |
| **West Coast (Arabian Sea)** | **Mangalore** (Malpe, Udupi, Karwar, Goa) | Karnataka | 60 m | Oil Sardine, Indian Mackerel, Anchovies, Seer Fish |
| **West Coast (Arabian Sea)** | **Kochi** (Vypeen, Munambam, Alappuzha, Kollam) | Kerala | 58 m | Indian Oil Sardine, Indian Mackerel, Yellowfin Tuna, Penaeid Prawns |
| **Palk Bay** | **Rameswaram** (Pamban, Dhanushkodi) | Tamil Nadu | 18 m | Seer Fish, Blue Swimmer Crab, Silverbellies, Squid |
| **Gulf of Mannar** | **Tuticorin** (Thoothukudi, Kanyakumari) | Tamil Nadu | 38 m | Lesser Sardine, Tuna, Emperor Bream, Squid |
| **East Coast (Bay of Bengal)** | **Chennai** (Kasimedu, Ennore, Puducherry) | Tamil Nadu | 64 m | Lesser Sardines, Mackerel, Ribbonfish, Skipjack Tuna |
| **East Coast (Bay of Bengal)** | **Kakinada** (Yanam, Godavari) | Andhra Pradesh | 50 m | Indian Mackerel, Sardine, Tiger Prawn, Seer Fish |
| **East Coast (Bay of Bengal)** | **Visakhapatnam** (Waltair, Vizag) | Andhra Pradesh | 76 m | Yellowfin Tuna, Indian Mackerel, Croakers, Threadfin Bream |
| **East Coast (Bay of Bengal)** | **Paradip** (Dhamra, Puri, Chilika) | Odisha | 44 m | Hilsa Shad, Pomfret, Penaeid Prawns, Catfish |
| **East Coast (Bay of Bengal)** | **Digha** (Shankarpur, Kakdwip, Sundarbans) | West Bengal | 30 m | Hilsa Shad, Pomfret, Bombay Duck, Bhetki |

### 2.2 Supported Vessel Classes (3)

| Vessel Class | Length × Beam | Cruise Speed | Safe Wave / Caution | Safe Wind / Gust Limit | Max Offshore Range |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Country Craft (8m)** | 8 m × 2.1 m | 6.5 kt | 1.2 m / 0.9 m | 28 km/h / 36 km/h | 15 NM |
| **Motorized Boat (14m)** | 14 m × 3.8 m | 9.0 kt | 1.8 m / 1.35 m | 38 km/h / 48 km/h | 35 NM |
| **Mechanized Trawler (20m)** | 20 m × 5.6 m | 11.2 kt | 2.5 m / 1.9 m | 48 km/h / 60 km/h | 70 NM |

### 2.3 Multilingual & Accessibility Support
- **10 Languages + Auto Script Detection:** English (`en`), Hindi (`hi`), Tamil (`ta`), Malayalam (`ml`), Telugu (`te`), Marathi (`mr`), Gujarati (`gu`), Bengali (`bn`), Odia (`or`), and Kannada (`kn`).
- **Voice I/O:** Browser `SpeechRecognition` voice input and `SpeechSynthesis` localized audio readout.
- **Offline & Analytics Exports:** CSV telemetry export from forecast tables and full **Offline Trip Pack JSON** download (safety brief, 24h forecast, GeoJSON route, IMBL/MPA geofence geometry).

---

## 3. How ORCA Works (End-to-End Pipeline)

ORCA operates through a **4-stage multi-agent orchestration pipeline** (`src/agents/orchestrator.ts`) paired with a **progressive-disclosure React canvas** (`src/components/`):

### Stage 1 — Planner & Language Agent (`src/agents/planner.ts`)
- Detects query script/language (`detectScriptLanguage`).
- Resolves harbor/region aliases (`resolveHarbor`), including regional belts like `konkan` / `kokan` → `ratnagiri`.
- Classifies query intent (`conceptual`, `fishery_info`, `safety_tomorrow`, `pfz_advisory`, `tides_weather`, `cyclone_alerts`, `chl_sst_high`, `safe_route`, `causal_decline`, `hazards_geofence`, `general_operational`).
- Prevents silent fallback to Kochi on general/un-harbored queries (`harborSource === 'default'` routes to text-only guidance).
- Controls visual clutter:
  - `needsArtifact` is `false` for conceptual questions and simple fishery/fact queries unless charts, maps, or 3D views are requested.
  - `autoOpenArtifact` is `true` only when the user explicitly requests charts, forecasts, maps, routes, 30-day anomalies, or 3D simulations.
  - `showRoute` is `true` only for route/navigation/replay intents (`safe_route` / `wantsRoute`).

### Stage 2 — Parallel Domain Tools (`src/tools/`)
Executed in parallel only for harbor-grounded operational queries:
1. **Marine Forecast & Alerts (`marineApi.ts` → `/api/incois/osf`, Open-Meteo, `/api/imd/alerts`):**
   - Queries official INCOIS THREDDS NetCDF grids (`rsmc_coast_ww3`, `CURRENTS_NIO`, `SST_NIO`) and merges with Open-Meteo 5-day hourly marine/weather forecasts.
   - Evaluates active tropical cyclone systems in the North Indian Ocean (`0–28°N, 48–102°E`) via GDACS + IMD RSMC check.
   - Computes harmonic astronomical tide predictions (`M2 + S2 + K1` constituents), explicitly labeled as estimates.
2. **Deterministic Safety Engine (`safetyEngine.ts`):**
   - Evaluates 24-hour wave, wind, gust, thunderstorm/lightning, and cyclone proximity against the active `VesselClass` thresholds.
3. **Earth Observation & Shelf Transect (`eoOcean.ts` → `/api/eo/ocean-analysis`):**
   - Samples 3 offshore shelf points using INCOIS GeoServer WMS `GetFeatureInfo` (SST & Chlorophyll-a, returning `null` when cloud-masked), INCOIS THREDDS, Open-Meteo 30-day historical SST, and `data/processed/ratnagiri_chlorophyll_30d.json` (real xarray-extracted NASA `OB_CLOUD` NetCDF granules).
4. **Geofencing & A\* Pathfinder (`geofence.ts`, `astarRouter.ts`):**
   - Computes Haversine distances to International Maritime Boundary Lines (`IMBL`) and Marine Protected Areas (`MPA`, e.g., Gahirmatha, Gulf of Mannar, Malvan, Sundarbans).
   - Runs an 8-directional A\* pathfinder on a `26 × 26` ocean grid avoiding IMBL 6 km buffers, MPA polygons, and rough-sea cells.

### Stage 3 — Grounding & Safety Critic Agent (`src/agents/critic.ts`)
- Audits tool outputs and locks `finalVerdict = 'UNSAFE'` whenever storm/lightning/wave overrides trigger.
- Flags `imblCriticalFlagged` (≤ 5 km to IMBL) and `cloudFallbackFlagged` (when optical Chlorophyll-a is masked/null) so Gemini cannot invent missing values.

### Stage 4 — Grounded Gemini Synthesizer (`src/agents/synthesizer.ts` → `server.ts`)
- Sends strictly grounded JSON telemetry (or general marine guide context for conceptual queries) to `POST /api/synthesize` using `@google/genai` (`gemini-3.5-flash-lite` via `ai.interactions.create`).
- Enforces plain-language answers without unexplained jargon, fabricated live numbers, or fake PFZ coordinates.

### Interactive Visualization Modules (`src/components/`)
- **SAMUDRA Ocean State Forecast (`SamudraOsfChart.tsx`):** 2×2 interactive dual-axis overview cards (Wave & Swell, Wind & Rain, Currents & Water Temp, Tides Est. & Swell) with animated sparklines, forecast uncertainty shading, boat-limit reference lines, 24h / 72h / 5-day horizons, metric/nautical unit switch, plain-English `?` explainers, and collapsible hourly CSV tables.
- **Interactive Coastal Map (`OceanMapTab.tsx`):** MapLibre GL JS coastal map with 512×512 bilinear-smoothed INCOIS WMS overlays (`Fishing Zones`, `Water Temp`, `Plankton`, `Sea Depth`, `Landing Ports`), NASA 1 km MUR SST (`gibs_sst`), NASA VIIRS Chlorophyll-a (`gibs_chl`), basemap label preservation, IMBL/MPA overlays, and on-demand A\* route playback (`Replay`, `3D Tilt`).
- **30-Day Water Temp Trend (`CausalAnomalyChart.tsx`):** 30-day historical SST vs seasonal baseline and NASA ocean-color observation alignment.
- **Route Exposure Profile (`RouteExposureChart.tsx`):** Leg-by-leg wave/wind exposure and IMBL clearance across waypoints.
- **On-Demand 3D WebGL Views (`SeaState3DTab.tsx`, `WaterColumn3DTab.tsx`):** Three.js vessel pitch/roll motion simulator synced to 24h wave forecasts and 3D continental shelf water-column cross-section.

---

## 4. Official Marine & Satellite Data Integration Status

| Integration / Source | Status | What Is Active | Blockers / Notes |
| :--- | :--- | :--- | :--- |
| **NASA Earthdata (`OB_CLOUD`)** | **LIVE VALIDATED** | `EARTHDATA_TOKEN` auth, CMR search (`MODISA_L3m_CHL_NRT`, `VIIRSJ1_L3m_CHL_NRT`, `PACE_OCI_L3M_BGC_NRT`), granule download, `xarray` L3m & L2 NetCDF extraction (`ratnagiri_chlorophyll_30d.json`) | Missing/cloudy days honestly preserved as `null` |
| **INCOIS THREDDS OSF** | **LIVE** | 5-day WaveWatch-III (`HS`, `PHS00`, `PTP00`, `T01`, `MWD`, `UWND`, `VWND`), `CURRENTS_NIO`, `SST_NIO` via NCSS CSV | Auto-probes 20 km & 38 km offshore shelf cells |
| **INCOIS GeoServer WMS** | **LIVE** | Public WMS tiles (`pfzlines`, `sst`, `chl`, `bathymetry`, `LandingCenters`) at 512×512 with bilinear smoothing + 30-min tile cache | WFS vector PFZ endpoints return HTTP `403 Forbidden`; partner API optional |
| **Open-Meteo Marine & Weather** | **LIVE** | 5-day hourly marine/weather forecast + 30-day historical SST archive | No credentials required |
| **GDACS + IMD RSMC** | **LIVE (Public) / Awaiting Partner Key** | Live GDACS North Indian Ocean Tropical Cyclone feed + IMD RSMC Delhi portal check | Structured IMD JSON API (`IMD_API_KEY`) optional; non-blocking |
| **ISRO MOSDAC (`mdapi.py`)** | **IMPLEMENTED — AWAITING CREDENTIALS** | Vendored `mdapi.py`, live OpenSearch catalog (`E06OCM_L3_LAC_CQ`, `E06OCM_L4_AC`), HDF5/NetCDF-4 `xarray`/`h5netcdf` parser | `E06OCM_L2C_AD` returns HTTP 500 on MOSDAC APIOS; `MOSDAC_USERNAME`/`MOSDAC_PASSWORD` optional |
| **Tide Predictions** | **MODEL ESTIMATE** | Astronomical `M2 + S2 + K1` harmonic tide estimate for all 13 harbors | Official INCOIS tide gauge WMS lacks real-time water-level series; explicitly labeled as estimate |

---

## 5. Architecture, Directory Structure & API Endpoints

### 5.1 Repository Layout
```text
├── server.ts                         # Express + Vite middleware server (port 3000) & /api/synthesize
├── server/
│   ├── eoProxy.ts                    # INCOIS THREDDS/WMS, NASA GIBS WMS, Open-Meteo, GDACS/IMD proxies
│   └── satelliteRouter.ts            # Express -> Python CLI bridge (/api/satellite/*, /api/ocean/*, /api/marine/*)
├── backend/
│   ├── app.py                        # FastAPI standalone mirror of ingestion endpoints
│   ├── orca_ingestion/               # Python package: catalog, nasa_earthdata, mosdac_worker, incois_adapter, imd_adapter, cli
│   └── tests/test_ingestion.py       # Pytest verification suite
├── src/
│   ├── App.tsx                       # Main SPA workspace & responsive slide-over Artifact Canvas
│   ├── agents/                       # planner.ts, orchestrator.ts, critic.ts, synthesizer.ts
│   ├── tools/                        # marineApi.ts, safetyEngine.ts, eoOcean.ts, geofence.ts, astarRouter.ts
│   ├── data/                         # harbors.ts, vessels.ts, maritimeZones.ts, languages.ts, uiStrings.ts, types.ts
│   └── components/
│       ├── chat/                     # TopBar, WelcomeScreen, Composer, MessageList, BrandArt
│       ├── artifacts/                # ArtifactCanvas, OceanMapTab, SeaState3DTab, WaterColumn3DTab
│       └── charts/                   # SamudraOsfChart, CausalAnomalyChart, RouteExposureChart, OceanChartPrimitives
├── data/
│   ├── granules/                     # Downloaded satellite granules (gitignored/local)
│   ├── jobs/                         # Background download job state JSONs
│   └── processed/ratnagiri_chlorophyll_30d.json  # Extracted 30d NASA Chl-a observations
└── docs/
    ├── MARINE_INGESTION.md           # Ingestion & credential guide
    └── ORCA_PROJECT_OVERVIEW.md      # Complete project documentation (this file)
```

### 5.2 Backend API Endpoints (Port `3000`)

| Method & Path | Purpose |
| :--- | :--- |
| `GET /api/health` | Health check (`orca-marine-agents`) |
| `POST /api/synthesize` | Server-side Gemini (`gemini-3.5-flash-lite`) grounded marine brief synthesis |
| `GET /api/incois/osf` | Live INCOIS THREDDS 3-hourly NetCDF forecast slice (`WW3`, `CURRENTS`, `SST`) |
| `GET /api/eo/ocean-analysis` | Multi-source EO shelf transect, 30-day SST anomaly & NASA Chl-a JSON fusion |
| `GET /api/eo/wms` | Cached, deduplicated 512×512 WMS tile proxy (INCOIS bilinear/AA + NASA GIBS) |
| `GET /api/imd/alerts` | Strict active North Indian Ocean GDACS cyclone filter + IMD RSMC check |
| `GET /api/satellite/catalog` | Full dataset catalog (NASA `OB_CLOUD` + MOSDAC `EOS-06`) |
| `GET /api/satellite/status` | Live integration audit across NASA, MOSDAC, INCOIS, IMD |
| `POST /api/satellite/search` | Temporal + bbox granule search (NASA CMR / MOSDAC OpenSearch) |
| `POST /api/satellite/download` | Enqueues async background satellite download job (`202 Accepted`) |
| `GET /api/satellite/jobs/:job_id` | Poll background download job progress & errors |
| `GET /api/satellite/products` | List downloaded granules & processed outputs |
| `GET /api/ocean/chlorophyll` | 30-day NASA Earthdata Chlorophyll-a extraction via `xarray` |
| `GET /api/marine/warnings` | Modular IMD/GDACS marine bulletin & warning adapter |
| `GET /api/marine/tides` | Tide gauge status + explicitly labeled M2/S2/K1 harmonic estimates |

---

## 6. Verified Tests & Validation Results

All checks below were executed directly against the current repository state on **2026-12-16**:

### 6.1 Python Marine Ingestion Suite (`pytest`)
Command:
```bash
PYTHONPATH=backend .venv/bin/pytest -v backend/tests/test_ingestion.py
```
Result: **7 / 7 PASSED** (`5.22s`):
1. `test_path_traversal_blocked` — Confirms `safe_resolve_under` rejects `../../etc/passwd` traversal and pins paths inside `data/granules/`.
2. `test_catalog_contains_verified_collections` — Verifies `MODISA_L3m_CHL_NRT`, `VIIRSJ1_L3m_CHL_NRT`, `PACE_OCI_L3M_BGC_NRT`, `E06OCM_L2C_AD`, and `E06OCM_L3_LAC_CQ`.
3. `test_nasa_xarray_l3m_and_l2_sample_extraction` — Validates `xarray` extraction, `_FillValue` masking, `l2_flags` cloud-bit (`CLDICE`) exclusion, valid-pixel counting, and `official_observation` provenance on L3m & L2 NetCDF-4 files.
4. `test_mosdac_sample_h5_processing_and_missing_credentials` — Verifies `AWAITING_CREDENTIALS` non-blocking behavior, secret redaction (`<REDACTED_ENV:MOSDAC_PASSWORD>`), vendored `mdapi.py` presence, and `h5netcdf` EOS-06 HDF5 parsing.
5. `test_incois_and_imd_honest_labeling_and_adapters` — Verifies blocked INCOIS WFS/tide gauge adapters return `ACCESS_BLOCKED` / `unavailable`, astronomical tide predictions enforce `data_status: "model_estimate"` and `is_official_gauge_observation: false`, and IMD adapter returns `AWAITING_CREDENTIALS`.
6. `test_live_nasa_cmr_and_mosdac_opensearch` — Live network check verifying NASA CMR returns HTTP `200` with Ratnagiri granules and MOSDAC OpenSearch returns HTTP `200` for `E06OCM_L3_LAC_CQ`.
7. `test_earthdata_token_session_and_optional_env_nonblocking` — Verifies `_EarthdataTokenSession` sends Bearer token only to NASA hosts, strips `Authorization` on S3/CloudFront redirects, and runs without MOSDAC/INCOIS/IMD keys.

### 6.2 Live NASA Earthdata Ratnagiri Pipeline (`data/processed/ratnagiri_chlorophyll_30d.json`)
- **Earthdata Auth:** `LIVE_VALIDATED` (`EARTHDATA_TOKEN`, HTTP `206` verified against `urs.earthdata.nasa.gov` & `OB_CLOUD`).
- **30-Day Ratnagiri Extraction (`bbox: 72.3–73.5°E, 16.3–17.5°N`):**
  - `VIIRSJ1_L3m_CHL_NRT`: 30 CMR hits, 10 daily granules downloaded, 5 valid cloud-free observation days.
  - `MODISA_L3m_CHL_NRT`: 30 CMR hits, 10 daily granules downloaded, 1 valid cloud-free observation day.
  - `PACE_OCI_L3M_BGC_NRT`: 29 CMR hits, 10 daily granules downloaded, 4 valid cloud-free observation days.

### 6.3 Frontend Build, TypeScript Lint & Live Server Checks
- **TypeScript Lint (`npm run lint` / `tsc --noEmit`):** **PASSED** (0 errors).
- **Production Bundle (`vite build` / `compile_applet`):** **PASSED** (0 errors).
- **Server Health & Synthesis (`http://localhost:3000`):**
  - `GET /` → HTTP `200`
  - `GET /api/health` → `{"ok":true,"service":"orca-marine-agents"}`
  - `POST /api/synthesize` → Validated grounded synthesis output.
- **WMS Tile Quality & Caching Benchmark (`/api/eo/wms`):**
  - `INCOIS SST 512×512 (bilinear, cold)` → HTTP `200`, `47,054 bytes` in `953 ms`
  - `INCOIS SST 512×512 (server cache hit)` → HTTP `200`, `47,054 bytes` in `8 ms`
  - `NASA GIBS MUR 1km SST 512×512` → HTTP `200`, `8,139 bytes` in `591 ms`
- **Planner Routing & Declutter Verification (`runPlannerAgent`):**
  - `"hello"` / `"is it safe to fish tomorrow?"` (no harbor/session) → `isConceptual: true`, `needsArtifact: false`, `autoOpenArtifact: false` (no silent Kochi fallback).
  - `"tell me about fish at kokan"` → `harbor: "ratnagiri"`, `intent: "fishery_info"`, `needsArtifact: false`, `autoOpenArtifact: false`.
  - `"show Mumbai water temperature on map"` → `intent: "chl_sst_high"`, `preferredTab: "map"`, `defaultWmsOverlay: "incois_sst"`, `showRoute: false`.
  - `"plot safest A* route near Mumbai"` → `intent: "safe_route"`, `preferredTab: "map"`, `showRoute: true`.

---

## 7. Quick Start & Environment Variables

1. **Install dependencies:**
   ```bash
   npm install
   python3 -m venv .venv
   .venv/bin/pip install earthaccess xarray netCDF4 h5netcdf numpy requests fastapi pydantic pytest
   ```
2. **Configure backend-only secrets** (in `.env` or AI Studio Secrets; never prefix with `VITE_`):
   - Required for AI synthesis: `GEMINI_API_KEY`
   - Active NASA downloads: `EARTHDATA_TOKEN`
   - Optional partner credentials (non-blocking if omitted): `MOSDAC_USERNAME`, `MOSDAC_PASSWORD`, `INCOIS_API_KEY`, `IMD_API_KEY`
3. **Run development server on port `3000`:**
   ```bash
   npm run dev
   ```
4. **Build for production:**
   ```bash
   npm run build
   npm start
   ```
