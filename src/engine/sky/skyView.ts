import {
  DEG, applyMat3, applyTransposed, dot, extinctionMag, normalize, project, refractionDeg, unproject,
  type Mat3, type Vec3, type ViewAxes,
} from "./skyFrame";

/**
 * CPU twins of the shader steps, for placing discs, labels and the reticle and for picking:
 * refraction lift, the local scale of the projection and the visibility test the point shader
 * applies (so a tap only finds what is drawn).
 */

/** East, north, up direction lifted by refraction, with its apparent altitude (degrees). */
export function apparent(enu: Readonly<Vec3>): { direction: Vec3; altitudeDeg: number } {
  const alt = Math.asin(Math.max(-1, Math.min(1, enu[2]))) / DEG;
  const app = alt + refractionDeg(alt);
  const flat = Math.hypot(enu[0], enu[1]);
  const hx = flat > 1e-9 ? enu[0] / flat : 0, hy = flat > 1e-9 ? enu[1] / flat : 1;
  const c = Math.cos(app * DEG);
  return { direction: [hx * c, hy * c, Math.sin(app * DEG)], altitudeDeg: app };
}

/** Pixels per radian of sky at a direction (stereographic: grows as sec²(θ/2) away from the centre). */
export function localScale(axes: ViewAxes, scale: number, direction: Readonly<Vec3>): number {
  return (2 * scale) / (1 + dot(direction, axes.forward));
}

/** Magnitudes brighter than the limit after extinction (the point shader's `over`); null if hidden. */
export function pointExcess(magnitude: number, apparentAltitudeDeg: number, limitMag: number, groundOn: boolean, k: number): number | null {
  const below = apparentAltitudeDeg < -0.4;
  if (below && groundOn) return null;
  const over = limitMag - (magnitude + (below ? 0 : extinctionMag(apparentAltitudeDeg, k)));
  return over >= -0.35 ? over : null;
}

/** The point shader's pixel size (CSS px) for a point `over` magnitudes above the limit. */
export const pointSizePx = (over: number, sizeScale = 1) => Math.min(16, Math.max(2.4, 2.4 + over * 1.25)) * sizeScale;

export interface ScreenPoint { x: number; y: number }

/** Screen position (CSS px from the top left) of an east, north, up direction, or null. */
export function toScreen(axes: ViewAxes, scale: number, width: number, height: number, enu: Readonly<Vec3>): ScreenPoint | null {
  const offset = project(axes, scale, enu);
  if (!offset) return null;
  return { x: width / 2 + offset.x, y: height / 2 - offset.y };
}

/** The east, north, up direction under a screen position (CSS px from the top left). */
export function fromScreen(axes: ViewAxes, scale: number, width: number, height: number, x: number, y: number): Vec3 {
  return unproject(axes, scale, x - width / 2, height / 2 - y);
}

export interface StarPick { slot: number; distancePx: number }

/**
 * The drawn star nearest a tap, within `radiusPx` (brighter stars win close calls).
 * `directions` are J2000 unit vectors, 3 per star.
 */
export function pickStar(
  directions: Float32Array, magnitudes: Float32Array, toHorizon: Readonly<Mat3>, axes: ViewAxes, scale: number,
  tapEnu: Readonly<Vec3>, radiusPx: number, limitMag: number, groundOn: boolean, k: number,
): StarPick | null {
  const tapJ2000 = normalize(applyTransposed(toHorizon, tapEnu));
  const pxPerRad = localScale(axes, scale, tapEnu);
  const cosLimit = Math.cos(Math.min(Math.PI / 4, radiusPx / pxPerRad));
  let best: StarPick | null = null, bestScore = Infinity;
  const star: Vec3 = [0, 0, 0];
  for (let i = 0; i < magnitudes.length; i++) {
    star[0] = directions[i * 3]; star[1] = directions[i * 3 + 1]; star[2] = directions[i * 3 + 2];
    const c = dot(star, tapJ2000);
    if (c < cosLimit) continue;
    const view = apparent(applyMat3(toHorizon, star));
    const over = pointExcess(magnitudes[i], view.altitudeDeg, limitMag, groundOn, k);
    if (over === null) continue;
    const distancePx = Math.acos(Math.min(1, c)) * pxPerRad;
    const score = distancePx - Math.min(8, Math.max(0, over) * 1.2);
    if (score < bestScore) { bestScore = score; best = { slot: i, distancePx }; }
  }
  return best;
}

