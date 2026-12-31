import { describe, expect, it } from "vitest";
import { BufferGeometry, Group, Mesh, Vector3 } from "three";
import { ECLIPSE_2027_ELEMENTS, ECLIPSE_2027_PUBLISHED } from "../../data/eclipses/eclipse2027";
import { EclipseOverlay } from "./EclipseOverlay";
import { bodyDirection } from "./eclipseShadow";

const RADIUS = 0.6378;
const RADIUS_KM = 6378.137;

describe("the path of totality on the globe", () => {
  it("draws a band at 16 km above the display sphere, hidden until shown", () => {
    const surface = new Group();
    const overlay = new EclipseOverlay(surface, RADIUS, RADIUS_KM, ECLIPSE_2027_ELEMENTS);
    expect(surface.children).toContain(overlay.group);
    expect(overlay.visible).toBe(false);
    const band = overlay.group.children.find((child): child is Mesh<BufferGeometry> => child instanceof Mesh)!;
    const positions = band.geometry.getAttribute("position");
    expect(positions.count).toBeGreaterThan(600);
    expect(positions.count % 3).toBe(0);
    const expected = RADIUS * (1 + 16 / RADIUS_KM);
    const point = new Vector3();
    for (let i = 0; i < positions.count; i += 97) expect(point.fromBufferAttribute(positions, i).length()).toBeCloseTo(expected, 5);
    overlay.visible = true;
    expect(overlay.group.visible).toBe(true);
    overlay.dispose();
    expect(surface.children).not.toContain(overlay.group);
  });

  it("passes over the point of greatest eclipse", () => {
    const overlay = new EclipseOverlay(new Group(), RADIUS, RADIUS_KM, ECLIPSE_2027_ELEMENTS);
    const band = overlay.group.children.find((child): child is Mesh<BufferGeometry> => child instanceof Mesh)!;
    const target = bodyDirection(ECLIPSE_2027_PUBLISHED.greatestEclipse.latDeg, ECLIPSE_2027_PUBLISHED.greatestEclipse.lonDeg);
    const positions = band.geometry.getAttribute("position");
    const point = new Vector3();
    let nearestKm = Number.POSITIVE_INFINITY;
    for (let i = 0; i < positions.count; i++)
      nearestKm = Math.min(nearestKm, point.fromBufferAttribute(positions, i).normalize().angleTo(target) * RADIUS_KM);
    // The band's edges are 129 km either side of the centre line there; some vertex is within that.
    expect(nearestKm).toBeLessThan(140);
    overlay.dispose();
  });

  it("reads a tap on the turned, scaled globe back as latitude and longitude", () => {
    const tilted = new Group();
    const surface = new Group();
    tilted.add(surface);
    tilted.rotation.set(0.3, 0, 0.41);
    tilted.scale.setScalar(1.7);
    surface.rotation.y = 2.1;
    tilted.position.set(5, -2, 9);
    tilted.updateMatrixWorld(true);
    const overlay = new EclipseOverlay(surface, RADIUS, RADIUS_KM, ECLIPSE_2027_ELEMENTS);
    const world = surface.localToWorld(bodyDirection(25.69, 32.64).multiplyScalar(RADIUS));
    const point = overlay.geographicAt(world);
    expect(point.latDeg).toBeCloseTo(25.69, 9);
    expect(point.lonDeg).toBeCloseTo(32.64, 9);
    const direction = overlay.worldDirection(25.69, 32.64);
    const centre = surface.localToWorld(new Vector3());
    expect(direction.angleTo(world.clone().sub(centre))).toBeLessThan(1e-9);
    overlay.setPlace({ latDeg: 25.69, lonDeg: 32.64 });
    overlay.setPlace(null);
    overlay.dispose();
  });
});
