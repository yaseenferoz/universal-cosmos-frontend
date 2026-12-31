import { ArrowUpRight, Crosshair, X } from "lucide-react";
import type { SkyPlace } from "../../data/sky/skyPlaces";
import type { SkySelection } from "../../engine/sky/NightSkyEngine";
import { moonPhaseName, type SkyBody, type SkyBodyId } from "../../engine/sky/skyBodies";
import type { ObjectNight } from "../../engine/sky/skyEvents";
import type { NightTimetable } from "./useNightTimetable";
import {
  bodyDistance, lightYears, nightRows, nightSummary, objectTimes, signed, viewingWindow, whereInSky, zoneName,
} from "./skyText";

const PLANETS: readonly SkyBodyId[] = ["mercury", "venus", "mars", "jupiter", "saturn", "uranus", "neptune"];

interface Props {
  place: SkyPlace;
  timeZone: string;
  utcMs: number;
  timetable: NightTimetable;
  now: { bodies: SkyBody[]; moonWaxing: boolean };
  selection: SkySelection | null;
  selectionNight: ObjectNight | null;
  onSelectBody: (id: SkyBodyId) => void;
  onCentre: () => void;
  onVisit: () => void;
  onClearSelection: () => void;
}

function SelectionCard({ selection, timing, timeZone, waxing, onCentre, onVisit, onClear }: {
  selection: SkySelection; timing: ObjectNight | null; timeZone: string; waxing: boolean;
  onCentre: () => void; onVisit: () => void; onClear: () => void;
}) {
  const kind = selection.kind === "star"
    ? `Star${selection.constellation ? ` in ${selection.constellation}` : ""}${selection.designation ? ` · ${selection.designation}` : ""}`
    : selection.id === "moon" ? `The Moon · ${moonPhaseName(selection.illuminated, waxing)}, ${Math.round(selection.illuminated * 100)}% lit`
      : selection.id === "sun" ? "The Sun · never look at it directly" : "Planet";
  return (
    <section className="sky-selection" aria-label={`${selection.name}, selected`}>
      <div className="sky-selection-head">
        <span className="eyebrow">{kind}</span>
        <h2>{selection.name}</h2>
      </div>
      <dl className="sky-facts">
        <div><dt>Now</dt><dd>{whereInSky(selection.altitudeDeg, selection.azimuthDeg)}</dd></div>
        <div><dt>Brightness</dt><dd>magnitude {signed(selection.magnitude, selection.kind === "star" ? 2 : 1)}</dd></div>
        <div><dt>Distance</dt><dd>{selection.kind === "star" ? lightYears(selection.distanceLy) : bodyDistance(selection.id, selection.distanceKm)}</dd></div>
        {timing && <div><dt>Tonight</dt><dd>{objectTimes(timing, timeZone)}</dd></div>}
        {timing && !(selection.kind === "body" && selection.id === "sun") && <div><dt>Viewing</dt><dd>{viewingWindow(timing, timeZone)}</dd></div>}
      </dl>
      <div className="sky-selection-actions">
        <button type="button" onClick={onCentre}><Crosshair size={14} aria-hidden="true" /> Centre</button>
        <button type="button" onClick={onVisit}><ArrowUpRight size={14} aria-hidden="true" /> Visit in 3D</button>
        <button type="button" className="sky-selection-clear" aria-label="Clear the selection" title="Clear the selection" onClick={onClear}><X size={14} aria-hidden="true" /></button>
      </div>
    </section>
  );
}

/** Tonight at a glance: the selected object, the night's timetable, the Moon and the planets. */
export function SkyTonightPanel({ place, timeZone, utcMs, timetable, now, selection, selectionNight, onSelectBody, onCentre, onVisit, onClearSelection }: Props) {
  const { night, bodies } = timetable;
  const moon = now.bodies.find((body) => body.id === "moon");
  const moonTiming = bodies.get("moon");
  const bodyTiming = selection?.kind === "body" ? bodies.get(selection.id) ?? null : selectionNight;
  return (
    <div className="sky-tonight">
      {selection && <SelectionCard selection={selection} timing={bodyTiming} timeZone={timeZone} waxing={now.moonWaxing}
        onCentre={onCentre} onVisit={onVisit} onClear={onClearSelection} />}
      <section aria-label="The night">
        <h2 className="eyebrow">The night · {place.name}</h2>
        <p className="sky-note">{nightSummary(night)}</p>
        <dl className="sky-night-rows">
          {nightRows(night, timeZone).map((row) => <div key={row.label}><dt>{row.label}</dt><dd>{row.time}</dd></div>)}
        </dl>
        <p className="sky-zone">Times: {timeZone === "UTC" ? "UTC" : `local clock, ${zoneName(utcMs, timeZone)}`}</p>
      </section>
      {moon && moonTiming && (
        <section aria-label="The Moon">
          <h2 className="eyebrow">The Moon</h2>
          <button type="button" className="sky-body-row" onClick={() => onSelectBody("moon")}>
            <span className="sky-moon-icon" style={{ ["--lit" as string]: `${Math.round(moon.illuminated * 100)}%` }} data-waxing={now.moonWaxing} aria-hidden="true" />
            <span>
              <strong>{moonPhaseName(moon.illuminated, now.moonWaxing)} · {Math.round(moon.illuminated * 100)}% lit</strong>
              <small>{objectTimes(moonTiming, timeZone)}</small>
            </span>
          </button>
        </section>
      )}
      <section aria-label="Planets tonight">
        <h2 className="eyebrow">Planets tonight</h2>
        <ul className="sky-planet-list">
          {PLANETS.map((id) => {
            const body = now.bodies.find((item) => item.id === id);
            const timing = bodies.get(id);
            if (!body || !timing) return null;
            const visible = timing.visibleFrom !== null;
            return (
              <li key={id}>
                <button type="button" className={`sky-body-row${visible ? "" : " is-faint"}`} aria-pressed={selection?.kind === "body" && selection.id === id}
                  onClick={() => onSelectBody(id)}>
                  <span className="sky-planet-dot" data-planet={id} aria-hidden="true" />
                  <span>
                    <strong>{body.name} <em>mag {signed(body.magnitude)}</em></strong>
                    <small>{viewingWindow(timing, timeZone)}</small>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <p className="sky-note">Best seen: at least 5° up while the Sun is 6° or more below the horizon. Uranus needs a dark sky; Neptune binoculars.</p>
      </section>
    </div>
  );
}
