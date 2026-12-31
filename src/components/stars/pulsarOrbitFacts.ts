import type { BinaryModel } from "../../data/deep/pulsarOrbit";
import { companionText, type Pulsar } from "../../data/deep/pulsars";
import type { Fact } from "./deepPanel";
import { formatNumber, periodText } from "./format";

const SOLAR_RADIUS_KM = 695_700;
const AU_KM = 149_597_870.7;
const SECONDS_PER_YEAR = 365.25 * 86_400;
const UNIVERSE_AGE_YEARS = 13.8e9;

/** "1.95 million km (2.8 solar radii)", "2.6 AU". */
export function orbitSizeText(km: number): string {
  if (km < 1e6) return `${Number(km.toPrecision(3)).toLocaleString("en-US")} km (${formatNumber(km / SOLAR_RADIUS_KM, 2)} solar radii)`;
  if (km < 0.1 * AU_KM) return `${formatNumber(km / 1e6, km < 1e7 ? 2 : 1)} million km (${formatNumber(km / SOLAR_RADIUS_KM, 1)} solar radii)`;
  return `${formatNumber(km / AU_KM, 2)} AU`;
}

function yearsText(years: number): string {
  if (years >= 1e9) return `${formatNumber(years / 1e9, 1)} billion years`;
  if (years >= 1e6) return `${formatNumber(years / 1e6, years < 1e7 ? 1 : 0)} million years`;
  return `${Math.round(years).toLocaleString("en-US")} years`;
}

function massText(model: BinaryModel): string {
  const mass = model.companionMassSolar;
  const value = mass < 0.01 ? `${formatNumber(mass / 3.003e-6, 2)} Earth masses` : `${formatNumber(mass, mass < 0.1 ? 3 : 2)} solar masses`;
  if (model.companionMassFrom === "measured") return `${value} (measured)`;
  if (model.companionMassFrom === "periastron advance")
    return `${value}: the periastron advance gives the pair's total mass by general relativity, and the pulsar is taken as 1.4`;
  return model.inclinationFrom === "measured"
    ? `about ${value}, from the orbit and its measured tilt, for a 1.4 solar-mass pulsar`
    : `about ${value}, from the orbit for a 1.4 solar-mass pulsar and a 60° tilt (the typical case)`;
}

const TILT_FROM: Record<BinaryModel["inclinationFrom"], string> = {
  measured: "measured",
  masses: "from the masses",
  assumed: "assumed: the typical tilt for a randomly oriented orbit",
};

/** The orbit's facts for the pulsar panel, from the timing elements and what follows from them. */
export function orbitFacts(pulsar: Pulsar, model: BinaryModel): Fact[] {
  const { elements } = model;
  const companion = companionText(pulsar) ?? model.companion;
  const e = elements.eccentricity;
  const shape = e < 1e-3 ? "nearly circular" : `eccentricity ${formatNumber(e, e < 0.1 ? 4 : 3)}`;
  // Inclinations past 90° are the same tilt, with the orbit turning the other way on our sky.
  const tilt = Math.min(model.inclinationDeg, 180 - model.inclinationDeg);
  const view = tilt > 85 ? "; we see it edge-on" : tilt < 10 ? "; we see it nearly face-on" : "";
  const facts: Fact[] = [
    { label: "Orbit", value: `Around ${companion} every ${periodText(elements.periodDays)} (${shape}), ${orbitSizeText(model.separationKm)} apart on average` },
    { label: "Companion", value: massText(model) },
    {
      label: "Orbit's tilt",
      value: `${formatNumber(tilt, 1)}° from face-on (${TILT_FROM[model.inclinationFrom]})${view}; ${model.nodeDeg !== null
        ? "its orientation on the sky is measured" : "how it is turned around our line of sight is not known"}`,
    },
  ];
  const advance = elements.periastronAdvanceDegPerYear;
  if (advance !== null && advance > 0)
    facts.push({
      label: "Periastron advance",
      value: `${formatNumber(advance, advance < 0.1 ? 4 : 3)}° a year${model.companion === "neutron star" ? ", as general relativity predicts" : ""}`,
    });
  const pbdot = elements.periodDerivative;
  if (pbdot !== null && pbdot !== 0) {
    const change = Math.abs(pbdot) * SECONDS_PER_YEAR * 1e6;
    facts.push({
      label: "Orbital period",
      value: `${pbdot < 0 ? "Shrinks" : "Grows"} by ${formatNumber(change, 2)} µs a year${pbdot < 0 && model.companion === "neutron star"
        ? ", as gravitational waves carry energy away" : " (measured; motion and acceleration in the Galaxy add to it)"}`,
    });
  }
  if (model.mergerYears !== null && model.mergerYears < UNIVERSE_AGE_YEARS)
    facts.push({ label: "Merger", value: `In about ${yearsText(model.mergerYears)}, as gravitational waves draw the two together (estimate)` });
  if (!model.phaseKnown) facts.push({ label: "Orbital phase", value: "Not in the catalogue: where the companion is along its orbit is not known" });
  return facts;
}
