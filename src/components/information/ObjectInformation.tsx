import { useState, useSyncExternalStore } from "react";
import { ArrowUpRight, ChevronUp, Crosshair, Eclipse, Info, Telescope, X } from "lucide-react";
import { useExplorationStore } from "../../stores/explorationStore";
import { useEclipseStore } from "../../stores/eclipseStore";
import { useSkyStore } from "../../stores/skyStore";
import { formatNumber } from "../../utils/format";
import { ImageryCredits } from "./ImageryCredits";
import { ViewingActions } from "../controls/ViewingActions";
import { useRenderingStore } from "../../stores/renderingStore";
import type { CelestialObject } from "../../types/celestial";
import { positionModelAt } from "../../engine/ephemeris/positionModel";
import { liveElementsAt, liveGeodetic } from "../../engine/coordinates/liveSatellites";
import { spacecraftProfileFor } from "../../data/spacecraft";
import { deepSpacecraftProfileFor, type DeepSpacecraftProfile } from "../../data/deepSpacecraft";
import { deepSpacecraftState, formatLightTime, type DeepSpacecraftState } from "../../engine/ephemeris/deepSpacecraftState";
import { KM_PER_AU } from "../../engine/coordinates/CoordinateSystem";
import { subscribeSpacecraftTrajectories, trajectoriesLoaded } from "../../engine/ephemeris/spacecraftTrajectories";
import { usePhonePanel } from "../../hooks/usePhonePanel";

const hemisphere = (degrees: number, positive: string, negative: string) => `${Math.abs(degrees).toFixed(1)}° ${degrees >= 0 ? positive : negative}`;

const MOON_PREVIEW = 12;
const JUPITER_RADIUS_KM = 71_492;
const PARENT_NAMES = { sun: "the Sun", earth: "Earth", jupiter: "Jupiter" } as const;

/** Deep-space craft: size, launch, speed and light time, from the JPL trajectory at the displayed time. */
function DeepSpacecraftProfileGrid({ profile, state }: { profile: DeepSpacecraftProfile; state: DeepSpacecraftState | null }) {
  const launched = new Date(`${profile.launched}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const missing = <span className="muted-value">Not in flight</span>;
  return <dl className="physical-grid">
    <div><dt>{profile.size.label}</dt><dd>{profile.size.value}</dd></div>
    <div><dt>Launched</dt><dd>{launched}</dd></div>
    <div>
      <dt>Speed relative to {PARENT_NAMES[profile.relativeTo]}</dt>
      <dd>{state?.speedKmS != null ? <>{formatNumber(state.speedKmS, 2)} <small>km/s</small></> : missing}</dd>
    </div>
    <div><dt>Light time from Earth</dt><dd>{state ? formatLightTime(state.lightTimeS) : missing}</dd></div>
  </dl>;
}

/** The headline distance: from the Sun (heliocentric craft), Earth (JWST) or Jupiter's centre (Juno). */
function DeepSpacecraftDistance({ profile, state }: { profile: DeepSpacecraftProfile; state: DeepSpacecraftState | null }) {
  const label = profile.relativeTo === "sun" ? "DISTANCE FROM THE SUN" : profile.relativeTo === "earth" ? "DISTANCE FROM EARTH" : "DISTANCE FROM JUPITER'S CENTRE";
  let value = <span className="muted-value">Not in flight at the displayed time</span>;
  let detail = "";
  if (state && profile.relativeTo === "sun") {
    value = <>{formatNumber(state.fromSunKm / KM_PER_AU, 2)} <span>AU</span></>;
    detail = `${formatNumber(state.fromSunKm / 1e9, 2)} billion km · ${formatNumber(state.fromEarthKm / KM_PER_AU, 2)} AU from Earth`;
  } else if (state && profile.relativeTo === "earth") {
    value = <>{formatNumber(state.fromParentKm / 1e6, 3)} <span>million km</span></>;
    detail = `${formatNumber(state.fromSunKm / KM_PER_AU, 3)} AU from the Sun`;
  } else if (state) {
    value = <>{formatNumber(state.fromParentKm, 0)} <span>km</span></>;
    detail = `${formatNumber(state.fromParentKm / JUPITER_RADIUS_KM, 2)} Jupiter radii`;
  }
  return <div className="distance-block">
    <div><span>{label}</span><ArrowUpRight size={14} /></div>
    <strong>{value}</strong>
    {detail && <span className="live-ground-point">{detail}</span>}
    <span className="distance-line"><i /><i /></span>
  </div>;
}

/** Largest measured moons first; unmeasured (mostly small irregulars) after, by distance. */
function MoonList({ moons, parentName }: { moons: CelestialObject[]; parentName: string }) {
  const [expanded, setExpanded] = useState(false);
  const sorted = [...moons].sort((a, b) => {
    const am = a.unmeasured?.includes("radius") ? 1 : 0;
    const bm = b.unmeasured?.includes("radius") ? 1 : 0;
    return am - bm || (am ? a.semiMajorAxisKm - b.semiMajorAxisKm : b.radiusKm - a.radiusKm);
  });
  const shown = expanded ? sorted : sorted.slice(0, MOON_PREVIEW);
  return <section className="related-destinations" aria-label={`Explore ${parentName}'s moons`}>
    <span className="eyebrow">MOONS IN THIS CATALOG ({moons.length})</span>
    <div className="destination-filters">
      {shown.map((moon) => <button key={moon.id} onClick={() => useExplorationStore.getState().selectObject(moon.id)}>
        {moon.name}<ArrowUpRight size={12} />
      </button>)}
      {sorted.length > MOON_PREVIEW && <button onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>
        {expanded ? "Show largest only" : `Show all ${sorted.length}`}
      </button>}
    </div>
  </section>;
}

export function ObjectInformation() {
  const selectedId = useExplorationStore((s) => s.selectedId);
  const objects = useExplorationStore((s) => s.objects);
  const open = useExplorationStore((s) => s.informationOpen);
  const days = useExplorationStore((s) => s.simulationDays);
  const epoch = useExplorationStore((s) => s.simulationEpoch);
  // Re-render when the deep-space trajectories arrive (their readouts and caption depend on them).
  useSyncExternalStore(subscribeSpacecraftTrajectories, trajectoriesLoaded);
  const eclipseOpen = useEclipseStore((s) => s.open);
  const object = objects.find((item) => item.id === selectedId);
  usePhonePanel("information", open && !!object && !eclipseOpen, () => useExplorationStore.getState().setInformationOpen(false));
  // The eclipse panel takes this panel's place while it is open.
  if (!object || eclipseOpen) return null;
  if (!open)
    return (
      <button
        className="reopen-information glass"
        aria-label={`Open ${object.name} information`}
        onClick={() => {
          useRenderingStore.getState().setDiagnosticsEnabled(false);
          useExplorationStore.getState().setInformationOpen(true);
        }}
      >
        <Info size={15} />
        <span>
          {object.name}{" "}
          <span className="information-button-label">/ Object information</span>
        </span>
        <ChevronUp size={14} />
      </button>
    );
  const parent = objects.find((item) => item.id === object.parentId);
  const utcMs = Date.parse(epoch) + days * 86_400_000;
  const positionStatus = positionModelAt(object, utcMs);
  // Spacecraft: live altitude, ground point, period and inclination when tracking data covers this moment.
  const craft = spacecraftProfileFor(object.id);
  const liveElements = craft ? liveElementsAt(object.id, utcMs) : null;
  const liveFix = craft ? liveGeodetic(object.id, utcMs) : null;
  // Deep-space craft: distances and speed from the JPL trajectory at this moment.
  const deep = deepSpacecraftProfileFor(object.id);
  const deepState = deep ? deepSpacecraftState(object.id, utcMs) : null;
  const moons = objects.filter((item) => item.parentId === object.id && item.category === "Natural satellite");
  return (
    <aside
      className="object-information glass is-expanded"
      aria-label={`${object.name} information`}
    >
      <div className="panel-eyebrow">
        <span>
          <span className="status-dot" /> OBJECT IN FOCUS
        </span>
        <button
          className="icon-button small"
          aria-label="Collapse object information"
          onClick={() =>
            useExplorationStore.getState().setInformationOpen(false)
          }
        >
          <X size={15} />
        </button>
      </div>
      <div className="object-heading">
        <div>
          <span className="object-category">{object.category}</span>
          <h1>{object.name}</h1>
        </div>
      </div>
      <p className="object-description">{object.description}</p>
      <ViewingActions inline />
      {object.id === "earth" && (
        <div className="earth-launches">
          <button type="button" className="eclipse-launch sky-launch" onClick={() => useSkyStore.getState().open()}>
            <Telescope size={16} aria-hidden="true" />
            <span>Sky tonight<small>Stars, planets and the Moon from where you stand</small></span>
            <span aria-hidden="true">↗</span>
          </button>
          <button type="button" className="eclipse-launch" onClick={() => useEclipseStore.getState().openEclipse()}>
            <Eclipse size={16} aria-hidden="true" />
            <span>Total solar eclipse<small>2 August 2027 · Spain, North Africa, Egypt</small></span>
            <span aria-hidden="true">↗</span>
          </button>
        </div>
      )}
      {moons.length > 0 && <MoonList key={object.id} moons={moons} parentName={object.name} />}
      <div className="information-details">
        <div className="detail-divider">
          <span>
            {object.backendId ? "REFERENCE PROFILE" : "PHYSICAL PROFILE"}
          </span>
          <span>01</span>
        </div>
        {deep ? <DeepSpacecraftProfileGrid profile={deep} state={deepState} /> : <dl className="physical-grid">
          <div>
            <dt>{craft ? craft.size.label : "Diameter"}</dt>
            <dd>
              {craft ? craft.size.value
                : object.unmeasured?.includes("radius")
                ? <span className="muted-value">Not measured</span>
                : <>{formatNumber(object.radiusKm * 2)} <small>km</small></>}
            </dd>
          </div>
          <div>
            <dt>{craft ? (craft.crewed ? "Crew environment" : "Environment") : "Surface gravity"}</dt>
            <dd>
              {craft ? "Orbital free fall"
                : object.unmeasured?.some((quantity) => quantity === "radius" || quantity === "mass")
                  ? <span className="muted-value">Not measured</span>
                  : <>{formatNumber(object.gravityMs2, 2)} <small>m/s²</small></>}
            </dd>
          </div>
          <div>
            <dt>Orbital period</dt>
            <dd>
              {craft ? (
                <>
                  {formatNumber(liveElements ? 1440 / liveElements.omm.MEAN_MOTION : object.orbitalPeriodDays * 1440, 1)}{" "}
                  <small>{liveElements ? "min" : "min (model)"}</small>
                </>
              ) : object.orbitalPeriodDays ? (
                <>
                  {formatNumber(object.orbitalPeriodDays, 1)}{" "}
                  <small>days</small>
                </>
              ) : (
                <span className="muted-value">Not modeled</span>
              )}
            </dd>
          </div>
          <div>
            <dt>{craft ? "Orbital inclination" : "Axial tilt"}</dt>
            <dd>
              {formatNumber(craft ? liveElements?.omm.INCLINATION ?? craft.inclinationDeg : object.axialTiltDeg, 2)}
              <small> °</small>
            </dd>
          </div>
        </dl>}
        {deep && <DeepSpacecraftDistance profile={deep} state={deepState} />}
        {parent && !deep && (
          <div className="distance-block">
            <div>
              <span>{craft ? (liveFix ? "LIVE ALTITUDE ABOVE EARTH" : "NOMINAL ALTITUDE ABOVE EARTH") : `MEAN DISTANCE FROM ${parent.name.toUpperCase()}`}</span>
              <ArrowUpRight size={14} />
            </div>
            <strong>
              {formatNumber(craft ? liveFix?.altitudeKm ?? craft.nominalAltitudeKm : object.semiMajorAxisKm / 1_000_000, craft ? 0 : 3)}{" "}
              <span>{craft ? "km" : "million km"}</span>
            </strong>
            {liveFix && <span className="live-ground-point">Above {hemisphere(liveFix.latitudeDeg, "N", "S")}, {hemisphere(liveFix.longitudeDeg, "E", "W")}</span>}
            <span className="distance-line">
              <i />
              <i />
            </span>
          </div>
        )}
        <div className="science-note">
          <span className="science-dot" />
          Real object. Illustrative rendering.
          <p>
            Exploration uses physical scale. Position at the displayed time: {positionStatus.caption}. {positionStatus.detail}
          </p>
          {object.backendId && (
            <p>
              {object.measurementSource
                ? `Identity and measurements (radius, mass, gravity, rotation, tilt, orbit size and period) come from the connected backend: ${object.measurementSource}.`
                : "Object identity is supplied by the connected backend. Physical values are from the bundled NASA reference catalog."}
            </p>
          )}
          {object.id === "earth" && (
            <p>
              Earth rotation and seasonal daylight follow the displayed UTC using
              an approximate solar model. Clouds are a static composite, not live weather.
            </p>
          )}
        </div>
        <a
          className="source-link"
          href={object.source.url}
          target="_blank"
          rel="noreferrer"
        >
          {object.source.label}
          <ArrowUpRight size={12} />
        </a>
        <ImageryCredits id={object.id} />
        <details className="catalog-reference-notes">
          <summary>Reference notes</summary>
          {object.facts.map((fact) => <p key={fact.label}><strong>{fact.label}: </strong>{fact.value}</p>)}
        </details>
      </div>
      <button
        className="travel-button"
        onClick={() => useExplorationStore.getState().selectObject(object.id)}
      >
        <Crosshair size={17} />
        <span>Travel to {object.name}</span>
        <span>↗</span>
      </button>
    </aside>
  );
}
