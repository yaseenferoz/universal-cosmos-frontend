import { Moon, Sunrise } from "lucide-react";
import { useId, useState, type CSSProperties } from "react";
import { PHONE_PANEL_QUERY, useMediaQuery } from "../../hooks/useMediaQuery";
import { usePhonePanelStore } from "../../stores/phonePanelStore";
import { horizonOffset, horizonReading, NIGHT_ALTITUDE_DEG } from "./nightHorizon";

interface Props {
  /** Changes with each landing, so the next landing at night explains itself again. Null off the surface. */
  landingKey: string | null;
  /** The star's altitude above the local horizon, in degrees. */
  altitudeDeg: number;
  /** "Sun", or the exoplanet's star. */
  starName: string;
  actionLabel: string;
  actionTitle: string;
  onAction: () => void;
}

/**
 * On a phone a landing opens with its panels folded, so a landing at night would be a black
 * screen with the way to daylight out of sight. This puts it in the clear view: a horizon
 * instrument with the star below the line and one button. "Stay in the night" (or opening any
 * panel) shrinks it to a chip under the top bar. After the action the star climbs the dial and
 * the instrument fades. Wider screens show the same action in their open panels.
 */
export function NightPrompt({ landingKey, altitudeDeg, starName, actionLabel, actionTitle, onAction }: Props) {
  const phone = useMediaQuery(PHONE_PANEL_QUERY);
  const panel = usePhonePanelStore((state) => state.open);
  const face = useId();
  const [state, setState] = useState({ landingKey, briefing: true, rising: false });
  // A new landing explains itself again; opening a panel means the briefing has been seen.
  if (state.landingKey !== landingKey) setState({ landingKey, briefing: true, rising: false });
  else if (state.briefing && panel !== null) setState({ ...state, briefing: false });
  const night = altitudeDeg < NIGHT_ALTITUDE_DEG;
  if (!phone || landingKey === null || (!night && !state.rising)) return null;
  const run = () => {
    setState({ ...state, briefing: true, rising: true });
    onAction();
  };
  const reading = horizonReading(starName, altitudeDeg);
  if (!state.briefing && !state.rising) {
    // The chip waits under the top bar, out of the way of everything but an open card or sheet.
    if (panel !== null && panel !== "surface-controls") return null;
    return (
      <button type="button" className="night-chip glass" title={actionTitle} aria-label={`${actionLabel}. Night here: ${reading}.`} onClick={run}>
        <Moon size={14} aria-hidden="true" />
        <span className="night-chip-reading">{altitudeDeg.toFixed(0)}°</span>
        <span className="night-chip-action"><Sunrise size={14} aria-hidden="true" />{actionLabel}</span>
      </button>
    );
  }
  if (panel !== null) return null;
  const risen = !night;
  return (
    <section
      className={`night-prompt glass${risen ? " is-risen" : ""}`}
      data-hud=""
      aria-label="Night at the landing site"
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget && risen) setState({ ...state, briefing: false, rising: false });
      }}
    >
      <svg className="night-horizon" viewBox="-30 -30 60 60" aria-hidden="true">
        <defs><clipPath id={face}><circle r="26" /></clipPath></defs>
        <g clipPath={`url(#${CSS.escape(face)})`}>
          <rect className="night-sky" x="-30" y="-30" width="60" height="30" />
          <rect className="night-ground" x="-30" y="0" width="60" height="30" />
          {[-60, -30, 30, 60].map((tick) => {
            const y = horizonOffset(tick, 26);
            return <line key={tick} className="night-tick" x1={-6} x2={6} y1={y} y2={y} />;
          })}
          <line className="night-line" x1="-30" x2="30" y1="0" y2="0" />
          <circle className="night-star" r="4.5" style={{ "--star-y": `${horizonOffset(altitudeDeg, 26)}px` } as CSSProperties} />
        </g>
        <circle className="night-rim" r="26" />
      </svg>
      <div className="night-text" role="status">
        <span className="eyebrow">{risen ? "Daylight" : "Local night"}</span>
        <strong>{reading}</strong>
      </div>
      {!risen && (
        <div className="night-actions">
          <button type="button" className="night-go" title={actionTitle} disabled={state.rising} onClick={run}>
            <Sunrise size={16} aria-hidden="true" />{state.rising ? "Going to daylight…" : actionLabel}
          </button>
          <button type="button" className="night-stay" onClick={() => setState({ ...state, briefing: false })}>
            Stay in the night
          </button>
        </div>
      )}
    </section>
  );
}
