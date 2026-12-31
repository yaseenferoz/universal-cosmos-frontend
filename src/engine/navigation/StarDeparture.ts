import { MathUtils, Matrix4, Quaternion, Vector3 } from "three";

/** Seconds of exponential acceleration from the start of the climb to the hand-over. */
export const DEPARTURE_CLIMB_S = 1.7;
/** At the start of the climb, distance grows by this fraction of the camera's orbit distance per e-fold. */
const START_SCALE = 0.01;
const UP = new Vector3(0, 1, 0);
const ORIGIN = new Vector3();
const lookMatrix = new Matrix4();

/** Seconds to turn toward the destination: none for a tiny turn, under a second for a half turn. */
export function departureTurnSeconds(angleRad: number): number {
  if (!(angleRad > 0.01)) return 0;
  return 0.4 + 0.5 * Math.min(1, angleRad / Math.PI);
}

/** Orientation of a camera at the origin looking along `direction` (unit), level with +Y. */
export function lookQuaternion(direction: Vector3, target = new Quaternion()): Quaternion {
  return target.setFromRotationMatrix(lookMatrix.lookAt(ORIGIN, direction, UP));
}

/** Distance along a ray from `start` (unit `direction`) to the sphere of `radius` round the origin. */
export function exitDistance(start: Vector3, direction: Vector3, radius: number): number {
  const b = start.dot(direction);
  const c = start.lengthSq() - radius * radius;
  const disc = b * b - c;
  // Already outside, or a ray that misses: a short climb so the departure still reads as one.
  if (c >= 0 || disc <= 0) return radius * 0.05;
  return Math.max(radius * 0.05, -b + Math.sqrt(disc));
}

/**
 * Leaving the Solar System for a star: first turn to face it where the camera is, then
 * accelerate straight toward it, the distance covered growing exponentially (as a warp
 * drive is usually shown), until the camera is far enough out to hand over to the star map
 * facing the star. Positions are relative to the Sun, in the caller's units.
 */
export class StarDeparture {
  readonly direction: Vector3;
  readonly turnS: number;
  readonly climbS: number;
  /** Distance along `direction` at which the climb ends. */
  readonly exitAlong: number;
  private readonly start: Vector3;
  private readonly from: Quaternion;
  private readonly to: Quaternion;
  private readonly scale: number;
  private readonly rate: number;

  /**
   * @param startFromSun camera position relative to the Sun
   * @param startQuaternion camera orientation at the start
   * @param direction unit vector toward the destination star
   * @param exitRadius hand over once this far from the Sun
   * @param orbitDistance distance from the camera to what it was looking at (sets the starting pace)
   */
  constructor(startFromSun: Vector3, startQuaternion: Quaternion, direction: Vector3, exitRadius: number, orbitDistance: number,
    climbS = DEPARTURE_CLIMB_S) {
    this.start = startFromSun.clone();
    this.direction = direction.clone().normalize();
    this.from = startQuaternion.clone();
    this.to = lookQuaternion(this.direction);
    this.turnS = departureTurnSeconds(this.from.angleTo(this.to));
    this.climbS = climbS;
    this.exitAlong = exitDistance(this.start, this.direction, exitRadius);
    this.scale = Math.min(Math.max(orbitDistance * START_SCALE, 1e-9), this.exitAlong * 1e-3);
    this.rate = Math.log(this.exitAlong / this.scale + 1) / climbS;
  }

  get durationS(): number {
    return this.turnS + this.climbS;
  }

  /** Distance covered `climbElapsed` seconds into the climb. */
  travelled(climbElapsed: number): number {
    const t = MathUtils.clamp(climbElapsed, 0, this.climbS);
    return Math.min(this.exitAlong, this.scale * Math.expm1(this.rate * t));
  }

  /** Speed (units per second) `climbElapsed` seconds into the climb. */
  speed(climbElapsed: number): number {
    if (climbElapsed <= 0 || climbElapsed >= this.climbS) return 0;
    return this.scale * this.rate * Math.exp(this.rate * climbElapsed);
  }

  /**
   * Camera offset from the Sun and orientation `elapsed` seconds after the start.
   * Returns true once the climb is complete (the camera is at the hand-over point).
   */
  sample(elapsed: number, offset: Vector3, quaternion: Quaternion): boolean {
    const turn = this.turnS > 0 ? MathUtils.clamp(elapsed / this.turnS, 0, 1) : 1;
    quaternion.slerpQuaternions(this.from, this.to, turn * turn * turn * (turn * (turn * 6 - 15) + 10));
    const climb = elapsed - this.turnS;
    offset.copy(this.start).addScaledVector(this.direction, this.travelled(climb));
    return climb >= this.climbS;
  }
}
