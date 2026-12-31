import { liveClock } from "../core/liveClock";
import type { BesselianElements } from "./besselian";
import {
  eclipseSkyAt, enu, limitingMagnitude, skyBrightness, skyObjects, stereographic,
  type EclipseSkyState, type SkyObject,
} from "./eclipseSky";
import { placeLabels, type LabelRect, type LabelRequest } from "./skyLabels";

export type EclipseSkyView = "sun" | "sky";

/** Wide view: half the canvas width spans this many degrees from the Sun. */
const WIDE_HALF_FIELD_DEG = 55;
/** Close view: the Sun's radius as a share of the canvas's shorter side. */
const CLOSE_SUN_FRACTION = 0.2;
/** Share of the Sun left uncovered below which the last sliver shows as the diamond ring (filter off). */
const DIAMOND_RING_FRACTION = 0.0015;
/** Fixed coronal streamers (position angle in radians, length in solar radii, width): illustrative. */
const STREAMERS = [
  [0.35, 3.4, 0.32], [0.95, 2.2, 0.22], [1.6, 3.9, 0.3], [2.25, 2.0, 0.2], [2.8, 3.1, 0.26],
  [3.45, 3.6, 0.3], [4.05, 2.3, 0.22], [4.7, 4.1, 0.32], [5.3, 2.1, 0.2], [5.85, 2.9, 0.26],
] as const;
const MONO = '"JetBrains Mono", "Cascadia Mono", Consolas, monospace';
/** The Sun/Sky toggle the panel lays over the canvas's top-left corner (CSS pixels). */
const TOGGLE_RECT: LabelRect = { x: 0, y: 0, width: 98, height: 38 };
const CAPTIONS_SKY = { left: `Sky around the Sun · ${WIDE_HALF_FIELD_DEG * 2}° wide`, right: "Sky colour illustrative" };

const mix = (a: readonly number[], b: readonly number[], t: number) => a.map((value, i) => Math.round(value + (b[i] - value) * t));
const rgb = (c: readonly number[], alpha = 1) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${alpha})`;
const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

const NIGHT_TOP = [4, 8, 18], DAY_TOP = [38, 98, 172];
const NIGHT_HORIZON = [12, 22, 42], DAY_HORIZON = [150, 190, 226];
const TOTALITY_GLOW = [214, 128, 70];

/**
 * Draws the sky an observer sees during the 2027 eclipse on a 2D canvas, from eclipseSky.ts:
 * either the Sun close up (through a solar filter in the partial phases, the filter off in
 * totality) or the sky around the Sun, with the planets and bright stars that the darkened sky
 * shows. It runs its own animation frames, reading the model clock the 3D engine writes
 * (liveClock), and redraws only when the time, size, place or view changes.
 *
 * Illustrative: sky colour and brightness, the magnitude limit, the corona's shape and the
 * diamond ring. Measured: the Sun's and Moon's discs and positions, the planets and stars.
 */
export class EclipseSkyRenderer {
  private readonly context: CanvasRenderingContext2D | null;
  private readonly observer: ResizeObserver | null;
  private frame = 0;
  private drawnAt = Number.NaN;
  private dirty = true;
  private width = 0;
  private height = 0;
  private ratio = 1;
  private latDeg = 0;
  private lonDeg = 0;
  private view: EclipseSkyView = "sun";
  private objects: { at: number; list: SkyObject[] } | null = null;
  private disposed = false;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly elements: BesselianElements, private readonly deltaTSeconds: number) {
    this.context = canvas.getContext("2d");
    this.observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => this.resize());
    this.observer?.observe(canvas);
    this.resize();
    this.frame = requestAnimationFrame(this.tick);
  }

  setObserver(latDeg: number, lonDeg: number): void {
    if (latDeg === this.latDeg && lonDeg === this.lonDeg) return;
    this.latDeg = latDeg;
    this.lonDeg = lonDeg;
    this.objects = null;
    this.dirty = true;
  }

  setView(view: EclipseSkyView): void {
    if (view === this.view) return;
    this.view = view;
    this.dirty = true;
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.observer?.disconnect();
  }

  private resize(): void {
    const ratio = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    const width = Math.round(this.canvas.clientWidth);
    const height = Math.round(this.canvas.clientHeight);
    if (width === this.width && height === this.height && ratio === this.ratio) return;
    this.width = width;
    this.height = height;
    this.ratio = ratio;
    this.canvas.width = Math.max(1, Math.round(width * ratio));
    this.canvas.height = Math.max(1, Math.round(height * ratio));
    this.dirty = true;
  }

  private readonly tick = (): void => {
    if (this.disposed) return;
    this.frame = requestAnimationFrame(this.tick);
    const utcMs = liveClock.utcMs;
    if (!this.dirty && (utcMs === this.drawnAt || (Number.isNaN(utcMs) && Number.isNaN(this.drawnAt)))) return;
    this.dirty = false;
    this.drawnAt = utcMs;
    this.draw(utcMs);
  };

  private draw(utcMs: number): void {
    const context = this.context;
    if (!context || this.width < 2 || this.height < 2) return;
    context.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    context.clearRect(0, 0, this.width, this.height);
    if (!Number.isFinite(utcMs)) return;
    const sky = eclipseSkyAt(this.elements, this.deltaTSeconds, utcMs, this.latDeg, this.lonDeg);
    if (this.view === "sun") this.drawSun(context, sky);
    else this.drawSky(context, sky, utcMs);
  }

  /** Brightness of the sky for this state (with twilight when the Sun is low or set). */
  private brightness(sky: EclipseSkyState): number {
    const twilight = clamp01((sky.sunAltitudeDeg + 8) / 14);
    return skyBrightness(sky.obscuration, sky.total) * twilight;
  }

  private drawSun(context: CanvasRenderingContext2D, sky: EclipseSkyState): void {
    const w = this.width, h = this.height;
    const cx = w / 2, cy = h / 2;
    const radius = Math.min(w, h) * CLOSE_SUN_FRACTION;
    const moonX = cx + sky.moonX * radius, moonY = cy - sky.moonY * radius;
    const uncovered = 1 - sky.obscuration;
    // Totality and the last seconds either side of it (the diamond ring): no filter, and the corona shows.
    const ring = !sky.total && sky.eclipsed && uncovered < DIAMOND_RING_FRACTION;
    const filtered = !sky.total && !ring;
    const corona = sky.total ? 1 : ring ? 0.35 + 0.65 * (1 - uncovered / DIAMOND_RING_FRACTION) : 0;
    const below = sky.sunAltitudeDeg < -sky.sunRadiusDeg;

    if (filtered) {
      context.fillStyle = "#020306";
      context.fillRect(0, 0, w, h);
    } else {
      const glow = context.createRadialGradient(cx, cy, radius, cx, cy, Math.max(w, h) * 0.7);
      glow.addColorStop(0, rgb(mix(NIGHT_TOP, [24, 44, 78], 0.6)));
      glow.addColorStop(1, rgb(NIGHT_TOP));
      context.fillStyle = glow;
      context.fillRect(0, 0, w, h);
    }
    if (below) {
      this.caption(context, "The Sun is below the horizon here", "left");
      return;
    }
    if (corona > 0) this.drawCorona(context, cx, cy, radius, corona);
    if (!sky.total) {
      // Through the filter: an orange disc, darkened towards the limb (white without it).
      const disc = context.createRadialGradient(cx, cy, 0, cx, cy, radius);
      disc.addColorStop(0, filtered ? "#ffb35a" : "#fffaf0");
      disc.addColorStop(0.75, filtered ? "#f39a3d" : "#fff1cf");
      disc.addColorStop(1, filtered ? "#c96a22" : "#ffd99a");
      context.fillStyle = disc;
      context.beginPath();
      context.arc(cx, cy, radius, 0, Math.PI * 2);
      context.fill();
    }
    if (sky.eclipsed || sky.separation < sky.moonRadius + 1.4) {
      context.fillStyle = sky.total ? "#010204" : "#030406";
      context.beginPath();
      context.arc(moonX, moonY, sky.moonRadius * radius, 0, Math.PI * 2);
      context.fill();
    }
    const gap = sky.moonRadius - 1 - sky.separation;
    if (sky.eclipsed) {
      // Toward the last (or first) sliver of the photosphere: the chromosphere and the diamond ring.
      const away = Math.atan2(-(sky.moonY), -sky.moonX);
      const rimX = cx + Math.cos(away) * radius, rimY = cy - Math.sin(away) * radius;
      if (sky.total && gap < 0.025) {
        context.strokeStyle = `rgba(255, 92, 124, ${0.85 * clamp01(1 - gap / 0.025)})`;
        context.lineWidth = Math.max(1.5, radius * 0.035);
        context.beginPath();
        context.arc(cx, cy, radius * 1.01, -away - 0.7, -away + 0.7);
        context.stroke();
      }
      if (ring) this.drawGlint(context, rimX, rimY, radius * (0.3 + 1.2 * Math.sqrt(uncovered / DIAMOND_RING_FRACTION)));
    }
    this.caption(context, sky.total ? "Totality · no filter" : ring ? "Diamond ring" : "Through a solar filter", "left");
    if (corona > 0) this.caption(context, "Corona illustrative", "right");
  }

  private drawCorona(context: CanvasRenderingContext2D, cx: number, cy: number, radius: number, strength: number): void {
    context.save();
    context.globalCompositeOperation = "lighter";
    const halo = context.createRadialGradient(cx, cy, radius * 0.98, cx, cy, radius * 3.2);
    halo.addColorStop(0, `rgba(245, 246, 255, ${0.85 * strength})`);
    halo.addColorStop(0.18, `rgba(220, 228, 250, ${0.42 * strength})`);
    halo.addColorStop(0.5, `rgba(170, 186, 230, ${0.12 * strength})`);
    halo.addColorStop(1, "rgba(120, 140, 200, 0)");
    context.fillStyle = halo;
    context.beginPath();
    context.arc(cx, cy, radius * 3.2, 0, Math.PI * 2);
    context.fill();
    for (const [angle, length, width] of STREAMERS) {
      const tipX = cx + Math.cos(angle) * radius * length, tipY = cy - Math.sin(angle) * radius * length;
      const gradient = context.createLinearGradient(cx, cy, tipX, tipY);
      gradient.addColorStop(0.25, `rgba(236, 240, 255, ${0.26 * strength})`);
      gradient.addColorStop(1, "rgba(200, 214, 255, 0)");
      context.fillStyle = gradient;
      context.beginPath();
      context.moveTo(cx + Math.cos(angle - width) * radius, cy - Math.sin(angle - width) * radius);
      context.lineTo(tipX, tipY);
      context.lineTo(cx + Math.cos(angle + width) * radius, cy - Math.sin(angle + width) * radius);
      context.closePath();
      context.fill();
    }
    context.restore();
  }

  private drawGlint(context: CanvasRenderingContext2D, x: number, y: number, size: number): void {
    context.save();
    context.globalCompositeOperation = "lighter";
    const glare = context.createRadialGradient(x, y, 0, x, y, size);
    glare.addColorStop(0, "rgba(255, 255, 255, 1)");
    glare.addColorStop(0.2, "rgba(255, 250, 235, 0.75)");
    glare.addColorStop(1, "rgba(255, 240, 210, 0)");
    context.fillStyle = glare;
    context.beginPath();
    context.arc(x, y, size, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = "rgba(255, 255, 255, 0.55)";
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(x - size * 1.8, y);
    context.lineTo(x + size * 1.8, y);
    context.moveTo(x, y - size * 1.8);
    context.lineTo(x, y + size * 1.8);
    context.stroke();
    context.restore();
  }

  private drawSky(context: CanvasRenderingContext2D, sky: EclipseSkyState, utcMs: number): void {
    const w = this.width, h = this.height;
    const scale = (w / 2) / (2 * Math.tan((WIDE_HALF_FIELD_DEG * Math.PI) / 360));
    const cx = w / 2, cy = h * 0.5;
    const project = (altitudeDeg: number, azimuthDeg: number) => {
      const point = stereographic(enu(altitudeDeg, azimuthDeg), sky.basis);
      return point ? { x: cx + point.x * scale, y: cy - point.y * scale } : null;
    };
    const brightness = this.brightness(sky);
    // Everything a star or planet label must not cover: the toggle, both captions, the compass
    // points, the Sun and the dots themselves.
    const obstacles: LabelRect[] = [];
    const text: LabelRect[] = [TOGGLE_RECT, ...this.captionRects(context, CAPTIONS_SKY)];
    const top = mix(NIGHT_TOP, DAY_TOP, brightness);
    const horizon = mix(NIGHT_HORIZON, DAY_HORIZON, brightness);
    const background = context.createLinearGradient(0, 0, 0, h);
    background.addColorStop(0, rgb(top));
    background.addColorStop(1, rgb(mix(top, horizon, 0.55)));
    context.fillStyle = background;
    context.fillRect(0, 0, w, h);

    // The horizon below the Sun (its lower arc), with totality's all-round sunset glow.
    const arc: { x: number; y: number }[] = [];
    for (let az = 0; az < 360; az += 2) {
      const point = project(0, az);
      if (point && point.y > cy && point.x > -w && point.x < 2 * w) arc.push(point);
    }
    arc.sort((a, b) => a.x - b.x);
    if (arc.length > 1) {
      if (sky.total || brightness < 0.3) {
        const glowStrength = sky.total ? 0.75 : 0.35 * (1 - brightness / 0.3);
        context.save();
        context.globalCompositeOperation = "lighter";
        for (const point of arc) {
          const glow = context.createRadialGradient(point.x, point.y, 0, point.x, point.y, h * 0.35);
          glow.addColorStop(0, rgb(TOTALITY_GLOW, 0.05 * glowStrength));
          glow.addColorStop(1, rgb(TOTALITY_GLOW, 0));
          context.fillStyle = glow;
          context.fillRect(point.x - h * 0.35, point.y - h * 0.35, h * 0.7, h * 0.7);
        }
        context.restore();
      }
      context.fillStyle = rgb(mix([6, 8, 10], [58, 54, 46], brightness));
      context.beginPath();
      context.moveTo(arc[0].x, h + 4);
      for (const point of arc) context.lineTo(point.x, point.y);
      context.lineTo(arc[arc.length - 1].x, h + 4);
      context.closePath();
      context.fill();
      context.font = `9px ${MONO}`;
      context.fillStyle = "rgba(220, 233, 248, 0.6)";
      context.textAlign = "center";
      for (const [label, az] of [["N", 0], ["NE", 45], ["E", 90], ["SE", 135], ["S", 180], ["SW", 225], ["W", 270], ["NW", 315]] as const) {
        const point = project(0, az);
        if (!point || point.x <= 12 || point.x >= w - 12 || point.y <= 12 || point.y >= h - 4) continue;
        const baseline = Math.min(h - 6, point.y + 12);
        context.fillText(label, point.x, baseline);
        text.push({ x: point.x - 9, y: baseline - 9, width: 18, height: 11 });
      }
    }

    // Planets and stars the sky is dark enough to show (the list is refreshed each model minute).
    if (!this.objects || Math.abs(this.objects.at - utcMs) > 60_000)
      this.objects = { at: utcMs, list: skyObjects(utcMs, this.latDeg, this.lonDeg) };
    const limit = limitingMagnitude(brightness);
    context.font = `10px ${MONO}`;
    context.textAlign = "left";
    const labels: { request: LabelRequest; name: string; alpha: number }[] = [];
    for (const object of this.objects.list) {
      if (object.magnitude > limit || object.altitudeDeg < 0) continue;
      const point = project(object.altitudeDeg, object.azimuthDeg);
      if (!point || point.x < -4 || point.x > w + 4 || point.y < -4 || point.y > h + 4) continue;
      const alpha = clamp01((limit - object.magnitude) / 1.2);
      const size = Math.max(0.9, Math.min(3.4, 2.4 - 0.45 * object.magnitude));
      context.fillStyle = object.kind === "planet" ? `rgba(255, 238, 205, ${alpha})` : `rgba(226, 236, 255, ${alpha})`;
      context.beginPath();
      context.arc(point.x, point.y, size, 0, Math.PI * 2);
      context.fill();
      obstacles.push({ x: point.x - size - 1, y: point.y - size - 1, width: 2 * size + 2, height: 2 * size + 2 });
      const framed = point.x > 4 && point.x < w - 4 && point.y > 4 && point.y < h - 4;
      if (framed && (object.kind === "planet" || object.magnitude < limit - 0.6))
        labels.push({ request: { x: point.x, y: point.y, radius: size, width: context.measureText(object.name).width, height: 10 }, name: object.name, alpha });
    }

    // The Sun: at this scale a point; drawn with its glare, or as the corona's ring in totality.
    const sun = { x: cx, y: cy };
    if (sky.sunAltitudeDeg > -sky.sunRadiusDeg) {
      const uncovered = 1 - sky.obscuration;
      context.save();
      context.globalCompositeOperation = "lighter";
      if (sky.total) {
        const corona = context.createRadialGradient(sun.x, sun.y, 4, sun.x, sun.y, 26);
        corona.addColorStop(0, "rgba(240, 244, 255, 0.9)");
        corona.addColorStop(0.3, "rgba(200, 214, 250, 0.35)");
        corona.addColorStop(1, "rgba(160, 180, 240, 0)");
        context.fillStyle = corona;
        context.beginPath();
        context.arc(sun.x, sun.y, 26, 0, Math.PI * 2);
        context.fill();
      } else {
        const size = 8 + 46 * Math.sqrt(uncovered);
        const glare = context.createRadialGradient(sun.x, sun.y, 0, sun.x, sun.y, size);
        glare.addColorStop(0, "rgba(255, 255, 250, 1)");
        glare.addColorStop(0.12, "rgba(255, 250, 230, 0.8)");
        glare.addColorStop(1, "rgba(255, 240, 210, 0)");
        context.fillStyle = glare;
        context.beginPath();
        context.arc(sun.x, sun.y, size, 0, Math.PI * 2);
        context.fill();
      }
      context.restore();
      if (sky.total) {
        context.fillStyle = "#010204";
        context.beginPath();
        context.arc(sun.x, sun.y, 4.2, 0, Math.PI * 2);
        context.fill();
      }
      const keepClear = sky.total ? 15 : 12;
      obstacles.push({ x: sun.x - keepClear, y: sun.y - keepClear, width: 2 * keepClear, height: 2 * keepClear });
    }

    // Names last, brightest first, each where it covers nothing else (or not at all).
    context.font = `10px ${MONO}`;
    context.textAlign = "left";
    const placed = placeLabels(labels.map((label) => label.request), { x: 4, y: 4, width: w - 8, height: h - 8 }, obstacles, text);
    placed.forEach((spot, i) => {
      if (!spot) return;
      const { name, alpha } = labels[i];
      if (spot.leader) {
        context.strokeStyle = `rgba(220, 233, 248, ${0.4 * alpha})`;
        context.lineWidth = 1;
        context.beginPath();
        context.moveTo(spot.leader.x0, spot.leader.y0);
        context.lineTo(spot.leader.x1, spot.leader.y1);
        context.stroke();
      }
      context.fillStyle = `rgba(220, 233, 248, ${0.75 * alpha})`;
      context.fillText(name, spot.x, spot.y);
    });
    this.caption(context, CAPTIONS_SKY.left, "left");
    this.caption(context, CAPTIONS_SKY.right, "right");
  }

  /** The two captions' boxes, so labels can keep off them. */
  private captionRects(context: CanvasRenderingContext2D, captions: { left: string; right: string }): LabelRect[] {
    context.font = `9px ${MONO}`;
    const left = context.measureText(captions.left.toUpperCase()).width;
    const right = context.measureText(captions.right.toUpperCase()).width;
    return [
      { x: 6, y: this.height - 21, width: left + 8, height: 16 },
      { x: this.width - 14 - right, y: 4, width: right + 8, height: 16 },
    ];
  }

  /** Small print: what the view shows (bottom left) and what in it is illustrative (top right). */
  private caption(context: CanvasRenderingContext2D, text: string, side: "left" | "right"): void {
    context.font = `9px ${MONO}`;
    context.textAlign = side;
    context.fillStyle = "rgba(220, 233, 248, 0.72)";
    if (side === "left") context.fillText(text.toUpperCase(), 10, this.height - 9);
    else context.fillText(text.toUpperCase(), this.width - 10, 16);
  }
}
