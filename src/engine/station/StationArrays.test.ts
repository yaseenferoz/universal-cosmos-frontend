import { describe, expect, it } from "vitest";
import { Group, Quaternion, Vector3 } from "three";
import { findSolarArrayJoints, pointSolarArrays } from "./StationArrays";

/** A hierarchy shaped like the NASA model: alpha joint (base 60° about X) → segment → wings. */
function model() {
  const root = new Group();
  const tilt = new Group();
  tilt.quaternion.setFromAxisAngle(new Vector3(0, 1, 0), 0.3); // a parent rotation the joints must account for
  root.add(tilt);
  for (const [joint, wings] of [["23_S4_Truss", ["23_S4_Truss_01", "23_S4_Truss_02", "32_S6_Truss_01", "32_S6_Truss_02"]],
    ["20_P4_Truss", ["20_P4_Truss_01", "20_P4_Truss_02", "08_P6_Truss_01", "08_P6_Truss_02"]]] as const) {
    const alpha = new Group();
    alpha.name = joint;
    alpha.quaternion.set(0.5, 0, 0, 0.866).normalize();
    const segment = new Group();
    alpha.add(segment);
    for (const name of wings) { const wing = new Group(); wing.name = name; segment.add(wing); }
    tilt.add(alpha);
  }
  return root;
}

describe("ISS solar array tracking", () => {
  it("finds the alpha joints and all eight wings despite glTF name rewriting", () => {
    const joints = findSolarArrayJoints(model());
    expect(joints?.alpha).toHaveLength(2);
    expect(joints?.beta).toHaveLength(8);
    expect(findSolarArrayJoints(new Group())).toBeNull();
  });

  it("turns every wing's cell face toward the Sun", () => {
    const root = model();
    const joints = findSolarArrayJoints(root)!;
    for (const sun of [new Vector3(-3, 5, 4), new Vector3(0.2, -0.9, 0.1), new Vector3(0.7, 0.1, -0.7)]) {
      sun.normalize();
      pointSolarArrays(joints, sun);
      root.updateMatrixWorld(true);
      for (const wing of joints.beta) {
        const normal = new Vector3(0, 1, 0).applyQuaternion(wing.getWorldQuaternion(new Quaternion()));
        expect(normal.dot(sun)).toBeGreaterThan(0.9999);
      }
    }
  });
});
