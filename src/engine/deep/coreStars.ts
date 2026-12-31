/**
 * Illustrative stars around a galaxy's central black hole: a seeded sample of the brightest
 * stars of a population with a measured mass and density profile, not the real stars (which
 * are measured only for the S-stars). Approximations, documented in ASSET_SOURCES.md:
 *  - Dehnen (1993) density profile ρ ∝ r^−γ (r + a)^(γ − 4), truncated;
 *  - Kroupa initial mass function and the cluster population model (clusterPopulation.ts):
 *    turnoff, giants and remnants by age; about two stars per solar mass (mean mass 0.5 M☉);
 *  - the young stars near Sagittarius A* as a thin shell population with density ∝ r^−2.
 */
import { absoluteV, imfInverse, imfCount, livingMassLimit, massForCount, seededRandom, starAt, type PopulationSpec } from "./clusterPopulation";

export interface CorePopulation {
  /** Stellar mass of the modelled region, solar masses. */
  massSolar: number;
  /** Dehnen scale radius and inner slope γ; truncation radius (pc). */
  scalePc: number;
  innerSlope: number;
  truncationPc: number;
  logAge: number;
  metallicity: number;
}

/**
 * Milky Way nuclear star cluster: 2.5 × 10⁷ M☉ with a 4.2 pc effective radius (Schödel et al.
 * 2014, A&A 566, A47) and an inner cusp ρ ∝ r^−1.2 (Gallego-Cano et al. 2018, A&A 609, A26),
 * mostly old stars (~10 Gyr).
 */
export const NUCLEAR_CLUSTER: CorePopulation = { massSolar: 2.5e7, scalePc: 3, innerSlope: 1.2, truncationPc: 25, logAge: 10, metallicity: 0.2 };

/** Young massive stars within half a parsec of Sgr A* (~100 O and Wolf–Rayet stars, ~5 Myr; Lu et al. 2013). */
export const YOUNG_NUCLEAR_STARS = { count: 120, innerPc: 0.03, outerPc: 0.5, logAge: 6.7, lowMass: 15 } as const;

/**
 * M87's nucleus, illustrative: a Hernquist-like cusp (ρ ∝ r^−1 inside 1.5 kpc) with 3 × 10¹¹ M☉,
 * so that the black hole's sphere of influence (~250 pc) holds about its mass in stars, as it
 * should. Only the inner 30 pc are sampled: the stars bright enough to stand out against the
 * galaxy's glow from there.
 */
export const M87_CORE: CorePopulation = { massSolar: 3e11, scalePc: 1500, innerSlope: 1, truncationPc: 30, logAge: 10.1, metallicity: 0.2 };

export interface CoreSample {
  positions: Float32Array;
  absMag: Float32Array;
  temperatureK: Float32Array;
  count: number;
}

/** Radius enclosing fraction u of a Dehnen sphere's mass: M(<r) ∝ (r / (r + a))^(3 − γ). */
export function dehnenRadius(scalePc: number, slope: number, u: number): number {
  const w = u ** (1 / (3 - slope));
  return (scalePc * w) / Math.max(1 - w, 1e-12);
}

/** Fraction of a Dehnen sphere's mass within radius r. */
export function dehnenEnclosed(scalePc: number, slope: number, radiusPc: number): number {
  return (radiusPc / (radiusPc + scalePc)) ** (3 - slope);
}

function place(random: () => number, radius: number, positions: Float32Array, n: number): void {
  const z = random() * 2 - 1, phi = random() * Math.PI * 2, s = Math.sqrt(1 - z * z);
  positions[n * 3] = radius * s * Math.cos(phi);
  positions[n * 3 + 1] = radius * z;
  positions[n * 3 + 2] = radius * s * Math.sin(phi);
}

/** The `count` brightest living stars of the population (giants and the stars near the turnoff). */
export function sampleCoreStars(model: CorePopulation, count: number, seed: number, young?: typeof YOUNG_NUCLEAR_STARS): CoreSample {
  const random = seededRandom(seed);
  const extra = young?.count ?? 0;
  const positions = new Float32Array((count + extra) * 3), absMag = new Float32Array(count + extra), temperatureK = new Float32Array(count + extra);
  const spec: PopulationSpec = { kind: "globular", logAge: model.logAge, metallicity: model.metallicity };
  const top = livingMassLimit(model.logAge);
  // Stars within the truncation radius, about two per solar mass.
  const truncation = dehnenEnclosed(model.scalePc, model.innerSlope, model.truncationPc);
  const total = (model.massSolar * truncation) / 0.5;
  const low = massForCount(total, count, top);
  const span = imfCount(low, top);
  let n = 0;
  for (let i = 0; i < count; i++) {
    const star = starAt(imfInverse(low, random() * span), spec, random);
    if (!star) continue;
    place(random, dehnenRadius(model.scalePc, model.innerSlope, Math.max(1e-9, random() * truncation)), positions, n);
    absMag[n] = absoluteV(star.luminosity, star.temperatureK);
    temperatureK[n] = star.temperatureK;
    n++;
  }
  if (young) {
    const youngSpec: PopulationSpec = { kind: "open", logAge: young.logAge, metallicity: 0 };
    const youngTop = livingMassLimit(young.logAge);
    const youngSpan = imfCount(young.lowMass, youngTop);
    for (let i = 0; i < young.count; i++) {
      const star = starAt(imfInverse(young.lowMass, random() * youngSpan), youngSpec, random);
      if (!star) continue;
      // Density ∝ r^−2: radius uniform between the inner and outer edge.
      place(random, young.innerPc + (young.outerPc - young.innerPc) * random(), positions, n);
      absMag[n] = absoluteV(star.luminosity, star.temperatureK);
      temperatureK[n] = star.temperatureK;
      n++;
    }
  }
  return { positions: positions.subarray(0, n * 3), absMag: absMag.subarray(0, n), temperatureK: temperatureK.subarray(0, n), count: n };
}
