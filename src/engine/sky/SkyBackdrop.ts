import {
  BufferAttribute, BufferGeometry, Color, Mesh, ShaderMaterial, SRGBColorSpace, type Texture, Vector3, Vector4,
} from "three";
import { fetchImageTexture } from "../loaders/ScientificTextureLoader";
import { glowLevelFor } from "../effects/DeepSky";
import { MOONLIGHT_EXTINCTION } from "./skyBrightness";
import type { ProjectionUniforms } from "./skyShaders";

/**
 * The sky behind the stars, one full-screen pass. For each pixel the shader finds the direction
 * (the inverse stereographic projection) and adds three kinds of light, in nanolamberts:
 * night-sky glow (light pollution and airglow, brighter toward the horizon), twilight or daylight
 * (brighter toward the Sun and the horizon) and moonlight (the Krisciunas & Schaefer 1991
 * scattering law, evaluated per pixel). The total is shown on a logarithmic brightness scale.
 * The spread of glow and twilight across the sky and all the colours are illustrative; the
 * zenith brightness they start from is computed (skyBrightness.ts).
 *
 * The Milky Way is the NASA SVS Deep Star Maps 2020 J2000 map the rest of the app uses (see
 * ASSET_SOURCES.md), sampled at a coarse mip level so that it reads as diffuse light.
 */
const SKY_TEXTURE = "/textures/deep-sky-2048.webp?v=2020ha2";

const vertexShader = /* glsl */ `
  varying vec2 vNdc;
  void main() {
    vNdc = position.xy;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform mat3 skyToHorizon;
  uniform mat3 horizonToView;
  uniform vec2 projectionScale;
  uniform float groundOn;
  uniform sampler2D milkyWayMap;
  uniform float milkyWayOn;
  uniform float milkyWayLod;
  uniform float milkyWay;
  uniform float glowNl;
  uniform vec3 glowColor;
  uniform float twilightNl;
  uniform vec3 sunEnu;
  uniform float sunAltDeg;
  uniform vec3 moonEnu;
  uniform float moonTerm;
  uniform vec4 moonDisc;
  uniform float extinctionK;
  varying vec2 vNdc;

  const float PI = 3.141592653589793;

  float airmassScatter(float zenithDeg) {
    float s = sin(radians(clamp(zenithDeg, 0.0, 90.0)));
    return inversesqrt(1.0 - 0.96 * s * s);
  }

  void main() {
    // Inverse stereographic projection: NDC -> view direction -> east, north, up.
    vec2 p = vNdc / projectionScale;
    float rho2 = dot(p, p);
    vec3 view = vec3(4.0 * p, 4.0 - rho2) / (4.0 + rho2);
    vec3 enu = normalize(transpose(horizonToView) * view);
    float sinAlt = enu.z;
    float altDeg = degrees(asin(clamp(sinAlt, -1.0, 1.0)));
    float h = max(sinAlt, 0.0);
    float zenithDeg = 90.0 - max(altDeg, 0.0);

    // Night glow: brighter toward the horizon (van Rhijn-like rise and lamp domes; illustrative).
    float glow = glowNl * (1.0 + 1.6 * pow(1.0 - h, 3.0));
    // Twilight and daylight: zenith value spread toward the Sun and the horizon (illustrative).
    float psi = degrees(acos(clamp(dot(enu, sunEnu), -1.0, 1.0)));
    float sunward = exp(-psi / 32.0);
    float twilight = twilightNl * (0.7 + 1.1 * pow(1.0 - h, 3.0)) * (1.0 + 2.2 * sunward * (0.4 + pow(1.0 - h, 2.0)));
    // Moonlight: K&S scattering by angle from the Moon, extinction along the line of sight.
    float rho = max(degrees(acos(clamp(dot(enu, moonEnu), -1.0, 1.0))), 0.5);
    float scatter = pow(10.0, 5.36) * (1.06 + pow(cos(radians(rho)), 2.0)) + pow(10.0, 6.15 - rho / 40.0);
    float moon = moonTerm * scatter * (1.0 - pow(10.0, -0.4 * extinctionK * airmassScatter(zenithDeg)));

    float total = glow + twilight + moon;
    // Sunset colours toward the Sun near the horizon while the Sun is within a few degrees of it.
    float warmth = exp(-pow((sunAltDeg + 1.5) / 6.0, 2.0)) * pow(1.0 - h, 3.0) * (0.35 + 0.65 * sunward);
    vec3 dayColor = mix(vec3(0.24, 0.45, 1.0), vec3(1.0, 0.5, 0.22), clamp(warmth, 0.0, 1.0));
    vec3 color = (glow * glowColor + twilight * dayColor + moon * vec3(0.36, 0.52, 1.0)) / max(total, 1e-6);
    // Logarithmic display scale: about 50 nL (a natural dark sky) is black, 1e9 nL (day) is full;
    // the power keeps light-polluted night skies dim while twilight and day stay bright.
    float level = pow(clamp((log(max(total, 1.0)) / log(10.0) - 1.62) / 7.3, 0.0, 1.0), 1.2);
    vec3 sky = color * level * level * 1.15;

    // The Milky Way lies behind the Moon; the sky's own glow is in front of it.
    if (milkyWayOn > 0.5 && milkyWay > 0.001 && dot(enu, moonDisc.xyz) < moonDisc.w) {
      vec3 j2000 = transpose(skyToHorizon) * enu;
      float ra = atan(j2000.y, j2000.x);
      float dec = asin(clamp(j2000.z, -1.0, 1.0));
      vec2 uv = vec2(fract(0.5 - ra / (2.0 * PI)), 0.5 + dec / PI);
      // One mip coarser than the orbit views (about 0.7 deg per texel) so the survey's faint unresolved
      // stars read as smooth light; the finer level only deepens the dust lanes.
      // Rows shrink as cos(dec) toward the celestial poles; coarser levels there avoid radial streaks.
      float polar = min(-log2(max(cos(dec), 1e-3)), 4.0);
      vec3 coarse = textureLod(milkyWayMap, uv, milkyWayLod + 1.0 + polar).rgb;
      vec3 fine = textureLod(milkyWayMap, uv, milkyWayLod + polar).rgb;
      vec3 diffuse = mix(coarse, min(fine, coarse), 0.5);
      // The map's red H-alpha layer is an enhancement the eye cannot see; cap red near the
      // starlight's own balance, then keep only a trace of colour (night vision is nearly colourless).
      diffuse.r = min(diffuse.r, diffuse.g * 1.45);
      float grey = dot(diffuse, vec3(0.2126, 0.7152, 0.0722));
      diffuse = mix(vec3(grey) * vec3(0.94, 0.97, 1.04), diffuse, 0.22);
      diffuse = diffuse / (vec3(1.0) + diffuse * 2.0);
      float extinction = altDeg > 0.0 ? pow(10.0, -0.4 * extinctionK * (airmassScatter(zenithDeg) - 1.0) * 3.0) : 1.0;
      sky += diffuse * milkyWay * extinction * 1.1;
    }

    // Sun glare close to the disc while it is up (display effect).
    float sunUp = smoothstep(-1.5, 0.5, sunAltDeg);
    sky += sunUp * (1.4 * exp(-psi / 1.2) + 0.22 * exp(-psi / 9.0)) * vec3(1.0, 0.94, 0.82);

    if (altDeg < 0.0) {
      if (groundOn > 0.5) {
        // Ground: dark, faintly lit by the sky, with a thin haze line at the horizon.
        float haze = exp(altDeg / 0.6);
        vec3 ground = vec3(0.010, 0.011, 0.012) + color * level * level * 0.22;
        sky = mix(ground, sky, haze * 0.55);
      } else {
        sky = sky * 0.55 + vec3(0.012, 0.004, 0.0);
      }
    }
    gl_FragColor = vec4(sky, 1.0);
    #include <colorspace_fragment>
  }
`;

export interface BackdropState {
  glowNl: number;
  glowColor: Color;
  twilightNl: number;
  /** East, north, up. */
  sunEnu: Vector3;
  sunAltDeg: number;
  moonEnu: Vector3;
  /** K&S I* · 10^(−0.4 k X_moon), zero with the Moon down. */
  moonTerm: number;
  /** The Moon's apparent direction (east, north, up) and the cosine of its radius. */
  moonDisc: Vector4;
  milkyWay: number;
}

export class SkyBackdrop {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private texture: Texture | null = null;
  private disposed = false;

  constructor(projection: ProjectionUniforms) {
    const geometry = new BufferGeometry();
    // One triangle covering the screen.
    geometry.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const material = new ShaderMaterial({
      uniforms: {
        ...projection,
        milkyWayMap: { value: null as Texture | null },
        milkyWayOn: { value: 0 },
        milkyWayLod: { value: 1 },
        milkyWay: { value: 0 },
        glowNl: { value: 50 },
        glowColor: { value: new Color(0.6, 0.66, 0.78) },
        twilightNl: { value: 0 },
        sunEnu: { value: new Vector3(0, 0, -1) },
        sunAltDeg: { value: -90 },
        moonEnu: { value: new Vector3(0, 0, -1) },
        moonTerm: { value: 0 },
        moonDisc: { value: new Vector4(0, 0, -1, 2) },
        extinctionK: { value: MOONLIGHT_EXTINCTION },
      },
      vertexShader,
      fragmentShader,
      depthTest: false,
      depthWrite: false,
    });
    this.mesh = new Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 0;
  }

  load(): void {
    void fetchImageTexture(SKY_TEXTURE, 60_000).then((texture) => {
      if (this.disposed) {
        texture.dispose();
        const image: unknown = texture.image;
        if (typeof ImageBitmap !== "undefined" && image instanceof ImageBitmap) image.close();
        return;
      }
      texture.colorSpace = SRGBColorSpace;
      this.texture = texture;
      const uniforms = this.mesh.material.uniforms;
      uniforms.milkyWayMap.value = texture;
      uniforms.milkyWayOn.value = 1;
      const image = texture.image as { width?: number } | undefined;
      uniforms.milkyWayLod.value = glowLevelFor(image?.width ?? 2048);
    }).catch(() => {
      // The sky still works without the Milky Way map.
    });
  }

  update(state: BackdropState): void {
    const u = this.mesh.material.uniforms;
    u.glowNl.value = state.glowNl;
    (u.glowColor.value as Color).copy(state.glowColor);
    u.twilightNl.value = state.twilightNl;
    (u.sunEnu.value as Vector3).copy(state.sunEnu);
    u.sunAltDeg.value = state.sunAltDeg;
    (u.moonEnu.value as Vector3).copy(state.moonEnu);
    u.moonTerm.value = state.moonTerm;
    (u.moonDisc.value as Vector4).copy(state.moonDisc);
    u.milkyWay.value = state.milkyWay;
  }

  dispose(): void {
    this.disposed = true;
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    if (this.texture) {
      this.texture.dispose();
      const image: unknown = this.texture.image;
      if (typeof ImageBitmap !== "undefined" && image instanceof ImageBitmap) image.close();
    }
  }
}

