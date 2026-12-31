import { Camera, Color, Matrix3, Matrix4, Quaternion, Scene, Vector2, Vector3, WebGLRenderer } from "three";
import type { Quality } from "../../types/celestial";
import { celestialService } from "../../services/api";
import { bayerFlamsteed, parseStarCatalog, starDisplayName, starDistancePc, type StarCatalog, type StarNames } from "../../data/stars/starCatalog";
import { CONSTELLATIONS } from "../../data/sky/constellationFigures";
import { boundedRenderPixelRatio } from "../core/HDRPipeline";
import { iauBodyQuaternion } from "../ephemeris/orientation";
import { utcToTdbMs } from "../ephemeris/time";
import { LY_PER_PC } from "../stars/stellarPhysics";
import { solarSystemSky, type SkyBody, type SkyBodyId } from "./skyBodies";
import {
  MOONLIGHT_EXTINCTION, moonIlluminance, scatteringAirmass, skyConditions, type LightPollution, type SkyConditions,
} from "./skyBrightness";
import {
  DEG, EXTINCTION_PER_AIRMASS, OBLIQUITY_J2000, altAzOf, applyMat3, cross, discTint, dot, enuOf, equatorialUnit, normalize, projectionScale,
  skyFrame, viewAxes, type SkyFrame, type SkyView, type Vec3, type ViewAxes,
} from "./skyFrame";
import { SkyBackdrop } from "./SkyBackdrop";
import { PLANET_COLORS, SkyBodiesLayer, type DiscPlacement } from "./SkyBodiesLayer";
import { SkyLabels, type LabelCandidate, type ScreenRect } from "./SkyLabels";
import { SkyLineLayer, constellationSegments, eclipticSegments, horizonGridSegments } from "./SkyLines";
import { SkyStars, pointUniforms, skyStarSet, type SkyStarSet } from "./SkyStars";
import { projectionUniforms, toMatrix3 } from "./skyShaders";
import { apparent, fromScreen, localScale, pickStar, pointExcess, pointSizePx, toScreen } from "./skyView";

/**
 * The night sky from a place on Earth: the engine owns the WebGL renderer, the animation loop,
 * the clock, the view (drag, pinch, wheel, keys), picking and all GPU resources. React gets a
 * summary at most four times a second (`onState`) and drives it through the methods below.
 */

export interface SkyLayers {
  constellations: boolean;
  labels: boolean;
  guides: boolean;
  ground: boolean;
  binoculars: boolean;
}

export type SkySelection =
  | { kind: "body"; id: SkyBodyId; name: string; magnitude: number; distanceKm: number; illuminated: number; phaseAngleDeg: number; direction: Vec3; altitudeDeg: number; azimuthDeg: number }
  | { kind: "star"; index: number; name: string; designation: string | null; constellation: string | null; magnitude: number; distanceLy: number | null; colorIndex: number; direction: Vec3; altitudeDeg: number; azimuthDeg: number };

export interface SkyEngineState {
  status: "loading" | "ready" | "error";
  message: string;
  utcMs: number;
  live: boolean;
  /** Model seconds per real second (0 paused). */
  rate: number;
  view: SkyView;
  sunAltitudeDeg: number;
  zenithMag: number;
  /** Faintest star drawn overhead (with binoculars, their gain included). */
  limitMag: number;
  selection: SkySelection | null;
}

/** 7×50 binoculars show about three magnitudes fainter than the eye (approximate). */
export const BINOCULAR_GAIN = 3;
const FOV_LIMITS: readonly [number, number] = [1, 180];
const EMIT_MS = 250;
const GLOW_COLORS: Record<LightPollution, Color> = {
  dark: new Color(0.55, 0.62, 0.74), rural: new Color(0.68, 0.66, 0.68), suburban: new Color(0.8, 0.72, 0.64), city: new Color(0.86, 0.72, 0.6),
};
const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const PLANET_IDS: readonly SkyBodyId[] = ["mercury", "venus", "mars", "jupiter", "saturn", "uranus", "neptune"];

/** J2000 equatorial → the engine's axes (+X equinox, +Y ecliptic north, −Z ecliptic east), row-major. */
const EQUATORIAL_TO_ENGINE = new Matrix3().set(
  1, 0, 0,
  0, -Math.sin(OBLIQUITY_J2000), Math.cos(OBLIQUITY_J2000),
  0, -Math.cos(OBLIQUITY_J2000), -Math.sin(OBLIQUITY_J2000),
);

const wrap360 = (value: number) => ((value % 360) + 360) % 360;
const clamp = (value: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, value));

export class NightSkyEngine {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new Camera();
  private readonly projection = projectionUniforms();
  private readonly points = pointUniforms();
  private readonly backdrop: SkyBackdrop;
  private readonly bodiesLayer: SkyBodiesLayer;
  private readonly constellationLines: SkyLineLayer;
  private readonly eclipticLine: SkyLineLayer;
  private readonly gridLines: SkyLineLayer;
  private stars: SkyStars | null = null;
  private catalog: StarCatalog | null = null;
  private namedSlots: number[] = [];
  private readonly labels: SkyLabels;
  private readonly labelLayer: HTMLDivElement;
  private readonly reticle: HTMLDivElement;
  private readonly resizeObserver: ResizeObserver;
  private frameId = 0;
  private lastFrame = performance.now();
  private lastEmit = 0;
  private disposed = false;
  private width = 1;
  private height = 1;

  private latDeg = 51.5;
  private lonDeg = 0;
  private light: LightPollution = "city";
  private layers: SkyLayers = { constellations: true, labels: true, guides: false, ground: true, binoculars: false };
  private view: SkyView = { altitudeDeg: 30, azimuthDeg: 180, fovDeg: 80 };
  private target: { altitudeDeg: number; azimuthDeg: number; fovDeg: number } | null = null;
  private utcMs = Date.now();
  private live = true;
  private rate = 1;
  private status: SkyEngineState["status"] = "loading";
  private message = "Loading the star catalogue…";
  private selection: { kind: "body"; id: SkyBodyId } | { kind: "star"; slot: number } | null = null;
  private dirty = true;
  /** Panels over the viewport; labels stay out of them. */
  private keepClear: ScreenRect[] = [];

  // The last frame's sky, for picking and the summary.
  private frame: SkyFrame;
  private bodies: SkyBody[] = [];
  private conditions: SkyConditions;
  private axes: ViewAxes = viewAxes(30, 180);
  private scale = 1;
  private limitMag = 6;
  private drawnBodies: { id: SkyBodyId; x: number; y: number; radiusPx: number }[] = [];
  private readonly sunScratch = new Vector3();
  private readonly moonScratch = new Vector3();

  private readonly pointers = new Map<number, { x: number; y: number }>();
  private gesture: { startX: number; startY: number; startTime: number; moved: number; pinch: number | null } | null = null;

  constructor(private readonly container: HTMLElement, private readonly quality: Quality, private readonly onState: (state: SkyEngineState) => void) {
    this.renderer = new WebGLRenderer({ antialias: quality !== "low", powerPreference: "high-performance" });
    this.renderer.setClearColor(0x000000, 1);
    const canvas = this.renderer.domElement;
    canvas.className = "sky-canvas";
    canvas.tabIndex = 0;
    canvas.setAttribute("role", "application");
    canvas.setAttribute("aria-label", "The night sky. Drag or use the arrow keys to look around; scroll, pinch or press plus and minus to zoom; tap a star or planet to identify it.");
    container.append(canvas);
    this.labelLayer = document.createElement("div");
    this.labelLayer.className = "sky-label-layer";
    this.reticle = document.createElement("div");
    this.reticle.className = "sky-reticle";
    this.reticle.hidden = true;
    this.labelLayer.append(this.reticle);
    container.append(this.labelLayer);
    this.labels = new SkyLabels(this.labelLayer);

    this.backdrop = new SkyBackdrop(this.projection);
    this.bodiesLayer = new SkyBodiesLayer(this.projection, this.points);
    this.constellationLines = new SkyLineLayer(constellationSegments(), this.projection, { color: "#7397d4", opacity: 0.22, horizonFrame: false, clipBelow: true });
    this.eclipticLine = new SkyLineLayer(eclipticSegments(), this.projection, { color: "#e8b66a", opacity: 0.3, horizonFrame: false, clipBelow: true });
    this.gridLines = new SkyLineLayer(horizonGridSegments(), this.projection, { color: "#8fb2dc", opacity: 0.2, horizonFrame: true, clipBelow: false });
    this.scene.add(this.backdrop.mesh, this.constellationLines.lines, this.eclipticLine.lines, this.gridLines.lines,
      this.bodiesLayer.planets, this.bodiesLayer.sun, this.bodiesLayer.moon);
    this.backdrop.load();
    this.bodiesLayer.load(quality === "low" ? "/textures/moon-surface-1024.webp" : "/textures/moon-surface-2048.webp");

    this.frame = skyFrame(this.utcMs, this.latDeg, this.lonDeg);
    this.conditions = skyConditions(this.light, -30, -30, 0);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
    this.attachInput(canvas);
    void this.loadStars();
    this.frameId = requestAnimationFrame(this.tick);
  }

  // ---------- Public controls ----------

  setPlace(latDeg: number, lonDeg: number): void {
    this.latDeg = clamp(latDeg, -90, 90);
    this.lonDeg = lonDeg;
    this.dirty = true;
  }

  setLight(light: LightPollution): void {
    this.light = light;
    this.dirty = true;
  }

  /** Screen areas covered by panels (CSS px from the viewport's top left); labels avoid them. */
  setKeepClear(rects: readonly ScreenRect[]): void {
    this.keepClear = rects.map((rect) => ({ ...rect }));
    this.dirty = true;
  }

  setLayers(layers: SkyLayers): void {
    this.layers = { ...layers };
    if (layers.ground && this.view.altitudeDeg < -20) this.view.altitudeDeg = -20;
    this.dirty = true;
  }

  /** Show a moment (stops following the real clock); keeps the current speed. */
  setTime(utcMs: number): void {
    this.utcMs = utcMs;
    this.live = false;
    this.dirty = true;
  }

  setRate(rate: number): void {
    if (this.live && rate !== 1) this.live = false;
    this.rate = rate;
    this.dirty = true;
  }

  /** Follow the real clock again. */
  goLive(): void {
    this.live = true;
    this.rate = 1;
    this.utcMs = Date.now();
    this.dirty = true;
  }

  /** Turn smoothly to an altitude and azimuth (and optionally a field). */
  lookAt(altitudeDeg: number, azimuthDeg: number, fovDeg = this.target?.fovDeg ?? this.view.fovDeg): void {
    this.target = { altitudeDeg: clamp(altitudeDeg, this.layers.ground ? -20 : -90, 90), azimuthDeg: wrap360(azimuthDeg), fovDeg: clamp(fovDeg, ...FOV_LIMITS) };
  }

  /** Turn to a J2000 direction at the current moment; `lift` aims higher for low objects so the view is not half ground. */
  lookAtDirection(direction: Readonly<Vec3>, fovDeg?: number, lift = false): void {
    const { altitudeDeg, azimuthDeg } = altAzOf(apparent(applyMat3(this.frame.toHorizon, direction)).direction);
    const fov = fovDeg ?? this.target?.fovDeg ?? this.view.fovDeg;
    const raise = lift && this.layers.ground && altitudeDeg < 10 ? Math.min(12, fov * 0.18) : 0;
    this.lookAt(altitudeDeg + raise, azimuthDeg, fov);
  }

  zoom(factor: number): void {
    const base = this.target?.fovDeg ?? this.view.fovDeg;
    this.target = { altitudeDeg: this.target?.altitudeDeg ?? this.view.altitudeDeg, azimuthDeg: this.target?.azimuthDeg ?? this.view.azimuthDeg, fovDeg: clamp(base * factor, ...FOV_LIMITS) };
  }

  /** Select a Solar System body (it is identified as if tapped). */
  selectBody(id: SkyBodyId | null): void {
    this.selection = id ? { kind: "body", id } : null;
    this.dirty = true;
  }

  clearSelection(): void {
    this.selection = null;
    this.dirty = true;
  }

  // ---------- Loading ----------

  private async loadStars(): Promise<void> {
    try {
      const [buffer, namesBuffer] = await Promise.all([
        celestialService.getCatalogueFile("stars/hyg-v41.bin"),
        celestialService.getCatalogueFile("stars/hyg-v41-names.json"),
      ]);
      if (this.disposed) return;
      const meta = JSON.parse(new TextDecoder().decode(namesBuffer)) as { names: Record<string, StarNames>; attribution: string; license: string };
      // A private copy at J2000: the star map moves its shared catalogue through time.
      const catalog = parseStarCatalog(buffer, meta.names, meta.attribution, meta.license);
      const set = skyStarSet(catalog, this.quality === "low" ? 8 : 9);
      this.catalog = catalog;
      this.stars = new SkyStars(set, this.projection, this.points);
      this.scene.add(this.stars.points);
      this.namedSlots = namedSlots(set, catalog);
      this.status = "ready";
      this.message = "";
    } catch (error) {
      if (this.disposed) return;
      this.status = "error";
      this.message = error instanceof Error ? `The star catalogue could not be loaded: ${error.message}` : "The star catalogue could not be loaded.";
    }
    this.dirty = true;
  }

  // ---------- Frame ----------

  private readonly tick = (now: number) => {
    if (this.disposed) return;
    this.frameId = requestAnimationFrame(this.tick);
    const dt = Math.min(0.1, Math.max(0, (now - this.lastFrame) / 1000));
    this.lastFrame = now;
    if (this.live) this.utcMs = Date.now();
    else this.utcMs += dt * 1000 * this.rate;
    this.animateView(dt);
    this.updateSky();
    this.renderer.render(this.scene, this.camera);
    if (this.dirty || now - this.lastEmit > EMIT_MS) {
      this.lastEmit = now;
      this.dirty = false;
      this.onState(this.summary());
    }
  };

  private animateView(dt: number): void {
    if (!this.target) return;
    const k = 1 - Math.exp(-dt * 7);
    const dAz = ((this.target.azimuthDeg - this.view.azimuthDeg + 540) % 360) - 180;
    this.view.altitudeDeg += (this.target.altitudeDeg - this.view.altitudeDeg) * k;
    this.view.azimuthDeg = wrap360(this.view.azimuthDeg + dAz * k);
    this.view.fovDeg *= (this.target.fovDeg / this.view.fovDeg) ** k;
    if (Math.abs(dAz) < 0.01 && Math.abs(this.target.altitudeDeg - this.view.altitudeDeg) < 0.01 && Math.abs(this.target.fovDeg / this.view.fovDeg - 1) < 1e-3) {
      Object.assign(this.view, this.target);
      this.target = null;
    }
  }

  private updateSky(): void {
    const frame = this.frame = skyFrame(this.utcMs, this.latDeg, this.lonDeg);
    const bodies = this.bodies = solarSystemSky(frame);
    const sun = bodies[0], moon = bodies[1];
    const sunEnu = applyMat3(frame.toHorizon, sun.direction), moonEnu = applyMat3(frame.toHorizon, moon.direction);
    const sunAlt = Math.asin(sunEnu[2]) / DEG, moonAlt = Math.asin(moonEnu[2]) / DEG;
    const conditions = this.conditions = skyConditions(this.light, sunAlt, moonAlt, moon.phaseAngleDeg);
    this.limitMag = conditions.limitMag + (this.layers.binoculars ? BINOCULAR_GAIN : 0);

    const axes = this.axes = viewAxes(this.view.altitudeDeg, this.view.azimuthDeg);
    const shortSide = Math.min(this.width, this.height);
    const scale = this.scale = projectionScale(this.view.fovDeg, shortSide);
    toMatrix3(frame.toHorizon, this.projection.skyToHorizon.value);
    this.projection.horizonToView.value.set(...axes.right, ...axes.up, ...axes.forward);
    this.projection.projectionScale.value.set(scale / (this.width / 2), scale / (this.height / 2));
    this.projection.groundOn.value = this.layers.ground ? 1 : 0;
    this.points.limitMag.value = this.limitMag;
    this.points.pixelRatio.value = this.renderer.getPixelRatio();
    this.points.extinctionK.value = EXTINCTION_PER_AIRMASS;

    const moonApparent = apparent(moonEnu).direction;
    this.points.occult.value.set(moonApparent[0], moonApparent[1], moonApparent[2], Math.cos(moon.radiusDeg * DEG));
    const moonUp = clamp((moonAlt + 1) / 1.5, 0, 1);
    this.backdrop.update({
      glowNl: conditions.glowNl, glowColor: GLOW_COLORS[this.light], twilightNl: conditions.twilightNl,
      sunEnu: this.sunScratch.set(...sunEnu), sunAltDeg: sunAlt, moonEnu: this.moonScratch.set(...moonEnu),
      moonTerm: moonUp * moonIlluminance(moon.phaseAngleDeg) * 10 ** (-0.4 * MOONLIGHT_EXTINCTION * scatteringAirmass(90 - Math.max(0, moonAlt))),
      moonDisc: this.points.occult.value, milkyWay: conditions.milkyWay,
    });

    PLANET_IDS.forEach((id, slot) => {
      const planet = bodies.find((item) => item.id === id);
      this.bodiesLayer.setPlanet(slot, planet ? planet.direction : [0, 0, 1], planet ? planet.magnitude : 99, PLANET_COLORS[id]);
    });
    this.bodiesLayer.commitPlanets();

    const night = clamp((-sunAlt - 2) / 10, 0, 1);
    this.constellationLines.lines.visible = this.layers.constellations;
    this.constellationLines.opacity = 0.07 + 0.17 * night;
    this.eclipticLine.lines.visible = this.gridLines.lines.visible = this.layers.guides;

    this.drawnBodies = [];
    const sunPlacement = this.disc(sun, sunEnu, 1, 1.5);
    this.bodiesLayer.placeDisc(this.bodiesLayer.sun, sunPlacement);
    if (sunPlacement) this.bodiesLayer.setTint(this.bodiesLayer.sun, discTint(apparent(sunEnu).altitudeDeg));
    // A halo around the Moon by night (a display aid at wide fields), none against a daylight sky.
    const moonHalo = 0.6 * night * moon.illuminated ** 1.2;
    const moonPlacement = this.disc(moon, moonEnu, sunAlt > 0 ? 0.8 : 1, moonHalo > 0.01 ? 16 : 1.5);
    this.bodiesLayer.placeDisc(this.bodiesLayer.moon, moonPlacement);
    if (moonPlacement) {
      this.bodiesLayer.setTint(this.bodiesLayer.moon, discTint(apparent(moonEnu).altitudeDeg));
      this.bodiesLayer.setMoonHalo(moonHalo);
      this.lightMoon(moon, moonEnu, sun, sunEnu, sunAlt);
    }
    for (const planet of bodies.slice(2)) {
      const view = apparent(applyMat3(frame.toHorizon, planet.direction));
      const over = pointExcess(planet.magnitude, view.altitudeDeg, this.limitMag, this.layers.ground, EXTINCTION_PER_AIRMASS);
      const point = over === null ? null : toScreen(axes, scale, this.width, this.height, view.direction);
      if (point && over !== null) this.drawnBodies.push({ id: planet.id, ...point, radiusPx: pointSizePx(over, 1.15) / 2 });
    }
    this.updateLabels();
  }

  /** NDC placement of the Sun's or the Moon's disc, at its true size but at least 4 px in radius; `marginPx` leaves room for a halo. */
  private disc(body: SkyBody, enu: Vec3, opacity: number, marginPx: number): DiscPlacement | null {
    const view = apparent(enu);
    if (this.layers.ground && view.altitudeDeg < -body.radiusDeg - 0.3) return null;
    const point = toScreen(this.axes, this.scale, this.width, this.height, view.direction);
    if (!point) return null;
    const radiusPx = Math.max(4, localScale(this.axes, this.scale, view.direction) * body.radiusDeg * DEG);
    this.drawnBodies.push({ id: body.id, ...point, radiusPx });
    return {
      center: new Vector2((point.x / this.width) * 2 - 1, 1 - (point.y / this.height) * 2),
      radius: new Vector2(radiusPx / (this.width / 2), radiusPx / (this.height / 2)),
      extent: (radiusPx + marginPx) / radiusPx,
      opacity,
      radiusPx,
    };
  }

  /** The Moon's map orientation (IAU rotation model) and sunlight, in the disc's screen frame. */
  private lightMoon(moon: SkyBody, moonEnu: Vec3, sun: SkyBody, sunEnu: Vec3, sunAlt: number): void {
    const m = apparent(moonEnu).direction;
    const point = toScreen(this.axes, this.scale, this.width, this.height, m);
    if (!point) return;
    const side = fromScreen(this.axes, this.scale, this.width, this.height, point.x + 1, point.y);
    const towardViewer: Vec3 = [-m[0], -m[1], -m[2]];
    const along = dot(side, m);
    const right = normalize([side[0] - along * m[0], side[1] - along * m[1], side[2] - along * m[2]]);
    const up = cross(towardViewer, right);
    const sprite = new Matrix3().set(right[0], up[0], towardViewer[0], right[1], up[1], towardViewer[1], right[2], up[2], towardViewer[2]);
    const horizonToJ2000 = toMatrix3(this.frame.toHorizon).transpose();
    const bodyFromEngine = new Matrix3().setFromMatrix4(new Matrix4().makeRotationFromQuaternion(
      (iauBodyQuaternion("moon", utcToTdbMs(this.utcMs)) ?? new Quaternion()).invert()));
    const spriteToBody = bodyFromEngine.multiply(EQUATORIAL_TO_ENGINE).multiply(horizonToJ2000).multiply(sprite);
    const toSun = normalize([
      sun.distanceKm * sunEnu[0] - moon.distanceKm * moonEnu[0], sun.distanceKm * sunEnu[1] - moon.distanceKm * moonEnu[1],
      sun.distanceKm * sunEnu[2] - moon.distanceKm * moonEnu[2],
    ]);
    const sunInSprite = new Vector3(dot(toSun, right), dot(toSun, up), dot(toSun, towardViewer));
    this.bodiesLayer.setMoonLighting(spriteToBody, sunInSprite, sunAlt > 0 ? 0.75 : 1, 0.05 * (1 - moon.illuminated) ** 2);
  }

  private updateLabels(): void {
    const candidates: LabelCandidate[] = [];
    const { axes, scale, width, height } = this;
    const groundAlt = this.layers.ground ? -1.6 : 0;
    COMPASS.forEach((text, i) => {
      const point = toScreen(axes, scale, width, height, enuOf(groundAlt, i * 45));
      if (point) candidates.push({ key: `compass-${text}`, text, kind: "compass", x: point.x, y: point.y, offset: 0, centred: true });
    });
    const selected = this.selectionPoint();
    if (selected && this.layers.labels) candidates.push({ key: "selected", text: selected.name, kind: "body", x: selected.x, y: selected.y, offset: selected.radiusPx + 8 });
    if (this.layers.labels) {
      for (const body of this.drawnBodies) {
        const item = this.bodies.find((entry) => entry.id === body.id);
        if (item) candidates.push({ key: body.id, text: item.name, kind: "body", x: body.x, y: body.y, offset: body.radiusPx + 6 });
      }
      this.addStarLabels(candidates);
      // Constellation names only once the brighter stars can be seen.
      if (this.layers.constellations && this.limitMag > 1) this.addConstellationLabels(candidates);
    }
    this.labels.update(candidates, width, height, this.keepClear);
    if (selected) {
      this.reticle.hidden = false;
      this.reticle.style.transform = `translate3d(${Math.round(selected.x)}px, ${Math.round(selected.y)}px, 0)`;
      this.reticle.style.setProperty("--r", `${Math.round(selected.radiusPx + 7)}px`);
    } else this.reticle.hidden = true;
  }

  private addStarLabels(candidates: LabelCandidate[]): void {
    const stars = this.stars;
    const catalog = this.catalog;
    if (!stars || !catalog) return;
    const nameLimit = Math.min(this.limitMag - 0.5, 1.8 + Math.log2(80 / this.view.fovDeg) * 0.9);
    for (const slot of this.namedSlots) {
      const mag = stars.set.magnitudes[slot];
      if (mag > nameLimit) break;
      const direction: Vec3 = [stars.set.directions[slot * 3], stars.set.directions[slot * 3 + 1], stars.set.directions[slot * 3 + 2]];
      const view = apparent(applyMat3(this.frame.toHorizon, direction));
      const over = pointExcess(mag, view.altitudeDeg, this.limitMag, this.layers.ground, EXTINCTION_PER_AIRMASS);
      if (over === null || over < 0.6) continue;
      const point = toScreen(this.axes, this.scale, this.width, this.height, view.direction);
      if (!point || point.x < 0 || point.y < 0 || point.x > this.width || point.y > this.height) continue;
      const name = catalog.names.get(stars.set.catalogIndex[slot])?.proper;
      if (name) candidates.push({ key: `star-${slot}`, text: name, kind: "star", x: point.x, y: point.y, offset: pointSizePx(over) / 2 + 5 });
    }
  }

  private addConstellationLabels(candidates: LabelCandidate[]): void {
    const fov = this.view.fovDeg;
    const maxRank = fov < 45 ? 3 : fov < 110 ? 2 : 1;
    CONSTELLATIONS.forEach((figure, i) => {
      if (figure.rank > maxRank) return;
      const view = apparent(applyMat3(this.frame.toHorizon, equatorialUnit(figure.label[0], figure.label[1])));
      if (this.layers.ground && view.altitudeDeg < 2) return;
      const point = toScreen(this.axes, this.scale, this.width, this.height, view.direction);
      if (point) candidates.push({ key: `con-${i}`, text: figure.name, kind: "constellation", x: point.x, y: point.y, offset: 0, centred: true });
    });
  }

  // ---------- Selection ----------

  private selectionPoint(): { x: number; y: number; radiusPx: number; name: string } | null {
    const selection = this.selection;
    if (!selection) return null;
    if (selection.kind === "body") {
      const drawn = this.drawnBodies.find((item) => item.id === selection.id);
      const body = this.bodies.find((item) => item.id === selection.id);
      if (drawn && body) return { ...drawn, name: body.name };
      if (!body) return null;
      const point = toScreen(this.axes, this.scale, this.width, this.height, apparent(applyMat3(this.frame.toHorizon, body.direction)).direction);
      return point ? { ...point, radiusPx: 4, name: body.name } : null;
    }
    const stars = this.stars, catalog = this.catalog;
    if (!stars || !catalog) return null;
    const d: Vec3 = [stars.set.directions[selection.slot * 3], stars.set.directions[selection.slot * 3 + 1], stars.set.directions[selection.slot * 3 + 2]];
    const view = apparent(applyMat3(this.frame.toHorizon, d));
    const point = toScreen(this.axes, this.scale, this.width, this.height, view.direction);
    if (!point) return null;
    const over = pointExcess(stars.set.magnitudes[selection.slot], view.altitudeDeg, this.limitMag, false, EXTINCTION_PER_AIRMASS) ?? 0;
    return { ...point, radiusPx: pointSizePx(Math.max(0, over)) / 2, name: starDisplayName(catalog, stars.set.catalogIndex[selection.slot]) };
  }

  private pick(x: number, y: number, touch: boolean): void {
    const radius = touch ? 22 : 14;
    let best: { kind: "body"; id: SkyBodyId; distance: number } | null = null;
    for (const body of this.drawnBodies) {
      const distance = Math.hypot(body.x - x, body.y - y) - body.radiusPx;
      if (distance < radius && (!best || distance < best.distance)) best = { kind: "body", id: body.id, distance };
    }
    const stars = this.stars;
    const star = stars ? pickStar(stars.set.directions, stars.set.magnitudes, this.frame.toHorizon, this.axes, this.scale,
      fromScreen(this.axes, this.scale, this.width, this.height, x, y), radius, this.limitMag, this.layers.ground, EXTINCTION_PER_AIRMASS) : null;
    if (best && (!star || best.distance <= star.distancePx + 4)) this.selection = { kind: "body", id: best.id };
    else if (star) this.selection = { kind: "star", slot: star.slot };
    else this.selection = null;
    this.dirty = true;
  }

  private selectionSummary(): SkySelection | null {
    const selection = this.selection;
    if (!selection) return null;
    if (selection.kind === "body") {
      const body = this.bodies.find((item) => item.id === selection.id);
      if (!body) return null;
      const { altitudeDeg, azimuthDeg } = altAzOf(apparent(applyMat3(this.frame.toHorizon, body.direction)).direction);
      return {
        kind: "body", id: body.id, name: body.name, magnitude: body.magnitude, distanceKm: body.distanceKm, illuminated: body.illuminated,
        phaseAngleDeg: body.phaseAngleDeg, direction: body.direction, altitudeDeg, azimuthDeg,
      };
    }
    const stars = this.stars, catalog = this.catalog;
    if (!stars || !catalog) return null;
    const index = stars.set.catalogIndex[selection.slot];
    const direction: Vec3 = [stars.set.directions[selection.slot * 3], stars.set.directions[selection.slot * 3 + 1], stars.set.directions[selection.slot * 3 + 2]];
    const { altitudeDeg, azimuthDeg } = altAzOf(apparent(applyMat3(this.frame.toHorizon, direction)).direction);
    const names = catalog.names.get(index);
    const distancePc = starDistancePc(catalog, index);
    const name = starDisplayName(catalog, index);
    const classical = names?.proper ? bayerFlamsteed(names) : null;
    return {
      kind: "star", index, name, designation: classical && classical !== name ? classical : null,
      constellation: names?.con ? constellationName(names.con) : null, magnitude: stars.set.magnitudes[selection.slot],
      // HYG gives 100 kpc to stars with no usable parallax.
      distanceLy: distancePc > 0 && distancePc < 99_000 ? distancePc * LY_PER_PC : null,
      colorIndex: catalog.colorIndex[index], direction, altitudeDeg, azimuthDeg,
    };
  }

  private summary(): SkyEngineState {
    const sun = this.bodies[0];
    return {
      status: this.status, message: this.message, utcMs: this.utcMs, live: this.live, rate: this.live ? 1 : this.rate,
      view: { ...this.view },
      sunAltitudeDeg: sun ? Math.asin(applyMat3(this.frame.toHorizon, sun.direction)[2]) / DEG : -90,
      zenithMag: this.conditions.zenithMag, limitMag: this.limitMag, selection: this.selectionSummary(),
    };
  }

  // ---------- Input ----------

  private attachInput(canvas: HTMLCanvasElement): void {
    canvas.addEventListener("pointerdown", this.onPointerDown);
    canvas.addEventListener("pointermove", this.onPointerMove);
    canvas.addEventListener("pointerup", this.onPointerUp);
    canvas.addEventListener("pointercancel", this.onPointerCancel);
    canvas.addEventListener("wheel", this.onWheel, { passive: false });
    canvas.addEventListener("keydown", this.onKey);
  }

  private readonly onPointerDown = (event: PointerEvent) => {
    const canvas = this.renderer.domElement;
    canvas.setPointerCapture(event.pointerId);
    this.pointers.set(event.pointerId, { x: event.offsetX, y: event.offsetY });
    this.target = null;
    if (this.pointers.size === 1) this.gesture = { startX: event.offsetX, startY: event.offsetY, startTime: performance.now(), moved: 0, pinch: null };
    else if (this.gesture) this.gesture.pinch = this.pinchDistance();
  };

  private readonly onPointerMove = (event: PointerEvent) => {
    const previous = this.pointers.get(event.pointerId);
    if (!previous || !this.gesture) return;
    const dx = event.offsetX - previous.x, dy = event.offsetY - previous.y;
    this.pointers.set(event.pointerId, { x: event.offsetX, y: event.offsetY });
    this.gesture.moved += Math.hypot(dx, dy);
    if (this.pointers.size >= 2) {
      const distance = this.pinchDistance();
      if (this.gesture.pinch && distance > 0) this.view.fovDeg = clamp(this.view.fovDeg * (this.gesture.pinch / distance), ...FOV_LIMITS);
      this.gesture.pinch = distance;
      this.pan(dx / 2, dy / 2);
    } else this.pan(dx, dy);
  };

  private readonly onPointerUp = (event: PointerEvent) => {
    const gesture = this.gesture;
    this.pointers.delete(event.pointerId);
    if (gesture && this.pointers.size === 0) {
      if (gesture.moved < 6 && gesture.pinch === null && performance.now() - gesture.startTime < 600) this.pick(event.offsetX, event.offsetY, event.pointerType === "touch");
      this.gesture = null;
    } else if (gesture) gesture.pinch = null;
  };

  private readonly onPointerCancel = (event: PointerEvent) => {
    this.pointers.delete(event.pointerId);
    if (this.pointers.size === 0) this.gesture = null;
  };

  private readonly onWheel = (event: WheelEvent) => {
    event.preventDefault();
    this.target = null;
    const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
    this.view.fovDeg = clamp(this.view.fovDeg * Math.exp(delta * 0.0012), ...FOV_LIMITS);
  };

  private readonly onKey = (event: KeyboardEvent) => {
    const step = this.view.fovDeg * 0.08 * this.scale * DEG;
    const actions: Record<string, () => void> = {
      ArrowLeft: () => this.pan(step, 0), ArrowRight: () => this.pan(-step, 0),
      ArrowUp: () => this.pan(0, step), ArrowDown: () => this.pan(0, -step),
      "+": () => this.zoom(1 / 1.25), "=": () => this.zoom(1 / 1.25), "-": () => this.zoom(1.25), _: () => this.zoom(1.25),
    };
    const action = actions[event.key];
    if (!action) return;
    event.preventDefault();
    if (event.key.startsWith("Arrow")) this.target = null;
    action();
  };

  private pinchDistance(): number {
    const [a, b] = [...this.pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  /** Drag the sky: the view turns the other way, by the angle dragged at the centre of the view. */
  private pan(dx: number, dy: number): void {
    const radians = 1 / this.scale;
    const lowest = this.layers.ground ? -20 : -90;
    this.view.altitudeDeg = clamp(this.view.altitudeDeg + (dy * radians) / DEG, lowest, 90);
    this.view.azimuthDeg = wrap360(this.view.azimuthDeg - (dx * radians) / DEG / Math.max(0.2, Math.cos(this.view.altitudeDeg * DEG)));
  }

  private resize(): void {
    const width = Math.max(1, this.container.clientWidth), height = Math.max(1, this.container.clientHeight);
    this.width = width;
    this.height = height;
    const mobile = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
    this.renderer.setPixelRatio(boundedRenderPixelRatio(this.quality, devicePixelRatio, mobile, width, height));
    this.renderer.setSize(width, height, false);
    this.dirty = true;
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    this.resizeObserver.disconnect();
    const canvas = this.renderer.domElement;
    canvas.removeEventListener("pointerdown", this.onPointerDown);
    canvas.removeEventListener("pointermove", this.onPointerMove);
    canvas.removeEventListener("pointerup", this.onPointerUp);
    canvas.removeEventListener("pointercancel", this.onPointerCancel);
    canvas.removeEventListener("wheel", this.onWheel);
    canvas.removeEventListener("keydown", this.onKey);
    this.stars?.dispose();
    this.backdrop.dispose();
    this.bodiesLayer.dispose();
    this.constellationLines.dispose();
    this.eclipticLine.dispose();
    this.gridLines.dispose();
    this.labels.dispose();
    this.labelLayer.remove();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    canvas.remove();
  }
}

/** Star slots with a proper name, brightest first. */
function namedSlots(set: SkyStarSet, catalog: StarCatalog): number[] {
  const out: number[] = [];
  for (let slot = 0; slot < set.count; slot++) if (catalog.names.get(set.catalogIndex[slot])?.proper) out.push(slot);
  return out;
}

/** The constellation name for an IAU abbreviation (Serpens counted once). */
export function constellationName(abbreviation: string): string | null {
  const figure = CONSTELLATIONS.find((item) => item.id === abbreviation);
  if (!figure) return null;
  return figure.id === "Ser" ? "Serpens" : figure.name;
}

