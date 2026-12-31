import { useLayoutEffect, useMemo, useRef } from "react";
import { Clock, Galaxy, Network, Orbit, Rewind, Search, Sparkles, TimerReset, Undo2 } from "lucide-react";
import { deepDisplayName, MILKY_WAY_REF } from "../../data/deep/deepSky";
import { pulsarGeometry } from "../../data/deep/pulsarGeometry";
import { PULSAR_KIND_LABEL, spinSlowdown, type Pulsar } from "../../data/deep/pulsars";
import { starDisplayName } from "../../data/stars/starCatalog";
import { systemCensus } from "../../data/stars/systemCensus";
import { systemFor } from "../../engine/stars/imaginedSystems";
import { LY_PER_PC } from "../../engine/stars/stellarPhysics";
import { useExplorationStore } from "../../stores/explorationStore";
import { STAR_MOTION_RATE, TIME_RATES, useStellarStore } from "../../stores/stellarStore";
import { dateText, distanceText, speedText } from "./format";
import { bundledFallbacks } from "../../services/api/catalogueOrigin";
import { catalogueSourceMode } from "../../services/api";
import { useDeepSkyCatalog } from "./useDeepSkyCatalog";
import { useStarCatalog } from "./useStarCatalog";
import { TimeDial, type DialStop } from "../layout/TimeDial";

const RATE_MARKS = ["Real", "Day", "Week", "Month", "Year", "100 y", "1 ky", "10 ky"];
const RATE_STOPS: readonly DialStop<number>[] = TIME_RATES.map((rate, index) => ({
  value: index, mark: RATE_MARKS[index] ?? rate.label, label: rate.label.replace(" / s", " per second"),
}));

const PULSAR_DISTANCE_SHORT: Record<Pulsar["distanceMethod"], string> = {
  independent: "independent distance", parallax: "parallax distance", "model-bounded": "model distance within measured limits",
  model: "distance estimated from its dispersion measure",
};

/** The caption under a focused pulsar: what is measured, what is drawn. */
function pulsarCaption(pulsar: Pulsar): string {
  const slowdown = spinSlowdown(pulsar);
  const spin = pulsar.spinHz >= 1 ? `${pulsar.spinHz.toFixed(pulsar.spinHz < 100 ? 1 : 0)} turns a second` : `one turn every ${(1 / pulsar.spinHz).toFixed(1)} s`;
  const geometry = pulsarGeometry(pulsar);
  const beams = !geometry.radioBeam ? "no radio beam" : geometry.sweepsSun ? "radio beams in false colour" : "radio beam (missing us) in false colour";
  const turning = slowdown > 1 ? `, turning ${slowdown.toLocaleString("en-US")}× slower` : "";
  return `ATNF catalogue · measured spin (${spin}) · ${PULSAR_DISTANCE_SHORT[pulsar.distanceMethod]} · light bending computed · ${beams}${turning}`;
}

/** Location caption, faintest-star and planet controls, and the way back to the Solar System. */
export function StellarHud() {
  const status = useStellarStore((s) => s.status);
  const error = useStellarStore((s) => s.error);
  const telemetry = useStellarStore((s) => s.telemetry);
  const limit = useStellarStore((s) => s.magnitudeLimit);
  const showHosts = useStellarStore((s) => s.showPlanetHosts);
  const timeRate = useStellarStore((s) => s.timeRate);
  const timeReverse = useStellarStore((s) => s.timeReverse);
  const starMotion = useStellarStore((s) => s.starMotion);
  const imagine = useStellarStore((s) => s.imaginedPlanets);
  const inferredWeb = useStellarStore((s) => s.inferredWeb);
  const catalog = useStarCatalog();
  const deep = useDeepSkyCatalog();
  const deepStatus = useStellarStore((s) => s.deepStatus);
  const focusedDeep = telemetry?.focusedDeep ?? null;
  const system = catalog && telemetry && !focusedDeep ? systemFor(catalog, telemetry.focused, imagine) : undefined;
  const starName = catalog && telemetry ? starDisplayName(catalog, telemetry.focused) : null;
  const planetName = system && telemetry?.focusedPlanet !== null && telemetry?.focusedPlanet !== undefined
    ? system.planets[telemetry.focusedPlanet]?.name : undefined;
  const focusName = focusedDeep ? deepDisplayName(deep, focusedDeep) : planetName ?? starName;
  const proceduralFocus = catalog && telemetry && !focusedDeep ? catalog.procedural.get(telemetry.focused) : undefined;
  const gaiaFocus = catalog && telemetry && !focusedDeep ? catalog.gaia.get(telemetry.focused) : undefined;
  const procedural = telemetry?.proceduralStars;
  const gaiaStars = telemetry?.gaiaStars;
  // Gaia stars and the HYG catalogue cover the sky as seen from near the Sun to this V.
  const inMilkyWay = !procedural || procedural.galaxy === "the Milky Way";
  const gaiaNote = gaiaStars && inMilkyWay ? `${(gaiaStars.stars / 1e6).toFixed(2)} million Gaia DR3 stars to V ${gaiaStars.completeToV}` : null;
  // Procedural stars show once the catalogue thins out (beyond a few hundred parsecs), or in another galaxy.
  const proceduralShown = !!procedural && procedural.stars > 0 && (procedural.galaxy !== "the Milky Way" || (telemetry?.fromSunPc ?? 0) > 300);
  const otherGalaxy = !!procedural && procedural.galaxy !== "the Milky Way";
  const pulsar = focusedDeep?.kind === "pulsar" ? deep?.pulsars.pulsars[focusedDeep.index] : undefined;
  const web = telemetry?.cosmicWeb ?? null;
  // Out among the large-scale structure (the engine fades the web in from 10 to 40 Mpc).
  const webShown = !!web && web.fade > 0.3 && !telemetry?.descending;
  const eyebrow = focusedDeep?.kind === "milky-way" ? "OUR GALAXY" : focusedDeep?.kind === "galaxy" ? "GALAXY"
    : focusedDeep?.kind === "nebula" ? "NEBULA" : focusedDeep?.kind === "cluster" ? "STAR CLUSTER"
    : focusedDeep?.kind === "black-hole" ? "BLACK HOLE" : pulsar ? PULSAR_KIND_LABEL[pulsar.kind].toUpperCase() : system?.imagined ? "IMAGINED PLANETARY SYSTEM" : system ? "PLANETARY SYSTEM"
      : proceduralFocus ? "PROCEDURAL STAR" : gaiaFocus ? "GAIA DR3 STAR" : otherGalaxy ? "ANOTHER GALAXY" : webShown ? "LARGE-SCALE STRUCTURE"
      : (telemetry?.fromSunPc ?? 0) > 30_000 ? "INTERGALACTIC SPACE" : "STELLAR NEIGHBOURHOOD";
  const exposure = telemetry?.exposureMag ?? 0;
  // At Sagittarius A* the time control moves the S-stars along their measured orbits; at a
  // stellar-mass black hole, its companion star along its orbit.
  const hole = focusedDeep?.kind === "black-hole" ? deep?.blackHoles.blackHoles[focusedDeep.index] : undefined;
  const sStars = hole?.kind === "supermassive" && hole.host === "milky-way" && (deep?.blackHoles.sStars.length ?? 0) > 0;
  const companion = hole?.companion ?? null;
  const orbiting = sStars ? "S-stars" : companion ? "Companion" : null;
  // Star motion: from 100 years per second the stars are run through time (and the year is what matters).
  const fastRate = TIME_RATES[timeRate].daysPerSecond >= STAR_MOTION_RATE;
  const yearsFromNow = telemetry?.yearsFromNow ?? 0;
  const yearOnly = fastRate || Math.abs(yearsFromNow) > 200;
  const away = Math.abs(yearsFromNow) > 50;
  // The planets' approximate elements are fitted for 1800–2050 (see orbitTrack.withinElementsSpan).
  const clockYear = telemetry ? 2000 + (telemetry.jd - 2451545) / 365.25 : 2000;
  const outsideElements = clockYear < 1800 || clockYear > 2051;
  const timeSubject = orbiting ?? (system && !fastRate ? "Planets" : "Stars");
  const motionNote = starMotion === "loading" ? " · loading the stars' motions…"
    : starMotion === "error" ? " · star motions unavailable"
    : telemetry?.starsMoved && away
      ? ` · stars moved along straight lines by their measured motions${(fastRate || away) && telemetry.fromSunPc < 12 ? " · lines join familiar star patterns" : ""}${telemetry.atTimeLimit ? " · ±100,000-year limit" : ""}`
      : "";
  const hostCount = catalog?.systems.size ?? 0;
  const census = useMemo(() => (catalog ? systemCensus(catalog) : null), [catalog]);
  // Matches the engine's GALAXY_HOSTS_FROM_PC: from here every known system is drawn.
  // (Not beside a black hole, where the planet markers are far out of view.)
  const galaxyScale = !!telemetry && !telemetry.descending && telemetry.fromSunPc > 800 && focusedDeep?.kind !== "black-hole" && !pulsar;
  const dock = useRef<HTMLDivElement>(null);
  // The dock's height (as --stellar-dock on <main>) lets the information sheet sit above it on
  // small screens, however many rows the controls wrap into; on narrower desktops the sheet (right)
  // only has to clear the centred controls (--stellar-controls), not the caption on the left.
  // Measured on resize, not per frame.
  useLayoutEffect(() => {
    const element = dock.current;
    const root = element?.closest<HTMLElement>("main");
    const controls = element?.querySelector<HTMLElement>(".stellar-console");
    if (!element || !root) return;
    const observer = new ResizeObserver(() => {
      root.style.setProperty("--stellar-dock", `${Math.ceil(element.getBoundingClientRect().height)}px`);
      if (controls) root.style.setProperty("--stellar-controls", `${Math.ceil(controls.getBoundingClientRect().height)}px`);
    });
    observer.observe(element);
    if (controls) observer.observe(controls);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--stellar-dock");
      root.style.removeProperty("--stellar-controls");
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
                  {away && ` · in ${dateText(telemetry.jd, true)}`}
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
                : pulsar
                  ? pulsarCaption(pulsar)
                : hole
                  ? hole.kind === "stellar"
                    ? `Measured mass, distance and companion orbit${companion && hole.orbit?.tPeriJd === null ? " (position along it not tracked)" : ""} · light bending computed (non-rotating)${hole.accreting ? " · disk illustrative" : ""}`
                    : hole.host === "milky-way"
                      ? "Measured mass, distance and S-star orbits · light bending computed (non-rotating) · disk and other stars illustrative"
                      : "Measured mass, distance and jet direction · light bending computed (non-rotating) · disk, jet glow and nearby stars illustrative"
                : system?.solarSystem
                  ? `Our planets, placed with JPL's approximate elements${outsideElements ? " (repeating their 1800–2050 orbits)" : ""} · explore them in the Solar System view`
                  : system?.imagined && proceduralFocus
                    ? `${system.planets.length} imagined planet${system.planets.length === 1 ? "" : "s"} around a procedural star of ${proceduralFocus.galaxy} · all illustrative, not observed`
                  : system?.imagined
                    ? `${system.planets.length} imagined planet${system.planets.length === 1 ? "" : "s"}, not observed · none are known around this ${gaiaFocus ? "Gaia star" : "star"}`
                  : system
                    ? `${system.planets.length} confirmed planet${system.planets.length === 1 ? "" : "s"} (NASA Exoplanet Archive) · drawn from measurements, surface patterns illustrative`
                    : proceduralFocus
                      ? `Procedural star of ${proceduralFocus.galaxy} · illustrative, not a catalogued star`
                    : gaiaFocus
                      ? "Measured star (ESA Gaia DR3) · position, brightness, colour and distance observed"
                    : proceduralShown && procedural
                      ? otherGalaxy
                        ? `Procedural stars of ${procedural.galaxy}, generated from a model of it · illustrative, not observed`
                        : `Measured stars (HYG v4.1${gaiaNote ? ` and ${gaiaNote}` : ""}) where surveys reach; fainter ones around you are procedural, from a model of the Milky Way · illustrative`
                    : `Real catalogue positions (HYG v4.1${gaiaNote ? `; ${gaiaNote}` : ""}) · true 3D distances`}
          {motionNote}
          {Math.abs(exposure) > 0.3 && ` · exposure ${exposure > 0 ? "+" : "−"}${Math.abs(exposure).toFixed(1)} mag`}
          {deepStatus === "error" && " · galaxies and nebulae unavailable"}
          {catalogueSourceMode() === "http" && bundledFallbacks().length > 0 && " · catalogues from bundled files (not yet imported into the backend)"}
        </p>
        {status === "ready" && webShown && web && (
          <p className="web-legend">
            Cosmic web: {web.measured > 0 ? `${(web.measured / 1e6).toFixed(2)} million` : "the"} galaxies where the SDSS, 6dF and BOSS
            redshift surveys measured them (to z = 0.7; far away only luminous ones are bright enough to be seen)
            {inferredWeb
              ? " · elsewhere, out to z = 1, a ΛCDM model (Planck 2018): statistically like real space, not observed galaxies"
              : " · unsurveyed space left empty"}
            {web.loading && " · loading the surveys…"}
            {web.failed && " · some survey files are unavailable"}
          </p>
        )}
        {status === "ready" && galaxyScale && census && census.systems > 0 && !webShown && (
          <p className="galaxy-systems">
            Teal dots: the {census.systems.toLocaleString("en-US")} known planetary systems beyond ours
            ({census.planets.toLocaleString("en-US")} planets). All are in our Galaxy, 9 in 10 within
            {" "}{lightYears(census.p90Pc)} of the Sun; the streaks show where surveys looked (Kepler, microlensing towards the
            centre). None is confirmed in another galaxy. Select one to see its planets.
          </p>
        )}
      </div>
      {/* View settings and destinations: a tool plate at the top left on desktops, a row above the
          time console on phones (console.css). */}
      <div className="stellar-tools glass" data-hud="" role="group" aria-label="Star view controls">
        <label className="stellar-magnitude">
          <span>Faintest star <b>{limit.toFixed(1)}</b></span>
          <input type="range" min={3} max={10} step={0.5} value={limit}
            aria-label="Faintest star magnitude"
            aria-valuetext={`magnitude ${limit.toFixed(1)}${limit === 6.5 ? ", naked eye" : ""}`}
            onChange={(event) => useStellarStore.getState().setMagnitudeLimit(Number(event.target.value))} />
        </label>
        <div className="stellar-actions">
        <button aria-pressed={showHosts} className={showHosts ? "is-active" : undefined}
          title={`Ring the ${hostCount.toLocaleString("en-US")} stars with confirmed planets`}
          onClick={() => useStellarStore.getState().setShowPlanetHosts(!showHosts)}>
          <Sparkles size={14} aria-hidden="true" /> <span className="control-text">Stars with planets</span>
        </button>
        {webShown && (
          <button aria-pressed={inferredWeb} className={inferredWeb ? "is-active" : undefined}
            title="Show the ΛCDM model where no survey has measured galaxies (an inference, not observations)"
            onClick={() => useStellarStore.getState().setInferredWeb(!inferredWeb)}>
            <Network size={14} aria-hidden="true" /> <span className="control-text">Inferred structure</span>
          </button>
        )}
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
      {telemetry && (
        <div className="time-console stellar-console" data-hud="" role="group" aria-label="Star motion controls">
          <div className="console-wing is-left">
            <span className="console-date"><Clock size={12} aria-hidden="true" />{timeSubject} {yearOnly ? "in" : "on"} {dateText(telemetry.jd, yearOnly)}</span>
          </div>
          <TimeDial className="console-dial" stops={RATE_STOPS} value={timeRate}
            label={sStars ? "S-star and star motion speed" : companion ? "Companion and star motion speed" : system ? "Planet and star motion speed" : "Star motion speed"}
            onChange={(rate) => useStellarStore.getState().setTimeRate(rate)} />
          <span className="console-caption" aria-hidden="true">{timeReverse ? "Backwards" : "Forwards"}</span>
          <button type="button" aria-pressed={timeReverse} className={`console-play console-direction${timeReverse ? " is-active" : ""}`}
            aria-label="Run time backwards" title="Run time backwards"
            onClick={() => useStellarStore.getState().setTimeReverse(!timeReverse)}>
            <Rewind size={15} aria-hidden="true" />
          </button>
          <span className="console-rate" aria-hidden="true">{TIME_RATES[timeRate].label}</span>
          <div className="console-wing is-right">
            <button type="button" className="console-button console-now" onClick={() => useStellarStore.getState().resetTime()}
              aria-label="Return the clock to now">
              <TimerReset size={16} aria-hidden="true" /><span>Now</span>
            </button>
          </div>
        </div>
      )}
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
