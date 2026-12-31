import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import type { SurfacePanorama, TerrainImagery } from "../../types/terrain";
import { moonTerrainManifest } from "../../services/terrain/moonManifest";
import { geodeticToCartesian } from "./coordinates";
import { imageryPlaneFrame, selectImageryLayers } from "./TerrainImageryLayers";
import { panoramaDirection, panoramaPresence, panoramaSliceGeometry } from "./SurfacePanoramaView";
import { siteMaxLevel } from "./TerrainSelection";

const layer = (url: string, sourceResolutionM: number): TerrainImagery =>
  ({ url, sourceResolutionM, sourceId: url, bounds: { west: 0, east: 1, south: 0, north: 1 } });

describe("registered imagery layers", () => {
  it("keeps the widest context and the finest detail when more layers overlap than fit", () => {
    const layers = [layer("local", 0.25), layer("regional", 30), layer("context", 2), layer("global", 500)];
    expect(selectImageryLayers(layers).map(item => item.url)).toEqual(["global", "context", "local"]);
    expect(selectImageryLayers(layers.slice(0, 2)).map(item => item.url)).toEqual(["regional", "local"]);
  });

  it("builds an orthonormal east/north/up frame matching the body-fixed axes", () => {
    const { origin, east, north, up } = imageryPlaneFrame(18.4447, 77.4508, 3396190);
    expect(origin.length()).toBeCloseTo(3396190, 3);
    for (const [a, b] of [[east, north], [north, up], [up, east]] as const) expect(a.dot(b)).toBeCloseTo(0, 12);
    // A small step east or north along the sphere moves along those axes.
    const step = 1e-5;
    const eastward = geodeticToCartesian(18.4447, 77.4508 + step, 0, 1).sub(geodeticToCartesian(18.4447, 77.4508, 0, 1)).normalize();
    const northward = geodeticToCartesian(18.4447 + step, 77.4508, 0, 1).sub(geodeticToCartesian(18.4447, 77.4508, 0, 1)).normalize();
    expect(eastward.dot(east)).toBeCloseTo(1, 6);
    expect(northward.dot(north)).toBeCloseTo(1, 6);
  });
});

describe("quadtree depth for measured sites", () => {
  it("keeps the Moon at level 16 and lets metre-scale posts reach level 17", () => {
    expect(siteMaxLevel(moonTerrainManifest, 32)).toBe(16);
    const fine = { ...moonTerrainManifest, radiusM: 3396190, tiles: [{ ...moonTerrainManifest.tiles[1], resolutionM: 1 }] };
    expect(siteMaxLevel(fine, 32)).toBe(17);
    expect(siteMaxLevel({ ...fine, reconstruction: true }, 32)).toBe(16);
  });
});

describe("registered surface photograph", () => {
  const panorama: SurfacePanorama = {
    id: "test", title: "Test", byline: "Test photograph", acquired: "Sol 1", credit: "Test", reference: "Test", sourceUrl: "", assetUrl: "",
    latDeg: 18.4447, lonDeg: 77.4508, cameraHeightM: 2, standing: "where it was taken", leftAzimuthDeg: 30, topElevationDeg: 8, heightDeg: 78,
    registrationRmsDeg: 0.1, registration: "", levels: [{ width: 4096, height: 888, slices: ["a", "b"] }],
  };

  it("is fully shown where it was taken, gone after a walk, a climb or sunset", () => {
    expect(panoramaPresence(0, 0.3, 0.6)).toBe(1);
    expect(panoramaPresence(14, 0, 0.6)).toBe(0);
    expect(panoramaPresence(8, 0, 0.6)).toBeGreaterThan(0.3);
    expect(panoramaPresence(8, 0, 0.6)).toBeLessThan(0.7);
    expect(panoramaPresence(0, 40, 0.6)).toBe(0);
    expect(panoramaPresence(0, 0, -0.1)).toBe(0);
  });

  it("points azimuths clockwise from north", () => {
    const frame = imageryPlaneFrame(panorama.latDeg, panorama.lonDeg, 1);
    expect(panoramaDirection(frame, 0, 0).dot(frame.north)).toBeCloseTo(1, 12);
    expect(panoramaDirection(frame, 90, 0).dot(frame.east)).toBeCloseTo(1, 12);
    expect(panoramaDirection(frame, 180, 0).dot(frame.north)).toBeCloseTo(-1, 12);
    expect(panoramaDirection(frame, 0, 90).dot(frame.up)).toBeCloseTo(1, 12);
  });

  it("maps each slice's left and right image edges to its share of the circle", () => {
    const frame = imageryPlaneFrame(panorama.latDeg, panorama.lonDeg, 1);
    const geometry = panoramaSliceGeometry(panorama, frame, 1, 2);
    const positions = geometry.getAttribute("position");
    const uvs = geometry.getAttribute("uv");
    const corner = (u: number, v: number) => {
      for (let i = 0; i < uvs.count; i++) if (uvs.getX(i) === u && uvs.getY(i) === v) return new Vector3().fromBufferAttribute(positions, i).normalize();
      throw new Error("corner missing");
    };
    // Second of two slices starts 180 degrees after the image's left edge, at the top row.
    expect(corner(0, 1).angleTo(panoramaDirection(frame, 210, 8))).toBeLessThan(1e-6);
    expect(corner(1, 0).angleTo(panoramaDirection(frame, 390, -70))).toBeLessThan(1e-6);
    // Every triangle faces the camera at the centre (front faces are counter-clockwise).
    const index = geometry.getIndex()!;
    const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
    for (let i = 0; i < index.count; i += 3) {
      a.fromBufferAttribute(positions, index.getX(i));
      b.fromBufferAttribute(positions, index.getX(i + 1));
      c.fromBufferAttribute(positions, index.getX(i + 2));
      const normal = b.clone().sub(a).cross(c.clone().sub(a));
      expect(normal.dot(a)).toBeLessThan(0);
    }
    geometry.dispose();
  });
});
