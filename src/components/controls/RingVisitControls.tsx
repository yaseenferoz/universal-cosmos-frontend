import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronDown, ChevronsDown, ChevronsUp, ChevronUp, RotateCcw } from "lucide-react";
import { useState, type ReactNode } from "react";
import { RING_REGION_ORDER, RING_REGIONS, SATURN_RADIUS_KM } from "../../engine/rings/ringScience";
import { PHONE_PANEL_QUERY } from "../../hooks/useMediaQuery";
import { usePhonePanel } from "../../hooks/usePhonePanel";
import { useExplorationStore } from "../../stores/explorationStore";
import { useRingStore } from "../../stores/ringStore";

const PHASES = { outside: "SATURN'S RINGS", arriving: "FLYING INTO THE RINGS", inside: "INSIDE SATURN'S RINGS" };

function RingMovementButton({ label, forward = 0, right = 0, up = 0, children }: {
  label: string; forward?: number; right?: number; up?: number; children: ReactNode;
}) {
  const move = () => useRingStore.getState().setMovement(forward, right, up);
  const stop = () => useRingStore.getState().setMovement(0, 0, 0);
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onPointerDown={(event) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        move();
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onLostPointerCapture={stop}
      onBlur={stop}
      onKeyDown={(event) => {
        if (event.key === " " || event.key === "Enter") {
          event.preventDefault();
          move();
        }
      }}
      onKeyUp={stop}
    >
      {children}
    </button>
  );
}

const height = (m: number) => Math.abs(m) >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${m.toFixed(1)} m`;

/**
 * The Saturn ring visit: where you are, what the ring is like there, and the way back. Shown
 * only while a visit is under way; Saturn's exploration card offers the way in.
 */
export function RingVisitControls() {
  const [collapsed, setCollapsed] = useState(() => matchMedia(PHONE_PANEL_QUERY).matches);
  const selected = useExplorationStore((s) => s.selectedId);
  const mode = useExplorationStore((s) => s.viewMode);
  const t = useRingStore((s) => s.telemetry);
  const regionId = useRingStore((s) => s.region);
  const shown = selected === "saturn" && mode === "exploration" && t.phase !== "outside";
  usePhonePanel("rings", shown && !collapsed, () => setCollapsed(true));
  if (!shown) return null;
  const region = RING_REGIONS[t.region];
  const inside = t.phase === "inside";
  const sunlight = t.inSaturnShadow ? "In Saturn's shadow" : t.sunElevationDeg < 0
    ? `Lit from the far face (${(-t.sunElevationDeg).toFixed(1)}°)` : `${t.sunElevationDeg.toFixed(1)}° above the rings`;
  return <>
    <section className={`lunar-controls ring-controls glass is-active ${collapsed ? "is-collapsed" : "is-expanded"}`} aria-label="Saturn's rings">
      <span className="eyebrow">{PHASES[t.phase]}</span>
      <h2><button className="lunar-collapse" aria-label={collapsed ? "Open ring controls" : "Close ring controls"} aria-expanded={!collapsed} aria-controls="ring-visit-details" onClick={() => setCollapsed(!collapsed)}>
        <span>{region.name}</span>{collapsed ? <ChevronDown size={18} /> : <ChevronUp size={18} />}
      </button></h2>
      <p className="lunar-coverage">Measured ring properties · illustrative particles</p>
      <div className="ring-regions" role="radiogroup" aria-label="Ring region">
        {RING_REGION_ORDER.map((id) => <button key={id} type="button" role="radio" aria-checked={regionId === id}
          title={RING_REGIONS[id].summary} onClick={() => useRingStore.getState().setRegion(id)}>
          {RING_REGIONS[id].name.replace(" ring", "")}
        </button>)}
      </div>
      <button className="lunar-primary" onClick={() => useRingStore.getState().leave()}>
        <RotateCcw size={14} />Return to orbit
      </button>
      <div hidden={collapsed} id="ring-visit-details">
        <p>{region.summary}</p>
        {inside && <dl className="lunar-readouts">
          <div><dt>From Saturn's centre</dt><dd>{Math.round(t.radiusKm).toLocaleString()} km · {(t.radiusKm / SATURN_RADIUS_KM).toFixed(2)} R♄</dd></div>
          <div><dt>Above mid-plane</dt><dd>{height(t.heightM)}</dd></div>
          <div><dt>Optical depth τ</dt><dd>{t.opticalDepth.toFixed(2)}</dd></div>
          <div><dt>Orbital speed</dt><dd>{t.orbitalSpeedKmS.toFixed(1)} km/s</dd></div>
          <div><dt>Orbit period</dt><dd>{t.periodHours.toFixed(1)} h</dd></div>
          <div><dt>Sun</dt><dd>{sunlight}</dd></div>
          <div><dt>Particles drawn</dt><dd>{t.particles.toLocaleString()} (≥ {t.smallestDrawnCm < 10 ? t.smallestDrawnCm.toFixed(1) : Math.round(t.smallestDrawnCm)} cm)</dd></div>
          {t.wakeSpacingM !== null && <div><dt>Wake spacing</dt><dd>≈ {Math.round(t.wakeSpacingM)} m</dd></div>}
        </dl>}
        <details className="lunar-source-details"><summary>What is measured</summary>
          <p>Ring radii and optical depths are from Voyager and Cassini occultations; particle sizes follow the power laws fitted to radio and stellar occultations (French &amp; Nicholson 2000), from about a centimetre to ten or twenty metres. The rings are mostly water ice, a few to a few tens of metres thick. In the A ring, the particles gather into trailing clumps, self-gravity wakes, about the Toomre wavelength apart.</p>
          <p>No spacecraft has photographed individual ring particles. Each particle here, its shape and its place are generated (repeatably) from those statistics. Distant particles merge into a sheet with the matching optical depth. You orbit with the ring particles at the Keplerian speed for your distance; Saturn and the Sun are placed by the explorer's planetary position model.</p>
        </details>
      </div>
    </section>
    {inside && <div className="surface-movement ring-movement" role="group" aria-label="Movement in the rings">
      <span>Drag to look · WASD to drift · Q/E or wheel to sink and rise · Shift to hurry</span>
      <div className="movement-pad has-vertical">
        <RingMovementButton label="Move forward" forward={1}><ArrowUp size={18} /></RingMovementButton>
        <RingMovementButton label="Move left" right={-1}><ArrowLeft size={18} /></RingMovementButton>
        <RingMovementButton label="Move backward" forward={-1}><ArrowDown size={18} /></RingMovementButton>
        <RingMovementButton label="Move right" right={1}><ArrowRight size={18} /></RingMovementButton>
        <RingMovementButton label="Rise" up={1}><ChevronsUp size={18} /></RingMovementButton>
        <RingMovementButton label="Sink" up={-1}><ChevronsDown size={18} /></RingMovementButton>
      </div>
    </div>}
  </>;
}
