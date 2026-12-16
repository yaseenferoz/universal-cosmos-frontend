import { Box3, BufferGeometry, Group, Material, Mesh, Texture, Vector3, type Object3D } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import type { ObjectId } from "../../types/celestial";

/**
 * NASA 3D models for spacecraft that have one, loaded on demand (when selected) and sized in
 * metres so they drop into the illustrative marker's frame. Provenance: public/models/*-source.json.
 */
const MODELS: Readonly<Record<string, { url: string; lengthM: number }>> = {
  // NASA 3D Resources "Hubble Space Telescope (A)" (DigitalSpace Corporation); 13.3 m long.
  hubble: { url: "/models/hubble-nasa.glb", lengthM: 13.3 },
  // The models below come from scripts/prepare-spacecraft-models.mjs (meshopt geometry).
  // JWST and Juno are authored in metres: 22.2 m across the sunshield and its trim flap; Juno's
  // arrays, set 120° apart, reach 18.5 m along one axis (NASA quotes about 20 m tip to tip).
  jwst: { url: "/models/jwst-nasa.glb", lengthM: 22.24 },
  "juno-spacecraft": { url: "/models/juno-nasa.glb", lengthM: 18.54 },
  // Voyager: scaled so the high-gain antenna is 3.66 m across; the magnetometer boom then
  // makes the longest side 12.3 m (the deployed boom is 13 m). Both Voyagers share the model.
  "voyager-1": { url: "/models/voyager-nasa.glb", lengthM: 12.3 },
  "voyager-2": { url: "/models/voyager-nasa.glb", lengthM: 12.3 },
  // Parker is authored in metres too: its bus is 3.07 m from the heat shield's mounting (NASA:
  // about 3 m tall), the four FIELDS antennas span 5.7 m, and the longest side, 6.61 m, runs from
  // the shield to the tip of the magnetometer boom.
  "parker-solar-probe": { url: "/models/parker-solar-probe-nasa.glb", lengthM: 6.61 },
};

export function hasSpacecraftModel(id: ObjectId): boolean {
  return Object.hasOwn(MODELS, id);
}

/** Served path of a spacecraft's model, or null when it is drawn as an illustrative marker. */
export function spacecraftModelUrl(id: ObjectId): string | null {
  return hasSpacecraftModel(id) ? MODELS[id].url : null;
}

/** The model centred on its bounding box and scaled so its longest side is the craft's length. */
export async function loadSpacecraftModel(id: ObjectId): Promise<Group | null> {
  if (!hasSpacecraftModel(id)) return null;
  const entry = MODELS[id];
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(entry.url);
  const root = gltf.scene;
  const bounds = new Box3().setFromObject(root);
  const size = bounds.getSize(new Vector3());
  root.position.sub(bounds.getCenter(new Vector3()));
  const wrapper = new Group();
  wrapper.add(root);
  wrapper.scale.setScalar(entry.lengthM / Math.max(size.x, size.y, size.z));
  return wrapper;
}

/** Release every GPU resource a loaded model owns: geometry, materials and their textures. */
export function disposeSpacecraftModel(root: Object3D): void {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  const textures = new Set<Texture>();
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    geometries.add(node.geometry);
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      materials.add(material);
      for (const value of Object.values(material)) if (value instanceof Texture) textures.add(value);
    }
  });
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
  textures.forEach((texture) => texture.dispose());
}
