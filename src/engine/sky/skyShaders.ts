import { Matrix3, Vector2 } from "three";
import type { Mat3 } from "./skyFrame";

/**
 * GLSL shared by the night-sky layers: the stereographic projection (skyFrame.ts `project`),
 * refraction (Sæmundsson) and airmass (Kasten & Young), the same formulas as the CPU side.
 */
export const SKY_PROJECTION_GLSL = /* glsl */ `
  uniform mat3 skyToHorizon;   // J2000 equatorial -> east, north, up
  uniform mat3 horizonToView;  // east, north, up -> view (right, up, forward)
  uniform vec2 projectionScale; // NDC per unit of stereographic radius, x and y
  uniform float groundOn;

  float refractionDeg(float trueAltDeg) {
    float h = max(trueAltDeg, -1.0);
    return 1.02 / tan(radians(h + 10.3 / (h + 5.11))) / 60.0;
  }
  float airmassAt(float apparentAltDeg) {
    float h = max(apparentAltDeg, 0.0);
    return 1.0 / (sin(radians(h)) + 0.50572 * pow(h + 6.07995, -1.6364));
  }
  // East, north, up direction lifted by refraction; .w = apparent altitude, degrees.
  vec4 apparentHorizon(vec3 enu) {
    float alt = degrees(asin(clamp(enu.z, -1.0, 1.0)));
    float app = alt + refractionDeg(alt);
    float across = length(enu.xy);
    vec2 horizontal = across > 1e-6 ? enu.xy / across : vec2(0.0, 1.0);
    return vec4(horizontal * cos(radians(app)), sin(radians(app)), app);
  }
  // Clip position of a view-frame direction; .w < 0 marks a point too far behind the view.
  vec4 projectView(vec3 v) {
    if (v.z < -0.95) return vec4(4.0, 4.0, 0.0, -1.0);
    float k = 2.0 / (1.0 + v.z);
    return vec4(v.x * k * projectionScale.x, v.y * k * projectionScale.y, 0.0, 1.0);
  }
`;

/** Row-major 3 × 3 → three.js Matrix3 (uploaded so that GLSL `m * v` matches the CPU maths). */
export function toMatrix3(m: Readonly<Mat3>, target = new Matrix3()): Matrix3 {
  return target.set(m[0], m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8]);
}

export interface ProjectionUniforms {
  skyToHorizon: { value: Matrix3 };
  horizonToView: { value: Matrix3 };
  projectionScale: { value: Vector2 };
  groundOn: { value: number };
}

/** One set of projection uniforms, shared by reference between the layers' materials. */
export function projectionUniforms(): ProjectionUniforms {
  return {
    skyToHorizon: { value: new Matrix3() },
    horizonToView: { value: new Matrix3() },
    projectionScale: { value: new Vector2(1, 1) },
    groundOn: { value: 1 },
  };
}
