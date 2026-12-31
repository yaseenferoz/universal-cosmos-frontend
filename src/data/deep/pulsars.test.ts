import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createDeepSkyCatalog, deepDisplayName, searchDeepSky } from "./deepSky";
import { parseGalaxyFile } from "./galaxies";
import { parseNebulaFile } from "./nebulae";
import {
  characteristicAgeYears, companionText, lightCylinderKm, parsePulsarFile, periodS, spinDownSolarLuminosities, spinSlowdown,
  surfaceFieldGauss, type Pulsar,
} from "./pulsars";

const file: unknown = JSON.parse(readFileSync(new URL("../../../public/deep/pulsars.json", import.meta.url), "utf8"));
const catalog = parsePulsarFile(file);

function pulsar(name: string): Pulsar {
  const found = catalog.pulsars.find((p) => p.names.includes(name));
  if (!found) throw new Error(`${name} is not in the pulsar catalogue`);
  return found;
}

/** Right ascension and declination (degrees) of an engine-axes position. */
function raDec(p: [number, number, number]): [number, number] {
  const obliquity = (23.4392911 * Math.PI) / 180;
  const [x, yEcl, zEcl] = [p[0], -p[2], p[1]];
  const y = yEcl * Math.cos(obliquity) - zEcl * Math.sin(obliquity), z = yEcl * Math.sin(obliquity) + zEcl * Math.cos(obliquity);
  const ra = (Math.atan2(y, x) * 180) / Math.PI;
  return [(ra + 360) % 360, (Math.atan2(z, Math.hypot(x, y)) * 180) / Math.PI];
}

describe("installed pulsar catalogue (ATNF)", () => {
  it("places every catalogued pulsar with a spin and a distance, and accounts for the rest", () => {
    expect(catalog.version).toMatch(/^\d+\.\d+/);
    expect(catalog.pulsars.length).toBeGreaterThan(4000);
    const skipped = Object.values(catalog.skipped).reduce((sum, n) => sum + n, 0);
    expect(catalog.pulsars.length + skipped).toBe(catalog.catalogued);
    // No distance is the electron-density model's 25 kpc ceiling (those are left out).
    expect(catalog.pulsars.filter((p) => p.distanceMethod === "model" && Math.abs(p.distancePc - 25_000) < 1)).toEqual([]);
    for (const p of catalog.pulsars) expect(Math.hypot(...p.position)).toBeCloseTo(p.distancePc, 0);
  });

  it("has the Crab Pulsar where and as it is measured", () => {
    const crab = pulsar("Crab Pulsar");
    expect(crab.names).toContain("PSR B0531+21");
    const [ra, dec] = raDec(crab.position);
    expect(ra).toBeCloseTo(83.633, 2);
    expect(dec).toBeCloseTo(22.0145, 2);
    expect(crab.distancePc).toBe(2000);
    expect(crab.distanceMethod).toBe("independent");
    expect(crab.associations).toContain("SNR:Crab");
    expect(crab.spinHz).toBeCloseTo(29.9469, 3);
    // Standard dipole estimates (ATNF lists 1.26 kyr, 3.79e12 G and 4.5e38 erg/s).
    expect(characteristicAgeYears(crab)).toBeGreaterThan(1200);
    expect(characteristicAgeYears(crab)).toBeLessThan(1300);
    expect(surfaceFieldGauss(crab)! / 1e12).toBeCloseTo(3.79, 1);
    expect(spinDownSolarLuminosities(crab)! * 3.828e33 / 1e38).toBeCloseTo(4.5, 0);
    expect(lightCylinderKm(crab)).toBeCloseTo(1593, -1);
  });

  it("sorts its kinds: millisecond pulsars, magnetars, the slowest and fastest", () => {
    const fastest = catalog.pulsars.reduce((a, b) => (b.spinHz > a.spinHz ? b : a));
    expect(fastest.names).toContain("PSR J1748-2446ad");
    expect(fastest.kind).toBe("millisecond");
    expect(fastest.spinHz).toBeCloseTo(716.36, 1);
    expect(pulsar("SGR J1745-2900").kind).toBe("magnetar");
    expect(pulsar("Vela Pulsar").kind).toBe("radio");
    expect(characteristicAgeYears(pulsar("Vela Pulsar"))! / 1000).toBeCloseTo(11.3, 0);
    expect(periodS(pulsar("PSR J0901-4046"))).toBeCloseTo(75.9, 0);
    expect(catalog.pulsars.filter((p) => p.kind === "millisecond").length).toBeGreaterThan(500);
  });

  it("describes binaries in words, including the Double Pulsar and the planets of Lich", () => {
    const a = pulsar("Double Pulsar A"), b = pulsar("Double Pulsar B");
    expect(a.binaryPeriodDays).toBeCloseTo(b.binaryPeriodDays!, 8);
    expect(a.binaryPeriodDays! * 24).toBeCloseTo(2.454, 2);
    expect(companionText(a)).toBe("another neutron star");
    expect(companionText(pulsar("Lich"))).toMatch(/planet, in a system of three or more/);
  });

  it("slows the drawn spin to at most two turns a second, by powers of ten", () => {
    expect(spinSlowdown({ spinHz: 0.75 })).toBe(1);
    expect(spinSlowdown({ spinHz: 29.95 })).toBe(100);
    expect(spinSlowdown({ spinHz: 716 })).toBe(1000);
    for (const p of catalog.pulsars) expect(p.spinHz / spinSlowdown(p)).toBeLessThanOrEqual(2);
  });

  it("reads the measured pulse widths and the X-ray torus spin axes", () => {
    const crab = pulsar("Crab Pulsar"), vela = pulsar("Vela Pulsar");
    expect(crab.pulseWidth10Ms).toBe(4.7);
    expect(crab.spinAxisSky).toEqual({ positionAngleDeg: 124, inclinationDeg: 61.3 });
    expect(vela.spinAxisSky).toEqual({ positionAngleDeg: 130.63, inclinationDeg: 63.6 });
    expect(catalog.pulsars.filter((p) => p.spinAxisSky).length).toBe(12);
  });
});

describe("pulsar search", () => {
  const bin = readFileSync(new URL("../../../public/deep/galaxies.bin", import.meta.url));
  const meta: unknown = JSON.parse(readFileSync(new URL("../../../public/deep/galaxies.json", import.meta.url), "utf8"));
  const nebulae: unknown = JSON.parse(readFileSync(new URL("../../../public/deep/nebulae.json", import.meta.url), "utf8"));
  const deep = createDeepSkyCatalog(parseGalaxyFile(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength), meta),
    parseNebulaFile(nebulae), undefined, undefined, catalog);
  const names = (query: string, limit = 10) => searchDeepSky(deep, query, limit).map((ref) => deepDisplayName(deep, ref));

  it("lists famous pulsars, magnetars or millisecond pulsars by what they are", () => {
    expect(names("pulsars")[0]).toBe("Crab Pulsar");
    expect(names("pulsars")).toContain("CP 1919");
    expect(searchDeepSky(deep, "magnetars").every((ref) => ref.kind === "pulsar" && catalog.pulsars[ref.index].kind === "magnetar")).toBe(true);
    expect(searchDeepSky(deep, "millisecond pulsars").every((ref) => ref.kind === "pulsar" && catalog.pulsars[ref.index].kind === "millisecond")).toBe(true);
  });

  it("finds a pulsar by its J or B name, with or without PSR", () => {
    expect(names("J0437-4715", 1)).toEqual(["PSR J0437-4715"]);
    expect(names("PSR B1919+21", 1)).toEqual(["CP 1919"]);
    expect(names("B1257+12", 1)).toEqual(["Lich"]);
    expect(names("crab")).toEqual(expect.arrayContaining(["Crab Nebula", "Crab Pulsar"]));
  });
});
