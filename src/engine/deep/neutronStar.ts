import { AdditiveBlending, Color, Mesh, NormalBlending, PlaneGeometry, ShaderMaterial, SphereGeometry, Vector3 } from "three";
import { NEUTRON_STAR_RADIUS_KM } from "../../data/deep/pulsars";
import { apparentRadiusKm, neutronStarSchwarzschildKm } from "../../data/deep/pulsarGeometry";
import { blackbodyLinearRgb } from "../stars/stellarPhysics";
import { angleFromInfinity } from "./lensing";

/** Entries in the surface table, less one (the table has SURFACE_TABLE_SIZE + 1 values). */
export const SURFACE_TABLE_SIZE = 64;
/**
 * The surface is 10^5–10^6 K: far into the Rayleigh–Jeans tail, where every black body has the
 * same blue-white colour. 60,000 K is the hottest the colour routine takes, and is that colour.
 */
const SURFACE_COLOUR_K = 60_000;
/**
 * Display brightness of the surface. The real surface would saturate any display; this level
 * leaves the hotter polar caps and the warmer magnetic poles visible against it.
 */
const SURFACE_RADIANCE = 0.72;

/**
 * Where light from the surface reaches the camera. A ray traced back from a camera D km from the
 * centre, with impact parameter b, meets the surface (radius R) at polar angle ψ from the
 * camera's direction, ψ = Φ(R) − Φ(D) with Φ the angle swept from infinity (exact Schwarzschild
 * paths, lensing.ts). Sampled at b/b_max = 1 − (1 − t)², t = i / SURFACE_TABLE_SIZE, which is
 * dense near the limb, where ψ changes fastest; b_max = R / √(1 − Rs/R) is the grazing ray. Also
 * the sine of that ray's angle at the camera, which bounds the disk.
 */
export function surfaceTable(cameraKm: number, target: Float32Array = new Float32Array(SURFACE_TABLE_SIZE + 1)): { psi: Float32Array; sinThetaMax: number } {
  const rs = neutronStarSchwarzschildKm();
  const radius = NEUTRON_STAR_RADIUS_KM / rs, d = Math.max(cameraKm / rs, radius * 1.001);
  const bMax = radius / Math.sqrt(1 - 1 / radius);
  for (let i = 0; i <= SURFACE_TABLE_SIZE; i++) {
    const t = i / SURFACE_TABLE_SIZE;
    const fraction = Math.min(1 - 1e-9, 1 - (1 - t) ** 2);
    if (fraction <= 0) {
      target[i] = 0;
      continue;
    }
    const b = fraction * bMax, q = 1 / (b * b);
    target[i] = angleFromInfinity(1 / radius, q) - angleFromInfinity(1 / d, q);
  }
  return { psi: target, sinThetaMax: Math.min(1, (bMax * Math.sqrt(1 - 1 / d)) / d) };
}

/** Bright, smooth, featureless: a neutron star's surface has no feature larger than millimetres. */
function surfaceMaterial(capAngleRad: number, capBoost: number): ShaderMaterial {
  const [r, g, b] = blackbodyLinearRgb(SURFACE_COLOUR_K);
  const peak = Math.max(r, g, b);
  return new ShaderMaterial({
    uniforms: {
      cameraLocal: { value: new Vector3(0, 0, 1e4) },
      sinThetaMax: { value: 0.001 },
      psiTable: { value: new Float32Array(SURFACE_TABLE_SIZE + 1) },
      magneticAxis: { value: new Vector3(0, 1, 0) },
      capAngle: { value: capAngleRad },
      capBoost: { value: capBoost },
      colour: { value: new Color(r / peak, g / peak, b / peak) },
      radiance: { value: SURFACE_RADIANCE },
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocal;
      void main() {
        vLocal = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 cameraLocal, magneticAxis, colour;
      uniform float sinThetaMax, capAngle, capBoost, radiance;
      uniform float psiTable[${SURFACE_TABLE_SIZE + 1}];
      varying vec3 vLocal;
      float psiAt(float t) {
        float x = clamp(t, 0.0, 1.0) * ${SURFACE_TABLE_SIZE}.0;
        int i = int(min(floor(x), ${SURFACE_TABLE_SIZE - 1}.0));
        return mix(psiTable[i], psiTable[i + 1], x - float(i));
      }
      void main() {
        vec3 ray = normalize(vLocal - cameraLocal);
        vec3 toStar = -normalize(cameraLocal);
        float cosTheta = dot(ray, toStar);
        float sinTheta = sqrt(max(0.0, 1.0 - cosTheta * cosTheta));
        // b / b_max, which is also the sine of the angle the light leaves the surface at.
        float s = sinTheta / sinThetaMax;
        if (cosTheta <= 0.0 || s >= 1.0) discard;
        float psi = psiAt(1.0 - sqrt(1.0 - s));
        vec3 side = sinTheta > 1e-7 ? (ray - cosTheta * toStar) / sinTheta : vec3(0.0);
        vec3 normal = cos(psi) * -toStar + sin(psi) * side;
        float mu = sqrt(1.0 - s * s);
        // Hotter towards the magnetic poles (heat flows more easily along the field), hottest in
        // the polar caps where the open field lines meet the surface. Rayleigh–Jeans: brightness ∝ T.
        float c = abs(dot(normal, magneticAxis));
        float fieldTilt = 2.0 * c / sqrt(1.0 + 3.0 * c * c);
        float warmth = pow(fieldTilt * fieldTilt + 0.06 * (1.0 - fieldTilt * fieldTilt), 0.25);
        float cap = 1.0 - smoothstep(capAngle * 0.7, capAngle * 1.3, acos(min(1.0, c)));
        float brightness = radiance * (0.42 + 0.58 * mu) * (0.3 + 0.7 * warmth) * (1.0 + (capBoost - 1.0) * cap);
        // Anti-aliased limb.
        float edge = 1.0 - smoothstep(1.0 - 1.5 * fwidth(s), 1.0, s);
        gl_FragColor = vec4(colour * brightness, edge);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    blending: NormalBlending, depthTest: false, depthWrite: false, transparent: true,
  });
}

function glareMaterial(colour: Color): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { colour: { value: colour }, strength: { value: 1 } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 colour; uniform float strength; varying vec2 vUv;
      void main() {
        float r = length(vUv);
        if (r > 1.0) discard;
        // Glare (scatter in the eye or camera), as for the stars; not a halo around the star.
        float glow = exp(-r * 6.0) * 0.8 + exp(-r * 1.8) * 0.12;
        gl_FragColor = vec4(colour * glow * strength * (1.0 - r), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    blending: AdditiveBlending, transparent: true, depthTest: false, depthWrite: false,
  });
}

/** Rebuild the light-bending table when the camera's distance changes by more than this fraction. */
const TABLE_TOLERANCE = 0.004;
/** The glare plane's radius, in apparent radii. */
const GLARE_RADII = 6;

/**
 * The neutron star itself, in kilometres about its centre: a sphere just larger than the light
 * that can reach the camera (15.5 km > 14.8 km), shaded by tracing each pixel's ray back to the
 * surface along its bent path. So more than half the star is in view at once, and a polar cap
 * on the far side shows round the limb.
 */
export class NeutronStar {
  readonly surface: Mesh<SphereGeometry, ShaderMaterial>;
  readonly glare: Mesh<PlaneGeometry, ShaderMaterial>;
  private tableDistance = 0;

  constructor(capAngleRad: number, capBoost: number) {
    this.surface = new Mesh(new SphereGeometry(15.5, 64, 32), surfaceMaterial(capAngleRad, capBoost));
    this.surface.frustumCulled = false;
    this.glare = new Mesh(new PlaneGeometry(2, 2), glareMaterial(this.surface.material.uniforms.colour.value as Color));
    this.glare.scale.setScalar(apparentRadiusKm() * GLARE_RADII);
    this.glare.frustumCulled = false;
  }

  /** Camera position and the magnetic axis, both in the star's frame (km); the glare faces the camera. */
  update(cameraLocal: Vector3, magneticAxis: Vector3, cameraQuaternionLocal: { x: number; y: number; z: number; w: number }): void {
    const uniforms = this.surface.material.uniforms;
    (uniforms.cameraLocal.value as Vector3).copy(cameraLocal);
    (uniforms.magneticAxis.value as Vector3).copy(magneticAxis);
    const distance = cameraLocal.length();
    if (Math.abs(distance - this.tableDistance) > this.tableDistance * TABLE_TOLERANCE) {
      const table = surfaceTable(distance, uniforms.psiTable.value as Float32Array);
      uniforms.sinThetaMax.value = table.sinThetaMax;
      this.tableDistance = distance;
    }
    this.glare.quaternion.set(cameraQuaternionLocal.x, cameraQuaternionLocal.y, cameraQuaternionLocal.z, cameraQuaternionLocal.w);
  }

  dispose(): void {
    this.surface.geometry.dispose();
    this.surface.material.dispose();
    this.glare.geometry.dispose();
    this.glare.material.dispose();
  }
}
