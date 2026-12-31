import { describe, expect, it } from "vitest";
import { ECLIPSE_2027_ELEMENTS as E } from "../../data/eclipses/eclipse2027";
import { besselianTime, coveredFraction, observerShadow } from "./besselian";
import {
  bodyDirection, createEclipseShadowFrame, ECLIPSE_DELTA_T_SECONDS as DT, eclipseShadowAt,
  fundamentalCoordinates, geographicOf,
} from "./eclipseShadow";

describe("the eclipse shadow drawn on the globe", () => {
  it("projects map points onto the fundamental plane as the local circumstances do", () => {
    const frame = createEclipseShadowFrame();
    for (const iso of ["2027-08-02T08:50:00Z", "2027-08-02T10:06:00Z", "2027-08-02T11:30:00Z"]) {
      const utc = Date.parse(iso);
      expect(eclipseShadowAt(utc, frame)).not.toBeNull();
      const t = besselianTime(E, utc, DT);
      for (const [lat, lon] of [[25.69, 32.64], [36.01, -5.6], [-12, 80], [60, -100], [0, 0]]) {
        const plane = fundamentalCoordinates(bodyDirection(lat, lon), frame);
        const observer = observerShadow(E, t, DT, lat, lon);
        expect(frame.x - plane.xi).toBeCloseTo(observer.u, 9);
        expect(frame.y - plane.eta).toBeCloseTo(observer.v, 9);
        expect(plane.zeta).toBeCloseTo(observer.zeta, 9);
      }
    }
  });

  it("darkens Luxor completely during its totality, Moscow slightly and Tokyo not at all", () => {
    const frame = createEclipseShadowFrame();
    eclipseShadowAt(Date.parse("2027-08-02T10:05:00Z"), frame);
    const shade = (lat: number, lon: number) => {
      const p = fundamentalCoordinates(bodyDirection(lat, lon), frame);
      const L1 = frame.l1 - p.zeta * frame.tanF1, L2 = frame.l2 - p.zeta * frame.tanF2;
      const m = Math.hypot(frame.x - p.xi, frame.y - p.eta);
      return coveredFraction((L1 - L2) / (L1 + L2), (2 * m) / (L1 + L2));
    };
    expect(shade(25.6872, 32.6396)).toBe(1);
    expect(shade(55.75, 37.62)).toBeGreaterThan(0);
    expect(shade(55.75, 37.62)).toBeLessThan(0.1);
    expect(shade(35.68, 139.69)).toBe(0);
  });

  it("applies only while the elements do", () => {
    const frame = createEclipseShadowFrame();
    expect(eclipseShadowAt(Date.parse("2027-08-02T06:30:00Z"), frame)).toBeNull();
    expect(eclipseShadowAt(Date.parse("2027-08-02T13:30:00Z"), frame)).toBeNull();
    expect(eclipseShadowAt(Date.parse("2027-08-03T10:00:00Z"), frame)).toBeNull();
    expect(eclipseShadowAt(Number.NaN, frame)).toBeNull();
  });

  it("maps latitude and longitude to the globe's axes and back", () => {
    for (const [lat, lon] of [[25.69, 32.64], [-33.9, 151.2], [0, 179.9], [89, -45]]) {
      const back = geographicOf(bodyDirection(lat, lon));
      expect(back.latDeg).toBeCloseTo(lat, 9);
      expect(back.lonDeg).toBeCloseTo(lon, 9);
    }
    // Greenwich is +X and 90° east is −Z, as the globe's texture is laid out.
    expect(bodyDirection(0, 90).z).toBeCloseTo(-1, 12);
  });
});
