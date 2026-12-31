/**
 * The S-stars' measured Keplerian orbits around Sagittarius A* (Gillessen et al. 2017), placed
 * in the star map's axes. Orbital elements are on the sky: the Thiele–Innes constants give each
 * star's offset north and east of the black hole and along our line of sight (positive away
 * from us; Ω is the node where the star recedes, i > 90° means clockwise on the sky). Angular
 * sizes become parsecs at the black hole's measured distance.
 *
 * Approximations: two-body Kepler orbits (the measured relativistic precession of S2, 12′ per
 * orbit, is left out); positions are as seen from Earth now, which is how the orbits were fit.
 */
import type { BinaryOrbit, OrbitElements, SStarOrbit } from "../../data/deep/blackHoles";
import type { Vec3 } from "../../data/deep/milkyWay";
import { J2000_JD, solveKepler } from "../stars/keplerOrbit";

export const ARCSEC_PER_RADIAN = 206_264.806_247;
const DEG = Math.PI / 180;

/** Julian year (2000.0 = J2000) of a Julian date. */
export function julianYear(jd: number): number {
  return 2000 + (jd - J2000_JD) / 365.25;
}

/** An orbit's two in-plane axes in engine axes, parsecs: offset = P (cos E − e) + Q √(1 − e²) sin E. */
export interface SStarPath {
  orbit: OrbitElements;
  p: Vec3;
  q: Vec3;
}

/** Sky-plane basis at the black hole (engine axes) and its measured distance (pc). */
export function sStarPath(orbit: OrbitElements, basis: { north: Vec3; east: Vec3; away: Vec3 }, distancePc: number): SStarPath {
  const w = orbit.periDeg * DEG, node = orbit.nodeDeg * DEG, i = orbit.iDeg * DEG;
  const cw = Math.cos(w), sw = Math.sin(w), cn = Math.cos(node), sn = Math.sin(node), ci = Math.cos(i), si = Math.sin(i);
  // Thiele–Innes constants (north: A, F; east: B, G; away from us: C, H), per unit semi-major axis.
  const A = cw * cn - sw * sn * ci, B = cw * sn + sw * cn * ci;
  const F = -sw * cn - cw * sn * ci, G = -sw * sn + cw * cn * ci;
  const C = sw * si, H = cw * si;
  const scale = (orbit.aArcsec / ARCSEC_PER_RADIAN) * distancePc;
  const combine = (n: number, e: number, a: number): Vec3 => [0, 1, 2].map((k) =>
    scale * (n * basis.north[k] + e * basis.east[k] + a * basis.away[k])) as Vec3;
  return { orbit, p: combine(A, B, C), q: combine(F, G, H) };
}

/**
 * A stellar-mass black hole's companion orbit in the S-star form: the separation in arcseconds
 * from the Sun, Julian years. Without a measured periastron time the orbit is placed at J2000
 * (its shape and orientation are measured; where the star is along it is then not).
 */
export function binaryElements(orbit: BinaryOrbit, distancePc: number): OrbitElements {
  return {
    aArcsec: orbit.aAu / distancePc, e: orbit.e, iDeg: orbit.iDeg, nodeDeg: orbit.nodeDeg, periDeg: orbit.periDeg,
    tPeriYear: orbit.tPeriJd === null ? 2000 : julianYear(orbit.tPeriJd), periodYear: orbit.periodDays / 365.25,
  };
}

/** Unit vector along an orbit's angular momentum (engine axes), from its in-plane axes. */
export function orbitNormal(path: SStarPath): Vec3 {
  const [px, py, pz] = path.p, [qx, qy, qz] = path.q;
  const n: Vec3 = [py * qz - pz * qy, pz * qx - px * qz, px * qy - py * qx];
  const length = Math.hypot(...n) || 1;
  return [n[0] / length, n[1] / length, n[2] / length];
}

/** Offset from the black hole (pc, engine axes) at Julian date `jd`, written at `offset`. */
export function sStarOffset(path: SStarPath, jd: number, target: Float32Array | number[], offset = 0): void {
  const { orbit, p, q } = path;
  const meanAnomaly = (2 * Math.PI * (julianYear(jd) - orbit.tPeriYear)) / orbit.periodYear;
  const E = solveKepler(meanAnomaly, orbit.e);
  const x = Math.cos(E) - orbit.e, y = Math.sqrt(1 - orbit.e * orbit.e) * Math.sin(E);
  for (let k = 0; k < 3; k++) target[offset + k] = p[k] * x + q[k] * y;
}

/** The whole orbit as a closed line (`segments` points evenly spaced in eccentric anomaly). */
export function sStarLoop(path: SStarPath, segments = 256): Float32Array {
  const points = new Float32Array(segments * 3);
  const { orbit, p, q } = path;
  const minor = Math.sqrt(1 - orbit.e * orbit.e);
  for (let s = 0; s < segments; s++) {
    const E = (s / segments) * 2 * Math.PI;
    const x = Math.cos(E) - orbit.e, y = minor * Math.sin(E);
    for (let k = 0; k < 3; k++) points[s * 3 + k] = p[k] * x + q[k] * y;
  }
  return points;
}

/** Dust toward the Galactic centre in the K band, magnitudes (Fritz et al. 2011). */
export const GALACTIC_CENTRE_EXTINCTION_K = 2.42;

/**
 * Estimated visual absolute magnitude and temperature from the measured K magnitude and
 * spectral class: young early-type stars are taken as B dwarfs (25,000 K, V − K = −0.8), old
 * late-type stars as red giants (3,700 K, V − K = +3.8). Estimates for display, not measurements.
 */
export function sStarAppearance(orbit: SStarOrbit, distancePc: number): { absMagV: number; temperatureK: number } {
  const absMagK = orbit.kMag - GALACTIC_CENTRE_EXTINCTION_K - 5 * Math.log10(distancePc / 10);
  const late = orbit.type === "late";
  return { absMagV: absMagK + (late ? 3.8 : -0.8), temperatureK: late ? 3700 : 25_000 };
}
