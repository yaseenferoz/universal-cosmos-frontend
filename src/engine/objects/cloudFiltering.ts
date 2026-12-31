import type { MeshStandardMaterial } from "three";

/** Cloud texture fades in where each map texel spans more than ~1.5 pixels (fully beyond 4). */
export const CLOUD_DETAIL_TEXELS_PER_PIXEL: readonly [number, number] = [0.7, 0.25];
/** Standard deviation of cosmosCloudTexture (mean 0.5), measured over 200,000 points on the shell. */
export const CLOUD_TEXTURE_SD = 0.113;
/** Share of the observed cover kept as thin haze under the detailed clouds. */
const HAZE = 0.2;

/** Fractal texture value (mean 0.5) mapped to a near-uniform 0..1 value (logistic CDF, within 2%). */
export function uniformCloudTexture(texture: number): number {
  return 1 / (1 + Math.exp((-1.702 * (texture - 0.5)) / CLOUD_TEXTURE_SD));
}

/** Half-width of the opacity ramp at a cloud edge, in units of cover (narrower near 0 and 1). */
const EDGE = 0.06;

/**
 * Detailed cloud opacity at one point: the observed cover thresholded against uniform noise, so
 * a texel with 30 % cover shows crisp cloud over ~30 % of its area. Cross-faded with the
 * observed cover by `detail` (0: unchanged), which keeps the mean cover at every detail level.
 */
export function detailedCloudCover(cover: number, uniform: number, detail: number): number {
  if (cover <= 0 || cover >= 1) return cover;
  // The ramp stays inside 0..1, so clear stays clear, overcast stays overcast and the mean is exact.
  const width = Math.max(1e-4, Math.min(EDGE, cover, 1 - cover));
  const crisp = Math.min(1, Math.max(0, (cover - uniform) / (2 * width) + 0.5));
  return cover + (crisp - cover) * (1 - HAZE) * detail;
}

/**
 * Catmull-Rom (bicubic) interpolation of the cloud opacity map where it is magnified on screen.
 * Earth's cloud composite has ~20 km texels, so from low orbit each texel covers many pixels and
 * bilinear filtering shows diamond-shaped blocks. Bicubic interpolation passes through the same
 * texel values with smooth edges; it adds no detail. Nine bilinear taps (the weights of the four
 * centre texels folded into shared taps); minified pixels keep the standard mipmapped lookup.
 */
export const CLOUD_FILTER_GLSL = /* glsl */ `
float cosmosCatmullRom(sampler2D map, vec2 uv) {
  vec2 size = vec2(textureSize(map, 0));
  vec2 position = uv * size;
  vec2 centre = floor(position - 0.5) + 0.5;
  vec2 f = position - centre;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 t0 = (centre - 1.0) / size;
  vec2 t3 = (centre + 2.0) / size;
  vec2 t12 = (centre + w2 / w12) / size;
  float value = 0.0;
  value += textureLod(map, vec2(t0.x, t0.y), 0.0).g * w0.x * w0.y;
  value += textureLod(map, vec2(t12.x, t0.y), 0.0).g * w12.x * w0.y;
  value += textureLod(map, vec2(t3.x, t0.y), 0.0).g * w3.x * w0.y;
  value += textureLod(map, vec2(t0.x, t12.y), 0.0).g * w0.x * w12.y;
  value += textureLod(map, vec2(t12.x, t12.y), 0.0).g * w12.x * w12.y;
  value += textureLod(map, vec2(t3.x, t12.y), 0.0).g * w3.x * w12.y;
  value += textureLod(map, vec2(t0.x, t3.y), 0.0).g * w0.x * w3.y;
  value += textureLod(map, vec2(t12.x, t3.y), 0.0).g * w12.x * w3.y;
  value += textureLod(map, vec2(t3.x, t3.y), 0.0).g * w3.x * w3.y;
  return clamp(value, 0.0, 1.0);
}
// Hash and value noise without sin(), which loses precision on GPUs at large arguments.
float cosmosHash(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float cosmosValueNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float x00 = mix(cosmosHash(i), cosmosHash(i + vec3(1.0, 0.0, 0.0)), u.x);
  float x10 = mix(cosmosHash(i + vec3(0.0, 1.0, 0.0)), cosmosHash(i + vec3(1.0, 1.0, 0.0)), u.x);
  float x01 = mix(cosmosHash(i + vec3(0.0, 0.0, 1.0)), cosmosHash(i + vec3(1.0, 0.0, 1.0)), u.x);
  float x11 = mix(cosmosHash(i + vec3(0.0, 1.0, 1.0)), cosmosHash(i + vec3(1.0, 1.0, 1.0)), u.x);
  return mix(mix(x00, x10, u.y), mix(x01, x11, u.y), u.z);
}
// Fractal texture at 32 km down to 2 km wavelengths (0..1, mean 0.5); octaves finer than a
// pixel fall back to their mean, so the pattern does not shimmer.
float cosmosCloudTexture(vec3 km, float pixelKm) {
  float sum = 0.0, norm = 0.0, amplitude = 1.0, wavelength = 32.0;
  for (int i = 0; i < 5; i++) {
    float resolved = 1.0 - smoothstep(0.35, 0.7, pixelKm / wavelength);
    sum += amplitude * mix(0.5, cosmosValueNoise(km / wavelength + float(i) * 7.31), resolved);
    norm += amplitude;
    amplitude *= 0.55;
    wavelength *= 0.5;
  }
  return sum / norm;
}
float cosmosCloudOpacity(sampler2D map, vec2 uv) {
  float standard = texture2D(map, uv).g;
  // Texels per pixel along the more minified axis: below ~0.5 the map is magnified.
  vec2 texels = fwidth(uv) * vec2(textureSize(map, 0));
  float magnified = 1.0 - smoothstep(0.35, 0.7, max(texels.x, texels.y));
  return magnified > 0.0 ? mix(standard, cosmosCatmullRom(map, uv), magnified) : standard;
}
`;

/**
 * Install the filter in a cloud material whose opacity comes from its alphaMap, on a shell of
 * `radiusKm`. Where the map is strongly magnified (low orbit), illustrative fractal texture breaks
 * up the edges of the observed cloud cover and shades cloud tops: clear areas stay clear and
 * overcast stays overcast; only structure finer than the map's ~20 km texels is invented.
 */
export function configureCloudFiltering(material: MeshStandardMaterial, radiusKm: number): void {
  const previous = material.onBeforeCompile;
  const previousKey = material.customProgramCacheKey();
  const [start, full] = CLOUD_DETAIL_TEXELS_PER_PIXEL;
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    if (!shader.fragmentShader.includes("#include <alphamap_fragment>") || !shader.vertexShader.includes("#include <begin_vertex>"))
      throw new Error("Cloud filtering requires the standard alphaMap and vertex shader hooks.");
    shader.uniforms.cosmosCloudRadiusKm = { value: radiusKm };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vCosmosCloudPoint;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvCosmosCloudPoint = position;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vCosmosCloudPoint;\nuniform float cosmosCloudRadiusKm;")
      .replace("#include <alphamap_pars_fragment>", `#include <alphamap_pars_fragment>\n#ifdef USE_ALPHAMAP\n${CLOUD_FILTER_GLSL}\n#endif`)
      .replace("#include <alphamap_fragment>", `#ifdef USE_ALPHAMAP
        float cosmosCover = cosmosCloudOpacity(alphaMap, vAlphaMapUv);
        vec2 cosmosTexels = fwidth(vAlphaMapUv) * vec2(textureSize(alphaMap, 0));
        float cosmosDetail = 1.0 - smoothstep(${full.toFixed(2)}, ${start.toFixed(2)}, max(cosmosTexels.x, cosmosTexels.y));
        if (cosmosDetail > 0.0) {
          vec3 cosmosKm = normalize(vCosmosCloudPoint) * cosmosCloudRadiusKm;
          float cosmosTexture = cosmosCloudTexture(cosmosKm, length(fwidth(cosmosKm)));
          // Threshold the observed cover against uniform noise (see detailedCloudCover): crisp
          // fractal clouds over the same share of each texel; clear stays clear, overcast overcast.
          float cosmosUniform = 1.0 / (1.0 + exp(-1.702 * (cosmosTexture - 0.5) / ${CLOUD_TEXTURE_SD.toFixed(3)}));
          float cosmosEdge = max(1e-4, min(${EDGE.toFixed(2)}, min(cosmosCover, 1.0 - cosmosCover)));
          float cosmosCrisp = cosmosCover <= 0.0 || cosmosCover >= 1.0 ? cosmosCover
            : clamp((cosmosCover - cosmosUniform) / (2.0 * cosmosEdge) + 0.5, 0.0, 1.0);
          cosmosCover = mix(cosmosCover, cosmosCrisp, ${(1 - HAZE).toFixed(2)} * cosmosDetail);
          diffuseColor.rgb *= mix(1.0, 0.86 + 0.28 * cosmosTexture, cosmosDetail);
        }
        diffuseColor.a *= cosmosCover;
      #endif`);
  };
  material.customProgramCacheKey = () => `${previousKey}-cloud-detail-v6`;
}
