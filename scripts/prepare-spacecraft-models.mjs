// Prepare the deep-space spacecraft models in public/models/ from NASA 3D Resources.
// Draco geometry is decoded; duplicate PNG fallbacks of WebP textures are dropped; meshes that
// share a material are joined (JWST's 1,600 parts become a few dozen draw calls); JWST is
// simplified (its source has ~494,000 triangles); geometry is stored with meshopt compression,
// which three.js decodes with its bundled MeshoptDecoder (no separate decoder files).
// Materials and textures are otherwise as published.
//
// One-off tools (not project dependencies), in a scratch folder:
//   npm install @gltf-transform/core@4 @gltf-transform/extensions@4 @gltf-transform/functions@4 draco3dgltf@1.5.7 meshoptimizer@0.22
//   node prepare-spacecraft-models.mjs <downloads folder> public/models
// Sources, hashes and sizes are written to public/models/<id>-source.json.
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, flatten, join, meshopt, prune, simplify, weld } from "@gltf-transform/functions";
import draco3d from "draco3dgltf";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import { createHash } from "node:crypto";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { join as joinPath } from "node:path";

const BASE = "https://assets.science.nasa.gov/content/dam/science/cds/3d/resources/model";
const MODELS = [
  { id: "jwst", file: "james-webb-space-telescope-(a)/James%20Webb%20Space%20Telescope%20(A).glb", page: "https://science.nasa.gov/3d-resources/james-webb-space-telescope-a/", simplify: 0.2 },
  { id: "voyager", file: "voyager-probe-(a)/Voyager%20Probe%20(A).glb", page: "https://science.nasa.gov/3d-resources/voyager-probe-a/" },
  { id: "juno", file: "juno-(a)/Juno%20(A).glb", page: "https://science.nasa.gov/3d-resources/juno-a/" },
  { id: "parker-solar-probe", file: "parker-solar-probe/Parker%20Solar%20Probe.glb", page: "https://science.nasa.gov/3d-resources/parker-solar-probe/" },
];

const [downloads, outDir] = process.argv.slice(2);
await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  "draco3d.decoder": await draco3d.createDecoderModule(),
  "meshopt.encoder": MeshoptEncoder,
});
const sha256 = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");

for (const model of MODELS) {
  const input = joinPath(downloads, decodeURIComponent(model.file.split("/").pop()));
  const output = joinPath(outDir, `${model.id}-nasa.glb`);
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
  // Parker's root node carries an 8-vertex box with no material (an authoring bounding box,
  // which would render as a plain white cube); no other model has material-less geometry.
  for (const mesh of root.listMeshes()) {
    for (const primitive of mesh.listPrimitives()) if (!primitive.getMaterial()) primitive.dispose();
  }
  const steps = [dedup(), flatten(), join(), weld()];
  if (model.simplify) steps.push(simplify({ simplifier: MeshoptSimplifier, ratio: model.simplify, error: 0.0005 }));
  steps.push(prune(), meshopt({ encoder: MeshoptEncoder, level: "medium" }));
  await document.transform(...steps);
  await io.write(output, document);
  let triangles = 0;
  for (const mesh of root.listMeshes()) for (const primitive of mesh.listPrimitives()) triangles += (primitive.getIndices()?.getCount() ?? 0) / 3;
  const source = {
    source: `${BASE}/${model.file}`,
    page: model.page,
    credit: "NASA 3D Resources",
    usage: "NASA images and media usage guidelines: https://www.nasa.gov/nasa-brand-center/images-and-media/",
    retrieved: new Date().toISOString().slice(0, 10),
    sourceSha256: sha256(input),
    outputSha256: sha256(output),
    processing: `scripts/prepare-spacecraft-models.mjs: Draco decoded; PNG fallbacks of WebP textures removed; meshes sharing a material joined${model.simplify ? `; simplified to ${Math.round(triangles).toLocaleString("en")} triangles (meshoptimizer)` : ""}; meshopt-compressed geometry. Materials and textures otherwise as published. The configuration is NASA's model, not the spacecraft's live attitude.`,
  };
  writeFileSync(joinPath(outDir, `${model.id}-source.json`), `${JSON.stringify(source, null, 2)}\n`);
  console.log(`${model.id}: ${statSync(input).size} -> ${statSync(output).size} bytes, ${root.listMeshes().length} meshes, ${Math.round(triangles)} triangles`);
}
