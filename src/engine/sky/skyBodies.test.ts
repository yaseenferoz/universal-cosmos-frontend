import { describe, expect, it } from "vitest";
import { moonGeocentricKm } from "../ephemeris/moon";
import { utcToTdbMs } from "../ephemeris/time";
import { moonPhaseName, moonWaxing, saturnRingGeometry, solarSystemSky, type SkyBody } from "./skyBodies";
import { applyMat3, eclipticToEquatorial, normalize, skyFrame } from "./skyFrame";
import { heliocentricEclipticKm } from "../ephemeris/analyticEphemeris";

const GREENWICH = { lat: 51.4769, lon: -0.0005 };
const body = (list: SkyBody[], id: string) => {
  const found = list.find((item) => item.id === id);
  if (!found) throw new Error(`no ${id}`);
  return found;
};
const skyAt = (utc: number, lat = GREENWICH.lat, lon = GREENWICH.lon) => solarSystemSky(skyFrame(utc, lat, lon));

describe("the Sun, Moon and planets from the ground", () => {
  it("lists the Sun, the Moon and seven planets with sensible sizes", () => {
    const sky = skyAt(Date.UTC(2026, 11, 29, 20));
    expect(sky.map((item) => item.id)).toEqual(["sun", "moon", "mercury", "venus", "mars", "jupiter", "saturn", "uranus", "neptune"]);
    expect(body(sky, "sun").radiusDeg).toBeCloseTo(0.27, 1);
    expect(body(sky, "moon").radiusDeg).toBeGreaterThan(0.24);
    expect(body(sky, "moon").radiusDeg).toBeLessThan(0.29);
    for (const item of sky) expect(Math.hypot(...item.direction)).toBeCloseTo(1, 9);
  });

  it("shows the Moon full on 14 March 2025, new on 29 March and at first quarter on 6 March", () => {
    expect(body(skyAt(Date.UTC(2025, 2, 14, 6, 55)), "moon").illuminated).toBeGreaterThan(0.995);
    expect(body(skyAt(Date.UTC(2025, 2, 29, 10, 58)), "moon").illuminated).toBeLessThan(0.005);
    const quarter = skyAt(Date.UTC(2025, 2, 6, 16, 32));
    expect(body(quarter, "moon").illuminated).toBeCloseTo(0.5, 1);
    expect(moonWaxing(body(quarter, "moon").direction, body(quarter, "sun").direction)).toBe(true);
    expect(moonPhaseName(0.5, true)).toBe("First quarter");
    expect(moonPhaseName(0.3, false)).toBe("Waning crescent");
    expect(body(skyAt(Date.UTC(2025, 2, 14, 6, 55)), "moon").magnitude).toBeCloseTo(-12.7, 0);
  });

  it("puts the Moon up to a degree lower than seen from Earth's centre (parallax)", () => {
    const utc = Date.UTC(2026, 11, 29, 20);
    const frame = skyFrame(utc, GREENWICH.lat, GREENWICH.lon);
    const moon = body(solarSystemSky(frame), "moon");
    const geo = moonGeocentricKm(utcToTdbMs(utc));
    const geocentric = normalize(eclipticToEquatorial([geo.x, geo.y, geo.z]));
    const topoAlt = Math.asin(applyMat3(frame.toHorizon, moon.direction)[2]) * 180 / Math.PI;
    const geoAlt = Math.asin(applyMat3(frame.toHorizon, geocentric)[2]) * 180 / Math.PI;
    const parallax = Math.asin(6378.137 / moon.distanceKm) * 180 / Math.PI;
    expect(geoAlt - topoAlt).toBeCloseTo(parallax * Math.cos((topoAlt * Math.PI) / 180), 1);
    expect(geoAlt - topoAlt).toBeGreaterThan(0.1);
  });

  it("sees Saturn's rings edge-on at the 23 March 2025 crossing and open near 27° in October 2017", () => {
    const tilt = (utc: number) => {
      const tdb = utcToTdbMs(utc);
      const saturn = heliocentricEclipticKm("saturn", tdb), earth = heliocentricEclipticKm("earth", tdb);
      if (!saturn || !earth) throw new Error("no ephemeris");
      const fromSun = eclipticToEquatorial([saturn.x, saturn.y, saturn.z]);
      const e = eclipticToEquatorial([earth.x, earth.y, earth.z]);
      return saturnRingGeometry(fromSun, [fromSun[0] - e[0], fromSun[1] - e[1], fromSun[2] - e[2]]).tiltDeg;
    };
    expect(Math.abs(tilt(Date.UTC(2025, 2, 23)))).toBeLessThan(0.5);
    expect(tilt(Date.UTC(2017, 9, 16))).toBeGreaterThan(26);
  });

  it("makes Saturn brighter with its rings open than edge-on, and Jupiter about −2.7 at its January 2026 opposition", () => {
    const open = body(skyAt(Date.UTC(2017, 5, 15)), "saturn").magnitude;
    const shut = body(skyAt(Date.UTC(2025, 8, 21)), "saturn").magnitude;
    expect(open).toBeLessThan(0.2);
    expect(shut).toBeGreaterThan(0.4);
    expect(body(skyAt(Date.UTC(2026, 0, 10)), "jupiter").magnitude).toBeCloseTo(-2.7, 0);
    expect(body(skyAt(Date.UTC(2026, 0, 10)), "jupiter").phaseAngleDeg).toBeLessThan(1);
  });
});
