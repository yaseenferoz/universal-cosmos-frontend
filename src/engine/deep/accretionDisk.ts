/**
 * An illustrative thin accretion disk around a non-rotating black hole, drawn by the lens pass
 * (see core/lensPass.ts). Lengths are in Schwarzschild radii (Rs = 1).
 *
 * What is computed: every pixel's ray is followed through the black hole's gravity (exact
 * Schwarzschild light paths) to the points where it crosses the disk's plane, so the far side
 * of the disk shows above and below the shadow and again, thinner, near the photon ring. The
 * disk's light is shifted by gravity and by the gas's orbital motion (Keplerian circular orbits):
 * g = √(1 − 3/(2r)) / (1 − Ω λ), with Ω = √(1/(2r³)) and λ the photon's angular momentum about
 * the disk's axis. Brightness goes as g⁴ and colour as the shifted temperature.
 *
 * What is illustrative: that there is such a disk at all (both supermassive black holes are fed
 * by hot, thick, faint flows instead), its extent (out to DISK_OUTER), its temperatures and
 * brightness, the streaks in its gas, and, for Sagittarius A*, its orientation. The temperature profile is the standard
 * thin disk's, T ∝ [r⁻³ (1 − √(3/r))]^¼, ending at the innermost stable orbit, 3 Rs.
 *
 * A ray's path depends only on its impact parameter b: u = 1/r along a ray coming in from
 * infinity is tabulated once against the angle φ it has swept (buildDiskOrbitTable). A camera at
 * radius D sits on that path where u = 1/D, after sweeping φ₀(b, D) (buildDiskOffsets, rebuilt as
 * the camera moves).
 */
import { CRITICAL_IMPACT } from "../../data/deep/blackHoles";
import { angleFromInfinity, MIN_OBSERVER_RADIUS } from "./lensing";

/** Innermost stable circular orbit of a non-rotating black hole, Rs. */
export const DISK_INNER = 3;
/** Outer edge of the illustrative disk, Rs (its light fades over the outer 30%). */
export const DISK_OUTER = 15;
/** Rays passing farther out than this never reach the disk. */
export const DISK_IMPACT_MAX = DISK_OUTER * 1.15 + 2;
/** Swept angle covered by the table: the primary image, the far side, and one more crossing. */
export const DISK_SWEEP_MAX = 4 * Math.PI;
/** Table rows (impact parameter) and columns (swept angle). */
export const DISK_ROWS = 384;
export const DISK_COLUMNS = 512;
/** Rows below this fraction are rays that fall in (b < 3√3/2), the rest escape. */
const SPLIT = 0.3;

/**
 * Impact parameter of table row s ∈ [0, 1]: rows crowd towards b = 3√3/2 from both sides, where a
 * ray's path changes fastest (it can circle the black hole several times).
 */
export function diskImpact(s: number): number {
  if (s <= SPLIT) {
    const t = (SPLIT - s) / SPLIT;
    return CRITICAL_IMPACT * (1 - t * t * t);
  }
  const t = (s - SPLIT) / (1 - SPLIT);
  return CRITICAL_IMPACT + (DISK_IMPACT_MAX - CRITICAL_IMPACT) * t * t * t;
}

/** Inverse of diskImpact (the shader's lookup). */
export function diskRow(b: number): number {
  if (b <= CRITICAL_IMPACT) return SPLIT * (1 - Math.cbrt(Math.max(0, 1 - b / CRITICAL_IMPACT)));
  return SPLIT + (1 - SPLIT) * Math.cbrt(Math.min(1, (b - CRITICAL_IMPACT) / (DISK_IMPACT_MAX - CRITICAL_IMPACT)));
}

/** Rays that reached the horizon (r ≤ 1) store u = 1; rays that escaped store u = 0. */
export const FELL_IN = 1;

/**
 * u = 1/r along rays from infinity: row s (impact parameter diskImpact(s)), column j (swept angle
 * DISK_SWEEP_MAX · j / (columns − 1)). Integrates d²u/dφ² = −u + 3u²/2 (Rs = 1) with fourth-order
 * Runge–Kutta, four steps per column.
 */
export function buildDiskOrbitTable(rows = DISK_ROWS, columns = DISK_COLUMNS): Float32Array {
  const table = new Float32Array(rows * columns);
  const substeps = 4;
  const h = DISK_SWEEP_MAX / (columns - 1) / substeps;
  const accel = (u: number) => -u + 1.5 * u * u;
  for (let row = 0; row < rows; row++) {
    const b = Math.max(diskImpact(row / (rows - 1)), 1e-3);
    let u = 0, v = 1 / b;
    const base = row * columns;
    let end = -1, endValue = 0;
    for (let column = 0; column < columns; column++) {
      if (end >= 0) {
        table[base + column] = endValue;
        continue;
      }
      table[base + column] = u;
      for (let step = 0; step < substeps; step++) {
        const k1u = v, k1v = accel(u);
        const k2u = v + 0.5 * h * k1v, k2v = accel(u + 0.5 * h * k1u);
        const k3u = v + 0.5 * h * k2v, k3v = accel(u + 0.5 * h * k2u);
        const k4u = v + h * k3v, k4v = accel(u + h * k3u);
        u += (h / 6) * (k1u + 2 * k2u + 2 * k3u + k4u);
        v += (h / 6) * (k1v + 2 * k2v + 2 * k3v + k4v);
        if (u >= FELL_IN) { end = column; endValue = FELL_IN; break; }
        if (u <= 0 && v < 0) { end = column; endValue = 0; break; }
      }
    }
  }
  return table;
}

/**
 * Angle swept between infinity and the camera at radius D for each row's impact parameter; −1
 * where the camera cannot send such a ray (b > D / √(1 − 1/D), sideways from the camera).
 */
export function buildDiskOffsets(observerRadius: number, rows = DISK_ROWS, target?: Float32Array): Float32Array {
  const offsets = target && target.length === rows ? target : new Float32Array(rows);
  const uD = 1 / Math.max(observerRadius, MIN_OBSERVER_RADIUS);
  for (let row = 0; row < rows; row++) {
    const b = Math.max(diskImpact(row / (rows - 1)), 1e-3);
    const angle = angleFromInfinity(uD, 1 / (b * b));
    offsets[row] = Number.isFinite(angle) ? angle : -1;
  }
  return offsets;
}

/** Redshift factor g = ν_seen / ν_emitted for gas on a circular orbit at r (Rs), photon angular momentum λ about its axis. */
export function diskRedshift(r: number, lambda: number): number {
  const omega = Math.sqrt(0.5 / (r * r * r));
  return Math.sqrt(1 - 1.5 / r) / (1 - omega * lambda);
}

/** Thin-disk flux profile r⁻³ (1 − √(3/r)), normalised to its peak (at r = 49/12 Rs). */
export function diskFlux(r: number): number {
  if (r <= DISK_INNER) return 0;
  const shape = (x: number) => (1 - Math.sqrt(DISK_INNER / x)) / (x * x * x);
  return shape(r) / shape(49 / 12);
}

/** GLSL for the lens pass: the disk's light along a pixel's ray, front to back (rgb premultiplied, a = coverage). */
export const DISK_FUNCTIONS = /* glsl */ `
uniform float diskOn;
uniform vec3 diskNormal;
uniform sampler2D diskOrbits;
uniform sampler2D diskOffsets;
uniform float diskObserver;
uniform float diskTemperature;
uniform float diskGain;
uniform vec3 diskAxisU;
uniform vec3 diskAxisV;

// Streaks in the gas (illustrative): value noise, periodic around the disk.
float diskHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float diskNoise( vec2 p, float period ) {
  vec2 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  float x0 = mod( i.x, period ), x1 = mod( i.x + 1.0, period );
  return mix( mix( diskHash( vec2( x0, i.y ) ), diskHash( vec2( x1, i.y ) ), f.x ),
    mix( diskHash( vec2( x0, i.y + 1.0 ) ), diskHash( vec2( x1, i.y + 1.0 ) ), f.x ), f.y );
}
float diskStreaks( vec3 towards, float r ) {
  float turn = atan( dot( towards, diskAxisV ), dot( towards, diskAxisU ) ) / 6.2831853 + 0.5;
  float lr = log( r );
  // Trailing spiral: the pattern shifts round the disk with radius.
  float a = turn + 0.35 * lr;
  float n = 0.6 * diskNoise( vec2( a * 24.0, lr * 9.0 ), 24.0 ) + 0.4 * diskNoise( vec2( a * 64.0, lr * 26.0 ), 64.0 );
  return 0.45 + 1.1 * n;
}

float diskRowOf( float b ) {
  if ( b <= ${CRITICAL_IMPACT.toFixed(9)} ) return ${SPLIT.toFixed(3)} * ( 1.0 - pow( max( 1.0 - b / ${CRITICAL_IMPACT.toFixed(9)}, 0.0 ), 1.0 / 3.0 ) );
  return ${SPLIT.toFixed(3)} + ${(1 - SPLIT).toFixed(3)} * pow( min( ( b - ${CRITICAL_IMPACT.toFixed(9)} ) / ${(DISK_IMPACT_MAX - CRITICAL_IMPACT).toFixed(9)}, 1.0 ), 1.0 / 3.0 );
}

// Relative spectral radiance at 610, 550 and 465 nm (Planck), scaled to unit luminance.
vec3 diskColourOf( float temperature ) {
  vec3 wavelength = vec3( 0.61, 0.55, 0.465 );
  vec3 planck = 1.0 / ( pow( wavelength, vec3( 5.0 ) ) * ( exp( min( 14388.0 / ( wavelength * max( temperature, 800.0 ) ), vec3( 80.0 ) ) ) - 1.0 ) );
  return planck / max( dot( planck, vec3( 0.2126, 0.7152, 0.0722 ) ), 1e-30 );
}

vec4 diskLight( float along, vec3 side, float sinTheta ) {
  float b = diskObserver * sinTheta / sqrt( 1.0 - 1.0 / diskObserver );
  if ( b > ${DISK_IMPACT_MAX.toFixed(6)} ) return vec4( 0.0 );
  float row = ( diskRowOf( b ) * ${(DISK_ROWS - 1).toFixed(1)} + 0.5 ) / ${DISK_ROWS.toFixed(1)};
  float start = texture2D( diskOffsets, vec2( row, 0.5 ) ).r;
  if ( start < 0.0 ) return vec4( 0.0 );
  // The ray's plane: from the black hole towards the camera (e1), and sideways along the ray (e2).
  vec3 e1 = -lensDir;
  vec3 e2 = sinTheta > 1e-7 ? side / sinTheta : normalize( cross( lensDir, abs( lensDir.y ) < 0.9 ? vec3( 0.0, 1.0, 0.0 ) : vec3( 1.0, 0.0, 0.0 ) ) );
  // It crosses the disk's plane where cos φ (e1·n) + sin φ (e2·n) = 0, every π.
  float first = mod( atan( dot( e2, diskNormal ), dot( e1, diskNormal ) ) + 1.5707963, 3.14159265 );
  // The light's angular momentum about the disk's axis (it travels the other way along the ray).
  float lambda = -b * dot( cross( e1, e2 ), diskNormal );
  float direction = along > 0.0 ? 1.0 : -1.0;
  vec3 light = vec3( 0.0 );
  float clear = 1.0;
  for ( int k = 0; k < 3; k++ ) {
    float swept = start + direction * ( first + float( k ) * 3.14159265 );
    if ( swept < 0.0 || swept > ${DISK_SWEEP_MAX.toFixed(6)} ) break;
    float u = texture2D( diskOrbits, vec2( ( swept / ${DISK_SWEEP_MAX.toFixed(6)} * ${(DISK_COLUMNS - 1).toFixed(1)} + 0.5 ) / ${DISK_COLUMNS.toFixed(1)}, row ) ).r;
    // Escaped before reaching this crossing, or fell in.
    if ( u <= 1e-4 || u >= 0.999 ) break;
    float r = 1.0 / u;
    if ( r < ${DISK_INNER.toFixed(1)} || r > ${DISK_OUTER.toFixed(1)} ) continue;
    float omega = sqrt( 0.5 / ( r * r * r ) );
    float g = sqrt( 1.0 - 1.5 / r ) / max( 1.0 - omega * lambda, 0.05 );
    float flux = ( 1.0 - sqrt( ${DISK_INNER.toFixed(1)} / r ) ) / ( r * r * r ) / ${diskPeak().toFixed(9)};
    float temperature = diskTemperature * g * pow( max( flux, 0.0 ), 0.25 );
    float alpha = 1.0 - smoothstep( ${(0.7 * DISK_OUTER).toFixed(2)}, ${DISK_OUTER.toFixed(2)}, r );
    float phi = direction * ( swept - start );
    vec3 towards = cos( phi ) * e1 + sin( phi ) * e2;
    light += clear * alpha * diskGain * g * g * g * g * flux * diskStreaks( towards, r ) * diskColourOf( temperature );
    clear *= 1.0 - alpha;
  }
  return vec4( light, 1.0 - clear ) * diskOn;
}
`;

function diskPeak(): number {
  const r = 49 / 12;
  return (1 - Math.sqrt(DISK_INNER / r)) / (r * r * r);
}
