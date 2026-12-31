import {
  Crosshair,
  Move3D,
  Pause,
  Play,
  RotateCcw,
  TimerReset,
} from "lucide-react";
import {
  MINUTE_PER_SECOND,
  TIME_SPEEDS,
  useExplorationStore,
} from "../../stores/explorationStore";
import { useLunarStore } from "../../stores/lunarStore";
import { REAL_TIME_DAYS_PER_SECOND } from "../../utils/simulationTime";
import { formatSimulationClock, formatSimulationDate } from "../../utils/format";
import { TimeDial, type DialStop } from "../layout/TimeDial";

const speedText = (value: number) =>
  value === REAL_TIME_DAYS_PER_SECOND ? "Real time"
    : value === MINUTE_PER_SECOND ? "1 min / sec" : `${value} day${value === 1 ? "" : "s"} / sec`;

const SPEED_STOPS: readonly DialStop<number>[] = TIME_SPEEDS.map((value) => ({
  value,
  mark: value === REAL_TIME_DAYS_PER_SECOND ? "Real" : value === MINUTE_PER_SECOND ? "1m" : String(value),
  label: value === REAL_TIME_DAYS_PER_SECOND ? "Real time"
    : value === MINUTE_PER_SECOND ? "1 minute per second" : `${value} day${value === 1 ? "" : "s"} per second`,
}));

/**
 * The time console along the bottom edge: the speed dial (the mode dial's mirror image), play
 * and pause at its hub, the clock reset on the left wing and the camera on the right.
 */
export function BottomControls() {
  const playing = useExplorationStore((s) => s.playing);
  const speed = useExplorationStore((s) => s.speed);
  const days = useExplorationStore((s) => s.simulationDays);
  const epoch = useExplorationStore((s) => s.simulationEpoch);
  const cameraMode = useExplorationStore((s) => s.cameraMode);
  const viewMode = useExplorationStore((s) => s.viewMode);
  const phase = useLunarStore((s) => s.telemetry.phase);
  const atmospheric = useLunarStore((s) => s.telemetry.atmospheric);
  const lunarActive = !["orbit", "error"].includes(phase);
  const { togglePlayback, setSpeed, setCameraMode, resetView, resetTime } =
    useExplorationStore.getState();
  return (
    <div
      className="time-console"
      data-hud=""
      role="group"
      aria-label="Simulation and camera controls"
    >
      <div className="console-wing is-left">
        <button
          type="button"
          className="console-button console-now"
          onClick={resetTime}
          aria-label="Set model time to current UTC"
          title="Return model clock to current UTC"
        >
          <TimerReset size={16} aria-hidden="true" />
          <span>Now</span>
        </button>
      </div>
      <TimeDial className="console-dial" stops={SPEED_STOPS} value={speed} onChange={setSpeed} label="Simulation speed" />
      <span className="console-caption" aria-hidden="true">Time flow</span>
      <time
        className="console-clock"
        dateTime={new Date(Date.parse(epoch) + days * 86_400_000).toISOString()}
        aria-label={`Model time ${formatSimulationDate(days, epoch)} ${formatSimulationClock(days, epoch)} UTC`}
      >{formatSimulationClock(days, epoch)} UTC</time>
      <button
        type="button"
        className="console-play"
        aria-label={playing ? "Pause simulation" : "Play simulation"}
        onClick={togglePlayback}
      >
        {playing ? (
          <Pause size={15} fill="currentColor" aria-hidden="true" />
        ) : (
          <Play size={15} fill="currentColor" aria-hidden="true" />
        )}
      </button>
      <span className="console-rate" aria-hidden="true">{playing ? speedText(speed) : "Paused"}</span>
      <div className="console-wing is-right">
        {lunarActive ? (
          <span className="console-button console-camera" aria-label={atmospheric ? "Atmospheric camera" : "Surface camera"}>
            <Move3D size={16} aria-hidden="true" />
            <span>{atmospheric ? "Atmosphere" : "Surface"}</span>
          </span>
        ) : (
          <button
            type="button"
            className="console-button console-camera"
            aria-label={`Camera mode: ${cameraMode}. Switch to ${cameraMode === "orbit" ? "free flight" : "orbit"}`}
            onClick={() =>
              setCameraMode(cameraMode === "orbit" ? "free" : "orbit")
            }
          >
            {cameraMode === "orbit" ? (
              <Crosshair size={16} aria-hidden="true" />
            ) : (
              <Move3D size={16} aria-hidden="true" />
            )}
            <span>{cameraMode === "orbit" ? "Orbit" : "Free flight"}</span>
          </button>
        )}
        <button
          type="button"
          className="console-button console-reset"
          onClick={
            lunarActive
              ? () => useLunarStore.getState().returnToOrbit()
              : resetView
          }
          aria-label={
            lunarActive
              ? "Return to orbit"
              : viewMode === "overview"
                ? "Reset Solar System overview"
                : "Reset orbital view"
          }
        >
          <RotateCcw size={16} aria-hidden="true" />
          <span>{lunarActive ? "Return" : "Reset"}</span>
        </button>
      </div>
    </div>
  );
}
