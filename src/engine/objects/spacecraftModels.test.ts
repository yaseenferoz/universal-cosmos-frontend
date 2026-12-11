import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Texture } from "three";
import { describe, expect, it } from "vitest";
import { disposeSpacecraftModel, hasSpacecraftModel, spacecraftModelUrl } from "./spacecraftModels";

const publicFile = (path: string) => new URL(`../../../public${path}`, import.meta.url);

describe("spacecraft models", () => {
  it("offers a NASA model only for craft that have one", () => {
    expect(hasSpacecraftModel("hubble")).toBe(true);
    expect(hasSpacecraftModel("tiangong")).toBe(false);
    // Inherited object keys are not models.
    expect(hasSpacecraftModel("constructor")).toBe(false);
    expect(spacecraftModelUrl("tiangong")).toBeNull();
  });

  it("ships the Hubble model exactly as its provenance record describes", () => {
    const url = spacecraftModelUrl("hubble");
    expect(url).toBe("/models/hubble-nasa.glb");
    const record = JSON.parse(readFileSync(publicFile("/models/hubble-source.json"), "utf8")) as Record<string, string>;
    const installed = createHash("sha256").update(readFileSync(publicFile(url ?? ""))).digest("hex");
    expect(installed).toBe(record.outputSha256);
    expect(record.source).toMatch(/^https:\/\/assets\.science\.nasa\.gov\//);
    expect(record.credit).toContain("NASA 3D Resources");
  });

  it("releases each geometry, material and texture of a model once", () => {
    const counts = new Map<string, number>();
    const track = (name: string, target: { addEventListener: (type: "dispose", fn: () => void) => void }) =>
      target.addEventListener("dispose", () => counts.set(name, (counts.get(name) ?? 0) + 1));
    const texture = new Texture();
    const geometry = new BoxGeometry();
    const material = new MeshStandardMaterial({ map: texture, roughnessMap: texture });
    track("texture", texture);
    track("geometry", geometry);
    track("material", material);
    const root = new Group();
    root.add(new Mesh(geometry, material), new Mesh(geometry, [material, material]));

    disposeSpacecraftModel(root);

    expect(Object.fromEntries(counts)).toEqual({ texture: 1, geometry: 1, material: 1 });
  });
});
