import {
  BufferGeometry, ClampToEdgeWrapping, Float32BufferAttribute, Group, LinearFilter, MathUtils, Matrix3, Mesh,
  ShaderMaterial, SRGBColorSpace, Vector3, type Texture,
} from "three";
import type { SurfacePanorama } from "../../types/terrain";
import { fetchImageTexture } from "../loaders/ScientificTextureLoader";
import { imageryPlaneFrame } from "./TerrainImageryLayers";

/** Drawn without depth, around the camera; only the direction of each pixel matters. */
const SPHERE_RADIUS_M = 40;
const COLUMNS_PER_SLICE = 24;
const ROWS = 36;
/** Soft bottom edge into the rendered ground. */
const BOTTOM_FADE_DEG = 2.5;
/**
 * The photograph's sky dissolves into the rendered sky over its top few degrees. The crater rim
 * reaches about 5° at Jezero, so a wide fade above it hides the change of sky without touching land.
 * Photographs whose sky is already transparent (skyMasked) need no fade.
 */
const TOP_FADE_DEG = 4.5;
/**
 * Linear displayed luminance assumed for the rendered sky and ground behind the photograph (about
 * sRGB 0.58, the daytime Jezero sky). Fades are computed against it so they look even on screen.
 */
const BACKGROUND_DISPLAY = 0.29;

/**
 * How much of the photograph to show: all of it within a couple of metres of where it was taken,
 * none 14 m away or 30 m above (it has no depth, so it cannot follow a moving viewpoint), and
 * only by day, when it matches the lighting it was taken in.
 */
export function panoramaPresence(horizontalM: number, verticalM: number, solarCosine: number): number {
  const near = 1 - MathUtils.smoothstep(horizontalM, 2, 14);
  const level = 1 - MathUtils.smoothstep(Math.abs(verticalM), 6, 30);
  const daylight = MathUtils.smoothstep(solarCosine, -0.04, 0.08);
  return near * level * daylight;
}

/** Body-fixed direction of an azimuth (degrees clockwise from north) and elevation at a site. */
export function panoramaDirection(frame: { east: Vector3; north: Vector3; up: Vector3 }, azimuthDeg: number, elevationDeg: number, target = new Vector3()): Vector3 {
  const azimuth = MathUtils.degToRad(azimuthDeg), elevation = MathUtils.degToRad(elevationDeg);
  return target.copy(frame.north).multiplyScalar(Math.cos(elevation) * Math.cos(azimuth))
    .addScaledVector(frame.east, Math.cos(elevation) * Math.sin(azimuth))
    .addScaledVector(frame.up, Math.sin(elevation));
}

/** One vertical slice of the cylindrical image as a band of the sphere around the camera. */
export function panoramaSliceGeometry(panorama: SurfacePanorama, frame: { east: Vector3; north: Vector3; up: Vector3 }, slice: number, slices: number): BufferGeometry {
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  const width = 360 / slices, bottom = panorama.topElevationDeg - panorama.heightDeg;
  const point = new Vector3();
  for (let row = 0; row <= ROWS; row++) {
    const v = row / ROWS;
    for (let column = 0; column <= COLUMNS_PER_SLICE; column++) {
      const u = column / COLUMNS_PER_SLICE;
      panoramaDirection(frame, panorama.leftAzimuthDeg + (slice + u) * width, bottom + v * panorama.heightDeg, point);
      positions.push(point.x * SPHERE_RADIUS_M, point.y * SPHERE_RADIUS_M, point.z * SPHERE_RADIUS_M);
      uvs.push(u, v);
    }
  }
  const stride = COLUMNS_PER_SLICE + 1;
  for (let row = 0; row < ROWS; row++) for (let column = 0; column < COLUMNS_PER_SLICE; column++) {
    // Counter-clockwise seen from the centre: azimuth runs to the right, elevation up.
    const a = row * stride + column, b = a + 1, c = a + stride, d = c + 1;
    indices.push(a, b, c, b, d, c);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

// three's ACES Filmic fit (tonemapping_pars_fragment), column-major as in its GLSL.
const ACES_INPUT = new Matrix3().set(0.59719, 0.35458, 0.04823, 0.07600, 0.90834, 0.01566, 0.02840, 0.13383, 0.83777);
const ACES_OUTPUT = new Matrix3().set(1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602);

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

// The scene is tone mapped with exposure and ACES after this pass. Writing the photograph through
// the inverse of that mapping makes it display as published, whatever the exposure. Blending also
// happens before tone mapping, where a bright photographed sky would outweigh the rendered one even
// at low alpha; the alpha is therefore chosen so the displayed brightness fades evenly instead.
const fragmentShader = /* glsl */ `
  uniform sampler2D map;
  uniform float opacity, exposure, bottomFade, topFade, background, skyMasked;
  uniform mat3 inverseInput, inverseOutput;
  varying vec2 vUv;
  vec3 inverseFit(vec3 y) {
    y = clamp(y, 0.0, 0.96);
    vec3 a = 0.983729 * y - 1.0, b = 0.4329510 * y - 0.0245786, c = 0.238081 * y + 0.000090537;
    return (-b - sqrt(max(b * b - 4.0 * a * c, 0.0))) / (2.0 * a);
  }
  float toScene(float y) { return inverseFit(vec3(y)).x; }
  void main() {
    vec4 texel = texture2D(map, vUv);
    vec3 displayed = texel.rgb;
    vec3 scene = inverseInput * inverseFit(inverseOutput * displayed) * 0.6 / max(exposure, 1e-6);
    float top = topFade > 0.0 ? smoothstep(1.0, 1.0 - topFade, vUv.y) : 1.0;
    float shown = opacity * smoothstep(0.0, bottomFade, vUv.y) * top;
    float luminance = dot(displayed, vec3(0.2126, 0.7152, 0.0722));
    float photo = toScene(luminance), behind = toScene(background), target = toScene(mix(background, luminance, shown));
    float alpha = abs(photo - behind) > 1e-3 ? clamp((target - behind) / (photo - behind), 0.0, 1.0) : shown;
    gl_FragColor = vec4(max(scene, 0.0), alpha * mix(1.0, texel.a, skyMasked));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/**
 * A rover's registered 360° photograph, shown around the explorer while it stands where the
 * camera stood. The image carries no depth; it fades out as the explorer walks away, leaving the
 * measured terrain. Owns its textures, geometry and materials.
 */
export class SurfacePanoramaView {
  readonly group = new Group();
  private readonly frame: ReturnType<typeof imageryPlaneFrame>;
  private readonly uniforms = {
    opacity: { value: 0 }, exposure: { value: 1 }, bottomFade: { value: 0.03 }, topFade: { value: 0.05 },
    background: { value: BACKGROUND_DISPLAY }, skyMasked: { value: 0 },
    inverseInput: { value: ACES_INPUT.clone().invert() }, inverseOutput: { value: ACES_OUTPUT.clone().invert() },
  };
  private readonly meshes: Array<Mesh<BufferGeometry, ShaderMaterial>> = [];
  private readonly cameraM = new Vector3();
  private readonly offset = new Vector3();
  private enabled = true;
  private loaded = false;
  private disposed = false;
  private presence = 0;

  constructor(readonly panorama: SurfacePanorama, radiusM: number, groundHeightM: number) {
    this.frame = imageryPlaneFrame(panorama.latDeg, panorama.lonDeg, radiusM);
    this.cameraM.copy(this.frame.up).multiplyScalar(radiusM + groundHeightM + panorama.cameraHeightM);
    this.uniforms.bottomFade.value = BOTTOM_FADE_DEG / panorama.heightDeg;
    this.uniforms.topFade.value = panorama.skyMasked ? 0 : TOP_FADE_DEG / panorama.heightDeg;
    this.uniforms.skyMasked.value = panorama.skyMasked ? 1 : 0;
    this.group.name = `Registered surface photograph: ${panorama.title}`;
    this.group.visible = false;
  }

  /** Loads the resolution for the device: the 4096-pixel level on phones and low quality. */
  async load(lowDetail: boolean): Promise<void> {
    const levels = [...this.panorama.levels].sort((a, b) => a.width - b.width);
    const level = lowDetail ? levels[0] : levels.at(-1);
    if (!level || this.loaded) return;
    this.loaded = true;
    const textures = await Promise.all(level.slices.map(url => fetchImageTexture(url, 30_000)));
    if (this.disposed) { textures.forEach(texture => this.release(texture)); return; }
    textures.forEach((texture, index) => {
      texture.colorSpace = SRGBColorSpace;
      texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
      texture.minFilter = texture.magFilter = LinearFilter;
      texture.generateMipmaps = false;
      texture.needsUpdate = true;
      const material = new ShaderMaterial({
        uniforms: { ...this.uniforms, map: { value: texture } }, vertexShader, fragmentShader,
        transparent: true, depthTest: false, depthWrite: false,
      });
      const mesh = new Mesh(panoramaSliceGeometry(this.panorama, this.frame, index, level.slices.length), material);
      mesh.frustumCulled = false;
      mesh.renderOrder = 10;
      this.meshes.push(mesh);
      this.group.add(mesh);
    });
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  /** Fraction currently shown (0–1); the host credits the photograph whenever it shows at all. */
  get visibility(): number {
    return this.presence;
  }

  /** Per frame: the explorer's body-fixed position, the Sun's zenith cosine, the frame's exposure. */
  update(positionM: Vector3, solarCosine: number, exposure: number): void {
    if (this.disposed) return;
    this.offset.subVectors(positionM, this.cameraM);
    const vertical = this.offset.dot(this.frame.up);
    const horizontal = Math.sqrt(Math.max(0, this.offset.lengthSq() - vertical * vertical));
    this.presence = this.enabled && this.meshes.length ? panoramaPresence(horizontal, vertical, solarCosine) : 0;
    this.uniforms.opacity.value = this.presence;
    this.uniforms.exposure.value = exposure;
    this.group.visible = this.presence > 0.001;
  }

  private release(texture: Texture): void {
    texture.dispose();
    if (typeof ImageBitmap !== "undefined" && texture.image instanceof ImageBitmap) texture.image.close();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const mesh of this.meshes) {
      mesh.geometry.dispose();
      const texture = mesh.material.uniforms.map.value as Texture | null;
      if (texture) this.release(texture);
      mesh.material.dispose();
    }
    this.meshes.length = 0;
    this.group.clear();
  }
}
