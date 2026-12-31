import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  MapPin,
  RotateCcw,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { PHONE_PANEL_QUERY } from "../../hooks/useMediaQuery";
import { usePhonePanel } from "../../hooks/usePhonePanel";
import { LandingProgress } from "./LandingProgress";
import { useExplorationStore } from "../../stores/explorationStore";
import { useLunarStore } from "../../stores/lunarStore";
import { moonSiteManifest } from "../../services/terrain/moonSite";
import { loadMeasuredSite, measuredSitesFor } from "../../services/terrain/measuredSites";
import { useMeasuredSite } from "../../features/exploration/useMeasuredSite";
import type { LunarTelemetry } from "../../types/lunar";
import { LanderNote, SurfaceNightNote, SurfacePhotoCredit, SurfacePhotoSource, SurfacePhotoToggle } from "./MeasuredSitePanel";
import { DescentReadout } from "./DescentReadout";

/** The Moon's built-in site, listed first beside the prepared ones in measuredSites.ts. */
const TAURUS_LITTROW = {
  place: "Taurus–Littrow",
  label: "Taurus–Littrow · Apollo 17 landing site",
  summary: "Apollo 17, 1972. LROC 5 m terrain and the crew's panorama beside Challenger.",
};

function phaseLabel(phase: LunarTelemetry["phase"], place: string): string {
  return {
    orbit: "LUNAR SURFACE EXPLORER",
    loading: "LOADING MEASURED TERRAIN",
    approach: `APPROACHING ${place.toUpperCase()}`,
    descending: "DESCENDING TO THE MOON",
    surface: "ON THE LUNAR SURFACE",
    ascending: "RETURNING TO ORBIT",
    error: "TERRAIN UNAVAILABLE",
  }[phase];
}

export function MovementButton({
  label,
  forward = 0,
  right = 0,
  children,
}: {
  label: string;
  forward?: number;
  right?: number;
  children: ReactNode;
}) {
  const stop = () => useLunarStore.getState().setMovement(0, 0);
  return (
    <button
      type="button"
      aria-label={label}
      onPointerDown={(event) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        useLunarStore.getState().setMovement(forward, right);
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onLostPointerCapture={stop}
      onBlur={stop}
      onKeyDown={(event) => {
        if (event.key === " " || event.key === "Enter") {
          event.preventDefault();
          useLunarStore.getState().setMovement(forward, right);
        }
      }}
      onKeyUp={stop}
    >
      {children}
    </button>
  );
}

export function LunarSurfaceControls() {
  const [collapsed, setCollapsed] = useState(() => matchMedia(PHONE_PANEL_QUERY).matches);
  const selected = useExplorationStore((state) => state.selectedId);
  const viewMode = useExplorationStore((state) => state.viewMode);
  const ready = useExplorationStore((state) => state.status === "ready");
  const telemetry = useLunarStore((state) => state.telemetry);
  const eyeHeight = useLunarStore((state) => state.eyeHeightM);
  const [opening, setOpening] = useState<string | null>(null);
  const [siteError, setSiteError] = useState<string | null>(null);
  const sites = measuredSitesFor("moon");
  const siteId = telemetry.bodyId === "moon" ? telemetry.siteId : undefined;
  const prepared = siteId && siteId !== moonSiteManifest.id ? siteId : undefined;
  const preparedManifest = useMeasuredSite(prepared);
  const shown = selected === "moon" && viewMode === "exploration" && ready;
  usePhonePanel("lunar", shown && !collapsed, () => setCollapsed(true));
  if (!shown) return null;
  const active = !["orbit", "error"].includes(telemetry.phase);
  const manifest = prepared ? preparedManifest : moonSiteManifest;
  const place = prepared ? sites.find((entry) => entry.id === prepared)?.place ?? "Measured site" : TAURUS_LITTROW.place;
  const posting = manifest?.landingRegion.desiredResolutionM ?? 5;
  const land = (id: string | null) => {
    setSiteError(null);
    // On a phone a landing starts with the card folded to its title, so the view is clear.
    if (matchMedia(PHONE_PANEL_QUERY).matches) setCollapsed(true);
    if (!id) {
      useLunarStore.getState().beginDescent(null);
      return;
    }
    setOpening(id);
    loadMeasuredSite(id)
      .then(() => useLunarStore.getState().beginDescent(id))
      .catch(() => setSiteError("The measured site could not be loaded. Check the connection and retry."))
      .finally(() => setOpening(null));
  };
  return (
    <>
      <section
        className={`lunar-controls glass ${active ? "is-active" : ""} ${collapsed ? "is-collapsed" : "is-expanded"}`}
        aria-label="Lunar surface exploration"
      >
        <span className="eyebrow">{phaseLabel(telemetry.phase, place)}</span>
        <h2>
          <button
            type="button"
            className="lunar-collapse"
            aria-label={
              collapsed ? "Expand lunar controls" : "Collapse lunar controls"
            }
            aria-expanded={!collapsed}
            aria-controls="lunar-control-details"
            onClick={() => setCollapsed((value) => !value)}
          >
            <MapPin size={16} />
            <span>{active ? place : "Lunar landing sites"}</span>
            {collapsed ? <ChevronDown size={18} /> : <ChevronUp size={18} />}
          </button>
        </h2>
        <p className="lunar-coverage">Measured terrain · illustrative rocks and fine detail</p>
        {(telemetry.error || siteError) && <p className="lunar-error" role="alert">{telemetry.error ?? siteError}</p>}
        <SurfacePhotoCredit telemetry={telemetry} manifest={manifest} />
        <SurfaceNightNote telemetry={telemetry} />
        {active ? (
          <button
            className="lunar-primary"
            disabled={telemetry.phase === "ascending"}
            onClick={() => useLunarStore.getState().returnToOrbit()}
          >
            <RotateCcw size={14} />
            {telemetry.phase === "loading" ? "Cancel loading" : "Return to orbit"}
          </button>
        ) : (
          [{ id: null, ...TAURUS_LITTROW }, ...sites].map((entry) => (
            <button
              key={entry.id ?? "taurus-littrow"}
              className="lunar-primary lunar-site"
              disabled={opening !== null}
              onClick={() => land(entry.id)}
            >
              <ArrowDown size={14} />
              <span>
                {opening !== null && opening === entry.id ? "Loading site…" : `Land at ${entry.place}`}
                <small>{entry.summary}</small>
              </span>
            </button>
          ))
        )}
        {telemetry.descent && <DescentReadout descent={telemetry.descent} altitudeM={telemetry.altitudeM} atmospheric={false} />}
        <div id="lunar-control-details" hidden={collapsed}>
          {!active ? (
            <p>
              No spacecraft is drawn as a model: Eagle and Chang&apos;e 4 show in the orbital images
              on the ground, beside where you arrive.
            </p>
          ) : (
            <>
              {telemetry.phase === "loading" ? (
                <p role="status">
                  Loading regional elevation and orbital coverage…
                </p>
              ) : (
                <>
                  <dl className="lunar-readouts">
                    <div>
                      <dt>Latitude / longitude</dt>
                      <dd>
                        {telemetry.latDeg.toFixed(4)}° /{" "}
                        {telemetry.lonDeg.toFixed(4)}° E
                      </dd>
                    </div>
                    <div>
                      <dt>Height above terrain</dt>
                      <dd>
                        {telemetry.altitudeM >= 1000
                          ? `${(telemetry.altitudeM / 1000).toFixed(2)} km`
                          : `${telemetry.altitudeM.toFixed(1)} m`}
                      </dd>
                    </div>
                    <div>
                      <dt>Datum elevation</dt>
                      <dd>{telemetry.elevationM.toFixed(1)} m</dd>
                    </div>
                    <div>
                      <dt>Sun altitude</dt>
                      <dd>{telemetry.solarAltitudeDeg.toFixed(1)}°</dd>
                    </div>
                  </dl>
                  {telemetry.phase === "surface" && (
                    <label className="lunar-eye-height">
                      Observer eye height
                      <select
                        aria-label="Observer eye height"
                        value={eyeHeight}
                        onChange={(event) =>
                          useLunarStore
                            .getState()
                            .setEyeHeight(Number(event.target.value))
                        }
                      >
                        <option value={1.2}>1.2 m</option>
                        <option value={1.7}>1.7 m</option>
                        <option value={2}>2 m</option>
                        <option value={2.5}>2.5 m</option>
                      </select>
                    </label>
                  )}
                  <p className="lunar-stream-status">
                    {telemetry.visibleTiles} terrain patches ·{" "}
                    {telemetry.pendingTiles} loading ·{" "}
                    {(telemetry.residentBytes / 1048576).toFixed(1)} MB data
                    cache
                  </p>
                  <p className="lunar-stream-status">
                    Elevation source spacing:{" "}
                    {telemetry.resolutionM >= 1000
                      ? `${(telemetry.resolutionM / 1000).toFixed(1)} km`
                      : `${telemetry.resolutionM.toFixed(0)} m`}
                    . Measured elevations; illustrative close-up grain and stones.
                  </p>
                  <SurfacePhotoToggle telemetry={telemetry} manifest={manifest} />
                  {telemetry.coverageNotice && (
                    <p className="lunar-coverage" role="status">
                      {telemetry.coverageNotice}
                    </p>
                  )}
                </>
              )}
            </>
          )}
          <details className="lunar-source-details">
            <summary>Terrain source & limits</summary>
            <p>
              NASA LROC stereo terrain within a few kilometres, coarser maps
              beyond; elevations relative to a 1,737.4 km reference sphere.
              {` ${posting} m`} sampling does not resolve individual rocks
              or footprints. Close-up grain and scattered rocks use representative
              terrestrial materials; they are illustrative, not lunar observations.
            </p>
            <LanderNote manifest={manifest} />
            <p>
              Orbital orientation and solar geometry follow the illustrative
              model, not ephemerides. The airless sky is black; the local
              background uses a <a href="https://svs.gsfc.nasa.gov/4851/" target="_blank" rel="noreferrer">NASA SVS Milky Way map</a>, source-derived stars, and enhanced <a href="https://lambda.gsfc.nasa.gov/product/foreground/fg_halpha_info.html" target="_blank" rel="noreferrer">H-alpha emission</a> whose alignment to this modeled Moon frame is approximate.
            </p>
            <SurfacePhotoSource manifest={manifest} />
            {manifest?.sources.map((source) => (
              <p key={source.id}>
                <a href={source.sourceUrl} target="_blank" rel="noreferrer">
                  {source.title}
                </a>
                <br />
                {source.attribution}
                <br />
                {source.notes}
              </p>
            ))}
          </details>
        </div>
      </section>
      {telemetry.phase === "surface" && (
        <div
          className="surface-movement"
          role="group"
          aria-label="Surface movement"
        >
          <span>Drag to look · WASD or hold on-screen arrows to walk</span>
          <div className="movement-pad">
            <MovementButton label="Walk forward" forward={1}>
              <ArrowUp size={18} />
            </MovementButton>
            <MovementButton label="Walk left" right={-1}>
              <ArrowLeft size={18} />
            </MovementButton>
            <MovementButton label="Walk backward" forward={-1}>
              <ArrowDown size={18} />
            </MovementButton>
            <MovementButton label="Walk right" right={1}>
              <ArrowRight size={18} />
            </MovementButton>
          </div>
        </div>
      )}
      <LandingProgress
        telemetry={telemetry}
        loadingPlace={sites.find((entry) => entry.id === opening)?.place ?? null}
        atmospheric={false}
      />
    </>
  );
}
