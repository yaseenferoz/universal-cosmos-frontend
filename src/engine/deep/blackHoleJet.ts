import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, ShaderMaterial, Vector3,
} from "three";
import { skyBasis, type BlackHole, type Jet } from "../../data/deep/blackHoles";
import type { Vec3 } from "../../data/deep/milkyWay";

const DEG = Math.PI / 180;
/** Drawn from 30 Schwarzschild radii out (fading in over the first few hundred) to 5.4 kpc (1.6 kpc on the sky at 17°). */
const JET_START_RS = 30;
const JET_LENGTH_PC = 5400;
/** Width profile (Asada & Nakamura 2012): parabolic, w ∝ z^0.58, out to about 2.5 × 10⁵ Rs, then conical. */
const PARABOLIC_TO_RS = 2.5e5;
const WIDTH_SCALE = 1.2;
const RINGS = 96;
const SIDES = 14;
/** The receding counter-jet is much fainter: its light is beamed away from us. */
const COUNTER_JET = 0.04;

/** Unit vector along the approaching jet (engine axes) from its position angle and its angle to our line of sight. */
export function jetAxis(hole: BlackHole, jet: Jet): Vec3 {
  const { north, east, away } = skyBasis(hole.raDeg, hole.decDeg);
  const pa = jet.positionAngleDeg * DEG, i = jet.inclinationDeg * DEG;
  // Towards us is −away; on the sky the position angle runs from north through east.
  return [0, 1, 2].map((k) => -Math.cos(i) * away[k] + Math.sin(i) * (Math.cos(pa) * north[k] + Math.sin(pa) * east[k])) as Vec3;
}

/** Half-width of the jet (Rs) at distance z (Rs) from the black hole. */
export function jetHalfWidth(z: number): number {
  if (z <= PARABOLIC_TO_RS) return WIDTH_SCALE * z ** 0.58;
  return WIDTH_SCALE * PARABOLIC_TO_RS ** 0.58 * (z / PARABOLIC_TO_RS);
}

/**
 * M87's jet, illustrative: drawn along its measured direction, with the measured way it widens,
 * as a glowing tube (brighter where the line of sight through it is longer). Its brightness
 * along its length and its colour are illustrative; its knots are not drawn.
 */
export class BlackHoleJet {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;

  constructor(axis: Vec3, rsPc: number) {
    const j = new Vector3(...axis).normalize();
    const u = new Vector3().crossVectors(j, Math.abs(j.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0)).normalize();
    const v = new Vector3().crossVectors(j, u);
    const endRs = JET_LENGTH_PC / rsPc;
    const perJet = RINGS * (SIDES + 1);
    const positions = new Float32Array(2 * perJet * 3), normals = new Float32Array(2 * perJet * 3), glow = new Float32Array(2 * perJet);
    const indices: number[] = [];
    const radial = new Vector3();
    for (let side = 0; side < 2; side++) {
      const sign = side === 0 ? 1 : -1;
      for (let ring = 0; ring < RINGS; ring++) {
        const f = ring / (RINGS - 1);
        const z = JET_START_RS * (endRs / JET_START_RS) ** f;
        const width = jetHalfWidth(z);
        // Slowly fading along the jet, and out at both ends.
        const brightness = (z / JET_START_RS) ** -0.12 * Math.min(1, f / 0.1) * Math.min(1, (1 - f) / 0.15) * (side === 0 ? 1 : COUNTER_JET);
        for (let s = 0; s <= SIDES; s++) {
          const angle = (s / SIDES) * 2 * Math.PI;
          radial.copy(u).multiplyScalar(Math.cos(angle)).addScaledVector(v, Math.sin(angle));
          const k = side * perJet + ring * (SIDES + 1) + s;
          positions[k * 3] = (j.x * sign * z + radial.x * width) * rsPc;
          positions[k * 3 + 1] = (j.y * sign * z + radial.y * width) * rsPc;
          positions[k * 3 + 2] = (j.z * sign * z + radial.z * width) * rsPc;
          normals[k * 3] = radial.x;
          normals[k * 3 + 1] = radial.y;
          normals[k * 3 + 2] = radial.z;
          glow[k] = brightness;
          if (ring > 0 && s < SIDES) {
            const a = k - (SIDES + 1), b = a + 1, c = k, d = k + 1;
            indices.push(a, c, b, b, c, d);
          }
        }
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(positions, 3));
    geometry.setAttribute("normal", new BufferAttribute(normals, 3));
    geometry.setAttribute("glow", new BufferAttribute(glow, 1));
    geometry.setIndex(indices);
    this.mesh = new Mesh(geometry, new ShaderMaterial({
      uniforms: { jetColor: { value: new Color(0.32, 0.55, 1) }, brightness: { value: 1 } },
      vertexShader: `attribute float glow; varying float vGlow; varying vec3 vNormalView; varying vec3 vViewPosition;
        void main() {
          vec4 view = modelViewMatrix * vec4(position, 1.0);
          vViewPosition = view.xyz; vNormalView = normalMatrix * normal; vGlow = glow;
          gl_Position = projectionMatrix * view;
        }`,
      fragmentShader: `uniform vec3 jetColor; uniform float brightness; varying float vGlow; varying vec3 vNormalView; varying vec3 vViewPosition;
        void main() {
          // Front and back faces together: the length of the line of sight through a cylinder.
          float through = abs(dot(normalize(vNormalView), normalize(-vViewPosition)));
          gl_FragColor = vec4(jetColor * brightness * vGlow * through, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      blending: AdditiveBlending, side: DoubleSide, transparent: true, depthTest: false, depthWrite: false,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.name = "jet";
  }

  setBrightness(brightness: number): void {
    this.mesh.material.uniforms.brightness.value = brightness;
    this.mesh.visible = brightness > 0;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
