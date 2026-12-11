import { Box3, BufferGeometry, Group, Material, Mesh, Texture, Vector3, type Object3D } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { ObjectId } from "../../types/celestial";

/**
 * NASA 3D models for spacecraft that have one, loaded on demand (when selected) and sized in
 * metres so they drop into the illustrative marker's frame. Provenance: public/models/*-source.json.
 */
const MODELS: Readonly<Record<string, { url: string; lengthM: number }>> = {
  // NASA 3D Resources "Hubble Space Telescope (A)" (DigitalSpace Corporation); 13.3 m long.
  hubble: { url: "/models/hubble-nasa.glb", lengthM: 13.3 },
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
  const gltf = await new GLTFLoader().loadAsync(entry.url);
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
