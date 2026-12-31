import { describe, expect, it } from "vitest";
import { ECLIPSE_2027_ELEMENTS as E, ECLIPSE_2027_PLACES, ECLIPSE_2027_PUBLISHED } from "../../data/eclipses/eclipse2027";
import {
  besselianTime, centralPoint, coveredFraction, discsFor, limitPoint, localCircumstances,
  observerShadow, shadowContacts, totalityPath, utcAt,
} from "./besselian";

const DT = E.publishedDeltaTSeconds;

/** "35 28.6N 003 49.1E" → degrees, as NASA prints them. */
function coordinates(text: string): { latDeg: number; lonDeg: number } {
  const [latD, latM, lonD, lonM] = text.trim().split(/\s+/);
  const lat = (Number(latD) + Number(latM.slice(0, -1)) / 60) * (latM.endsWith("S") ? -1 : 1);
  const lon = (Number(lonD) + Number(lonM.slice(0, -1)) / 60) * (lonM.endsWith("W") ? -1 : 1);
  return { latDeg: lat, lonDeg: lon };
}

/** Distance between two nearby points, km. */
function km(a: { latDeg: number; lonDeg: number }, b: { latDeg: number; lonDeg: number }): number {
  const dLat = (a.latDeg - b.latDeg) * 110.9;
  const dLon = (a.lonDeg - b.lonDeg) * 111.3 * Math.cos(((a.latDeg + b.latDeg) / 2) * Math.PI / 180);
  return Math.hypot(dLat, dLon);
}

/** Rows of NASA's path table (UT; northern, southern and central coordinates; Sun altitude; width; duration). */
const TABLE = [
  ["08:30", "33 51.7N 027 04.0W", "32 16.4N 024 52.3W", "33 05.1N 025 54.2W", 18, 222, "03m51.1s"],
  ["08:50", "36 48.9N 003 38.2W", "34 40.2N 003 10.2W", "35 44.6N 003 22.9W", 40, 238, "04m59.1s"],
  ["09:10", "35 49.9N 010 01.5E", "33 37.2N 009 40.4E", "34 43.4N 009 51.5E", 55, 247, "05m41.5s"],
  ["09:30", "33 18.7N 020 08.3E", "31 10.2N 019 13.6E", "32 14.4N 019 41.0E", 67, 253, "06m08.5s"],
  ["09:50", "29 51.2N 028 12.3E", "27 50.6N 026 54.8E", "28 50.9N 027 33.4E", 77, 256, "06m21.6s"],
  ["10:00", "27 51.4N 031 44.0E", "25 55.3N 030 18.2E", "26 53.3N 031 00.8E", 81, 257, "06m23.2s"],
  ["10:10", "25 42.2N 035 01.9E", "23 50.8N 033 29.5E", "24 46.5N 034 15.4E", 81, 258, "06m21.8s"],
  ["10:30", "20 57.0N 041 13.6E", "19 15.0N 039 31.5E", "20 06.1N 040 22.2E", 74, 259, "06m10.5s"],
  ["10:50", "15 34.0N 047 23.5E", "14 00.8N 045 35.0E", "14 47.6N 046 28.8E", 64, 258, "05m48.7s"],
  ["11:10", "09 21.8N 054 21.9E", "07 57.0N 052 28.0E", "08 39.7N 053 24.4E", 51, 255, "05m16.6s"],
  ["11:30", "01 43.4N 064 02.9E", "00 28.7N 061 59.1E", "01 06.5N 063 00.3E", 35, 245, "04m32.1s"],
  ["11:44", "06 08.3S 077 16.4E", "07 02.8S 074 30.8E", "06 34.5S 075 51.1E", 17, 226, "03m44.2s"],
] as const;

const at = (hhmm: string) => besselianTime(E, Date.parse(`2027-08-02T${hhmm}:00Z`), DT);
const seconds = (text: string) => Number(text.slice(0, 2)) * 60 + Number(text.slice(3, -1));

describe("Besselian elements of the 2 August 2027 eclipse against NASA's tables", () => {
  it("reproduces the published gamma and greatest eclipse", () => {
    const ge = ECLIPSE_2027_PUBLISHED.greatestEclipse;
    const t = besselianTime(E, Date.parse(ge.utc), DT);
    const x = E.x[0] + E.x[1] * t, y = E.y[0] + E.y[1] * t;
    expect(Math.hypot(x, y)).toBeCloseTo(ECLIPSE_2027_PUBLISHED.gamma, 3);
    const point = centralPoint(E, t, DT)!;
    expect(km(point, ge)).toBeLessThan(1);
  });

  it("puts the central line within 1 km of every tabulated point", () => {
    for (const [time, , , central] of TABLE) expect(km(centralPoint(E, at(time), DT)!, coordinates(central))).toBeLessThan(1);
  });

  it("puts both limits of totality within 2 km of the table", () => {
    for (const [time, north, south] of TABLE) {
      expect(km(limitPoint(E, at(time), DT, 1)!, coordinates(north))).toBeLessThan(2);
      expect(km(limitPoint(E, at(time), DT, -1)!, coordinates(south))).toBeLessThan(2);
    }
  });

  it("gives the tabulated central durations and Sun altitudes", () => {
    for (const [time, , , central, altitude, , duration] of TABLE) {
      const place = coordinates(central);
      const local = localCircumstances(E, DT, place.latDeg, place.lonDeg)!;
      expect(Math.abs(local.durationS - seconds(duration))).toBeLessThan(1);
      expect(Math.abs(local.sunAltitudeDeg - altitude)).toBeLessThan(1);
      // Maximum on the central line is the tabulated instant.
      expect(Math.abs(local.maximumMs - Date.parse(`2027-08-02T${time}:00Z`))).toBeLessThan(2000);
    }
  });

  it("finds the greatest duration, 6 min 23 s near Sohag", () => {
    const gd = ECLIPSE_2027_PUBLISHED.greatestDuration;
    const local = localCircumstances(E, DT, gd.latDeg, gd.lonDeg)!;
    expect(Math.abs(local.durationS - gd.durationS)).toBeLessThan(1.5);
    expect(local.ratio).toBeCloseTo(1.079, 3);
  });

  it("brackets totality with the partial phase, and the limits have no totality", () => {
    const luxor = ECLIPSE_2027_PLACES.find((place) => place.id === "luxor")!;
    const local = localCircumstances(E, DT, luxor.latDeg, luxor.lonDeg)!;
    expect(local.partialStartMs!).toBeLessThan(local.totalStartMs!);
    expect(local.totalStartMs!).toBeLessThan(local.maximumMs);
    expect(local.maximumMs).toBeLessThan(local.totalEndMs!);
    expect(local.totalEndMs!).toBeLessThan(local.partialEndMs!);
    expect(local.durationS).toBeGreaterThan(6 * 60);
    // 2 km outside the northern limit at 10:00 there is no totality; 2 km inside there is.
    const limit = coordinates(TABLE[5][1]);
    expect(localCircumstances(E, DT, limit.latDeg + 0.02, limit.lonDeg)!.durationS).toBe(0);
    expect(localCircumstances(E, DT, limit.latDeg - 0.02, limit.lonDeg)!.durationS).toBeGreaterThan(0);
  });

  it("sees totality from the places on the path and not from Seville, Cairo or Aswan", () => {
    for (const place of ECLIPSE_2027_PLACES) {
      const local = localCircumstances(E, DT, place.latDeg, place.lonDeg);
      expect(local, place.name).not.toBeNull();
      const outside = ["seville", "cairo", "aswan"].includes(place.id);
      expect(local!.durationS > 0, place.name).toBe(!outside);
      if (outside) expect(local!.obscuration).toBeGreaterThan(0.9);
    }
  });

  it("starts and ends the umbra's track at the tabulated sunrise and sunset limits", () => {
    const contacts = shadowContacts(E);
    // The table's first row with the umbra on the ground is 08:26 UT; its last 11:48 UT.
    expect(utcAt(E, contacts.umbra![0], DT)).toBeLessThan(Date.parse("2027-08-02T08:26:00Z"));
    expect(utcAt(E, contacts.umbra![1], DT)).toBeGreaterThan(Date.parse("2027-08-02T11:48:00Z"));
    expect(contacts.penumbra![0]).toBeLessThan(contacts.umbra![0]);
    expect(contacts.penumbra![1]).toBeGreaterThan(contacts.umbra![1]);
    const path = totalityPath(E, DT, 60);
    expect(path.central.filter(Boolean).length).toBeGreaterThan(190);
  });
});

describe("eclipse discs", () => {
  it("covers a disc's area exactly", () => {
    expect(coveredFraction(1.07, 0)).toBe(1);
    expect(coveredFraction(0.5, 0)).toBeCloseTo(0.25, 12);
    expect(coveredFraction(1, 2.01)).toBe(0);
    // Two equal discs whose centres are one radius apart overlap by 39.1 %.
    expect(coveredFraction(1, 1)).toBeCloseTo((2 * Math.PI / 3 - Math.sqrt(3) / 2) / Math.PI, 12);
  });

  it("sizes the Moon from the cones: 1.079 Suns at greatest eclipse, centred on the central line", () => {
    const ge = ECLIPSE_2027_PUBLISHED.greatestEclipse;
    const t = besselianTime(E, Date.parse(ge.utc), DT);
    const centre = centralPoint(E, t, DT)!;
    const discs = discsFor(observerShadow(E, t, DT, centre.latDeg, centre.lonDeg));
    expect(discs.moonRadius).toBeCloseTo(1.079, 3);
    expect(discs.separation).toBeLessThan(0.002);
  });
});
