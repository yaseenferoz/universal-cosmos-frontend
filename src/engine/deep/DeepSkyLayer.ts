import { Group, MathUtils, Matrix3, Matrix4, Vector3, type Object3D, type PerspectiveCamera, type WebGLRenderer } from "three";
import { deepDisplayName, MILKY_WAY_REF, sameDeep, type DeepRef, type DeepSkyCatalog } from "../../data/deep/deepSky";
import { galaxyDistancePc } from "../../data/deep/galaxies";
import { MILKY_WAY, milkyWayFrame } from "../../data/deep/milkyWay";
import type { Quality } from "../../types/celestial";
import type { LensView } from "../core/lensPass";
import { LabelPool } from "../stars/LabelPool";
import { DeepVolumes, type GalaxyVolumeSpec, type NebulaVolumeSpec } from "./DeepVolumes";
import { displayLuminosity, insideGalaxyExposureMag, NEBULA_SURFACE_BRIGHTNESS, REFERENCE_PIXEL_SR } from "./deepPhotometry";
import { BlackHoleField } from "./BlackHoleField";
import { ClusterField } from "./ClusterField";
import { CosmicWebField, type CosmicWebStatus } from "./CosmicWebField";
import { GalaxyField, galaxyShapes, MAX_DETAILED } from "./GalaxyField";
import { GalaxyStars, RESOLVED_LIGHT_SHARE, resolveFade, type ResolvedGalaxy } from "./GalaxyStars";
import { ARCHETYPE, GalaxyMaps } from "./galaxyMaps";
import { bulgeScaledIntegral, bulgeShape, diskHeights, milkyWayHeights } from "./galaxyModel";
import { NebulaField, nebulaSeed } from "./NebulaField";
import { PulsarField } from "./PulsarField";
import { nebulaShaderKind } from "./nebulaShaders";
import { createNoiseVolume } from "./noiseVolume";
import { catalogueGalaxyStarDensity, milkyWayStarDensity, type GalaxyStarDensity } from "../stars/procedural/galaxyDensity";

const GALAXY_LABELS = 14;
const NEBULA_LABELS = 10;
const CLUSTER_LABELS = 10;
/** A click this close (CSS px) to a black-hole or pulsar marker picks it ahead of the stars. */
const MARKER_HIT_PX = 5;
/** Clusters this large on screen get a deeper sample of faint members, per quality. */
const CLUSTER_DETAIL_PX = 25;
const CLUSTER_DETAIL_COUNT: Record<Quality, number> = { low: 1, medium: 2, high: 4, auto: 2 };
/** Survey designations (no popular or historical name) are labelled only when large. */
const SURVEY_NAME = /^(PN|WISE|G\d|RCW|LBN|Sh2|SNR|RX|MSH|PKS|UBC|UPK|Theia|CWNU|HSC|OCSN|CWWDL|FSR|LP|Gulliver|COIN|LISC|Kronberger|Teutsch|Juchert|OC\s|UFMG|Loden|Alessi|DBSB|BH\s|ESO)/;
/** Apparent radius (CSS px) at which a sprite starts handing over to a volume, and is fully replaced. */
const VOLUME_FROM_PX = 36;
const VOLUME_FULL_PX = 80;
/** The Milky Way model replaces the photographic sky beyond about this distance from the Sun (pc). */
export const MILKY_WAY_MODEL_FROM_PC = 600;
export const MILKY_WAY_MODEL_FULL_PC = 2500;
/**
 * Out among the cosmic web the exposure meters on its light (magnitudes): the long-exposure gain
 * that brings out lone galaxies would turn a sky full of them into a uniform glow.
 */
export const WEB_EXPOSURE_MAG = 4;
/**
 * Beyond this distance from the Sun (pc) no star of the Milky Way's clusters can reach the
 * drawing limit (V ≤ 13 at most: their brightest members, M_V ≈ −10, are fainter by 400 kpc, and
 * the farthest globular clusters are about 120 kpc out), so their points are skipped.
 */
const CLUSTER_STARS_UNSEEN_PC = 2e6;
/** Procedural stars fill a galaxy while the camera is within this many of its radii of its centre. */
export const PROCEDURAL_STARS_RADII = 1.5;
/** Galaxy star models kept for quick returns. */
const STAR_MODEL_CACHE = 4;

export interface DeepSkyLayerOptions {
  renderer: WebGLRenderer;
  /** Compile a new object's shaders without holding up frames (resolves once they are linked). */
  prepare?: (object: Object3D) => Promise<void>;
  quality: Quality;
  mobile: boolean;
  labelRoot: HTMLElement;
  signal: AbortSignal;
  onSelect: (ref: DeepRef) => void;
  onOpen: (ref: DeepRef) => void;
}

/** Fraction of the photographic sky (seen from the Sun) to keep at this distance from the Sun. */
export function photographicSkyWeight(distanceFromSunPc: number): number {
  return 1 - MathUtils.smoothstep(distanceFromSunPc, 300, 1500);
}

/**
 * Galaxies, nebulae and the Milky Way model for the star map: sprites for everything, a few
 * ray-marched volumes for what is large on screen, labels and picking. Positions are kept
 * relative to the stellar engine's floating origin.
 */
export class DeepSkyLayer {
  readonly group = new Group();
  private readonly maps: GalaxyMaps;
  private readonly noise = createNoiseVolume();
  private readonly volumes: DeepVolumes;
  /** Illustrative resolved stars for the galaxy that fills the view. */
  private readonly resolvedStars: GalaxyStars;
  private galaxies: GalaxyField;
  private nebulae: NebulaField | null = null;
  private clusters: ClusterField | null = null;
  private blackHoles: BlackHoleField | null = null;
  private blackHoleDisks = true;
  private pulsars: PulsarField | null = null;
  private pulsarsShown = false;
  /** Survey galaxies and the ΛCDM model beyond the catalogued ones. */
  private readonly web: CosmicWebField;
  private readonly labelRoot: HTMLElement;
  private readonly signal: AbortSignal;
  private readonly onSelect: (ref: DeepRef) => void;
  private readonly onOpen: (ref: DeepRef) => void;
  private readonly clusterLabels: LabelPool;
  private clusterLabelKeys: number[] = [];
  private chosenClusters: number[] = [];
  private quality: Quality;
  private readonly mobile: boolean;
  private catalog: DeepSkyCatalog | null = null;
  private readonly origin = new Vector3();
  private readonly frame = milkyWayFrame();
  private readonly mapTexels: [number, number];
  private readonly galaxyLabels: LabelPool;
  private readonly nebulaLabels: LabelPool;
  private galaxyLabelKeys: number[] = [];
  private nebulaLabelKeys: number[] = [];
  private selected: DeepRef | null = null;
  private focused: DeepRef | null = null;
  private chosenGalaxies: number[] = [];
  private chosenNebulae: number[] = [];
  /** The catalogued galaxy nearest the camera in units of its radius (updated with the volume choice). */
  private closestGalaxy = -1;
  private closestRadii = Infinity;
  private milkyWayStars: GalaxyStarDensity | null = null;
  private readonly galaxyStars = new Map<number, GalaxyStarDensity>();
  private lastChoice = -Infinity;
  private exposure = 0;
  private exposureGoal = 0;
  private milkyWayFade = 0;
  private magnitudeLimit = 6.5;
  private skyVisibility = 1;
  private readonly scratch = new Vector3();
  private readonly screenPoint = new Vector3();
  private readonly screenForward = new Vector3();
  /** Per galaxy 10^(-0.4 M_V): display luminosity is this times displayLuminosity(0, limit). */
  private galaxyLuminosityUnits = new Float32Array(0);
  /** galaxyAppearance's result (reused: the label and pick passes visit ~44,000 galaxies). */
  private readonly look = { rho: 0, flux: 0 };

  constructor(options: DeepSkyLayerOptions) {
    this.mobile = options.mobile;
    const compact = options.mobile || options.quality === "low";
    this.maps = new GalaxyMaps(compact);
    this.mapTexels = [compact ? 256 : 512, compact ? 1024 : 2048];
    this.volumes = new DeepVolumes(this.maps.atlas, this.maps.milkyWay, this.mapTexels, this.noise);
    this.volumes.setQuality(options.quality);
    this.galaxies = new GalaxyField(null, galaxyShapes(null), this.maps.atlas, this.maps.milkyWay, this.mapTexels);
    this.resolvedStars = new GalaxyStars(options.quality, options.mobile);
    this.web = new CosmicWebField(options.quality, options.mobile, options.prepare);
    this.group.add(this.web.group, this.galaxies.points, this.volumes.group, this.resolvedStars.points);
    this.group.name = "deep-sky";
    this.galaxyLabels = new LabelPool(options.labelRoot, GALAXY_LABELS, "celestial-label star-label deep-label galaxy-label", options.signal, {
      select: (key) => options.onSelect(this.galaxyRef(key)),
      open: (key) => options.onOpen(this.galaxyRef(key)),
    });
    this.nebulaLabels = new LabelPool(options.labelRoot, NEBULA_LABELS, "celestial-label star-label deep-label nebula-label", options.signal, {
      select: (key) => options.onSelect({ kind: "nebula", index: key }),
      open: (key) => options.onOpen({ kind: "nebula", index: key }),
    });
    this.clusterLabels = new LabelPool(options.labelRoot, CLUSTER_LABELS, "celestial-label star-label deep-label cluster-label", options.signal, {
      select: (key) => options.onSelect({ kind: "cluster", index: key }),
      open: (key) => options.onOpen({ kind: "cluster", index: key }),
    });
    this.quality = options.quality;
    this.labelRoot = options.labelRoot;
    this.signal = options.signal;
    this.onSelect = options.onSelect;
    this.onOpen = options.onOpen;
  }

  get ready(): boolean {
    return this.catalog !== null;
  }

  /** Auto-exposure, magnitudes: brighter far from any large galaxy, darker close to or inside one. */
  get exposureMag(): number {
    return this.exposure;
  }

  private galaxyRef(key: number): DeepRef {
    return key === this.galaxies.milkyWayIndex ? MILKY_WAY_REF : { kind: "galaxy", index: key };
  }

  private galaxyIndex(ref: DeepRef): number | null {
    if (ref.kind === "milky-way") return this.galaxies.milkyWayIndex;
    if (ref.kind === "galaxy" && this.catalog && ref.index >= 0 && ref.index < this.catalog.galaxies.count) return ref.index;
    return null;
  }

  setCatalog(catalog: DeepSkyCatalog): void {
    if (this.catalog) return;
    this.catalog = catalog;
    this.galaxyLuminosityUnits = Float32Array.from(catalog.galaxies.absMagV, (absMag) => 10 ** (-0.4 * absMag));
    this.group.remove(this.galaxies.points);
    this.galaxies.dispose();
    this.galaxies = new GalaxyField(catalog.galaxies, galaxyShapes(catalog.galaxies), this.maps.atlas, this.maps.milkyWay, this.mapTexels);
    this.nebulae = new NebulaField(catalog.nebulae, this.noise);
    this.group.add(this.galaxies.points, this.nebulae.points);
    if (catalog.clusters.clusters.length > 0) {
      this.clusters = new ClusterField(catalog.clusters);
      this.group.add(this.clusters.group);
    }
    if (catalog.blackHoles.blackHoles.length > 0) {
      // A black hole in another galaxy sits at that galaxy's catalogued distance (see blackHolePosition).
      const host = (name: string) => {
        const index = catalog.galaxies.names.findIndex((names) => names.includes(name));
        return index < 0 ? null : { distancePc: galaxyDistancePc(catalog.galaxies, index), radiusPc: catalog.galaxies.radiusPc[index] };
      };
      this.blackHoles = new BlackHoleField(catalog.blackHoles, host, {
        labelRoot: this.labelRoot, signal: this.signal, quality: this.quality,
        onSelect: (index) => this.onSelect({ kind: "black-hole", index }),
        onOpen: (index) => this.onOpen({ kind: "black-hole", index }),
      });
      this.blackHoles.setDisks(this.blackHoleDisks);
      this.group.add(this.blackHoles.group);
    }
    if (catalog.pulsars.pulsars.length > 0) {
      this.pulsars = new PulsarField(catalog.pulsars, {
        labelRoot: this.labelRoot, signal: this.signal, quality: this.quality, mobile: this.mobile,
        onSelect: (index) => this.onSelect({ kind: "pulsar", index }),
        onOpen: (index) => this.onOpen({ kind: "pulsar", index }),
      });
      this.pulsars.setShown(this.pulsarsShown);
      this.group.add(this.pulsars.group);
    }
    this.rebase(this.origin);
    this.select(this.selected);
    this.setSkyVisibility(this.skyVisibility);
    this.lastChoice = -Infinity;
  }

  /** Show or hide the illustrative accretion disks around black holes. */
  setBlackHoleDisks(shown: boolean): void {
    this.blackHoleDisks = shown;
    this.blackHoles?.setDisks(shown);
  }

  /** Show or hide the ΛCDM model where no survey measured the galaxies. */
  setInferredWeb(shown: boolean): void {
    this.web.setInferredShown(shown);
  }

  /** The cosmic web's state for the interface (null while it is out of view and nothing loads). */
  get cosmicWeb(): CosmicWebStatus | null {
    const status = this.web.status;
    return status.fade > 0 || status.loading ? status : null;
  }

  /** Mark every pulsar (true), or only the selected and focused one. */
  setPulsarsShown(shown: boolean): void {
    this.pulsarsShown = shown;
    this.pulsars?.setShown(shown);
    this.lastChoice = -Infinity;
  }

  /** The focused pulsar's beams on screen (turns per second, and how many times slower than measured), while drawn. */
  get pulsarSpin(): { displayHz: number; slowdown: number } | null {
    return this.pulsars?.beaconSpin ?? null;
  }

  /** The focused pulsar's neutron star while its close-up is drawn (it hides labels behind it). */
  get pulsarDisk(): { center: Vector3; radiusPc: number } | null {
    return this.pulsars?.closeUpDisk ?? null;
  }

  setQuality(quality: Quality): void {
    this.quality = quality;
    this.volumes.setQuality(quality);
    this.resolvedStars.setQuality(quality);
    this.blackHoles?.setQuality(quality);
    this.pulsars?.setQuality(quality, this.mobile);
    this.web.setQuality(quality);
    this.lastChoice = -Infinity;
  }

  setMagnitudeLimit(limit: number): void {
    this.magnitudeLimit = limit;
  }

  /** Daylight or an atmosphere dims the deep sky like the stars (1 = space). */
  setSkyVisibility(visibility: number): void {
    this.skyVisibility = Math.max(0, visibility);
    this.galaxies.setVisibility(this.skyVisibility);
    this.nebulae?.setVisibility(this.skyVisibility);
    this.web.setVisibility(this.skyVisibility);
  }

  rebase(origin: Vector3): void {
    this.origin.copy(origin);
    this.galaxies.rebase(origin);
    this.web.rebase(origin);
    this.nebulae?.rebase(origin);
    this.clusters?.rebase(origin);
    this.blackHoles?.rebase(origin);
    this.pulsars?.rebase(origin);
  }

  /** The selected galaxy, nebula, cluster, black hole or pulsar (for the target reticle). */
  get selection(): DeepRef | null {
    return this.selected;
  }

  select(ref: DeepRef | null): void {
    this.selected = ref;
    this.galaxies.setHighlight(ref ? this.galaxyIndex(ref) : null);
    this.nebulae?.setHighlight(ref?.kind === "nebula" ? ref.index : null);
    this.clusters?.setHighlight(ref?.kind === "cluster" ? ref.index : null);
    this.blackHoles?.select(ref?.kind === "black-hole" ? ref.index : null);
    this.pulsars?.select(ref?.kind === "pulsar" ? ref.index : null);
  }

  setFocus(ref: DeepRef | null): void {
    this.focused = ref;
    this.blackHoles?.setFocus(ref?.kind === "black-hole" ? ref.index : null);
    this.pulsars?.setFocus(ref?.kind === "pulsar" ? ref.index : null);
  }

  /** Heliocentric position, parsecs. */
  heliocentric(ref: DeepRef, target = new Vector3()): Vector3 | null {
    const galaxy = this.galaxyIndex(ref);
    if (galaxy !== null) return this.galaxies.heliocentric(galaxy, target);
    if (ref.kind === "cluster") {
      const cluster = this.catalog?.clusters.clusters[ref.index];
      return cluster ? target.set(...cluster.position) : null;
    }
    if (ref.kind === "black-hole") return this.blackHoles?.heliocentric(ref.index, target) ?? null;
    if (ref.kind === "pulsar") return this.pulsars?.heliocentric(ref.index, target) ?? null;
    const nebula = ref.kind === "nebula" ? this.catalog?.nebulae.nebulae[ref.index] : undefined;
    return nebula ? target.set(...nebula.position) : null;
  }

  localPosition(ref: DeepRef, target = new Vector3()): Vector3 | null {
    return this.heliocentric(ref, target)?.sub(this.origin) ?? null;
  }

  radiusPc(ref: DeepRef): number {
    if (ref.kind === "milky-way") return MILKY_WAY.displayRadiusPc;
    if (ref.kind === "galaxy") return this.catalog?.galaxies.radiusPc[ref.index] ?? 1;
    // Clusters: three half-member radii frame the cluster with its outskirts.
    if (ref.kind === "cluster") return (this.catalog?.clusters.clusters[ref.index]?.halfRadiusPc ?? 1) * 3;
    // Black holes: the Schwarzschild radius.
    if (ref.kind === "black-hole") return this.blackHoles?.radiusPc(ref.index) ?? 1e-6;
    // Pulsars: the close-up's view scale (about 1,500 km for most).
    if (ref.kind === "pulsar") return this.pulsars?.radiusPc(ref.index) ?? 1e-10;
    return this.catalog?.nebulae.nebulae[ref.index]?.radiusPc ?? 1;
  }

  /** Disk normal of a galaxy (null for nebulae and spheroids' arbitrary axes). */
  normal(ref: DeepRef, target = new Vector3()): Vector3 | null {
    if (ref.kind === "milky-way") return target.set(...this.frame.normal);
    if (ref.kind === "pulsar") return this.pulsars?.orbitNormal(ref.index, target) ?? null;
    if (ref.kind !== "galaxy" || !this.catalog) return null;
    const n = this.catalog.galaxies.normals;
    return target.set(n[ref.index * 3], n[ref.index * 3 + 1], n[ref.index * 3 + 2]);
  }

  /**
   * Per frame: exposure, sprite uniforms, which objects are volumes, and their fades; the
   * S-stars at Julian date `jd`. `lensDrawn`: the output pass draws black holes' shadows.
   */
  update(camera: PerspectiveCamera, focalPx: number, pixelRatio: number, maxPointSize: number, sunLocal: Vector3, now: number, delta: number,
    jd: number, lensDrawn: boolean): void {
    const eye = camera.position;
    this.milkyWayFade = MathUtils.smoothstep(eye.distanceTo(sunLocal), MILKY_WAY_MODEL_FROM_PC, MILKY_WAY_MODEL_FULL_PC);
    if (now - this.lastChoice > 200) {
      this.lastChoice = now;
      this.choose(eye, focalPx);
    }
    this.exposure += (this.exposureGoal - this.exposure) * (1 - Math.exp(-delta * 2));
    const maxSize = Math.min(512, maxPointSize / Math.max(1, pixelRatio));
    this.galaxies.setView(this.magnitudeLimit, this.exposure, focalPx, pixelRatio, maxSize);
    this.web.update(camera, sunLocal, this.magnitudeLimit, this.exposure, pixelRatio, this.screenPixels(camera, focalPx), now);
    this.nebulae?.setView(focalPx, pixelRatio, maxSize);
    if (this.clusters) {
      // Each submitted point costs GPU time even when it is too faint to draw.
      this.clusters.group.visible = eye.distanceTo(sunLocal) < CLUSTER_STARS_UNSEEN_PC;
      this.clusters.buildStep();
      this.clusters.setView(this.magnitudeLimit, this.skyVisibility, focalPx, pixelRatio, maxSize);
      this.clusters.setDetailed(this.chosenClusters, now);
    }
    this.blackHoles?.update(camera, jd, focalPx, pixelRatio, this.magnitudeLimit, this.exposure, this.skyVisibility, lensDrawn);
    this.pulsars?.update(camera, delta, pixelRatio, jd);
    const galaxySpecs = this.chosenGalaxies.map((index) => this.galaxySpec(index, eye, focalPx)).filter((s) => s !== null);
    const nebulaSpecs = this.chosenNebulae.map((index) => this.nebulaSpec(index, eye, focalPx)).filter((s) => s !== null);
    const resolved = this.resolvedGalaxy(galaxySpecs, eye, focalPx);
    // The resolved stars take their share of the light from the glow.
    const glowing = resolved ? galaxySpecs.find((spec) => spec.key === resolved.key) : undefined;
    if (glowing && resolved) glowing.brightness *= 1 - RESOLVED_LIGHT_SHARE * resolved.fade;
    this.volumes.setGalaxies(galaxySpecs, camera, focalPx);
    this.volumes.setNebulae(nebulaSpecs, camera);
    this.resolvedStars.update(resolved, this.magnitudeLimit + this.exposure, focalPx, pixelRatio, maxSize);
    const milkyWay = this.galaxies.milkyWayIndex;
    // The Milky Way's sprite also fades near the Sun, where the photographic sky shows it.
    const handoff = (spec: { key: number; fade: number }) => spec.key === milkyWay
      ? 1 - (1 - spec.fade / Math.max(this.milkyWayFade, 1e-6)) * this.milkyWayFade : spec.fade;
    this.galaxies.setDetailed([
      ...galaxySpecs.map((spec) => ({ index: spec.key, fade: handoff(spec) })),
      ...(galaxySpecs.some((spec) => spec.key === milkyWay) ? [] : [{ index: milkyWay, fade: 1 - this.milkyWayFade }]),
    ].slice(0, MAX_DETAILED));
    this.nebulae?.setDetailed(nebulaSpecs.map((s) => ({ index: s.key, fade: s.fade })));
  }

  /** CSS pixels the view covers (from the focal length and aspect). */
  private screenPixels(camera: PerspectiveCamera, focalPx: number): number {
    const height = 2 * focalPx * Math.tan(MathUtils.degToRad(camera.fov / 2));
    return height * height * camera.aspect;
  }

  /**
   * The galaxy whose procedural stars to draw around the camera (`eye`, relative to the origin):
   * the one it is inside or nearest, in units of the galaxy's radius, within PROCEDURAL_STARS_RADII;
   * null in intergalactic space. The Milky Way's model leaves out the catalogue's stars.
   */
  proceduralStarModel(eye: Vector3): GalaxyStarDensity | null {
    const centre = this.scratch.set(...this.frame.centre).sub(this.origin);
    const milkyWayRadii = eye.distanceTo(centre) / MILKY_WAY.displayRadiusPc;
    const catalog = this.catalog?.galaxies;
    const index = this.closestGalaxy;
    if (catalog && index >= 0 && index < catalog.count && this.closestRadii < Math.min(PROCEDURAL_STARS_RADII, milkyWayRadii)) {
      let model = this.galaxyStars.get(index);
      if (!model) {
        const shapes = this.galaxies.shapes;
        const at = (array: ArrayLike<number>) => [array[index * 3], array[index * 3 + 1], array[index * 3 + 2]] as [number, number, number];
        const name = deepDisplayName(this.catalog, { kind: "galaxy", index });
        model = catalogueGalaxyStarDensity({
          // "the Andromeda Galaxy", "the Large Magellanic Cloud"; "M 87", "NGC 1300".
          index, name: /\b(Galaxy|Cloud|Dwarf)$/.test(name) ? `the ${name}` : name, centre: at(catalog.positions), normal: at(catalog.normals),
          axis: at(shapes.axes), radiusPc: catalog.radiusPc[index], absMagV: catalog.absMagV[index], tType: catalog.tType[index],
          flattening: catalog.flattening[index], cell: shapes.cells[index],
        });
        if (this.galaxyStars.size >= STAR_MODEL_CACHE) this.galaxyStars.delete(this.galaxyStars.keys().next().value!);
        this.galaxyStars.set(index, model);
      }
      return model;
    }
    if (milkyWayRadii < PROCEDURAL_STARS_RADII) return this.milkyWayStars ??= milkyWayStarDensity();
    return null;
  }

  /** The Milky Way's star model (the one its Gaia stars are sorted into). */
  milkyWayStarModel(): GalaxyStarDensity {
    return this.milkyWayStars ??= milkyWayStarDensity();
  }

  /** Advance the star-cluster build while the view is hidden; true while more remains. */
  buildInBackground(): boolean {
    if (!this.clusters || this.clusters.ready) return false;
    this.clusters.buildStep();
    return !this.clusters.ready;
  }

  /** Whether the star clusters' bright stars exist (built in frames or in the background). */
  get clustersBuilt(): boolean {
    return this.clusters?.ready ?? false;
  }

  /** Far plane needed so no volume is clipped (0 when none is shown). */
  /** Draw the ray-marched volumes at their budgeted resolution; call before rendering the scene. */
  renderVolumes(renderer: WebGLRenderer, camera: PerspectiveCamera): void {
    this.volumes.renderOffscreen(renderer, camera);
  }

  /** Measured frame rate, so the volume step budget follows what the GPU sustains. */
  adaptVolumes(fps: number): void {
    this.volumes.adapt(fps);
  }

  volumeReach(eye: Vector3): number {
    return this.volumes.reach(eye);
  }

  /** Light bending around the nearest black hole for the output pass, or null when none shows. */
  lensView(camera: PerspectiveCamera, focalPx: number): LensView | null {
    return this.blackHoles?.lensView(camera, focalPx) ?? null;
  }

  private apparentRadius(center: Vector3, radius: number, eye: Vector3, focalPx: number): number {
    const distance = center.distanceTo(eye);
    return distance < radius * 1.5 ? Infinity : (radius / distance) * focalPx;
  }

  /** Pick the galaxies and nebulae that are largest on screen for the volume pool, and set the exposure goal. */
  private choose(eye: Vector3, focalPx: number): void {
    const local = this.scratch;
    const galaxyCandidates: { index: number; rho: number }[] = [];
    let largest = 0;
    // Distance to the nearest galaxy, in its radii (for stopping the exposure down inside one).
    let closest = Infinity, closestIndex = -1;
    const count = this.catalog?.galaxies.count ?? 0;
    const positions = this.catalog?.galaxies.positions;
    const radii = this.catalog?.galaxies.radiusPc;
    for (let i = 0; i < count; i++) {
      local.set(positions![i * 3] - this.origin.x, positions![i * 3 + 1] - this.origin.y, positions![i * 3 + 2] - this.origin.z);
      const distance = local.distanceTo(eye);
      const rho = distance < radii![i] * 1.5 ? Infinity : (radii![i] / distance) * focalPx;
      largest = Math.max(largest, rho);
      if (distance / radii![i] < closest) {
        closest = distance / radii![i];
        closestIndex = i;
      }
      if (rho > VOLUME_FROM_PX) galaxyCandidates.push({ index: i, rho });
    }
    const milkyWay = this.galaxies.milkyWayIndex;
    this.galaxies.heliocentric(milkyWay, local).sub(this.origin);
    const milkyWayRho = this.apparentRadius(local, MILKY_WAY.displayRadiusPc, eye, focalPx);
    largest = Math.max(largest, milkyWayRho);
    if (milkyWayRho > VOLUME_FROM_PX && this.milkyWayFade > 0) galaxyCandidates.push({ index: milkyWay, rho: milkyWayRho });
    galaxyCandidates.sort((a, b) => b.rho - a.rho);
    this.chosenGalaxies = galaxyCandidates.slice(0, this.volumes.galaxyCapacity).map((c) => c.index);
    this.closestGalaxy = closestIndex;
    this.closestRadii = closest;
    // Far from every large galaxy the view brightens, up to nine magnitudes; close to or inside
    // one it darkens. The Milky Way counts only where its model is shown (not near the Sun).
    const milkyWayDimming = insideGalaxyExposureMag(local.distanceTo(eye) / MILKY_WAY.displayRadiusPc) * this.milkyWayFade;
    const goal = MathUtils.clamp(2.5 * Math.log10(60 / Math.max(largest, 1e-3)), 0, 9);
    this.exposureGoal = goal - this.web.fade * Math.max(0, goal - WEB_EXPOSURE_MAG)
      + Math.min(insideGalaxyExposureMag(closest), milkyWayDimming);
    const nebulaCandidates: { index: number; rho: number }[] = [];
    this.catalog?.nebulae.nebulae.forEach((nebula, i) => {
      if (nebula.kind === "dark" && !sameDeep(this.focused, { kind: "nebula", index: i })) return;
      local.set(nebula.position[0] - this.origin.x, nebula.position[1] - this.origin.y, nebula.position[2] - this.origin.z);
      const rho = this.apparentRadius(local, nebula.radiusPc, eye, focalPx);
      if (rho > VOLUME_FROM_PX) nebulaCandidates.push({ index: i, rho });
    });
    nebulaCandidates.sort((a, b) => b.rho - a.rho);
    this.chosenNebulae = nebulaCandidates.slice(0, this.volumes.nebulaCapacity).map((c) => c.index);
    this.chosenClusters = this.clusters?.ready
      ? this.clusters.largest(eye, focalPx, CLUSTER_DETAIL_PX).slice(0, CLUSTER_DETAIL_COUNT[this.quality]).map((c) => c.index) : [];
  }

  private galaxySpec(index: number, eye: Vector3, focalPx: number): (GalaxyVolumeSpec & { fade: number }) | null {
    const milkyWay = index === this.galaxies.milkyWayIndex;
    const catalog = this.catalog?.galaxies;
    if (!milkyWay && !catalog) return null;
    const center = this.galaxies.heliocentric(index, new Vector3()).sub(this.origin);
    const radiusPc = milkyWay ? MILKY_WAY.displayRadiusPc : catalog!.radiusPc[index];
    const rho = this.apparentRadius(center, radiusPc, eye, focalPx);
    let fade = MathUtils.smoothstep(rho, VOLUME_FROM_PX, VOLUME_FULL_PX) * Math.min(1, this.skyVisibility);
    if (milkyWay) fade *= this.milkyWayFade;
    const shapes = this.galaxies.shapes;
    const axis = new Vector3(shapes.axes[index * 3], shapes.axes[index * 3 + 1], shapes.axes[index * 3 + 2]);
    const normal = milkyWay ? new Vector3(...this.frame.normal) : new Vector3(catalog!.normals[index * 3], catalog!.normals[index * 3 + 1], catalog!.normals[index * 3 + 2]);
    const third = new Vector3().crossVectors(axis, normal).normalize();
    const basis = new Matrix4().makeBasis(axis, normal, third);
    const cell = shapes.cells[index];
    const absMag = milkyWay ? MILKY_WAY.absMagV : catalog!.absMagV[index];
    const brightness = (displayLuminosity(absMag, this.magnitudeLimit + this.exposure) * REFERENCE_PIXEL_SR) / (radiusPc * radiusPc);
    const flattening = milkyWay ? 0.06 : catalog!.flattening[index];
    const oldColor: [number, number, number] = [shapes.oldColors[index * 3], shapes.oldColors[index * 3 + 1], shapes.oldColors[index * 3 + 2]];
    if (milkyWay) {
      // Boxy bulge / long bar: semi-axes 1.6 × 0.7 × 0.5 kpc, truncated at the 5 kpc half-length.
      const r = MILKY_WAY.displayRadiusPc, a = 1600 / r, b = 700 / r, c = 500 / r;
      const angle = MathUtils.degToRad(MILKY_WAY.bar.angleDeg);
      const cos = Math.cos(angle), sin = Math.sin(angle);
      const truncation = MILKY_WAY.bar.halfLengthPc / r / a;
      const h = milkyWayHeights();
      return {
        key: index, fade, center, radiusPc, basis, cell, brightness, oldColor,
        heights: [h.old, h.thick, h.young, h.dust], thickFraction: h.thickFraction, boxHalf: [1, h.box, 1],
        bulgeFraction: 0.3, bulgeK: 0.3 / (a * b * c * bulgeScaledIntegral(truncation)), bulgeTruncation: truncation,
        bulgeMatrix: new Matrix3().set(cos / a, 0, sin / a, 0, 1 / c, 0, -sin / b, 0, cos / b),
      };
    }
    const bulge = bulgeShape(catalog!.tType[index], cell, flattening);
    const bulgeMatrix = new Matrix3().set(1 / bulge.radius, 0, 0, 0, 1 / (bulge.radius * bulge.flattening), 0, 0, 0, 1 / bulge.radius);
    if (cell === ARCHETYPE.Spheroid)
      return {
        key: index, fade, center, radiusPc, basis, cell, brightness, oldColor, heights: [1, 1, 1, 1], thickFraction: 0,
        boxHalf: [1, bulge.flattening, 1], bulgeFraction: 1, bulgeK: bulge.k, bulgeTruncation: bulge.truncation, bulgeMatrix,
      };
    const h = diskHeights(flattening);
    return {
      key: index, fade, center, radiusPc, basis, cell, brightness, oldColor,
      heights: [h.old, h.thick, h.young, h.dust], thickFraction: h.thickFraction, boxHalf: [1, h.box, 1],
      bulgeFraction: bulge.fraction, bulgeK: bulge.k, bulgeTruncation: bulge.truncation, bulgeMatrix,
    };
  }

  /**
   * The galaxy (other than our own, whose nearby stars are catalogued) that is largest on screen,
   * once it is large enough to resolve into stars.
   */
  private resolvedGalaxy(specs: (GalaxyVolumeSpec & { fade: number })[], eye: Vector3, focalPx: number): ResolvedGalaxy | null {
    let best: (GalaxyVolumeSpec & { fade: number }) | null = null, bestRho = 0;
    for (const spec of specs) {
      if (spec.key === this.galaxies.milkyWayIndex) continue;
      const rho = this.apparentRadius(spec.center, spec.radiusPc, eye, focalPx);
      if (rho > bestRho) { best = spec; bestRho = rho; }
    }
    // Close to and inside a galaxy its procedural stars (ProceduralStarField) take over.
    const handover = best ? MathUtils.smoothstep(eye.distanceTo(best.center) / best.radiusPc, 0.9, PROCEDURAL_STARS_RADII) : 0;
    const fade = best ? resolveFade(bestRho) * best.fade * handover : 0;
    if (!best || fade <= 0) return null;
    const map = best.cell === ARCHETYPE.Spheroid ? null : this.maps.sampler(best.cell);
    // A disk galaxy waits for its map (baked in a worker) rather than resolving as a bare bulge.
    if (best.cell !== ARCHETYPE.Spheroid && !map) return null;
    const inverse = best.bulgeMatrix.clone().invert().transpose().elements;
    return {
      key: best.key, center: best.center, radiusPc: best.radiusPc, basis: best.basis, fade,
      absMag: this.catalog?.galaxies.absMagV[best.key] ?? -20,
      model: {
        map,
        bulgeFraction: best.bulgeFraction, bulgeInverse: Array.from(inverse), bulgeTruncation: best.bulgeTruncation,
        heights: best.heights, thickFraction: best.thickFraction,
      },
    };
  }

  private nebulaSpec(index: number, eye: Vector3, focalPx: number): (NebulaVolumeSpec & { fade: number }) | null {
    const nebula = this.catalog?.nebulae.nebulae[index];
    if (!nebula) return null;
    const center = new Vector3(...nebula.position).sub(this.origin);
    const fade = MathUtils.smoothstep(this.apparentRadius(center, nebula.radiusPc, eye, focalPx), VOLUME_FROM_PX, VOLUME_FULL_PX) * Math.min(1, this.skyVisibility);
    // Outline axes on the sky; depth along the line of sight from the Sun is assumed between the two.
    const sight = new Vector3(...nebula.position).normalize();
    const major = new Vector3(...nebula.majorAxis);
    major.addScaledVector(sight, -major.dot(sight)).normalize();
    const minor = new Vector3().crossVectors(sight, major).normalize();
    const q = nebula.axisRatio;
    return {
      key: index, fade, center, radiusPc: nebula.radiusPc, basis: new Matrix4().makeBasis(major, minor, sight),
      scale: [1, q, (1 + q) / 2], kind: nebulaShaderKind(nebula.kind, nebula.filled), nebulaKind: nebula.kind, seed: nebulaSeed(index),
    };
  }

  private screen(local: Vector3, camera: PerspectiveCamera, width: number, height: number): { x: number; y: number } | null {
    const forward = camera.getWorldDirection(this.screenForward);
    if (this.screenPoint.copy(local).sub(camera.position).dot(forward) <= 0) return null;
    const p = this.screenPoint.copy(local).project(camera);
    if (Math.abs(p.x) > 1.05 || Math.abs(p.y) > 1.05) return null;
    return { x: ((p.x + 1) * width) / 2, y: ((1 - p.y) * height) / 2 };
  }

  /** displayLuminosity(0, current limit): times a galaxy's luminosity unit gives its display luminosity. */
  private luminosityScale(): number {
    return displayLuminosity(0, this.magnitudeLimit + this.exposure);
  }

  /**
   * Visible galaxies' apparent radius (px) and display flux at the eye, in `this.look` (reused);
   * null when not drawn. `scale` is luminosityScale(), hoisted out of the loops over the catalogue.
   */
  private galaxyAppearance(index: number, eye: Vector3, focalPx: number, local: Vector3, scale: number): { rho: number; flux: number } | null {
    const milkyWay = index === this.galaxies.milkyWayIndex;
    const catalog = this.catalog?.galaxies;
    if (!milkyWay && !catalog) return null;
    this.galaxies.heliocentric(index, local).sub(this.origin);
    const radius = milkyWay ? MILKY_WAY.displayRadiusPc : catalog!.radiusPc[index];
    const distance = Math.max(local.distanceTo(eye), 1e-9);
    const luminosity = scale * (milkyWay ? 10 ** (-0.4 * MILKY_WAY.absMagV) : this.galaxyLuminosityUnits[index]);
    if (milkyWay && (this.milkyWayFade < 0.5 || distance < radius * 1.5)) return null;
    const rho = (radius / distance) * focalPx;
    const flux = luminosity / (distance * distance);
    const surface = (luminosity * REFERENCE_PIXEL_SR) / (radius * radius);
    const visible = rho < 1.5 ? flux > 0.05 : surface > 0.01;
    if (!visible) return null;
    this.look.rho = rho;
    this.look.flux = flux;
    return this.look;
  }

  /** Nearest galaxy, nebula or the Milky Way to a click (CSS px within the canvas), or null. */
  /**
   * A black-hole or pulsar marker right under the pointer (within MARKER_HIT_PX). These markers are
   * deliberate overlays, so a click on one beats the stars around it, which are tested before deep objects.
   */
  pickMarker(x: number, y: number, camera: PerspectiveCamera, width: number, height: number): DeepRef | null {
    const hole = this.blackHoles?.pick(x, y, camera, width, height);
    const pulsar = this.pulsars?.pick(x, y, camera, width, height);
    const holePx = hole?.px ?? Infinity, pulsarPx = pulsar?.px ?? Infinity;
    if (Math.min(holePx, pulsarPx) > MARKER_HIT_PX) return null;
    return hole && holePx <= pulsarPx ? { kind: "black-hole", index: hole.index } : pulsar ? { kind: "pulsar", index: pulsar.index } : null;
  }

  pick(x: number, y: number, camera: PerspectiveCamera, width: number, height: number, focalPx: number): DeepRef | null {
    const eye = camera.position;
    let best: DeepRef | null = null, bestScore = 1;
    const consider = (ref: DeepRef, local: Vector3, rho: number) => {
      const at = this.screen(local, camera, width, height);
      if (!at) return;
      // Inside the apparent disk (or within a few pixels of a point); smaller objects win ties.
      const score = Math.hypot(at.x - x, at.y - y) / Math.max(rho, 7) + Math.min(rho, 400) * 1e-4;
      if (score < bestScore) {
        bestScore = score;
        best = ref;
      }
    };
    const count = this.catalog?.galaxies.count ?? 0;
    const local = new Vector3();
    const scale = this.luminosityScale();
    for (let i = 0; i <= count; i++) {
      const index = i === count ? this.galaxies.milkyWayIndex : i;
      const look = this.galaxyAppearance(index, eye, focalPx, local, scale);
      if (look) consider(this.galaxyRef(index), local, look.rho);
    }
    this.catalog?.nebulae.nebulae.forEach((nebula, i) => {
      if (nebula.kind === "dark") return;
      const local = new Vector3(...nebula.position).sub(this.origin);
      const rho = (nebula.radiusPc / Math.max(local.distanceTo(eye), 1e-9)) * focalPx;
      if (rho * rho * NEBULA_SURFACE_BRIGHTNESS[nebula.kind] > 1) consider({ kind: "nebula", index: i }, local, rho);
    });
    if (this.clusters?.ready)
      for (const { index, rho } of this.clusters.largest(eye, focalPx, 3))
        if (Number.isFinite(rho)) consider({ kind: "cluster", index }, this.clusters.localPosition(index), rho);
    // A black hole right under the pointer wins over the galaxy around it.
    const hole = this.blackHoles?.pick(x, y, camera, width, height);
    if (hole && hole.px / 7 < Math.max(bestScore, 0.6)) best = { kind: "black-hole", index: hole.index };
    // So does a pulsar marker (drawn only when shown, selected or focused).
    const pulsar = this.pulsars?.pick(x, y, camera, width, height);
    if (pulsar && pulsar.px / 7 < Math.max(bestScore, 0.6)) best = { kind: "pulsar", index: pulsar.index };
    return best;
  }

  /** Labels for the largest galaxies and nebulae in view, the selection and the focus. */
  chooseLabels(camera: PerspectiveCamera, width: number, height: number, focalPx: number): void {
    const eye = camera.position;
    const galaxies: { key: number; rank: number }[] = [];
    const count = this.catalog?.galaxies.count ?? 0;
    const local = new Vector3();
    const scale = this.luminosityScale();
    // A label needs rho >= 6 px or flux >= 8, i.e. a distance d with d^2 <= (r f / 6)^2 or
    // d^2 <= L / 8: a cheap test on the raw arrays skips the ~44,000 galaxies that cannot qualify.
    const positions = this.catalog?.galaxies.positions, radii = this.catalog?.galaxies.radiusPc;
    const cx = this.origin.x + eye.x, cy = this.origin.y + eye.y, cz = this.origin.z + eye.z;
    const radiusFactor = (focalPx * focalPx) / 36, fluxFactor = scale / 8;
    for (let i = 0; i <= count; i++) {
      const index = i === count ? this.galaxies.milkyWayIndex : i;
      if (i < count && positions && radii) {
        const dx = positions[i * 3] - cx, dy = positions[i * 3 + 1] - cy, dz = positions[i * 3 + 2] - cz;
        const reach = Math.max(radii[i] * radii[i] * radiusFactor, this.galaxyLuminosityUnits[i] * fluxFactor);
        if (dx * dx + dy * dy + dz * dz > reach) continue;
      }
      const look = this.galaxyAppearance(index, eye, focalPx, local, scale);
      if (!look || (look.rho < 6 && look.flux < 8)) continue;
      if (!this.screen(local, camera, width, height)) continue;
      const name = index === this.galaxies.milkyWayIndex ? "Milky Way" : this.catalog?.galaxies.names[index]?.[0] ?? "";
      const designation = /^(2MASX|CGCG|MCG|PGC|ESO|UGC|IC|AGC|KK)/.test(name) ? 0.35 : /^NGC/.test(name) ? 0.7 : 1;
      galaxies.push({ key: index, rank: -Math.max(look.rho, Math.sqrt(look.flux)) * designation });
    }
    galaxies.sort((a, b) => a.rank - b.rank);
    const galaxyKeys = new Set(galaxies.slice(0, GALAXY_LABELS - 2).map((g) => g.key));
    for (const ref of [this.selected, this.focused]) {
      const index = ref ? this.galaxyIndex(ref) : null;
      if (index !== null) galaxyKeys.add(index);
    }
    this.galaxyLabelKeys = [...galaxyKeys];
    this.galaxyLabels.assign(this.galaxyLabelKeys.map((key) => ({
      key, text: key === this.galaxies.milkyWayIndex ? "Milky Way" : this.catalog?.galaxies.names[key]?.[0] ?? "Galaxy",
      selected: sameDeep(this.selected, this.galaxyRef(key)), variant: key === this.galaxies.milkyWayIndex ? "milky-way-label" : undefined,
    })));
    const nebulae: { key: number; rank: number }[] = [];
    this.catalog?.nebulae.nebulae.forEach((nebula, i) => {
      if (nebula.kind === "dark" && !sameDeep(this.selected, { kind: "nebula", index: i })) return;
      const p = nebula.position;
      local.set(p[0] - this.origin.x, p[1] - this.origin.y, p[2] - this.origin.z);
      const rho = (nebula.radiusPc / Math.max(local.distanceTo(eye), 1e-9)) * focalPx;
      if (rho < 8 || !this.screen(local, camera, width, height)) return;
      // Named objects (common names, Messier, NGC) first; survey designations need to be large.
      const named = /Nebula|Loop|^M \d|^NGC|^IC/.test(nebula.names[0]) ? 3 : SURVEY_NAME.test(nebula.names[0]) ? 0.5 : 1;
      if (named < 1 && rho < 25) return;
      nebulae.push({ key: i, rank: -rho * named });
    });
    nebulae.sort((a, b) => a.rank - b.rank);
    const nebulaKeys = new Set(nebulae.slice(0, NEBULA_LABELS - 2).map((n) => n.key));
    for (const ref of [this.selected, this.focused]) if (ref?.kind === "nebula") nebulaKeys.add(ref.index);
    this.nebulaLabelKeys = [...nebulaKeys];
    const clusterKeys = new Set<number>();
    if (this.clusters?.ready) {
      const ranked = this.clusters.largest(eye, focalPx, 6)
        .filter(({ index, rho }) => Number.isFinite(rho) && this.screen(this.clusters!.localPosition(index), camera, width, height))
        .map(({ index, rho }) => ({ index, rank: -rho * (SURVEY_NAME.test(this.catalog!.clusters.clusters[index].names[0]) ? 0.25 : 3) }))
        .filter(({ rank }) => rank < -6)
        .sort((a, b) => a.rank - b.rank);
      for (const { index } of ranked.slice(0, CLUSTER_LABELS - 2)) clusterKeys.add(index);
    }
    for (const ref of [this.selected, this.focused]) if (ref?.kind === "cluster") clusterKeys.add(ref.index);
    this.clusterLabelKeys = [...clusterKeys];
    this.clusterLabels.assign(this.clusterLabelKeys.map((key) => ({
      key, text: this.catalog?.clusters.clusters[key]?.names[0] ?? "Star cluster", selected: sameDeep(this.selected, { kind: "cluster", index: key }),
    })));
    this.nebulaLabels.assign(this.nebulaLabelKeys.map((key) => ({
      key, text: this.catalog?.nebulae.nebulae[key]?.names[0] ?? "Nebula", selected: sameDeep(this.selected, { kind: "nebula", index: key }),
    })));
    this.blackHoles?.chooseLabels(camera, width, height);
    this.pulsars?.chooseLabels(camera, width, height);
  }

  /** `covered` hides labels that would fall under an interface panel (see hudShelter). */
  positionLabels(camera: PerspectiveCamera, width: number, height: number,
    covered?: (x: number, y: number, textLength: number) => boolean): void {
    const local = new Vector3();
    this.galaxyLabels.place((key) => {
      this.galaxies.heliocentric(key, local).sub(this.origin);
      return this.screen(local, camera, width, height);
    }, covered);
    this.nebulaLabels.place((key) => {
      const nebula = this.catalog?.nebulae.nebulae[key];
      return nebula ? this.screen(local.set(...nebula.position).sub(this.origin), camera, width, height) : null;
    }, covered);
    this.clusterLabels.place((key) => (this.clusters ? this.screen(this.clusters.localPosition(key, local), camera, width, height) : null), covered);
    this.blackHoles?.positionLabels(camera, width, height, covered);
    this.pulsars?.positionLabels(camera, width, height, covered);
  }

  hideLabels(): void {
    this.galaxyLabels.assign([]);
    this.nebulaLabels.assign([]);
    this.clusterLabels.assign([]);
    this.blackHoles?.hideLabels();
    this.pulsars?.hideLabels();
  }

  dispose(): void {
    this.web.dispose();
    this.galaxies.dispose();
    this.nebulae?.dispose();
    this.clusters?.dispose();
    this.blackHoles?.dispose();
    this.pulsars?.dispose();
    this.volumes.dispose();
    this.resolvedStars.dispose();
    this.maps.dispose();
    this.noise.dispose();
    this.group.clear();
  }
}
