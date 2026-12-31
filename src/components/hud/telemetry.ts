/**
 * Compact readouts for the target reticle: a range, light time and apparent size in the units an
 * instrument would show. Inputs are true distances from the engines' telemetry (km in the Solar
 * System view at physical scale; parsecs in the star map), never the exaggerated overview layout.
 */
import { KM_PER_AU } from "../../engine/coordinates/CoordinateSystem";
import { KM_PER_PC } from "../../engine/navigation/SpaceHandoff";
import { LY_PER_PC } from "../../engine/stars/stellarPhysics";

/** Speed of light, km/s (exact, SI). */
const C_KM_S = 299_792.458;
const AU_PER_PC = KM_PER_PC / KM_PER_AU;

const grouped = (value: number) => Math.round(value).toLocaleString("en-US");

/** Kilometres below a million, then astronomical units. */
export function rangeKmText(km: number): string {
  if (!Number.isFinite(km) || km < 0) return "—";
  if (km < 1e6) return `${grouped(km)} km`;
  const au = km / KM_PER_AU;
  return `${au.toFixed(au < 10 ? 3 : au < 100 ? 2 : 1)} AU`;
}

/** A star-map range: km or AU nearby, then light-years, millions and billions of them. */
export function rangePcText(pc: number): string {
  if (!Number.isFinite(pc) || pc < 0) return "—";
  const km = pc * KM_PER_PC;
  if (km < 1e6) return rangeKmText(km);
  const au = pc * AU_PER_PC;
  if (au < 1000) return `${au.toFixed(au < 10 ? 3 : 1)} AU`;
  const ly = pc * LY_PER_PC;
  if (ly < 1e3) return `${ly.toFixed(ly < 100 ? 2 : 1)} ly`;
  if (ly < 1e6) return `${grouped(ly)} ly`;
  if (ly < 1e9) return `${(ly / 1e6).toFixed(2)} Mly`;
  return `${(ly / 1e9).toFixed(2)} Gly`;
}

/** Time light takes over `km`: milliseconds to days. */
export function lightTimeText(km: number): string {
  if (!Number.isFinite(km) || km < 0) return "—";
  const seconds = km / C_KM_S;
  if (seconds < 1) return `${Math.round(seconds * 1000)} ms`;
  if (seconds < 60) return `${seconds.toFixed(2)} s`;
  if (seconds < 3600) return `${(seconds / 60).toFixed(1)} min`;
  if (seconds < 48 * 3600) return `${(seconds / 3600).toFixed(1)} h`;
  return `${(seconds / 86_400).toFixed(1)} d`;
}

/**
 * Apparent (angular) diameter of a sphere of `radiusKm` seen from `rangeKm` from its centre,
 * 2·asin(r/d): degrees, arcminutes or arcseconds. Null from inside the sphere.
 */
export function angularSizeText(radiusKm: number, rangeKm: number): string | null {
  if (!(radiusKm > 0) || !(rangeKm > radiusKm)) return null;
  const degrees = (2 * Math.asin(radiusKm / rangeKm) * 180) / Math.PI;
  if (degrees >= 1) return `${degrees.toFixed(1)}°`;
  if (degrees >= 1 / 60) return `${(degrees * 60).toFixed(1)}′`;
  return `${(degrees * 3600).toFixed(1)}″`;
}
