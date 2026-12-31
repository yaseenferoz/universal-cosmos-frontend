import { MathUtils, PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { pulsarGeometry, DEFAULT_INCLINATION_DEG, visibleSurfaceFraction } from "../../data/deep/pulsarGeometry";
import { KM_PER_PC, type Pulsar } from "../../data/deep/pulsars";
import { surfaceTable, SURFACE_TABLE_SIZE } from "./neutronStar";
import { PulsarBeacon, spinAxis, viewScaleKm } from "./pulsarBeacon";
import { dipoleFieldLines } from "./pulsarMagnetosphere";

const base: Pulsar = {
  names: ["Test pulsar"], kind: "radio", position: [1200, -300, 450], distancePc: Math.hypot(1200, -300, 450), distanceMethod: "model",
  spinHz: 29.9, spinDownHzPerS: -3.8e-10, dispersionMeasure: 50, highEnergy: false, radioQuiet: false, associations: [],
  binaryPeriodDays: null, companion: null, orbit: null, glitches: 0, magneticInclinationDeg: 30, impactAngleDeg: 4,
  pulseWidth50Ms: null, pulseWidth10Ms: null, spinAxisSky: null, note: null,
};
const degrees = (a: Vector3, b: Vector3) => MathUtils.radToDeg(Math.acos(Math.min(1, Math.max(-1, a.dot(b)))));
const OBLIQUITY = MathUtils.degToRad(23.4392911);

/** Engine-axis unit vector for J2000 RA/Dec (degrees). */
function engineDirection(raDeg: number, decDeg: number): Vector3 {
  const ra = MathUtils.degToRad(raDeg), dec = MathUtils.degToRad(decDeg);
  const x = Math.cos(dec) * Math.cos(ra), y = Math.cos(dec) * Math.sin(ra), z = Math.sin(dec);
  return new Vector3(x, -y * Math.sin(OBLIQUITY) + z * Math.cos(OBLIQUITY), -(y * Math.cos(OBLIQUITY) + z * Math.sin(OBLIQUITY)));
}

describe("pulsar spin axes", () => {
  it("tilt the spin axis ζ = α + β from the line of sight, so a beam sweeps within β of the Sun", () => {
    const toSun = new Vector3(...base.position).negate().normalize();
    const geometry = pulsarGeometry(base);
    for (const index of [0, 7, 1234]) {
      const spin = spinAxis(base, geometry, index);
      expect(degrees(spin, toSun)).toBeCloseTo(34, 6);
      // The magnetic axis circles the spin axis at α; its closest pass to the Sun's direction is β.
      const e1 = new Vector3().crossVectors(spin, new Vector3(0, 0, 1)).normalize(), e2 = new Vector3().crossVectors(spin, e1);
      let closest = 180;
      for (let k = 0; k < 3600; k++) {
        const theta = (k / 3600) * Math.PI * 2, alpha = MathUtils.degToRad(30);
        const magnetic = spin.clone().multiplyScalar(Math.cos(alpha))
          .addScaledVector(e1, Math.sin(alpha) * Math.cos(theta)).addScaledVector(e2, Math.sin(alpha) * Math.sin(theta));
        closest = Math.min(closest, degrees(magnetic, toSun));
      }
      expect(closest).toBeCloseTo(4, 1);
    }
    const unmeasured = { ...base, magneticInclinationDeg: null, impactAngleDeg: null };
    expect(degrees(spinAxis(unmeasured, pulsarGeometry(unmeasured), 3), toSun)).toBeCloseTo(DEFAULT_INCLINATION_DEG, 6);
  });

  it("points the Crab's axis as its X-ray torus shows: 61.3° from us, position angle 124°", () => {
    const outward = engineDirection(83.633, 22.0145);
    const crab: Pulsar = { ...base, position: outward.clone().multiplyScalar(2000).toArray() as [number, number, number],
      magneticInclinationDeg: null, impactAngleDeg: null, spinAxisSky: { positionAngleDeg: 124, inclinationDeg: 61.3 } };
    const spin = spinAxis(crab, pulsarGeometry(crab), 0);
    expect(degrees(spin, outward.clone().negate())).toBeCloseTo(61.3, 6);
    // Position angle of its projection on the sky, east of north.
    const north = engineDirection(83.633, 22.0145 + 1e-4).sub(outward).normalize();
    const east = engineDirection(83.633 + 1e-4, 22.0145).sub(outward).normalize();
    expect(MathUtils.radToDeg(Math.atan2(spin.dot(east), spin.dot(north)))).toBeCloseTo(124, 2);
  });
});

describe("neutron-star surface light bending", () => {
  it("bends light round the limb: ψ rises from 0 to about 121° seen from afar", () => {
    const { psi, sinThetaMax } = surfaceTable(1e7);
    expect(psi[0]).toBe(0);
    for (let i = 1; i <= SURFACE_TABLE_SIZE; i++) expect(psi[i]).toBeGreaterThan(psi[i - 1]);
    // The grazing ray's point bounds the visible cap: 75.5% of the surface, close to Beloborodov's
    // approximation (visibleSurfaceFraction, 76.3%).
    const psiMax = psi[SURFACE_TABLE_SIZE];
    expect(Math.abs((1 - Math.cos(psiMax)) / 2 - visibleSurfaceFraction())).toBeLessThan(0.012);
    expect(MathUtils.radToDeg(psiMax)).toBeGreaterThan(118);
    expect(MathUtils.radToDeg(psiMax)).toBeLessThan(124);
    // The disk looks 14.8 km in radius from 10 million km.
    expect(sinThetaMax * 1e7).toBeCloseTo(14.82, 1);
  });

  it("shows less of the star from close by, where the camera's own angle limits the view", () => {
    expect(surfaceTable(30).psi[SURFACE_TABLE_SIZE]).toBeLessThan(surfaceTable(1e5).psi[SURFACE_TABLE_SIZE]);
  });
});

describe("dipole field lines", () => {
  it("run on r = L sin²θ, closed ones from the surface to at most the light cylinder", () => {
    const { positions, strength } = dipoleFieldLines(12, 1594);
    expect(positions.length / 3).toBe(strength.length);
    let maxRadius = 0;
    for (let i = 0; i < positions.length; i += 3) maxRadius = Math.max(maxRadius, Math.hypot(positions[i], positions[i + 1], positions[i + 2]));
    expect(maxRadius).toBeLessThanOrEqual(1594 * 1.0001);
    expect(maxRadius).toBeGreaterThan(1594 * 0.99);
  });

  it("stop at the reach for a slow star, without the open lines bunched on its poles", () => {
    const radius = (lines: Float32Array) => {
      let max = 0;
      for (let i = 0; i < lines.length; i += 3) max = Math.max(max, Math.hypot(lines[i], lines[i + 1], lines[i + 2]));
      return max;
    };
    const near = dipoleFieldLines(12, 337_000, 2400);
    expect(radius(near.positions)).toBeLessThan(2400);
    expect(near.positions.length).toBeLessThan(dipoleFieldLines(12, 337_000).positions.length / 2);
    expect(dipoleFieldLines(12, 1594, 2400).positions).toEqual(dipoleFieldLines(12, 1594).positions);
  });
});

describe("binary pulsar close-up", () => {
  it("puts the companion opposite the pulsar about the centre of mass, and releases it", () => {
    // The Double Pulsar's timing elements (ATNF): pulsar A and its neutron-star companion.
    const double: Pulsar = { ...base, companion: "NS", binaryPeriodDays: 0.10225156248, orbit: {
      periodDays: 0.10225156248, projectedAxisLightSeconds: 1.415032, eccentricity: 0.0877775, periastronDeg: 87.0331, periastronMjd: 53155.907428,
      periodDerivative: -1.252e-12, periastronAdvanceDegPerYear: 16.8995, inclinationDeg: 90.501, sinInclination: 0.9997, nodeDeg: null, companionMassSolar: 1.2489,
    } };
    const beacon = new PulsarBeacon(double, 3);
    const binary = beacon.binary;
    expect(binary).not.toBeNull();
    if (!binary) return;
    const camera = new PerspectiveCamera();
    camera.position.set(0, 0, 0.1);
    camera.updateMatrixWorld();
    for (const mjd of [61_000, 61_000.03, 61_000.07]) {
      beacon.update(0.1, camera, 970, mjd);
      // Separation between the pulsar (at the origin) and the companion: a(1 − e) to a(1 + e).
      const separation = binary.companionPosition.length();
      expect(separation).toBeGreaterThan(binary.model.separationKm * (1 - 0.0878) * 0.999);
      expect(separation).toBeLessThan(binary.model.separationKm * (1 + 0.0878) * 1.001);
    }
    const meshes = beacon.group.children.length;
    beacon.dispose();
    expect(meshes).toBeGreaterThan(0);
    expect(beacon.group.children).toHaveLength(0);
    expect(new PulsarBeacon(base, 0).binary).toBeNull();
  });
});

describe("pulsar close-up", () => {
  it("turns slowly enough to follow, frames itself on the emission height, and releases what it built", () => {
    const beacon = new PulsarBeacon(base, 0);
    expect(beacon.slowdown).toBe(100);
    expect(beacon.displayHz).toBeCloseTo(0.299, 3);
    expect(beacon.viewScalePc * KM_PER_PC).toBeCloseTo(viewScaleKm(beacon.geometry), 6);
    const camera = new PerspectiveCamera();
    camera.position.set(3000 / KM_PER_PC, 0, 0);
    camera.updateMatrixWorld();
    beacon.update(0.5, camera, 970, 61_000);
    beacon.dispose();
    expect(beacon.group.children).toHaveLength(0);
    // Thermal X-ray neutron stars have no beams: only the star's surface and its glare.
    const quiet = new PulsarBeacon({ ...base, kind: "thermal", radioQuiet: true }, 1);
    expect(quiet.group.getObjectsByProperty("type", "Mesh")).toHaveLength(2);
    quiet.dispose();
  });
});
