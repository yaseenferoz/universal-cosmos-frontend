import {
  AdditiveBlending, BufferAttribute, BufferGeometry, DataTexture, FloatType, NearestFilter, Points, RGBAFormat, RGBAIntegerFormat,
  ShaderMaterial, ShortType, UnsignedByteType, Vector3,
} from "three";
import { COVER_UNIT_MPC, WEB_MAG_STEP, WEB_MAG_ZERO, webColourIndex, type WebGalaxies, type WebModel } from "../../data/deep/cosmicWeb";
import { blackbodyLinearRgbFast, bvToTemperature } from "../stars/stellarPhysics";
import { growthTable, stretchTable } from "./cosmology";
import { distanceToCube, orientVector, type WebCube, type WebTile } from "./cosmicWebPlan";
import { DEEP_SKY_GAIN } from "./deepPhotometry";

/**
 * The cosmic web's point layers (survey cells and model tiles) and their shaders. Each layer is
 * one plain point draw: its vertices come in runs ("chunks") that read from a small float table
 * which slots of which cube they draw, so the planner can choose any prefix of every cube without
 * touching the galaxy data. On ANGLE's Direct3D back end (and integrated GPUs generally) every
 * submitted point costs about 10 ns even when it is skipped, so only planned points are submitted.
 */

/** Display flux from which a galaxy is drawn on its own (as for the catalogued galaxies). */
export const MIN_FLUX = 0.004;
/**
 * Fainter points still add their light: many galaxies too faint to see one by one make the glow
 * of the distant universe. Below this flux a point is dropped.
 */
export const GLOW_FLUX = 1e-4;
/** Largest Zel'dovich displacement (Mpc): tiles are grown by this when tested against distances. */
export const DISPLACEMENT_MARGIN_MPC = 64;
/**
 * Model tiles whose nearest point is closer than this to the camera (Mpc) are drawn sub-cell by
 * sub-cell, nearest galaxies first; farther tiles as one brightest-first prefix of the whole box.
 */
export const NEAR_TILE_MPC = 300;
/** Vertices per run: survey cells and model sub-cells hold hundreds of galaxies, model tiles hundreds of thousands. */
const CELL_CHUNK = 32;
const TILE_CHUNK = 256;
const TABLE_COLUMNS = 1024;
const GALAXY_TEXTURE_WIDTH = 2048;
const GROWTH_KNOTS = 33;
/** 1 + z by distance from the Sun, to this distance (Mpc; beyond the model's z = 1). */
export const STRETCH_MAX_MPC = 4_000;
const STRETCH_KNOTS = 33;
/** 1 + z at evenly spaced comoving distances to STRETCH_MAX_MPC (computed once). */
let stretch: number[] | null = null;
export function stretchKnots(): number[] {
  return (stretch ??= stretchTable(STRETCH_MAX_MPC, STRETCH_KNOTS));
}
const PALETTE_SIZE = 32;
const OBLIQUITY = (23.4392911 * Math.PI) / 180;
/** Luminosities are summed relative to this absolute magnitude (keeps the sums in float range). */
const SUM_REFERENCE_MAG = -22;

/** Colours for B − V = 0.2 … 1.2 (blackbody tints, as for the catalogued galaxies). */
function palette(): Vector3[] {
  const rgb = [0, 0, 0];
  return Array.from({ length: PALETTE_SIZE }, (_, i) => {
    blackbodyLinearRgbFast(bvToTemperature(webColourIndex(i)), rgb, 0);
    return new Vector3(rgb[0], rgb[1], rgb[2]);
  });
}

/**
 * Point photometry shared by the survey and model galaxies (GalaxyField's unresolved points:
 * peak = flux, a Gaussian of 1.1 px²). Like everything in these layers, a galaxy is as observed
 * from Earth: its flux is dimmed by (1 + z)², z its redshift seen from the Sun, so from the Sun
 * it has the apparent brightness its luminosity distance gives (no K-correction). Glow points
 * stand for many galaxies too faint to see one by one. Each is a sharp Gaussian (σ = 1 px) with
 * the same total light as a resolved point of its flux, and there are many of them (see
 * CosmicWebField's GLOW_PER_PIXEL), so the distant web reads as fine grain. Wide soft glow
 * points (σ = 2 px, fewer of them) looked out of focus once the whole web was in view.
 */
const PLACE = /* glsl */ `
  uniform float magnitudeLimit, exposureMag, gainTimes5, pixelRatio, fade, minFlux;
  uniform float stretch[${STRETCH_KNOTS}];
  uniform vec3 palette[${PALETTE_SIZE}];
  varying vec3 vTint;
  varying float vFlux, vSize, vSpread;
  void hide() { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; }
  float onePlusZ(float distanceMpc) {
    float x = clamp(distanceMpc / ${STRETCH_MAX_MPC.toFixed(1)}, 0.0, 1.0) * ${(STRETCH_KNOTS - 1).toFixed(1)};
    int i = min(int(x), ${STRETCH_KNOTS - 2});
    return mix(stretch[i], stretch[i + 1], x - float(i));
  }
  void place(vec4 view, float sunMpc, float absMag, float light, float floorFlux, vec3 tint, bool soft) {
    float L = gainTimes5 * exp2(1.3287712 * (magnitudeLimit + exposureMag - absMag)) * light;
    float s = onePlusZ(sunMpc);
    float flux = L / (dot(view.xyz, view.xyz) * s * s) * fade;
    if (view.z > 0.0 || flux < floorFlux) { hide(); return; }
    vTint = tint;
    if (soft) {
      // exp(-r² / 2): σ = 1 px, out to 2.5 σ. Peak × spread = 1.1, as for a resolved point.
      vSize = 5.0;
      vSpread = 2.0;
      vFlux = min(flux * 0.55, 3.0);
    } else {
      vFlux = min(flux, 3.0) * smoothstep(floorFlux, 2.0 * floorFlux, flux);
      vSize = flux > 0.3 ? 5.0 : 3.0;
      vSpread = 1.1;
    }
    gl_PointSize = vSize * pixelRatio;
    gl_Position = projectionMatrix * view;
    // Never clipped by the far plane (which follows the zoom); depth is not tested.
    gl_Position.z = clamp(gl_Position.z, -gl_Position.w, gl_Position.w);
  }`;

const POINT_FRAGMENT = /* glsl */ `
  varying vec3 vTint;
  varying float vFlux, vSize, vSpread;
  void main() {
    vec2 off = (gl_PointCoord - 0.5) * vSize;
    vec3 color = vTint * vFlux * exp(-dot(off, off) / vSpread);
    if (max(color.r, max(color.g, color.b)) < 0.0015) discard;
    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/** The run table: row 0 of run c is (first slot, end of the cube's drawn slots, end of its resolved ones, glow light). */
function chunkGlsl(rows: number, chunk: number): string {
  return /* glsl */ `
  uniform sampler2D chunks;
  vec4 chunkRow(int c, int row) { return texelFetch(chunks, ivec2(c % ${TABLE_COLUMNS}, (c / ${TABLE_COLUMNS}) * ${rows} + row), 0); }
  // This vertex's run, and its slot in the galaxy data (vertex v is place v % CHUNK of run v / CHUNK).
  int chunkOf() { return int(position.x) / ${chunk}; }
  float slotIn(int c, vec4 range) { return range.x + (position.x - float(c * ${chunk})); }`;
}

function dataTexture(data: Uint8Array | Float32Array, width: number, height: number): DataTexture {
  const texture = new DataTexture(data, width, height, RGBAFormat, data instanceof Float32Array ? FloatType : UnsignedByteType);
  texture.minFilter = texture.magFilter = NearestFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}

/** A cube as a layer stores it. */
export interface StoredCube extends WebCube {
  /** Slot of its first galaxy in the layer's order. */
  first: number;
  /** Where its running luminosity sums start in the layer's `sums` (n + 1 entries, from 0). */
  sumsAt: number;
  /** The model tile it belongs to: centre (Mpc from the Sun) and cube symmetry. */
  tile?: readonly [number, number, number, number];
}

/**
 * A layer of cubes drawn by one point draw. Each plan, `begin()`, then `add()` the planned
 * prefix of every cube in view (from `candidates`), then `finish()`.
 */
export class WebPointLayer {
  readonly points: Points<BufferGeometry, ShaderMaterial>;
  /** Galaxies drawn by the current plan (resolved and glow). */
  drawn = 0;
  private used = 0;
  private readonly capacity: number;
  private readonly rows: number;
  private readonly table: Float32Array;
  private readonly tableTexture: DataTexture;

  /**
   * `candidates(eye)`: the cubes that may be drawn from camera position `eye` (Mpc from the Sun);
   * `sums`: the cubes' running luminosity sums; at most `maxCubes` cubes and `maxDrawn` galaxies a
   * plan. Model layers keep each tile's centre and symmetry in a second table row.
   */
  constructor(
    readonly candidates: (eye: Vector3) => readonly StoredCube[],
    private readonly sums: Float32Array | Float64Array,
    private readonly chunk: number,
    maxCubes: number,
    maxDrawn: number,
    material: ShaderMaterial,
    private readonly textures: DataTexture[],
    tiled: boolean,
  ) {
    const rows = (this.rows = tiled ? 2 : 1);
    this.capacity = Math.ceil(maxDrawn / chunk) + maxCubes;
    const lines = Math.ceil(this.capacity / TABLE_COLUMNS);
    this.table = new Float32Array(TABLE_COLUMNS * lines * rows * 4);
    this.tableTexture = dataTexture(this.table, TABLE_COLUMNS, lines * rows);
    material.uniforms.chunks = { value: this.tableTexture };
    const geometry = new BufferGeometry();
    // Exact in float32 below 2^24.
    const vertices = new Float32Array(this.capacity * chunk);
    for (let i = 0; i < vertices.length; i++) vertices[i] = i;
    geometry.setAttribute("position", new BufferAttribute(vertices, 1));
    geometry.setDrawRange(0, 0);
    this.points = new Points(geometry, material);
    this.points.frustumCulled = false;
  }

  get uniforms(): ShaderMaterial["uniforms"] {
    return this.points.material.uniforms;
  }

  begin(): void {
    this.used = 0;
    this.drawn = 0;
  }

  /** Light (relative units) of a cube's galaxies after its first `resolved`. */
  unresolvedLight(cube: StoredCube, resolved: number): number {
    return this.sums[cube.sumsAt + cube.magnitudes.length] - this.sums[cube.sumsAt + resolved];
  }

  /**
   * Draw the first `drawn` galaxies of cube `c`, the first `resolved` of them one by one and the
   * rest as glow points that share the light of all its galaxies beyond `resolved`.
   */
  add(cube: StoredCube, drawn: number, resolved: number): void {
    if (drawn <= 0) return;
    const n = cube.magnitudes.length, at = cube.sumsAt, start = cube.first;
    const unresolved = this.sums[at + n] - this.sums[at + resolved];
    const glow = drawn > resolved ? unresolved / Math.max(this.sums[at + drawn] - this.sums[at + resolved], 1e-30) : 0;
    for (let offset = 0; offset < drawn && this.used < this.capacity; offset += this.chunk, this.used++) {
      const column = this.used % TABLE_COLUMNS, line = Math.floor(this.used / TABLE_COLUMNS) * this.rows;
      const index = (line * TABLE_COLUMNS + column) * 4;
      this.table[index] = start + offset;
      this.table[index + 1] = start + drawn;
      this.table[index + 2] = start + resolved;
      this.table[index + 3] = glow;
      if (cube.tile) this.table.set(cube.tile, index + TABLE_COLUMNS * 4);
    }
    this.drawn += drawn;
  }

  finish(flux: number): void {
    this.tableTexture.needsUpdate = true;
    this.points.geometry.setDrawRange(0, this.used * this.chunk);
    this.uniforms.minFlux.value = flux;
  }

  dispose(): void {
    this.points.geometry.dispose();
    this.points.material.dispose();
    this.tableTexture.dispose();
    for (const texture of this.textures) texture.dispose();
  }
}

function photometryUniforms(): ShaderMaterial["uniforms"] {
  return {
    magnitudeLimit: { value: 6.5 }, exposureMag: { value: 0 }, gainTimes5: { value: DEEP_SKY_GAIN * 5 }, pixelRatio: { value: 1 }, fade: { value: 0 },
    minFlux: { value: MIN_FLUX }, palette: { value: palette() }, stretch: { value: stretchKnots() },
  };
}

function pointMaterial(uniforms: ShaderMaterial["uniforms"], vertexShader: string): ShaderMaterial {
  return new ShaderMaterial({
    uniforms, vertexShader, fragmentShader: POINT_FRAGMENT,
    blending: AdditiveBlending, transparent: true, depthTest: false, depthWrite: false,
  });
}

/** Luminosity relative to SUM_REFERENCE_MAG. */
function light(absMag: number): number {
  return 10 ** (-0.4 * (absMag - SUM_REFERENCE_MAG));
}

/** One survey file's galaxies, cell by cell, from an integer texture (x, y, z, codes per texel). */
/**
 * Magnitudes and running luminosity sums of galaxies grouped into consecutive runs of `counts`
 * (each run brightest first): `sums` holds n + 1 entries per run, from `sumsAt[r]`.
 */
function runSums(magnitudes: Float32Array, counts: ArrayLike<number>, Sums: Float32ArrayConstructor | Float64ArrayConstructor):
  { sums: Float32Array | Float64Array; first: Int32Array; sumsAt: Int32Array } {
  const runs = counts.length;
  const sums = new Sums(magnitudes.length + runs), first = new Int32Array(runs), sumsAt = new Int32Array(runs);
  let start = 0;
  for (let r = 0; r < runs; r++) {
    first[r] = start;
    sumsAt[r] = start + r;
    for (let k = 0; k < counts[r]; k++) sums[sumsAt[r] + k + 1] = sums[sumsAt[r] + k] + light(magnitudes[start + k]);
    start += counts[r];
  }
  return { sums, first, sumsAt };
}

export function surveyLayer(galaxies: WebGalaxies, maxDrawn: number): WebPointLayer {
  const cellCount = galaxies.cells.length / 4, side = galaxies.cellMpc;
  const magnitudes = new Float32Array(galaxies.count);
  for (let i = 0; i < galaxies.count; i++) magnitudes[i] = WEB_MAG_ZERO + WEB_MAG_STEP * (galaxies.records[i * 4 + 3] & 0xff);
  const counts = Array.from({ length: cellCount }, (_, c) => galaxies.cells[c * 4 + 3]);
  // Float32 sums suffice within a cell of at most some thousands of galaxies.
  const { sums, first, sumsAt } = runSums(magnitudes, counts, Float32Array);
  const cubes: StoredCube[] = counts.map((n, c) => ({
    x: (galaxies.cells[c * 4] + 0.5) * side, y: (galaxies.cells[c * 4 + 1] + 0.5) * side, z: (galaxies.cells[c * 4 + 2] + 0.5) * side,
    // Stored positions are rounded to scalePc: a galaxy can sit just outside its cell.
    half: side / 2 + galaxies.scalePc / 1e6,
    magnitudes: magnitudes.subarray(first[c], first[c] + n),
    first: first[c],
    sumsAt: sumsAt[c],
  }));
  const height = Math.ceil(galaxies.count / GALAXY_TEXTURE_WIDTH);
  const texels = new Int16Array(GALAXY_TEXTURE_WIDTH * height * 4);
  texels.set(galaxies.records);
  const data = new DataTexture(texels, GALAXY_TEXTURE_WIDTH, height, RGBAIntegerFormat, ShortType);
  data.internalFormat = "RGBA16I";
  data.minFilter = data.magFilter = NearestFilter;
  data.generateMipmaps = false;
  data.needsUpdate = true;
  const material = pointMaterial({ ...photometryUniforms(), galaxies: { value: data }, scalePc: { value: galaxies.scalePc }, originPc: { value: new Vector3() } }, /* glsl */ `
    uniform highp isampler2D galaxies;
    uniform float scalePc;
    uniform vec3 originPc;
    ${PLACE}
    ${chunkGlsl(1, CELL_CHUNK)}
    void main() {
      int c = chunkOf();
      vec4 range = chunkRow(c, 0);
      float slot = slotIn(c, range);
      if (slot >= range.y) { hide(); return; }
      int i = int(slot);
      ivec4 g = texelFetch(galaxies, ivec2(i % ${GALAXY_TEXTURE_WIDTH}, i / ${GALAXY_TEXTURE_WIDTH}), 0);
      int codes = g.w & 65535;
      vec3 heliocentric = vec3(g.xyz) * scalePc;
      vec4 view = modelViewMatrix * vec4(heliocentric - originPc, 1.0);
      bool glow = slot >= range.z;
      place(view, length(heliocentric) * 1e-6, ${WEB_MAG_ZERO.toFixed(1)} + ${WEB_MAG_STEP} * float(codes & 255), glow ? range.w : 1.0,
        glow ? ${GLOW_FLUX} : minFlux,
        palette[(codes >> 8) & 31], glow);
    }`);
  const layer = new WebPointLayer(() => cubes, sums, CELL_CHUNK, cubes.length, Math.min(galaxies.count, maxDrawn), material, [data], false);
  layer.points.renderOrder = -955;
  return layer;
}

/** The model's vertex shader: `ordered` reads each slot's galaxy through the sub-cell order. */
function modelShader(model: WebModel, ordered: boolean): string {
  return /* glsl */ `
    uniform sampler2D cells, displacements, coverage${ordered ? ", order" : ""};
    uniform vec3 sunPc;
    uniform float growth[${GROWTH_KNOTS}];
    ${PLACE}
    ${chunkGlsl(2, ordered ? CELL_CHUNK : TILE_CHUNK)}
    // One of the cube's 48 symmetries: axis order (s / 8), then sign flips (bits of s % 8).
    vec3 orient(vec3 v, int s) {
      int p = s / 8;
      vec3 o = p == 0 ? v.xyz : p == 1 ? v.xzy : p == 2 ? v.yxz : p == 3 ? v.yzx : p == 4 ? v.zxy : v.zyx;
      return o * vec3((s & 1) != 0 ? -1.0 : 1.0, (s & 2) != 0 ? -1.0 : 1.0, (s & 4) != 0 ? -1.0 : 1.0);
    }
    float growthAt(float distanceMpc) {
      float x = clamp(distanceMpc / ${model.fillEndMpc.toFixed(1)}, 0.0, 1.0) * ${(GROWTH_KNOTS - 1).toFixed(1)};
      int i = min(int(x), ${GROWTH_KNOTS - 2});
      return mix(growth[i], growth[i + 1], x - float(i));
    }
    float unit(inout uint h) {
      h = h * 747796405u + 2891336453u;
      uint w = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u;
      return float((w >> 22u) ^ w) / 4294967295.0;
    }
    ivec2 texel(int i) { return ivec2(i % ${model.textureWidth}, i / ${model.textureWidth}); }
    void main() {
      int c = chunkOf();
      vec4 range = chunkRow(c, 0);
      float slot = slotIn(c, range);
      if (slot >= range.y) { hide(); return; }
      // The tile's centre (Mpc from the Sun) and symmetry.
      vec4 tile = chunkRow(c, 1);
      int i = int(slot);
      ${ordered ? "ivec3 o = ivec3(texelFetch(order, texel(i), 0).rgb * 255.0 + 0.5); i = o.r + 256 * o.g + 65536 * o.b;" : ""}
      ivec2 at = texel(i);
      vec4 a = texelFetch(cells, at, 0) * 255.0;
      vec4 b = texelFetch(displacements, at, 0) * 255.0;
      // Spread within the Lagrangian cell, so empty regions do not show the grid.
      uint h = uint(i);
      vec3 jitter = vec3(unit(h), unit(h), unit(h)) - 0.5;
      vec3 q = (a.xyz + jitter) * ${(model.boxMpc / model.grid).toFixed(4)} - ${(model.boxMpc / 2).toFixed(1)};
      int s = int(tile.w + 0.5);
      // Farther structure is seen younger: displacements grow with the linear growth factor D(z).
      float d0 = length(tile.xyz + orient(q, s));
      vec3 p = tile.xyz + orient(q + growthAt(d0) * (b.xyz - 128.0) * 0.5, s);
      float d = length(p);
      float show = smoothstep(${model.fillStartMpc.toFixed(1)}, ${(model.fillStartMpc + 40).toFixed(1)}, d)
        * (1.0 - smoothstep(${(model.fillEndMpc - 150).toFixed(1)}, ${model.fillEndMpc.toFixed(1)}, d));
      // Only where no survey has measured the galaxies (equal-area sky cells, equatorial).
      vec3 n = p / max(d, 1e-3);
      float ey = -n.z, ez = n.y;
      float qy = ey * ${Math.cos(OBLIQUITY).toFixed(8)} - ez * ${Math.sin(OBLIQUITY).toFixed(8)};
      float qz = ey * ${Math.sin(OBLIQUITY).toFixed(8)} + ez * ${Math.cos(OBLIQUITY).toFixed(8)};
      float ra = fract(atan(qy, n.x) / 6.28318531 + 1.0);
      ivec2 cell = ivec2(min(int(ra * ${model.coverWidth}.0), ${model.coverWidth - 1}), clamp(int((qz + 1.0) * ${(model.coverHeight / 2).toFixed(1)}), 0, ${model.coverHeight - 1}));
      vec3 edges = texelFetch(coverage, cell, 0).rgb * ${(255 * COVER_UNIT_MPC).toFixed(1)};
      show *= smoothstep(edges.r, edges.r + 40.0, d);
      if (edges.b > 0.0) show *= 1.0 - smoothstep(edges.g - 40.0, edges.g, d) * (1.0 - smoothstep(edges.b, edges.b + 40.0, d));
      if (show < 0.01) { hide(); return; }
      vec4 view = modelViewMatrix * vec4(sunPc + p * 1e6, 1.0);
      // Denser surroundings, redder galaxies (the colour-density relation; illustrative tints).
      float bv = 0.5 + 0.45 * smoothstep(-0.2, 0.7, (a.w - 128.0) / 64.0);
      bool glow = slot >= range.z;
      place(view, d, ${WEB_MAG_ZERO.toFixed(1)} + ${WEB_MAG_STEP} * b.w, glow ? show * range.w : show, glow ? ${GLOW_FLUX} : minFlux,
        palette[int(clamp((bv - 0.2) * 31.0 + 0.5, 0.0, 31.0))], glow);
    }`;
}

/** Whether any of a cube lies in the shell the model fills (Mpc from the Sun). */
function inShell(cube: Omit<WebCube, "magnitudes">, startMpc: number, endMpc: number): boolean {
  const far = Math.hypot(Math.abs(cube.x) + cube.half, Math.abs(cube.y) + cube.half, Math.abs(cube.z) + cube.half);
  return far >= startMpc && distanceToCube(cube, 0, 0, 0) <= endMpc;
}

/**
 * The model box tiled over the unsurveyed volume: galaxies from two RGBA8 textures (Lagrangian
 * cell and density; displacement and magnitude), placed per tile with its cube symmetry, moved
 * by the growth factor at their distance, and hidden where the coverage map says a survey
 * measured that volume. Two layers share them: `far` draws whole tiles away from the camera
 * (brightest first over the box), `near` the tiles around it sub-cell by sub-cell, so the
 * galaxies nearest the camera are the ones drawn.
 */
export function modelLayers(model: WebModel, tiles: readonly WebTile[], maxDrawn: number): { far: WebPointLayer; near: WebPointLayer } {
  const magnitudes = new Float32Array(model.count);
  for (let i = 0; i < model.count; i++) magnitudes[i] = WEB_MAG_ZERO + WEB_MAG_STEP * model.displacements[i * 4 + 3];
  const whole = runSums(magnitudes, [model.count], Float64Array);
  // The same galaxies along the sub-cell order.
  const byCell = new Float32Array(model.count);
  for (let k = 0; k < model.count; k++) byCell[k] = magnitudes[model.order[k * 4] + 256 * model.order[k * 4 + 1] + 65536 * model.order[k * 4 + 2]];
  const cellRuns = runSums(byCell, model.subCounts, Float64Array);
  const tileHalf = model.boxMpc / 2 + DISPLACEMENT_MARGIN_MPC;
  const subHalf = model.subCellMpc / 2 + DISPLACEMENT_MARGIN_MPC;
  const tileRow = (tile: WebTile) => [tile.x, tile.y, tile.z, tile.symmetry] as const;
  const wholeTiles: StoredCube[] = tiles.map((tile) => ({
    x: tile.x, y: tile.y, z: tile.z, half: tileHalf, magnitudes, first: 0, sumsAt: 0, tile: tileRow(tile),
  }));
  /** A tile's sub-cells (in the shell), made when the camera first comes near it. */
  const subCells = new Map<number, StoredCube[]>();
  const cellsOf = (t: number): StoredCube[] => {
    let cubes = subCells.get(t);
    if (!cubes) {
      const tile = tiles[t], g = model.subGrid, side = model.subCellMpc, row = tileRow(tile);
      cubes = [];
      for (let c = 0; c < g ** 3; c++) {
        const n = model.subCounts[c];
        if (n === 0) continue;
        const i = Math.floor(c / (g * g)), j = Math.floor(c / g) % g, k = c % g;
        const [ox, oy, oz] = orientVector((i + 0.5) * side - model.boxMpc / 2, (j + 0.5) * side - model.boxMpc / 2, (k + 0.5) * side - model.boxMpc / 2, tile.symmetry);
        const cube = {
          x: tile.x + ox, y: tile.y + oy, z: tile.z + oz, half: subHalf,
          magnitudes: byCell.subarray(cellRuns.first[c], cellRuns.first[c] + n), first: cellRuns.first[c], sumsAt: cellRuns.sumsAt[c], tile: row,
        };
        if (inShell(cube, model.fillStartMpc, model.fillEndMpc)) cubes.push(cube);
      }
      subCells.set(t, cubes);
    }
    return cubes;
  };
  const near = (eye: Vector3, tile: StoredCube) => distanceToCube(tile, eye.x, eye.y, eye.z) < NEAR_TILE_MPC;
  const height = model.count / model.textureWidth;
  const cells = dataTexture(model.cells, model.textureWidth, height);
  const displacements = dataTexture(model.displacements, model.textureWidth, height);
  const coverage = dataTexture(model.coverage, model.coverWidth, model.coverHeight);
  const order = dataTexture(model.order, model.textureWidth, height);
  const uniforms = () => ({
    ...photometryUniforms(), cells: { value: cells }, displacements: { value: displacements }, coverage: { value: coverage }, order: { value: order },
    sunPc: { value: new Vector3() }, growth: { value: growthTable(model.fillEndMpc, GROWTH_KNOTS) },
  });
  const far = new WebPointLayer((eye) => wholeTiles.filter((tile) => !near(eye, tile)), whole.sums, TILE_CHUNK, tiles.length, maxDrawn,
    pointMaterial(uniforms(), modelShader(model, false)), [cells, displacements, coverage], true);
  // At most the 2 × 2 × 2 tiles around a corner are near (NEAR_TILE_MPC < half a box).
  const nearLayer = new WebPointLayer((eye) => wholeTiles.flatMap((tile, t) => (near(eye, tile) ? cellsOf(t) : [])), cellRuns.sums, CELL_CHUNK,
    8 * model.subGrid ** 3, maxDrawn, pointMaterial(uniforms(), modelShader(model, true)), [order], true);
  far.points.renderOrder = nearLayer.points.renderOrder = -956;
  return { far, near: nearLayer };
}
