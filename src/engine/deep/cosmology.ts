/**
 * Flat ΛCDM on the star map's distance scale: H0 = 74.6 km/s/Mpc (Cosmicflows-4, as for the
 * catalogued galaxies) and Ωm = 0.315 (Planck 2018). Radiation is neglected (below 0.1% after
 * z = 3). Used to place survey galaxies by redshift, to age the model cosmic web with distance,
 * and to dim far galaxies by their luminosity distance.
 */
export const HUBBLE_KMS_MPC = 74.6;
export const OMEGA_MATTER = 0.315;
const C_KMS = 299_792.458;
const HUBBLE_DISTANCE_MPC = C_KMS / HUBBLE_KMS_MPC;

/** H(z) / H0. */
export function hubbleRatio(z: number): number {
  return Math.sqrt(OMEGA_MATTER * (1 + z) ** 3 + 1 - OMEGA_MATTER);
}

/** Comoving distance to redshift z, Mpc (Simpson's rule in z). */
export function comovingDistanceMpc(z: number): number {
  if (!(z > 0)) return 0;
  const steps = 200;
  const h = z / steps;
  let sum = 1 + 1 / hubbleRatio(z);
  for (let i = 1; i < steps; i++) sum += (i % 2 ? 4 : 2) / hubbleRatio(i * h);
  return HUBBLE_DISTANCE_MPC * sum * h / 3;
}

/** Redshift at comoving distance `distanceMpc` (inverse of comovingDistanceMpc, by bisection). */
export function redshiftAtComovingMpc(distanceMpc: number): number {
  if (!(distanceMpc > 0)) return 0;
  let low = 0, high = 1;
  while (comovingDistanceMpc(high) < distanceMpc && high < 1e4) high *= 2;
  for (let i = 0; i < 50; i++) {
    const mid = (low + high) / 2;
    if (comovingDistanceMpc(mid) < distanceMpc) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}

/** Unnormalised growing mode at scale factor a: H(a) ∫₀ᵃ da′ / (a′ H(a′))³ (Heath 1977). */
function growingMode(a: number): number {
  const steps = 400;
  const h = a / steps;
  const f = (x: number) => (x <= 0 ? 0 : 1 / (x * Math.sqrt(OMEGA_MATTER / (x * x * x) + 1 - OMEGA_MATTER)) ** 3);
  let sum = f(0) + f(a);
  for (let i = 1; i < steps; i++) sum += (i % 2 ? 4 : 2) * f(i * h);
  return Math.sqrt(OMEGA_MATTER / (a * a * a) + 1 - OMEGA_MATTER) * sum * h / 3;
}

const GROWTH_TODAY = growingMode(1);

/** Linear growth factor D(z) / D(0) for flat ΛCDM. */
export function growthFactor(z: number): number {
  return growingMode(1 / (1 + Math.max(0, z))) / GROWTH_TODAY;
}

/**
 * 1 + z at `knots` evenly spaced comoving distances from 0 to `maxMpc` (for a shader table):
 * a galaxy's flux falls as 1 / d_L², with luminosity distance d_L = (1 + z) d_C (flat space).
 */
export function stretchTable(maxMpc: number, knots: number): number[] {
  return Array.from({ length: knots }, (_, i) => 1 + redshiftAtComovingMpc((maxMpc * i) / (knots - 1)));
}

/** Linear interpolation in a table of evenly spaced knots over 0 … maxMpc (clamped at the ends). */
export function tableAt(table: readonly number[], maxMpc: number, distanceMpc: number): number {
  const x = Math.min(Math.max(distanceMpc / maxMpc, 0), 1) * (table.length - 1);
  const i = Math.min(Math.floor(x), table.length - 2);
  return table[i] + (table[i + 1] - table[i]) * (x - i);
}

/** Growth factor at `knots` evenly spaced comoving distances from 0 to `maxMpc` (for a shader table). */
export function growthTable(maxMpc: number, knots: number): number[] {
  return Array.from({ length: knots }, (_, i) => growthFactor(redshiftAtComovingMpc((maxMpc * i) / (knots - 1))));
}
