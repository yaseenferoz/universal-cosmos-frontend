import {
  BufferGeometry, Float32BufferAttribute, Group, Line, LineDashedMaterial, LineLoop, LineSegments, MathUtils, Matrix4, Mesh, Quaternion,
  Vector3, type Camera, type ConeGeometry, type ShaderMaterial,
} from "three";
import { KM_PER_PC, lightCylinderKm, NEUTRON_STAR_RADIUS_KM, spinSlowdown, type Pulsar } from "../../data/deep/pulsars";
import { apparentRadiusKm, neutronStarSchwarzschildKm, pulsarGeometry, type PulsarGeometry } from "../../data/deep/pulsarGeometry";
import { binaryModel } from "../../data/deep/pulsarOrbit";
import { BinaryOrbit } from "./binaryOrbit";
import { NeutronStar } from "./neutronStar";
import { createBeam } from "./pulsarBeams";
import { createFieldLines } from "./pulsarMagnetosphere";
import { skyAxes } from "./skyAxes";

/** The radio beams are drawn out to this many emission radii, where they have faded to a few per cent. */
const BEAM_LENGTH_EMISSION_RADII = 30;
/** The guides: the light cylinder is drawn when within this many view scales. */
const LIGHT_CYLINDER_WITHIN = 6;
/** The glare never shrinks below this angular radius (radians), so the star stays a point of light. */
const MIN_GLARE_RAD = 0.01;
/** Extra brightness of the polar caps, by kind (illustrative; NICER sees hot caps on millisecond pulsars). */
const CAP_BOOST: Record<Pulsar["kind"], number> = { radio: 2.2, rrat: 2.2, millisecond: 3.5, magnetar: 3, "radio-quiet": 2.2, thermal: 1.3 };
/** Magnetars' hot spots are broader than the polar caps (illustrative half-angle, degrees). */
const MAGNETAR_SPOT_DEG = 20;

/**
 * Framing size of a pulsar's close-up, km: eight emission radii for a pulsar with a radio beam
 * (about 1,500 km for most), 25 star radii otherwise.
 */
export function viewScaleKm(geometry: PulsarGeometry): number {
  return geometry.radioBeam ? 8 * geometry.emissionRadiusKm : 25 * NEUTRON_STAR_RADIUS_KM;
}

/** Repeatable 0–1 value per pulsar. */
function seeded(index: number): number {
  const x = Math.sin(index * 12.9898 + 4.1414) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * The drawn spin axis (engine axes), at ζ from the line of sight to the Sun.
 * - Measured from an X-ray torus: its position angle on the sky (N through E) is measured too.
 *   Which end tilts towards us is not stated, so the end at that position angle is drawn tilted
 *   towards us (one of two mirror images).
 * - Otherwise its direction around our line of sight is not known, and is chosen per pulsar.
 */
export function spinAxis(pulsar: Pick<Pulsar, "position">, geometry: Pick<PulsarGeometry, "zetaDeg" | "axisPositionAngleDeg">, index: number): Vector3 {
  const outward = new Vector3(...pulsar.position).normalize();
  const toSun = outward.clone().negate();
  const zeta = MathUtils.degToRad(geometry.zetaDeg);
  let sky: Vector3;
  if (geometry.axisPositionAngleDeg !== null) {
    const { north, east } = skyAxes(outward);
    const angle = MathUtils.degToRad(geometry.axisPositionAngleDeg);
    sky = north.multiplyScalar(Math.cos(angle)).addScaledVector(east, Math.sin(angle));
  } else {
    const u = new Vector3().crossVectors(toSun, Math.abs(toSun.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0)).normalize();
    const w = new Vector3().crossVectors(toSun, u);
    const phi = seeded(index) * Math.PI * 2;
    sky = u.multiplyScalar(Math.cos(phi)).addScaledVector(w, Math.sin(phi));
  }
  return toSun.multiplyScalar(Math.cos(zeta)).addScaledVector(sky, Math.sin(zeta)).normalize();
}

function dashedLine(points: number[], loop: boolean, dash: number, opacity: number): Line<BufferGeometry, LineDashedMaterial> {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(points, 3));
  const material = new LineDashedMaterial({ color: 0xb8c8ff, dashSize: dash, gapSize: dash, transparent: true, opacity, depthTest: false, depthWrite: false });
  const line = loop ? new LineLoop(geometry, material) : new Line(geometry, material);
  line.computeLineDistances();
  line.frustumCulled = false;
  return line;
}

/**
 * The focused pulsar up close, built in kilometres (the group scales them to parsecs):
 * - the neutron star, its surface shaded through its own light bending (neutronStar.ts);
 * - dipole field lines turning with it (pulsarMagnetosphere.ts);
 * - its two radio beams in false colour, along the magnetic axis (pulsarBeams.ts);
 * - faint guides: the spin axis, and the light cylinder when it is near;
 * - in a binary, the companion and both orbits (binaryOrbit.ts).
 * Spin rate, light cylinder, polar caps and beam widths follow from the measured period (and
 * measured angles and pulse widths where there are any); the rest is illustrative.
 */
export class PulsarBeacon {
  readonly group = new Group();
  readonly geometry: PulsarGeometry;
  readonly viewScalePc: number;
  /** Turns per second on screen, and how many times slower than measured that is. */
  readonly displayHz: number;
  readonly slowdown: number;
  private readonly holder = new Group();
  private readonly rotor = new Group();
  private readonly tilt = new Group();
  private readonly star: NeutronStar;
  private readonly beams: Mesh<ConeGeometry, ShaderMaterial>[] = [];
  private readonly lines: LineSegments<BufferGeometry, ShaderMaterial>;
  /** The companion and orbits, in a binary. */
  readonly binary: BinaryOrbit | null;
  private readonly world = new Vector3();
  private readonly axis: Line<BufferGeometry, LineDashedMaterial>;
  private readonly cylinder: Line<BufferGeometry, LineDashedMaterial> | null = null;
  private phase: number;
  private drift = 0;
  private readonly inverse = new Matrix4();
  private readonly eye = new Vector3();
  private readonly local = new Vector3();
  private readonly magnetic = new Vector3();
  private readonly frame = new Quaternion();

  /** `beamSteps`: ray-march samples through each radio beam (pulsarBeams.ts, beamSteps). */
  constructor(readonly pulsar: Pulsar, readonly index: number, beamSteps?: number) {
    this.geometry = pulsarGeometry(pulsar);
    const g = this.geometry, view = viewScaleKm(g), lightCylinder = lightCylinderKm(pulsar), apparent = apparentRadiusKm();
    this.viewScalePc = view / KM_PER_PC;
    this.slowdown = spinSlowdown(pulsar);
    this.displayHz = pulsar.spinHz / this.slowdown;
    this.phase = seeded(index + 7) * Math.PI * 2;
    this.group.scale.setScalar(1 / KM_PER_PC);
    this.holder.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), spinAxis(pulsar, g, index));
    this.group.add(this.holder);
    this.holder.add(this.rotor);
    this.tilt.rotation.x = MathUtils.degToRad(g.alphaDeg);
    this.rotor.add(this.tilt);
    if (g.radioBeam) {
      for (const direction of [0, Math.PI]) {
        const beam = createBeam(MathUtils.degToRad(g.rhoDeg), g.emissionRadiusKm, g.emissionRadiusKm * BEAM_LENGTH_EMISSION_RADII, apparent, neutronStarSchwarzschildKm(), beamSteps);
        beam.rotation.x = direction;
        this.beams.push(beam);
        this.tilt.add(beam);
      }
    }
    this.lines = createFieldLines(NEUTRON_STAR_RADIUS_KM, lightCylinder, view, apparent, neutronStarSchwarzschildKm());
    this.tilt.add(this.lines);
    const capDeg = pulsar.kind === "magnetar" ? Math.max(MAGNETAR_SPOT_DEG, g.polarCapDeg) : g.polarCapDeg;
    this.star = new NeutronStar(MathUtils.degToRad(capDeg), CAP_BOOST[pulsar.kind]);
    this.group.add(this.star.surface, this.star.glare);
    this.axis = dashedLine([0, -1.6 * view, 0, 0, 1.6 * view, 0], false, view * 0.04, 0.13);
    this.holder.add(this.axis);
    if (lightCylinder < view * LIGHT_CYLINDER_WITHIN) {
      const points: number[] = [];
      for (let i = 0; i < 192; i++) {
        const a = (i / 192) * Math.PI * 2;
        points.push(Math.cos(a) * lightCylinder, 0, Math.sin(a) * lightCylinder);
      }
      this.cylinder = dashedLine(points, true, lightCylinder * 0.03, 0.1);
      this.holder.add(this.cylinder);
    }
    const model = binaryModel(pulsar);
    this.binary = model ? new BinaryOrbit(pulsar, index, model) : null;
    if (this.binary) this.group.add(this.binary.group);
    this.group.name = "pulsar-beacon";
  }

  /**
   * Turn the star (seconds of real time), move a companion to the time `mjd` (the star map's
   * clock), and bring the shaders the camera's place in each frame.
   */
  update(delta: number, camera: Camera, order: number, mjd: number): void {
    this.phase = (this.phase + delta * this.displayHz * Math.PI * 2) % (Math.PI * 2);
    this.drift = (this.drift + delta * 0.35) % (Math.PI * 2);
    this.rotor.rotation.y = this.phase;
    this.group.updateMatrixWorld(true);
    this.eye.setFromMatrixPosition(camera.matrixWorld);
    // The star's own frame (km, unrotated): camera, magnetic axis and glare.
    const starCamera = this.local.copy(this.eye).applyMatrix4(this.inverse.copy(this.group.matrixWorld).invert());
    this.frame.copy(this.holder.quaternion).multiply(this.rotor.quaternion).multiply(this.tilt.quaternion);
    this.star.update(starCamera, this.magnetic.set(0, 1, 0).applyQuaternion(this.frame), camera.quaternion);
    const distance = starCamera.length();
    this.star.glare.scale.setScalar(Math.max(apparentRadiusKm() * 6, distance * MIN_GLARE_RAD));
    for (const beam of this.beams) {
      (beam.material.uniforms.cameraLocal.value as Vector3).copy(this.eye).applyMatrix4(this.inverse.copy(beam.matrixWorld).invert());
      beam.material.uniforms.drift.value = this.drift;
      beam.renderOrder = order + 2;
    }
    (this.lines.material.uniforms.cameraLocal.value as Vector3).copy(this.eye).applyMatrix4(this.inverse.copy(this.lines.matrixWorld).invert());
    this.star.surface.renderOrder = order;
    this.lines.renderOrder = order + 1;
    this.axis.renderOrder = order + 1;
    if (this.cylinder) this.cylinder.renderOrder = order + 1;
    this.star.glare.renderOrder = order + 3;
    this.binary?.update(mjd, starCamera, camera.quaternion, this.world.setFromMatrixPosition(this.group.matrixWorld), order);
  }

  dispose(): void {
    for (const beam of this.beams) {
      beam.geometry.dispose();
      beam.material.dispose();
    }
    this.lines.geometry.dispose();
    this.lines.material.dispose();
    this.star.dispose();
    this.axis.geometry.dispose();
    this.axis.material.dispose();
    this.cylinder?.geometry.dispose();
    this.cylinder?.material.dispose();
    this.binary?.dispose();
    this.group.clear();
  }
}
