/**
 * Geometry for the interface's curved dials: a shallow arc of a large circle, in SVG units equal
 * to CSS pixels at full size. `direction` 1 puts the circle's centre above the dial, so the arc
 * sags in the middle (the mode dial under the top bar); −1 puts it below, so the arc bows up
 * (the time dial above the bottom edge). Angles are degrees from the dial's centre line,
 * positive to the right.
 */
export interface Dial {
  width: number;
  height: number;
  /** The circle's centre, y (SVG units; outside the dial). */
  centerY: number;
  radius: number;
  direction: 1 | -1;
}

const rad = (degrees: number) => (degrees * Math.PI) / 180;
const fixed = (value: number) => Number(value.toFixed(2));

export function dialPoint(dial: Dial, degrees: number, radius = dial.radius): { x: number; y: number } {
  return {
    x: fixed(dial.width / 2 + radius * Math.sin(rad(degrees))),
    y: fixed(dial.centerY + dial.direction * radius * Math.cos(rad(degrees))),
  };
}

/** The arc from `from`° to `to`° (from < to), at `radius`. */
export function dialArc(dial: Dial, from: number, to: number, radius = dial.radius): string {
  const a = dialPoint(dial, from, radius);
  const b = dialPoint(dial, to, radius);
  // Left to right along the bottom of a circle is anticlockwise on screen (sweep 0); along its top, clockwise.
  return `M ${a.x} ${a.y} A ${radius} ${radius} 0 0 ${dial.direction === 1 ? 0 : 1} ${b.x} ${b.y}`;
}

/** Radial ticks every `step`° from `from`° to `to`°, between radii `inner` and `outer`. */
export function dialTicks(dial: Dial, from: number, to: number, step: number, inner: number, outer: number): string {
  const parts: string[] = [];
  for (let degrees = from; degrees <= to + 1e-6; degrees += step) {
    const a = dialPoint(dial, degrees, inner);
    const b = dialPoint(dial, degrees, outer);
    parts.push(`M ${a.x} ${a.y} L ${b.x} ${b.y}`);
  }
  return parts.join(" ");
}

/** `count` angles spaced `step`° apart, centred on the dial's centre line. */
export function dialStops(count: number, step: number): number[] {
  return Array.from({ length: count }, (_, index) => Number(((index - (count - 1) / 2) * step).toFixed(6)));
}
