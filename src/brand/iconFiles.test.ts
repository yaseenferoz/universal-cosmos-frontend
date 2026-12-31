import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { crc32, encodeIco, encodePng } from "./iconFiles";
import { ICON_COLOURS, ICON_CORNER, iconTier, markCentre, MARK_VIEW } from "./markGeometry";
import { hexColour, rasterizeMark } from "./markRaster";

const u32 = (bytes: Uint8Array, at: number) => new DataView(bytes.buffer, bytes.byteOffset).getUint32(at);

describe("PNG and ICO encoding", () => {
  it("computes the PNG chunk checksum", () => {
    expect(crc32(new TextEncoder().encode("IEND"))).toBe(0xae426082);
  });

  it("writes an RGBA PNG whose rows decode back to the pixels", () => {
    const pixels = Uint8Array.from({ length: 3 * 2 * 4 }, (_, i) => (i * 37) % 256);
    const png = encodePng(3, 2, pixels);
    expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(new TextDecoder().decode(png.subarray(12, 16))).toBe("IHDR");
    expect([u32(png, 16), u32(png, 20), png[24], png[25]]).toEqual([3, 2, 8, 6]);
    expect(u32(png, 29)).toBe(crc32(png.subarray(12, 29)));
    const idatLength = u32(png, 33);
    const rows = inflateSync(png.subarray(41, 41 + idatLength));
    expect([...rows]).toEqual([0, ...pixels.subarray(0, 12), 0, ...pixels.subarray(12)]);
    expect(new TextDecoder().decode(png.subarray(png.length - 8, png.length - 4))).toBe("IEND");
  });

  it("indexes PNG images in an ICO directory", () => {
    const a = encodePng(1, 1, new Uint8Array(4)), b = encodePng(2, 2, new Uint8Array(16));
    const ico = encodeIco([{ size: 16, png: a }, { size: 256, png: b }]);
    const view = new DataView(ico.buffer);
    expect([view.getUint16(0, true), view.getUint16(2, true), view.getUint16(4, true)]).toEqual([0, 1, 2]);
    expect([ico[6], ico[22]]).toEqual([16, 0]);
    expect(view.getUint32(6 + 12, true)).toBe(38);
    expect(view.getUint32(22 + 12, true)).toBe(38 + a.length);
    expect(ico.subarray(38 + a.length)).toEqual(b);
  });
});

describe("the raster icons", () => {
  const tier = iconTier(32);
  const pixels = rasterizeMark({ size: 32, tier, background: ICON_COLOURS.background, corner: ICON_CORNER, ink: ICON_COLOURS.ink });
  const at = (x: number, y: number) => [...pixels.subarray((y * 32 + x) * 4, (y * 32 + x) * 4 + 4)];

  it("draws the large body in the ink colour, sharp on its pixel", () => {
    const centre = markCentre(tier.spec);
    const unit = 32 / MARK_VIEW;
    const x = Math.floor((MARK_VIEW / 2 * (1 - tier.scale) + centre.x * tier.scale) * unit + 0.5);
    const y = Math.floor((MARK_VIEW / 2 * (1 - tier.scale) + centre.y * tier.scale) * unit + 0.5);
    expect(at(x, y)).toEqual([...hexColour(ICON_COLOURS.ink), 255]);
  });

  it("fills the rounded square and leaves its corners clear", () => {
    expect(at(0, 0)[3]).toBe(0);
    expect(at(16, 1)).toEqual([...hexColour(ICON_COLOURS.background), 255]);
  });

  it("matches the ICO and home-screen icon in public/", () => {
    const ico = readFileSync(new URL("../../public/favicon.ico", import.meta.url));
    const icon = encodePng(32, 32, pixels);
    expect(ico.includes(Buffer.from(icon))).toBe(true);
    const touch = readFileSync(new URL("../../public/apple-touch-icon.png", import.meta.url));
    expect([touch.readUInt32BE(16), touch.readUInt32BE(20)]).toEqual([180, 180]);
  });
});
