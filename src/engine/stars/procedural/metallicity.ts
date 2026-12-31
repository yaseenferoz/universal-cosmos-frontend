import type { PopulationId } from "./stellarPopulation";

/**
 * Stellar metallicity ([Fe/H], dex) of stars without a measurement, and how it changes the odds
 * of giant planets. Planet formation by core accretion needs solids, and giant planets are far
 * commoner around metal-rich stars; small planets form at nearly any metallicity (Buchhave et
 * al. 2012, Nature 486, 375).
 *
 * The Milky Way, by population (a template for other galaxies):
 * - thin disk: −0.05 at the Sun's radius, σ 0.2 (the Geneva–Copenhagen survey; Casagrande et al.
 *   2011), with a radial gradient of −0.06 dex/kpc (Hayden et al. 2014; Genovali et al. 2014),
 *   held within −0.8 to +0.35;
 * - young thin disk: as the thin disk, σ 0.1 (young stars share the gas's metallicity);
 * - thick disk: −0.5, σ 0.25 (Bensby et al. 2014);
 * - bulge: 0.0, σ 0.35 (a broad, partly bimodal distribution; Zoccali et al. 2017).
 * Other galaxies: the same pattern shifted by their mean stellar metallicity from the stellar
 * mass–metallicity relation, [Fe/H] = −1.69 + 0.30 log10(M★ / 10^6 M☉) (Kirby et al. 2013, ApJ
 * 779, 102, continuous from dwarfs to massive galaxies), with the gradient scaled by their size.
 */

export interface GalaxyMetallicity {
  /** Mean stellar [Fe/H] of the whole galaxy (the mass–metallicity relation), dex. */
  meanDex: number;
  /** Thin-disk radial gradient, dex per kpc. */
  gradientDexPerKpc: number;
  /** Radius where the thin disk has its reference value (the Sun's, scaled), pc. */
  referenceRadiusPc: number;
}

/** Milky Way stellar mass (M☉) and the mean [Fe/H] the relation gives it. */
const MILKY_WAY_MASS = 5e10;
const MILKY_WAY_MEAN = kirbyMetallicity(MILKY_WAY_MASS);

/** Populations' means relative to the galaxy's mean (the Milky Way's values less its mean), and their spreads. */
const POPULATION: Record<PopulationId, { offset: number; sigma: number; gradient: boolean }> = {
  young: { offset: -0.05 - MILKY_WAY_MEAN, sigma: 0.1, gradient: true },
  disk: { offset: -0.05 - MILKY_WAY_MEAN, sigma: 0.2, gradient: true },
  thick: { offset: -0.5 - MILKY_WAY_MEAN, sigma: 0.25, gradient: false },
  bulge: { offset: 0 - MILKY_WAY_MEAN, sigma: 0.35, gradient: false },
};

/** Kirby et al. 2013 stellar mass–metallicity relation, held within −2.5 to +0.2 dex. */
export function kirbyMetallicity(stellarMassSolar: number): number {
  return Math.max(-2.5, Math.min(0.2, -1.69 + 0.3 * Math.log10(Math.max(stellarMassSolar, 1) / 1e6)));
}

export function milkyWayMetallicity(sunRadiusPc: number): GalaxyMetallicity {
  return { meanDex: MILKY_WAY_MEAN, gradientDexPerKpc: -0.06, referenceRadiusPc: sunRadiusPc };
}

/** Another galaxy from its stellar mass and disk radius (the Milky Way's 20 kpc disk with its 8.15 kpc reference). */
export function galaxyMetallicity(stellarMassSolar: number, radiusPc: number): GalaxyMetallicity {
  return { meanDex: kirbyMetallicity(stellarMassSolar), gradientDexPerKpc: (-0.06 * 20_000) / Math.max(radiusPc, 100), referenceRadiusPc: 0.41 * radiusPc };
}

/** Mean and spread of [Fe/H] for a population at a galaxy-frame cylindrical radius (pc). */
export function populationMetallicity(galaxy: GalaxyMetallicity, population: PopulationId, radiusPc: number): { mean: number; sigma: number } {
  const p = POPULATION[population];
  const mean = galaxy.meanDex + p.offset + (p.gradient ? (galaxy.gradientDexPerKpc * (radiusPc - galaxy.referenceRadiusPc)) / 1000 : 0);
  return { mean: p.gradient ? Math.max(-0.8 + galaxy.meanDex - MILKY_WAY_MEAN, Math.min(0.35, mean)) : mean, sigma: p.sigma };
}

/** One star's [Fe/H] from two uniform numbers (Box–Muller), held within ±3σ. */
export function drawMetallicity(spread: { mean: number; sigma: number }, u1: number, u2: number): number {
  const z = Math.sqrt(-2 * Math.log(Math.max(1 - u1, 1e-12))) * Math.cos(2 * Math.PI * u2);
  return spread.mean + spread.sigma * Math.max(-3, Math.min(3, z));
}

/** Solar-neighbourhood field: mean and spread of [Fe/H] of FGK dwarfs (Casagrande et al. 2011). */
export const FIELD_METALLICITY = { mean: -0.05, sigma: 0.2 } as const;

/**
 * Factor on a planet occurrence rate ∝ 10^(β [Fe/H]), normalised so the solar-neighbourhood field
 * averages 1 (the rates it multiplies are field averages): ⟨10^(βz)⟩ = 10^(βμ) exp((β ln10 σ)²/2).
 */
export function metallicityFactor(dex: number, exponent: number): number {
  const { mean, sigma } = FIELD_METALLICITY;
  const average = 10 ** (exponent * mean) * Math.exp((exponent * Math.LN10 * sigma) ** 2 / 2);
  return 10 ** (exponent * Math.max(-2.5, Math.min(0.6, dex))) / average;
}

/** Giant planets: occurrence ∝ M★ 10^(1.2 [Fe/H]) (Johnson et al. 2010, PASP 122, 905). */
export const GIANT_METALLICITY_EXPONENT = 1.2;
/** Hot Jupiters: ∝ 10^(2 [Fe/H]) (Fischer & Valenti 2005, ApJ 622, 1102). */
export const HOT_JUPITER_METALLICITY_EXPONENT = 2;

/**
 * A Gaia GSP-Phot [M/H] weighed against the field distribution: its errors are large (about 0.2–
 * 0.3 dex, with systematics; Andrae et al. 2023, A&A 674, A27), so the estimate is pulled toward
 * the field mean by σ_field² / (σ_field² + σ_meas²), with σ_meas = 0.25 dex.
 */
export function measuredMetallicity(gspPhotDex: number): number {
  const { mean, sigma } = FIELD_METALLICITY;
  const weight = sigma ** 2 / (sigma ** 2 + 0.25 ** 2);
  return mean + weight * (gspPhotDex - mean);
}
