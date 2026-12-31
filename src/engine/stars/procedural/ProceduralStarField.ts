import { BufferAttribute, BufferGeometry, Points, Vector3, type PerspectiveCamera, type ShaderMaterial } from "three";
import { EMPTY_SLOT_MAG } from "../../../data/stars/starCatalog";
import type { Quality } from "../../../types/celestial";
import { createStarMaterial, PC_PER_SOLAR_RADIUS, starVisibility } from "../StarCloud";
import type { GaiaTier } from "../../../data/stars/gaiaStars";
import { blackbodyLinearRgbFast, luminositySolar, radiusSolar } from "../stellarPhysics";
import { slabExtinction, toGalaxyFrame, type GalaxyStarDensity, type Vec3 } from "./galaxyDensity";
import { drawMetallicity, populationMetallicity } from "./metallicity";
import { seededStream } from "./stellarPopulation";
import {
  cellExpectations, cellKey, cellSizePc, generateCell, hashWords, LEVEL_COUNT, levelBrightestMag, levelReachPc, MAX_CELL_STARS,
  parseProceduralStarKey, proceduralStarKey, proceduralStarName, type CellAddress, type ComponentExpectation, type GeneratedStar,
} from "./proceduralCells";
import type { RealStarIndex, RealStarRef } from "./realStarIndex";

/**
 * ILLUSTRATIVE stars of the galaxy the camera is in, streamed from its density model
 * (proceduralCells.ts) as the camera moves: the cells whose stars could show at the current
 * magnitude limit are generated, brightest and nearest first, within a per-frame time budget, and
 * dropped when they can no longer show. Drawn with the star map's photometry plus dust. In the
 * Milky Way they leave out the stars the real catalogue lists, so near the Sun the sky is the
 * catalogue's; elsewhere they fill the galaxy.
 *
 * MEASURED stars (Gaia DR3, setRealStars) are drawn by the same cells: each cell adds the real
 * stars sorted into it, and the generated ones leave out every star the real ones are complete
 * to (brighter than their V limit as seen from the Sun), so real and generated stars do not
 * double up. Real stars take places from MAX_CELL_STARS up in their cells.
 */

/** Stars held on the GPU, per quality preset. */
export const PROCEDURAL_CAPACITY: Record<Quality, number> = { low: 65_536, medium: 131_072, high: 196_608, auto: 131_072 };
const MOBILE_CAPACITY = 65_536;
/** Stars per allocation block. */
const BLOCK = 64;
/** Faintest apparent magnitude loaded: the magnitude limit plus one (stars fade out there), at most this. */
export const MAX_LOAD_MAG = 9;
/** Share of the capacity the planned cells may fill; the rest absorbs the random scatter of counts. */
const PLAN_SHARE = 0.85;
/** Cells stay loaded this many magnitudes past the loading magnitude, so small moves do not reload them. */
const KEEP_MAG = 0.3;
/** Re-express positions around the camera after it moves this far (float32 precision near it). */
const REANCHOR_PC = 1000;
/** Cells whose expected counts are kept for reuse. */
const CELL_CACHE = 40_000;

interface CellEntry {
  key: string;
  address: CellAddress;
  /** Apparent magnitude (no dust) of the level's brightest star at the cell's nearest point: the cell loads once the loading magnitude reaches it. */
  need: number;
  expectations: ComponentExpectation[] | null;
  expected: number;
  /** Allocated blocks while loaded. */
  blocks: number[] | null;
  /** Stars it holds while loaded. */
  count: number;
  /** Update in which the cell was last wanted. */
  stamp: number;
}

export interface ProceduralPick {
  slot: number;
  /** Lower is better: the same score as the catalogue's pick (pixels less 4 log10 visibility). */
  score: number;
}

export interface ProceduralStarDescription {
  kind: "procedural";
  key: string;
  name: string;
  model: GalaxyStarDensity;
  star: GeneratedStar;
  /** [Fe/H], dex: drawn for its population at its place in the galaxy (metallicity.ts). */
  metallicity: number;
}

/** A measured (Gaia DR3) star drawn by the field. */
export interface RealStarDescription {
  kind: "real";
  /** "gaia-dr3/<tier>/<index>". */
  key: string;
  ref: RealStarRef;
  tier: GaiaTier;
  model: GalaxyStarDensity;
  /** Heliocentric, engine axes, pc. */
  position: Vec3;
  /** Absolute V with the model's dust from the Sun removed. */
  absMagV: number;
  temperatureK: number;
  /** From the luminosity (V, bolometric correction) and temperature. */
  radiusSolar: number;
}

export function realStarKey(ref: RealStarRef): string {
  return `gaia-dr3/${ref.tier}/${ref.index}`;
}

export function parseRealStarKey(key: string): RealStarRef | null {
  const match = /^gaia-dr3\/(\d)\/(\d+)$/.exec(key);
  return match ? { tier: Number(match[1]), index: Number(match[2]) } : null;
}

const NO_ROWS = new Uint32Array(0);

export class ProceduralStarField {
  readonly points: Points<BufferGeometry, ShaderMaterial>;
  private model: GalaxyStarDensity | null = null;
  /** The model the cells are generated from: with real stars, its catalogue reaches their limit. */
  private run: GalaxyStarDensity | null = null;
  private real: RealStarIndex | null = null;
  /** Loaded cells to regenerate (the real stars changed), within the time budget. */
  private readonly stale = new Set<CellEntry>();
  private capacity = 0;
  private helio = new Float64Array(0);
  private positions = new Float32Array(0);
  private drawnMag = new Float32Array(0);
  private trueMag = new Float32Array(0);
  private colors = new Float32Array(0);
  private radiusPc = new Float32Array(0);
  /** Place of each slot's star in its cell, −1 when empty. */
  private slotIndex = new Int32Array(0);
  private blockCell: (CellEntry | null)[] = [];
  private freeBlocks: number[] = [];
  private readonly entries = new Map<string, CellEntry>();
  private readonly loaded = new Set<CellEntry>();
  private readonly levelLists: CellEntry[][] = Array.from({ length: LEVEL_COUNT }, () => []);
  private readonly levelCamera = new Float64Array(LEVEL_COUNT * 3).fill(Number.NaN);
  private wanted: CellEntry[] = [];
  private loadMag = Number.NaN;
  private effectiveMag = Number.NaN;
  private stamp = 0;
  private readonly anchor = new Vector3();
  private anchored = false;
  private dirtyFrom = Infinity;
  private dirtyTo = -1;
  private fullUpload = false;
  /** Hidden stars (shown from catalogue slots instead): places in their cells, by cell key. */
  private readonly hidden = new Map<string, Set<number>>();
  private readonly cameraGalaxy: Vec3 = [0, 0, 0];
  private starCount = 0;

  /** `shared`: the catalogue stars' material, whose view uniforms (limit, sky, pixel ratio, focal length, glare) these follow. */
  constructor(quality: Quality, private readonly mobile: boolean, shared: ShaderMaterial) {
    const material = createStarMaterial({ dust: true });
    for (const name of ["magnitudeLimit", "skyVisibility", "pixelRatio", "focalPx", "glowLimit"]) material.uniforms[name] = shared.uniforms[name];
    this.points = new Points(new BufferGeometry(), material);
    this.points.frustumCulled = false;
    this.points.renderOrder = -999;
    this.points.visible = false;
    this.setQuality(quality);
  }

  /** Stars generated and held now; the apparent magnitude they are complete to. */
  get stats(): { stars: number; cells: number; completeToMag: number } {
    return { stars: this.starCount, cells: this.loaded.size, completeToMag: this.effectiveMag };
  }

  get currentModel(): GalaxyStarDensity | null {
    return this.model;
  }

  setQuality(quality: Quality): void {
    const capacity = Math.floor((this.mobile ? Math.min(MOBILE_CAPACITY, PROCEDURAL_CAPACITY[quality]) : PROCEDURAL_CAPACITY[quality]) / BLOCK) * BLOCK;
    if (capacity === this.capacity) return;
    this.clear();
    this.capacity = capacity;
    this.helio = new Float64Array(capacity * 3);
    this.positions = new Float32Array(capacity * 3);
    this.drawnMag = new Float32Array(capacity).fill(EMPTY_SLOT_MAG);
    this.trueMag = new Float32Array(capacity).fill(EMPTY_SLOT_MAG);
    this.colors = new Float32Array(capacity * 3);
    this.radiusPc = new Float32Array(capacity);
    this.slotIndex = new Int32Array(capacity).fill(-1);
    this.blockCell = new Array<CellEntry | null>(capacity / BLOCK).fill(null);
    this.freeBlocks = Array.from({ length: capacity / BLOCK }, (_, i) => capacity / BLOCK - 1 - i);
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(this.positions, 3));
    geometry.setAttribute("absMag", new BufferAttribute(this.drawnMag, 1));
    geometry.setAttribute("starColor", new BufferAttribute(this.colors, 3));
    geometry.setAttribute("radiusPc", new BufferAttribute(this.radiusPc, 1));
    this.points.geometry.dispose();
    this.points.geometry = geometry;
  }

  /** The galaxy to fill (null: none). A different galaxy starts over. */
  setModel(model: GalaxyStarDensity | null): void {
    if (model?.key === this.model?.key) return;
    this.clear();
    this.model = model;
    this.run = this.runModel();
    this.points.visible = false;
  }

  /**
   * Measured stars for one galaxy model (null: none). Loaded cells are regenerated over the next
   * frames, so the switch does not stall a frame.
   */
  setRealStars(index: RealStarIndex | null): void {
    if (index === this.real) return;
    this.real = index;
    this.run = this.runModel();
    for (const entry of this.loaded) this.stale.add(entry);
  }

  /** Real stars held now. */
  get realStars(): RealStarIndex | null {
    return this.real;
  }

  private runModel(): GalaxyStarDensity | null {
    const model = this.model, real = this.real;
    if (!model?.catalogue || !real || real.modelKey !== model.key) return model;
    return { ...model, catalogue: { ...model.catalogue, magnitudeLimit: Math.max(model.catalogue.magnitudeLimit, real.magnitudeLimit) } };
  }

  /** The real stars of a cell (none for another galaxy). */
  private realRows(cell: CellAddress): Uint32Array {
    const real = this.real;
    return real && real.modelKey === this.model?.key ? real.cellRows(cell) : NO_ROWS;
  }

  /** Cell key and place of a star key (procedural or real), or null. */
  private placeOf(key: string): { modelKey: string; cell: string; index: number } | null {
    const ref = parseRealStarKey(key);
    if (ref) {
      const real = this.real;
      if (!real || ref.tier >= real.tiers.length || ref.index >= real.tiers[ref.tier].count) return null;
      const located = real.locate(real.row(ref));
      return located ? { modelKey: real.modelKey, cell: cellKey(real.modelKey, located.cell), index: MAX_CELL_STARS + located.place } : null;
    }
    const parsed = parseProceduralStarKey(key);
    return parsed ? { modelKey: parsed.modelKey, cell: cellKey(parsed.modelKey, parsed.cell), index: parsed.index } : null;
  }

  /** Stop drawing a star (it is shown from a catalogue slot instead), or draw it again. */
  hide(key: string): void {
    const place = this.placeOf(key);
    if (!place) return;
    let places = this.hidden.get(place.cell);
    if (!places) this.hidden.set(place.cell, places = new Set());
    places.add(place.index);
    this.setHidden(place.modelKey, place.cell, place.index, true);
  }

  unhide(key: string): void {
    const place = this.placeOf(key);
    if (!place) return;
    const places = this.hidden.get(place.cell);
    places?.delete(place.index);
    if (places?.size === 0) this.hidden.delete(place.cell);
    this.setHidden(place.modelKey, place.cell, place.index, false);
  }

  /**
   * Per frame: camera position (heliocentric pc, full precision), the floating origin, the
   * catalogue's magnitude limit and the time this may spend generating (ms).
   */
  update(cameraHelio: Vector3, origin: Vector3, magnitudeLimit: number, budgetMs: number): void {
    const model = this.model;
    if (!model) return;
    if (!this.anchored || cameraHelio.distanceTo(this.anchor) > REANCHOR_PC) this.reanchor(cameraHelio);
    const g = toGalaxyFrame(model, [cameraHelio.x, cameraHelio.y, cameraHelio.z], this.cameraGalaxy);
    const loadMag = Math.min(magnitudeLimit + 1, MAX_LOAD_MAG);
    if (loadMag !== this.loadMag) {
      this.loadMag = loadMag;
      this.levelCamera.fill(Number.NaN);
    }
    let listsChanged = false;
    for (let level = 0; level < LEVEL_COUNT; level++) {
      const size = cellSizePc(level), c = this.levelCamera;
      const moved = Math.hypot(g[0] - c[level * 3], g[1] - c[level * 3 + 1], g[2] - c[level * 3 + 2]);
      if (moved <= size / 4) continue;
      c.set(g, level * 3);
      this.levelLists[level] = this.listLevel(level, g, levelReachPc(level, loadMag) + size / 4);
      listsChanged = true;
    }
    if (listsChanged) this.gatherWanted();
    this.work(budgetMs);
    const u = this.points.material.uniforms;
    (u.dustCentre.value as Vector3).set(model.centre[0] - this.anchor.x, model.centre[1] - this.anchor.y, model.centre[2] - this.anchor.z);
    (u.dustNormal.value as Vector3).set(...model.normal);
    (u.cameraLocal.value as Vector3).copy(cameraHelio).sub(this.anchor);
    u.dustPerPc.value = model.dust.perPc;
    u.dustHeight.value = model.dust.scaleHeightPc;
    this.points.position.copy(this.anchor).sub(origin);
    this.upload();
    this.points.visible = this.loaded.size > 0;
  }

  /** Brightness-weighted nearest drawn star to a click (CSS pixels), as the catalogue's pick. */
  pick(camera: PerspectiveCamera, x: number, y: number, width: number, height: number, magnitudeLimit: number, skyVisibility = 1): ProceduralPick | null {
    const model = this.model;
    if (!model || !this.points.visible) return null;
    const eye = camera.position, offset = this.points.position;
    const forward = camera.getWorldDirection(new Vector3());
    const local = new Vector3(), toStar = new Vector3();
    const height0 = this.heightOf(eye.x - offset.x, eye.y - offset.y, eye.z - offset.z);
    let best: ProceduralPick | null = null;
    for (const entry of this.loaded) for (const block of entry.blocks ?? []) for (let s = block * BLOCK; s < (block + 1) * BLOCK; s++) {
      if (this.slotIndex[s] < 0 || this.drawnMag[s] >= EMPTY_SLOT_MAG) continue;
      local.set(this.positions[s * 3] + offset.x, this.positions[s * 3 + 1] + offset.y, this.positions[s * 3 + 2] + offset.z);
      toStar.subVectors(local, eye);
      if (toStar.dot(forward) <= 0) continue;
      const distance = toStar.length();
      const extinction = slabExtinction(height0, this.heightOf(this.positions[s * 3], this.positions[s * 3 + 1], this.positions[s * 3 + 2]),
        distance, model.dust.perPc, model.dust.scaleHeightPc);
      const visibility = starVisibility(this.drawnMag[s] + 5 * Math.log10(Math.max(distance, 1e-12) / 10) + extinction, magnitudeLimit) * skyVisibility;
      if (visibility < 0.02) continue;
      local.project(camera);
      const separation = Math.hypot(((local.x + 1) * width) / 2 - x, ((1 - local.y) * height) / 2 - y);
      if (separation > 8 + 6 * Math.log10(Math.max(1, visibility))) continue;
      const score = separation - 4 * Math.log10(visibility);
      if (!best || score < best.score) best = { slot: s, score };
    }
    return best;
  }

  /** The star in a slot, regenerated from its cell or read from the real stars (null if the slot is empty). */
  describe(slot: number): ProceduralStarDescription | RealStarDescription | null {
    const entry = this.blockCell[Math.floor(slot / BLOCK)], index = this.slotIndex[slot];
    if (!entry || index < 0 || !this.run) return null;
    if (index >= MAX_CELL_STARS) {
      const row = this.realRows(entry.address)[index - MAX_CELL_STARS];
      return row === undefined ? null : this.describeReal(row);
    }
    return this.describeCellStar(this.run, entry.address, index);
  }

  /** A star from its key, if it belongs to the current galaxy (null otherwise). */
  describeKey(key: string): ProceduralStarDescription | RealStarDescription | null {
    const ref = parseRealStarKey(key), real = this.real;
    if (ref) {
      if (!real || real.modelKey !== this.model?.key || ref.tier >= real.tiers.length || ref.index >= real.tiers[ref.tier].count) return null;
      return this.describeReal(real.row(ref));
    }
    const parsed = parseProceduralStarKey(key);
    if (!parsed || !this.run || parsed.modelKey !== this.run.key) return null;
    return this.describeCellStar(this.run, parsed.cell, parsed.index);
  }

  private describeReal(row: number): RealStarDescription | null {
    const real = this.real, model = this.model;
    if (!real || !model) return null;
    const ref = real.ref(row), tier = real.tiers[ref.tier];
    const temperatureK = tier.temperatureK[ref.index], absMagV = real.absMagV[row];
    return {
      kind: "real", key: realStarKey(ref), ref, tier, model,
      position: [tier.positions[ref.index * 3], tier.positions[ref.index * 3 + 1], tier.positions[ref.index * 3 + 2]],
      absMagV, temperatureK, radiusSolar: radiusSolar(luminositySolar(absMagV, temperatureK), temperatureK),
    };
  }

  dispose(): void {
    this.clear();
    this.points.geometry.dispose();
    this.points.material.dispose();
  }

  private describeCellStar(model: GalaxyStarDensity, cell: CellAddress, index: number): ProceduralStarDescription | null {
    const star = generateCell(model, cell).find((s) => s.index === index);
    if (!star) return null;
    // Its own stream (the cell's would shift every later star): the same metallicity every visit.
    const g = toGalaxyFrame(model, star.position);
    const random = seededStream(hashWords(model.seed, cell.level, cell.i, cell.j, cell.k, index, 0x2e7a1));
    const metallicity = drawMetallicity(populationMetallicity(model.metallicity, star.population, Math.hypot(g[0], g[1])), random(), random());
    return { kind: "procedural", key: proceduralStarKey(model.key, cell, index), name: proceduralStarName(model, cell, index), model, star, metallicity };
  }

  /** Height (pc) above the current galaxy's mid-plane of a point in the points' frame. */
  private heightOf(x: number, y: number, z: number): number {
    const model = this.model!;
    const n = model.normal;
    return (x + this.anchor.x - model.centre[0]) * n[0] + (y + this.anchor.y - model.centre[1]) * n[1] + (z + this.anchor.z - model.centre[2]) * n[2];
  }

  /** The cells of one level that touch a sphere of `reach` around g (galaxy frame), with their needs. */
  private listLevel(level: number, g: Vec3, reach: number): CellEntry[] {
    const model = this.model!;
    const size = cellSizePc(level), bright = levelBrightestMag(level);
    // Only cells inside the galaxy's box: 1.3 radii across, and 8 scale heights of its thickest disk (or the bulge) up.
    const limit = model.radiusPc * 1.3;
    const zLimit = Math.max(...model.disks.map((disk) => 8 * disk.scaleHeightPc), model.spheroid?.extent[2] ?? 0);
    if (Math.hypot(g[0], g[1]) - reach > limit || Math.abs(g[2]) - reach > zLimit) return [];
    const bounds = [limit, limit, zLimit];
    const lo = g.map((c, axis) => Math.floor(Math.max(c - reach, -bounds[axis]) / size));
    const hi = g.map((c, axis) => Math.floor(Math.min(c + reach, bounds[axis]) / size));
    const list: CellEntry[] = [];
    for (let i = lo[0]; i <= hi[0]; i++) {
      const dx = Math.max(i * size - g[0], 0, g[0] - (i + 1) * size);
      for (let j = lo[1]; j <= hi[1]; j++) {
        const dy = Math.max(j * size - g[1], 0, g[1] - (j + 1) * size);
        if (dx * dx + dy * dy > reach * reach) continue;
        for (let k = lo[2]; k <= hi[2]; k++) {
          const dz = Math.max(k * size - g[2], 0, g[2] - (k + 1) * size);
          const distance2 = dx * dx + dy * dy + dz * dz;
          if (distance2 > reach * reach) continue;
          const address = { level, i, j, k };
          const key = cellKey(model.key, address);
          let entry = this.entries.get(key);
          if (!entry) this.entries.set(key, entry = { key, address, need: 0, expectations: null, expected: 0, blocks: null, count: 0, stamp: 0 });
          entry.need = bright + 2.5 * Math.log10(Math.max(distance2, 1e-6)) - 5;
          list.push(entry);
        }
      }
    }
    return list;
  }

  /** All levels' wanted cells, by need; drop cells no longer wanted and old cached ones. */
  private gatherWanted(): void {
    const stamp = ++this.stamp;
    this.wanted = this.levelLists.flat().sort((a, b) => a.need - b.need);
    for (const entry of this.wanted) entry.stamp = stamp;
    for (const entry of [...this.loaded]) if (entry.stamp !== stamp) this.unload(entry);
    if (this.entries.size > CELL_CACHE) {
      const old = [...this.entries.values()].filter((e) => e.stamp !== stamp).sort((a, b) => a.stamp - b.stamp);
      for (const entry of old.slice(0, this.entries.size - CELL_CACHE * 0.75)) this.entries.delete(entry.key);
    }
  }

  /**
   * Walk the wanted cells by need, adding up their expected stars until the planned share of the
   * capacity is reached: that sets the magnitude the field is complete to. Load the planned cells
   * that are not loaded (and compute counts) until the time budget runs out; unload cells past it.
   */
  private work(budgetMs: number): void {
    const model = this.model!;
    const deadline = performance.now() + budgetMs;
    // Cells loaded before the real stars changed: regenerate them first.
    for (const entry of this.stale) {
      if (performance.now() > deadline) break;
      this.stale.delete(entry);
      if (!entry.blocks) continue;
      this.unload(entry);
      this.load(entry);
    }
    const plan = this.capacity * PLAN_SHARE;
    // complete: what is loaded so far; cut: past it cells are dropped (not when time ran out first).
    let total = 0, complete = this.loadMag, cut = this.loadMag, timeLeft = true;
    for (const entry of this.wanted) {
      if (!entry.expectations) {
        if (!timeLeft) {
          complete = Math.min(complete, entry.need);
          cut = Infinity;
          break;
        }
        entry.expectations = cellExpectations(model, entry.address);
        entry.expected = entry.expectations.reduce((sum, part) => sum + part.expected, 0);
      }
      if (total + entry.expected > plan) {
        complete = Math.min(complete, entry.need);
        cut = entry.need;
        break;
      }
      total += entry.expected;
      if (!entry.blocks && entry.expected > 0) {
        if (!timeLeft) complete = Math.min(complete, entry.need);
        else if (!this.load(entry)) {
          complete = Math.min(complete, entry.need);
          cut = entry.need;
          break;
        }
      }
      if (timeLeft && performance.now() > deadline) timeLeft = false;
    }
    this.effectiveMag = Math.min(complete, this.loadMag);
    for (const entry of [...this.loaded]) if (entry.need > Math.min(cut, this.loadMag) + KEEP_MAG) this.unload(entry);
  }

  private load(entry: CellEntry): boolean {
    const stars = generateCell(this.run!, entry.address, entry.expectations ?? undefined);
    const realRows = this.realRows(entry.address), real = this.real;
    const total = stars.length + realRows.length;
    const blocksNeeded = Math.ceil(total / BLOCK);
    if (blocksNeeded > this.freeBlocks.length) {
      // Make room from cells past the loading magnitude, faintest first.
      const spare = [...this.loaded].filter((e) => e.need > entry.need).sort((a, b) => b.need - a.need);
      for (const other of spare) {
        if (blocksNeeded <= this.freeBlocks.length) break;
        this.unload(other);
      }
      if (blocksNeeded > this.freeBlocks.length) return false;
    }
    const blocks: number[] = [];
    for (let b = 0; b < blocksNeeded; b++) blocks.push(this.freeBlocks.pop()!);
    entry.blocks = blocks;
    entry.count = total;
    this.starCount += total;
    this.loaded.add(entry);
    const anchor = this.anchor;
    const hidden = this.hidden.get(entry.key);
    blocks.forEach((block, b) => {
      this.blockCell[block] = entry;
      for (let n = 0; n < BLOCK; n++) {
        const slot = block * BLOCK + n, at = b * BLOCK + n;
        if (at >= total) {
          this.slotIndex[slot] = -1;
          this.drawnMag[slot] = this.trueMag[slot] = EMPTY_SLOT_MAG;
          continue;
        }
        let place: number, absMag: number, temperatureK: number, radius: number;
        if (at < stars.length) {
          const star = stars[at];
          place = star.index;
          this.helio.set(star.position, slot * 3);
          absMag = star.absMagV;
          temperatureK = star.temperatureK;
          radius = star.radiusSolar;
        } else {
          const row = realRows[at - stars.length], ref = real!.ref(row), tier = real!.tiers[ref.tier];
          place = MAX_CELL_STARS + at - stars.length;
          this.helio[slot * 3] = tier.positions[ref.index * 3];
          this.helio[slot * 3 + 1] = tier.positions[ref.index * 3 + 1];
          this.helio[slot * 3 + 2] = tier.positions[ref.index * 3 + 2];
          absMag = real!.absMagV[row];
          temperatureK = tier.temperatureK[ref.index];
          radius = radiusSolar(luminositySolar(absMag, temperatureK), temperatureK);
        }
        this.slotIndex[slot] = place;
        this.positions[slot * 3] = this.helio[slot * 3] - anchor.x;
        this.positions[slot * 3 + 1] = this.helio[slot * 3 + 1] - anchor.y;
        this.positions[slot * 3 + 2] = this.helio[slot * 3 + 2] - anchor.z;
        this.trueMag[slot] = absMag;
        this.drawnMag[slot] = hidden?.has(place) ? EMPTY_SLOT_MAG : absMag;
        blackbodyLinearRgbFast(temperatureK, this.colors, slot * 3);
        this.radiusPc[slot] = Math.min(2000, radius) * PC_PER_SOLAR_RADIUS;
      }
      this.dirty(block * BLOCK, (block + 1) * BLOCK - 1);
    });
    return true;
  }

  private unload(entry: CellEntry): void {
    for (const block of entry.blocks ?? []) {
      for (let s = block * BLOCK; s < (block + 1) * BLOCK; s++) {
        this.slotIndex[s] = -1;
        this.drawnMag[s] = this.trueMag[s] = EMPTY_SLOT_MAG;
      }
      this.blockCell[block] = null;
      this.freeBlocks.push(block);
      this.dirty(block * BLOCK, (block + 1) * BLOCK - 1);
    }
    entry.blocks = null;
    this.starCount -= entry.count;
    entry.count = 0;
    this.loaded.delete(entry);
  }

  private setHidden(modelKey: string, cell: string, index: number, hidden: boolean): void {
    if (modelKey !== this.model?.key) return;
    const entry = this.entries.get(cell);
    for (const block of entry?.blocks ?? []) for (let s = block * BLOCK; s < (block + 1) * BLOCK; s++) {
      if (this.slotIndex[s] !== index) continue;
      this.drawnMag[s] = hidden ? EMPTY_SLOT_MAG : this.trueMag[s];
      this.dirty(s, s);
    }
  }

  private reanchor(camera: Vector3): void {
    this.anchor.copy(camera);
    this.anchored = true;
    for (const entry of this.loaded) for (const block of entry.blocks ?? []) for (let s = block * BLOCK; s < (block + 1) * BLOCK; s++) {
      this.positions[s * 3] = this.helio[s * 3] - camera.x;
      this.positions[s * 3 + 1] = this.helio[s * 3 + 1] - camera.y;
      this.positions[s * 3 + 2] = this.helio[s * 3 + 2] - camera.z;
    }
    this.fullUpload = true;
  }

  private dirty(from: number, to: number): void {
    this.dirtyFrom = Math.min(this.dirtyFrom, from);
    this.dirtyTo = Math.max(this.dirtyTo, to);
  }

  private upload(): void {
    if (!this.fullUpload && this.dirtyTo < 0) return;
    const geometry = this.points.geometry;
    for (const [name, size] of [["position", 3], ["absMag", 1], ["starColor", 3], ["radiusPc", 1]] as const) {
      const attribute = geometry.getAttribute(name) as BufferAttribute;
      attribute.clearUpdateRanges();
      if (name === "position" && this.fullUpload) {
        attribute.needsUpdate = true;
        continue;
      }
      if (this.dirtyTo < 0) continue;
      attribute.addUpdateRange(this.dirtyFrom * size, (this.dirtyTo - this.dirtyFrom + 1) * size);
      attribute.needsUpdate = true;
    }
    this.fullUpload = false;
    this.dirtyFrom = Infinity;
    this.dirtyTo = -1;
  }

  private clear(): void {
    for (const entry of [...this.loaded]) this.unload(entry);
    this.stale.clear();
    this.entries.clear();
    this.wanted = [];
    for (const list of this.levelLists) list.length = 0;
    this.levelCamera.fill(Number.NaN);
    this.loadMag = Number.NaN;
    this.effectiveMag = Number.NaN;
    this.anchored = false;
  }
}
