import {
  ACESFilmicToneMapping,
  PCFShadowMap,
  SRGBColorSpace,
  WebGLRenderer,
  type Camera,
  type Object3D,
  type Scene,
} from "three";
import type { Quality } from "../../types/celestial";
import { initialAdaptiveResolution, nextAdaptiveResolution, qualityConfig } from "./quality";
import { boundedRenderPixelRatio, HDRPipeline } from "./HDRPipeline";

export class RendererManager {
  readonly renderer: WebGLRenderer;
  private quality: Quality = "auto";
  private pixelRatio = 1;
  private adaptive = initialAdaptiveResolution();
  private qualitySetAt = performance.now();
  private width = 1;
  private height = 1;
  private readonly pipeline: HDRPipeline;
  readonly mobile = matchMedia("(pointer: coarse)").matches;
  constructor(container: HTMLElement) {
    this.renderer = new WebGLRenderer({
      antialias: true,
      alpha: false,
      // Prefer the discrete GPU on dual-GPU laptops (honoured by Chrome on macOS; on
      // Windows the browser-wide graphics setting decides).
      powerPreference: "high-performance",
    });
    this.renderer.setClearColor(0x000000);
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.pipeline = new HDRPipeline(this.renderer, this.quality, this.mobile);
    this.renderer.domElement.setAttribute(
      "aria-label",
      "Interactive 3D Solar System. Drag to orbit, pinch or scroll to zoom, and select a labeled object.",
    );
    this.renderer.domElement.tabIndex = 0;
    this.renderer.domElement.style.touchAction = "none";
    this.renderer.domElement.style.display = "block";
    container.appendChild(this.renderer.domElement);
    this.setQuality("auto");
  }
  setQuality(quality: Quality): void {
    this.quality = quality;
    this.adaptive = initialAdaptiveResolution();
    this.qualitySetAt = performance.now();
    this.pipeline.setQuality(quality, this.mobile);
    const config = qualityConfig(quality, window.devicePixelRatio, this.mobile);
    this.applyPixelRatio();
    this.renderer.shadowMap.enabled = config.shadowMapSize > 0;
  }
  /**
   * Restart the start-up grace (texture uploads, terrain builds) without resetting
   * the current limit — used around descents and returns to orbit.
   */
  restartAdaptiveGrace(now = performance.now()): void {
    this.qualitySetAt = now;
  }

  adapt(fps: number, now = performance.now()): void {
    if (this.quality !== "auto") return;
    const preset = qualityConfig(this.quality, window.devicePixelRatio, this.mobile).pixelRatio;
    const next = nextAdaptiveResolution(this.adaptive, fps, this.pixelRatio, preset, now, this.qualitySetAt);
    const changed = next.limit !== this.adaptive.limit;
    this.adaptive = next;
    if (changed) this.applyPixelRatio();
  }
  get qualityLabel(): string {
    return `${this.quality} · ${this.pixelRatio.toFixed(2)}× · ${this.pipeline.enabled ? "HDR" : "direct"}`;
  }
  get pipelineStatus(): string { return this.pipeline.status; }
  get hdrEnabled(): boolean { return this.pipeline.enabled; }
  beginFrame(): void { this.pipeline.beginFrame(); }
  /**
   * Compile an object's shaders without blocking frames (KHR_parallel_shader_compile where
   * available), for the same output as scene frames: three picks its tone-mapping and colour
   * variants from the bound render target when compiling, so the HDR target is bound meanwhile.
   */
  compileAsync(object: Object3D, camera: Camera, scene: Scene): Promise<void> {
    const previous = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.pipeline.sceneTarget);
    try {
      return this.renderer.compileAsync(object, camera, scene).then(() => undefined);
    } finally {
      this.renderer.setRenderTarget(previous);
    }
  }
  endFrame(): void { this.pipeline.endFrame(); }
  private applyPixelRatio(): void {
    this.pixelRatio = boundedRenderPixelRatio(
      this.quality, window.devicePixelRatio, this.mobile, this.width, this.height,
      this.adaptive.limit, this.renderer.capabilities.maxTextureSize,
    );
    this.renderer.setPixelRatio(this.pixelRatio);
    this.pipeline.resize();
  }
  resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.applyPixelRatio();
    this.renderer.setSize(width, height, false);
    this.pipeline.resize();
  }
  dispose(): void {
    this.pipeline.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
