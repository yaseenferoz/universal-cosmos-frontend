import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import index from "../../data/generated/spacecraftTrajectories.json";
import { deepSpacecraftObjects } from "../../data/deepSpacecraft";
import type { Cartesian } from "../coordinates/CoordinateSystem";
import { heliocentricEclipticKm } from "./analyticEphemeris";
import {
  segmentStateKm,
  segmentWeight,
  setSpacecraftTrajectories,
  subscribeSpacecraftTrajectories,
  trajectoriesLoaded,
  trajectoryCovers,
  trajectoryEclipticKm,
  trajectoryEncounters,
  trajectoryPathTimes,
  trajectoryPhaseAt,
  trajectoryRecord,
  trajectorySpeedKmS,
  type TrajectoryCenter,
} from "./spacecraftTrajectories";

const KM_PER_AU = 149_597_870.7;
const tdb = (iso: string) => Date.parse(iso);
const distance = (a: Cartesian, b: Cartesian = { x: 0, y: 0, z: 0 }) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

function loadAsset() {
  const bytes = readFileSync(new URL("../../../public/ephemeris/spacecraft-trajectories.bin", import.meta.url));
  setSpacecraftTrajectories(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
}

describe("deep-space spacecraft trajectories", () => {
  beforeEach(loadAsset);
  afterEach(() => setSpacecraftTrajectories(null));

  it("covers every deep-space craft, relative to its catalog parent, within tolerance on held-out Horizons states", () => {
    for (const craft of deepSpacecraftObjects) {
      const record = trajectoryRecord(craft.id);
      expect(record, craft.id).toBeDefined();
      expect(record!.parentFrame, craft.id).toBe(craft.parentId);
      expect(record!.segments[0].center, craft.id).toBe(craft.parentId);
      expect(record!.validation.points, craft.id).toBeGreaterThan(40);
      expect(record!.validation.maxErrorToTolerance, craft.id).toBeLessThan(1);
      // Encounters are in time order and never overlap.
      const encounters = record!.segments.slice(1);
      for (let k = 1; k < encounters.length; k++)
        expect(encounters[k].startTdb, craft.id).toBeGreaterThanOrEqual(encounters[k - 1].stopTdb);
    }
    expect(Object.keys(index.craft).sort()).toEqual(deepSpacecraftObjects.map(({ id }) => id).sort());
  });

  it("rejects an asset of the wrong size", () => {
    expect(() => setSpacecraftTrajectories(new ArrayBuffer(56))).toThrow(/bytes/);
  });

  it("reproduces each stored state exactly at its sample time", () => {
    const segment = trajectoryRecord("parker-solar-probe")!.segments[0];
    const bytes = readFileSync(new URL("../../../public/ephemeris/spacecraft-trajectories.bin", import.meta.url));
    const values = new Float64Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    for (const k of [0, 1, Math.floor(segment.count / 2), segment.count - 1]) {
      const base = (segment.offset + k) * 7;
      const position = { x: 0, y: 0, z: 0 };
      const velocity = { x: 0, y: 0, z: 0 };
      expect(segmentStateKm(segment, values[base], position, velocity)).toBe(true);
      expect(position.x).toBeCloseTo(values[base + 1], 3);
      expect(position.z).toBeCloseTo(values[base + 3], 3);
      expect(velocity.y).toBeCloseTo(values[base + 5], 6);
    }
  });

  it("matches an independent Horizons state: Voyager 1 at 2026-12-11 00:00 TDB, about 172 AU out", () => {
    // Horizons API, target -31, center 500@10, ecliptic J2000, fetched separately from the asset.
    const horizons = { x: -4.824215169856072e9, y: -2.055216594908311e10, z: 1.486978700670105e10 };
    const position = trajectoryEclipticKm("voyager-1", tdb("2026-12-11T00:00:00Z"), heliocentricEclipticKm)!;
    const r = distance(horizons);
    expect(r / KM_PER_AU).toBeCloseTo(172.6, 0);
    // Within the stored tolerance (1e-5 of the distance).
    expect(distance(position, horizons)).toBeLessThan(1e-5 * r);
  });

  it("records the flybys at their published distances from each planet's centre", () => {
    const closest = (id: string, center: TrajectoryCenter) => trajectoryEncounters(id).find((e) => e.center === center)!.distanceKm;
    // NASA/JPL: Voyager 1 at Jupiter 348,890 km and Saturn ~184,300 km; Voyager 2 at Neptune ~29,240 km.
    expect(closest("voyager-1", "jupiter")).toBeGreaterThan(345_000);
    expect(closest("voyager-1", "jupiter")).toBeLessThan(352_000);
    expect(closest("voyager-1", "saturn")).toBeGreaterThan(182_000);
    expect(closest("voyager-1", "saturn")).toBeLessThan(186_500);
    expect(closest("voyager-2", "neptune")).toBeGreaterThan(28_500);
    expect(closest("voyager-2", "neptune")).toBeLessThan(30_000);
    // New Horizons passed ~12,500 km above Pluto's surface (radius 1,188 km).
    expect(closest("new-horizons", "pluto")).toBeGreaterThan(13_000);
    expect(closest("new-horizons", "pluto")).toBeLessThan(14_500);
    // Arrokoth: 3,538 km (Stern et al. 2019). A 14 km/s flyby falls between hourly states, so the
    // minimum must come from the interpolated curve, not the nearest sample.
    expect(closest("new-horizons", "arrokoth")).toBeGreaterThan(3_400);
    expect(closest("new-horizons", "arrokoth")).toBeLessThan(3_700);
  });

  it("draws a flyby relative to the planet as displayed, however far the drawn planet is from the real one", () => {
    const record = trajectoryRecord("voyager-1")!;
    const saturn = record.segments.find((segment) => segment.center === "saturn")!;
    const t = saturn.closestApproach!.tdbMs;
    expect(segmentWeight(saturn, t)).toBe(1);
    // A planet drawn a million km from where Horizons puts it.
    const offset = { x: 4e5, y: -9e5, z: 2e5 };
    const displayed = (center: TrajectoryCenter, tdbMs: number) => {
      const real = heliocentricEclipticKm(center, tdbMs)!;
      return center === "saturn" ? { x: real.x + offset.x, y: real.y + offset.y, z: real.z + offset.z } : real;
    };
    const craft = trajectoryEclipticKm("voyager-1", t, displayed)!;
    const expected = { x: 0, y: 0, z: 0 };
    segmentStateKm(saturn, t, expected);
    const planet = displayed("saturn", t)!;
    expect(distance({ x: craft.x - planet.x, y: craft.y - planet.y, z: craft.z - planet.z }, expected)).toBeLessThan(1e-3);
  });

  it("blends into and out of an encounter smoothly", () => {
    const record = trajectoryRecord("voyager-2")!;
    const uranus = record.segments.find((segment) => segment.center === "uranus")!;
    expect(segmentWeight(uranus, uranus.startTdb - 1)).toBe(0);
    expect(segmentWeight(uranus, uranus.startTdb + uranus.rampIn / 2)).toBeCloseTo(0.5, 6);
    expect(segmentWeight(uranus, uranus.stopTdb + 1)).toBe(0);
    // No jump at the edges of the blend: one second apart, the craft moves at most ~30 km.
    for (const edge of [uranus.startTdb, uranus.startTdb + uranus.rampIn, uranus.stopTdb - uranus.rampOut, uranus.stopTdb]) {
      const a = trajectoryEclipticKm("voyager-2", edge - 1000, heliocentricEclipticKm)!;
      const b = trajectoryEclipticKm("voyager-2", edge + 1000, heliocentricEclipticKm)!;
      expect(distance(a, b)).toBeLessThan(60);
    }
  });

  it("labels each part of the trajectory as mission design, reconstruction or prediction", () => {
    expect(trajectoryCovers("voyager-1", tdb("1977-01-01T00:00:00Z"))).toBe(false);
    expect(trajectoryPhaseAt("voyager-1", tdb("1977-01-01T00:00:00Z"))).toBeNull();
    expect(trajectoryPhaseAt("voyager-1", tdb("1979-03-05T00:00:00Z"))?.kind).toBe("mission-design");
    expect(trajectoryPhaseAt("voyager-1", tdb("1985-01-01T00:00:00Z"))?.kind).toBe("reconstructed");
    expect(trajectoryPhaseAt("voyager-1", tdb("2026-12-11T00:00:00Z"))?.kind).toBe("predicted");
    expect(trajectoryPhaseAt("jwst", tdb("2024-01-01T00:00:00Z"))?.kind).toBe("reconstructed");
    expect(trajectoryCovers("juno-spacecraft", tdb("2014-01-01T00:00:00Z"))).toBe(false);
  });

  it("bridges Parker's gap in Horizons continuously, and labels it as not from Horizons", () => {
    const record = trajectoryRecord("parker-solar-probe")!;
    expect(record.bridges).toHaveLength(1);
    const [gap] = record.bridges!;
    expect(gap.startTdb).toBe(tdb("2026-11-16T00:00:00Z"));
    // The forward two-body orbit lands within ~2,000 km of Horizons' first state after the gap.
    expect(gap.endpointMissKm).toBeLessThan(20_000);
    expect(trajectoryPhaseAt("parker-solar-probe", tdb("2026-12-11T00:00:00Z"))?.kind).toBe("bridged");
    expect(trajectoryPhaseAt("parker-solar-probe", gap.stopTdb + 86_400_000)?.kind).toBe("predicted");
    // Position and speed are continuous where the bridge meets the Horizons states.
    for (const edge of [gap.startTdb, gap.stopTdb]) {
      const a = trajectoryEclipticKm("parker-solar-probe", edge - 1000, heliocentricEclipticKm)!;
      const b = trajectoryEclipticKm("parker-solar-probe", edge + 1000, heliocentricEclipticKm)!;
      const speed = trajectorySpeedKmS("parker-solar-probe", edge, heliocentricEclipticKm)!;
      expect(distance(a, b)).toBeLessThan(2 * speed + 1);
      expect(Math.abs(trajectorySpeedKmS("parker-solar-probe", edge - 120_000, heliocentricEclipticKm)! - speed)).toBeLessThan(0.05);
    }
  });

  it("gives physically plausible distances and speeds", () => {
    // Parker's perihelion of 24 December 2024: ~9.86 solar radii, ~191.7 km/s.
    const perihelion = tdb("2024-12-24T11:53:00Z");
    const parker = trajectoryEclipticKm("parker-solar-probe", perihelion, heliocentricEclipticKm)!;
    expect(distance(parker) / 695_700).toBeGreaterThan(9.7);
    expect(distance(parker) / 695_700).toBeLessThan(10.1);
    expect(trajectorySpeedKmS("parker-solar-probe", perihelion, heliocentricEclipticKm)).toBeGreaterThan(188);
    // JWST stays roughly 1.2–1.8 million km from Earth.
    const jwst = trajectoryEclipticKm("jwst", tdb("2026-06-01T00:00:00Z"), heliocentricEclipticKm)!;
    expect(distance(jwst)).toBeGreaterThan(1.0e6);
    expect(distance(jwst)).toBeLessThan(1.9e6);
    // Juno dives to a few thousand km above the cloud tops (high-latitude perijoves, where Jupiter's
    // oblate surface lies inside its 71,492 km equatorial radius), never below the 66,854 km polar radius.
    const juno = trajectoryRecord("juno-spacecraft")!.segments[0];
    const probe = { x: 0, y: 0, z: 0 };
    let nearest = Infinity;
    for (let t = juno.startTdb; t < juno.stopTdb; t += 600_000) {
      segmentStateKm(juno, t, probe);
      nearest = Math.min(nearest, distance(probe));
    }
    expect(nearest).toBeGreaterThan(66_854);
    expect(nearest).toBeLessThan(80_000);
  });

  it("samples a drawable path: ordered, inside the window and coverage, capped", () => {
    const from = tdb("2016-06-01T00:00:00Z");
    const to = tdb("2017-06-01T00:00:00Z");
    const times = trajectoryPathTimes("juno-spacecraft", from - 1e12, to, 4, 500);
    expect(times.length).toBeLessThanOrEqual(500);
    expect(times[0]).toBe(trajectoryRecord("juno-spacecraft")!.startTdb);
    expect(times[times.length - 1]).toBe(to);
    for (let k = 1; k < times.length; k++) expect(times[k]).toBeGreaterThan(times[k - 1]);
    expect(trajectoryPathTimes("juno-spacecraft", to, from)).toEqual([]);
  });

  it("returns nothing until the samples are installed", () => {
    setSpacecraftTrajectories(null);
    expect(trajectoryEclipticKm("voyager-1", tdb("2000-01-01T00:00:00Z"), heliocentricEclipticKm)).toBeNull();
    expect(trajectoryPathTimes("voyager-1", 0, Date.now())).toEqual([]);
  });

  it("tells subscribers (the information panel) when the samples arrive", () => {
    setSpacecraftTrajectories(null);
    let calls = 0;
    const unsubscribe = subscribeSpacecraftTrajectories(() => calls++);
    loadAsset();
    expect(calls).toBe(1);
    expect(trajectoriesLoaded()).toBe(true);
    unsubscribe();
    setSpacecraftTrajectories(null);
    expect(calls).toBe(1);
  });
});
