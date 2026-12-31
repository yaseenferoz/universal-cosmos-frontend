import { MILKY_WAY, SPIRAL_ARMS } from "../../data/deep/milkyWay";

/**
 * CPU versions of the face-on galaxy map shaders (see galaxyMaps.ts), run once in a worker.
 * On the GPU these long procedural shaders compiled synchronously at first draw on Direct3D
 * (seconds with the page frozen, even after a parallel pre-compile), so they are evaluated
 * here instead. Output: RGBA bytes, rows from the bottom (texture v = 0) up, like the render
 * targets they replace. R = young stars, G = old stars, B = dust, A = HII regions.
 */

export const ATLAS_COLUMNS = 4;
export const ATLAS_ROWS = 2;

// Per cell: (arm count, pitch deg, bar half-length, arm contrast), (arm start, clumpiness, dust, seed).
const CELL_A = [
  [2, 8, 0, 0.35], [2, 13, 0, 0.6], [2, 21, 0, 0.75], [2, 9, 0.32, 0.45],
  [2, 13, 0.28, 0.65], [2, 18, 0.22, 0.75], [0, 0, 0, 0], [0, 0, 0.18, 0],
] as const;
const CELL_B = [
  [0.2, 0.3, 0.6, 1.3], [0.13, 0.55, 0.85, 2.7], [0.08, 0.85, 0.7, 4.1], [0.32, 0.35, 0.65, 5.9],
  [0.28, 0.55, 0.85, 7.3], [0.22, 0.8, 0.75, 8.6], [0, 1, 0.3, 9.9], [0, 0, 0.12, 11.2],
] as const;

const DEG = Math.PI / 180;
const fract = (x: number) => x - Math.floor(x);
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function hash12(x: number, y: number): number {
  let qx = fract(x * 0.1031), qy = fract(y * 0.1031), qz = fract(x * 0.1031);
  const d = qx * (qy + 33.33) + qy * (qz + 33.33) + qz * (qx + 33.33);
  qx += d;
  qy += d;
  qz += d;
  return fract((qx + qy) * qz);
}

function vnoise(x: number, y: number): number {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash12(ix, iy), b = hash12(ix + 1, iy), c = hash12(ix, iy + 1), d = hash12(ix + 1, iy + 1);
  const bottom = a + (b - a) * ux, top = c + (d - c) * ux;
  return bottom + (top - bottom) * uy;
}

/** Six-octave value-noise fBm, rotating and offsetting each octave. Range ~0 to ~1. */
export function fbm(x: number, y: number): number {
  let v = 0, a = 0.5;
  for (let i = 0; i < 6; i++) {
    v += a * vnoise(x, y);
    const nx = 1.6 * x - 1.2 * y + 17.1;
    y = 1.2 * x + 1.6 * y + 9.2;
    x = nx;
    a *= 0.5;
  }
  return v;
}

function store(out: Uint8Array, offset: number, texel: Float32Array): void {
  out[offset] = Math.round(texel[0] * 255);
  out[offset + 1] = Math.round(texel[1] * 255);
  out[offset + 2] = Math.round(texel[2] * 255);
  out[offset + 3] = Math.round(texel[3] * 255);
}

function setTexel(out: Float32Array, r: number, g: number, b: number, a: number): Float32Array {
  out[0] = clamp01(r);
  out[1] = clamp01(g);
  out[2] = clamp01(b);
  out[3] = clamp01(a);
  return out;
}

/** The archetype atlas: ATLAS_COLUMNS × ATLAS_ROWS cells of `cell` pixels. */
export function bakeAtlas(cell: number): Uint8Array {
  const width = cell * ATLAS_COLUMNS, height = cell * ATLAS_ROWS;
  const out = new Uint8Array(width * height * 4);
  const texel = new Float32Array(4);
  for (let row = 0; row < height; row++) {
    const v = (row + 0.5) / height;
    for (let column = 0; column < width; column++) {
      const u = (column + 0.5) / width;
      const index = Math.floor(u * ATLAS_COLUMNS) + Math.floor(v * ATLAS_ROWS) * ATLAS_COLUMNS;
      // A little margin so mipmaps do not bleed between cells.
      const px = (fract(u * ATLAS_COLUMNS) * 2 - 1) * 1.06;
      const py = (fract(v * ATLAS_ROWS) * 2 - 1) * 1.06;
      store(out, (row * width + column) * 4, atlasTexel(index, px, py, texel));
    }
  }
  return out;
}

/**
 * One archetype's face-on map at (px, py) in units of the galaxy radius (the texels the atlas
 * stores, before quantisation): [young, old, dust, HII] in 0–1, written to `out`.
 */
export function atlasTexel(index: number, px: number, py: number, out: Float32Array): Float32Array {
  const [arms, pitch, barLength, contrast] = CELL_A[index];
  const [armStart, clumpiness, dustiness, seed] = CELL_B[index];
  const r = Math.hypot(px, py), phi = Math.atan2(py, px);
  const edge = 1 - smoothstep(0.82, 1, r);
  const disk = Math.exp(-r / 0.22) * edge;
  let bar = 0;
  if (barLength > 0) {
    const qx = 0.94 * px + 0.34 * py, qy = -0.34 * px + 0.94 * py;
    bar = Math.exp(-((Math.abs(qx) / barLength) ** 3) - (Math.abs(qy) / (barLength * 0.3)) ** 2) * 0.9;
  }
  let young = 0, hii = 0, old: number, dust: number;
  if (arms > 0) {
    const warp = (fbm(px * 2.5 + seed, py * 2.5 + seed) - 0.5) * (0.8 + 1.4 * clumpiness);
    const phase = arms * (phi - Math.log(Math.max(r, 0.02)) / Math.tan(pitch * DEG)) + warp;
    const wave = 0.5 + 0.5 * Math.cos(phase);
    const armLight = wave ** (1 + 3 * contrast);
    const region = smoothstep(armStart * 0.8, armStart + 0.12, r) * (1 - smoothstep(0.62, 0.95, r));
    old = disk * (1 - 0.3 * contrast + 0.6 * contrast * armLight * region);
    const flocculent = fbm(px * 9 + seed * 3, py * 9 + seed * 3);
    young = Math.exp(-r / 0.34) * region * (armLight * contrast * (0.35 + 0.9 * flocculent) + 0.25 * clumpiness * smoothstep(0.55, 0.8, flocculent));
    const lane = (0.5 + 0.5 * Math.cos(phase + 0.75)) ** 3;
    dust = Math.exp(-r / 0.32) * region * lane * (0.35 + 1.1 * fbm(px * 15 + 7, py * 15 + 7)) * dustiness;
    hii = smoothstep(0.68, 0.82, fbm(px * 26 + seed * 5, py * 26 + seed * 5)) * armLight * region * clumpiness;
  } else if (clumpiness > 0.5) {
    // Irregular: lumpy, off-centre star formation, little dust.
    const cx = px + 0.12, cy = py - 0.06;
    const lumps = fbm(cx * 3.5 + seed, cy * 3.5 + seed);
    old = Math.exp(-Math.hypot(cx, cy * 1.5) / 0.3) * (0.5 + 0.9 * lumps) * edge;
    young = old * smoothstep(0.45, 0.75, fbm(cx * 7 + seed * 2, cy * 7 + seed * 2)) * 1.5;
    hii = smoothstep(0.62, 0.8, fbm(cx * 16 + seed * 4, cy * 16 + seed * 4)) * old * 2;
    dust = old * fbm(cx * 10, cy * 10) * dustiness;
  } else {
    // S0: smooth disk with a faint lens and a weak dust ring.
    old = disk + Math.exp(-((r / 0.3) ** 4)) * 0.25;
    dust = Math.exp(-(((r - 0.28) / 0.05) ** 2)) * dustiness * (0.5 + fbm(px * 12, py * 12));
  }
  return setTexel(out, young, old + bar, dust, hii);
}

/** Reid et al. 2019 arms: kink azimuth, kink radius (kpc), tan pitch below/above, measured stretch, width (kpc), weight in old stars. */
const ARMS = SPIRAL_ARMS.map((arm) => ({
  betaKink: arm.betaKinkDeg, rKink: arm.rKinkPc / 1000,
  tanBelow: Math.tan(arm.pitchBelowDeg * DEG), tanAbove: Math.tan(arm.pitchAboveDeg * DEG),
  from: arm.measured[0], to: arm.measured[1], width: arm.widthPc / 1000,
  // The two major stellar arms (Scutum–Centaurus, Perseus) also stand out in old stars (GLIMPSE counts).
  oldWeight: /Scutum|Perseus/.test(arm.name) ? 0.8 : 0.25,
}));

/** Summed arm strength at radius R (kpc) and azimuth β (deg), and its old-star share in `old[0]`. */
function armSum(R: number, betaDeg: number, offset: number, old: [number]): number {
  let sum = 0, oldSum = 0;
  for (const arm of ARMS) {
    // Drawn somewhat beyond the measured stretch, fading: the far side is extrapolated.
    const from = arm.from - 70, to = arm.to + 150;
    for (let wrap = -1; wrap <= 1; wrap++) {
      const beta = betaDeg + 360 * wrap;
      if (beta < from || beta > to) continue;
      const t = beta < arm.betaKink ? arm.tanBelow : arm.tanAbove;
      const Ra = arm.rKink * Math.exp(-(beta - arm.betaKink) * DEG * t);
      // Fade in and out over 40 degrees and toward the bar and the disk edge.
      const taper = smoothstep(from, from + 40, beta) * (1 - smoothstep(to - 40, to, beta))
        * smoothstep(2.6, 3.8, Ra) * (1 - smoothstep(15, 18, Ra));
      if (taper <= 0) continue;
      const w = Math.max(0.12, arm.width + 0.042 * (R - arm.rKink)) * 1.8;
      const z = (R - Ra + offset * w) / w;
      const g = Math.exp(-0.5 * z * z) * taper;
      const measured = 1 - 0.45 * Math.max(smoothstep(arm.to, arm.to + 60, beta), 1 - smoothstep(arm.from - 40, arm.from, beta));
      sum += g * measured;
      oldSum += g * measured * arm.oldWeight;
    }
  }
  old[0] = oldSum;
  return sum;
}

/** The Milky Way face-on map, `size` pixels square, Sun toward +x. */
export function bakeMilkyWay(size: number): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  const radiusKpc = MILKY_WAY.displayRadiusPc / 1000;
  const texel = new Float32Array(4);
  for (let row = 0; row < size; row++) {
    const py = (((row + 0.5) / size) * 2 - 1) * radiusKpc;
    for (let column = 0; column < size; column++) {
      // kpc; x toward the Sun, y toward β = 90°.
      const px = (((column + 0.5) / size) * 2 - 1) * radiusKpc;
      store(out, (row * size + column) * 4, milkyWayTexel(px, py, texel));
    }
  }
  return out;
}

const BAR_COS = Math.cos(MILKY_WAY.bar.angleDeg * DEG), BAR_SIN = Math.sin(MILKY_WAY.bar.angleDeg * DEG);
const oldArms: [number] = [0], dustOld: [number] = [0];

/**
 * The Milky Way's face-on map at (px, py) kpc from the centre, x toward the Sun and y toward
 * β = 90° (the texels the map stores, before quantisation): [young, old, dust, HII] in 0–1.
 */
export function milkyWayTexel(px: number, py: number, out: Float32Array): Float32Array {
  const barHalfLength = MILKY_WAY.bar.halfLengthPc / 1000;
  const cos = BAR_COS, sin = BAR_SIN;
  const R = Math.hypot(px, py);
  const betaDeg = Math.atan2(py, px) / DEG;
  const edge = 1 - smoothstep(13, 19, R);
  const disk = Math.exp(-R / 2.6) * edge;
  const qx = cos * px + sin * py, qy = -sin * px + cos * py;
  const bar = Math.exp(-((Math.abs(qx) / (barHalfLength * 0.8)) ** 3) - (Math.abs(qy) / 1.3) ** 2) * smoothstep(0, 0.5, R + 0.3);
  const arms = armSum(R, betaDeg, 0, oldArms);
  const lanes = armSum(R, betaDeg, 0.55, dustOld);
  const clumps = fbm(px * 1.6 + 3, py * 1.6 + 3);
  const young = Math.exp(-R / 5) * edge * Math.min(arms, 1.5) * (0.45 + 0.9 * clumps) * 1.1;
  const old = disk * (0.7 + 0.7 * oldArms[0]) + bar * 0.8;
  const barLanes = Math.exp(-(((Math.abs(qy) - 0.45) / 0.25) ** 2) - (Math.abs(qx) / 4) ** 4) * smoothstep(0.3, 1.2, Math.abs(qx));
  const dust = (Math.exp(-R / 5) * edge * lanes * (0.35 + 1.2 * fbm(px * 2.8 + 11, py * 2.8 + 11)) + barLanes * 0.45) * 0.9;
  const hii = smoothstep(0.7, 0.84, fbm(px * 5 + 21, py * 5 + 21)) * Math.min(arms, 1) * edge * 0.8;
  return setTexel(out, young, old, dust, hii);
}

export interface GalaxyMapRequest {
  kind: "atlas" | "milky-way";
  /** Atlas cell size, or Milky Way map size, pixels. */
  size: number;
}

export function bakeGalaxyMap(request: GalaxyMapRequest): Uint8Array {
  return request.kind === "atlas" ? bakeAtlas(request.size) : bakeMilkyWay(request.size);
}
