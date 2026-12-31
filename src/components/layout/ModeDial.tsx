import type { CSSProperties } from "react";
import type { ViewMode } from "../../stores/explorationStore";
import { useExplorationStore } from "../../stores/explorationStore";

/**
 * The scene switcher as a curved instrument dial: three modes on a shallow arc (a circle centred
 * far above the bar), tick marks along it and a needle that swings to the active mode. The modes
 * are ordinary toggle buttons; the arc and needle are decoration.
 */
const WIDTH = 300;
const HEIGHT = 52;
/** The arc's circle: centre (WIDTH / 2, CENTER_Y), radius RADIUS (SVG units = CSS px at full size). */
const CENTER_Y = -388;
const RADIUS = 430;
const LABEL_RADIUS = RADIUS - 16;
const ARC_HALF_DEG = 19;
/** Labels lean a little less than the arc, so they read as level. */
const LEAN = 0.75;

const MODES: readonly { mode: ViewMode; label: string; aria?: string; angle: number }[] = [
  { mode: "exploration", label: "Exploration", angle: -12 },
  { mode: "overview", label: "Overview", aria: "Solar System overview", angle: 0 },
  { mode: "stars", label: "Stars", aria: "Nearby stars", angle: 12 },
];

const rad = (degrees: number) => (degrees * Math.PI) / 180;
const pointAt = (degrees: number, radius: number) => ({
  x: WIDTH / 2 + radius * Math.sin(rad(degrees)),
  y: CENTER_Y + radius * Math.cos(rad(degrees)),
});
const fixed = (value: number) => Number(value.toFixed(2));

const ARC = (() => {
  const from = pointAt(-ARC_HALF_DEG, RADIUS);
  const to = pointAt(ARC_HALF_DEG, RADIUS);
  return `M ${fixed(from.x)} ${fixed(from.y)} A ${RADIUS} ${RADIUS} 0 0 0 ${fixed(to.x)} ${fixed(to.y)}`;
})();

/** Minor ticks every 1.5°, hanging below the arc. */
const TICKS = (() => {
  const parts: string[] = [];
  for (let degrees = -18; degrees <= 18.001; degrees += 1.5) {
    const inner = pointAt(degrees, RADIUS + 2);
    const outer = pointAt(degrees, RADIUS + 5);
    parts.push(`M ${fixed(inner.x)} ${fixed(inner.y)} L ${fixed(outer.x)} ${fixed(outer.y)}`);
  }
  return parts.join(" ");
})();

/** The needle's lit stretch of arc (±5°) and its pointer, drawn at 0° and rotated to the mode. */
const NEEDLE_ARC = (() => {
  const from = pointAt(-5, RADIUS);
  const to = pointAt(5, RADIUS);
  return `M ${fixed(from.x)} ${fixed(from.y)} A ${RADIUS} ${RADIUS} 0 0 0 ${fixed(to.x)} ${fixed(to.y)}`;
})();
const NEEDLE_TIP = `M ${WIDTH / 2 - 4} ${CENTER_Y + RADIUS + 7} L ${WIDTH / 2} ${CENTER_Y + RADIUS + 1} L ${WIDTH / 2 + 4} ${CENTER_Y + RADIUS + 7} Z`;

export function ModeDial() {
  const viewMode = useExplorationStore((s) => s.viewMode);
  const setViewMode = useExplorationStore((s) => s.setViewMode);
  const active = MODES.find((entry) => entry.mode === viewMode) ?? MODES[0];
  return (
    <div className="scene-switcher mode-dial" data-hud="" role="group" aria-label="Scene representation">
      <svg className="dial-scale" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true" focusable="false">
        <path className="dial-arc" d={ARC} />
        <path className="dial-ticks" d={TICKS} />
        {MODES.map((entry) => {
          const inner = pointAt(entry.angle, RADIUS - 1);
          const outer = pointAt(entry.angle, RADIUS + 9);
          return <path key={entry.mode} className="dial-major" d={`M ${fixed(inner.x)} ${fixed(inner.y)} L ${fixed(outer.x)} ${fixed(outer.y)}`} />;
        })}
        <g className="dial-needle" style={{ transform: `rotate(${-active.angle}deg)`, transformOrigin: `${WIDTH / 2}px ${CENTER_Y}px` }}>
          <path className="dial-needle-arc" d={NEEDLE_ARC} />
          <path className="dial-needle-tip" d={NEEDLE_TIP} />
        </g>
      </svg>
      {MODES.map((entry) => {
        const at = pointAt(entry.angle, LABEL_RADIUS);
        const style = {
          left: `${fixed((at.x / WIDTH) * 100)}%`,
          top: `${fixed((at.y / HEIGHT) * 100)}%`,
          "--lean": `${-entry.angle * LEAN}deg`,
        } as CSSProperties;
        return (
          <button key={entry.mode} type="button" style={style} aria-label={entry.aria} aria-pressed={viewMode === entry.mode}
            onClick={() => setViewMode(entry.mode)}>
            {entry.label}
          </button>
        );
      })}
    </div>
  );
}
