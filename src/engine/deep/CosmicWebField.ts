import { Group, MathUtils, Vector3, type Object3D, type PerspectiveCamera } from "three";
import { loadWebGalaxies, loadWebModel, WEB_FILES, type WebGalaxies, type WebModel } from "../../data/deep/cosmicWeb";
import type { Quality } from "../../types/celestial";
import { tableAt } from "./cosmology";
import { cubeInCone, planDraw, shareGlow, webTiles, type WebPhotometry } from "./cosmicWebPlan";
import { DEEP_SKY_GAIN } from "./deepPhotometry";
import {
  DISPLACEMENT_MARGIN_MPC, MIN_FLUX, modelLayers, STRETCH_MAX_MPC, stretchKnots, surveyLayer, type StoredCube, type WebPointLayer,
} from "./webLayers";

/** The cosmic web fades in between these camera distances from the Sun (pc). */
export const WEB_FROM_PC = 10e6;
export const WEB_FULL_PC = 40e6;
/** The survey files load once the camera is this far from the Sun (pc). */
const LOAD_NEARBY_PC = 5e6;
const LOAD_FAR_PC = 60e6;
/**
 * Most points drawn per frame, measured and inferred, by quality: on an integrated GPU each
 * submitted point costs about 10 ns, so the default keeps the web to a few milliseconds a frame.
 * Within a budget, every galaxy bright enough to be seen one by one is drawn first.
 */
const SURVEY_BUDGET: Record<Quality, number> = { low: 100_000, medium: 250_000, high: 1_000_000, auto: 250_000 };
const MODEL_BUDGET: Record<Quality, number> = { low: 80_000, medium: 200_000, high: 800_000, auto: 200_000 };
const MOBILE_SURVEY_BUDGET = 80_000;
const MOBILE_MODEL_BUDGET = 60_000;
/**
 * Glow points per screen pixel, per layer (measured, inferred), by quality: they carry the light
 * of the galaxies too faint to draw one by one, shared so that each carries about the same. They
 * are small sharp points (5 px wide), so two to two and a half times the earlier 11 px soft ones
 * still fill about half the pixels, and split the light finely enough to show the web's grain.
 */
const GLOW_PER_PIXEL: Record<Quality, number> = { low: 0.05, medium: 0.1, high: 0.2, auto: 0.1 };
const MOBILE_GLOW_PER_PIXEL = 0.05;
/** At most this share of a budget goes to glow points. */
const GLOW_SHARE = 0.5;
/**
 * The plan is redone this often (ms), or sooner (but not more often than PLAN_TURNING_MS) after
 * the view turns: the cubes are chosen for a cone 15° wider than the view.
 */
const PLAN_EVERY_MS = 150;
const PLAN_TURNING_MS = 60;
const REPLAN_TURN_COS = Math.cos(MathUtils.degToRad(6));

export interface CosmicWebStatus {
  /** Survey galaxies loaded. */
  measured: number;
  /** Model galaxies drawn this moment (0 when hidden or not loaded). */
  inferredDrawn: number;
  inferredShown: boolean;
  loading: boolean;
  failed: boolean;
  /** 0 near the Sun, 1 once the camera is out among the large-scale structure. */
  fade: number;
}

/**
 * The cosmic web beyond the catalogued galaxies: the galaxies of three redshift surveys where
 * they were measured, and a ΛCDM model (clearly an inference) where nothing was. Loaded once
 * the camera leaves the Local Group; positions are heliocentric, kept relative to the floating
 * origin in the shaders. A few times a second the field plans, per survey cell and model tile in
 * view, how many of its galaxies (brightest first) to draw.
 */
export class CosmicWebField {
  readonly group = new Group();
  private readonly surveys: WebPointLayer[] = [];
  private measuredCount = 0;
  /** The model's far tiles and the tiles around the camera (see modelLayers). */
  private model: { far: WebPointLayer; near: WebPointLayer } | null = null;
  private readonly origin = new Vector3();
  private readonly requested = new Set<string>();
  private pending = 0;
  private failed = false;
  private disposed = false;
  private inferredShown = true;
  private visibility = 1;
  private fadeValue = 0;
  private lastPlan = -Infinity;
  private readonly lastForward = new Vector3();
  private readonly eye = new Vector3();
  private readonly forward = new Vector3();

  /**
   * `prepare` compiles a new layer's shaders without holding up frames (they are slow to link on
   * some systems); the layer is drawn once it resolves.
   */
  constructor(private quality: Quality, private readonly mobile: boolean, private readonly prepare: (object: Object3D) => Promise<void> = async () => undefined) {
    this.group.name = "cosmic-web";
    this.group.visible = false;
  }

  get fade(): number {
    return this.fadeValue;
  }

  get status(): CosmicWebStatus {
    return {
      measured: this.measuredCount,
      inferredDrawn: this.model && this.inferredShown ? this.model.far.drawn + this.model.near.drawn : 0,
      inferredShown: this.inferredShown,
      loading: this.pending > 0,
      failed: this.failed,
      fade: this.fadeValue,
    };
  }

  setQuality(quality: Quality): void {
    this.quality = quality;
    this.lastPlan = -Infinity;
  }

  setVisibility(visibility: number): void {
    this.visibility = Math.max(0, visibility);
  }

  setInferredShown(shown: boolean): void {
    this.inferredShown = shown;
    if (this.model) this.model.far.points.visible = this.model.near.points.visible = shown;
    this.lastPlan = -Infinity;
  }

  rebase(origin: Vector3): void {
    this.origin.copy(origin);
    for (const survey of this.surveys) (survey.uniforms.originPc.value as Vector3).copy(origin);
  }

  private budgets(): { survey: number; model: number; glow: number } {
    if (this.mobile) return { survey: MOBILE_SURVEY_BUDGET, model: MOBILE_MODEL_BUDGET, glow: MOBILE_GLOW_PER_PIXEL };
    return { survey: SURVEY_BUDGET[this.quality], model: MODEL_BUDGET[this.quality], glow: GLOW_PER_PIXEL[this.quality] };
  }

  private request(key: string, load: () => Promise<void>): void {
    if (this.requested.has(key) || this.failed) return;
    this.requested.add(key);
    this.pending++;
    load().catch((error: unknown) => {
      this.failed = true;
      console.warn("Cosmic web unavailable:", error);
    }).finally(() => { this.pending--; });
  }

  private load(fromSunPc: number): void {
    if (fromSunPc > LOAD_NEARBY_PC) this.request("nearby", () => loadWebGalaxies(WEB_FILES.nearby).then((galaxies) => this.addSurvey(galaxies)));
    if (fromSunPc > LOAD_FAR_PC) {
      this.request("boss", () => loadWebGalaxies(WEB_FILES.boss).then((galaxies) => this.addSurvey(galaxies)));
      this.request("model", () => loadWebModel().then((model) => this.addModel(model)));
    }
  }

  /** Add a layer once its shaders are ready (or drop it if the field was disposed meanwhile). */
  private async adopt(layer: WebPointLayer): Promise<boolean> {
    await this.prepare(layer.points);
    if (this.disposed) {
      layer.dispose();
      return false;
    }
    this.group.add(layer.points);
    this.lastPlan = -Infinity;
    return true;
  }

  private async addSurvey(galaxies: WebGalaxies): Promise<void> {
    if (this.disposed) return;
    const layer = surveyLayer(galaxies, Math.max(...Object.values(SURVEY_BUDGET), MOBILE_SURVEY_BUDGET));
    (layer.uniforms.originPc.value as Vector3).copy(this.origin);
    if (!(await this.adopt(layer))) return;
    this.surveys.push(layer);
    this.measuredCount += galaxies.count;
  }

  private async addModel(model: WebModel): Promise<void> {
    if (this.disposed || this.model) return;
    const tiles = webTiles(model.boxMpc, model.fillStartMpc, model.fillEndMpc, DISPLACEMENT_MARGIN_MPC);
    const layers = modelLayers(model, tiles, Math.max(...Object.values(MODEL_BUDGET), MOBILE_MODEL_BUDGET));
    layers.far.points.visible = layers.near.points.visible = this.inferredShown;
    const ready = await Promise.all([this.adopt(layers.far), this.adopt(layers.near)]);
    if (!ready.every(Boolean)) return;
    this.model = layers;
  }

  /**
   * Per frame: fade with distance from the Sun, photometry uniforms, loading, and (a few times a
   * second, or when the view turns) which galaxies each cube in view draws.
   */
  update(camera: PerspectiveCamera, sunLocal: Vector3, magnitudeLimit: number, exposureMag: number, pixelRatio: number, screenPx: number,
    now: number): void {
    const fromSun = camera.position.distanceTo(sunLocal);
    this.load(fromSun);
    this.fadeValue = MathUtils.smoothstep(fromSun, WEB_FROM_PC, WEB_FULL_PC);
    const fade = this.fadeValue * this.visibility;
    this.group.visible = fade > 1e-3;
    if (!this.group.visible) return;
    const model = this.model && this.inferredShown ? [this.model.far, this.model.near] : [];
    for (const layer of [...this.surveys, ...model]) {
      const uniforms = layer.uniforms;
      uniforms.magnitudeLimit.value = magnitudeLimit;
      uniforms.exposureMag.value = exposureMag;
      uniforms.pixelRatio.value = pixelRatio;
      uniforms.fade.value = fade;
    }
    for (const layer of model) (layer.uniforms.sunPc.value as Vector3).copy(sunLocal);
    camera.getWorldDirection(this.forward);
    const elapsed = now - this.lastPlan, turned = this.forward.dot(this.lastForward) < REPLAN_TURN_COS;
    if (elapsed < PLAN_EVERY_MS && !(turned && elapsed >= PLAN_TURNING_MS)) return;
    this.lastPlan = now;
    this.lastForward.copy(this.forward);
    const eye = this.eye.copy(camera.position).sub(sunLocal).divideScalar(1e6);
    // A generous cone around the view: cubes outside it cost nothing.
    const cone = Math.atan(Math.tan(MathUtils.degToRad(camera.fov / 2)) * Math.hypot(1, camera.aspect)) + MathUtils.degToRad(15);
    // Planned half a magnitude deep, so a brightening exposure does not outrun the plan.
    const knots = stretchKnots();
    const photometry: WebPhotometry = {
      magnitudeLimit, exposureMag: exposureMag + 0.5, gain: DEEP_SKY_GAIN * 5 * Math.max(fade, 1e-6),
      stretch: (distanceMpc) => tableAt(knots, STRETCH_MAX_MPC, distanceMpc),
    };
    const budgets = this.budgets();
    const view = { eye, cone, screenPx, glowPerPixel: budgets.glow, photometry };
    // All measured galaxies share one limit; the model has its own budget.
    this.plan(this.surveys, budgets.survey, view);
    this.plan(model, budgets.model, view);
  }

  private plan(layers: readonly WebPointLayer[], budget: number,
    view: { eye: Vector3; cone: number; screenPx: number; glowPerPixel: number; photometry: WebPhotometry }): void {
    if (layers.length === 0) return;
    const owners: WebPointLayer[] = [], cubes: StoredCube[] = [];
    for (const layer of layers)
      for (const cube of layer.candidates(view.eye)) {
        if (!cubeInCone(cube, view.eye, this.forward, view.cone)) continue;
        owners.push(layer);
        cubes.push(cube);
      }
    // The galaxies bright enough to see one by one, then glow points for the rest of the light.
    const glowPoints = Math.min(Math.round(view.glowPerPixel * view.screenPx), Math.floor(budget * GLOW_SHARE));
    const { eye } = view;
    const plan = planDraw(cubes, eye.x, eye.y, eye.z, budget - glowPoints, MIN_FLUX, view.photometry);
    const weights = cubes.map((cube, t) => {
      const distance = Math.max(Math.hypot(cube.x - eye.x, cube.y - eye.y, cube.z - eye.z), cube.half);
      const dimmed = distance * (view.photometry.stretch?.(Math.hypot(cube.x, cube.y, cube.z)) ?? 1);
      return owners[t].unresolvedLight(cube, plan.resolved[t]) / (dimmed * dimmed);
    });
    const glow = shareGlow(weights, cubes.map((cube, t) => cube.magnitudes.length - plan.resolved[t]), glowPoints);
    for (const layer of layers) layer.begin();
    for (let t = 0; t < cubes.length; t++) owners[t].add(cubes[t], plan.resolved[t] + glow[t], plan.resolved[t]);
    for (const layer of layers) layer.finish(plan.flux);
  }

  dispose(): void {
    this.disposed = true;
    for (const survey of this.surveys) survey.dispose();
    this.surveys.length = 0;
    this.model?.far.dispose();
    this.model?.near.dispose();
    this.model = null;
    this.group.clear();
  }
}
