import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, UnsignedByteType, type Texture } from "three";
import { ATLAS_COLUMNS, ATLAS_ROWS, type GalaxyMapRequest } from "./galaxyMapBake";
import { GALAXY_FLAGS } from "../../data/deep/galaxies";

/**
 * Face-on maps used to shade galaxies: R = young stars (arms, clusters), G = old stars (disk,
 * bar), B = dust, A = HII regions. One atlas of illustrative archetypes for other galaxies,
 * chosen from each galaxy's measured Hubble type, and one map of the Milky Way following the
 * Reid et al. 2019 arm fits (measured stretches drawn at full strength, extrapolations
 * fainter) with the bar of Bland-Hawthorn & Gerhard 2016. Generated once, in a worker
 * (galaxyMapBake.ts).
 */
export { ATLAS_COLUMNS, ATLAS_ROWS };
export const MILKY_WAY_CELL = 8;
/** Cells: Sa, Sb, Sc, SBa, SBb, SBc, irregular/Magellanic, S0; −1 = spheroid (analytic, no map). */
export const ARCHETYPE = { Sa: 0, Sb: 1, Sc: 2, SBa: 3, SBb: 4, SBc: 5, Irregular: 6, S0: 7, Spheroid: -1 } as const;

/** Map cell for a galaxy's T-type and bar flag. */
export function galaxyArchetype(tType: number, flags: number, flattening: number): number {
  const barred = (flags & GALAXY_FLAGS.barMask) === 2;
  if (!Number.isFinite(tType)) return flattening < 0.3 ? ARCHETYPE.Sb : ARCHETYPE.Spheroid;
  if (tType <= -4) return ARCHETYPE.Spheroid;
  if (tType <= 0) return ARCHETYPE.S0;
  if (tType >= 9) return ARCHETYPE.Irregular;
  if (tType <= 2) return barred ? ARCHETYPE.SBa : ARCHETYPE.Sa;
  if (tType <= 4) return barred ? ARCHETYPE.SBb : ARCHETYPE.Sb;
  return barred ? ARCHETYPE.SBc : ARCHETYPE.Sc;
}

function emptyMap(): DataTexture {
  const texture = new DataTexture(new Uint8Array(4), 1, 1, RGBAFormat, UnsignedByteType);
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

export class GalaxyMaps {
  private readonly atlasTexture = emptyMap();
  private readonly milkyWayTexture = emptyMap();
  private readonly workers: Worker[] = [];
  private disposed = false;
  /** Resolves once both maps are baked (they read as empty until then). */
  readonly ready: Promise<void>;

  constructor(compact: boolean) {
    const cell = compact ? 256 : 512;
    const milkyWay = compact ? 1024 : 2048;
    this.ready = Promise.all([
      this.bake({ kind: "atlas", size: cell }, this.atlasTexture, cell * ATLAS_COLUMNS, cell * ATLAS_ROWS),
      this.bake({ kind: "milky-way", size: milkyWay }, this.milkyWayTexture, milkyWay, milkyWay),
    ]).then(() => undefined);
  }

  /** Bake in a worker; without workers the galaxies are drawn without their maps. */
  private bake(request: GalaxyMapRequest, texture: DataTexture, width: number, height: number): Promise<void> {
    if (typeof Worker === "undefined") return Promise.resolve();
    return new Promise((resolve) => {
      const worker = new Worker(new URL("./galaxyMaps.worker.ts", import.meta.url), { type: "module" });
      this.workers.push(worker);
      const finish = () => {
        worker.terminate();
        resolve();
      };
      worker.onmessage = (event: MessageEvent<Uint8Array>) => {
        if (!this.disposed) {
          // Re-created at the baked size on next use.
          texture.dispose();
          texture.image = { data: event.data, width, height };
          texture.needsUpdate = true;
        }
        finish();
      };
      worker.onerror = finish;
      worker.postMessage(request);
    });
  }

  get atlas(): Texture {
    return this.atlasTexture;
  }

  /**
   * CPU lookup into one archetype's face-on map, the same texels the shaders sample:
   * p = (x, z) in the unit disk → [young, old, dust, HII] in 0–1. Null until the atlas is baked,
   * and for spheroids (no map) and the Milky Way (its own map).
   */
  sampler(cell: number): ((x: number, z: number, out: Float32Array) => boolean) | null {
    const image = this.atlasTexture.image as { data?: Uint8Array; width: number; height: number } | undefined;
    const data = image?.data;
    if (!image || !data || image.width <= 1 || cell < 0 || cell >= ATLAS_COLUMNS * ATLAS_ROWS) return null;
    const width = image.width;
    const cellWidth = width / ATLAS_COLUMNS, cellHeight = image.height / ATLAS_ROWS;
    const left = (cell % ATLAS_COLUMNS) * cellWidth, bottom = Math.floor(cell / ATLAS_COLUMNS) * cellHeight;
    return (x, z, out) => {
      if (x * x + z * z >= 1) return false;
      const px = left + Math.min(cellWidth - 1, Math.floor(((x / 1.06) * 0.5 + 0.5) * cellWidth));
      const py = bottom + Math.min(cellHeight - 1, Math.floor(((z / 1.06) * 0.5 + 0.5) * cellHeight));
      const offset = (py * width + px) * 4;
      out[0] = data[offset] / 255;
      out[1] = data[offset + 1] / 255;
      out[2] = data[offset + 2] / 255;
      out[3] = data[offset + 3] / 255;
      return true;
    };
  }

  get milkyWay(): Texture {
    return this.milkyWayTexture;
  }

  dispose(): void {
    this.disposed = true;
    for (const worker of this.workers) worker.terminate();
    this.atlasTexture.dispose();
    this.milkyWayTexture.dispose();
  }
}
