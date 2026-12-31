import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Matrix3, Mesh, NormalBlending, PlaneGeometry, Points, ShaderMaterial,
  SRGBColorSpace, type Texture, Vector2, Vector3,
} from "three";
import { fetchImageTexture } from "../loaders/ScientificTextureLoader";
import { SKY_PROJECTION_GLSL, type ProjectionUniforms } from "./skyShaders";
import { POINT_FRAGMENT, POINT_GLSL, type PointUniforms } from "./SkyStars";

/**
 * The planets as points (brightness from their computed magnitudes), and the Sun and the Moon
 * as discs at their true angular size (never smaller than a few pixels, so they can be found at
 * wide fields). The Moon is the app's LRO-based lunar map, turned by the IAU rotation model and
 * lit from the Sun's real direction, so its phase, the tilt of its terminator and its libration
 * follow the date. Lighting is a Lommel–Seeliger law; earthshine on the dark side is approximate.
 * Both discs redden near the horizon (skyFrame.discTint). The Moon's brightness is tone-mapped
 * for the screen and its halo is a display aid. Its light adds to the sky: the sky's glow,
 * moonlight and daylight are in front of it, while the stars and the Milky Way behind it are
 * occulted in their own shaders.
 */
const MOON_TEXTURE = "/textures/moon-surface-2048.webp";

export const PLANET_COLORS: Record<string, [number, number, number]> = {
  mercury: [0.95, 0.88, 0.8], venus: [1, 0.97, 0.9], mars: [1, 0.66, 0.46], jupiter: [1, 0.94, 0.84],
  saturn: [1, 0.9, 0.72], uranus: [0.78, 0.94, 0.98], neptune: [0.66, 0.76, 1],
};

const spriteVertex = /* glsl */ `
  uniform vec2 center;
  uniform vec2 radius;
  uniform float extent;
  varying vec2 vLocal;
  void main() {
    vLocal = position.xy * extent;
    gl_Position = vec4(center + position.xy * radius * extent, 0.0, 1.0);
  }
`;

const sunFragment = /* glsl */ `
  uniform float opacity;
  uniform vec3 tint;
  varying vec2 vLocal;
  void main() {
    float r = length(vLocal);
    float edge = 1.0 - smoothstep(1.0 - fwidth(r) * 1.5, 1.0, r);
    if (edge <= 0.0) discard;
    // Limb darkening (a common linear law, u = 0.6).
    float mu = sqrt(max(0.0, 1.0 - r * r));
    vec3 color = vec3(1.0, 0.97, 0.9) * (0.4 + 0.6 * mu) * 1.6 * tint;
    gl_FragColor = vec4(color, edge * opacity);
    #include <colorspace_fragment>
  }
`;

const moonFragment = /* glsl */ `
  uniform sampler2D moonMap;
  uniform float hasMap;
  uniform mat3 spriteToBody;
  uniform vec3 sunInSprite;
  uniform float brightness;
  uniform float earthshine;
  uniform float opacity;
  uniform vec3 tint;
  uniform float halo;
  uniform float radiusPx;
  varying vec2 vLocal;
  const float PI = 3.141592653589793;
  void main() {
    float r = length(vLocal);
    float edge = 1.0 - smoothstep(1.0 - fwidth(r) * 1.5, 1.0, r);
    // Halo outside the limb, falling off over a few pixels whatever the disc's size.
    float glow = halo * exp(-max(r - 1.0, 0.0) * radiusPx / 4.0) * (1.0 - edge);
    if (edge <= 0.0 && glow < 0.002) discard;
    vec2 onDisc = vLocal / max(r, 1.0);
    vec3 n = vec3(onDisc, sqrt(max(0.0, 1.0 - dot(onDisc, onDisc))));
    float mu0 = dot(n, sunInSprite);
    float mu = max(n.z, 0.02);
    // Lommel–Seeliger, scaled to 1 at the centre of a full Moon.
    float lit = mu0 > 0.0 ? 2.0 * mu0 / (mu0 + mu) : 0.0;
    lit *= smoothstep(-0.015, 0.05, mu0);
    vec3 b = spriteToBody * n;
    vec2 uv = vec2(0.5 + atan(-b.z, b.x) / (2.0 * PI), 0.5 + asin(clamp(b.y, -1.0, 1.0)) / PI);
    vec3 albedo = hasMap > 0.5 ? texture2D(moonMap, uv).rgb : vec3(0.32);
    // Exponential tone curve: the bright limb and the maria keep detail instead of clipping.
    vec3 color = (1.0 - exp(-albedo * (lit * brightness + earthshine) * 3.6)) * tint;
    gl_FragColor = vec4((color * edge + vec3(0.86, 0.9, 1.0) * tint * glow) * opacity, 1.0);
    #include <colorspace_fragment>
  }
`;

export interface DiscPlacement {
  /** NDC centre and radius (x and y); radius 0 hides the disc. */
  center: Vector2;
  radius: Vector2;
  extent: number;
  opacity: number;
  /** Disc radius, CSS pixels. */
  radiusPx: number;
}

function spriteUniforms() {
  return {
    center: { value: new Vector2() }, radius: { value: new Vector2() }, extent: { value: 1 }, opacity: { value: 1 },
    tint: { value: new Vector3(1, 1, 1) },
  };
}

export class SkyBodiesLayer {
  readonly planets: Points<BufferGeometry, ShaderMaterial>;
  readonly sun: Mesh<PlaneGeometry, ShaderMaterial>;
  readonly moon: Mesh<PlaneGeometry, ShaderMaterial>;
  readonly planetDirections = new Float32Array(7 * 3);
  readonly planetMagnitudes = new Float32Array(7).fill(99);
  private readonly planetColors = new Float32Array(7 * 3);
  private moonTexture: Texture | null = null;
  private disposed = false;

  constructor(projection: ProjectionUniforms, points: PointUniforms) {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(this.planetDirections, 3));
    geometry.setAttribute("magnitude", new BufferAttribute(this.planetMagnitudes, 1));
    geometry.setAttribute("color", new BufferAttribute(this.planetColors, 3));
    this.planets = new Points(geometry, new ShaderMaterial({
      uniforms: { ...projection, ...points },
      vertexShader: `${SKY_PROJECTION_GLSL}${POINT_GLSL}
        attribute float magnitude;
        attribute vec3 color;
        void main() { placePoint(position, magnitude, color, 1.15); }`,
      fragmentShader: POINT_FRAGMENT,
      blending: AdditiveBlending, transparent: true, depthTest: false, depthWrite: false,
    }));
    this.planets.frustumCulled = false;
    this.planets.renderOrder = 3;

    const quad = new PlaneGeometry(2, 2);
    this.sun = new Mesh(quad, new ShaderMaterial({
      uniforms: spriteUniforms(), vertexShader: spriteVertex, fragmentShader: sunFragment,
      blending: NormalBlending, transparent: true, depthTest: false, depthWrite: false,
    }));
    this.moon = new Mesh(quad, new ShaderMaterial({
      uniforms: {
        ...spriteUniforms(),
        moonMap: { value: null as Texture | null }, hasMap: { value: 0 },
        spriteToBody: { value: new Matrix3() }, sunInSprite: { value: new Vector3(0, 0, 1) },
        brightness: { value: 1 }, earthshine: { value: 0 }, halo: { value: 0 }, radiusPx: { value: 4 },
      },
      vertexShader: spriteVertex, fragmentShader: moonFragment,
      blending: AdditiveBlending, transparent: true, depthTest: false, depthWrite: false,
    }));
    for (const mesh of [this.sun, this.moon]) {
      mesh.frustumCulled = false;
      mesh.renderOrder = 4;
      mesh.visible = false;
    }
  }

  load(url = MOON_TEXTURE): void {
    void fetchImageTexture(url, 30_000).then((texture) => {
      if (this.disposed) {
        texture.dispose();
        return;
      }
      texture.colorSpace = SRGBColorSpace;
      this.moonTexture = texture;
      this.moon.material.uniforms.moonMap.value = texture;
      this.moon.material.uniforms.hasMap.value = 1;
    }).catch(() => {
      // A grey Moon still shows its phase.
    });
  }

  /** Planet slot `slot` (0–6) at a J2000 direction with a magnitude (99 hides it). */
  setPlanet(slot: number, direction: readonly number[], magnitude: number, color: readonly number[]): void {
    this.planetDirections.set(direction, slot * 3);
    this.planetMagnitudes[slot] = magnitude;
    this.planetColors.set(color, slot * 3);
  }

  commitPlanets(): void {
    const attributes = this.planets.geometry.attributes;
    attributes.position.needsUpdate = true;
    attributes.magnitude.needsUpdate = true;
    attributes.color.needsUpdate = true;
  }

  placeDisc(mesh: Mesh<PlaneGeometry, ShaderMaterial>, placement: DiscPlacement | null): void {
    mesh.visible = placement !== null && placement.radius.x > 0;
    if (!placement) return;
    const u = mesh.material.uniforms;
    (u.center.value as Vector2).copy(placement.center);
    (u.radius.value as Vector2).copy(placement.radius);
    u.extent.value = placement.extent;
    u.opacity.value = placement.opacity;
    if (u.radiusPx) u.radiusPx.value = placement.radiusPx;
  }

  /** Horizon reddening and dimming of a disc (skyFrame.discTint). */
  setTint(mesh: Mesh<PlaneGeometry, ShaderMaterial>, tint: readonly [number, number, number]): void {
    (mesh.material.uniforms.tint.value as Vector3).set(tint[0], tint[1], tint[2]);
  }

  /** Strength of the Moon's display halo (0 against a daylight sky). */
  setMoonHalo(halo: number): void {
    this.moon.material.uniforms.halo.value = halo;
  }

  setMoonLighting(spriteToBody: Matrix3, sunInSprite: Vector3, brightness: number, earthshine: number): void {
    const u = this.moon.material.uniforms;
    (u.spriteToBody.value as Matrix3).copy(spriteToBody);
    (u.sunInSprite.value as Vector3).copy(sunInSprite);
    u.brightness.value = brightness;
    u.earthshine.value = earthshine;
  }

  dispose(): void {
    this.disposed = true;
    this.planets.geometry.dispose();
    this.planets.material.dispose();
    this.sun.geometry.dispose();
    this.sun.material.dispose();
    this.moon.material.dispose();
    if (this.moonTexture) {
      this.moonTexture.dispose();
      const image: unknown = this.moonTexture.image;
      if (typeof ImageBitmap !== "undefined" && image instanceof ImageBitmap) image.close();
    }
  }
}
