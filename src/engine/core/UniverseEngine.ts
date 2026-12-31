import {
  AmbientLight,
  Group,
  DirectionalLight,
  MathUtils,
  PerspectiveCamera,
  Quaternion,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
} from "three";
import type { CelestialObject, ObjectId, Quality } from "../../types/celestial";
import {
  displayOrbitAt,
  explorationPosition,
  modeledPositionsKm,
  modeledRelativePositionKm,
  overviewPositions,
  renderRadiusFor,
  trajectoryOverviewOffset,
  type ViewMode,
  type Cartesian,
} from "../coordinates/CoordinateSystem";
import { FloatingOrigin } from "../coordinates/FloatingOrigin";
import { placementShown, solarTarget } from "../hud/targetChannel";
import { EclipseOverlay } from "../eclipse/EclipseOverlay";
import { ECLIPSE_ELEMENTS } from "../eclipse/eclipseShadow";
import { liveClock } from "./liveClock";
import { Starfield } from "../effects/Starfield";
import { DeepSky } from "../effects/DeepSky";
import { BrightStarField } from "../effects/BrightStarField";
import { AsteroidBelt } from "../effects/AsteroidBelt";
import { CameraController } from "../navigation/CameraController";
import { InterstellarGateway } from "../navigation/InterstellarGateway";
import { OVERVIEW_DEPARTURE_KM, type SpaceHandoff } from "../navigation/SpaceHandoff";
import { StarDeparture } from "../navigation/StarDeparture";
import type { StarCatalog } from "../../data/stars/starCatalog";
import { FlightController } from "../navigation/FlightController";
import { CameraLookController } from "../navigation/CameraLookController";
import { sampleSceneDiagnostics } from "../navigation/SceneDiagnostics";
import type { DiagnosticTelemetry } from "../../types/diagnostics";
import {
  irregularBodyCameraOffset,
  orbitalCameraDistance,
  orbitalCameraOffset,
} from "../navigation/CameraComposition";
import { CelestialBody } from "../objects/CelestialBody";
import { RendererManager } from "./RendererManager";
import { qualityConfig } from "./quality";
import { StripUploader } from "../loaders/StripUploader";
import { scientificTextures, type TextureUploader } from "../loaders/ScientificTextureLoader";
import { SolarScene } from "../solar/SolarScene";
import { advanceSimulationDays, simulationUtcMs } from "../../utils/simulationTime";
import type { SolarTelemetry } from "../../types/solar";
import { LunarExploration } from "./LunarExploration";
import { loadedMeasuredSite } from "../../services/terrain/measuredSites";
import { explorationProfile } from "../../data/explorationProfiles";
import { loadBodySamples } from "../ephemeris/generatedEphemeris";
import { hasTrajectory, loadSpacecraftTrajectories, trajectoriesLoaded, trajectoryCovers } from "../ephemeris/spacecraftTrajectories";
import { eclipticRelativeKm } from "../ephemeris/analyticEphemeris";
import { eclipticToEngine } from "../ephemeris/kepler";
import { utcToTdbMs } from "../ephemeris/time";
import { SpacecraftTrail, type TrailFrame } from "../objects/SpacecraftTrail";
import { environmentFor } from "../../data/planetaryEnvironments";
import { CLOSE_RANGE_TEXTURE_SIZE, closeRangeWanted, hasCloseRangeSurface, neededTextureHeight } from "../../data/closeRangeImagery";
import { initialLunarTelemetry, type LunarTelemetry } from "../../types/lunar";
import { initialRingTelemetry, type RingTelemetry } from "../../types/rings";
// Loaded on first use (beginRingVisit), so it costs nothing until someone flies into the rings.
import type { RingVisit } from "../rings/RingVisit";
import type { RingRegionId } from "../rings/ringScience";
import {
  fromMoonFixedMeters,
  toMoonFixedMeters,
} from "../coordinates/LunarFrame";
import {
  KM_PER_AU,
  KM_PER_EXPLORATION_UNIT,
} from "../coordinates/CoordinateSystem";

export interface EngineTelemetry {
  simulationDays: number;
  fps: number;
  cameraDistance: number;
  quality: string;
  /** The camera is at the outer limit: zooming further out leaves for the star map. */
  atOuterEdge: boolean;
  /**
   * How far the camera has pulled out towards the outer limit (0 close in, 1 at the edge): the
   * smaller of its distance from the Sun and from its target, so focusing a far planet is not it.
   */
  outwardProximity: number;
  /** Camera to the selected body's centre, km: Exploration only (physical scale), else null. */
  targetRangeKm: number | null;
  /** The selected body's modeled distance from the Sun, km (null for the Sun or when not modeled). */
  targetSunKm: number | null;
}
/** Saturn's bracket frames its rings: the A ring's outer edge, 136,775 km, over 60,268 km. */
const SATURN_RING_EXTENT = 2.27;
export interface EngineOptions {
  objects: CelestialObject[];
  simulationEpoch: string;
  onSelect: (id: ObjectId) => void;
  onTelemetry: (telemetry: EngineTelemetry) => void;
  onReady: () => void;
  onError: (message: string) => void;
  onLunarTelemetry?: (telemetry: LunarTelemetry) => void;
  onRingTelemetry?: (telemetry: RingTelemetry) => void;
  onSolarTelemetry?: (telemetry: SolarTelemetry) => void;
  onDiagnostics?: (telemetry: DiagnosticTelemetry) => void;
  onAssetStatus?: (status: {
    objectId: ObjectId;
    state: string;
    messages: string[];
  }) => void;
  /** The camera pushed out past the Solar System's outer limit: continue into the star map. */
  onLeaveSolarSystem?: (handoff: SpaceHandoff) => void;
  /** Travel to a catalogue star picked in the sky (in the star map). */
  onTravelToStar?: (index: number, handoff: SpaceHandoff) => void;
  /** A trip to the stars may follow (a star was picked in the sky): build the star map ahead. */
  onPrepareStarMap?: () => void;
  /** The star catalogue is needed (sky picking, or nearing the edge); see setStarCatalog. */
  onNeedStars?: () => void;
  /** A tap on the globe while eclipse place picking is on: geodetic degrees, east longitude. */
  onEarthPoint?: (latDeg: number, lonDeg: number) => void;
}

interface MinorBodyRecord {
  object: CelestialObject;
  body: CelestialBody;
  label: HTMLButtonElement | undefined;
  /** Whether this frame recomputes the offset and re-tests culling. */
  evaluate: boolean;
  offsetKm: Cartesian | null;
  displayOffset: Cartesian | null;
  /** Reused per-frame outputs (no allocation per body per frame). */
  km: Cartesian;
  display: Cartesian;
}

/** Minor-body offsets refreshed per frame while hidden (~8 frames for a full pass). */
const MINOR_REFRESH_PER_FRAME = 64;
/** Longest the first frame waits for its shaders to compile in parallel (see warmShaders). */
const SHADER_WARMUP_LIMIT_MS = 10_000;
const ORIGIN: Cartesian = { x: 0, y: 0, z: 0 };
/** Exploration render units (10,000 km): minimum camera bound and base far plane. */
const EXPLORATION_MIN_BOUND = 1_000_000;
const EXPLORATION_FAR = 1_200_000;
/** Upper bound for the fitted near plane, render units (10 km). */
const MAX_FITTED_NEAR = 0.001;
/** Generated Sun-orbiters at least this large (dwarf planets) get Overview labels and orbits. */
const OVERVIEW_MINOR_MIN_RADIUS_KM = 400;

export class UniverseEngine {
  private readonly scene = new Scene();
  private readonly solarRoot = new Group();
  private readonly camera = new PerspectiveCamera(38, 1, 0.003, 1_200_000);
  private readonly origin = new FloatingOrigin(32);
  private readonly sunlight = new DirectionalLight("#ffffff", 3.1);
  private readonly solar: SolarScene;
  private modeledKm = new Map<ObjectId, Cartesian>();
  private readonly flight = new FlightController();
  private readonly look = new CameraLookController();
  private readonly renderManager: RendererManager;
  /** Streams very large maps (Earth's close-range 8K) to the GPU a strip per frame. */
  private readonly stripUploader: StripUploader;
  private readonly uploadTexture: TextureUploader;
  private readonly controller: CameraController;
  private readonly stars = new Starfield();
  private readonly deepSky = new DeepSky();
  private readonly brightStars = new BrightStarField();
  private readonly asteroidBelt = new AsteroidBelt();
  private readonly bodies = new Map<ObjectId, CelestialBody>();
  /** Paths of spacecraft on JPL trajectories, with how to place their vertices. */
  private readonly trails = new Map<ObjectId, { trail: SpacecraftTrail; frame: TrailFrame }>();
  private readonly labels = new Map<ObjectId, HTMLButtonElement>();
  private readonly labelScratch = new Vector3();
  /** Hand-curated bodies: positions, spin and labels every frame. */
  private curatedObjects: CelestialObject[] = [];
  private curatedBodies: CelestialBody[] = [];
  /** JPL-generated minor bodies, parents before children (e.g. Pluto before Charon). */
  private readonly minor: MinorBodyRecord[] = [];
  private minorCursor = 0;
  private minorMode: ViewMode | null = null;
  private readonly labelDirection = new Vector3();
  private readonly labelRoot = document.createElement("div");
  private readonly observer: ResizeObserver;
  private readonly abort = new AbortController();
  private readonly raycaster = new Raycaster();
  private followed: ObjectId | null = null;
  private selected: ObjectId | null = "earth";
  private referenceId: ObjectId = "earth";
  private lunar: LunarExploration | null = null;
  /** A visit inside Saturn's rings (engine/rings/RingVisit.ts). */
  private rings: RingVisit | null = null;
  private ringsLoading = false;
  private surfacePhotoEnabled = true;
  private observerEyeHeightM = 1.7;
  private viewMode: ViewMode = "exploration";
  private orbitsVisible = true;
  private globalPositions = new Map<ObjectId, Vector3>();
  private lastAssetStatus = "";
  private lastFollowPosition = new Vector3();
  private playing = true;
  private speed = 1;
  private days = 0;
  private quality: Quality = "auto";
  private density = 1;
  private labelsVisible = true;
  private disposed = false;
  private failed = false;
  /** False until the startup shaders have compiled; frames update but do not draw before. */
  private shadersWarm = false;
  /** Another view has the screen: no frames, no input, state kept for an instant return. */
  private suspended = false;
  private readonly gateway: InterstellarGateway;
  /**
   * Leaving for a star picked in the sky: turn to it, accelerate out, then hand over to the
   * star map. `saved` is the view to come back to afterwards (restored once hidden).
   */
  private departure: {
    plan: StarDeparture;
    star: number;
    start: number;
    saved: { position: Vector3; target: Vector3; followed: ObjectId | null };
  } | null = null;
  /** A finished departure's view to restore once the star map has the screen. */
  private departedFrom: { position: Vector3; target: Vector3; followed: ObjectId | null } | null = null;
  private departedAt = 0;
  private readonly departureOffset = new Vector3();
  private readonly departureQuaternion = new Quaternion();
  private readonly edgeScratch = new Vector3();
  /** Shadow state whose programs are compiling (see applyShadows), or null. */
  private shadowSwitch: boolean | null = null;
  private pendingMinimum: number | null = null;
  /** The eclipse path on the globe, built when first shown. */
  private eclipseOverlay: EclipseOverlay | null = null;
  private eclipsePlace: { latDeg: number; lonDeg: number } | null = null;
  private eclipsePicking = false;
  /** An orbiting flight ends facing this direction from the target (null: toward the Sun). */
  private orbitAim: (() => Vector3) | null = null;
  private frame = 0;
  private lastFrame = 0;
  private lastTelemetry = 0;
  private frameCount = 0;
  private fps = 60;
  private lastAdapt = 0;
  private pointer: {
    id: number;
    x: number;
    y: number;
    time: number;
    moved: boolean;
  } | null = null;
  private activePointers = new Set<number>();
  private lastTap: { id: ObjectId; time: number } | null = null;
  private width = 1;
  private height = 1;
  private readonly projected = new Vector3();
  private readonly world = new Vector3();

  constructor(
    private readonly container: HTMLElement,
    private readonly options: EngineOptions,
  ) {
    this.renderManager = new RendererManager(container);
    this.stripUploader = new StripUploader(this.renderManager.renderer);
    this.uploadTexture = (texture) => this.stripUploader.upload(texture);
    scientificTextures.setUploader(this.uploadTexture);
    this.deepSky.uploader = this.uploadTexture;
    this.controller = new CameraController(
      this.camera,
      this.renderManager.renderer.domElement,
      () => {
        if (this.localView) return;
        this.look.cancel();
        if (this.flight.flying) this.followed = null;
        this.flight.cancel();
        this.pendingMinimum = null;
      },
    );
    this.scene.add(
      this.solarRoot,
      this.deepSky.mesh,
      this.brightStars.points,
      this.stars.points,
      new AmbientLight("#ffffff", 0.015),
      this.sunlight,
      this.sunlight.target,
    );
    this.solarRoot.add(this.asteroidBelt.points);
    this.sunlight.castShadow = true;
    this.sunlight.shadow.mapSize.set(1024, 1024);
    this.sunlight.shadow.bias = -0.00008;
    for (const object of options.objects)
      this.bodies.set(object.id, new CelestialBody(object));
    // ~1 MB of sampled Horizons positions for irregular moons; elements until it arrives.
    void loadBodySamples();
    // Deep-space craft trajectories (JPL Horizons); the craft are hidden until they arrive.
    void loadSpacecraftTrajectories();
    for (const object of options.objects) {
      const parentId = object.parentId;
      if (!parentId || !hasTrajectory(object.id)) continue;
      const trail = new SpacecraftTrail(object.id);
      this.trails.set(object.id, {
        trail,
        frame: {
          // Clamped to the coverage inside; trajectoryPathTimes never asks outside it.
          positionAt: (tdbMs) => {
            const position = eclipticRelativeKm(object.id, tdbMs);
            return position ? eclipticToEngine(position) : null;
          },
          overviewOffset: (km) => trajectoryOverviewOffset(parentId, km),
        },
      });
      this.solarRoot.add(trail.line);
    }
    this.partitionBodies(options.objects);
    for (const body of this.bodies.values()) {
      // Spacecraft models compile their shaders off the main thread before they appear.
      body.prepareModel = (model) => this.renderManager.compileAsync(model, this.camera, this.scene);
      // Hierarchy is resolved in CPU kilometers; mesh scaling cannot alter child orbits.
      this.solarRoot.add(body.anchor);
      // Minor-body orbit lines join the scene only while shown (see applyRelativePositions).
      if (body.curated && body.orbit) this.solarRoot.add(body.orbit);
      body.setRenderRadius(renderRadiusFor(body.data, this.viewMode));
    }
    this.solar = new SolarScene(
      options.objects,
      this.bodies,
      this.renderManager.renderer,
    );
    this.labelRoot.className = "celestial-labels";
    Object.assign(this.labelRoot.style, {
      position: "absolute",
      inset: "0",
      pointerEvents: "none",
      overflow: "hidden",
    });
    container.appendChild(this.labelRoot);
    this.gateway = new InterstellarGateway(container, this.labelRoot, this.abort.signal, {
      camera: this.camera,
      atOuterEdge: () => this.atOuterEdge(),
      handoff: () => this.handoff(),
    }, {
      onLeave: (handoff) => this.options.onLeaveSolarSystem?.(handoff),
      onTravel: (index, direction) => this.departTo(index, direction),
      onNeedStars: () => this.options.onNeedStars?.(),
      onSelect: () => this.options.onPrepareStarMap?.(),
    }, this.renderManager.mobile);
    for (const body of this.bodies.values()) this.createLabel(body);
    for (const record of this.minor) record.label = this.labels.get(record.object.id);
    this.updateBodies();
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(container);
    this.resize();
    this.focusObject("earth", true);
    this.installPicking();
    document.addEventListener("visibilitychange", this.visibilityChanged, {
      signal: this.abort.signal,
    });
    this.renderManager.renderer.domElement.addEventListener(
      "webglcontextlost",
      (event) => {
        event.preventDefault();
        this.fail(
          "The graphics context was interrupted. Reload the explorer to reconnect to your GPU.",
        );
      },
      { signal: this.abort.signal },
    );
    this.lastTelemetry = performance.now();
    this.lastAdapt = this.lastTelemetry;
    const shadersReady = this.warmShaders();
    this.frame = requestAnimationFrame(this.animate);
    const startupBody = this.bodies.get("earth");
    void Promise.all([shadersReady, startupBody?.ensureTexture(this.currentTextureSize())]).finally(() => {
      if (!this.disposed && !this.failed) {
        if (startupBody) this.reportAssetStatus();
        options.onReady();
      }
    });
  }

  /**
   * The first frame would compile every shader the scene uses, one after another on the main
   * thread: seconds with the page frozen on an integrated GPU. Compile them in parallel off it
   * first (KHR_parallel_shader_compile; without it this resolves at once and frames compile as
   * before); frames update the scene meanwhile but draw only once the shaders are ready. The
   * compile is queued as its own task so it does not lengthen the constructor's.
   */
  private warmShaders(): Promise<void> {
    const limit = new Promise<void>((resolve) => setTimeout(resolve, SHADER_WARMUP_LIMIT_MS));
    const compiled = new Promise<void>((resolve) => setTimeout(resolve, 0))
      .then(() => (this.disposed ? undefined : this.renderManager.compileAsync(this.scene, this.camera, this.scene)))
      .catch(() => undefined);
    return Promise.race([compiled, limit]).then(() => {
      this.shadersWarm = true;
    });
  }

  private createLabel(body: CelestialBody): void {
    const label = document.createElement("button");
    label.className = "celestial-label";
    label.type = "button";
    label.textContent = body.data.name;
    label.setAttribute("aria-label", `Explore ${body.data.name}`);
    Object.assign(label.style, {
      position: "absolute",
      left: "0",
      top: "0",
      pointerEvents: "auto",
    });
    label.addEventListener("click", () => this.options.onSelect(body.data.id), {
      signal: this.abort.signal,
    });
    label.addEventListener("dblclick", () => this.focusObject(body.data.id), {
      signal: this.abort.signal,
    });
    this.labels.set(body.data.id, label);
    this.labelRoot.appendChild(label);
  }

  /**
   * Split bodies into curated (updated every frame) and JPL-generated minor bodies,
   * ordered parent-first so each offset is added to an already-resolved parent.
   */
  private partitionBodies(objects: readonly CelestialObject[]): void {
    this.curatedObjects = objects.filter(({ id }) => this.bodies.get(id)?.curated);
    this.curatedBodies = this.curatedObjects.map(({ id }) => this.bodies.get(id)!);
    this.minor.length = 0;
    const placed = new Set(this.curatedObjects.map(({ id }) => id));
    const pending = objects.filter(({ id }) => !placed.has(id) && this.bodies.has(id));
    while (pending.length) {
      const index = pending.findIndex(({ parentId }) => !parentId || placed.has(parentId));
      if (index < 0) break; // orphans are not rendered (catalog tests forbid them)
      const [object] = pending.splice(index, 1);
      placed.add(object.id);
      this.minor.push({
        object, body: this.bodies.get(object.id)!, label: this.labels.get(object.id), evaluate: true,
        offsetKm: null, displayOffset: null, km: { x: 0, y: 0, z: 0 }, display: { x: 0, y: 0, z: 0 },
      });
    }
  }

  private updateBodies(): void {
    const epoch = this.options.simulationEpoch;
    const modeledKm = modeledPositionsKm(this.curatedObjects, this.days, epoch);
    this.modeledKm = modeledKm;
    const overview =
      this.viewMode === "overview"
        ? overviewPositions(this.curatedObjects, this.days, epoch)
        : null;
    const sun = modeledKm.get("sun");
    for (const body of this.curatedBodies) {
      const kilometerPosition = modeledKm.get(body.data.id)!;
      const position =
        overview?.get(body.data.id) ?? explorationPosition(kilometerPosition);
      this.globalVector(body.data.id).set(position.x, position.y, position.z);
      body.rotate(this.days, epoch,
        body.data.id === "earth" && sun
          ? new Vector3(sun.x - kilometerPosition.x, sun.y - kilometerPosition.y, sun.z - kilometerPosition.z).normalize()
          : undefined);
    }
    this.updateMinorPositions(modeledKm, overview);
    this.updateSpacecraftAvailability();
    this.applyRelativePositions();
  }

  /** Craft on JPL trajectories are hidden (and unpickable) outside their coverage or until it loads. */
  private updateSpacecraftAvailability(): void {
    if (!this.trails.size) return;
    const tdbMs = utcToTdbMs(simulationUtcMs(this.days, this.options.simulationEpoch));
    const loaded = trajectoriesLoaded();
    for (const id of this.trails.keys()) {
      const body = this.bodies.get(id);
      if (body) body.culled = !(loaded && trajectoryCovers(id, tdbMs));
    }
  }

  /** Draw the path of the focused craft (Exploration) or of every craft (Overview), if orbits are shown. */
  private updateTrails(): void {
    if (!this.trails.size) return;
    const tdbMs = utcToTdbMs(simulationUtcMs(this.days, this.options.simulationEpoch));
    for (const [id, { trail, frame }] of this.trails) {
      const body = this.bodies.get(id);
      const parentId = body?.data.parentId;
      const focused = id === this.selected || id === this.followed;
      const shown = !!body && !!parentId && !body.culled && this.orbitsVisible && !this.localView
        && (this.viewMode === "overview" || focused);
      trail.line.visible = shown;
      if (!shown || !body || !parentId) continue;
      const craft = this.modeledKm.get(id);
      const parent = this.modeledKm.get(parentId);
      if (!craft || !parent) continue;
      const relative = { x: craft.x - parent.x, y: craft.y - parent.y, z: craft.z - parent.z };
      // Overview vertices are offsets from the parent; Exploration vertices are relative to the craft.
      const anchor = this.viewMode === "overview" ? parentId : id;
      this.origin.toLocal(this.globalPositions.get(anchor) ?? this.labelScratch.set(0, 0, 0), trail.line.position);
      trail.update(tdbMs, this.viewMode, relative, focused, frame);
    }
  }

  private globalVector(id: ObjectId): Vector3 {
    let global = this.globalPositions.get(id);
    if (!global) {
      global = new Vector3();
      this.globalPositions.set(id, global);
    }
    return global;
  }

  /**
   * Minor bodies: offsets from their parent are recomputed round-robin
   * (MINOR_REFRESH_PER_FRAME per frame) unless drawn or focused, then added to the
   * parent's current position. Hidden bodies are at most a few frames stale.
   */
  private updateMinorPositions(modeledKm: Map<ObjectId, Cartesian>, overview: Map<ObjectId, Cartesian> | null): void {
    const count = this.minor.length;
    if (!count) return;
    const epoch = this.options.simulationEpoch;
    if (this.minorMode !== this.viewMode) {
      this.minorMode = this.viewMode;
      for (const record of this.minor) record.displayOffset = null;
    }
    for (let index = 0; index < count; index++) {
      const record = this.minor[index];
      const { object, body } = record;
      const inSlice = (index - this.minorCursor + count) % count < MINOR_REFRESH_PER_FRAME;
      record.evaluate = !body.culled || inSlice || record.offsetKm === null
        || object.id === this.selected || object.id === this.followed;
      if (record.evaluate || record.offsetKm === null)
        record.offsetKm = modeledRelativePositionKm(object, this.days, epoch);
      if (overview && (record.evaluate || record.displayOffset === null))
        record.displayOffset = displayOrbitAt(object, this.days, epoch);
      const parentKm = modeledKm.get(object.parentId!) ?? ORIGIN;
      const offset = record.offsetKm;
      record.km.x = parentKm.x + offset.x;
      record.km.y = parentKm.y + offset.y;
      record.km.z = parentKm.z + offset.z;
      modeledKm.set(object.id, record.km);
      const global = this.globalVector(object.id);
      if (overview) {
        const parentDisplay = overview.get(object.parentId!) ?? ORIGIN;
        const display = record.displayOffset!;
        record.display.x = parentDisplay.x + display.x;
        record.display.y = parentDisplay.y + display.y;
        record.display.z = parentDisplay.z + display.z;
        overview.set(object.id, record.display);
        global.set(record.display.x, record.display.y, record.display.z);
      } else {
        global.set(record.km.x / KM_PER_EXPLORATION_UNIT, record.km.y / KM_PER_EXPLORATION_UNIT, record.km.z / KM_PER_EXPLORATION_UNIT);
      }
      if (!body.culled) body.rotate(this.days, epoch);
    }
    this.minorCursor = (this.minorCursor + MINOR_REFRESH_PER_FRAME) % count;
  }

  private applyRelativePositions(): void {
    for (const body of this.curatedBodies) {
      this.origin.toLocal(this.globalPositions.get(body.data.id)!, body.anchor.position);
      this.updateOrbitLine(body);
    }
    const pixelScale = this.height / (2 * Math.tan(MathUtils.degToRad(this.camera.fov) / 2));
    for (const record of this.minor) {
      const { body, object } = record;
      if (record.evaluate) {
        this.origin.toLocal(this.globalPositions.get(object.id)!, body.anchor.position);
        const distance = Math.max(1e-9, body.anchor.position.distanceTo(this.camera.position));
        const focused = object.id === this.selected || object.id === this.followed;
        // Overview shows Sun-orbiting minor bodies only; the hundreds of small moons
        // appear in Exploration (selecting any body switches to Exploration).
        const inContext = this.viewMode !== "overview" || object.parentId === "sun";
        const culled = !(focused || (inContext && (body.renderRadius / distance) * pixelScale > 0.25));
        // Culled bodies leave the scene graph (no matrix updates, traversal, picking or
        // labels); they rejoin with a fresh position, never a stale world matrix.
        if (culled) {
          if (body.anchor.parent) this.solarRoot.remove(body.anchor);
          if (record.label && !record.label.hidden) record.label.hidden = true;
        } else if (!body.anchor.parent) this.solarRoot.add(body.anchor);
        body.culled = culled;
      }
      if (object.parentId === "sun" || object.id === this.selected || body.hasOrbitLine)
        this.updateOrbitLine(body);
    }
    this.solarRoot.updateMatrixWorld(true);
  }

  /** Orbit lines are shown in Overview; minor bodies build theirs on first use. */
  private updateOrbitLine(body: CelestialBody): void {
    const parentId = body.data.parentId;
    if (!parentId) return;
    // Like labels: planets/curated bodies and dwarf planets (≥400 km). Small asteroids,
    // comets and minor moons get no Overview orbit, so the view stays legible.
    const shown = this.viewMode === "overview" && this.orbitsVisible &&
      (body.data.id === this.selected
        || (parentId === "sun" && (body.curated || body.data.radiusKm >= OVERVIEW_MINOR_MIN_RADIUS_KM)));
    if (!body.curated && !shown && !body.hasOrbitLine) return;
    const orbit = body.orbit;
    if (!orbit) return;
    if (!body.curated) {
      if (shown && !orbit.parent) this.solarRoot.add(orbit);
      else if (!shown && orbit.parent) this.solarRoot.remove(orbit);
    }
    if (shown || body.curated)
      this.origin.toLocal(this.globalPositions.get(parentId) ?? this.labelScratch.set(0, 0, 0), orbit.position);
    orbit.visible = shown;
  }

  /** Camera bound in exploration: the classic 1,000,000 units, or 1.25 × the focus distance. */
  private explorationBound(): number {
    const focus = this.followed ?? this.selected;
    const position = focus ? this.globalPositions.get(focus) : undefined;
    return Math.max(EXPLORATION_MIN_BOUND, position ? position.length() * 1.25 : 0);
  }

  private getGlobalPosition(id: ObjectId, target = new Vector3()): Vector3 {
    return target.copy(this.globalPositions.get(id) ?? new Vector3());
  }

  private readonly animate = (now: number): void => {
    if (this.disposed || this.failed || this.suspended || document.hidden) return;
    try {
      this.renderFrame(now);
    } catch (error) {
      this.fail(
        error instanceof Error
          ? `The 3D explorer could not continue: ${error.message}`
          : "The 3D explorer encountered a graphics error.",
      );
    }
  };

  private fail(message: string): void {
    if (this.disposed || this.failed) return;
    this.failed = true;
    cancelAnimationFrame(this.frame);
    this.flight.pause();
    this.look.pause();
    this.controller.release();
    this.lunar?.release();
    this.options.onError(message);
  }

  private renderFrame(now: number): void {
    this.frame = requestAnimationFrame(this.animate);
    const delta = this.lastFrame
      ? Math.min((now - this.lastFrame) / 1000, 0.1)
      : 0;
    this.lastFrame = now;
    this.days = advanceSimulationDays(this.days, delta, this.playing, this.speed, Date.now(), this.options.simulationEpoch);
    liveClock.utcMs = simulationUtcMs(this.days, this.options.simulationEpoch);
    this.updateBodies();
    if (this.followed && !this.localView) {
      const destination = this.getGlobalPosition(this.followed);
      if (this.flight.flying) {
        if (this.flight.orbiting) {
          const distance = this.flight.offset.length();
          if (this.orbitAim) this.flight.offset.copy(this.orbitAim());
          else this.flight.offset.copy(this.getGlobalPosition("sun")).sub(destination);
          this.flight.offset.setLength(distance);
        }
        const sampled = this.flight.sample(destination);
        this.origin.toLocal(sampled.position, this.camera.position);
        this.origin.toLocal(sampled.target, this.controller.controls.target);
        if (!this.flight.flying && this.pendingMinimum !== null) {
          this.controller.controls.minDistance = this.pendingMinimum;
          this.pendingMinimum = null;
        }
      } else {
        const movement = destination.clone().sub(this.lastFollowPosition);
        this.camera.position.add(movement);
        this.controller.controls.target.add(movement);
      }
      this.lastFollowPosition.copy(destination);
    }
    if (this.lunar) {
      const rotation = this.bodyRotation(this.lunar.bodyId);
      const moonPosition = this.getGlobalPosition(this.lunar.bodyId);
      this.lunar.update(
        delta,
        this.getGlobalPosition("sun").sub(moonPosition).normalize().applyQuaternion(rotation.clone().invert()),
        (moonPosition.distanceTo(this.getGlobalPosition("sun")) * KM_PER_EXPLORATION_UNIT) / KM_PER_AU,
        this.width / this.height,
        this.height,
      );
      const pose = this.lunar.pose;
      if (pose) {
        this.origin.toLocal(
          fromMoonFixedMeters(pose.positionM, moonPosition, rotation),
          this.camera.position,
        );
        this.camera.quaternion
          .copy(rotation)
          .multiply(this.lunar.navigation.camera.quaternion);
        this.camera.up.copy(pose.up).applyQuaternion(rotation);
        this.controller.controls.target
          .copy(this.camera.position)
          .add(pose.forward.clone().applyQuaternion(rotation));
      }
      if (this.lunar.error) {
        this.lunar.report();
        this.stopLunar(false);
      } else if (this.lunar.complete) this.stopLunar();
    } else if (this.rings) {
      this.updateRingVisit(delta);
    } else {
      if (this.look.active) {
        const towardSun = this.getGlobalPosition("sun").sub(
          this.origin.toGlobal(this.camera.position),
        );
        const direction = this.look.sample(towardSun);
        const radius = this.bodies.get(this.referenceId)?.renderRadius ?? 1;
        this.controller.controls.target
          .copy(this.camera.position)
          .addScaledVector(direction, Math.max(0.01, radius) * 4);
      }
      // The star map normally takes over at once; if it never does, give the view back.
      if (this.departedFrom && now - this.departedAt > 5000) this.restoreDeparture();
      if (this.departure) this.stepDeparture(now);
      else if (!this.departedFrom) this.controller.update(delta);
      this.fitNearPlane();
    }
    this.boundAndRebase();
    this.applyRelativePositions();
    this.updateTrails();
    this.updateSunlight();
    this.solar.update({
      positionsKm: this.modeledKm,
      renderPositions: this.globalPositions,
      origin: this.origin,
      camera: this.camera,
      viewMode: this.viewMode,
      referenceId: this.referenceId,
      delta,
      viewportHeight: this.height,
      observerSurface: this.lunar?.observerSurface,
      localBodyId: this.lunar?.bodyId,
      targetId: this.viewMode === "exploration" && !this.lunar && this.selected ? this.selected : undefined,
      utcMs: liveClock.utcMs,
    });
    this.lunar?.setSolarVisibility(this.solar.lunarIlluminationFraction);
    this.stars.update(
      this.camera.position,
      this.renderManager.renderer.getPixelRatio(),
      this.renderManager.renderer.toneMappingExposure,
    );
    this.deepSky.load();
    this.brightStars.load();
    const skyVisibility = this.lunar?.ready ? this.lunar.backgroundVisibility : 1;
    const skyAdaptation = this.lunar?.ready ? this.lunar.backgroundAdaptation : 1;
    const skyExposure = this.renderManager.renderer.toneMappingExposure;
    this.deepSky.update(this.camera.position, skyVisibility, skyExposure, skyAdaptation);
    this.deepSky.mesh.visible = this.deepSky.ready;
    this.brightStars.update(
      this.camera.position,
      this.deepSky.ready ? skyVisibility : 0,
      this.renderManager.renderer.getPixelRatio(),
      skyExposure,
      skyAdaptation,
    );
    // Seeded placeholder points only until the map glow and its measured star layer load.
    this.stars.points.visible = !this.deepSky.ready || !this.brightStars.ready;
    if (this.lunar?.ready && this.stars.points.visible)
      this.stars.points.material.uniforms.exposureVisibility.value *= this.lunar.backgroundVisibility * skyAdaptation;
    for (const body of this.curatedBodies) {
      const local = !!this.lunar?.ready && body.data.id === this.lunar.bodyId;
      body.anchor.visible = !body.culled && !(local && !this.lunar?.atmospheric);
      body.setAtmosphericInterior(local && !!this.lunar?.atmospheric);
    }
    this.stripUploader.step();
    if (this.shadersWarm) {
      this.renderManager.beginFrame();
      try {
        this.renderManager.renderer.render(this.scene, this.camera);
        this.lunar?.render(this.renderManager.renderer);
        this.rings?.render(this.renderManager.renderer);
      } finally {
        this.renderManager.endFrame();
      }
    }
    if (this.localView) {
      this.labels.forEach((label) => {
        label.hidden = true;
      });
      if (this.gateway.selectedStar !== null) this.gateway.clear();
      solarTarget.place(null);
    } else this.updateLabels();
    // Leaving for the stars: no new shapes or maps for a view about to be hidden (an 8192 px
    // Earth map decoded and uploaded mid-trip froze the hand-over for over a second).
    const leaving = !!this.departure || !!this.departedFrom;
    // Seeded small-body shapes replace placeholder spheres once they span a few
    // pixels; at most one synchronous build per frame.
    const shapeScale = this.height / (2 * Math.tan(MathUtils.degToRad(this.camera.fov) / 2));
    for (const body of this.bodies.values()) {
      if (leaving) break;
      if (body.culled || !body.hasIrregularShape) continue;
      body.anchor.getWorldPosition(this.world);
      const distance = Math.max(1e-9, this.camera.position.distanceTo(this.world));
      if (body.ensureShape((body.renderRadius / distance) * shapeScale, body.data.id === this.selected)) break;
    }
    // The selected body, and any world filling much of the view (Earth behind Hubble), receive
    // the preset's map; other visible worlds use the small verified variant. From low orbit,
    // Earth's map switches to its native resolution where the device can hold it. Loading is
    // asynchronous, never pixel work per frame.
    const presetSize = this.currentTextureSize();
    const closeRange = this.closeRangeTexturesAllowed();
    for (const body of this.bodies.values()) {
      if (leaving) break;
      if (body.culled) continue;
      body.anchor.getWorldPosition(this.world);
      const distance = Math.max(1e-9, this.camera.position.distanceTo(this.world));
      let textureSize = 512;
      if (this.viewMode === "exploration" && (body.data.id === this.selected || (body.renderRadius / distance) * shapeScale > this.height * 0.25)) {
        textureSize = presetSize;
        if (closeRange && hasCloseRangeSurface(body.data.id)) {
          const needed = neededTextureHeight(body.renderRadius, distance - body.renderRadius, 1 / shapeScale);
          if (closeRangeWanted(needed, body.requestedTextureSize >= CLOSE_RANGE_TEXTURE_SIZE)) textureSize = CLOSE_RANGE_TEXTURE_SIZE;
        }
      }
      if (
        (this.viewMode === "overview" || distance < body.renderRadius * 1000) &&
        body.needsTexture(textureSize)
      ) {
        void body.ensureTexture(textureSize);
        break;
      }
    }
    this.frameCount++;
    if (now - this.lastTelemetry >= 400) {
      const elapsed = now - this.lastTelemetry;
      this.fps = Math.round((this.frameCount * 1000) / Math.max(elapsed, 1));
      this.frameCount = 0;
      this.lastTelemetry = now;
      this.reportAssetStatus();
      this.lunar?.report();
      this.options.onSolarTelemetry?.(this.solar.telemetry);
      this.reportDiagnostics();
      this.options.onTelemetry({
        simulationDays: this.days,
        fps: this.fps,
        cameraDistance: this.camera.position.distanceTo(
          this.controller.controls.target,
        ),
        quality: this.renderManager.qualityLabel,
        atOuterEdge: this.atOuterEdge(),
        outwardProximity: this.outwardProximity(),
        targetRangeKm: this.targetRangeKm(),
        targetSunKm: this.targetSunKm(),
      });
      if (now - this.lastAdapt > 5000) {
        // Descents/ascents (loading, scripted flight) are not representative frames.
        const transitioning = (!!this.lunar && !this.lunar.onSurface) || (!!this.rings && !this.rings.inside);
        if (!transitioning) {
          this.renderManager.adapt(this.fps);
          this.lunar?.adapt(this.fps);
        }
        this.lastAdapt = now;
      }
    }
  }

  private boundAndRebase(): void {
    const global = this.origin.toGlobal(this.camera.position);
    if (this.viewMode === "exploration" && !this.flight.flying && !this.localView && !this.departure && !this.departedFrom) {
      // Translation can move the orbit pivot as well as the eye; prevent either
      // keyboard movement or free-flight dolly from crossing a solid surface.
      for (const body of this.bodies.values()) {
        // A culled minor body is sub-pixel, so the camera cannot be inside it.
        if (body.culled) continue;
        const minimum = body.outerRenderRadius * 1.025;
        const known = this.globalPositions.get(body.data.id);
        if (known && known.distanceToSquared(global) >= minimum * minimum) continue;
        const center = this.getGlobalPosition(body.data.id);
        const displacement = global.clone().sub(center);
        if (displacement.lengthSq() >= minimum * minimum) continue;
        if (displacement.lengthSq() < 1e-12) displacement.set(1, 0, 0);
        const correction = center
          .add(displacement.setLength(minimum))
          .sub(global);
        global.add(correction);
        this.camera.position.add(correction);
        this.controller.controls.target.add(correction);
      }
    }
    // Exploration reaches the focused body even beyond ~67 AU (Eris, Gonggong, Sedna).
    const boundary = this.viewMode === "overview" ? 1000 : this.explorationBound();
    if (global.length() > boundary) {
      const bounded = global.clone().clampLength(0, boundary);
      const delta = bounded.sub(global);
      this.camera.position.add(delta);
      this.controller.controls.target.add(delta);
    }
    const shift = this.origin.rebase(this.camera.position);
    if (!shift) return;
    this.camera.position.sub(shift);
    this.controller.controls.target.sub(shift);
  }

  private currentTextureSize(): number {
    return qualityConfig(
      this.quality,
      window.devicePixelRatio,
      this.renderManager.mobile,
    ).textureSize;
  }

  /** Native-resolution close-range maps: desktop High or Auto, as in the ISS view. */
  private closeRangeTexturesAllowed(): boolean {
    return (
      (this.quality === "high" || this.quality === "auto") &&
      !this.renderManager.mobile &&
      this.renderManager.renderer.capabilities.maxTextureSize >= 8192
    );
  }

  private reportAssetStatus(): void {
    if (!this.selected) return;
    const status = this.bodies.get(this.selected)?.textureStatus;
    if (!status) return;
    const signature = `${this.selected}:${status.state}:${status.messages.join("|")}`;
    if (signature === this.lastAssetStatus) return;
    this.lastAssetStatus = signature;
    this.options.onAssetStatus?.({ objectId: this.selected, ...status });
  }

  /**
   * Keep the near plane as far out as the focused body allows. Close to a small object (a
   * 13 m spacecraft) the flight sets a 1 m near plane, and against a 12-billion-km far plane
   * that leaves ~13 km of depth precision at Earth 470 km away: its cloud layer (12 km up)
   * then fights the ground in sawtooth stripes. Half the gap to the focus surface, capped at
   * 10 km, restores precision; larger bodies keep their existing, larger near plane.
   */
  private fitNearPlane(): void {
    if (this.viewMode !== "exploration" || this.localView) return;
    const body = this.bodies.get(this.referenceId);
    if (!body) return;
    const gap = this.origin.toGlobal(this.camera.position).distanceTo(this.getGlobalPosition(this.referenceId)) - body.outerRenderRadius;
    const floor = Math.max(body.renderRadius * 0.005, 1e-7);
    const near = Math.max(floor, Math.min(gap * 0.5, MAX_FITTED_NEAR));
    if (Math.abs(near - this.camera.near) > this.camera.near * 0.05) {
      this.camera.near = near;
      this.camera.updateProjectionMatrix();
    }
  }

  private updateSunlight(): void {
    const focus = this.bodies.get(this.referenceId);
    const radius = focus?.renderRadius ?? 5;
    const global = this.getGlobalPosition(this.referenceId);
    const sunPosition = this.getGlobalPosition("sun");
    const towardSun =
      global.distanceToSquared(sunPosition) > 0.001
        ? sunPosition.clone().sub(global).normalize()
        : new Vector3(0.8, 0.7, 0.4).normalize();
    const target =
      this.viewMode === "overview"
        ? this.origin.toLocal(new Vector3())
        : this.origin.toLocal(global);
    const distance = Math.max(80, radius * 14);
    this.sunlight.target.position.copy(target);
    this.sunlight.position.copy(target).addScaledVector(towardSun, distance);
    // Shadows stay on with the Sun in focus (it neither casts nor receives them; nothing else is
    // inside the shadow frustum around it), so arriving there does not switch shader variants.
    this.applyShadows(this.viewMode === "exploration");
    const extent = radius * (this.selected === "saturn" ? 3 : 1.6);
    const shadowCamera = this.sunlight.shadow.camera;
    shadowCamera.left = -extent;
    shadowCamera.right = extent;
    shadowCamera.top = extent;
    shadowCamera.bottom = -extent;
    shadowCamera.near = 0.01;
    shadowCamera.far = distance * 2 + radius * 5;
    this.sunlight.shadow.normalBias = radius * 0.001;
    shadowCamera.updateProjectionMatrix();
    this.sunlight.target.updateMatrixWorld();
    this.sunlight.updateMatrixWorld();
    for (const body of this.bodies.values()) {
      body.setCastsShadow(body.data.id === this.referenceId);
      if (body.culled) continue; // refreshed in the frame it becomes visible
      const bodyPosition = this.getGlobalPosition(body.data.id);
      body.updateLighting(
        bodyPosition.distanceToSquared(sunPosition) > 0.001
          ? sunPosition.clone().sub(bodyPosition).normalize()
          : towardSun,
      );
    }
  }

  /**
   * Sunlight shadows on or off. Every lit material has a program per shadow state, so the
   * switch (to and from the overview) recompiled them all at once on the main thread: a
   * freeze of a second or more. Compile the other state's programs off the main thread first
   * and switch once they are linked; frames keep the current state meanwhile.
   */
  private applyShadows(wanted: boolean): void {
    if (wanted === this.sunlight.castShadow) {
      this.shadowSwitch = null;
      return;
    }
    // Before the first frame's shaders are warm there is nothing drawn to keep.
    if (!this.shadersWarm) {
      this.sunlight.castShadow = wanted;
      return;
    }
    if (this.shadowSwitch === wanted) return;
    this.shadowSwitch = wanted;
    this.sunlight.castShadow = wanted;
    const compiled = this.renderManager.compileVariants(this.scene, this.camera, this.scene);
    this.sunlight.castShadow = !wanted;
    void compiled.then(() => {
      if (this.disposed || this.shadowSwitch !== wanted) return;
      this.shadowSwitch = null;
      this.sunlight.castShadow = wanted;
    });
  }

  private updateLabels(): void {
    this.camera.updateMatrixWorld();
    this.gateway.update(this.width, this.height);
    const cameraDirection = this.camera.getWorldDirection(this.labelDirection);
    const pixelScale = this.height / (2 * Math.tan(MathUtils.degToRad(this.camera.fov) / 2));
    for (const body of this.curatedBodies) {
      const label = this.labels.get(body.data.id);
      // Curated bodies are culled only when unavailable (a spacecraft outside its trajectory).
      if (body.culled) {
        if (label && !label.hidden) label.hidden = true;
        continue;
      }
      this.updateLabel(body, label, cameraDirection, pixelScale);
    }
    // Culled minor bodies were hidden when they were culled; skip them entirely.
    for (const record of this.minor)
      if (!record.body.culled) this.updateLabel(record.body, record.label, cameraDirection, pixelScale);
    this.placeTarget(cameraDirection, pixelScale);
  }

  /** The selected body's disk on screen, for the target reticle (written to the DOM, not React). */
  private placeTarget(cameraDirection: Vector3, pixelScale: number): void {
    const body = this.selected ? this.bodies.get(this.selected) : undefined;
    if (!body || body.culled || this.departure || this.departedFrom) {
      solarTarget.place(null);
      return;
    }
    body.anchor.getWorldPosition(this.world);
    if (this.labelScratch.copy(this.world).sub(this.camera.position).dot(cameraDirection) <= 0) {
      solarTarget.place(null);
      return;
    }
    const distance = Math.max(this.camera.position.distanceTo(this.world), 1e-5);
    this.projected.copy(this.world).project(this.camera);
    const x = ((this.projected.x + 1) * this.width) / 2;
    const y = ((1 - this.projected.y) * this.height) / 2;
    const extent = body.data.id === "saturn" ? body.renderRadius * SATURN_RING_EXTENT : body.outerRenderRadius;
    const radius = (extent / distance) * pixelScale;
    solarTarget.place(placementShown(x, y, radius, this.width, this.height) ? { x, y, radius } : null);
  }

  private targetRangeKm(): number | null {
    const body = this.selected ? this.bodies.get(this.selected) : undefined;
    if (!body || this.viewMode !== "exploration") return null;
    body.anchor.getWorldPosition(this.world);
    return this.camera.position.distanceTo(this.world) * KM_PER_EXPLORATION_UNIT;
  }

  private targetSunKm(): number | null {
    if (!this.selected || this.selected === "sun") return null;
    const km = this.modeledKm.get(this.selected);
    const sun = this.modeledKm.get("sun");
    if (km && sun) return Math.hypot(km.x - sun.x, km.y - sun.y, km.z - sun.z);
    // Minor bodies are not in the curated model; in Exploration their scene positions are physical.
    if (this.viewMode !== "exploration") return null;
    const at = this.globalPositions.get(this.selected);
    const sunAt = this.globalPositions.get("sun");
    return at && sunAt ? at.distanceTo(sunAt) * KM_PER_EXPLORATION_UNIT : null;
  }

  private updateLabel(body: CelestialBody, label: HTMLButtonElement | undefined, cameraDirection: Vector3, pixelScale: number): void {
    if (!label) return;
    const id = body.data.id;
    body.anchor.getWorldPosition(this.world);
    const distance = this.camera.position.distanceTo(this.world);
    const behind =
      this.labelScratch.copy(this.world).sub(this.camera.position).dot(cameraDirection) <= 0;
    this.projected.copy(this.world).project(this.camera);
    const radiusPixels = (body.renderRadius / Math.max(distance, 0.00001)) * pixelScale;
    const show =
      this.labelsVisible &&
      !behind &&
      this.projected.z < 1 &&
      Math.abs(this.projected.x) < 1.1 &&
      Math.abs(this.projected.y) < 1.1 &&
      (this.viewMode === "overview"
        ? id === this.selected || (body.curated
          ? body.data.parentId === "sun" || distance < 25
          // Hundreds of generated moons/small bodies: only large Sun-orbiters by default.
          : body.data.parentId === "sun" && body.data.radiusKm >= OVERVIEW_MINOR_MIN_RADIUS_KM)
        : radiusPixels > 2 && radiusPixels < 65);
    if (label.hidden === show) label.hidden = !show;
    if (show)
      label.style.transform = `translate(${((this.projected.x + 1) * this.width) / 2 + radiusPixels + 12}px,${((1 - this.projected.y) * this.height) / 2 - 8}px)`;
  }

  private installPicking(): void {
    const canvas = this.renderManager.renderer.domElement;
    const eventOptions = { signal: this.abort.signal };
    canvas.addEventListener(
      "pointerdown",
      (event) => {
        if (this.localView) return;
        this.activePointers.add(event.pointerId);
        if (this.activePointers.size > 1) {
          if (this.pointer) this.pointer.moved = true;
          return;
        }
        if (event.button === 0)
          this.pointer = {
            id: event.pointerId,
            x: event.clientX,
            y: event.clientY,
            time: performance.now(),
            moved: false,
          };
      },
      eventOptions,
    );
    canvas.addEventListener(
      "pointermove",
      (event) => {
        if (
          this.pointer &&
          Math.hypot(
            event.clientX - this.pointer.x,
            event.clientY - this.pointer.y,
          ) > 7
        )
          this.pointer.moved = true;
      },
      eventOptions,
    );
    canvas.addEventListener(
      "pointerup",
      (event) => {
        if (this.localView) return;
        this.activePointers.delete(event.pointerId);
        if (this.departure || this.departedFrom) {
          this.pointer = null;
          return;
        }
        const pointer = this.pointer;
        this.pointer = null;
        if (
          !pointer ||
          pointer.id !== event.pointerId ||
          pointer.moved ||
          performance.now() - pointer.time > 650
        )
          return;
        const bounds = canvas.getBoundingClientRect();
        this.raycaster.setFromCamera(
          new Vector2(
            ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
            (-(event.clientY - bounds.top) / bounds.height) * 2 + 1,
          ),
          this.camera,
        );
        const meshes = [...this.bodies.values()].flatMap((body) =>
          body.culled ? [] : body.pickables.filter((mesh) => mesh.visible),
        );
        const hit = this.raycaster.intersectObjects(meshes, false)[0];
        const picked = hit?.object.userData.objectId as ObjectId | undefined;
        if (hit && picked === "earth" && this.eclipsePicking && this.eclipseOverlay) {
          const point = this.eclipseOverlay.geographicAt(hit.point);
          this.options.onEarthPoint?.(point.latDeg, point.lonDeg);
          return;
        }
        if (!picked) {
          // Empty sky: a real catalogue star there can be selected and travelled to.
          this.gateway.pickSky(this.raycaster.ray.direction);
          return;
        }
        this.gateway.clear();
        const now = performance.now();
        this.options.onSelect(picked);
        if (this.lastTap?.id === picked && now - this.lastTap.time < 350)
          this.focusObject(picked);
        this.lastTap = { id: picked, time: now };
      },
      eventOptions,
    );
    canvas.addEventListener(
      "pointercancel",
      (event) => {
        this.activePointers.delete(event.pointerId);
        this.pointer = null;
      },
      eventOptions,
    );
    canvas.addEventListener(
      "lostpointercapture",
      (event) => {
        // OrbitControls releases capture inside pointerup; let that click finish first.
        queueMicrotask(() => {
          this.activePointers.delete(event.pointerId);
          if (this.pointer?.id === event.pointerId) this.pointer = null;
        });
      },
      eventOptions,
    );
    window.addEventListener(
      "blur",
      () => {
        this.activePointers.clear();
        this.pointer = null;
        this.lastTap = null;
      },
      eventOptions,
    );
  }

  private resize(): void {
    // A hidden (suspended) view measures 0 × 0; it is resized again when it resumes.
    if (this.suspended) return;
    const oldAspect = this.camera.aspect;
    this.width = Math.max(this.container.clientWidth, 1);
    this.height = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = this.width / this.height;
    // Solar observation distances are physical measurements; a layout change
    // must not move the observer or alter the Sun's apparent angular diameter.
    if (
      this.followed &&
      this.followed !== "sun" &&
      this.viewMode === "exploration" &&
      !this.localView
    ) {
      const ratio =
        orbitalCameraDistance(1, this.camera.aspect) /
        orbitalCameraDistance(1, oldAspect);
      this.camera.position
        .sub(this.controller.controls.target)
        .multiplyScalar(ratio)
        .add(this.controller.controls.target);
      if (this.flight.flying) this.flight.offset.multiplyScalar(ratio);
    }
    this.setCompositionOffset();
    this.camera.updateProjectionMatrix();
    this.renderManager.resize(this.width, this.height);
  }

  private setCompositionOffset(): void {
    if (this.localView) {
      this.camera.clearViewOffset();
      return;
    }
    if (this.camera.aspect < 1 && this.viewMode === "exploration") {
      this.camera.setViewOffset(
        this.width,
        this.height,
        0,
        Math.min(36, this.height * 0.045),
        this.width,
        this.height,
      );
    } else {
      this.camera.clearViewOffset();
    }
  }

  private readonly visibilityChanged = (): void => {
    cancelAnimationFrame(this.frame);
    this.lastFrame = 0;
    this.frameCount = 0;
    this.lastTelemetry = performance.now();
    this.activePointers.clear();
    this.pointer = null;
    this.lastTap = null;
    this.lunar?.release();
    if (document.hidden) {
      this.flight.pause();
      this.look.pause();
    } else if (!this.disposed && !this.failed && !this.suspended) {
      this.flight.resume();
      this.look.resume();
      this.frame = requestAnimationFrame(this.animate);
    }
  };

  /**
   * Hand the screen to another view (the star map) and keep everything for an instant return:
   * no frames, input or GPU work meanwhile. A surface visit ends at once.
   */
  setSuspended(suspended: boolean): void {
    if (suspended === this.suspended || this.disposed) return;
    this.suspended = suspended;
    cancelAnimationFrame(this.frame);
    this.lastFrame = 0;
    this.frameCount = 0;
    this.activePointers.clear();
    this.pointer = null;
    this.lastTap = null;
    this.gateway.setEnabled(!suspended);
    if (suspended) {
      // Leaving for a star (finished or not): come back to the view the trip started from.
      this.restoreDeparture();
      this.stopLunar(false);
      this.stopRings();
      this.flight.pause();
      this.look.pause();
      return;
    }
    this.flight.resume();
    this.look.resume();
    this.lastTelemetry = performance.now();
    // Judge the frame rate afresh: the clock ran on while hidden, and the first frames back
    // (new shapes, maps and programs) are not representative.
    this.lastAdapt = this.lastTelemetry;
    this.renderManager.restartAdaptiveGrace(this.lastTelemetry);
    this.resize();
    // Draw the current pose now, before the browser paints (resuming runs in a layout effect):
    // waiting for the next animation frame would show the frame from when this view was hidden.
    if (!this.failed && !document.hidden) this.animate(performance.now());
  }

  /** The real star catalogue, for picking stars in the sky (loaded on first need). */
  setStarCatalog(catalog: StarCatalog): void {
    this.gateway.setCatalog(catalog);
  }

  /** Start the trip to a star picked in the sky (unit `direction` from the Sun toward it). */
  private departTo(star: number, direction: Vector3): void {
    if (this.disposed || this.suspended || this.localView || this.departure || this.departedFrom) return;
    const sun = this.getGlobalPosition("sun");
    const eye = this.origin.toGlobal(this.camera.position, new Vector3());
    const target = this.origin.toGlobal(this.controller.controls.target, new Vector3());
    this.flight.cancel();
    this.look.cancel();
    this.departure = {
      plan: new StarDeparture(eye.clone().sub(sun), this.camera.quaternion, direction, this.outerBoundary() * 0.9,
        Math.max(eye.distanceTo(target), 1e-6)),
      star,
      start: performance.now(),
      saved: { position: eye, target, followed: this.followed },
    };
    this.followed = null;
    this.pendingMinimum = null;
    this.controller.setEnabled(false);
  }

  /** One frame of the departure: pose from the plan; at the end, hand over to the star map. */
  private stepDeparture(now: number): void {
    const departure = this.departure!;
    const done = departure.plan.sample((now - departure.start) / 1000, this.departureOffset, this.departureQuaternion);
    this.origin.toLocal(this.getGlobalPosition("sun").add(this.departureOffset), this.camera.position);
    this.camera.quaternion.copy(this.departureQuaternion);
    this.camera.up.set(0, 1, 0).applyQuaternion(this.departureQuaternion);
    // Keep the orbit pivot ahead of the camera, so nothing jumps if the trip is cut short.
    this.controller.controls.target.copy(this.camera.position)
      .add(this.camera.getWorldDirection(this.edgeScratch).multiplyScalar(this.camera.near * 100));
    if (!done) return;
    this.departure = null;
    // Frozen at the hand-over point until hidden, then back to where the trip began.
    this.departedFrom = departure.saved;
    this.departedAt = now;
    const handoff = this.handoff();
    const forward = departure.plan.direction;
    this.options.onTravelToStar?.(departure.star, { ...handoff, forward: [forward.x, forward.y, forward.z] });
  }

  /** Back to the view a trip to the stars started from (when the star map takes the screen, or the trip is cut short). */
  private restoreDeparture(): void {
    const saved = this.departure?.saved ?? this.departedFrom;
    if (!saved) return;
    this.departure = null;
    this.departedFrom = null;
    this.gateway.clear();
    this.origin.toLocal(saved.position, this.camera.position);
    this.origin.toLocal(saved.target, this.controller.controls.target);
    this.camera.up.set(0, 1, 0);
    this.followed = saved.followed;
    if (saved.followed) this.lastFollowPosition.copy(this.getGlobalPosition(saved.followed));
    this.controller.setEnabled(true);
    this.controller.update(0);
    this.boundAndRebase();
  }

  /**
   * Arrive from the star map: the Sun in focus and the camera where the star map's camera was,
   * the same direction from the Sun, the distance kept inside this view's outer limit. With a
   * `target` other than the Sun, the camera then flies on to it from there.
   */
  arriveFromStars(handoff: SpaceHandoff, target: ObjectId = "sun"): void {
    const sunBody = this.bodies.get("sun");
    if (this.disposed || !sunBody) return;
    this.gateway.clear();
    this.focusObject("sun", true);
    const sun = this.getGlobalPosition("sun");
    const direction = new Vector3(...handoff.direction);
    if (!(direction.lengthSq() > 1e-12)) direction.set(0, 0, 1);
    direction.normalize();
    const distance = MathUtils.clamp(
      handoff.distanceKm / KM_PER_EXPLORATION_UNIT,
      sunBody.outerRenderRadius * 3,
      EXPLORATION_MIN_BOUND * 0.9,
    );
    this.origin.toLocal(sun.clone().addScaledVector(direction, distance), this.camera.position);
    this.origin.toLocal(sun, this.controller.controls.target);
    this.controller.update(0);
    this.boundAndRebase();
    this.applyRelativePositions();
    this.updateSunlight();
    this.camera.updateMatrixWorld();
    this.updateLabels();
    if (target !== "sun" && this.bodies.has(target)) this.focusObject(target);
  }

  /** Whether outward zoom now presses against the outer limit (orbiting, not flying or landed). */
  private atOuterEdge(): boolean {
    if (this.suspended || this.localView || this.flight.flying || this.departure || this.departedFrom || !this.controller.orbiting) return false;
    const controls = this.controller.controls;
    return this.distanceFromSun() >= this.outerBoundary() * 0.95 ||
      this.camera.position.distanceTo(controls.target) >= controls.maxDistance * 0.95;
  }

  private outerBoundary(): number {
    return this.viewMode === "overview" ? 1000 : this.explorationBound();
  }

  private distanceFromSun(): number {
    return this.origin.toGlobal(this.camera.position, this.edgeScratch)
      .sub(this.getGlobalPosition("sun", this.world)).length();
  }

  private outwardProximity(): number {
    const pulledOut = Math.min(
      this.distanceFromSun(),
      this.camera.position.distanceTo(this.controller.controls.target),
    );
    return pulledOut / this.outerBoundary();
  }

  /** Where the camera is relative to the Sun, for the star map (same axes; kilometres). */
  private handoff(): SpaceHandoff {
    const offset = this.origin.toGlobal(this.camera.position, new Vector3())
      .sub(this.getGlobalPosition("sun", this.edgeScratch));
    // The overview is compressed, not to scale: its distances mean nothing among the stars.
    const distanceKm = this.viewMode === "overview"
      ? OVERVIEW_DEPARTURE_KM
      : Math.max(offset.length() * KM_PER_EXPLORATION_UNIT, 1);
    if (!(offset.lengthSq() > 0)) offset.set(0, 0, 1);
    offset.normalize();
    return { direction: [offset.x, offset.y, offset.z], distanceKm };
  }

  setPlayback(playing: boolean, speed: number): void {
    this.playing = playing;
    this.speed = MathUtils.clamp(Number.isFinite(speed) ? speed : 1, 0, 365);
  }
  setTime(days: number): void {
    this.days = MathUtils.clamp(
      Number.isFinite(days) ? days : 0,
      -365250,
      365250,
    );
  }
  setQuality(quality: Quality): void {
    this.quality = quality;
    this.renderManager.setQuality(quality);
    this.lunar?.setQuality(quality);
    this.rings?.setQuality(quality);
    this.bodies
      .get("sun")
      ?.sunRenderer?.setQuality(quality, this.renderManager.mobile);
    const shadowSize = qualityConfig(
      quality,
      window.devicePixelRatio,
      this.renderManager.mobile,
    ).shadowMapSize;
    if (shadowSize > 0 && this.sunlight.shadow.mapSize.x !== shadowSize) {
      this.sunlight.shadow.map?.dispose();
      this.sunlight.shadow.map = null;
      this.sunlight.shadow.mapSize.set(shadowSize, shadowSize);
    }
    this.setStarDensity(this.density);
  }
  setStarDensity(density: number): void {
    this.density = MathUtils.clamp(
      Number.isFinite(density) ? density : 1,
      0.25,
      2,
    );
    this.stars.setCount(
      qualityConfig(
        this.quality,
        window.devicePixelRatio,
        this.renderManager.mobile,
      ).stars * this.density,
    );
  }
  setOrbitsVisible(visible: boolean): void {
    this.orbitsVisible = visible;
    this.applyRelativePositions();
  }
  setLabelsVisible(visible: boolean): void {
    this.labelsVisible = visible;
  }
  setCameraMode(mode: "orbit" | "free"): void {
    if (this.localView) return;
    this.look.cancel();
    this.flight.cancel();
    this.pendingMinimum = null;
    this.controller.setMode(mode);
    if (mode === "free") this.followed = null;
  }
  focusObject(id: ObjectId, instant = false): void {
    const body = this.bodies.get(id);
    if (!body || this.disposed) return;
    this.look.cancel();
    this.stopLunar();
    this.stopRings();
    this.lastAssetStatus = "";
    if (this.viewMode !== "exploration")
      this.configureCoordinateMode("exploration");
    const previous = this.selected ? this.bodies.get(this.selected) : undefined;
    if (
      previous &&
      previous !== body &&
      previous.textureStatus.state !== "unloaded"
    )
      void previous.ensureTexture(512);
    this.selected = id;
    this.referenceId = id;
    // Build the inspected shape now so framing and clearance use its true extent, and
    // refresh its orientation: a previously culled body was not rotated while hidden.
    body.ensureShape(Number.POSITIVE_INFINITY, true);
    if (body.hasIrregularShape) body.rotate(this.days, this.options.simulationEpoch);
    this.controller.setReferenceRadius(body.outerRenderRadius);
    this.controller.setMode("orbit");
    this.followed = id;
    this.bodies.forEach((candidate) =>
      candidate.setSelected(candidate.data.id === id),
    );
    this.labels.forEach((label, labelId) =>
      label.classList.toggle("is-selected", labelId === id),
    );
    const destination = this.getGlobalPosition(id);
    this.lastFollowPosition.copy(destination);
    // Look from the lit hemisphere, with an oblique angle exposing the terminator.
    const sunPosition = this.getGlobalPosition("sun");
    const towardSun =
      destination.distanceToSquared(sunPosition) > 0.0001
        ? sunPosition.sub(destination).normalize()
        : new Vector3(0.8, 0, 1);
    const offset = orbitalCameraOffset(
      body.outerRenderRadius,
      this.camera.aspect,
      towardSun,
      id === "saturn",
      new Vector3(0, 1, 0).applyQuaternion(body.tilted.quaternion),
    );
    if (body.hasIrregularShape) {
      // Start beside the long axis so a non-spherical outline is actually visible
      // (shape models' prime meridians are approximate).
      const longAxis = new Vector3(1, 0, 0).applyQuaternion(
        body.surface.getWorldQuaternion(new Quaternion()),
      );
      offset.copy(irregularBodyCameraOffset(
        body.outerRenderRadius, this.camera.aspect, towardSun, longAxis,
      ));
    }
    this.controller.controls.minDistance = 0.00001;
    this.controller.controls.maxDistance = 1_000_000;
    this.pendingMinimum = body.outerRenderRadius * (id === "saturn" ? 2.5 : 1.07);
    // Sub-kilometer bodies need a near plane closer than the default 1 km.
    this.camera.near = Math.max(body.renderRadius * 0.005, 1e-7);
    // Keep the Sun and planets inside the frustum when looking back from ~100 AU.
    this.camera.far = EXPLORATION_FAR + destination.length();
    this.camera.updateProjectionMatrix();
    const instantaneous =
      instant || matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.flight.start(
      this.origin.toGlobal(this.camera.position),
      this.origin.toGlobal(this.controller.controls.target),
      offset,
      instantaneous,
    );
    if (instantaneous) {
      const sampled = this.flight.sample(destination);
      this.origin.toLocal(sampled.position, this.camera.position);
      this.origin.toLocal(sampled.target, this.controller.controls.target);
      this.controller.controls.minDistance = this.pendingMinimum;
      this.pendingMinimum = null;
      this.controller.update(0);
      this.boundAndRebase();
      this.applyRelativePositions();
      this.updateSunlight();
      this.camera.updateMatrixWorld();
      this.updateLabels();
    }
    void body.ensureTexture(this.currentTextureSize());
    this.reportAssetStatus();
  }
  clearFocus(): void {
    this.look.cancel();
    this.stopLunar();
    this.stopRings();
    this.followed = null;
    this.selected = null;
    this.flight.cancel();
    this.pendingMinimum = null;
    this.bodies.forEach((body) => body.setSelected(false));
    this.labels.forEach((label) => label.classList.remove("is-selected"));
    this.controller.controls.minDistance =
      this.viewMode === "overview" ? 0.15 : 0.0001;
  }
  private configureCoordinateMode(mode: ViewMode): void {
    this.look.cancel();
    this.stopLunar();
    this.stopRings();
    this.flight.cancel();
    this.followed = null;
    this.pendingMinimum = null;
    this.viewMode = mode;
    this.asteroidBelt.points.visible = mode === "overview";
    this.origin.offset.set(0, 0, 0);
    this.camera.position.set(0, 0, 1);
    this.controller.controls.target.set(0, 0, 0);
    this.bodies.forEach((body) =>
      body.setRenderRadius(renderRadiusFor(body.data, mode)),
    );
    this.updateBodies();
    this.setCompositionOffset();
  }
  setViewMode(mode: ViewMode): void {
    if (mode === this.viewMode) return;
    this.configureCoordinateMode(mode);
    if (mode === "overview") this.resetView();
    else this.focusObject(this.selected ?? this.referenceId, true);
  }
  resetView(): void {
    if (this.viewMode === "exploration") {
      this.focusObject(this.selected ?? this.referenceId, true);
      return;
    }
    this.clearFocus();
    this.controller.setMode("orbit");
    this.controller.setReferenceRadius(5);
    this.controller.controls.maxDistance = 900;
    this.camera.near = 0.05;
    this.camera.far = 2000;
    this.camera.updateProjectionMatrix();
    const fit = Math.max(1, 1.5 / this.camera.aspect);
    this.origin.toLocal(
      new Vector3(0, 100, 145).multiplyScalar(fit),
      this.camera.position,
    );
    this.origin.toLocal(new Vector3(), this.controller.controls.target);
    this.controller.controls.update();
    this.boundAndRebase();
    this.applyRelativePositions();
    this.updateSunlight();
  }
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.lunar?.dispose();
    this.lunar = null;
    this.rings?.dispose();
    this.rings = null;
    this.eclipseOverlay?.dispose();
    this.eclipseOverlay = null;
    liveClock.utcMs = Number.NaN;
    cancelAnimationFrame(this.frame);
    this.abort.abort();
    this.observer.disconnect();
    this.flight.cancel();
    this.controller.dispose();
    this.look.cancel();
    this.bodies.forEach((body) => body.dispose());
    this.trails.forEach(({ trail }) => trail.dispose());
    this.trails.clear();
    if (scientificTextures.uploader === this.uploadTexture) scientificTextures.setUploader(null);
    this.stripUploader.dispose();
    this.stars.dispose();
    this.deepSky.dispose();
    this.brightStars.dispose();
    this.asteroidBelt.dispose();
    this.sunlight.shadow.dispose();
    this.labelRoot.remove();
    this.renderManager.dispose();
    this.scene.clear();
  }

  private bodyRotation(id: ObjectId): Quaternion {
    const body = this.bodies.get(id);
    return body
      ? body.tilted.quaternion.clone().multiply(body.surface.quaternion)
      : new Quaternion();
  }

  /** Descend to the selected body: to a prepared measured site by id, else its default. */
  beginLunarDescent(siteId?: string | null): void {
    if (
      this.disposed ||
      this.viewMode !== "exploration" ||
      !this.selected ||
      this.lunar
    )
      return;
    const body = this.bodies.get(this.selected);
    if (!body) return;
    const site = loadedMeasuredSite(siteId);
    if (siteId && site?.bodyId !== body.data.id) return;
    const profile = explorationProfile(body.data.id);
    const environment = environmentFor(body.data.id);
    if (profile.classification === "STAR" || (body.data.id !== "moon" && !environment)) return;
    this.look.cancel();
    if (this.flight.flying) this.focusObject(body.data.id, true);
    const rotation = this.bodyRotation(body.data.id);
    const inverse = rotation.clone().invert();
    const pose = {
      positionM: toMoonFixedMeters(
        this.origin.toGlobal(this.camera.position),
        this.getGlobalPosition(body.data.id),
        rotation,
      ),
      forward: this.camera
        .getWorldDirection(new Vector3())
        .applyQuaternion(inverse),
      up: new Vector3(0, 1, 0)
        .applyQuaternion(this.camera.quaternion)
        .applyQuaternion(inverse),
    };
    this.flight.cancel();
    this.followed = null;
    this.pendingMinimum = null;
    this.controller.setEnabled(false);
    this.lunar = new LunarExploration(this.renderManager.renderer.domElement, {
      body: body.data,
      // Land near the current view; the measured Moon and prepared sites use their fixed regions.
      landingDirection: pose.positionM.clone().normalize(),
      manifest: site,
      photoEnabled: this.surfacePhotoEnabled,
      quality: this.quality,
      mobile: this.renderManager.mobile,
      eyeHeightM: this.observerEyeHeightM,
      onTelemetry: (telemetry) => this.options.onLunarTelemetry?.(telemetry),
    });
    this.camera.clearViewOffset();
    // Loading and descending are not representative frame rates.
    this.renderManager.restartAdaptiveGrace();
    void this.lunar.prepare(pose, this.camera.aspect, this.height);
  }

  setSurfacePhotoEnabled(enabled: boolean): void {
    this.surfacePhotoEnabled = enabled;
    this.lunar?.setPhotoEnabled(enabled);
  }

  returnFromLunarSurface(): void {
    if (!this.lunar) return;
    if (!this.lunar.ready) this.stopLunar();
    else this.lunar.returnToOrbit();
  }

  skipLunarDescent(): void {
    this.lunar?.skipDescent();
  }

  setSurfaceMovement(forward: number, right: number): void {
    this.lunar?.navigation.setMoveInput(forward, right);
  }
  setObserverEyeHeight(heightM: number): void {
    this.observerEyeHeightM = MathUtils.clamp(
      Number.isFinite(heightM) ? heightM : 1.7,
      0.8,
      2.5,
    );
    this.lunar?.navigation.setEyeHeight(this.observerEyeHeightM);
  }
  setExposureEv(ev: number): void {
    this.solar.exposure.compensationEv = MathUtils.clamp(
      Number.isFinite(ev) ? ev : 0,
      -20,
      12,
    );
  }

  setAutomaticExposure(automatic: boolean): void {
    this.solar.exposure.automatic = automatic;
  }

  setSolarFilter(enabled: boolean): void {
    this.solar.exposure.solarFilter = enabled;
  }

  setBloomStrength(strength: number): void {
    this.solar.glareStrength = MathUtils.clamp(
      Number.isFinite(strength) ? strength : 0,
      0,
      1,
    );
  }

  setDiagnosticsEnabled(enabled: boolean): void {
    // React owns panel visibility; the engine always publishes the bounded telemetry sample.
    void enabled;
    this.reportDiagnostics();
  }

  private reportDiagnostics(): void {
    // Keep this low-frequency engine sample available even while its panel is
    // closed. The UI can be opened between telemetry ticks, and a stale
    // engine-side toggle must never leave its diagnostics panel empty.
    // This runs with the existing 400 ms telemetry cadence, never per frame.
    if (!this.options.onDiagnostics) return;
    this.options.onDiagnostics(
      sampleSceneDiagnostics({
        camera: this.camera,
        origin: this.origin,
        positionsKm: this.modeledKm,
        renderPositions: this.globalPositions,
        sunRenderRadius: this.bodies.get("sun")?.renderRadius ?? 0,
        selectedId: this.selected,
        viewMode: this.viewMode,
        effectiveExposureEv: this.solar.exposure.valueEv,
        automaticExposure: this.solar.exposure.automatic,
        lunarActive: this.lunar !== null,
      }),
    );
  }

  /** Rotate in place; selecting a planet and its physical illumination are unchanged. */
  /**
   * Advance the clock to the next time the Sun stands at least `altitudeDeg`
   * above the local horizon at the surface site (searching up to 60 days in
   * one-hour steps with the same ephemeris and spin models). Returns success.
   */
  skipToSurfaceDaylight(altitudeDeg = 20): boolean {
    if (!this.lunar?.onSurface) return false;
    const body = this.bodies.get(this.lunar.bodyId);
    if (!body) return false;
    const up = this.lunar.navigation.positionM.clone().normalize();
    const target = Math.sin(MathUtils.degToRad(altitudeDeg));
    const epoch = this.options.simulationEpoch;
    const toSun = new Vector3();
    for (let hours = 1; hours <= 24 * 60; hours++) {
      const days = this.days + hours / 24;
      const positions = modeledPositionsKm(this.curatedObjects, days, epoch);
      const bodyKm = positions.get(body.data.id);
      const sunKm = positions.get("sun");
      if (!bodyKm || !sunKm) return false;
      toSun.set(sunKm.x - bodyKm.x, sunKm.y - bodyKm.y, sunKm.z - bodyKm.z).normalize();
      const local = toSun.clone().applyQuaternion(body.rotationAt(days, epoch, toSun).invert());
      if (local.dot(up) >= target) {
        this.setTime(days);
        return true;
      }
    }
    return false;
  }

  /** True while standing on a planetary/lunar surface. */
  get isOnSurface(): boolean {
    return !!this.lunar?.onSurface;
  }

  /**
   * From a moon's surface, turn toward its planet. Tidally locked moons keep the planet
   * fixed in their sky; from the far hemisphere it never rises, and the view turns to
   * its bearing on the horizon instead.
   */
  lookAtParent(): boolean {
    if (!this.lunar?.onSurface) return false;
    const body = this.bodies.get(this.lunar.bodyId);
    const parentId = body?.data.parentId;
    if (!body || !parentId || parentId === "sun") return false;
    const direction = this.getGlobalPosition(parentId).sub(this.getGlobalPosition(body.data.id));
    if (direction.lengthSq() === 0) return false;
    direction.normalize().applyQuaternion(this.bodyRotation(body.data.id).invert());
    return this.lunar.lookToward(direction);
  }

  lookAtSun(): boolean {
    if (this.lunar) return this.lunar.lookAtSun();
    if (
      this.disposed ||
      this.failed ||
      this.localView ||
      this.viewMode !== "exploration" ||
      !this.bodies.has("sun")
    )
      return false;
    this.flight.cancel();
    this.pendingMinimum = null;
    this.followed = null;
    this.controller.setMode("free");
    this.look.start(
      this.camera.getWorldDirection(new Vector3()),
      matchMedia("(prefers-reduced-motion: reduce)").matches,
    );
    return true;
  }

  /** Move around the selected world to its illuminated hemisphere, following its modeled motion. */
  goToDaySide(): boolean {
    if (
      this.disposed ||
      this.failed ||
      this.localView ||
      this.viewMode !== "exploration" ||
      !this.selected ||
      this.selected === "sun"
    )
      return false;
    const body = this.bodies.get(this.selected);
    if (!body || !this.bodies.has("sun")) return false;
    const center = this.getGlobalPosition(this.selected);
    const direction = this.getGlobalPosition("sun").sub(center);
    if (direction.lengthSq() === 0) return false;
    this.look.cancel();
    this.orbitAim = null;
    this.controller.setMode("orbit");
    this.controller.setReferenceRadius(body.outerRenderRadius);
    this.followed = this.selected;
    this.lastFollowPosition.copy(center);
    this.controller.controls.minDistance = 0.00001;
    this.controller.controls.maxDistance = 1_000_000;
    this.pendingMinimum =
      body.outerRenderRadius * (this.selected === "saturn" ? 2.5 : 1.07);
    const fitRadius =
      body.outerRenderRadius * (this.selected === "saturn" ? 2.4 : 1);
    const offset = direction.setLength(
      orbitalCameraDistance(fitRadius, this.camera.aspect),
    );
    this.flight.startOrbit(
      this.origin.toGlobal(this.camera.position),
      this.origin.toGlobal(this.controller.controls.target),
      center,
      offset,
      this.pendingMinimum,
      matchMedia("(prefers-reduced-motion: reduce)").matches,
    );
    return true;
  }

  /** Show or hide the 2 August 2027 path of totality on the globe (built on first use). */
  setEclipseOverlay(visible: boolean): void {
    if (visible && !this.eclipseOverlay) {
      const earth = this.bodies.get("earth");
      if (!earth) return;
      this.eclipseOverlay = new EclipseOverlay(earth.surface, earth.data.display.radius, earth.data.radiusKm, ECLIPSE_ELEMENTS[0]);
      this.eclipseOverlay.setPlace(this.eclipsePlace);
    }
    if (this.eclipseOverlay) this.eclipseOverlay.visible = visible;
    if (!visible) this.eclipsePicking = false;
  }

  setEclipsePlace(place: { latDeg: number; lonDeg: number } | null): void {
    this.eclipsePlace = place;
    this.eclipseOverlay?.setPlace(place);
  }

  /** While on, a tap on the globe reports its point (onEarthPoint) instead of selecting Earth. */
  setEclipsePicking(picking: boolean): void {
    this.eclipsePicking = picking && !!this.eclipseOverlay?.visible;
  }

  /**
   * Fly around the Earth to look straight down on a geographic point (the camera then follows the
   * Earth's centre; the globe keeps turning under it). Selects the Earth first if needed.
   */
  viewEarthPoint(latDeg: number, lonDeg: number, framing = 0.5): boolean {
    if (this.disposed || this.failed || this.localView || this.viewMode !== "exploration") return false;
    if (!Number.isFinite(latDeg) || !Number.isFinite(lonDeg)) return false;
    const earth = this.bodies.get("earth");
    const overlay = this.eclipseOverlay;
    if (!earth || !overlay) return false;
    if (this.selected !== "earth") this.focusObject("earth", true);
    const aim = () => overlay.worldDirection(latDeg, lonDeg);
    this.look.cancel();
    this.controller.setMode("orbit");
    this.controller.setReferenceRadius(earth.outerRenderRadius);
    this.followed = "earth";
    const center = this.getGlobalPosition("earth");
    this.lastFollowPosition.copy(center);
    this.controller.controls.minDistance = 0.00001;
    this.controller.controls.maxDistance = 1_000_000;
    this.pendingMinimum = earth.outerRenderRadius * 1.07;
    this.orbitAim = aim;
    const offset = aim().setLength(orbitalCameraDistance(earth.outerRenderRadius * framing, this.camera.aspect));
    this.flight.startOrbit(
      this.origin.toGlobal(this.camera.position),
      this.origin.toGlobal(this.controller.controls.target),
      center,
      offset,
      this.pendingMinimum,
      matchMedia("(prefers-reduced-motion: reduce)").matches,
    );
    return true;
  }

  setSolarCorona(visible: boolean): void {
    this.solar.coronaEnabled = visible;
  }

  observeSunAtDistance(distanceAu: number): void {
    if (!Number.isFinite(distanceAu) || distanceAu < 0.006 || distanceAu > 50)
      return;
    this.focusObject("sun", true);
    const center = this.getGlobalPosition("sun");
    const direction = this.origin.toGlobal(this.camera.position).sub(center);
    if (direction.lengthSq() === 0) direction.set(0, 0, 1);
    const distance = (distanceAu * KM_PER_AU) / KM_PER_EXPLORATION_UNIT;
    this.origin.toLocal(
      center.clone().add(direction.setLength(distance)),
      this.camera.position,
    );
    this.origin.toLocal(center, this.controller.controls.target);
    this.camera.lookAt(this.controller.controls.target);
    this.controller.controls.update();
  }

  /** On the surface of a body or inside Saturn's rings: the view has its own camera and controls. */
  private get localView(): boolean {
    return !!this.lunar || !!this.rings;
  }

  /** Saturn's equatorial (ring-plane) frame: its orientation in the scene and its centre (global units). */
  private saturnFrame(): { tilt: Quaternion; center: Vector3 } | null {
    const saturn = this.bodies.get("saturn");
    if (!saturn) return null;
    return { tilt: saturn.tilted.getWorldQuaternion(new Quaternion()), center: this.getGlobalPosition("saturn") };
  }

  private canVisitRings(): boolean {
    return !this.disposed && !this.suspended && this.viewMode === "exploration" && !this.localView && this.selected === "saturn";
  }

  /** Fly into Saturn's rings (it must be selected in the exploration view). */
  beginRingVisit(region: RingRegionId): void {
    if (this.ringsLoading || !this.canVisitRings()) return;
    this.ringsLoading = true;
    import("../rings/RingVisit")
      .then(({ RingVisit }) => {
        this.ringsLoading = false;
        if (this.canVisitRings()) this.startRingVisit(RingVisit, region);
      })
      .catch(() => {
        // Offline or a stale deployment: the button stays usable for another try.
        this.ringsLoading = false;
      });
  }

  private startRingVisit(Visit: typeof RingVisit, region: RingRegionId): void {
    if (this.flight.flying) this.focusObject("saturn", true);
    const frame = this.saturnFrame();
    if (!frame) return;
    this.look.cancel();
    this.flight.cancel();
    this.followed = null;
    this.pendingMinimum = null;
    this.controller.setEnabled(false);
    this.camera.clearViewOffset();
    const inverse = frame.tilt.clone().invert();
    const cameraKm = this.origin.toGlobal(this.camera.position).sub(frame.center).applyQuaternion(inverse).multiplyScalar(KM_PER_EXPLORATION_UNIT);
    const sunTilted = this.getGlobalPosition("sun").sub(frame.center).normalize().applyQuaternion(inverse);
    this.rings = new Visit({
      element: this.renderManager.renderer.domElement,
      quality: this.quality,
      mobile: this.renderManager.mobile,
      region,
      onTelemetry: (telemetry) => this.options.onRingTelemetry?.(telemetry),
    });
    this.rings.begin(cameraKm, inverse.clone().multiply(this.camera.quaternion), sunTilted, this.days * 86400,
      matchMedia("(prefers-reduced-motion: reduce)").matches);
    this.renderManager.restartAdaptiveGrace();
  }

  setRingRegion(region: RingRegionId): void {
    this.rings?.setRegion(region, this.days * 86400);
  }

  setRingMovement(forward: number, right: number, up: number): void {
    this.rings?.setMovement(forward, right, up);
  }

  /** Leave the rings and fly back out to Saturn. */
  endRingVisit(): void {
    if (!this.rings) return;
    this.stopRings();
    this.focusObject("saturn");
  }

  /** The ring visit drives the main camera: Saturn, the distant rings and the sky are drawn from its pose. */
  private updateRingVisit(delta: number): void {
    const rings = this.rings;
    const frame = this.saturnFrame();
    if (!rings || !frame) return;
    const inverse = frame.tilt.clone().invert();
    const toSun = this.getGlobalPosition("sun").sub(frame.center);
    rings.update({
      delta,
      simSeconds: this.days * 86400,
      sunTilted: toSun.clone().normalize().applyQuaternion(inverse),
      sunDistanceAu: (toSun.length() * KM_PER_EXPLORATION_UNIT) / KM_PER_AU,
      fovDeg: this.camera.fov,
      aspect: this.camera.aspect,
      viewportHeight: this.height,
    });
    const global = rings.positionKm.clone().divideScalar(KM_PER_EXPLORATION_UNIT).applyQuaternion(frame.tilt).add(frame.center);
    this.origin.toLocal(global, this.camera.position);
    this.camera.quaternion.copy(frame.tilt).multiply(rings.orientation);
    this.camera.up.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
    this.controller.controls.target.copy(this.camera.position).add(new Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion));
    // The ring sheet nearer than this is the visit's own (particles and the unresolved sheet).
    const near = rings.mainViewNearM / 1000 / KM_PER_EXPLORATION_UNIT;
    if (this.camera.near !== near) {
      this.camera.near = near;
      this.camera.updateProjectionMatrix();
    }
  }

  private stopRings(report = true): void {
    if (!this.rings) return;
    this.rings.dispose();
    this.rings = null;
    this.renderManager.restartAdaptiveGrace();
    const saturn = this.bodies.get("saturn");
    if (saturn) {
      this.controller.setReferenceRadius(saturn.renderRadius);
      this.controller.controls.minDistance = saturn.renderRadius * 1.07;
    }
    this.controller.setEnabled(true);
    this.controller.setMode("orbit");
    this.camera.up.set(0, 1, 0);
    this.followed = "saturn";
    this.lastFollowPosition.copy(this.getGlobalPosition("saturn"));
    this.origin.toLocal(this.lastFollowPosition, this.controller.controls.target);
    this.setCompositionOffset();
    this.controller.release();
    if (report) this.options.onRingTelemetry?.({ ...initialRingTelemetry });
  }

  private stopLunar(report = true): void {
    if (!this.lunar) return;
    this.renderManager.restartAdaptiveGrace();
    const bodyId = this.lunar.bodyId;
    this.lunar.dispose();
    this.lunar = null;
    const moon = this.bodies.get(bodyId);
    if (moon) {
      moon.anchor.visible = true;
      this.controller.setReferenceRadius(moon.renderRadius);
      this.controller.controls.minDistance = moon.renderRadius * 1.07;
    }
    this.controller.setEnabled(true);
    this.controller.setMode("orbit");
    this.camera.up.set(0, 1, 0);
    this.followed = bodyId;
    this.lastFollowPosition.copy(this.getGlobalPosition(bodyId));
    this.origin.toLocal(
      this.lastFollowPosition,
      this.controller.controls.target,
    );
    this.setCompositionOffset();
    this.controller.release();
    if (report) this.options.onLunarTelemetry?.({ ...initialLunarTelemetry });
  }
}
