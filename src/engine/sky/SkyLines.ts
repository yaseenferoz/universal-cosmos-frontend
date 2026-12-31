import { BufferAttribute, BufferGeometry, Color, LineSegments, ShaderMaterial } from "three";
import { CONSTELLATIONS } from "../../data/sky/constellationFigures";
import { DEG, dot, eclipticToEquatorial, enuOf, equatorialUnit, normalize, type Vec3 } from "./skyFrame";
import { SKY_PROJECTION_GLSL, type ProjectionUniforms } from "./skyShaders";

/** Great-circle arcs between successive points, cut into pieces of at most `stepDeg`, as line-segment pairs. */
export function arcSegments(points: readonly Vec3[], stepDeg = 1): number[] {
  const out: number[] = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const angle = Math.acos(Math.max(-1, Math.min(1, dot(a, b))));
    const pieces = Math.max(1, Math.ceil(angle / (stepDeg * DEG)));
    let previous = a;
    for (let k = 1; k <= pieces; k++) {
      const t = k / pieces;
      // Spherical interpolation (safe for the short arcs used here).
      const s = Math.sin(angle);
      const next = s < 1e-9 ? b : normalize([
        (Math.sin((1 - t) * angle) * a[0] + Math.sin(t * angle) * b[0]) / s,
        (Math.sin((1 - t) * angle) * a[1] + Math.sin(t * angle) * b[1]) / s,
        (Math.sin((1 - t) * angle) * a[2] + Math.sin(t * angle) * b[2]) / s,
      ]);
      out.push(...previous, ...next);
      previous = next;
    }
  }
  return out;
}

/** The constellation figures (J2000). */
export function constellationSegments(): Float32Array {
  const out: number[] = [];
  for (const figure of CONSTELLATIONS)
    for (const strip of figure.lines) {
      const points: Vec3[] = [];
      for (let i = 0; i < strip.length; i += 2) points.push(equatorialUnit(strip[i], strip[i + 1]));
      out.push(...arcSegments(points));
    }
  return Float32Array.from(out);
}

/** The ecliptic (J2000): where the Sun, the Moon and the planets are found. */
export function eclipticSegments(): Float32Array {
  const points: Vec3[] = [];
  for (let lon = 0; lon <= 360; lon += 2) points.push(eclipticToEquatorial([Math.cos(lon * DEG), Math.sin(lon * DEG), 0]));
  return Float32Array.from(arcSegments(points));
}

/** The horizon, altitude circles at 30° and 60° and the eight compass bearings (east, north, up). */
export function horizonGridSegments(): Float32Array {
  const out: number[] = [];
  for (const alt of [0, 30, 60]) {
    const ring: Vec3[] = [];
    for (let az = 0; az <= 360; az += 2) ring.push(enuOf(alt, az));
    out.push(...arcSegments(ring));
  }
  for (let az = 0; az < 360; az += 45) out.push(...arcSegments([enuOf(0, az), enuOf(80, az)]));
  return Float32Array.from(out);
}

const vertexShader = /* glsl */ `${SKY_PROJECTION_GLSL}
  uniform float horizonFrame;
  varying float vAlt;
  varying float vValid;
  void main() {
    vec4 apparent = horizonFrame > 0.5
      ? vec4(position, degrees(asin(clamp(position.z, -1.0, 1.0))))
      : apparentHorizon(skyToHorizon * position);
    vAlt = apparent.w;
    vec4 clip = projectView(horizonToView * apparent.xyz);
    vValid = clip.w < 0.0 ? 0.0 : 1.0;
    gl_Position = clip.w < 0.0 ? vec4(0.0, 0.0, 0.0, 1.0) : clip;
  }
`;

const fragmentShader = /* glsl */ `
  uniform float groundOn;
  uniform vec3 lineColor;
  uniform float opacity;
  uniform float clipBelow;
  varying float vAlt;
  varying float vValid;
  void main() {
    // A segment touching a point behind the view is dropped whole.
    if (vValid < 0.999) discard;
    if (clipBelow > 0.5 && groundOn > 0.5 && vAlt < 0.0) discard;
    gl_FragColor = vec4(lineColor, opacity);
    #include <colorspace_fragment>
  }
`;

export class SkyLineLayer {
  readonly lines: LineSegments<BufferGeometry, ShaderMaterial>;

  constructor(positions: Float32Array, projection: ProjectionUniforms, options: { color: string; opacity: number; horizonFrame: boolean; clipBelow: boolean }) {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(positions, 3));
    this.lines = new LineSegments(geometry, new ShaderMaterial({
      uniforms: {
        ...projection,
        horizonFrame: { value: options.horizonFrame ? 1 : 0 },
        lineColor: { value: new Color(options.color) },
        opacity: { value: options.opacity },
        clipBelow: { value: options.clipBelow ? 1 : 0 },
      },
      vertexShader,
      fragmentShader,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    }));
    this.lines.frustumCulled = false;
    this.lines.renderOrder = 1;
  }

  set opacity(value: number) {
    this.lines.material.uniforms.opacity.value = value;
  }

  dispose(): void {
    this.lines.geometry.dispose();
    this.lines.material.dispose();
  }
}
