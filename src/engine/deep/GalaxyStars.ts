import { AdditiveBlending, BufferAttribute, BufferGeometry, MathUtils, Matrix4, Points, ShaderMaterial, type Vector3 } from "three";
import type { Quality } from "../../types/celestial";
import { DEEP_SKY_GAIN } from "./deepPhotometry";
import { galaxyStarBuffers, sampleGalaxyStars, type GalaxyStarBuffers, type GalaxyStarModel } from "./galaxyStarSample";

/** Illustrative stars drawn for the galaxy that fills the view, per quality preset. */
export const RESOLVED_STAR_COUNT: Record<Quality, number> = { low: 30_000, medium: 80_000, high: 160_000, auto: 80_000 };
const MOBILE_STAR_COUNT = 30_000;
/** Stars sampled per frame while a galaxy resolves (about 2–4 ms), so there is no hitch. */
const BUILD_PER_FRAME = 16_000;
/**
 * Share of the galaxy's measured light carried by its drawn stars once fully resolved; the glow
 * (volume) gives up the same share, so the galaxy's total brightness is unchanged.
 */
export const RESOLVED_LIGHT_SHARE = 0.5;
/** Apparent radius (CSS px) over which a galaxy breaks up into stars: past its map's resolution. */
export const RESOLVE_FROM_PX = 260;
export const RESOLVE_FULL_PX = 800;

export interface ResolvedGalaxy {
  key: number;
  /** Centre relative to the floating origin (pc), radius (pc) and disk basis (axis, normal, third). */
  center: Vector3;
  radiusPc: number;
  basis: Matrix4;
  model: GalaxyStarModel;
  /** The galaxy's absolute visual magnitude (its measured total light). */
  absMag: number;
  /** 0–1: how far the galaxy has resolved into stars. */
  fade: number;
}

/** How far a galaxy of this apparent radius has resolved into stars (0–1). */
export function resolveFade(apparentRadiusPx: number): number {
  return MathUtils.smoothstep(apparentRadiusPx, RESOLVE_FROM_PX, RESOLVE_FULL_PX);
}

/**
 * The bright stars of the galaxy the camera is closest to, sampled from its model
 * (galaxyStarSample.ts) and drawn with the star map's photometry: illustrative, not observed.
 */
export class GalaxyStars {
  readonly points: Points<BufferGeometry, ShaderMaterial>;
  private buffers: GalaxyStarBuffers;
  private capacity: number;
  private key = -1;
  private built = 0;
  /** Σ 10^(−0.4 M) over the stars built so far (M = their sampled magnitudes). */
  private builtLight = 0;
  private readonly matrix = new Matrix4();

  constructor(quality: Quality, private readonly mobile: boolean) {
    this.capacity = this.countFor(quality);
    this.buffers = galaxyStarBuffers(this.capacity);
    const material = new ShaderMaterial({
      uniforms: {
        magnitudeLimit: { value: 6.5 }, magnitudeOffset: { value: 0 }, fade: { value: 0 }, focalPx: { value: 1000 }, pixelRatio: { value: 1 },
        radiusPc: { value: 1 }, maxSizePx: { value: 64 },
        // displayLuminosity(M, limit) = DEEP_SKY_GAIN × 5 × 10^(0.4 (limit − M)), as for every star.
        gainTimes5: { value: DEEP_SKY_GAIN * 5 },
      },
      vertexShader: /* glsl */ `
        attribute float absMag, glow;
        attribute vec3 starColor;
        uniform float magnitudeLimit, magnitudeOffset, fade, focalPx, pixelRatio, radiusPc, maxSizePx, gainTimes5;
        varying vec3 vColor;
        varying float vSize, vGlowPx;
        void main() {
          vec4 view = modelViewMatrix * vec4(position, 1.0);
          float d = max(length(view.xyz), 1e-3);
          float flux = gainTimes5 * exp2(1.3287712 * (magnitudeLimit - absMag - magnitudeOffset)) / (d * d) * fade;
          float glowPx = glow * radiusPc / d * focalPx;
          if (view.z > 0.0 || flux < 0.004) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
          vGlowPx = glowPx;
          if (glow > 0.0) {
            // An HII region: its light spread over its apparent size.
            vSize = clamp(glowPx * 2.5, 3.0, maxSizePx);
            vColor = starColor * min(flux, 6.0) / max(1.0, glowPx * glowPx * 0.6);
          } else {
            // Bright stars grow a little and saturate gently, so their range of brightness reads.
            vSize = clamp(2.2 + 1.1 * log2(1.0 + flux), 2.2, 9.0);
            vColor = starColor * 2.6 * (1.0 - exp(-0.7 * flux));
          }
          gl_PointSize = vSize * pixelRatio;
          gl_Position = projectionMatrix * view;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vSize, vGlowPx;
        void main() {
          vec2 off = (gl_PointCoord - 0.5) * vSize;
          float r2 = dot(off, off);
          float shape = vGlowPx > 0.0 ? exp(-r2 / max(vGlowPx * vGlowPx * 0.9, 1.1)) : exp(-r2 / 0.8);
          vec3 color = vColor * shape;
          if (max(color.r, max(color.g, color.b)) < 0.0015) discard;
          gl_FragColor = vec4(color, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      blending: AdditiveBlending, transparent: true, depthTest: false, depthWrite: false,
    });
    this.points = new Points(this.geometry(), material);
    this.points.frustumCulled = false;
    this.points.matrixAutoUpdate = false;
    this.points.renderOrder = -940;
    this.points.visible = false;
  }

  setQuality(quality: Quality): void {
    const capacity = this.countFor(quality);
    if (capacity === this.capacity) return;
    this.capacity = capacity;
    this.buffers = galaxyStarBuffers(capacity);
    this.points.geometry.dispose();
    this.points.geometry = this.geometry();
    this.key = -1;
  }

  /** Per frame: the galaxy to resolve (or null), and the star map's magnitude limit with exposure. */
  update(target: ResolvedGalaxy | null, magnitudeLimit: number, focalPx: number, pixelRatio: number, maxSizePx: number): void {
    if (!target || target.fade <= 0.001) {
      this.points.visible = false;
      return;
    }
    if (target.key !== this.key) {
      this.key = target.key;
      this.built = 0;
      this.builtLight = 0;
    }
    if (this.built < this.capacity) this.build(target.model);
    this.matrix.makeScale(target.radiusPc, target.radiusPc, target.radiusPc).premultiply(target.basis).setPosition(target.center);
    this.points.matrix.copy(this.matrix);
    this.points.matrixWorldNeedsUpdate = true;
    const u = this.points.material.uniforms;
    u.magnitudeLimit.value = magnitudeLimit;
    // Each drawn point stands for a share of the galaxy's light: all of them together carry
    // RESOLVED_LIGHT_SHARE of it (the mean over the stars built so far stands for the rest).
    const drawnLight = (this.builtLight / Math.max(this.built, 1)) * this.capacity;
    u.magnitudeOffset.value = -2.5 * Math.log10((RESOLVED_LIGHT_SHARE * 10 ** (-0.4 * target.absMag)) / Math.max(drawnLight, 1e-30));
    u.fade.value = target.fade;
    u.focalPx.value = focalPx;
    u.pixelRatio.value = pixelRatio;
    u.radiusPc.value = target.radiusPc;
    u.maxSizePx.value = maxSizePx;
    this.points.visible = this.built > 0;
  }

  dispose(): void {
    this.points.geometry.dispose();
    this.points.material.dispose();
  }

  private countFor(quality: Quality): number {
    return this.mobile ? Math.min(MOBILE_STAR_COUNT, RESOLVED_STAR_COUNT[quality]) : RESOLVED_STAR_COUNT[quality];
  }

  private geometry(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(this.buffers.positions, 3));
    geometry.setAttribute("absMag", new BufferAttribute(this.buffers.absMag, 1));
    geometry.setAttribute("starColor", new BufferAttribute(this.buffers.colors, 3));
    geometry.setAttribute("glow", new BufferAttribute(this.buffers.glow, 1));
    geometry.setDrawRange(0, 0);
    return geometry;
  }

  /** Sample the next slice of stars and upload only that range. */
  private build(model: GalaxyStarModel): void {
    const start = this.built, end = Math.min(this.capacity, start + BUILD_PER_FRAME);
    sampleGalaxyStars(model, this.key + 1, this.buffers, start, end);
    for (let i = start; i < end; i++) this.builtLight += 10 ** (-0.4 * this.buffers.absMag[i]);
    const geometry = this.points.geometry;
    for (const [name, size] of [["position", 3], ["absMag", 1], ["starColor", 3], ["glow", 1]] as const) {
      const attribute = geometry.getAttribute(name) as BufferAttribute;
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(start * size, (end - start) * size);
      attribute.needsUpdate = true;
    }
    this.built = end;
    geometry.setDrawRange(0, end);
  }
}
