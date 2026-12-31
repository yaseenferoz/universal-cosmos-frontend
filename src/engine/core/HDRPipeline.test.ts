import { afterEach, describe, expect, it, vi } from "vitest";
import { HalfFloatType, LinearSRGBColorSpace, Vector2, Vector3, WebGLRenderTarget, type DataTexture, type WebGLRenderer } from "three";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { OutputShader } from "three/addons/shaders/OutputShader.js";
import { boundedRenderPixelRatio, HDRPipeline, hdrPixelBudget } from "./HDRPipeline";
import { lensFragmentShader } from "./lensPass";
import { DISK_COLUMNS, DISK_ROWS } from "../deep/accretionDisk";

function rendererFixture(supported = true, complete = true) {
  let target: WebGLRenderTarget | null = null;
  const dimensions = new Vector2(800, 600);
  const renderer = {
    extensions: { has: () => supported }, capabilities: { maxSamples: 4 },
    getDrawingBufferSize: (result: Vector2) => result.copy(dimensions),
    getRenderTarget: () => target,
    setRenderTarget: vi.fn((value: WebGLRenderTarget | null) => { target = value; }),
    getContext: () => ({ FRAMEBUFFER: 1, FRAMEBUFFER_COMPLETE: 2, checkFramebufferStatus: () => complete ? 2 : 0 }),
    clear: vi.fn(), clearDepth: vi.fn(),
  };
  return { renderer: renderer as unknown as WebGLRenderer, dimensions, clear: renderer.clear };
}

afterEach(() => vi.restoreAllMocks());

describe("single-output linear HDR pipeline", () => {
  it("composes distant and local passes in one half-float target before one output transform", () => {
    const output = vi.spyOn(OutputPass.prototype, "render").mockImplementation((renderer) => { renderer.setRenderTarget(null); });
    const { renderer, clear } = rendererFixture();
    const pipeline = new HDRPipeline(renderer, "medium");
    pipeline.beginFrame();
    const distantTarget = renderer.getRenderTarget()!;
    renderer.clearDepth(); // The lunar overlay resets only depth in the current target.
    const localTarget = renderer.getRenderTarget();
    expect(localTarget).toBe(distantTarget);
    expect(distantTarget.texture.type).toBe(HalfFloatType);
    expect(distantTarget.texture.colorSpace).toBe(LinearSRGBColorSpace);
    expect(distantTarget.samples).toBe(2);
    expect(clear).toHaveBeenCalledWith(true, true, false);
    pipeline.endFrame();
    expect(output).toHaveBeenCalledOnce();
    expect(output.mock.calls[0][2]).toBe(distantTarget);
    expect(renderer.getRenderTarget()).toBeNull();
    pipeline.dispose();
  });

  it("restores an existing destination even if final output fails", () => {
    vi.spyOn(OutputPass.prototype, "render").mockImplementation(() => { throw new Error("Output failure"); });
    const { renderer } = rendererFixture();
    const destination = new WebGLRenderTarget(2, 2);
    renderer.setRenderTarget(destination);
    const pipeline = new HDRPipeline(renderer);
    pipeline.beginFrame();
    expect(() => pipeline.endFrame()).toThrow("Output failure");
    expect(renderer.getRenderTarget()).toBe(destination);
    pipeline.dispose(); destination.dispose();
  });

  it("degrades to direct rendering when float targets are unsupported or incomplete", () => {
    for (const [supported, complete] of [[false, false], [true, false]]) {
      const { renderer } = rendererFixture(supported, complete);
      const pipeline = new HDRPipeline(renderer);
      pipeline.beginFrame(); pipeline.endFrame();
      expect(pipeline.enabled).toBe(false);
      expect(pipeline.status).toContain("Direct output");
      expect(renderer.getRenderTarget()).toBeNull();
      pipeline.dispose();
    }
  });

  it("resizes to the actual drawing buffer, reduces multisampling and disposes once per allocation", () => {
    vi.spyOn(OutputPass.prototype, "render").mockImplementation(() => undefined);
    const outputDispose = vi.spyOn(OutputPass.prototype, "dispose");
    const { renderer, dimensions } = rendererFixture();
    const pipeline = new HDRPipeline(renderer, "high");
    pipeline.beginFrame();
    const target = renderer.getRenderTarget()!;
    pipeline.endFrame();
    const dispose = vi.spyOn(target, "dispose");
    pipeline.resize();
    expect(dispose).not.toHaveBeenCalled();
    dimensions.set(640, 360);
    pipeline.resize();
    expect([target.width, target.height]).toEqual([640, 360]);
    expect(dispose).toHaveBeenCalledTimes(1);
    pipeline.setQuality("low");
    expect(target.samples).toBe(0);
    expect(dispose).toHaveBeenCalledTimes(2);
    pipeline.dispose(); pipeline.dispose();
    expect(dispose).toHaveBeenCalledTimes(3);
    expect(outputDispose).toHaveBeenCalledOnce();
  });

  it("caps total framebuffer pixels and dimensions without mismatching render resolution", () => {
    for (const quality of ["low", "medium", "high", "auto"] as const) {
      const ratio = boundedRenderPixelRatio(quality, 3, true, 3840, 2160);
      expect(3840 * ratio * 2160 * ratio).toBeLessThanOrEqual(hdrPixelBudget(quality, true) + 0.01);
      expect(ratio).toBeLessThanOrEqual(2);
    }
    expect(boundedRenderPixelRatio("high", 2, false, 10_000, 100, Infinity, 2048) * 10_000).toBeLessThanOrEqual(2048);
    expect(boundedRenderPixelRatio("high", 2, false, 800, 600, 0.75)).toBe(0.75);
  });

  it("draws phones at Auto at 2× (Low's 1× looked soft on 3× screens) and tablets within budget", () => {
    expect(boundedRenderPixelRatio("auto", 3, true, 390, 844)).toBe(2);
    expect(boundedRenderPixelRatio("auto", 3, true, 430, 932)).toBe(2);
    expect(boundedRenderPixelRatio("auto", 3, true, 844, 390)).toBe(2);
    expect(boundedRenderPixelRatio("low", 3, true, 390, 844)).toBe(1);
    const tablet = boundedRenderPixelRatio("auto", 2, true, 1024, 1366);
    expect(tablet).toBeGreaterThan(1.1);
    expect(1024 * tablet * 1366 * tablet).toBeLessThanOrEqual(hdrPixelBudget("auto", true) + 0.01);
  });

  it("reads the scene through the black hole lens only when one is attached and set", () => {
    const { renderer } = rendererFixture();
    const plain = new HDRPipeline(renderer);
    expect(plain.lensAvailable).toBe(false);
    plain.dispose();
    const pipeline = new HDRPipeline(renderer, "medium", false, true);
    expect(pipeline.lensAvailable).toBe(true);
    const material = (pipeline as unknown as { output: OutputPass }).output.material;
    expect(material.fragmentShader).toContain("gl_FragColor = lensedScene( vUv );");
    expect(material.fragmentShader).not.toContain("gl_FragColor = texture2D( tDiffuse, vUv );");
    const values = Float32Array.from([4, 3, 2, 1]);
    const view = { direction: new Vector3(0, 0, -1), shadow: 0.05, reach: Math.PI, values, version: 1, pixelAngle: 1e-3, disk: null };
    pipeline.setLens(view, new Vector2(1.2, 0.9));
    expect(material.uniforms.lensOn.value).toBe(1);
    expect(material.uniforms.lensSize.value).toBe(4);
    expect(material.uniforms.diskOn.value).toBe(0);
    const table = material.uniforms.lensTable.value as DataTexture;
    expect(Array.from(table.image.data as Float32Array)).toEqual([4, 3, 2, 1]);
    // An accretion disk: the light-path table is built once, the camera's offsets uploaded per version.
    const offsets = new Float32Array(DISK_ROWS).fill(0.25);
    const disk = { normal: new Vector3(0, 1, 0), axisU: new Vector3(1, 0, 0), axisV: new Vector3(0, 0, 1), observerRadius: 40, temperatureK: 7000, gain: 2, offsets, version: 3 };
    pipeline.setLens({ ...view, disk }, new Vector2(1.2, 0.9));
    expect(material.uniforms.diskOn.value).toBe(1);
    expect(material.uniforms.diskObserver.value).toBe(40);
    const orbits = material.uniforms.diskOrbits.value as DataTexture;
    expect(orbits.image.width).toBe(DISK_COLUMNS);
    expect(orbits.image.height).toBe(DISK_ROWS);
    expect((material.uniforms.diskOffsets.value as DataTexture).image.data?.[0]).toBeCloseTo(0.25, 6);
    pipeline.setLens({ ...view, disk: { ...disk, version: 4 } }, new Vector2(1.2, 0.9));
    expect(material.uniforms.diskOrbits.value).toBe(orbits);
    pipeline.setLens(null, new Vector2(1, 1));
    expect(material.uniforms.lensOn.value).toBe(0);
    expect(material.uniforms.diskOn.value).toBe(0);
    pipeline.dispose();
    // Without float targets there is no output pass to bend the image in.
    const direct = new HDRPipeline(rendererFixture(false).renderer, "medium", false, true);
    expect(direct.lensAvailable).toBe(false);
    direct.dispose();
  });

  it("finds the lines it replaces in three's output shader", () => {
    expect(() => lensFragmentShader(OutputShader.fragmentShader)).not.toThrow();
    expect(() => lensFragmentShader("void main() {}")).toThrow();
  });
});
