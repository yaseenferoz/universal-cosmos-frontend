import { describe, expect, it } from "vitest";
import { ECLIPSE_2027_ELEMENTS, ECLIPSE_2027_PLACES } from "../../data/eclipses/eclipse2027";
import { localCircumstances } from "./besselian";
import { ECLIPSE_DELTA_T_SECONDS } from "./eclipseShadow";
import {
  eclipseSkyAt, enu, horizontalOf, limitingMagnitude, planetsAt, precessFromJ2000, skyBrightness, skyObjects,
  stereographic, sunRadiusDeg, viewBasis,
} from "./eclipseSky";

const LUXOR = ECLIPSE_2027_PLACES.find((place) => place.id === "luxor")!;
const at = (iso: string) => Date.parse(iso);

describe("the eclipse sky", () => {
  it("precesses J2000 coordinates as Meeus does (example 21.b, θ Persei to 2028 Nov 13.19 TD)", () => {
    // JDE 2462088.69, as the UTC instant whose TT is that (TT − UTC = 69.184 s in this app).
    const utcMs = (2462088.69 - 2440587.5) * 86_400_000 - 69_184;
    const result = precessFromJ2000(41.054063, 49.22775, utcMs);
    expect(result.raDeg).toBeCloseTo(41.547214, 4);
    expect(result.decDeg).toBeCloseTo(49.348483, 4);
  });

  it("puts the celestial pole at the observer's latitude, due north", () => {
    const pole = horizontalOf(0, 90, LUXOR.latDeg, LUXOR.lonDeg, at("2027-08-02T10:00:00Z"));
    expect(pole.altitudeDeg).toBeCloseTo(LUXOR.latDeg, 6);
    expect(Math.min(pole.azimuthDeg, 360 - pole.azimuthDeg)).toBeLessThan(1e-6);
  });

  it("shows Luxor's totality with the Sun 82° up and the Moon's disc 1.079 times the Sun's", () => {
    const max = localCircumstances(ECLIPSE_2027_ELEMENTS, ECLIPSE_DELTA_T_SECONDS, LUXOR.latDeg, LUXOR.lonDeg)!.maximumMs;
    const sky = eclipseSkyAt(ECLIPSE_2027_ELEMENTS, ECLIPSE_DELTA_T_SECONDS, max, LUXOR.latDeg, LUXOR.lonDeg);
    expect(sky.total).toBe(true);
    expect(sky.obscuration).toBe(1);
    expect(sky.sunAltitudeDeg).toBeCloseTo(81.8, 0);
    expect(sky.moonRadius).toBeCloseTo(1.079, 2);
    // Apparent solar radius on 2 August (Earth 1.0149 AU from the Sun): 15.76′.
    expect(sky.sunRadiusDeg * 60).toBeCloseTo(15.76, 1);
    expect(Math.hypot(sky.moonX, sky.moonY)).toBeCloseTo(sky.separation, 9);
  });

  it("brings the Moon in from the Sun's west and takes it off to the east", () => {
    const pa = (iso: string) => {
      const sky = eclipseSkyAt(ECLIPSE_2027_ELEMENTS, ECLIPSE_DELTA_T_SECONDS, at(iso), LUXOR.latDeg, LUXOR.lonDeg);
      return ((sky.positionAngle * 180) / Math.PI + 360) % 360;
    };
    expect(Math.abs(pa("2027-08-02T09:20:00Z") - 270)).toBeLessThan(90);
    expect(Math.abs(pa("2027-08-02T10:50:00Z") - 90)).toBeLessThan(90);
  });

  it("gives the Sun its place outside the elements' window, with no eclipse", () => {
    const sky = eclipseSkyAt(ECLIPSE_2027_ELEMENTS, ECLIPSE_DELTA_T_SECONDS, at("2027-08-03T10:05:00Z"), LUXOR.latDeg, LUXOR.lonDeg);
    expect(sky.eclipsed).toBe(false);
    expect(sky.sunAltitudeDeg).toBeCloseTo(81.5, 0);
  });

  it("lists Venus, Mercury and Jupiter near the Sun, brightest first, from the app's ephemeris", () => {
    const utcMs = at("2027-08-02T10:05:00Z");
    const planets = planetsAt(utcMs);
    expect(planets.map((planet) => planet.id)).toEqual(["mercury", "venus", "mars", "jupiter", "saturn"]);
    const venus = planets.find((planet) => planet.id === "venus")!;
    expect(venus.magnitude).toBeGreaterThan(-4.6);
    expect(venus.magnitude).toBeLessThan(-3.6);
    const objects = skyObjects(utcMs, LUXOR.latDeg, LUXOR.lonDeg);
    expect(objects[0].id).toBe("venus");
    for (let i = 1; i < objects.length; i++) expect(objects[i].magnitude).toBeGreaterThanOrEqual(objects[i - 1].magnitude);
    expect(objects.every((object) => object.altitudeDeg > -1)).toBe(true);
    // At maximum (Sun 82° up): Venus 2.8° from the Sun, nine days before it passes behind it;
    // Mercury 10° and Jupiter 22° away.
    const sun = eclipseSkyAt(ECLIPSE_2027_ELEMENTS, ECLIPSE_DELTA_T_SECONDS, utcMs, LUXOR.latDeg, LUXOR.lonDeg);
    const separation = (a: { altitudeDeg: number; azimuthDeg: number }) => {
      const p = enu(a.altitudeDeg, a.azimuthDeg), s = enu(sun.sunAltitudeDeg, sun.sunAzimuthDeg);
      return (Math.acos(p[0] * s[0] + p[1] * s[1] + p[2] * s[2]) * 180) / Math.PI;
    };
    expect(separation(objects.find((object) => object.id === "venus")!)).toBeCloseTo(2.8, 0);
    expect(separation(objects.find((object) => object.id === "mercury")!)).toBeCloseTo(10, 0);
    expect(separation(objects.find((object) => object.id === "jupiter")!)).toBeCloseTo(21.6, 0);
  });

  it("projects the view's centre to the middle and keeps the zenith up", () => {
    const basis = viewBasis(40, 135);
    const centre = stereographic(enu(40, 135), basis)!;
    expect(Math.hypot(centre.x, centre.y)).toBeLessThan(1e-12);
    expect(stereographic(enu(60, 135), basis)!.y).toBeGreaterThan(0);
    // Facing south-east, east is to the left.
    expect(stereographic(enu(40, 120), basis)!.x).toBeLessThan(0);
    expect(stereographic(enu(-40, 315), basis)).toBeNull();
    // Overhead there is no zenith direction: north is up.
    const up = viewBasis(90, 0).up;
    expect(Math.abs(up[0]) + Math.abs(up[1] - 1) + Math.abs(up[2])).toBeLessThan(1e-12);
  });

  it("darkens the illustrative sky with coverage and lets more stars through", () => {
    expect(skyBrightness(0, false)).toBe(1);
    expect(skyBrightness(0.99, false)).toBeLessThan(skyBrightness(0.5, false));
    expect(skyBrightness(1, true)).toBeLessThan(skyBrightness(0.999, false));
    expect(limitingMagnitude(1)).toBe(-5);
    expect(limitingMagnitude(skyBrightness(1, true))).toBeGreaterThan(1.5);
    expect(sunRadiusDeg(at("2027-01-03T00:00:00Z"))).toBeGreaterThan(sunRadiusDeg(at("2027-07-05T00:00:00Z")));
  });
});
