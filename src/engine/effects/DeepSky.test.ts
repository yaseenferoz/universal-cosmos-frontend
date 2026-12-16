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
  it("loads one bounded texture per tier and releases it on teardown", async () => {
    const texture = new Texture();
    const dispose = vi.spyOn(texture, "dispose");
    fetchTexture.mockResolvedValue(texture);
    const sky = new DeepSky();
    sky.setQuality("low", true);
    sky.setQuality("medium", true);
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

  it("uses the sharper map for the default desktop view", async () => {
    fetchTexture.mockResolvedValue(new Texture());
    const sky = new DeepSky();
    sky.setQuality("auto", false);
    expect(fetchTexture.mock.calls[0][0]).toBe("/textures/deep-sky-4096.webp?v=2020ha2");
    await settle();
    sky.dispose();
  });

  it("hands the decoded map to the strip uploader and drops a superseded one", async () => {
    const decoded = new Texture();
    const uploaded = new Texture();
    const stale = new Texture();
    const staleDispose = vi.spyOn(stale, "dispose");
    fetchTexture.mockResolvedValueOnce(stale).mockResolvedValueOnce(decoded);
    const sky = new DeepSky();
    const uploader = vi.fn((texture: Texture) => Promise.resolve(texture === decoded ? uploaded : texture));
    sky.uploader = uploader;
    sky.setQuality("auto", false);
    sky.setQuality("low", false); // a new tier before the first arrives
    await settle();
    expect(staleDispose).toHaveBeenCalledOnce();
    expect(uploader).toHaveBeenCalledExactlyOnceWith(decoded);
    expect(sky.mesh.material.uniforms.skyMap.value).toBe(uploaded);
    sky.dispose();
  });

  it("samples the glow at the same angular scale for both map tiers", () => {
    // ~0.35 deg per texel: 4096 and 2048 maps both resolve 1024 texels around the sky.
    expect(glowLevelFor(4096)).toBe(2);
    expect(glowLevelFor(2048)).toBe(1);
    expect(glowLevelFor(1024)).toBe(0);
    expect(glowLevelFor(512)).toBe(0);
    expect(glowLevelFor(0)).toBe(0);
  });
});
