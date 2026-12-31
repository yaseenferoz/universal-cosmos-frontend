import { Globe2, LocateFixed, MapPin, Play, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  ECLIPSE_2027_CREDIT, ECLIPSE_2027_ELEMENTS, ECLIPSE_2027_PLACES, ECLIPSE_2027_PUBLISHED, ECLIPSE_2027_SOURCE_URL,
} from "../../data/eclipses/eclipse2027";
import { shadowContacts, utcAt } from "../../engine/eclipse/besselian";
import { ECLIPSE_DELTA_T_SECONDS } from "../../engine/eclipse/eclipseShadow";
import { obscurationNow, observerReport, phaseAt } from "../../engine/eclipse/observerReport";
import { arrivalTimeFor, setModelTime, useEclipseStore } from "../../stores/eclipseStore";
import { useSheetFolded } from "../../hooks/useSheetFolded";
import { useExplorationStore } from "../../stores/explorationStore";
import { useLunarStore } from "../../stores/lunarStore";
import { useRingStore } from "../../stores/ringStore";
import { simulationUtcMs } from "../../utils/simulationTime";
import { compassPoint, contactText, countdownText, durationText, phaseText, utcClock } from "./eclipseText";
import { EclipseSky } from "./EclipseSky";
import { SheetFoldButton } from "../layout/SheetFoldButton";

/** First and last contact of the penumbra and of the umbra with the Earth, UTC ms. */
const CONTACTS = (() => {
  const contacts = shadowContacts(ECLIPSE_2027_ELEMENTS);
  const utc = (pair: [number, number] | null): [number, number] | null =>
    pair ? [utcAt(ECLIPSE_2027_ELEMENTS, pair[0], ECLIPSE_DELTA_T_SECONDS), utcAt(ECLIPSE_2027_ELEMENTS, pair[1], ECLIPSE_DELTA_T_SECONDS)] : null;
  return { penumbra: utc(contacts.penumbra), umbra: utc(contacts.umbra) };
})();
const GREATEST = ECLIPSE_2027_PUBLISHED.greatestEclipse;
/** The listed places, grouped by what the elements give them (computed, not assumed). */
const PLACE_GROUPS = (() => {
  const total = ECLIPSE_2027_PLACES.filter((place) =>
    observerReport(ECLIPSE_2027_ELEMENTS, ECLIPSE_DELTA_T_SECONDS, place.latDeg, place.lonDeg).kind === "total");
  return { total, partial: ECLIPSE_2027_PLACES.filter((place) => !total.includes(place)) };
})();
/** A model day per second would cross the path in a blink: the shadow is watched at 0.01 day/s (about 14 min a second). */
const SHADOW_SPEED = 0.01;

/**
 * The 2 August 2027 total solar eclipse: where the Moon's shadow falls (drawn on the globe by the
 * engine), what one place sees and when, and that place's sky. It takes the object-information
 * panel's place on screen (and its phone sheet), so the overlap-free layout holds; the two are
 * never open together.
 */
export function EclipsePanel() {
  const open = useEclipseStore((s) => s.open);
  const observer = useEclipseStore((s) => s.observer);
  const picking = useEclipseStore((s) => s.picking);
  // Picking a place keeps the place controls on screen, folded or not.
  const folded = useSheetFolded() && !picking;
  const skyView = useEclipseStore((s) => s.skyView);
  const days = useExplorationStore((s) => s.simulationDays);
  const epoch = useExplorationStore((s) => s.simulationEpoch);
  const viewMode = useExplorationStore((s) => s.viewMode);
  const selectedId = useExplorationStore((s) => s.selectedId);
  const phase = useLunarStore((s) => s.telemetry.phase);
  const inRings = useRingStore((s) => s.telemetry.phase !== "outside");
  const [locating, setLocating] = useState<"idle" | "busy" | "error">("idle");
  // The real date, for "N days from today" (read once when the panel opens).
  const [today] = useState(() => Date.now());
  const report = useMemo(
    () => observerReport(ECLIPSE_2027_ELEMENTS, ECLIPSE_DELTA_T_SECONDS, observer.latDeg, observer.lonDeg),
    [observer.latDeg, observer.lonDeg],
  );
  // The eclipse is about the Earth: leaving it (another body, the overview, the stars) closes the panel.
  const away = viewMode !== "exploration" || selectedId !== "earth";
  useEffect(() => {
    if (open && away) useEclipseStore.getState().close();
  }, [open, away]);
  if (!open || away || !["orbit", "error"].includes(phase) || inRings) return null;

  const store = useEclipseStore.getState();
  const utcMs = simulationUtcMs(days, epoch);
  const circumstances = report.circumstances;
  const now = phaseAt(report, utcMs);
  const covered = obscurationNow(ECLIPSE_2027_ELEMENTS, ECLIPSE_DELTA_T_SECONDS, utcMs, observer.latDeg, observer.lonDeg);
  const status = phaseText(report, now, utcMs, covered);
  const range = CONTACTS.penumbra;
  const arrival = arrivalTimeFor(observer);
  const where = `${Math.abs(observer.latDeg).toFixed(2)}° ${observer.latDeg >= 0 ? "N" : "S"}, ${Math.abs(observer.lonDeg).toFixed(2)}° ${observer.lonDeg >= 0 ? "E" : "W"}`;

  const watchHere = () => {
    if (arrival !== null) setModelTime(arrival, true);
    store.lookAt(observer);
  };
  const watchShadow = () => {
    if (CONTACTS.umbra) setModelTime(CONTACTS.umbra[0] - 3 * 60_000, true, SHADOW_SPEED);
    store.lookAt({ latDeg: GREATEST.latDeg, lonDeg: GREATEST.lonDeg }, 1);
  };
  const locate = () => {
    if (!("geolocation" in navigator)) return setLocating("error");
    setLocating("busy");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating("idle");
        useEclipseStore.getState().choosePoint(position.coords.latitude, position.coords.longitude, "Your location");
      },
      () => setLocating("error"),
      { maximumAge: 600_000, timeout: 15_000 },
    );
  };

  return (
    <aside className={`object-information glass is-expanded eclipse-panel${picking ? " is-picking" : ""}${folded ? " is-folded" : ""}`} aria-label="Total solar eclipse of 2 August 2027">
      <div className="panel-eyebrow">
        <span><span className="status-dot" /> TOTAL SOLAR ECLIPSE</span>
        {!picking && <SheetFoldButton name="eclipse" />}
        <button className="icon-button small" aria-label="Close the eclipse panel" onClick={store.close}>
          <X size={15} />
        </button>
      </div>
      <div className="eclipse-heading">
        <span className="object-category">Saros 136 · the Moon's shadow on Earth</span>
        <h1>2 August 2027</h1>
      </div>

      <div className="eclipse-sky-frame">
        <EclipseSky latDeg={observer.latDeg} lonDeg={observer.lonDeg} view={skyView}
          label={`${skyView === "sun" ? "The Sun close up" : "The sky around the Sun"} from ${observer.name} at ${utcClock(utcMs, false)} UTC. ${status}`} />
        <div className="eclipse-sky-toggle" role="group" aria-label="Sky view">
          <button type="button" aria-pressed={skyView === "sun"} onClick={() => store.setSkyView("sun")}>Sun</button>
          <button type="button" aria-pressed={skyView === "sky"} onClick={() => store.setSkyView("sky")}>Sky</button>
        </div>
      </div>
      <p className="eclipse-status" aria-live="polite">
        <strong>{observer.name}</strong> · {utcClock(utcMs)} UTC<br />{status}
      </p>

      <div className="eclipse-observer">
        <label className="eclipse-place">
          <span>Watch from</span>
          <select value={observer.placeId ?? "picked"} onChange={(event) => store.choosePlace(event.target.value)}>
            {observer.placeId === null && <option value="picked">{observer.name} ({where})</option>}
            <optgroup label="In the path of totality">
              {PLACE_GROUPS.total.map((place) => <option key={place.id} value={place.id}>{place.name}, {place.country}</option>)}
            </optgroup>
            <optgroup label="Just outside it (partial)">
              {PLACE_GROUPS.partial.map((place) => <option key={place.id} value={place.id}>{place.name}, {place.country}</option>)}
            </optgroup>
          </select>
        </label>
        <div className="eclipse-observer-actions">
          <button type="button" aria-pressed={picking} onClick={() => store.setPicking(!picking)}
            title="Tap a point on the globe to see the eclipse from there">
            <MapPin size={14} aria-hidden="true" /><span>{picking ? "Tap the globe…" : "Pick on globe"}</span>
          </button>
          <button type="button" onClick={locate} disabled={locating === "busy"}
            title="Use this device's location (it stays in your browser)">
            <LocateFixed size={14} aria-hidden="true" /><span>{locating === "busy" ? "Locating…" : "My location"}</span>
          </button>
        </div>
        {locating === "error" && <p className="eclipse-note" role="status">Location is unavailable or was not allowed.</p>}
      </div>

      <dl className="eclipse-readouts">
        {report.kind === "total" && circumstances && (
          <>
            <div className="is-wide">
              <dt>Totality</dt>
              <dd>{contactText(report.totalStart, true)} – {contactText(report.totalEnd, true)} <small>UTC</small></dd>
            </div>
            <div>
              <dt>Lasts</dt>
              <dd>{durationText(circumstances.durationS)}</dd>
            </div>
          </>
        )}
        {(report.kind === "partial" || report.kind === "total") && circumstances && (
          <>
            {report.kind === "partial" && (
              <div className="is-wide">
                <dt>Partial only</dt>
                <dd>{(circumstances.obscuration * 100).toFixed(1)}% <small>of the Sun covered at most</small></dd>
              </div>
            )}
            <div>
              <dt>Maximum</dt>
              <dd>{contactText(report.maximum, true)}</dd>
            </div>
            <div>
              <dt>Partial phases</dt>
              <dd>{contactText(report.partialStart)} – {contactText(report.partialEnd)}</dd>
            </div>
            <div>
              <dt>Sun at maximum</dt>
              <dd>{Math.round(circumstances.sunAltitudeDeg)}° up, {compassPoint(circumstances.sunAzimuthDeg)}</dd>
            </div>
            <div>
              <dt>Real date</dt>
              <dd>{countdownText(today, circumstances.maximumMs)}</dd>
            </div>
          </>
        )}
        {(report.kind === "none" || report.kind === "set") && (
          <div className="is-wide">
            <dt>{where}</dt>
            <dd>{report.kind === "none" ? "No eclipse here: the shadow passes by." : "Only below the horizon here."}</dd>
          </div>
        )}
      </dl>

      <div className="eclipse-actions">
        <button type="button" className="is-primary" onClick={watchHere} disabled={arrival === null}>
          <Play size={14} aria-hidden="true" />
          <span>{report.kind === "total" ? `Watch totality from ${observer.name}` : `Watch from ${observer.name}`}</span>
        </button>
        <button type="button" onClick={watchShadow}>
          <Globe2 size={14} aria-hidden="true" /><span>Shadow crossing Earth</span>
        </button>
      </div>

      {range && (
        <label className="eclipse-scrub">
          <span>Model time <small>{utcClock(range[0], false)}–{utcClock(range[1], false)} UTC, 2 Aug 2027</small></span>
          <input
            type="range" min={range[0]} max={range[1]} step={10_000}
            value={Math.max(range[0], Math.min(range[1], utcMs))}
            aria-valuetext={`${utcClock(utcMs)} UTC`}
            onChange={(event) => setModelTime(Number(event.target.value), false)}
          />
        </label>
      )}

      <details className="eclipse-notes">
        <summary>About these predictions</summary>
        <p>
          The shadow, the path and every time here are computed in your browser from NASA's Besselian elements
          ({ECLIPSE_2027_CREDIT}). They match NASA's path table to within a kilometre and a second.
          Greatest eclipse: {utcClock(Date.parse(GREATEST.utc))} UTC near Luxor, {durationText(GREATEST.durationS)} of totality.
        </p>
        <p>
          Not modelled: the Moon's mountains and valleys (path edges ±1–3 km, durations ±1–3 s, as NASA notes) and
          refraction near the horizon. The app's clock uses TT − UTC = 69.184 s where NASA assumed 71.7 s: the path
          lies about 1 km further west and times about 2.5 s later.
        </p>
        <p>
          Illustrative: the sky's colour and brightness, the corona's shape and the diamond ring. The Sun, the Moon,
          the planets (the app's JPL-based ephemeris) and the bright stars (SIMBAD) are at their computed places.
        </p>
        <p className="eclipse-warning">
          Look at the partly eclipsed Sun only through a certified solar filter. Only in totality is it safe without one.
        </p>
        <a href={ECLIPSE_2027_SOURCE_URL} target="_blank" rel="noopener noreferrer">NASA eclipse page</a>
      </details>
    </aside>
  );
}
