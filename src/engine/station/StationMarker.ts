import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial } from "three";
import type { ObjectId } from "../../types/celestial";

/**
 * Lightweight, explicitly illustrative spacecraft markers for the Solar System view, built in
 * metres from published overall dimensions and scaled to the body's display radius. They show
 * each craft's general shape, not its detailed configuration. (Visit ISS loads NASA's model.)
 */
const metal = () => new MeshStandardMaterial({ color: "#d4d7d5", roughness: 0.65 });
const foil = () => new MeshStandardMaterial({ color: "#c7c9cc", roughness: 0.35, metalness: 0.6 });
const cells = () => new MeshStandardMaterial({ color: "#3a3f5c", roughness: 0.5, metalness: 0.3 });
const goldCells = () => new MeshStandardMaterial({ color: "#8c6d36", roughness: 0.7, metalness: 0.25 });

/** A cylinder whose axis runs along Z. */
function tube(radius: number, length: number, material: MeshStandardMaterial): Mesh {
  const mesh = new Mesh(new CylinderGeometry(radius, radius, length, 18), material);
  mesh.rotation.x = Math.PI / 2;
  return mesh;
}

/** ISS: 109 m truss, pressurised modules and eight solar array wings. Half-span 56 m. */
function issMarker(): { root: Group; halfSpan: number } {
  const root = new Group();
  const truss = new Mesh(new BoxGeometry(85, 1, 1), metal());
  const core = tube(2.2, 32, metal());
  root.add(truss, core);
  const panel = goldCells();
  for (const x of [-45, -31, 31, 45]) {
    for (const z of [-14, 14]) {
      const wing = new Mesh(new BoxGeometry(9, 0.12, 24), panel);
      wing.position.set(x, 0, z);
      root.add(wing);
    }
  }
  return { root, halfSpan: 56 };
}

/** Hubble: 13.3 m tube, 4.2 m across, two solar wings and the aperture door. Half-length 6.65 m. */
function hubbleMarker(): { root: Group; halfSpan: number } {
  const root = new Group();
  root.add(tube(2.1, 13.3, foil()));
  const door = new Mesh(new BoxGeometry(4.4, 0.15, 3.2), foil());
  door.position.set(0, 2.2, 6.65 + 1.4);
  door.rotation.x = -0.35;
  root.add(door);
  const panel = cells();
  for (const side of [-1, 1]) {
    const wing = new Mesh(new BoxGeometry(7.1, 0.08, 2.6), panel);
    wing.position.set(side * (2.1 + 3.8), 0, -1.5);
    const mast = new Mesh(new BoxGeometry(0.9, 0.2, 0.2), metal());
    mast.position.set(side * 2.5, 0, -1.5);
    root.add(wing, mast);
  }
  return { root, halfSpan: 6.65 };
}

/** Tiangong: Tianhe core with Wentian and Mengtian forming a T, and their solar arrays. Half-span ~20 m. */
function tiangongMarker(): { root: Group; halfSpan: number } {
  const root = new Group();
  const hull = metal();
  const core = tube(2.1, 16.6, hull);
  core.position.z = -8.3;
  const node = new Mesh(new CylinderGeometry(1.6, 1.6, 3, 12), hull);
  node.rotation.z = Math.PI / 2;
  root.add(core, node);
  for (const side of [-1, 1]) {
    // Laboratory modules run across the core (cylinder axis along X).
    const lab = new Mesh(new CylinderGeometry(2.1, 2.1, 17.9, 18), hull);
    lab.rotation.z = Math.PI / 2;
    lab.position.x = side * (1.5 + 8.95);
    root.add(lab);
    const array = new Mesh(new BoxGeometry(4, 0.08, 27), goldCells());
    array.position.set(side * 19.5, 0, 0);
    root.add(array);
  }
  const coreArrays = cells();
  for (const side of [-1, 1]) {
    const wing = new Mesh(new BoxGeometry(2.5, 0.08, 12), coreArrays);
    wing.position.set(side * 3.6, 0, -12);
    wing.rotation.z = Math.PI / 2;
    root.add(wing);
  }
  return { root, halfSpan: 20 };
}

/** Marker for `id` with its largest half-dimension equal to `radius` (display units). */
export function createSpacecraftMarker(id: ObjectId, radius: number): Group {
  const { root, halfSpan } = id === "hubble" ? hubbleMarker() : id === "tiangong" ? tiangongMarker() : issMarker();
  root.scale.setScalar(radius / halfSpan);
  root.traverse((node) => { if (node instanceof Mesh) node.userData.objectId = id; });
  return root;
}
