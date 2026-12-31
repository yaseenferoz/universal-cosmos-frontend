import type { Exoplanet, PlanetarySystem } from "../../data/stars/exoplanets";
import { planetObservation, type PlanetObservation } from "../../data/stars/observedExoplanets";
import { SOLAR_TEMPERATURE_K } from "./stellarPhysics";
import { hexToLinear } from "../../data/surfaceProfiles";
import { atmosphereVerdict, type AtmosphereVerdict } from "./atmosphereRetention";
import {
  between, colours, FROSTED, giantPalette, GREENHOUSE, LAVA, LAVA_AIR, neptunePalette, pick, RAYLEIGH_HAZE, ROCK, SCORCHED,
  subNeptunePalette, WEATHERED, type Rgb,
} from "./planetPalettes";

const AU_PER_SOLAR_RADIUS = 695_700 / 149_597_870.7;
/** Jupiter's equatorial radius in Earth radii (71,492 / 6,378 km). */
const JUPITER_RADIUS_EARTH = 11.21;

/**
 * Exoplanet size and appearance. No exoplanet has been imaged as a resolved disk, so the globe
 * is drawn from what is measured (size, mass, starlight, the host star, and for a few planets
 * their albedo, colour or atmosphere: data/stars/observedExoplanets) with published physics for
 * the rest; surface patterns are illustrative.
 * - Radius from the archive, else from mass with the Chen & Kipping 2017 (ApJ 834:17)
 *   power laws. Directly imaged planets without either are young giants: drawn at Jupiter's size.
 * - Rocky below 1.75 R⊕ (the radius valley, Fulton et al. 2017), or up to 2.5 R⊕ when a
 *   measured mass and radius give at least 70% of the density of an Earth-like rock/iron
 *   composition (R ≈ M^0.27, Zeng et al. 2016); sub-Neptune to 4 R⊕, Neptune-like to 8 R⊕,
 *   giant above. Near the valley (1.5–1.75 R⊕) a planet may still hold a gas envelope.
 * - Whether a rocky planet keeps an atmosphere follows the cosmic shoreline, counting its star's
 *   X-ray and UV output; its climate follows the habitable-zone limits (atmosphereRetention.ts).
 *   Airless rock is cratered; a temperate world with air is drawn with white water clouds and a
 *   blue Rayleigh limb, one past the runaway-greenhouse limit with a Venus-like cloud deck, one
 *   past the maximum-greenhouse limit frozen. Measured "no thick atmosphere" results win over
 *   the estimate. From T_eq ≥ 1000 K the substellar point (√2 T_eq ≥ 1400 K) is above basalt's
 *   melting range, so a bare dayside is likely molten.
 * - Giant colours follow Sudarsky, Burrows & Hubeny 2000 classes by atmospheric temperature:
 *   ammonia clouds (< 150 K), water clouds (< 350 K), cloud-free blue (< 800 K), alkali-metal
 *   dark (< 1400 K), silicate clouds (hotter).
 * - Thermal glow is computed, not painted: Planck emission at the local temperature, in the
 *   same units as the reflected starlight (see thermalModel). Young, directly imaged giants add
 *   the heat of their own contraction: for them the archive's temperature is the effective
 *   temperature fitted to their measured luminosity, not an equilibrium one.
 * Within a class, colours, bands, craters and storms vary with a seed from the planet's name,
 * so each planet looks different and the same planet looks the same everywhere.
 */
export type PlanetKind = "lava" | "hot-rocky" | "rocky" | "cold-rocky" | "temperate" | "greenhouse" | "sub-neptune" | "neptune" | "giant";

export interface PlanetLook {
  kind: PlanetKind;
  /** Short human description of the class. */
  label: string;
  /** Mean reflectance (linear RGB): markers, brightness in other planets' skies, the landing's colour. */
  base: Rgb;
  /** Darker terrain or belts (linear RGB). */
  band: Rgb;
  /** Bright ejecta and highlands; a storm's colour on giants (linear RGB). */
  accent: Rgb;
  /** A cloud deck (latitude bands) rather than a solid surface (terrain, craters). */
  clouds: boolean;
  /** Belt–zone contrast 0..1. */
  banded: number;
  /** Belt–zone pairs from pole to pole. */
  bands: number;
  /** Eddies and wind shear along the bands, 0..1. */
  turbulence: number;
  /** Impact-crater density 0..1. */
  craters: number;
  /** Rocky worlds with air: fraction of the disk under white water- or CO₂-ice clouds, 0..1. */
  cloudCover: number;
  /** Frost cover 0..1: 0 none, about 0.3 polar caps, 1 global. */
  frost: number;
  /** A long-lived storm oval: strength 0..1, latitude in radians. */
  spot: number;
  spotLatitude: number;
  /** Vertical optical depth of haze above the surface or cloud deck (0: airless). */
  haze: number;
  /** Colour of the light the haze scatters (linear RGB). */
  hazeColor: Rgb;
  /** Day–night heat redistribution ε: 0 none (airless rock), 1 the same temperature everywhere. */
  redistribution: number;
  /** Relative temperature contrast of a lava world's crust (cooler plates, hotter cracks). */
  crust: number;
  /** Heat of its own (young giants), as the effective temperature it alone would give (K); 0 none. */
  internalK: number;
  /** "envelope": hydrogen-rich (no surface); otherwise a rocky world's air, as drawn. */
  atmosphere: "none" | "thin" | "thick" | "envelope";
  /** Per-planet pattern seed, 0..1. */
  seed: number;
}

export interface PlanetSize {
  radiusEarth: number;
  /** "assumed-giant": a directly imaged planet with no radius or mass, drawn at Jupiter's radius. */
  from: "archive" | "archive-calculated" | "mass-relation" | "assumed-giant" | "unknown";
}

/** Whether the class has a solid surface to land on (otherwise a descent flies above clouds). */
export function hasSurface(kind: PlanetKind): boolean {
  return kind === "lava" || kind === "hot-rocky" || kind === "rocky" || kind === "cold-rocky" || kind === "temperate" || kind === "greenhouse";
}

/** Chen & Kipping 2017 mean mass–radius relation (Earth units). */
export function radiusFromMass(massEarth: number): number {
  if (massEarth < 2.04) return massEarth ** 0.279;
  if (massEarth < 132) return 0.808 * massEarth ** 0.589;
  return 17.74 * massEarth ** -0.044;
}

export function planetSize(planet: Exoplanet): PlanetSize {
  if (planet.radiusEarth !== undefined)
    return { radiusEarth: planet.radiusEarth, from: planet.radiusCalculated ? "archive-calculated" : "archive" };
  if (planet.massEarth !== undefined) return { radiusEarth: radiusFromMass(planet.massEarth), from: "mass-relation" };
  // Direct imaging detects only the glow of young giants (no rocky planet is bright enough).
  if (planet.method === "Imaging") return { radiusEarth: JUPITER_RADIUS_EARTH, from: "assumed-giant" };
  return { radiusEarth: 1, from: "unknown" };
}

/** Mass estimate from radius (inverse of the Chen & Kipping 2017 relation), Earth masses. */
export function massFromRadius(radiusEarth: number): number {
  if (radiusEarth < 1.23) return radiusEarth ** (1 / 0.279);
  if (radiusEarth < 14.3) return (radiusEarth / 0.808) ** (1 / 0.589);
  return 318; // Giants: radius barely depends on mass; Jupiter's mass is the typical value.
}

/**
 * Most mass (Earth masses) a pure-iron planet of this radius holds: R ≈ 0.77 M^0.27 (Earth
 * units), a fit to iron-planet models (Zeng et al. 2016). The archive's composite table can pair
 * a radius and a mass from different studies; a mass well above this cannot belong to that radius.
 */
export function ironMassLimit(radiusEarth: number): number {
  return (radiusEarth / 0.77) ** (1 / 0.27);
}

/** Host luminosity (L☉): the archive's, else from radius and temperature (L = R² (T/T☉)⁴). */
export function hostLuminosity(system: Pick<PlanetarySystem, "logLuminosity" | "radiusSolar" | "temperatureK">): number | undefined {
  if (system.logLuminosity !== undefined) return 10 ** system.logLuminosity;
  if (system.radiusSolar !== undefined && system.temperatureK !== undefined) return system.radiusSolar ** 2 * (system.temperatureK / SOLAR_TEMPERATURE_K) ** 4;
  return undefined;
}

/** Starlight received (× Earth's): the archive's, else luminosity / a². */
export function insolationOf(planet: Exoplanet, system: Pick<PlanetarySystem, "logLuminosity" | "radiusSolar" | "temperatureK">, semiMajorAxisAu?: number): number | undefined {
  if (planet.insolationEarth !== undefined) return planet.insolationEarth;
  const a = semiMajorAxisAu ?? planet.semiMajorAxisAu;
  const luminosity = hostLuminosity(system);
  return a === undefined || a <= 0 || luminosity === undefined ? undefined : luminosity / a ** 2;
}

/**
 * Equilibrium temperature (K, zero albedo, full redistribution): the archive value, else from
 * insolation (278.6 K × S^¼), else from the host's temperature and radius and the orbit. For
 * directly imaged planets the archive's value is an effective temperature instead (see
 * describePlanet, which separates the two).
 */
export function equilibriumTemperature(planet: Exoplanet, system: Pick<PlanetarySystem, "temperatureK" | "radiusSolar">, semiMajorAxisAu?: number): number | undefined {
  if (planet.equilibriumK !== undefined) return planet.equilibriumK;
  if (planet.insolationEarth !== undefined) return 278.6 * planet.insolationEarth ** 0.25;
  const a = semiMajorAxisAu ?? planet.semiMajorAxisAu;
  if (a === undefined || a <= 0) return undefined;
  // T_eq = T★ √(R★ / 2a); a Sun-like host when the archive lists neither.
  const radiusAu = (system.radiusSolar ?? 1) * AU_PER_SOLAR_RADIUS;
  return (system.temperatureK ?? SOLAR_TEMPERATURE_K) * Math.sqrt(radiusAu / (2 * a));
}

/**
 * Bulk density relative to an Earth-like composition of the same mass (Zeng et al. 2016,
 * R ≈ M^0.27), when both mass and radius are measured; otherwise undefined.
 */
export function rockDensityRatio(planet: Exoplanet): number | undefined {
  if (planet.massEarth === undefined || planet.massKind !== "mass" || planet.radiusEarth === undefined || planet.radiusCalculated) return undefined;
  return planet.massEarth / planet.radiusEarth ** 3 / planet.massEarth ** (1 - 3 * 0.27);
}

/** FNV-1a hash of a name, as 0..1: the same planet gets the same pattern everywhere. */
export function planetSeed(name: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < name.length; i++) {
    hash ^= name.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) / 4294967296;
}

/** Mulberry32 pseudo-random stream (0..1) from a 0..1 seed: the same seed gives the same sequence. */
export function seededStream(seed: number): () => number {
  let state = Math.floor(seed * 4294967296) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Giants' day–night temperature contrast grows with irradiation (Komacek & Showman 2016): near
 * uniform below 1000 K, strong for ultra-hot Jupiters.
 */
function giantRedistribution(t: number): number {
  return Math.min(0.8, Math.max(0.2, 0.8 - ((t - 1000) / 1500) * 0.6));
}

/** What a planet's setting adds to its size and temperature (describePlanet fills it in). */
export interface LookEnvironment {
  /** Rocky planets: the cosmic-shoreline and climate estimate. Without it, rock is drawn airless. */
  atmosphere?: AtmosphereVerdict;
  /** Measured evidence about a rocky planet's atmosphere: wins over the estimate. */
  observedAtmosphere?: PlanetObservation["atmosphere"];
  /** Heat of its own (K): young, directly imaged giants. */
  internalK?: number;
}

/** Below 1.75 R⊕, or up to 2.5 R⊕ when the measured density is at least 70% of Earth-like rock. */
export function isRockySize(radiusEarth: number, densityRatio?: number): boolean {
  return radiusEarth < 1.75 || (radiusEarth < 2.5 && densityRatio !== undefined && densityRatio >= 0.7);
}

function rockyAir(environment: LookEnvironment): PlanetLook["atmosphere"] {
  if (environment.observedAtmosphere === "no-thick") return "none";
  if (environment.observedAtmosphere === "likely" || environment.observedAtmosphere === "tentative") return "thick";
  const retention = environment.atmosphere?.retention;
  return retention === "kept" ? "thick" : retention === "thin" ? "thin" : "none";
}

/** Airless and thin-air labels say how that was decided. */
function airSuffix(environment: LookEnvironment): string {
  if (environment.observedAtmosphere === "no-thick") return ", no thick atmosphere (measured)";
  const retention = environment.atmosphere?.retention;
  return retention === "lost" ? ", likely airless" : retention === "thin" ? ", thin atmosphere at most" : "";
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

function rockyLook(t: number, rng: () => number, seed: number, environment: LookEnvironment): PlanetLook {
  const bare = { clouds: false, banded: 0, bands: 0, turbulence: 0, spot: 0, spotLatitude: 0, haze: 0, redistribution: 0, crust: 0, cloudCover: 0, internalK: 0, seed };
  const air = rockyAir(environment);
  if (air === "thick") {
    const tentative = environment.observedAtmosphere === "tentative" ? " (atmosphere tentative)" : "";
    const thick = { ...bare, atmosphere: "thick" as const };
    if (t >= 1000)
      return { ...thick, ...colours(LAVA_AIR, rng), kind: "lava", label: `Lava world under an outgassed atmosphere${tentative}`, craters: 0, frost: 0,
        crust: between(rng, 0.07, 0.13), haze: 0.3, redistribution: 0.35 };
    const climate = environment.atmosphere?.climate ?? "temperate";
    if (climate === "beyond-runaway")
      return { ...thick, ...colours(pick(GREENHOUSE, rng), rng), kind: "greenhouse", label: `Greenhouse world past the runaway limit, Venus-like clouds${tentative}`,
        clouds: true, craters: 0, frost: 0, banded: between(rng, 0.06, 0.14), bands: Math.round(between(rng, 3, 5)), turbulence: between(rng, 0.15, 0.3),
        haze: 0.35, redistribution: 0.9 };
    if (climate === "beyond-maximum-greenhouse")
      return { ...thick, ...colours(pick(FROSTED, rng), rng), hazeColor: hexToLinear("#c4d4ea"), kind: "cold-rocky",
        label: `Frozen rocky world that can keep an atmosphere${tentative}`, craters: between(rng, 0.05, 0.15),
        frost: 0.6 + 0.35 * clamp01((230 - t) / 100), cloudCover: between(rng, 0.1, 0.25), haze: between(rng, 0.06, 0.1), redistribution: 0.5 };
    // Erosion and resurfacing remove most craters where there is air and weather, as on Earth.
    return { ...thick, ...colours(pick(WEATHERED, rng), rng), hazeColor: hexToLinear(RAYLEIGH_HAZE), kind: "temperate",
      label: `Temperate rocky world that can keep an atmosphere${tentative}`, craters: between(rng, 0.03, 0.12),
      frost: clamp01((285 - t) / 110) * 0.4, cloudCover: between(rng, 0.4, 0.65), haze: between(rng, 0.2, 0.28), redistribution: 0.7 };
  }
  const suffix = airSuffix(environment);
  // A thin atmosphere (as on Mars): faint dusty haze, fewer fresh craters.
  const thin = air === "thin";
  const veil = (look: PlanetLook): PlanetLook => (thin ? { ...look, haze: 0.04, hazeColor: look.accent, craters: look.craters * 0.6, redistribution: 0.05 } : look);
  const airless = { ...bare, atmosphere: air };
  if (t >= 1000)
    return veil({ ...airless, ...colours(LAVA, rng), kind: "lava", label: `Lava world (dayside likely molten)${suffix}`, craters: 0.15, frost: 0, crust: between(rng, 0.07, 0.13) });
  if (t >= 500)
    return veil({ ...airless, ...colours(pick(SCORCHED, rng), rng), kind: "hot-rocky", label: `Hot rocky planet${suffix}`, craters: between(rng, 0.4, 0.9), frost: 0 });
  if (t >= 180)
    // Below about 280 K, frost can survive in polar cold traps.
    return veil({ ...airless, ...colours(pick(ROCK, rng), rng), kind: "rocky", label: `Rocky planet${suffix}`,
      craters: between(rng, 0.5, 1), frost: clamp01((280 - t) / 100) * 0.35 });
  return veil({ ...airless, ...colours(pick(FROSTED, rng), rng), kind: "cold-rocky", label: `Cold rocky planet${suffix}`,
    craters: between(rng, 0.5, 1), frost: 0.45 + 0.5 * clamp01((180 - t) / 120) });
}

export function planetLook(radiusEarth: number, equilibriumK: number | undefined, massEarth?: number, densityRatio?: number, seed = 0,
  environment: LookEnvironment = {}): PlanetLook {
  const rng = seededStream(seed);
  if (isRockySize(radiusEarth, densityRatio)) return rockyLook(equilibriumK ?? 300, rng, seed, environment);
  // Envelopes: the chemistry follows the atmosphere's temperature, starlight and internal heat
  // together (T⁴ = T_eq⁴ + T_int⁴).
  const internalK = environment.internalK ?? 0;
  const t = ((equilibriumK ?? (internalK > 0 ? 0 : 300)) ** 4 + internalK ** 4) ** 0.25;
  const deck = { clouds: true, craters: 0, frost: 0, crust: 0, cloudCover: 0, internalK, atmosphere: "envelope" as const, seed };
  if (radiusEarth < 4)
    return { ...deck, ...colours(subNeptunePalette(t, rng), rng), kind: "sub-neptune", label: "Sub-Neptune (likely thick hydrogen or steam envelope)",
      banded: between(rng, 0.15, 0.35), bands: Math.round(between(rng, 3, 6)), turbulence: between(rng, 0.3, 0.6), spot: 0, spotLatitude: 0,
      haze: between(rng, 0.35, 0.5), redistribution: 0.5 };
  if (radiusEarth < 8) {
    const spot = rng() < 0.35 ? between(rng, 0.6, 0.9) : 0;
    return { ...deck, ...colours(neptunePalette(t, rng), rng), kind: "neptune", label: "Neptune-like planet",
      banded: between(rng, 0.25, 0.45), bands: Math.round(between(rng, 4, 8)), turbulence: between(rng, 0.3, 0.6),
      spot, spotLatitude: between(rng, -0.6, -0.25), haze: 0.25, redistribution: 0.5 };
  }
  const massive = massEarth !== undefined && massEarth > 4100 ? " (near brown-dwarf mass)" : "";
  const label = internalK > (equilibriumK ?? 0)
    ? internalK >= 500 ? `Young giant glowing with its own heat (≈ ${Math.round(internalK)} K)` : `Giant warmed by its own heat (≈ ${Math.round(internalK)} K)`
    : t < 150 ? "Gas giant with ammonia clouds" : t < 350 ? "Gas giant with water clouds" : t < 800 ? "Warm giant, cloud-free blue sky"
      : t < 1400 ? "Hot Jupiter, dark alkali-metal atmosphere" : "Very hot Jupiter with silicate clouds";
  const ammonia = t < 150;
  const spotChance = ammonia ? 0.55 : t < 350 ? 0.3 : 0.15;
  const spot = rng() < spotChance ? between(rng, 0.6, 1) : 0;
  return { ...deck, ...colours(giantPalette(t, rng), rng), kind: "giant", label: `${label}${massive}`,
    banded: ammonia ? between(rng, 0.55, 0.85) : between(rng, 0.25, 0.45),
    // Hot Jupiters: a broad equatorial jet rather than many belts.
    bands: Math.round(ammonia ? between(rng, 6, 11) : t >= 800 ? between(rng, 3, 5) : between(rng, 4, 9)), turbulence: ammonia ? between(rng, 0.5, 1) : between(rng, 0.3, 0.6),
    spot, spotLatitude: (rng() < 0.5 ? -1 : 1) * between(rng, 0.25, 0.6), haze: between(rng, 0.12, 0.2), redistribution: giantRedistribution(t) };
}

/** Second radiation constant hc/k (m·K). */
const C2 = 0.0143877735;
/**
 * Planck radiance at three effective wavelengths reproduces the CIE 1931-weighted linear sRGB of a
 * blackbody (blackbodyLinearRgb before normalising) within 3% (red) and 14% (green) from 1000 to
 * 7000 K, and 9% (blue) above 2300 K; cooler than that, blue is negligible.
 */
const THERMAL_WAVELENGTH_M: Rgb = [627e-9, 532e-9, 424e-9];
const THERMAL_WEIGHT: Rgb = [26.04, 22.53, 21.28];

/** Blackbody radiance as linear sRGB, unnormalised (arbitrary but fixed units). */
export function blackbodyRadianceRgb(temperatureK: number): Rgb {
  return THERMAL_WAVELENGTH_M.map((lambda, i) => (temperatureK > 0
    ? THERMAL_WEIGHT[i] / (lambda ** 5 * Math.expm1(Math.min(C2 / (lambda * temperatureK), 700))) : 0)) as Rgb;
}

/**
 * Local temperature where the star stands at zenith cosine μ: T⁴ = T_ss⁴ [(1 − ε) max(μ, 0) + ε/4].
 * ε = 1 gives T_eq everywhere; ε = 0 gives bare rock's T_ss μ^¼ by day and no heat at night.
 */
export function localTemperature(substellarK: number, mu: number, redistribution: number): number {
  return substellarK * ((1 - redistribution) * Math.max(mu, 0) + redistribution / 4) ** 0.25;
}

export interface ThermalModel {
  /** Substellar temperature with no redistribution, zero albedo: T★ √(R★/a) = √2 T_eq (K). */
  substellarK: number;
  /** Per channel, emission = scale / (exp(exponent / T) − 1) in the shader's reflected-light units. */
  scale: Rgb;
  exponent: Rgb;
}

/**
 * Thermal emission in the units the planet shader uses for reflected light: reflectance × the
 * star's colour (normalised to its brightest channel) × displayGain. Reflected radiance is
 * A μ B★ (R★/a)², thermal radiance B(T), and (R★/a)² = 4 (T_eq/T★)⁴ for the zero-albedo,
 * full-redistribution T_eq. So a lava world's glow and its sunlit rock keep their true ratio.
 */
export function thermalModel(equilibriumK: number | undefined, starK: number, displayGain = 1.6): ThermalModel | null {
  if (equilibriumK === undefined || !(equilibriumK > 0) || !(starK > 0)) return null;
  const peak = Math.max(...blackbodyRadianceRgb(starK));
  const dilution = 4 * (equilibriumK / starK) ** 4;
  return {
    substellarK: Math.SQRT2 * equilibriumK,
    scale: THERMAL_WAVELENGTH_M.map((lambda, i) => (displayGain * THERMAL_WEIGHT[i]) / (lambda ** 5 * peak * dilution)) as Rgb,
    exponent: THERMAL_WAVELENGTH_M.map((lambda) => C2 / lambda) as Rgb,
  };
}

/**
 * Thermal emission for a landing's ground, in the exploration renderer's units: a directional
 * light of `intensity` × `lightColor` gives a diffuse radiance A μ intensity lightColor / π. As for
 * the globe (thermalModel), reflected radiance is A μ B★ (R★/a)² and thermal radiance B(T), with
 * (R★/a)² = 4 (T_eq/T★)⁴, so glowing lava and sunlit rock keep their true ratio.
 */
export function groundThermalModel(equilibriumK: number | undefined, starK: number, lightColor: readonly number[], intensity = 3.1): ThermalModel | null {
  if (equilibriumK === undefined || !(equilibriumK > 0) || !(starK > 0)) return null;
  const star = blackbodyRadianceRgb(starK);
  const dilution = 4 * (equilibriumK / starK) ** 4;
  return {
    substellarK: Math.SQRT2 * equilibriumK,
    scale: THERMAL_WAVELENGTH_M.map((lambda, i) => ((intensity / Math.PI) * lightColor[i] * THERMAL_WEIGHT[i]) / (lambda ** 5 * star[i] * dilution)) as Rgb,
    exponent: THERMAL_WAVELENGTH_M.map((lambda) => C2 / lambda) as Rgb,
  };
}

/**
 * Display exposure for a planet that shines by its own heat. Exposure is otherwise set for
 * reflected light, and a young giant tens of AU from its star emits far more than it reflects
 * (HR 8799 b: about 40 times more in red light), so it would clip to a colourless disk. As the
 * eye adapts to the glow, the frame is scaled so the glow's brightest channel stays below 0.8,
 * which keeps the colour of its temperature; the reflected light then fades in proportion.
 */
export function glowExposure(look: Pick<PlanetLook, "internalK">, thermal: ThermalModel | null): number {
  if (!thermal || !(look.internalK > 0)) return 1;
  const peak = Math.max(...thermalEmission(thermal, look.internalK));
  return peak > 0.8 ? 0.8 / peak : 1;
}

/** The shader's thermal emission at a temperature (for tests and CPU-side checks). */
export function thermalEmission(model: ThermalModel, temperatureK: number): Rgb {
  return model.scale.map((s, i) => s / Math.expm1(Math.min(model.exponent[i] / Math.max(temperatureK, 1), 80))) as Rgb;
}

export interface PlanetDescription {
  size: PlanetSize;
  /** Equilibrium temperature from its star's light (K). */
  equilibriumK: number | undefined;
  /** Young, directly imaged planets: effective temperature fitted to their measured luminosity (K). */
  effectiveK?: number;
  look: PlanetLook;
  /** Rocky planets: can it keep an atmosphere, and its place against the habitable-zone limits. */
  atmosphere?: AtmosphereVerdict;
  /** Published measurements of this planet's light or air. */
  observation?: PlanetObservation;
}

/** Equilibrium temperature from starlight alone: from insolation, else the host and orbit (K). */
export function irradiationTemperature(planet: Exoplanet, system: Pick<PlanetarySystem, "temperatureK" | "radiusSolar">, semiMajorAxisAu?: number): number | undefined {
  if (planet.insolationEarth !== undefined) return 278.6 * planet.insolationEarth ** 0.25;
  const a = semiMajorAxisAu ?? planet.semiMajorAxisAu;
  if (a === undefined || a <= 0) return undefined;
  return (system.temperatureK ?? SOLAR_TEMPERATURE_K) * Math.sqrt(((system.radiusSolar ?? 1) * AU_PER_SOLAR_RADIUS) / (2 * a));
}

/**
 * The archive's "equilibrium temperature" of a directly imaged planet is the effective
 * temperature that matches its measured luminosity (NASA Exoplanet Archive, pl_eqt), far above
 * what its star's light gives at tens of AU: the heat of a young giant's contraction. Returns its
 * internal part, T_int⁴ = T_eff⁴ − T_eq⁴. Non-imaged, non-transiting planets count when the
 * value is over three times the starlight's (β Pic c, seen by interferometry; ε Ind A b, imaged
 * by JWST); transiting planets' values are equilibrium temperatures.
 */
export function selfLuminousTemperature(planet: Exoplanet, irradiationK: number | undefined): number | undefined {
  const reported = planet.equilibriumK;
  if (reported === undefined || planet.equilibriumCalculated || planet.transiting) return undefined;
  const imaged = planet.method === "Imaging";
  if (irradiationK === undefined) return imaged ? reported : undefined;
  return reported > (imaged ? 1.2 : 3) * irradiationK ? (reported ** 4 - irradiationK ** 4) ** 0.25 : undefined;
}

/** A measured albedo replaces the class colours; reflective haze deepens the haze. */
function withObservation(look: PlanetLook, observation: PlanetObservation): PlanetLook {
  let next = observation.label ? { ...look, label: observation.label } : look;
  if (observation.albedo) {
    const { kind, value } = observation.albedo;
    // A Lambert sphere's geometric albedo is ⅔ of its reflectance; a Bond albedo is the reflectance.
    const scale = kind === "geometric" ? 1.5 : 1;
    const channels = typeof value === "number" ? [value, value, value] : value;
    const base = channels.map((c) => Math.min(1, c * scale)) as Rgb;
    next = { ...next, base, band: base.map((c) => c * 0.82) as Rgb, accent: base.map((c) => Math.min(1, c * 1.12)) as Rgb, hazeColor: base };
  }
  if (observation.hazy) next = { ...next, haze: Math.max(next.haze, 0.5), banded: next.banded * 0.5 };
  return next;
}

/** Size, temperatures, atmosphere and appearance of a planet, computed the same way everywhere. */
export function describePlanet(planet: Exoplanet, system: Pick<PlanetarySystem, "temperatureK" | "radiusSolar" | "logLuminosity">,
  semiMajorAxisAu?: number): PlanetDescription {
  const size = planetSize(planet);
  const irradiationK = irradiationTemperature(planet, system, semiMajorAxisAu);
  const internalK = selfLuminousTemperature(planet, irradiationK);
  const equilibriumK = internalK !== undefined ? irradiationK : equilibriumTemperature(planet, system, semiMajorAxisAu);
  const observation = planet.objectId ? undefined : planetObservation(planet.name);
  const density = rockDensityRatio(planet);
  let atmosphere: AtmosphereVerdict | undefined;
  if (isRockySize(size.radiusEarth, density)) {
    const insolation = insolationOf(planet, system, semiMajorAxisAu) ?? (equilibriumK !== undefined ? (equilibriumK / 278.6) ** 4 : undefined);
    // An archive mass denser than pure iron at this radius (studies paired in the composite table)
    // gives way to the radius-based estimate, as in the landing.
    const usable = planet.massEarth !== undefined && (size.from !== "archive" || planet.massEarth <= 1.3 * ironMassLimit(size.radiusEarth));
    if (insolation !== undefined)
      atmosphere = atmosphereVerdict({
        massEarth: usable ? planet.massEarth ?? 1 : massFromRadius(size.radiusEarth),
        massFrom: !usable ? "estimated" : planet.massKind === "minimum" ? "minimum" : planet.massKind === "mass" ? "measured" : "estimated",
        radiusEarth: size.radiusEarth, insolation, starK: system.temperatureK, luminositySolar: hostLuminosity(system),
      });
  }
  let look = planetLook(size.radiusEarth, equilibriumK, planet.massEarth, density, planetSeed(planet.name),
    { atmosphere, observedAtmosphere: observation?.atmosphere, internalK });
  if (observation) look = withObservation(look, observation);
  if (planet.color) {
    // Solar System planets: their measured mean colour (clouds included). Only Mercury shows craters from afar.
    const base = hexToLinear(planet.color);
    const band = base.map((c) => c * 0.75) as Rgb;
    look = { ...look, base, band, accent: base.map((c) => Math.min(1, c * 1.15)) as Rgb, spot: 0, cloudCover: 0,
      craters: planet.objectId === "mercury" ? look.craters : 0 };
  }
  return { size, equilibriumK, effectiveK: internalK !== undefined ? planet.equilibriumK : undefined, look, atmosphere, observation };
}
