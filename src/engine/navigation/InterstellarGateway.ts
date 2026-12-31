import { type PerspectiveCamera, Vector3 } from "three";
import { starDisplayName, type StarCatalog } from "../../data/stars/starCatalog";
import { SkyStarIndex } from "../stars/SkyStarIndex";
import { SkyStarMarker } from "../stars/SkyStarMarker";
import { LY_PER_PC } from "../stars/stellarPhysics";
import { EdgePush, pinchNotches, wheelNotches, type SpaceHandoff } from "./SpaceHandoff";

/** Pick radius around the pointer, CSS pixels (mouse; touch). */
const PICK_RADIUS_PX = 12;
const TOUCH_PICK_RADIUS_PX = 22;
/** Two taps on the same star within this time (ms) travel there. */
const DOUBLE_TAP_MS = 350;
/** A sky click made before the catalogue arrived is honoured if it arrives within this time (ms). */
const PENDING_PICK_MS = 5000;

export interface GatewayHost {
  readonly camera: PerspectiveCamera;
  /** Whether outward zoom input now presses against the view's outer limit. */
  atOuterEdge(): boolean;
  /** The camera's place relative to the Sun, for the star map. */
  handoff(): SpaceHandoff;
}

export interface GatewayEvents {
  /** The camera pushed out past the outer limit: continue into the star map. */
  onLeave?: (handoff: SpaceHandoff) => void;
  /** Travel to a catalogue star picked in the sky (unit direction from the Sun toward it). */
  onTravel?: (index: number, direction: Vector3) => void;
  /** The star catalogue is needed (sky picking, or the edge is near); load it if not yet loaded. */
  onNeedStars?: () => void;
  /** A star was selected: a trip there may follow, so the star map can be prepared. */
  onSelect?: (index: number) => void;
}

/**
 * The Solar System view's ways out to the stars: pushing the zoom past the outer limit, and
 * picking a real catalogue star in the sky (select, then fly there). Owns its input listeners
 * and its marker; the engine supplies the camera state.
 */
export class InterstellarGateway {
  private readonly push = new EdgePush();
  private readonly marker: SkyStarMarker;
  private stars: SkyStarIndex | null = null;
  private selected: number | null = null;
  /** The star being travelled to: its marker stays on as the destination reticle. */
  private travelling: number | null = null;
  private lastTap: { index: number; time: number } | null = null;
  private pending: { direction: Vector3; time: number } | null = null;
  private readonly touches = new Map<number, { x: number; y: number }>();
  private span = 0;
  private enabled = true;
  private readonly forward = new Vector3();
  private readonly view = new Vector3();
  /** Viewport height, CSS pixels (from the last update): sets the pick radius in angle. */
  private height = 1;

  constructor(
    element: HTMLElement,
    labelRoot: HTMLElement,
    signal: AbortSignal,
    private readonly host: GatewayHost,
    private readonly events: GatewayEvents,
    private readonly coarsePointer: boolean,
  ) {
    this.marker = new SkyStarMarker(labelRoot, signal, { travel: () => this.travel(), dismiss: () => this.clear() });
    const options = { signal, passive: true };
    element.addEventListener("wheel", (event) => this.input(wheelNotches(event.deltaY, event.deltaMode)), options);
    element.addEventListener("pointerdown", (event) => {
      if (event.pointerType !== "touch") return;
      this.touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
      this.span = this.touchSpan();
    }, options);
    element.addEventListener("pointermove", (event) => {
      const touch = this.touches.get(event.pointerId);
      if (!touch) return;
      touch.x = event.clientX;
      touch.y = event.clientY;
      if (this.touches.size !== 2) return;
      const span = this.touchSpan();
      this.input(pinchNotches(this.span, span));
      this.span = span;
    }, options);
    const release = (event: PointerEvent) => {
      this.touches.delete(event.pointerId);
      this.span = this.touchSpan();
    };
    element.addEventListener("pointerup", release, options);
    element.addEventListener("pointercancel", release, options);
  }

  /** Off while the view is suspended or on a surface: no input, no marker. */
  setEnabled(enabled: boolean): void {
    if (enabled === this.enabled) return;
    this.enabled = enabled;
    this.push.reset();
    this.touches.clear();
    this.span = 0;
    if (!enabled) this.clear();
  }

  setCatalog(catalog: StarCatalog): void {
    if (this.stars?.catalog === catalog) return;
    this.stars = new SkyStarIndex(catalog);
    const pending = this.pending;
    this.pending = null;
    if (pending && performance.now() - pending.time < PENDING_PICK_MS) this.pickSky(pending.direction);
  }

  /** A click or tap on the sky (no body there): select the star in that direction, or clear. */
  pickSky(direction: Vector3): void {
    if (!this.enabled || this.travelling !== null) return;
    if (!this.stars) {
      this.pending = { direction: direction.clone(), time: performance.now() };
      this.events.onNeedStars?.();
      return;
    }
    const camera = this.host.camera;
    const focalPx = this.height / (2 * Math.tan((camera.fov * Math.PI) / 360));
    const radius = this.coarsePointer ? TOUCH_PICK_RADIUS_PX : PICK_RADIUS_PX;
    const index = this.stars.pick(direction, radius / Math.max(focalPx, 1));
    if (index === null) {
      this.clear();
      return;
    }
    const now = performance.now();
    if (this.lastTap?.index === index && now - this.lastTap.time < DOUBLE_TAP_MS) {
      this.selected = index;
      this.travel();
      return;
    }
    this.lastTap = { index, time: now };
    this.select(index);
  }

  /** The selected star's catalogue index, if any. */
  get selectedStar(): number | null {
    return this.selected;
  }

  clear(): void {
    this.selected = null;
    this.travelling = null;
    this.lastTap = null;
    this.marker.setTravelling(false);
    this.marker.hide();
  }

  /** Unit direction from the Sun to a catalogue star, or null before the catalogue loads. */
  directionOf(index: number, target = new Vector3()): Vector3 | null {
    return this.stars ? this.stars.directionOf(index, target) : null;
  }

  /** Per frame: keep the marker on its star (stars are at infinity: direction only). */
  update(width: number, height: number): void {
    this.height = Math.max(height, 1);
    if (this.selected === null || !this.stars) return;
    const camera = this.host.camera;
    this.view.copy(this.stars.directionOf(this.selected, this.forward)).transformDirection(camera.matrixWorldInverse);
    // In front of the camera (view space looks down −Z), then the perspective projection.
    const inFront = this.view.z < -1e-3;
    this.view.applyMatrix4(camera.projectionMatrix);
    const onScreen = inFront && Math.abs(this.view.x) < 1.05 && Math.abs(this.view.y) < 1.05;
    this.marker.place(((this.view.x + 1) * width) / 2, ((1 - this.view.y) * height) / 2, onScreen);
  }

  private select(index: number): void {
    const stars = this.stars;
    if (!stars) return;
    this.selected = index;
    const k = stars.indices.indexOf(index);
    const magnitude = k >= 0 ? stars.magnitudes[k] : Number.NaN;
    const ly = stars.distancePc(index) * LY_PER_PC;
    const distance = `${ly < 100 ? ly.toFixed(1) : Math.round(ly).toLocaleString("en-US")} light-years`;
    this.marker.show(
      starDisplayName(stars.catalog, index),
      Number.isFinite(magnitude) ? `${distance} · magnitude ${magnitude.toFixed(1)}` : distance,
    );
    this.events.onSelect?.(index);
  }

  private travel(): void {
    const index = this.selected;
    const stars = this.stars;
    if (index === null || !this.enabled || !stars || this.travelling !== null) return;
    this.travelling = index;
    this.lastTap = null;
    this.marker.setTravelling(true);
    this.marker.show(starDisplayName(stars.catalog, index), "Leaving the Solar System…");
    this.events.onTravel?.(index, stars.directionOf(index));
  }

  private input(notches: number): void {
    if (!this.enabled || notches === 0 || this.travelling !== null) return;
    const atEdge = this.host.atOuterEdge();
    if (atEdge && notches > 0) this.events.onNeedStars?.();
    if (!this.push.add(notches, atEdge, performance.now())) return;
    this.clear();
    this.events.onLeave?.(this.host.handoff());
  }

  private touchSpan(): number {
    if (this.touches.size !== 2) return 0;
    const [a, b] = [...this.touches.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }
}
