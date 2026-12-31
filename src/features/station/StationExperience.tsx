import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowDown, ArrowUp, ArrowRight, ChevronUp, ChevronDown, DoorOpen, Pause, Play, Radio, RotateCcw, Satellite, SkipBack, SkipForward, SlidersHorizontal, X } from "lucide-react";
import { COMPACT_SCREEN_QUERY, useMediaQuery } from "../../hooks/useMediaQuery";
import { useExplorationStore } from "../../stores/explorationStore";
import { useStationStore } from "../../stores/stationStore";
import { stationModules, type StationModuleId } from "../../engine/station/StationLayout";
import { stationRegions } from "../../data/stationRegions";
import type { StationEngine, StationMotion, StationState } from "../../engine/station/StationEngine";
import { INITIAL_STATION_ORBIT, STATION_ORBIT_SPEEDS } from "../../engine/station/stationSpeeds";
import { celestialService } from "../../services/api";
import type { SpacecraftElements } from "../../types/celestial";
import { coordinate, elementAge, elementsNeedWarning, utcMinute, utcTime } from "./orbitText";

const initial: StationState = { mode: "exterior", status: "loading", message: "Preparing station visit…", moduleId: "node_1", orbit: INITIAL_STATION_ORBIT };
export function StationExperience() {
  const viewport = useRef<HTMLDivElement>(null);
  const engine = useRef<StationEngine | null>(null);
  const quality = useExplorationStore((state) => state.quality);
  const [state, setState] = useState(initial);
  const [retry, setRetry] = useState(0);
  /** Public ISS elements for live tracking (null when this data source has none). */
  const elements = useRef<SpacecraftElements | null>(null);
  /** checking → live elements found, none in this data source (offline mode), or the request failed. */
  const [tracking, setTracking] = useState<"checking" | "found" | "none" | "failed">("checking");
  // On phones the controls start closed so the station fills the screen; they open as a sheet.
  const compact = useMediaQuery(COMPACT_SCREEN_QUERY);
  const [controlsOpen, setControlsOpen] = useState(() => !matchMedia(COMPACT_SCREEN_QUERY).matches);
  /** After picking a view on a phone, close the sheet so the result is visible. */
  const chosen = () => { if (compact) setControlsOpen(false); };
  const exit = () => {
    useExplorationStore.getState().selectObject("earth");
    useStationStore.getState().leave();
  };
  useEffect(() => {
    const container = viewport.current;
    if (!container) return;
    let cancelled = false;
    import("../../engine/station/StationEngine").then(({ StationEngine }) => {
      if (cancelled) return;
      engine.current = new StationEngine(container, quality, (next) => { if (!cancelled) setState(next); });
      if (import.meta.env.DEV) Reflect.set(window, "__station", engine.current);
      if (elements.current) engine.current.setLiveElements(elements.current);
    }).catch((error: unknown) => {
      if (!cancelled) setState({ ...initial, status: "error", message: error instanceof Error ? error.message : "3D viewer unavailable." });
    });
    return () => {
      cancelled = true; engine.current?.dispose(); engine.current = null;
      if (import.meta.env.DEV) Reflect.deleteProperty(window, "__station");
    };
  }, [quality, retry]);
  // Fetch the ISS's current public orbital elements once; the engine switches to the live orbit.
  useEffect(() => {
    const controller = new AbortController();
    celestialService.getSpacecraftElements("iss", { signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return;
        elements.current = result;
        if (result) engine.current?.setLiveElements(result);
        setTracking(result ? "found" : "none");
      })
      .catch(() => { if (!controller.signal.aborted) setTracking("failed"); });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (state.mode === "interior") engine.current?.showExterior();
        else { useExplorationStore.getState().selectObject("earth"); useStationStore.getState().leave(); }
      }
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [state.mode]);
  const module = stationModules.find(({ id }) => id === state.moduleId) ?? stationModules[0];
  const orbit = state.orbit;
  const live = orbit.source === "live" && orbit.elements !== null ? orbit.elements : null;
  // Element age is measured at the moment shown: prediction error grows with distance from the epoch.
  const now = orbit.utcMs ?? 0;
  const lighting = orbit.sunAltitudeDeg > 3 ? "daylight" : orbit.sunAltitudeDeg < -3 ? "night" : "twilight";
  const motionButton = (motion: StationMotion, label: string, icon: React.ReactNode) => <button
    key={motion} aria-label={label} title={label}
    onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); engine.current?.setMotion(motion, true); }}
    onPointerUp={() => engine.current?.setMotion(motion, false)}
    onPointerCancel={() => engine.current?.setMotion(motion, false)}
    onLostPointerCapture={() => engine.current?.setMotion(motion, false)}
    onKeyDown={(event) => { if (event.key === " " || event.key === "Enter") { event.preventDefault(); engine.current?.setMotion(motion, true); } }}
    onKeyUp={() => engine.current?.setMotion(motion, false)}
    onBlur={() => engine.current?.setMotion(motion, false)}
  >{icon}</button>;
  return <main className={`station-experience${controlsOpen ? " has-open-controls" : ""}`} aria-label="International Space Station visit">
    <div ref={viewport} className="station-viewport" />
    <header className="station-header glass">
      <div><span className="eyebrow">UNIVERSAL COSMOS / ORBITAL LABORATORY</span><h1>International Space Station{orbit.live && <span className="station-live-pill" title="Shown where the ISS is right now">LIVE</span>}</h1></div>
      <button aria-expanded={controlsOpen} aria-controls="station-controls" aria-label={controlsOpen ? "Hide controls" : "Show controls"} onClick={() => setControlsOpen((open) => !open)}>
        {controlsOpen ? <X size={16} aria-hidden="true" /> : <SlidersHorizontal size={16} aria-hidden="true" />}
        <span className="station-button-text">{controlsOpen ? "Hide controls" : "Show controls"}</span>
      </button>
      <button onClick={exit} aria-label="Return to Earth"><ArrowLeft size={16} aria-hidden="true" /> <span className="station-button-text">Return to Earth</span></button>
    </header>
    {controlsOpen && <section id="station-controls" className="station-panel glass" aria-label="Station exploration controls">
      <div className="station-tabs" role="group" aria-label="Visit mode">
        <button aria-pressed={state.mode === "exterior"} onClick={() => { engine.current?.showExterior(); chosen(); }}><Satellite size={15} /> Exterior</button>
        <button aria-pressed={state.mode === "interior"} disabled={state.status === "loading"} onClick={() => { void engine.current?.showInterior(); chosen(); }}><DoorOpen size={15} /> Enter station</button>
      </div>
      {state.mode === "exterior" ? <>
        <h2>{Math.round(orbit.altitudeKm)} km above Earth</h2>
        <p>Explore NASA’s station model from every angle. Scroll or pinch to approach.</p>
        <div className="station-presets">
          <button onClick={() => { engine.current?.exteriorView("front"); chosen(); }}>Front</button>
          <button onClick={() => { engine.current?.exteriorView("arrays"); chosen(); }}>Solar arrays</button>
          <button onClick={() => { engine.current?.exteriorView("earth"); chosen(); }}>Earth backdrop</button>
          <button onClick={() => { engine.current?.exteriorView("sun"); chosen(); }}>Sunward view</button>
          <button onClick={() => { engine.current?.resetExterior(); chosen(); }} aria-label="Reset exterior view"><RotateCcw size={14} /></button>
        </div>
      </> : <>
        <label htmlFor="station-module">EXPLORE A MODULE</label>
        <select id="station-module" value={state.moduleId} disabled={state.status !== "ready"} onChange={(event) => { engine.current?.visitModule(event.target.value as StationModuleId); chosen(); }}>
          {stationModules.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.role}</option>)}
        </select>
        <h2>{module.name}</h2><p>{module.role}. Drag to look; float through the connected hatches.</p>
        <button disabled={state.status !== "ready"} onClick={() => { engine.current?.visitModule("cupola"); chosen(); }}>Go to Cupola · Earth view</button>
      </>}
      <div className="station-orbit-controls">
        <h2>Earth observation</h2>
        {live ? <>
          <p>The real ISS: NORAD 25544 orbital elements from {live.provider} (epoch {utcMinute(live.epochMs)}, {elementAge(live.epochMs, now)}), propagated with SGP4. Earth below, sunlight and night follow the true time.</p>
          {elementsNeedWarning(live.epochMs, now, live.stale) && <p className="station-orbit-warning">These elements could not be refreshed recently, so the position may be off by tens of kilometres.</p>}
        </> : <p>Simulated 400 km orbit · 51.6° inclination. The station holds a nadir-facing attitude while Earth turns below.{tracking === "checking" ? " Checking the live position…" : tracking === "failed" ? " The live position is unavailable right now." : tracking === "found" ? " The published elements are too old to show the live position." : ""}</p>}
        {live && <div className="station-live-row" aria-live="off">
          {orbit.live
            ? <span className="station-live-badge"><Radio size={13} aria-hidden="true" /> LIVE</span>
            : <button onClick={() => engine.current?.followLive()}><Radio size={14} aria-hidden="true" /> Back to live</button>}
          <time dateTime={orbit.utcMs === null ? undefined : new Date(orbit.utcMs).toISOString()}>{orbit.utcMs === null ? "" : orbit.live ? utcTime(orbit.utcMs) : `Showing ${utcTime(orbit.utcMs)}`}</time>
        </div>}
        <div className="station-orbit-actions">
          <button onClick={() => engine.current?.setOrbitPlaying(!orbit.playing)} aria-label={orbit.playing ? "Pause orbit" : "Play orbit"}>
            {orbit.playing ? <Pause size={15} /> : <Play size={15} />}{orbit.playing ? "Pause" : "Play"}
          </button>
          <label htmlFor="station-orbit-speed">Speed</label>
          <select id="station-orbit-speed" value={orbit.speed} onChange={(event) => engine.current?.setOrbitSpeed(Number(event.target.value))}>
            {STATION_ORBIT_SPEEDS.map((speed) => <option key={speed} value={speed}>{speed === 1 ? "1× real time" : `${speed}×`}</option>)}
          </select>
        </div>
        <label htmlFor="station-orbit-progress">Position in current orbit</label>
        <input id="station-orbit-progress" type="range" min={0} max={1000} step={1} value={Math.round(orbit.progress * 1000)} onChange={(event) => engine.current?.setOrbitProgress(Number(event.target.value) / 1000)} />
        <div className="station-orbit-actions station-orbit-skip">
          <button onClick={() => engine.current?.skipOrbit(-1)} aria-label="Previous orbit"><SkipBack size={15} /> Previous orbit</button>
          <button onClick={() => engine.current?.skipOrbit(1)} aria-label="Next orbit">Next orbit <SkipForward size={15} /></button>
        </div>
        <label htmlFor="station-region">Jump to next daylight pass near</label>
        <select id="station-region" defaultValue="" onChange={(event) => { engine.current?.jumpToRegion(event.target.value); event.currentTarget.value = ""; chosen(); }}>
          <option value="" disabled>Choose a region</option>
          {stationRegions.map((region) => <option key={region.id} value={region.id}>{region.name}</option>)}
        </select>
        <p className="station-orbit-readout" aria-live="off">Above {coordinate(orbit.latitudeDeg, "N", "S")}, {coordinate(orbit.longitudeDeg, "E", "W")} · {Math.round(orbit.altitudeKm)} km · {lighting}</p>
        <p className="station-orbit-note">{live
          ? "Earth imagery is historical and cloud-free; the station's position, the Sun and the day–night line are for the time shown."
          : "Imagery is historical and cloud-free; this route is illustrative, not the ISS's live position."}</p>
      </div>
      <details className="station-sources"><summary>Model & scientific context</summary>
        {live
          ? <p>The main simulation pauses during this visit. The orbit is propagated with SGP4 from the U.S. Space Force's public mean elements for the ISS, distributed by <a href="https://celestrak.org/NORAD/documentation/gp-data-formats.php" target="_blank" rel="noreferrer">CelesTrak</a>; positions agree with independent trackers to about a kilometre near the element epoch. Earth turns by sidereal time and the Sun is placed for the date (±0.01°). The station's attitude is simplified to face Earth.</p>
          : <p>The main simulation pauses during this visit. This is a circular 400 km, 51.6° orbital reconstruction with Earth rotation and changing Sun direction. Its initial ascending node, station attitude and Sun phase are illustrative; no dated orbital epoch is used.</p>}
        <p><a href="https://science.nasa.gov/resource/international-space-station-3d-model/" target="_blank" rel="noreferrer">Exterior: NASA / VTAD</a>, scaled to a 109 m span. Historical hardware configuration; the solar arrays turn to face the Sun as on the real station (ideal tracking).</p>
        <p><a href="https://github.com/nasa/astrobee_media" target="_blank" rel="noreferrer">Interior: NASA Astrobee / IGOAL</a>. Seven connected modules with source geometry and textures. Russian modules and current equipment changes are not included. Navigation uses NASA simulator keep-in volumes.</p>
        <p>Microgravity is orbital free fall. Movement here is a controlled camera, not an astronaut dynamics simulation. Earth uses NASA's historical cloud-free Blue Marble mosaic, up to its native 8K resolution on supported desktop hardware. High/Auto desktop adds a feathered 500 m Blue Marble Next Generation crop while passing central Africa (July 2004); the rest remains the older global composite.</p>
      </details>
    </section>}
    {state.status !== "ready" && <div className="station-status glass" role={state.status === "error" ? "alert" : "status"}>
      <p>{state.message}</p>
      {state.status === "error" && <button onClick={() => { setState(initial); setRetry((value) => value + 1); }}>Reload station</button>}
    </div>}
    {state.mode === "interior" && state.status === "ready" && <nav className="station-movement glass" aria-label="Float inside the ISS">
      {motionButton("left", "Float left", <ArrowLeft size={18} />)}
      {motionButton("forward", "Float forward", <ArrowUp size={18} />)}
      {motionButton("back", "Float backward", <ArrowDown size={18} />)}
      {motionButton("right", "Float right", <ArrowRight size={18} />)}
      {motionButton("up", "Float up", <ChevronUp size={18} />)}
      {motionButton("down", "Float down", <ChevronDown size={18} />)}
      <span>WASD / arrows · Q down · E up</span>
    </nav>}
    <footer className="station-caption">{state.mode === "interior" ? "NASA INTERIOR MODELS · SEVEN CONNECTED MODULES" : "NASA EXTERIOR MODEL · 360° FLY-AROUND"}<span>{live ? "LIVE ORBIT · CELESTRAK ELEMENTS · SGP4" : "ILLUSTRATIVE ORBIT & LIGHTING"}</span></footer>
  </main>;
}
