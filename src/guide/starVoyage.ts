/**
 * A scroll-driven voyage from the Sun toward a nearby star, through the real catalogue.
 *
 * Positions are the HYG v4.1 catalogue's J2000 heliocentric parsecs in the explorer's axes
 * (+X equinox, +Y ecliptic north, −Z ecliptic east), from Hipparcos parallaxes, so every
 * star sits at its measured direction and distance (with the catalogue's uncertainties;
 * proper motion since 2000 is ignored). Brightness at each point of the trip is the inverse
 * square law applied to catalogue absolute magnitudes, and colour is the blackbody colour of
 * the B−V temperature. The path itself is a straight line, not a trajectory.
 */
import type { StarCatalog } from "../data/stars/starCatalog";
import { apparentMagnitude, blackbodyLinearRgbFast, bvToTemperature, LY_PER_PC, SOLAR_TEMPERATURE_K } from "../engine/stars/stellarPhysics";

/** Faintest apparent magnitude drawn: a dark sky to the naked eye. */
export const VOYAGE_LIMIT_MAG = 6.5;
/**
 * The trip stops where the destination shines at this apparent magnitude: far brighter than
 * any star seen from Earth, while it is still a point rather than a disc.
 */
export const ARRIVAL_MAG = -6;
/** Naked-eye star colours are pale; full blackbody chromaticity is kept at this fraction. */
const COLOR_SATURATION = 0.6;

export interface Voyage {
  /** Catalogue index of the destination star. */
  index: number;
  /** Unit vector from the Sun toward the destination. */
  direction: [number, number, number];
  /** Sun–destination distance, parsecs. */
  distancePc: number;
  /** Length of the trip, parsecs: it ends short of the star (see ARRIVAL_MAG). */
  travelPc: number;
  /** Absolute visual magnitude of the Sun, from the catalogue's first record. */
  sunAbsMag: number;
}

export interface VoyageStars {
  count: number;
  /** x, y, z per star, parsecs from the Sun. */
  positions: Float32Array;
  absMag: Float32Array;
  /** Linear sRGB per star, largest channel 1 before desaturation. */
  colors: Float32Array;
}

/** Catalogue index of a Hipparcos number, or −1. */
export function findHipparcos(catalog: StarCatalog, hip: number): number {
  for (let i = 0; i < catalog.count; i++) if (catalog.hip[i] === hip) return i;
  return -1;
}

export function planVoyage(catalog: StarCatalog, index: number): Voyage {
  const x = catalog.positions[index * 3], y = catalog.positions[index * 3 + 1], z = catalog.positions[index * 3 + 2];
  const distancePc = Math.hypot(x, y, z);
  if (!(distancePc > 0)) throw new Error("The destination must be a star other than the Sun.");
  // Distance at which the destination reaches ARRIVAL_MAG; never more than a quarter of the way.
  const arrivalPc = 10 ** ((ARRIVAL_MAG - catalog.absMag[index]) / 5 + 1);
  return {
    index,
    direction: [x / distancePc, y / distancePc, z / distancePc],
    distancePc,
    travelPc: distancePc - Math.min(arrivalPc, 0.25 * distancePc),
    sunAbsMag: catalog.absMag[0],
  };
}

/** Distance travelled (parsecs) at a scroll progress, clamped to 0–1. Linear: scrolling is distance. */
export function travelledPc(voyage: Voyage, progress: number): number {
  return voyage.travelPc * Math.min(1, Math.max(0, progress));
}

/** The observer's position (parsecs from the Sun) at a scroll progress. */
export function voyagePosition(voyage: Voyage, progress: number, target: number[] = [0, 0, 0]): number[] {
  const t = travelledPc(voyage, progress);
  for (let axis = 0; axis < 3; axis++) target[axis] = voyage.direction[axis] * t;
  return target;
}

/**
 * Every star that is at least VOYAGE_LIMIT_MAG at its closest point to the path, so the
 * selection stays complete for the whole trip. The Sun (index 0) is left out: the trip starts
 * inside it.
 */
export function selectVoyageStars(catalog: StarCatalog, voyage: Voyage, limit = VOYAGE_LIMIT_MAG): VoyageStars {
  const [dx, dy, dz] = voyage.direction;
  const keep: number[] = [];
  for (let i = 1; i < catalog.hygCount; i++) {
    const absMag = catalog.absMag[i];
    if (!Number.isFinite(absMag)) continue;
    const x = catalog.positions[i * 3], y = catalog.positions[i * 3 + 1], z = catalog.positions[i * 3 + 2];
    const along = Math.min(voyage.travelPc, Math.max(0, x * dx + y * dy + z * dz));
    const closest = Math.hypot(x - dx * along, y - dy * along, z - dz * along);
    if (apparentMagnitude(absMag, closest) <= limit) keep.push(i);
  }
  const stars: VoyageStars = {
    count: keep.length,
    positions: new Float32Array(keep.length * 3),
    absMag: new Float32Array(keep.length),
    colors: new Float32Array(keep.length * 3),
  };
  const rgb = [0, 0, 0];
  keep.forEach((star, n) => {
    for (let axis = 0; axis < 3; axis++) stars.positions[n * 3 + axis] = catalog.positions[star * 3 + axis];
    stars.absMag[n] = catalog.absMag[star];
    const temperature = bvToTemperature(catalog.colorIndex[star]);
    blackbodyLinearRgbFast(Number.isFinite(temperature) ? temperature : SOLAR_TEMPERATURE_K, rgb);
    for (let c = 0; c < 3; c++) stars.colors[n * 3 + c] = 1 - COLOR_SATURATION + COLOR_SATURATION * rgb[c];
  });
  return stars;
}

function lightYears(pc: number): string {
  const ly = pc * LY_PER_PC;
  return ly < 100 ? ly.toFixed(1) : ly.toFixed(0);
}

/** One line describing where the scroll has taken the reader, from the same numbers the sky uses. */
export function voyageCaption(voyage: Voyage, progress: number, name: string, scrollable = true): string {
  const travelled = travelledPc(voyage, progress);
  if (travelled * LY_PER_PC < 0.05)
    return `The sky from the Sun toward ${name}, ${lightYears(voyage.distancePc)} light-years away.${scrollable ? " Scroll to travel there." : ""}`;
  const sun = apparentMagnitude(voyage.sunAbsMag, travelled).toFixed(1).replace("-", "−");
  return `${lightYears(travelled)} light-years out · ${name} ${lightYears(voyage.distancePc - travelled)} ahead · the Sun behind you at magnitude ${sun}`;
}
