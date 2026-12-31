import { Navigation, Orbit, Sparkles, X } from "lucide-react";
import { useMemo } from "react";
import type { PlanetarySystem } from "../../data/stars/exoplanets";
import { starDesignations, starDisplayName, starDistancePc } from "../../data/stars/starCatalog";
import { systemFor } from "../../engine/stars/imaginedSystems";
import { describePlanet } from "../../engine/stars/planetAppearance";
import { stellarKind } from "../../engine/stars/procedural/stellarPopulation";
import { apparentMagnitude, luminositySolar, LY_PER_PC, stellarEstimate } from "../../engine/stars/stellarPhysics";
import { useSheetFolded } from "../../hooks/useSheetFolded";
import { useExplorationStore } from "../../stores/explorationStore";
import { useStellarStore } from "../../stores/stellarStore";
import { SheetFoldButton } from "../layout/SheetFoldButton";
import { distanceText, formatNumber as format, periodText } from "./format";
import { DeepInformation } from "./DeepInformation";
import { PlanetInformation } from "./PlanetInformation";
import { SolarPlanetInformation } from "./SolarPlanetInformation";
import { useSpectralTypes, useStarCatalog } from "./useStarCatalog";
import { gaiaFacts, gaiaProvenance, useGaiaDetail } from "./gaiaFacts";

const MAGNITUDE_FROM = {
  V: "from its V magnitude", luminosity: "from its luminosity", radius: "from its radius and temperature",
  gaia: "from its Gaia G magnitude", mass: "estimated from its mass",
} as const;

function PlanetList({ system, procedural }: { system: PlanetarySystem; procedural: boolean }) {
  const count = system.planets.length;
  return (
    <div className={system.imagined ? "planet-list is-imagined" : "planet-list"}>
      <h3>{system.solarSystem ? `${count} planets` : `${count} ${system.imagined ? "imagined" : "confirmed"} planet${count === 1 ? "" : "s"}`}</h3>
      {system.imagined && (
        <p className="imagined-note">
          {procedural
            ? "Not observed: the star itself is made up, and so are these planets, imagined from the statistics of known planets and the star's modelled light, on stable orbits."
            : "Not observed: no planets are known around this star. These are imagined from the statistics of known planets and this star's catalogue light, on stable orbits."}{" "}
          <button className="text-link" onClick={() => useStellarStore.getState().setImaginedPlanets(false)}>Hide imagined planets</button>
        </p>
      )}
      <ul>
        {system.planets.map((planet, index) => {
          const { size, look } = describePlanet(planet, system);
          return (
            <li key={planet.name}>
              <button onClick={() => useStellarStore.getState().select(system.star, index)}>
                <span className={`planet-swatch kind-${look.kind}`} style={planet.color ? { background: planet.color } : undefined} aria-hidden="true" />
                <span>
                  <strong>{planet.name}</strong>
                  <small>
                    {size.from === "unknown" ? "size unknown" : `${format(size.radiusEarth, 1)} R⊕`}
                    {planet.periodDays !== undefined && ` · ${periodText(planet.periodDays)}`}
                  </small>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Catalogue facts and derived estimates for the selected star, or its selected planet. */
export function StarInformation() {
  const selected = useStellarStore((s) => s.selected);
  const selectedPlanet = useStellarStore((s) => s.selectedPlanet);
  const selectedDeep = useStellarStore((s) => s.selectedDeep);
  const imagine = useStellarStore((s) => s.imaginedPlanets);
  const catalog = useStarCatalog();
  const spectra = useSpectralTypes(selected !== null);
  const companions = useMemo(() => {
    const links = new Map<number, number[]>();
    if (!catalog) return links;
    for (const [index, names] of catalog.names) {
      if (names.primary === undefined) continue;
      links.set(names.primary, [...(links.get(names.primary) ?? []), index]);
    }
    return links;
  }, [catalog]);
  const gaia = catalog && selected !== null ? catalog.gaia.get(selected) : undefined;
  const gaiaDetail = useGaiaDetail(gaia);
  const folded = useSheetFolded();
  if (selectedDeep) return <DeepInformation selection={selectedDeep} />;
  if (!catalog || selected === null) return null;
  const procedural = catalog.procedural.get(selected);
  // Measured facts come only from a known system; an imagined one adds planets, nothing about the star.
  const known = catalog.systems.get(selected);
  const system = systemFor(catalog, selected, imagine);
  if (system && selectedPlanet !== null)
    return system.solarSystem ? <SolarPlanetInformation system={system} index={selectedPlanet} />
      : <PlanetInformation catalog={catalog} system={system} index={selectedPlanet} />;
  const sun = selected === 0;
  const distancePc = starDistancePc(catalog, selected);
  const spectral = (selected < catalog.hygCount ? spectra?.[selected] : undefined) || known?.spectralType || undefined;
  const estimate = stellarEstimate(catalog.absMag[selected], catalog.colorIndex[selected], spectral);
  const names = catalog.names.get(selected);
  const primary = names?.primary ?? selected;
  const members = [primary, ...(companions.get(primary) ?? [])].filter((index) => index !== selected);
  const measured = known?.temperatureK !== undefined && !known.temperatureEstimated;
  const temperature = known?.temperatureK ?? estimate.temperatureK;
  const luminosity = known?.logLuminosity !== undefined ? 10 ** known.logLuminosity : estimate.luminosity;
  const radius = known?.radiusSolar ?? estimate.radiusSolar;
  const modelLuminosity = procedural ? luminositySolar(catalog.absMag[selected], procedural.temperatureK) : 0;
  const facts: { label: string; value: string }[] = sun ? [
    { label: "Spectral type", value: "G2V" },
    { label: "Absolute magnitude", value: "4.83" },
    { label: "Temperature", value: "5,772 K (IAU nominal)" },
  ] : gaia ? gaiaFacts(gaia, gaiaDetail, catalog.absMag[selected]) : procedural ? [
    { label: "Distance from the Sun", value: distancePc * LY_PER_PC >= 1e5 ? distanceText(distancePc) : `${format(distancePc * LY_PER_PC)} ly (${format(distancePc)} pc)` },
    { label: "Kind (model)", value: stellarKind(procedural.temperatureK, procedural.stage) },
    { label: "Absolute magnitude", value: catalog.absMag[selected].toFixed(2) },
    { label: "Temperature (model)", value: `${format(Math.round(procedural.temperatureK / 10) * 10, 0)} K` },
    { label: "Luminosity (model)", value: `${format(modelLuminosity, modelLuminosity < 0.01 ? 5 : 2)} × Sun` },
    { label: "Radius (model)", value: `${format(procedural.radiusSolar, procedural.radiusSolar < 0.1 ? 3 : 2)} × Sun` },
    { label: "Mass (model)", value: `${format(procedural.massSolar, 2)} × Sun` },
    { label: "Age (model)", value: `${format(procedural.ageGyr, procedural.ageGyr < 1 ? 3 : 1)} billion years` },
    { label: "Metallicity (model)", value: `[Fe/H] ${procedural.metallicity >= 0 ? "+" : "−"}${Math.abs(procedural.metallicity).toFixed(2)}` },
    { label: "Population", value: procedural.population },
  ] : [
    { label: "Distance from the Sun", value: `${format(distancePc * LY_PER_PC)} ly (${format(distancePc)} pc)` },
    { label: "Brightness from Earth", value: `magnitude ${apparentMagnitude(catalog.absMag[selected], distancePc).toFixed(2)}` },
    { label: "Absolute magnitude", value: catalog.absMag[selected].toFixed(2) },
    { label: "Spectral type", value: spectral ?? (spectra ? "Not catalogued" : "Loading…") },
    { label: measured ? "Temperature" : "Temperature (est.)", value: `${format(Math.round(temperature / 10) * 10, 0)} K${!known && estimate.temperatureFromClass ? " from class" : ""}` },
    { label: known?.logLuminosity !== undefined ? "Luminosity" : "Luminosity (est.)", value: `${format(luminosity, luminosity < 0.01 ? 5 : 2)} × Sun` },
    { label: known?.radiusSolar !== undefined ? "Radius" : "Radius (est.)", value: `${format(radius, radius < 0.1 ? 3 : 2)} × Sun` },
    ...(known?.massSolar !== undefined ? [{ label: "Mass", value: `${format(known.massSolar, 3)} × Sun` }] : []),
  ];
  return (
    <section data-hud="" className={`object-information is-expanded glass star-information${folded ? " is-folded" : ""}`} aria-label={`${starDisplayName(catalog, selected)} information`}>
      <div className="panel-eyebrow">
        <span>{sun ? "OUR STAR" : known ? "STAR WITH PLANETS" : gaia ? (system ? "GAIA DR3 STAR · IMAGINED PLANETS" : "GAIA DR3 STAR")
          : procedural ? (system ? "PROCEDURAL STAR · IMAGINED PLANETS" : "PROCEDURAL STAR")
          : system ? "STAR · IMAGINED PLANETS" : "STAR"}</span>
        <SheetFoldButton name={starDisplayName(catalog, selected)} />
        <button className="icon-button" aria-label="Close star information" onClick={() => useStellarStore.getState().select(null)}>
          <X size={14} />
        </button>
      </div>
      <h2>{starDisplayName(catalog, selected)}</h2>
      <p className="star-designations">{gaia ? (gaiaDetail ? "Measured star · ESA Gaia Data Release 3" : "Measured star · ESA Gaia Data Release 3 · fetching its identifier…")
        : procedural ? `Procedural star in ${procedural.galaxy}: not a catalogued star`
        : starDesignations(catalog, selected).slice(1).join(" · ") || (known && !known.inHyg ? "Exoplanet host, NASA Exoplanet Archive" : "Catalogue star")}</p>
      <dl className="physical-grid star-facts">
        {facts.map((fact) => (
          <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>
        ))}
      </dl>
      {members.length > 0 && (
        <p className="star-system">
          Multiple-star system with{" "}
          {members.slice(0, 4).map((index, position) => (
            <span key={index}>
              {position > 0 && ", "}
              <button className="text-link" onClick={() => useStellarStore.getState().select(index)}>{starDisplayName(catalog, index)}</button>
            </span>
          ))}
        </p>
      )}
      {system && <PlanetList system={system} procedural={!!procedural} />}
      {!known && !sun && !system && (
        <p className="imagined-note">
          {imagine
            ? "No planets are known around this star, and none are imagined for it: it is too massive to be a likely planet host, or a close companion star leaves no stable orbits."
            : "No planets are known around this star."}
          {!imagine && " "}
          {!imagine && (
            <button className="text-link" onClick={() => useStellarStore.getState().setImaginedPlanets(true)}>
              <Sparkles size={12} aria-hidden="true" /> Imagine its planets
            </button>
          )}
        </p>
      )}
      <div className="star-actions">
        <button className="lunar-primary" onClick={() => useStellarStore.getState().flyTo(selected)}>
          <Navigation size={14} /> Fly to {sun ? "the Sun" : system ? "this system" : "this star"}
        </button>
        {sun && (
          <button className="lunar-primary" onClick={() => {
            useExplorationStore.getState().selectObject("sun");
            useExplorationStore.getState().setViewMode("exploration");
          }}>
            <Orbit size={14} /> Enter the Solar System
          </button>
        )}
      </div>
      <p className="star-provenance">
        {gaia ? gaiaProvenance(gaia) : procedural ? `Generated by this explorer from an illustrative model of ${procedural.galaxy}: where it is follows the galaxy's map of arms, bar and bulge, and what it is follows a model stellar population (initial mass function, ages and simple stellar evolution). It is a plausible star, not an observed one, and the same star appears in the same place every visit. Its designation is this explorer's own.`
          : known && !known.inHyg
          ? `Position from RA, Dec and distance in the ${catalog.exoplanets?.source ?? "NASA Exoplanet Archive"}; absolute magnitude ${MAGNITUDE_FROM[known.magnitudeFrom ?? "V"]}.`
          : `Position and magnitude from the ${catalog.attribution} (${catalog.license}); distances from parallax, epoch J2000.`}
        {known && !known.solarSystem && " Stellar temperature, radius and mass from the NASA Exoplanet Archive."}
        {!sun && !known && !procedural && !gaia && " Temperature, luminosity and radius are estimates from catalogue colour and magnitude."}
      </p>
    </section>
  );
}
