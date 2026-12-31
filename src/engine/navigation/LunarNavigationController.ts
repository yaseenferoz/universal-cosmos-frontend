import {
  MathUtils,
  Matrix4,
  PerspectiveCamera,
  Quaternion,
  Vector3,
} from "three";
import type { HeightSample } from "../../types/terrain";
import type { DescentTelemetry } from "../../types/lunar";
import {
  cartesianToGeodetic,
  geodeticToCartesian,
} from "../terrain/coordinates";
import type { AtmosphereProfile } from "./descent/atmosphere";
import { MOON_DESCENT_BODY } from "./descent/bodyParameters";
import { descentPlanFor, type BodyParameters } from "./descent/plans";
import { DescentPlayback } from "./descent/playback";
import { simulateDescent } from "./descent/simulate";

export type LunarNavigationPhase =
  | "inactive"
  | "approach"
  | "descending"
  | "surface"
  | "ascending";

export interface LunarPose {
  positionM: Vector3;
  forward: Vector3;
  up: Vector3;
}

export interface LunarNavigationOptions {
  radiusM: number;
  reconstruction?: boolean;
  /**
   * The coarsest measured posts the explorer walks on (default 5 m). A site whose finest model is
   * coarser, such as Everest's 31 m radar heights, walks on that model.
   */
  maxWalkResolutionM?: number;
  /** Atmospheric sessions maintain altitude above a reference radius and have no ground. */
  hoverHeightM?: number;
  eyeHeightM?: number;
  /** The rendered triangle may be above the sampled DEM during a LOD change. */
  surfaceHeightAt?: (latDeg: number, lonDeg: number) => number | null;
  /**
   * The world the descent is flown on (GM and spin; the radius is radiusM), and the atmosphere
   * of a world without its own plan. Without it the descent is flown at the Moon.
   */
  /** `surface`: the atmosphere sits on a solid surface (a rocky world), not a giant's envelope. */
  descent?: { body: Omit<BodyParameters, "radiusM">; atmosphere?: AtmosphereProfile | null; surface?: boolean };
}

export interface LunarNavigationTelemetry {
  phase: LunarNavigationPhase;
  latDeg: number;
  lonDeg: number;
  elevationM: number;
  altitudeM: number;
  eyeHeightM: number;
  resolutionM: number;
  sourceId: string;
  coverageNotice: string | null;
  descent: DescentTelemetry | null;
}

const UP = new Vector3(0, 1, 0);
const ZERO = new Vector3();
// The coast from wherever the explorer is to the start of the descent; the descent itself is
// flown from physics (./descent) and shown in about twenty seconds.
const APPROACH_SECONDS = 3;
const ASCENT_SECONDS = 4.5;
/** Seconds over which the view turns from the flight path to the surface view at the end. */
const SETTLE_SECONDS = 3;
const STANDARD_GRAVITY = 9.80665;
const APPROACH_ALTITUDE_M = 120_000;
const MAX_WALK_RESOLUTION_M = 5;
const movementKeys = new Set([
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "ShiftLeft",
  "ShiftRight",
]);

function eased(progress: number): number {
  return MathUtils.smoothstep(MathUtils.clamp(progress, 0, 1), 0, 1);
}

/** A radial path cannot cut through the sphere as a Cartesian chord can. */
export function interpolateRadialDirection(
  start: Vector3,
  end: Vector3,
  progress: number,
): Vector3 {
  const from = start.clone().normalize();
  const rotation = new Quaternion().setFromUnitVectors(
    from,
    end.clone().normalize(),
  );
  return from
    .applyQuaternion(new Quaternion().slerp(rotation, progress))
    .normalize();
}

function logarithmicHeight(
  start: number,
  end: number,
  progress: number,
): number {
  // The offset keeps the final meters smooth instead of an asymptotic crawl.
  return (
    Math.exp(
      MathUtils.lerp(Math.log(start + 200), Math.log(end + 200), progress),
    ) - 200
  );
}

function orientation(forward: Vector3, up: Vector3): Quaternion {
  return new Quaternion().setFromRotationMatrix(
    new Matrix4().lookAt(ZERO, forward, up),
  );
}

/** A flown descent: the playback and its ground track (a great circle through the site). */
interface FlownDescent {
  playback: DescentPlayback;
  /** Unit tangent at the site pointing back along the track, toward where the descent starts. */
  back: Vector3;
  /** Ground radius at the site when the descent was planned, m. */
  siteRadiusM: number;
  displayS: number;
  /** Smoothed camera pitch along the flight path, radians. */
  pitch: number;
}

/**
 * Moon-fixed CPU meters. The GPU camera stays at zero; terrain subtracts positionM.
 * Input and flight are independent of the existing Solar System OrbitControls.
 */
export class LunarNavigationController {
  readonly camera = new PerspectiveCamera(38, 1, 0.05, 10_000_000);
  readonly positionM = new Vector3();
  private currentPhase: LunarNavigationPhase = "inactive";
  private readonly abort = new AbortController();
  private readonly keys = new Set<string>();
  private readonly savedPosition = new Vector3();
  private readonly savedOrientation = new Quaternion();
  private readonly ascentPosition = new Vector3();
  private readonly ascentOrientation = new Quaternion();
  private site = { latDeg: 0, lonDeg: 0 };
  private readonly siteDirection = new Vector3(1, 0, 0);
  private flown: FlownDescent | null = null;
  private elapsed = 0;
  private heading = 0;
  private pitch = MathUtils.degToRad(6);
  private moveForward = 0;
  private moveRight = 0;
  private eyeHeightM: number;
  private coverageNotice: string | null = null;
  private drag: { id: number; x: number; y: number } | null = null;
  private disposed = false;

  constructor(
    private readonly element: HTMLElement,
    private readonly sampleHeight: (
      latDeg: number,
      lonDeg: number,
    ) => HeightSample,
    private readonly options: LunarNavigationOptions,
  ) {
    this.eyeHeightM = options.hoverHeightM ?? MathUtils.clamp(options.eyeHeightM ?? 1.7, 0.5, 3);
    const listenerOptions = { signal: this.abort.signal };
    element.addEventListener(
      "keydown",
      (event) => {
        if (this.currentPhase !== "surface" || !movementKeys.has(event.code))
          return;
        event.preventDefault();
        this.keys.add(event.code);
      },
      listenerOptions,
    );
    window.addEventListener(
      "keyup",
      (event) => this.keys.delete(event.code),
      listenerOptions,
    );
    window.addEventListener("blur", () => this.release(), listenerOptions);
    element.addEventListener("blur", () => this.release(), listenerOptions);
    document.addEventListener(
      "visibilitychange",
      () => this.release(),
      listenerOptions,
    );
    element.addEventListener(
      "pointerdown",
      (event) => {
        if (this.currentPhase !== "surface" || event.button !== 0 || this.drag)
          return;
        this.drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
        element.setPointerCapture?.(event.pointerId);
        element.focus({ preventScroll: true });
      },
      listenerOptions,
    );
    element.addEventListener(
      "pointermove",
      (event) => {
        if (
          this.currentPhase !== "surface" ||
          this.drag?.id !== event.pointerId
        )
          return;
        this.heading += (event.clientX - this.drag.x) * 0.003;
        this.pitch = MathUtils.clamp(
          this.pitch - (event.clientY - this.drag.y) * 0.003,
          MathUtils.degToRad(-85),
          MathUtils.degToRad(85),
        );
        this.drag.x = event.clientX;
        this.drag.y = event.clientY;
      },
      listenerOptions,
    );
    const endPointer = (event: PointerEvent) => {
      if (this.drag?.id === event.pointerId) this.releasePointer();
    };
    element.addEventListener("pointerup", endPointer, listenerOptions);
    element.addEventListener("pointercancel", endPointer, listenerOptions);
    element.addEventListener("lostpointercapture", endPointer, listenerOptions);
  }

  get active(): boolean {
    return this.currentPhase !== "inactive";
  }
  get phase(): LunarNavigationPhase {
    return this.currentPhase;
  }

  setAspect(aspect: number): void {
    this.camera.aspect = Math.max(0.1, Number.isFinite(aspect) ? aspect : 1);
    this.camera.updateProjectionMatrix();
  }

  enter(pose: LunarPose, site: { latDeg: number; lonDeg: number; headingDeg?: number }): boolean {
    if (this.disposed) return false;
    const height = this.sampleHeight(site.latDeg, site.lonDeg);
    if (!this.canWalk(height)) {
      this.coverageNotice =
        "Measured landing terrain is not ready. Retry after loading.";
      return false;
    }
    this.release();
    this.site = { ...site };
    this.siteDirection
      .copy(
        geodeticToCartesian(site.latDeg, site.lonDeg, 0, this.options.radiusM),
      )
      .normalize();
    this.savedPosition.copy(pose.positionM);
    this.savedOrientation.copy(orientation(pose.forward, pose.up));
    this.positionM.copy(pose.positionM);
    this.camera.quaternion.copy(this.savedOrientation);
    this.pitch = MathUtils.degToRad(6);
    this.heading = MathUtils.degToRad(site.headingDeg ?? 0);
    this.flown = this.planDescent(
      this.collisionHeight(site.latDeg, site.lonDeg, height),
    );
    // Without a prepared view heading, the explorer ends up facing along the flight path.
    this.heading = site.headingDeg !== undefined
      ? MathUtils.degToRad(site.headingDeg)
      : this.headingOf(this.flown.back.clone().negate(), site);
    this.elapsed = 0;
    this.coverageNotice = null;
    this.currentPhase = "approach";
    this.updateCamera();
    return true;
  }

  /**
   * Turn the surface view toward a body-fixed direction (e.g. the Sun). When the
   * direction is below the horizon, face its azimuth at the horizon instead.
   */
  lookToward(directionBodyFixed: Vector3): boolean {
    if (this.currentPhase !== "surface" || directionBodyFixed.lengthSq() === 0) return false;
    const coordinate = cartesianToGeodetic(this.positionM, this.options.radiusM);
    const basis = this.tangentBasis(coordinate.latDeg, coordinate.lonDeg);
    const up = this.positionM.clone().normalize();
    const direction = directionBodyFixed.clone().normalize();
    this.heading = Math.atan2(direction.dot(basis.east), direction.dot(basis.north));
    this.pitch = MathUtils.clamp(
      Math.max(0, Math.asin(MathUtils.clamp(direction.dot(up), -1, 1))),
      0,
      MathUtils.degToRad(85),
    );
    return true;
  }

  /** Finish the descent now and stand (or fly) at the site. */
  skipDescent(): void {
    if (this.currentPhase !== "approach" && this.currentPhase !== "descending") return;
    const sample = this.sampleHeight(this.site.latDeg, this.site.lonDeg);
    if (!this.canWalk(sample)) return;
    this.positionM.copy(this.siteDirection).multiplyScalar(
      this.options.radiusM + this.collisionHeight(this.site.latDeg, this.site.lonDeg, sample) + this.eyeHeightM,
    );
    this.currentPhase = "surface";
    this.elapsed = 0;
    this.updateSurface(0);
    this.updateCamera();
  }

  returnToOrbit(): void {
    if (!this.active || this.currentPhase === "ascending") return;
    this.release();
    this.ascentPosition.copy(this.positionM);
    this.ascentOrientation.copy(this.camera.quaternion);
    this.elapsed = 0;
    this.coverageNotice = null;
    this.currentPhase = "ascending";
  }

  setMoveInput(forward: number, right: number): void {
    this.moveForward = Number.isFinite(forward)
      ? MathUtils.clamp(forward, -1, 1)
      : 0;
    this.moveRight = Number.isFinite(right) ? MathUtils.clamp(right, -1, 1) : 0;
  }

  setEyeHeight(meters: number): void {
    if (this.options.hoverHeightM !== undefined) return;
    if (!Number.isFinite(meters)) return;
    this.eyeHeightM = MathUtils.clamp(meters, 0.5, 3);
    if (this.currentPhase === "surface") this.updateSurface(0);
  }

  update(deltaSeconds: number): void {
    if (!this.active || this.disposed || !Number.isFinite(deltaSeconds)) return;
    const delta = MathUtils.clamp(deltaSeconds, 0, 0.1);
    if (this.currentPhase === "surface") this.updateSurface(delta);
    else if (this.currentPhase === "ascending") this.updateAscent(delta);
    else this.updateDescent(delta);
    this.updateCamera();
  }

  /** Recheck a freshly refined mesh without consuming flight time or input twice. */
  resolveTerrainCollision(): void {
    if (
      this.disposed ||
      (this.currentPhase !== "surface" && this.currentPhase !== "descending")
    )
      return;
    const coordinate = cartesianToGeodetic(
      this.positionM,
      this.options.radiusM,
    );
    const sample = this.sampleHeight(coordinate.latDeg, coordinate.lonDeg);
    if (!this.canWalk(sample)) return;
    const minimum =
      this.options.radiusM +
      this.collisionHeight(coordinate.latDeg, coordinate.lonDeg, sample) +
      this.eyeHeightM;
    if (this.positionM.length() >= minimum) return;
    this.positionM.setLength(minimum);
    this.updateCamera();
  }

  /**
   * Fly the world's descent (see ./descent) to the site. The ground track is the great circle
   * from the explorer's position to the site, so the descent carries on the way the explorer came.
   */
  private planDescent(siteHeightM: number): FlownDescent {
    const body = { ...(this.options.descent?.body ?? MOON_DESCENT_BODY), radiusM: this.options.radiusM };
    const plan = descentPlanFor(body, this.options.descent?.atmosphere ?? null, this.options.descent?.surface ?? false);
    const trajectory = simulateDescent(plan, body, { elevationM: siteHeightM, finalAltitudeM: this.eyeHeightM });
    const toward = this.savedPosition.clone().normalize();
    const back = toward.addScaledVector(this.siteDirection, -toward.dot(this.siteDirection));
    if (back.lengthSq() < 1e-12) {
      // Directly overhead: arrive along the prepared view heading.
      const basis = this.tangentBasis(this.site.latDeg, this.site.lonDeg);
      const heading = this.heading;
      back.copy(basis.north).multiplyScalar(-Math.cos(heading)).addScaledVector(basis.east, -Math.sin(heading));
    }
    back.normalize();
    const first = trajectory.samples[0];
    return {
      playback: new DescentPlayback(trajectory),
      back,
      siteRadiusM: this.options.radiusM + siteHeightM,
      displayS: 0,
      pitch: this.flightPitch(first.horizontalMs, first.verticalMs),
    };
  }

  /** Point on the ground track `rangeM` before the site (unit vector). */
  private trackPoint(flown: FlownDescent, rangeM: number, target = new Vector3()): Vector3 {
    const angle = rangeM / flown.siteRadiusM;
    return target.copy(this.siteDirection).multiplyScalar(Math.cos(angle)).addScaledVector(flown.back, Math.sin(angle)).normalize();
  }

  /** Horizontal direction of flight toward the site at a track point `rangeM` before it. */
  private trackForward(flown: FlownDescent, rangeM: number): Vector3 {
    const angle = rangeM / flown.siteRadiusM;
    return this.siteDirection.clone().multiplyScalar(Math.sin(angle)).addScaledVector(flown.back, -Math.cos(angle)).normalize();
  }

  /**
   * View pitch: 25° below the flight path (as a descent camera looks down toward the ground ahead),
   * held between 25° and 80° down. Shallower views would look through so much air (a slant optical
   * depth near 2 on dusty Mars at 20 km) that the ground would be lost in haze.
   */
  private flightPitch(horizontalMs: number, verticalMs: number): number {
    const angle = Math.atan2(verticalMs, Math.max(horizontalMs, 0)) - MathUtils.degToRad(25);
    return MathUtils.clamp(angle, MathUtils.degToRad(-80), MathUtils.degToRad(-25));
  }

  private flightOrientation(up: Vector3, forward: Vector3, pitch: number): Quaternion {
    const look = forward.clone().multiplyScalar(Math.cos(pitch)).addScaledVector(up, Math.sin(pitch));
    return orientation(look, up);
  }

  private headingOf(direction: Vector3, site: { latDeg: number; lonDeg: number }): number {
    const basis = this.tangentBasis(site.latDeg, site.lonDeg);
    return Math.atan2(direction.dot(basis.east), direction.dot(basis.north));
  }

  private updateDescent(delta: number): void {
    const sample = this.sampleHeight(this.site.latDeg, this.site.lonDeg);
    const flown = this.flown;
    if (!this.canWalk(sample) || !flown) {
      this.coverageNotice =
        "Landing terrain is unavailable. Descent is holding; return to orbit or retry.";
      return;
    }
    this.coverageNotice = null;
    this.elapsed += delta;
    const surfaceRadius =
      this.options.radiusM +
      this.collisionHeight(this.site.latDeg, this.site.lonDeg, sample);
    const playback = flown.playback;
    if (this.currentPhase === "approach") {
      // Coast to where the descent begins: the entry interface, or the low point of the descent orbit.
      const progress = eased(this.elapsed / APPROACH_SECONDS);
      const first = playback.trajectory.samples[0];
      const start = this.trackPoint(flown, first.rangeM);
      const direction = interpolateRadialDirection(this.savedPosition, start, progress);
      const startHeight = Math.max(this.savedPosition.length() - surfaceRadius, this.eyeHeightM);
      const altitude = logarithmicHeight(startHeight, first.altitudeM, progress);
      this.positionM.copy(direction).multiplyScalar(surfaceRadius + altitude);
      const flight = this.flightOrientation(start, this.trackForward(flown, first.rangeM), flown.pitch);
      this.camera.quaternion.copy(this.savedOrientation).slerp(flight, progress);
      if (this.elapsed >= APPROACH_SECONDS) {
        this.currentPhase = "descending";
        this.elapsed = 0;
      }
      return;
    }
    flown.displayS = Math.min(flown.displayS + delta, playback.displayDurationS);
    const state = playback.sampleAt(playback.realTimeAt(flown.displayS));
    const up = this.trackPoint(flown, state.rangeM);
    // The trajectory is flown above the site's elevation; over higher ground on the way in (a crater
    // rim, a massif) the view keeps a little clearance, as terrain-relative navigation would.
    const below = cartesianToGeodetic(up, 1);
    const ground = this.sampleHeight(below.latDeg, below.lonDeg);
    const clearance = ground.available
      ? this.options.radiusM + this.collisionHeight(below.latDeg, below.lonDeg, ground) + MathUtils.clamp(state.altitudeM - this.eyeHeightM, 0, 30) + this.eyeHeightM
      : 0;
    this.positionM.copy(up).multiplyScalar(Math.max(surfaceRadius + state.altitudeM, clearance));
    // Ease the pitch: stage changes (a parachute, a hover) turn the flight path quickly.
    const pitch = this.flightPitch(state.horizontalMs, state.verticalMs);
    flown.pitch += (pitch - flown.pitch) * (1 - Math.exp(-3 * delta));
    const flight = this.flightOrientation(up, this.trackForward(flown, state.rangeM), flown.pitch);
    const settle = MathUtils.smoothstep(flown.displayS, playback.displayDurationS - SETTLE_SECONDS, playback.displayDurationS);
    this.camera.quaternion.copy(flight).slerp(this.groundOrientation(up, this.pitch), settle);
    if (flown.displayS >= playback.displayDurationS) {
      this.currentPhase = "surface";
      this.elapsed = 0;
      this.updateSurface(0);
    }
  }

  /** What the descent is doing now, for the HUD (null when not descending). */
  private descentTelemetry(): DescentTelemetry | null {
    const flown = this.flown;
    if (!flown || (this.currentPhase !== "approach" && this.currentPhase !== "descending")) return null;
    const playback = flown.playback, trajectory = playback.trajectory;
    const coasting = this.currentPhase === "approach";
    const index = coasting ? -1 : playback.stageAt(flown.displayS);
    const state = coasting ? trajectory.samples[0] : playback.sampleAt(playback.realTimeAt(flown.displayS));
    return {
      title: trajectory.title,
      reference: trajectory.reference,
      airless: trajectory.entrySpeedMs === null,
      stage: coasting ? (trajectory.entrySpeedMs === null ? "Coast to powered descent" : "Coast to entry interface") : trajectory.stages[index].label,
      stageIndex: index,
      stageCount: trajectory.stages.length,
      missionTimeS: coasting ? 0 : state.t,
      durationS: trajectory.durationS,
      speedMs: Math.hypot(state.horizontalMs, state.verticalMs),
      verticalMs: state.verticalMs,
      feltG: coasting ? 0 : state.accelMs2 / STANDARD_GRAVITY,
      peakG: trajectory.peakAccelMs2 / STANDARD_GRAVITY,
      mach: trajectory.entrySpeedMs === null || coasting ? null : state.mach,
      timeScale: coasting ? null : playback.timeScaleAt(flown.displayS),
    };
  }

  private updateAscent(delta: number): void {
    this.elapsed += delta;
    const progress = MathUtils.clamp(this.elapsed / ASCENT_SECONDS, 0, 1);
    const angleProgress = eased((progress - 0.5) * 2);
    const direction = interpolateRadialDirection(
      this.ascentPosition,
      this.savedPosition,
      angleProgress,
    );
    const startRadius = this.ascentPosition.length();
    const transferRadius = Math.max(
      this.options.radiusM + APPROACH_ALTITUDE_M,
      startRadius,
    );
    const startCoordinate = cartesianToGeodetic(
      this.ascentPosition,
      this.options.radiusM,
    );
    const startGround = this.sampleHeight(
      startCoordinate.latDeg,
      startCoordinate.lonDeg,
    );
    const baseRadius =
      this.options.radiusM + (startGround.available ? startGround.heightM : 0);
    const radius =
      progress <= 0.5
        ? baseRadius +
          logarithmicHeight(
            Math.max(this.eyeHeightM, startRadius - baseRadius),
            transferRadius - baseRadius,
            eased(progress * 2),
          )
        : baseRadius +
          logarithmicHeight(
            transferRadius - baseRadius,
            Math.max(this.eyeHeightM, this.savedPosition.length() - baseRadius),
            angleProgress,
          );
    this.positionM.copy(direction).multiplyScalar(radius);
    this.camera.quaternion
      .copy(this.ascentOrientation)
      .slerp(this.savedOrientation, eased(progress));
    if (progress >= 1) {
      this.positionM.copy(this.savedPosition);
      this.camera.quaternion.copy(this.savedOrientation);
      this.currentPhase = "inactive";
    }
  }

  private updateSurface(delta: number): void {
    const turn = delta * 1.1;
    if (this.keys.has("ArrowLeft")) this.heading -= turn;
    if (this.keys.has("ArrowRight")) this.heading += turn;
    if (this.keys.has("ArrowUp")) this.pitch += turn;
    if (this.keys.has("ArrowDown")) this.pitch -= turn;
    this.pitch = MathUtils.clamp(
      this.pitch,
      MathUtils.degToRad(-85),
      MathUtils.degToRad(85),
    );
    const coordinate = cartesianToGeodetic(
      this.positionM,
      this.options.radiusM,
    );
    const basis = this.tangentBasis(coordinate.latDeg, coordinate.lonDeg);
    const forward = basis.north
      .clone()
      .multiplyScalar(Math.cos(this.heading))
      .addScaledVector(basis.east, Math.sin(this.heading));
    const right = basis.east
      .clone()
      .multiplyScalar(Math.cos(this.heading))
      .addScaledVector(basis.north, -Math.sin(this.heading));
    let forwardInput =
      this.moveForward +
      Number(this.keys.has("KeyW")) -
      Number(this.keys.has("KeyS"));
    let rightInput =
      this.moveRight +
      Number(this.keys.has("KeyD")) -
      Number(this.keys.has("KeyA"));
    const magnitude = Math.max(1, Math.hypot(forwardInput, rightInput));
    forwardInput /= magnitude;
    rightInput /= magnitude;
    const speed = (this.options.hoverHeightM !== undefined ? 500 : 1) *
      (this.keys.has("ShiftLeft") || this.keys.has("ShiftRight") ? 10 : 2);
    const candidate = this.positionM
      .clone()
      .addScaledVector(forward, forwardInput * speed * delta)
      .addScaledVector(right, rightInput * speed * delta);
    const next = cartesianToGeodetic(candidate, this.options.radiusM);
    const sample = this.sampleHeight(next.latDeg, next.lonDeg);
    if (this.canWalk(sample)) {
      candidate.setLength(
        this.options.radiusM +
          this.collisionHeight(next.latDeg, next.lonDeg, sample) +
          this.eyeHeightM,
      );
      this.positionM.copy(candidate);
      this.coverageNotice = null;
    } else {
      this.coverageNotice =
        `Edge of measured walkable terrain (${Math.round(this.walkResolutionM)} m posts or finer). Turn back toward the landing region.`;
    }
    this.camera.quaternion.copy(
      this.groundOrientation(this.positionM.clone().normalize(), this.pitch),
    );
  }

  private canWalk(sample: HeightSample): boolean {
    return (
      sample.available &&
      Number.isFinite(sample.heightM) &&
      sample.resolutionM > 0 &&
      (this.options.reconstruction || sample.resolutionM <= this.walkResolutionM)
    );
  }

  private get walkResolutionM(): number {
    return this.options.maxWalkResolutionM ?? MAX_WALK_RESOLUTION_M;
  }

  private collisionHeight(
    latDeg: number,
    lonDeg: number,
    sample: HeightSample,
  ): number {
    const rendered = this.options.surfaceHeightAt?.(latDeg, lonDeg);
    return rendered !== null &&
      rendered !== undefined &&
      Number.isFinite(rendered)
      ? Math.max(rendered, sample.heightM)
      : sample.heightM;
  }

  private tangentBasis(
    latDeg: number,
    lonDeg: number,
  ): { north: Vector3; east: Vector3 } {
    const latitude = MathUtils.degToRad(latDeg),
      longitude = MathUtils.degToRad(lonDeg);
    return {
      north: new Vector3(
        -Math.sin(latitude) * Math.cos(longitude),
        Math.cos(latitude),
        Math.sin(latitude) * Math.sin(longitude),
      ),
      east: new Vector3(-Math.sin(longitude), 0, -Math.cos(longitude)),
    };
  }

  private groundOrientation(up: Vector3, pitch: number): Quaternion {
    const coordinate = cartesianToGeodetic(up, 0);
    const basis = this.tangentBasis(coordinate.latDeg, coordinate.lonDeg);
    const forward = basis.north
      .multiplyScalar(Math.cos(this.heading))
      .addScaledVector(basis.east, Math.sin(this.heading));
    forward
      .multiplyScalar(Math.cos(pitch))
      .addScaledVector(up, Math.sin(pitch));
    return orientation(forward, up);
  }

  private updateCamera(): void {
    const coordinate = cartesianToGeodetic(
      this.positionM,
      this.options.radiusM,
    );
    const height = this.sampleHeight(coordinate.latDeg, coordinate.lonDeg);
    const altitude = Math.max(
      0,
      coordinate.heightM - (height.available ? height.heightM : 0),
    );
    this.camera.position.set(0, 0, 0);
    this.camera.up.copy(this.positionM).normalize();
    this.camera.near = Math.max(0.05, Math.min(1000, altitude * 0.0001));
    // To the horizon over the datum sphere, and 30 km beyond for terrain standing above it. A
    // summit or plateau sees farther than its height above the ground beneath suggests.
    const horizonHeight = Math.max(altitude, coordinate.heightM);
    this.camera.far = Math.max(
      100_000,
      horizonHeight +
        Math.sqrt(horizonHeight * (horizonHeight + 2 * this.options.radiusM)) +
        30_000,
    );
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld(true);
  }

  getPose(): LunarPose {
    return {
      positionM: this.positionM.clone(),
      forward: this.camera.getWorldDirection(new Vector3()),
      up: UP.clone().applyQuaternion(this.camera.quaternion),
    };
  }

  getTelemetry(): LunarNavigationTelemetry {
    const coordinate = cartesianToGeodetic(
      this.positionM,
      this.options.radiusM,
    );
    const sample = this.sampleHeight(coordinate.latDeg, coordinate.lonDeg);
    return {
      phase: this.currentPhase,
      latDeg: coordinate.latDeg,
      lonDeg: coordinate.lonDeg,
      elevationM: sample.heightM,
      altitudeM: coordinate.heightM - (sample.available ? sample.heightM : 0),
      eyeHeightM: this.eyeHeightM,
      resolutionM: sample.resolutionM,
      sourceId: sample.sourceId,
      coverageNotice: this.coverageNotice,
      descent: this.descentTelemetry(),
    };
  }

  private releasePointer(): void {
    const pointerId = this.drag?.id;
    this.drag = null;
    if (pointerId !== undefined && this.element.hasPointerCapture?.(pointerId))
      this.element.releasePointerCapture(pointerId);
  }

  release(): void {
    this.keys.clear();
    this.moveForward = 0;
    this.moveRight = 0;
    this.releasePointer();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.release();
    this.abort.abort();
    this.currentPhase = "inactive";
  }
}
