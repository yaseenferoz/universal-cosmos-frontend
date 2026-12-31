import { describe, expect, it, vi } from "vitest";
import { SRGBColorSpace, Texture, type Box2, type DataTexture, type Vector2, type WebGLRenderer } from "three";
import { imageryById, type TextureAsset } from "../../data/imagery";
import { ScientificTextureLoader, STREAMED_TEXTURE_WIDTH } from "./ScientificTextureLoader";
import { nextStripRows, StripUploader } from "./StripUploader";

interface Copy { minY: number; maxY: number; dstY: number; mipmaps: boolean }

function fakeRenderer(copyMs = 3) {
  const copies: Copy[] = [];
  let now = 0;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  const renderer = {
    initTexture: vi.fn(),
    copyTextureToTexture: vi.fn((_source: Texture, target: DataTexture & { mipmapsAutoUpdate: boolean }, region: Box2, position: Vector2) => {
      copies.push({ minY: region.min.y, maxY: region.max.y, dstY: position.y, mipmaps: target.mipmapsAutoUpdate });
      now += copyMs;
    }),
  };
  return { renderer: renderer as unknown as WebGLRenderer, copies, spies: renderer };
}

const image = (width: number, height: number) => ({ width, height });

describe("strip-by-strip texture upload", () => {
  it("adapts strip height towards the per-frame budget in 32-row steps", () => {
    expect(nextStripRows(128, 3)).toBe(256); // fast: at most doubles
    expect(nextStripRows(128, 24)).toBe(64); // slow: at most halves
    expect(nextStripRows(128, 6)).toBe(128);
    expect(nextStripRows(32, 100)).toBe(32);
    expect(nextStripRows(1024, 0.1)).toBe(1024);
  });

  it("fills the whole image once, top to bottom, and mipmaps only after the last strip", async () => {
    const { renderer, copies, spies } = fakeRenderer();
    const uploader = new StripUploader(renderer);
    const source = new Texture(image(8192, 4096) as unknown as HTMLImageElement);
    source.colorSpace = SRGBColorSpace;
    source.anisotropy = 8;
    let result: Texture | null = null;
    void uploader.upload(source).then((texture) => { result = texture; });
    expect(spies.initTexture).toHaveBeenCalledTimes(1);
    for (let frame = 0; frame < 200 && uploader.pending; frame++) uploader.step();
    await Promise.resolve();
    expect(result).not.toBeNull();
    const target = result as unknown as DataTexture;
    expect(target).not.toBe(source);
    expect([target.image.width, target.image.height]).toEqual([8192, 4096]);
    expect(target.colorSpace).toBe(SRGBColorSpace);
    expect(target.anisotropy).toBe(8);
    expect(target.flipY).toBe(false);
    // Contiguous strips cover rows 0..4096 exactly once, each copied to its own row.
    let row = 0;
    for (const copy of copies) {
      expect(copy.minY).toBe(row);
      expect(copy.dstY).toBe(row);
      row = copy.maxY;
    }
    expect(row).toBe(4096);
    expect(copies.filter((copy) => copy.mipmaps)).toHaveLength(1);
    expect(copies.at(-1)?.mipmaps).toBe(true);
    // One strip per frame: no frame uploads the whole map.
    expect(copies.length).toBeGreaterThan(4);
    vi.restoreAllMocks();
  });

  it("rejects pending uploads on dispose", async () => {
    const { renderer } = fakeRenderer();
    const uploader = new StripUploader(renderer);
    const pending = uploader.upload(new Texture(image(8192, 4096) as unknown as HTMLImageElement));
    uploader.dispose();
    await expect(pending).rejects.toThrow(/disposed/);
    await expect(uploader.upload(new Texture())).rejects.toThrow(/disposed/);
    vi.restoreAllMocks();
  });

  it("routes only native-resolution maps through the uploader", async () => {
    const surface = imageryById.earth.surface as TextureAsset;
    const widths: Record<string, number> = { [surface.variants.low]: 1024, [surface.variants.high]: STREAMED_TEXTURE_WIDTH };
    const loader = new ScientificTextureLoader(async (url) => new Texture(image(widths[url] ?? 1024, 512) as unknown as HTMLImageElement));
    const streamed = new Texture();
    const uploader = vi.fn(async () => streamed);
    loader.setUploader(uploader);
    const small = await loader.acquire(surface, "low");
    expect(uploader).not.toHaveBeenCalled();
    const large = await loader.acquire(surface, "high");
    expect(uploader).toHaveBeenCalledTimes(1);
    expect(large.texture).toBe(streamed);
    small.release();
    large.release();
  });
});
