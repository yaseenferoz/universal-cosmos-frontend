import { Quaternion, Vector3, type Object3D } from "three";

/**
 * Sun tracking for the ISS solar arrays, as the real station does it:
 * - the solar alpha rotary joints (between S3/S4 and P3/P4) turn the outboard trusses about the
 *   truss axis to follow the Sun around the orbit;
 * - a beta gimbal at the base of each of the eight wings turns it about its mast for the Sun's
 *   angle out of the orbit plane.
 * Tracking here is ideal (no feathering, parking or power-saving modes). In the NASA model the
 * truss axis is local +X, each wing's mast is its local ±Z, and its cell face is its local +Y.
 */
const ALPHA_JOINTS = ["23 S4 Truss", "20 P4 Truss"];
const WINGS = ["23 S4 Truss_01", "23 S4 Truss_02", "32 S6 Truss_01", "32 S6 Truss_02",
  "08 P6 Truss_01", "08 P6 Truss_02", "20 P4 Truss_01", "20 P4 Truss_02"];

export interface SolarArrayJoints { alpha: Object3D[]; beta: Object3D[] }

/** glTF loaders rewrite spaces in node names; compare names with spaces and underscores folded. */
const fold = (name: string) => name.replace(/[\s_]+/g, " ").trim();

/** The model's alpha joints and array wings, or null if this model lacks any of them. */
export function findSolarArrayJoints(model: Object3D): SolarArrayJoints | null {
  const byName = new Map<string, Object3D>();
  model.traverse((node) => { if (node.name) byName.set(fold(node.name), node); });
  const alpha = ALPHA_JOINTS.map((name) => byName.get(fold(name)));
  const beta = WINGS.map((name) => byName.get(fold(name)));
  if (alpha.some((node) => !node) || beta.some((node) => !node)) return null;
  return { alpha: alpha as Object3D[], beta: beta as Object3D[] };
}

const X = new Vector3(1, 0, 0);
const Z = new Vector3(0, 0, 1);
const parentRotation = new Quaternion();
const local = new Vector3();

/** Turn the arrays' cell faces toward `sunWorld` (a unit direction in world space). */
export function pointSolarArrays(joints: SolarArrayJoints, sunWorld: Vector3): void {
  for (const joint of joints.alpha) {
    joint.parent?.updateWorldMatrix(true, false);
    toParentSpace(joint, sunWorld);
    // Rotation about the truss axis carries the face normal (+Y) to (0, cos α, sin α).
    joint.quaternion.setFromAxisAngle(X, Math.atan2(local.z, local.y));
  }
  for (const wing of joints.beta) {
    wing.parent?.updateWorldMatrix(true, false);
    toParentSpace(wing, sunWorld);
    // Rotation about the mast carries the face normal (+Y) to (−sin β, cos β, 0).
    wing.quaternion.setFromAxisAngle(Z, Math.atan2(-local.x, Math.hypot(local.y, local.z)));
  }
}

function toParentSpace(node: Object3D, direction: Vector3): void {
  local.copy(direction);
  if (node.parent) local.applyQuaternion(node.parent.getWorldQuaternion(parentRotation).invert());
}
