import { DEG } from "./skyFrame";

/**
 * How bright the sky is at the zenith (V magnitudes per square arcsecond) and how faint a star
 * the eye can then see. Three parts, added as light:
 *
 * - Artificial and natural night-sky glow, by light-pollution class: typical Sky Quality Meter
 *   readings for Bortle classes (approximate; the place's real sky is not measured here).
 * - Twilight and daylight: an approximate curve for a clear sky against the Sun's altitude,
 *   shaped like published zenith twilight measurements (not a measurement at the place).
 * - Moonlight: Krisciunas & Schaefer (1991, PASP 103, 1033), a published V-band model good to
 *   8–23 % against their data.
 *
 * The naked-eye limit comes from the conversion used with the Unihedron Sky Quality Meter
 * (O. Carlin, after Schaefer's visibility equations); visual estimates scatter by ±0.5–1 mag.
 */

export type LightPollution = "dark" | "rural" | "suburban" | "city";

export const LIGHT_POLLUTION: Record<LightPollution, { label: string; bortle: string; zenithMag: number }> = {
  dark: { label: "Dark site", bortle: "Bortle 1–2", zenithMag: 21.9 },
  rural: { label: "Rural", bortle: "Bortle 3–4", zenithMag: 21.3 },
  suburban: { label: "Suburban", bortle: "Bortle 5–6", zenithMag: 19.6 },
  city: { label: "City", bortle: "Bortle 7–9", zenithMag: 18.0 },
};
export const LIGHT_POLLUTION_ORDER: readonly LightPollution[] = ["dark", "rural", "suburban", "city"];

/** Natural sky with no Sun or Moon, mag/arcsec². */
export const NATURAL_DARK_MAG = 21.9;

/** Surface brightness (mag/arcsec²) → nanolamberts (Garstang 1986, as used by K&S 1991). */
export function magToNanolamberts(mag: number): number {
  return 34.08 * Math.exp(20.7233 - 0.92104 * mag);
}

export function nanolambertsToMag(nl: number): number {
  return (20.7233 - Math.log(Math.max(nl, 1e-6) / 34.08)) / 0.92104;
}

/** The faintest star the eye sees overhead against a sky of this brightness (mag/arcsec²). */
export function nakedEyeLimit(skyMag: number): number {
  return 7.93 - 5 * Math.log10(10 ** (4.316 - skyMag / 5) + 1);
}

/** Zenith brightness of a clear sky for the Sun at this altitude (degrees): approximate, mag/arcsec². */
const TWILIGHT_CURVE: readonly (readonly [number, number])[] = [
  [-18, 21.9], [-15, 20.8], [-12, 18.8], [-9, 15.8], [-6, 12.5], [-3, 9.8], [0, 7.5], [10, 5.0], [30, 4.0], [90, 3.5],
];

export function twilightZenithMag(sunAltitudeDeg: number): number {
  const curve = TWILIGHT_CURVE;
  if (sunAltitudeDeg <= curve[0][0]) return Infinity;
  for (let i = 1; i < curve.length; i++) {
    const [h1, m1] = curve[i];
    if (sunAltitudeDeg <= h1) {
      const [h0, m0] = curve[i - 1];
      return m0 + ((sunAltitudeDeg - h0) / (h1 - h0)) * (m1 - m0);
    }
  }
  return curve[curve.length - 1][1];
}

/** Sunlight scattered to the zenith beyond the natural night sky, nanolamberts. */
export function twilightNanolamberts(sunAltitudeDeg: number): number {
  const mag = twilightZenithMag(sunAltitudeDeg);
  return Number.isFinite(mag) ? Math.max(0, magToNanolamberts(mag) - magToNanolamberts(NATURAL_DARK_MAG)) : 0;
}

/** K&S eqn. 3: airmass for scattered light (about 5 at the horizon). */
export function scatteringAirmass(zenithDeg: number): number {
  const s = Math.sin(Math.min(90, Math.max(0, zenithDeg)) * DEG);
  return 1 / Math.sqrt(1 - 0.96 * s * s);
}

/** K&S eqn. 21: scattering by angle ρ (degrees) from the Moon: Rayleigh and Mie terms. */
export function moonScattering(rhoDeg: number): number {
  const rho = Math.max(rhoDeg, 0.5);
  return 10 ** 5.36 * (1.06 + Math.cos(rho * DEG) ** 2) + 10 ** (6.15 - rho / 40);
}

/** K&S eqns. 8–9: the Moon's illuminance outside the atmosphere (foot-candles) for a phase angle, degrees. */
export function moonIlluminance(phaseAngleDeg: number): number {
  const a = Math.abs(phaseAngleDeg);
  return 10 ** (-0.4 * (-12.73 + 0.026 * a + 4e-9 * a ** 4 + 16.57));
}

/** Extinction coefficient used with the K&S model, magnitudes per airmass. */
export const MOONLIGHT_EXTINCTION = 0.25;

/**
 * K&S model: moonlight at a sky point, nanolamberts. ρ is the sky point's angle from the Moon;
 * zenith distances in degrees. Nothing while the Moon is below the horizon.
 */
export function moonlightNanolamberts(phaseAngleDeg: number, moonZenithDeg: number, skyZenithDeg: number, rhoDeg: number, k = MOONLIGHT_EXTINCTION): number {
  if (moonZenithDeg > 90) return 0;
  return moonScattering(rhoDeg) * moonIlluminance(phaseAngleDeg)
    * 10 ** (-0.4 * k * scatteringAirmass(moonZenithDeg))
    * (1 - 10 ** (-0.4 * k * scatteringAirmass(skyZenithDeg)));
}

export interface SkyConditions {
  /** Zenith brightness, mag/arcsec². */
  zenithMag: number;
  /** Faintest star seen overhead. */
  limitMag: number;
  /** 0–1: how plainly the Milky Way shows against the sky. */
  milkyWay: number;
  /** The three parts at the zenith, nanolamberts (the renderer spreads them across the sky). */
  glowNl: number;
  twilightNl: number;
  moonNl: number;
}

/** Zenith conditions for a light-pollution class, the Sun's altitude and the Moon (altitude, phase angle). */
export function skyConditions(light: LightPollution, sunAltitudeDeg: number, moonAltitudeDeg: number, moonPhaseAngleDeg: number): SkyConditions {
  const glowNl = magToNanolamberts(LIGHT_POLLUTION[light].zenithMag);
  const twilightNl = twilightNanolamberts(sunAltitudeDeg);
  // Fade the Moon's light in over its last degree below the horizon (refraction and its disc).
  const moonUp = Math.max(0, Math.min(1, (moonAltitudeDeg + 1) / 1.5));
  const moonZenith = Math.min(90, 90 - moonAltitudeDeg);
  const moonNl = moonUp * moonlightNanolamberts(moonPhaseAngleDeg, moonZenith, 0, moonZenith);
  const zenithMag = nanolambertsToMag(glowNl + twilightNl + moonNl);
  return {
    zenithMag, limitMag: nakedEyeLimit(zenithMag),
    // The Milky Way's brighter parts are about 20.5–21.5 mag/arcsec²: plain at 21.7, gone by 19.5.
    milkyWay: Math.max(0, Math.min(1, (zenithMag - 19.5) / 2.2)) ** 1.2,
    glowNl, twilightNl, moonNl,
  };
}

/** Plain names for the Sun's depth below the horizon. */
export function twilightName(sunAltitudeDeg: number): string {
  if (sunAltitudeDeg > -0.833) return "Daylight";
  if (sunAltitudeDeg > -6) return "Civil twilight";
  if (sunAltitudeDeg > -12) return "Nautical twilight";
  if (sunAltitudeDeg > -18) return "Astronomical twilight";
  return "Night";
}
