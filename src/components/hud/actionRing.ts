/**
 * Geometry and keyboard order for the radial action ring around the selected object. The ring's
 * centre and radius are CSS (they follow the engine-written target position); this module only
 * fixes where each action sits on it and which side its label goes.
 */

export type LabelSide = "top" | "right" | "bottom" | "left";

export interface RingSlot {
  /** Unit direction from the ring's centre, screen axes (y down). */
  cos: number;
  sin: number;
  side: LabelSide;
}

/** Directions within this of vertical put their label above or below the button. */
const VERTICAL_COS = 0.35;

const tidy = (value: number) => {
  const rounded = Math.round(value * 1e4) / 1e4;
  return rounded === 0 ? 0 : rounded;
};

/** `count` slots spaced evenly clockwise from the top. */
export function ringSlots(count: number): RingSlot[] {
  const slots: RingSlot[] = [];
  for (let i = 0; i < count; i++) {
    const angle = -Math.PI / 2 + (2 * Math.PI * i) / count;
    const cos = tidy(Math.cos(angle));
    const sin = tidy(Math.sin(angle));
    const side: LabelSide = Math.abs(cos) < VERTICAL_COS ? (sin < 0 ? "top" : "bottom") : cos > 0 ? "right" : "left";
    slots.push({ cos, sin, side });
  }
  return slots;
}

/**
 * Roving focus round the ring: arrows step clockwise (right, down) or back (left, up) and wrap;
 * Home and End jump to the first and last. Null for keys the ring does not handle.
 */
export function nextRingIndex(index: number, key: string, count: number): number | null {
  if (count <= 0) return null;
  switch (key) {
    case "ArrowRight":
    case "ArrowDown":
      return (index + 1) % count;
    case "ArrowLeft":
    case "ArrowUp":
      return (index - 1 + count) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}
