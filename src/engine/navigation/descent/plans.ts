import { ATMOSPHERE_PROFILES, type AtmosphereProfile } from "./atmosphere";

const GAS_CONSTANT = 8.314462618;

/**
 * How each world is landed on, after the missions that did it (or would): the vehicle's
 * ballistic coefficients β = m / (C_D A), the triggers between stages, and the guidance targets.
 * Values are rounded from the cited mission reports; the vehicles are simplified (point masses,
 * no winds, a constant lift-to-drag ratio). Altitudes in triggers and targets are above the
 * landing site; entry altitudes are above the datum.
 */

export interface StageEnd {
  /** End when the Mach number falls below this. */
  machBelow?: number;
  /** End below this altitude above the site, m. */
  altitudeBelowM?: number;
  /** End this long after the stage began, s. */
  afterSeconds?: number;
}

export interface DragStage {
  kind: "entry" | "parachute" | "drag";
  label: string;
  /** Mass over drag coefficient times reference area, kg/m². */
  ballisticKgM2: number;
  /** Vertical lift-to-drag ratio (the lift that points up, on average). */
  liftToDrag?: number;
  /**
   * Seconds over which the drag area changes from the previous stage's to this one's (a canopy
   * inflating, or opening reefed in steps); without it the change is instant.
   */
  inflationS?: number;
  end: StageEnd;
  displaySeconds: number;
}

export interface GuidedStage {
  kind: "powered";
  label: string;
  /** Target, above the site: altitude, range to go, horizontal and vertical speed (negative down). */
  target: { altitudeM: number; rangeM: number; horizontalMs: number; verticalMs: number };
  /** Time to go, s; or (null) twice the altitude over the descent rate at the start, as for a constant deceleration. */
  durationS: number | null;
  displaySeconds: number;
}

export interface VerticalStage {
  kind: "vertical";
  label: string;
  /** Constant descent rate, m/s (positive). */
  rateMs: number;
  /** Down to this altitude above the site (null: the end of the descent). */
  toAltitudeM: number | null;
  displaySeconds: number;
}

export type DescentStage = DragStage | GuidedStage | VerticalStage;

export interface EntryState {
  /** Above the datum, m. */
  altitudeM: number;
  /** Relative to the rotating atmosphere, m/s. */
  speedMs: number;
  flightPathDeg: number;
}

export interface DescentPlan {
  /** "Sky-crane entry, descent and landing". */
  title: string;
  /** The mission reports the numbers come from. */
  reference: string;
  atmosphere: AtmosphereProfile | null;
  /** Atmospheric entry, or (airless) the start of the powered descent from a low descent orbit. */
  start: { kind: "entry"; state: EntryState } | { kind: "orbit"; altitudeM: number; speedMs: number; rangeM: number };
  stages: DescentStage[];
  /** Horizontal distance (m) the final guided stage closes after the drag stages (a divert); atmospheric plans only. */
  divertM: number;
}

export interface BodyParameters {
  id: string;
  gmM3s2: number;
  radiusM: number;
  /** Sidereal rotation rate, rad/s (retrograde negative). */
  rotationRadS: number;
}

/** Entry speed from a hyperbolic approach: √(v∞² + 2GM/r), less the atmosphere's rotation (an equatorial prograde entry). */
export function entrySpeed(body: BodyParameters, altitudeM: number, vInfinityMs: number): number {
  const r = body.radiusM + altitudeM;
  return Math.sqrt(vInfinityMs ** 2 + (2 * body.gmM3s2) / r) - Math.abs(body.rotationRadS) * r;
}

/** Speed at periapsis of a descent orbit between two altitudes (vis-viva). */
export function periapsisSpeed(body: BodyParameters, periapsisM: number, apoapsisM: number): number {
  const rp = body.radiusM + periapsisM, ra = body.radiusM + apoapsisM;
  return Math.sqrt(body.gmM3s2 * (2 / rp - 2 / (rp + ra)));
}

const MOON_GRAVITY = 1.62;
const APOLLO_PDI_M = 15_200;

/**
 * Airless worlds: an Apollo-style powered descent (Bennett 1970, NASA TM X-58040), scaled. It starts
 * at the low point of a descent orbit (Apollo: 15.2 km × 111 km, 1.69 km/s at the Moon) and brakes
 * at twice the local gravity to High Gate (2.2 km up, 7.9 km short, 135 m/s across and 30 m/s down at
 * the Moon), then pitches over for the approach to Low Gate (150 m, 400 m short, 18 and 5 m/s), and
 * lands from 10 m at 1 m/s. Smaller worlds scale lengths by their radius (to the Moon's, held within
 * 5–100%), and speeds and times as dynamically similar paths do: speed ∝ √(g L), time ∝ L / speed.
 * Worlds with stronger gravity keep Apollo's gates and speeds (the engine works harder instead), so
 * the touchdown stays at 1 m/s; only the braking from their faster orbits takes longer.
 */
export function airlessPlan(body: BodyParameters): DescentPlan {
  const g = body.gmM3s2 / body.radiusM ** 2;
  const scale = Math.max(0.05, Math.min(1, body.radiusM / 1_737_400));
  const speed = Math.min(1, Math.sqrt((g / MOON_GRAVITY) * scale)), time = scale / speed;
  const altitudeM = APOLLO_PDI_M * scale;
  const startSpeed = periapsisSpeed(body, altitudeM, 111_000 * scale);
  const highGate = { altitudeM: 2200 * scale, rangeM: 7900 * scale, horizontalMs: 135 * speed, verticalMs: -30 * speed };
  const brakingS = (startSpeed - highGate.horizontalMs) / (2 * g);
  return {
    title: "Apollo-style powered descent",
    reference: "Apollo lunar descent profile (Bennett 1970, NASA TM X-58040), scaled to this world's size and gravity",
    atmosphere: null,
    // Range at the start: the braking distance at a near-constant deceleration, plus High Gate's.
    start: { kind: "orbit", altitudeM, speedMs: startSpeed, rangeM: highGate.rangeM + (brakingS * (startSpeed + highGate.horizontalMs)) / 2 },
    stages: [
      { kind: "powered", label: "Braking burn", target: highGate, durationS: brakingS, displaySeconds: 8 },
      { kind: "powered", label: "Approach", target: { altitudeM: 150 * scale, rangeM: 400 * scale, horizontalMs: 18 * speed, verticalMs: -5 * speed },
        durationS: 110 * time, displaySeconds: 5 },
      { kind: "powered", label: "Landing", target: { altitudeM: 10 * Math.max(scale, 0.3), rangeM: 0, horizontalMs: 0, verticalMs: -1 * Math.max(speed, 0.3) },
        durationS: 50 * time, displaySeconds: 4 },
      { kind: "vertical", label: "Touchdown", rateMs: Math.max(speed, 0.3), toAltitudeM: null, displaySeconds: 3 },
    ],
    divertM: 0,
  };
}

export function marsPlan(body: BodyParameters): DescentPlan {
  return {
    title: "Sky-crane entry, descent and landing",
    reference: "Mars 2020 and MSL entry, descent and landing (Way et al. 2013; Nelessen et al. 2019)",
    atmosphere: ATMOSPHERE_PROFILES.mars,
    start: { kind: "entry", state: { altitudeM: 125_000, speedMs: entrySpeed(body, 125_000, 2650), flightPathDeg: -15.5 } },
    stages: [
      // 3,440 kg in a 4.5 m aeroshell (C_D ≈ 1.68); guided bank reversals keep most of its 0.24 lift pointing up.
      { kind: "entry", label: "Entry: guided hypersonic flight", ballisticKgM2: 130, liftToDrag: 0.18, end: { machBelow: 1.75 }, displaySeconds: 7 },
      // 21.5 m supersonic parachute (C_D ≈ 0.55), heat shield gone: about 3,000 kg.
      { kind: "parachute", label: "Parachute", ballisticKgM2: 15, inflationS: 1, end: { altitudeBelowM: 2100 }, displaySeconds: 5 },
      { kind: "powered", label: "Powered descent", target: { altitudeM: 21, rangeM: 0, horizontalMs: 0, verticalMs: -0.75 }, durationS: null, displaySeconds: 5 },
      { kind: "vertical", label: "Sky crane: bridles deploy", rateMs: 1.3, toAltitudeM: 13.4, displaySeconds: 2 },
      { kind: "vertical", label: "Sky crane: touchdown", rateMs: 0.75, toAltitudeM: null, displaySeconds: 3 },
    ],
    divertM: 600,
  };
}

export function venusPlan(body: BodyParameters, profile: AtmosphereProfile = ATMOSPHERE_PROFILES.venus): DescentPlan {
  return {
    title: "Venera-style descent",
    reference: "Venera 9–14 landers (as summarised in Venus, Hunten et al. eds., University of Arizona Press 1983)",
    atmosphere: profile,
    start: { kind: "entry", state: { altitudeM: 200_000, speedMs: entrySpeed(body, 200_000, 3000), flightPathDeg: -20 } },
    stages: [
      // About 1,660 kg in a 2.4 m sphere-cone (C_D ≈ 1).
      { kind: "entry", label: "Entry: peak heating and deceleration", ballisticKgM2: 370, end: { machBelow: 0.9 }, displaySeconds: 7 },
      { kind: "parachute", label: "Parachutes through the clouds", ballisticKgM2: 35, inflationS: 2, end: { altitudeBelowM: 47_000 }, displaySeconds: 5 },
      // Parachute released: the aerobraking disk alone, slowed by the dense lower atmosphere to ~7.5 m/s.
      { kind: "drag", label: "Free fall on the drag disk", ballisticKgM2: 206, end: {}, displaySeconds: 8 },
    ],
    divertM: 0,
  };
}

export function titanPlan(body: BodyParameters): DescentPlan {
  return {
    title: "Huygens-style descent",
    reference: "Huygens probe descent (Lebreton et al. 2005, Nature 438, 758)",
    atmosphere: ATMOSPHERE_PROFILES.titan,
    start: { kind: "entry", state: { altitudeM: 1_270_000, speedMs: entrySpeed(body, 1_270_000, 5600), flightPathDeg: -65 } },
    stages: [
      // 319 kg behind a 2.7 m heat shield (C_D ≈ 1.34).
      { kind: "entry", label: "Entry", ballisticKgM2: 41.5, end: { machBelow: 1.5 }, displaySeconds: 6 },
      // 8.3 m main parachute for 15 minutes, then the 3.03 m stabiliser to the ground (~4.5–5 m/s).
      { kind: "parachute", label: "Main parachute", ballisticKgM2: 6.7, inflationS: 1, end: { afterSeconds: 900 }, displaySeconds: 5 },
      { kind: "parachute", label: "Stabiliser parachute", ballisticKgM2: 50, end: {}, displaySeconds: 8 },
    ],
    divertM: 0,
  };
}

/** Return from low orbit: the entry speed is the orbital speed less the atmosphere's, so it needs no body. */
export function earthPlan(): DescentPlan {
  return {
    title: "Soyuz-style return",
    reference: "Soyuz descent module landing sequence (Hall & Shayler 2003)",
    atmosphere: ATMOSPHERE_PROFILES.earth,
    start: { kind: "entry", state: { altitudeM: 120_000, speedMs: 7600, flightPathDeg: -1.35 } },
    stages: [
      // About 2,900 kg, 2.2 m across (C_D ≈ 1.3); offset centre of mass gives L/D ≈ 0.3, half of it up.
      { kind: "entry", label: "Entry: plasma and peak deceleration", ballisticKgM2: 500, liftToDrag: 0.15, end: { altitudeBelowM: 10_500 }, displaySeconds: 7 },
      { kind: "parachute", label: "Drogue parachutes", ballisticKgM2: 150, inflationS: 2, end: { altitudeBelowM: 8500 }, displaySeconds: 3 },
      // 1,000 m² main canopy (C_D ≈ 0.8), opened reefed and then in full: about 7 m/s near the ground.
      { kind: "parachute", label: "Main parachute", ballisticKgM2: 3.6, inflationS: 20, end: { altitudeBelowM: 3 }, displaySeconds: 6 },
      { kind: "vertical", label: "Soft-landing rockets", rateMs: 1.5, toAltitudeM: null, displaySeconds: 2 },
    ],
    divertM: 0,
  };
}

/** Earth's scale height near the ground (RT/Mg at 288 K), m: the scale for moving Soyuz's entry interface. */
const EARTH_SCALE_HEIGHT_M = 8_430;

/**
 * Rocky exoplanets drawn with a nitrogen or CO₂ atmosphere (no probe has visited one): the Soyuz
 * sequence from low orbit. The entry interface (120 km at Earth) moves with the atmosphere's
 * scale height RT/(Mg) near the ground, and the entry speed is the circular orbital speed there,
 * less the atmosphere's rotation.
 */
export function capsulePlan(body: BodyParameters, profile: AtmosphereProfile): DescentPlan {
  const earth = earthPlan();
  const gravity = body.gmM3s2 / body.radiusM ** 2;
  const scaleHeightM = (GAS_CONSTANT * profile.temperature[0][1]) / (profile.molarMassKgPerMol * gravity);
  const altitudeM = Math.min(400_000, Math.max(60_000, (120_000 * scaleHeightM) / EARTH_SCALE_HEIGHT_M));
  const r = body.radiusM + altitudeM;
  return {
    ...earth,
    title: "Soyuz-style entry from orbit",
    reference: `${earth.reference}, with the entry interface and speed scaled to this planet`,
    atmosphere: profile,
    start: { kind: "entry", state: { altitudeM, speedMs: Math.sqrt(body.gmM3s2 / r) - Math.abs(body.rotationRadS) * r, flightPathDeg: -1.35 } },
  };
}

/** Galileo-style probe (Young et al. 1996; Seiff et al. 1998): to cloud-level flight. */
export function giantPlan(body: BodyParameters, profile: AtmosphereProfile): DescentPlan {
  return {
    title: "Galileo-style entry probe",
    reference: "Galileo probe entry and descent at Jupiter (Young et al. 1996, Science 272, 837; Seiff et al. 1998)",
    atmosphere: profile,
    start: { kind: "entry", state: { altitudeM: 450_000, speedMs: entrySpeed(body, 450_000, 5600), flightPathDeg: -8.4 } },
    stages: [
      // 339 kg behind a 1.26 m carbon-phenolic heat shield (C_D ≈ 1.05).
      { kind: "entry", label: "Entry: the fastest ever flown", ballisticKgM2: 259, end: { machBelow: 0.9 }, displaySeconds: 8 },
      // 2.5 m main parachute with the 121 kg descent module.
      { kind: "parachute", label: "Parachute", ballisticKgM2: 33, inflationS: 1, end: {}, displaySeconds: 7 },
    ],
    divertM: 0,
  };
}

/**
 * Bodies with their own plans. Other worlds with a given atmosphere get the Galileo-style probe
 * through it when it is a giant's envelope; over a surface, a Venera-style lander when it is
 * denser than 20 bar (a Venus-like greenhouse) and a Soyuz-style capsule otherwise. Every other
 * world is treated as airless. (Pluto and Triton have atmospheres of about 1 Pa and 1.4 Pa: far
 * too thin to slow a lander.)
 */
export function descentPlanFor(body: BodyParameters, atmosphere: AtmosphereProfile | null = null, surface = false): DescentPlan {
  switch (body.id) {
    case "mars": return marsPlan(body);
    case "venus": return venusPlan(body);
    case "titan": return titanPlan(body);
    case "earth": return earthPlan();
    case "jupiter": case "saturn": case "uranus": case "neptune": return giantPlan(body, ATMOSPHERE_PROFILES[body.id]);
    default:
      if (!atmosphere) return airlessPlan(body);
      if (!surface) return giantPlan(body, atmosphere);
      return atmosphere.surfacePressurePa > 2e6 ? venusPlan(body, atmosphere) : capsulePlan(body, atmosphere);
  }
}
