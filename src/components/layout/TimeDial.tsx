import type { CSSProperties } from "react";
import { dialArc, dialPoint, dialStops, dialTicks, type Dial } from "./dialGeometry";

export interface DialStop<T> {
  value: T;
  /** Short mark on the dial ("REAL", "10"). */
  mark: string;
  /** What a screen reader announces ("10 days per second"). */
  label: string;
}

interface Props<T> {
  stops: readonly DialStop<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Names the group ("Simulation speed"). */
  label: string;
  className?: string;
}

/**
 * The mode dial's mirror image for rates: an arc bowing up over the bottom edge (its circle's
 * centre far below), one major tick and toggle button per stop, and a needle that swings to the
 * selected one. The buttons are the control; the arc, ticks and needle are decoration.
 */
const DIAL: Dial = { width: 300, height: 54, centerY: 54 + 388, radius: 430, direction: -1 };
const ARC_HALF_DEG = 19;
const LABEL_RADIUS = DIAL.radius - 16;
/** Labels lean a little less than the arc, as on the mode dial. */
const LEAN = 0.75;
const ARC = dialArc(DIAL, -ARC_HALF_DEG, ARC_HALF_DEG);
const MINOR_TICKS = dialTicks(DIAL, -18, 18, 1.5, DIAL.radius + 2, DIAL.radius + 5);
/** The needle's lit stretch of arc and its pointer above it, drawn at 0° and rotated to the stop. */
const NEEDLE_ARC = dialArc(DIAL, -3.5, 3.5);
const TOP = DIAL.centerY - DIAL.radius;
const NEEDLE_TIP = `M ${DIAL.width / 2 - 4} ${TOP - 7} L ${DIAL.width / 2} ${TOP - 1} L ${DIAL.width / 2 + 4} ${TOP - 7} Z`;

export function TimeDial<T extends string | number>({ stops, value, onChange, label, className = "" }: Props<T>) {
  const step = stops.length > 1 ? Math.min(6, 34 / (stops.length - 1)) : 0;
  const angles = dialStops(stops.length, step);
  const active = Math.max(0, stops.findIndex((stop) => stop.value === value));
  return (
    <div className={`time-dial ${className}`} data-stops={stops.length} role="group" aria-label={label}>
      <svg className="dial-scale" viewBox={`0 0 ${DIAL.width} ${DIAL.height}`} aria-hidden="true" focusable="false">
        <path className="dial-arc" d={ARC} />
        <path className="dial-ticks" d={MINOR_TICKS} />
        {angles.map((angle, index) => {
          const inner = dialPoint(DIAL, angle, DIAL.radius - 1);
          const outer = dialPoint(DIAL, angle, DIAL.radius + 8);
          return <path key={index} className="dial-major" d={`M ${inner.x} ${inner.y} L ${outer.x} ${outer.y}`} />;
        })}
        <g className="dial-needle" style={{ transform: `rotate(${angles[active] ?? 0}deg)`, transformOrigin: `${DIAL.width / 2}px ${DIAL.centerY}px` }}>
          <path className="dial-needle-arc" d={NEEDLE_ARC} />
          <path className="dial-needle-tip" d={NEEDLE_TIP} />
        </g>
      </svg>
      {stops.map((stop, index) => {
        const at = dialPoint(DIAL, angles[index], LABEL_RADIUS);
        const style = {
          left: `${Number(((at.x / DIAL.width) * 100).toFixed(2))}%`,
          top: `${Number(((at.y / DIAL.height) * 100).toFixed(2))}%`,
          "--lean": `${Number((angles[index] * LEAN).toFixed(2))}deg`,
        } as CSSProperties;
        return (
          <button key={String(stop.value)} type="button" style={style} aria-label={stop.label} aria-pressed={index === active}
            onClick={() => onChange(stop.value)}>
            {stop.mark}
          </button>
        );
      })}
    </div>
  );
}
