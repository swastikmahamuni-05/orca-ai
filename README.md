# ORCA — Marine Ecosystem Reasoning with Collaborative Agents

ORCA is a multi-agent marine decision-support platform for Indian coastal fisheries and oceanographic intelligence across **13 Indian harbors** (Arabian Sea, Palk Bay / Gulf of Mannar, and Bay of Bengal) and **3 vessel classes** (8m Country Craft, 14m Motorized, 20m Trawler).

## Core Architecture

1. **Planner Agent** (`src/agents/planner.ts`) — Resolves harbor, vessel class, language (11 Indian languages), and query intent without silent harbor fallbacks or unsolicited chart clutter.
2. **Parallel Ocean & Geospatial Tools** (`src/tools/`, `server/eoProxy.ts`, `server/satelliteRouter.ts`) — Combines Open-Meteo Marine & ERA5 forecasts/archives, NASA Earthdata Ocean Color (`OB_CLOUD` VIIRS / MODIS / PACE via CMR & NetCDF-4), INCOIS GeoServer WMS / THREDDS proxies, GDACS tropical cyclone alerts, deterministic IMBL/MPA geofencing, and hazard-aware A\* routing.
3. **Deterministic Safety Critic** (`src/tools/safetyEngine.ts`, `src/agents/critic.ts`) — Enforces vessel wave/wind/gust envelopes, thunderstorm/cyclone overrides, IMBL/MPA exclusion locks, and unreachable-route fallback locking (`isFallbackRoute` / `routeBlockedByHazard` -> forced `UNSAFE`).
4. **Guarded Gemini Synthesizer** (`server/synthesisHandler.ts`, `src/agents/synthesisGuard.ts`) — Generates concise, plain-language localized briefings verified post-generation against `LOCKED_VERDICT` invariance and strict numeric/telemetry provenance rules, with deterministic fallback on timeout or missing credentials.
5. **ORCA LAB Observatory** (`src/components/lab/OrcaLabView.tsx`, `server/labRouter.ts`) — Inspects live evaluation metrics, historical Ratnagiri backtests, interactive scenario simulations, and experimental ML benchmarks.

## Running Locally

**Prerequisites:** Node.js 20+ (and Python 3.10+ for ingestion/ML scripts).

```bash
npm install
cp .env.example .env   # Set GEMINI_API_KEY (and optional EARTHDATA_TOKEN / MOSDAC_* / INCOIS_* / IMD_*)
npm run dev            # Starts Express + Vite on http://localhost:3000
```

## Verification & CI Regression

```bash
npm run lint                                       # TypeScript strict check
npm run build                                      # Production Vite bundle
npm run test:ci                                    # Runs lint + A* closure + Synthesis Guard + evaluation suite
```

## Documentation & Audit Reports

- Full System Scope & API Reference: [`docs/ORCA_PROJECT_OVERVIEW.md`](docs/ORCA_PROJECT_OVERVIEW.md)
- P0 Safety Closure Report: [`evaluation/reports/p0_closure_2026-12-16/P0_CLOSURE_REPORT.md`](evaluation/reports/p0_closure_2026-12-16/P0_CLOSURE_REPORT.md)
- Independent Audit & ML Provenance Report: [`evaluation/reports/audit_2026-12-16/ORCA_INDEPENDENT_AUDIT_REPORT.md`](evaluation/reports/audit_2026-12-16/ORCA_INDEPENDENT_AUDIT_REPORT.md)
- Model Cards & Training Reports: [`docs/ORCA_MODEL_CARD.md`](docs/ORCA_MODEL_CARD.md), [`docs/ORCA_TRAINING_REPORT.md`](docs/ORCA_TRAINING_REPORT.md)
