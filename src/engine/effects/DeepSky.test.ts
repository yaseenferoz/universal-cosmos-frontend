import { afterEach, describe, expect, it, vi } from "vitest";
import { Texture, Vector3 } from "three";
import { fetchImageTexture } from "../loaders/ScientificTextureLoader";
import { DeepSky, glowLevelFor } from "./DeepSky";

vi.mock("../loaders/ScientificTextureLoader", async (original) => ({
  ...(await original<typeof import("../loaders/ScientificTextureLoader")>()),
  fetchImageTexture: vi.fn(),
}));
const fetchTexture = vi.mocked(fetchImageTexture);
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => fetchTexture.mockReset());

describe("local deep sky", () => {
  it("loads one bounded texture once and releases it on teardown", async () => {
    const texture = new Texture();
    const dispose = vi.spyOn(texture, "dispose");
    fetchTexture.mockResolvedValue(texture);
    const sky = new DeepSky();
    sky.load();
    sky.load();
    expect(fetchTexture).toHaveBeenCalledTimes(1);
    expect(fetchTexture.mock.calls[0][0]).toBe("/textures/deep-sky-2048.webp?v=2020ha2");
    await settle();
    sky.update(new Vector3(4, 5, 6), 0.8, 64);
    expect(sky.ready).toBe(true);
    expect(sky.mesh.position.toArray()).toEqual([4, 5, 6]);
    expect(sky.mesh.material.uniforms.visibility.value).toBe(0.8);
    expect(sky.mesh.material.uniforms.exposureCompensation.value).toBeCloseTo(1 / 64);
    sky.update(new Vector3(), 1, 0.25);
    expect(sky.mesh.material.uniforms.exposureCompensation.value).toBe(1);
    sky.update(new Vector3(), 0.85, 1, 2.2);
    expect(sky.mesh.material.uniforms.exposureCompensation.value).toBeCloseTo(2.2);
    sky.dispose();
    expect(dispose).toHaveBeenCalledOnce();
  });

  it("hands the decoded map to the strip uploader and samples it at the glow's scale", async () => {
    const decoded = new Texture();
    const uploaded = new Texture({ width: 2048, height: 1024 } as unknown as HTMLImageElement);
    fetchTexture.mockResolvedValue(decoded);
    const sky = new DeepSky();
    const uploader = vi.fn(() => Promise.resolve(uploaded));
    sky.uploader = uploader;
    sky.load();
    await settle();
    expect(uploader).toHaveBeenCalledExactlyOnceWith(decoded);
    expect(sky.mesh.material.uniforms.skyMap.value).toBe(uploaded);
    expect(sky.mesh.material.uniforms.glowLod.value).toBe(1);
    sky.dispose();
  });

  it("releases a map that arrives after teardown", async () => {
    const late = new Texture();
    const lateDispose = vi.spyOn(late, "dispose");
    fetchTexture.mockResolvedValue(late);
    const sky = new DeepSky();
    sky.load();
    sky.dispose();
    await settle();
    expect(lateDispose).toHaveBeenCalledOnce();
    expect(sky.ready).toBe(false);
  });

  it("samples the glow at the same angular scale for any map size", () => {
    // ~0.35 deg per texel: 4096 and 2048 maps both resolve 1024 texels around the sky.
    expect(glowLevelFor(4096)).toBe(2);
    expect(glowLevelFor(2048)).toBe(1);
    expect(glowLevelFor(1024)).toBe(0);
    expect(glowLevelFor(512)).toBe(0);
    expect(glowLevelFor(0)).toBe(0);
  });
});
