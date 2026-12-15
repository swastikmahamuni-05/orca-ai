import { ImblSegment, MarineProtectedArea } from './types';

export const IMBL_SEGMENTS: ImblSegment[] = [
  {
    id: 'imbl_ind_sl_palk',
    name: 'India–Sri Lanka IMBL (Palk Bay & Gulf of Mannar)',
    countryPair: 'India – Sri Lanka',
    coordinates: [
      [80.05, 10.12],
      [79.75, 9.76],
      [79.52, 9.48],
      [79.42, 9.31],
      [79.35, 9.12],
      [79.22, 8.88],
      [78.92, 8.54],
      [78.42, 8.05],
      [77.88, 7.45],
    ],
  },
  {
    id: 'imbl_ind_pak',
    name: 'India–Pakistan Maritime Boundary (Arabian Sea / Sir Creek)',
    countryPair: 'India – Pakistan',
    coordinates: [
      [68.18, 23.62],
      [67.85, 23.28],
      [67.42, 22.86],
      [66.95, 22.38],
      [66.38, 21.82],
      [65.72, 21.15],
    ],
  },
  {
    id: 'imbl_ind_bgd',
    name: 'India–Bangladesh IMBL (Northern Bay of Bengal)',
    countryPair: 'India – Bangladesh',
    coordinates: [
      [89.08, 21.64],
      [89.14, 21.25],
      [89.22, 20.78],
      [89.31, 20.15],
      [89.42, 19.35],
    ],
  },
];

export const MARINE_PROTECTED_AREAS: MarineProtectedArea[] = [
  {
    id: 'mpa_gulf_of_mannar',
    name: 'Gulf of Mannar Marine Biosphere Reserve',
    restriction: 'No-trawling coral & seagrass sanctuary (21 islands core buffer)',
    seasonNote: 'Year-round bottom-trawling ban; strict artisanal zoning',
    center: [78.75, 9.02],
    polygon: [
      [78.22, 8.72],
      [79.18, 9.18],
      [79.24, 9.02],
      [78.72, 8.76],
      [78.32, 8.58],
      [78.22, 8.72],
    ],
  },
  {
    id: 'mpa_gahirmatha',
    name: 'Gahirmatha Marine Sanctuary (Odisha)',
    restriction: 'Olive Ridley turtle mass-nesting no-fishing corridor (20 km seaward)',
    seasonNote: 'Total mechanized fishing prohibition Nov 1 – May 31',
    center: [87.02, 20.68],
    polygon: [
      [86.82, 20.48],
      [87.22, 20.48],
      [87.34, 20.88],
      [86.94, 20.92],
      [86.82, 20.48],
    ],
  },
  {
    id: 'mpa_malvan',
    name: 'Malvan Marine Sanctuary (Maharashtra)',
    restriction: 'Protected intertidal coral reef & Sindhudurg marine reserve',
    seasonNote: 'No purse-seining or trawling inside core reef polygon',
    center: [73.44, 16.05],
    polygon: [
      [73.32, 15.96],
      [73.50, 15.96],
      [73.52, 16.14],
      [73.34, 16.14],
      [73.32, 15.96],
    ],
  },
  {
    id: 'mpa_mumbai_high',
    name: 'Mumbai High Offshore Oilfield Safety Exclusion Zone',
    restriction: '500m–5km statutory safety exclusion around ONGC platforms & subsea pipelines',
    seasonNote: 'Mandatory AIS watch; strict no-anchoring & no-trawling',
    center: [71.35, 19.42],
    polygon: [
      [71.05, 19.15],
      [71.68, 19.15],
      [71.72, 19.68],
      [71.08, 19.68],
      [71.05, 19.15],
    ],
  },
];
