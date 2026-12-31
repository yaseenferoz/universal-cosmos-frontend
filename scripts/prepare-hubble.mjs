// Prepare public/models/hubble-nasa.glb from NASA 3D Resources' "Hubble Space Telescope (A)".
// Decode its Draco-compressed geometry so the site needs no Draco decoder, keep the WebP
// textures, drop their duplicate PNG fallbacks, and leave geometry and materials as published.
//
// One-off tools (not project dependencies), in a scratch folder:
//   npm install @gltf-transform/core@4 @gltf-transform/extensions@4 @gltf-transform/functions@4 draco3dgltf@1.5.7
//   node prepare-hubble.mjs "Hubble Space Telescope (A).glb" public/models/hubble-nasa.glb
// Source URL and hashes: public/models/hubble-source.json.
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { prune } from "@gltf-transform/functions";
import draco3d from "draco3dgltf";
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";

const [input, output] = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "draco3d.decoder": await draco3d.createDecoderModule() });
const document = await io.read(input);
const root = document.getRoot();
for (const extension of root.listExtensionsUsed()) {
  if (extension.extensionName === "KHR_draco_mesh_compression") extension.dispose();
}
// Keep one image per texture slot: WebP (EXT_texture_webp) over its PNG fallback.
for (const texture of root.listTextures()) {
  if (texture.getMimeType() === "image/png" && root.listTextures().some((other) => other !== texture && other.getName() === texture.getName() && other.getMimeType() === "image/webp")) {
    texture.dispose();
  }
}
await document.transform(prune());
await io.write(output, document);
const sha = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");
console.log(JSON.stringify({
  inputBytes: statSync(input).size, outputBytes: statSync(output).size, inputSha256: sha(input), outputSha256: sha(output),
  textures: root.listTextures().map((t) => `${t.getName()} ${t.getMimeType()} ${t.getSize()?.join("x")}`),
  meshes: root.listMeshes().length, materials: root.listMaterials().map((m) => m.getName()),
  extensions: root.listExtensionsUsed().map((e) => e.extensionName),
}, null, 1));
