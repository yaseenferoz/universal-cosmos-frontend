/**
 * Can a rocky planet keep an atmosphere, and which climate would it then have? Both questions
 * are answered from measured quantities (mass, radius, starlight, the host's temperature and
 * luminosity) with published empirical laws, since no rocky exoplanet's air has been mapped:
 *
 * - The cosmic shoreline (Zahnle & Catling 2017, ApJ 843, 122): in the Solar System, bodies with
 *   atmospheres and bodies without are divided by a line I ∝ v_esc⁴ (I: starlight received,
 *   v_esc: escape velocity). The paper draws it "by eye" without a number; here it passes
 *   through Mars (0.431 × Earth's sunlight, 5.03 km/s), the "nearly airless" world on the line,
 *   with Ganymede, Io and Callisto. Within a factor of 2 of it a planet holds a thin atmosphere at
 *   most; the Solar System's thick atmospheres (Venus, Earth, Titan) sit well inside, and the
 *   airless Moon, Mercury and Europa well outside.
 * - X-rays and UV drive the loss. The same paper's XUV shoreline has the same slope, with
 *   L_XUV ∝ L★^0.4 (its eq. 27), so a planet of a dim star gets I_XUV = I (L★/L☉)^−0.6: a planet
 *   of TRAPPIST-1 receives about 90 times more XUV than one of the Sun at the same warmth. JWST
 *   finds no thick atmospheres on the hot rocky planets of M dwarfs measured so far, as this
 *   predicts. Its uncertainty is large (a factor of about 3 in the XUV history alone), and a later
 *   fit to JWST results finds a steeper line (Berta-Thompson et al. 2025): so verdicts near the
 *   line are marked uncertain.
 * - Climate from the habitable-zone limits of Kopparapu et al. 2014 (ApJL 787, L29), which
 *   depend on the star's temperature (2600–7200 K) and, for the inner edge, on the planet's mass:
 *   beyond the runaway-greenhouse limit oceans boil into a Venus-like greenhouse; inside the
 *   maximum-greenhouse limit even a thick CO₂ atmosphere cannot keep water liquid.
 */

/** Escape velocity of Earth (km/s); v_esc scales as √(M/R). */
export const EARTH_ESCAPE_KMS = 11.186;
/** Mars: insolation (× Earth's) and escape velocity (km/s), the anchor of the shoreline. */
const MARS_INSOLATION = 0.431;
const MARS_ESCAPE_KMS = 5.03;
/** Shoreline insolation per (km/s)⁴. */
export const SHORELINE_PER_KMS4 = MARS_INSOLATION / MARS_ESCAPE_KMS ** 4;
/** How far from the line (as a ratio of insolation) the verdict counts as clear. */
const SHORELINE_MARGIN = 2;
const SOLAR_TEMPERATURE_K = 5772;

export function escapeVelocityKms(massEarth: number, radiusEarth: number): number {
  return EARTH_ESCAPE_KMS * Math.sqrt(massEarth / radiusEarth);
}

/** Starlight (× Earth's) at which a body with this escape velocity sits on the shoreline. */
export function shorelineInsolation(escapeKms: number): number {
  return SHORELINE_PER_KMS4 * escapeKms ** 4;
}

/** X-ray and UV received, relative to Earth's from the Sun (Zahnle & Catling 2017, eq. 27). */
export function xuvInsolation(insolationEarth: number, luminositySolar: number): number {
  return insolationEarth * Math.max(luminositySolar, 1e-6) ** -0.6;
}

type Coefficients = readonly [number, number, number, number, number];
/** Kopparapu et al. 2014, Table 1: S_eff = S☉ + aT + bT² + cT³ + dT⁴ with T = T★ − 5780 K. */
const RUNAWAY_GREENHOUSE: readonly (readonly [number, Coefficients])[] = [
  [0.1, [0.99, 1.209e-4, 1.404e-8, -7.418e-12, -1.713e-15]],
  [1, [1.107, 1.332e-4, 1.58e-8, -8.308e-12, -1.931e-15]],
  [5, [1.188, 1.433e-4, 1.707e-8, -8.968e-12, -2.084e-15]],
];
/** The same for all planet masses. */
const MAXIMUM_GREENHOUSE: Coefficients = [0.356, 6.171e-5, 1.698e-9, -3.198e-12, -5.575e-16];

function effectiveFlux([s, a, b, c, d]: Coefficients, starK: number): number {
  const t = Math.min(7200, Math.max(2600, starK)) - 5780;
  return s + a * t + b * t ** 2 + c * t ** 3 + d * t ** 4;
}

export interface HabitableZone {
  /** Runaway-greenhouse limit (× Earth's starlight): more than this boils the oceans. */
  inner: number;
  /** Maximum-greenhouse limit: less than this freezes them. */
  outer: number;
}

/**
 * Conservative habitable-zone limits for a star and planet mass. The inner edge is interpolated in
 * log mass between the published 0.1, 1 and 5 M⊕ fits and held beyond them.
 */
export function habitableZone(starK: number, massEarth: number): HabitableZone {
  const logMass = Math.log10(Math.min(5, Math.max(0.1, massEarth)));
  const [low, high] = logMass < 0 ? [RUNAWAY_GREENHOUSE[0], RUNAWAY_GREENHOUSE[1]] : [RUNAWAY_GREENHOUSE[1], RUNAWAY_GREENHOUSE[2]];
  const f = (logMass - Math.log10(low[0])) / (Math.log10(high[0]) - Math.log10(low[0]));
  const inner = effectiveFlux(low[1], starK) + f * (effectiveFlux(high[1], starK) - effectiveFlux(low[1], starK));
  return { inner, outer: effectiveFlux(MAXIMUM_GREENHOUSE, starK) };
}

/** "kept": well inside the line; "thin": within a factor 2 of it (as Mars); "lost": well outside. */
export type Retention = "kept" | "thin" | "lost";
/** Where the starlight puts it against the habitable-zone limits. */
export type ClimateZone = "beyond-runaway" | "temperate" | "beyond-maximum-greenhouse";

export interface AtmosphereVerdict {
  escapeKms: number;
  /** Starlight received (× Earth's). */
  insolation: number;
  /** X-ray and UV received (× Earth's from the Sun). */
  xuvInsolation: number;
  /** Starlight at the shoreline for this escape velocity. */
  shoreline: number;
  /** XUV received over the shoreline value: below 1, the planet can keep an atmosphere. */
  ratio: number;
  retention: Retention;
  zone: HabitableZone;
  climate: ClimateZone;
  /** Mass used: measured, minimum, or estimated from the radius. */
  massEarth: number;
  massFrom: "measured" | "minimum" | "estimated";
}

export interface RockyPlanetInput {
  massEarth: number;
  massFrom: AtmosphereVerdict["massFrom"];
  radiusEarth: number;
  insolation: number;
  starK?: number;
  luminositySolar?: number;
}

export function atmosphereVerdict(input: RockyPlanetInput): AtmosphereVerdict {
  const starK = input.starK ?? SOLAR_TEMPERATURE_K;
  const luminosity = input.luminositySolar ?? 1;
  const escapeKms = escapeVelocityKms(input.massEarth, input.radiusEarth);
  const shoreline = shorelineInsolation(escapeKms);
  const xuv = xuvInsolation(input.insolation, luminosity);
  const ratio = xuv / shoreline;
  const retention: Retention = ratio * SHORELINE_MARGIN < 1 ? "kept" : ratio <= SHORELINE_MARGIN ? "thin" : "lost";
  const zone = habitableZone(starK, input.massEarth);
  const climate: ClimateZone = input.insolation > zone.inner ? "beyond-runaway" : input.insolation < zone.outer ? "beyond-maximum-greenhouse" : "temperate";
  return { escapeKms, insolation: input.insolation, xuvInsolation: xuv, shoreline, ratio, retention, zone, climate,
    massEarth: input.massEarth, massFrom: input.massFrom };
}
