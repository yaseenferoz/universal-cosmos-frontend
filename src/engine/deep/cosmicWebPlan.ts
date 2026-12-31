/**
 * Planning for the cosmic web: which copies ("tiles") of the model box fill the volume no survey
 * measured, and how many galaxies of each cube (a model tile or a survey's cell) are bright
 * enough to be seen from the camera. Each cube's galaxies are stored brightest first, so drawing
 * a prefix of it is a flux-limited selection, as a camera with a limiting magnitude would record.
 */

/** One copy of the periodic model box. */
export interface WebTile {
  /** Centre relative to the Sun, Mpc (engine axes). */
  x: number;
  y: number;
  z: number;
  /** One of the 48 symmetries of the cube (6 axis orders × 8 sign flips). */
  symmetry: number;
}

/**
 * Tiles of side `boxMpc`, centred on the Sun's lattice, that reach into the shell from `startMpc`
 * to `endMpc` (a cube counts if any of it, grown by `marginMpc` for displacements, does). Each
 * copy is turned by one of the cube's symmetries so the repetition does not read as a lattice
 * from afar; the Sun's own tile is unturned.
 */
export function webTiles(boxMpc: number, startMpc: number, endMpc: number, marginMpc: number): WebTile[] {
  const tiles: WebTile[] = [];
  const half = boxMpc / 2 + marginMpc;
  const reach = Math.ceil((endMpc + half) / boxMpc);
  for (let i = -reach; i <= reach; i++)
    for (let j = -reach; j <= reach; j++)
      for (let k = -reach; k <= reach; k++) {
        const x = i * boxMpc, y = j * boxMpc, z = k * boxMpc;
        const near = Math.hypot(Math.max(0, Math.abs(x) - half), Math.max(0, Math.abs(y) - half), Math.max(0, Math.abs(z) - half));
        const far = Math.hypot(Math.abs(x) + half, Math.abs(y) + half, Math.abs(z) + half);
        if (near > endMpc || far < startMpc) continue;
        tiles.push({ x, y, z, symmetry: tileSymmetry(i, j, k) });
      }
  return tiles;
}

/** Deterministic cube symmetry (0..47) for lattice cell (i, j, k); 0 for the Sun's cell. */
export function tileSymmetry(i: number, j: number, k: number): number {
  if (i === 0 && j === 0 && k === 0) return 0;
  let h = Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ Math.imul(k, 83492791);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  h ^= h >>> 16;
  return (h >>> 0) % 48;
}

/**
 * Cube symmetry `s` (0..47) applied to a vector, as the model shader does: axis order s / 8
 * (xyz, xzy, yxz, yzx, zxy, zyx), then the sign of x, y, z flipped by bits 0, 1, 2 of s.
 */
export function orientVector(x: number, y: number, z: number, s: number): [number, number, number] {
  const p = Math.floor(s / 8);
  const o = p === 0 ? [x, y, z] : p === 1 ? [x, z, y] : p === 2 ? [y, x, z] : p === 3 ? [y, z, x] : p === 4 ? [z, x, y] : [z, y, x];
  return [s & 1 ? -o[0] : o[0], s & 2 ? -o[1] : o[1], s & 4 ? -o[2] : o[2]];
}

/** A cube of galaxies stored brightest first (a model tile or a survey's cell). */
export interface WebCube {
  /** Centre relative to the Sun, Mpc (engine axes). */
  x: number;
  y: number;
  z: number;
  /** Half its side, Mpc, grown by however far its galaxies can stray from it. */
  half: number;
  /** Absolute V magnitudes of its galaxies in storage order (non-decreasing: brightest first). */
  magnitudes: ArrayLike<number>;
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Distance (Mpc) from a point to a cube; 0 inside. */
export function distanceToCube(cube: Omit<WebCube, "magnitudes">, px: number, py: number, pz: number): number {
  return Math.hypot(
    Math.max(0, Math.abs(px - cube.x) - cube.half),
    Math.max(0, Math.abs(py - cube.y) - cube.half),
    Math.max(0, Math.abs(pz - cube.z) - cube.half),
  );
}

/**
 * Whether any of a cube can be in a view cone (apex at the camera `eye`, unit axis `forward`,
 * half-angle `coneRad`), using the cube's bounding sphere.
 */
export function cubeInCone(cube: Omit<WebCube, "magnitudes">, eye: Vec3, forward: Vec3, coneRad: number): boolean {
  const dx = cube.x - eye.x, dy = cube.y - eye.y, dz = cube.z - eye.z;
  const distance = Math.hypot(dx, dy, dz), radius = cube.half * Math.sqrt(3);
  if (distance <= radius) return true;
  const angle = Math.acos(Math.min(1, Math.max(-1, (dx * forward.x + dy * forward.y + dz * forward.z) / distance)));
  return angle - Math.asin(radius / distance) < coneRad;
}

/**
 * Share `total` glow points among cubes in proportion to `weights` (each cube's unresolved flux),
 * at most `room[c]` each (its galaxies not drawn one by one), so that every glow point carries
 * about the same light: an even glow from as few points as possible. Largest remainders get the
 * points left after rounding; points a full cube cannot take go to the others.
 */
export function shareGlow(weights: ArrayLike<number>, room: ArrayLike<number>, total: number): Int32Array {
  const n = weights.length, shares = new Int32Array(n);
  let left = total;
  for (let pass = 0; pass < 4 && left > 0; pass++) {
    let sum = 0;
    for (let c = 0; c < n; c++) if (shares[c] < room[c] && weights[c] > 0) sum += weights[c];
    if (!(sum > 0)) break;
    const remainders: { c: number; r: number }[] = [];
    let given = 0;
    for (let c = 0; c < n; c++) {
      if (shares[c] >= room[c] || !(weights[c] > 0)) continue;
      const ideal = (left * weights[c]) / sum, take = Math.min(room[c] - shares[c], Math.floor(ideal));
      shares[c] += take;
      given += take;
      if (shares[c] < room[c]) remainders.push({ c, r: ideal - Math.floor(ideal) });
    }
    left -= given;
    remainders.sort((a, b) => b.r - a.r);
    for (const { c } of remainders) {
      if (left <= 0) break;
      shares[c]++;
      left--;
    }
  }
  return shares;
}

/** Number of entries of the ascending array `sorted` that are ≤ `value`. */
export function countAtMost(sorted: ArrayLike<number>, value: number): number {
  let low = 0, high = sorted.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (sorted[mid] <= value) low = mid + 1;
    else high = mid;
  }
  return low;
}

/**
 * The faintest absolute magnitude whose display flux at `distancePc` reaches `flux`, for the
 * deep-sky photometry (display luminosity gain × 10^(0.4 (limit + exposure − M)), over d²).
 */
export function faintestVisibleMag(flux: number, distancePc: number, magnitudeLimit: number, exposureMag: number, gain: number): number {
  return magnitudeLimit + exposureMag - 2.5 * Math.log10((flux * distancePc * distancePc) / gain);
}

export interface WebPhotometry {
  magnitudeLimit: number;
  exposureMag: number;
  /** Display luminosity gain (as the shaders'). */
  gain: number;
  /** 1 + z at a comoving distance from the Sun (Mpc): a galaxy's flux is dimmed by (1 + z)². */
  stretch?: (distanceMpc: number) => number;
}

export interface WebDrawPlan {
  /** Galaxies per cube bright enough to be seen one by one (a prefix of its brightest-first order). */
  resolved: Int32Array;
  total: number;
  /** Display flux down to which galaxies are drawn on their own (≥ the minimum asked for). */
  flux: number;
}

/**
 * How many of each cube's galaxies are bright enough to draw from camera position (`px`, `py`,
 * `pz`, Mpc from the Sun), judged at the cube's nearest point: those reaching `minFlux`, or, if
 * that is more than `budget`, a brighter limit (as a shorter exposure would give) that fits.
 */
export function planDraw(cubes: readonly WebCube[], px: number, py: number, pz: number, budget: number, minFlux: number,
  photometry: WebPhotometry): WebDrawPlan {
  const n = cubes.length;
  // Per cube, the faintest magnitude seen at flux f is base − 2.5 log10 f, at the cube's nearest
  // point, dimmed by the redshift of its nearest point to the Sun (its least dimmed galaxies).
  const base = new Float64Array(n);
  const low = new Int32Array(n), high = new Int32Array(n), counts = new Int32Array(n);
  for (let c = 0; c < n; c++) {
    const nearPc = Math.max(1, distanceToCube(cubes[c], px, py, pz)) * (photometry.stretch?.(distanceToCube(cubes[c], 0, 0, 0)) ?? 1) * 1e6;
    base[c] = faintestVisibleMag(1, nearPc, photometry.magnitudeLimit, photometry.exposureMag, photometry.gain);
    high[c] = cubes[c].magnitudes.length;
  }
  /** Counts for the limit `depth` magnitudes fainter than at flux 1, searched within the bracket [low, high]. */
  const fill = (depth: number) => {
    let total = 0;
    for (let c = 0; c < n; c++) {
      const magnitudes = cubes[c].magnitudes, limit = base[c] + depth;
      let a = low[c], b = high[c];
      while (a < b) {
        const mid = (a + b) >>> 1;
        if (magnitudes[mid] <= limit) a = mid + 1;
        else b = mid;
      }
      counts[c] = a;
      total += a;
    }
    return total;
  };
  const deepest = -2.5 * Math.log10(minFlux);
  let total = fill(deepest);
  if (total <= budget) return { resolved: counts, total, flux: minFlux };
  // Bisect the depth to 0.01 mag, from 30 magnitudes shallower; the counts only narrow.
  high.set(counts);
  let shallow = deepest - 30, deep = deepest;
  total = fill(shallow);
  low.set(counts);
  while (deep - shallow > 0.01) {
    const mid = (shallow + deep) / 2, count = fill(mid);
    if (count > budget) {
      deep = mid;
      high.set(counts);
    } else {
      shallow = mid;
      low.set(counts);
      total = count;
    }
  }
  return { resolved: low, total, flux: 10 ** (-0.4 * shallow) };
}
