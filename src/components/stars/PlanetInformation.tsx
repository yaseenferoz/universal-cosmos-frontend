import { ArrowDown, ArrowLeft, Navigation, X } from "lucide-react";
import type { PlanetarySystem } from "../../data/stars/exoplanets";
import type { StarCatalog } from "../../data/stars/starCatalog";
import { starDisplayName } from "../../data/stars/starCatalog";
import { resolveOrbit } from "../../engine/stars/keplerOrbit";
import { describePlanet, hasSurface, rockDensityRatio } from "../../engine/stars/planetAppearance";
import { expectedTidallyLocked } from "../../engine/stars/exoplanetLanding";
import { useSheetFolded } from "../../hooks/useSheetFolded";
import { useLunarStore } from "../../stores/lunarStore";
import { useStellarStore } from "../../stores/stellarStore";
import { SheetFoldButton } from "../layout/SheetFoldButton";
import { formatNumber, periodText } from "./format";
import { planetNotes } from "./planetNotes";

const SIZE_NOTE = {
  archive: "", "archive-calculated": " (archive estimate)", "mass-relation": " (est. from mass)",
  "assumed-giant": " (assumed: imaged planets are young giants)", unknown: " (unknown)",
} as const;
const PHASE_NOTE = {
  transit: "from the measured transit time",
  conjunction: "from the published conjunction time",
  periastron: "from the published periastron time",
  illustrative: "illustrative (no published timing)",
} as const;

/**
 * Archive facts for one exoplanet, with what is measured, calculated or assumed spelled out;
 * for an imagined planet, its generated values, labelled as such.
 */
export function PlanetInformation({ catalog, system, index }: { catalog: StarCatalog; system: PlanetarySystem; index: number }) {
  const planet = system.planets[index];
  const folded = useSheetFolded();
  if (!planet) return null;
  const orbit = resolveOrbit(planet, system.massSolar);
  const description = describePlanet(planet, system, orbit?.semiMajorAxisAu);
  const { size, equilibriumK, effectiveK, look } = description;
  const notes = planetNotes(description, rockDensityRatio(planet) !== undefined);
  const host = starDisplayName(catalog, system.star);
  const imagined = system.imagined === true;
  const mass = planet.massEarth === undefined ? "Unknown"
    : planet.massKind === "minimum" ? `≥ ${formatNumber(planet.massEarth)} × Earth (minimum, M sin i)`
      : `${formatNumber(planet.massEarth)} × Earth${planet.massKind === "relation" ? " (from a mass–radius relation)" : ""}`;
  const locked = orbit ? expectedTidallyLocked(orbit.semiMajorAxisAu, system.massSolar) : false;
  const temperatureText = (kelvin: number) => `${Math.round(kelvin)} K (${Math.round(kelvin - 273.15)} °C)`;
  const facts: { label: string; value: string }[] = imagined ? [
    { label: "Radius", value: `${formatNumber(size.radiusEarth)} × Earth` },
    { label: "Mass", value: `${formatNumber(planet.massEarth ?? 0)} × Earth` },
    { label: "Orbital period", value: orbit ? periodText(orbit.periodDays) : "—" },
    { label: "Distance from star", value: orbit ? `${formatNumber(orbit.semiMajorAxisAu, 4)} AU` : "—" },
    { label: "Eccentricity", value: formatNumber(planet.eccentricity ?? 0, 3) },
    { label: "Equilibrium temp.", value: equilibriumK !== undefined ? temperatureText(equilibriumK) : "—" },
    { label: "Starlight received", value: planet.insolationEarth !== undefined ? `${formatNumber(planet.insolationEarth)} × Earth` : "—" },
    { label: "Rotation", value: locked ? "Tidally locked (expected this close)" : "Illustrative day" },
  ] : [
    { label: "Radius", value: size.from === "unknown" ? "Unknown" : `${formatNumber(size.radiusEarth)} × Earth${SIZE_NOTE[size.from]}` },
    { label: "Mass", value: mass },
    { label: "Orbital period", value: orbit ? periodText(orbit.periodDays) + (planet.periodDays === undefined ? " (from Kepler's law)" : "") : "Unknown" },
    { label: "Distance from star", value: orbit ? `${formatNumber(orbit.semiMajorAxisAu, 4)} AU${orbit.semiMajorAxisFrom === "archive" ? "" : " (calculated)"}` : "Unknown" },
    { label: "Eccentricity", value: planet.eccentricity !== undefined ? formatNumber(planet.eccentricity, 3) : "Unknown (drawn circular)" },
    { label: "Inclination", value: orbit?.inclinationFrom === "measured" ? `${formatNumber(planet.inclinationDeg ?? 0, 1)}° to our sky` : orbit?.inclinationFrom === "transit" ? "≈ 90° (transits)" : "Unknown (drawn at 60°)" },
    ...(effectiveK !== undefined ? [{ label: "Glow temp.", value: `${temperatureText(effectiveK)}, own heat` }] : []),
    { label: "Equilibrium temp.", value: equilibriumK !== undefined
      ? `${temperatureText(equilibriumK)}${effectiveK !== undefined || planet.equilibriumK === undefined || planet.equilibriumCalculated ? " est." : ""}` : "Unknown" },
    { label: "Starlight received", value: planet.insolationEarth !== undefined ? `${formatNumber(planet.insolationEarth)} × Earth` : "Unknown" },
    { label: "Discovered", value: `${planet.year ?? "—"} · ${planet.method}` },
    { label: "Rotation", value: locked ? "Likely tidally locked" : "Unknown" },
    { label: "Facility", value: planet.facility ?? "—" },
  ];
  const back = () => useStellarStore.getState().select(system.star);
  const solid = hasSurface(look.kind);
  const land = () => {
    const telemetry = useStellarStore.getState().telemetry;
    const here = telemetry?.focused === system.star && telemetry.focusedPlanet === index;
    // Fly there first if needed; the engine starts the descent on arrival.
    if (!here) useStellarStore.getState().flyTo(system.star, index);
    useLunarStore.getState().beginDescent();
  };
  return (
    <section data-hud="" className={`object-information is-expanded glass star-information planet-information${folded ? " is-folded" : ""}`} aria-label={`${planet.name} information`}>
      <div className="panel-eyebrow">
        <span>{imagined ? "IMAGINED PLANET" : "EXOPLANET"} · {host.toUpperCase()}</span>
        <SheetFoldButton name={planet.name} />
        <button className="icon-button" aria-label="Close planet information" onClick={() => useStellarStore.getState().select(null)}>
          <X size={14} />
        </button>
      </div>
      <h2>{planet.name}</h2>
      <p className="star-designations">{look.label}{imagined && " · imagined, not observed"}</p>
      {planet.controversial && <p className="planet-warning">The archive flags this planet's existence as questioned in the literature.</p>}
      <dl className="physical-grid star-facts">
        {facts.map((fact) => (
          <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>
        ))}
      </dl>
      <div className="star-actions">
        <button className="lunar-primary" disabled={!orbit} onClick={land}>
          <ArrowDown size={14} /> {solid ? `Land on ${planet.name}` : `Descend into ${planet.name}`}
        </button>
        <button className="lunar-primary" disabled={!orbit} onClick={() => useStellarStore.getState().flyTo(system.star, index)}>
          <Navigation size={14} /> Fly to {planet.name}
        </button>
        <button className="lunar-primary" onClick={back}>
          <ArrowLeft size={14} /> {host}
        </button>
      </div>
      {notes.map((note) => <p key={note.slice(0, 32)} className="planet-note">{note}</p>)}
      {imagined ? (
        <p className="star-provenance">
          Imagined: no planets are known around {host}. Its orbit, mass and size are drawn from the statistics of known
          planets, on a Hill-stable orbit around a star of this catalogue temperature and brightness; its looks are illustrative.
          It is not an observation.
        </p>
      ) : <p className="star-provenance">
        Parameters: {catalog.exoplanets?.source ?? "NASA Exoplanet Archive"} (retrieved {catalog.exoplanets?.retrieved ?? "—"}).
        {orbit && ` Position along the orbit ${PHASE_NOTE[orbit.phaseFrom]}; the orbit's rotation about our line of sight is unknown.`}
        {" "}The globe is drawn from these values with published physics (atmosphere retention, habitable-zone limits, cloud classes by
        temperature){description.observation ? " and the measurement above" : ""}. No exoplanet has been imaged as a disk, so its surface
        patterns are illustrative.
      </p>}
    </section>
  );
}
