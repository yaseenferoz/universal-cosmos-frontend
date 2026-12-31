import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Points, ShaderMaterial, Vector3,
} from "three";
import type { StarCatalog } from "../../data/stars/starCatalog";
import { StarStreaks } from "./StarStreaks";
import { blackbodyLinearRgbFast, bvToTemperature, luminositySolar, radiusSolar, stellarEstimate } from "./stellarPhysics";

/** Parsecs per solar radius. */
export const PC_PER_SOLAR_RADIUS = 695_700 / 3.085677581491367e13;

/**
 * Display brightness of a star relative to the faintest drawn star: 1 at
 * `magnitudeLimit`, ×2.512 per magnitude brighter. Mirrors the vertex shader.
 */
export function starVisibility(apparentMag: number, magnitudeLimit: number): number {
  return 10 ** (0.4 * (magnitudeLimit - apparentMag)) * 0.05;
}

/**
 * The stars' point material: attributes `absMag`, `starColor` (linear RGB) and `radiusPc`;
 * brightness and glare follow the true distance to each star. Shared with cluster stars.
 *
 * With `dust`, light is also dimmed and reddened by an exponential dust layer between the camera
 * and each star (uniforms dustCentre, dustNormal and cameraLocal in the points' own frame,
 * dustPerPc in mag/pc at the mid-plane, dustHeight in pc): the column through the layer along the
 * straight line, as slabExtinction (procedural/galaxyDensity.ts). Catalogued stars do not need it:
 * their magnitudes are as measured from the Sun.
 */
export function createStarMaterial(options: { dust?: boolean } = {}): ShaderMaterial {
  return new ShaderMaterial({
    defines: options.dust ? { DUST: "" } : {},
    uniforms: {
      magnitudeLimit: { value: 6.5 },
      /** Daylight/atmosphere dimming from a planet's surface (1 = space). */
      skyVisibility: { value: 1 },
      pixelRatio: { value: 1 },
      focalPx: { value: 1000 },
      /** Largest glare (1.5: a 42 px halo); lower where the image is bent by a black hole afterwards. */
      glowLimit: { value: 1.5 },
      ...(options.dust ? {
        dustCentre: { value: new Vector3() }, dustNormal: { value: new Vector3(0, 1, 0) }, cameraLocal: { value: new Vector3() },
        dustPerPc: { value: 0 }, dustHeight: { value: 100 },
      } : {}),
    },
    vertexShader: `
      attribute float absMag;
      attribute vec3 starColor;
      attribute float radiusPc;
      uniform float magnitudeLimit, skyVisibility, pixelRatio, focalPx, glowLimit;
      #ifdef DUST
      uniform vec3 dustCentre, dustNormal, cameraLocal;
      uniform float dustPerPc, dustHeight;
      #endif
      varying vec3 vColor;
      varying float vSize, vGlow, vCore;
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        float d = max(length(view.xyz), 1e-12);
        float m = absMag + 5.0 * log2(d) * 0.30103 - 5.0;
        vec3 color = starColor;
        #ifdef DUST
        float zc = dot(cameraLocal - dustCentre, dustNormal), zs = dot(position - dustCentre, dustNormal);
        float ec = exp(-abs(zc) / dustHeight), es = exp(-abs(zs) / dustHeight);
        float dz = abs(zs - zc);
        float column = zc * zs >= 0.0 ? abs(ec - es) : 2.0 - ec - es;
        float extinction = dz < 1e-3 * dustHeight ? dustPerPc * d * 0.5 * (ec + es) : dustPerPc * d * dustHeight * column / dz;
        m += extinction;
        // Blue light is dimmed more than red (relative to V: about −0.2, 0, +0.3 of A_V).
        color *= exp2(-1.3287712 * extinction * vec3(-0.2, 0.0, 0.3));
        #endif
        float v = exp2(1.3287712 * (magnitudeLimit - m)) * 0.05 * skyVisibility;
        // Skip stars too faint to show at this limit: most of the catalogue at any moment.
        if (v < 0.02 || view.z > 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
        // A resolved stellar disk is drawn by the star-body mesh; the point keeps only glare.
        float diskPx = radiusPc / d * focalPx;
        vCore = 1.0 - smoothstep(0.8, 2.5, diskPx);
        vGlow = clamp(log(max(v, 1.0)) * 0.25, 0.0, glowLimit);
        vSize = min(64.0, 3.0 + 26.0 * vGlow) * pixelRatio;
        vColor = color * min(v, 3.0);
        gl_PointSize = vSize;
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      varying vec3 vColor;
      varying float vSize, vGlow, vCore;
      void main() {
        float rPx = length(gl_PointCoord - 0.5) * vSize;
        // Crisp ~1.5 px core plus an eye/camera glare halo for bright stars.
        float core = exp(-rPx * rPx / 1.1) * vCore;
        // The halo fades to zero before the sprite's edge, so very bright stars show no square.
        float halo = vGlow * 0.35 * exp(-rPx / max(1.0, vSize * 0.16)) * (1.0 - smoothstep(0.6, 1.0, rPx / (0.5 * vSize)));
        float a = core + halo;
        if (a < 0.002) discard;
        gl_FragColor = vec4(vColor * a, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    blending: AdditiveBlending,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
}

/**
 * Every catalogued star as one draw call. Brightness, glare size and colour follow each
 * star's absolute magnitude and the camera's true distance to it, so moving through space
 * changes the sky. Positions are re-expressed relative to a floating origin (parsecs) so
 * float32 vertex precision holds near the focused star.
 */
export class StarCloud {
  readonly points: Points<BufferGeometry, ShaderMaterial>;
  readonly origin = new Vector3();
  /** Estimated radius per star, parsecs (for disk/glare handover and close-approach limits). */
  readonly radiusPc: Float32Array;
  /** Estimated effective temperature per star, kelvin. */
  readonly temperatureK: Float32Array;
  /** Motion trails of the same stars during fast travel (add `streaks.lines` to the scene). */
  readonly streaks: StarStreaks;
  /**
   * Absolute magnitude as drawn: the catalogue's, except for procedural stars in reserved slots,
   * which add the dust between the camera and the star (setDrawnMagnitude).
   */
  readonly drawnMag: Float32Array;
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;

  constructor(private readonly catalog: StarCatalog) {
    const count = catalog.count;
    this.positions = new Float32Array(count * 3);
    this.radiusPc = new Float32Array(count);
    this.temperatureK = new Float32Array(count);
    this.colors = new Float32Array(count * 3);
    this.drawnMag = catalog.absMag.slice();
    for (let i = 0; i < count; i++) this.estimate(i);
    // The Sun's catalogue values are exact.
    this.radiusPc[0] = PC_PER_SOLAR_RADIUS;
    this.temperatureK[0] = 5772;
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(this.positions, 3));
    geometry.setAttribute("absMag", new BufferAttribute(this.drawnMag, 1));
    geometry.setAttribute("starColor", new BufferAttribute(this.colors, 3));
    geometry.setAttribute("radiusPc", new BufferAttribute(this.radiusPc, 1));
    this.streaks = new StarStreaks(this.positions, this.drawnMag, this.colors);
    this.rebase(new Vector3());
    const material = createStarMaterial();
    this.points = new Points(geometry, material);
    this.points.frustumCulled = false;
    this.points.renderOrder = -1000;
  }

  /** Temperature, radius and colour of one star from the catalogue's values. */
  private estimate(i: number): void {
    const catalog = this.catalog;
    // Measured host-star values (exoplanet archive) win over estimates from B−V and magnitude.
    const measuredT = catalog.temperatureK[i], measuredR = catalog.radiusSolar[i];
    const temperature = Number.isFinite(measuredT) ? measuredT
      : Number.isFinite(bvToTemperature(catalog.colorIndex[i])) ? bvToTemperature(catalog.colorIndex[i]) : 5800;
    const radius = Number.isFinite(measuredR) ? measuredR
      : Number.isFinite(measuredT) ? radiusSolar(luminositySolar(catalog.absMag[i], measuredT), measuredT)
        : stellarEstimate(catalog.absMag[i], catalog.colorIndex[i]).radiusSolar;
    this.temperatureK[i] = temperature;
    this.radiusPc[i] = Math.min(2000, radius) * PC_PER_SOLAR_RADIUS;
    blackbodyLinearRgbFast(temperature, this.colors, i * 3);
  }

  /** A star's catalogue values changed (a reserved slot took a procedural star): redraw it. */
  refreshStar(index: number): void {
    this.estimate(index);
    this.drawnMag[index] = this.catalog.absMag[index];
    this.rebase(this.origin);
    this.changed(index, 1);
  }

  /** Draw a star at another absolute magnitude, its colour scaled per channel (dust: dimmed and reddened). */
  setDrawnMagnitude(index: number, absMag: number, colorScale: readonly [number, number, number]): void {
    this.drawnMag[index] = absMag;
    blackbodyLinearRgbFast(this.temperatureK[index], this.colors, index * 3);
    for (let c = 0; c < 3; c++) this.colors[index * 3 + c] *= colorScale[c];
    this.changed(index, 1);
  }

  private changed(start: number, count: number): void {
    const geometry = this.points.geometry;
    for (const [name, size] of [["absMag", 1], ["starColor", 3], ["radiusPc", 1]] as const) {
      const attribute = geometry.getAttribute(name) as BufferAttribute;
      attribute.addUpdateRange(start * size, count * size);
      attribute.needsUpdate = true;
    }
    this.streaks.starsChanged(start, count);
  }

  /** Re-express all positions relative to a new origin (parsecs, catalogue frame). */
  rebase(origin: Vector3): void {
    this.origin.copy(origin);
    const source = this.catalog.positions;
    for (let i = 0; i < this.catalog.count; i++) {
      this.positions[i * 3] = source[i * 3] - origin.x;
      this.positions[i * 3 + 1] = source[i * 3 + 1] - origin.y;
      this.positions[i * 3 + 2] = source[i * 3 + 2] - origin.z;
    }
    const attribute = this.points?.geometry.getAttribute("position") as BufferAttribute | undefined;
    if (attribute) {
      attribute.clearUpdateRanges();
      attribute.needsUpdate = true;
    }
    this.streaks?.rebased();
  }

  /** A star's position relative to the current origin. */
  localPosition(index: number, target = new Vector3()): Vector3 {
    const source = this.catalog.positions;
    return target.set(source[index * 3] - this.origin.x, source[index * 3 + 1] - this.origin.y, source[index * 3 + 2] - this.origin.z);
  }

  setMagnitudeLimit(limit: number): void {
    this.points.material.uniforms.magnitudeLimit.value = limit;
  }

  /**
   * Distance from the Sun (pc) beyond which none of the catalogued stars (HYG and exoplanet
   * hosts, not the reserved slots) can be drawn at limits up to `maxLimit`: the shader skips stars
   * fainter than about the limit + 1.
   */
  catalogueReachPc(maxLimit: number): number {
    const p = this.catalog.positions;
    let reach = 0;
    for (let i = 0; i < this.catalog.proceduralStart; i++) {
      const fromSun = Math.hypot(p[i * 3] - p[0], p[i * 3 + 1] - p[1], p[i * 3 + 2] - p[2]);
      reach = Math.max(reach, fromSun + 10 ** ((maxLimit + 1 - this.drawnMag[i]) / 5 + 1));
    }
    return reach;
  }

  /** Dim the sky for daylight or an atmosphere (1 = space, 0 = no stars). */
  setSkyVisibility(visibility: number): void {
    this.points.material.uniforms.skyVisibility.value = Math.max(0, visibility);
  }

  setView(pixelRatio: number, focalPx: number): void {
    this.points.material.uniforms.pixelRatio.value = pixelRatio;
    this.points.material.uniforms.focalPx.value = focalPx;
  }

  dispose(): void {
    this.points.geometry.dispose();
    this.points.material.dispose();
    this.streaks.dispose();
  }
}
