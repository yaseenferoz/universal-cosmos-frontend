import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  NearestFilter,
  OrthographicCamera,
  PerspectiveCamera,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type WebGLRenderer,
} from "three";
import { SUN_ANGULAR_RADIUS_DEG, SUN_COLOR } from "./StationSun";

/**
 * Camera glare from the Sun, for the station exterior. The solar disk is ~46,000 times brighter
 * than a white surface it lights (π / its 6.8e-5 sr), so a camera exposed for the sunlit station
 * records even the faint light its lens scatters: a blown-out core about a degree across, a halo
 * fading over tens of degrees, straight diffraction rays from the aperture blades (18 for a
 * 9-blade lens, like the Nikon wide-angles flown on the ISS), faint coloured reflections between
 * lens elements and a veil over the frame. This is camera optics, not light in space; the disk
 * itself (0.53°) is drawn by the backdrop.
 *
 * Glare forms in the lens, so it is drawn over the station. It is scaled by how much of the disk
 * the station leaves visible: a 16 x 16 render of the station towards the Sun (0.8° field), whose
 * texels inside the disk the overlay averages on the GPU — no readback. Earth's limb occults the
 * Sun separately (sunVisibleFraction).
 */
const PROBE_SIZE = 16;
const PROBE_FOV_DEG = 0.8;
/** Beyond this angle from the frame, the halo adds less than one display level: skip the pass. */
export const GLARE_REACH_DEG = 40;

/** Radius of the solar disk in probe texels. */
export function probeDiskTexels(fovDeg = PROBE_FOV_DEG, size = PROBE_SIZE): number {
  return (SUN_ANGULAR_RADIUS_DEG / (fovDeg / 2)) * (size / 2);
}

/**
 * Angle (degrees) from the Sun to the edge of the view, 0 when it is inside; conservative (uses
 * the frame's half-diagonal). `sunView` is the unit Sun direction in camera space (−z forward).
 */
export function sunAngleOutsideFrame(sunView: Vector3, fovDeg: number, aspect: number): number {
  const tanHalf = Math.tan((fovDeg * Math.PI) / 360);
  const halfDiagonal = Math.atan(tanHalf * Math.hypot(1, aspect));
  const fromAxis = Math.acos(Math.max(-1, Math.min(1, -sunView.z)));
  return (Math.max(0, fromAxis - halfDiagonal) * 180) / Math.PI;
}

const vertexShader = /* glsl */ `
uniform sampler2D probe;
uniform float diskTexels;
uniform float useProbe;
varying vec2 vNdc;
varying float vVisible;
void main() {
  vNdc = position.xy;
  float visible = 1.0;
  if (useProbe > 0.5) {
    float sum = 0.0, count = 0.0;
    for (int y = 0; y < ${PROBE_SIZE}; y++) for (int x = 0; x < ${PROBE_SIZE}; x++) {
      vec2 c = vec2(float(x), float(y)) + 0.5 - ${(PROBE_SIZE / 2).toFixed(1)};
      if (dot(c, c) <= diskTexels * diskTexels) { sum += texelFetch(probe, ivec2(x, y), 0).r; count += 1.0; }
    }
    visible = count > 0.0 ? sum / count : 0.0;
  }
  vVisible = visible;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const fragmentShader = /* glsl */ `
uniform vec3 sunView;
uniform vec2 tanHalf;
uniform vec3 sunColor;
uniform float intensity;
varying vec2 vNdc;
varying float vVisible;
const float RAD = 57.2957795;
const float RAYS = 18.0;
float hash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
// Rays: thin lines through the Sun whose brightness falls with angle; each ray has its own length.
float rays(float theta, float phi, float scale) {
  float t = theta * scale;
  float sector = 6.2831853 / RAYS;
  float k = floor(phi / sector + 0.5);
  float id = mod(k, RAYS);
  float offset = theta * abs(sin(phi - k * sector));
  // Bright and broad by the core, thinning and fading outwards; no two rays quite alike.
  float width = 0.03 + 0.012 * t;
  float lengthDeg = 5.0 + 8.0 * hash(id + 3.0);
  float strength = 0.55 + 0.45 * hash(id + 11.0);
  float along = strength * pow(0.8 / max(t, 0.8), 1.5) * (1.0 - smoothstep(0.25 * lengthDeg, lengthDeg, t));
  return along * exp(-(offset * offset) / (width * width));
}
void main() {
  float visible = vVisible * intensity;
  if (visible <= 0.001) discard;
  vec3 ray = normalize(vec3(vNdc * tanHalf, -1.0));
  // Angle from the Sun's centre, degrees (chord form keeps precision near the disk).
  float theta = 2.0 * asin(clamp(length(ray - sunView) * 0.5, 0.0, 1.0)) * RAD;
  // Position angle around the Sun in the camera's frame (the aperture is fixed in the camera).
  vec3 e1 = vec3(1.0, 0.0, 0.0) - sunView * sunView.x;
  e1 = dot(e1, e1) > 1e-6 ? normalize(e1) : vec3(0.0, 1.0, 0.0);
  vec3 e2 = cross(sunView, e1);
  vec3 p = ray - sunView * dot(ray, sunView);
  float phi = atan(dot(p, e2), dot(p, e1));
  // Saturated core and its bloom, a scattering halo and a broad veil (display-referred values).
  float core = 1.0 - smoothstep(0.45, 1.2, theta);
  float bloom = 2.0 * exp(-theta / 0.7);
  float halo = 0.45 / (1.0 + (theta / 1.5) * (theta / 1.5)) + 0.08 / (1.0 + (theta / 7.0) * (theta / 7.0));
  float veil = 0.025 / (1.0 + (theta / 30.0) * (theta / 30.0));
  // Diffraction spreads red slightly further than blue.
  vec3 spikes = vec3(rays(theta, phi, 0.96), rays(theta, phi, 1.0), rays(theta, phi, 1.06));
  vec3 light = sunColor * (core * 1.6 + bloom + halo + veil) + sunColor * spikes;
  // Faint reflections between lens elements, on the line from the Sun through the frame centre.
  if (sunView.z < 0.0) {
    vec2 sun = (sunView.xy / -sunView.z) / tanHalf;
    vec2 aspect = vec2(tanHalf.x / tanHalf.y, 1.0);
    vec2 g1 = (vNdc + sun * 0.42) * aspect;
    vec2 g2 = (vNdc + sun * 0.9) * aspect;
    vec2 g3 = (vNdc + sun * 1.35) * aspect;
    light += vec3(0.10, 0.20, 0.12) * 0.12 * (1.0 - smoothstep(0.05, 0.065, length(g1)));
    light += vec3(0.20, 0.10, 0.24) * 0.08 * (1.0 - smoothstep(0.13, 0.16, length(g2)));
    light += vec3(0.22, 0.16, 0.08) * 0.06 * (1.0 - smoothstep(0.03, 0.04, length(g3)));
  }
  gl_FragColor = vec4(light * visible, 1.0);
}`;

export class StationSunGlare {
  private readonly probe = new WebGLRenderTarget(PROBE_SIZE, PROBE_SIZE, {
    minFilter: NearestFilter,
    magFilter: NearestFilter,
    generateMipmaps: false,
    depthBuffer: true,
  });
  private readonly probeCamera = new PerspectiveCamera(PROBE_FOV_DEG, 1, 0.04, 1500);
  private readonly occluder = new MeshBasicMaterial({ color: 0x000000 });
  private readonly scene = new Scene();
  private readonly screen = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly material: ShaderMaterial;
  private readonly quad: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly sunView = new Vector3();
  private readonly target = new Vector3();
  private readonly clearColor = new Color();
  private readonly color = new Color();

  constructor() {
    const geometry = new BufferGeometry();
    // One triangle covering the screen.
    geometry.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.material = new ShaderMaterial({
      uniforms: {
        probe: { value: this.probe.texture },
        diskTexels: { value: probeDiskTexels() },
        useProbe: { value: 1 },
        sunView: { value: new Vector3(0, 0, -1) },
        tanHalf: { value: new Vector2(1, 1) },
        sunColor: { value: new Color(...SUN_COLOR) },
        intensity: { value: 1 },
      },
      vertexShader,
      fragmentShader,
      blending: AdditiveBlending,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new Mesh(geometry, this.material);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  /**
   * Draw the glare for a Sun in `sunDirection` (scene axes), with `visibleFraction` of the disk
   * above Earth's limb and `color` its (possibly reddened) light. With `occluders`, the scene is
   * probed for station hardware in front of the disk; without, the glare is drawn unoccluded
   * (the cabin, which hides it except through the windows, is drawn afterwards).
   */
  render(
    renderer: WebGLRenderer,
    camera: PerspectiveCamera,
    sunDirection: Vector3,
    visibleFraction: number,
    color: readonly [number, number, number],
    occluders: Scene | null,
  ): void {
    if (visibleFraction <= 0) return;
    camera.updateMatrixWorld();
    this.sunView.copy(sunDirection).transformDirection(camera.matrixWorldInverse);
    if (sunAngleOutsideFrame(this.sunView, camera.fov, camera.aspect) > GLARE_REACH_DEG) return;
    const uniforms = this.material.uniforms;
    uniforms.useProbe.value = occluders ? 1 : 0;
    if (occluders) this.probeOcclusion(renderer, camera, sunDirection, occluders);
    const tanHalfY = Math.tan((camera.fov * Math.PI) / 360);
    uniforms.tanHalf.value.set(tanHalfY * camera.aspect, tanHalfY);
    uniforms.sunView.value.copy(this.sunView);
    uniforms.sunColor.value.copy(this.color.setRGB(...color));
    uniforms.intensity.value = visibleFraction;
    renderer.render(this.scene, this.screen);
  }

  /** Render the station in black on white, looking from the camera straight at the Sun. */
  private probeOcclusion(renderer: WebGLRenderer, camera: PerspectiveCamera, sunDirection: Vector3, occluders: Scene): void {
    const probeCamera = this.probeCamera;
    probeCamera.position.copy(camera.position);
    probeCamera.up.set(0, Math.abs(sunDirection.y) > 0.9 ? 0 : 1, Math.abs(sunDirection.y) > 0.9 ? 1 : 0);
    probeCamera.lookAt(this.target.copy(camera.position).add(sunDirection));
    probeCamera.near = camera.near;
    probeCamera.far = camera.far;
    probeCamera.updateProjectionMatrix();
    const previousTarget = renderer.getRenderTarget();
    const previousOverride = occluders.overrideMaterial;
    const previousShadows = renderer.shadowMap.autoUpdate;
    const previousMatrices = occluders.matrixWorldAutoUpdate;
    const previousAlpha = renderer.getClearAlpha();
    renderer.getClearColor(this.clearColor);
    occluders.overrideMaterial = this.occluder;
    renderer.shadowMap.autoUpdate = false; // the probe needs no shadow maps
    occluders.matrixWorldAutoUpdate = false; // drawn just after the station, whose matrices are current
    renderer.setRenderTarget(this.probe);
    renderer.setClearColor(0xffffff, 1);
    renderer.clear(true, true, false);
    renderer.render(occluders, probeCamera);
    renderer.setRenderTarget(previousTarget);
    renderer.setClearColor(this.clearColor, previousAlpha);
    renderer.shadowMap.autoUpdate = previousShadows;
    occluders.matrixWorldAutoUpdate = previousMatrices;
    occluders.overrideMaterial = previousOverride;
  }

  dispose(): void {
    this.probe.dispose();
    this.occluder.dispose();
    this.quad.geometry.dispose();
    this.material.dispose();
  }
}
