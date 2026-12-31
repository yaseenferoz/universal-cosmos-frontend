import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronDown, ChevronUp, MapPin, RotateCcw, Sparkles } from "lucide-react";
import { useState } from "react";
import { loadMeasuredSite, measuredSitesFor } from "../../services/terrain/measuredSites";
import { MeasuredSitePanel, SurfaceNightNote, SurfacePhotoCredit } from "./MeasuredSitePanel";
import { useMeasuredSite } from "../../features/exploration/useMeasuredSite";
import { environmentFor } from "../../data/planetaryEnvironments";
import { surfaceProfileFor } from "../../data/surfaceProfiles";
import { useExplorationStore } from "../../stores/explorationStore";
import { useLunarStore } from "../../stores/lunarStore";
import { useRingStore } from "../../stores/ringStore";
import { MovementButton } from "./LunarSurfaceControls";
import { initialLunarTelemetry } from "../../types/lunar";
import { DescentReadout } from "./DescentReadout";
import { PHONE_PANEL_QUERY } from "../../hooks/useMediaQuery";
import { usePhonePanel } from "../../hooks/usePhonePanel";
import { LandingProgress } from "./LandingProgress";

export function PlanetaryDescentControls() {
  const [collapsed, setCollapsed] = useState(true);
  const [siteError, setSiteError] = useState<string | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const selected = useExplorationStore(s => s.selectedId);
  const objects = useExplorationStore(s => s.objects);
  const mode = useExplorationStore(s => s.viewMode);
  const ready = useExplorationStore(s => s.status === "ready");
  const telemetry = useLunarStore(s => s.telemetry);
  const t = telemetry.bodyId === selected ? telemetry : initialLunarTelemetry;
  const body = objects.find(o => o.id === selected);
  const environment = selected ? environmentFor(selected) : undefined;
  const sites = measuredSitesFor(selected);
  const measuredSite = t.reconstruction === false ? t.siteId : undefined;
  const manifest = useMeasuredSite(measuredSite);
  const inRings = useRingStore(s => s.telemetry.phase !== "outside");
  // Inside Saturn's rings, RingVisitControls takes this card's place.
  const shown = !!body && !!environment && mode === "exploration" && ready && !inRings;
  usePhonePanel("descent", shown && !collapsed, () => setCollapsed(true));
  if (!body || !environment || !shown) return null;
  // On a phone a landing starts with the card folded to its title, so the view is clear.
  const foldOnPhone = () => { if (matchMedia(PHONE_PANEL_QUERY).matches) setCollapsed(true); };
  const land = (id: string) => {
    setSiteError(null);
    setOpening(id);
    foldOnPhone();
    loadMeasuredSite(id)
      .then(() => useLunarStore.getState().beginDescent(id))
      .catch(() => setSiteError("The measured site could not be loaded. Check the connection and retry."))
      .finally(() => setOpening(null));
  };
  const atmospheric = environment.mode === "atmosphere";
  const active = !["orbit", "error"].includes(t.phase);
  const exploring = t.phase === "surface";
  const phase = t.phase === "surface" ? atmospheric ? "EXPLORING ATMOSPHERE" : "ON THE SURFACE"
    : t.phase === "ascending" ? "RETURNING TO ORBIT" : t.phase === "loading" ? "PREPARING ENVIRONMENT" : active ? "DESCENDING" : "PLANETARY EXPLORATION";
  return <>
    <section className={`lunar-controls glass ${active ? "is-active" : ""} ${collapsed ? "is-collapsed" : "is-expanded"}`} data-exploration-mode={environment.mode} aria-label={`${body.name} exploration`}>
      <span className="eyebrow">{phase}</span>
      <h2><button className="lunar-collapse" aria-label={collapsed ? `Open ${body.name} exploration controls` : `Close ${body.name} exploration controls`} aria-expanded={!collapsed} aria-controls="planetary-descent-details" onClick={() => setCollapsed(!collapsed)}><span>{body.name}</span>{collapsed ? <ChevronDown size={18} /> : <ChevronUp size={18} />}</button></h2>
      <p className="lunar-coverage">{active && measuredSite
        ? `Measured terrain · ${manifest?.landingRegion.label ?? "prepared site"}`
        : active || !sites.length ? "Demonstration · reconstructed environment" : "Measured landing site or reconstructed descent"}</p>
      {(t.error || siteError) && <p className="lunar-error" role="alert">{t.error ?? siteError}</p>}
      <SurfacePhotoCredit telemetry={t} manifest={manifest} />
      <SurfaceNightNote telemetry={t} />
      {!active && sites.map(site => <button key={site.id} className="lunar-primary lunar-site" disabled={opening !== null} onClick={() => land(site.id)}>
        <MapPin size={14} />
        <span>{opening === site.id ? "Loading site…" : `Land at ${site.place}`}<small>{site.summary}</small></span>
      </button>)}
      <button className={`lunar-primary${!active && sites.length ? " is-secondary" : ""}`} disabled={t.phase === "ascending" || opening !== null} onClick={() => { if (active) useLunarStore.getState().returnToOrbit(); else { foldOnPhone(); useLunarStore.getState().beginDescent(); } }}>
        {active ? <RotateCcw size={14} /> : <ArrowDown size={14} />}
        {active ? t.phase === "loading" ? "Cancel descent" : "Return to orbit" : atmospheric ? "Descend into atmosphere" : sites.length ? "Descend here (reconstructed)" : "Descend to surface"}
      </button>
      {t.descent && <DescentReadout descent={t.descent} altitudeM={t.altitudeM} atmospheric={atmospheric} />}
      {!active && selected === "saturn" && <button className="lunar-primary lunar-site" disabled={opening !== null} onClick={() => useRingStore.getState().visit()}>
        <Sparkles size={14} />
        <span>Fly into the rings<small>Ice particles from pebbles to boulders, at measured sizes and densities.</small></span>
      </button>}
      <div hidden={collapsed} id="planetary-descent-details">
        {active && measuredSite ? <MeasuredSitePanel telemetry={t} manifest={manifest} /> : <>
        <p>{environment.description}</p>
        {selected && surfaceProfileFor(selected) && <p>Surface type: {surfaceProfileFor(selected)?.summary} Landing-site colour comes from the global map where one is installed; landforms and rocks are procedural.</p>}
        {active && <dl className="lunar-readouts">
          <div><dt>Latitude / longitude</dt><dd>{t.latDeg.toFixed(3)}° / {t.lonDeg.toFixed(3)}° E</dd></div>
          <div><dt>{atmospheric ? "Above reference radius" : "Height above terrain"}</dt><dd>{t.altitudeM >= 1000 ? `${(t.altitudeM / 1000).toFixed(1)} km` : `${t.altitudeM.toFixed(1)} m`}</dd></div>
          <div><dt>Modeled Sun altitude</dt><dd>{t.solarAltitudeDeg.toFixed(1)}°</dd></div>
        </dl>}
        <details className="lunar-source-details"><summary>Environment & limits</summary><p>Generated terrain/haze are illustrative. Planet positions and sunlight direction follow JPL-based ephemerides. This is not a measured landing site or weather simulation. Use Go to Day Side before entry for a daylight view.</p><p>The night background uses a <a href="https://svs.gsfc.nasa.gov/4851/" target="_blank" rel="noreferrer">NASA SVS Milky Way map</a>, source-derived stars, and enhanced <a href="https://lambda.gsfc.nasa.gov/product/foreground/fg_halpha_info.html" target="_blank" rel="noreferrer">H-alpha gas emission</a>. Local sky alignment and atmospheric extinction are approximate. Dense Venus and giant-planet haze obscures it.</p></details>
        </>}
      </div>
    </section>
    {exploring && <div className="surface-movement" role="group" aria-label={atmospheric ? "Atmospheric movement" : "Surface movement"}>
      <span>{atmospheric ? "Drag to look · WASD or arrows to fly at fixed altitude" : "Drag to look · WASD or arrows to walk"}</span>
      <div className="movement-pad">
        <MovementButton label="Move forward" forward={1}><ArrowUp size={18} /></MovementButton>
        <MovementButton label="Move left" right={-1}><ArrowLeft size={18} /></MovementButton>
        <MovementButton label="Move backward" forward={-1}><ArrowDown size={18} /></MovementButton>
        <MovementButton label="Move right" right={1}><ArrowRight size={18} /></MovementButton>
      </div>
    </div>}
    <LandingProgress telemetry={t} loadingPlace={sites.find(site => site.id === opening)?.place ?? null} atmospheric={atmospheric} />
  </>;
}
