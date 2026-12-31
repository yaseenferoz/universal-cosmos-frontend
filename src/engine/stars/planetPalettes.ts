import { hexToLinear } from "../../data/surfaceProfiles";

export type Rgb = [number, number, number];

/** sRGB hex colours of one class: mean surface or cloud tone, darker belts, bright accents, haze. */
export interface Palette { base: string; band: string; accent: string; haze?: string }

/**
 * Plausible colours per class (sRGB hex), not observations; measured albedos and colours
 * (data/stars/observedExoplanets) replace them where they exist.
 * Rock: lunar, iron-oxide, ochre and basaltic surfaces.
 */
export const ROCK: readonly Palette[] = [
  { base: "#8c8782", band: "#5e5955", accent: "#b4afa9" },
  { base: "#9b6b4d", band: "#6b4532", accent: "#c08a63" },
  { base: "#a48e6a", band: "#6f5c43", accent: "#c9b38c" },
  { base: "#66615c", band: "#403c39", accent: "#8f8a84" },
];
export const SCORCHED: readonly Palette[] = [
  { base: "#57524e", band: "#34302d", accent: "#7d756d" },
  { base: "#75604f", band: "#4a3a2f", accent: "#9a7d63" },
  { base: "#7b7266", band: "#4f4840", accent: "#a09482" },
];
export const FROSTED: readonly Palette[] = [
  { base: "#a3a7ab", band: "#6d6a68", accent: "#d9dfe5" },
  { base: "#b3a89d", band: "#76675b", accent: "#e3ddd4" },
];
/**
 * Ground under air and weather: darker, weathered basalt and soils (wet and vegetated ground,
 * like any ocean, is darker than dry rock). Whether these worlds have oceans is unknown, so
 * none are drawn; from afar the clouds and the blue sky dominate, as for Earth.
 */
export const WEATHERED: readonly Palette[] = [
  { base: "#6f6a63", band: "#4a4642", accent: "#8d877f" },
  { base: "#5c5a55", band: "#3d3b38", accent: "#7b7770" },
  { base: "#7a6a55", band: "#54483a", accent: "#978670" },
];
export const LAVA: Palette = { base: "#2b2725", band: "#171412", accent: "#4a423c" };
/** Lava under an outgassed CO/CO₂ atmosphere: grey haze over the glow. */
export const LAVA_AIR: Palette = { base: "#2b2725", band: "#171412", accent: "#4a423c", haze: "#8a8580" };
/**
 * Beyond the runaway-greenhouse limit: a global sulfuric-acid-like cloud deck as on Venus, whose
 * disk is pale yellow-white (geometric albedo ≈ 0.7). The cloud chemistry of other greenhouse
 * worlds is unknown; Venus is the one example.
 */
export const GREENHOUSE: readonly Palette[] = [
  { base: "#e6dcbf", band: "#cfc09b", accent: "#f2ead6", haze: "#efe2bd" },
  { base: "#e2d6b2", band: "#c8b48a", accent: "#efe5cc", haze: "#eadbb2" },
];
/** Rayleigh scattering by a nitrogen-like atmosphere: the blue limb of a temperate world. */
export const RAYLEIGH_HAZE = "#7fa4e4";

export function subNeptunePalette(t: number, rng: () => number): Palette {
  if (t < 400) return { base: "#9fb4c6", band: "#87a0b6", accent: "#c3d2de", haze: "#a9c6e8" };
  if (t < 900) return rng() < 0.5
    ? { base: "#b5a283", band: "#9d8a6d", accent: "#cbbb9c", haze: "#d8c4a0" } // photochemical haze
    : { base: "#97a3ad", band: "#7f8c97", accent: "#b8c2ca", haze: "#b4c8de" };
  return { base: "#6a5a52", band: "#54463f", accent: "#86756a", haze: "#b8907a" };
}

export function neptunePalette(t: number, rng: () => number): Palette {
  if (t < 250) return rng() < 0.5
    ? { base: "#5f93c8", band: "#4f80b6", accent: "#243f6e", haze: "#8fc1ea" } // dark storm accent
    : { base: "#79b4c4", band: "#6aa3b3", accent: "#2c5266", haze: "#a6d6e6" };
  if (t < 800) return { base: "#4f79a8", band: "#3f6894", accent: "#22395e", haze: "#7fa6d8" };
  return { base: "#5a4f52", band: "#463d40", accent: "#7a6a68", haze: "#9c8078" };
}

export function giantPalette(t: number, rng: () => number): Palette {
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
export function colours(palette: Palette, rng: () => number): { base: Rgb; band: Rgb; accent: Rgb; hazeColor: Rgb } {
  const brightness = 0.9 + 0.2 * rng();
  const tint = [0.96 + 0.08 * rng(), 0.96 + 0.08 * rng(), 0.96 + 0.08 * rng()];
  const shade = (hex: string): Rgb => hexToLinear(hex).map((c, i) => Math.min(1, c * brightness * tint[i])) as Rgb;
  return { base: shade(palette.base), band: shade(palette.band), accent: shade(palette.accent), hazeColor: hexToLinear(palette.haze ?? palette.accent) };
}

export const between = (rng: () => number, low: number, high: number) => low + (high - low) * rng();

export function pick<T>(items: readonly T[], rng: () => number): T {
  return items[Math.min(items.length - 1, Math.floor(rng() * items.length))];
}
