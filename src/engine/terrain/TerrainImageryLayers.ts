import { ClampToEdgeWrapping, Color, SRGBColorSpace, Vector3, Vector4, type MeshStandardMaterial, type Texture } from "three";
import type { TerrainImagery } from "../../types/terrain";
import { fetchImageTexture } from "../loaders/ScientificTextureLoader";
import { geodeticToCartesian } from "./coordinates";

/** Registered overlays, coarse to fine: regional context, the site, then landing detail. */
export const TERRAIN_IMAGERY_SLOTS = 3;
/**
 * Orbital photographs already contain their own shading, which the renderer lights again.
 * Single-band images keep this fraction of their brightness contrast (a display choice, not albedo).
 */
const MONOCHROME_CONTRAST = 0.75;

/** The widest layer plus the finest ones, so landing detail never displaces regional context. */
export function selectImageryLayers(layers: readonly TerrainImagery[], slots = TERRAIN_IMAGERY_SLOTS): TerrainImagery[] {
  const sorted = [...layers].sort((a, b) => b.sourceResolutionM - a.sourceResolutionM);
  return sorted.length > slots ? [sorted[0], ...sorted.slice(sorted.length - slots + 1)] : sorted;
}

/** Body-fixed origin and axes of an imagery plane. */
export function imageryPlaneFrame(latDeg: number, lonDeg: number, radiusM: number): { origin: Vector3; east: Vector3; north: Vector3; up: Vector3 } {
  const up = geodeticToCartesian(latDeg, lonDeg, 0, 1);
  const lon = lonDeg * Math.PI / 180, lat = latDeg * Math.PI / 180;
  const east = new Vector3(-Math.sin(lon), 0, -Math.cos(lon));
  const north = new Vector3(-Math.sin(lat) * Math.cos(lon), Math.cos(lat), Math.sin(lat) * Math.sin(lon));
  return { origin: up.clone().multiplyScalar(radiusM), east, north, up };
}

interface Slot {
  requestedUrl: string;
  generation: number;
  texture: { value: Texture | null };
  bounds: { value: Vector4 };
  enabled: { value: number };
  /** x: plane mapping, y: monochrome, z: 1 / mean linear brightness, w: tinted. */
  mode: { value: Vector4 };
  tint: { value: Color };
  offset: { value: Vector3 };
  east: { value: Vector3 };
  north: { value: Vector3 };
  up: { value: Vector3 };
  origin: Vector3 | null;
}

/**
 * Bounded registered overlays on the terrain material. Latitude/longitude layers use the base
 * map's coordinates; plane layers are placed from camera-relative positions in metres, which
 * keeps centimetre pixels steady where single-precision longitudes would step by a metre.
 */
export class TerrainImageryLayers {
  private readonly slots: Slot[] = Array.from({ length: TERRAIN_IMAGERY_SLOTS }, () => ({
    requestedUrl: "", generation: 0, texture: { value: null }, bounds: { value: new Vector4() },
    enabled: { value: 0 }, mode: { value: new Vector4() }, tint: { value: new Color() },
    offset: { value: new Vector3() }, east: { value: new Vector3() }, north: { value: new Vector3() },
    up: { value: new Vector3() }, origin: null,
  }));
  private readonly radius = { value: 1 };
  private readonly observerM = new Vector3();
  private disposed = false;
  private anisotropy = 2;

  constructor(private readonly onError: (error: unknown) => void) {}

  /** Sphere radius of the body the plane layers are projected onto. */
  setRadius(radiusM: number): void {
    this.radius.value = radiusM;
  }

  configure(material: MeshStandardMaterial): void {
    const previous = material.onBeforeCompile;
    const previousKey = material.customProgramCacheKey();
    material.onBeforeCompile = (shader, renderer) => {
      previous.call(material, shader, renderer);
      let declarations = "uniform float terrainLayerRadius;\n";
      let vertex = "vec3 terrainRelativeM = (modelMatrix * vec4(transformed, 1.0)).xyz;\n";
      let overlays = "";
      shader.uniforms.terrainLayerRadius = this.radius;
      this.slots.forEach((slot, index) => {
        const prefix = `terrainLayer${index}`;
        Object.assign(shader.uniforms, {
          [`${prefix}Map`]: slot.texture, [`${prefix}Bounds`]: slot.bounds, [`${prefix}Enabled`]: slot.enabled,
          [`${prefix}Mode`]: slot.mode, [`${prefix}Tint`]: slot.tint, [`${prefix}Offset`]: slot.offset,
          [`${prefix}East`]: slot.east, [`${prefix}North`]: slot.north, [`${prefix}Up`]: slot.up,
        });
        declarations += `uniform sampler2D ${prefix}Map; uniform vec4 ${prefix}Bounds, ${prefix}Mode;
          uniform float ${prefix}Enabled; uniform vec3 ${prefix}Tint; varying vec2 ${prefix}PlaneM;\n`;
        // Radial projection onto the tangent plane, from positions a few kilometres at most.
        vertex += `{
          vec3 relative = terrainRelativeM + ${prefix}Offset;
          ${prefix}PlaneM = terrainLayerRadius * vec2(dot(relative, ${prefix}East), dot(relative, ${prefix}North))
            / max(1.0, terrainLayerRadius + dot(relative, ${prefix}Up));
        }\n`;
        overlays += `if (${prefix}Enabled > 0.5) {
          vec2 layerUv = ((${prefix}Mode.x > 0.5 ? ${prefix}PlaneM : terrainLonLat) - ${prefix}Bounds.xy) / ${prefix}Bounds.zw;
          vec4 observed = texture2D(${prefix}Map, clamp(layerUv, 0.0, 1.0));
          float edge = min(min(layerUv.x, layerUv.y), min(1.0 - layerUv.x, 1.0 - layerUv.y));
          vec3 layerColor = observed.rgb;
          if (${prefix}Mode.y > 0.5) {
            float relativeBrightness = pow(max(observed.r * ${prefix}Mode.z, 0.0), ${MONOCHROME_CONTRAST.toFixed(2)});
            // A tint carries chromaticity only; brightness stays the global map's at this place.
            layerColor = (${prefix}Mode.w > 0.5 ? ${prefix}Tint * dot(terrainBaseColor, vec3(0.2126, 0.7152, 0.0722)) : terrainBaseColor) * relativeBrightness;
          }
          diffuseColor.rgb = mix(diffuseColor.rgb, layerColor, observed.a * smoothstep(0.0, 0.025, edge));
        }\n`;
      });
      const vertexDeclarations = this.slots.map((_, index) => `uniform vec3 terrainLayer${index}Offset, terrainLayer${index}East, terrainLayer${index}North, terrainLayer${index}Up;
        varying vec2 terrainLayer${index}PlaneM;`).join("\n");
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", `#include <common>\nuniform float terrainLayerRadius;\n${vertexDeclarations}`)
        .replace("#include <begin_vertex>", `#include <begin_vertex>\n${vertex}`);
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>\n${declarations}`)
        .replace("#include <map_fragment>", `#include <map_fragment>
          vec3 terrainBaseColor = diffuseColor.rgb;
          #ifdef USE_MAP
            vec2 terrainLonLat = vec2((fract(vMapUv.x) - 0.5) * 360.0, (vMapUv.y - 0.5) * 180.0);
          #else
            vec2 terrainLonLat = vec2(1e9);
          #endif
          ${overlays}`);
    };
    material.customProgramCacheKey = () => `${previousKey}-registered-terrain-layers-v3`;
  }

  setAnisotropy(value: number): void {
    this.anisotropy = value;
    for (const slot of this.slots) {
      if (slot.texture.value) {
        slot.texture.value.anisotropy = value;
        slot.texture.value.needsUpdate = true;
      }
    }
  }

  /** Body-fixed camera position; plane layers are placed relative to it every frame. */
  setObserver(positionM: Vector3): void {
    this.observerM.copy(positionM);
    for (const slot of this.slots) if (slot.origin) slot.offset.value.subVectors(positionM, slot.origin);
  }

  update(layers: TerrainImagery[]): void {
    if (this.disposed) return;
    const selected = selectImageryLayers(layers);
    this.slots.forEach((slot, index) => {
      const imagery = selected[index];
      const url = imagery?.url ?? "";
      if (url === slot.requestedUrl) return;
      slot.requestedUrl = url;
      const generation = ++slot.generation;
      if (!imagery) {
        slot.enabled.value = 0;
        if (slot.texture.value) this.release(slot.texture.value);
        slot.texture.value = null;
        return;
      }
      void fetchImageTexture(url).then(texture => {
        if (this.disposed || slot.generation !== generation) { this.release(texture); return; }
        texture.colorSpace = SRGBColorSpace;
        texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
        texture.anisotropy = this.anisotropy;
        texture.needsUpdate = true;
        if (slot.texture.value) this.release(slot.texture.value);
        slot.texture.value = texture;
        this.assign(slot, imagery);
        slot.enabled.value = 1;
      }).catch(error => { if (!this.disposed && slot.generation === generation) this.onError(error); });
    });
  }

  private assign(slot: Slot, imagery: TerrainImagery): void {
    const { plane, monochrome } = imagery;
    if (plane) {
      const frame = imageryPlaneFrame(plane.latDeg, plane.lonDeg, this.radius.value);
      slot.origin = frame.origin;
      slot.east.value.copy(frame.east);
      slot.north.value.copy(frame.north);
      slot.up.value.copy(frame.up);
      slot.offset.value.subVectors(this.observerM, frame.origin);
      slot.bounds.value.set(plane.west, plane.south, plane.east - plane.west, plane.north - plane.south);
    } else {
      const { west, east, south, north } = imagery.bounds;
      slot.origin = null;
      slot.bounds.value.set(west, south, east - west, north - south);
    }
    const tint = monochrome?.tintLinear;
    slot.mode.value.set(plane ? 1 : 0, monochrome ? 1 : 0, monochrome ? 1 / Math.max(1e-4, monochrome.meanLinear) : 1, tint ? 1 : 0);
    if (tint) slot.tint.value.setRGB(tint[0], tint[1], tint[2]);
  }

  private release(texture: Texture): void {
    texture.dispose();
    if (typeof ImageBitmap !== "undefined" && texture.image instanceof ImageBitmap) texture.image.close();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const slot of this.slots) {
      slot.enabled.value = 0;
      if (slot.texture.value) this.release(slot.texture.value);
      slot.texture.value = null;
    }
  }
}
