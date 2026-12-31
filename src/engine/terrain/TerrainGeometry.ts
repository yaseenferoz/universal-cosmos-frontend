import { BufferAttribute, BufferGeometry, Vector3 } from "three";
import type { TerrainDataProvider } from "../../types/terrain";
import { cartesianToGeodetic, tileDirection, type TerrainTileKey } from "./coordinates";

export interface TerrainGeometry {
  geometry: BufferGeometry;
  centerM: Vector3;
  key: TerrainTileKey;
  segments: number;
  surfaceIndexCount: number;
  sourceResolutionM: number;
  sourceId: string;
  byteLength: number;
}

/** Shared grid posts and identical height sampling make equal-LOD boundaries exact. */
export function buildTerrainGeometry(key: TerrainTileKey, segments: number, provider: TerrainDataProvider): TerrainGeometry {
  const datum = provider.manifest.radiusM;
  const middle = tileDirection(key, 0.5, 0.5);
  const middleCoordinates = cartesianToGeodetic(middle, 1);
  const middleHeight = provider.sampleHeight(middleCoordinates.latDeg, middleCoordinates.lonDeg);
  const centerM = middle.multiplyScalar(datum + middleHeight.heightM);
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [];
  const elevations: number[] = [], slopes: number[] = [], materials: number[] = [];
  const direction = new Vector3(), point = new Vector3();
  let sourceResolutionM = 0;
  let sourceId = middleHeight.sourceId;
  const heightAt = (vector: Vector3): number => {
    const coordinates = cartesianToGeodetic(vector, 1);
    return provider.sampleHeight(coordinates.latDeg, coordinates.lonDeg).heightM;
  };
  const edgeM = tileDirection(key, 0, 0.5).angleTo(tileDirection(key, 1, 0.5)) * datum;
  const spacingM = edgeM / segments;
  // Skirts close different-LOD edges without fabricating terrain above the DEM. They hang
  // below the sphere's sag between posts, plus the relief a neighbour's chord can cut.
  const curvatureM = 4 * spacingM ** 2 / datum;
  const skirtDepth = (reliefM: number) => Math.max(0.25, Math.min(4000, curvatureM + reliefM));
  // Analytic reconstructions: sample each grid post once (plus a one-post border
  // ring shared with neighbouring tiles) and derive normals from the grid. That is
  // ~4x fewer height evaluations than per-vertex finite differences.
  if (provider.manifest.reconstruction) {
    const depthM = skirtDepth(Math.min(provider.manifest.maxElevationM - provider.manifest.minElevationM, spacingM * 3));
    return buildReconstructedTile(key, segments, provider, centerM, middleHeight, middleCoordinates.lonDeg, [depthM, depthM, depthM, depthM]);
  }
  // Measured terrain: each edge's skirt reaches as deep as that edge's own relief departs
  // from the chords a neighbour of another level draws along it, so a canyon wall or a
  // summit ridge leaves no crack and a plain keeps a shallow skirt.
  const skirtDepthsM = measuredEdgeReliefM(key, segments, provider)
    .map((reliefM) => skirtDepth(Math.max(Math.min(50, spacingM * 0.3), 1.25 * reliefM)));
  for (let y = 0; y <= segments; y++) {
    for (let x = 0; x <= segments; x++) {
      tileDirection(key, x / segments, y / segments, direction);
      const coordinates = cartesianToGeodetic(direction, 1);
      const sample = provider.sampleHeight(coordinates.latDeg, coordinates.lonDeg);
      sourceResolutionM = Math.max(sourceResolutionM, sample.resolutionM);
      if (sample.resolutionM < middleHeight.resolutionM) sourceId = sample.sourceId;
      point.copy(direction).multiplyScalar(datum + sample.heightM).sub(centerM);
      positions.push(point.x, point.y, point.z);
      elevations.push(sample.heightM);
      materials.push(0);
      let longitude = coordinates.lonDeg;
      while (longitude - middleCoordinates.lonDeg > 180) longitude -= 360;
      while (longitude - middleCoordinates.lonDeg < -180) longitude += 360;
      uvs.push(0.5 + longitude / 360, 0.5 + coordinates.latDeg / 180);
      // Normals use the same measured elevation field as collision. The finite
      // difference is bounded by native resolution; no invented normal noise.
      const stepM = Math.max(1, Math.min(sample.resolutionM * 0.5, spacingM));
      const east = new Vector3(-Math.sin(coordinates.lonDeg * Math.PI / 180), 0, -Math.cos(coordinates.lonDeg * Math.PI / 180));
      const north = new Vector3().crossVectors(direction, east);
      const eastPlus = direction.clone().addScaledVector(east, stepM / datum).normalize();
      const eastMinus = direction.clone().addScaledVector(east, -stepM / datum).normalize();
      const northPlus = direction.clone().addScaledVector(north, stepM / datum).normalize();
      const northMinus = direction.clone().addScaledVector(north, -stepM / datum).normalize();
      const slopeEast = (heightAt(eastPlus) - heightAt(eastMinus)) / (2 * stepM);
      const slopeNorth = (heightAt(northPlus) - heightAt(northMinus)) / (2 * stepM);
      slopes.push(Math.hypot(slopeEast, slopeNorth));
      const normal = direction.clone().addScaledVector(east, -slopeEast).addScaledVector(north, -slopeNorth).normalize();
      normals.push(normal.x, normal.y, normal.z);
    }
  }
  return assembleTile({ key, segments, centerM, skirtDepthsM, sourceResolutionM, sourceId, positions, normals, uvs, elevations, slopes, materials });
}

/** Height samples per post interval when an edge's relief is measured. */
const EDGE_SUBSAMPLES = 4;
/** How many levels coarser a neighbour can be and still find this tile's skirt below its chords. */
const COARSER_NEIGHBOUR_LEVELS = 3;

/**
 * How far the measured surface along each tile edge departs from the straight chords that
 * tiles of other levels draw along it (metres of height; the sphere's sag is added apart).
 * It compares this tile's own chords with the surface between its posts, which a finer
 * neighbour follows more closely, and chords over 2, 4 and 8 posts, which a coarser
 * neighbour sharing every second, fourth or eighth post draws. Edges run in the order
 * assembleTile skirts them.
 */
function measuredEdgeReliefM(key: TerrainTileKey, segments: number, provider: TerrainDataProvider): number[] {
  const count = segments * EDGE_SUBSAMPLES;
  const heights = new Float64Array(count + 1);
  const direction = new Vector3();
  const edges: Array<(t: number) => [number, number]> = [(t) => [t, 0], (t) => [1, t], (t) => [1 - t, 1], (t) => [0, 1 - t]];
  return edges.map((along) => {
    for (let i = 0; i <= count; i++) {
      const [u, v] = along(i / count);
      const coordinates = cartesianToGeodetic(tileDirection(key, u, v, direction), 1);
      heights[i] = provider.sampleHeight(coordinates.latDeg, coordinates.lonDeg).heightM;
    }
    let reliefM = 0;
    for (let level = 0; level <= COARSER_NEIGHBOUR_LEVELS; level++) {
      const span = EDGE_SUBSAMPLES << level;
      if (span > count) break;
      for (let start = 0; start + span <= count; start += span) {
        for (let i = 1; i < span; i++) {
          const chordM = heights[start] + (heights[start + span] - heights[start]) * i / span;
          reliefM = Math.max(reliefM, Math.abs(heights[start + i] - chordM));
        }
      }
    }
    return reliefM;
  });
}

interface TileArrays {
  key: TerrainTileKey;
  segments: number;
  centerM: Vector3;
  /** Skirt depth below each edge, in the order the edges are skirted. */
  skirtDepthsM: readonly number[];
  sourceResolutionM: number;
  sourceId: string;
  positions: number[];
  normals: number[];
  uvs: number[];
  elevations: number[];
  slopes: number[];
  /** Surface-class feature material per vertex (0 for measured terrain). */
  materials: number[];
}

/** Triangulates the grid, adds edge skirts and builds the BufferGeometry. */
function assembleTile(tile: TileArrays): TerrainGeometry {
  const { key, segments, centerM, skirtDepthsM, sourceResolutionM, sourceId, positions, normals, uvs, elevations, slopes, materials } = tile;
  const count = (segments + 1) ** 2;
  const point = new Vector3();
  const indices: number[] = [];
  for (let y = 0; y < segments; y++) {
    for (let x = 0; x < segments; x++) {
      const a = y * (segments + 1) + x, b = a + 1, c = a + segments + 1, d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }
  const edges = [
    Array.from({ length: segments + 1 }, (_, x) => x),
    Array.from({ length: segments + 1 }, (_, y) => y * (segments + 1) + segments),
    Array.from({ length: segments + 1 }, (_, x) => segments * (segments + 1) + segments - x),
    Array.from({ length: segments + 1 }, (_, y) => (segments - y) * (segments + 1)),
  ];
  for (const [side, edge] of edges.entries()) {
    const start = positions.length / 3;
    const skirtDepthM = skirtDepthsM[side];
    for (const index of edge) {
      point.set(positions[index * 3], positions[index * 3 + 1], positions[index * 3 + 2]).add(centerM);
      point.addScaledVector(point.clone().normalize(), -skirtDepthM).sub(centerM);
      positions.push(point.x, point.y, point.z);
      normals.push(normals[index * 3], normals[index * 3 + 1], normals[index * 3 + 2]);
      uvs.push(uvs[index * 2], uvs[index * 2 + 1]);
      elevations.push(elevations[index]);
      slopes.push(slopes[index]);
      materials.push(materials[index]);
    }
    for (let i = 0; i < segments; i++) {
      const a = edge[i], b = edge[i + 1], c = start + i, d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setAttribute("terrainElevationM", new BufferAttribute(new Float32Array(elevations), 1));
  geometry.setAttribute("terrainSlope", new BufferAttribute(new Float32Array(slopes), 1));
  geometry.setAttribute("terrainMaterial", new BufferAttribute(new Float32Array(materials), 1));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  geometry.userData.surfaceVertexCount = count;
  return {
    geometry, centerM, key, segments, surfaceIndexCount: segments * segments * 6, sourceResolutionM, sourceId,
    byteLength: positions.length * 4 + normals.length * 4 + uvs.length * 4 + (elevations.length + slopes.length + materials.length) * 4 + indices.length * 2,
  };
}

/**
 * Reconstruction tile: one height sample per grid post on a (segments + 3)² grid
 * (the outer ring belongs to neighbouring tiles at the same level, so normals match
 * across tile edges) and normals from central differences of the 3D grid.
 */
function buildReconstructedTile(
  key: TerrainTileKey, segments: number, provider: TerrainDataProvider, centerM: Vector3,
  middleHeight: { resolutionM: number; sourceId: string }, middleLonDeg: number, skirtDepthsM: readonly number[],
): TerrainGeometry {
  const datum = provider.manifest.radiusM;
  const side = segments + 3;
  const grid = new Float64Array(side * side * 3);
  const heights = new Float64Array(side * side);
  const featureMaterial = new Float32Array(side * side);
  const direction = new Vector3();
  let sourceResolutionM = 0;
  const sourceId = middleHeight.sourceId;
  for (let j = 0; j < side; j++) {
    for (let i = 0; i < side; i++) {
      tileDirection(key, (i - 1) / segments, (j - 1) / segments, direction);
      direction.normalize();
      const coordinates = cartesianToGeodetic(direction, 1);
      const sample = provider.sampleHeight(coordinates.latDeg, coordinates.lonDeg);
      sourceResolutionM = Math.max(sourceResolutionM, sample.resolutionM);
      const index = j * side + i;
      heights[index] = sample.heightM;
      featureMaterial[index] = sample.material ?? 0;
      const radius = datum + sample.heightM;
      grid[index * 3] = direction.x * radius;
      grid[index * 3 + 1] = direction.y * radius;
      grid[index * 3 + 2] = direction.z * radius;
    }
  }
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [];
  const elevations: number[] = [], slopes: number[] = [], materials: number[] = [];
  const du = new Vector3(), dv = new Vector3(), normal = new Vector3(), up = new Vector3();
  const at = (i: number, j: number, target: Vector3) => {
    const k = (j * side + i) * 3;
    return target.set(grid[k], grid[k + 1], grid[k + 2]);
  };
  const a = new Vector3(), b = new Vector3();
  for (let y = 0; y <= segments; y++) {
    for (let x = 0; x <= segments; x++) {
      const i = x + 1, j = y + 1;
      const center = at(i, j, new Vector3());
      positions.push(center.x - centerM.x, center.y - centerM.y, center.z - centerM.z);
      elevations.push(heights[j * side + i]);
      materials.push(featureMaterial[j * side + i]);
      up.copy(center).normalize();
      const coordinates = cartesianToGeodetic(up, 1);
      let longitude = coordinates.lonDeg;
      while (longitude - middleLonDeg > 180) longitude -= 360;
      while (longitude - middleLonDeg < -180) longitude += 360;
      uvs.push(0.5 + longitude / 360, 0.5 + coordinates.latDeg / 180);
      du.subVectors(at(i + 1, j, a), at(i - 1, j, b));
      dv.subVectors(at(i, j + 1, a), at(i, j - 1, b));
      normal.crossVectors(du, dv).normalize();
      if (normal.dot(up) < 0) normal.negate();
      normals.push(normal.x, normal.y, normal.z);
      const cosine = Math.min(1, Math.max(1e-6, normal.dot(up)));
      slopes.push(Math.sqrt(1 - cosine * cosine) / cosine);
    }
  }
  return assembleTile({ key, segments, centerM, skirtDepthsM, sourceResolutionM, sourceId, positions, normals, uvs, elevations, slopes, materials });
}