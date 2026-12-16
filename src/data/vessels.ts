import { VesselClass, VesselClassId } from './types';

export const VESSEL_CLASSES: VesselClass[] = [
  {
    id: 'country_craft_8m',
    name: 'Country Craft (8m)',
    shortName: 'Craft 8m',
    lengthM: 8,
    beamM: 2.1,
    cruiseSpeedKnots: 6.5,
    fuelLitersPerNm: 1.4,
    maxSafeWaveM: 1.2,
    cautionWaveM: 0.9,
    maxSafeWindKmh: 28,
    cautionWindKmh: 22,
    maxSafeGustKmh: 36,
    maxOffshoreNm: 15,
    hullColorHex: 0xd96b4e,
    trimColorHex: 0xf4e3c1,
  },
  {
    id: 'motorized_14m',
    name: 'Motorized Boat (14m)',
    shortName: 'Motorized 14m',
    lengthM: 14,
    beamM: 3.8,
    cruiseSpeedKnots: 9.0,
    fuelLitersPerNm: 3.1,
    maxSafeWaveM: 1.8,
    cautionWaveM: 1.35,
    maxSafeWindKmh: 38,
    cautionWindKmh: 30,
    maxSafeGustKmh: 48,
    maxOffshoreNm: 35,
    hullColorHex: 0xe07454,
    trimColorHex: 0x1e3a5f,
  },
  {
    id: 'trawler_20m',
    name: 'Mechanized Trawler (20m)',
    shortName: 'Trawler 20m',
    lengthM: 20,
    beamM: 5.6,
    cruiseSpeedKnots: 11.2,
    fuelLitersPerNm: 6.4,
    maxSafeWaveM: 2.5,
    cautionWaveM: 1.9,
    maxSafeWindKmh: 48,
    cautionWindKmh: 38,
    maxSafeGustKmh: 60,
    maxOffshoreNm: 70,
    hullColorHex: 0xc85c42,
    trimColorHex: 0xf8fafc,
  },
];

export function getVesselClass(id: VesselClassId): VesselClass {
  // Fail conservatively to the strictest small-craft envelope (country_craft_8m) if an unknown vessel ID is supplied.
  return VESSEL_CLASSES.find((v) => v.id === id) ?? VESSEL_CLASSES[0];
}
