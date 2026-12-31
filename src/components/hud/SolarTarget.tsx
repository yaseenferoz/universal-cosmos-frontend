import { ArrowDown, Crosshair, Eclipse, Info, Move3D, RotateCcw, Satellite, Sparkles, Sun, Sunrise, Telescope } from "lucide-react";
import { environmentFor } from "../../data/planetaryEnvironments";
import { solarTarget } from "../../engine/hud/targetChannel";
import { useExplorationStore } from "../../stores/explorationStore";
import { useLunarStore } from "../../stores/lunarStore";
import { useRenderingStore } from "../../stores/renderingStore";
import { useRingStore } from "../../stores/ringStore";
import { useStationStore } from "../../stores/stationStore";
import { useEclipseStore } from "../../stores/eclipseStore";
import { useSkyStore } from "../../stores/skyStore";
import { angularSizeText, lightTimeText, rangeKmText } from "./telemetry";
import { TargetReticle, type Readout, type RingAction } from "./TargetReticle";

/** Below this radius a target is a craft or a small body: its range is to the centre, not an altitude. */
const ALTITUDE_MIN_RADIUS_KM = 50;

/**
 * The Solar System view's reticle (Exploration, physical scale). Readouts come from the engine's
 * 400 ms telemetry: altitude (or range), apparent diameter and the modeled distance from the Sun.
 * Every ring action is one the panels already offer, sent through the same stores.
 */
export function SolarTarget() {
  const selected = useExplorationStore((s) => s.selectedId);
  const objects = useExplorationStore((s) => s.objects);
  const mode = useExplorationStore((s) => s.viewMode);
  const ready = useExplorationStore((s) => s.status === "ready");
  const informationOpen = useExplorationStore((s) => s.informationOpen);
  const cameraMode = useExplorationStore((s) => s.cameraMode);
  const rangeKm = useExplorationStore((s) => s.targetRangeKm);
  const sunKm = useExplorationStore((s) => s.targetSunKm);
  const phase = useLunarStore((s) => s.telemetry.phase);
  const inRings = useRingStore((s) => s.telemetry.phase !== "outside");
  const body = objects.find((object) => object.id === selected);
  if (!body || mode !== "exploration" || !ready || !["orbit", "error"].includes(phase) || inRings) return null;

  const readouts: Readout[] = [];
  if (rangeKm !== null) {
    const surface = body.radiusKm >= ALTITUDE_MIN_RADIUS_KM;
    readouts.push(surface
      ? { label: "ALT", value: rangeKmText(Math.max(0, rangeKm - body.radiusKm)) }
      : { label: "RNG", value: rangeKmText(rangeKm) });
    const size = angularSizeText(body.radiusKm, rangeKm);
    if (size && surface) readouts.push({ label: "Ø", value: size });
    if (body.id === "sun") readouts.push({ label: "LT", value: lightTimeText(rangeKm) });
  }
  if (sunKm !== null) readouts.push({ label: "SUN", value: rangeKmText(sunKm) });

  const exploration = useExplorationStore.getState();
  const imaging = useRenderingStore.getState();
  const environment = environmentFor(body.id);
  const actions: RingAction[] = [{
    id: "details", label: informationOpen ? "Hide details" : "Details", icon: Info,
    title: informationOpen ? "Close the object information panel" : "Open the object information panel",
    run: () => exploration.setInformationOpen(!informationOpen),
  }];
  if (body.id === "moon" || environment)
    actions.push({
      id: "descend", label: environment?.mode === "atmosphere" ? "Enter atmosphere" : "Descend", icon: ArrowDown,
      title: `Descend to ${body.name} (reconstructed environment)`,
      run: () => useLunarStore.getState().beginDescent(),
    });
  if (body.id === "saturn")
    actions.push({ id: "rings", label: "Fly into rings", icon: Sparkles, title: "Fly among the ring particles", run: () => useRingStore.getState().visit() });
  if (body.id === "earth" || body.id === "iss")
    actions.push({ id: "iss", label: "Visit ISS", icon: Satellite, run: () => useStationStore.getState().enter() });
  if (body.id === "earth")
    actions.push({
      id: "eclipse", label: "Eclipse 2027", icon: Eclipse, title: "The total solar eclipse of 2 August 2027: the Moon's shadow across Spain, North Africa and Egypt",
      run: () => useEclipseStore.getState().openEclipse(),
    });
  if (body.id === "earth")
    actions.push({
      id: "sky", label: "Sky tonight", icon: Telescope, title: "Stand on Earth and see tonight's real sky: stars, planets, the Moon",
      run: () => useSkyStore.getState().open(),
    });
  if (body.id !== "sun") {
    actions.push({ id: "day-side", label: "Day side", icon: Sunrise, title: "Move around to the illuminated hemisphere", run: imaging.goToDaySide });
    actions.push({ id: "face-sun", label: "Face Sun", icon: Sun, title: "Rotate toward the Sun without moving", run: imaging.lookAtSun });
  }
  actions.push({
    id: "camera", label: cameraMode === "orbit" ? "Free flight" : "Orbit", icon: cameraMode === "orbit" ? Move3D : Crosshair,
    title: cameraMode === "orbit" ? "Switch to free flight" : "Switch to the orbit camera",
    run: () => exploration.setCameraMode(cameraMode === "orbit" ? "free" : "orbit"),
  });
  actions.push({ id: "reset", label: "Reset view", icon: RotateCcw, title: "Return to the default orbital view", run: exploration.resetView });

  return <TargetReticle channel={solarTarget} targetKey={body.id} name={body.name} readouts={readouts} actions={actions} />;
}
