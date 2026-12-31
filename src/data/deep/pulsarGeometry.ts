/**
 * Geometry of a pulsar's close-up: the angles between its spin axis, its magnetic axis and our
 * line of sight; the width of its radio beam and the height it is emitted from; its polar caps;
 * and the bending of light by its gravity. Angles in degrees unless named Rad, lengths in km.
 *
 * Standard picture (e.g. Lorimer & Kramer 2005, Handbook of Pulsar Astronomy, ch. 3): a dipole
 * field turning with the star. Field lines that reach the light cylinder (R_LC = cP/2π) are open;
 * radio waves are emitted along them at a few hundred km and beamed along the field, so the beam
 * is a cone around the magnetic axis whose half-width ρ follows from the emission height r:
 * the last open field line has sin²θ = r/R_LC there, and the field points at θ + atan(½ tan θ)
 * from the axis (≈ 1.5 √(r/R_LC) for small angles).
 *
 * α is the magnetic inclination (spin axis to magnetic axis), ζ the angle between the spin axis
 * and our line of sight, and β = ζ − α the closest approach of the magnetic axis to the line of
 * sight; we see pulses when |β| < ρ (and the pulse width W then satisfies
 * cos ρ = cos α cos ζ + sin α sin ζ cos(W/2): Gil, Gronkowski & Rudnicki 1984).
 */
import { lightCylinderKm, NEUTRON_STAR_RADIUS_KM, periodS, type Pulsar } from "./pulsars";

/** Rankin (1993, ApJ 405, 285): outer-cone half-width ρ = 5.4° P^−½ (P in seconds) at 1 GHz. */
export const RANKIN_RHO_DEG = 5.4;
/** Magnetic inclination assumed where none is measured. */
export const DEFAULT_INCLINATION_DEG = 45;
/** Emission is taken to be no higher than this fraction of the light cylinder (millisecond pulsars). */
export const MAX_EMISSION_FRACTION = 0.5;
/** No beam is drawn wider than this half-angle. */
export const MAX_BEAM_DEG = 89;
/** A radio-quiet pulsar's radio beam is drawn missing our line of sight by this much beyond its edge. */
export const RADIO_QUIET_MISS_DEG = 10;
/** Mass assumed for every neutron star (typical of measured ones), solar masses. */
export const NEUTRON_STAR_MASS_SOLAR = 1.4;
/** Schwarzschild radius per solar mass, km (2GM☉/c²). */
export const RS_KM_PER_SOLAR_MASS = 2.953;

const RAD = Math.PI / 180;

/** Half-width (radians) of the open-field-line cone at emission radius r (km from the centre). */
export function openFieldBeamRad(radiusKm: number, lightCylinder: number): number {
  const theta = Math.asin(Math.sqrt(Math.min(1, radiusKm / lightCylinder)));
  return theta + Math.atan(0.5 * Math.tan(theta));
}

/** Emission radius (km from the centre) at which the open field lines fan out to ρ (radians). */
export function emissionRadiusKm(rhoRad: number, lightCylinder: number): number {
  // openFieldBeamRad rises monotonically with θ over 0–π/2, so bisect for θ.
  let low = 0, high = Math.PI / 2;
  for (let i = 0; i < 60; i++) {
    const mid = (low + high) / 2;
    if (mid + Math.atan(0.5 * Math.tan(mid)) < rhoRad) low = mid;
    else high = mid;
  }
  const theta = (low + high) / 2;
  return lightCylinder * Math.sin(theta) ** 2;
}

/** Half-angle (degrees) of the hot polar cap where the open field lines leave the surface. */
export function polarCapDeg(pulsar: Pick<Pulsar, "spinHz">): number {
  return Math.asin(Math.sqrt(Math.min(1, NEUTRON_STAR_RADIUS_KM / lightCylinderKm(pulsar)))) / RAD;
}

/** Beam half-width from a measured pulse width W (degrees of rotation) and the geometry: Gil et al. 1984. */
export function rhoFromPulseWidthDeg(alphaDeg: number, zetaDeg: number, widthDeg: number): number {
  const a = alphaDeg * RAD, z = zetaDeg * RAD, w = widthDeg * RAD;
  const cos = Math.cos(a) * Math.cos(z) + Math.sin(a) * Math.sin(z) * Math.cos(w / 2);
  return Math.acos(Math.max(-1, Math.min(1, cos))) / RAD;
}

/** Rankin's relation; the measured pulse width; capped at half the light cylinder; or widened until
 * the published angles let it reach us. */
export type BeamWidthSource = "pulse width" | "Rankin" | "light cylinder" | "measured angles";

export interface PulsarGeometry {
  /** Spin axis to magnetic axis; measured or assumed. */
  alphaDeg: number;
  alphaMeasured: boolean;
  /** Spin axis to the line of sight to the Sun. */
  zetaDeg: number;
  /** ζ − α: how close the magnetic axis passes to our line of sight. */
  betaDeg: number;
  /** How close the nearer of the two magnetic poles passes to our line of sight. */
  closestApproachDeg: number;
  /** The spin axis's position angle on the sky (N through E) where it is measured (X-ray torus). */
  axisPositionAngleDeg: number | null;
  /** Radio beam half-width, where it comes from, and the emission radius (km from the centre). */
  rhoDeg: number;
  rhoFrom: BeamWidthSource;
  emissionRadiusKm: number;
  /** Whether a radio beam is drawn, and whether it sweeps across the Sun. */
  radioBeam: boolean;
  sweepsSun: boolean;
  polarCapDeg: number;
}

/**
 * The geometry drawn for a pulsar. Measured values are used where the catalogue has them (α, β,
 * W10; the spin axis from X-ray tori); otherwise the beam centre is taken to cross our line of
 * sight (β = 0) for pulsars we see in radio, and to miss it for radio-quiet ones.
 */
export function pulsarGeometry(pulsar: Pulsar): PulsarGeometry {
  const lightCylinder = lightCylinderKm(pulsar);
  const maxRhoDeg = openFieldBeamRad(lightCylinder * MAX_EMISSION_FRACTION, lightCylinder) / RAD;
  const rankin = RANKIN_RHO_DEG / Math.sqrt(periodS(pulsar));
  let rhoDeg = Math.min(rankin, maxRhoDeg);
  let rhoFrom: BeamWidthSource = rankin > maxRhoDeg ? "light cylinder" : "Rankin";
  const radioBeam = pulsar.kind !== "thermal" && !(pulsar.kind === "magnetar" && pulsar.radioQuiet);
  const sweepsSun = radioBeam && !pulsar.radioQuiet;
  const miss = rhoDeg + RADIO_QUIET_MISS_DEG;
  const torus = pulsar.spinAxisSky;
  let alphaDeg: number, betaDeg: number, zetaDeg: number;
  const alphaMeasured = pulsar.magneticInclinationDeg !== null;
  if (torus) {
    zetaDeg = torus.inclinationDeg;
    if (alphaMeasured) alphaDeg = pulsar.magneticInclinationDeg!;
    else if (sweepsSun || !radioBeam) alphaDeg = zetaDeg;
    else alphaDeg = zetaDeg - miss >= 0 ? zetaDeg - miss : zetaDeg + miss;
    betaDeg = zetaDeg - alphaDeg;
  } else {
    alphaDeg = pulsar.magneticInclinationDeg ?? DEFAULT_INCLINATION_DEG;
    betaDeg = pulsar.impactAngleDeg ?? (sweepsSun || !radioBeam ? 0 : miss);
    zetaDeg = Math.max(0, Math.min(180, alphaDeg + betaDeg));
    betaDeg = zetaDeg - alphaDeg;
  }
  // Published α runs 0–180°: the pole at 180° − α is the other end of the magnetic axis, and
  // either may be the one that sweeps past us.
  const nearPoleDeg = Math.abs(betaDeg) <= Math.abs(zetaDeg + alphaDeg - 180) ? alphaDeg : 180 - alphaDeg;
  const closestApproachDeg = Math.abs(zetaDeg - nearPoleDeg);
  // With the geometry measured, the 10% pulse width gives the beam's own width.
  const geometryMeasured = alphaMeasured && (pulsar.impactAngleDeg !== null || torus !== null);
  if (sweepsSun && geometryMeasured && pulsar.pulseWidth10Ms !== null) {
    const widthDeg = (pulsar.pulseWidth10Ms / 1000 / periodS(pulsar)) * 360;
    const measured = rhoFromPulseWidthDeg(nearPoleDeg, zetaDeg, Math.min(widthDeg, 359));
    if (measured > closestApproachDeg && measured <= maxRhoDeg) {
      rhoDeg = measured;
      rhoFrom = "pulse width";
    }
  }
  // A beam we see must reach our line of sight; some published angles need a wider one.
  if (sweepsSun && rhoDeg <= closestApproachDeg) {
    rhoDeg = Math.min(MAX_BEAM_DEG, closestApproachDeg + 1);
    rhoFrom = "measured angles";
  }
  return {
    alphaDeg, alphaMeasured, zetaDeg, betaDeg, closestApproachDeg,
    axisPositionAngleDeg: torus?.positionAngleDeg ?? null,
    rhoDeg, rhoFrom,
    emissionRadiusKm: emissionRadiusKm(rhoDeg * RAD, lightCylinder),
    radioBeam, sweepsSun,
    polarCapDeg: polarCapDeg(pulsar),
  };
}

/** Schwarzschild radius of the assumed 1.4 M☉ neutron star, km. */
export function neutronStarSchwarzschildKm(): number {
  return NEUTRON_STAR_MASS_SOLAR * RS_KM_PER_SOLAR_MASS;
}

/** Apparent radius seen from far away: light bending makes it R / √(1 − Rs/R), km. */
export function apparentRadiusKm(): number {
  return NEUTRON_STAR_RADIUS_KM / Math.sqrt(1 - neutronStarSchwarzschildKm() / NEUTRON_STAR_RADIUS_KM);
}

/** Fraction of the surface in view at once from far away (Beloborodov 2002's approximation). */
export function visibleSurfaceFraction(): number {
  const u = neutronStarSchwarzschildKm() / NEUTRON_STAR_RADIUS_KM;
  const cosPsiMax = Math.max(-1, 1 - 1 / (1 - u));
  return (1 - cosPsiMax) / 2;
}

/** Gravitational redshift of light from the surface, z = 1/√(1 − Rs/R) − 1. */
export function surfaceRedshift(): number {
  return 1 / Math.sqrt(1 - neutronStarSchwarzschildKm() / NEUTRON_STAR_RADIUS_KM) - 1;
}
