import { describe, expect, it } from "vitest";
import { Vector3 } from "three";
import { gaiaGMinusV, gaiaPhotometry, GAIA_TIERS, parseGaiaDetail, parseGaiaTier, type GaiaTier } from "../../../data/stars/gaiaStars";
import { createStarMaterial } from "../StarCloud";
import { milkyWayStarDensity, slabExtinction, toGalaxyFrame } from "./galaxyDensity";
import { cellSizePc, generateCell, levelBrightestMag, MAX_CELL_STARS } from "./proceduralCells";
import { parseRealStarKey, ProceduralStarField, realStarKey } from "./ProceduralStarField";
import { RealStarIndex, realStarLevel, sortByKey } from "./realStarIndex";

const milkyWay = milkyWayStarDensity();
const OBLIQUITY = (23.4392911 * Math.PI) / 180;

interface TestStar { ra: number; dec: number; distancePc: number; g: number; bpRp: number | null; teff?: number; mh?: number; flags?: number }

/** A tier file in the preparation script's format. */
function tierBuffer(stars: TestStar[], vMax = 9): ArrayBuffer {
  const buffer = new ArrayBuffer(32 + stars.length * 11), view = new DataView(buffer);
  [..."UCGA"].forEach((c, i) => view.setUint8(i, c.charCodeAt(0)));
  view.setUint32(4, 1, true);
  view.setUint32(8, stars.length, true);
  view.setUint32(12, 11, true);
  view.setFloat32(16, -2, true);
  view.setFloat32(20, vMax, true);
  stars.forEach((s, n) => {
    const o = 32 + n * 11;
    view.setUint16(o, Math.round((s.ra * 65536) / 360) % 65536, true);
    view.setInt16(o + 2, Math.round((s.dec * 32767) / 90), true);
    view.setUint16(o + 4, Math.round((Math.log10(s.distancePc) * 65535) / 5), true);
    view.setUint8(o + 6, Math.round((s.g + 1.5) * 20));
    view.setUint8(o + 7, s.bpRp === null ? 255 : Math.round((s.bpRp + 1) * 40));
    view.setUint8(o + 8, s.teff ? Math.round(1 + (254 * Math.log(s.teff / 2000)) / Math.log(30)) : 0);
    view.setInt8(o + 9, s.mh === undefined ? -128 : Math.round(s.mh * 40));
    view.setUint8(o + 10, s.flags ?? 0);
  });
  return buffer;
}

/** Engine-axes direction of an ICRS RA/Dec (degrees). */
function engineDirection(raDeg: number, decDeg: number): [number, number, number] {
  const ra = (raDeg * Math.PI) / 180, dec = (decDeg * Math.PI) / 180;
  const x = Math.cos(dec) * Math.cos(ra), y = Math.cos(dec) * Math.sin(ra), z = Math.sin(dec);
  return [x, -y * Math.sin(OBLIQUITY) + z * Math.cos(OBLIQUITY), -(y * Math.cos(OBLIQUITY) + z * Math.sin(OBLIQUITY))];
}

/** Stars scattered around the Sun (a deterministic spiral over the sky), V from about 6 to 9. */
function scatteredStars(count: number): TestStar[] {
  return Array.from({ length: count }, (_, n) => ({
    ra: (n * 137.508) % 360, dec: Math.asin(2 * ((n * 0.618034) % 1) - 1) * (180 / Math.PI),
    distancePc: 25 + ((n * 7919) % 400), g: 6 + ((n * 31) % 30) / 10, bpRp: 0.2 + ((n * 17) % 20) / 10, teff: 4000 + ((n * 53) % 30) * 100,
  }));
}

describe("Gaia DR3 star files", () => {
  it("converts G to V with Riello et al. 2021 (the Sun's colour gives G − V ≈ −0.15)", () => {
    expect(gaiaGMinusV(0.82)).toBeCloseTo(-0.152, 2);
    expect(gaiaGMinusV(0)).toBeCloseTo(-0.027, 3);
    // Past the fit's red end it continues along its slope, getting steadily more negative.
    expect(gaiaGMinusV(3.5)).toBeLessThan(gaiaGMinusV(2.75));
    expect(gaiaGMinusV(2.76)).toBeCloseTo(gaiaGMinusV(2.75), 1);
  });

  it("reads positions into engine axes, magnitudes, temperatures and metallicities", () => {
    const tier = parseGaiaTier(tierBuffer([
      { ra: 10, dec: 20, distancePc: 100, g: 8, bpRp: 0.82, teff: 5800, mh: -0.3, flags: 1 },
      { ra: 250, dec: -60, distancePc: 2500, g: 10.5, bpRp: null },
    ]), GAIA_TIERS[0]);
    expect(tier.count).toBe(2);
    const direction = engineDirection(10, 20);
    for (let axis = 0; axis < 3; axis++) expect(tier.positions[axis]).toBeCloseTo(100 * direction[axis], 1);
    expect(Math.hypot(tier.positions[3], tier.positions[4], tier.positions[5])).toBeCloseTo(2500, -1);
    expect(tier.vMag[0]).toBeCloseTo(8 + 0.152, 1);
    expect(tier.vMag[1]).toBeCloseTo(10.5, 2);
    expect(tier.temperatureK[0]).toBeGreaterThan(5700);
    expect(tier.temperatureK[0]).toBeLessThan(5900);
    const first = gaiaPhotometry(tier, 0), second = gaiaPhotometry(tier, 1);
    expect(first.metallicity).toBeCloseTo(-0.3, 2);
    expect(first.flags).toBe(1);
    expect(second.bpRp).toBeNull();
    expect(second.metallicity).toBeNull();
    expect(() => parseGaiaTier(new ArrayBuffer(40), GAIA_TIERS[0])).toThrow();
  });

  it("reads an identifier record with its 64-bit source_id intact", () => {
    const buffer = new ArrayBuffer(16), view = new DataView(buffer);
    view.setBigUint64(0, 4677205714465503104n, true);
    view.setUint16(8, Math.round((Math.log10(296.1) * 65535) / 5), true);
    view.setUint16(10, Math.round((Math.log10(299.2) * 65535) / 5), true);
    view.setUint16(12, Math.round((10.1539 + 1.5) * 1000), true);
    view.setUint16(14, 65535, true);
    const detail = parseGaiaDetail(buffer);
    expect(detail.sourceId).toBe("4677205714465503104");
    expect(detail.distanceLowPc).toBeCloseTo(296.1, 0);
    expect(detail.distanceHighPc).toBeCloseTo(299.2, 0);
    expect(detail.g).toBeCloseTo(10.154, 3);
    expect(detail.bpRp).toBeNull();
  });
});

describe("real stars in the octree", () => {
  it("sorts keys stably (rows of one cell keep their order)", async () => {
    const keys = new Uint32Array([5, 3, 0xffffffff, 5, 1 << 20, 3, 0]);
    expect([...(await sortByKey(keys, 6))]).toEqual([6, 1, 5, 0, 3, 4]);
  });

  it("puts each star in its brightness band's cell, so the field draws it at its measured V from the Sun", async () => {
    const tier = parseGaiaTier(tierBuffer(scatteredStars(500)), GAIA_TIERS[0]);
    const index = await RealStarIndex.build(milkyWay, [tier]);
    expect(index.count).toBe(500);
    expect(index.dropped).toBe(0);
    expect(index.magnitudeLimit).toBe(9);
    const sun = milkyWay.catalogue!.sun;
    for (let row = 0; row < 500; row += 37) {
      const located = index.locate(row)!;
      expect(located).not.toBeNull();
      const { cell, place } = located;
      expect(index.cellRows(cell)[place]).toBe(row);
      // The cell holds the star's galaxy-frame position, at the level of its absolute magnitude.
      const g = toGalaxyFrame(milkyWay, [tier.positions[row * 3], tier.positions[row * 3 + 1], tier.positions[row * 3 + 2]]);
      const size = cellSizePc(cell.level);
      expect([cell.i, cell.j, cell.k]).toEqual([Math.floor(g[0] / size), Math.floor(g[1] / size), Math.floor(g[2] / size)]);
      expect(cell.level).toBe(realStarLevel(index.absMagV[row]));
      expect(index.absMagV[row]).toBeGreaterThanOrEqual(levelBrightestMag(cell.level) - 1e-6);
      // Seen from the Sun through the model's dust it has its measured V again.
      const distance = tier.distancePc[row];
      const seen = index.absMagV[row] + 5 * Math.log10(distance / 10) + slabExtinction(sun[2], g[2], distance, milkyWay.dust.perPc, milkyWay.dust.scaleHeightPc);
      expect(seen).toBeCloseTo(tier.vMag[row], 4);
    }
    expect(index.ref(index.row({ tier: 0, index: 42 }))).toEqual({ tier: 0, index: 42 });
  });

  it("keys real stars stably and apart from procedural ones", () => {
    const key = realStarKey({ tier: 2, index: 123456 });
    expect(key).toBe("gaia-dr3/2/123456");
    expect(parseRealStarKey(key)).toEqual({ tier: 2, index: 123456 });
    expect(parseRealStarKey("milky-way/7/12/-3/0/41")).toBeNull();
  });

  it("draws real stars in the field's cells and leaves out the generated stars they replace", async () => {
    const tier: GaiaTier = parseGaiaTier(tierBuffer(scatteredStars(2000)), GAIA_TIERS[0]);
    const index = await RealStarIndex.build(milkyWay, [tier]);
    const field = new ProceduralStarField("low", false, createStarMaterial());
    field.setModel(milkyWay);
    field.setRealStars(index);
    const camera = new Vector3(0, 0, 0);
    for (let frame = 0; frame < 200; frame++) field.update(camera, new Vector3(), 8, 50);
    // Find drawn real stars: describe every slot.
    let real = 0, generatedTooBright = 0;
    const sun = milkyWay.catalogue!.sun;
    for (let slot = 0; slot < 65_536; slot++) {
      const description = field.describe(slot);
      if (!description) continue;
      if (description.kind === "real") {
        real++;
        if (real === 1) {
          field.hide(description.key);
          field.unhide(description.key);
          expect(field.describeKey(description.key)?.key).toBe(description.key);
        }
      } else {
        // No generated star is brighter than V 9 from the Sun: those are the real stars' to show.
        const g = toGalaxyFrame(milkyWay, description.star.position);
        const distance = Math.hypot(g[0] - sun[0], g[1] - sun[1], g[2] - sun[2]);
        const v = description.star.absMagV + 5 * Math.log10(distance / 10) + slabExtinction(sun[2], g[2], distance, milkyWay.dust.perPc, milkyWay.dust.scaleHeightPc);
        if (v < 9 - 1e-6) generatedTooBright++;
      }
    }
    expect(real).toBeGreaterThan(100);
    expect(generatedTooBright).toBe(0);
    // Without real stars, the cells regenerate with only the catalogue's own limit (V 8).
    field.setRealStars(null);
    for (let frame = 0; frame < 50; frame++) field.update(camera, new Vector3(), 8, 50);
    let realAfter = 0;
    for (let slot = 0; slot < 65_536; slot++) if (field.describe(slot)?.kind === "real") realAfter++;
    expect(realAfter).toBe(0);
    field.dispose();
  }, 60_000);

  it("numbers real stars after the generated ones in a cell", () => {
    // Generated stars never reach MAX_CELL_STARS places, so real ones (from there up) cannot collide.
    const cell = { level: 12, i: 8150, j: 0, k: 0 };
    expect(generateCell(milkyWay, cell).every((star) => star.index < MAX_CELL_STARS)).toBe(true);
  });
});
