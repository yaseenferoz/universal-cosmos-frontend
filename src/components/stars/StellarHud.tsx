import { useLayoutEffect, useMemo, useRef } from "react";
import { Clock, Galaxy, Orbit, Search, Sparkles, Undo2 } from "lucide-react";
import { deepDisplayName, MILKY_WAY_REF } from "../../data/deep/deepSky";
import { starDisplayName } from "../../data/stars/starCatalog";
import { systemCensus } from "../../data/stars/systemCensus";
import { systemFor } from "../../engine/stars/imaginedSystems";
import { LY_PER_PC } from "../../engine/stars/stellarPhysics";
import { useExplorationStore } from "../../stores/explorationStore";
import { TIME_RATES, useStellarStore } from "../../stores/stellarStore";
import { dateText, distanceText, speedText } from "./format";
import { bundledFallbacks } from "../../services/api/catalogueOrigin";
import { catalogueSourceMode } from "../../services/api";
import { useDeepSkyCatalog } from "./useDeepSkyCatalog";
import { useStarCatalog } from "./useStarCatalog";

/** Location caption, faintest-star and planet controls, and the way back to the Solar System. */
export function StellarHud() {
  const status = useStellarStore((s) => s.status);
  const error = useStellarStore((s) => s.error);
  const telemetry = useStellarStore((s) => s.telemetry);
  const limit = useStellarStore((s) => s.magnitudeLimit);
  const showHosts = useStellarStore((s) => s.showPlanetHosts);
  const timeRate = useStellarStore((s) => s.timeRate);
  const imagine = useStellarStore((s) => s.imaginedPlanets);
  const catalog = useStarCatalog();
  const deep = useDeepSkyCatalog();
  const deepStatus = useStellarStore((s) => s.deepStatus);
  const focusedDeep = telemetry?.focusedDeep ?? null;
  const system = catalog && telemetry && !focusedDeep ? systemFor(catalog, telemetry.focused, imagine) : undefined;
  const starName = catalog && telemetry ? starDisplayName(catalog, telemetry.focused) : null;
  const planetName = system && telemetry?.focusedPlanet !== null && telemetry?.focusedPlanet !== undefined
    ? system.planets[telemetry.focusedPlanet]?.name : undefined;
  const focusName = focusedDeep ? deepDisplayName(deep, focusedDeep) : planetName ?? starName;
  const eyebrow = focusedDeep?.kind === "milky-way" ? "OUR GALAXY" : focusedDeep?.kind === "galaxy" ? "GALAXY"
    : focusedDeep?.kind === "nebula" ? "NEBULA" : focusedDeep?.kind === "cluster" ? "STAR CLUSTER" : system?.imagined ? "IMAGINED PLANETARY SYSTEM" : system ? "PLANETARY SYSTEM"
      : (telemetry?.fromSunPc ?? 0) > 30_000 ? "INTERGALACTIC SPACE" : "STELLAR NEIGHBOURHOOD";
  const exposure = telemetry?.exposureMag ?? 0;
  const hostCount = catalog?.systems.size ?? 0;
  const census = useMemo(() => (catalog ? systemCensus(catalog) : null), [catalog]);
  // Matches the engine's GALAXY_HOSTS_FROM_PC: from here every known system is drawn.
  const galaxyScale = !!telemetry && !telemetry.descending && telemetry.fromSunPc > 800;
  const dock = useRef<HTMLDivElement>(null);
  // The dock's height (as --stellar-dock on <main>) lets the information sheet sit above it on
  // small screens, however many rows the controls wrap into. Measured on resize, not per frame.
  useLayoutEffect(() => {
    const element = dock.current;
    const root = element?.closest<HTMLElement>("main");
    if (!element || !root) return;
    const observer = new ResizeObserver(() => {
      root.style.setProperty("--stellar-dock", `${Math.ceil(element.getBoundingClientRect().height)}px`);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--stellar-dock");
    };
  }, []);
  return (
    // One dock for the caption, controls and hint, laid out together (hud-layout.css) so they
    // cannot overlap at any size.
    <div className="stellar-dock" ref={dock}>
      <div className="scene-caption" data-hud="">
        <span className="eyebrow">{eyebrow}</span>
        <h1>{focusName ?? "Stars"}</h1>
        <p>
          {status === "loading" && "Loading the star catalogue and planetary systems…"}
          {status === "error" && `Star catalogue unavailable: ${error}`}
          {status === "ready" && telemetry && (
            <>
              {telemetry.flying && telemetry.speedPcPerS > 0
                ? `Travelling to ${focusName} at ${speedText(telemetry.speedPcPerS)} · ${distanceText(telemetry.fromFocusPc)} to go`
                : <>
                  {distanceText(telemetry.fromSunPc)} from the Sun
                  {(telemetry.focused !== 0 || planetName || focusedDeep) && ` · ${distanceText(telemetry.fromFocusPc)} from ${focusName}`}
                </>}
            </>
          )}
        </p>
        <p>
          {focusedDeep?.kind === "milky-way"
            ? "Model of our Galaxy from measured structure (Reid et al. 2019 arms) · details illustrative"
            : focusedDeep?.kind === "galaxy"
              ? "Catalogue position, distance, size and tilt · spiral pattern illustrative"
              : focusedDeep?.kind === "nebula"
                ? "Published distance and catalogued outline · interior illustrative"
                : focusedDeep?.kind === "cluster"
                  ? "Measured distance and population · individual stars sampled statistically"
                : system?.solarSystem
                  ? "Our planets, placed with JPL's approximate elements · explore them in the Solar System view"
                  : system?.imagined
                    ? `${system.planets.length} imagined planet${system.planets.length === 1 ? "" : "s"}, not observed · none are known around this star`
                  : system
                    ? `${system.planets.length} confirmed planet${system.planets.length === 1 ? "" : "s"} (NASA Exoplanet Archive) · planet looks illustrative`
                    : "Real catalogue positions (HYG v4.1) · true 3D distances"}
          {Math.abs(exposure) > 0.3 && ` · exposure ${exposure > 0 ? "+" : "−"}${Math.abs(exposure).toFixed(1)} mag`}
          {deepStatus === "error" && " · galaxies and nebulae unavailable"}
          {catalogueSourceMode() === "http" && bundledFallbacks().length > 0 && " · catalogues from bundled files (not yet imported into the backend)"}
        </p>
        {status === "ready" && galaxyScale && census && census.systems > 0 && (
          <p className="galaxy-systems">
            Teal dots: the {census.systems.toLocaleString("en-US")} known planetary systems beyond ours
            ({census.planets.toLocaleString("en-US")} planets). All are in our Galaxy, 9 in 10 within
            {" "}{lightYears(census.p90Pc)} of the Sun; the streaks show where surveys looked (Kepler, microlensing towards the
            centre). None is confirmed in another galaxy. Select one to see its planets.
          </p>
        )}
      </div>
      <div className="stellar-controls glass" data-hud="" role="group" aria-label="Star view controls">
        <label>
          <span>Faintest star · magnitude {limit.toFixed(1)}</span>
          <input type="range" min={3} max={10} step={0.5} value={limit}
            aria-valuetext={`magnitude ${limit.toFixed(1)}${limit === 6.5 ? ", naked eye" : ""}`}
            onChange={(event) => useStellarStore.getState().setMagnitudeLimit(Number(event.target.value))} />
        </label>
        {system && telemetry && (
          <label className="time-control">
            <span className="time-date"><Clock size={11} aria-hidden="true" /> Planets on {dateText(telemetry.jd)}</span>
            <span className="time-row">
              <select value={timeRate} aria-label="Planet motion speed"
                onChange={(event) => useStellarStore.getState().setTimeRate(Number(event.target.value))}>
                {TIME_RATES.map((rate, index) => <option key={rate.label} value={index}>{rate.label}</option>)}
              </select>
              <button type="button" onClick={() => useStellarStore.getState().resetTime()}>Now</button>
            </span>
          </label>
        )}
        <div className="stellar-actions">
        <button aria-pressed={showHosts} className={showHosts ? "is-active" : undefined}
          title={`Ring the ${hostCount.toLocaleString("en-US")} stars with confirmed planets`}
          onClick={() => useStellarStore.getState().setShowPlanetHosts(!showHosts)}>
          <Sparkles size={14} aria-hidden="true" /> <span className="control-text">Stars with planets</span>
        </button>
        <button onClick={() => { useExplorationStore.setState({ collection: "Stars" }); useExplorationStore.getState().openDialog("search"); }}>
          <Search size={14} aria-hidden="true" /> <span className="control-text">Search stars, galaxies, nebulae</span>
        </button>
        <button onClick={() => useStellarStore.getState().flyToDeep(MILKY_WAY_REF, 60_000)} title="Fly out of the Milky Way and look back at it">
          <Galaxy size={14} aria-hidden="true" /> <span className="control-text">See our Galaxy</span>
        </button>
        <button onClick={() => useStellarStore.getState().flyTo(0)}>
          <Orbit size={14} aria-hidden="true" /> <span className="control-text">Fly home to the Sun</span>
        </button>
        <button onClick={() => useExplorationStore.getState().setViewMode("exploration")}>
          <Undo2 size={14} aria-hidden="true" /> <span className="control-text">Back to Solar System</span>
        </button>
        </div>
      </div>
      <div className="interaction-hint" data-hud="">
        <span>Drag to look · Scroll to travel in/out · Click a star, galaxy or nebula · Double-click to fly</span>
      </div>
    </div>
  );
}

/** Light-years, to the nearest hundred: the census is a rough spread, not a measurement. */
function lightYears(pc: number): string {
  return `${(Math.round((pc * LY_PER_PC) / 100) * 100).toLocaleString("en-US")} light-years`;
}
