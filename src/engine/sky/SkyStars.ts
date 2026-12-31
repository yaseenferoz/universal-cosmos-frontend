import { AdditiveBlending, BufferAttribute, BufferGeometry, Points, ShaderMaterial, Vector4 } from "three";
import type { StarCatalog } from "../../data/stars/starCatalog";
import { blackbodyLinearRgbFast, bvToTemperature } from "../stars/stellarPhysics";
import { eclipticToEquatorial, normalize, type Vec3 } from "./skyFrame";
import { SKY_PROJECTION_GLSL, type ProjectionUniforms } from "./skyShaders";

/**
 * Catalogue stars as seen from the ground: one draw call. Each star's J2000 direction and V
 * magnitude come from the HYG catalogue (Hipparcos positions; magnitude from the catalogue's
 * absolute magnitude and distance). On the GPU each star is turned to the observer's horizon,
 * lifted by refraction, dimmed by extinction and drawn only if brighter than the sky allows.
 * Point sizes and the glow of bright stars are a display convention, not a photometric model.
 */

export interface SkyStarSet {
  /** J2000 equatorial unit vectors, 3 per star. */
  directions: Float32Array;
  magnitudes: Float32Array;
  /** Linear RGB, 3 per star. */
  colors: Float32Array;
  /** Catalogue index of each star. */
  catalogIndex: Int32Array;
  count: number;
}

/** The engine axes (+X equinox, +Y ecliptic north, −Z ecliptic east) → J2000 equatorial. */
export function engineToEquatorial(x: number, y: number, z: number): Vec3 {
  return eclipticToEquatorial([x, -z, y]);
}

/** Apparent V magnitude from absolute magnitude and distance (pc). */
export const apparentMagnitude = (absoluteMag: number, distancePc: number) => absoluteMag + 5 * Math.log10(Math.max(distancePc, 1e-6)) - 5;

/** HYG stars brighter than `faintest`, brightest first (the Sun, index 0, and hidden stars left out). */
export function skyStarSet(catalog: Pick<StarCatalog, "positions" | "absMag" | "colorIndex" | "hygCount">, faintest: number): SkyStarSet {
  const picked: { index: number; mag: number; direction: Vec3 }[] = [];
  for (let i = 1; i < catalog.hygCount; i++) {
    if (catalog.absMag[i] > 90) continue;
    const x = catalog.positions[i * 3], y = catalog.positions[i * 3 + 1], z = catalog.positions[i * 3 + 2];
    const distance = Math.hypot(x, y, z);
    if (!(distance > 0)) continue;
    const mag = apparentMagnitude(catalog.absMag[i], distance);
    if (mag > faintest) continue;
    picked.push({ index: i, mag, direction: normalize(engineToEquatorial(x, y, z)) });
  }
  picked.sort((a, b) => a.mag - b.mag);
  const count = picked.length;
  const directions = new Float32Array(count * 3), magnitudes = new Float32Array(count), colors = new Float32Array(count * 3);
  const catalogIndex = new Int32Array(count);
  const rgb = [0, 0, 0];
  picked.forEach((star, k) => {
    directions.set(star.direction, k * 3);
    magnitudes[k] = star.mag;
    catalogIndex[k] = star.index;
    const bv = catalog.colorIndex[star.index];
    blackbodyLinearRgbFast(Number.isFinite(bv) ? bvToTemperature(bv) : 6000, rgb);
    // The eye sees star colours faintly: halfway to white.
    for (let c = 0; c < 3; c++) colors[k * 3 + c] = 0.5 + 0.5 * rgb[c];
  });
  return { directions, magnitudes, colors, catalogIndex, count };
}

/** Pixel size and brightness of a point `over` magnitudes brighter than the limit: shared with picking. */
export const POINT_GLSL = /* glsl */ `
  uniform float limitMag;
  uniform float pixelRatio;
  uniform float extinctionK;
  // The Moon's apparent direction (east, north, up) and the cosine of its radius: points behind it are occulted.
  uniform vec4 occult;
  varying vec3 vColor;
  varying float vGlow;
  void placePoint(vec3 direction, float magnitude, vec3 color, float sizeScale) {
    vec4 apparent = apparentHorizon(skyToHorizon * direction);
    bool below = apparent.w < -0.4;
    float mEff = magnitude + (below ? 0.0 : extinctionK * (airmassAt(apparent.w) - 1.0));
    float over = limitMag - mEff;
    vec4 clip = projectView(horizonToView * apparent.xyz);
    if ((below && groundOn > 0.5) || over < -0.35 || clip.w < 0.0 || dot(apparent.xyz, occult.xyz) > occult.w) {
      gl_Position = vec4(4.0, 4.0, 0.0, 1.0);
      gl_PointSize = 0.0;
      vColor = vec3(0.0);
      vGlow = 0.0;
      return;
    }
    float fade = smoothstep(-0.35, 0.6, over);
    gl_Position = clip;
    gl_PointSize = clamp(2.4 + over * 1.25, 2.4, 16.0) * sizeScale * pixelRatio;
    vColor = color * fade * clamp(0.45 + over * 0.2, 0.45, 1.25);
    vGlow = clamp((over - 3.5) / 4.0, 0.0, 1.0);
  }
`;

export const POINT_FRAGMENT = /* glsl */ `
  varying vec3 vColor;
  varying float vGlow;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    if (d > 1.0) discard;
    // A tight core (about a third of the sprite) plus a soft halo for the brightest points.
    float light = exp(-d * d * 9.0) + vGlow * 0.4 * exp(-d * 4.5);
    gl_FragColor = vec4(vColor * light, 1.0);
    #include <colorspace_fragment>
  }
`;

export interface PointUniforms {
  limitMag: { value: number };
  pixelRatio: { value: number };
  extinctionK: { value: number };
  /** xyz: the Moon's apparent east, north, up direction; w: cos of its angular radius (above 1: nothing occulted). */
  occult: { value: Vector4 };
}

export function pointUniforms(): PointUniforms {
  return { limitMag: { value: 6 }, pixelRatio: { value: 1 }, extinctionK: { value: 0.25 }, occult: { value: new Vector4(0, 0, -1, 2) } };
}

export class SkyStars {
  readonly points: Points<BufferGeometry, ShaderMaterial>;

  constructor(readonly set: SkyStarSet, projection: ProjectionUniforms, points: PointUniforms) {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(set.directions, 3));
    geometry.setAttribute("magnitude", new BufferAttribute(set.magnitudes, 1));
    geometry.setAttribute("color", new BufferAttribute(set.colors, 3));
    const material = new ShaderMaterial({
      uniforms: { ...projection, ...points },
      vertexShader: `${SKY_PROJECTION_GLSL}${POINT_GLSL}
        attribute float magnitude;
        attribute vec3 color;
        void main() { placePoint(position, magnitude, color, 1.0); }`,
      fragmentShader: POINT_FRAGMENT,
      blending: AdditiveBlending,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    this.points = new Points(geometry, material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 2;
  }

  dispose(): void {
    this.points.geometry.dispose();
    this.points.material.dispose();
  }
}
