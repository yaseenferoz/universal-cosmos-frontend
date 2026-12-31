import { describe, expect, it } from "vitest";
import { horizontalOf, precessFromJ2000 } from "../eclipse/eclipseSky";
import {
  airmass, altAzOf, discTint, applyMat3, enuOf, equatorialUnit, extinctionMag, horizontalOfJ2000, precessionMatrix, project,
  projectionScale, raDecOf, refractionDeg, skyFrame, unproject, viewAxes,
} from "./skyFrame";

const LUXOR = { lat: 25.6872, lon: 32.6396 };

describe("the observer's sky frame", () => {
  it("precesses J2000 positions as Meeus's rigorous formulae do", () => {
    for (const utc of [Date.UTC(2027, 7, 2, 10), Date.UTC(2050, 0, 1)])
      for (const [ra, dec] of [[101.287, -16.716], [37.955, 89.264], [279.234, 38.784]]) {
        const expected = precessFromJ2000(ra, dec, utc);
        const got = raDecOf(applyMat3(precessionMatrix(utc), equatorialUnit(ra, dec)));
        expect(got.decDeg).toBeCloseTo(expected.decDeg, 6);
        const dRa = ((got.raDeg - expected.raDeg + 540) % 360) - 180;
        expect(dRa * Math.cos((dec * Math.PI) / 180)).toBeCloseTo(0, 5);
      }
  });

  it("gives the same altitude and azimuth as the eclipse sky's hour-angle formula", () => {
    const utc = Date.UTC(2027, 7, 2, 10, 5);
    const frame = skyFrame(utc, LUXOR.lat, LUXOR.lon);
    const sirius = precessFromJ2000(101.287, -16.716, utc);
    const expected = horizontalOf(sirius.raDeg, sirius.decDeg, LUXOR.lat, LUXOR.lon, utc);
    const got = horizontalOfJ2000(frame, equatorialUnit(101.287, -16.716));
    expect(got.altitudeDeg).toBeCloseTo(expected.altitudeDeg, 6);
    expect(got.azimuthDeg).toBeCloseTo(expected.azimuthDeg, 6);
  });

  it("keeps Polaris within a degree of the latitude, to the north, all night", () => {
    for (let hour = 0; hour < 24; hour += 3) {
      const frame = skyFrame(Date.UTC(2026, 11, 29, hour), 51.5, -0.13);
      const polaris = horizontalOfJ2000(frame, equatorialUnit(37.955, 89.264));
      expect(Math.abs(polaris.altitudeDeg - 51.5)).toBeLessThan(1);
      expect(Math.min(polaris.azimuthDeg, 360 - polaris.azimuthDeg)).toBeLessThan(1.5);
    }
  });

  it("projects stereographically and back, with the field's edge at the screen's edge", () => {
    const axes = viewAxes(35, 120);
    const scale = projectionScale(70, 800);
    const centre = project(axes, scale, axes.forward);
    expect(centre?.x).toBeCloseTo(0, 9);
    expect(centre?.y).toBeCloseTo(0, 9);
    const edge = project(axes, scale, enuOf(35, 120 + 35 / Math.cos((35 * Math.PI) / 180)));
    expect(edge).not.toBeNull();
    const up = project(axes, scale, enuOf(70, 120));
    expect(up?.y).toBeCloseTo(400, 6);
    expect(up?.x).toBeCloseTo(0, 6);
    for (const [x, y] of [[120, -40], [-300, 250], [5, 399]]) {
      const back = project(axes, scale, unproject(axes, scale, x, y));
      expect(back?.x).toBeCloseTo(x, 6);
      expect(back?.y).toBeCloseTo(y, 6);
    }
  });

  it("keeps the zenith up the screen and east to the right when facing north", () => {
    const axes = viewAxes(0, 0);
    expect(axes.right).toEqual([1, -0, 0]);
    expect(altAzOf(axes.up).altitudeDeg).toBeCloseTo(90, 9);
  });

  it("refracts about half a degree at the horizon and an arcminute at 45°", () => {
    expect(refractionDeg(0)).toBeGreaterThan(0.46);
    expect(refractionDeg(0)).toBeLessThan(0.5);
    expect(refractionDeg(45) * 60).toBeCloseTo(1, 0);
    expect(refractionDeg(-5)).toBeCloseTo(refractionDeg(-1), 9);
  });

  it("counts one airmass overhead, two at 30° and about 38 at the horizon", () => {
    expect(airmass(90)).toBeCloseTo(1, 3);
    expect(airmass(30)).toBeCloseTo(2, 1);
    expect(airmass(0)).toBeGreaterThan(37);
    expect(airmass(0)).toBeLessThan(39);
    expect(extinctionMag(90)).toBeCloseTo(0, 3);
    expect(extinctionMag(10)).toBeGreaterThan(1);
  });

  it("reddens and dims a disc toward the horizon but leaves it white overhead", () => {
    const zenith = discTint(90);
    zenith.forEach((channel) => expect(channel).toBeCloseTo(1, 4));
    const low = discTint(5), horizon = discTint(0);
    expect(low[0]).toBeGreaterThan(low[1]);
    expect(low[1]).toBeGreaterThan(low[2]);
    expect(horizon[2] / horizon[0]).toBeLessThan(0.15);
    expect(horizon[0]).toBeLessThan(low[0]);
    expect(horizon[0]).toBeGreaterThan(0.2);
  });
});
