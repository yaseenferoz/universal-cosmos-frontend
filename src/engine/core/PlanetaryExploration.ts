import {
  AmbientLight,
  DirectionalLight,
  MathUtils,
  Scene,
  Vector3,
  type WebGLRenderer,
} from "three";
import type { CelestialObject, ObjectId, Quality } from "../../types/celestial";
import type { TerrainDataProvider, TerrainManifest } from "../../types/terrain";
import { ReconstructedTerrainProvider } from "../../services/terrain/ReconstructedTerrainProvider";
import { environmentFor } from "../../data/planetaryEnvironments";
import { cartesianToGeodetic } from "../terrain/coordinates";
import { PlanetarySky, localStarVisibility } from "../effects/PlanetarySky";
import { SurfaceAtmosphere } from "../effects/SurfaceAtmosphere";
import { ScatteringSky } from "../effects/ScatteringSky";
import { giantAtmosphereFor, GiantPlanetAtmosphere } from "../effects/GiantPlanetAtmosphere";
import { scientificTextures, type TextureLease } from "../loaders/ScientificTextureLoader";
import { imageryFor } from "../../data/imagery";
import { initialLunarTelemetry, type LunarTelemetry } from "../../types/lunar";
import { MeasuredTerrainProvider } from "../../services/terrain/MeasuredTerrainProvider";
import { showsIllustrativeRocks, walkResolutionM } from "../../services/terrain/measuredSites";
import {
  LunarNavigationController,
  type LunarPose,
} from "../navigation/LunarNavigationController";
import { PlanetTerrainRenderer } from "../terrain/PlanetTerrainRenderer";
import { SurfacePanoramaView } from "../terrain/SurfacePanoramaView";
import { SurfaceScatter } from "../terrain/SurfaceScatter";
import { relativeSolarIrradiance } from "../coordinates/LunarFrame";
import { qualityConfig } from "./quality";
import { localAtmosphereModel } from "../../data/localAtmosphereModels";
import { localIllumination } from "../effects/localIllumination";
import { hexToLinear, surfaceProfileFor } from "../../data/surfaceProfiles";
import { sampleSiteGroundColor } from "../terrain/siteColor";
import { registeredLanding } from "../../data/landingRegistry";
import { descentBodyFor } from "../navigation/descent/bodyParameters";

interface LunarOptions {
  body?: CelestialObject;
  landingDirection?: Vector3;
  /** A prepared measured site on this body; without one, non-Moon bodies are reconstructed. */
  manifest?: TerrainManifest;
  /** Show registered surface photographs where the site has them. */
  photoEnabled?: boolean;
  quality: Quality;
  mobile: boolean;
  eyeHeightM: number;
  /** Colour of the illuminating star's light (linear RGB, luminance 1); white sunlight by default. */
  starlightColor?: readonly [number, number, number];
  onTelemetry: (telemetry: LunarTelemetry) => void;
}

/** One local scene shares the main renderer and loop, but all distances here are meters. */
export class PlanetaryExploration {
  readonly bodyId: ObjectId;
  readonly atmospheric: boolean;
  readonly scene = new Scene();
  readonly navigation: LunarNavigationController;
  private readonly provider: TerrainDataProvider;
  private readonly sky: PlanetarySky | ScatteringSky | GiantPlanetAtmosphere | null;
  private bandLease: TextureLease | null = null;
  private readonly surfaceAtmosphere: SurfaceAtmosphere | undefined;
  private readonly skyScene = new Scene();
  private readonly ambient = new AmbientLight("#ffffff", 0.008);
  private terrain: PlanetTerrainRenderer | null = null;
  private scatter: SurfaceScatter | null = null;
  private panorama: SurfacePanoramaView | null = null;
  private photoEnabled: boolean;
  private photoUnavailable = false;
  private solarCosine = 0;
  private readonly sunlight = new DirectionalLight("#ffffff", 3.1);
  private solarVisibility = 1;
  private baseSolarIntensity = 3.1;
  private readonly abort = new AbortController();
  private readonly sunDirection = new Vector3();
  private startPose: LunarPose | null = null;
  private loading = true;
  private entered = false;
  private disposed = false;
  private failure: string | null = null;
  private quality: Quality;
  private aspect = 1;
  private viewportHeight = 1;
  private starVisibility = 1;
  private skyAdaptation = 1;

  constructor(
    element: HTMLElement,
    private readonly options: LunarOptions,
  ) {
    this.quality = options.quality;
    this.photoEnabled = options.photoEnabled ?? true;
    this.bodyId = options.body?.id ?? "moon";
    if (options.manifest && options.manifest.bodyId !== this.bodyId) throw new Error(`Site ${options.manifest.id} is not on ${this.bodyId}`);
    const environment = environmentFor(this.bodyId);
    this.atmospheric = environment?.mode === "atmosphere";
    const site = cartesianToGeodetic(options.landingDirection ?? new Vector3(1, 0, 0), 1);
    this.provider = this.bodyId !== "moon" && options.body && !options.manifest
      ? new ReconstructedTerrainProvider(options.body, { ...site, radiusM: 1000 })
      : new MeasuredTerrainProvider({
      manifest: options.manifest,
      maxCacheBytes: options.mobile ? 12 * 1048576 : 24 * 1048576,
      maxConcurrentRequests: options.mobile ? 2 : 4,
    });
    const optics = localAtmosphereModel(this.bodyId);
    // Earth uses physically based scattering and NASA cloud coverage; others keep the
    // illustrative haze model until their optical properties are qualified.
    const giant = this.atmospheric ? giantAtmosphereFor(this.bodyId) : undefined;
    this.sky = this.bodyId === "earth"
      ? new ScatteringSky(imageryFor("earth").clouds?.variants[options.mobile ? "low" : "medium"] ?? null, options.quality, options.mobile, this.provider.manifest.radiusM)
      : giant ? new GiantPlanetAtmosphere(giant, this.provider.manifest.radiusM / 1000)
      : environment ? new PlanetarySky(environment, optics.asymmetry) : null;
    if (this.sky instanceof GiantPlanetAtmosphere) void this.loadBandMap(this.sky);
    this.surfaceAtmosphere = environment && optics.extinctionPerM > 0
      ? new SurfaceAtmosphere(environment.horizonColor, optics.extinctionPerM, environment.hazeHeightM) : undefined;
    if (this.sky) this.skyScene.add(this.sky.mesh);
    this.navigation = new LunarNavigationController(
      element,
      (lat, lon) => this.provider.sampleHeight(lat, lon),
      {
        radiusM: this.provider.manifest.radiusM,
        reconstruction: this.provider.manifest.reconstruction,
        maxWalkResolutionM: walkResolutionM(this.provider.manifest),
        hoverHeightM: this.atmospheric ? 25000 : undefined,
        eyeHeightM: options.eyeHeightM,
        surfaceHeightAt: (lat, lon) =>
          this.terrain?.sampleSurfaceHeight(lat, lon) ?? null,
        // Each world's own entry, descent and landing (the Moon's when no body is given).
        descent: options.body
          ? {
            body: descentBodyFor(options.body, this.provider.manifest.radiusM),
            atmosphere: registeredLanding(this.bodyId)?.descentAtmosphere ?? null,
            surface: !this.atmospheric,
          }
          : undefined,
      },
    );
    this.scene.add(
      this.sunlight,
      this.sunlight.target,
      this.ambient,
    );
    if (options.starlightColor) this.sunlight.color.setRGB(...options.starlightColor);
    this.sunlight.shadow.bias = -0.000002;
    this.sunlight.shadow.normalBias = 0.02;
    this.setQuality(options.quality);
    this.report();
  }

  async prepare(
    pose: LunarPose,
    aspect: number,
    viewportHeight: number,
  ): Promise<void> {
    this.startPose = {
      positionM: pose.positionM.clone(),
      forward: pose.forward.clone(),
      up: pose.up.clone(),
    };
    this.aspect = aspect;
    this.viewportHeight = viewportHeight;
    this.navigation.setAspect(aspect);
    this.navigation.camera.up.copy(pose.up);
    this.navigation.camera.lookAt(pose.forward);
    try {
      await this.provider.initialize(this.abort.signal);
      await this.provider.ensureRegion(
        this.provider.manifest.landingRegion,
        this.abort.signal,
      );
      if (this.disposed) return;
      if (!this.atmospheric) this.terrain = new PlanetTerrainRenderer(
        this.provider,
        this.quality,
        this.options.mobile,
        this.surfaceAtmosphere,
      );
      if (this.terrain) {
        this.scene.add(this.terrain.group);
        await this.terrain.prepare();
        // A site photographed from the surface shows only observed rocks, not generated ones, unless
        // its rocks were always presented as illustrative (the Moon); snowfields get none.
        if (!this.disposed && showsIllustrativeRocks(this.provider.manifest)) {
          this.scatter = new SurfaceScatter(this.provider, this.quality, this.options.mobile, this.surfaceAtmosphere);
          this.scene.add(this.scatter.group);
          void this.loadSiteColor();
        }
        if (!this.disposed) void this.loadPanorama();
      }
      if (this.disposed) return;
      this.loading = false;
    } catch (error) {
      if (this.disposed || this.abort.signal.aborted) return;
      this.failure =
        error instanceof Error
          ? error.message
          : "Exploration environment could not be loaded.";
      this.report();
    }
  }

  /** The site's registered rover photograph, where it has one (non-fatal if it cannot load). */
  private async loadPanorama(): Promise<void> {
    const panorama = this.provider.manifest.panoramas?.[0];
    if (!panorama) return;
    const ground = this.provider.sampleHeight(panorama.latDeg, panorama.lonDeg);
    if (!ground.available) return;
    const view = new SurfacePanoramaView(panorama, this.provider.manifest.radiusM, ground.heightM);
    view.setEnabled(this.photoEnabled);
    this.panorama = view;
    this.scene.add(view.group);
    try {
      await view.load(this.options.mobile || this.quality === "low");
    } catch {
      if (this.disposed) return;
      this.scene.remove(view.group);
      view.dispose();
      this.panorama = null;
      this.photoUnavailable = true;
    }
  }

  /** Show or hide registered surface photographs (they still fade with distance and night). */
  setPhotoEnabled(enabled: boolean): void {
    this.photoEnabled = enabled;
    this.panorama?.setEnabled(enabled);
  }

  /** The giant's observed global map supplies zonal band colours for the cloud deck. */
  private async loadBandMap(sky: GiantPlanetAtmosphere): Promise<void> {
    const asset = imageryFor(this.bodyId).surface;
    if (!asset) return;
    try {
      const lease = await scientificTextures.acquire(asset, "low");
      if (this.disposed) { lease.release(); return; }
      this.bandLease = lease;
      sky.setBandMap(lease.texture);
    } catch {
      // The profile's fallback deck colour remains.
    }
  }

  /** Ground colour at the landing site from the global map, at the measured-albedo level. */
  private async loadSiteColor(): Promise<void> {
    const profile = surfaceProfileFor(this.bodyId);
    const asset = imageryFor(this.bodyId).surface;
    if (!profile || !asset) return;
    const site = this.provider.manifest.landingRegion;
    const color = await sampleSiteGroundColor(asset.variants.low, site.latDeg, site.lonDeg,
      hexToLinear(profile.groundColor), this.abort.signal);
    if (!color || this.disposed) return;
    this.terrain?.setGroundColor(color);
    this.scatter?.setGroundColor(color);
  }

  get error(): string | null {
    return this.failure;
  }
  /** Face the Sun from the surface (its azimuth when it is below the horizon). */
  lookAtSun(): boolean {
    // lookToward itself only acts while standing on the surface.
    return this.entered && this.navigation.lookToward(this.sunDirection);
  }

  /** Face a body-fixed direction (e.g. the parent planet); its azimuth if below the horizon. */
  lookToward(directionBodyFixed: Vector3): boolean {
    return this.entered && this.navigation.lookToward(directionBodyFixed);
  }

  /** Standing on the surface (not loading, descending or ascending). */
  get onSurface(): boolean {
    return this.entered && this.navigation.phase === "surface";
  }

  get ready(): boolean {
    return this.entered;
  }
  get complete(): boolean {
    return this.entered && !this.navigation.active;
  }
  get backgroundVisibility(): number {
    return this.starVisibility;
  }
  get backgroundAdaptation(): number {
    return this.skyAdaptation;
  }
  get pose(): LunarPose {
    return this.entered ? this.navigation.getPose() : this.startPose!;
  }
  /** Local spherical horizon for exposure; detailed terrain remains responsible for hill silhouettes. */
  get observerSurface(): { bodyId: ObjectId; radiusKm: number } | undefined {
    if (!this.entered) return undefined;
    const nav = this.navigation.getTelemetry();
    if (nav.altitudeM > 10_000 || !["surface", "descending", "ascending"].includes(nav.phase)) return undefined;
    return { bodyId: this.bodyId, radiusKm: (this.navigation.positionM.length() - nav.altitudeM) / 1000 };
  }

  update(
    delta: number,
    sunDirection: Vector3,
    distanceAu: number,
    aspect: number,
    viewportHeight: number,
  ): void {
    if (this.disposed || this.failure || !this.startPose) return;
    this.sunDirection.copy(sunDirection);
    this.aspect = aspect;
    this.viewportHeight = viewportHeight;
    this.navigation.setAspect(this.aspect);
    if (!this.entered && !this.loading) {
      this.terrain?.update(
        this.startPose.positionM,
        this.navigation.camera,
        this.viewportHeight,
      );
      if (this.atmospheric || this.terrain?.status.ready) {
        this.entered = this.navigation.enter(
          this.startPose,
          this.provider.manifest.landingRegion,
        );
        if (!this.entered)
          this.failure =
            "Landing terrain is unavailable at this region. Return to orbit and retry.";
      }
    }
    if (!this.entered) return;
    this.navigation.update(delta);
    this.terrain?.update(
      this.navigation.positionM,
      this.navigation.camera,
      this.viewportHeight,
    );
    // Refinement can raise a rendered triangle after movement sampled the old LOD.
    this.navigation.resolveTerrainCollision();
    this.terrain?.updateOrigin(this.navigation.positionM);
    const observer = this.navigation.positionM;
    const altitude = Math.max(0, this.navigation.getTelemetry().altitudeM);
    this.scatter?.update(observer, altitude);
    const environment = environmentFor(this.bodyId);
    const irradiance = relativeSolarIrradiance(distanceAu);
    this.sky?.update(observer, sunDirection, altitude, irradiance);
    const solarCosine = observer.clone().normalize().dot(sunDirection);
    this.solarCosine = solarCosine;
    this.terrain?.setSolarCosine(solarCosine);
    this.scatter?.setSolarCosine(solarCosine);
    this.surfaceAtmosphere?.update(solarCosine, irradiance, altitude);
    const illumination = localIllumination(solarCosine, altitude, environment?.hazeHeightM ?? 0, localAtmosphereModel(this.bodyId));
    this.starVisibility = localStarVisibility(solarCosine, environment);
    const dayFraction = MathUtils.smoothstep(solarCosine, -0.12, 0.18);
    this.skyAdaptation = 1 + ((environment?.nightSkyAdaptation ?? 1) - 1) * (1 - dayFraction);
    this.ambient.intensity = irradiance * illumination.diffuse;
    if (environment) this.ambient.color.set(environment.horizonColor);
    // A kilometer-wide shadow map has no useful surface precision at orbital altitude.
    this.sunlight.castShadow =
      altitude < 20_000 && illumination.direct > 0.01 &&
      qualityConfig(this.quality, 1, this.options.mobile).shadowMapSize > 0;
    const radius = this.provider.manifest.radiusM;
    const ground = observer
      .clone()
      .normalize()
      .multiplyScalar(radius + this.navigation.getTelemetry().elevationM);
    const target = ground.sub(observer);
    const extent = Math.max(120, Math.min(radius * 1.1, altitude * 2 + 500));
    const distance = extent * 2 + 1000;
    this.baseSolarIntensity = 3.1 * irradiance * illumination.direct;
    this.sunlight.intensity = this.baseSolarIntensity * this.solarVisibility;
    this.sunlight.position.copy(target).addScaledVector(sunDirection, distance);
    this.sunlight.target.position.copy(target);
    const shadowCamera = this.sunlight.shadow.camera;
    shadowCamera.left = -extent;
    shadowCamera.right = extent;
    shadowCamera.top = extent;
    shadowCamera.bottom = -extent;
    shadowCamera.near = 1;
    shadowCamera.far = distance * 3;
    const shadowTexelM = (2 * extent) / this.sunlight.shadow.mapSize.x;
    this.sunlight.shadow.normalBias = MathUtils.clamp(
      shadowTexelM * 0.1,
      0.05,
      1.5,
    );
    this.sunlight.shadow.bias = -Math.max(
      0.000002,
      0.05 / (shadowCamera.far - shadowCamera.near),
    );
    shadowCamera.updateProjectionMatrix();
  }

  render(renderer: WebGLRenderer): void {
    if (!this.ready || this.disposed) return;
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.clearDepth();
    // The photograph is written through the inverse of this frame's exposure and tone mapping.
    this.panorama?.update(this.navigation.positionM, this.solarCosine, renderer.toneMappingExposure);
    if (this.sky) {
      this.sky.mesh.position.copy(this.navigation.camera.position);
      renderer.render(this.skyScene, this.navigation.camera);
    }
    renderer.render(this.scene, this.navigation.camera);
    renderer.autoClear = autoClear;
  }

  setQuality(quality: Quality): void {
    this.quality = quality;
    if (this.sky instanceof ScatteringSky) this.sky.setQuality(quality, this.options.mobile);
    this.terrain?.setQuality(quality, this.options.mobile);
    this.scatter?.setQuality(quality, this.options.mobile);
    const size = qualityConfig(quality, 1, this.options.mobile).shadowMapSize;
    this.sunlight.castShadow = size > 0;
    if (size > 0 && this.sunlight.shadow.mapSize.x !== size) {
      this.sunlight.shadow.map?.dispose();
      this.sunlight.shadow.map = null;
      this.sunlight.shadow.mapSize.set(size, size);
    }
  }

  adapt(fps: number): void {
    this.terrain?.adapt(fps);
  }

  report(): void {
    if (this.disposed) return;
    const nav = this.navigation.getTelemetry();
    const terrain = this.terrain?.status;
    const cache = this.provider.getCacheStats();
    const solarCosine = this.entered
      ? this.navigation.positionM.clone().normalize().dot(this.sunDirection)
      : 0;
    this.options.onTelemetry({
      ...initialLunarTelemetry,
      phase: this.failure
        ? "error"
        : !this.entered
          ? "loading"
          : nav.phase === "inactive"
            ? "orbit"
            : nav.phase,
      latDeg: this.entered
        ? nav.latDeg
        : this.provider.manifest.landingRegion.latDeg,
      lonDeg: this.entered
        ? nav.lonDeg
        : this.provider.manifest.landingRegion.lonDeg,
      elevationM: this.entered ? nav.elevationM : 0,
      altitudeM: this.entered ? nav.altitudeM : 0,
      resolutionM: this.entered ? nav.resolutionM : 0,
      sourceId: nav.sourceId,
      bodyId: this.bodyId,
      reconstruction: this.provider.manifest.reconstruction ?? false,
      siteId: this.provider.manifest.reconstruction ? undefined : this.provider.manifest.id,
      photoAvailable: !!this.provider.manifest.panoramas?.length && !this.photoUnavailable,
      photoVisible: (this.panorama?.visibility ?? 0) > 0.02,
      atmospheric: this.atmospheric,
      coverageNotice: [nav.coverageNotice, terrain?.error]
        .filter(Boolean)
        .join(" "),
      visibleTiles: terrain?.visibleTiles ?? 0,
      pendingTiles: (terrain?.pendingTiles ?? 0) + cache.pendingRequests,
      residentBytes: cache.residentBytes,
      solarAltitudeDeg: MathUtils.radToDeg(
        Math.asin(MathUtils.clamp(solarCosine, -1, 1)),
      ),
      descent: this.entered ? nav.descent : null,
      error: this.failure,
    });
  }

  returnToOrbit(): void {
    this.navigation.returnToOrbit();
  }
  /** Finish a descent in progress at once. */
  skipDescent(): void {
    if (this.entered) this.navigation.skipDescent();
  }
  setSolarVisibility(fraction: number): void {
    this.solarVisibility = MathUtils.clamp(Number.isFinite(fraction) ? fraction : 1, 0, 1);
    this.sunlight.intensity = this.baseSolarIntensity * this.solarVisibility;
  }
  release(): void {
    this.navigation.release();
  }
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.abort.abort();
    this.navigation.dispose();
    this.terrain?.dispose();
    this.scatter?.dispose();
    this.panorama?.dispose();
    this.panorama = null;
    this.sky?.dispose();
    this.bandLease?.release();
    this.bandLease = null;
    this.skyScene.clear();
    this.provider.dispose();
    this.sunlight.shadow.dispose();
    this.scene.clear();
  }
}
