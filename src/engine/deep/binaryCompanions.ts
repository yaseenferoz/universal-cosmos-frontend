import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, Group, LineBasicMaterial, LineLoop, MathUtils, Mesh, Points, Vector3,
  type ShaderMaterial, type SphereGeometry,
} from "three";
import { skyBasis, type BinaryOrbit, type BlackHole, type Companion } from "../../data/deep/blackHoles";
import { createStarBodyMaterial } from "../stars/starBody";
import { blackbodyLinearRgb, blackbodyLinearRgbFast } from "../stars/stellarPhysics";
import { absoluteV } from "./clusterPopulation";
import { binaryElements, orbitNormal, sStarLoop, sStarOffset, sStarPath, type SStarPath } from "./sStarOrbits";

/** One solar radius, parsecs. */
const SOLAR_RADIUS_PC = 6.957e5 / 3.085_677_581_491_367e13;
const AU_PER_PC = 206_264.806;
const SOLAR_TEMPERATURE_K = 5772;

/** Intrinsic visual absolute magnitude of a star from its temperature and radius (L = R² T⁴). */
export function companionAbsoluteV(companion: Companion): number {
  const luminosity = companion.radiusSolar ** 2 * (companion.temperatureK / SOLAR_TEMPERATURE_K) ** 4;
  return absoluteV(luminosity, companion.temperatureK);
}

/**
 * Dimming by dust between the Sun and the companion (V magnitudes): its measured brightness
 * from Earth against what its temperature and radius give at its distance (never negative).
 */
export function companionExtinction(companion: Companion, distancePc: number): number {
  const seen = companion.apparentV - 5 * Math.log10(distancePc / 10);
  return Math.max(0, seen - companionAbsoluteV(companion));
}

/**
 * The star orbiting a stellar-mass black hole, on its measured orbit relative to the black hole
 * (drawn in the black hole's frame: the black hole stays put; their centre of mass, at most
 * 0.16 AU from it for Cygnus X-1, is not drawn). Up close it is a sphere of its measured radius.
 *
 * Brightness: its own (from temperature and radius) up close; from the Sun, as measured (dust
 * included, as the catalogue stars are); in between the dust is taken as spread evenly along
 * the line of sight from the Sun.
 */
export class BinaryCompanion {
  readonly group = new Group();
  readonly companion: Companion;
  readonly orbit: BinaryOrbit;
  /** Rotation axis of the orbit (engine axes, unit). */
  readonly normal: Vector3;
  /** Semi-major axis of the separation, parsecs. */
  readonly separationPc: number;
  private readonly path: SStarPath;
  private readonly positions = new Float32Array(3);
  private readonly absMag = new Float32Array(1);
  private readonly point: Points<BufferGeometry, ShaderMaterial>;
  private readonly body: Mesh<SphereGeometry, ShaderMaterial>;
  private readonly loop: LineLoop<BufferGeometry, LineBasicMaterial>;
  private readonly intrinsicMag: number;
  private readonly extinction: number;
  private readonly radiusPc: number;
  private readonly distancePc: number;
  private jd = Number.NaN;
  readonly offset = new Vector3();

  constructor(hole: BlackHole, companion: Companion, orbit: BinaryOrbit, pointMaterial: ShaderMaterial, sphere: SphereGeometry) {
    this.companion = companion;
    this.orbit = orbit;
    this.distancePc = hole.distancePc;
    this.path = sStarPath(binaryElements(orbit, hole.distancePc), skyBasis(hole.raDeg, hole.decDeg), hole.distancePc);
    this.normal = new Vector3(...orbitNormal(this.path));
    this.separationPc = orbit.aAu / AU_PER_PC;
    this.radiusPc = companion.radiusSolar * SOLAR_RADIUS_PC;
    this.intrinsicMag = companionAbsoluteV(companion);
    this.extinction = companionExtinction(companion, hole.distancePc);
    const colors = new Float32Array(3);
    blackbodyLinearRgbFast(companion.temperatureK, colors, 0);
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(this.positions, 3));
    geometry.setAttribute("absMag", new BufferAttribute(this.absMag, 1));
    geometry.setAttribute("starColor", new BufferAttribute(colors, 3));
    geometry.setAttribute("radiusPc", new BufferAttribute(Float32Array.of(this.radiusPc), 1));
    this.point = new Points(geometry, pointMaterial);
    this.point.frustumCulled = false;
    this.body = new Mesh(sphere, createStarBodyMaterial());
    (this.body.material.uniforms.starColor.value as Color).setRGB(...blackbodyLinearRgb(companion.temperatureK));
    this.body.scale.setScalar(this.radiusPc);
    this.body.frustumCulled = false;
    this.body.visible = false;
    const loopGeometry = new BufferGeometry();
    loopGeometry.setAttribute("position", new BufferAttribute(sStarLoop(this.path, 256), 3));
    this.loop = new LineLoop(loopGeometry, new LineBasicMaterial({
      color: 0x8fb8ff, transparent: true, opacity: 0, blending: AdditiveBlending, depthTest: false, depthWrite: false,
    }));
    this.loop.frustumCulled = false;
    // The star covers its orbit line where they meet.
    this.loop.renderOrder = 1;
    this.point.renderOrder = 2;
    this.body.renderOrder = 3;
    this.group.add(this.loop, this.point, this.body);
    this.group.name = `companion-${hole.id}`;
  }

  /**
   * Position for `jd`; brightness, sphere and orbit line for a camera `eyeDistancePc` from the
   * black hole (and `companionDistancePc` from this star), at `focalPx`.
   */
  update(jd: number, eyeDistancePc: number, companionDistancePc: number, focalPx: number): void {
    if (jd !== this.jd) {
      this.jd = jd;
      sStarOffset(this.path, jd, this.positions, 0);
      this.offset.fromArray(this.positions);
      this.body.position.copy(this.offset);
      this.point.geometry.getAttribute("position").needsUpdate = true;
    }
    this.absMag[0] = this.intrinsicMag + this.extinction * MathUtils.clamp(eyeDistancePc / this.distancePc, 0, 1);
    this.point.geometry.getAttribute("absMag").needsUpdate = true;
    // Painter's order: drawn after the stars around it, over the lens pass's input.
    this.body.visible = (this.radiusPc / Math.max(companionDistancePc, 1e-30)) * focalPx > 1.2;
    // The orbit is seen from outside it: faded in from half its size, out far away.
    const a = this.separationPc;
    this.loop.material.opacity = 0.32 * MathUtils.smoothstep(eyeDistancePc, 0.5 * a, 2 * a) * (1 - MathUtils.smoothstep(eyeDistancePc, 300 * a, 3000 * a));
  }

  /** True when the companion's place along its orbit is measured (its periastron time is known). */
  get phaseMeasured(): boolean {
    return this.orbit.tPeriJd !== null;
  }

  dispose(): void {
    this.point.geometry.dispose();
    this.body.material.dispose();
    this.loop.geometry.dispose();
    this.loop.material.dispose();
    this.group.clear();
  }
}
