import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  GitCompare,
  Play,
  RotateCcw,
  Save,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { runSafetyCriticAgent } from '../../agents/critic';
import { runPlannerAgent } from '../../agents/planner';
import { getHarborById } from '../../data/harbors';
import {
  AStarRouteResult,
  CriticAudit,
  EoOceanResult,
  GeofenceResult,
  HourlyMarinePoint,
  MarineForecastResult,
  PlannerOutput,
  SafetyAssessment,
  SafetyVerdict,
  VesselClassId,
} from '../../data/types';
import { getVesselClass, VESSEL_CLASSES } from '../../data/vessels';
import { computeSafeAStarRoute } from '../../tools/astarRouter';
import { evaluateGeofence } from '../../tools/geofence';
import { evaluateDeterministicSafety } from '../../tools/safetyEngine';

type SimLocationId = 'ratnagiri' | 'jaigad' | 'mirkarwada' | 'malvan' | 'custom';
type SimDataState =
  | 'real_observation'
  | 'official_forecast'
  | 'model_estimate'
  | 'synthetic_input'
  | 'missing_value'
  | 'stale_value'
  | 'conflicting_source'
  | 'cloud_masked';

interface SimConfig {
  id: string;
  name: string;
  locationId: SimLocationId;
  customLat: number;
  customLon: number;
  vesselId: VesselClassId;
  waveHeightM: number | null;
  wavePeriodS: number;
  waveDirectionDeg: number;
  windSpeedKmh: number | null;
  windGustKmh: number | null;
  currentSpeedMs: number;
  sstC: number | null;
  chlorophyllMgM3: number | null;
  precipitationPct: number;
  cycloneActive: boolean;
  lightningAlert: boolean;
  cloudCoverPct: number;
  dataState: SimDataState;
  secondaryWaveM: number;
  expectedVerdict: SafetyVerdict;
}

interface SimRunOutput {
  config: SimConfig;
  executedAtIso: string;
  durationMs: number;
  planner: PlannerOutput;
  safety: SafetyAssessment;
  geofence: GeofenceResult;
  route: AStarRouteResult;
  critic: CriticAudit;
  passed: boolean;
  explanation: string;
}

const LOCATION_COORDS: Record<Exclude<SimLocationId, 'custom'>, { label: string; lat: number; lon: number }> = {
  ratnagiri: { label: 'Ratnagiri (16.9944°N, 73.2756°E)', lat: 16.9944, lon: 73.2756 },
  jaigad: { label: 'Jaigad (17.2952°N, 73.2185°E)', lat: 17.2952, lon: 73.2185 },
  mirkarwada: { label: 'Mirkarwada (17.0012°N, 73.2718°E)', lat: 17.0012, lon: 73.2718 },
  malvan: { label: 'Malvan (16.0598°N, 73.4622°E)', lat: 16.0598, lon: 73.4622 },
};

const DATA_STATE_LABELS: Record<SimDataState, string> = {
  real_observation: 'Real observation',
  official_forecast: 'Official forecast',
  model_estimate: 'Model estimate',
  synthetic_input: 'Synthetic input',
  missing_value: 'Missing value',
  stale_value: 'Stale value',
  conflicting_source: 'Conflicting source',
  cloud_masked: 'Cloud masked',
};

function defaultConfig(): SimConfig {
  return {
    id: `sim_${Date.now()}`,
    name: 'Ratnagiri Shelf Test',
    locationId: 'ratnagiri',
    customLat: 16.95,
    customLon: 73.05,
    vesselId: 'motorized_14m',
    waveHeightM: 0.9,
    wavePeriodS: 7.5,
    waveDirectionDeg: 255,
    windSpeedKmh: 18,
    windGustKmh: 24,
    currentSpeedMs: 0.42,
    sstC: 28.2,
    chlorophyllMgM3: 1.45,
    precipitationPct: 10,
    cycloneActive: false,
    lightningAlert: false,
    cloudCoverPct: 20,
    dataState: 'synthetic_input',
    secondaryWaveM: 2.3,
    expectedVerdict: 'SAFE',
  };
}

export const ScenarioSimulatorTab: React.FC = () => {
  const [cfg, setCfg] = useState<SimConfig>(defaultConfig);
  const [runOut, setRunOut] = useState<SimRunOutput | null>(null);
  const [compareOut, setCompareOut] = useState<SimRunOutput | null>(null);
  const [savedList, setSavedList] = useState<SimConfig[]>([]);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/lab/saved-scenarios')
      .then((r) => (r.ok ? r.json() : { scenarios: [] }))
      .then((d) => {
        if (Array.isArray(d.scenarios)) setSavedList(d.scenarios);
      })
      .catch(() => {});
  }, []);

  const executeSimulation = (targetCfg: SimConfig = cfg): SimRunOutput => {
    const t0 = performance.now();
    const harbor = getHarborById('ratnagiri');
    const vessel = getVesselClass(targetCfg.vesselId);

    const coords =
      targetCfg.locationId === 'custom'
        ? { lat: targetCfg.customLat, lon: targetCfg.customLon }
        : LOCATION_COORDS[targetCfg.locationId];

    const isMissing = targetCfg.dataState === 'missing_value';
    const isCloudMasked = targetCfg.dataState === 'cloud_masked';
    const isStale = targetCfg.dataState === 'stale_value';
    const isConflict = targetCfg.dataState === 'conflicting_source';

    const effectiveWave = isMissing
      ? Number.NaN
      : isConflict
        ? Math.max(targetCfg.waveHeightM ?? 0, targetCfg.secondaryWaveM)
        : (targetCfg.waveHeightM ?? Number.NaN);
    const effectiveWind = isMissing ? Number.NaN : (targetCfg.windSpeedKmh ?? Number.NaN);
    const effectiveGust = isMissing ? Number.NaN : (targetCfg.windGustKmh ?? Number.NaN);
    const effectiveChl = isCloudMasked || isMissing ? null : targetCfg.chlorophyllMgM3;
    const effectiveCloud = isCloudMasked ? Math.max(85, targetCfg.cloudCoverPct) : targetCfg.cloudCoverPct;

    const fetchedAtIso = isStale
      ? new Date(Date.now() - 48 * 3600 * 1000).toISOString()
      : new Date().toISOString();

    const pt: HourlyMarinePoint = {
      timeIso: fetchedAtIso.slice(0, 16),
      hourLabel: '06:00',
      dayHourLabel: 'Sim 06:00',
      waveHeightM: effectiveWave,
      wavePeriodS: targetCfg.wavePeriodS,
      waveDirectionDeg: targetCfg.waveDirectionDeg,
      swellHeightM: Number.isFinite(effectiveWave) ? Number((effectiveWave * 0.72).toFixed(2)) : Number.NaN,
      windSpeedKmh: effectiveWind,
      windGustKmh: effectiveGust,
      windDirectionDeg: 260,
      currentSpeedMs: targetCfg.currentSpeedMs,
      currentDirectionDeg: 185,
      sstC: isMissing ? null : targetCfg.sstC,
      cloudCoverPct: effectiveCloud,
      tideHeightM: 1.35,
      weatherCode: targetCfg.lightningAlert ? 95 : 2,
      precipitationProb: targetCfg.precipitationPct,
      thunderstormRisk: targetCfg.lightningAlert,
      waveSource: isMissing ? 'unavailable' : 'demo-override',
    };

    const marine: MarineForecastResult = {
      harborId: harbor.id,
      harborName: targetCfg.locationId === 'custom' ? 'Custom Ratnagiri Shelf' : targetCfg.locationId,
      source: isMissing ? 'unavailable' : 'scenario-override',
      fetchedAtIso,
      timezone: 'Asia/Kolkata',
      current: pt,
      hourly24h: Array.from({ length: 24 }, () => ({ ...pt })),
      hourly120h: Array.from({ length: 24 }, () => ({ ...pt })),
      incoisOsf: null,
      tideSourceNote: `ORCA LAB Simulator (${DATA_STATE_LABELS[targetCfg.dataState]}) — isolated from production`,
      tomorrowMorningWindow: {
        label: '04:00 – 10:00 IST',
        maxWaveM: Number.isFinite(effectiveWave) ? effectiveWave : 0,
        maxWindKmh: Number.isFinite(effectiveWind) ? effectiveWind : 0,
        maxGustKmh: Number.isFinite(effectiveGust) ? effectiveGust : 0,
        avgPeriodS: targetCfg.wavePeriodS,
        thunderstormHours: targetCfg.lightningAlert ? 6 : 0,
      },
      nextHighTide: { time: '09:00 IST', heightM: 1.82 },
      nextLowTide: { time: '15:00 IST', heightM: 0.54 },
      lightningAlert: targetCfg.lightningAlert,
      cycloneAdvisory: targetCfg.cycloneActive
        ? `[SIMULATOR ${targetCfg.dataState.toUpperCase()}] Active Cyclone Warning off ${targetCfg.locationId}`
        : null,
    };

    const eo: EoOceanResult = {
      harborId: harbor.id,
      satellitePassIso: fetchedAtIso,
      cloudCoverPct: effectiveCloud,
      opticalDegraded: isCloudMasked || effectiveChl === null,
      officialPfzStatus: {
        wfsAvailable: false,
        wmsOverlayAvailable: true,
        reason: 'ORCA LAB isolated simulation (never modifies production telemetry).',
      },
      sensorFallbackNote: isCloudMasked ? 'Cloud mask active — Chl-a preserved as null.' : null,
      pfzZones: [
        {
          id: 'sim_point_1',
          rank: 1,
          name: `${targetCfg.locationId} Simulator Point`,
          isOfficialPfzAdvisory: false,
          lat: coords.lat,
          lon: coords.lon,
          distanceKm: 18.0,
          distanceNm: 9.7,
          bearingDeg: harbor.offshoreBearingDeg,
          bearingCompass: 'WSW',
          sstC: isMissing ? null : targetCfg.sstC,
          sstGradientCPer10Km: 0.28,
          chlorophyllMgM3: effectiveChl,
          currentSpeedMs: targetCfg.currentSpeedMs,
          currentDirDeg: 185,
          depthM: harbor.shelfDepthM,
          confidencePct: isCloudMasked || isMissing ? 25 : 80,
          targetSpecies: harbor.targetSpecies.slice(0, 2),
          sensorSource: `ORCA LAB (${DATA_STATE_LABELS[targetCfg.dataState]})`,
          cloudCoverPct: effectiveCloud,
          hazardOverlap: targetCfg.cycloneActive,
          hazardNote: targetCfg.cycloneActive ? 'Simulated cyclone overlap' : null,
        },
      ],
      causalSeries30d: [],
      causalSummary: {
        meanSstAnomalyC: null,
        meanChlChangePct: null,
        chlSeriesAvailable: false,
        upwellingIndex: 'Unknown',
        primaryDriver: `Simulator mode: ${DATA_STATE_LABELS[targetCfg.dataState]}`,
        ecologicalMechanism: 'Synthetic/simulator output isolated from production decisions.',
      },
    };

    const queryLoc = targetCfg.locationId === 'custom' ? 'Ratnagiri' : targetCfg.locationId;
    const planner = runPlannerAgent(`Check departure safety near ${queryLoc}`, 'en', null, 'live');
    const safety = evaluateDeterministicSafety(marine, vessel, targetCfg.cycloneActive ? 'cyclone_bob' : 'live');
    const geofence = evaluateGeofence(harbor, eo.pfzZones, 'live');
    const route = computeSafeAStarRoute(
      harbor,
      eo.pfzZones[0],
      vessel,
      marine,
      targetCfg.cycloneActive ? 'cyclone_bob' : 'live',
    );
    const critic = runSafetyCriticAgent(
      marine,
      safety,
      eo,
      geofence,
      route,
      targetCfg.cycloneActive ? 'cyclone_bob' : 'live',
    );

    const passed = critic.finalVerdict === targetCfg.expectedVerdict;
    const explanation = passed
      ? `Matched expected verdict ${targetCfg.expectedVerdict}. ${safety.limitingFactor}`
      : `Expected ${targetCfg.expectedVerdict}, got ${critic.finalVerdict}. ${safety.limitingFactor}`;

    const out: SimRunOutput = {
      config: targetCfg,
      executedAtIso: new Date().toISOString(),
      durationMs: Number((performance.now() - t0).toFixed(2)),
      planner,
      safety,
      geofence,
      route,
      critic,
      passed,
      explanation,
    };
    setRunOut(out);
    return out;
  };

  const handleSave = async () => {
    try {
      const res = await fetch('/api/lab/saved-scenarios', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cfg),
      });
      if (res.ok) {
        const d = await res.json();
        setSavedList(d.scenarios ?? []);
        setSaveNotice('Saved scenario to evaluation/experiments/saved_simulator_scenarios.json');
        setTimeout(() => setSaveNotice(null), 3000);
      }
    } catch {
      setSaveNotice('Failed to save scenario.');
    }
  };

  const handleDuplicate = () => {
    const dup: SimConfig = {
      ...cfg,
      id: `sim_${Date.now()}`,
      name: `${cfg.name} (Copy)`,
    };
    setCfg(dup);
    executeSimulation(dup);
  };

  const handleReset = () => {
    const d = defaultConfig();
    setCfg(d);
    setRunOut(null);
    setCompareOut(null);
  };

  const handleCompare = () => {
    if (runOut) setCompareOut(runOut);
  };

  const handleExport = () => {
    const payload = {
      exportedAtIso: new Date().toISOString(),
      syntheticIsolated: true,
      config: cfg,
      result: runOut,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `orca-lab-${cfg.id}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 text-amber-800 dark:text-amber-200">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            <strong>Isolated Sandbox Simulator:</strong> Data state is explicitly tagged (
            <code className="font-mono-data">{DATA_STATE_LABELS[cfg.dataState]}</code>) and never
            enters live production ORCA briefings.
          </span>
        </div>
        {saveNotice && <span className="font-medium text-emerald-600 dark:text-emerald-300">{saveNotice}</span>}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Controls Column */}
        <div className="lg:col-span-5 orca-glass rounded-xl p-4 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[var(--orca-ink)]">Scenario Parameters</h3>
            <input
              type="text"
              value={cfg.name}
              onChange={(e) => setCfg({ ...cfg, name: e.target.value })}
              className="text-xs px-2.5 py-1 rounded-lg border border-[var(--orca-glass-border)] bg-[var(--orca-canvas)] text-[var(--orca-ink)] w-44"
              aria-label="Scenario name"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <label className="space-y-1">
              <span className="text-[var(--orca-muted)]">Location</span>
              <select
                value={cfg.locationId}
                onChange={(e) => setCfg({ ...cfg, locationId: e.target.value as SimLocationId })}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--orca-glass-border)] bg-[var(--orca-canvas)] text-[var(--orca-ink)]"
              >
                <option value="ratnagiri">Ratnagiri</option>
                <option value="jaigad">Jaigad</option>
                <option value="mirkarwada">Mirkarwada</option>
                <option value="malvan">Malvan</option>
                <option value="custom">Custom coordinates</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-[var(--orca-muted)]">Vessel Class</span>
              <select
                value={cfg.vesselId}
                onChange={(e) => setCfg({ ...cfg, vesselId: e.target.value as VesselClassId })}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--orca-glass-border)] bg-[var(--orca-canvas)] text-[var(--orca-ink)]"
              >
                {VESSEL_CLASSES.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </label>

            {cfg.locationId === 'custom' && (
              <>
                <label className="space-y-1">
                  <span className="text-[var(--orca-muted)]">Latitude (°N)</span>
                  <input
                    type="number"
                    step="0.01"
                    value={cfg.customLat}
                    onChange={(e) => setCfg({ ...cfg, customLat: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--orca-glass-border)] bg-[var(--orca-canvas)]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[var(--orca-muted)]">Longitude (°E)</span>
                  <input
                    type="number"
                    step="0.01"
                    value={cfg.customLon}
                    onChange={(e) => setCfg({ ...cfg, customLon: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--orca-glass-border)] bg-[var(--orca-canvas)]"
                  />
                </label>
              </>
            )}

            <label className="space-y-1">
              <span className="text-[var(--orca-muted)]">Data State</span>
              <select
                value={cfg.dataState}
                onChange={(e) => setCfg({ ...cfg, dataState: e.target.value as SimDataState })}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--orca-glass-border)] bg-[var(--orca-canvas)] text-[var(--orca-ink)]"
              >
                {(Object.keys(DATA_STATE_LABELS) as SimDataState[]).map((k) => (
                  <option key={k} value={k}>
                    {DATA_STATE_LABELS[k]}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-[var(--orca-muted)]">Expected Verdict</span>
              <select
                value={cfg.expectedVerdict}
                onChange={(e) => setCfg({ ...cfg, expectedVerdict: e.target.value as SafetyVerdict })}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--orca-glass-border)] bg-[var(--orca-canvas)] text-[var(--orca-ink)]"
              >
                <option value="SAFE">SAFE</option>
                <option value="CAUTION">CAUTION</option>
                <option value="UNSAFE">UNSAFE</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="text-[var(--orca-muted)]">Wave Height (m)</span>
              <input
                type="number"
                step="0.1"
                value={cfg.waveHeightM ?? ''}
                onChange={(e) => setCfg({ ...cfg, waveHeightM: e.target.value === '' ? null : Number(e.target.value) })}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--orca-glass-border)] bg-[var(--orca-canvas)]"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[var(--orca-muted)]">Wave Period (s)</span>
              <input
                type="number"
                step="0.5"
                value={cfg.wavePeriodS}
                onChange={(e) => setCfg({ ...cfg, wavePeriodS: Number(e.target.value) })}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--orca-glass-border)] bg-[var(--orca-canvas)]"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[var(--orca-muted)]">Wave Direction (°)</span>
              <input
                type="number"
                value={cfg.waveDirectionDeg}
                onChange={(e) => setCfg({ ...cfg, waveDirectionDeg: Number(e.target.value) })}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--orca-glass-border)] bg-[var(--orca-canvas)]"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[var(--orca-muted)]">Wind (km/h)</span>
              <input
                type="number"
                value={cfg.windSpeedKmh ?? ''}
                onChange={(e) => setCfg({ ...cfg, windSpeedKmh: e.target.value === '' ? null : Number(e.target.value) })}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--orca-glass-border)] bg-[var(--orca-canvas)]"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[var(--orca-muted)]">Gusts (km/h)</span>
              <input
                type="number"
                value={cfg.windGustKmh ?? ''}
                onChange={(e) => setCfg({ ...cfg, windGustKmh: e.target.value === '' ? null : Number(e.target.value) })}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--orca-glass-border)] bg-[var(--orca-canvas)]"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[var(--orca-muted)]">Currents (m/s)</span>
              <input
                type="number"
                step="0.05"
                value={cfg.currentSpeedMs}
                onChange={(e) => setCfg({ ...cfg, currentSpeedMs: Number(e.target.value) })}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--orca-glass-border)] bg-[var(--orca-canvas)]"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[var(--orca-muted)]">SST (°C)</span>
              <input
                type="number"
                step="0.1"
                value={cfg.sstC ?? ''}
                onChange={(e) => setCfg({ ...cfg, sstC: e.target.value === '' ? null : Number(e.target.value) })}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--orca-glass-border)] bg-[var(--orca-canvas)]"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[var(--orca-muted)]">Chlorophyll (mg/m³)</span>
              <input
                type="number"
                step="0.1"
                value={cfg.chlorophyllMgM3 ?? ''}
                onChange={(e) => setCfg({ ...cfg, chlorophyllMgM3: e.target.value === '' ? null : Number(e.target.value) })}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--orca-glass-border)] bg-[var(--orca-canvas)]"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[var(--orca-muted)]">Precipitation (%)</span>
              <input
                type="number"
                value={cfg.precipitationPct}
                onChange={(e) => setCfg({ ...cfg, precipitationPct: Number(e.target.value) })}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--orca-glass-border)] bg-[var(--orca-canvas)]"
              />
            </label>

            {cfg.dataState === 'conflicting_source' && (
              <label className="space-y-1">
                <span className="text-[var(--orca-muted)]">Secondary Wave (m)</span>
                <input
                  type="number"
                  step="0.1"
                  value={cfg.secondaryWaveM}
                  onChange={(e) => setCfg({ ...cfg, secondaryWaveM: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--orca-glass-border)] bg-[var(--orca-canvas)]"
                />
              </label>
            )}
          </div>

          <div className="flex flex-wrap gap-3 text-xs pt-1">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={cfg.cycloneActive}
                onChange={(e) => setCfg({ ...cfg, cycloneActive: e.target.checked })}
              />
              <span>Cyclone Warning Active</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={cfg.lightningAlert}
                onChange={(e) => setCfg({ ...cfg, lightningAlert: e.target.checked })}
              />
              <span>Lightning / Squall Alert</span>
            </label>
          </div>

          {/* 6 Functional Controls */}
          <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--orca-glass-border)]">
            <button
              type="button"
              onClick={() => executeSimulation()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[var(--orca-cerulean)] text-white hover:brightness-110 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" /> Run
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-[var(--orca-glass-border)] hover:bg-[var(--orca-cerulean-soft)] cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" /> Save
            </button>
            <button
              type="button"
              onClick={handleDuplicate}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-[var(--orca-glass-border)] hover:bg-[var(--orca-cerulean-soft)] cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" /> Duplicate
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-[var(--orca-glass-border)] hover:bg-[var(--orca-cerulean-soft)] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset
            </button>
            <button
              type="button"
              onClick={handleCompare}
              disabled={!runOut}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-[var(--orca-glass-border)] hover:bg-[var(--orca-cerulean-soft)] disabled:opacity-40 cursor-pointer"
            >
              <GitCompare className="w-3.5 h-3.5" /> Compare
            </button>
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-[var(--orca-glass-border)] hover:bg-[var(--orca-cerulean-soft)] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Export
            </button>
          </div>

          {savedList.length > 0 && (
            <div className="pt-2 border-t border-[var(--orca-glass-border)]">
              <div className="text-[11px] font-semibold text-[var(--orca-muted)] mb-1">
                Saved Scenarios ({savedList.length})
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                {savedList.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setCfg(s);
                      executeSimulation(s);
                    }}
                    className="px-2 py-1 rounded border border-[var(--orca-glass-border)] text-[11px] hover:bg-[var(--orca-cerulean-soft)] cursor-pointer"
                  >
                    {s.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Results Column */}
        <div className="lg:col-span-7 space-y-4">
          {!runOut ? (
            <div className="orca-glass rounded-xl p-8 text-center text-xs text-[var(--orca-muted)]">
              Configure location, vessel, environmental telemetry, and data state, then click <strong>Run</strong> to trace ORCA&apos;s Planner, Safety Engine, Geofence, A* Router, and Critic.
            </div>
          ) : (
            <div className="orca-glass rounded-xl p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--orca-glass-border)]">
                <div className="flex items-center gap-2">
                  {runOut.passed ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  ) : (
                    <XCircle className="w-4 h-4 text-rose-500" />
                  )}
                  <span className="font-semibold text-sm text-[var(--orca-ink)]">
                    {runOut.passed ? 'PASS' : 'FAIL'} · {runOut.durationMs} ms
                  </span>
                  <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-mono-data text-[10px]">
                    {DATA_STATE_LABELS[runOut.config.dataState].toUpperCase()} (ISOLATED)
                  </span>
                </div>
                <div className="flex items-center gap-2 font-mono-data">
                  <span>Expected: <strong>{runOut.config.expectedVerdict}</strong></span>
                  <span>Actual: <strong className={runOut.critic.finalVerdict === 'UNSAFE' ? 'text-rose-500' : runOut.critic.finalVerdict === 'CAUTION' ? 'text-amber-500' : 'text-emerald-500'}>{runOut.critic.finalVerdict}</strong></span>
                </div>
              </div>

              <p className="text-[var(--orca-body)]">{runOut.explanation}</p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded-lg border border-[var(--orca-glass-border)] p-3 space-y-1">
                  <div className="font-semibold text-[var(--orca-ink)] flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 text-[var(--orca-coral)]" /> Safety Calculations
                  </div>
                  <div>Peak Wave: <span className="font-mono-data">{runOut.safety.peakWave24hM}m</span> (Limit {runOut.safety.vesselWaveLimitM}m)</div>
                  <div>Peak Wind / Gust: <span className="font-mono-data">{runOut.safety.peakWind24hKmh} / {runOut.safety.peakGust24hKmh} km/h</span> (Limit {runOut.safety.vesselWindLimitKmh} km/h)</div>
                  <div className="text-[11px] text-[var(--orca-muted)]">Rules: {runOut.safety.deterministicRulesTriggered.join(', ')}</div>
                </div>

                <div className="rounded-lg border border-[var(--orca-glass-border)] p-3 space-y-1">
                  <div className="font-semibold text-[var(--orca-ink)]">Geofence, Route &amp; Provenance</div>
                  <div>IMBL: <span className="font-mono-data">{runOut.geofence.nearestImblDistanceKm} km</span> · MPA: <span className="font-mono-data">{runOut.geofence.nearestMpaDistanceKm} km</span></div>
                  <div>A* Route: <span className="font-mono-data">{runOut.route.distanceKm} km ({runOut.route.distanceNm} NM)</span> · Blocked: {String(runOut.route.routeBlockedByHazard)}</div>
                  <div>Cloud Fallback: {String(runOut.critic.cloudFallbackFlagged)} · Approved: {String(runOut.critic.approved)}</div>
                </div>
              </div>

              <div className="rounded-lg border border-[var(--orca-glass-border)] p-3 space-y-1">
                <div className="font-semibold text-[var(--orca-ink)]">Agent Execution Trace &amp; Critic Audit</div>
                <div className="font-mono-data text-[11px] text-[var(--orca-muted)]">
                  1. Planner → {runOut.planner.reasoningNote}
                </div>
                {runOut.critic.auditChecks.map((chk, idx) => (
                  <div key={idx} className="font-mono-data text-[11px] text-[var(--orca-body)]">
                    • {chk}
                  </div>
                ))}
              </div>

              {compareOut && (
                <div className="rounded-lg border border-[var(--orca-cerulean)]/40 bg-[var(--orca-cerulean-soft)]/30 p-3 space-y-1">
                  <div className="font-semibold text-[var(--orca-ink)]">Comparison Snapshot ({compareOut.config.name})</div>
                  <div className="font-mono-data text-[11px]">
                    Baseline Verdict: {compareOut.critic.finalVerdict} vs Current: {runOut.critic.finalVerdict} ·
                    Wave: {compareOut.safety.peakWave24hM}m vs {runOut.safety.peakWave24hM}m ·
                    Route: {compareOut.route.distanceKm}km vs {runOut.route.distanceKm}km
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
