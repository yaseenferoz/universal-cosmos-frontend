import { ArrowLeft, CircleDashed, ExternalLink, Navigation, Orbit } from "lucide-react";
import { schwarzschildRadiusKm, shadowDiameterUas, type BlackHole } from "../../data/deep/blackHoles";
import { MILKY_WAY_REF, type DeepRef, type DeepSkyCatalog } from "../../data/deep/deepSky";
import { galaxyDistancePc } from "../../data/deep/galaxies";
import { useStellarStore } from "../../stores/stellarStore";
import { Facts, Panel, Reference, type Fact } from "./deepPanel";
import { distanceText, formatNumber, periodText } from "./format";

const KM_PER_AU = 149_597_870.7;
const AU_PER_PC = 206_264.806;
/** Close enough to see the S-stars' orbits around Sagittarius A* (parsecs). */
const S_STAR_VIEW_PC = 0.06;
/** A binary's whole orbit in view: this many times its widest separation. */
const BINARY_VIEW = 2.5;

/** Kilometres in words: "28 km", "12.7 million km (0.085 AU)". */
function horizonText(km: number): string {
  if (km < 1e5) return `${formatNumber(km, km < 100 ? 1 : 0)} km`;
  const au = km / KM_PER_AU;
  const words = km >= 1e9 ? `${formatNumber(km / 1e9, 1)} billion km` : `${formatNumber(km / 1e6, 1)} million km`;
  return `${words} (${formatNumber(au, au < 1 ? 3 : 0)} AU)`;
}

function massText(massSolar: number, errorSolar: number): string {
  if (massSolar < 1e3) return `${formatNumber(massSolar, 2)} ± ${formatNumber(errorSolar, 2)} × the Sun`;
  const [scale, word] = massSolar >= 1e9 ? [1e9, "billion"] : [1e6, "million"];
  const digits = massSolar >= 1e9 ? 1 : 2;
  return `${(massSolar / scale).toFixed(digits)} ± ${(errorSolar / scale).toFixed(digits)} ${word} × the Sun`;
}

function distanceFact(hole: BlackHole): Fact {
  const error = hole.distanceErrorPc;
  const precise = hole.distancePc >= 1e6
    ? `${formatNumber(hole.distancePc / 1e6, 1)}${error === null ? "" : ` ± ${formatNumber(error / 1e6, 1)}`} Mpc`
    : `${formatNumber(hole.distancePc, 0)}${error === null ? "" : ` ± ${formatNumber(error, 0)}`} pc`;
  return { label: "Distance from the Sun", value: `${distanceText(hole.distancePc)} (${precise})` };
}

function DiskToggle() {
  const shown = useStellarStore((state) => state.blackHoleDisks);
  return (
    <button className="lunar-primary" aria-pressed={!shown} onClick={() => useStellarStore.getState().setBlackHoleDisks(!shown)}>
      <CircleDashed size={14} /> {shown ? "Hide the glowing disk" : "Show the glowing disk"}
    </button>
  );
}

const BENDING = `The bending of light is computed for a non-rotating black hole of this mass, seen by an observer hovering
  in place (real black holes spin, which changes the shadow by a few per cent). Everything in view is treated as far behind
  it, and light from outside the frame near the shadow's edge is approximated.`;

/** Facts, actions and provenance for a supermassive or stellar-mass black hole. */
export function BlackHoleInformation({ catalog, index }: { catalog: DeepSkyCatalog; index: number }) {
  const hole = catalog.blackHoles.blackHoles[index];
  if (!hole) return null;
  return hole.kind === "stellar" ? <StellarBlackHole hole={hole} index={index} /> : <SupermassiveBlackHole catalog={catalog} hole={hole} index={index} />;
}

function SupermassiveBlackHole({ catalog, hole, index }: { catalog: DeepSkyCatalog; hole: BlackHole; index: number }) {
  const ref: DeepRef = { kind: "black-hole", index };
  const ours = hole.host === "milky-way";
  const hostIndex = ours ? -1 : catalog.galaxies.names.findIndex((names) => names.includes(hole.host));
  const hostRef: DeepRef = ours || hostIndex < 0 ? MILKY_WAY_REF : { kind: "galaxy", index: hostIndex };
  const hostName = ours ? "the Milky Way" : catalog.galaxies.names[hostIndex]?.[0] ?? hole.host;
  const drawnAt = !ours && hostIndex >= 0 ? galaxyDistancePc(catalog.galaxies, hostIndex) : hole.distancePc;
  const s2 = ours ? catalog.blackHoles.sStars.find((star) => star.name === "S2") : undefined;
  // One arcsecond at d parsecs is d astronomical units.
  const auPerArcsec = hole.distancePc;
  const facts: Fact[] = [
    { label: "Mass", value: massText(hole.massSolar, hole.massErrorSolar) },
    { label: "Measured from", value: hole.massMethod },
    distanceFact(hole),
    { label: "Event horizon radius", value: `${horizonText(schwarzschildRadiusKm(hole.massSolar))}, if not spinning` },
    { label: "Shadow seen from Earth", value: `${formatNumber(shadowDiameterUas(hole.massSolar, hole.distancePc), 0)} µas across (predicted)` },
  ];
  if (hole.image)
    facts.push({ label: "Ring imaged", value: `${formatNumber(hole.image.ringUas, 1)} ± ${formatNumber(hole.image.ringErrorUas, 1)} µas (Event Horizon Telescope, ${hole.image.year})` });
  if (ours && catalog.blackHoles.sStars.length > 0)
    facts.push({
      label: "S-star orbits",
      value: `${catalog.blackHoles.sStars.length} measured${s2 ? `; S2 every ${formatNumber(s2.periodYear, 1)} years, ${formatNumber(s2.aArcsec * auPerArcsec * (1 - s2.e), 0)} AU at its closest` : ""}`,
    });
  if (hole.jet)
    facts.push({ label: "Jet", value: `Towards position angle ${hole.jet.positionAngleDeg}° on the sky, ${hole.jet.inclinationDeg}° from our line of sight` });
  return (
    <Panel eyebrow="SUPERMASSIVE BLACK HOLE" title={hole.names[0]} subtitle={[hole.names[1], `centre of ${hostName}`].filter(Boolean).join(" · ")} label={hole.names[0]}>
      <Facts facts={facts} />
      <div className="star-actions">
        <button className="lunar-primary" onClick={() => useStellarStore.getState().flyToDeep(ref)}>
          <Navigation size={14} /> Fly to the shadow
        </button>
        {ours && catalog.blackHoles.sStars.length > 0 && (
          <button className="lunar-primary" onClick={() => useStellarStore.getState().flyToDeep(ref, S_STAR_VIEW_PC)}>
            <Orbit size={14} /> See the S-stars orbit
          </button>
        )}
        {hole.accreting && <DiskToggle />}
        <button className="lunar-primary" onClick={() => useStellarStore.getState().flyToDeep(hostRef, ours ? 60_000 : undefined)}>
          <ArrowLeft size={14} /> {ours ? "Milky Way" : hostName}
        </button>
      </div>
      {hole.image?.url && (
        <p className="star-system">
          <a className="text-link" href={hole.image.url} target="_blank" rel="noopener noreferrer">
            See the Event Horizon Telescope's image ({hole.image.year}) <ExternalLink size={10} aria-hidden="true" />
          </a>
        </p>
      )}
      <p className="star-provenance">
        Mass and distance: <Reference bibcode={hole.massRef} />
        {hole.image && <>; ring: <Reference bibcode={hole.image.ref} /></>}; position: <Reference bibcode={hole.positionRef} />
        {hole.jet && <>; jet: <Reference bibcode={hole.jet.ref} /></>}.
        {!ours && ` Drawn at the centre of ${hostName}, at its catalogued ${formatNumber(drawnAt / 1e6, 1)} Mpc.`}
        {" "}{BENDING}
        {" "}The glowing disk is illustrative: this black hole is fed by hot, faint gas (what the radio images show), not a bright
        disk like this. The disk's light is bent, and shifted by gravity and by its orbital motion, as computed;
        {hole.jet ? " it is drawn with the spin along the jet." : " it is tilted like the disk of young stars around it, as its real tilt is unknown."}
        {hole.jet && " The jet follows its measured direction and widening; its brightness is illustrative."}
        {ours
          ? <> The S-stars follow their measured orbits (<Reference bibcode={catalog.blackHoles.sStarRef} />; Kepler orbits, without
            their small relativistic precession); their colours and brightness are estimated from infrared magnitudes. Use the
            time control to watch them move. The other stars around it are a statistical sample of the nuclear star cluster
            (mass and profile from Schödel et al. 2014 and Gallego-Cano et al. 2018), not real stars.</>
          : " The stars around it are a statistical sample of an old galaxy core, not real stars."}
      </p>
    </Panel>
  );
}

function StellarBlackHole({ hole, index }: { hole: BlackHole; index: number }) {
  const ref: DeepRef = { kind: "black-hole", index };
  const { companion, orbit } = hole;
  const facts: Fact[] = [
    { label: "Mass", value: massText(hole.massSolar, hole.massErrorSolar) },
    { label: "Measured from", value: hole.massMethod },
    distanceFact(hole),
    { label: "Event horizon radius", value: `${horizonText(schwarzschildRadiusKm(hole.massSolar))}, if not spinning` },
  ];
  if (companion && orbit) {
    facts.push({
      label: "Companion star",
      value: `${companion.name}: ${companion.kind}, ${formatNumber(companion.massSolar, 2)} × the Sun's mass, ${formatNumber(companion.radiusSolar, 2)} × its size, ${formatNumber(companion.temperatureK, 0)} K`,
    });
    facts.push({
      label: "Orbit",
      value: `Every ${periodText(orbit.periodDays)}; ${formatNumber(orbit.aAu * (1 - orbit.e), 2)}–${formatNumber(orbit.aAu * (1 + orbit.e), 2)} AU apart`,
    });
  }
  const orbitView = orbit ? (BINARY_VIEW * orbit.aAu * (1 + orbit.e)) / AU_PER_PC : null;
  return (
    <Panel eyebrow="STELLAR-MASS BLACK HOLE" title={hole.names[0]} subtitle={[hole.names[1], "in the Milky Way"].join(" · ")} label={hole.names[0]}>
      <Facts facts={facts} />
      <div className="star-actions">
        <button className="lunar-primary" onClick={() => useStellarStore.getState().flyToDeep(ref)}>
          <Navigation size={14} /> Fly to the black hole
        </button>
        {orbitView !== null && (
          <button className="lunar-primary" onClick={() => useStellarStore.getState().flyToDeep(ref, orbitView)}>
            <Orbit size={14} /> See its companion's orbit
          </button>
        )}
        {hole.accreting && <DiskToggle />}
        <button className="lunar-primary" onClick={() => useStellarStore.getState().flyToDeep(MILKY_WAY_REF, 60_000)}>
          <ArrowLeft size={14} /> Milky Way
        </button>
      </div>
      <p className="star-provenance">
        Mass, distance and orbit: <Reference bibcode={hole.massRef} />; position: Gaia DR3 (<Reference bibcode={hole.positionRef} />).
        {companion && orbit && (orbit.tPeriJd !== null
          ? " The companion follows its measured orbit (a Kepler orbit, drawn relative to the black hole); use the time control to watch it."
          : " The companion's orbit has its measured size, shape and tilt, but where the star is along it is not tracked here.")}
        {companion && " Its brightness is its own up close and, from the Sun, as measured (dust included)."}
        {" "}{BENDING}
        {hole.accreting
          ? " The glowing disk is illustrative: gas pulled from the companion forms a disk that shines in X-rays. It is drawn in the plane of the orbit, its light bent and shifted as computed."
          : " Nothing is falling in, so it gives off no light at all: it was found only from the wobble of its companion."}
        {companion?.replacesHip ? ` ${companion.name} is drawn at this distance; the Hipparcos catalogue had placed it much closer.` : ""}
      </p>
    </Panel>
  );
}
