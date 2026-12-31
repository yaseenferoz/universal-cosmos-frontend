import { describe, expect, it } from "vitest";
import { ATMOSPHERE_PROFILES, buildAtmosphere } from "./atmosphere";
import { descentPlanFor, type BodyParameters } from "./plans";
import { DescentPlayback } from "./playback";
import { rockyDescentProfile } from "../../stars/rockyAtmospheres";
import { simulateDescent, type DescentTrajectory } from "./simulate";

const BODIES: Record<string, BodyParameters> = {
  moon: { id: "moon", gmM3s2: 4.9048695e12, radiusM: 1_737_400, rotationRadS: 2.6617e-6 },
  mars: { id: "mars", gmM3s2: 4.282837e13, radiusM: 3_389_500, rotationRadS: 7.088e-5 },
  venus: { id: "venus", gmM3s2: 3.24859e14, radiusM: 6_051_800, rotationRadS: -2.99e-7 },
  titan: { id: "titan", gmM3s2: 8.978e12, radiusM: 2_574_730, rotationRadS: 4.56e-6 },
  earth: { id: "earth", gmM3s2: 3.986004418e14, radiusM: 6_371_000, rotationRadS: 7.292e-5 },
  jupiter: { id: "jupiter", gmM3s2: 1.26686534e17, radiusM: 71_492_000, rotationRadS: 1.7585e-4 },
  ceres: { id: "ceres", gmM3s2: 6.26325e10, radiusM: 469_700, rotationRadS: 1.923e-4 },
  // An airless rocky exoplanet of 1.5 Earth radii and 4 Earth masses (g ≈ 17 m/s²).
  "super-earth": { id: "exoplanet:test", gmM3s2: 4 * 3.986004418e14, radiusM: 1.5 * 6_371_000, rotationRadS: 7.27e-5 },
};

function fly(id: string, finalAltitudeM = 1.7, elevationM = 0): DescentTrajectory {
  const body = BODIES[id];
  return simulateDescent(descentPlanFor(body), body, { elevationM, finalAltitudeM });
}

const last = (t: DescentTrajectory) => t.samples[t.samples.length - 1];
const g0 = 9.80665;

describe("hydrostatic atmospheres", () => {
  it("reproduce measured surface densities and pressures aloft", () => {
    const venus = buildAtmosphere(ATMOSPHERE_PROFILES.venus, BODIES.venus.gmM3s2, BODIES.venus.radiusM, 120_000);
    expect(venus.density(0)).toBeGreaterThan(60);
    expect(venus.density(0)).toBeLessThan(70);
    // VIRA: about 1 bar near 50 km.
    expect(venus.pressure(50_000) / 1e5).toBeGreaterThan(0.8);
    expect(venus.pressure(50_000) / 1e5).toBeLessThan(1.3);
    const titan = buildAtmosphere(ATMOSPHERE_PROFILES.titan, BODIES.titan.gmM3s2, BODIES.titan.radiusM, 1_300_000);
    expect(titan.density(0)).toBeGreaterThan(5);
    expect(titan.density(0)).toBeLessThan(5.7);
    const earth = buildAtmosphere(ATMOSPHERE_PROFILES.earth, BODIES.earth.gmM3s2, BODIES.earth.radiusM, 120_000);
    expect(earth.density(0)).toBeCloseTo(1.225, 2);
    // Standard atmosphere: 22.6 kPa at 11 km, 5.47 kPa at 20 km.
    expect(earth.pressure(11_000)).toBeGreaterThan(22_000);
    expect(earth.pressure(11_000)).toBeLessThan(23_200);
    expect(earth.pressure(20_000)).toBeGreaterThan(5_300);
    expect(earth.pressure(20_000)).toBeLessThan(5_650);
    expect(earth.speedOfSound(0)).toBeCloseTo(340.3, 0);
  });

  it("extends below the datum for low sites", () => {
    const mars = buildAtmosphere(ATMOSPHERE_PROFILES.mars, BODIES.mars.gmM3s2, BODIES.mars.radiusM, 140_000);
    // Hellas, about 7 km down: roughly twice the datum pressure.
    expect(mars.pressure(-7000) / mars.pressure(0)).toBeGreaterThan(1.6);
    expect(mars.pressure(-7000) / mars.pressure(0)).toBeLessThan(2.1);
  });
});

describe("descents flown as physics", () => {
  it("Mars: about seven minutes, parachute near 10 km, a sky-crane touchdown", () => {
    const t = fly("mars");
    // Perseverance: about 400 s from entry interface to touchdown.
    expect(t.durationS).toBeGreaterThan(380);
    expect(t.durationS).toBeLessThan(450);
    const chute = t.stages.find((s) => s.kind === "parachute")!;
    const atChute = t.samples.find((s) => s.t >= chute.startT)!;
    expect(atChute.altitudeM).toBeGreaterThan(7000);
    expect(atChute.altitudeM).toBeLessThan(15_000);
    expect(t.peakAccelMs2 / g0).toBeGreaterThan(8);
    expect(t.peakAccelMs2 / g0).toBeLessThan(15);
    expect(Math.abs(last(t).verticalMs)).toBeLessThan(1);
    expect(Math.abs(last(t).rangeM)).toBeLessThan(1);
  });

  it("Venus: a crushing entry and a slow fall through the clouds", () => {
    const t = fly("venus");
    expect(t.peakAccelMs2 / g0).toBeGreaterThan(100);
    expect(t.durationS / 60).toBeGreaterThan(45);
    expect(t.durationS / 60).toBeLessThan(80);
    expect(-last(t).verticalMs).toBeGreaterThan(6);
    expect(-last(t).verticalMs).toBeLessThan(9);
  });

  it("Titan: hours under parachutes, landing at walking pace", () => {
    const t = fly("titan");
    expect(t.durationS / 3600).toBeGreaterThan(2);
    expect(t.durationS / 3600).toBeLessThan(2.8);
    expect(-last(t).verticalMs).toBeGreaterThan(4);
    expect(-last(t).verticalMs).toBeLessThan(6);
  });

  it("Earth: a Soyuz return with a soft landing, the main canopy opening gently", () => {
    const t = fly("earth");
    // Peak includes the parachute openings: a reefed main canopy keeps them to a few g.
    expect(t.peakAccelMs2 / g0).toBeGreaterThan(3);
    expect(t.peakAccelMs2 / g0).toBeLessThan(6);
    expect(t.durationS / 60).toBeGreaterThan(18);
    expect(t.durationS / 60).toBeLessThan(30);
    expect(-last(t).verticalMs).toBeLessThan(2);
  });

  it("Moon: an Apollo powered descent from 15 km", () => {
    const t = fly("moon");
    expect(t.entrySpeedMs).toBeNull();
    expect(t.samples[0].horizontalMs).toBeGreaterThan(1650);
    expect(t.samples[0].horizontalMs).toBeLessThan(1720);
    expect(t.samples[0].rangeM / 1000).toBeGreaterThan(380);
    expect(t.samples[0].rangeM / 1000).toBeLessThan(560);
    expect(t.durationS).toBeGreaterThan(600);
    expect(t.durationS).toBeLessThan(800);
    expect(Math.abs(last(t).verticalMs)).toBeLessThan(1.05);
  });

  it("small worlds scale the descent down", () => {
    const moon = fly("moon"), ceres = fly("ceres");
    expect(ceres.samples[0].altitudeM).toBeLessThan(moon.samples[0].altitudeM);
    expect(ceres.samples[0].horizontalMs).toBeLessThan(moon.samples[0].horizontalMs / 2);
    expect(Math.abs(last(ceres).verticalMs)).toBeLessThan(1);
  });

  it("high-gravity airless worlds brake from a faster orbit but touch down as gently", () => {
    const t = fly("super-earth");
    expect(t.samples[0].horizontalMs).toBeGreaterThan(5000);
    expect(t.peakAccelMs2).toBeGreaterThan(1.5 * 17);
    expect(Math.abs(last(t).verticalMs)).toBeLessThanOrEqual(1);
    expect(Math.abs(last(t).rangeM)).toBeLessThan(1);
  });

  it("Jupiter: the fastest entry, to cloud-top flight", () => {
    const t = fly("jupiter", 25_000);
    expect(t.entrySpeedMs! / 1000).toBeGreaterThan(46);
    expect(t.entrySpeedMs! / 1000).toBeLessThan(49);
    expect(t.peakAccelMs2 / g0).toBeGreaterThan(150);
    expect(t.peakAccelMs2 / g0).toBeLessThan(350);
    expect(last(t).altitudeM).toBeCloseTo(25_000, 0);
  });

  it("rocky exoplanets with air land under parachutes, not with the giant-planet probe", () => {
    const body = BODIES["super-earth"];
    const temperate = descentPlanFor(body, rockyDescentProfile("temperate", 265), true);
    expect(temperate.title).toContain("Soyuz");
    const t = simulateDescent(temperate, body, { elevationM: 0, finalAltitudeM: 1.7 });
    // Faster than Earth's orbit (g ≈ 17 m/s²), the same heat shield, parachutes and landing rockets.
    expect(t.entrySpeedMs! / 1000).toBeGreaterThan(9);
    expect(t.stages.map((s) => s.label)).toContain("Main parachute");
    expect(-last(t).verticalMs).toBeLessThan(2);
    expect(last(t).altitudeM).toBeLessThan(2);

    const greenhouse = descentPlanFor(body, rockyDescentProfile("greenhouse", 330), true);
    expect(greenhouse.title).toContain("Venera");
    const g = simulateDescent(greenhouse, body, { elevationM: 0, finalAltitudeM: 1.7 });
    expect(-last(g).verticalMs).toBeLessThan(15);

    // The same atmosphere over no surface is a giant's envelope: the probe.
    expect(descentPlanFor(body, rockyDescentProfile("temperate", 265)).title).not.toContain("Soyuz");
  });

  it("samples move forward in time and approach the site", () => {
    for (const id of Object.keys(BODIES)) {
      const t = fly(id, id === "jupiter" ? 25_000 : 1.7);
      for (let i = 1; i < t.samples.length; i++) expect(t.samples[i].t).toBeGreaterThanOrEqual(t.samples[i - 1].t);
      expect(t.samples.every((s) => Number.isFinite(s.altitudeM) && Number.isFinite(s.rangeM))).toBe(true);
      expect(t.stages.length).toBeGreaterThan(1);
    }
  });
});

describe("playback", () => {
  it("maps display time onto mission time stage by stage", () => {
    const t = fly("mars"), play = new DescentPlayback(t);
    expect(play.realTimeAt(0)).toBe(0);
    expect(play.realTimeAt(play.displayDurationS)).toBeCloseTo(t.durationS, 6);
    let previous = -1;
    for (let d = 0; d <= play.displayDurationS; d += 0.1) {
      const real = play.realTimeAt(d);
      expect(real).toBeGreaterThanOrEqual(previous);
      previous = real;
    }
    expect(play.timeScaleAt(1)).toBeGreaterThan(1);
    // Touchdown in real time; no stage is ever shown slower than it happened.
    expect(play.timeScaleAt(play.displayDurationS)).toBeCloseTo(1, 6);
    for (let d = 0; d < play.displayDurationS; d += 0.25) expect(play.timeScaleAt(d)).toBeGreaterThanOrEqual(0.999);
    const mid = play.sampleAt(t.durationS / 2);
    expect(mid.t).toBeCloseTo(t.durationS / 2, 6);
  });
});
