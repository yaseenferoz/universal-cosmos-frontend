import {
  MathUtils,
  Frustum,
  Matrix4,
  PerspectiveCamera,
  Sphere,
  Vector3,
  type WebGLRenderer,
} from "three";
import type { CelestialObject, ObjectId } from "../../types/celestial";
import { initialSolarTelemetry, type SolarTelemetry } from "../../types/solar";
import { isAnySpacecraft } from "../../data/spacecraft";
import type { Cartesian, ViewMode } from "../coordinates/CoordinateSystem";
import { KM_PER_EXPLORATION_UNIT } from "../coordinates/CoordinateSystem";
import type { FloatingOrigin } from "../coordinates/FloatingOrigin";
import type { CelestialBody } from "../objects/CelestialBody";
import { createEclipseShadowFrame, eclipseShadowAt } from "../eclipse/eclipseShadow";
import { SolarExposure } from "./SolarExposure";
import { solarDiameterPixels } from "./SunRenderer";
import { eclipseState,
  ASTRONOMICAL_UNIT_KM,
  NOMINAL_SOLAR_RADIUS_KM,
  angularDiameterRad,
  relativeSolarIrradiance,
  solarIrradianceWm2,
  solarVisibility,
} from "./solarMath";

interface SolarFrame {
  positionsKm: Map<ObjectId, Cartesian>;
  renderPositions: Map<ObjectId, Vector3>;
  origin: FloatingOrigin;
  camera: PerspectiveCamera;
  viewMode: ViewMode;
  referenceId: ObjectId;
  delta: number;
  viewportHeight: number;
  observerSurface?: { bodyId: ObjectId; radiusKm: number };
  localBodyId?: ObjectId;
  /** Inspected body whose own sunlight (eclipse state) is reported in telemetry. */
  targetId?: ObjectId;
  /** The clock, UTC milliseconds: selects published eclipse elements for Earth's shading. */
  utcMs?: number;
}

/** Generated bodies smaller than this neither cast nor receive modeled eclipse shadows. */
export const ECLIPSE_CASTER_MIN_RADIUS_KM = 150;

/** Keeps scientific photometry and camera-relative rendering outside the UI/animation host. */
export class SolarScene {
  readonly exposure = new SolarExposure();
  coronaEnabled = true;
  glareStrength = 0.35;
  lunarIlluminationFraction = 1;
  telemetry: SolarTelemetry = { ...initialSolarTelemetry };
  private readonly sunRadiusKm: number;
  private readonly viewFrustum = new Frustum();
  private readonly viewProjection = new Matrix4();
  private readonly solarBounds = new Sphere();
  /** Optically relevant bodies: curated or ≥ ECLIPSE_CASTER_MIN_RADIUS_KM. */
  private readonly alwaysRelevant: CelestialObject[] = [];
  /** Remaining (minor) bodies; relevant only while drawn. */
  private readonly minorBodies: CelestialBody[] = [];
  private readonly curatedBodies: CelestialBody[] = [];
  /** Bodies that can shade another: the always-relevant ones except spacecraft. */
  private readonly casters: CelestialObject[];
  private readonly casterOffset = new Vector3();
  private readonly eclipseFrame = createEclipseShadowFrame();
  constructor(
    objects: readonly CelestialObject[],
    private readonly bodies: Map<ObjectId, CelestialBody>,
    private readonly renderer: WebGLRenderer,
  ) {
    this.sunRadiusKm =
      objects.find((body) => body.id === "sun")?.radiusKm ??
      NOMINAL_SOLAR_RADIUS_KM;
    for (const object of objects) {
      if (object.id === "sun") continue;
      const body = bodies.get(object.id);
      if (!body || body.curated || object.radiusKm >= ECLIPSE_CASTER_MIN_RADIUS_KM) this.alwaysRelevant.push(object);
      else this.minorBodies.push(body);
      if (body?.curated) this.curatedBodies.push(body);
    }
    // Spacecraft are metres across: their shadows end long before reaching another drawn body.
    this.casters = this.alwaysRelevant.filter((object) => !isAnySpacecraft(object.id));
  }

  /** Lit bodies that are drawn this frame: available curated bodies plus visible minor bodies. */
  private *receivers(): Generator<CelestialBody> {
    // Curated bodies are culled only while unavailable (a spacecraft outside its trajectory).
    for (const body of this.curatedBodies) if (!body.culled) yield body;
    for (const body of this.bodies.values()) if (!body.curated && !body.culled && body.data.id !== "sun") yield body;
  }

  update(frame: SolarFrame): void {
    const {
      positionsKm,
      renderPositions,
      origin,
      camera,
      viewMode,
      referenceId,
    } = frame;
    const physical = viewMode === "exploration";
    const sunKm = new Vector3().copy(
      positionsKm.get("sun") ?? { x: 0, y: 0, z: 0 },
    );
    const sunRender = renderPositions.get("sun") ?? new Vector3();
    const sunLocal = origin.toLocal(sunRender);
    const cameraGlobal = origin.toGlobal(camera.position);
    const cameraKm = cameraGlobal
      .clone()
      .multiplyScalar(KM_PER_EXPLORATION_UNIT);
    const distanceKm = Math.max(
      this.sunRadiusKm * 1.00001,
      cameraKm.distanceTo(sunKm),
    );
    const distanceAu = distanceKm / ASTRONOMICAL_UNIT_KM;
    const diameter = angularDiameterRad(this.sunRadiusKm, distanceKm);
    // A measured valley can lie below the mean-radius sphere. Use its sampled local
    // radial ground for the analytic horizon; actual hills still occlude the rendered Sun.
    // Bodies that can matter optically: curated, ≥150 km, or currently drawn. Hundreds
    // of hidden irregular moons cannot visibly occult the Sun from the camera.
    const relevant = this.alwaysRelevant.slice();
    for (const body of this.minorBodies) if (!body.culled) relevant.push(body.data);
    const occluders = relevant
      .map((object) => ({
        positionKm: positionsKm.get(object.id)!,
        radiusKm: frame.observerSurface?.bodyId === object.id ? frame.observerSurface.radiusKm : object.radiusKm,
      }));
    const visibleFraction = physical
      ? solarVisibility(cameraKm, sunKm, occluders, this.sunRadiusKm)
      : 1;
    // Sunlight at the inspected body's center, e.g. Mimas inside Saturn's shadow.
    const targetKm = frame.targetId ? positionsKm.get(frame.targetId) : undefined;
    const eclipse = physical && frame.targetId && targetKm
      ? eclipseState(targetKm, sunKm, relevant
        .filter((object) => object.id !== frame.targetId)
        .map((object) => ({ id: object.id, positionKm: positionsKm.get(object.id)!, radiusKm: object.radiusKm })),
      this.sunRadiusKm)
      : { sunlitFraction: 1, casterId: null };
    // The observer's own lunar horizon affects the image, never the light on the
    // whole terrain pass. Only external bodies attenuate that scene's source.
    const localBodyId = frame.localBodyId ?? "moon";
    const lunarReceiver = frame.observerSurface ? cameraKm : (positionsKm.get(localBodyId) ?? cameraKm);
    this.lunarIlluminationFraction = physical ? solarVisibility(
      lunarReceiver,
      sunKm,
      relevant.filter((object) => object.id !== localBodyId)
        .map((object) => ({ positionKm: positionsKm.get(object.id)!, radiusKm: object.radiusKm })),
      this.sunRadiusKm,
    ) : 1;

    // Eclipse casters: curated bodies plus generated ones ≥150 km. Hundreds of small
    // irregular moons cast sub-pixel shadows; scanning them for every receiver is O(n²).
    const casters = physical ? this.casters : [];
    const offset = this.casterOffset;
    // While an eclipse's elements cover the clock, they draw the Moon's shadow on Earth instead.
    const earthEclipse = physical && frame.utcMs !== undefined ? eclipseShadowAt(frame.utcMs, this.eclipseFrame) : null;
    // Bounds include the receiver's full radius so a localized eclipse is not rejected at its center.
    for (const body of this.receivers()) {
      const receivesEclipses = body.curated || body.data.radiusKm >= ECLIPSE_CASTER_MIN_RADIUS_KM;
      const position = positionsKm.get(body.data.id)!;
      const toSun = new Vector3(sunKm.x - position.x, sunKm.y - position.y, sunKm.z - position.z);
      const sunDistance = Math.max(this.sunRadiusKm, toSun.length());
      const sunReach = Math.asin(Math.min(1, this.sunRadiusKm / sunDistance));
      // The four casters that subtend the most (radius / distance), in caster order on ties.
      const shading: { object: CelestialObject; size: number }[] = [];
      if (physical && receivesEclipses)
        for (const candidate of casters) {
          if (candidate.id === body.data.id) continue;
          if (earthEclipse && body.data.id === "earth" && candidate.id === "moon") continue;
          const at = positionsKm.get(candidate.id)!;
          offset.set(at.x - position.x, at.y - position.y, at.z - position.z);
          const distance = offset.length();
          if (distance <= body.data.radiusKm || distance >= sunDistance) continue;
          const reach = Math.asin(Math.min(1, (candidate.radiusKm + body.data.radiusKm) / distance));
          if (offset.angleTo(toSun) <= reach + sunReach) shading.push({ object: candidate, size: candidate.radiusKm / distance });
        }
      const candidates = shading.sort((a, b) => b.size - a.size).slice(0, 4).map((entry) => entry.object);
      if (body.data.id === "earth") body.solarLighting.setEclipseShadow(earthEclipse);
      body.solarLighting.update({
        sunPosition: sunLocal,
        sunRadius:
          this.bodies.get("sun")?.renderRadius ??
          this.sunRadiusKm / KM_PER_EXPLORATION_UNIT,
        irradiance: physical
          ? relativeSolarIrradiance(sunDistance / ASTRONOMICAL_UNIT_KM)
          : 1,
        occluders: candidates.map((object) => ({
          position: origin.toLocal(renderPositions.get(object.id)!),
          radius: this.bodies.get(object.id)!.renderRadius,
        })),
      });
    }

    const halfFov = MathUtils.degToRad(camera.getEffectiveFOV() / 2);
    const drawingBufferHeight = frame.viewportHeight * this.renderer.getPixelRatio();
    camera.updateMatrixWorld(true);
    this.viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.viewFrustum.setFromProjectionMatrix(this.viewProjection);
    this.solarBounds.center.copy(sunLocal);
    this.solarBounds.radius = this.bodies.get("sun")?.renderRadius ?? this.sunRadiusKm / KM_PER_EXPLORATION_UNIT;
    // Meter only a disk intersecting the actual viewport, including portrait view offsets.
    // A diagonal cone incorrectly includes sources above/below a landscape frame.
    const sunInView = this.viewFrustum.intersectsSphere(this.solarBounds);
    const referencePosition = positionsKm.get(referenceId);
    const referenceAu =
      referenceId !== "sun" && referencePosition
        ? new Vector3().copy(referencePosition).distanceTo(sunKm) /
          ASTRONOMICAL_UNIT_KM
        : distanceAu;
    const exposure = this.exposure.update(
      {
        overview: !physical,
        surfaceIrradiance:
          referenceId === "sun"
            ? Math.min(1, relativeSolarIrradiance(referenceAu))
            : relativeSolarIrradiance(referenceAu),
        sunInView,
        solarVisibleFraction: visibleFraction,
        solarDiskSolidAngle: 2 * Math.PI * (1 - Math.cos(diameter / 2)),
        viewSolidAngle:
          4 *
          Math.asin(
            Math.sin(halfFov) *
              Math.sin(Math.atan(Math.tan(halfFov) * camera.aspect)),
          ),
        solarTarget: referenceId === "sun",
        solarDiameterPixels: solarDiameterPixels(
          this.sunRadiusKm, distanceKm, drawingBufferHeight, halfFov * 2,
        ),
      },
      frame.delta,
    );
    this.renderer.toneMappingExposure = exposure;

    const sun = this.bodies.get("sun");
    if (sun?.sunRenderer) {
      const masks = physical
        ? occluders
            .flatMap((occluder) => {
              const offset = new Vector3()
                .copy(occluder.positionKm)
                .sub(cameraKm);
              const distance = offset.length();
              if (distance <= 0 || distance >= distanceKm - this.sunRadiusKm)
                return [];
              const angularRadiusRad = Math.asin(
                Math.min(1, occluder.radiusKm / distance),
              );
              if (
                offset.angleTo(sunKm.clone().sub(cameraKm)) >
                angularRadiusRad + diameter * 2
              )
                return [];
              return [{ direction: offset.normalize(), angularRadiusRad }];
            })
            .sort((a, b) => b.angularRadiusRad - a.angularRadiusRad)
            .slice(0, 4)
        : [];
      sun.sunRenderer.setCoronaEnabled(this.coronaEnabled && physical);
      sun.sunRenderer.setGlareStrength(physical ? this.glareStrength : 0);
      sun.sunRenderer.update({
        camera,
        renderRadius: sun.renderRadius,
        exposure,
        viewportHeight: drawingBufferHeight,
        visibleSolarFraction: visibleFraction,
        occluders: masks,
      });
    }
    this.telemetry = {
      distanceAu,
      angularDiameterDeg: MathUtils.radToDeg(diameter),
      irradianceWm2: solarIrradianceWm2(distanceAu),
      visibleFraction,
      targetSunlitFraction: eclipse.sunlitFraction,
      targetShadowCasterId: eclipse.casterId,
      effectiveExposureEv: this.exposure.valueEv,
      physicalScale: physical,
    };
  }
}
