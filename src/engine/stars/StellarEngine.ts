import {
  AdditiveBlending, Color, MathUtils, Mesh, PerspectiveCamera, PlaneGeometry, Quaternion, Scene, ShaderMaterial,
  SphereGeometry, Vector2, Vector3,
} from "three";
import type { Quality } from "../../types/celestial";
import { initialLunarTelemetry, type LunarTelemetry } from "../../types/lunar";
import { EMPTY_SLOT_MAG, starDisplayName, type StarCatalog } from "../../data/stars/starCatalog";
import { GAIA_FLAG_RUWE, GAIA_FLAG_TEFF_FROM_COLOUR, GAIA_TIERS, gaiaPhotometry, loadGaiaDetail, loadGaiaTier, type GaiaTier } from "../../data/stars/gaiaStars";
import {
  DAYS_PER_JULIAN_YEAR, STAR_MOTION_LIMIT_YEARS, StarEpoch, yearsFromJ2000, type StarMotion,
} from "../../data/stars/starMotion";
import { notableSystems, type NotableSystem } from "../../data/stars/systemCensus";
import { MILKY_WAY_REF, type DeepRef, type DeepSkyCatalog } from "../../data/deep/deepSky";
import { RendererManager } from "../core/RendererManager";
import type { CosmicWebStatus } from "../deep/CosmicWebField";
import { DeepSkyLayer, photographicSkyWeight } from "../deep/DeepSkyLayer";
import { DeepSky } from "../effects/DeepSky";
import { StripUploader } from "../loaders/StripUploader";
import { ExoplanetDescent } from "./ExoplanetDescent";
import { descentStarRadiance } from "./exoplanetLanding";
import { HostMarkers } from "./HostMarkers";
import { forgetImaginedSystem, systemFor } from "./imaginedSystems";
import { extinctionBetween, reddening, type GalaxyStarDensity } from "./procedural/galaxyDensity";
import { ProceduralStarField } from "./procedural/ProceduralStarField";
import { RealStarIndex } from "./procedural/realStarIndex";
import { POPULATIONS, warmPopulationPools } from "./procedural/stellarPopulation";
import { julianDate } from "./keplerOrbit";
import { LabelPool, type LabelItem } from "./LabelPool";
import { HudShelter } from "./hudShelter";
import { placementShown, stellarTarget } from "../hud/targetChannel";
import type { DayPhaseTarget } from "./dayPhase";
import { PlanetarySystemView } from "./PlanetarySystemView";
import { planetShaderWarmup } from "./planetMaterial";
import { createNoiseVolume } from "../deep/noiseVolume";
import { StarCloud, starVisibility } from "./StarCloud";
import { StarPatternLines } from "./StarPatternLines";
import { createStarBodyMaterial, SPACE_STAR_RADIANCE } from "./starBody";
import { StellarCamera } from "./StellarCamera";
import { apparentMagnitude, blackbodyLinearRgb, LY_PER_PC, temperatureToBv } from "./stellarPhysics";
import { KM_PER_PC, SOLAR_RETURN_KM, type SpaceHandoff } from "../navigation/SpaceHandoff";
import { NEUTRON_STAR_RADIUS_KM } from "../../data/deep/pulsars";
import { departureTurnSeconds, lookQuaternion } from "../navigation/StarDeparture";

export { LY_PER_PC } from "./stellarPhysics";
const STAR_LABELS = 22;
const PLANET_LABELS = 12;
/**
 * Beyond the catalogue's stars (a few hundred parsecs), every known planetary system is shown
 * so the zoomed-out Galaxy still says where planets are known: fading in from 800 pc from the
 * Sun, fully shown from 3 kpc.
 */
const GALAXY_HOSTS_FROM_PC = 800;
const GALAXY_HOSTS_FULL_PC = 3000;
/** Simulated days per real second when time runs at its natural rate. */
export const REAL_TIME_RATE = 1 / 86400;
/** Fastest clock: 10,000 years per second, either way. */
export const MAX_TIME_RATE = 10_000 * DAYS_PER_JULIAN_YEAR;
/** On a planet's surface the clock runs no faster than a year per second. */
const MAX_DESCENT_RATE = DAYS_PER_JULIAN_YEAR;
/** From 100 years per second the star patterns are drawn, to show their shapes changing. */
const PATTERN_RATE = 100 * DAYS_PER_JULIAN_YEAR;
/** Or once the sky is this many years from the present. */
const PATTERN_FROM_YEARS = 50;
/** The stars are moved again once the clock has run this far (years) since they last were. */
const STAR_MOTION_STEP_YEARS = 0.5;
/**
 * While the stars move, the camera follows the focused star through the focus point; the floating
 * origin is moved onto it only once it has drifted this many viewing distances away (float32
 * positions there are still good to 1/10,000 of the view), which spares re-expressing the galaxies
 * and clusters (~5 ms) every frame.
 */
const STAR_DRIFT_REBASE = 1000;
/** Beyond this distance from the Sun (pc) the fainter Gaia tiers (V 9 to 11) can come into view, and load. */
const GAIA_NEAR_PC = 10;
/** The faintest naked-eye-style limit the star map draws to (the settings' range ends here). */
const MAX_MAGNITUDE_LIMIT = 12;

export interface StellarTelemetry {
  /** Camera distance from the Sun, parsecs. */
  fromSunPc: number;
  /** Camera distance from the focused star or planet, parsecs. */
  fromFocusPc: number;
  focused: number;
  /** Index of the focused planet within the focused star's system. */
  focusedPlanet: number | null;
  /** Focused galaxy, nebula or the Milky Way (then `focused` is the last star visited). */
  focusedDeep: DeepRef | null;
  /** Auto-exposure brightening of galaxies far from any large one, magnitudes. */
  exposureMag: number;
  flying: boolean;
  /** Camera speed during a flight, parsecs per second (0 otherwise). */
  speedPcPerS: number;
  /** A descent to (or exploration of) the focused planet is under way. */
  descending: boolean;
  fps: number;
  /** Simulated Julian date for planet positions (and, once their motions have loaded, the stars'). */
  jd: number;
  /** The stars are placed by their measured motions for `jd` (false: at their J2000 positions). */
  starsMoved: boolean;
  /** The clock has reached the ±100,000-year limit of the star motions. */
  atTimeLimit: boolean;
  /** Clock minus the present, years. */
  yearsFromNow: number;
  /** Illustrative procedural stars drawn around the camera: their galaxy and how many are held. */
  proceduralStars: { galaxy: string; stars: number } | null;
  /** Measured Gaia DR3 stars loaded into the Milky Way's cells, and the V they are complete to (0, null: none yet). */
  gaiaStars: { stars: number; completeToV: number } | null;
  /** The cosmic web's surveys and model, once the camera is out among them (null near the Sun). */
  cosmicWeb: CosmicWebStatus | null;
  /** Camera distance from the selected star, planet or deep object, parsecs (null: nothing selected). */
  targetRangePc: number | null;
}

export interface StellarEngineOptions {
  catalog: StarCatalog;
  quality: Quality;
  onSelect: (index: number, planet: number | null) => void;
  /** A galaxy, nebula or the Milky Way was picked. */
  onSelectDeep?: (ref: DeepRef) => void;
  onTelemetry: (telemetry: StellarTelemetry) => void;
  /** Descent/surface telemetry (shared format with Solar System descents). */
  onDescentTelemetry?: (telemetry: LunarTelemetry) => void;
  onReady: () => void;
  /** The user zoomed in on the Sun past SOLAR_RETURN_KM: continue in the Solar System view. */
  onEnterSolarSystem?: (handoff: SpaceHandoff) => void;
  /**
   * One of our own planets was chosen: the camera is home at the Sun, so continue in the
   * Solar System view (full ephemerides, global maps) and fly to that body there.
   */
  onVisitSolarBody?: (id: string, handoff: SpaceHandoff) => void;
}

/** Zooming in on the Sun inside this distance returns to the Solar System view. */
const SOLAR_RETURN_PC = SOLAR_RETURN_KM / KM_PER_PC;
/** How recent (ms) a zoom-in must be to count as heading into the Solar System. */
const INWARD_INTENT_MS = 500;
/** Arriving from the Solar System view, the zoom carries on outward by this factor. */
const DEPARTURE_GLIDE = 4;
/** Longest the first frame waits for its shaders to compile in parallel. */
const SHADER_WARMUP_LIMIT_MS = 10_000;
/** Interval (ms) between upload strips while hidden; each strip takes about 6 ms. */
const BACKGROUND_UPLOAD_MS = 50;

interface Flight {
  start: number;
  /** First the camera turns to face the destination where it is (ms; 0 when already facing it). */
  turnMs: number;
  fromQuaternion: Quaternion;
  /** Then it travels (ms). */
  duration: number;
  /** Unit vectors from the destination to the camera, at departure and on arrival. */
  fromDirection: Vector3;
  toDirection: Vector3;
  fromDistance: number;
  toDistance: number;
}

/** Comfortable arrival distance: the stellar disk spans about 8 degrees. */
export function arrivalDistancePc(radiusPc: number): number {
  return Math.max(radiusPc * 14, 1e-9);
}

/** Arrival at a star with planets: far enough to frame the whole system. */
export function systemArrivalDistancePc(radiusPc: number, extentPc: number): number {
  return Math.max(arrivalDistancePc(radiusPc), extentPc * 2.6);
}

/** Arrival at a galaxy or nebula: it fills most of the view. */
export function deepArrivalDistancePc(radiusPc: number): number {
  return Math.max(radiusPc * 2.4, 1e-3);
}

/** Arrival at a black hole, in Schwarzschild radii: its shadow spans about 7 degrees. */
export const BLACK_HOLE_ARRIVAL_RS = 40;
/** Closest approach to a black hole, in Schwarzschild radii (outside the photon sphere at 1.5). */
export const BLACK_HOLE_CLOSEST_RS = 2;
/** Arrival at a pulsar, in view scales of its close-up (about 3,000 km for most). */
export const PULSAR_ARRIVAL_SCALES = 2;
/** The closest approach to a neutron star: two radii (24 km from the centre), parsecs. */
const PULSAR_CLOSEST_PC = (2 * NEUTRON_STAR_RADIUS_KM) / KM_PER_PC;

/** Arrival at a planet: the disk spans about 16 degrees. */
export function planetArrivalDistancePc(radiusPc: number): number {
  return Math.max(radiusPc * 7, 1e-15);
}

/**
 * Interstellar view: the catalogue's stars at their 3D positions (parsecs), seen from a
 * free camera, and the confirmed planets of the focused star. Separate from the Solar System
 * engine (kilometre scale), like the ISS visit.
 */
export class StellarEngine {
  readonly camera = new PerspectiveCamera(50, 1, 1e-6, 1e4);
  private readonly scene = new Scene();
  private readonly renderManager: RendererManager;
  private readonly cloud: StarCloud;
  /** Beyond this distance from the Sun (pc) no catalogued star can be drawn, so the cloud is skipped. */
  private readonly catalogueReachPc: number;
  /** Illustrative stars of the galaxy around the camera, beyond the catalogue. */
  private readonly procedural: ProceduralStarField;
  /** Gaia DR3 tiers loaded (brightest first), whether one is loading, and whether loading failed. */
  private gaiaTiers: GaiaTier[] = [];
  private gaiaBusy = false;
  private gaiaFailed = false;
  /** Procedural (and Gaia) stars in reserved catalogue slots: their galaxy (for its dust), when last picked, the dust drawn. */
  private readonly adopted = new Map<number, { model: GalaxyStarDensity; used: number; extinction: number }>();
  private readonly cameraGlobal = new Vector3();
  private readonly markers: HostMarkers;
  private readonly deepSky = new DeepSky();
  private readonly deep: DeepSkyLayer;
  private focusedDeep: DeepRef | null = null;
  private pendingDeepFly: { ref: DeepRef; distancePc?: number } | null = null;
  /** Solar System body to hand over to once the flight home to the Sun ends. */
  private pendingSolarBody: string | null = null;
  private readonly maxPointSize: number;
  private readonly controls: StellarCamera;
  private readonly body: Mesh<SphereGeometry, ShaderMaterial>;
  private readonly glare: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly planetSphere = new SphereGeometry(1, 64, 32);
  /** Lattice for the planets' procedural surfaces (one fetch per noise octave). */
  private readonly planetNoise = createNoiseVolume(64, 7);
  private readonly planetWarmup = planetShaderWarmup(this.planetSphere, this.planetNoise);
  private readonly systems = new Map<number, PlanetarySystemView>();
  private readonly labelRoot = document.createElement("div");
  /** Interface panels the sky labels keep out from under (measured, see hudShelter). */
  private readonly shelter: HudShelter;
  private readonly starLabels: LabelPool;
  private readonly planetLabels: LabelPool;
  private planetLabelKeys: number[] = [];
  private hiddenPlanets: boolean[] = [];
  private readonly observer: ResizeObserver;
  private readonly abort = new AbortController();
  private frame = 0;
  private lastFrame = 0;
  private lastLabels = 0;
  private lastTelemetry = 0;
  private frames = 0;
  private fps = 60;
  private width = 1;
  private height = 1;
  private focused = 0;
  private focusedPlanet: number | null = null;
  private selected: number | null = null;
  private selectedPlanet: number | null = null;
  private flight: Flight | null = null;
  private descent: ExoplanetDescent | null = null;
  /** Descend once the current flight to the focused planet arrives. */
  private pendingDescent = false;
  private quality: Quality;
  private eyeHeightM = 1.7;
  private hostMarkersWanted = false;
  /** Stars with no known planets get imagined ones (never stored in the catalogue). */
  private imagine = true;
  /** 0 among the stars, 1 at galaxy scale (see GALAXY_HOSTS_FROM_PC). */
  private hostGalaxyMix = 0;
  private readonly notable: NotableSystem[];
  private jd = julianDate(Date.now());
  private timeRate = REAL_TIME_RATE;
  /** Stars at the clock's date by their measured motions, once those have loaded (setStarMotion). */
  private epoch: StarEpoch | null = null;
  private readonly patterns: StarPatternLines;
  private patternStrength = 0;
  private atTimeLimit = false;
  private disposed = false;
  /** Another view has the screen: no frames, state kept for an instant return. */
  private suspended = false;
  /** False until the startup shaders have compiled; frames update but do not draw before. */
  private shadersWarm = false;
  /** Whether the scene was compiled again after the star clusters were built in the background. */
  private clustersLinked = false;
  /** The Solar System hand-off already fired (or the camera started inside its distance). */
  private solarReturnLatched = false;
  /** Large maps go to the GPU a strip at a time (see StripUploader). */
  private readonly stripUploader: StripUploader;
  private backgroundUpload = 0;
  private pointer: { id: number; x: number; y: number; moved: boolean; time: number } | null = null;
  private readonly projected = new Vector3();
  /** Scratch for the target reticle: the selection's position and the view direction. */
  private readonly targetAt = new Vector3();
  private readonly targetForward = new Vector3();
  private readonly focusPoint = new Vector3();
  /** Camera position in catalogue parsecs last frame, and the smoothed velocity (pc/s) from it. */
  private readonly lastGlobal = new Vector3();
  private hasLastGlobal = false;
  private readonly velocity = new Vector3();
  private streakStrength = 0;
  private readonly lookScratch = new Quaternion();
  private readonly lensTan = new Vector2(1, 1);

  constructor(private readonly container: HTMLElement, private readonly options: StellarEngineOptions) {
    this.renderManager = new RendererManager(container, { lens: true });
    this.renderManager.setQuality(options.quality);
    this.quality = options.quality;
    const canvas = this.renderManager.renderer.domElement;
    canvas.setAttribute("aria-label", "Interactive 3D map of nearby stars and their planets. Drag to orbit, scroll or pinch to zoom, select a star or planet; double-click to fly to it.");
    this.cloud = new StarCloud(options.catalog);
    this.catalogueReachPc = this.cloud.catalogueReachPc(MAX_MAGNITUDE_LIMIT);
    this.procedural = new ProceduralStarField(options.quality, this.renderManager.mobile, this.cloud.points.material);
    this.markers = new HostMarkers(options.catalog);
    this.patterns = new StarPatternLines(options.catalog);
    this.notable = notableSystems(options.catalog);
    // Listen on the container so wheel/drag over star labels still moves the camera.
    this.controls = new StellarCamera(this.camera, container);
    this.stripUploader = new StripUploader(this.renderManager.renderer);
    this.deepSky.uploader = (texture) => {
      const uploaded = this.stripUploader.upload(texture);
      this.workInBackground();
      return uploaded;
    };
    this.deepSky.load();
    // Painter's order with the planets (renderOrder by distance), so background stars stay behind it.
    this.body = new Mesh(new SphereGeometry(1, 64, 32), createStarBodyMaterial());
    this.body.visible = false;
    this.body.frustumCulled = false;
    this.glare = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
      uniforms: { starColor: { value: new Color(1, 1, 1) } },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 starColor; varying vec2 vUv;
        void main() {
          float r = length(vUv);
          if (r > 1.0) discard;
          // Glare around a resolved star (eye/camera scatter), not a stellar atmosphere.
          float glow = exp(-r * 5.0) * 0.9 + exp(-r * 1.6) * 0.18;
          gl_FragColor = vec4(starColor * glow * (1.0 - r), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      blending: AdditiveBlending, transparent: true, depthWrite: false, depthTest: false,
    }));
    this.glare.renderOrder = 50;
    this.glare.visible = false;
    this.glare.frustumCulled = false;
    this.scene.add(this.deepSky.mesh, this.cloud.points, this.procedural.points, this.cloud.streaks.lines, this.patterns.lines, this.markers.points,
      this.body, this.glare, this.planetWarmup.group);
    this.labelRoot.className = "celestial-labels star-labels";
    this.shelter = new HudShelter(container);
    container.appendChild(this.labelRoot);
    const signal = this.abort.signal;
    this.starLabels = new LabelPool(this.labelRoot, STAR_LABELS, "celestial-label star-label", signal, {
      select: (index) => this.options.onSelect(index, null),
      open: (index) => this.flyTo(index),
    });
    this.planetLabels = new LabelPool(this.labelRoot, PLANET_LABELS, "celestial-label star-label planet-label", signal, {
      select: (planet) => this.options.onSelect(this.focused, planet),
      open: (planet) => this.flyTo(this.focused, planet),
    });
    const gl = this.renderManager.renderer.getContext();
    const pointRange = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE) as Float32Array | null;
    this.maxPointSize = Math.max(64, pointRange?.[1] ?? 256);
    this.deep = new DeepSkyLayer({
      renderer: this.renderManager.renderer, quality: options.quality, mobile: this.renderManager.mobile,
      labelRoot: this.labelRoot, signal,
      prepare: (object) => this.renderManager.compileVariants(object, this.camera, this.scene).then(() => this.renderManager.settlePrograms()),
      onSelect: (ref) => this.options.onSelectDeep?.(ref),
      onOpen: (ref) => this.flyToDeep(ref),
    });
    this.scene.add(this.deep.group);
    this.installPicking(canvas);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(container);
    this.resize();
    // Start a few light-years out, looking back at the Sun: "you are here".
    this.controls.setOrientation(2.4, 0.35);
    this.focusInstant(0, 1.5);
    this.warmShaders();
    this.frame = requestAnimationFrame(this.animate);
    this.options.onReady();
  }

  /**
   * Compile the scene's shaders off the main thread (KHR_parallel_shader_compile) before the
   * first draw; compiled at first use they froze the page for a second or more on arrival.
   * Queued as its own task so it does not lengthen construction.
   */
  private warmShaders(): void {
    const limit = new Promise<void>((resolve) => setTimeout(resolve, SHADER_WARMUP_LIMIT_MS));
    const compiled = new Promise<void>((resolve) => setTimeout(resolve, 0))
      .then(() => (this.disposed ? undefined : this.renderManager.compileAsync(this.scene, this.camera, this.scene)))
      .catch(() => undefined);
    void Promise.race([compiled, limit]).then(() => {
      this.shadersWarm = true;
      if (this.suspended && !this.disposed) this.primeHidden();
    });
  }

  /**
   * Built ahead and hidden (at 1 × 1): draw one frame and settle the programs so the first visible
   * frame makes no synchronous GPU calls (the output pass's first compile, the HDR target's
   * validation, each program's first use). Those wait behind everything the GPU process has queued,
   * which at a hand-over includes the browser's own painting of the panels that appear with this
   * view: measured 1.7–3 s on a browser profile whose shader cache was empty.
   */
  private primeHidden(): void {
    this.camera.updateMatrixWorld();
    this.renderManager.beginFrame();
    try {
      this.renderManager.renderer.render(this.scene, this.camera);
    } finally {
      this.renderManager.endFrame();
    }
    this.renderManager.settlePrograms();
  }

  get catalog(): StarCatalog {
    return this.options.catalog;
  }

  setQuality(quality: Quality): void {
    this.quality = quality;
    this.descent?.exploration.setQuality(quality);
    this.renderManager.setQuality(quality);
    this.deep.setQuality(quality);
    this.procedural.setQuality(quality);
  }

  /** Attach the galaxy and nebula catalogue once it has loaded (the star map works without it). */
  setDeepSky(catalog: DeepSkyCatalog): void {
    this.deep.setCatalog(catalog);
    if (this.suspended) this.workInBackground();
    const pending = this.pendingDeepFly;
    this.pendingDeepFly = null;
    if (pending) this.flyToDeep(pending.ref, pending.distancePc);
  }

  /** Highlight a galaxy, nebula or the Milky Way (null clears). */
  selectDeep(ref: DeepRef | null): void {
    this.deep.select(ref);
    this.lastLabels = 0;
  }

  setMagnitudeLimit(limit: number): void {
    this.cloud.setMagnitudeLimit(MathUtils.clamp(limit, 2, MAX_MAGNITUDE_LIMIT));
    this.deep.setMagnitudeLimit(MathUtils.clamp(limit, 2, MAX_MAGNITUDE_LIMIT));
  }

  /** Simulated days per real second for planet and star motion (0 pauses, negative runs back). */
  setTimeRate(daysPerSecond: number): void {
    this.timeRate = Number.isFinite(daysPerSecond) ? MathUtils.clamp(daysPerSecond, -MAX_TIME_RATE, MAX_TIME_RATE) : REAL_TIME_RATE;
  }

  /** Planet and star positions for now again (after a time-lapse). */
  resetTime(): void {
    this.jd = julianDate(Date.now());
    this.atTimeLimit = false;
    this.moveStars(true);
  }

  /** Attach the stars' measured motions (loaded on first need); from then on they move with the clock. */
  setStarMotion(motion: StarMotion): void {
    if (this.epoch || this.disposed) return;
    try {
      this.epoch = new StarEpoch(this.catalog, motion);
    } catch (error) {
      console.warn("Star motions unavailable:", error);
      return;
    }
    this.moveStars(true);
  }

  /**
   * Stars to the clock's date (or to the present while another view has the screen, which shares
   * the catalogue), once the clock has run STAR_MOTION_STEP_YEARS since they last moved. The
   * camera travels with the focused star (see STAR_DRIFT_REBASE).
   */
  private moveStars(force = false): void {
    const epoch = this.epoch;
    if (!epoch) return;
    const years = yearsFromJ2000(this.suspended ? julianDate(Date.now()) : this.jd);
    if (!force && Math.abs(years - epoch.years) < STAR_MOTION_STEP_YEARS) return;
    epoch.apply(years);
    const drift = this.focusedDeep ? 0 : this.cloud.localPosition(this.focused, this.projected).length();
    if (drift > Math.max(this.controls.distance, 1e-12) * STAR_DRIFT_REBASE) this.rebase(this.starPosition(this.focused));
    else {
      // Galaxies, nebulae and clusters do not move: only the stars are re-expressed.
      this.cloud.rebase(this.cloud.origin);
      this.markers.rebase(this.cloud.origin);
      this.patterns.rebase(this.cloud.origin);
    }
    this.lastLabels = 0;
  }

  /** The clock after `delta` seconds, kept within the star motions' ±100,000 years of now. */
  private advanceClock(delta: number): void {
    const rate = this.descent ? MathUtils.clamp(this.timeRate, -MAX_DESCENT_RATE, MAX_DESCENT_RATE) : this.timeRate;
    const now = julianDate(Date.now()), limit = STAR_MOTION_LIMIT_YEARS * DAYS_PER_JULIAN_YEAR;
    this.jd = MathUtils.clamp(this.jd + delta * rate, now - limit, now + limit);
    this.atTimeLimit = Math.abs(Math.abs(this.jd - now) - limit) < 1;
    this.moveStars();
    const running = Math.abs(rate) >= PATTERN_RATE || Math.abs(this.jd - now) > PATTERN_FROM_YEARS * DAYS_PER_JULIAN_YEAR;
    this.patternStrength += ((running ? 1 : 0) - this.patternStrength) * (1 - Math.exp(-delta * 4));
  }

  setHostMarkers(visible: boolean): void {
    this.hostMarkersWanted = visible;
    this.applyHostMarkers();
    this.lastLabels = 0;
  }

  /** Show or hide the illustrative glowing disks around black holes. */
  setBlackHoleDisks(shown: boolean): void {
    this.deep.setBlackHoleDisks(shown);
  }

  /** Mark every pulsar, or only the selected and focused one. */
  /** Show or hide the ΛCDM model of the cosmic web where no survey measured galaxies. */
  setInferredWeb(shown: boolean): void {
    this.deep.setInferredWeb(shown);
  }

  setPulsarsShown(shown: boolean): void {
    this.deep.setPulsarsShown(shown);
    this.lastLabels = 0;
  }

  /**
   * Show imagined planets around stars with none known, or remove them: a descent to one ends
   * and a view or flight centred on one returns to its star.
   */
  setImaginedPlanets(imagine: boolean): void {
    if (imagine === this.imagine || this.disposed) return;
    this.imagine = imagine;
    this.lastLabels = 0;
    if (imagine) {
      if (!this.focusedDeep) this.ensureSystem(this.focused);
      return;
    }
    for (const [index, view] of this.systems) {
      if (!view.system.imagined) continue;
      if (this.descent?.star === index) this.stopDescent();
      const centred = this.focused === index && !this.focusedDeep && (this.focusedPlanet !== null || this.flight !== null);
      if (this.selected === index) this.selectedPlanet = null;
      if (this.focused === index) {
        this.focusedPlanet = null;
        this.pendingDescent = false;
      }
      view.dispose();
      this.systems.delete(index);
      if (centred) this.flyTo(index);
      else if (this.focused === index) this.updateLimits();
    }
  }

  /** The star's known planetary system, or its imagined one while those are shown. */
  private systemOf(index: number) {
    return systemFor(this.catalog, index, this.imagine);
  }

  /** Planet hosts are marked (and count as bright for labels and picking). */
  private get hostsMarked(): boolean {
    return !this.descent && (this.hostMarkersWanted || this.hostGalaxyMix > 0.25);
  }

  private applyHostMarkers(): void {
    const uniforms = this.markers.points.material.uniforms;
    uniforms.galaxyMix.value = this.hostGalaxyMix;
    uniforms.opacity.value = this.hostMarkersWanted ? 1 : this.hostGalaxyMix;
    this.markers.points.visible = !this.descent && (this.hostMarkersWanted || this.hostGalaxyMix > 0.001);
  }

  select(index: number | null, planet: number | null = null): void {
    this.selected = index;
    this.selectedPlanet = index !== null && planet !== null && (this.systemOf(index)?.planets.length ?? 0) > planet ? planet : null;
    this.lastLabels = 0;
  }

  /** Jump to a star without animation, at `distancePc` (default: arrival distance). */
  focusInstant(index: number, distancePc?: number): void {
    this.stopDescent();
    this.flight = null;
    this.pendingSolarBody = null;
    this.focused = index;
    this.focusedPlanet = null;
    this.setDeepFocus(null);
    this.rebase(this.starPosition(index));
    this.ensureSystem(index);
    this.pruneSystems();
    this.controls.target.set(0, 0, 0);
    this.updateLimits();
    this.controls.setDistance(distancePc ?? this.arrivalDistance(index, null));
    this.controls.apply();
  }

  /**
   * Arrive from the Solar System view: around the Sun, the camera where that view's camera
   * was (same axes, so the same direction; parsecs instead of kilometres). Then on to `star`,
   * or a little further out, as the zoom that left the Solar System carries on.
   */
  enterFromSolarSystem(handoff: SpaceHandoff, star: number | null = null): void {
    if (this.disposed) return;
    const distancePc = Math.max(handoff.distanceKm / KM_PER_PC, 1e-12);
    this.focusInstant(0, distancePc);
    const direction = new Vector3(...handoff.direction);
    if (direction.lengthSq() > 1e-12) this.controls.setViewDirection(direction);
    this.controls.apply();
    // Leaving for a star the camera already faces it: keep that view, so the switch is seamless.
    const forward = handoff.forward ? new Vector3(...handoff.forward) : null;
    if (forward && forward.lengthSq() > 1e-12) this.camera.quaternion.copy(lookQuaternion(forward.normalize()));
    this.hasLastGlobal = false;
    this.solarReturnLatched = distancePc < SOLAR_RETURN_PC;
    if (star !== null && star > 0 && star < this.catalog.count) this.flyTo(star);
    else this.controls.zoomBy(Math.log(DEPARTURE_GLIDE));
  }

  /** Hand the screen to another view and keep everything for an instant return (a descent ends). */
  setSuspended(suspended: boolean): void {
    if (suspended === this.suspended || this.disposed) return;
    this.suspended = suspended;
    cancelAnimationFrame(this.frame);
    this.lastFrame = 0;
    this.pointer = null;
    if (suspended) {
      this.pendingDescent = false;
      this.stopDescent();
      // The Solar System view reads the same catalogue: give it today's sky.
      this.moveStars(true);
      this.workInBackground();
      return;
    }
    this.moveStars(true);
    this.frames = 0;
    this.lastTelemetry = performance.now();
    this.lastLabels = 0;
    // Programs linked since the hidden priming frame; before this view's panels are painted.
    if (this.shadersWarm) this.renderManager.settlePrograms();
    this.resize();
    this.frame = requestAnimationFrame(this.animate);
  }

  /**
   * Built ahead and hidden there are no frames to carry the strip uploads and the star-cluster
   * build, so a timer does: otherwise the 4096 x 2048 sky map uploaded whole in the first frame of
   * a visit (~60 ms) and the clusters were built during the arrival flight (4 ms a frame).
   */
  private workInBackground(): void {
    if (this.backgroundUpload || this.disposed) return;
    const tick = () => {
      this.backgroundUpload = 0;
      if (this.disposed || !this.suspended) return;
      const uploading = this.stripUploader.pending > 0;
      if (uploading) this.stripUploader.step();
      const building = this.deep.buildInBackground();
      // The finished clusters add a points cloud: link its program while still hidden.
      if (this.deep.clustersBuilt && !this.clustersLinked) {
        this.clustersLinked = true;
        void this.renderManager.compileAsync(this.scene, this.camera, this.scene)
          .then(() => { if (this.suspended && !this.disposed) this.renderManager.settlePrograms(); })
          .catch(() => undefined);
      }
      if (uploading || building) this.backgroundUpload = window.setTimeout(tick, BACKGROUND_UPLOAD_MS);
    };
    this.backgroundUpload = window.setTimeout(tick, BACKGROUND_UPLOAD_MS);
  }

  /** Zooming in on the Sun (nothing else focused) past SOLAR_RETURN_PC hands over to the Solar System view. */
  private checkSolarReturn(now: number): void {
    if (this.focused !== 0 || this.focusedPlanet !== null || this.focusedDeep || !this.options.onEnterSolarSystem) return;
    const distance = this.controls.distance;
    if (this.solarReturnLatched) {
      if (distance > SOLAR_RETURN_PC * 1.5) this.solarReturnLatched = false;
      return;
    }
    if (distance >= SOLAR_RETURN_PC || now - this.controls.lastInwardZoom > INWARD_INTENT_MS) return;
    this.solarReturnLatched = true;
    const offset = this.camera.position.clone().sub(this.cloud.localPosition(0));
    if (!(offset.lengthSq() > 0)) offset.set(0, 0, 1);
    offset.normalize();
    this.options.onEnterSolarSystem({ direction: [offset.x, offset.y, offset.z], distanceKm: distance * KM_PER_PC });
  }

  /** The camera's place relative to the Sun, for a hand-over to the Solar System view. */
  private sunHandoff(): SpaceHandoff {
    const offset = this.camera.position.clone().sub(this.cloud.localPosition(0));
    const distancePc = offset.length();
    if (!(distancePc > 0)) offset.set(0, 0, 1);
    offset.normalize();
    return { direction: [offset.x, offset.y, offset.z], distanceKm: distancePc * KM_PER_PC };
  }

  /** Fly to a star, or to one of its planets, along a logarithmic-distance path (seconds, not years). */
  flyTo(index: number, planet: number | null = null): void {
    if (index < 0 || index >= this.catalog.count) return;
    this.stopDescent();
    this.pendingDescent = false;
    this.pendingSolarBody = null;
    const system = this.systemOf(index);
    const planetIndex = planet !== null && system && planet >= 0 && planet < system.planets.length ? planet : null;
    // Our own planets are shown here only as approximate stand-ins: fly home to the Sun (if not
    // already there), then continue in the Solar System view to the real body.
    const solarBody = system?.solarSystem && planetIndex !== null ? system.planets[planetIndex].objectId : undefined;
    if (solarBody && this.options.onVisitSolarBody) {
      const home = this.camera.position.distanceTo(this.cloud.localPosition(index)) <= this.arrivalDistance(index, null) * 1.5;
      if (home && !this.flight) {
        this.options.onVisitSolarBody(solarBody, this.sunHandoff());
        return;
      }
      this.flyTo(index);
      this.pendingSolarBody = solarBody;
      return;
    }
    const eye = this.camera.position.clone();
    // Re-centre on the destination star so precision is best where the flight ends.
    const shift = this.cloud.localPosition(index);
    this.rebase(this.cloud.origin.clone().add(shift));
    eye.sub(shift);
    this.focused = index;
    this.focusedPlanet = planetIndex;
    this.setDeepFocus(null);
    const view = this.ensureSystem(index);
    view?.place(this.jd, this.cloud.localPosition(index));
    const destination = this.currentFocusPoint(new Vector3());
    const offset = eye.clone().sub(destination);
    const fromDistance = Math.max(offset.length(), 1e-15);
    const fromDirection = offset.lengthSq() > 0 ? offset.normalize() : new Vector3(0, 0, 1);
    const toDistance = this.arrivalDistance(index, planetIndex);
    const span = Math.abs(Math.log(fromDistance / toDistance));
    const forward = new Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const turn = Math.acos(MathUtils.clamp(forward.dot(fromDirection.clone().negate()), -1, 1));
    this.flight = {
      start: performance.now(), turnMs: departureTurnSeconds(turn) * 1000, fromQuaternion: this.camera.quaternion.clone(),
      duration: MathUtils.clamp(1200 + span * 160, 1500, 5500),
      fromDirection, toDirection: this.arrivalDirection(fromDirection, view, planetIndex), fromDistance, toDistance,
    };
    this.controls.enabled = false;
  }

  private setDeepFocus(ref: DeepRef | null): void {
    this.focusedDeep = ref;
    this.deep.setFocus(ref);
  }

  /**
   * Fly to a galaxy, a nebula or the Milky Way, arriving at `distancePc` (default: it fills
   * the view). Before the catalogue loads, a galaxy or nebula request waits for it.
   */
  flyToDeep(ref: DeepRef, distancePc?: number): void {
    this.pendingSolarBody = null;
    const target = this.deep.heliocentric(ref);
    if (!target) {
      if (!this.deep.ready && ref.kind !== "milky-way") this.pendingDeepFly = { ref, distancePc };
      return;
    }
    this.stopDescent();
    this.pendingDescent = false;
    const eye = this.camera.position.clone();
    const shift = target.clone().sub(this.cloud.origin);
    this.rebase(target);
    eye.sub(shift);
    this.focusedPlanet = null;
    this.setDeepFocus(ref);
    const fromDistance = Math.max(eye.length(), 1e-12);
    const fromDirection = eye.lengthSq() > 0 ? eye.clone().normalize() : new Vector3(0, 0, 1);
    const radius = this.deep.radiusPc(ref);
    const toDistance = distancePc ?? (ref.kind === "black-hole" ? radius * BLACK_HOLE_ARRIVAL_RS
      : ref.kind === "pulsar" ? radius * PULSAR_ARRIVAL_SCALES : deepArrivalDistancePc(radius));
    // Arrive along the line of approach (from home, a galaxy looks as it does from Earth). Our
    // own Galaxy, which we leave from inside its disk, is shown from 50 degrees above it, and a
    // binary pulsar's orbit (asked for with a distance) from 35 degrees above its plane.
    const toDirection = fromDirection.clone();
    const normal = ref.kind === "milky-way" || (ref.kind === "pulsar" && distancePc !== undefined) ? this.deep.normal(ref) : null;
    if (normal) {
      if (normal.dot(fromDirection) < 0) normal.negate();
      const inPlane = fromDirection.clone().addScaledVector(normal, -normal.dot(fromDirection));
      if (inPlane.lengthSq() < 1e-8) inPlane.set(1, 0, 0).addScaledVector(normal, -normal.x);
      inPlane.normalize();
      const elevation = MathUtils.degToRad(ref.kind === "milky-way" ? 50 : 35);
      toDirection.copy(normal).multiplyScalar(Math.sin(elevation)).addScaledVector(inPlane, Math.cos(elevation)).normalize();
    }
    const span = Math.abs(Math.log(fromDistance / toDistance));
    const forward = new Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const turn = Math.acos(MathUtils.clamp(forward.dot(fromDirection.clone().negate()), -1, 1));
    this.flight = {
      start: performance.now(), turnMs: departureTurnSeconds(turn) * 1000, fromQuaternion: this.camera.quaternion.clone(),
      duration: MathUtils.clamp(1200 + span * 160, 1500, 6500),
      fromDirection, toDirection, fromDistance, toDistance,
    };
    this.controls.enabled = false;
    this.lastLabels = 0;
  }

  /**
   * Descend to the focused planet: its surface for rocky planets, the cloud deck for giants.
   * During a flight to a planet, the descent starts on arrival.
   */
  beginDescent(): boolean {
    if (this.disposed || this.descent) return false;
    if (this.flight) {
      this.pendingDescent = this.focusedPlanet !== null;
      return this.pendingDescent;
    }
    const view = this.systems.get(this.focused);
    const system = this.systemOf(this.focused);
    const index = this.focusedPlanet;
    // Solar System planets are explored in the Solar System view (real maps and ephemerides).
    if (!view || !system || system.solarSystem || index === null || !view.planets[index]?.track) return false;
    this.controls.enabled = false;
    this.descent = new ExoplanetDescent(this.renderManager.renderer.domElement, this.focused, index, system, view, this.camera,
      this.jd, this.width / this.height, this.height, {
        quality: this.quality, mobile: this.renderManager.mobile, eyeHeightM: this.eyeHeightM,
        onTelemetry: (telemetry) => this.options.onDescentTelemetry?.(telemetry),
      });
    this.applyHostMarkers();
    this.starLabels.assign([]);
    this.planetLabels.assign([]);
    this.deep.hideLabels();
    this.planetLabelKeys = [];
    // Loading and descending are not representative frame rates.
    this.renderManager.restartAdaptiveGrace();
    return true;
  }

  /** On the surface: turn to face the host star (its azimuth if it is below the horizon). */
  faceStar(): boolean {
    return this.descent?.exploration.lookAtSun() ?? false;
  }

  /** On an exoplanet's surface: time-lapse to sunrise, noon or sunset where the explorer stands. */
  showDayPhase(target: DayPhaseTarget): boolean {
    return this.descent?.setDayPhase(target, this.jd) ?? false;
  }

  /** Climb back to orbit (or cancel a descent that is still loading). */
  returnFromSurface(): void {
    this.pendingDescent = false;
    if (!this.descent) return;
    if (!this.descent.exploration.ready) this.stopDescent();
    else this.descent.exploration.returnToOrbit();
  }

  setSurfaceMovement(forward: number, right: number): void {
    this.descent?.exploration.navigation.setMoveInput(forward, right);
  }

  /** Finish the descent being flown and stand (or fly) at the site. */
  skipDescent(): void {
    this.descent?.exploration.skipDescent();
  }

  setEyeHeight(heightM: number): void {
    this.eyeHeightM = MathUtils.clamp(Number.isFinite(heightM) ? heightM : 1.7, 0.8, 2.5);
    this.descent?.exploration.navigation.setEyeHeight(this.eyeHeightM);
  }

  /** End the descent and orbit the planet from wherever the explorer is. */
  private stopDescent(report = true): void {
    const descent = this.descent;
    if (!descent) return;
    this.descent = null;
    descent.dispose();
    this.renderManager.restartAdaptiveGrace();
    this.camera.fov = 50;
    this.camera.updateProjectionMatrix();
    this.applyHostMarkers();
    this.cloud.setSkyVisibility(1);
    this.controls.enabled = true;
    const planet = this.systems.get(descent.star)?.planets[descent.planetIndex];
    if (planet && this.focused === descent.star) {
      this.focusedPlanet = descent.planetIndex;
      this.updateLimits();
      const offset = this.camera.position.clone().sub(planet.local);
      this.controls.target.copy(planet.local);
      this.controls.setDistance(Math.max(offset.length(), planetArrivalDistancePc(planet.radiusPc)));
      if (offset.lengthSq() > 0) this.controls.setViewDirection(offset);
      this.controls.apply();
    }
    this.lastLabels = 0;
    if (report) this.options.onDescentTelemetry?.({ ...initialLunarTelemetry });
  }

  private starPosition(index: number): Vector3 {
    const p = this.catalog.positions;
    return new Vector3(p[index * 3], p[index * 3 + 1], p[index * 3 + 2]);
  }

  private rebase(origin: Vector3): void {
    this.cloud.rebase(origin);
    this.markers.rebase(origin);
    this.patterns.rebase(origin);
    this.deep.rebase(origin);
  }

  private ensureSystem(index: number): PlanetarySystemView | undefined {
    const existing = this.systems.get(index);
    if (existing) return existing;
    const system = this.systemOf(index);
    if (!system) return undefined;
    const temperatureK = this.cloud.temperatureK[index];
    const view = new PlanetarySystemView(system, this.starPosition(index), new Color(...blackbodyLinearRgb(temperatureK)), this.planetSphere, temperatureK,
      this.planetNoise);
    this.systems.set(index, view);
    this.scene.add(view.group);
    view.place(this.jd, this.cloud.localPosition(index));
    return view;
  }

  /** Keep only the focused star's system (others are left behind after a flight). */
  private pruneSystems(): void {
    for (const [index, view] of this.systems) {
      if (index === this.focused) continue;
      view.dispose();
      this.systems.delete(index);
    }
  }

  private arrivalDistance(index: number, planet: number | null): number {
    const view = this.systems.get(index);
    if (planet !== null && view?.planets[planet]) return planetArrivalDistancePc(view.planets[planet].radiusPc);
    return view ? systemArrivalDistancePc(this.cloud.radiusPc[index], view.extentPc) : arrivalDistancePc(this.cloud.radiusPc[index]);
  }

  /** Where to end up: systems from ~35° above their orbits; planets at a gibbous phase. */
  private arrivalDirection(from: Vector3, view: PlanetarySystemView | undefined, planet: number | null): Vector3 {
    if (!view) return from.clone();
    if (planet !== null) {
      const toStar = view.planets[planet].mesh.position.clone().negate();
      if (toStar.lengthSq() === 0) return from.clone();
      toStar.normalize();
      const side = from.clone().sub(toStar.clone().multiplyScalar(from.dot(toStar)));
      if (side.lengthSq() < 1e-8) side.copy(view.framingNormal());
      side.normalize();
      const phase = MathUtils.degToRad(65);
      return toStar.multiplyScalar(Math.cos(phase)).add(side.multiplyScalar(Math.sin(phase))).normalize();
    }
    const normal = view.framingNormal();
    if (normal.dot(from) < 0) normal.negate();
    const inPlane = from.clone().sub(normal.clone().multiplyScalar(normal.dot(from)));
    if (inPlane.lengthSq() < 1e-8) inPlane.copy(view.frame.x);
    inPlane.normalize();
    const elevation = MathUtils.degToRad(35);
    return normal.multiplyScalar(Math.sin(elevation)).add(inPlane.multiplyScalar(Math.cos(elevation))).normalize();
  }

  /** The focused star, planet, galaxy or nebula, relative to the floating origin. */
  private currentFocusPoint(target: Vector3): Vector3 {
    if (this.focusedDeep) return this.deep.localPosition(this.focusedDeep, target) ?? target.set(0, 0, 0);
    const planet = this.focusedPlanet !== null ? this.systems.get(this.focused)?.planets[this.focusedPlanet] : undefined;
    return planet ? target.copy(planet.local) : this.cloud.localPosition(this.focused, target);
  }

  private updateLimits(): void {
    // Far enough to see the whole cosmic web (surveys to z = 0.7, the model to z = 1) from outside.
    this.controls.maxDistance = 1e10;
    if (this.focusedDeep) {
      // Close enough to fly into a nebula or a galaxy's disk; never inside a black hole's photon sphere.
      const radius = this.deep.radiusPc(this.focusedDeep);
      this.controls.minDistance = this.focusedDeep.kind === "black-hole" ? radius * BLACK_HOLE_CLOSEST_RS
        : this.focusedDeep.kind === "pulsar" ? PULSAR_CLOSEST_PC : radius * 0.02;
      return;
    }
    const planet = this.focusedPlanet !== null ? this.systems.get(this.focused)?.planets[this.focusedPlanet] : undefined;
    // Never inside the focused body; out to the edge of the catalogue.
    this.controls.minDistance = planet ? Math.max(1e-16, planet.radiusPc * 1.3) : Math.max(1e-10, this.cloud.radiusPc[this.focused] * 1.6);
  }

  private readonly animate = (now: number): void => {
    if (this.disposed || this.suspended) return;
    this.frame = requestAnimationFrame(this.animate);
    // Layout reads first: this frame's label writes come later.
    this.shelter.update(now);
    this.stripUploader.step();
    const delta = this.lastFrame ? Math.min((now - this.lastFrame) / 1000, 0.1) : 0;
    this.lastFrame = now;
    this.advanceClock(delta);
    for (const [index, view] of this.systems) view.place(this.jd, this.cloud.localPosition(index, this.projected));
    this.currentFocusPoint(this.focusPoint);
    if (this.descent) this.stepDescent(delta);
    else if (this.flight) this.stepFlight(now);
    else {
      // The orbit target rides along with a moving planet.
      this.controls.target.copy(this.focusPoint);
      this.controls.update(delta);
      this.checkSolarReturn(now);
    }
    this.camera.updateMatrixWorld();
    this.trackVelocity(delta);
    const focalPx = this.focalPx();
    const pixelRatio = this.renderManager.renderer.getPixelRatio();
    this.updateBody();
    this.hiddenPlanets = this.planetsBehindStar();
    const descent = this.descent;
    let skyVisibility = 1, skyAdaptation = 1;
    if (descent) {
      // From the planet: siblings as lit disks or points of light, daylight hides faint stars.
      const exploring = descent.exploration.ready;
      skyVisibility = exploring ? descent.exploration.backgroundVisibility : 1;
      skyAdaptation = exploring ? descent.exploration.backgroundAdaptation : 1;
      const limit = this.cloud.points.material.uniforms.magnitudeLimit.value as number;
      this.systems.get(descent.star)?.renderSky(this.camera, focalPx, pixelRatio, descent.planetIndex,
        this.catalog.absMag[descent.star], limit, skyVisibility * skyAdaptation, exploring);
      this.fitDescentClipping();
    } else
      for (const [index, view] of this.systems)
        view.render(this.camera, focalPx, pixelRatio, index === this.selected ? this.selectedPlanet : null, index === this.focused ? this.hiddenPlanets : []);
    this.paintOrder();
    this.markers.points.material.uniforms.pixelRatio.value = pixelRatio;
    this.cloud.setSkyVisibility(skyVisibility * skyAdaptation);
    const sun = this.cloud.localPosition(0, this.projected);
    const galaxyMix = MathUtils.smoothstep(this.camera.position.distanceTo(sun), GALAXY_HOSTS_FROM_PC, GALAXY_HOSTS_FULL_PC);
    if (galaxyMix !== this.hostGalaxyMix) {
      // Switching between star and galaxy labels should not wait for the next label pass.
      if ((galaxyMix >= 0.5) !== (this.hostGalaxyMix >= 0.5)) this.lastLabels = 0;
      this.hostGalaxyMix = galaxyMix;
      this.applyHostMarkers();
    }
    // The photographic sky is the view from the Sun; the Milky Way model takes over further out.
    this.deepSky.update(this.camera.position, skyVisibility * photographicSkyWeight(this.camera.position.distanceTo(sun)), 1, skyAdaptation);
    this.patterns.setVisibility(descent ? 0 : this.patternStrength, this.camera.position.distanceTo(sun));
    this.deep.setSkyVisibility(skyVisibility * skyAdaptation);
    this.deep.update(this.camera, focalPx, pixelRatio, this.maxPointSize, sun, now, delta, this.jd, this.renderManager.lensAvailable);
    this.updateProceduralStars();
    // Volumes (e.g. the Milky Way seen from inside it) can reach beyond the zoom-based far plane.
    const reach = this.deep.volumeReach(this.camera.position) * 1.05;
    if (reach > this.camera.far) {
      this.camera.far = reach;
      this.camera.updateProjectionMatrix();
    }
    this.cloud.setView(pixelRatio, focalPx);
    // Out among the galaxies every catalogued star is too faint to draw (each still costs a vertex);
    // slots in use (procedural or Gaia stars near the camera) keep the cloud on.
    this.cloud.points.visible = this.catalog.procedural.size + this.catalog.gaia.size > 0
      || this.camera.position.distanceTo(sun) < this.catalogueReachPc;
    if (!descent) {
      if (now - this.lastLabels > 200) {
        this.chooseLabels();
        this.deep.chooseLabels(this.camera, this.width, this.height, focalPx);
        this.lastLabels = now;
      }
      this.positionLabels();
      this.placeTarget(focalPx);
      // Deep objects are all far behind a pulsar's neutron star, so its disk hides their labels.
      const neutronStar = this.neutronStarDisk();
      this.deep.positionLabels(this.camera, this.width, this.height, neutronStar
        ? (x, y, textLength) => this.shelter.covers(x, y, textLength) || Math.hypot(x - neutronStar.x, y - neutronStar.y) < neutronStar.radius
        : this.shelter.covers);
    } else stellarTarget.place(null);
    if (this.shadersWarm) {
      this.deep.renderVolumes(this.renderManager.renderer, this.camera);
      // Light bent by a nearby black hole (the scene is drawn unbent, then read through the lens).
      const tanHalf = Math.tan(MathUtils.degToRad(this.camera.fov) / 2);
      this.lensTan.set(tanHalf * this.camera.aspect, tanHalf);
      this.renderManager.setLens(descent ? null : this.deep.lensView(this.camera, focalPx), this.lensTan);
      this.renderManager.beginFrame();
      try {
        this.renderManager.renderer.render(this.scene, this.camera);
        descent?.render(this.renderManager.renderer);
      } finally {
        this.renderManager.endFrame();
      }
    }
    this.frames++;
    if (now - this.lastTelemetry > 300) {
      this.fps = Math.round((this.frames * 1000) / Math.max(1, now - this.lastTelemetry));
      this.frames = 0;
      this.lastTelemetry = now;
      this.renderManager.adapt(this.fps);
      this.deep.adaptVolumes(this.fps);
      if (descent?.exploration.onSurface) descent.exploration.adapt(this.fps);
      descent?.exploration.report();
      this.options.onTelemetry({
        fromSunPc: this.camera.position.distanceTo(this.cloud.localPosition(0)),
        fromFocusPc: this.camera.position.distanceTo(this.focusPoint),
        focused: this.focused,
        focusedPlanet: this.focusedPlanet,
        focusedDeep: this.focusedDeep,
        exposureMag: this.deep.exposureMag,
        flying: !!this.flight,
        speedPcPerS: this.flight ? this.velocity.length() : 0,
        descending: !!this.descent,
        fps: this.fps,
        jd: this.jd,
        starsMoved: this.epoch !== null,
        atTimeLimit: this.atTimeLimit,
        yearsFromNow: (this.jd - julianDate(Date.now())) / DAYS_PER_JULIAN_YEAR,
        proceduralStars: this.procedural.currentModel ? { galaxy: this.procedural.currentModel.name, stars: this.procedural.stats.stars } : null,
        gaiaStars: this.procedural.realStars ? { stars: this.procedural.realStars.count, completeToV: this.procedural.realStars.magnitudeLimit } : null,
        cosmicWeb: this.deep.cosmicWeb,
        targetRangePc: this.targetPoint(this.targetAt) ? this.camera.position.distanceTo(this.targetAt) : null,
      });
    }
  };

  /**
   * The procedural stars of the galaxy around the camera (generated within a few milliseconds a
   * frame), and the dust between the camera and the picked ones held in catalogue slots.
   */
  private updateProceduralStars(): void {
    // Nothing procedural is visible from the Sun, so the stellar populations can be built over the first frames.
    if (!warmPopulationPools()) return;
    this.procedural.setModel(this.deep.proceduralStarModel(this.camera.position));
    const global = this.cameraGlobal.copy(this.cloud.origin).add(this.camera.position);
    this.updateGaiaStars(global.length());
    const limit = this.cloud.points.material.uniforms.magnitudeLimit.value as number;
    this.procedural.update(global, this.cloud.origin, limit, this.renderManager.mobile ? 2 : 3);
    const p = this.catalog.positions, eye = [global.x, global.y, global.z];
    for (const [index, entry] of this.adopted) {
      const extinction = extinctionBetween(entry.model, eye, [p[index * 3], p[index * 3 + 1], p[index * 3 + 2]]);
      if (Math.abs(extinction - entry.extinction) < 0.01) continue;
      entry.extinction = extinction;
      this.cloud.setDrawnMagnitude(index, this.catalog.absMag[index] + extinction, reddening(extinction));
    }
  }

  /**
   * Gaia DR3 stars for the Milky Way's cells: the V < 9 tier from the start (the sky from the Sun
   * is then measured to the faintest magnitude drawn), the fainter tiers once the camera is more
   * than GAIA_NEAR_PC from the Sun, where they can come into view (phones: to V = 10). Each tier
   * is fetched once and sorted into the cells over several frames.
   */
  private updateGaiaStars(fromSunPc: number): void {
    if (this.gaiaBusy || this.gaiaFailed || this.disposed) return;
    const most = this.renderManager.mobile ? 2 : GAIA_TIERS.length;
    const wanted = Math.min(most, fromSunPc > GAIA_NEAR_PC ? GAIA_TIERS.length : 1);
    if (this.gaiaTiers.length >= wanted) return;
    this.gaiaBusy = true;
    const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
    void loadGaiaTier(GAIA_TIERS[this.gaiaTiers.length], pause)
      .then(async (tier) => {
        if (this.disposed) return;
        const tiers = [...this.gaiaTiers, tier];
        const index = await RealStarIndex.build(this.deep.milkyWayStarModel(), tiers, pause, 32_768);
        if (this.disposed) return;
        if (index.dropped) console.warn(`${index.dropped} Gaia stars fall outside the star cells.`);
        this.gaiaTiers = tiers;
        this.procedural.setRealStars(index);
      })
      .catch((error: unknown) => {
        this.gaiaFailed = true;
        console.warn("Gaia DR3 stars unavailable:", error);
      })
      .finally(() => {
        this.gaiaBusy = false;
      });
  }

  /**
   * Put a picked procedural (or Gaia) star into a reserved catalogue slot (the least recently
   * picked one not in use is reused), so it can be selected, flown to and given imagined planets;
   * its index.
   */
  private adoptProcedural(fieldSlot: number): number | null {
    const description = this.procedural.describe(fieldSlot);
    if (!description) return null;
    const catalog = this.catalog, now = performance.now();
    for (const [index, record] of [...catalog.procedural, ...catalog.gaia])
      if (record.key === description.key) {
        const entry = this.adopted.get(index);
        if (entry) entry.used = now;
        return index;
      }
    let slot = -1, oldest = Infinity;
    for (let index = catalog.proceduralStart; index < catalog.count; index++) {
      if (!catalog.procedural.has(index) && !catalog.gaia.has(index)) {
        slot = index;
        break;
      }
      if (index === this.focused || index === this.selected || this.descent?.star === index) continue;
      const used = this.adopted.get(index)?.used ?? 0;
      if (used < oldest) {
        oldest = used;
        slot = index;
      }
    }
    if (slot < 0) return null;
    this.releaseSlot(slot);
    if (description.kind === "real") {
      const { tier, ref, model, key, position, absMagV, temperatureK, radiusSolar } = description;
      const photometry = gaiaPhotometry(tier, ref.index);
      catalog.positions.set(position, slot * 3);
      catalog.absMag[slot] = absMagV;
      catalog.colorIndex[slot] = temperatureToBv(temperatureK);
      catalog.temperatureK[slot] = temperatureK;
      catalog.radiusSolar[slot] = radiusSolar;
      catalog.gaia.set(slot, {
        key, tier: tier.file, index: ref.index, g: photometry.g, bpRp: photometry.bpRp, distancePc: tier.distancePc[ref.index],
        temperatureK, temperatureFromColour: (photometry.flags & GAIA_FLAG_TEFF_FROM_COLOUR) !== 0, metallicity: photometry.metallicity,
        ruweHigh: (photometry.flags & GAIA_FLAG_RUWE) !== 0, vMag: tier.vMag[ref.index],
        extinction: tier.vMag[ref.index] - absMagV - 5 * Math.log10(tier.distancePc[ref.index] / 10), radiusSolar,
      });
      this.cloud.refreshStar(slot);
      this.adopted.set(slot, { model, used: now, extinction: Number.NaN });
      this.procedural.hide(key);
      this.lastLabels = 0;
      // Its designation and exact photometry: one small range request.
      void loadGaiaDetail(tier.file, ref.index).then(() => { this.lastLabels = 0; }, (error: unknown) => console.warn("Gaia identifier unavailable:", error));
      return slot;
    }
    const { star, model, key, name, metallicity } = description;
    catalog.positions.set(star.position, slot * 3);
    catalog.absMag[slot] = star.absMagV;
    catalog.colorIndex[slot] = temperatureToBv(star.temperatureK);
    catalog.temperatureK[slot] = star.temperatureK;
    catalog.radiusSolar[slot] = star.radiusSolar;
    catalog.procedural.set(slot, {
      key, name, galaxy: model.name, stage: star.stage, population: POPULATIONS[star.population].label,
      massSolar: star.massSolar, ageGyr: star.ageGyr, temperatureK: star.temperatureK, radiusSolar: star.radiusSolar, metallicity,
    });
    this.cloud.refreshStar(slot);
    // NaN: the dust is drawn on the next frame.
    this.adopted.set(slot, { model, used: now, extinction: Number.NaN });
    this.procedural.hide(key);
    this.lastLabels = 0;
    return slot;
  }

  /** Empty a reserved slot: its star is drawn by the procedural field again. */
  private releaseSlot(index: number): void {
    const record = this.catalog.procedural.get(index) ?? this.catalog.gaia.get(index);
    if (!record) return;
    this.procedural.unhide(record.key);
    this.catalog.procedural.delete(index);
    this.catalog.gaia.delete(index);
    this.adopted.delete(index);
    forgetImaginedSystem(this.catalog, index);
    const view = this.systems.get(index);
    if (view) {
      view.dispose();
      this.systems.delete(index);
    }
    this.catalog.absMag[index] = EMPTY_SLOT_MAG;
    this.cloud.refreshStar(index);
  }

  private stepDescent(delta: number): void {
    const descent = this.descent!;
    descent.update(delta, this.jd, this.camera, this.width / this.height, this.height);
    if (descent.exploration.error) {
      descent.exploration.report();
      this.stopDescent(false);
    } else if (descent.exploration.complete) this.stopDescent();
  }

  /**
   * The main scene only holds distant things during a descent (the local scene draws the
   * ground in meters), so the near plane sits just short of the nearest drawn body.
   */
  private fitDescentClipping(): void {
    const eye = this.camera.position;
    let nearest = this.body.visible ? eye.distanceTo(this.body.position) - this.cloud.radiusPc[this.focused] : Infinity;
    for (const view of this.systems.values())
      for (const entry of view.planets)
        if (entry.mesh.visible) nearest = Math.min(nearest, eye.distanceTo(entry.local) - entry.radiusPc);
    this.camera.near = MathUtils.clamp(nearest * 0.5, 1e-20, 1e-6);
    this.camera.far = 1e4;
    this.camera.updateProjectionMatrix();
  }

  private stepFlight(now: number): void {
    const flight = this.flight!;
    const destination = this.focusPoint;
    const elapsed = now - flight.start;
    if (elapsed < flight.turnMs) {
      // Face the destination first, where the camera is (as a pilot would), then go.
      this.camera.position.copy(destination).addScaledVector(flight.fromDirection, flight.fromDistance);
      const ahead = this.projected.copy(destination).sub(this.camera.position).normalize();
      const u = MathUtils.clamp(elapsed / flight.turnMs, 0, 1);
      this.camera.quaternion.slerpQuaternions(flight.fromQuaternion, lookQuaternion(ahead, this.lookScratch), u * u * u * (u * (u * 6 - 15) + 10));
      this.camera.near = Math.max(1e-16, flight.fromDistance * 1e-3);
      this.camera.far = Math.max(1e4, flight.fromDistance * 10);
      this.camera.updateProjectionMatrix();
      return;
    }
    const t = MathUtils.clamp((elapsed - flight.turnMs) / flight.duration, 0, 1);
    const s = t * t * (3 - 2 * t);
    // Swing round to the arrival side while closing in (normalised lerp of the two directions).
    const direction = flight.fromDirection.clone().lerp(flight.toDirection, s);
    if (direction.lengthSq() < 1e-8) direction.copy(flight.toDirection);
    direction.normalize();
    const distance = Math.exp(MathUtils.lerp(Math.log(flight.fromDistance), Math.log(flight.toDistance), s));
    this.camera.position.copy(destination).addScaledVector(direction, distance);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(destination);
    this.camera.near = Math.max(1e-16, distance * 1e-3);
    this.camera.far = Math.max(1e4, distance * 10);
    this.camera.updateProjectionMatrix();
    if (t >= 1) {
      this.flight = null;
      this.controls.enabled = true;
      this.updateLimits();
      this.controls.target.copy(destination);
      this.controls.setDistance(flight.toDistance);
      this.controls.setViewDirection(direction);
      this.controls.apply();
      this.pruneSystems();
      const solarBody = this.pendingSolarBody;
      this.pendingSolarBody = null;
      if (solarBody && this.options.onVisitSolarBody) this.options.onVisitSolarBody(solarBody, this.sunHandoff());
      else if (this.pendingDescent) {
        this.pendingDescent = false;
        this.beginDescent();
      }
    }
  }

  /**
   * Camera velocity from frame to frame (catalogue parsecs, independent of rebasing), smoothed
   * over a few frames, and the star streaks it drives while flying.
   */
  private trackVelocity(delta: number): void {
    const global = this.projected.copy(this.cloud.origin).add(this.camera.position);
    if (this.hasLastGlobal && delta > 0) {
      const instant = this.lastGlobal.sub(global).multiplyScalar(-1 / delta);
      this.velocity.lerp(instant, 1 - Math.exp(-delta * 12));
    } else this.velocity.set(0, 0, 0);
    this.lastGlobal.copy(global);
    this.hasLastGlobal = true;
    const goal = this.flight && !this.descent ? 1 : 0;
    this.streakStrength += (goal - this.streakStrength) * (1 - Math.exp(-delta * 6));
    const limit = this.cloud.points.material.uniforms.magnitudeLimit.value as number;
    this.cloud.streaks.update(this.velocity, this.streakStrength, limit, this.width, this.height);
  }

  private focalPx(): number {
    return this.height / (2 * Math.tan(MathUtils.degToRad(this.camera.fov) / 2));
  }

  /** Resolved disk and glare for the focused star when it spans more than a pixel. */
  private updateBody(): void {
    const index = this.focused;
    const center = this.cloud.localPosition(index);
    const radius = this.cloud.radiusPc[index];
    const distance = this.camera.position.distanceTo(center);
    const diskPx = (radius / Math.max(distance, 1e-15)) * this.focalPx();
    const color = blackbodyLinearRgb(this.cloud.temperatureK[index]);
    const visible = diskPx > 0.8;
    this.body.visible = visible;
    this.glare.visible = visible;
    if (!visible) return;
    this.body.position.copy(center);
    this.body.scale.setScalar(radius);
    this.body.material.uniforms.starColor.value.setRGB(...color);
    // From a planet's surface or cloud tops the disk must outshine the sky it is seen through.
    this.body.material.uniforms.radiance.value = this.descent?.exploration.ready && this.descent.star === index
      ? descentStarRadiance(radius / Math.max(distance, 1e-30), color) : SPACE_STAR_RADIANCE;
    this.glare.position.copy(center);
    this.glare.quaternion.copy(this.camera.quaternion);
    this.glare.scale.setScalar(radius * 5);
    this.glare.material.uniforms.starColor.value.setRGB(...color);
  }

  /** Focused-system planets hidden behind the star's disk or a nearer planet's disk, as seen from the camera. */
  private planetsBehindStar(): boolean[] {
    const view = this.systems.get(this.focused);
    if (!view) return [];
    const eye = this.camera.position;
    const disks = [{ center: this.cloud.localPosition(this.focused), radius: this.cloud.radiusPc[this.focused], self: -1 }];
    view.planets.forEach((entry, i) => { if (entry.mesh.visible) disks.push({ center: entry.local, radius: entry.radiusPc, self: i }); });
    const occluders = disks.map((disk) => {
      const direction = disk.center.clone().sub(eye);
      const distance = Math.max(direction.length(), 1e-18);
      return { direction: direction.divideScalar(distance), distance, angle: Math.asin(Math.min(1, disk.radius / distance)), self: disk.self };
    });
    return view.planets.map((entry, i) => {
      const toPlanet = entry.local.clone().sub(eye);
      const planetDistance = toPlanet.length();
      if (planetDistance === 0) return false;
      toPlanet.divideScalar(planetDistance);
      return occluders.some((o) => o.self !== i && planetDistance > o.distance &&
        Math.acos(MathUtils.clamp(toPlanet.dot(o.direction), -1, 1)) < o.angle);
    });
  }

  /** Spheres are drawn back to front (no depth test across 20 orders of magnitude). */
  private paintOrder(): void {
    const eye = this.camera.position;
    const bodies: { distance: number; mesh: Mesh; halo?: Mesh | null }[] = [];
    if (this.body.visible) bodies.push({ distance: eye.distanceTo(this.body.position), mesh: this.body });
    for (const view of this.systems.values())
      for (const entry of view.planets)
        if (entry.mesh.visible) bodies.push({ distance: eye.distanceTo(entry.local), mesh: entry.mesh, halo: entry.atmosphere });
    bodies.sort((a, b) => b.distance - a.distance).forEach((body, rank) => {
      body.mesh.renderOrder = 10 + rank;
      // A planet's haze beyond its limb goes over it, under anything nearer.
      if (body.halo) body.halo.renderOrder = 10.5 + rank;
    });
  }

  private apparent(index: number, eye: Vector3): number {
    const p = this.cloud.localPosition(index, this.projected);
    return apparentMagnitude(this.catalog.absMag[index], p.distanceTo(eye));
  }

  /** Star labels (by brightness among the stars, notable systems at galaxy scale) and the focused system's planets. */
  private chooseLabels(): void {
    const limit = this.cloud.points.material.uniforms.magnitudeLimit.value as number;
    const eye = this.camera.position;
    const markHosts = this.hostsMarked;
    const view = this.systems.get(this.focused);
    if (this.hostGalaxyMix >= 0.5) this.chooseGalaxyLabels();
    else this.chooseStarLabels(limit, eye, markHosts, view);
    const focalPx = this.focalPx();
    this.planetLabelKeys = view ? view.planets.map((_, i) => i).filter((i) =>
      i === this.focusedPlanet || (i === this.selectedPlanet && this.selected === this.focused) || view.isSpread(i, this.camera, focalPx, 14)) : [];
    this.planetLabels.assign(this.planetLabelKeys.map((i) => ({
      key: i, text: view!.planets[i].planet.name,
      selected: this.selected === this.focused && this.selectedPlanet === i,
      variant: view!.system.imagined ? "is-imagined" : undefined,
    })));
  }

  /**
   * From galaxy scale: the Sun, the selection and the focus, then the notable known systems
   * (most planets, farthest, nearest) wherever their labels do not overlap.
   */
  private chooseGalaxyLabels(): void {
    const boxes: { left: number; right: number; y: number }[] = [];
    const items: LabelItem[] = [];
    const local = new Vector3();
    const add = (index: number, text: string, force: boolean) => {
      if (items.length >= STAR_LABELS || items.some((item) => item.key === index)) return;
      const at = this.screen(this.cloud.localPosition(index, local));
      if (!at) return;
      // Labels sit 10 px right of their point; about 6.6 px per character at label size.
      const box = { left: at.x + 4, right: at.x + 26 + text.length * 6.6, y: at.y };
      if (!force && boxes.some((other) => Math.abs(other.y - box.y) < 20 && box.left < other.right && other.left < box.right)) return;
      boxes.push(box);
      items.push({
        key: index, text, selected: index === this.selected && this.selectedPlanet === null,
        variant: this.catalog.systems.has(index) ? "has-planets" : undefined,
      });
    };
    // Keep clear of the galaxy labels (the Milky Way's and the focused one's) drawn by the deep layer.
    for (const ref of this.focusedDeep ? [MILKY_WAY_REF, this.focusedDeep] : [MILKY_WAY_REF]) {
      const at = this.deep.localPosition(ref, local) && this.screen(local);
      if (at) boxes.push({ left: at.x - 10, right: at.x + 140, y: at.y });
    }
    add(0, starDisplayName(this.catalog, 0), true);
    if (this.selected !== null) add(this.selected, starDisplayName(this.catalog, this.selected), true);
    if (!this.focusedDeep) add(this.focused, starDisplayName(this.catalog, this.focused), true);
    for (const entry of this.notable) {
      const name = starDisplayName(this.catalog, entry.star);
      const ly = entry.distancePc * LY_PER_PC;
      const detail = entry.reason === "planets" ? `${entry.planets} planets`
        : `${ly < 100 ? ly.toFixed(1) : Math.round(ly).toLocaleString("en-US")} ly`;
      add(entry.star, `${name} · ${detail}`, false);
    }
    this.starLabels.assign(items);
  }

  /** Brightest named stars in view (planet hosts first when marked), plus the selection and focus. */
  private chooseStarLabels(limit: number, eye: Vector3, markHosts: boolean, view: PlanetarySystemView | undefined): void {
    const candidates: { index: number; rank: number }[] = [];
    for (const [index] of this.catalog.names) {
      const magnitude = this.apparent(index, eye);
      const host = markHosts && this.catalog.systems.has(index);
      if (magnitude > limit - 1.5 && !(host && magnitude < limit + 8)) continue;
      this.cloud.localPosition(index, this.projected).project(this.camera);
      if (this.projected.z > 1 || Math.abs(this.projected.x) > 1 || Math.abs(this.projected.y) > 1) continue;
      candidates.push({ index, rank: magnitude - (host ? 6 : 0) });
    }
    candidates.sort((a, b) => a.rank - b.rank);
    // Inside a planetary system on screen, background star names would bury the planet labels.
    const system = view?.group.visible ? this.screen(this.cloud.localPosition(this.focused)) : null;
    const systemPx = system ? (view!.extentPc / Math.max(eye.distanceTo(this.cloud.localPosition(this.focused)), 1e-15)) * this.focalPx() + 24 : 0;
    const clear = candidates.filter((c) => {
      if (!system || c.index === this.focused) return true;
      const at = this.screen(this.cloud.localPosition(c.index));
      return !at || Math.hypot(at.x - system.x, at.y - system.y) > systemPx;
    });
    const chosen = new Set<number>(clear.slice(0, STAR_LABELS - 2).map((c) => c.index));
    if (this.selected !== null) chosen.add(this.selected);
    // The star we came from stays labelled while viewing our Galaxy from outside ("you are here").
    if (!this.focusedDeep || this.focusedDeep.kind === "milky-way") chosen.add(this.focused);
    this.starLabels.assign([...chosen].map((index) => ({
      key: index, text: starDisplayName(this.catalog, index), selected: index === this.selected && this.selectedPlanet === null,
      variant: this.catalog.systems.has(index) ? "has-planets" : undefined,
    })));
  }

  private screen(local: Vector3): { x: number; y: number } | null {
    const forward = this.camera.getWorldDirection(new Vector3());
    if (local.clone().sub(this.camera.position).dot(forward) <= 0) return null;
    const p = this.projected.copy(local).project(this.camera);
    if (Math.abs(p.x) > 1.05 || Math.abs(p.y) > 1.05) return null;
    return { x: ((p.x + 1) * this.width) / 2, y: ((1 - p.y) * this.height) / 2 };
  }

  /** A body's disk on screen, if it spans more than a few pixels. */
  private disk(center: Vector3, radiusPc: number): { x: number; y: number; radius: number; distance: number } | null {
    const distance = this.camera.position.distanceTo(center);
    const radius = (radiusPc / Math.max(distance, 1e-30)) * this.focalPx();
    const at = radius > 3 ? this.screen(center) : null;
    return at ? { ...at, radius, distance } : null;
  }

  /** The focused pulsar's neutron star, while its close-up is drawn. */
  private neutronStarDisk(): { x: number; y: number; radius: number; distance: number } | null {
    const star = this.deep.pulsarDisk;
    return star ? this.disk(star.center, star.radiusPc) : null;
  }

  /**
   * The selection's position (written to `target`) and true radius: a deep object, else the
   * selected planet of a drawn system, else the selected star. Null when nothing is selected.
   */
  private targetPoint(target: Vector3): { radiusPc: number } | null {
    const deep = this.deep.selection;
    if (deep) return this.deep.localPosition(deep, target) ? { radiusPc: this.deep.radiusPc(deep) } : null;
    if (this.selected === null) return null;
    const planet = this.selectedPlanet !== null ? this.systems.get(this.selected)?.planets[this.selectedPlanet] : undefined;
    if (planet) {
      target.copy(planet.local);
      return { radiusPc: planet.radiusPc };
    }
    this.cloud.localPosition(this.selected, target);
    return { radiusPc: this.cloud.radiusPc[this.selected] };
  }

  /** The selection's disk on screen, for the target reticle (written to the DOM, not React). */
  private placeTarget(focalPx: number): void {
    const target = this.targetPoint(this.targetAt);
    const forward = this.camera.getWorldDirection(this.targetForward);
    if (!target || this.projected.copy(this.targetAt).sub(this.camera.position).dot(forward) <= 0) {
      stellarTarget.place(null);
      return;
    }
    const distance = Math.max(this.camera.position.distanceTo(this.targetAt), 1e-30);
    const p = this.projected.copy(this.targetAt).project(this.camera);
    const x = ((p.x + 1) * this.width) / 2;
    const y = ((1 - p.y) * this.height) / 2;
    const radius = (target.radiusPc / distance) * focalPx;
    stellarTarget.place(placementShown(x, y, radius, this.width, this.height) ? { x, y, radius } : null);
  }

  /** Resolved disks (the focused star, planets, a pulsar's neutron star) that hide what lies behind them. */
  private occluders(): { x: number; y: number; radius: number; distance: number }[] {
    const disks: ({ x: number; y: number; radius: number; distance: number } | null)[] = [];
    if (this.body.visible) disks.push(this.disk(this.body.position, this.cloud.radiusPc[this.focused]));
    for (const view of this.systems.values()) for (const entry of view.planets) if (entry.mesh.visible) disks.push(this.disk(entry.local, entry.radiusPc));
    disks.push(this.neutronStarDisk());
    return disks.filter((disk) => disk !== null);
  }

  private positionLabels(): void {
    const star = new Vector3();
    const disks = this.occluders();
    const eye = this.camera.position;
    const covered = (at: { x: number; y: number }, distance: number) =>
      disks.some((disk) => distance > disk.distance * 1.000001 && Math.hypot(at.x - disk.x, at.y - disk.y) < disk.radius);
    this.starLabels.place((index) => {
      const local = this.cloud.localPosition(index, star);
      const at = this.screen(local);
      return at && !covered(at, eye.distanceTo(local)) ? at : null;
    }, this.shelter.covers);
    const view = this.systems.get(this.focused);
    const focalPx = this.focalPx();
    this.planetLabels.place((i) => {
      const entry = view?.planets[i];
      if (!entry?.track || !view?.group.visible || this.hiddenPlanets[i]) return null;
      const at = this.screen(entry.local);
      if (!at) return null;
      // Beside a resolved disk rather than on top of it.
      const diskPx = (entry.radiusPc / Math.max(eye.distanceTo(entry.local), 1e-15)) * focalPx;
      return { x: at.x + Math.min(diskPx * 0.75, this.width * 0.3), y: at.y - Math.min(diskPx * 0.75, this.height * 0.3) };
    }, this.shelter.covers);
  }

  /** Nearest planet marker or disk of the focused system to a click, within a few pixels. */
  pickPlanet(clientX: number, clientY: number): number | null {
    const view = this.systems.get(this.focused);
    if (!view?.group.visible) return null;
    const bounds = this.renderManager.renderer.domElement.getBoundingClientRect();
    const x = clientX - bounds.left, y = clientY - bounds.top;
    const focalPx = this.focalPx();
    let best: number | null = null, bestDistance = Infinity;
    view.planets.forEach((entry, i) => {
      if (!entry.track || this.hiddenPlanets[i]) return;
      const at = this.screen(entry.local);
      if (!at) return;
      const diskPx = (entry.radiusPc / Math.max(this.camera.position.distanceTo(entry.local), 1e-15)) * focalPx;
      const separation = Math.hypot(at.x - x, at.y - y);
      if (separation <= Math.max(10, diskPx + 4) && separation < bestDistance) {
        bestDistance = separation;
        best = i;
      }
    });
    return best;
  }

  /** Brightness-weighted nearest star to a click, within a few pixels (marked planet hosts count as bright). */
  pickStar(clientX: number, clientY: number): number | null {
    const bounds = this.renderManager.renderer.domElement.getBoundingClientRect();
    const x = clientX - bounds.left, y = clientY - bounds.top;
    const limit = this.cloud.points.material.uniforms.magnitudeLimit.value as number;
    const markHosts = this.hostsMarked;
    const eye = this.camera.position;
    const forward = this.camera.getWorldDirection(new Vector3());
    const local = new Vector3();
    let best: number | null = null, bestScore = Infinity;
    for (let i = 0; i < this.catalog.count; i++) {
      this.cloud.localPosition(i, local);
      if (local.clone().sub(eye).dot(forward) <= 0) continue;
      let visibility = starVisibility(apparentMagnitude(this.cloud.drawnMag[i], local.distanceTo(eye)), limit);
      if (markHosts && this.catalog.systems.has(i)) visibility = Math.max(visibility, 1);
      if (visibility < 0.02) continue;
      local.project(this.camera);
      const px = ((local.x + 1) * this.width) / 2, py = ((1 - local.y) * this.height) / 2;
      const separation = Math.hypot(px - x, py - y);
      const reach = 8 + 6 * Math.log10(Math.max(1, visibility));
      if (separation > reach) continue;
      const score = separation - 4 * Math.log10(visibility);
      if (score < bestScore) {
        bestScore = score;
        best = i;
      }
    }
    // The galaxy's procedural stars compete on the same terms; a picked one takes a catalogue slot.
    const procedural = this.procedural.pick(this.camera, x, y, this.width, this.height, limit);
    if (procedural && procedural.score < bestScore) return this.adoptProcedural(procedural.slot) ?? best;
    return best;
  }

  private installPicking(canvas: HTMLCanvasElement): void {
    const options = { signal: this.abort.signal };
    let lastTap = { key: "", time: 0 };
    canvas.addEventListener("pointerdown", (event) => {
      if (event.button === 0) this.pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false, time: performance.now() };
    }, options);
    canvas.addEventListener("pointermove", (event) => {
      if (this.pointer && Math.hypot(event.clientX - this.pointer.x, event.clientY - this.pointer.y) > 6) this.pointer.moved = true;
    }, options);
    canvas.addEventListener("pointerup", (event) => {
      const pointer = this.pointer;
      this.pointer = null;
      if (!pointer || pointer.id !== event.pointerId || pointer.moved || performance.now() - pointer.time > 650 || this.descent) return;
      const planet = this.pickPlanet(event.clientX, event.clientY);
      const bounds = canvas.getBoundingClientRect();
      const x = event.clientX - bounds.left, y = event.clientY - bounds.top;
      const marker = planet === null ? this.deep.pickMarker(x, y, this.camera, this.width, this.height) : null;
      const index = planet !== null ? this.focused : marker ? null : this.pickStar(event.clientX, event.clientY);
      const now = performance.now();
      if (index === null) {
        const ref = marker ?? this.deep.pick(x, y, this.camera, this.width, this.height, this.focalPx());
        if (!ref) return;
        this.options.onSelectDeep?.(ref);
        const key = `deep:${ref.kind}:${ref.index}`;
        if (lastTap.key === key && now - lastTap.time < 400) this.flyToDeep(ref);
        lastTap = { key, time: now };
        return;
      }
      this.options.onSelect(index, planet);
      const key = `${index}:${planet ?? ""}`;
      // Double-click or double-tap flies there.
      if (lastTap.key === key && now - lastTap.time < 400) this.flyTo(index, planet);
      lastTap = { key, time: now };
    }, options);
  }

  private resize(): void {
    // A hidden (suspended) view measures 0 × 0; it is resized again when it resumes.
    if (this.suspended) return;
    this.width = Math.max(1, this.container.clientWidth);
    this.height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.renderManager.resize(this.width, this.height);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    clearTimeout(this.backgroundUpload);
    this.stripUploader.dispose();
    this.descent?.dispose();
    this.descent = null;
    this.abort.abort();
    this.observer.disconnect();
    this.controls.dispose();
    this.cloud.dispose();
    this.procedural.dispose();
    this.markers.dispose();
    this.patterns.dispose();
    for (const view of this.systems.values()) view.dispose();
    this.systems.clear();
    this.planetWarmup.dispose();
    this.planetSphere.dispose();
    this.planetNoise.dispose();
    this.deepSky.dispose();
    this.deep.dispose();
    this.body.geometry.dispose();
    this.body.material.dispose();
    this.glare.geometry.dispose();
    this.glare.material.dispose();
    this.labelRoot.remove();
    this.renderManager.dispose();
    this.scene.clear();
  }
}
