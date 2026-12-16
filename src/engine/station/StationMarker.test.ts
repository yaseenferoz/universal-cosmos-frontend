import { describe, expect, it } from "vitest";
import { Box3, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { createSpacecraftMarker } from "./StationMarker";

const MARKED = ["iss", "hubble", "tiangong", "jwst", "voyager-1", "voyager-2", "new-horizons", "parker-solar-probe", "juno-spacecraft"];

describe("spacecraft markers", () => {
  it("draw one mesh per material, every part pickable as its craft", () => {
    for (const id of MARKED) {
      const marker = createSpacecraftMarker(id, 1);
      const meshes = marker.children.filter((child): child is Mesh => child instanceof Mesh);
      expect(meshes.length, id).toBe(marker.children.length);
      const looks = meshes.map((mesh) => {
        const material = mesh.material as MeshStandardMaterial;
        return `${material.color.getHexString()} ${material.roughness} ${material.metalness}`;
      });
      expect(new Set(looks).size, id).toBe(meshes.length);
      expect(meshes.length, id).toBeLessThanOrEqual(4);
      for (const mesh of meshes) expect(mesh.userData.objectId, id).toBe(id);
    }
  });

  it("bakes each part's placement into the merged shape", () => {
    // At a 56 m radius the ISS marker is in metres: wings centred at x = ±45 m (9 m wide) and
    // z = ±14 m (24 m long) reach 49.5 m and 26 m; the core is 2.2 m in radius.
    const half = new Box3().setFromObject(createSpacecraftMarker("iss", 56)).getSize(new Vector3()).multiplyScalar(0.5);
    expect(half.x).toBeCloseTo(49.5, 6);
    expect(half.z).toBeCloseTo(26, 6);
    expect(half.y).toBeCloseTo(2.2, 6);
  });
});
