import { DemoScenarioId, VesselClassId } from './types';

export interface PreconfiguredDemoScenario {
  id: 'demo_1_departure' | 'demo_2_ocean_intel' | 'demo_3_route_mpa';
  badge: string;
  title: string;
  subtitle: string;
  harborId: string;
  vesselId: VesselClassId;
  dataMode: DemoScenarioId;
  query: string;
  preferredViewNote: string;
}

export const PRECONFIGURED_DEMO_SCENARIOS: PreconfiguredDemoScenario[] = [
  {
    id: 'demo_1_departure',
    badge: 'Scenario 1 · Safety',
    title: 'Vessel Departure Assessment',
    subtitle: 'Ratnagiri · Motorized Boat (14m) · Planner → Safety Engine → Critic → Guarded Gemini',
    harborId: 'ratnagiri',
    vesselId: 'motorized_14m',
    dataMode: 'live',
    query: 'Can this vessel safely depart tomorrow from Ratnagiri?',
    preferredViewNote: 'Live forecast or explicit Historical Replay when offline; never invents telemetry.',
  },
  {
    id: 'demo_2_ocean_intel',
    badge: 'Scenario 2 · Ocean EO',
    title: 'Oceanographic Intelligence',
    subtitle: 'Ratnagiri & Arabian Sea · SST, NASA Chl-a cloud gaps & ERA5 vs Satellite provenance',
    harborId: 'ratnagiri',
    vesselId: 'motorized_14m',
    dataMode: 'live',
    query: 'Analyze the oceanographic conditions near Ratnagiri and identify meaningful environmental patterns.',
    preferredViewNote: 'Separates satellite Chl-a from ERA5 reanalysis; does not claim Chl-a proves fish.',
  },
  {
    id: 'demo_3_route_mpa',
    badge: 'Scenario 3 · Geospatial',
    title: 'Restricted Area & Route Intelligence',
    subtitle: 'Maharashtra Coast · IMBL/MPA polygons · A* route & fallback-hazard disclosure',
    harborId: 'ratnagiri',
    vesselId: 'motorized_14m',
    dataMode: 'live',
    query: 'Find a safe route off Ratnagiri and Malvan while respecting marine protected areas and maritime restrictions.',
    preferredViewNote: 'Avoids encoded MPA/IMBL polygons only; marks any unreached fallback blocked.',
  },
];

export const DEMO_QUESTIONS: string[] = [
  'Can a 14-metre motorized fishing boat depart from Ratnagiri tomorrow?',
  'Show the ocean conditions near Ratnagiri.',
  'What are the current sea-surface temperature conditions near Ratnagiri?',
  'Explain the potential fishing zone indicators near Ratnagiri.',
  'Find a safe route off Ratnagiri while avoiding restricted marine areas.',
  'Explain the current marine hazards around Ratnagiri.',
];
