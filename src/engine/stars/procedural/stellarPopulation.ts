import { bolometricCorrection, SOLAR_MBOL, SOLAR_TEMPERATURE_K } from "../stellarPhysics";

/**
 * ILLUSTRATIVE stellar populations for procedural stars, the stars no catalogue lists. What kind of
 * star a randomly chosen star of a galaxy component is follows from:
 *  - The initial mass function of Kroupa (2001), 0.08–100 M☉: dN/dM ∝ M^−1.3 below 0.5 M☉, M^−2.3 above.
 *  - Constant star formation over the component's age range (POPULATIONS).
 *  - Simple stellar evolution: main-sequence lifetime 10 Gyr (M/M☉)^−2.5; main-sequence luminosity
 *    from the mass–luminosity relation (0.23 M^2.3, M^4, 1.4 M^3.5, 32 000 M), brightening by about
 *    70% over the main-sequence life; radius M^0.8 below 1 M☉ and M^0.57 above; a giant phase lasting
 *    a tenth of the main-sequence life (80% red-giant branch, 17% red clump, 3% asymptotic giant
 *    branch; supergiants above 8 M☉, red ones only below about 40 M☉); then a white dwarf of
 *    0.109 M + 0.394 M☉ (Kalirai et al. 2008) cooling as L ∝ t^−1.25. Stars above 8 M☉ leave
 *    neutron stars or black holes, which are not drawn.
 *  - Absolute V magnitude from the luminosity and the Torres (2010) bolometric correction.
 * Each population is a weighted sample (masses and ages drawn with importance weights, so rare
 * luminous stars and short giant phases are represented), binned in absolute-magnitude bands of
 * 1.505 mag (a factor of 2 in the distance at which a star shows). A procedural star is one sample,
 * slightly varied.
 */

export type StarStage = "main-sequence" | "giant" | "supergiant" | "white-dwarf";
export const STAGES: readonly StarStage[] = ["main-sequence", "giant", "supergiant", "white-dwarf"];

export type PopulationId = "young" | "disk" | "thick" | "bulge";

/** Age ranges (Gyr) of constant star formation. */
export const POPULATIONS: Readonly<Record<PopulationId, { label: string; ageGyr: readonly [number, number] }>> = {
  young: { label: "young thin disk", ageGyr: [0, 0.5] },
  disk: { label: "thin disk", ageGyr: [0.5, 10] },
  thick: { label: "thick disk", ageGyr: [10, 12] },
  bulge: { label: "bulge", ageGyr: [8, 12] },
};

/** Absolute V magnitude at the bright edge of band 0. */
export const BRIGHTEST_MAG = -8;
/** Band width: a factor of 2 in distance (5 log10 2 mag). */
export const BAND_MAG = 5 * Math.log10(2);
export const BAND_COUNT = 16;

/** Band of an absolute magnitude (brighter than BRIGHTEST_MAG counts as band 0); −1 when fainter than the last. */
export function bandOf(absMag: number): number {
  const band = Math.floor((absMag - BRIGHTEST_MAG) / BAND_MAG);
  return band >= BAND_COUNT ? -1 : Math.max(0, band);
}

export interface EvolvedStar {
  stage: StarStage;
  massSolar: number;
  temperatureK: number;
  luminositySolar: number;
  radiusSolar: number;
  absMagV: number;
}

const MIN_MASS = 0.08;
const MAX_MASS = 100;

/** Kroupa (2001) IMF, unnormalised dN/dM. */
export function kroupaImf(mass: number): number {
  if (mass < MIN_MASS || mass > MAX_MASS) return 0;
  return mass < 0.5 ? mass ** -1.3 : 0.5 * mass ** -2.3;
}

export function mainSequenceLifetimeGyr(mass: number): number {
  return Math.max(0.003, 10 * mass ** -2.5);
}

export function mainSequenceLuminosity(mass: number): number {
  if (mass < 0.43) return 0.23 * mass ** 2.3;
  if (mass < 2) return mass ** 4;
  if (mass < 55) return 1.4 * mass ** 3.5;
  return 32000 * mass;
}

function mainSequenceRadius(mass: number): number {
  return mass < 1 ? mass ** 0.8 : mass ** 0.57;
}

const temperatureOf = (luminosity: number, radius: number) => SOLAR_TEMPERATURE_K * (luminosity / (radius * radius)) ** 0.25;
const radiusOf = (luminosity: number, temperature: number) => Math.sqrt(luminosity) * (SOLAR_TEMPERATURE_K / temperature) ** 2;

export function absoluteVisual(luminosity: number, temperatureK: number): number {
  return SOLAR_MBOL - 2.5 * Math.log10(luminosity) - bolometricCorrection(temperatureK);
}

/**
 * A star of `mass` (M☉) at `ageGyr`; `u` and `v` (0–1) pick where in a phase it is. Null for a
 * neutron star or black hole (not drawn).
 */
export function evolveStar(mass: number, ageGyr: number, u: number, v: number): EvolvedStar | null {
  const lifetime = mainSequenceLifetimeGyr(mass);
  const x = ageGyr / lifetime;
  let stage: StarStage, luminosity: number, temperature: number, radius: number, massSolar = mass;
  if (x < 1) {
    stage = "main-sequence";
    luminosity = mainSequenceLuminosity(mass) * (0.75 + 0.55 * x);
    radius = mainSequenceRadius(mass) * (0.9 + 0.25 * x);
    temperature = temperatureOf(luminosity, radius);
  } else if (x < 1.1) {
    const f = (x - 1) / 0.1;
    if (mass >= 8) {
      stage = "supergiant";
      luminosity = Math.min(1e6, 1.5 * mainSequenceLuminosity(mass) * (0.9 + 0.3 * u));
      const hot = temperatureOf(mainSequenceLuminosity(mass), mainSequenceRadius(mass));
      // Crossing to the red; above ~40 M☉ they stay blue (Humphreys–Davidson limit).
      temperature = mass >= 40 ? 10000 + 15000 * v : f < 0.3 ? hot * (5000 / hot) ** (f / 0.3) : 3500 + 900 * v;
    } else {
      stage = "giant";
      if (mass < 2.2) {
        if (f < 0.8) {
          // Red-giant branch: most of the time low on it.
          luminosity = 2 * 10 ** (3 * (f / 0.8) ** 4);
          temperature = 5100 - 450 * Math.log10(luminosity / 2);
        } else if (f < 0.97) {
          // Red clump (core helium burning), M_V ≈ +0.8.
          luminosity = 45 * (0.8 + 0.4 * u);
          temperature = 4600 + 300 * v;
        } else {
          // Asymptotic giant branch, brief at its luminous tip.
          luminosity = 100 * 10 ** (1.7 * ((f - 0.97) / 0.03) ** 2);
          temperature = Math.max(3000, 4300 - 350 * Math.log10(luminosity / 100));
        }
      } else if (f < 0.2) {
        luminosity = mainSequenceLuminosity(mass) * (1.3 + 1.7 * f / 0.2);
        temperature = 8000 - 3000 * (f / 0.2);
      } else if (f < 0.97) {
        luminosity = 1.5 * mainSequenceLuminosity(mass) * (0.8 + 0.4 * u);
        // Blue loops reach hotter for heavier stars.
        temperature = mass > 5 && v < 0.35 ? 7000 + 5000 * u : 4500 + 1000 * v;
      } else {
        luminosity = Math.min(3e4, 3 * mainSequenceLuminosity(mass) * 10 ** ((f - 0.97) / 0.03));
        temperature = 3400 + 400 * v;
      }
    }
    radius = radiusOf(luminosity, temperature);
  } else {
    if (mass >= 8) return null;
    stage = "white-dwarf";
    massSolar = Math.min(1.35, 0.109 * mass + 0.394);
    const coolingGyr = Math.max(0.01, ageGyr - 1.1 * lifetime);
    luminosity = Math.min(1, 10 ** -1.9 * (coolingGyr / 0.1) ** -1.25);
    radius = 0.0126 * (massSolar / 0.6) ** (-1 / 3);
    temperature = temperatureOf(luminosity, radius);
  }
  return { stage, massSolar, temperatureK: temperature, luminositySolar: luminosity, radiusSolar: radius, absMagV: absoluteVisual(luminosity, temperature) };
}

/** mulberry32: a small, fast, repeatable generator. */
export function seededStream(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface PopulationStar extends EvolvedStar {
  ageGyr: number;
}

/**
 * A weighted sample of one population, binned by band. `fraction[b]` is the share of all stars
 * formed (by number) that are now in band b; draw() picks a star in a band by weight.
 */
export class PopulationPool {
  readonly fraction = new Float64Array(BAND_COUNT);
  /** Mean V-band luminosity (L☉) per star formed, for converting a galaxy's light to star numbers. */
  readonly meanVLuminosity: number;
  private readonly stars: PopulationStar[][] = Array.from({ length: BAND_COUNT }, () => []);
  private readonly cumulative: Float64Array[] = [];

  constructor(readonly id: PopulationId, samples = 20000, seed = 1) {
    const random = seededStream(seed * 7919 + id.length * 104729 + id.charCodeAt(0));
    const [a0, a1] = POPULATIONS[id].ageGyr;
    const lnRange = Math.log(MAX_MASS / MIN_MASS), lnHigh = Math.log(MAX_MASS / 3);
    const ageFloor = Math.max(a0, 0.001), lnAges = Math.log(a1 / ageFloor);
    const weights: number[][] = Array.from({ length: BAND_COUNT }, () => []);
    let total = 0, light = 0;
    for (let i = 0; i < samples; i++) {
      // Masses: half log-uniform over the whole range, half over 3–100 M☉ (luminous stars are rare).
      const lnMass = random() < 0.5 ? Math.log(MIN_MASS) + lnRange * random() : Math.log(3) + lnHigh * random();
      const mass = Math.exp(lnMass);
      const massDensity = 0.5 / lnRange + (mass >= 3 ? 0.5 / lnHigh : 0);
      // Ages: 40% uniform, 30% log-uniform (young, short-lived stars), 30% within the giant phase
      // of this mass where the population has one (giants are brief and bright).
      const lifetime = mainSequenceLifetimeGyr(mass);
      const g0 = Math.max(a0, lifetime), g1 = Math.min(a1, 1.1 * lifetime);
      const giants = g1 > g0;
      const pick = random(), spread = random();
      const age = pick < 0.4 || (!giants && pick >= 0.7) ? a0 + (a1 - a0) * spread
        : pick < 0.7 ? ageFloor * Math.exp(lnAges * spread) : g0 + (g1 - g0) * spread;
      const ageDensity = (giants ? 0.4 : 0.7) / (a1 - a0) + (age >= ageFloor ? 0.3 / (age * lnAges) : 0)
        + (giants && age >= g0 && age <= g1 ? 0.3 / (g1 - g0) : 0);
      const weight = (kroupaImf(mass) * mass) / massDensity / ((a1 - a0) * ageDensity);
      total += weight;
      const star = evolveStar(mass, age, random(), random());
      if (!star) continue;
      light += weight * 10 ** (-0.4 * (star.absMagV - 4.83));
      const band = bandOf(star.absMagV);
      if (band < 0) continue;
      this.stars[band].push({ ...star, ageGyr: age });
      weights[band].push(weight);
    }
    for (let band = 0; band < BAND_COUNT; band++) {
      const sum = weights[band].reduce((s, w) => s + w, 0);
      this.fraction[band] = sum / total;
      const cumulative = new Float64Array(weights[band].length);
      let running = 0;
      weights[band].forEach((w, k) => { running += w; cumulative[k] = running / (sum || 1); });
      this.cumulative.push(cumulative);
    }
    this.meanVLuminosity = light / total;
  }

  /** Number of distinct sample stars in a band. */
  size(band: number): number {
    return this.stars[band]?.length ?? 0;
  }

  /** A star from `band`, chosen by weight with u in [0, 1); null if the band is empty. */
  draw(band: number, u: number): PopulationStar | null {
    const cumulative = this.cumulative[band];
    if (!cumulative?.length) return null;
    let low = 0, high = cumulative.length - 1;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (cumulative[middle] < u) low = middle + 1; else high = middle;
    }
    return this.stars[band][low];
  }
}

const pools = new Map<PopulationId, PopulationPool>();

/** The shared pool for a population, built on first use (about 10 ms). */
export function populationPool(id: PopulationId): PopulationPool {
  let pool = pools.get(id);
  if (!pool) pools.set(id, pool = new PopulationPool(id));
  return pool;
}

/**
 * Build at most one missing shared pool per call, so the four (about 14 ms each) are spread over
 * the first frames instead of stalling one; true once all are ready.
 */
export function warmPopulationPools(): boolean {
  for (const id of Object.keys(POPULATIONS) as PopulationId[]) {
    if (pools.has(id)) continue;
    populationPool(id);
    return false;
  }
  return true;
}

/** Spectral class letter and luminosity class of a star, e.g. "K giant", "M dwarf", "white dwarf". */
export function stellarKind(temperatureK: number, stage: StarStage): string {
  if (stage === "white-dwarf") return "white dwarf";
  const letter = temperatureK >= 30000 ? "O" : temperatureK >= 10000 ? "B" : temperatureK >= 7500 ? "A" : temperatureK >= 6000 ? "F"
    : temperatureK >= 5200 ? "G" : temperatureK >= 3700 ? "K" : "M";
  if (stage === "supergiant") return `${letter} supergiant`;
  if (stage === "giant") return `${letter} giant`;
  return letter === "M" || letter === "K" ? `${letter} dwarf` : `${letter} main-sequence star`;
}
