import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Layers, MapPin, Telescope, X } from "lucide-react";
import { useExplorationStore } from "../../stores/explorationStore";
import { useSkyStore } from "../../stores/skyStore";
import { DEFAULT_SKY_PLACE } from "../../data/sky/skyPlaces";
import type { NightSkyEngine, SkyEngineState } from "../../engine/sky/NightSkyEngine";
import { sunAltitude, tonightMs } from "../../engine/sky/skyEvents";
import { twilightName } from "../../engine/sky/skyBrightness";
import type { SkyBodyId } from "../../engine/sky/skyBodies";
import { SkyTimeBar } from "../../components/sky/SkyTimeBar";
import { SkyLayersPanel } from "../../components/sky/SkyLayersPanel";
import { SkyPlacePicker } from "../../components/sky/SkyPlacePicker";
import { SkyTonightPanel } from "../../components/sky/SkyTonightPanel";
import { useNightTimetable, useSkyNow, useStarNight } from "../../components/sky/useNightTimetable";
import { calendarDay, clockTime, zoneName, zoneOf } from "../../components/sky/skyText";
import { COMPACT_SCREEN_QUERY, useMediaQuery } from "../../hooks/useMediaQuery";

type Sheet = "tonight" | "layers" | "place" | null;

/** Panels drawn over the sky; the engine keeps its labels out of them. */
const PANELS = ".sky-header, .sky-tools, .sky-sheet, .sky-timebar";

/** Start at the real time if it is already dark there, else at this evening's darkness. */
function startClock(target: NightSkyEngine, latDeg: number, lonDeg: number): void {
  const now = Date.now();
  if (sunAltitude(latDeg, lonDeg)(now) > -6) target.setTime(tonightMs(now, latDeg, lonDeg));
  else target.goLive();
}

const initialState = (): SkyEngineState => ({
  status: "loading", message: "Preparing the sky…", utcMs: Date.now(), live: true, rate: 1,
  view: { altitudeDeg: 30, azimuthDeg: 180, fovDeg: 80 }, sunAltitudeDeg: -90, zenithMag: 21, limitMag: 6, selection: null,
});

/**
 * The night sky from a place on Earth (engine/sky): the real stars, planets and Moon for the
 * chosen moment, with tonight's timetable. React holds the panels; the engine draws and owns the
 * clock and the view, and reports a summary four times a second.
 */
export function NightSkyExperience() {
  const root = useRef<HTMLElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const engine = useRef<NightSkyEngine | null>(null);
  const quality = useExplorationStore((state) => state.quality);
  const place = useSkyStore((state) => state.place) ?? DEFAULT_SKY_PLACE;
  const light = useSkyStore((state) => state.light);
  const layers = useSkyStore((state) => state.layers);
  const compact = useMediaQuery(COMPACT_SCREEN_QUERY);
  const [state, setState] = useState(initialState);
  const [sheet, setSheet] = useState<Sheet>(() => (matchMedia(COMPACT_SCREEN_QUERY).matches ? null : "tonight"));
  const [failed, setFailed] = useState<string | null>(null);
  const timeZone = zoneOf(place);

  // The engine is created once per quality preset; settings are pushed to it below.
  useEffect(() => {
    const container = viewport.current;
    if (!container) return;
    let cancelled = false;
    import("../../engine/sky/NightSkyEngine").then(({ NightSkyEngine: Engine }) => {
      if (cancelled) return;
      try {
        const created = new Engine(container, quality, (next) => { if (!cancelled) setState(next); });
        engine.current = created;
        const { place: current, light: currentLight, layers: currentLayers } = useSkyStore.getState();
        const where = current ?? DEFAULT_SKY_PLACE;
        created.setPlace(where.latDeg, where.lonDeg);
        created.setLight(currentLight);
        created.setLayers(currentLayers);
        startClock(created, where.latDeg, where.lonDeg);
        if (import.meta.env.DEV) Reflect.set(window, "__sky", created);
      } catch (error) {
        setFailed(error instanceof Error ? error.message : "The sky view could not start.");
      }
    }).catch((error: unknown) => {
      if (!cancelled) setFailed(error instanceof Error ? error.message : "The sky view could not load.");
    });
    return () => {
      cancelled = true;
      engine.current?.dispose();
      engine.current = null;
      if (import.meta.env.DEV) Reflect.deleteProperty(window, "__sky");
    };
  }, [quality]);

  useEffect(() => {
    const target = engine.current;
    if (!target) return;
    target.setPlace(place.latDeg, place.lonDeg);
    startClock(target, place.latDeg, place.lonDeg);
  }, [place.latDeg, place.lonDeg]);
  useEffect(() => { engine.current?.setLight(light); }, [light]);
  useEffect(() => { engine.current?.setLayers(layers); }, [layers]);

  // Panel boxes for label placement, measured when the panels or the viewport change size.
  const ready = state.status !== "loading";
  useEffect(() => {
    const section = root.current, container = viewport.current;
    if (!section || !container || !ready) return;
    const panels = [...section.querySelectorAll<HTMLElement>(PANELS)];
    const measure = () => {
      const base = container.getBoundingClientRect();
      engine.current?.setKeepClear(panels.map((panel) => panel.getBoundingClientRect()).filter((box) => box.width > 0 && box.height > 0)
        .map((box) => ({ x0: box.left - base.left, y0: box.top - base.top, x1: box.right - base.left, y1: box.bottom - base.top })));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    for (const panel of panels) observer.observe(panel);
    return () => observer.disconnect();
  }, [sheet, ready]);

  const close = useCallback(() => {
    useSkyStore.getState().close();
    useExplorationStore.getState().selectObject("earth");
  }, []);

  // A tapped object opens its card.
  const selectionKey = state.selection ? (state.selection.kind === "star" ? `star-${state.selection.index}` : state.selection.id) : null;
  useEffect(() => {
    if (selectionKey) setSheet("tonight");
  }, [selectionKey]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (sheet && compact) setSheet(null);
      else if (state.selection) engine.current?.clearSelection();
      else close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheet, compact, state.selection, close]);

  const timetable = useNightTimetable(place, state.utcMs);
  const now = useSkyNow(place, state.utcMs);
  const starDirection = state.selection?.kind === "star" ? state.selection.direction : null;
  const starNight = useStarNight(starDirection, place, timetable.night);

  const selectBody = (id: SkyBodyId) => {
    const body = now.bodies.find((item) => item.id === id);
    engine.current?.selectBody(id);
    if (body) engine.current?.lookAtDirection(body.direction, undefined, true);
  };
  const centre = () => {
    if (state.selection) engine.current?.lookAtDirection(state.selection.direction, Math.min(state.view.fovDeg, 40));
  };
  const visit = () => {
    const selection = state.selection;
    if (!selection) return;
    useSkyStore.getState().close();
    if (selection.kind === "body") {
      useExplorationStore.getState().selectObject(selection.id);
      return;
    }
    void import("../links/shareLinks").then(({ openLink }) => openLink({ kind: "star", key: `hyg-${selection.index}` }));
  };
  const toggleSheet = (next: Exclude<Sheet, null>) => setSheet((current) => (current === next ? null : next));

  const sunState = twilightName(state.sunAltitudeDeg);
  const loading = state.status === "loading" && !failed;
  const message = failed ?? (state.status === "error" ? state.message : null);

  return (
    <section ref={root} className={`sky-experience${sheet ? ` has-sheet is-${sheet}` : ""}`} aria-label={`The sky from ${place.name}`}>
      <div ref={viewport} className="sky-viewport" />
      <header className="sky-header glass">
        <button type="button" className="icon-button small" onClick={close} aria-label="Return to Earth" title="Return to Earth (Esc)"><ArrowLeft size={16} /></button>
        <div className="sky-heading">
          <span className="eyebrow">Sky tonight</span>
          <button type="button" className="sky-place-button" onClick={() => toggleSheet("place")} aria-expanded={sheet === "place"} aria-controls="sky-sheet">
            <MapPin size={13} aria-hidden="true" /><span>{place.name}</span>
          </button>
          <p className="sky-clock" aria-live="off">
            <time dateTime={new Date(state.utcMs).toISOString()}>{clockTime(state.utcMs, timeZone)}</time>
            <span className="sky-clock-detail"> {zoneName(state.utcMs, timeZone)} · {calendarDay(state.utcMs, timeZone)}</span>
            <span className="sky-clock-state"> · {sunState}</span>
          </p>
        </div>
      </header>
      <nav className="sky-tools glass" aria-label="Sky panels">
        <button type="button" aria-pressed={sheet === "tonight"} aria-controls="sky-sheet" onClick={() => toggleSheet("tonight")}>
          <Telescope size={15} aria-hidden="true" /><span>Tonight</span>
        </button>
        <button type="button" aria-pressed={sheet === "layers"} aria-controls="sky-sheet" onClick={() => toggleSheet("layers")}>
          <Layers size={15} aria-hidden="true" /><span>Layers</span>
        </button>
      </nav>
      {sheet && (
        <aside id="sky-sheet" className="sky-sheet glass" aria-labelledby="sky-sheet-title">
          <div className="sky-sheet-head">
            <h2 id="sky-sheet-title" className="eyebrow">{sheet === "tonight" ? "Tonight" : sheet === "layers" ? "Layers" : "Choose a place"}</h2>
            <button type="button" className="icon-button small sky-sheet-close" aria-label="Close the panel" onClick={() => setSheet(null)}><X size={15} /></button>
          </div>
          <div className="sky-sheet-body">
            {sheet === "tonight" && <SkyTonightPanel place={place} timeZone={timeZone} utcMs={state.utcMs} timetable={timetable} now={now}
              selection={state.selection} selectionNight={starNight} onSelectBody={selectBody} onCentre={centre} onVisit={visit}
              onClearSelection={() => engine.current?.clearSelection()} />}
            {sheet === "layers" && <SkyLayersPanel layers={layers} light={light} limitMag={state.limitMag} zenithMag={state.zenithMag}
              onToggle={(layer) => useSkyStore.getState().toggleLayer(layer)} onLight={(next) => useSkyStore.getState().setLight(next)} />}
            {sheet === "place" && <SkyPlacePicker current={place} onChoose={(next) => {
              useSkyStore.getState().setPlace(next);
              setSheet(compact ? null : "tonight");
            }} />}
          </div>
        </aside>
      )}
      <SkyTimeBar
        utcMs={state.utcMs} live={state.live} rate={state.rate} night={timetable.night} timeZone={timeZone}
        onNow={() => engine.current?.goLive()}
        onTonight={() => engine.current?.setTime(tonightMs(Date.now(), place.latDeg, place.lonDeg))}
        onTime={(utcMs) => engine.current?.setTime(utcMs)}
        onRate={(rate) => engine.current?.setRate(rate)}
        onZoom={(factor) => engine.current?.zoom(factor)}
      />
      {(loading || message) && (
        <p className={`sky-status glass${message ? " is-error" : ""}`} role="status">{message ?? state.message}</p>
      )}
    </section>
  );
}
