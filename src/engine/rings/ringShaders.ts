/**
 * Shaders for Saturn's ring particles seen up close (RingParticleField) and for the particles too
 * small to draw (the unresolved sheet). Local frame, metres: x outward from Saturn, y towards the
 * face the visit started on, z the third axis. Lighting is in the main scene's units: sunlight of
 * irradiance `sunIrradiance` (3.1 per unit of 1 AU irradiance, as the planets' directional light).
 */

/** Wake density, the same function as wakeDensity() in ringScience.ts. */
const wakeGlsl = /* glsl */ `
uniform float wakeWavelength;
uniform float wakeGap;
uniform float wakeProfileMean;
uniform float zSign;
float ringWake(vec3 p) {
  if (wakeWavelength <= 0.0) return 1.0;
  float x = p.x, o = -zSign * p.z;
  float c = cos(0.34906585), s = sin(0.34906585);
  float along = -x * s + o * c;
  float wave = 0.22 * sin(6.28318531 * along / (6.1 * wakeWavelength)) + 0.12 * sin(6.28318531 * along / (2.3 * wakeWavelength) + 1.7);
  float across = x * c + o * s + wave * wakeWavelength;
  float crest = floor(across / wakeWavelength);
  float clump = 3.2 + 0.9 * fract(crest * 0.618034);
  float breakup = 0.5 + 0.5 * cos(6.28318531 * along / (wakeWavelength * clump) + crest * 2.39);
  float phase = across / wakeWavelength - crest;
  float ridge = exp(-pow((phase - 0.5) / 0.2, 2.0));
  return wakeGap + (1.0 - wakeGap) * ridge * (0.35 + 0.65 * breakup) / wakeProfileMean;
}
`;

const lightingUniforms = /* glsl */ `
uniform vec3 sunDirection;
uniform float sunIrradiance;
uniform vec3 saturnDirection;
uniform float saturnIrradiance;
uniform float opticalDepth;
uniform float layerSigma;
uniform vec3 albedo;
float ringCdf(float x) { return 0.5 + 0.5 * tanh(0.7978845608 * (x + 0.044715 * x * x * x)); }
`;

export const particleVertexShader = /* glsl */ `
${lightingUniforms}
${wakeGlsl}
attribute vec3 instanceOffset;
attribute float instanceRadius;
attribute vec4 instanceSpin;
attribute vec4 instanceShape;
uniform float focalPx;
uniform float minPixels;
/** This mesh draws the particles from x to y pixels across (its level of detail). */
uniform vec2 lodPixels;
varying vec3 vNormal;
varying vec3 vWorld;
varying vec3 vObject;
varying float vSeed;
// Per particle, the same at every vertex: its shadow threshold, size, Saturnshine reach, tint, local
// optical depth and light scattered among the particles.
varying float vLuck;
varying float vRadius;
varying float vSideways;
varying float vTint;
varying float vTau;
varying float vDiffuse;
varying vec3 vTowardSaturn;

vec3 rotateBy(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
float hash(float n) { return fract(sin(n) * 43758.5453123); }

void main() {
  float distanceM = max(distance(cameraPosition, instanceOffset), 1e-3);
  float pixels = 2.0 * instanceRadius * focalPx / distanceM;
  if (instanceRadius <= 0.0 || pixels < minPixels * 0.8 || pixels < lodPixels.x || pixels >= lodPixels.y) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  // Fade in at the smallest drawn size by growing from a point (cross-section linear in the fade),
  // so particles join smoothly from the sheet. No discard: early depth testing stays on.
  float radius = instanceRadius * sqrt(smoothstep(minPixels * 0.8, minPixels * 1.4, pixels));
  // A lumpy body: the unit sphere pushed out by five seeded waves, with their exact gradient.
  vec3 n = normalize(position);
  float seed = instanceShape.w * 97.0;
  float lump = 0.0;
  vec3 gradient = vec3(0.0);
  float amplitude[5];
  amplitude[0] = 0.16; amplitude[1] = 0.1; amplitude[2] = 0.07; amplitude[3] = 0.045; amplitude[4] = 0.03;
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    vec3 k = normalize(vec3(hash(seed + fi * 3.1), hash(seed + fi * 5.7), hash(seed + fi * 7.3)) - 0.5) * (1.6 + fi * 1.35);
    float wave = dot(k, n) + 6.2831853 * hash(seed + fi * 11.9);
    lump += amplitude[i] * sin(wave);
    gradient += amplitude[i] * cos(wave) * k;
  }
  vec3 tangential = gradient - dot(gradient, n) * n;
  vec3 surface = n * (1.0 + lump);
  vec3 normal = normalize(n - tangential / (1.0 + lump));
  vec3 axes = instanceShape.xyz;
  vec3 local = surface * axes * radius;
  vWorld = instanceOffset + rotateBy(instanceSpin, local);
  vNormal = rotateBy(instanceSpin, normalize(normal / axes));
  vObject = surface * axes;
  vSeed = instanceShape.w;
  vRadius = radius;
  float tau = opticalDepth * ringWake(instanceOffset);
  float mu0 = abs(sunDirection.y);
  vLuck = hash(seed * 0.9453 + 3.1);
  // Of the sunlight the layer intercepts (F mu0 (1 - e^-tau/mu0)), the particles scatter their
  // albedo's share, about half of it into the layer: the light that fills their shadows.
  vDiffuse = 0.5 * dot(albedo, vec3(1.0 / 3.0)) * mu0 * (1.0 - exp(-tau / max(mu0, 0.02)));
  // Saturnshine from the planet's disk, which lies along the ring plane: it reaches into the layer
  // from the side the particle is on.
  float side = instanceOffset.y >= 0.0 ? 1.0 : -1.0;
  vTowardSaturn = normalize(saturnDirection + vec3(0.0, 0.35 * side, 0.0));
  vSideways = exp(-tau * (1.0 - ringCdf(abs(instanceOffset.y) / layerSigma)) / 0.35);
  vTint = 0.85 + 0.3 * hash(seed * 0.1784 + 1.7);
  vTau = tau;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}
`;

export const particleFragmentShader = /* glsl */ `
${lightingUniforms}
/** 1 for the detailed meshes: regolith grain in the shading. */
uniform float surfaceDetail;
varying vec3 vNormal;
varying vec3 vWorld;
varying vec3 vObject;
varying float vSeed;
varying float vLuck;
varying float vRadius;
varying float vSideways;
varying float vTint;
varying float vTau;
varying float vDiffuse;
varying vec3 vTowardSaturn;

// Arithmetic hash (no sine): cheap enough for the 40 lookups of the grain's slope.
float hash3(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
// Value noise, for the regolith's grain on nearby particles.
float grain(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}

void main() {
  vec3 N = normalize(vNormal);
  float detail = 1.0;
  if (surfaceDetail > 0.5) {
    vec3 q = vObject * 7.0 + vSeed * 31.0;
    vec3 e = vec3(0.07, 0.0, 0.0);
    float g0 = grain(q);
    vec3 bump = vec3(grain(q + e.xyy) - g0, grain(q + e.yxy) - g0, grain(q + e.yyx) - g0) / 0.07;
    N = normalize(N - 0.12 * (bump - dot(bump, N) * N));
    detail = 0.86 + 0.28 * grain(q * 2.3);
  }
  vec3 V = normalize(cameraPosition - vWorld);
  float mu0 = abs(sunDirection.y);
  // Regolith-covered ice: half Lambert, half Lommel-Seeliger, with an opposition surge.
  float cosSun = max(dot(N, sunDirection), 0.0);
  float cosView = max(dot(N, V), 0.0);
  float shape = 0.5 * cosSun + cosSun * cosView / max(cosSun + cosView, 1e-3);
  // Phase angle from its chord, sqrt(2(1 - cos)): exact enough for the narrow surge.
  float phaseAngle = sqrt(max(2.0 - 2.0 * dot(sunDirection, V), 0.0));
  float surge = 1.0 + 0.5 * exp(-phaseAngle / 0.05);
  // Sunlight reaching this point through the particles between it and the lit face. The Sun is
  // nearly a point from Saturn, so shadows are sharp: each particle has its own threshold, and its
  // shadow line lies where the transmission at its surface passes it (a little uneven). About that
  // fraction of the particles at each height is lit there.
  float h = vWorld.y + 0.25 * vRadius * sin(dot(vObject, vec3(3.1, 2.3, 1.7)) + vSeed * 20.0);
  float above = 1.0 - ringCdf(sign(sunDirection.y) * h / layerSigma);
  float transmission = exp(-vTau * above / max(mu0, 0.02));
  float lit = smoothstep(vLuck - 0.03, vLuck + 0.03, transmission);
  float direct = sunIrradiance * lit * shape * surge;
  float planetshine = saturnIrradiance * vSideways * max(dot(N, vTowardSaturn), 0.0);
  float diffuse = sunIrradiance * vDiffuse * (0.6 + 0.4 * N.y * sign(sunDirection.y));
  vec3 color = albedo * vTint * detail * (direct + planetshine + max(diffuse, 0.0)) / 3.14159265;
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const sheetVertexShader = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

/**
 * The particles too small to draw at each distance, as a thin sheet at the mid-plane, shaded like
 * the ring sheet of the main view (Lambertian on the ring normal, with a transmitted glow on the
 * unlit face) so the two meet seamlessly where the main view takes over (`mainNear`).
 */
export const sheetFragmentShader = /* glsl */ `
${lightingUniforms}
${wakeGlsl}
uniform float focalPx;
uniform float minPixels;
uniform float mainNear;
uniform float sizeIndex;
uniform float minRadius;
uniform float maxRadius;
uniform float smallestDrawn;
varying vec3 vWorld;

float fractionBelow(float r) {
  if (r <= minRadius) return 0.0;
  if (r >= maxRadius) return 1.0;
  float e = sizeIndex;
  if (abs(e) < 1e-4) return log(r / minRadius) / log(maxRadius / minRadius);
  return (pow(r, e) - pow(minRadius, e)) / (pow(maxRadius, e) - pow(minRadius, e));
}

void main() {
  vec4 view = viewMatrix * vec4(vWorld, 1.0);
  if (-view.z > mainNear) discard;
  float distanceM = length(view.xyz);
  // Particles fade in over 0.8-1.4 x minPixels; at 1.1 x they show half their cross-section.
  float unresolved = fractionBelow(max(distanceM * minPixels * 1.1 / (2.0 * focalPx), smallestDrawn));
  vec3 toCamera = normalize(cameraPosition - vWorld);
  float mu = max(abs(toCamera.y), 0.01);
  // Wakes closer together on screen than a few pixels would alias: blend them to their mean (1).
  float wakePixels = wakeWavelength * focalPx * mu / max(distanceM, 1.0);
  float wake = mix(1.0, ringWake(vWorld), smoothstep(1.5, 4.0, wakePixels));
  float tau = opticalDepth * wake * unresolved;
  float alpha = 1.0 - exp(-tau / mu);
  float mu0 = abs(sunDirection.y);
  bool litFace = sign(cameraPosition.y) == sign(sunDirection.y);
  float light = litFace ? mu0 : mu0 * 0.35 * exp(-opticalDepth * wake / max(mu0, 0.08));
  float planetshine = saturnIrradiance * 0.25;
  vec3 color = albedo * (sunIrradiance * light + planetshine) / 3.14159265;
  // Premultiplied: the sheet adds its own light and hides what is behind it by alpha.
  gl_FragColor = vec4(color * alpha, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
