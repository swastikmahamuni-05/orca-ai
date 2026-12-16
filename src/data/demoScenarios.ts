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
    badge: 'Check 1 · Safety',
    title: 'Boat Departure Safety Check',
    subtitle: 'Ratnagiri · 14m Motorized Boat · Waves, wind & safety rules',
    harborId: 'ratnagiri',
    vesselId: 'motorized_14m',
    dataMode: 'live',
    query: 'Can this boat safely depart tomorrow from Ratnagiri?',
    preferredViewNote: 'Uses live weather forecast or past archive when offline; never guesses.',
  },
  {
    id: 'demo_2_ocean_intel',
    badge: 'Check 2 · Ocean & Fish',
    title: 'Sea Temperature & Plankton Check',
    subtitle: 'Ratnagiri Coast · Water temperature, cloud gaps & green plankton trend',
    harborId: 'ratnagiri',
    vesselId: 'motorized_14m',
    dataMode: 'live',
    query: 'Check the sea conditions near Ratnagiri and explain water temperature and plankton patterns.',
    preferredViewNote: 'Leaves cloudy days blank and notes that plankton does not guarantee catch.',
  },
  {
    id: 'demo_3_route_mpa',
    badge: 'Check 3 · Safe Route',
    title: 'Protected Zones & Safe Boat Route',
    subtitle: 'Maharashtra Coast · Plots a safe offshore path away from protected parks',
    harborId: 'ratnagiri',
    vesselId: 'motorized_14m',
    dataMode: 'live',
    query: 'Find a safe boat route off Ratnagiri and Malvan while avoiding protected marine zones and restricted waters.',
    preferredViewNote: 'Avoids mapped protected sanctuaries and sea borders; warns if any path is blocked.',
  },
];

export const DEMO_QUESTIONS: string[] = [
  'Is it safe for a fishing boat to sail from Kochi tomorrow morning?',
  'Show me the Indian Ocean map and coastal harbors.',
  'Check tides, waves, and wind near Mumbai for the next 24 hours.',
  'Find fishing zones and green plankton areas near Visakhapatnam.',
  'Check sea border distance and protected marine zones near Rameswaram.',
  'Plot a safe boat route off Ratnagiri avoiding protected marine zones.',
];

