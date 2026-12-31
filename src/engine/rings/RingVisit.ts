import { Euler, MathUtils, Matrix4, PerspectiveCamera, Quaternion, Scene, Vector3, type WebGLRenderer } from "three";
import type { Quality } from "../../types/celestial";
import { initialRingTelemetry, type RingTelemetry } from "../../types/rings";
import { relativeSolarIrradiance } from "../solar/solarMath";
import { SATURN_POLAR_RATIO } from "../objects/SaturnAppearance";
import { MAIN_VIEW_NEAR_M, RingParticleField } from "./RingParticleField";
import {
  lambertPhase,
  orbitalAngularVelocity,
  RING_REGIONS,
  SATURN_GEOMETRIC_ALBEDO,
  SATURN_RADIUS_KM,
  toomreWavelength,
  type RingRegion,
  type RingRegionId,
} from "./ringScience";

/** Planets' directional light per unit of 1 AU irradiance (as in the main scene and descents). */
const SUNLIGHT_PER_AU2 = 3.1;
const START_HEIGHT_M = 40;
const MAX_HEIGHT_M = 5000;
const MAX_DRIFT_M = 20_000;
const ARRIVAL_SECONDS = 7;
/** Height scale (m) of the wheel's sinh mapping: fine control near the layer, fast far from it. */
const HEIGHT_SCALE_M = 4;
const MOVEMENT_KEYS = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "KeyQ", "KeyE", "PageUp", "PageDown", "ShiftLeft", "ShiftRight"]);

export interface RingVisitOptions {
  element: HTMLElement;
  quality: Quality;
  mobile: boolean;
  region: RingRegionId;
  onTelemetry: (telemetry: RingTelemetry) => void;
}

export interface RingFrameInput {
  delta: number;
  /** Simulation time, seconds. */
  simSeconds: number;
  /** Unit vector from Saturn to the Sun in Saturn's equatorial (ring-plane) frame. */
  sunTilted: Vector3;
  sunDistanceAu: number;
  fovDeg: number;
  aspect: number;
  viewportHeight: number;
}

function wrapAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

/**
 * A visit inside Saturn's main rings. The explorer co-orbits a point of the ring plane at the
 * region's radius (Keplerian rate), in a local frame in metres: x outward from Saturn, y towards
 * the face the visit started on (the sunlit one), z = x × y. Its camera's pose in Saturn's
 * equatorial frame (km) drives the main view, which draws Saturn, the distant rings and the sky;
 * this scene adds the particles nearer than MAIN_VIEW_NEAR_M. Drag to look; WASD/arrows to drift,
 * Q/E, Page Up/Down or the wheel to rise and sink, Shift to hurry.
 */
export class RingVisit {
  /** The main view's near plane during the visit (m): nearer than this, the rings are this scene's. */
  readonly mainViewNearM = MAIN_VIEW_NEAR_M;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(50, 1, 0.05, 40_000);
  /** Camera position relative to Saturn's centre in its equatorial frame, km. */
  readonly positionKm = new Vector3();
  /** Camera orientation in Saturn's equatorial frame. */
  readonly orientation = new Quaternion();
  private readonly field: RingParticleField;
  private region: RingRegion;
  private phi0 = 0;
  private t0 = 0;
  private side = 1;
  private readonly local = new Vector3(0, START_HEIGHT_M, 0);
  private yaw = MathUtils.degToRad(70);
  private pitch = MathUtils.degToRad(-10);
  private readonly keys = new Set<string>();
  private movement = { forward: 0, right: 0, up: 0 };
  private wheelSteps = 0;
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private pinch: number | null = null;
  private arrival: { start: Vector3; startOrientation: Quaternion; elapsed: number } | null = null;
  private phase: RingTelemetry["phase"] = "arriving";
  private readonly abort = new AbortController();
  private readonly frame = new Quaternion();
  private readonly frameInverse = new Quaternion();
  private readonly anchorKm = new Vector3();
  private readonly sunLocal = new Vector3();
  private lastTelemetry = -Infinity;
  private telemetry: RingTelemetry = { ...initialRingTelemetry };
  private disposed = false;

  constructor(private readonly options: RingVisitOptions) {
    this.region = RING_REGIONS[options.region];
    this.field = new RingParticleField(options.quality, options.mobile);
    this.scene.add(this.field.group);
    this.installInput(options.element);
  }

  /**
   * Begin at the current view: the visit point is on the camera's side of Saturn, moved towards
   * the Sun if needed so it is on the day side, on the sunlit face. Arrives in a few seconds
   * (at once with reduced motion).
   */
  begin(cameraKm: Vector3, cameraOrientation: Quaternion, sunTilted: Vector3, simSeconds: number, instant: boolean): void {
    this.side = sunTilted.y < 0 ? -1 : 1;
    const toCamera = Math.atan2(cameraKm.z, cameraKm.x), toSun = Math.atan2(sunTilted.z, sunTilted.x);
    const limit = MathUtils.degToRad(50);
    this.phi0 = toSun + MathUtils.clamp(wrapAngle(toCamera - toSun), -limit, limit);
    this.t0 = simSeconds;
    this.setRegionInternal(this.region, simSeconds);
    this.arrival = instant ? null : { start: cameraKm.clone(), startOrientation: cameraOrientation.clone(), elapsed: 0 };
    this.phase = instant ? "inside" : "arriving";
  }

  get inside(): boolean {
    return this.phase === "inside";
  }

  setRegion(id: RingRegionId, simSeconds: number): void {
    if (this.region.id === id) return;
    this.setRegionInternal(RING_REGIONS[id], simSeconds);
  }

  setMovement(forward: number, right: number, up: number): void {
    this.movement = { forward, right, up };
  }

  setQuality(quality: Quality): void {
    this.field.setQuality(quality);
  }

  update(input: RingFrameInput): void {
    if (this.disposed) return;
    const omega = orbitalAngularVelocity(this.region.visitKm);
    // Prograde about +y: the azimuth decreases with time in this frame.
    const phi = this.phi0 - omega * (input.simSeconds - this.t0);
    const outward = new Vector3(Math.cos(phi), 0, Math.sin(phi));
    const up = new Vector3(0, this.side, 0);
    const third = new Vector3().crossVectors(outward, up);
    this.frame.setFromRotationMatrix(new Matrix4().makeBasis(outward, up, third));
    this.frameInverse.copy(this.frame).invert();
    this.anchorKm.copy(outward).multiplyScalar(this.region.visitKm);
    const localOrientation = new Quaternion().setFromEuler(new Euler(this.pitch, this.yaw, 0, "YXZ"));

    if (this.arrival) {
      this.arrival.elapsed += input.delta;
      const t = Math.min(1, this.arrival.elapsed / ARRIVAL_SECONDS);
      const ease = t * t * (3 - 2 * t);
      const endKm = this.local.clone().applyQuaternion(this.frame).multiplyScalar(0.001).add(this.anchorKm);
      const endOrientation = this.frame.clone().multiply(localOrientation);
      const offset = this.arrival.start.clone().sub(endKm);
      const startDistance = Math.max(offset.length(), 1e-3);
      // Come down from above and behind the final view, along a curve that keeps clear of Saturn.
      const finalDirection = new Vector3(1, 0.6, 0).normalize().applyQuaternion(this.frame);
      const direction = offset.normalize().lerp(finalDirection, ease).normalize();
      const distance = Math.exp(MathUtils.lerp(Math.log(startDistance), Math.log(1e-4), ease));
      this.positionKm.copy(endKm).addScaledVector(direction, t < 1 ? distance : 0);
      this.orientation.copy(this.arrival.startOrientation).slerp(endOrientation, MathUtils.smoothstep(t, 0, 0.7));
      // The particle scene follows the same camera.
      this.camera.position.copy(this.positionKm).sub(this.anchorKm).multiplyScalar(1000).applyQuaternion(this.frameInverse);
      this.camera.quaternion.copy(this.frameInverse).multiply(this.orientation);
      if (t >= 1) {
        this.arrival = null;
        this.phase = "inside";
      }
    } else {
      this.move(input.delta);
      this.camera.position.copy(this.local);
      this.camera.quaternion.copy(localOrientation);
      this.positionKm.copy(this.local).applyQuaternion(this.frame).multiplyScalar(0.001).add(this.anchorKm);
      this.orientation.copy(this.frame).multiply(localOrientation);
    }
    this.camera.fov = input.fovDeg;
    this.camera.aspect = input.aspect;
    this.camera.updateMatrixWorld();

    // Light: the Sun (unless Saturn hides it), Saturnshine from the planet's lit side.
    this.sunLocal.copy(input.sunTilted).applyQuaternion(this.frameInverse);
    const shadow = this.saturnShadow(this.anchorKm, input.sunTilted);
    const sunlight = SUNLIGHT_PER_AU2 * relativeSolarIrradiance(input.sunDistanceAu);
    const phaseAngle = Math.acos(MathUtils.clamp(input.sunTilted.dot(outward), -1, 1));
    const saturnSolidAngle = (SATURN_RADIUS_KM / this.region.visitKm) ** 2;
    this.field.setLighting({
      sunDirection: this.sunLocal,
      sunIrradiance: sunlight * shadow,
      saturnDirection: new Vector3(-1, 0, 0),
      saturnIrradiance: sunlight * SATURN_GEOMETRIC_ALBEDO * saturnSolidAngle * lambertPhase(phaseAngle),
    });
    const focalPx = input.viewportHeight / 2 / Math.tan(MathUtils.degToRad(input.fovDeg) / 2);
    this.field.update(this.camera.position, focalPx, 3);
    this.camera.near = this.field.nearPlane;
    this.camera.updateProjectionMatrix();

    const now = performance.now();
    if (now - this.lastTelemetry > 400) {
      this.lastTelemetry = now;
      const stats = this.field.stats;
      const wake = this.region.wakeSurfaceDensity;
      this.telemetry = {
        phase: this.phase,
        region: this.region.id,
        radiusKm: this.region.visitKm + this.camera.position.x / 1000,
        heightM: this.camera.position.y,
        opticalDepth: this.region.opticalDepth,
        particles: stats.particles,
        smallestDrawnCm: stats.smallestRadiusM * 100,
        sunElevationDeg: MathUtils.radToDeg(Math.asin(MathUtils.clamp(this.sunLocal.y, -1, 1))) * (this.camera.position.y < 0 ? -1 : 1),
        inSaturnShadow: shadow < 0.5,
        saturnLitFraction: (1 + Math.cos(phaseAngle)) / 2,
        orbitalSpeedKmS: (omega * this.region.visitKm * 1000) / 1000,
        periodHours: (2 * Math.PI) / omega / 3600,
        wakeSpacingM: wake ? toomreWavelength(wake, omega) : null,
      };
      this.options.onTelemetry(this.telemetry);
    }
  }

  render(renderer: WebGLRenderer): void {
    if (this.disposed) return;
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
    renderer.autoClear = autoClear;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.abort.abort();
    this.field.dispose();
    this.scene.clear();
  }

  private setRegionInternal(region: RingRegion, simSeconds: number): void {
    // Keep the azimuth continuous across the change of orbital rate.
    const phi = this.phi0 - orbitalAngularVelocity(this.region.visitKm) * (simSeconds - this.t0);
    this.region = region;
    this.phi0 = phi;
    this.t0 = simSeconds;
    this.local.x = 0;
    this.local.z = 0;
    const omega = orbitalAngularVelocity(region.visitKm);
    this.field.setRegion(region, region.wakeSurfaceDensity ? toomreWavelength(region.wakeSurfaceDensity, omega) : 0, this.side);
    this.lastTelemetry = -Infinity;
  }

  /** 1 in sunlight, 0 in Saturn's shadow (oblate planet, soft edge as in the ring shader). */
  private saturnShadow(pointKm: Vector3, sun: Vector3): number {
    const p = new Vector3(pointKm.x, pointKm.y / SATURN_POLAR_RATIO, pointKm.z).divideScalar(SATURN_RADIUS_KM);
    const s = new Vector3(sun.x, sun.y / SATURN_POLAR_RATIO, sun.z);
    const t = Math.max(0, -p.dot(s) / s.dot(s));
    const clearance = p.clone().addScaledVector(s, t).length();
    return MathUtils.smoothstep(clearance, 0.996, 1.004);
  }

  private move(delta: number): void {
    const key = (...codes: string[]) => (codes.some((code) => this.keys.has(code)) ? 1 : 0);
    const forward = MathUtils.clamp(key("KeyW", "ArrowUp") - key("KeyS", "ArrowDown") + this.movement.forward, -1, 1);
    const right = MathUtils.clamp(key("KeyD", "ArrowRight") - key("KeyA", "ArrowLeft") + this.movement.right, -1, 1);
    const rise = MathUtils.clamp(key("KeyE", "PageUp") - key("KeyQ", "PageDown") + this.movement.up, -1, 1);
    const hurry = key("ShiftLeft", "ShiftRight") ? 4 : 1;
    const height = this.local.y;
    const speed = Math.max(2, Math.abs(height) * 0.6) * hurry;
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    this.local.x = MathUtils.clamp(this.local.x + (-sin * forward + cos * right) * speed * delta, -MAX_DRIFT_M, MAX_DRIFT_M);
    this.local.z = MathUtils.clamp(this.local.z + (-cos * forward - sin * right) * speed * delta, -MAX_DRIFT_M, MAX_DRIFT_M);
    // Height on a sinh scale: steady, fine steps near the layer and faster far from it.
    let scaled = Math.asinh(height / HEIGHT_SCALE_M) + rise * hurry * 0.9 * delta + this.wheelSteps * 0.12;
    this.wheelSteps = 0;
    scaled = MathUtils.clamp(scaled, -Math.asinh(MAX_HEIGHT_M / HEIGHT_SCALE_M), Math.asinh(MAX_HEIGHT_M / HEIGHT_SCALE_M));
    this.local.y = HEIGHT_SCALE_M * Math.sinh(scaled);
  }

  private installInput(element: HTMLElement): void {
    const signal = this.abort.signal;
    // Keys reach the view when it has focus, or nothing does (the button that began the visit is gone).
    window.addEventListener("keydown", (event) => {
      if (event.target !== element && event.target !== document.body) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (!this.inside || !MOVEMENT_KEYS.has(event.code)) return;
      event.preventDefault();
      this.keys.add(event.code);
    }, { signal });
    window.addEventListener("keyup", (event) => this.keys.delete(event.code), { signal });
    window.addEventListener("blur", () => this.keys.clear(), { signal });
    element.addEventListener("wheel", (event) => {
      if (!this.inside) return;
      event.preventDefault();
      // Scrolling down (towards the view) sinks, up rises.
      this.wheelSteps -= MathUtils.clamp(event.deltaY / 100, -3, 3);
    }, { signal, passive: false });
    element.addEventListener("pointerdown", (event) => {
      if (!this.inside || (event.pointerType === "mouse" && event.button !== 0)) return;
      this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      element.setPointerCapture?.(event.pointerId);
      element.focus({ preventScroll: true });
      this.pinch = null;
    }, { signal });
    element.addEventListener("pointermove", (event) => {
      const last = this.pointers.get(event.pointerId);
      if (!this.inside || !last) return;
      if (this.pointers.size >= 2) {
        // Pinch: spreading the fingers sinks towards the layer, closing them rises.
        this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        const [a, b] = [...this.pointers.values()];
        const spread = Math.hypot(a.x - b.x, a.y - b.y);
        if (this.pinch !== null) this.wheelSteps -= (spread - this.pinch) / 40;
        this.pinch = spread;
        return;
      }
      this.yaw += (event.clientX - last.x) * 0.003;
      this.pitch = MathUtils.clamp(this.pitch - (event.clientY - last.y) * 0.003, MathUtils.degToRad(-88), MathUtils.degToRad(88));
      this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    }, { signal });
    const end = (event: PointerEvent) => {
      this.pointers.delete(event.pointerId);
      if (this.pointers.size < 2) this.pinch = null;
    };
    element.addEventListener("pointerup", end, { signal });
    element.addEventListener("pointercancel", end, { signal });
    element.addEventListener("lostpointercapture", end, { signal });
  }
}
