import type { LocalAtmosphereModel } from "../../data/localAtmosphereModels";
import type { PlanetaryEnvironment } from "../../data/planetaryEnvironments";
import { ATMOSPHERE_PROFILES, type AtmosphereProfile } from "../navigation/descent/atmosphere";
import type { PlanetKind } from "./planetAppearance";

/**
 * Skies and descent profiles for rocky exoplanets that are drawn with an atmosphere (the
 * cosmic shoreline says they can keep one, or JWST suggests one). Pressure and composition have
 * not been measured for any of them, so each case borrows the one Solar System world that
 * matches its climate and says so: Earth for temperate worlds, Venus past the runaway-greenhouse
 * limit, an Earth-like nitrogen column for frozen worlds, and a 1-bar CO/CO₂ column over magma
 * (55 Cnc e's fits allow 0.01–100 bar). Sky colours are those worlds' and are lit by the host's light.
 */

export interface RockySky {
  /** Sky colours before the host's tint. */
  zenith: string;
  horizon: string;
  twilight?: string;
  environment: Pick<PlanetaryEnvironment, "hazeHeightM" | "hazeOpacity" | "nightSkyTransmission" | "nightSkyAdaptation" | "cloudStructure" | "solarOpticalDepth">;
  optics: LocalAtmosphereModel;
  /** What the descent assumes, for the landing's list of assumptions. */
  assumption: string;
}

/** Zero-albedo equilibrium temperature of Venus (278.6 K × 1.91^¼), for scaling its profile. */
const VENUS_EQUILIBRIUM_K = 327.3;

export function rockySky(kind: PlanetKind): RockySky {
  if (kind === "greenhouse") return {
    zenith: "#b68d43", horizon: "#d5ad61",
    environment: { hazeHeightM: 100_000, hazeOpacity: 1, nightSkyTransmission: 0, nightSkyAdaptation: 1, cloudStructure: 0.35, solarOpticalDepth: 35 },
    optics: { directOpticalDepth: 6, diffuseStrength: 0.8, extinctionPerM: 0.0002, asymmetry: 0.55 },
    assumption: "Past the runaway-greenhouse limit (Kopparapu et al. 2014) its oceans would have boiled: it is drawn like Venus, with a 92-bar CO₂ atmosphere under permanent clouds and Venus's measured temperature profile scaled to this planet's starlight. Pressure and composition are assumed.",
  };
  if (kind === "lava") return {
    zenith: "#4a4540", horizon: "#7a6d62",
    environment: { hazeHeightM: 60_000, hazeOpacity: 0.6, nightSkyTransmission: 0.3, nightSkyAdaptation: 1, cloudStructure: 0.1, solarOpticalDepth: 1 },
    optics: { directOpticalDepth: 0.8, diffuseStrength: 0.4, extinctionPerM: 0.00005, asymmetry: 0.6 },
    assumption: "Drawn with a 1-bar CO/CO₂ atmosphere outgassed by the magma; the measurements allow roughly 0.01–100 bar.",
  };
  if (kind === "cold-rocky") return {
    zenith: "#8fa6c4", horizon: "#d5dde6",
    environment: { hazeHeightM: 60_000, hazeOpacity: 0.8, nightSkyTransmission: 0.7, nightSkyAdaptation: 1.4, cloudStructure: 0.15, solarOpticalDepth: 0.2 },
    optics: { directOpticalDepth: 0.12, diffuseStrength: 0.4, extinctionPerM: 0.00002, asymmetry: 0.7 },
    assumption: "Too little starlight for liquid water even under a thick CO₂ atmosphere (outside the maximum-greenhouse limit, Kopparapu et al. 2014): drawn frozen under an assumed 1-bar nitrogen atmosphere.",
  };
  return {
    zenith: "#478ecb", horizon: "#c4d8df", twilight: "#e99752",
    environment: { hazeHeightM: 80_000, hazeOpacity: 0.98, nightSkyTransmission: 0.62, nightSkyAdaptation: 1.4, cloudStructure: 0.3, solarOpticalDepth: 0.3 },
    optics: { directOpticalDepth: 0.16, diffuseStrength: 0.48, extinctionPerM: 0.000025, asymmetry: 0.7 },
    assumption: "Inside the habitable-zone limits (Kopparapu et al. 2014): drawn with an assumed Earth-like 1-bar nitrogen atmosphere, a blue Rayleigh sky and water clouds. Whether it has oceans or life is unknown; none are drawn.",
  };
}

/**
 * The column the descent flies through. Temperate and frozen worlds: nitrogen at 1 bar, cooling
 * 6.5 K/km to an 11 km tropopause as in Earth's standard atmosphere, from a surface 10 K above the
 * equilibrium temperature (Earth: 279 → 288 K) or at it when frozen. Greenhouse worlds: Venus's
 * VIRA profile scaled by the ratio of equilibrium temperatures. Lava worlds: 1-bar CO/CO₂.
 */
export function rockyDescentProfile(kind: PlanetKind, equilibriumK: number): AtmosphereProfile {
  const t = Math.max(40, Number.isFinite(equilibriumK) ? equilibriumK : 280);
  if (kind === "greenhouse") {
    const venus = ATMOSPHERE_PROFILES.venus;
    const scale = t / VENUS_EQUILIBRIUM_K;
    return { ...venus, temperature: venus.temperature.map(([h, k]) => [h, k * scale] as const),
      source: `Venus International Reference Atmosphere (Seiff et al. 1985) scaled by ${scale.toFixed(2)} to this planet's starlight (assumed)` };
  }
  if (kind === "lava")
    return { surfacePressurePa: 1e5, molarMassKgPerMol: 0.036, gamma: 1.3, temperature: [[0, t], [20_000, t * 0.75]],
      source: `Assumed 1-bar CO/CO₂ atmosphere over magma at ${Math.round(t)} K` };
  const surface = kind === "cold-rocky" ? t : t + 10;
  const tropopause = Math.max(surface - 71.5, surface * 0.7);
  return {
    surfacePressurePa: 101_325, molarMassKgPerMol: 0.028, gamma: 1.4,
    temperature: [[0, surface], [(surface - tropopause) / 0.0065, tropopause], [60_000, tropopause]],
    source: `Assumed Earth-like 1-bar nitrogen atmosphere, ${Math.round(surface)} K at the surface`,
  };
}
