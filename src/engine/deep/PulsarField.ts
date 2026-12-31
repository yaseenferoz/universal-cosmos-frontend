import { BufferAttribute, BufferGeometry, Group, MathUtils, Matrix4, NormalBlending, Points, ShaderMaterial, Vector3, type PerspectiveCamera } from "three";
import { apparentRadiusKm, pulsarGeometry } from "../../data/deep/pulsarGeometry";
import { binaryModel } from "../../data/deep/pulsarOrbit";
import { KM_PER_PC, type PulsarCatalog, type PulsarKind } from "../../data/deep/pulsars";
import type { Quality } from "../../types/celestial";
import { LabelPool } from "../stars/LabelPool";
import { orbitNormal } from "./binaryOrbit";
import { PulsarBeacon, viewScaleKm } from "./pulsarBeacon";
import { beamSteps } from "./pulsarBeams";

const PULSAR_LABELS = 10;
/** A label is skipped when its marker is this close (CSS px) to one already labelled, so names don't overprint. */
const LABEL_CLEAR_X = 110, LABEL_CLEAR_Y = 16;
/**
 * The focused pulsar's close-up is built within this many view scales (viewScaleKm, about
 * 1,500 km for most); its marker is hidden once the close-up is large enough to see (within 30
 * view scales its beams span several degrees).
 */
const BEACON_WITHIN = 2e4;
const MARKER_HIDDEN_WITHIN = 30;
/** A binary's close-up is kept within this many separations, and its marker hidden within the second. */
const BINARY_WITHIN_SEPARATIONS = 400;
const MARKER_HIDDEN_SEPARATIONS = 12;
/** Julian date of MJD 0. */
const MJD_OFFSET = 2_400_000.5;
/** Marker colour code per kind (the shader's palette). */
const KIND_CODE: Record<PulsarKind, number> = { radio: 0, rrat: 0, millisecond: 1, magnetar: 2, "radio-quiet": 3, thermal: 3 };

export interface PulsarFieldOptions {
  labelRoot: HTMLElement;
  signal: AbortSignal;
  onSelect: (index: number) => void;
  onOpen: (index: number) => void;
  quality: Quality;
  mobile: boolean;
}

/**
 * The pulsars: a marker at each catalogue position (a navigation overlay; most pulsars are
 * invisible to the eye), shown all together when asked for and otherwise only for the selected or
 * focused one; labels; picking; and the close-up of the focused pulsar (PulsarBeacon).
 */
export class PulsarField {
  readonly group = new Group();
  private readonly markers: Points<BufferGeometry, ShaderMaterial>;
  private readonly positions: Float32Array;
  private readonly origin = new Vector3();
  private readonly labels: LabelPool;
  private labelKeys: number[] = [];
  private shown = false;
  private selected: number | null = null;
  private focused: number | null = null;
  private beacon: PulsarBeacon | null = null;
  private readonly scratch = new Vector3();
  private readonly screenPoint = new Vector3();
  private readonly forward = new Vector3();
  private readonly viewProjection = new Matrix4();
  private beamSteps: number;

  constructor(private readonly catalog: PulsarCatalog, options: PulsarFieldOptions) {
    this.beamSteps = beamSteps(options.quality, options.mobile);
    const count = catalog.pulsars.length;
    this.positions = new Float32Array(count * 3);
    const kind = new Float32Array(count), index = new Float32Array(count);
    catalog.pulsars.forEach((pulsar, i) => {
      kind[i] = KIND_CODE[pulsar.kind];
      index[i] = i;
    });
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(this.positions, 3));
    geometry.setAttribute("kind", new BufferAttribute(kind, 1));
    geometry.setAttribute("pulsarIndex", new BufferAttribute(index, 1));
    this.markers = new Points(geometry, new ShaderMaterial({
      uniforms: { pixelRatio: { value: 1 }, shown: { value: 0 }, selected: { value: -1 }, focused: { value: -1 }, hidden: { value: -1 } },
      vertexShader: /* glsl */ `
        attribute float kind, pulsarIndex;
        uniform float pixelRatio, shown, selected, focused, hidden;
        varying vec3 vColor;
        varying float vAlpha, vHighlight;
        void main() {
          vec4 view = modelViewMatrix * vec4(position, 1.0);
          bool chosen = abs(pulsarIndex - selected) < 0.5 || abs(pulsarIndex - focused) < 0.5;
          if (view.z > 0.0 || (!chosen && shown < 0.5) || abs(pulsarIndex - hidden) < 0.5) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return;
          }
          vHighlight = chosen ? 1.0 : 0.0;
          // Radio: blue; millisecond: pale cyan; magnetar: orange; radio-quiet and thermal: gold.
          vColor = kind < 0.5 ? vec3(0.45, 0.7, 1.0) : kind < 1.5 ? vec3(0.7, 0.95, 1.0) : kind < 2.5 ? vec3(1.0, 0.5, 0.28) : vec3(1.0, 0.82, 0.4);
          vAlpha = chosen ? 1.0 : 0.75;
          gl_PointSize = (chosen ? 13.0 : 7.0) * pixelRatio;
          gl_Position = projectionMatrix * view;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vAlpha, vHighlight;
        void main() {
          // A diamond outline with a centre dot (unlike the round planet-host rings).
          vec2 p = abs(gl_PointCoord - 0.5) * 2.0;
          float d = p.x + p.y;
          float outline = smoothstep(0.62, 0.74, d) * (1.0 - smoothstep(0.88, 1.0, d));
          float dot = 1.0 - smoothstep(0.12, 0.3, d);
          float shape = max(outline, dot * (0.6 + 0.4 * vHighlight));
          if (shape < 0.02) discard;
          gl_FragColor = vec4(vColor, shape * vAlpha);
        }`,
      transparent: true, blending: NormalBlending, depthTest: false, depthWrite: false,
    }));
    this.markers.frustumCulled = false;
    this.markers.renderOrder = 960;
    this.group.add(this.markers);
    this.group.name = "pulsars";
    this.labels = new LabelPool(options.labelRoot, PULSAR_LABELS, "celestial-label star-label deep-label pulsar-label", options.signal, {
      select: options.onSelect, open: options.onOpen,
    });
  }

  get count(): number {
    return this.catalog.pulsars.length;
  }

  /** Every pulsar's marker (true), or only the selected and focused ones. */
  setShown(shown: boolean): void {
    this.shown = shown;
    this.markers.material.uniforms.shown.value = shown ? 1 : 0;
  }

  rebase(origin: Vector3): void {
    this.origin.copy(origin);
    this.catalog.pulsars.forEach((pulsar, i) => {
      this.positions[i * 3] = pulsar.position[0] - origin.x;
      this.positions[i * 3 + 1] = pulsar.position[1] - origin.y;
      this.positions[i * 3 + 2] = pulsar.position[2] - origin.z;
    });
    this.markers.geometry.getAttribute("position").needsUpdate = true;
    if (this.beacon) this.beacon.group.position.copy(this.localPosition(this.beacon.index, this.scratch) ?? this.scratch.set(0, 0, 0));
  }

  select(index: number | null): void {
    this.selected = index;
    this.markers.material.uniforms.selected.value = index ?? -1;
  }

  setFocus(index: number | null): void {
    this.focused = index;
    this.markers.material.uniforms.focused.value = index ?? -1;
    if (this.beacon && this.beacon.index !== index) this.dropBeacon();
  }

  heliocentric(index: number, target = new Vector3()): Vector3 | null {
    const pulsar = this.catalog.pulsars[index];
    return pulsar ? target.set(...pulsar.position) : null;
  }

  localPosition(index: number, target = new Vector3()): Vector3 | null {
    return this.heliocentric(index, target)?.sub(this.origin) ?? null;
  }

  /** Framing size for flights, parsecs: the close-up's view scale. */
  radiusPc(index: number): number {
    const pulsar = this.catalog.pulsars[index];
    return pulsar ? viewScaleKm(pulsarGeometry(pulsar)) / KM_PER_PC : 1e-10;
  }

  /** A binary's orbital pole (engine axes), or null for a single pulsar. */
  orbitNormal(index: number, target: Vector3): Vector3 | null {
    const pulsar = this.catalog.pulsars[index];
    const model = pulsar ? binaryModel(pulsar) : null;
    return pulsar && model ? orbitNormal(pulsar, index, model, target) : null;
  }

  /** A binary's separation (pc), or 0: its close-up (with the orbits) is kept out to many separations. */
  private separationPc(index: number): number {
    const pulsar = this.catalog.pulsars[index];
    const model = pulsar ? binaryModel(pulsar) : null;
    return model ? model.separationKm / KM_PER_PC : 0;
  }

  /** The close-up neutron star (local position and apparent radius, parsecs), while it is drawn. */
  get closeUpDisk(): { center: Vector3; radiusPc: number } | null {
    return this.beacon ? { center: this.beacon.group.position, radiusPc: apparentRadiusKm() / KM_PER_PC } : null;
  }

  /** The close-up's spin on screen (turns per second) and its slowdown, while it is drawn. */
  get beaconSpin(): { displayHz: number; slowdown: number } | null {
    return this.beacon ? { displayHz: this.beacon.displayHz, slowdown: this.beacon.slowdown } : null;
  }

  /** A new quality applies to the close-up from its next build (it is rebuilt at once if drawn). */
  setQuality(quality: Quality, mobile: boolean): void {
    const steps = beamSteps(quality, mobile);
    if (steps === this.beamSteps) return;
    this.beamSteps = steps;
    this.dropBeacon();
  }

  private dropBeacon(): void {
    if (!this.beacon) return;
    this.group.remove(this.beacon.group);
    this.beacon.dispose();
    this.beacon = null;
    this.markers.material.uniforms.hidden.value = -1;
  }

  /** Per frame: the focused pulsar's close-up within reach (built and released as the camera moves). */
  /** `jd`: the star map's clock (Julian date), which moves a binary's companion. */
  update(camera: PerspectiveCamera, delta: number, pixelRatio: number, jd: number): void {
    this.markers.material.uniforms.pixelRatio.value = pixelRatio;
    const focused = this.focused;
    const local = focused === null ? null : this.localPosition(focused, this.scratch);
    const distance = local ? local.distanceTo(camera.position) : Infinity;
    const separation = focused === null ? 0 : this.separationPc(focused);
    const within = focused === null ? 0 : Math.max(this.radiusPc(focused) * BEACON_WITHIN, separation * BINARY_WITHIN_SEPARATIONS);
    if (focused !== null && local && distance < within) {
      if (!this.beacon) {
        this.beacon = new PulsarBeacon(this.catalog.pulsars[focused], focused, this.beamSteps);
        this.group.add(this.beacon.group);
      }
      this.beacon.group.position.copy(local);
      this.beacon.update(delta, camera, 970, jd - MJD_OFFSET);
      const hiddenWithin = Math.max(this.beacon.viewScalePc * MARKER_HIDDEN_WITHIN, separation * MARKER_HIDDEN_SEPARATIONS);
      this.markers.material.uniforms.hidden.value = distance < hiddenWithin ? focused : -1;
    } else if (this.beacon && distance > within * 1.5) this.dropBeacon();
  }

  private screen(local: Vector3, camera: PerspectiveCamera, width: number, height: number): { x: number; y: number } | null {
    const forward = camera.getWorldDirection(this.forward);
    if (this.screenPoint.copy(local).sub(camera.position).dot(forward) <= 0) return null;
    const p = this.screenPoint.copy(local).project(camera);
    if (Math.abs(p.x) > 1.05 || Math.abs(p.y) > 1.05) return null;
    return { x: ((p.x + 1) * width) / 2, y: ((1 - p.y) * height) / 2 };
  }

  private drawn(index: number): boolean {
    return this.shown || index === this.selected || index === this.focused;
  }

  /**
   * Every drawn marker in view: its index, screen position (CSS px) and squared distance from the
   * camera. One matrix product per pulsar on the marker array (the label pass visits all of them
   * five times a second).
   */
  private forEachOnScreen(camera: PerspectiveCamera, width: number, height: number, visit: (index: number, x: number, y: number, distanceSq: number) => void): void {
    const m = this.viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements;
    const p = this.positions, eye = camera.position;
    for (let index = 0; index < this.catalog.pulsars.length; index++) {
      if (!this.drawn(index)) continue;
      const x = p[index * 3], y = p[index * 3 + 1], z = p[index * 3 + 2];
      const w = m[3] * x + m[7] * y + m[11] * z + m[15];
      if (w <= 0) continue;
      const nx = (m[0] * x + m[4] * y + m[8] * z + m[12]) / w, ny = (m[1] * x + m[5] * y + m[9] * z + m[13]) / w;
      if (Math.abs(nx) > 1.05 || Math.abs(ny) > 1.05) continue;
      const dx = x - eye.x, dy = y - eye.y, dz = z - eye.z;
      visit(index, ((nx + 1) * width) / 2, ((1 - ny) * height) / 2, dx * dx + dy * dy + dz * dz);
    }
  }

  /** The pulsar marker within a few pixels of the click (CSS px), with its distance in pixels. */
  pick(x: number, y: number, camera: PerspectiveCamera, width: number, height: number): { index: number; px: number } | null {
    let best: { index: number; px: number } | null = null;
    this.forEachOnScreen(camera, width, height, (index, sx, sy) => {
      const px = Math.hypot(sx - x, sy - y);
      if (px < 10 && (!best || px < best.px)) best = { index, px };
    });
    return best;
  }

  /** Labels: the selection and focus, then famous pulsars in view, then the nearest. */
  chooseLabels(camera: PerspectiveCamera, width: number, height: number): void {
    const local = new Vector3();
    const ranked: { key: number; rank: number; x: number; y: number }[] = [];
    if (this.shown)
      this.forEachOnScreen(camera, width, height, (index, x, y, distanceSq) => {
        if (index === this.selected || index === this.focused) return;
        // Famous pulsars count as 20 times nearer, and those with a common name (not "PSR …") 50 times.
        const pulsar = this.catalog.pulsars[index];
        const fame = pulsar.note ? (pulsar.names[0].startsWith("PSR ") ? 3 : 4) : 0;
        ranked.push({ key: index, rank: 0.5 * Math.log(Math.max(distanceSq, 1e-24)) - fame, x, y });
      });
    ranked.sort((a, b) => a.rank - b.rank);
    const keys = new Set<number>();
    const placed: { x: number; y: number }[] = [];
    for (const index of [this.selected, this.focused]) {
      const at = index !== null ? this.screen(this.localPosition(index, local)!, camera, width, height) : null;
      if (index !== null && at) { keys.add(index); placed.push(at); }
    }
    for (const { key, x, y } of ranked) {
      if (keys.size >= PULSAR_LABELS) break;
      if (placed.some((p) => Math.abs(p.x - x) < LABEL_CLEAR_X && Math.abs(p.y - y) < LABEL_CLEAR_Y)) continue;
      keys.add(key);
      placed.push({ x, y });
    }
    this.labelKeys = [...keys];
    this.labels.assign(this.labelKeys.map((key) => ({ key, text: this.catalog.pulsars[key].names[0], selected: key === this.selected })));
  }

  /** The close-up neutron star's disk on screen (CSS px), if it is drawn. */
  private starDisk(camera: PerspectiveCamera, width: number, height: number): { x: number; y: number; radius: number } | null {
    if (!this.beacon) return null;
    const local = this.localPosition(this.beacon.index, this.scratch);
    const at = local ? this.screen(local, camera, width, height) : null;
    if (!local || !at) return null;
    const focalPx = height / (2 * Math.tan(MathUtils.degToRad(camera.fov) / 2));
    return { ...at, radius: Math.atan(apparentRadiusKm() / KM_PER_PC / Math.max(local.distanceTo(camera.position), 1e-30)) * focalPx };
  }

  positionLabels(camera: PerspectiveCamera, width: number, height: number, covered?: (x: number, y: number, textLength: number) => boolean): void {
    const local = this.scratch;
    const disk = this.starDisk(camera, width, height);
    this.labels.place((key) => {
      const at = this.localPosition(key, local);
      const point = at ? this.screen(at, camera, width, height) : null;
      if (!point || !disk || disk.radius < 3) return point;
      // The focused star's label goes beside its disk; pulsars behind the disk are hidden.
      if (key === this.beacon?.index) {
        const offset = Math.min(disk.radius * 0.75, width * 0.3);
        return { x: disk.x + offset, y: disk.y - Math.min(disk.radius * 0.75, height * 0.3) };
      }
      return Math.hypot(point.x - disk.x, point.y - disk.y) < disk.radius + 6 ? null : point;
    }, covered);
  }

  hideLabels(): void {
    this.labels.assign([]);
  }

  dispose(): void {
    this.dropBeacon();
    this.markers.geometry.dispose();
    this.markers.material.dispose();
    this.group.clear();
  }
}
