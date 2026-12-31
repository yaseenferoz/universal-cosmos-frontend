import { useEffect, useLayoutEffect, useRef } from "react";
import type { StellarEngine } from "../../engine/stars/StellarEngine";
import { loadDeepSky } from "../../data/deep/deepSky";
import { loadStarCatalog } from "../../data/stars/starCatalog";
import { loadStarMotion } from "../../data/stars/starMotion";
import { systemCensus } from "../../data/stars/systemCensus";
import { useExplorationStore } from "../../stores/explorationStore";
import { useLunarStore } from "../../stores/lunarStore";
import { STAR_MOTION_RATE, TIME_RATES, timeRateDays, useStellarStore } from "../../stores/stellarStore";
import { returnToSolarSystem, visitSolarBody } from "../../stores/spaceTransitions";
import { useStarMapLinks } from "./starMapLinks";

/**
 * Mounts the interstellar engine; React only sends commands and receives throttled telemetry.
 * `active` false keeps it paused and hidden while the Solar System view has the screen.
 */
export function StellarViewport({ active = true }: { active?: boolean }) {
  const container = useRef<HTMLDivElement>(null);
  useStarMapLinks();
  const engineRef = useRef<StellarEngine | null>(null);
  const activeRef = useRef(active);
  // Before paint: the container is visible again (or hidden) when the engine resumes (or pauses).
  useLayoutEffect(() => {
    activeRef.current = active;
    engineRef.current?.setSuspended(!active);
    if (!active) useLunarStore.getState().resetSession();
  }, [active]);
  useEffect(() => {
    const element = container.current;
    if (!element) return;
    let engine: StellarEngine | undefined;
    let unsubscribe: (() => void) | undefined;
    let unsubscribeQuality: (() => void) | undefined;
    let unsubscribeDescent: (() => void) | undefined;
    let cancelled = false;
    // A new engine starts without the stars' motions (attached again from the cached file when needed).
    useStellarStore.setState({ status: "loading", error: null, telemetry: null, deepStatus: "loading", starMotion: "idle" });
    // Galaxies and nebulae load alongside; the star map does not wait for them.
    const deepSky = loadDeepSky();
    Promise.all([import("../../engine/stars/StellarEngine"), loadStarCatalog()])
      .then(([module, catalog]) => {
        if (cancelled) return;
        engine = new module.StellarEngine(element, {
          catalog,
          quality: useExplorationStore.getState().quality,
          onSelect: (index, planet) => useStellarStore.getState().select(index, planet),
          onSelectDeep: (ref) => useStellarStore.getState().selectDeep(ref),
          onTelemetry: (telemetry) => { if (!cancelled) useStellarStore.setState({ telemetry }); },
          onDescentTelemetry: (telemetry) => { if (!cancelled) useLunarStore.setState({ telemetry }); },
          onReady: () => { if (!cancelled) useStellarStore.setState({ status: "ready" }); },
          onEnterSolarSystem: returnToSolarSystem,
          onVisitSolarBody: visitSolarBody,
        });
        engineRef.current = engine;
        engine.setSuspended(!activeRef.current);
        // Built ahead of a hand-over: summarise now (cached), not in the panels' first render then.
        window.setTimeout(() => { if (!cancelled) systemCensus(catalog); }, 0);
        if (import.meta.env.DEV) Reflect.set(window, "__stellar", engine);
        const state = useStellarStore.getState();
        engine.setMagnitudeLimit(state.magnitudeLimit);
        engine.setHostMarkers(state.showPlanetHosts);
        engine.setImaginedPlanets(state.imaginedPlanets);
        engine.setBlackHoleDisks(state.blackHoleDisks);
        engine.setPulsarsShown(state.pulsarsShown);
        engine.setInferredWeb(state.inferredWeb);
        engine.setTimeRate(timeRateDays(state.timeRate, state.timeReverse));
        // The stars' motions (1.4 MB) load once a rate fast enough to see them is chosen.
        const wantStarMotion = (rate: number) => {
          if (TIME_RATES[rate].daysPerSecond < STAR_MOTION_RATE || useStellarStore.getState().starMotion !== "idle") return;
          useStellarStore.setState({ starMotion: "loading" });
          loadStarMotion()
            .then((motion) => {
              if (cancelled || !engine) return;
              engine.setStarMotion(motion);
              useStellarStore.setState({ starMotion: "ready" });
            })
            .catch((reason: unknown) => {
              if (cancelled) return;
              console.warn("Star motions unavailable:", reason);
              useStellarStore.setState({ starMotion: "error" });
            });
        };
        wantStarMotion(state.timeRate);
        engine.select(state.selected, state.selectedPlanet);
        engine.selectDeep(state.selectedDeep);
        // Arrived from the Solar System view before this engine existed.
        if (state.entry) {
          engine.enterFromSolarSystem(state.entry.handoff, state.entry.star);
          useStellarStore.setState({ entry: null });
        }
        // A deep-sky flight requested before the view opened (e.g. from the navigation rail).
        if (state.deepFlyTarget) {
          engine.flyToDeep(state.deepFlyTarget.ref, state.deepFlyTarget.distancePc);
          useStellarStore.setState({ deepFlyTarget: null });
        }
        deepSky
          .then((catalog) => {
            if (cancelled || !engine) return;
            engine.setDeepSky(catalog);
            useStellarStore.setState({ deepStatus: "ready" });
          })
          .catch((reason: unknown) => {
            if (cancelled) return;
            console.warn("Galaxies and nebulae unavailable:", reason);
            useStellarStore.setState({ deepStatus: "error" });
          });
        unsubscribe = useStellarStore.subscribe((next, previous) => {
          if (!engine) return;
          if (next.selected !== previous.selected || next.selectedPlanet !== previous.selectedPlanet) engine.select(next.selected, next.selectedPlanet);
          if (next.magnitudeLimit !== previous.magnitudeLimit) engine.setMagnitudeLimit(next.magnitudeLimit);
          if (next.showPlanetHosts !== previous.showPlanetHosts) engine.setHostMarkers(next.showPlanetHosts);
          if (next.imaginedPlanets !== previous.imaginedPlanets) engine.setImaginedPlanets(next.imaginedPlanets);
          if (next.blackHoleDisks !== previous.blackHoleDisks) engine.setBlackHoleDisks(next.blackHoleDisks);
          if (next.pulsarsShown !== previous.pulsarsShown) engine.setPulsarsShown(next.pulsarsShown);
          if (next.inferredWeb !== previous.inferredWeb) engine.setInferredWeb(next.inferredWeb);
          if (next.timeRate !== previous.timeRate || next.timeReverse !== previous.timeReverse) {
            engine.setTimeRate(timeRateDays(next.timeRate, next.timeReverse));
            wantStarMotion(next.timeRate);
          }
          if (next.timeResetRequest !== previous.timeResetRequest) engine.resetTime();
          if (next.faceStarRequest !== previous.faceStarRequest) engine.faceStar();
          if (next.dayPhaseRequest && next.dayPhaseRequest !== previous.dayPhaseRequest) engine.showDayPhase(next.dayPhaseRequest.target);
          if (next.flyRequest !== previous.flyRequest && next.flyTarget !== null) engine.flyTo(next.flyTarget.star, next.flyTarget.planet);
          if (next.selectedDeep !== previous.selectedDeep) engine.selectDeep(next.selectedDeep);
          if (next.entry && next.entry !== previous.entry) {
            engine.enterFromSolarSystem(next.entry.handoff, next.entry.star);
            useStellarStore.setState({ entry: null });
          }
          if (next.deepFlyRequest !== previous.deepFlyRequest && next.deepFlyTarget !== null) {
            engine.flyToDeep(next.deepFlyTarget.ref, next.deepFlyTarget.distancePc);
            useStellarStore.setState({ deepFlyTarget: null });
          }
        });
        engine.setEyeHeight(useLunarStore.getState().eyeHeightM);
        // Descent commands share the Solar System's store (one exploration at a time).
        unsubscribeDescent = useLunarStore.subscribe((next, previous) => {
          // The Solar System view shares this store; only the view on screen answers it.
          if (!engine || !activeRef.current) return;
          if (next.descentRequest !== previous.descentRequest) engine.beginDescent();
          if (next.returnRequest !== previous.returnRequest) engine.returnFromSurface();
          if (next.skipRequest !== previous.skipRequest) engine.skipDescent();
          if (next.eyeHeightM !== previous.eyeHeightM) engine.setEyeHeight(next.eyeHeightM);
          if (next.movement !== previous.movement) engine.setSurfaceMovement(next.movement.forward, next.movement.right);
        });
        unsubscribeQuality = useExplorationStore.subscribe((next, previous) => {
          if (engine && next.quality !== previous.quality) engine.setQuality(next.quality);
        });
      })
      .catch((reason: unknown) => {
        if (!cancelled) useStellarStore.setState({ status: "error", error: reason instanceof Error ? reason.message : String(reason) });
      });
    return () => {
      cancelled = true;
      unsubscribe?.();
      unsubscribeQuality?.();
      unsubscribeDescent?.();
      engine?.dispose();
      engineRef.current = null;
      useLunarStore.getState().resetSession();
      if (import.meta.env.DEV) Reflect.deleteProperty(window, "__stellar");
    };
  }, []);
  return <div ref={container} className="universe-viewport" role="region" aria-label="Interstellar exploration viewport" hidden={!active} />;
}
