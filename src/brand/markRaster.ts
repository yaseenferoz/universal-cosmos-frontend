import { MARK_OPACITY, MARK_VIEW, markCentre, markDots, orbitArcs, pixelSnap, type IconTier, type MarkSpec, type OrbitArc } from "./markGeometry.ts";

/**
 * Draws the mark into RGBA pixels for the PNG and ICO icons, by supersampling the same geometry
 * and placement the SVG uses: each pixel averages a grid of samples.
 */

export interface RasterOptions {
  size: number;
  tier: IconTier;
  /** Background colour, or null for transparent. */
  background: string | null;
  /** Background corner radius in view-box units; 0 fills the square. */
  corner: number;
  ink: string;
  /** Overrides the tier's scale (the home-screen icon leaves room for the system's mask). */
  scale?: number;
}

type Rgb = readonly [number, number, number];

export function hexColour(hex: string): Rgb {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!match) throw new Error(`Expected a #rrggbb colour, got ${hex}.`);
  return [parseInt(match[1], 16), parseInt(match[2], 16), parseInt(match[3], 16)];
}

/** Coverage test for a rounded square filling the view box. */
function inRoundedSquare(x: number, y: number, corner: number): boolean {
  const half = MARK_VIEW / 2;
  if (Math.abs(x - half) > half || Math.abs(y - half) > half) return false;
  const qx = Math.abs(x - half) - (half - corner);
  const qy = Math.abs(y - half) - (half - corner);
  return qx <= 0 || qy <= 0 || qx * qx + qy * qy <= corner * corner;
}

function onArcs(x: number, y: number, arcs: readonly OrbitArc[], spec: MarkSpec): boolean {
  const { orbitRadius: R, orbitWidth: w } = spec;
  const centre = markCentre(spec);
  const dx = x - centre.x, dy = centre.y - y;
  // Every part of the line, caps included, lies within half its width of the circle.
  if (Math.abs(Math.hypot(dx, dy) - R) > w / 2) return false;
  const angle = Math.atan2(dy, dx);
  return arcs.some(([start, end]) =>
    [-1, 0, 1].some((turn) => {
      const a = angle + turn * Math.PI * 2;
      return a >= start && a <= end;
    }) ||
    // Round caps.
    [start, end].some((edge) => {
      const cx = centre.x + R * Math.cos(edge), cy = centre.y - R * Math.sin(edge);
      return (x - cx) ** 2 + (y - cy) ** 2 <= (w / 2) ** 2;
    }));
}

/** RGBA pixels, row by row, not premultiplied. */
export function rasterizeMark(options: RasterOptions): Uint8ClampedArray {
  const { size, tier, background, corner } = options;
  const { spec } = tier;
  const scale = options.scale ?? tier.scale;
  const ink = hexColour(options.ink);
  const back = background ? hexColour(background) : null;
  const arcs = orbitArcs(tier.dashes, spec);
  const dots = markDots(spec);
  const shift = options.scale === undefined ? pixelSnap(tier) : { x: 0, y: 0 };
  const samples = size <= 48 ? 16 : 8;
  const pixels = new Uint8ClampedArray(size * size * 4);
  const half = MARK_VIEW / 2;

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          // Sample position in view-box units, then in the drawing's own units.
          const vx = (px + (sx + 0.5) / samples) / size * MARK_VIEW;
          const vy = (py + (sy + 0.5) / samples) / size * MARK_VIEW;
          const x = (vx - half * (1 - scale) - shift.x) / scale;
          const y = (vy - half * (1 - scale) - shift.y) / scale;

          const dot = dots.find((d) => (x - d.x) ** 2 + (y - d.y) ** 2 <= d.r * d.r);
          const alpha = dot ? (dot.id.startsWith("L") ? MARK_OPACITY.point : 1)
            : onArcs(x, y, arcs, spec) ? spec.orbitOpacity ?? MARK_OPACITY.orbit : 0;
          const backAlpha = back && inRoundedSquare(vx, vy, corner) ? 1 : 0;

          // Ink over the background, premultiplied.
          r += ink[0] * alpha + (back ? back[0] : 0) * backAlpha * (1 - alpha);
          g += ink[1] * alpha + (back ? back[1] : 0) * backAlpha * (1 - alpha);
          b += ink[2] * alpha + (back ? back[2] : 0) * backAlpha * (1 - alpha);
          a += alpha + backAlpha * (1 - alpha);
        }
      }
      const index = (py * size + px) * 4;
      pixels[index + 3] = Math.round(a / (samples * samples) * 255);
      if (a > 0) {
        pixels[index] = Math.round(r / a);
        pixels[index + 1] = Math.round(g / a);
        pixels[index + 2] = Math.round(b / a);
      }
    }
  }
  return pixels;
}
