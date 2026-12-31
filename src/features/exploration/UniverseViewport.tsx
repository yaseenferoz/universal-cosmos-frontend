import { useEffect, useLayoutEffect, useRef } from "react";
import type { UniverseEngine } from "../../engine/core/UniverseEngine";
import { loadStarCatalog } from "../../data/stars/starCatalog";
import { celestialService } from "../../services/api";
import { useExplorationStore } from "../../stores/explorationStore";
import { useLunarStore } from "../../stores/lunarStore";
import { useRingStore } from "../../stores/ringStore";
import { useRenderingStore } from "../../stores/renderingStore";
import { useEclipseStore } from "../../stores/eclipseStore";
import { leaveSolarSystem, travelToStar } from "../../stores/spaceTransitions";
import { daysSinceModelEpoch } from "../../utils/simulationTime";
import { KEEP_HIDDEN_VIEWS } from "../viewRetention";
import { loadStarMode } from "../lazyViews";

/**
 * How far zoomed out towards the Solar System view's outer limit (about 67 AU) the star map is
 * prepared: 1 %, about 0.7 AU. Zoom is exponential, so this is roughly 20 wheel notches early.
 */
const PREBUILD_PROXIMITY = 0.01;

/**
 * The engine, not React, owns frame-by-frame state. This bridge only sends commands.
 * `active` false keeps the engine paused and hidden while the star map has the screen.
 */
export function UniverseViewport({ active = true }: { active?: boolean }) {
  const container = useRef<HTMLDivElement>(null);
  const engineRef = useRef<UniverseEngine | null>(null);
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
    const controller = new AbortController();
    let engine: UniverseEngine | undefined;
    let unsubscribe: (() => void) | undefined;
    let unsubscribeLunar: (() => void) | undefined;
    let unsubscribeRings: (() => void) | undefined;
    let unsubscribeRendering: (() => void) | undefined;
    let unsubscribeEclipse: (() => void) | undefined;
    let starsRequested = false;
    // The real star catalogue: for picking stars in the sky and for the star map beyond the edge.
    const needStars = () => {
      if (starsRequested) return;
      starsRequested = true;
      void import("../../engine/stars/StellarEngine").catch(() => undefined);
      void loadStarMode().catch(() => undefined);
      loadStarCatalog()
        .then((catalog) => {
          if (!controller.signal.aborted) engine?.setStarCatalog(catalog);
        })
        .catch(() => {
          starsRequested = false;
        });
    };
    // Build the star map ahead, hidden (desktop, not Low quality), so leaving for it is instant.
    const prepareStarMap = () => {
      needStars();
      const exploration = useExplorationStore.getState();
      if (KEEP_HIDDEN_VIEWS && exploration.quality !== "low" && !exploration.starsWarm)
        useExplorationStore.setState({ starsWarm: true });
    };
    useLunarStore.getState().resetSession();
    useRenderingStore.setState({ diagnostics: null });
    useExplorationStore.setState({ status: "loading", error: null });
    const fail = (reason: unknown) => {
      if (controller.signal.aborted) return;
      useExplorationStore.setState({
        status: "error",
        error: reason instanceof Error ? reason.message : String(reason),
      });
    };
    Promise.all([
      import("../../engine/core/UniverseEngine"),
      celestialService.getObjects({ signal: controller.signal }),
      celestialService.getSystem("solar", { signal: controller.signal }),
    ])
      .then(([module, objects, system]) => {
        if (controller.signal.aborted) return;
        if (
          !system.objectIds.every((id) =>
            objects.some((object) => object.id === id),
          )
        )
          throw new Error(
            "The Solar System catalog is incomplete. Check the data source.",
          );
        useExplorationStore.setState({
          objects,
          simulationEpoch: system.visualizationEpoch,
          // A station visit temporarily unmounts this engine. Preserve its UTC clock on return.
          simulationDays: useExplorationStore.getState().objects.length === 0
            ? daysSinceModelEpoch(Date.now(), system.visualizationEpoch)
            : useExplorationStore.getState().simulationDays,
        });
        engine = new module.UniverseEngine(element, {
          objects,
          simulationEpoch: system.visualizationEpoch,
          onSelect: (id) => useExplorationStore.getState().selectObject(id),
          onEarthPoint: (latDeg, lonDeg) => useEclipseStore.getState().choosePoint(latDeg, lonDeg),
          onTelemetry: (telemetry) => {
            useExplorationStore.setState({
              simulationDays: telemetry.simulationDays,
              fps: telemetry.fps,
              cameraDistance: telemetry.cameraDistance,
              targetRangeKm: telemetry.targetRangeKm,
              targetSunKm: telemetry.targetSunKm,
              effectiveQuality: telemetry.quality,
              atOuterEdge: telemetry.atOuterEdge,
            });
            // Zooming out: build the star map ahead, hidden, so leaving is instant even when
            // the zoom does not pause at the edge.
            if (!telemetry.atOuterEdge && telemetry.outwardProximity < PREBUILD_PROXIMITY) return;
            prepareStarMap();
          },
          onLeaveSolarSystem: leaveSolarSystem,
          onTravelToStar: travelToStar,
          onNeedStars: needStars,
          onPrepareStarMap: prepareStarMap,
          onReady: () => {
            if (!controller.signal.aborted)
              useExplorationStore.setState({ status: "ready" });
          },
          onError: fail,
          onLunarTelemetry: (telemetry) => {
            if (!controller.signal.aborted)
              useLunarStore.setState({ telemetry });
          },
          onRingTelemetry: (telemetry) => {
            if (!controller.signal.aborted)
              useRingStore.setState({ telemetry });
          },
          onSolarTelemetry: (telemetry) => {
            if (!controller.signal.aborted)
              useRenderingStore.setState({ telemetry });
          },
          onDiagnostics: (diagnostics) => {
            if (!controller.signal.aborted)
              useRenderingStore.setState({ diagnostics });
          },
          onAssetStatus: (imageryStatus) => {
            if (!controller.signal.aborted)
              useExplorationStore.setState({ imageryStatus });
          },
        });
        // Development-only handle for browser-driven diagnostics; stripped from production builds.
        if (import.meta.env.DEV) Reflect.set(window, "__engine", engine);
        engineRef.current = engine;
        const initial = useExplorationStore.getState();
        engine.setPlayback(initial.playing, initial.speed);
        engine.setTime(initial.simulationDays);
        engine.setQuality(initial.quality);
        engine.setStarDensity(initial.starDensity);
        engine.setOrbitsVisible(initial.showOrbits);
        engine.setLabelsVisible(initial.showLabels);
        // Star mode unmounts this engine; it never receives the "stars" mode.
        engine.setViewMode(initial.viewMode === "stars" ? "exploration" : initial.viewMode);
        if (!initial.solarArrival && initial.viewMode === "exploration" && initial.selectedId)
          engine.focusObject(initial.selectedId, true);
        engine.setSuspended(!activeRef.current);
        engine.setCameraMode(initial.cameraMode);
        engine.setObserverEyeHeight(useLunarStore.getState().eyeHeightM);
        engine.setSurfacePhotoEnabled(useLunarStore.getState().photoEnabled);
        // After the camera mode, which cancels flights: an arrival may fly on to its target.
        if (initial.solarArrival) {
          engine.arriveFromStars(initial.solarArrival.handoff, initial.solarArrival.target);
          useExplorationStore.setState({ solarArrival: null });
        }
        // The eclipse path on the globe, and a camera on the chosen place (eclipseStore).
        const lookDown = ({ viewTarget, viewFraming }: { viewTarget: { latDeg: number; lonDeg: number }; viewFraming: number }) => {
          if (!engine) return;
          const mode = useExplorationStore.getState().cameraMode;
          useExplorationStore.getState().setCameraMode("orbit");
          if (!engine.viewEarthPoint(viewTarget.latDeg, viewTarget.lonDeg, viewFraming)) useExplorationStore.getState().setCameraMode(mode);
        };
        const eclipse = useEclipseStore.getState();
        engine.setEclipseOverlay(eclipse.open);
        engine.setEclipsePlace(eclipse.observer);
        engine.setEclipsePicking(eclipse.picking);
        if (eclipse.open) lookDown(eclipse);
        unsubscribeEclipse = useEclipseStore.subscribe((state, previous) => {
          if (!engine) return;
          if (state.open !== previous.open) engine.setEclipseOverlay(state.open);
          if (state.observer !== previous.observer) engine.setEclipsePlace(state.observer);
          if (state.picking !== previous.picking || state.open !== previous.open) engine.setEclipsePicking(state.picking);
          if (state.viewRequest !== previous.viewRequest && activeRef.current) lookDown(state);
        });
        const imaging = useRenderingStore.getState();
        engine.setAutomaticExposure(imaging.automaticExposure);
        engine.setExposureEv(imaging.exposureEv);
        engine.setSolarCorona(imaging.corona);
        engine.setSolarFilter(imaging.solarFilter);
        engine.setBloomStrength(imaging.bloomStrength);
        engine.setDiagnosticsEnabled(imaging.diagnosticsEnabled);
        unsubscribeRendering = useRenderingStore.subscribe(
          (state, previous) => {
            if (!engine) return;
            if (state.automaticExposure !== previous.automaticExposure)
              engine.setAutomaticExposure(state.automaticExposure);
            if (state.exposureEv !== previous.exposureEv)
              engine.setExposureEv(state.exposureEv);
            if (state.corona !== previous.corona)
              engine.setSolarCorona(state.corona);
            if (state.solarFilter !== previous.solarFilter)
              engine.setSolarFilter(state.solarFilter);
            if (state.bloomStrength !== previous.bloomStrength)
              engine.setBloomStrength(state.bloomStrength);
            if (state.diagnosticsEnabled !== previous.diagnosticsEnabled)
              engine.setDiagnosticsEnabled(state.diagnosticsEnabled);
            if (state.lookAtSunRequest !== previous.lookAtSunRequest) {
              // On a surface the walking camera turns; the orbit camera mode is untouched.
              if (engine.isOnSurface) engine.lookAtSun();
              else {
                const mode = useExplorationStore.getState().cameraMode;
                useExplorationStore.getState().setCameraMode("free");
                if (!engine.lookAtSun()) useExplorationStore.getState().setCameraMode(mode);
              }
            }
            if (state.lookAtParentRequest !== previous.lookAtParentRequest) engine.lookAtParent();
            if (state.daylightRequest !== previous.daylightRequest && engine.skipToSurfaceDaylight()) {
              const exploration = useExplorationStore.getState();
              if (exploration.playing) exploration.togglePlayback();
            }
            if (state.daySideRequest !== previous.daySideRequest) {
              const mode = useExplorationStore.getState().cameraMode;
              useExplorationStore.getState().setCameraMode("orbit");
              if (!engine.goToDaySide()) useExplorationStore.getState().setCameraMode(mode);
            }
            if (state.solarDistanceRequest !== previous.solarDistanceRequest) {
              useExplorationStore.getState().setCameraMode("orbit");
              engine.observeSunAtDistance(state.requestedDistanceAu);
            }
          },
        );
        unsubscribeLunar = useLunarStore.subscribe((state, previous) => {
          // The star map shares this store; only the view on screen answers it.
          if (!engine || !activeRef.current) return;
          if (state.descentRequest !== previous.descentRequest) {
            // Lunar return restores OrbitControls; keep its UI mode in sync from entry.
            useExplorationStore.getState().setCameraMode("orbit");
            engine.beginLunarDescent(state.descentSite);
          }
          if (state.returnRequest !== previous.returnRequest)
            engine.returnFromLunarSurface();
          if (state.skipRequest !== previous.skipRequest)
            engine.skipLunarDescent();
          if (state.eyeHeightM !== previous.eyeHeightM)
            engine.setObserverEyeHeight(state.eyeHeightM);
          if (state.photoEnabled !== previous.photoEnabled)
            engine.setSurfacePhotoEnabled(state.photoEnabled);
          if (state.movement !== previous.movement)
            engine.setSurfaceMovement(
              state.movement.forward,
              state.movement.right,
            );
        });
        unsubscribeRings = useRingStore.subscribe((state, previous) => {
          if (!engine || !activeRef.current) return;
          if (state.visitRequest !== previous.visitRequest) {
            // Leaving the rings restores OrbitControls; keep the UI mode in step from entry.
            useExplorationStore.getState().setCameraMode("orbit");
            engine.beginRingVisit(state.region);
          } else if (state.region !== previous.region) engine.setRingRegion(state.region);
          if (state.leaveRequest !== previous.leaveRequest) engine.endRingVisit();
          if (state.movement !== previous.movement)
            engine.setRingMovement(state.movement.forward, state.movement.right, state.movement.up);
        });
        unsubscribe = useExplorationStore.subscribe((state, previous) => {
          if (!engine) return;
          if (state.viewMode !== previous.viewMode && state.viewMode !== "stars")
            engine.setViewMode(state.viewMode);
          if (state.solarArrival && state.solarArrival !== previous.solarArrival) {
            engine.arriveFromStars(state.solarArrival.handoff, state.solarArrival.target);
            useExplorationStore.setState({ solarArrival: null });
          }
          if (
            state.playing !== previous.playing ||
            state.speed !== previous.speed
          )
            engine.setPlayback(state.playing, state.speed);
          if (state.quality !== previous.quality)
            engine.setQuality(state.quality);
          if (state.starDensity !== previous.starDensity)
            engine.setStarDensity(state.starDensity);
          if (state.showOrbits !== previous.showOrbits)
            engine.setOrbitsVisible(state.showOrbits);
          if (state.showLabels !== previous.showLabels)
            engine.setLabelsVisible(state.showLabels);
          if (state.cameraMode !== previous.cameraMode)
            engine.setCameraMode(state.cameraMode);
          if (state.focusRequest !== previous.focusRequest && state.selectedId)
            engine.focusObject(state.selectedId);
          if (previous.selectedId !== null && state.selectedId === null)
            engine.clearFocus();
          if (state.resetViewRequest !== previous.resetViewRequest)
            engine.resetView();
          if (state.resetTimeRequest !== previous.resetTimeRequest)
            engine.setTime(state.simulationDays);
        });
      })
      .catch(fail);
    return () => {
      controller.abort();
      unsubscribe?.();
      unsubscribeLunar?.();
      unsubscribeRings?.();
      unsubscribeRendering?.();
      unsubscribeEclipse?.();
      engine?.dispose();
      engineRef.current = null;
      if (import.meta.env.DEV) Reflect.deleteProperty(window, "__engine");
    };
  }, []);
  return (
    <div
      ref={container}
      className="universe-viewport"
      role="region"
      aria-label="Universe exploration viewport"
      hidden={!active}
    />
  );
}
