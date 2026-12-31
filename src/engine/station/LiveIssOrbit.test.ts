import { describe, expect, it } from "vitest";
import { Vector3 } from "three";
import type { SpacecraftElements } from "../../types/celestial";
import { elementAgeDays, LiveIssOrbit, liveElementsUsable } from "./LiveIssOrbit";
import { nearestDaylightPass } from "./StationOrbit";

/**
 * Test fixture: the ISS elements CelesTrak published for epoch 2026-11-30 21:04 UTC
 * (recorded for tests; the app always fetches current elements).
 */
const elements = (epoch = "2026-11-30T21:04:01.149312"): SpacecraftElements => ({
  noradCatalogId: 25544, objectName: "ISS (ZARYA)", epochMs: Date.parse(`${epoch}Z`), stale: false,
  source: { provider: "CelesTrak", url: "https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=json", retrievedAt: "2026-12-01T04:43:30Z" },
  omm: {
    OBJECT_NAME: "ISS (ZARYA)", OBJECT_ID: "1998-067A", EPOCH: epoch, MEAN_MOTION: 15.49664959,
    ECCENTRICITY: 0.00074238, INCLINATION: 51.631, RA_OF_ASC_NODE: 195.161, ARG_OF_PERICENTER: 82.3738,
    MEAN_ANOMALY: 277.8093, NORAD_CAT_ID: 25544, ELEMENT_SET_NO: 999, REV_AT_EPOCH: 59759,
    BSTAR: 8.1087833e-5, MEAN_MOTION_DOT: 4.122e-5, MEAN_MOTION_DDOT: 0,
  },
});
const START = Date.parse("2026-12-01T06:00:00Z");
const DEG = Math.PI / 180;
/** Earth-fixed unit vector in engine axes (+X lon 0°, +Y north, −Z lon 90°E). */
const earthFixed = (latDeg: number, lonDeg: number) =>
  new Vector3(Math.cos(latDeg * DEG) * Math.cos(lonDeg * DEG), Math.sin(latDeg * DEG), -Math.cos(latDeg * DEG) * Math.sin(lonDeg * DEG));

describe("live ISS orbit (SGP4)", () => {
  it("flies a 92.9-minute orbit 400–450 km up at the published inclination", () => {
    const orbit = new LiveIssOrbit(elements(), START);
    expect(orbit.periodSeconds / 60).toBeCloseTo(1440 / 15.49664959, 6);
    let maxLatitude = 0;
    for (let t = 0; t < orbit.periodSeconds; t += 30) {
      const s = orbit.sample(t);
      // Height above the WGS 84 ellipsoid: highest near the poles, where Earth is 21 km flatter.
      expect(s.altitudeKm).toBeGreaterThan(400);
      expect(s.altitudeKm).toBeLessThan(450);
      // Distance from Earth's centre stays within the orbit's small eccentricity.
      expect(s.radiusKm).toBeGreaterThan(6780);
      expect(s.radiusKm).toBeLessThan(6820);
      maxLatitude = Math.max(maxLatitude, Math.abs(s.latitudeDeg));
      expect(s.utcMs).toBe(START + t * 1000);
    }
    // Geodetic latitude peaks slightly above the 51.6° inclination.
    expect(maxLatitude).toBeGreaterThan(51.4);
    expect(maxLatitude).toBeLessThan(52);
  });

  it("puts the ground point it reports directly below the station", () => {
    const orbit = new LiveIssOrbit(elements(), START);
    for (const t of [0, 600, 1900, 4000]) {
      const s = orbit.sample(t);
      const below = earthFixed(s.latitudeDeg, s.longitudeDeg).applyQuaternion(s.earthOrientation);
      // Geodetic and geocentric latitude differ by at most 0.19°.
      expect(below.y).toBeGreaterThan(Math.cos(0.25 * DEG));
    }
  });

  it("measures progress from the ascending node", () => {
    const orbit = new LiveIssOrbit(elements(), START);
    let previous = orbit.sample(0).latitudeDeg;
    for (let t = 10; t < 2 * orbit.periodSeconds; t += 10) {
      const s = orbit.sample(t);
      if (previous < 0 && s.latitudeDeg >= 0) {
        expect(Math.min(s.progress, 1 - s.progress)).toBeLessThan(0.003);
        return;
      }
      previous = s.latitudeDeg;
    }
    throw new Error("no ascending node found");
  });

  it("points the Sun at its declination for the date", () => {
    for (const [moment, declination] of [["2026-06-21T08:24:00Z", 23.44], ["2026-03-20T14:46:00Z", 0], ["2026-12-21T20:50:00Z", -23.44]] as const) {
      const utc = Date.parse(moment);
      const orbit = new LiveIssOrbit(elements(new Date(utc).toISOString().slice(0, 23)), utc);
      const s = orbit.snapshot;
      const pole = new Vector3(0, 1, 0).applyQuaternion(s.earthOrientation);
      expect(Math.asin(s.sunDirection.dot(pole)) / DEG).toBeCloseTo(declination, 1);
    }
  });

  it("finds a daylight pass over a region with real geometry", () => {
    const orbit = new LiveIssOrbit(elements(), START);
    const time = nearestDaylightPass(orbit, 0, { id: "nile", name: "Nile", latitudeDeg: 26, longitudeDeg: 32 });
    const s = orbit.sample(time);
    expect(s.sunDirection.y).toBeGreaterThanOrEqual(0.1);
    expect(earthFixed(s.latitudeDeg, s.longitudeDeg).dot(earthFixed(26, 32))).toBeGreaterThan(Math.cos(15 * DEG));
  });

  it("uses elements only while they are recent", () => {
    const e = elements();
    expect(elementAgeDays(e, e.epochMs + 36 * 3_600_000)).toBeCloseTo(1.5, 9);
    expect(liveElementsUsable(e, e.epochMs + 10 * 86_400_000)).toBe(true);
    expect(liveElementsUsable(e, e.epochMs + 15 * 86_400_000)).toBe(false);
  });
});
