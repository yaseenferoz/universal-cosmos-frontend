/**
 * Draws catalogue stars as points seen from a moving observer. Plain WebGL2 rather than
 * Three.js: the guide pages are reading pages, and one point shader needs none of the
 * explorer's engine or its download.
 */
import type { VoyageStars } from "./starVoyage";

const VERTEX = /* glsl */ `#version 300 es
in vec3 position;
in float absMag;
in vec3 color;
uniform mat4 viewProjection;
uniform vec3 observer;
uniform float pixelRatio, limitMag, maxPointSize;
out vec3 vColor;
out float vCore;
out float vGlow;
void main() {
  // Camera-relative, so float32 keeps sub-AU precision near the destination.
  vec3 relative = position - observer;
  float distancePc = max(length(relative), 1e-6);
  float magnitude = absMag + 5.0 * log(distancePc) * 0.4342945 - 5.0;
  float steps = clamp(limitMag - magnitude, 0.0, 16.0);
  float core = (1.4 + 0.6 * steps + 0.045 * steps * steps) * pixelRatio;
  // Stars brighter than magnitude −1 gain a halo, growing to full by magnitude −9.
  float glow = clamp((-1.0 - magnitude) / 8.0, 0.0, 1.0);
  float size = min(core + glow * 56.0 * pixelRatio, maxPointSize);
  gl_Position = viewProjection * vec4(relative, 1.0);
  gl_PointSize = steps > 0.0 ? size : 0.0;
  // Stars fade in over their first 1.5 magnitudes above the limit, so none pops in.
  vColor = color * clamp(steps / 1.5, 0.0, 1.0);
  vCore = min(core, size) / size;
  vGlow = glow;
}`;

const FRAGMENT = /* glsl */ `#version 300 es
precision mediump float;
in vec3 vColor;
in float vCore;
in float vGlow;
out vec4 fragment;
void main() {
  float r = length(gl_PointCoord * 2.0 - 1.0);
  if (r > 1.0) discard;
  float q = r / vCore;
  float light = exp(-q * q * 2.5) + vGlow * 0.8 * pow(1.0 - r, 2.5);
  fragment = vec4(pow(vColor * light, vec3(1.0 / 2.2)), 1.0);
}`;

/** The page background, #05070b. */
const BACKGROUND = [5 / 255, 7 / 255, 11 / 255] as const;

export interface VoyageView {
  /** Observer position, parsecs from the Sun. */
  observer: number[];
  /** Unit forward and approximate up vectors in catalogue axes. */
  forward: number[];
  up: number[];
  verticalFovDeg: number;
  width: number;
  height: number;
  pixelRatio: number;
  limitMag: number;
}

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("WebGL shader allocation failed.");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost())
    throw new Error(`Star shader: ${gl.getShaderInfoLog(shader) ?? "compile failed"}`);
  return shader;
}

const normalize = (v: number[]): number[] => {
  const length = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / length, v[1] / length, v[2] / length];
};
const cross = (a: number[], b: number[]): number[] => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Column-major projection × rotation-only view (positions arrive camera-relative). */
export function voyageViewProjection(view: Pick<VoyageView, "forward" | "up" | "verticalFovDeg" | "width" | "height">): Float32Array {
  const f = normalize(view.forward);
  const right = normalize(cross(f, view.up));
  const up = cross(right, f);
  const aspect = view.width / Math.max(1, view.height);
  const focal = 1 / Math.tan((view.verticalFovDeg * Math.PI) / 360);
  const near = 1e-7, far = 1e5;
  const depthA = (far + near) / (near - far), depthB = (2 * far * near) / (near - far);
  // Rows of the view rotation: right, up, −forward.
  const v = [right, up, [-f[0], -f[1], -f[2]]];
  const m = new Float32Array(16);
  for (let column = 0; column < 3; column++) {
    m[column * 4] = (focal / aspect) * v[0][column];
    m[column * 4 + 1] = focal * v[1][column];
    m[column * 4 + 2] = depthA * v[2][column];
    m[column * 4 + 3] = -v[2][column];
  }
  m[14] = depthB;
  return m;
}

/**
 * The forward vector that puts a direction at normalised device coordinates (x, y) for a
 * camera with the given vertical field of view, aspect ratio and up hint.
 */
export function aimForward(direction: number[], upHint: number[], x: number, y: number, verticalFovDeg: number, aspect: number): number[] {
  const tanHalf = Math.tan((verticalFovDeg * Math.PI) / 360);
  const across = x * tanHalf * aspect, rise = y * tanHalf;
  const target = normalize(direction);
  // In camera axes the direction is forward + across·right + rise·up; solve for forward by
  // fixed-point iteration, since right and up depend on it through the up hint.
  let forward = target;
  for (let i = 0; i < 8; i++) {
    const right = normalize(cross(forward, upHint)), up = cross(right, forward);
    forward = normalize([0, 1, 2].map((axis) => target[axis] * Math.hypot(1, across, rise) - across * right[axis] - rise * up[axis]));
  }
  return forward;
}

export class StarVoyageRenderer {
  private program: WebGLProgram | null = null;
  private vertexArray: WebGLVertexArrayObject | null = null;
  private buffers: WebGLBuffer[] = [];
  private count = 0;
  private maxPointSize = 64;
  private uniforms: Record<"viewProjection" | "observer" | "pixelRatio" | "limitMag" | "maxPointSize", WebGLUniformLocation | null> | null = null;

  constructor(private readonly gl: WebGL2RenderingContext) {}

  /** (Re)creates GPU resources; call again after a lost context is restored. */
  upload(stars: VoyageStars): void {
    this.release();
    const gl = this.gl;
    const program = gl.createProgram();
    if (!program) throw new Error("WebGL program allocation failed.");
    const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX), fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost())
      throw new Error(`Star program: ${gl.getProgramInfoLog(program) ?? "link failed"}`);
    this.program = program;
    this.vertexArray = gl.createVertexArray();
    gl.bindVertexArray(this.vertexArray);
    const attribute = (name: string, data: Float32Array, size: number) => {
      const buffer = gl.createBuffer();
      if (!buffer) return;
      this.buffers.push(buffer);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      const location = gl.getAttribLocation(program, name);
      if (location < 0) return;
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
    };
    attribute("position", stars.positions, 3);
    attribute("absMag", stars.absMag, 1);
    attribute("color", stars.colors, 3);
    gl.bindVertexArray(null);
    this.count = stars.count;
    const range = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE) as Float32Array | null;
    this.maxPointSize = Math.min(128, range?.[1] ?? 64);
    this.uniforms = {
      viewProjection: gl.getUniformLocation(program, "viewProjection"),
      observer: gl.getUniformLocation(program, "observer"),
      pixelRatio: gl.getUniformLocation(program, "pixelRatio"),
      limitMag: gl.getUniformLocation(program, "limitMag"),
      maxPointSize: gl.getUniformLocation(program, "maxPointSize"),
    };
  }

  draw(view: VoyageView): void {
    const gl = this.gl;
    gl.viewport(0, 0, view.width, view.height);
    gl.clearColor(BACKGROUND[0], BACKGROUND[1], BACKGROUND[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (!this.program || !this.uniforms || gl.isContextLost()) return;
    gl.useProgram(this.program);
    gl.uniformMatrix4fv(this.uniforms.viewProjection, false, voyageViewProjection(view));
    gl.uniform3f(this.uniforms.observer, view.observer[0], view.observer[1], view.observer[2]);
    gl.uniform1f(this.uniforms.pixelRatio, view.pixelRatio);
    gl.uniform1f(this.uniforms.limitMag, view.limitMag);
    gl.uniform1f(this.uniforms.maxPointSize, this.maxPointSize);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.bindVertexArray(this.vertexArray);
    gl.drawArrays(gl.POINTS, 0, this.count);
    gl.bindVertexArray(null);
  }

  private release(): void {
    const gl = this.gl;
    if (this.program) gl.deleteProgram(this.program);
    if (this.vertexArray) gl.deleteVertexArray(this.vertexArray);
    this.buffers.forEach((buffer) => gl.deleteBuffer(buffer));
    this.buffers = [];
    this.program = null;
    this.vertexArray = null;
    this.uniforms = null;
    this.count = 0;
  }

  dispose(): void {
    this.release();
  }
}
