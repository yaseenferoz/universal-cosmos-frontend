import { Navigation, Orbit, X } from "lucide-react";
import { deepDisplayName } from "../../data/deep/deepSky";
import { starDisplayName } from "../../data/stars/starCatalog";
import { stellarTarget } from "../../engine/hud/targetChannel";
import { systemFor } from "../../engine/stars/imaginedSystems";
import { apparentMagnitude } from "../../engine/stars/stellarPhysics";
import { useExplorationStore } from "../../stores/explorationStore";
import { useStellarStore } from "../../stores/stellarStore";
import { useDeepSkyCatalog } from "../stars/useDeepSkyCatalog";
import { useStarCatalog } from "../stars/useStarCatalog";
import { rangePcText } from "./telemetry";
import { TargetReticle, type Readout, type RingAction } from "./TargetReticle";

/**
 * The star map's reticle on the selected star, planet or deep-sky object. The range is the camera's
 * true distance (engine telemetry, every 300 ms); for a star, also its apparent magnitude from here.
 */
export function StellarTarget() {
  const selected = useStellarStore((s) => s.selected);
  const selectedPlanet = useStellarStore((s) => s.selectedPlanet);
  const selectedDeep = useStellarStore((s) => s.selectedDeep);
  const imagine = useStellarStore((s) => s.imaginedPlanets);
  const rangePc = useStellarStore((s) => s.telemetry?.targetRangePc ?? null);
  const catalog = useStarCatalog();
  const deepCatalog = useDeepSkyCatalog();
  const stellar = useStellarStore.getState();

  if (selectedDeep) {
    const ref = selectedDeep;
    const actions: RingAction[] = [
      { id: "fly", label: "Fly to", icon: Navigation, run: () => stellar.flyToDeep(ref) },
      { id: "release", label: "Release", icon: X, title: "Clear the selection", run: () => stellar.selectDeep(null) },
    ];
    const readouts: Readout[] = rangePc !== null ? [{ label: "RNG", value: rangePcText(rangePc) }] : [];
    return <TargetReticle channel={stellarTarget} targetKey={`deep:${ref.kind}:${ref.index}`} name={deepDisplayName(deepCatalog, ref)}
      readouts={readouts} actions={actions} />;
  }
  if (!catalog || selected === null) return null;
  const star = selected;
  const planet = selectedPlanet !== null ? systemFor(catalog, star, imagine)?.planets[selectedPlanet] : undefined;
  const name = planet?.name ?? starDisplayName(catalog, star);
  const readouts: Readout[] = [];
  if (rangePc !== null) {
    readouts.push({ label: "RNG", value: rangePcText(rangePc) });
    if (!planet && rangePc > 0) readouts.push({ label: "MAG", value: apparentMagnitude(catalog.absMag[star], rangePc).toFixed(2) });
  }
  const actions: RingAction[] = [
    { id: "fly", label: "Fly to", icon: Navigation, run: () => stellar.flyTo(star, planet ? selectedPlanet : null) },
  ];
  if (star === 0 && !planet)
    actions.push({
      id: "enter", label: "Solar System", icon: Orbit, title: "Enter the Solar System view",
      run: () => {
        useExplorationStore.getState().selectObject("sun");
        useExplorationStore.getState().setViewMode("exploration");
      },
    });
  actions.push({ id: "release", label: "Release", icon: X, title: "Clear the selection", run: () => stellar.select(null) });
  return <TargetReticle channel={stellarTarget} targetKey={`star:${star}:${selectedPlanet ?? ""}`} name={name} readouts={readouts} actions={actions} />;
}
