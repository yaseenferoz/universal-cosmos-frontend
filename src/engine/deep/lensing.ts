/**
 * Bending of light around a non-rotating (Schwarzschild) black hole, for the star map's lens
 * pass. Lengths are in Schwarzschild radii (Rs = 2GM/c² = 1). The camera is a static observer
 * at radius D, hovering in place (not orbiting or falling, so there is no aberration).
 *
 * A light ray leaving the camera at angle θ from the direction of the black hole has impact
 * parameter b = D sin θ / √(1 − 1/D). With u = 1/r its path obeys (du/dφ)² = G(u) = 1/b² − u² + u³.
 * Traced backwards it is either captured (b < 3√3/2 heading inward: the shadow) or escapes after
 * sweeping a polar angle Δφ around the black hole, arriving from the direction
 * cos Δφ e_r + sin Δφ e_t (e_r from the black hole to the camera, e_t the ray's sideways
 * direction). A straight line would sweep π − θ.
 *
 * The integrals are elliptic; Carlson's R_F gives them exactly, including the logarithmic
 * divergence at the photon sphere, where Gauss quadrature would not.
 */
import { CRITICAL_IMPACT } from "../../data/deep/blackHoles";

export { CRITICAL_IMPACT };
/** Captured rays in the table. */
export const CAPTURED = -1;
/** The camera never goes inside the photon sphere (r = 1.5 Rs). */
export const MIN_OBSERVER_RADIUS = 1.5;

/** Carlson's symmetric elliptic integral of the first kind, R_F(x, y, z) (at most one argument zero). */
export function carlsonRF(x: number, y: number, z: number): number {
  for (let i = 0; i < 40; i++) {
    const sx = Math.sqrt(x), sy = Math.sqrt(y), sz = Math.sqrt(z);
    const lambda = sx * (sy + sz) + sy * sz;
    x = 0.25 * (x + lambda);
    y = 0.25 * (y + lambda);
    z = 0.25 * (z + lambda);
    const mean = (x + y + z) / 3;
    const dx = 1 - x / mean, dy = 1 - y / mean, dz = 1 - z / mean;
    if (Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)) < 1e-3 || i === 39) {
      const e2 = dx * dy - dz * dz, e3 = dx * dy * dz;
      return (1 + (e2 / 24 - 0.1 - (3 * e3) / 44) * e2 + e3 / 14) / Math.sqrt(mean);
    }
  }
  return Number.NaN;
}

/** Impact parameter (Rs) of a ray leaving a static observer at radius D at angle θ from the inward radial. */
export function impactParameter(observerRadius: number, theta: number): number {
  return (observerRadius * Math.sin(theta)) / Math.sqrt(1 - 1 / observerRadius);
}

/** Angular radius of the shadow for a static observer at radius D (> 1.5 Rs), radians. */
export function shadowAngle(observerRadius: number): number {
  const d = Math.max(observerRadius, MIN_OBSERVER_RADIUS);
  return Math.asin(Math.min(1, (CRITICAL_IMPACT * Math.sqrt(1 - 1 / d)) / d));
}

/** Roots r1 < 0 ≤ r2 < r3 of u³ − u² + q (three real roots for 0 < q < 4/27), refined by Newton steps. */
function cubicRoots(q: number): [number, number, number] {
  const phase = Math.acos(Math.max(-1, Math.min(1, 1 - 13.5 * q))) / 3;
  const root = (k: number) => {
    let u = 1 / 3 + (2 / 3) * Math.cos(phase - (2 * Math.PI * k) / 3);
    for (let i = 0; i < 2; i++) {
      const slope = 3 * u * u - 2 * u;
      if (Math.abs(slope) < 1e-12) break;
      u -= (u * u * u - u * u + q) / slope;
    }
    return u;
  };
  // k = 0 is the largest root, k = 1 the turning point, k = 2 the negative root.
  return [root(2), root(1), root(0)];
}

/** ∫_y^x du / √((u − r1)(r2 − u)(r3 − u)) for r1 < y < x ≤ r2 < r3 (Carlson 1988). */
function cubicIntegral(y: number, x: number, [r1, r2, r3]: [number, number, number]): number {
  if (x - y <= 0) return 0;
  const x1 = Math.sqrt(Math.max(0, x - r1)), x2 = Math.sqrt(Math.max(0, r2 - x)), x3 = Math.sqrt(Math.max(0, r3 - x));
  const y1 = Math.sqrt(Math.max(0, y - r1)), y2 = Math.sqrt(Math.max(0, r2 - y)), y3 = Math.sqrt(Math.max(0, r3 - y));
  const span = x - y;
  const u12 = (x1 * x2 * y3 + y1 * y2 * x3) / span;
  const u13 = (x1 * x3 * y2 + y1 * y3 * x2) / span;
  const u23 = (x2 * x3 * y1 + y2 * y3 * x1) / span;
  return 2 * carlsonRF(u12 * u12, u13 * u13, u23 * u23);
}

// 24-point Gauss–Legendre nodes and weights on [0, 1] (computed once by Newton iteration).
const GAUSS = (() => {
  const n = 24, nodes: number[] = [], weights: number[] = [];
  for (let i = 1; i <= n; i++) {
    let x = Math.cos((Math.PI * (i - 0.25)) / (n + 0.5)), derivative = 1;
    for (let iteration = 0; iteration < 100; iteration++) {
      let p0 = 1, p1 = x;
      for (let k = 2; k <= n; k++) [p0, p1] = [p1, ((2 * k - 1) * x * p1 - (k - 1) * p0) / k];
      derivative = (n * (x * p1 - p0)) / (x * x - 1);
      const step = p1 / derivative;
      x -= step;
      if (Math.abs(step) < 1e-15) break;
    }
    nodes.push(0.5 * (1 - x));
    weights.push(1 / ((1 - x * x) * derivative * derivative));
  }
  return { nodes, weights };
})();

/**
 * ∫_0^{u_D} du / √G(u) for an outward ray that never turns (G > 0 on the interval, possibly zero
 * at u_D when the ray starts tangentially): u = u_D (1 − s²) removes that endpoint's square root.
 */
function outwardQuadrature(uD: number, q: number): number {
  let total = 0;
  for (let i = 0; i < GAUSS.nodes.length; i++) {
    const s = GAUSS.nodes[i];
    const u = uD * (1 - s * s);
    const g = q - u * u + u * u * u;
    total += (GAUSS.weights[i] * 2 * uD * s) / Math.sqrt(Math.max(g, 1e-300));
  }
  return total;
}

/**
 * Polar angle swept by a ray traced back from a static observer at radius D (Rs) leaving at
 * angle θ from the direction of the black hole, until it escapes; CAPTURED if it falls in.
 */
export function sweptAngle(observerRadius: number, theta: number): number {
  const d = Math.max(observerRadius, MIN_OBSERVER_RADIUS);
  const uD = 1 / d;
  const sin = Math.sin(theta);
  const inward = theta < Math.PI / 2;
  if (sin < 1e-15) return inward ? CAPTURED : 0;
  // 1/b², from b = D sin θ / √(1 − 1/D).
  const q = (uD * uD * (1 - uD)) / (sin * sin);
  const critical = 4 / 27;
  if (inward) {
    if (q >= critical) return CAPTURED;
    const roots = cubicRoots(q);
    const turn = Math.max(roots[1], uD);
    // In to the turning point, then all the way out.
    return cubicIntegral(uD, turn, roots) + cubicIntegral(0, turn, roots);
  }
  return angleFromInfinity(uD, q);
}

/**
 * Polar angle a ray with 1/b² = q sweeps between infinity and u = uD on its way in (before any
 * turning point): the same as an outward ray's from uD. NaN if no such ray reaches uD.
 */
export function angleFromInfinity(uD: number, q: number): number {
  if (q - uD * uD + uD * uD * uD < -1e-12) return Number.NaN;
  if (q < (4 / 27) * 0.999) {
    const roots = cubicRoots(q);
    if (roots[1] >= uD) return cubicIntegral(0, uD, roots);
  }
  return outwardQuadrature(uD, q);
}

/** Bending beyond a straight line (radians): Δφ − (π − θ); NaN for captured rays. */
export function deflection(observerRadius: number, theta: number): number {
  const swept = sweptAngle(observerRadius, theta);
  return swept === CAPTURED ? Number.NaN : swept - (Math.PI - theta);
}

/** Lensing is skipped where the bending stays below this fraction of a pixel. */
const NEGLIGIBLE_PX = 0.1;

export interface LensTable {
  observerRadius: number;
  /** Angular radius of the shadow (radians). */
  shadow: number;
  /** Largest angle from the black hole with visible bending (radians, ≤ π). */
  reach: number;
  /** Swept angle Δφ at θ = shadow + (reach − shadow) s³ for s = i / (size − 1); CAPTURED inside. */
  values: Float32Array;
}

/** Largest θ at which the bending still exceeds NEGLIGIBLE_PX (weak field: α ≈ (1 + cos θ) / b). */
export function lensReach(observerRadius: number, focalPx: number): number {
  const d = Math.max(observerRadius, MIN_OBSERVER_RADIUS);
  // α ≤ 2/b = 2√(1 − 1/D) / (D sin θ); below NEGLIGIBLE_PX / focal it does not show.
  const sin = (2 * Math.sqrt(1 - 1 / d) * focalPx) / (d * NEGLIGIBLE_PX);
  return sin >= 1 ? Math.PI : Math.min(Math.PI, Math.asin(sin) * 1.2);
}

/**
 * Swept angles across the visible part of the sky for a camera at radius D, spaced as s³ so
 * that the photon ring next to the shadow, where they change fastest, is finely sampled.
 */
export function buildLensTable(observerRadius: number, focalPx: number, size = 1024, target?: Float32Array): LensTable {
  const d = Math.max(observerRadius, MIN_OBSERVER_RADIUS);
  const shadow = shadowAngle(d);
  const reach = Math.max(lensReach(d, focalPx), shadow * 1.0001);
  const values = target && target.length === size ? target : new Float32Array(size);
  for (let i = 0; i < size; i++) {
    const s = i / (size - 1);
    // The first sample sits a hair outside the shadow (Δφ diverges at its edge).
    const theta = shadow + (reach - shadow) * Math.max(s * s * s, 1e-9);
    values[i] = sweptAngle(d, Math.min(theta, Math.PI));
  }
  return { observerRadius: d, shadow, reach, values };
}
