import {
  AdditiveBlending, BufferGeometry, Color, Float32BufferAttribute, Group, LineBasicMaterial, LineLoop, MathUtils, Matrix4, Mesh, NormalBlending,
  PlaneGeometry, ShaderMaterial, SphereGeometry, Vector3, type Quaternion,
} from "three";
import type { Pulsar } from "../../data/deep/pulsars";
import { orbitState, perifocalBasis, type BinaryModel, type CompanionKind } from "../../data/deep/pulsarOrbit";
import { blackbodyLinearRgb } from "../stars/stellarPhysics";
import { skyAxes } from "./skyAxes";

/** Points around each drawn orbit. */
const ORBIT_SEGMENTS = 256;
const PULSAR_ORBIT_COLOUR = new Color(0.55, 0.68, 1.0);
const COMPANION_ORBIT_COLOUR = new Color(1.0, 0.82, 0.6);
const ORBIT_OPACITY = 0.32;
/** The orbits fade in as the camera backs away, between these distances (in separations). */
const ORBIT_FADE: [number, number] = [0.004, 0.03];
/** The companion's glow is never smaller than this fraction of its distance (as the pulsar's), so it stays a point of light. */
const MIN_GLOW_FRACTION = 0.01;
const GLOW_RADII = 2.5;
/** Display brightness of the companion's surface (its real brightness is far below the pulsar wind's glare; illustrative). */
const SURFACE_BRIGHTNESS = 0.62;

/**
 * Display colours (black-body temperatures, K) by companion kind: dayside and nightside, where
 * the side facing the pulsar is heated by its wind. Illustrative: few companions' temperatures
 * are measured (black-widow companions: about 5,000–8,000 K by day and 3,000 K by night).
 */
const COMPANION_TEMPERATURE: Record<CompanionKind, [number, number]> = {
  "neutron star": [60_000, 60_000],
  "white dwarf": [9_000, 9_000],
  "main-sequence star": [5_800, 5_800],
  "ultra-light star": [6_500, 3_000],
  planet: [0, 0],
  unknown: [6_000, 6_000],
};
/** A planet is lit, faintly, by the pulsar rather than glowing: a grey rocky surface (illustrative). */
const PLANET_DAY = new Color(0.3, 0.28, 0.25);
const PLANET_NIGHT = new Color(0.02, 0.02, 0.025);
/** A planet's point of light is brighter than its surface, so the marker can be found (illustrative). */
const PLANET_GLOW = 2.6;

/** Display colour of a main-sequence companion: T ≈ 5,770 K × M^0.5 (rough, illustrative). */
function companionColours(model: BinaryModel): [Color, Color] {
  if (model.companion === "planet") return [PLANET_DAY.clone(), PLANET_NIGHT.clone()];
  const [day, night] = model.companion === "main-sequence star"
    ? [5_770 * Math.sqrt(model.companionMassSolar), 5_770 * Math.sqrt(model.companionMassSolar)]
    : COMPANION_TEMPERATURE[model.companion];
  const colour = (kelvin: number) => {
    const [r, g, b] = blackbodyLinearRgb(Math.min(kelvin, 60_000));
    const peak = Math.max(r, g, b);
    return new Color(r / peak, g / peak, b / peak);
  };
  return [colour(day), colour(night).multiplyScalar(night === day ? 1 : 0.45)];
}

function unitEllipse(eccentricity: number): BufferGeometry {
  const points: number[] = [];
  for (let i = 0; i < ORBIT_SEGMENTS; i++) {
    const E = (i / ORBIT_SEGMENTS) * Math.PI * 2;
    points.push(Math.cos(E) - eccentricity, Math.sqrt(1 - eccentricity ** 2) * Math.sin(E), 0);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(points, 3));
  return geometry;
}

function companionMaterial(day: Color, night: Color, heated: boolean): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { day: { value: day }, night: { value: night }, heated: { value: heated ? 1 : 0 }, pulsarWorld: { value: new Vector3() } },
    vertexShader: /* glsl */ `
      varying vec3 vNormal, vToCamera, vToPulsar;
      uniform vec3 pulsarWorld;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vNormal = normalize(mat3(modelMatrix) * normal);
        vToCamera = cameraPosition - world.xyz;
        vToPulsar = pulsarWorld - world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 day, night;
      uniform float heated;
      varying vec3 vNormal, vToCamera, vToPulsar;
      void main() {
        vec3 n = normalize(vNormal);
        float mu = max(0.0, dot(n, normalize(vToCamera)));
        // Limb darkening (stars) or a dimmer limb (planets), so the disk reads as a sphere.
        float limb = 0.25 + 0.75 * pow(mu, 0.6);
        // The side facing the pulsar is heated by its wind (or, for a planet, lit by it).
        float facing = mix(1.0, smoothstep(-0.15, 0.35, dot(n, normalize(vToPulsar))), heated);
        gl_FragColor = vec4(mix(night, day, facing) * limb * ${SURFACE_BRIGHTNESS.toFixed(2)}, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    blending: NormalBlending, depthTest: false, depthWrite: false,
  });
}

function glowMaterial(colour: Color): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { colour: { value: colour }, strength: { value: 1 } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 colour; uniform float strength; varying vec2 vUv;
      void main() {
        float r = length(vUv);
        if (r > 1.0) discard;
        float glow = exp(-r * 6.0) * 0.5 + exp(-r * 1.8) * 0.08;
        gl_FragColor = vec4(colour * glow * strength * (1.0 - r), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    blending: AdditiveBlending, transparent: true, depthTest: false, depthWrite: false,
  });
}

/**
 * Sky axes [along the line of nodes, across it on the sky, away from us] as engine-axis columns.
 * An unmeasured node is chosen per pulsar (repeatable), like the spin axis's azimuth.
 */
function skyMatrix(pulsar: Pick<Pulsar, "position">, index: number, model: BinaryModel, target: Matrix4): Matrix4 {
  const outward = new Vector3(...pulsar.position).normalize();
  const { north, east } = skyAxes(outward);
  const node = MathUtils.degToRad(model.nodeDeg ?? (((Math.sin(index * 78.233 + 1.7) * 43758.5453) % 1) + 1) % 1 * 360);
  const along = north.clone().multiplyScalar(Math.cos(node)).addScaledVector(east, Math.sin(node));
  const across = north.clone().multiplyScalar(-Math.sin(node)).addScaledVector(east, Math.cos(node));
  return target.makeBasis(along, across, outward);
}

/** The orbit's pole (engine axes): the direction its angular momentum points. */
export function orbitNormal(pulsar: Pick<Pulsar, "position">, index: number, model: BinaryModel, target = new Vector3()): Vector3 {
  const i = MathUtils.degToRad(model.inclinationDeg);
  // In sky axes, the node line (1, 0, 0) crossed with the in-plane direction (0, cos i, sin i).
  return target.set(0, -Math.sin(i), Math.cos(i)).applyMatrix4(skyMatrix(pulsar, index, model, new Matrix4())).normalize();
}

/**
 * A binary pulsar's companion and both orbits, in km, in the pulsar's own frame: the pulsar
 * stays at the origin and the centre of mass and the companion move around it. With the camera
 * riding along with the pulsar, the screen shows what the orbit about the centre of mass would.
 *
 * Positions follow the timing elements at the star map's clock (pulsarOrbit.ts). The orbit's
 * orientation on the sky (the ascending node's position angle) is measured for a few pulsars;
 * otherwise it is chosen per pulsar, like the spin axis's.
 */
export class BinaryOrbit {
  readonly group = new Group();
  private readonly pulsarOrbit: LineLoop<BufferGeometry, LineBasicMaterial>;
  private readonly companionOrbit: LineLoop<BufferGeometry, LineBasicMaterial>;
  private readonly companion: Mesh<SphereGeometry, ShaderMaterial>;
  private readonly glow: Mesh<PlaneGeometry, ShaderMaterial>;
  /** Sky axes [along the node line, across it, away from us] as engine-axis columns. */
  private readonly sky = new Matrix4();
  private readonly basis = new Matrix4();
  private readonly scratch = new Matrix4();
  private readonly offset = new Vector3();
  private readonly centre = new Vector3();
  private readonly p = new Vector3();
  private readonly q = new Vector3();
  private readonly w = new Vector3();

  constructor(pulsar: Pick<Pulsar, "position">, index: number, readonly model: BinaryModel) {
    skyMatrix(pulsar, index, model, this.sky);
    const ellipse = unitEllipse(model.elements.eccentricity);
    const line = (colour: Color) => new LineLoop(ellipse, new LineBasicMaterial({
      color: colour, transparent: true, opacity: ORBIT_OPACITY, blending: AdditiveBlending, depthTest: false, depthWrite: false,
    }));
    this.pulsarOrbit = line(PULSAR_ORBIT_COLOUR);
    this.companionOrbit = line(COMPANION_ORBIT_COLOUR);
    const [day, night] = companionColours(model);
    this.companion = new Mesh(new SphereGeometry(1, 48, 24), companionMaterial(day, night, model.companion === "ultra-light star" || model.companion === "planet"));
    this.companion.scale.setScalar(model.companionRadiusKm);
    this.glow = new Mesh(new PlaneGeometry(2, 2), glowMaterial(model.companion === "planet" ? day.clone().multiplyScalar(PLANET_GLOW) : day));
    for (const object of [this.pulsarOrbit, this.companionOrbit, this.companion, this.glow]) {
      object.frustumCulled = false;
      this.group.add(object);
    }
    this.pulsarOrbit.matrixAutoUpdate = this.companionOrbit.matrixAutoUpdate = false;
  }

  /** Places everything for a time (MJD); `cameraLocal` is the camera in this frame (km). */
  update(mjd: number, cameraLocal: Vector3, cameraQuaternion: Quaternion, pulsarWorld: Vector3, order: number): void {
    const { model } = this;
    const state = orbitState(model, mjd);
    // The pulsar's offset from the centre of mass, in engine axes; the centre of mass is opposite.
    this.offset.set(...state.pulsar).applyMatrix4(this.sky);
    this.centre.copy(this.offset).negate();
    const { p, q } = perifocalBasis(model.inclinationDeg, state.periastronDeg);
    this.p.set(...p).applyMatrix4(this.sky);
    this.q.set(...q).applyMatrix4(this.sky);
    this.w.crossVectors(this.p, this.q);
    this.basis.makeBasis(this.p, this.q, this.w).setPosition(this.centre);
    this.pulsarOrbit.matrix.copy(this.basis).multiply(this.scratch.makeScale(model.pulsarAxisKm, model.pulsarAxisKm, model.pulsarAxisKm));
    // The companion is always opposite the pulsar, m_p / m_c as far from the centre of mass.
    this.companionOrbit.matrix.copy(this.basis).multiply(this.scratch.makeScale(-model.companionAxisKm, -model.companionAxisKm, -model.companionAxisKm));
    this.pulsarOrbit.matrixWorldNeedsUpdate = this.companionOrbit.matrixWorldNeedsUpdate = true;
    const companion = this.companion.position.copy(this.centre).addScaledVector(this.offset, -model.companionAxisKm / model.pulsarAxisKm);
    this.glow.position.copy(companion);
    this.glow.quaternion.copy(cameraQuaternion);
    const toCompanion = cameraLocal.distanceTo(companion);
    this.glow.scale.setScalar(Math.max(model.companionRadiusKm * GLOW_RADII, toCompanion * MIN_GLOW_FRACTION));
    // A point of light while unresolved; once its disk is a few pixels across, the disk alone.
    this.glow.material.uniforms.strength.value = 1 - MathUtils.smoothstep(model.companionRadiusKm / Math.max(toCompanion, 1), 0.003, 0.015);
    (this.companion.material.uniforms.pulsarWorld.value as Vector3).copy(pulsarWorld);
    const fade = MathUtils.smoothstep(cameraLocal.length() / model.separationKm, ORBIT_FADE[0], ORBIT_FADE[1]);
    this.pulsarOrbit.material.opacity = this.companionOrbit.material.opacity = ORBIT_OPACITY * fade;
    this.pulsarOrbit.visible = this.companionOrbit.visible = fade > 0;
    // Behind the pulsar from the camera's view: drawn first; in front: last.
    const behind = toCompanion > cameraLocal.length();
    this.companion.renderOrder = behind ? order - 2 : order + 4;
    this.glow.renderOrder = behind ? order - 1 : order + 5;
    this.pulsarOrbit.renderOrder = this.companionOrbit.renderOrder = order + 1;
  }

  /** Where the companion is now (km, this frame). */
  get companionPosition(): Vector3 {
    return this.companion.position;
  }

  dispose(): void {
    this.pulsarOrbit.geometry.dispose();
    this.pulsarOrbit.material.dispose();
    this.companionOrbit.material.dispose();
    this.companion.geometry.dispose();
    this.companion.material.dispose();
    this.glow.geometry.dispose();
    this.glow.material.dispose();
    this.group.clear();
  }
}
