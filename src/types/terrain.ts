import type { ObjectId } from "./celestial";

/** Planetocentric degrees, east-positive longitude; all distances/elevations in meters. */
export interface HeightSample {
  heightM: number;
  available: boolean;
  resolutionM: number;
  sourceId: string;
  /** Reconstructions only: surface-class feature material in [0, 1] (shader accent). */
  material?: number;
}

export interface TerrainRegion {
  latDeg: number;
  lonDeg: number;
  radiusM: number;
  desiredResolutionM?: number;
}

export interface TerrainBounds {
  west: number;
  east: number;
  south: number;
  north: number;
}

export interface TerrainSource {
  id: string;
  title: string;
  sourceUrl: string;
  assetUrl: string;
  attribution: string;
  license: string;
  nativeResolutionM: number;
  notes: string;
  relativePrecisionM?: number;
  lolaComparisonRmsM?: number;
}

/**
 * A north-up grid on the tangent plane at (latDeg, lonDeg): extents are metres east and north of
 * that point, and the plane maps to the sphere radially (gnomonic). Lets the renderer place
 * centimetre-scale pixels from small local positions instead of single-precision longitudes.
 */
export interface TerrainImageryPlane {
  latDeg: number;
  lonDeg: number;
  west: number;
  east: number;
  south: number;
  north: number;
}

/**
 * Single-band brightness (for example HiRISE RED). Shown as a colour scaled by the pixel's linear
 * brightness relative to the image mean. The colour is the global map's beneath; a tint replaces
 * its chromaticity (linear RGB at luminance 1) and keeps its brightness.
 */
export interface TerrainMonochrome {
  meanLinear: number;
  tintLinear?: [number, number, number];
  tintSource?: string;
}

export interface TerrainImagery {
  url: string;
  /** Latitude/longitude box covering the image; with `plane`, the plane's extent on the sphere. */
  bounds: TerrainBounds;
  sourceResolutionM: number;
  sourceId: string;
  plane?: TerrainImageryPlane;
  monochrome?: TerrainMonochrome;
}

/** One resolution of a cylindrical panorama, split into equal-width vertical slices (left to right). */
export interface SurfacePanoramaLevel {
  width: number;
  height: number;
  slices: string[];
}

/**
 * A surface photograph registered to the terrain: a cylindrical 360° panorama taken from a known
 * point, with square angular pixels. Azimuths are degrees clockwise from north; elevations are
 * degrees above the local horizontal at the camera.
 */
export interface SurfacePanorama {
  id: string;
  title: string;
  /** Short on-screen credit, e.g. "Perseverance's own photograph". */
  byline: string;
  acquired: string;
  credit: string;
  reference: string;
  sourceUrl: string;
  assetUrl: string;
  latDeg: number;
  lonDeg: number;
  /** Camera height above the terrain beneath it. */
  cameraHeightM: number;
  /** Where the explorer stands to see it, e.g. "where the mast camera stood, 2 m up". */
  standing: string;
  /** Azimuth of the image's left edge; the image runs clockwise across 360 degrees. */
  leftAzimuthDeg: number;
  topElevationDeg: number;
  heightDeg: number;
  /** Residual of the skyline fit against the terrain's computed horizon. */
  registrationRmsDeg: number;
  registration: string;
  /** The sky is transparent in the images (alpha), so the rendered sky shows above the skyline. */
  skyMasked?: boolean;
  levels: SurfacePanoramaLevel[];
}

/** Coarse to fine; each finer tier covers a smaller area inside the one before it. */
export type TerrainTier = "global" | "regional" | "context" | "local";
export const TERRAIN_TIERS: readonly TerrainTier[] = ["global", "regional", "context", "local"];

/** Inclusive grid posts: row zero is north; columns run west to east. NaN means no observation. */
export interface TerrainRasterTile {
  id: string;
  url: string;
  bounds: TerrainBounds;
  width: number;
  height: number;
  resolutionM: number;
  sourceId: string;
  byteLength: number;
  tier: TerrainTier;
  imagery?: TerrainImagery;
}

export interface TerrainManifest {
  /** Analytic fallback: resolution describes feature scale, never measured source spacing. */
  reconstruction?: boolean;
  id: string;
  version: string;
  /** Destination identity; provider implementations must validate their own datum and coverage. */
  bodyId: ObjectId;
  radiusM: number;
  minElevationM: number;
  maxElevationM: number;
  globalResolutionM: number;
  coordinates: string;
  elevationUnits: "meters";
  encoding: "float32-le";
  /** Where descents land; the explorer first faces `headingDeg` (clockwise from north, default 0). */
  landingRegion: TerrainRegion & { id: string; label: string; headingDeg?: number };
  sources: TerrainSource[];
  tiles: TerrainRasterTile[];
  regionalBounds?: TerrainBounds;
  contextBounds?: TerrainBounds;
  localBounds?: TerrainBounds;
  regionalBlendM?: number;
  contextBlendM: number;
  localBlendM: number;
  /** Photographs taken on the surface, placed at their camera positions. */
  panoramas?: SurfacePanorama[];
  /**
   * Whether to scatter illustrative rocks. Unset, a site without a surface photograph gets them and a
   * photographed site (Jezero) shows only observed rocks; true adds them beside a photograph (the
   * Moon), false keeps them off (Everest's snow). See showsIllustrativeRocks.
   */
  illustrativeRocks?: boolean;
  /**
   * The spacecraft still standing at the site, which is not drawn as a model (it shows only in the
   * orbital image): its measured position and where that position comes from. `reliefM` is how far
   * the stereo heights at that position rise above a plane fitted 10–25 m around it.
   */
  lander?: { latDeg: number; lonDeg: number; position: string; reliefM?: number };
}

export type TerrainCubeFace = 0 | 1 | 2 | 3 | 4 | 5;
export interface TerrainTileKey {
  face: TerrainCubeFace;
  level: number;
  x: number;
  y: number;
}

export interface TerrainTileData {
  key: TerrainTileKey;
  segments: number;
  heightsM: Float32Array;
  sourceResolutionM: number;
  sourceId: string;
  coverage: "measured" | "coarse" | "missing";
  revision: number;
  imageryUrl?: string;
}

export interface TerrainCacheStats {
  residentTiles: number;
  residentBytes: number;
  pendingRequests: number;
  revision: number;
}

export interface TerrainDataProvider {
  readonly manifest: TerrainManifest;
  readonly revision: number;
  initialize(signal?: AbortSignal): Promise<void>;
  ensureRegion(region: TerrainRegion, signal?: AbortSignal): Promise<void>;
  sampleHeight(latDeg: number, lonDeg: number): HeightSample;
  loadTile(key: TerrainTileKey, signal?: AbortSignal): Promise<TerrainTileData>;
  getImagery(latDeg: number, lonDeg: number): TerrainImagery | undefined;
  /** Available overlapping images, coarse to fine. Keeps context around a small landing image. */
  getImageryLayers?(latDeg: number, lonDeg: number): TerrainImagery[];
  getCacheStats(): TerrainCacheStats;
  dispose(): void;
}
