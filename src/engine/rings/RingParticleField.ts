import {
  CircleGeometry,
  CustomBlending,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  Vector2,
  Vector3,
  type BufferGeometry,
} from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import type { Quality } from "../../types/celestial";
import {
  generateCell,
  LAYER_SIGMA_M,
  sizeBands,
  WAKE_PEAK,
  type RingParticle,
  type RingRegion,
  type SizeBand,
} from "./ringScience";
import { particleFragmentShader, particleVertexShader, sheetFragmentShader, sheetVertexShader } from "./ringShaders";

/** Cells per side of each size band's window around the camera (odd, so it is centred). */
const GRID = 9;
const HALF = (GRID - 1) / 2;
/** Particles drawn at most, by preset (phones use the low budget). */
const CAPACITY: Record<Quality, number> = { low: 20_000, medium: 50_000, high: 90_000, auto: 50_000 };
/** Smallest drawn size (pixels across) by preset; raised when the budget needs it. */
const MIN_PIXELS: Record<Quality, number> = { low: 7, medium: 5, high: 3.5, auto: 5 };
/**
 * Levels of detail by size on screen (pixels across): icosphere subdivisions keeping triangles at
 * ten or more square pixels, so the many small particles do not waste the rasteriser on slivers.
 * Particles from NEAR_PIXELS up are copied to their own, small instance list.
 */
const FAR_LODS = [{ detail: 0, pixels: [0, 25] }, { detail: 1, pixels: [25, 70] }] as const;
const NEAR_LODS = [{ detail: 3, pixels: [70, 200] }, { detail: 5, pixels: [200, 1e9] }] as const;
const NEAR_PIXELS = 70;
/** The near list starts this far below NEAR_PIXELS, so particles approached between scans are in it. */
const NEAR_MARGIN = 0.8;
const NEAR_CAPACITY = 6000;
/** The main view draws the ring sheet beyond this distance (m); the local sheet covers the rest. */
export const MAIN_VIEW_NEAR_M = 20_000;
const SHEET_RADIUS_M = 30_000;
/** Wake gap density and profile mean (ringScience.ts), for the shaders. */
const WAKE_GAP = 0.15;
const WAKE_PROFILE_MEAN = 0.2 * Math.sqrt(Math.PI) * 0.999593 * 0.675;

/** Particles smaller than this (m) are never drawn; they stay in the sheet. */
const SMALLEST_DRAWN_M = 0.01;
/** A particle's surface lies within this many radii of its centre (lumps on the longest axis). */
const EXTENT_RADII = 2.5;
/** Bounds of the near clipping plane (m), which follows the clearance to the nearest particle. */
const NEAR_PLANE_MIN_M = 0.05;
const NEAR_PLANE_MAX_M = 20;

/** Unit sphere with shared vertices (Three's icosahedra repeat them per face). */
function sphere(detail: number): BufferGeometry {
  const geometry = new IcosahedronGeometry(1, detail);
  geometry.deleteAttribute("normal");
  geometry.deleteAttribute("uv");
  return mergeVertices(geometry);
}

interface BandWindow {
  band: SizeBand;
  /** Distance (m) within which this band's particles reach the smallest drawn size. */
  reach: number;
  cellSize: number;
  perCell: number;
  /** First instance of the band. */
  base: number;
  /** Cell held by each slot, packed; NaN when empty. */
  held: Float64Array;
}

export interface RingLighting {
  sunDirection: Vector3;
  sunIrradiance: number;
  saturnDirection: Vector3;
  saturnIrradiance: number;
}

function packCell(i: number, j: number): number {
  return (i + 1_048_576) * 2_097_152 + (j + 1_048_576);
}

/**
 * Saturn's ring particles around the camera of a ring visit, streamed by size: each size band
 * keeps a 9×9 window of cells reaching as far as its particles show at least a few pixels across,
 * and cells are generated deterministically (ringScience.ts) as the window moves. Particles too
 * small to draw are the sheet. Positions are metres in the visit's local frame.
 */
export class RingParticleField {
  readonly group = new Group();
  private readonly offsets: Float32Array;
  private readonly radii: Float32Array;
  private readonly spins: Float32Array;
  private readonly shapes: Float32Array;
  private readonly attributes: { offset: InstancedBufferAttribute; radius: InstancedBufferAttribute; spin: InstancedBufferAttribute; shape: InstancedBufferAttribute };
  private readonly nearAttributes: { offset: InstancedBufferAttribute; radius: InstancedBufferAttribute; spin: InstancedBufferAttribute; shape: InstancedBufferAttribute };
  private readonly farGeometries: InstancedBufferGeometry[];
  private readonly nearGeometries: InstancedBufferGeometry[];
  /** Uniforms shared by every particle mesh and, for lighting and wakes, the sheet. */
  private readonly uniforms: ReturnType<RingParticleField["sharedUniforms"]>;
  private readonly materials: ShaderMaterial[];
  private readonly sheetMaterial: ShaderMaterial;
  private readonly sheet: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly capacity: number;
  private region: RingRegion | null = null;
  private windows: BandWindow[] = [];
  private minPixels: number;
  private focalPx = 1000;
  private layoutFocal = 0;
  private wakeWavelength = 0;
  private zSign = 1;
  private drawn = 0;
  private nearCount = 0;
  private lastNearScan = -Infinity;
  /** Where the camera's near plane can go (m) without cutting into a particle. */
  nearPlane = NEAR_PLANE_MIN_M;
  private readonly scratch: RingParticle[] = [];
  private readonly ranges: Array<[number, number]> = [];

  constructor(quality: Quality, private readonly mobile: boolean) {
    this.capacity = mobile ? Math.min(CAPACITY.low, 15_000) : CAPACITY[quality];
    this.minPixels = mobile ? MIN_PIXELS.low : MIN_PIXELS[quality];
    const capacity = this.capacity;
    this.offsets = new Float32Array(capacity * 3);
    this.radii = new Float32Array(capacity);
    this.spins = new Float32Array(capacity * 4);
    this.shapes = new Float32Array(capacity * 4);
    this.attributes = {
      offset: new InstancedBufferAttribute(this.offsets, 3),
      radius: new InstancedBufferAttribute(this.radii, 1),
      spin: new InstancedBufferAttribute(this.spins, 4),
      shape: new InstancedBufferAttribute(this.shapes, 4),
    };
    this.nearAttributes = {
      offset: new InstancedBufferAttribute(new Float32Array(NEAR_CAPACITY * 3), 3),
      radius: new InstancedBufferAttribute(new Float32Array(NEAR_CAPACITY), 1),
      spin: new InstancedBufferAttribute(new Float32Array(NEAR_CAPACITY * 4), 4),
      shape: new InstancedBufferAttribute(new Float32Array(NEAR_CAPACITY * 4), 4),
    };
    for (const attribute of [...Object.values(this.attributes), ...Object.values(this.nearAttributes)]) attribute.setUsage(DynamicDrawUsage);
    this.uniforms = this.sharedUniforms();
    this.farGeometries = FAR_LODS.map((lod) => this.instanced(sphere(lod.detail), this.attributes));
    this.nearGeometries = NEAR_LODS.map((lod) => this.instanced(sphere(lod.detail), this.nearAttributes));
    const lods = [...FAR_LODS.map((lod, i) => ({ lod, geometry: this.farGeometries[i], detail: 0 })),
      ...NEAR_LODS.map((lod, i) => ({ lod, geometry: this.nearGeometries[i], detail: 1 }))];
    // One program: the meshes differ only in uniforms.
    this.materials = lods.map(({ lod, detail }) => new ShaderMaterial({
      uniforms: { ...this.uniforms, lodPixels: { value: new Vector2(...lod.pixels) }, surfaceDetail: { value: detail } },
      vertexShader: particleVertexShader,
      fragmentShader: particleFragmentShader,
    }));
    this.sheetMaterial = new ShaderMaterial({
      uniforms: { ...this.sharedUniforms(), mainNear: { value: MAIN_VIEW_NEAR_M }, sizeIndex: { value: 0 }, minRadius: { value: 0.01 }, maxRadius: { value: 10 }, smallestDrawn: { value: SMALLEST_DRAWN_M } },
      vertexShader: sheetVertexShader,
      fragmentShader: sheetFragmentShader,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
      premultipliedAlpha: true,
    });
    // Share the lighting uniforms by reference.
    for (const key of Object.keys(this.sheetMaterial.uniforms)) {
      if (key in this.uniforms) this.sheetMaterial.uniforms[key] = this.uniforms[key as keyof RingParticleField["uniforms"]];
    }
    const sheetGeometry = new CircleGeometry(SHEET_RADIUS_M, 96).rotateX(-Math.PI / 2);
    this.sheet = new Mesh(sheetGeometry, this.sheetMaterial);
    this.sheet.renderOrder = 1;
    // Near (large on screen) particles first, so they hide what is behind them from the depth test.
    const meshes = lods.map(({ geometry }, i) => {
      const mesh = new Mesh(geometry, this.materials[i]);
      mesh.renderOrder = -i;
      return mesh;
    });
    for (const mesh of [...meshes, this.sheet]) {
      mesh.frustumCulled = false;
      this.group.add(mesh);
    }
    this.setInstanceCount(this.farGeometries, 0);
    this.setInstanceCount(this.nearGeometries, 0);
  }

  /** Particles currently drawn (instances in use), and the smallest radius drawn (m). */
  get stats(): { particles: number; smallestRadiusM: number } {
    const last = this.windows[this.windows.length - 1];
    return { particles: this.drawn, smallestRadiusM: last?.band.minRadiusM ?? 0 };
  }

  /** Start over in a region; the wake spacing (m, 0 for none) and which way z points along the orbit. */
  setRegion(region: RingRegion, wakeWavelength: number, zSign: number): void {
    this.region = region;
    this.wakeWavelength = wakeWavelength;
    this.zSign = zSign;
    const uniforms = this.uniforms;
    uniforms.opticalDepth.value = region.opticalDepth;
    uniforms.albedo.value.set(...region.albedo);
    uniforms.wakeWavelength.value = wakeWavelength;
    uniforms.zSign.value = zSign;
    const sheet = this.sheetMaterial.uniforms;
    sheet.sizeIndex.value = 3 - region.q;
    sheet.minRadius.value = region.minRadiusM;
    sheet.maxRadius.value = region.maxRadiusM;
    this.layoutFocal = 0;
  }

  setQuality(quality: Quality): void {
    // The instance buffers are sized once; a new preset changes the smallest drawn size.
    this.minPixels = this.mobile ? MIN_PIXELS.low : MIN_PIXELS[quality];
    this.layoutFocal = 0;
  }

  setLighting(lighting: RingLighting): void {
    const uniforms = this.uniforms;
    uniforms.sunDirection.value.copy(lighting.sunDirection);
    uniforms.sunIrradiance.value = lighting.sunIrradiance;
    uniforms.saturnDirection.value.copy(lighting.saturnDirection);
    uniforms.saturnIrradiance.value = lighting.saturnIrradiance;
  }

  /**
   * Keep the windows around the camera (local metres); `focalPx` is the projection's focal length
   * in pixels. Generates cells until the time budget (ms) runs out.
   */
  update(camera: Vector3, focalPx: number, budgetMs: number): void {
    if (!this.region) return;
    this.focalPx = focalPx;
    this.uniforms.focalPx.value = focalPx;
    if (!this.layoutFocal || Math.abs(focalPx / this.layoutFocal - 1) > 0.25) this.layout(focalPx);
    const start = performance.now();
    // Bands are stored largest first, so the active ones are a prefix: those whose reach
    // extends to the particle layer.
    const layerDistance = Math.max(0, Math.abs(camera.y) - 3 * LAYER_SIGMA_M);
    let active = 0;
    while (active < this.windows.length && this.windows[active].reach > layerDistance) active++;
    this.ranges.length = 0;
    let busy = false;
    for (let w = 0; w < this.windows.length; w++) {
      const window = this.windows[w];
      if (w >= active) {
        // Out of reach: forget its cells (they are hidden by the instance count).
        window.held.fill(Number.NaN);
        continue;
      }
      const ci = Math.floor(camera.x / window.cellSize), cj = Math.floor(camera.z / window.cellSize);
      for (let ring = 0; ring <= HALF && !busy; ring++) {
        for (let di = -ring; di <= ring && !busy; di++) {
          for (let dj = -ring; dj <= ring; dj++) {
            if (Math.max(Math.abs(di), Math.abs(dj)) !== ring) continue;
            const i = ci + di, j = cj + dj;
            const slot = (((i % GRID) + GRID) % GRID) * GRID + (((j % GRID) + GRID) % GRID);
            const key = packCell(i, j);
            if (window.held[slot] === key) continue;
            this.fill(window, slot, i, j);
            window.held[slot] = key;
            if (performance.now() - start > budgetMs) { busy = true; break; }
          }
        }
      }
    }
    const end = active > 0 ? this.windows[active - 1].base + GRID * GRID * this.windows[active - 1].perCell : 0;
    this.setInstanceCount(this.farGeometries, end);
    this.drawn = end;
    this.flush();
    const now = performance.now();
    if (now - this.lastNearScan > 100) {
      this.lastNearScan = now;
      this.collectNear(camera, end);
    }
    this.fitNearPlane(camera, active > 0);
  }

  dispose(): void {
    for (const geometry of [...this.farGeometries, ...this.nearGeometries]) geometry.dispose();
    this.sheet.geometry.dispose();
    for (const material of this.materials) material.dispose();
    this.sheetMaterial.dispose();
    this.group.clear();
  }

  private instanced(source: BufferGeometry, attributes: RingParticleField["attributes"]): InstancedBufferGeometry {
    const geometry = new InstancedBufferGeometry();
    geometry.index = source.index;
    geometry.setAttribute("position", source.getAttribute("position"));
    geometry.setAttribute("instanceOffset", attributes.offset);
    geometry.setAttribute("instanceRadius", attributes.radius);
    geometry.setAttribute("instanceSpin", attributes.spin);
    geometry.setAttribute("instanceShape", attributes.shape);
    return geometry;
  }

  private sharedUniforms() {
    return {
      sunDirection: { value: new Vector3(0, 1, 0) },
      sunIrradiance: { value: 0 },
      saturnDirection: { value: new Vector3(-1, 0, 0) },
      saturnIrradiance: { value: 0 },
      opticalDepth: { value: 0.5 },
      layerSigma: { value: LAYER_SIGMA_M },
      albedo: { value: new Vector3(0.6, 0.55, 0.47) },
      wakeWavelength: { value: 0 },
      wakeGap: { value: WAKE_GAP },
      wakeProfileMean: { value: WAKE_PROFILE_MEAN },
      zSign: { value: 1 },
      focalPx: { value: 1000 },
      minPixels: { value: 5 },
    };
  }

  private setInstanceCount(geometries: InstancedBufferGeometry[], count: number): void {
    for (const geometry of geometries) geometry.instanceCount = count;
  }

  /** Size bands and their windows for this focal length, within the instance budget. */
  private layout(focalPx: number): void {
    const region = this.region;
    if (!region) return;
    this.layoutFocal = focalPx;
    let minPixels = this.minPixels;
    let windows: BandWindow[] = [];
    for (let attempt = 0; attempt < 40; attempt++) {
      const bands = sizeBands(region, SMALLEST_DRAWN_M).reverse();
      windows = [];
      let base = 0;
      for (const band of bands) {
        const reach = (2 * band.maxRadiusM * focalPx) / minPixels;
        const cellSize = (2 * reach) / (GRID - 1);
        const mean = band.perArea * cellSize * cellSize;
        // A cell narrower than a few wake spacings can lie wholly in a dense wake.
        const peak = this.wakeWavelength > 0 ? Math.min(WAKE_PEAK, 1 + (2.7 * this.wakeWavelength) / cellSize) : 1;
        const expected = mean * peak;
        const perCell = Math.max(1, Math.ceil(expected + 4 * Math.sqrt(expected) + 2));
        windows.push({ band, reach, cellSize, perCell, base, held: new Float64Array(GRID * GRID).fill(Number.NaN) });
        base += GRID * GRID * perCell;
      }
      if (base <= this.capacity) break;
      minPixels *= 1.12;
    }
    this.windows = windows;
    this.uniforms.minPixels.value = minPixels;
    this.radii.fill(0);
    this.attributes.radius.clearUpdateRanges();
    this.attributes.radius.needsUpdate = true;
  }

  private fill(window: BandWindow, slot: number, i: number, j: number): void {
    const region = this.region!;
    const particles = generateCell({
      region, band: window.band, i, j, sizeM: window.cellSize, zSign: this.zSign,
      wakeWavelength: this.wakeWavelength, maxCount: window.perCell,
    }, this.scratch);
    const first = window.base + slot * window.perCell;
    for (let k = 0; k < window.perCell; k++) {
      const index = first + k;
      const particle = particles[k];
      if (!particle) {
        this.radii[index] = 0;
        continue;
      }
      this.offsets.set([particle.x, particle.y, particle.z], index * 3);
      this.radii[index] = particle.radius;
      this.spins.set(particle.spin, index * 4);
      this.shapes.set(particle.shape, index * 4);
    }
    this.ranges.push([first, window.perCell]);
  }

  private flush(): void {
    if (!this.ranges.length) return;
    const { offset, radius, spin, shape } = this.attributes;
    // Many scattered cells (a fresh window): one upload of their span costs less than many.
    if (this.ranges.length > 24) {
      const first = Math.min(...this.ranges.map(([start]) => start));
      const last = Math.max(...this.ranges.map(([start, count]) => start + count));
      this.ranges.length = 0;
      this.ranges.push([first, last - first]);
    }
    for (const [first, count] of this.ranges) {
      offset.addUpdateRange(first * 3, count * 3);
      radius.addUpdateRange(first, count);
      spin.addUpdateRange(first * 4, count * 4);
      shape.addUpdateRange(first * 4, count * 4);
    }
    offset.needsUpdate = radius.needsUpdate = spin.needsUpdate = shape.needsUpdate = true;
    this.ranges.length = 0;
  }

  /**
   * Half the clearance to the nearest particle surface, every frame: the near list holds every
   * particle large or close enough to come near, and the rest of the layer lies within three
   * standard deviations of the mid-plane. A distant near plane keeps the depth buffer precise.
   */
  private fitNearPlane(camera: Vector3, layerDrawn: boolean): void {
    let clearance = layerDrawn ? Math.abs(camera.y) - 3 * LAYER_SIGMA_M : NEAR_PLANE_MAX_M * 2;
    const offsets = this.nearAttributes.offset.array as Float32Array, radii = this.nearAttributes.radius.array as Float32Array;
    for (let n = 0; n < this.nearCount; n++) {
      const dx = offsets[n * 3] - camera.x, dy = offsets[n * 3 + 1] - camera.y, dz = offsets[n * 3 + 2] - camera.z;
      clearance = Math.min(clearance, Math.sqrt(dx * dx + dy * dy + dz * dz) - EXTENT_RADII * radii[n]);
    }
    this.nearPlane = Math.min(Math.max(clearance * 0.5, NEAR_PLANE_MIN_M), NEAR_PLANE_MAX_M);
  }

  /** Copy the particles close enough for the detailed shape into the near buffers. */
  private collectNear(camera: Vector3, count: number): void {
    const near = this.nearAttributes;
    const offsets = near.offset.array as Float32Array, radii = near.radius.array as Float32Array;
    const spins = near.spin.array as Float32Array, shapes = near.shape.array as Float32Array;
    // A margin, so particles approached between scans are already there.
    const factor = (2 * this.focalPx) / (NEAR_PIXELS * NEAR_MARGIN);
    let n = 0;
    for (let index = 0; index < count && n < NEAR_CAPACITY; index++) {
      const radius = this.radii[index];
      if (radius <= 0) continue;
      const reach = radius * factor;
      const dx = this.offsets[index * 3] - camera.x;
      if (Math.abs(dx) > reach) continue;
      const dz = this.offsets[index * 3 + 2] - camera.z;
      if (Math.abs(dz) > reach) continue;
      const dy = this.offsets[index * 3 + 1] - camera.y;
      if (dx * dx + dy * dy + dz * dz > reach * reach) continue;
      offsets[n * 3] = this.offsets[index * 3];
      offsets[n * 3 + 1] = this.offsets[index * 3 + 1];
      offsets[n * 3 + 2] = this.offsets[index * 3 + 2];
      radii[n] = radius;
      for (let c = 0; c < 4; c++) {
        spins[n * 4 + c] = this.spins[index * 4 + c];
        shapes[n * 4 + c] = this.shapes[index * 4 + c];
      }
      n++;
    }
    this.setInstanceCount(this.nearGeometries, n);
    this.nearCount = n;
    for (const attribute of Object.values(near)) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, n * attribute.itemSize);
      attribute.needsUpdate = true;
    }
  }
}
