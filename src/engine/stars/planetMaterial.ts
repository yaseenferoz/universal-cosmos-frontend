import { AdditiveBlending, Color, FrontSide, Group, Mesh, ShaderMaterial, Vector3, type Data3DTexture, type SphereGeometry } from "three";
import { glowExposure, type PlanetLook, type ThermalModel } from "./planetAppearance";

/**
 * Shaders for the illustrative exoplanet globes of the star map (see planetAppearance.ts for
 * what is measured and what is assumed). Everything is computed in the planet's object axes
 * (radius 1), where screen-space derivatives stay well inside float range; view-space positions
 * in parsecs would underflow when squared.
 */

/**
 * Height of the haze shell above the surface or cloud deck, in planet radii. The halo uses a scale
 * height of a fifth of it, 1% of the radius: near the real value for warm sub-Neptunes, but far
 * above it for giants (Jupiter's is 0.04%), whose limb haze would otherwise be thinner than a pixel.
 */
export const ATMOSPHERE_SHELL = 0.05;

/** Lattice size of the noise volume (createNoiseVolume). */
const NOISE_SIZE = 64;

const NOISE = /* glsl */ `
  uniform highp sampler3D noiseVolume;
  vec3 hash3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
  // Smooth value noise in one fetch: trilinear filtering between lattice values, with the
  // coordinate's fraction eased so the blend is smooth. Explicit LOD: no derivatives in loops.
  float noise(vec3 x) {
    vec3 i = floor(x), f = fract(x);
    return textureLod(noiseVolume, (i + f * f * (3.0 - 2.0 * f) + 0.5) / ${NOISE_SIZE}.0, 0.0).r;
  }
  float fbm(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * noise(p); p *= 2.03; a *= 0.5; } return s; }
  // Distances to the nearest and second-nearest feature points (F1, F2); the nearest one's random values.
  vec2 cellular(vec3 p, out vec3 nearest) {
    vec3 cell = floor(p), f = fract(p);
    float f1 = 9.0, f2 = 9.0;
    nearest = vec3(0.0);
    for (int z = -1; z <= 1; z++)
      for (int y = -1; y <= 1; y++)
        for (int x = -1; x <= 1; x++) {
          vec3 g = vec3(float(x), float(y), float(z));
          vec3 r = hash3(cell + g);
          vec3 d = g + r - f;
          float dist = dot(d, d);
          if (dist < f1) { f2 = f1; f1 = dist; nearest = r; }
          else if (dist < f2) f2 = dist;
        }
    return sqrt(vec2(f1, f2));
  }
`;

const PLANET_VERTEX = /* glsl */ `
  varying vec3 vObject;
  varying vec3 vViewObject;
  void main() {
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    vObject = position;
    // The eye relative to this point in object units (planet radii): the model-view rotation
    // transposed, its uniform scale divided out. Linear in position, so it interpolates exactly
    // (a per-vertex unit vector does not, which showed as beads along the limb).
    mat3 rotation = mat3(modelViewMatrix);
    vViewObject = transpose(rotation) * (-view.xyz) / dot(rotation[0], rotation[0]);
    gl_Position = projectionMatrix * view;
  }
`;

/**
 * One program per family, chosen with a define: CLOUDS (cloud decks), LAVA (molten rock) or
 * neither (solid rock). As one program with uniform branches it took 29 s to link on ANGLE/D3D11,
 * which unrolls loops; each variant is a fraction of that. The relief's slope is summed
 * analytically inside the crater loop: a screen-space derivative of a loop's result forces the
 * compiler to unroll everything around it.
 */
const PLANET_FRAGMENT = /* glsl */ `
  uniform vec3 baseColor, bandColor, accentColor, hazeColor, lightColor, lightDirObject;
  uniform float banded, bands, turbulence, craters, frost, spot, spotLatitude, haze, redistribution, crust, seed, cloudCover;
  uniform float substellarK, internalK, exposure;
  uniform vec3 thermalScale, thermalExponent;
  varying vec3 vObject;
  varying vec3 vViewObject;
  ${NOISE}
  #if !defined(CLOUDS) && !defined(LAVA)
  // Bowl-shaped craters with raised rims in a fraction of the cells. Each nearby crater adds its
  // own profile (ending within 0.64 cells), so height and slope are continuous across cell
  // borders. Returns the slope (in p's units) and height; ejecta brightens around some craters.
  vec4 craterField(vec3 p, float density, inout float ejecta) {
    vec3 cell = floor(p), f = fract(p);
    vec4 sum = vec4(0.0);
    for (int z = -1; z <= 1; z++)
      for (int y = -1; y <= 1; y++)
        for (int x = -1; x <= 1; x++) {
          vec3 g = vec3(float(x), float(y), float(z));
          vec3 r = hash3(cell + g);
          vec3 delta = f - g - r;
          float radius = mix(0.15, 0.4, r.x);
          float d = length(delta) / radius;
          float present = step(r.y, density * 0.75) * step(d, 1.6);
          float inside = step(d, 1.0);
          float rim = exp(-(d - 1.0) * (d - 1.0) * 16.0);
          float h = 0.55 * (d * d - 1.0) * inside + 0.35 * rim;
          float slope = 1.1 * d * inside - 11.2 * (d - 1.0) * rim;
          sum += present * vec4(slope / radius * delta / max(length(delta), 1e-5), h);
          ejecta += present * step(0.6, r.z) * (1.0 - smoothstep(1.0, 1.6, d));
        }
    return sum;
  }
  #endif
  void main() {
    vec3 o = normalize(vObject);
    vec3 s = vec3(97.0, 57.0, 31.0) * seed;
    vec3 L = normalize(lightDirObject), V = normalize(vViewObject);
    float muSun = dot(o, L);
    float detail = fbm(o * 7.0 + s);
    vec3 n = o;
    float heat = 0.0; // relative temperature change (lava worlds)
    float ownHeat = 1.0; // relative change of a young giant's own heat across its disk
    vec3 albedo;
  #ifdef CLOUDS
    // Belts and zones, bent by eddies (two levels of warping) stretched along the jets.
    vec3 q = vec3(o.x * 1.5, o.y * 7.0, o.z * 1.5);
    float w1 = fbm(q + s) - 0.5;
    float w2 = fbm(q * 2.3 + s.zxy + w1 * 2.5) - 0.5;
    float y = o.y + turbulence * (0.07 * w1 + 0.045 * w2);
    float phase = seed * 6.2832;
    // Irregular belt widths: smooth noise along latitude with a periodic part.
    float profile = 0.55 * noise(vec3(y * bands * 1.7, seed * 11.0, 0.5)) + 0.45 * (0.5 + 0.5 * sin(y * bands * 3.14159 + phase));
    albedo = mix(baseColor, bandColor, smoothstep(0.35, 0.65, profile) * banded);
    // Fine streaks drawn out by the jets.
    albedo *= 0.86 + 0.28 * mix(detail, fbm(vec3(o.x * 4.0, y * 60.0, o.z * 4.0) + s.yzx + w2), 0.8);
    // Small ovals, pale or dark, more of them in turbulent atmospheres.
    vec3 r;
    vec2 c = cellular(vec3(o.x * 6.0, y * 10.0, o.z * 6.0) + s, r);
    float oval = (1.0 - smoothstep(0.08, 0.22, c.x)) * step(r.y, 0.18 * turbulence);
    albedo = mix(albedo, mix(accentColor, baseColor * 1.15, step(0.5, r.z)), oval * 0.6);
    albedo = mix(albedo, bandColor * 0.85, smoothstep(0.72, 0.97, abs(o.y)) * 0.5);
    // A long-lived storm.
    float lon = atan(o.z, o.x) - phase;
    vec2 e = vec2(atan(sin(lon), cos(lon)) * cos(spotLatitude) / 0.2, (asin(clamp(y, -1.0, 1.0)) - spotLatitude) / 0.085);
    float storm = exp(-dot(e, e) * (1.05 + 0.5 * w2));
    albedo = mix(albedo, accentColor, spot * smoothstep(0.2, 0.65, storm));
    // A self-luminous giant's thicker cloud belts radiate from higher, cooler levels: a 1-2%
    // change in temperature, which in red light (the Wien tail) is a 20-40% change in brightness,
    // like the variability of brown dwarfs.
    ownHeat = 1.0 - 0.015 * smoothstep(0.35, 0.65, profile) * banded - 0.01 * (detail - 0.5);
  #else
    float province = fbm(o * 1.8 + s.zyx);
    albedo = mix(baseColor, bandColor, smoothstep(0.46, 0.6, province));
    albedo *= 0.82 + 0.36 * detail;
    #ifdef LAVA
    // Molten where the airless dayside is above basalt's melting range (1300-1700 K), with
    // drifting crust plates that close up toward the terminator; solid crust beyond.
    float melt = smoothstep(1300.0, 1700.0, substellarK * pow(max(muSun, 0.0), 0.25));
    vec3 warp = vec3(noise(o * 3.0 + s.yzx), noise(o * 3.0 + s.zxy), province) - 0.5;
    vec3 r;
    vec2 c = cellular(o * 5.0 + warp * 1.4 + s, r);
    // Crust covers a cell's interior (away from its border) in a share of cells that grows as the melt thins.
    float crustCover = step(r.y, mix(0.15, 1.0, 1.0 - melt)) * smoothstep(0.03, 0.16, c.y - c.x);
    float convection = fbm(o * 14.0 + warp * 3.0 + s.zyx);
    // Open lava hottest (stirred by convection), plate rims glowing, plate interiors cooler.
    heat = (1.0 - crustCover) * (0.35 + 0.6 * (convection - 0.5)) - 0.6 * crustCover;
    albedo = mix(albedo * 0.55, albedo, crustCover);
    #else
    float ejecta = 0.0;
    vec4 big = craterField(o * 4.0 + s, craters, ejecta);
    vec4 small = craterField(o * 11.0 + s.yzx, craters, ejecta);
    albedo = mix(albedo, accentColor, clamp(ejecta * 0.6, 0.0, 1.0));
    float cap = smoothstep(1.0 - frost - 0.04, 1.0 - frost + 0.04, abs(o.y) + 0.14 * (detail - 0.5));
    albedo = mix(albedo, vec3(0.72, 0.76, 0.8), cap * step(0.001, frost));
    // Relief: the craters' slope tilts the normal (at most ~25 degrees), fading once they shrink
    // below a few pixels.
    vec3 slope = 4.0 * big.xyz + 5.5 * small.xyz;
    float footprint = max(length(dFdx(vObject)), length(dFdy(vObject)));
    vec3 tilt = 0.012 * (1.0 - smoothstep(0.004, 0.03, footprint)) * (slope - dot(slope, o) * o);
    n = normalize(o - tilt * min(1.0, 0.45 / max(length(tilt), 1e-6)));
    // Rocky worlds with air: white water- or CO2-ice clouds covering a share of the disk
    // (planetAppearance), swirled and drawn out along latitude by zonal winds, hiding the relief.
    // As on Earth, the equatorial rain belt and the mid-latitude storm tracks (about 60 degrees)
    // are cloudier than the dry subtropics near 30 degrees.
    if (cloudCover > 0.0) {
      vec3 cq = vec3(o.x * 3.0, o.y * 6.5, o.z * 3.0) + s.zxy;
      float swirl = fbm(cq * 0.6 + 3.1) - 0.5;
      float field = fbm(cq * 1.3 + vec3(swirl * 3.0, swirl * 0.8, -swirl * 3.0));
      float belts = 0.06 * cos(abs(asin(clamp(o.y, -1.0, 1.0))) * 6.0);
      float threshold = 0.48 + 0.24 * (0.5 - cloudCover) - belts;
      float cloud = smoothstep(threshold - 0.06, threshold + 0.09, field);
      albedo = mix(albedo, vec3(0.78, 0.8, 0.82), cloud * 0.92);
      n = normalize(mix(n, o, cloud));
    }
    #endif
  #endif
    float mu0 = max(dot(n, L), 0.0);
    float muView = max(dot(o, V), 0.0);
  #ifdef CLOUDS
    float lit = pow(mu0, 0.9) * pow(max(muView, 0.05), -0.1);          // Minnaert k = 0.9: a cloud deck's flattish disk
  #else
    float lit = mix(mu0, 2.0 * mu0 / (mu0 + max(muView, 0.05)), 0.5);  // Lommel-Seeliger with Lambert: airless regolith
  #endif
    lit *= smoothstep(-0.02, 0.05, muSun);
    vec3 color = albedo * lightColor * lit * 1.6;
    // Haze dims the surface along slant paths and scatters starlight, forward most (g = 0.6), past the terminator.
    float transmit = exp(-haze / max(muView, 0.08));
    float day = smoothstep(-0.25, 0.35, muSun);
    float phaseFn = mix(1.0, 0.64 / pow(1.36 - 1.2 * dot(-L, V), 1.5), 0.3);
    color = color * transmit + hazeColor * lightColor * (1.0 - transmit) * day * phaseFn * 0.9;
    // Planck emission at the local temperature (planetAppearance: localTemperature, thermalModel).
    float T = substellarK * pow((1.0 - redistribution) * max(muSun, 0.0) + redistribution * 0.25, 0.25) * (1.0 + crust * heat);
    // A young giant's own heat adds everywhere: T^4 = T_starlight^4 + T_int^4.
    float Ti = internalK * ownHeat;
    T = sqrt(sqrt(T * T * T * T + Ti * Ti * Ti * Ti));
    color += thermalScale / (exp(min(thermalExponent / max(T, 1.0), vec3(80.0))) - 1.0);
    // The eye adapts to a self-luminous planet's own glow (planetAppearance: glowExposure).
    color *= exposure;
    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const ATMOSPHERE_VERTEX = /* glsl */ `
  uniform float shell;
  varying vec3 vViewPosition;
  varying vec3 vCenter;
  varying float vRadius;
  void main() {
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    vViewPosition = view.xyz;
    vCenter = modelViewMatrix[3].xyz;
    vRadius = length(modelViewMatrix[0].xyz) / (1.0 + shell);
    gl_Position = projectionMatrix * view;
  }
`;

const ATMOSPHERE_FRAGMENT = /* glsl */ `
  uniform vec3 hazeColor, lightColor, lightDirView;
  uniform float haze, shell, exposure;
  varying vec3 vViewPosition;
  varying vec3 vCenter;
  varying float vRadius;
  void main() {
    vec3 dir = normalize(vViewPosition), L = normalize(lightDirView);
    // This sight line's closest approach to the planet's centre, in planet radii (exact, unlike the
    // tessellated globe, whose outline dips up to 0.2% inside the circle: the halo covers that).
    float along = dot(dir, vCenter);
    vec3 closest = dir * along - vCenter;
    float b = length(cross(dir, vCenter)) / vRadius;
    // Fade in across the limb over two pixels (and the facets' dip): a hard edge there is thinner
    // than a pixel and aliases into beads.
    float inner = smoothstep(0.9975 - 2.0 * fwidth(b), 1.0, b);
    if (inner <= 0.0 || along < 0.0) discard;
    float scaleHeight = shell / 5.0;
    float z = max(b - 1.0, 0.0);
    // Grazing column of an exponential atmosphere: √(2πR/H) times the vertical one.
    float tau = haze * sqrt(6.2832 / scaleHeight) * exp(-z / scaleHeight);
    float glow = (1.0 - exp(-tau)) * inner * (1.0 - smoothstep(0.7, 1.0, z / shell));
    // Lit where the sight line grazes the day side; forward scattering brightens a backlit limb.
    float day = smoothstep(-0.3, 0.3, dot(normalize(closest), L));
    float phaseFn = mix(1.0, 0.64 / pow(1.36 - 1.2 * dot(L, dir), 1.5), 0.3);
    gl_FragColor = vec4(hazeColor * lightColor * glow * day * phaseFn * 0.9 * exposure, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** Which program a look needs (see PLANET_FRAGMENT). */
function planetVariant(look: Pick<PlanetLook, "clouds" | "crust">): Record<string, string> {
  return look.clouds ? { CLOUDS: "" } : look.crust > 0 ? { LAVA: "" } : {};
}

/** The globe: surface or cloud deck, haze over the disk, reflected light and thermal glow. */
export function planetMaterial(look: PlanetLook, thermal: ThermalModel | null, starColor: Color, noise: Data3DTexture): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      noiseVolume: { value: noise },
      baseColor: { value: new Color(...look.base) },
      bandColor: { value: new Color(...look.band) },
      accentColor: { value: new Color(...look.accent) },
      hazeColor: { value: new Color(...look.hazeColor) },
      lightColor: { value: starColor.clone() },
      lightDirObject: { value: new Vector3(0, 0, 1) },
      banded: { value: look.banded },
      bands: { value: look.bands },
      turbulence: { value: look.turbulence },
      craters: { value: look.craters },
      frost: { value: look.frost },
      spot: { value: look.spot },
      spotLatitude: { value: look.spotLatitude },
      haze: { value: look.haze },
      redistribution: { value: look.redistribution },
      crust: { value: look.crust },
      seed: { value: look.seed },
      cloudCover: { value: look.cloudCover },
      substellarK: { value: thermal?.substellarK ?? 0 },
      internalK: { value: look.internalK },
      exposure: { value: glowExposure(look, thermal) },
      thermalScale: { value: new Vector3(...(thermal?.scale ?? [0, 0, 0])) },
      thermalExponent: { value: new Vector3(...(thermal?.exponent ?? [1, 1, 1])) },
    },
    defines: planetVariant(look),
    vertexShader: PLANET_VERTEX,
    fragmentShader: PLANET_FRAGMENT,
    // Drawn painter-style (renderOrder by distance): depth precision cannot span planets and kiloparsecs.
    transparent: true, depthTest: false, depthWrite: false,
  });
}

/** The haze seen beyond the limb (additive; the disk itself is hazed by planetMaterial). */
export function atmosphereMaterial(look: PlanetLook, starColor: Color, exposure = 1): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      hazeColor: { value: new Color(...look.hazeColor) },
      lightColor: { value: starColor.clone() },
      lightDirView: { value: new Vector3(0, 0, 1) },
      haze: { value: look.haze },
      shell: { value: ATMOSPHERE_SHELL },
      exposure: { value: exposure },
    },
    vertexShader: ATMOSPHERE_VERTEX,
    fragmentShader: ATMOSPHERE_FRAGMENT,
    side: FrontSide, transparent: true, depthTest: false, depthWrite: false, blending: AdditiveBlending,
  });
}

/**
 * One hidden globe per program and a haze shell for the scene's shader warm-up: every planet
 * shares these programs, which otherwise compiled during the first frame a system came into view.
 */
export function planetShaderWarmup(sphere: SphereGeometry, noise: Data3DTexture): { group: Group; dispose: () => void } {
  const look: PlanetLook = {
    kind: "rocky", label: "", base: [0.3, 0.3, 0.3], band: [0.2, 0.2, 0.2], accent: [0.4, 0.4, 0.4], clouds: false, banded: 0, bands: 0,
    turbulence: 0, craters: 0, frost: 0, spot: 0, spotLatitude: 0, haze: 0, hazeColor: [0.5, 0.5, 0.5], redistribution: 0, crust: 0, seed: 0,
    cloudCover: 0, internalK: 0, atmosphere: "none",
  };
  const white = new Color(1, 1, 1);
  const meshes = [
    new Mesh(sphere, planetMaterial(look, null, white, noise)),
    new Mesh(sphere, planetMaterial({ ...look, crust: 0.1 }, null, white, noise)),
    new Mesh(sphere, planetMaterial({ ...look, clouds: true }, null, white, noise)),
    new Mesh(sphere, atmosphereMaterial(look, white)),
  ];
  const group = new Group();
  group.name = "planet-shader-warmup";
  group.visible = false;
  group.add(...meshes);
  return {
    group,
    dispose: () => {
      for (const mesh of meshes) mesh.material.dispose();
      group.removeFromParent();
    },
  };
}
