import type { PlanetarySystem } from "../../data/stars/exoplanets";
import type { LandingDescriptor } from "../../data/landingRegistry";
import { reliefScaleFor, type PlanetaryEnvironment } from "../../data/planetaryEnvironments";
import { hexToLinear, surfaceClassProfile } from "../../data/surfaceProfiles";
import type { GiantAtmosphereProfile } from "../effects/GiantPlanetAtmosphere";
import type { CelestialObject } from "../../types/celestial";
import { resolveOrbit } from "./keplerOrbit";
import { describePlanet, groundThermalModel, hasSurface, insolationOf, ironMassLimit, massFromRadius, type PlanetLook } from "./planetAppearance";
import { rockyDescentProfile, rockySky } from "./rockyAtmospheres";
import { blackbodyLinearRgb, SOLAR_TEMPERATURE_K } from "./stellarPhysics";
import { isothermalGiantProfile } from "../navigation/descent/atmosphere";

export { ironMassLimit };

/**
 * What a descent to an exoplanet shows, built from archive values plus stated assumptions.
 * No exoplanet surface or cloud deck has been observed. Each landing records what is
 * measured (size, mass, orbit, starlight, host colour) and what is assumed (surface type,
 * atmosphere, rotation).
 *
 * - Rocky planets (below the radius valley, 1.75 R⊕, or rock-dense) land on the surface. Air
 *   follows the globe (planetAppearance): bare rock where the cosmic shoreline says the star's
 *   X-rays and UV stripped it, or where JWST measured no thick atmosphere (TRAPPIST-1 b,
 *   LHS 3844 b and others); otherwise a sky and descent column borrowed from the Solar System
 *   world of the same climate (rockyAtmospheres), with its pressure and composition assumed.
 * - Larger planets have hydrogen-rich envelopes with no reachable surface, so the descent is
 *   a flight above the cloud deck. The scale height H = kT/(μ m_u g) uses μ = 2.3 (H₂/He),
 *   the equilibrium temperature and the surface gravity from mass and radius.
 * - Planets inside the tidal-locking distance (≈ 0.4 AU × (M★/M☉)^⅓ after a few Gyr;
 *   Kasting, Whitmire & Reynolds 1993) keep one face to the star. Others get an
 *   illustrative day (24 h for rocky planets, 10 h for giants).
 */
export interface ExoplanetLanding {
  id: string;
  object: CelestialObject;
  descriptor: LandingDescriptor;
  mode: "surface" | "atmosphere";
  tidallyLocked: boolean;
  rotationHours: number;
  /** Colour of the host's light relative to sunlight (linear RGB, luminance 1: eye-adapted). */
  starlight: [number, number, number];
  /** Stellar flux relative to Earth's, when known or computable. */
  insolationEarth?: number;
  gravityMs2: number;
  /** "inconsistent-mass": the archive's mass is denser than pure iron at its radius (see ironMassLimit). */
  gravityFrom: "mass" | "minimum-mass" | "estimated-mass" | "inconsistent-mass";
  scaleHeightKm?: number;
  summary: string;
  assumptions: string[];
}

const EARTH_RADIUS_KM = 6371;
const EARTH_MASS_KG = 5.9722e24;
const EARTH_GRAVITY = 9.807;
const BOLTZMANN = 1.380649e-23;
const ATOMIC_MASS = 1.66053907e-27;
const AU_KM = 149_597_870.7;

export function landingId(planetName: string): string {
  return `exoplanet:${planetName}`;
}

/**
 * Host light colour relative to the Sun's (a G2 star gives white), at the same luminance:
 * the eye adapts to brightness but not fully to colour, so red-dwarf light stays orange.
 */
export function starlightTint(temperatureK: number | undefined): [number, number, number] {
  const star = blackbodyLinearRgb(temperatureK ?? SOLAR_TEMPERATURE_K);
  const sun = blackbodyLinearRgb(SOLAR_TEMPERATURE_K);
  const ratio = star.map((c, i) => c / Math.max(sun[i], 1e-6));
  const luminance = 0.2126 * ratio[0] + 0.7152 * ratio[1] + 0.0722 * ratio[2];
  return ratio.map((c) => Math.min(4, c / Math.max(luminance, 1e-6))) as [number, number, number];
}

/** Direct starlight in the exploration renderer's units at Earth-equivalent irradiance (3.1 × irradiance). */
const EXPLORATION_SUNLIGHT = 3.1;
/** Brightest disk drawn: half-float render targets end at 65504, and the glare adds on top. */
const MAX_DISK_RADIANCE = 30_000;

/**
 * Radiance of the host's disk seen during a descent, in the exploration's units: the disk
 * (limb-darkened u = 0.6, so its mean is 0.8 of the centre) delivers the 3.1 that lights the
 * ground. Far above any sky, so it shows through haze dimmed by the sky's transmittance, as the
 * Sun does over Jupiter's clouds. `sinAngularRadius`: R★ / distance; `color`: largest channel 1.
 */
export function descentStarRadiance(sinAngularRadius: number, color: readonly number[]): number {
  const s = Math.min(1, Math.max(0, sinAngularRadius));
  // 2π(1 − cos θ), written to keep its precision for small disks.
  const solidAngle = (2 * Math.PI * s * s) / (1 + Math.sqrt(1 - s * s));
  const luminance = 0.2126 * color[0] + 0.7152 * color[1] + 0.0722 * color[2];
  return Math.min(MAX_DISK_RADIANCE, EXPLORATION_SUNLIGHT / (Math.max(solidAngle, 1e-12) * 0.8 * Math.max(luminance, 1e-3)));
}

/** Tidally locked after a few Gyr inside ≈ 0.4 AU (M★/M☉)^⅓ (Kasting et al. 1993). */
export function expectedTidallyLocked(semiMajorAxisAu: number, starMassSolar = 1): boolean {
  return semiMajorAxisAu < 0.4 * Math.cbrt(Math.max(0.05, starMassSolar));
}

/** Atmospheric scale height (km) for an H₂/He envelope. */
export function scaleHeightKm(temperatureK: number, gravityMs2: number, meanMolecularMass = 2.3): number {
  return (BOLTZMANN * temperatureK) / (meanMolecularMass * ATOMIC_MASS * Math.max(0.1, gravityMs2)) / 1000;
}

function linearToHex([r, g, b]: readonly number[]): string {
  const encode = (value: number) => {
    const v = Math.max(0, Math.min(1, value));
    const srgb = v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
    return Math.round(srgb * 255).toString(16).padStart(2, "0");
  };
  return `#${encode(r)}${encode(g)}${encode(b)}`;
}

/** A colour as it looks under this starlight (reflectance × illumination). */
function lit(hex: string, tint: readonly number[]): string {
  return linearToHex(hexToLinear(hex).map((c, i) => c * tint[i]));
}

/** Cloud-deck colours by equilibrium temperature (Sudarsky et al. 2000 classes), before starlight. */
function giantSky(kind: PlanetLook["kind"], temperatureK: number): { zenith: string; horizon: string; deck: string } {
  if (kind === "sub-neptune") return { zenith: "#5d7186", horizon: "#b3bcc4", deck: "#7f8b95" };
  if (kind === "neptune") return { zenith: "#2c5f8f", horizon: "#9cc6dc", deck: "#86b3cf" };
  if (temperatureK < 150) return { zenith: "#3f6fa6", horizon: "#d9cdb5", deck: "#cdb795" };
  if (temperatureK < 350) return { zenith: "#4a78ad", horizon: "#e3e6ea", deck: "#dcdfe3" };
  if (temperatureK < 800) return { zenith: "#24489a", horizon: "#7d9bd1", deck: "#3b5fae" };
  if (temperatureK < 1400) return { zenith: "#1a202b", horizon: "#4c4e57", deck: "#34363d" };
  return { zenith: "#2a1b17", horizon: "#6d4a3a", deck: "#5a3e33" };
}

export function exoplanetLanding(system: PlanetarySystem, index: number): ExoplanetLanding {
  const planet = system.planets[index];
  if (!planet) throw new Error("No such planet in this system.");
  const orbit = resolveOrbit(planet, system.massSolar);
  const { size, equilibriumK, look, atmosphere, observation } = describePlanet(planet, system, orbit?.semiMajorAxisAu);
  const radiusKm = size.radiusEarth * EARTH_RADIUS_KM;
  // A young giant's envelope is heated by its own contraction as well as its star: T⁴ = T_eq⁴ + T_int⁴.
  const temperature = (((equilibriumK ?? (look.internalK > 0 ? 0 : 300)) ** 4) + look.internalK ** 4) ** 0.25;
  // 30 % above the iron limit allows for the measurements' errors.
  const consistent = planet.massEarth === undefined || size.from !== "archive" || planet.massEarth <= 1.3 * ironMassLimit(size.radiusEarth);
  const massEarth = planet.massEarth !== undefined && consistent ? planet.massEarth : massFromRadius(size.radiusEarth);
  const gravityFrom: ExoplanetLanding["gravityFrom"] = planet.massEarth === undefined ? "estimated-mass"
    : !consistent ? "inconsistent-mass" : planet.massKind === "minimum" ? "minimum-mass" : "mass";
  const gravityMs2 = (EARTH_GRAVITY * massEarth) / size.radiusEarth ** 2;
  const tint = starlightTint(system.temperatureK);
  const tidallyLocked = orbit ? expectedTidallyLocked(orbit.semiMajorAxisAu, system.massSolar) : false;
  const solid = hasSurface(look.kind);
  const rotationHours = tidallyLocked && orbit ? orbit.periodDays * 24 : solid ? 24 : 10;
  const id = landingId(planet.name);
  const assumptions: string[] = [];
  if (system.imagined) assumptions.push(`Imagined planet: none are known around ${system.host}. Its orbit, mass and size are drawn from the statistics of known planets.`);
  if (size.from !== "archive") assumptions.push(size.from === "unknown" ? "Size unknown: drawn at Earth's radius."
    : size.from === "assumed-giant" ? "Size unknown: drawn at Jupiter's radius, as direct imaging finds young giant planets."
      : "Radius estimated from mass (Chen & Kipping 2017).");
  if (gravityFrom !== "mass") assumptions.push(gravityFrom === "minimum-mass" ? "Gravity uses the minimum mass (M sin i); the true value may be higher."
    : gravityFrom === "inconsistent-mass" ? "The archive's mass and radius disagree (denser than pure iron; they come from different studies), so gravity uses a mass estimated from the radius."
      : "Gravity uses a mass estimated from the radius.");
  assumptions.push(tidallyLocked
    ? "Assumed tidally locked (expected this close to its star): the star stays fixed in the sky."
    : `Rotation unknown: shown with an illustrative ${rotationHours}-hour day.`);
  let descriptor: LandingDescriptor;
  let summary: string;
  let scale: number | undefined;
  if (solid) {
    const { reliefM, featureScaleM } = reliefScaleFor(radiusKm);
    const thick = look.atmosphere === "thick";
    const surface = look.kind === "greenhouse"
      ? surfaceClassProfile("volcanic", "#99734a", 0.02, { summary: "Hot basaltic plains under a permanent cloud deck, as on Venus." })
      : look.kind === "temperate"
        ? surfaceClassProfile("regolith", "#6f675d", 0.05, { summary: "Weathered rocky plains under a blue sky with water clouds." })
        : look.kind === "lava"
      ? {
        ...surfaceClassProfile("volcanic", "#4d4540", 0, {
          ground: { slopeColor: "+20%", patchColor: "-35%", patchAmount: 0.55, patchCoverage: 0.35, accentColor: "#120f0e", gloss: 0.1 },
          summary: "Basalt crust and lava: where the star stands high the rock melts and glows; the night side is solid.",
        }),
        thermal: groundThermalModel(equilibriumK, system.temperatureK ?? SOLAR_TEMPERATURE_K, tint) ?? undefined,
      }
      : look.kind === "hot-rocky"
        ? surfaceClassProfile("regolith", "#5e5650", 0.5, { summary: "Scorched dark rock and dust with craters." })
        : look.kind === "cold-rocky"
        ? surfaceClassProfile("ice-cratered", "#aeb3ba", thick ? 0.1 : 0.7, { summary: thick ? "Frozen plains under a pale sky." : "Cold, frost-covered rocky plains with craters." })
        : surfaceClassProfile("regolith", "#6c6259", 0.6, { summary: "Bare rocky plains with craters and scattered blocks." });
    const sky = thick ? rockySky(look.kind) : null;
    const environment: PlanetaryEnvironment = sky ? {
      mode: "surface", groundColor: surface.groundColor, skyColor: lit(sky.zenith, tint), horizonColor: lit(sky.horizon, tint),
      ...(sky.twilight ? { twilightColor: lit(sky.twilight, tint) } : {}), ...sky.environment, reliefM, featureScaleM,
      description: `${surface.summary} The atmosphere is estimated, not observed; lit by ${system.host}'s light.`,
    } : {
      mode: "surface", groundColor: surface.groundColor, skyColor: "#000000", horizonColor: "#000000",
      hazeHeightM: 0, hazeOpacity: 0, nightSkyTransmission: 1, nightSkyAdaptation: 1, cloudStructure: 0, solarOpticalDepth: 0,
      reliefM, featureScaleM,
      description: `${surface.summary} Shown without an atmosphere, lit by ${system.host}'s light; its sibling planets appear in the sky where their orbits place them.`,
    };
    descriptor = sky
      ? { environment, surface, optics: sky.optics, descentAtmosphere: rockyDescentProfile(look.kind, temperature) }
      : { environment, surface, optics: { directOpticalDepth: 0, diffuseStrength: 0, extinctionPerM: 0, asymmetry: 0 } };
    summary = surface.summary;
    if (observation?.atmosphere) assumptions.push(`Measured: ${observation.finding} (${observation.reference})`);
    if (sky) assumptions.push(sky.assumption);
    else if (observation?.atmosphere === "no-thick") assumptions.push("Shown airless with a bare rocky surface; the terrain is procedural.");
    else if (atmosphere?.retention === "lost" || atmosphere?.retention === "thin")
      assumptions.push(`Shown airless: at ${atmosphere.escapeKms.toFixed(1)} km/s escape velocity it gets ${atmosphere.ratio.toFixed(1)} times the X-ray and UV light of the cosmic shoreline (Zahnle & Catling 2017)${atmosphere.retention === "thin" ? ", so at most a thin atmosphere like Mars's" : ", enough to strip an atmosphere"}. The terrain is procedural.`);
    else assumptions.push("Shown airless with a bare rocky surface. Whether it has an atmosphere, water or life is unknown; the terrain is procedural.");
    if (look.kind === "lava") assumptions.push("Molten where bare rock under this star (no heat carried to the night side) exceeds basalt's 1300–1700 K melting range. The glow is Planck emission at that temperature, at its true brightness relative to the starlight; the crack pattern is procedural.");
  } else {
    scale = scaleHeightKm(temperature, gravityMs2);
    const colors = giantSky(look.kind, temperature);
    const zenith = lit(colors.zenith, tint), horizon = lit(colors.horizon, tint), deck = lit(colors.deck, tint);
    const giant: GiantAtmosphereProfile = {
      deckAltitudeKm: 10,
      zenithOpticalDepth: look.kind === "sub-neptune" ? 0.55 : 0.35,
      zenithColor: zenith, horizonColor: horizon, deckColor: deck,
      scaleHeightKm: Math.min(2000, Math.max(5, scale)),
      hazeDepth: look.kind === "sub-neptune" ? 0.6 : 0.4,
      // Water clouds make lightning plausible in cool giants; otherwise none is drawn.
      lightning: temperature < 400 ? 0.6 : 0,
      convection: look.kind === "giant" ? 0.9 : look.kind === "neptune" ? 0.5 : 0.3,
    };
    const environment: PlanetaryEnvironment = {
      mode: "atmosphere", groundColor: deck, skyColor: zenith, horizonColor: horizon,
      hazeHeightM: 250_000, hazeOpacity: 1, nightSkyTransmission: 0.6, nightSkyAdaptation: 1, cloudStructure: 0.4,
      solarOpticalDepth: 4, reliefM: 0, featureScaleM: 10_000,
      description: `Flight above the cloud deck of a ${look.label.toLowerCase()}: there is no solid surface to stand on. Scale height ≈ ${Math.round(scale)} km from its temperature and gravity.`,
    };
    descriptor = { environment, giant, optics: { directOpticalDepth: 8, diffuseStrength: 0.8, extinctionPerM: 0, asymmetry: 0.6 },
      descentAtmosphere: isothermalGiantProfile(temperature) };
    summary = `${look.label}: flight above the cloud deck.`;
    assumptions.push("Hydrogen–helium envelope assumed (μ = 2.3). Cloud colours follow the temperature class (Sudarsky et al. 2000) and are illustrative.");
    assumptions.push(look.internalK > 0
      ? `The entry is flown as a Galileo-style probe (arriving at 5.6 km/s from afar) through an isothermal envelope at ${Math.round(temperature)} K, mostly its own heat (its measured effective temperature).`
      : "The entry is flown as a Galileo-style probe (arriving at 5.6 km/s from afar) through an isothermal envelope at the equilibrium temperature.");
  }
  const object: CelestialObject = {
    id, name: planet.name, category: "Exoplanet", parentId: null,
    description: system.imagined ? `${planet.name}: an imagined planet of ${system.host}, not an observation.` : `${planet.name}, a planet of ${system.host} (NASA Exoplanet Archive).`,
    radiusKm, massKg: massEarth * EARTH_MASS_KG, gravityMs2,
    orbitalPeriodDays: orbit?.periodDays ?? 0, rotationPeriodHours: rotationHours,
    semiMajorAxisKm: (orbit?.semiMajorAxisAu ?? 0) * AU_KM, axialTiltDeg: 0, color: linearToHex(look.base),
    source: system.imagined ? { label: "Imagined from the statistics of known planets", url: "https://exoplanetarchive.ipac.caltech.edu/" }
      : { label: "NASA Exoplanet Archive", url: "https://exoplanetarchive.ipac.caltech.edu/" },
    display: { radius: 1, orbitRadius: 0, initialPhase: 0, inclination: 0 }, facts: [],
  };
  return {
    id, object, descriptor, mode: solid ? "surface" : "atmosphere", tidallyLocked, rotationHours, starlight: tint,
    insolationEarth: insolationOf(planet, system, orbit?.semiMajorAxisAu), gravityMs2, gravityFrom, scaleHeightKm: scale,
    summary, assumptions,
  };
}
