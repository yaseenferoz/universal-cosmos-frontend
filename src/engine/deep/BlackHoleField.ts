import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Group, LineBasicMaterial, LineSegments, MathUtils, Mesh, MeshBasicMaterial,
  NormalBlending, Points, SphereGeometry, Vector3, type PerspectiveCamera, type ShaderMaterial,
} from "three";
import { CRITICAL_IMPACT, schwarzschildRadiusPc, skyBasis, blackHolePosition, type BlackHole, type BlackHoleCatalog } from "../../data/deep/blackHoles";
import type { Quality } from "../../types/celestial";
import type { DiskView, LensView } from "../core/lensPass";
import { LabelPool } from "../stars/LabelPool";
import { createStarMaterial } from "../stars/StarCloud";
import { blackbodyLinearRgbFast } from "../stars/stellarPhysics";
import { buildDiskOffsets, DISK_OUTER, DISK_ROWS } from "./accretionDisk";
import { BinaryCompanion } from "./binaryCompanions";
import { BlackHoleJet, jetAxis } from "./blackHoleJet";
import { M87_CORE, NUCLEAR_CLUSTER, sampleCoreStars, YOUNG_NUCLEAR_STARS, type CorePopulation } from "./coreStars";
import { buildLensTable, MIN_OBSERVER_RADIUS } from "./lensing";
import { orbitNormal, sStarAppearance, sStarLoop, sStarOffset, sStarPath, type SStarPath } from "./sStarOrbits";

/** Table resolution for the lens pass. */
const LENS_TABLE_SIZE = 768;
/** Beyond this many Schwarzschild radii no bending is visible at any screen size (the Einstein ring is under a pixel). */
const LENS_MAX_RADII = 5e7;
/** Rebuild the table when the camera's distance changes by this factor (or the focal length by 10%). */
const LENS_REBUILD = 1.004;
/** Illustrative core stars drawn per quality, and how close (pc) the camera must be. */
const CORE_STARS: Record<Quality, number> = { low: 6000, medium: 16_000, high: 32_000, auto: 16_000 };
/** S-stars show within this distance of Sgr A* (pc); orbit lines from 1,600 to 80,000 AU. */
const S_STARS_WITHIN_PC = 3;
const ORBITS_FROM_PC = 0.008;
const ORBITS_FULL_PC = 0.03;
/**
 * Glare of the stars drawn here: small, because the lens pass bends the rendered image and a
 * large glare halo (which forms in the eye or camera, after the light is bent) would be smeared
 * into long arcs. Point images stay points, magnified in brightness.
 */
const GLOW_LIMIT = 0.45;
const S_STAR_LABELS = 10;
/** Companion stars' labels use keys from here up (S-stars use their index). */
const COMPANION_KEY = 1000;
/**
 * The illustrative disk around Sagittarius A* is tilted like the clockwise disk of young stars
 * around it (i = 130°, Ω = 96°, Yelda et al. 2014); its real orientation is not measured.
 */
const SGR_A_DISK = { iDeg: 130, nodeDeg: 96 };
/** Illustrative peak gas temperature (K) and brightness of the disks. */
const DISK_LOOK = { supermassive: { temperatureK: 3600, gain: 0.95 }, stellar: { temperatureK: 9000, gain: 0.8 } } as const;
/** The disk fades in as it grows from 3 to 10 pixels across. */
const DISK_FADE_PX = [3, 10] as const;
/** M87's jet is drawn within this distance (pc); farther, it is under a few pixels long. */
const JET_WITHIN_PC = 3e6;
const JET_BRIGHTNESS = 0.5;
/** Up close (in Schwarzschild radii) the jet is dimmed, so the disk and shadow stay in view. */
const JET_DIM_RS = [300, 1e5] as const;

interface Site {
  hole: BlackHole;
  heliocentric: Vector3;
  rsPc: number;
  /** Labelled within this distance (pc), or when selected or focused. */
  labelReachPc: number;
  /** Illustrative surrounding stars (supermassive black holes only). */
  core: { model: CorePopulation; young: boolean; showWithinPc: number; seed: number } | null;
  coreStars: Points<BufferGeometry, ShaderMaterial> | null;
  holder: Group;
  companion: BinaryCompanion | null;
  /** The illustrative accretion disk's rotation axis (engine axes), if this black hole is fed. */
  disk: { normal: Vector3; axisU: Vector3; axisV: Vector3; temperatureK: number; gain: number } | null;
  jet: BlackHoleJet | null;
}

export interface BlackHoleFieldOptions {
  labelRoot: HTMLElement;
  signal: AbortSignal;
  quality: Quality;
  onSelect: (index: number) => void;
  onOpen: (index: number) => void;
}

/**
 * The black holes: their positions, the S-stars on their measured orbits around Sagittarius A*,
 * the companion stars of the stellar-mass ones on theirs, illustrative surrounding stars, disks
 * and M87's jet, labels, picking and the lens the output pass draws. A black sphere the size of
 * the shadow stands in where the lens pass is unavailable (no disk is drawn then).
 */
export class BlackHoleField {
  readonly group = new Group();
  private readonly sites: Site[];
  private readonly origin = new Vector3();
  private readonly starMaterial = createStarMaterial();
  private readonly coreMaterial = createStarMaterial();
  private readonly companionMaterial = createStarMaterial();
  private readonly companionSphere = new SphereGeometry(1, 48, 24);
  private readonly sGroup = new Group();
  private readonly sPaths: SStarPath[] = [];
  private readonly sPositions: Float32Array;
  private readonly sPoints: Points<BufferGeometry, ShaderMaterial> | null = null;
  private readonly orbits: LineSegments<BufferGeometry, LineBasicMaterial> | null = null;
  private readonly sSite: number;
  private readonly fallback: Mesh<SphereGeometry, MeshBasicMaterial>;
  private readonly labels: LabelPool;
  private readonly starLabels: LabelPool;
  private labelKeys: number[] = [];
  private starLabelKeys: number[] = [];
  private selected: number | null = null;
  private focused: number | null = null;
  private quality: Quality;
  private jd = 0;
  private readonly lens: LensView = { direction: new Vector3(), shadow: 0, reach: 0, values: new Float32Array(LENS_TABLE_SIZE), version: 0, pixelAngle: 0, disk: null };
  private readonly disk: DiskView = { normal: new Vector3(), axisU: new Vector3(), axisV: new Vector3(), observerRadius: Number.NaN, temperatureK: 6000, gain: 1, offsets: new Float32Array(DISK_ROWS), version: 0 };
  private disksShown = true;
  private lensRadius = 0;
  private lensFocal = 0;
  private lensSite = -1;
  private readonly scratch = new Vector3();
  private readonly screenPoint = new Vector3();
  private readonly forward = new Vector3();

  constructor(private readonly catalog: BlackHoleCatalog, hostDistance: (host: string) => { distancePc: number; radiusPc: number } | null,
    options: BlackHoleFieldOptions) {
    this.quality = options.quality;
    this.starMaterial.uniforms.glowLimit.value = GLOW_LIMIT;
    this.coreMaterial.uniforms.glowLimit.value = GLOW_LIMIT;
    this.companionMaterial.uniforms.glowLimit.value = GLOW_LIMIT;
    this.sites = catalog.blackHoles.map((hole, index) => {
      const host = hole.host === "milky-way" ? null : hostDistance(hole.host);
      const holder = new Group();
      holder.name = `black-hole-${hole.id}`;
      this.group.add(holder);
      const milkyWay = hole.host === "milky-way";
      const stellar = hole.kind === "stellar";
      const rsPc = schwarzschildRadiusPc(hole.massSolar);
      const companion = hole.companion && hole.orbit
        ? new BinaryCompanion(hole, hole.companion, hole.orbit, this.companionMaterial, this.companionSphere) : null;
      if (companion) holder.add(companion.group);
      const jet = hole.jet ? new BlackHoleJet(jetAxis(hole, hole.jet), rsPc) : null;
      if (jet) holder.add(jet.mesh);
      return {
        hole, heliocentric: new Vector3(...blackHolePosition(hole, host?.distancePc)), rsPc,
        labelReachPc: milkyWay ? 3000 : Math.max(3000, (host?.radiusPc ?? 20_000) * 10),
        core: stellar ? null : milkyWay
          ? { model: NUCLEAR_CLUSTER, young: true, showWithinPc: 300, seed: 9101 + index }
          : { model: M87_CORE, young: false, showWithinPc: 600, seed: 9101 + index },
        coreStars: null, holder, companion, jet,
        disk: hole.accreting ? diskFor(hole, companion) : null,
      };
    });
    this.sSite = this.sites.findIndex((site) => site.hole.host === "milky-way" && site.hole.kind === "supermassive");
    const sgr = this.sites[this.sSite];
    this.sPositions = new Float32Array(catalog.sStars.length * 3);
    if (sgr && catalog.sStars.length > 0) {
      const basis = skyBasis(sgr.hole.raDeg, sgr.hole.decDeg);
      const absMag = new Float32Array(catalog.sStars.length), colors = new Float32Array(catalog.sStars.length * 3);
      const loops: Float32Array[] = [];
      catalog.sStars.forEach((orbit, i) => {
        const path = sStarPath(orbit, basis, sgr.hole.distancePc);
        this.sPaths.push(path);
        const look = sStarAppearance(orbit, sgr.hole.distancePc);
        absMag[i] = look.absMagV;
        blackbodyLinearRgbFast(look.temperatureK, colors, i * 3);
        loops.push(sStarLoop(path, 256));
      });
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", new BufferAttribute(this.sPositions, 3));
      geometry.setAttribute("absMag", new BufferAttribute(absMag, 1));
      geometry.setAttribute("starColor", new BufferAttribute(colors, 3));
      geometry.setAttribute("radiusPc", new BufferAttribute(new Float32Array(catalog.sStars.length), 1));
      this.sPoints = new Points(geometry, this.starMaterial);
      this.sPoints.frustumCulled = false;
      // Each loop as segments (one draw call for all orbits).
      const segments = new Float32Array(loops.reduce((sum, loop) => sum + loop.length * 2, 0));
      let o = 0;
      for (const loop of loops) {
        const n = loop.length / 3;
        for (let s = 0; s < n; s++) {
          const t = (s + 1) % n;
          segments.set(loop.subarray(s * 3, s * 3 + 3), o);
          segments.set(loop.subarray(t * 3, t * 3 + 3), o + 3);
          o += 6;
        }
      }
      const orbitGeometry = new BufferGeometry();
      orbitGeometry.setAttribute("position", new BufferAttribute(segments, 3));
      this.orbits = new LineSegments(orbitGeometry, new LineBasicMaterial({
        color: 0x8fb8ff, transparent: true, opacity: 0, blending: AdditiveBlending, depthTest: false, depthWrite: false,
      }));
      this.orbits.frustumCulled = false;
      this.sGroup.add(this.orbits, this.sPoints);
      this.sGroup.visible = false;
      sgr.holder.add(this.sGroup);
    }
    this.fallback = new Mesh(new SphereGeometry(1, 48, 24), new MeshBasicMaterial({
      color: 0x000000, transparent: true, blending: NormalBlending, depthTest: false, depthWrite: false,
    }));
    // Drawn over everything else, where the shadow is.
    this.fallback.renderOrder = 1e9;
    this.fallback.visible = false;
    this.fallback.frustumCulled = false;
    this.group.add(this.fallback);
    this.group.name = "black-holes";
    this.labels = new LabelPool(options.labelRoot, Math.max(1, this.sites.length), "celestial-label star-label deep-label black-hole-label", options.signal, {
      select: options.onSelect, open: options.onOpen,
    });
    // An S-star's label selects Sagittarius A* (its panel describes the orbits); a companion's, its black hole.
    const owner = (key: number) => (key >= COMPANION_KEY ? key - COMPANION_KEY : this.sSite);
    this.starLabels = new LabelPool(options.labelRoot, S_STAR_LABELS + 1, "celestial-label star-label s-star-label", options.signal, {
      select: (key) => { if (owner(key) >= 0) options.onSelect(owner(key)); },
      open: (key) => { if (owner(key) >= 0) options.onOpen(owner(key)); },
    });
  }

  get count(): number {
    return this.sites.length;
  }

  /** Show or hide the illustrative accretion disks. */
  setDisks(shown: boolean): void {
    this.disksShown = shown;
  }

  setQuality(quality: Quality): void {
    if (quality === this.quality) return;
    this.quality = quality;
    // Rebuilt at the new size when next needed.
    for (const site of this.sites) this.dropCore(site);
  }

  rebase(origin: Vector3): void {
    this.origin.copy(origin);
    for (const site of this.sites) site.holder.position.copy(site.heliocentric).sub(origin);
  }

  select(index: number | null): void {
    this.selected = index;
  }

  setFocus(index: number | null): void {
    this.focused = index;
  }

  heliocentric(index: number, target = new Vector3()): Vector3 | null {
    const site = this.sites[index];
    return site ? target.copy(site.heliocentric) : null;
  }

  localPosition(index: number, target = new Vector3()): Vector3 | null {
    return this.heliocentric(index, target)?.sub(this.origin) ?? null;
  }

  /** Schwarzschild radius, parsecs. */
  radiusPc(index: number): number {
    return this.sites[index]?.rsPc ?? 1e-6;
  }

  /** The companion star's offset from its black hole (pc, engine axes) now, if it has one. */
  companionOffset(index: number): Vector3 | null {
    return this.sites[index]?.companion?.offset ?? null;
  }

  private dropCore(site: Site): void {
    if (!site.coreStars) return;
    site.holder.remove(site.coreStars);
    site.coreStars.geometry.dispose();
    site.coreStars = null;
  }

  private buildCore(site: Site): void {
    if (!site.core) return;
    const sample = sampleCoreStars(site.core.model, CORE_STARS[this.quality], site.core.seed, site.core.young ? YOUNG_NUCLEAR_STARS : undefined);
    const colors = new Float32Array(sample.count * 3);
    for (let i = 0; i < sample.count; i++) blackbodyLinearRgbFast(sample.temperatureK[i], colors, i * 3);
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(sample.positions, 3));
    geometry.setAttribute("absMag", new BufferAttribute(sample.absMag, 1));
    geometry.setAttribute("starColor", new BufferAttribute(colors, 3));
    geometry.setAttribute("radiusPc", new BufferAttribute(new Float32Array(sample.count), 1));
    site.coreStars = new Points(geometry, this.coreMaterial);
    site.coreStars.frustumCulled = false;
    site.holder.add(site.coreStars);
  }

  /**
   * Per frame: S-star positions for `jd`, which surroundings show, star uniforms, the fallback
   * shadow. `exposureMag` is the deep sky's auto-exposure (negative inside a galaxy, where
   * thousands of stars would otherwise all be glare).
   */
  update(camera: PerspectiveCamera, jd: number, focalPx: number, pixelRatio: number, magnitudeLimit: number, exposureMag: number,
    skyVisibility: number, lensDrawn: boolean): void {
    const eye = camera.position;
    for (const material of [this.starMaterial, this.coreMaterial, this.companionMaterial]) {
      material.uniforms.magnitudeLimit.value = magnitudeLimit + Math.min(0, exposureMag);
      material.uniforms.skyVisibility.value = skyVisibility;
      material.uniforms.pixelRatio.value = pixelRatio;
      material.uniforms.focalPx.value = focalPx;
    }
    this.sites.forEach((site) => {
      const distance = site.holder.position.distanceTo(eye);
      if (site.core) {
        const show = distance < site.core.showWithinPc;
        if (show && !site.coreStars) this.buildCore(site);
        else if (!show && distance > site.core.showWithinPc * 1.5) this.dropCore(site);
        if (site.coreStars) site.coreStars.visible = show;
      }
      if (site.companion) {
        const local = this.scratch.copy(site.companion.offset).add(site.holder.position);
        site.companion.update(jd, distance, local.distanceTo(eye), focalPx);
      }
      site.jet?.setBrightness(distance < JET_WITHIN_PC
        ? JET_BRIGHTNESS * (0.2 + 0.8 * MathUtils.smoothstep(distance / site.rsPc, JET_DIM_RS[0], JET_DIM_RS[1])) : 0);
    });
    const sgr = this.sites[this.sSite];
    if (sgr && this.sPoints) {
      const distance = sgr.holder.position.distanceTo(eye);
      this.sGroup.visible = distance < S_STARS_WITHIN_PC;
      if (this.sGroup.visible && jd !== this.jd) {
        this.jd = jd;
        for (let i = 0; i < this.sPaths.length; i++) sStarOffset(this.sPaths[i], jd, this.sPositions, i * 3);
        this.sPoints.geometry.getAttribute("position").needsUpdate = true;
      }
      // Orbits are seen from outside them: faded out close in (inside them all) and far away.
      if (this.orbits) this.orbits.material.opacity = 0.28 * MathUtils.smoothstep(distance, ORBITS_FROM_PC, ORBITS_FULL_PC)
        * (1 - MathUtils.smoothstep(distance, 0.08, 0.4));
    }
    // Without the lens pass: a black sphere whose apparent size is the shadow's.
    const nearest = this.nearest(eye);
    this.fallback.visible = !lensDrawn && nearest !== null;
    if (nearest) {
      const site = this.sites[nearest.index];
      const radii = Math.max(nearest.radii, MIN_OBSERVER_RADIUS);
      this.fallback.position.copy(site.holder.position);
      this.fallback.scale.setScalar(CRITICAL_IMPACT * Math.sqrt(1 - 1 / radii) * site.rsPc);
    }
  }

  /** The black hole nearest the camera in its Schwarzschild radii, if any is close enough to bend light visibly. */
  private nearest(eye: Vector3): { index: number; radii: number } | null {
    let best: { index: number; radii: number } | null = null;
    for (let index = 0; index < this.sites.length; index++) {
      const site = this.sites[index];
      const radii = site.holder.position.distanceTo(eye) / site.rsPc;
      if (radii < LENS_MAX_RADII && (!best || radii < best.radii)) best = { index, radii };
    }
    return best;
  }

  /** What the output pass needs to bend light around the nearest black hole this frame, or null. */
  lensView(camera: PerspectiveCamera, focalPx: number): LensView | null {
    const nearest = this.nearest(camera.position);
    if (!nearest) return null;
    const site = this.sites[nearest.index];
    const radii = Math.max(nearest.radii, MIN_OBSERVER_RADIUS);
    const lens = this.lens;
    if (nearest.index !== this.lensSite || Math.abs(Math.log(radii / this.lensRadius)) > Math.log(LENS_REBUILD)
      || Math.abs(focalPx / this.lensFocal - 1) > 0.1) {
      const table = buildLensTable(radii, focalPx, LENS_TABLE_SIZE, lens.values);
      lens.shadow = table.shadow;
      lens.reach = table.reach;
      lens.version++;
      this.lensRadius = radii;
      this.lensFocal = focalPx;
      this.lensSite = nearest.index;
    }
    // Toward the black hole in camera space (double precision on the CPU).
    lens.direction.copy(site.holder.position).sub(camera.position).transformDirection(camera.matrixWorldInverse);
    lens.pixelAngle = 1 / Math.max(focalPx, 1);
    lens.disk = this.diskView(site, radii, focalPx, camera);
    return lens;
  }

  /** The illustrative disk around this black hole as the lens pass draws it, or null when hidden or too small to see. */
  private diskView(site: Site, radii: number, focalPx: number, camera: PerspectiveCamera): DiskView | null {
    if (!site.disk || !this.disksShown) return null;
    const px = Math.asin(Math.min(1, DISK_OUTER / radii)) * focalPx;
    const fade = MathUtils.smoothstep(px, DISK_FADE_PX[0], DISK_FADE_PX[1]);
    if (fade <= 0) return null;
    const disk = this.disk;
    // Rebuilt with the lens table (the camera's distance changed).
    if (this.lensRadius !== disk.observerRadius) {
      buildDiskOffsets(this.lensRadius, DISK_ROWS, disk.offsets);
      disk.observerRadius = this.lensRadius;
      disk.version++;
    }
    disk.normal.copy(site.disk.normal).transformDirection(camera.matrixWorldInverse);
    disk.axisU.copy(site.disk.axisU).transformDirection(camera.matrixWorldInverse);
    disk.axisV.copy(site.disk.axisV).transformDirection(camera.matrixWorldInverse);
    disk.temperatureK = site.disk.temperatureK;
    disk.gain = site.disk.gain * fade;
    return disk;
  }

  private screen(local: Vector3, camera: PerspectiveCamera, width: number, height: number): { x: number; y: number } | null {
    const forward = camera.getWorldDirection(this.forward);
    if (this.screenPoint.copy(local).sub(camera.position).dot(forward) <= 0) return null;
    const p = this.screenPoint.copy(local).project(camera);
    if (Math.abs(p.x) > 1.05 || Math.abs(p.y) > 1.05) return null;
    return { x: ((p.x + 1) * width) / 2, y: ((1 - p.y) * height) / 2 };
  }

  /** A black hole within a few pixels of the click (CSS px), with its distance in pixels. */
  pick(x: number, y: number, camera: PerspectiveCamera, width: number, height: number): { index: number; px: number } | null {
    let best: { index: number; px: number } | null = null;
    for (let index = 0; index < this.sites.length; index++) {
      const site = this.sites[index];
      if (site.holder.position.distanceTo(camera.position) > site.labelReachPc && this.selected !== index && this.focused !== index) continue;
      const at = this.screen(site.holder.position, camera, width, height);
      if (!at) continue;
      const px = Math.hypot(at.x - x, at.y - y);
      if (px < 14 && (!best || px < best.px)) best = { index, px };
    }
    return best;
  }

  chooseLabels(camera: PerspectiveCamera, width: number, height: number): void {
    const eye = camera.position;
    this.labelKeys = this.sites.map((_, index) => index).filter((index) => {
      const site = this.sites[index];
      const within = site.holder.position.distanceTo(eye) < site.labelReachPc || this.selected === index || this.focused === index;
      return within && this.screen(site.holder.position, camera, width, height) !== null;
    });
    this.labels.assign(this.labelKeys.map((key) => ({ key, text: this.sites[key].hole.names[0], selected: this.selected === key })));
    // The S-stars nearest the camera that are in view.
    const sgr = this.sites[this.sSite];
    const local = this.scratch;
    const ranked: { key: number; distance: number }[] = [];
    if (sgr && this.sGroup.visible && sgr.holder.position.distanceTo(eye) < 0.3)
      for (let i = 0; i < this.sPaths.length; i++) {
        local.set(this.sPositions[i * 3], this.sPositions[i * 3 + 1], this.sPositions[i * 3 + 2]).add(sgr.holder.position);
        if (this.screen(local, camera, width, height)) ranked.push({ key: i, distance: local.distanceTo(eye) });
      }
    ranked.sort((a, b) => a.distance - b.distance);
    this.starLabelKeys = ranked.slice(0, S_STAR_LABELS).map((entry) => entry.key);
    // The companion star of the nearest stellar-mass black hole, once its orbit shows.
    const companion = this.nearestCompanion(eye);
    if (companion !== null && this.companionScreen(companion, camera, width, height)) this.starLabelKeys.push(COMPANION_KEY + companion);
    this.starLabels.assign(this.starLabelKeys.map((key) => ({
      key, text: key >= COMPANION_KEY ? this.sites[key - COMPANION_KEY].companion!.companion.name : this.catalog.sStars[key].name, selected: false,
    })));
  }

  private nearestCompanion(eye: Vector3): number | null {
    let best: number | null = null, bestRatio = Infinity;
    this.sites.forEach((site, index) => {
      if (!site.companion) return;
      const ratio = site.holder.position.distanceTo(eye) / site.companion.separationPc;
      if (ratio < 200 && ratio < bestRatio) { best = index; bestRatio = ratio; }
    });
    return best;
  }

  private companionScreen(index: number, camera: PerspectiveCamera, width: number, height: number): { x: number; y: number } | null {
    const site = this.sites[index];
    if (!site?.companion) return null;
    return this.screen(this.scratch.copy(site.companion.offset).add(site.holder.position), camera, width, height);
  }

  positionLabels(camera: PerspectiveCamera, width: number, height: number, covered?: (x: number, y: number, textLength: number) => boolean): void {
    this.labels.place((key) => {
      const site = this.sites[key];
      return site ? this.screen(site.holder.position, camera, width, height) : null;
    }, covered);
    const sgr = this.sites[this.sSite];
    this.starLabels.place((key) => {
      if (key >= COMPANION_KEY) return this.companionScreen(key - COMPANION_KEY, camera, width, height);
      if (!sgr || !this.sGroup.visible) return null;
      const local = this.scratch.set(this.sPositions[key * 3], this.sPositions[key * 3 + 1], this.sPositions[key * 3 + 2]).add(sgr.holder.position);
      return this.screen(local, camera, width, height);
    }, covered);
  }

  hideLabels(): void {
    this.labels.assign([]);
    this.starLabels.assign([]);
  }

  dispose(): void {
    for (const site of this.sites) {
      this.dropCore(site);
      site.companion?.dispose();
      site.jet?.dispose();
    }
    this.companionMaterial.dispose();
    this.companionSphere.dispose();
    this.sPoints?.geometry.dispose();
    this.orbits?.geometry.dispose();
    this.orbits?.material.dispose();
    this.starMaterial.dispose();
    this.coreMaterial.dispose();
    this.fallback.geometry.dispose();
    this.fallback.material.dispose();
    this.group.clear();
  }
}

/** The illustrative disk's orientation and look for a black hole that is being fed. */
function diskFor(hole: BlackHole, companion: BinaryCompanion | null): Site["disk"] {
  const look = DISK_LOOK[hole.kind];
  let normal: Vector3 | null = null;
  // M87*: spinning with its jet, the spin pointing away from Earth (Event Horizon Telescope 2019).
  if (hole.jet) normal = new Vector3(...jetAxis(hole, hole.jet)).negate();
  // Cygnus X-1: in the plane of its companion's orbit.
  else if (companion) normal = companion.normal.clone();
  else if (hole.host === "milky-way") {
    const path = sStarPath({ aArcsec: 1, e: 0, iDeg: SGR_A_DISK.iDeg, nodeDeg: SGR_A_DISK.nodeDeg, periDeg: 0, tPeriYear: 2000, periodYear: 1 },
      skyBasis(hole.raDeg, hole.decDeg), 1);
    normal = new Vector3(...orbitNormal(path));
  }
  if (!normal) return null;
  normal.normalize();
  const axisU = new Vector3().crossVectors(normal, Math.abs(normal.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0)).normalize();
  return { normal, axisU, axisV: new Vector3().crossVectors(normal, axisU), temperatureK: look.temperatureK, gain: look.gain };
}
