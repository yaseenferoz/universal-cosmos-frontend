import type { CelestialObject, ObjectId, SpacecraftId } from "../types/celestial";
import { isDeepSpacecraft } from "./deepSpacecraft";

/**
 * Earth-orbiting spacecraft. With the backend connected, each is placed live from its public
 * SGP4 elements (CelesTrak; see engine/coordinates/liveSatellites). Otherwise each follows an
 * illustrative circular orbit: its nominal altitude and inclination, with an invented phase and
 * node. Periods below are two-body Kepler periods for that nominal altitude.
 */
const EARTH_RADIUS_KM = 6378.137;
const EARTH_MU_KM3_S2 = 398600.4418;
const keplerPeriodDays = (altitudeKm: number) => 2 * Math.PI * Math.sqrt((EARTH_RADIUS_KM + altitudeKm) ** 3 / EARTH_MU_KM3_S2) / 86400;

export interface SpacecraftProfile {
  /** Live elements id at the backend (`/spacecraft/:id/elements`). */
  liveId: SpacecraftId;
  noradCatalogId: number;
  /** Nominal inclination to Earth's equator, degrees (live elements give the current value). */
  inclinationDeg: number;
  /** Altitude used by the illustrative orbit, km (live positions give the real one). */
  nominalAltitudeKm: number;
  /** What the size figure means for this spacecraft (radiusKm is half of it). */
  size: { label: string; value: string };
  crewed: boolean;
}

export const spacecraftProfiles = {
  iss: { liveId: "iss", noradCatalogId: 25544, inclinationDeg: 51.6, nominalAltitudeKm: 400, size: { label: "Reference span", value: "109 m" }, crewed: true },
  hubble: { liveId: "hubble", noradCatalogId: 20580, inclinationDeg: 28.5, nominalAltitudeKm: 470, size: { label: "Length", value: "13.3 m" }, crewed: false },
  tiangong: { liveId: "tiangong", noradCatalogId: 48274, inclinationDeg: 41.5, nominalAltitudeKm: 390, size: { label: "Configuration", value: "3 modules, T-shaped" }, crewed: true },
} as const satisfies Record<SpacecraftId, SpacecraftProfile>;

export function spacecraftProfileFor(id: ObjectId): SpacecraftProfile | undefined {
  return (spacecraftProfiles as Record<string, SpacecraftProfile>)[id];
}
/** Earth-orbiting craft with SGP4 elements (ISS, Hubble, Tiangong). */
export const isSpacecraft = (id: ObjectId): boolean => spacecraftProfileFor(id) !== undefined;
/** Any spacecraft, including those placed from JPL Horizons trajectories (see deepSpacecraft). */
export const isAnySpacecraft = (id: ObjectId): boolean => isSpacecraft(id) || isDeepSpacecraft(id);

/** Kept for existing references: the ISS illustrative orbit radius and period. */
export const ISS_ORBIT_RADIUS_KM = EARTH_RADIUS_KM + spacecraftProfiles.iss.nominalAltitudeKm;
export const ISS_PERIOD_DAYS = keplerPeriodDays(spacecraftProfiles.iss.nominalAltitudeKm);

export const iss: CelestialObject = {
  id: "iss", name: "International Space Station (ISS)", category: "Orbital space station",
  parentId: "earth",
  description: "An inhabited orbital laboratory. Approach the NASA exterior model or explore seven connected modules using NASA Astrobee interior models. With live tracking it is shown where it really is now.",
  radiusKm: 0.0545, // Half the published 109 m span, NOT a spherical physical radius.
  massKg: 419725, // NASA reference mass without visiting vehicles; configuration varies.
  gravityMs2: 0, // No standing surface gravity. Crew and station are in free fall.
  orbitalPeriodDays: ISS_PERIOD_DAYS,
  rotationPeriodHours: ISS_PERIOD_DAYS * 24, // Illustrative attitude period, not telemetry.
  semiMajorAxisKm: ISS_ORBIT_RADIUS_KM,
  axialTiltDeg: 0, color: "#dce3e8",
  source: { label: "NASA ISS facts and figures", url: "https://www.nasa.gov/international-space-station/space-station-facts-and-figures/" },
  display: { radius: 0.13, orbitRadius: 1.9, initialPhase: 0.7, inclination: 51.6 * Math.PI / 180 },
  facts: [
    { label: "Reference span", value: "109 m across the station" },
    { label: "Orbital inclination", value: "51.6° to Earth's equator" },
    { label: "Crew environment", value: "Microgravity through orbital free fall" },
    { label: "Model coverage", value: "NASA exterior + seven NASA Astrobee interior modules" },
  ],
};

const HUBBLE_PERIOD_DAYS = keplerPeriodDays(spacecraftProfiles.hubble.nominalAltitudeKm);
export const hubble: CelestialObject = {
  id: "hubble", name: "Hubble Space Telescope", category: "Space telescope",
  parentId: "earth",
  description: "NASA and ESA's space telescope, launched by Space Shuttle Discovery in 1990 and repaired and upgraded by five astronaut servicing missions. It observes in ultraviolet, visible and near-infrared light, and its orbit is slowly decaying. Shown with an illustrative marker.",
  radiusKm: 0.00665, // Half its 13.3 m length.
  massKg: 12200, // NASA: about 27,000 lb after the 2009 servicing mission (about 24,000 lb at launch).
  gravityMs2: 0,
  orbitalPeriodDays: HUBBLE_PERIOD_DAYS,
  rotationPeriodHours: HUBBLE_PERIOD_DAYS * 24,
  semiMajorAxisKm: EARTH_RADIUS_KM + spacecraftProfiles.hubble.nominalAltitudeKm,
  axialTiltDeg: 0, color: "#c9ccd1",
  source: { label: "NASA Hubble Space Telescope fact sheet", url: "https://science.nasa.gov/wp-content/uploads/2023/04/hst_overview_fact_sheet.pdf" },
  display: { radius: 0.1, orbitRadius: 2.2, initialPhase: 2.4, inclination: 28.5 * Math.PI / 180 },
  facts: [
    { label: "Launched", value: "24 April 1990 (STS-31, Space Shuttle Discovery)" },
    { label: "Length", value: "13.3 m (43.5 ft)" },
    { label: "Mass", value: "about 12,200 kg since the 2009 servicing mission" },
    { label: "Orbital inclination", value: "28.5° to Earth's equator" },
  ],
};

const TIANGONG_PERIOD_DAYS = keplerPeriodDays(spacecraftProfiles.tiangong.nominalAltitudeKm);
export const tiangong: CelestialObject = {
  id: "tiangong", name: "Tiangong space station", category: "Orbital space station",
  parentId: "earth",
  description: "China's crewed space station: the Tianhe core module (2021) with the Wentian and Mengtian laboratory modules (2022) in a T shape, usually crewed by three taikonauts. Tracked by its core module. Shown with an illustrative marker.",
  radiusKm: 0.02, // Marker scale only: roughly 40 m across the modules (no verified span is used).
  massKg: 66000, // Three modules; about 100 t with visiting spacecraft. Published figures differ.
  gravityMs2: 0,
  orbitalPeriodDays: TIANGONG_PERIOD_DAYS,
  rotationPeriodHours: TIANGONG_PERIOD_DAYS * 24,
  semiMajorAxisKm: EARTH_RADIUS_KM + spacecraftProfiles.tiangong.nominalAltitudeKm,
  axialTiltDeg: 0, color: "#d8dcd6",
  source: { label: "The Planetary Society: Tiangong, China's space station", url: "https://www.planetary.org/space-missions/chinese-space-station" },
  display: { radius: 0.12, orbitRadius: 1.6, initialPhase: 4.6, inclination: 41.5 * Math.PI / 180 },
  facts: [
    { label: "Modules", value: "Tianhe core (2021); Wentian and Mengtian laboratories (2022)" },
    { label: "Mass", value: "about 66–70 t for the modules; about 100 t with visiting spacecraft (sources differ)" },
    { label: "Orbital inclination", value: "41.5° to Earth's equator" },
    { label: "Crew", value: "usually three; six during crew handovers" },
  ],
};

export const spacecraftObjects: CelestialObject[] = [iss, hubble, tiangong];
