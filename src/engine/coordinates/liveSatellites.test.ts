import { afterEach, describe, expect, it } from "vitest";
import { Quaternion, Vector3 } from "three";
import type { SpacecraftElements } from "../../types/celestial";
import { celestialObjects } from "../../data/catalog";
import { spacecraftObjects, spacecraftProfiles } from "../../data/spacecraft";
import { imageryFor } from "../../data/imagery";
import { positionModelAt } from "../ephemeris/positionModel";
import { modeledPositionsKm } from "./CoordinateSystem";
import { earthOrientationAt } from "./EarthOrientation";
import { clearLiveElements, liveEarthFixedKm, liveElementsAt, liveGeodetic, registerLiveElements } from "./liveSatellites";

/** Test fixture: ISS elements CelesTrak published for epoch 2026-11-30 21:04 UTC (recorded for tests). */
const ISS: SpacecraftElements = {
  noradCatalogId: 25544, objectName: "ISS (ZARYA)", epochMs: Date.parse("2026-11-30T21:04:01.149312Z"), stale: false,
  source: { provider: "CelesTrak", url: "https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=json", retrievedAt: "2026-12-01T04:43:30Z" },
  omm: {
    OBJECT_NAME: "ISS (ZARYA)", OBJECT_ID: "1998-067A", EPOCH: "2026-11-30T21:04:01.149312", MEAN_MOTION: 15.49664959,
    ECCENTRICITY: 0.00074238, INCLINATION: 51.631, RA_OF_ASC_NODE: 195.161, ARG_OF_PERICENTER: 82.3738,
    MEAN_ANOMALY: 277.8093, NORAD_CAT_ID: 25544, ELEMENT_SET_NO: 999, REV_AT_EPOCH: 59759,
    BSTAR: 8.1087833e-5, MEAN_MOTION_DOT: 4.122e-5, MEAN_MOTION_DDOT: 0,
  },
};
const EPOCH = "2026-01-01T00:00:00.000Z";
const DAY = 86_400_000;
const DEG = Math.PI / 180;
const daysAt = (utcMs: number) => (utcMs - Date.parse(EPOCH)) / DAY;
const iss = celestialObjects.find(({ id }) => id === "iss")!;

afterEach(() => clearLiveElements());

describe("live spacecraft in the Solar System view", () => {
  it("lists every tracked spacecraft in the catalogue with a profile and an honest imagery note", () => {
    for (const craft of spacecraftObjects) {
      expect(celestialObjects.some(({ id }) => id === craft.id)).toBe(true);
      expect(craft.parentId).toBe("earth");
      expect(spacecraftProfiles[craft.id as keyof typeof spacecraftProfiles].liveId).toBe(craft.id);
      expect(imageryFor(craft.id).missing.join(" ")).toMatch(/illustrative|marker/i);
    }
  });

  it("propagates registered elements to a real orbit and ignores them once too old", async () => {
    await registerLiveElements("iss", ISS);
    const at = ISS.epochMs + 9 * 3_600_000;
    const fixed = liveEarthFixedKm("iss", at)!;
    expect(fixed.length()).toBeGreaterThan(6780);
    expect(fixed.length()).toBeLessThan(6820);
    const geodetic = liveGeodetic("iss", at)!;
    expect(geodetic.altitudeKm).toBeGreaterThan(400);
    expect(geodetic.altitudeKm).toBeLessThan(450);
    expect(Math.abs(geodetic.latitudeDeg)).toBeLessThan(52);
    expect(liveElementsAt("iss", ISS.epochMs + 15 * DAY)).toBeNull();
    expect(liveEarthFixedKm("iss", ISS.epochMs + 15 * DAY)).toBeNull();
  });

  it("puts the live spacecraft over its ground point on the globe as drawn", async () => {
    await registerLiveElements("iss", ISS);
    for (const hours of [2, 9, 30]) {
      const utcMs = ISS.epochMs + hours * 3_600_000;
      const positions = modeledPositionsKm(celestialObjects.filter(({ id }) => ["sun", "earth", "iss"].includes(id)), daysAt(utcMs), EPOCH);
      const earth = positions.get("earth")!, station = positions.get("iss")!;
      const relative = new Vector3(station.x - earth.x, station.y - earth.y, station.z - earth.z);
      // Undo the globe's rotation (pole × sidereal spin) to get Earth-fixed axes.
      const orientation = earthOrientationAt(utcMs, new Vector3(-earth.x, -earth.y, -earth.z));
      const globe = orientation.poleRotation.clone().multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), orientation.spinRadians));
      const fixed = relative.applyQuaternion(globe.invert()).normalize();
      const { latitudeDeg, longitudeDeg } = liveGeodetic("iss", utcMs)!;
      const ground = new Vector3(Math.cos(latitudeDeg * DEG) * Math.cos(longitudeDeg * DEG), Math.sin(latitudeDeg * DEG), -Math.cos(latitudeDeg * DEG) * Math.sin(longitudeDeg * DEG));
      // Geodetic and geocentric latitude differ by at most 0.19°.
      expect(fixed.dot(ground)).toBeGreaterThan(Math.cos(0.25 * DEG));
    }
  });

  it("falls back to the labelled illustrative orbit without live elements", () => {
    const utcMs = ISS.epochMs;
    const positions = modeledPositionsKm(celestialObjects.filter(({ id }) => ["sun", "earth", "iss"].includes(id)), daysAt(utcMs), EPOCH);
    const earth = positions.get("earth")!, station = positions.get("iss")!;
    expect(Math.hypot(station.x - earth.x, station.y - earth.y, station.z - earth.z)).toBeCloseTo(iss.semiMajorAxisKm, 3);
    expect(positionModelAt(iss, utcMs).caption).toBe("Modeled circular orbit");
  });

  it("labels live positions with their source and epoch", async () => {
    await registerLiveElements("iss", ISS);
    const status = positionModelAt(iss, ISS.epochMs + 3_600_000);
    expect(status.caption).toBe("Live orbit (SGP4)");
    expect(status.detail).toContain("CelesTrak, epoch 2026-11-30 21:04 UTC");
  });
});
