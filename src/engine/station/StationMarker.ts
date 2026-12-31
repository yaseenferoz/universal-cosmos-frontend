import { BoxGeometry, type BufferGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { ObjectId } from "../../types/celestial";

/**
 * Lightweight, explicitly illustrative spacecraft markers for the Solar System view, built in
 * metres from published overall dimensions and scaled to the body's display radius. They show
 * each craft's general shape, not its detailed configuration. Craft with a NASA 3D model swap
 * the marker for it when selected (Visit ISS loads NASA's station models).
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

const shieldWhite = () => new MeshStandardMaterial({ color: "#e9e6de", roughness: 0.8 });
const goldFoil = () => new MeshStandardMaterial({ color: "#c9a24f", roughness: 0.4, metalness: 0.7 });
const darkBody = () => new MeshStandardMaterial({ color: "#3b3d42", roughness: 0.6, metalness: 0.2 });

/** JWST: 21.2 × 14.2 m five-layer sunshield, 6.5 m gold mirror above it, bus below. Half-span 10.6 m. */
function jwstMarker(): { root: Group; halfSpan: number } {
  const root = new Group();
  // A flattened hexagon approximates the kite-shaped sunshield.
  const shield = new Mesh(new CylinderGeometry(1, 1, 0.4, 6), foil());
  shield.scale.set(10.6, 1, 7.1);
  const mirror = new Mesh(new CylinderGeometry(3.25, 3.25, 0.4, 6), goldFoil());
  mirror.rotation.x = Math.PI / 2;
  mirror.position.set(0, 4.2, 0);
  const tower = new Mesh(new BoxGeometry(0.8, 2.5, 0.8), darkBody());
  tower.position.y = 1.4;
  const bus = new Mesh(new BoxGeometry(2, 1.2, 2), darkBody());
  bus.position.y = -0.9;
  root.add(shield, mirror, tower, bus);
  return { root, halfSpan: 10.6 };
}

/**
 * Voyager: 3.66 m high-gain antenna over a ten-sided bus, a 13 m magnetometer boom, and RTG and
 * science booms, centred on its overall box like the NASA model. Half-span 6.15 m.
 */
function voyagerMarker(): { root: Group; halfSpan: number } {
  const root = new Group();
  const hub = new Group();
  hub.position.z = -6.15 + 1.83;
  const dish = new Mesh(new CylinderGeometry(1.83, 0.3, 0.6, 32), shieldWhite());
  dish.position.y = 0.9;
  const bus = new Mesh(new CylinderGeometry(0.9, 0.9, 0.47, 10), goldFoil());
  const rtgBoom = new Mesh(new BoxGeometry(2.5, 0.08, 0.08), metal());
  rtgBoom.position.x = -2.1;
  const rtg = new Mesh(new CylinderGeometry(0.2, 0.2, 1.2, 12), darkBody());
  rtg.rotation.z = Math.PI / 2;
  rtg.position.x = -2.7;
  const scienceBoom = new Mesh(new BoxGeometry(2.3, 0.1, 0.1), metal());
  scienceBoom.position.x = 2;
  hub.add(dish, bus, rtgBoom, rtg, scienceBoom);
  // From the bus to +6.15 m; the dish rim sets the other end at -6.15 m.
  const boom = tube(0.03, 9.55, metal());
  boom.position.z = 6.15 - 9.55 / 2;
  root.add(hub, boom);
  return { root, halfSpan: 6.15 };
}

/** New Horizons: triangular body about 2.7 m across, 2.1 m high-gain antenna, one RTG. Half-span 1.35 m. */
function newHorizonsMarker(): { root: Group; halfSpan: number } {
  const root = new Group();
  const body = new Mesh(new CylinderGeometry(1.2, 1.2, 0.7, 3), goldFoil());
  const dish = new Mesh(new CylinderGeometry(1.05, 0.2, 0.35, 32), shieldWhite());
  dish.position.y = 0.55;
  const rtg = new Mesh(new CylinderGeometry(0.2, 0.2, 1.1, 12), darkBody());
  rtg.rotation.z = Math.PI / 2;
  rtg.position.set(1.0, 0, 0.3);
  root.add(body, dish, rtg);
  return { root, halfSpan: 1.35 };
}

/** Parker Solar Probe: 2.3 m heat shield ahead of a hexagonal bus, about 3 m tall. Half-span 1.5 m. */
/**
 * Parker Solar Probe, shield toward +Y: a 2.3 m heat shield on a bus about 3 m tall, small solar
 * wings in the shield's shadow, four 2 m FIELDS antennas past the shield's rim and a 3.6 m
 * magnetometer boom behind. 6.6 m from shield to boom tip: half-span 3.3 m.
 */
function parkerMarker(): { root: Group; halfSpan: number } {
  const root = new Group();
  const shield = new Mesh(new CylinderGeometry(1.15, 1.15, 0.115, 40), shieldWhite());
  shield.position.y = 3.24;
  const bus = new Mesh(new CylinderGeometry(0.55, 0.55, 2.85, 6), darkBody());
  bus.position.y = 1.76;
  const panel = cells();
  for (const side of [-1, 1]) {
    const wing = new Mesh(new BoxGeometry(1.1, 0.04, 0.7), panel);
    wing.position.set(side * 1.2, 2.9, 0);
    root.add(wing);
  }
  const rod = metal();
  for (let k = 0; k < 4; k++) {
    const whip = new Mesh(new CylinderGeometry(0.015, 0.015, 2, 6), rod);
    const angle = Math.PI / 4 + (k * Math.PI) / 2;
    whip.rotation.set(0, -angle, Math.PI / 2);
    whip.position.set(1.87 * Math.cos(angle), 3.1, 1.87 * Math.sin(angle));
    root.add(whip);
  }
  const boom = new Mesh(new CylinderGeometry(0.03, 0.03, 3.63, 8), rod);
  boom.position.y = 0.33 - 3.63 / 2;
  root.add(shield, bus, boom);
  return { root, halfSpan: 3.3 };
}

/** Juno: hexagonal bus 3.5 m across and three 9 m solar arrays 120° apart (about 20 m span). Half-span 10 m. */
function junoMarker(): { root: Group; halfSpan: number } {
  const root = new Group();
  const bus = new Mesh(new CylinderGeometry(1.75, 1.75, 3.5, 6), metal());
  const dish = new Mesh(new CylinderGeometry(1.25, 0.3, 0.5, 32), shieldWhite());
  dish.position.y = 2;
  root.add(bus, dish);
  const panel = cells();
  for (let k = 0; k < 3; k++) {
    const arm = new Group();
    const array = new Mesh(new BoxGeometry(8.2, 0.08, 2.65), panel);
    array.position.x = 1.75 + 4.1;
    arm.add(array);
    arm.rotation.y = (k * 2 * Math.PI) / 3;
    root.add(arm);
  }
  return { root, halfSpan: 10 };
}

const MARKERS: Partial<Record<ObjectId, () => { root: Group; halfSpan: number }>> = {
  iss: issMarker, hubble: hubbleMarker, tiangong: tiangongMarker, jwst: jwstMarker,
  "voyager-1": voyagerMarker, "voyager-2": voyagerMarker, "new-horizons": newHorizonsMarker,
  "parker-solar-probe": parkerMarker, "juno-spacecraft": junoMarker,
};

/**
 * The same shape as one mesh per distinct material, each part's transform baked in: a marker
 * costs a few draw calls instead of one per part (it is drawn every frame, mostly a few pixels).
 */
function mergeByMaterial(parts: Group): Group {
  parts.updateMatrixWorld(true);
  const byMaterial = new Map<string, { material: MeshStandardMaterial; geometries: BufferGeometry[] }>();
  const sources = new Set<BufferGeometry>();
  const materials = new Set<MeshStandardMaterial>();
  parts.traverse((node) => {
    if (!(node instanceof Mesh) || !(node.material instanceof MeshStandardMaterial)) return;
    const material = node.material;
    const key = `${material.color.getHexString()} ${material.roughness} ${material.metalness}`;
    const entry = byMaterial.get(key) ?? { material, geometries: [] };
    byMaterial.set(key, entry);
    entry.geometries.push(node.geometry.clone().applyMatrix4(node.matrixWorld));
    sources.add(node.geometry);
    materials.add(material);
  });
  const merged = new Group();
  for (const { material, geometries } of byMaterial.values()) {
    const geometry = mergeGeometries(geometries);
    geometries.forEach((part) => part.dispose());
    if (!geometry) throw new Error("Spacecraft marker parts could not be merged.");
    merged.add(new Mesh(geometry, material));
    materials.delete(material);
  }
  sources.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose()); // duplicates of a kept material
  return merged;
}

/** Marker for `id` with its largest half-dimension equal to `radius` (display units). */
export function createSpacecraftMarker(id: ObjectId, radius: number): Group {
  const built = (MARKERS[id] ?? issMarker)();
  const root = mergeByMaterial(built.root);
  const halfSpan = built.halfSpan;
  root.scale.setScalar(radius / halfSpan);
  // The catalog radius of a craft is this half-span in km, so its metres are true scale.
  root.userData.halfSpanM = halfSpan;
  root.traverse((node) => { if (node instanceof Mesh) node.userData.objectId = id; });
  return root;
}
