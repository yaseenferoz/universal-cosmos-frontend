import { ArrowLeft, Navigation, Orbit, Radio } from "lucide-react";
import type { DeepSkyCatalog } from "../../data/deep/deepSky";
import {
  association, characteristicAgeYears, companionText, KM_PER_PC, lightCylinderKm, periodDerivative, periodS, PULSAR_DISTANCE_LABEL, PULSAR_KIND_LABEL,
  NEUTRON_STAR_RADIUS_KM, spinDownSolarLuminosities, spinSlowdown, surfaceFieldGauss, type Pulsar,
} from "../../data/deep/pulsars";
import { NEUTRON_STAR_MASS_SOLAR, pulsarGeometry, RADIO_QUIET_MISS_DEG, type BeamWidthSource, type PulsarGeometry } from "../../data/deep/pulsarGeometry";
import { binaryModel, orbitViewKm } from "../../data/deep/pulsarOrbit";
import { useStellarStore } from "../../stores/stellarStore";
import { Facts, Panel, type Fact } from "./deepPanel";
import { distanceText, formatNumber, periodText } from "./format";
import { orbitFacts } from "./pulsarOrbitFacts";

const SUPERSCRIPT: Record<string, string> = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
const EARTH_FIELD_GAUSS = 0.5;
const SECONDS_PER_YEAR = 365.25 * 86_400;

/** "3.8 × 10¹²". */
function scientific(value: number, digits = 1): string {
  const [mantissa, exponent] = value.toExponential(digits).split("e");
  return `${mantissa} × 10${String(Number(exponent)).split("").map((c) => SUPERSCRIPT[c] ?? c).join("")}`;
}

/** "29.9 turns a second (every 33.4 ms)", "once every 1.34 s". */
function spinText(pulsar: Pulsar): string {
  const p = periodS(pulsar);
  if (pulsar.spinHz >= 1) {
    const every = p < 1 ? `${formatNumber(p * 1000, p < 0.01 ? 3 : 1)} ms` : `${formatNumber(p, 3)} s`;
    return `${formatNumber(pulsar.spinHz, pulsar.spinHz < 100 ? 2 : 1)} turns a second (every ${every})`;
  }
  return `Once every ${formatNumber(p, p < 10 ? 3 : 1)} seconds`;
}

function ageText(years: number): string {
  if (years >= 1e9) return `about ${formatNumber(years / 1e9, 1)} billion years`;
  if (years >= 1e6) return `about ${formatNumber(years / 1e6, 1)} million years`;
  return `about ${Math.round(years).toLocaleString("en-US")} years`;
}

/** Microseconds (or nanoseconds, or picoseconds) a year, for the period's growth. */
function growthText(pdot: number): string {
  const perYear = pdot * SECONDS_PER_YEAR;
  if (perYear >= 1e-6) return `${formatNumber(perYear * 1e6, 2)} µs a year`;
  if (perYear >= 1e-9) return `${formatNumber(perYear * 1e9, 2)} ns a year`;
  return `${formatNumber(perYear * 1e12, 2)} ps a year`;
}

const ASSOCIATIONS: [string, string][] = [["SNR", "Supernova remnant"], ["PWN", "Pulsar wind nebula"], ["GC", "Globular cluster"], ["OC", "Open cluster"]];
const GALAXIES: Record<string, string> = { LMC: "the Large Magellanic Cloud", SMC: "the Small Magellanic Cloud" };

function placeText(pulsar: Pulsar): string | null {
  const parts = ASSOCIATIONS.map(([code, words]) => {
    const name = association(pulsar, code);
    return name ? `${words} ${name}` : null;
  }).filter((part) => part !== null);
  const galaxy = association(pulsar, "EXGAL");
  if (galaxy) parts.push(`In ${GALAXIES[galaxy] ?? galaxy}`);
  return parts.length > 0 ? parts.join(" · ") : null;
}

function distanceFact(pulsar: Pulsar): Fact {
  const kpc = pulsar.distancePc / 1000;
  const range = pulsar.distanceRange ? `; range ${formatNumber(pulsar.distanceRange[0] / 1000, 2)}–${formatNumber(pulsar.distanceRange[1] / 1000, 2)} kpc` : "";
  const parallax = pulsar.parallaxMas ? ` ${formatNumber(pulsar.parallaxMas[0], 3)} ± ${formatNumber(pulsar.parallaxMas[1], 3)} mas` : "";
  return {
    label: "Distance from the Sun",
    value: `${distanceText(pulsar.distancePc)} (${formatNumber(kpc, kpc < 1 ? 3 : 2)} kpc; ${PULSAR_DISTANCE_LABEL[pulsar.distanceMethod]}${parallax}${range})`,
  };
}

const BEAM_SOURCE: Record<BeamWidthSource, string> = {
  Rankin: "Rankin's relation for its period",
  "pulse width": "from its measured pulse width and angles",
  "light cylinder": "capped where emission would reach half the light cylinder",
  "measured angles": "widened until the published angles let it reach us",
};

/** The spin axis, the magnetic axis and the radio beam, as drawn, with what is measured. */
function geometryFacts(pulsar: Pulsar, g: PulsarGeometry): Fact[] {
  const degrees = (value: number) => `${formatNumber(value, value < 10 ? 1 : 0)}°`;
  const spin = g.axisPositionAngleDeg !== null
    ? `${degrees(g.zetaDeg)} from our line of sight, towards position angle ${degrees(g.axisPositionAngleDeg)} on the sky: measured from its X-ray torus (Ng & Romani 2008); which end tilts towards us is not known`
    : `${degrees(g.zetaDeg)} from our line of sight (${pulsar.impactAngleDeg !== null ? "from the measured angles" : g.sweepsSun ? "chosen so the beam meets us" : "assumed"}); its direction around our line of sight is not known`;
  const inclination = Math.min(g.alphaDeg, 180 - g.alphaDeg);
  const facts: Fact[] = [
    { label: "Spin axis", value: spin },
    { label: "Magnetic axis", value: `${degrees(inclination)} from the spin axis (${g.alphaMeasured ? "measured" : "assumed"})${g.radioBeam ? `; a pole passes within ${degrees(g.closestApproachDeg)} of us` : ""}` },
  ];
  if (g.radioBeam) {
    const height = Math.max(0, g.emissionRadiusKm - NEUTRON_STAR_RADIUS_KM);
    const miss = g.sweepsSun ? "" : `; drawn missing us by ${RADIO_QUIET_MISS_DEG}°, as no radio pulses are seen`;
    facts.push({ label: "Radio beam", value: `${degrees(g.rhoDeg)} half-width (${BEAM_SOURCE[g.rhoFrom]}), from about ${formatNumber(height, 0)} km above the surface${miss}` });
  }
  return facts;
}

function PulsarsToggle({ count }: { count: number }) {
  const shown = useStellarStore((state) => state.pulsarsShown);
  return (
    <button className="lunar-primary" aria-pressed={shown} onClick={() => useStellarStore.getState().setPulsarsShown(!shown)}>
      <Radio size={14} /> {shown ? "Hide the other pulsars" : `Mark all ${count.toLocaleString("en-US")} pulsars`}
    </button>
  );
}

/** Measured spin and distance, the standard estimates from them, and how the close-up is drawn. */
export function PulsarInformation({ catalog, index }: { catalog: DeepSkyCatalog; index: number }) {
  const pulsar = catalog.pulsars.pulsars[index];
  if (!pulsar) return null;
  const pdot = periodDerivative(pulsar);
  const age = characteristicAgeYears(pulsar), field = surfaceFieldGauss(pulsar), power = spinDownSolarLuminosities(pulsar);
  const companion = companionText(pulsar);
  const place = placeText(pulsar);
  const seenIn = [pulsar.radioQuiet ? null : "radio", pulsar.highEnergy ? "X-rays or gamma rays" : null].filter(Boolean).join(" and ");
  const slowdown = spinSlowdown(pulsar);
  const binary = binaryModel(pulsar);
  const facts: Fact[] = [
    { label: "Spin", value: spinText(pulsar) },
    ...(pdot !== null ? [{ label: "Slowing down", value: `Its period grows by ${growthText(pdot)} (dP/dt = ${scientific(pdot, 2)})` }] : []),
    distanceFact(pulsar),
    ...(place ? [{ label: "Where", value: place }] : []),
    ...(age !== null ? [{ label: "Characteristic age", value: `${ageText(age)} (P / 2 dP/dt, an estimate)` }] : []),
    ...(field !== null ? [{ label: "Magnetic field", value: `${scientific(field)} gauss at the surface, ${scientific(field / EARTH_FIELD_GAUSS, 0)} × Earth's (dipole estimate)` }] : []),
    ...(power !== null && power > 1e-6 ? [{ label: "Energy shed as it slows", value: `${power >= 1e4 ? scientific(power) : formatNumber(power, power < 1 ? 3 : 1)} × the Sun's luminosity (estimate)` }] : []),
    { label: "Light cylinder", value: `${distanceText(lightCylinderKm(pulsar) / KM_PER_PC)} from the spin axis, where turning with the star would reach the speed of light` },
    ...(pulsar.dispersionMeasure !== null ? [{ label: "Dispersion measure", value: `${formatNumber(pulsar.dispersionMeasure, 2)} pc/cm³ of free electrons along the way` }] : []),
    ...(binary ? orbitFacts(pulsar, binary)
      : pulsar.binaryPeriodDays !== null ? [{ label: "Binary", value: `Orbits ${companion ? `${companion} ` : "a companion "}every ${periodText(pulsar.binaryPeriodDays)}` }] : []),
    ...(pulsar.glitches > 0 ? [{ label: "Glitches", value: `${pulsar.glitches} recorded (sudden spin-ups)` }] : []),
    ...(seenIn ? [{ label: "Pulses seen in", value: seenIn.charAt(0).toUpperCase() + seenIn.slice(1) }] : []),
  ];
  const geometry = pulsarGeometry(pulsar);
  facts.push(...geometryFacts(pulsar, geometry));
  return (
    <Panel eyebrow={PULSAR_KIND_LABEL[pulsar.kind].toUpperCase()} title={pulsar.names[0]} subtitle={pulsar.names.slice(1).join(" · ") || PULSAR_KIND_LABEL[pulsar.kind]}
      label={pulsar.names[0]}>
      {pulsar.note && <p className="star-system">{pulsar.note}</p>}
      <Facts facts={facts} />
      <div className="star-actions">
        <button className="lunar-primary" onClick={() => useStellarStore.getState().flyToDeep({ kind: "pulsar", index })}>
          <Navigation size={14} /> Fly to {pulsar.names[0]}
        </button>
        {binary && (
          <button className="lunar-primary" onClick={() => useStellarStore.getState().flyToDeep({ kind: "pulsar", index }, orbitViewKm(binary) / KM_PER_PC)}>
            <Orbit size={14} /> See its orbit
          </button>
        )}
        <PulsarsToggle count={catalog.pulsars.pulsars.length} />
        <button className="lunar-primary" onClick={() => useStellarStore.getState().flyTo(0)}>
          <ArrowLeft size={14} /> Sun
        </button>
      </div>
      <p className="star-provenance">
        ATNF Pulsar Catalogue {catalog.pulsars.version} (Manchester et al. 2005), retrieved {catalog.pulsars.retrieved}. Spin, its
        slowing and the dispersion measure are measured. Age, field, energy and light cylinder are the standard estimates for a
        spinning magnetic dipole (moment of inertia 10⁴⁵ g cm²).{" "}
        {pulsar.distanceMethod === "model" && "The distance is only as good as the model of free electrons, and can be off by tens of per cent or more. "}
        Up close, the neutron star is drawn {NEUTRON_STAR_RADIUS_KM} km in radius and {NEUTRON_STAR_MASS_SOLAR} solar masses, typical
        measured values. Its gravity bends the light from its surface, computed exactly, so about three-quarters of the surface is in
        view at once. Its polar caps are where the open field lines meet the surface; their glow, and the warmer magnetic poles, are
        illustrative. The field lines are a dipole turning with the star, out to the light cylinder, or to the edge of the view where
        that lies far beyond.{" "}
        {!geometry.radioBeam
          ? "No radio beam is drawn: its X-rays come from its hot surface."
          : <>The radio beams are drawn in false colour, as the glow of radio waves spreading out along the open field lines; the core and
            ring of sub-beams across them are illustrative.{" "}
            {!geometry.sweepsSun && "Its pulses in gamma rays or X-rays come from higher up, in wider beams that are not drawn. "}</>}
        {binary && <>Its companion is drawn where the timing elements put it at the star map's time, on orbits drawn about their centre
          of mass; the companion's size and colour are estimates for its kind.{" "}</>}
        {slowdown > 1 ? `It turns ${slowdown.toLocaleString("en-US")} times slower than measured, so the sweep can be followed.` : "It turns at the measured rate."}
      </p>
    </Panel>
  );
}
