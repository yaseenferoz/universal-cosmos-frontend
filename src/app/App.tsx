import { Suspense, useEffect } from "react";
import { releaseBootScreen } from "../brand/bootScreen";
import { UniverseViewport } from "../features/exploration/UniverseViewport";
import { KEEP_HIDDEN_VIEWS } from "../features/viewRetention";
import { TopBar } from "../components/layout/TopBar";
import { ExplorationRail } from "../components/layout/ExplorationRail";
import { ObjectInformation } from "../components/information/ObjectInformation";
import { BottomControls } from "../components/controls/BottomControls";
import { SurfaceChromeFold } from "../components/controls/SurfaceChromeFold";
import { SurfaceNightPrompt } from "../components/controls/SurfaceNightPrompt";
import { useSurfaceChromeStore } from "../stores/surfaceChromeStore";
import { ObjectDock } from "../components/controls/ObjectDock";
import { ViewportAnnotations } from "../components/layout/ViewportAnnotations";
import { SolarTarget } from "../components/hud/SolarTarget";
import { LoadingScreen } from "../components/layout/LoadingScreen";
import { SearchDialog } from "../components/search/SearchDialog";
import { SettingsDialog } from "../components/panels/SettingsDialog";
import { HelpDialog } from "../components/panels/HelpDialog";
import { useExplorationShortcuts } from "../hooks/useExplorationShortcuts";
import { useLiveSpacecraft } from "../hooks/useLiveSpacecraft";
import { useShareLinks } from "../features/links/shareLinks";
import { useTours } from "../features/tours/useTours";
import { useAmbientMusic } from "../features/audio/useAmbientMusic";
import { TourCard } from "../components/tours/TourCard";
import { ToursDialog } from "../components/tours/ToursDialog";
import { LunarSurfaceControls } from "../components/controls/LunarSurfaceControls";
import { PlanetaryDescentControls } from "../components/controls/PlanetaryDescentControls";
import { RingVisitControls } from "../components/controls/RingVisitControls";
import { useRingStore } from "../stores/ringStore";
import { SolarObservationControls } from "../components/controls/SolarObservationControls";
import { useLunarStore } from "../stores/lunarStore";
import { useExplorationStore } from "../stores/explorationStore";
import { useRenderingStore } from "../stores/renderingStore";
import { ViewingActions } from "../components/controls/ViewingActions";
import { EclipsePanel } from "../components/eclipse/EclipsePanel";
import { RenderingDiagnostics } from "../components/panels/RenderingDiagnostics";
import { environmentFor } from "../data/planetaryEnvironments";
import { useStationStore } from "../stores/stationStore";
import { useStellarStore } from "../stores/stellarStore";
import { useSkyStore } from "../stores/skyStore";
import { useTourStore } from "../stores/tourStore";
import {
  ExoplanetDescentControls, NightSkyExperience, StarInformation, StarSearchDialog, StationExperience, StellarHud, StellarTarget, StellarViewport,
} from "../features/lazyViews";

export function App() {
  const stationActive = useStationStore((s) => s.active);
  const skyActive = useSkyStore((s) => s.active);
  const explorationReady = useExplorationStore((s) => s.status !== "loading");
  const dialog = useExplorationStore((s) => s.dialog);
  const viewMode = useExplorationStore((s) => s.viewMode);
  const selectedId = useExplorationStore((s) => s.selectedId);
  const lunarPhase = useLunarStore((s) => s.telemetry.phase);
  const ringActive = useRingStore((s) => s.telemetry.phase !== "outside");
  // Surface and ring visits share the immersive layout (no caption, darker top bar).
  const lunarActive = !["orbit", "error"].includes(lunarPhase) || ringActive;
  const diagnostics = useRenderingStore((s) => s.diagnosticsEnabled);
  const hasExplorationControls = viewMode === "exploration" && selectedId !== null &&
    (selectedId === "moon" || environmentFor(selectedId) !== undefined);
  useExplorationShortcuts(!stationActive && !skyActive);
  useLiveSpacecraft();
  useShareLinks();
  useTours();
  useAmbientMusic();
  // index.html's loading screen: the Solar System's LoadingScreen takes it over (in a layout
  // effect, before this runs); the star map, the station and the sky show their own progress.
  useEffect(() => releaseBootScreen(), []);
  const starDescent = useStellarStore((state) => !!state.telemetry?.descending);
  const lowQuality = useExplorationStore((s) => s.quality === "low");
  const starsWarm = useExplorationStore((s) => s.starsWarm);
  const touring = useTourStore((s) => s.tourId !== null);
  const chromeFolded = useSurfaceChromeStore((s) => s.folded);
  // The station and the star map load on first use (features/lazyViews.ts).
  if (stationActive) return <Suspense fallback={<main className="universe-app" />}><StationExperience /></Suspense>;
  const stars = viewMode === "stars";
  // The night sky from the ground (features/sky) takes the screen; on desktop the Solar System
  // stays loaded behind it, paused, for an instant return.
  if (skyActive)
    return (
      <main className="universe-app view-sky">
        {KEEP_HIDDEN_VIEWS && !lowQuality && explorationReady && <UniverseViewport active={false} />}
        <Suspense fallback={<section className="sky-experience" aria-busy="true" />}><NightSkyExperience /></Suspense>
        {dialog === "settings" && <SettingsDialog />}
        {dialog === "help" && <HelpDialog />}
      </main>
    );
  // One continuous space: on desktop both views stay mounted, the hidden one paused, so moving
  // between the Solar System and the stars is instant. Phones and the low preset free it.
  const keepHidden = KEEP_HIDDEN_VIEWS && !lowQuality;
  const universeMounted = !stars || keepHidden;
  const stellarMounted = stars || (keepHidden && starsWarm);
  const className = stars
    ? `universe-app view-stars ${starDescent ? "is-lunar-active" : ""} ${diagnostics ? "has-diagnostics" : ""}`
    : `universe-app view-${viewMode} ${lunarActive ? "is-lunar-active" : ""} ${hasExplorationControls ? "has-exploration-controls" : ""} ${selectedId === "sun" && viewMode === "exploration" ? "is-solar-observation" : ""} ${diagnostics ? "has-diagnostics" : ""}`;
  return (
    <main className={`${className}${touring ? " is-touring" : ""}${chromeFolded && (stars ? starDescent : lunarActive) ? " surface-chrome-folded" : ""}`}>
      {universeMounted && <UniverseViewport active={!stars} />}
      {stellarMounted && <Suspense fallback={null}><StellarViewport active={stars} /></Suspense>}
      <div className="viewport-vignette" />
      <TopBar />
      <ExplorationRail />
      <TourCard />
      {stars ? (
        // Star mode hands the screen to the descent panel while exploring an exoplanet.
        <Suspense fallback={null}>
          {!starDescent && <StellarTarget />}
          {!starDescent && <StellarHud />}
          {!starDescent && <StarInformation />}
          <ExoplanetDescentControls />
          {starDescent && <SurfaceChromeFold />}
          {dialog === "search" && <StarSearchDialog />}
        </Suspense>
      ) : (
        <>
          <ViewportAnnotations />
          <SolarTarget />
          <ObjectInformation />
          <EclipsePanel />
          <LunarSurfaceControls />
          <PlanetaryDescentControls key={selectedId} />
          <RingVisitControls />
          <SolarObservationControls />
          <ViewingActions />
          <RenderingDiagnostics />
          {viewMode === "overview" && <ObjectDock />}
          <BottomControls />
          {lunarActive && <SurfaceChromeFold />}
          {lunarActive && <SurfaceNightPrompt />}
          <LoadingScreen />
          {dialog === "search" && <SearchDialog />}
        </>
      )}
      {dialog === "settings" && <SettingsDialog />}
      {dialog === "help" && <HelpDialog />}
      {dialog === "tours" && <ToursDialog />}
    </main>
  );
}
