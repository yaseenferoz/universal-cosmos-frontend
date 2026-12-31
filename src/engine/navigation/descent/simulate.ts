import { buildAtmosphere, type Atmosphere } from "./atmosphere";
import type { BodyParameters, DescentPlan, DescentStage, GuidedStage } from "./plans";

/**
 * A descent flown as physics: the vehicle as a point mass over a spherical, non-rotating world
 * (speeds are relative to the atmosphere), in the vertical plane of its ground track toward the
 * site. Drag stages integrate (RK4, adaptive step)
 *   dvx/dt = −D vx/v − L vh/v − vx vh/r,   dvh/dt = −D vh/v + L vx/v + vx²/r − g(r),
 * with D = ρ v² / (2β), L = (L/D) D and ρ from the hydrostatic atmosphere; while a canopy
 * inflates, 1/β (the drag area per unit mass) moves linearly to the new stage's. Powered stages fly
 * Apollo's explicit "E-guidance" (Cherry 1964): from time to go τ, the commanded acceleration
 * a = 6 (r_T − r)/τ² − (4 v + 2 v_T)/τ meets the target's position and velocity together.
 * Vertical stages descend at a constant rate.
 */

export interface DescentSample {
  /** Mission time since the start, s. */
  t: number;
  /** Above the landing site, m. */
  altitudeM: number;
  /** Ground distance still to go to the site, m. */
  rangeM: number;
  /** Speed along the ground track (toward the site) and vertically (up positive), m/s. */
  horizontalMs: number;
  verticalMs: number;
  /** Felt (non-gravitational) acceleration: drag and lift, or thrust, m/s². */
  accelMs2: number;
  /** Mach number (0 without an atmosphere). */
  mach: number;
  stage: number;
}

export interface StageSpan {
  label: string;
  kind: DescentStage["kind"];
  startT: number;
  endT: number;
  displaySeconds: number;
}

export interface DescentTrajectory {
  title: string;
  reference: string;
  samples: DescentSample[];
  stages: StageSpan[];
  durationS: number;
  /** Highest felt acceleration, m/s². */
  peakAccelMs2: number;
  /** At the entry interface, relative to the atmosphere (null: powered descent from orbit). */
  entrySpeedMs: number | null;
  /** Ground-level gravity at the site, m/s² (for g units). */
  siteGravityMs2: number;
}

interface State {
  t: number;
  h: number;
  x: number;
  vx: number;
  vh: number;
}

const DEG = Math.PI / 180;

export function simulateDescent(plan: DescentPlan, body: BodyParameters, site: { elevationM: number; finalAltitudeM: number }): DescentTrajectory {
  const R = body.radiusM + site.elevationM;
  const gravity = (h: number) => body.gmM3s2 / (R + h) ** 2;
  const entry = plan.start.kind === "entry" ? plan.start.state : null;
  const atmosphere: Atmosphere | null = plan.atmosphere && entry
    ? buildAtmosphere(plan.atmosphere, body.gmM3s2, body.radiusM, entry.altitudeM + 20_000, Math.min(-10_000, site.elevationM - 2000))
    : null;
  const air = (h: number) => (atmosphere ? atmosphere.density(h + site.elevationM) : 0);
  const sound = (h: number) => (atmosphere ? atmosphere.speedOfSound(h + site.elevationM) : 1);
  const state: State = entry
    ? { t: 0, h: entry.altitudeM - site.elevationM, x: 0, vx: entry.speedMs * Math.cos(entry.flightPathDeg * DEG), vh: entry.speedMs * Math.sin(entry.flightPathDeg * DEG) }
    : plan.start.kind === "orbit" ? { t: 0, h: plan.start.altitudeM, x: -plan.start.rangeM, vx: plan.start.speedMs, vh: 0 } : { t: 0, h: 0, x: 0, vx: 0, vh: 0 };
  const samples: DescentSample[] = [];
  const stages: StageSpan[] = [];
  let peak = 0, shifted = false, landed = false, previousBeta: number | null = null;
  const record = (accel: number, stage: number) => {
    peak = Math.max(peak, accel);
    samples.push({ t: state.t, altitudeM: state.h, rangeM: -state.x, horizontalMs: state.vx, verticalMs: state.vh, accelMs2: accel,
      mach: atmosphere ? Math.hypot(state.vx, state.vh) / sound(state.h) : 0, stage });
  };
  const shiftTo = (x: number) => {
    const offset = x - state.x;
    state.x = x;
    for (const sample of samples) sample.rangeM -= offset;
  };

  plan.stages.forEach((stage, index) => {
    if (landed) return;
    const start = state.t;
    if (stage.kind === "powered") {
      if (!shifted && entry) {
        shiftTo(-plan.divertM);
        shifted = true;
      }
      flyGuided(stage, index);
    } else if (stage.kind === "vertical") {
      state.vx = 0;
      state.vh = -stage.rateMs;
      record(gravity(state.h), index);
      const to = stage.toAltitudeM ?? site.finalAltitudeM;
      const seconds = Math.max(0, state.h - to) / stage.rateMs;
      state.t += seconds;
      state.h = Math.min(state.h, to);
      state.vx = 0;
      state.vh = -stage.rateMs;
      record(gravity(state.h), index);
      if (stage.toAltitudeM === null) landed = true;
    } else {
      flyDrag(stage, index);
    }
    stages.push({ label: stage.label, kind: stage.kind, startT: start, endT: state.t, displaySeconds: stage.displaySeconds });
  });
  if (!shifted && entry) shiftTo(0);

  return {
    title: plan.title, reference: plan.reference, samples, stages, durationS: state.t, peakAccelMs2: peak,
    entrySpeedMs: entry ? entry.speedMs : null, siteGravityMs2: gravity(0),
  };

  type Drag = { beta: (t: number) => number; lift: number };

  function aero(s: State, drag: Drag): { ax: number; ah: number; felt: number } {
    const v = Math.hypot(s.vx, s.vh);
    if (v < 1e-9) return { ax: 0, ah: 0, felt: 0 };
    const d = (air(s.h) * v * v) / (2 * drag.beta(s.t)), lift = drag.lift * d;
    return { ax: (-d * s.vx - lift * s.vh) / v, ah: (-d * s.vh + lift * s.vx) / v, felt: Math.hypot(d, lift) };
  }

  function derivative(s: State, drag: Drag): State {
    const r = R + s.h, a = aero(s, drag);
    return { t: 1, h: s.vh, x: (s.vx * R) / r, vx: a.ax - (s.vx * s.vh) / r, vh: a.ah + (s.vx * s.vx) / r - gravity(s.h) };
  }

  function flyDrag(stage: Extract<DescentStage, { kind: "entry" | "parachute" | "drag" }>, index: number): void {
    const start = state.t, from = previousBeta ?? stage.ballisticKgM2, inflation = stage.inflationS ?? 0;
    const drag: Drag = {
      lift: stage.liftToDrag ?? 0,
      beta: (t) => {
        const f = inflation > 0 ? Math.min(1, Math.max(0, (t - start) / inflation)) : 1;
        return 1 / (1 / from + (1 / stage.ballisticKgM2 - 1 / from) * f);
      },
    };
    previousBeta = stage.ballisticKgM2;
    record(aero(state, drag).felt, index);
    for (let step = 0; step < 200_000; step++) {
      const d = derivative(state, drag);
      const accel = Math.hypot(d.vx, d.vh), speed = Math.hypot(state.vx, state.vh);
      // Steps of at most 0.5% of the speed and 1% of the altitude (and 2 s; 0.1 s while inflating).
      let dt = Math.min(state.t - start < inflation ? 0.1 : 2, (0.005 * Math.max(speed, 1)) / Math.max(accel, 1e-6), (0.01 * Math.max(state.h - site.finalAltitudeM, 1)) / Math.max(Math.abs(state.vh), 1e-3));
      dt = Math.max(dt, 1e-4);
      const before = { ...state };
      rk4(dt, drag);
      if (state.h <= site.finalAltitudeM) {
        // Down: interpolate the step to the final altitude.
        const f = (before.h - site.finalAltitudeM) / Math.max(before.h - state.h, 1e-9);
        state.t = before.t + f * dt;
        state.x = before.x + f * (state.x - before.x);
        state.vx = before.vx + f * (state.vx - before.vx);
        state.vh = before.vh + f * (state.vh - before.vh);
        state.h = site.finalAltitudeM;
        record(aero(state, drag).felt, index);
        landed = true;
        return;
      }
      record(aero(state, drag).felt, index);
      const end = stage.end, v = Math.hypot(state.vx, state.vh);
      if ((end.machBelow !== undefined && v / sound(state.h) < end.machBelow && state.h < (entry?.altitudeM ?? Infinity) * 0.9)
        || (end.altitudeBelowM !== undefined && state.h < end.altitudeBelowM)
        || (end.afterSeconds !== undefined && state.t - start >= end.afterSeconds)) return;
    }
  }

  function rk4(dt: number, drag: Drag): void {
    const add = (s: State, d: State, k: number): State => ({ t: s.t + d.t * k, h: s.h + d.h * k, x: s.x + d.x * k, vx: s.vx + d.vx * k, vh: s.vh + d.vh * k });
    const k1 = derivative(state, drag);
    const k2 = derivative(add(state, k1, dt / 2), drag);
    const k3 = derivative(add(state, k2, dt / 2), drag);
    const k4 = derivative(add(state, k3, dt), drag);
    for (const key of ["t", "h", "x", "vx", "vh"] as const)
      state[key] += (dt / 6) * (k1[key] + 2 * k2[key] + 2 * k3[key] + k4[key]);
  }

  function flyGuided(stage: GuidedStage, index: number): void {
    const target = stage.target;
    const duration = stage.durationS ?? Math.max(10, (2 * Math.max(state.h - target.altitudeM, 1)) / Math.max(1, Math.abs(state.vh)));
    const steps = Math.max(50, Math.min(4000, Math.ceil(duration / 0.05)));
    const dt = duration / steps;
    const xT = -target.rangeM;
    for (let n = 0; n < steps; n++) {
      const tau = duration - n * dt;
      const ax = (6 * (xT - state.x)) / tau ** 2 - (4 * state.vx + 2 * target.horizontalMs) / tau;
      const ah = (6 * (target.altitudeM - state.h)) / tau ** 2 - (4 * state.vh + 2 * target.verticalMs) / tau;
      const r = R + state.h;
      // Thrust supplies what gravity and the curved path do not.
      const thrust = Math.hypot(ax + (state.vx * state.vh) / r, ah + gravity(state.h) - (state.vx * state.vx) / r);
      if (n % 10 === 0) record(thrust, index);
      state.vx += ax * dt;
      state.vh += ah * dt;
      state.x += state.vx * dt * (R / r);
      state.h += state.vh * dt;
      state.t += dt;
    }
    state.x = xT;
    state.h = target.altitudeM;
    state.vx = target.horizontalMs;
    state.vh = target.verticalMs;
    record(gravity(state.h), index);
  }
}
