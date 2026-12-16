import type { Exoplanet, PlanetarySystem } from "../../data/stars/exoplanets";
import { SOLAR_TEMPERATURE_K } from "./stellarPhysics";
import { hexToLinear } from "../../data/surfaceProfiles";

const AU_PER_SOLAR_RADIUS = 695_700 / 149_597_870.7;

type Rgb = [number, number, number];

/**
 * Exoplanet size and an ILLUSTRATIVE appearance. No exoplanet has been imaged as a resolved
 * disk; the look follows broad physical classes, not observations:
 * - Radius from the archive, else from mass with the Chen & Kipping 2017 (ApJ 834:17)
 *   power laws.
 * - Rocky below 1.75 R⊕ (the radius valley, Fulton et al. 2017), or up to 2.5 R⊕ when a
 *   measured mass and radius give at least 70% of the density of an Earth-like rock/iron
 *   composition (R ≈ M^0.27, Zeng et al. 2016); sub-Neptune to 4 R⊕, Neptune-like to 8 R⊕,
 *   giant above.
 * - Rocky planets are drawn airless (as the landing assumes). From T_eq ≥ 1000 K the substellar
 *   point (√2 T_eq ≥ 1400 K) is above basalt's melting range, so the dayside is likely molten.
 * - Giant colours follow Sudarsky, Burrows & Hubeny 2000 classes by equilibrium temperature:
 *   ammonia clouds (< 150 K), water clouds (< 350 K), cloud-free blue (< 800 K), alkali-metal
 *   dark (< 1400 K), silicate clouds (hotter).
 * - Thermal glow is computed, not painted: Planck emission at the local temperature, in the
 *   same units as the reflected starlight (see thermalModel).
 * Within a class, colours, bands, craters and storms vary with a seed from the planet's name,
 * so each planet looks different and the same planet looks the same everywhere.
 */
export type PlanetKind = "lava" | "hot-rocky" | "rocky" | "cold-rocky" | "sub-neptune" | "neptune" | "giant";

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
  /** Per-planet pattern seed, 0..1. */
  seed: number;
}

export interface PlanetSize {
  radiusEarth: number;
  from: "archive" | "archive-calculated" | "mass-relation" | "unknown";
}

/** Whether the class has a solid surface to land on (otherwise a descent flies above clouds). */
export function hasSurface(kind: PlanetKind): boolean {
  return kind === "lava" || kind === "hot-rocky" || kind === "rocky" || kind === "cold-rocky";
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
  return { radiusEarth: 1, from: "unknown" };
}

/**
 * Equilibrium temperature (K, zero albedo, full redistribution): the archive value, else from
 * insolation (278.6 K × S^¼), else from the host's temperature and radius and the orbit.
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

interface Palette { base: string; band: string; accent: string; haze?: string }

/** Plausible colours per class (sRGB hex). Rock: lunar, iron-oxide, ochre and basaltic surfaces. */
const ROCK: Palette[] = [
  { base: "#8c8782", band: "#5e5955", accent: "#b4afa9" },
  { base: "#9b6b4d", band: "#6b4532", accent: "#c08a63" },
  { base: "#a48e6a", band: "#6f5c43", accent: "#c9b38c" },
  { base: "#66615c", band: "#403c39", accent: "#8f8a84" },
];
const SCORCHED: Palette[] = [
  { base: "#57524e", band: "#34302d", accent: "#7d756d" },
  { base: "#75604f", band: "#4a3a2f", accent: "#9a7d63" },
  { base: "#7b7266", band: "#4f4840", accent: "#a09482" },
];
const FROSTED: Palette[] = [
  { base: "#a3a7ab", band: "#6d6a68", accent: "#d9dfe5" },
  { base: "#b3a89d", band: "#76675b", accent: "#e3ddd4" },
];
const LAVA: Palette = { base: "#2b2725", band: "#171412", accent: "#4a423c" };

function subNeptunePalette(t: number, rng: () => number): Palette {
  if (t < 400) return { base: "#9fb4c6", band: "#87a0b6", accent: "#c3d2de", haze: "#a9c6e8" };
  if (t < 900) return rng() < 0.5
    ? { base: "#b5a283", band: "#9d8a6d", accent: "#cbbb9c", haze: "#d8c4a0" } // photochemical haze
    : { base: "#97a3ad", band: "#7f8c97", accent: "#b8c2ca", haze: "#b4c8de" };
  return { base: "#6a5a52", band: "#54463f", accent: "#86756a", haze: "#b8907a" };
}

function neptunePalette(t: number, rng: () => number): Palette {
  if (t < 250) return rng() < 0.5
    ? { base: "#5f93c8", band: "#4f80b6", accent: "#243f6e", haze: "#8fc1ea" } // dark storm accent
    : { base: "#79b4c4", band: "#6aa3b3", accent: "#2c5266", haze: "#a6d6e6" };
  if (t < 800) return { base: "#4f79a8", band: "#3f6894", accent: "#22395e", haze: "#7fa6d8" };
  return { base: "#5a4f52", band: "#463d40", accent: "#7a6a68", haze: "#9c8078" };
}

function giantPalette(t: number, rng: () => number): Palette {
  if (t < 150) return rng() < 0.6
    ? { base: "#cdb894", band: "#9c7656", accent: "#b5583a", haze: "#c9d8f0" } // ammonia clouds, red oval
    : { base: "#d8c08c", band: "#b99a65", accent: "#e8d8ae", haze: "#d4dcec" };
  if (t < 350) return { base: "#e3e5e8", band: "#c4cbd4", accent: "#f5f6f7", haze: "#d9e6f5" };
  if (t < 800) return { base: "#3b5ea8", band: "#2d4b8e", accent: "#6f8fd0", haze: "#6d8fe0" };
  if (t < 1400) return rng() < 0.5
    ? { base: "#2b2a30", band: "#3b3431", accent: "#4a3d38", haze: "#50545e" }
    : { base: "#2f2a36", band: "#3a3140", accent: "#4c4152", haze: "#585468" };
  return { base: "#5a4840", band: "#7a6050", accent: "#8f735e", haze: "#8a6a58" };
}

/** A palette's colours in linear RGB, with a small per-planet change in brightness and tint. */
function colours(palette: Palette, rng: () => number): { base: Rgb; band: Rgb; accent: Rgb; hazeColor: Rgb } {
  const brightness = 0.9 + 0.2 * rng();
  const tint = [0.96 + 0.08 * rng(), 0.96 + 0.08 * rng(), 0.96 + 0.08 * rng()];
  const shade = (hex: string): Rgb => hexToLinear(hex).map((c, i) => Math.min(1, c * brightness * tint[i])) as Rgb;
  return { base: shade(palette.base), band: shade(palette.band), accent: shade(palette.accent), hazeColor: hexToLinear(palette.haze ?? palette.accent) };
}

const between = (rng: () => number, low: number, high: number) => low + (high - low) * rng();

/**
 * Giants' day–night temperature contrast grows with irradiation (Komacek & Showman 2016): near
 * uniform below 1000 K, strong for ultra-hot Jupiters.
 */
function giantRedistribution(t: number): number {
  return Math.min(0.8, Math.max(0.2, 0.8 - ((t - 1000) / 1500) * 0.6));
}

export function planetLook(radiusEarth: number, equilibriumK: number | undefined, massEarth?: number, densityRatio?: number, seed = 0): PlanetLook {
  const t = equilibriumK ?? 300;
  const rng = seededStream(seed);
  const airless = { clouds: false, banded: 0, bands: 0, turbulence: 0, spot: 0, spotLatitude: 0, haze: 0, redistribution: 0, crust: 0, seed };
  const rocky = radiusEarth < 1.75 || (radiusEarth < 2.5 && densityRatio !== undefined && densityRatio >= 0.7);
  if (rocky) {
    if (t >= 1000)
      return { ...airless, ...colours(LAVA, rng), kind: "lava", label: "Lava world (dayside likely molten)", craters: 0.15, frost: 0, crust: between(rng, 0.07, 0.13) };
    if (t >= 500)
      return { ...airless, ...colours(SCORCHED[Math.floor(rng() * SCORCHED.length)], rng), kind: "hot-rocky", label: "Hot rocky planet", craters: between(rng, 0.4, 0.9), frost: 0 };
    if (t >= 180)
      // Below about 280 K, frost can survive in polar cold traps.
      return { ...airless, ...colours(ROCK[Math.floor(rng() * ROCK.length)], rng), kind: "rocky", label: "Rocky planet",
        craters: between(rng, 0.5, 1), frost: Math.min(1, Math.max(0, (280 - t) / 100)) * 0.35 };
    return { ...airless, ...colours(FROSTED[Math.floor(rng() * FROSTED.length)], rng), kind: "cold-rocky", label: "Cold rocky planet",
      craters: between(rng, 0.5, 1), frost: 0.45 + 0.5 * Math.min(1, Math.max(0, (180 - t) / 120)) };
  }
  const deck = { clouds: true, craters: 0, frost: 0, crust: 0, seed };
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
  const label = t < 150 ? "Gas giant with ammonia clouds" : t < 350 ? "Gas giant with water clouds" : t < 800 ? "Warm giant, cloud-free blue sky"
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

/** The shader's thermal emission at a temperature (for tests and CPU-side checks). */
export function thermalEmission(model: ThermalModel, temperatureK: number): Rgb {
  return model.scale.map((s, i) => s / Math.expm1(Math.min(model.exponent[i] / Math.max(temperatureK, 1), 80))) as Rgb;
}

export interface PlanetDescription {
  size: PlanetSize;
  equilibriumK: number | undefined;
  look: PlanetLook;
}

/** Size, temperature and illustrative class of a planet, computed the same way everywhere. */
export function describePlanet(planet: Exoplanet, system: Pick<PlanetarySystem, "temperatureK" | "radiusSolar">, semiMajorAxisAu?: number): PlanetDescription {
  const size = planetSize(planet);
  const equilibriumK = equilibriumTemperature(planet, system, semiMajorAxisAu);
  const look = planetLook(size.radiusEarth, equilibriumK, planet.massEarth, rockDensityRatio(planet), planetSeed(planet.name));
  if (planet.color) {
    // Solar System planets: their measured mean colour. Only Mercury shows craters from afar.
    const base = hexToLinear(planet.color);
    const band = base.map((c) => c * 0.75) as Rgb;
    return { size, equilibriumK, look: { ...look, base, band, accent: base.map((c) => Math.min(1, c * 1.15)) as Rgb, spot: 0,
      craters: planet.objectId === "mercury" ? look.craters : 0 } };
  }
  return { size, equilibriumK, look };
}
