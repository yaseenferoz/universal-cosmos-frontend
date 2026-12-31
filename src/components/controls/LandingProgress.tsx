import { FastForward } from "lucide-react";
import { useState, type CSSProperties } from "react";
import { PHONE_PANEL_QUERY, useMediaQuery } from "../../hooks/useMediaQuery";
import { useLunarStore } from "../../stores/lunarStore";
import { usePhonePanelStore } from "../../stores/phonePanelStore";
import type { LunarTelemetry } from "../../types/lunar";
import { landingStatus } from "./landingStatus";
import { NIGHT_ALTITUDE_DEG } from "./nightHorizon";

interface Props {
  /** Already the landing body's telemetry. */
  telemetry: LunarTelemetry;
  /** The measured site whose files are loading before the descent starts, if any. */
  loadingPlace: string | null;
  atmospheric: boolean;
}

/**
 * On a phone a landing folds its card at once, so its progress would be out of sight, and in the
 * dark nothing on screen would show that anything is happening. This strip under the top bar
 * shows it: files loading, the environment being prepared, the descent's stage, height and
 * progress (with its skip), the climb back to orbit. On touchdown it says so and fades (at night
 * the night prompt says it instead). It steps aside while a card or sheet is open, which shows the
 * full readout. Wider screens show the readout in the card.
 */
export function LandingProgress({ telemetry, loadingPlace, atmospheric }: Props) {
  const phone = useMediaQuery(PHONE_PANEL_QUERY);
  const panel = usePhonePanelStore((state) => state.open);
  const [seen, setSeen] = useState({ phase: telemetry.phase, landed: false });
  if (seen.phase !== telemetry.phase) {
    const touchdown = telemetry.phase === "surface" && (seen.phase === "descending" || seen.phase === "approach");
    setSeen({ phase: telemetry.phase, landed: touchdown && telemetry.solarAltitudeDeg >= NIGHT_ALTITUDE_DEG });
  }
  if (!phone || (panel !== null && panel !== "surface-controls")) return null;
  if (seen.landed && telemetry.phase === "surface")
    return (
      <section className="landing-progress glass is-landed" data-hud="" aria-label="Landing progress"
        onAnimationEnd={(event) => { if (event.target === event.currentTarget) setSeen({ ...seen, landed: false }); }}>
        <div className="landing-progress-text" role="status">
          <span className="eyebrow">{atmospheric ? "Arrived" : "Landed"}</span>
          <strong>Drag to look · Controls to {atmospheric ? "fly" : "walk"} and change time</strong>
        </div>
      </section>
    );
  const status = landingStatus(telemetry, loadingPlace, atmospheric);
  if (!status) return null;
  return (
    <section className="landing-progress glass" data-hud="" aria-label="Landing progress">
      <div className="landing-progress-text">
        <span className="eyebrow">{status.label}</span>
        <strong role="status">{status.detail}</strong>
      </div>
      {status.readout && <span className="landing-progress-readout">{status.readout}</span>}
      {status.skippable && (
        <button type="button" className="landing-progress-skip" aria-label={atmospheric ? "Skip to the clouds" : "Skip to the surface"}
          title={atmospheric ? "Skip to clouds" : "Skip to surface"} onClick={() => useLunarStore.getState().skipDescent()}>
          <FastForward size={16} aria-hidden="true" />
        </button>
      )}
      <span className={`landing-progress-bar${status.fraction === null ? " is-sweeping" : ""}`} aria-hidden="true"
        style={status.fraction === null ? undefined : { "--fraction": status.fraction } as CSSProperties}><span /></span>
    </section>
  );
}
