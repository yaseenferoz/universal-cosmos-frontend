import { FastForward } from "lucide-react";
import { useLunarStore } from "../../stores/lunarStore";
import type { DescentTelemetry } from "../../types/lunar";
import { distanceText } from "./landingStatus";

function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(r)}` : `${pad(m)}:${pad(r)}`;
}

const distance = distanceText;

function speed(ms: number): string {
  const v = Math.abs(ms);
  const text = v >= 1000 ? `${(v / 1000).toFixed(2)} km/s` : v >= 100 ? `${v.toFixed(0)} m/s` : `${v.toFixed(1)} m/s`;
  return ms < -0.05 ? `−${text}` : text;
}

function compression(scale: number | null): string {
  if (scale === null) return "Coasting";
  if (scale < 1.05) return "Real time";
  return `×${scale >= 10 ? Math.round(scale).toLocaleString("en-US") : scale.toFixed(1)} real time`;
}

/**
 * Live readout of the physics descent: stage, mission clock, height, speed, felt load, Mach and
 * how much faster than real time it is shown. Telemetry arrives a few times a second.
 */
export function DescentReadout({ descent, altitudeM, atmospheric }: { descent: DescentTelemetry; altitudeM: number; atmospheric: boolean }) {
  const stage = descent.stageIndex >= 0 ? `Stage ${descent.stageIndex + 1} of ${descent.stageCount}` : descent.airless ? "Before ignition" : "Before entry";
  return (
    <div className="descent-hud" role="group" aria-label="Descent telemetry">
      <div className="descent-hud__head">
        <span className="descent-hud__stage" aria-live="polite">{descent.stage}</span>
        <span className="descent-hud__step">{stage}</span>
      </div>
      <ol className="descent-hud__track" aria-hidden="true">
        {Array.from({ length: descent.stageCount }, (_, i) => (
          <li key={i} className={i < descent.stageIndex ? "is-done" : i === descent.stageIndex ? "is-current" : undefined} />
        ))}
      </ol>
      <dl className="descent-hud__grid">
        <div><dt>T+</dt><dd>{clock(descent.missionTimeS)}</dd></div>
        <div><dt>{atmospheric ? "Alt (ref.)" : "Alt"}</dt><dd>{distance(altitudeM)}</dd></div>
        <div><dt>Speed</dt><dd>{speed(descent.speedMs)}</dd></div>
        <div><dt>Vertical</dt><dd>{speed(descent.verticalMs)}</dd></div>
        <div><dt>Load</dt><dd>{descent.feltG.toFixed(descent.feltG < 10 ? 1 : 0)} g<small> pk {descent.peakG.toFixed(descent.peakG < 10 ? 1 : 0)}</small></dd></div>
        <div><dt>Mach</dt><dd>{descent.mach === null ? "—" : descent.mach.toFixed(descent.mach < 10 ? 2 : 1)}</dd></div>
      </dl>
      <div className="descent-hud__foot">
        <p><span className="descent-hud__scale">{compression(descent.timeScale)}</span><span className="descent-hud__total"> · {clock(descent.durationS)} in all</span></p>
        <button type="button" className="descent-hud__skip" onClick={() => useLunarStore.getState().skipDescent()}>
          <FastForward size={12} aria-hidden="true" /> {atmospheric ? "Skip to clouds" : "Skip to surface"}
        </button>
      </div>
      <p className="descent-hud__source">
        {descent.title}, simulated {descent.airless
          ? "as a point-mass lander under explicit guidance"
          : "as a point-mass vehicle with mission-like drag, lift and guidance through a hydrostatic atmosphere"}. After {descent.reference}.
      </p>
    </div>
  );
}
