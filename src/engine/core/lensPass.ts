import {
  ClampToEdgeWrapping, DataTexture, DataUtils, FloatType, HalfFloatType, LinearFilter, NearestFilter, RedFormat, Vector2, Vector3,
  type IUniform, type Texture,
} from "three";
import { buildDiskOrbitTable, DISK_COLUMNS, DISK_FUNCTIONS, DISK_ROWS } from "../deep/accretionDisk";

/**
 * Gravitational lensing by a black hole as part of the final output pass: each pixel's ray is
 * traced back past the black hole (a precomputed table of swept angles, see deep/lensing.ts)
 * and the scene, rendered unlensed, is read from the direction the light came from. Rays that
 * fall in are black (the shadow).
 *
 * Approximations: everything drawn is treated as far behind the black hole compared with the
 * camera's distance (true for the background sky, not for objects in front of it); light that
 * arrives from outside the rendered frame, which happens only close to the shadow, is read from
 * the nearest part of the frame, mirrored, so the photon ring shows a folded copy of the view
 * rather than the whole sky.
 *
 * An illustrative accretion disk (deep/accretionDisk.ts) can be drawn over it, following the
 * same bent rays to where they cross the disk.
 */
export interface DiskView {
  /** The disk's rotation axis and two directions in its plane (unit, camera space). */
  normal: Vector3;
  axisU: Vector3;
  axisV: Vector3;
  /** Camera's distance from the black hole, Schwarzschild radii. */
  observerRadius: number;
  /** Peak temperature of the gas (K) and display brightness. */
  temperatureK: number;
  gain: number;
  /** Swept angle from infinity to the camera per table row (deep/accretionDisk.ts buildDiskOffsets). */
  offsets: Float32Array;
  /** Changes whenever `offsets` changes. */
  version: number;
}

export interface LensView {
  /** Unit vector from the camera toward the black hole, in camera (view) space. */
  direction: Vector3;
  /** Angular radius of the shadow and of the visibly bent region (radians). */
  shadow: number;
  reach: number;
  /** Swept angles Δφ at θ = shadow + (reach − shadow) s³, s = i / (n − 1). */
  values: Float32Array;
  /** Changes whenever `values` changes (the table is uploaded again). */
  version: number;
  /** Angle one pixel spans at the centre of the view (radians), to soften the shadow's edge. */
  pixelAngle: number;
  /** An accretion disk to draw, or null. */
  disk: DiskView | null;
}

const LENS_UNIFORMS = /* glsl */ `
uniform float lensOn;
uniform vec3 lensDir;
uniform vec2 lensTan;
uniform sampler2D lensTable;
uniform float lensSize;
uniform float lensShadow;
uniform float lensReach;
uniform float lensPixel;
`;

const LENS_FUNCTIONS = /* glsl */ `
float lensSwept( float theta ) {
  float s = pow( clamp( ( theta - lensShadow ) / ( lensReach - lensShadow ), 0.0, 1.0 ), 1.0 / 3.0 );
  float x = s * ( lensSize - 1.0 );
  float i = floor( x );
  float a = texture2D( lensTable, vec2( ( i + 0.5 ) / lensSize, 0.5 ) ).r;
  float b = texture2D( lensTable, vec2( ( min( i + 1.0, lensSize - 1.0 ) + 0.5 ) / lensSize, 0.5 ) ).r;
  return mix( a, b, x - i );
}

vec4 lensedSky( vec4 straight, float along, vec3 side, float sinTheta ) {
  float theta = atan( sinTheta, along );
  if ( theta >= lensReach ) return straight;
  // Soft over one pixel; a shadow smaller than a pixel only darkens it by the area it covers.
  float pixel = max( lensPixel, 1e-12 );
  float dark = ( 1.0 - smoothstep( lensShadow - 0.5 * pixel, lensShadow + 0.5 * pixel, theta ) )
    * clamp( 4.0 * lensShadow * lensShadow / ( pixel * pixel ), 0.0, 1.0 );
  if ( dark >= 1.0 ) return vec4( 0.0, 0.0, 0.0, 1.0 );
  vec3 tangent = sinTheta > 1e-9 ? side / sinTheta : vec3( 0.0 );
  // The light arrives from angle psi to the black hole, on the same side as the pixel (or,
  // bent all the way round, on the other side).
  float psi = 3.14159265 - lensSwept( max( theta, lensShadow ) );
  vec3 source = cos( psi ) * lensDir + sin( psi ) * tangent;
  // From behind the camera: mirrored into the view; outside the frame: folded back into it.
  vec2 p = source.xy / max( abs( source.z ), 1e-3 ) / lensTan;
  p = 1.0 - abs( mod( p + 1.0, 4.0 ) - 2.0 );
  return texture2D( tDiffuse, p * 0.5 + 0.5 ) * ( 1.0 - dark ) + vec4( 0.0, 0.0, 0.0, dark );
}

vec4 lensedScene( vec2 uv ) {
  vec4 straight = texture2D( tDiffuse, uv );
  if ( lensOn < 0.5 ) return straight;
  vec3 ray = normalize( vec3( ( uv * 2.0 - 1.0 ) * lensTan, -1.0 ) );
  float along = dot( ray, lensDir );
  vec3 side = ray - along * lensDir;
  float sinTheta = length( side );
  vec4 sky = lensedSky( straight, along, side, sinTheta );
  if ( diskOn < 0.5 ) return sky;
  // The disk is opaque: in front of the sky (and of the shadow) where it covers it.
  vec4 disk = diskLight( along, side, sinTheta );
  return vec4( disk.rgb + ( 1.0 - disk.a ) * sky.rgb, 1.0 );
}
`;

const SAMPLE = "gl_FragColor = texture2D( tDiffuse, vUv );";
const VARYING = "varying vec2 vUv;";

/** OutputShader's fragment shader with the scene read through the lens (throws if its layout changed). */
export function lensFragmentShader(outputFragmentShader: string): string {
  if (!outputFragmentShader.includes(SAMPLE) || !outputFragmentShader.includes(VARYING))
    throw new Error("three's OutputShader changed: the lens pass cannot be attached.");
  return outputFragmentShader.replace(VARYING, `${VARYING}\n${LENS_UNIFORMS}\n${DISK_FUNCTIONS}\n${LENS_FUNCTIONS}`)
    .replace(SAMPLE, "gl_FragColor = lensedScene( vUv );");
}

/** The lens uniforms and table texture for one output material. */
export class LensUniforms {
  readonly uniforms: Record<string, IUniform> = {
    lensOn: { value: 0 },
    lensDir: { value: new Vector3(0, 0, -1) },
    lensTan: { value: new Vector2(1, 1) },
    lensTable: { value: null as Texture | null },
    lensSize: { value: 1 },
    lensShadow: { value: 0 },
    lensReach: { value: 0 },
    lensPixel: { value: 0 },
    diskOn: { value: 0 },
    diskNormal: { value: new Vector3(0, 1, 0) },
    diskOrbits: { value: null as Texture | null },
    diskOffsets: { value: null as Texture | null },
    diskObserver: { value: 10 },
    diskTemperature: { value: 6000 },
    diskGain: { value: 1 },
    diskAxisU: { value: new Vector3(1, 0, 0) },
    diskAxisV: { value: new Vector3(0, 0, 1) },
  };
  private texture: DataTexture | null = null;
  private version = -1;
  private orbits: DataTexture | null = null;
  private offsets: DataTexture | null = null;
  private offsetsVersion = -1;

  /** Apply a lens for this frame (null: none). `tanHalf` is the view's tan(half field of view) in x and y. */
  set(view: LensView | null, tanHalf: Vector2): void {
    const u = this.uniforms;
    if (!view || view.values.length < 2) {
      u.lensOn.value = 0;
      u.diskOn.value = 0;
      return;
    }
    if (!this.texture || this.texture.image.width !== view.values.length) {
      this.texture?.dispose();
      this.texture = new DataTexture(new Float32Array(view.values.length), view.values.length, 1, RedFormat, FloatType);
      this.texture.minFilter = this.texture.magFilter = NearestFilter;
      this.texture.generateMipmaps = false;
      this.version = -1;
    }
    if (this.version !== view.version) {
      (this.texture.image.data as Float32Array).set(view.values);
      this.texture.needsUpdate = true;
      this.version = view.version;
    }
    u.lensOn.value = 1;
    (u.lensDir.value as Vector3).copy(view.direction);
    (u.lensTan.value as Vector2).copy(tanHalf);
    u.lensTable.value = this.texture;
    u.lensSize.value = view.values.length;
    u.lensShadow.value = view.shadow;
    u.lensReach.value = view.reach;
    u.lensPixel.value = view.pixelAngle;
    this.setDisk(view.disk);
  }

  private setDisk(disk: DiskView | null): void {
    const u = this.uniforms;
    if (!disk || disk.offsets.length !== DISK_ROWS) {
      u.diskOn.value = 0;
      return;
    }
    // The light paths from infinity, the same for every black hole: built once, on first need.
    if (!this.orbits) {
      const table = buildDiskOrbitTable();
      const half = new Uint16Array(table.length);
      for (let i = 0; i < table.length; i++) half[i] = DataUtils.toHalfFloat(table[i]);
      this.orbits = new DataTexture(half, DISK_COLUMNS, DISK_ROWS, RedFormat, HalfFloatType);
      this.orbits.minFilter = this.orbits.magFilter = LinearFilter;
      this.orbits.wrapS = this.orbits.wrapT = ClampToEdgeWrapping;
      this.orbits.generateMipmaps = false;
      this.orbits.needsUpdate = true;
    }
    if (!this.offsets) {
      this.offsets = new DataTexture(new Float32Array(DISK_ROWS), DISK_ROWS, 1, RedFormat, FloatType);
      this.offsets.minFilter = this.offsets.magFilter = NearestFilter;
      this.offsets.generateMipmaps = false;
      this.offsetsVersion = -1;
    }
    if (this.offsetsVersion !== disk.version) {
      (this.offsets.image.data as Float32Array).set(disk.offsets);
      this.offsets.needsUpdate = true;
      this.offsetsVersion = disk.version;
    }
    u.diskOn.value = 1;
    (u.diskNormal.value as Vector3).copy(disk.normal);
    (u.diskAxisU.value as Vector3).copy(disk.axisU);
    (u.diskAxisV.value as Vector3).copy(disk.axisV);
    u.diskOrbits.value = this.orbits;
    u.diskOffsets.value = this.offsets;
    u.diskObserver.value = disk.observerRadius;
    u.diskTemperature.value = disk.temperatureK;
    u.diskGain.value = disk.gain;
  }

  dispose(): void {
    this.texture?.dispose();
    this.texture = null;
    this.orbits?.dispose();
    this.orbits = null;
    this.offsets?.dispose();
    this.offsets = null;
  }
}
