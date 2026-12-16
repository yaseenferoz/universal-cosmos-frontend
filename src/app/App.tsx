import { UniverseViewport } from "../features/exploration/UniverseViewport";
import { KEEP_HIDDEN_VIEWS } from "../features/viewRetention";
import { TopBar } from "../components/layout/TopBar";
import { ExplorationRail } from "../components/layout/ExplorationRail";
import { ObjectInformation } from "../components/information/ObjectInformation";
import { BottomControls } from "../components/controls/BottomControls";
import { ObjectDock } from "../components/controls/ObjectDock";
import { ViewportAnnotations } from "../components/layout/ViewportAnnotations";
import { LoadingScreen } from "../components/layout/LoadingScreen";
import { SearchDialog } from "../components/search/SearchDialog";
import { SettingsDialog } from "../components/panels/SettingsDialog";
import { HelpDialog } from "../components/panels/HelpDialog";
import { useExplorationShortcuts } from "../hooks/useExplorationShortcuts";
import { useLiveSpacecraft } from "../hooks/useLiveSpacecraft";
import { LunarSurfaceControls } from "../components/controls/LunarSurfaceControls";
import { PlanetaryDescentControls } from "../components/controls/PlanetaryDescentControls";
import { SolarObservationControls } from "../components/controls/SolarObservationControls";
import { useLunarStore } from "../stores/lunarStore";
import { useExplorationStore } from "../stores/explorationStore";
import { useRenderingStore } from "../stores/renderingStore";
import { ViewingActions } from "../components/controls/ViewingActions";
import { RenderingDiagnostics } from "../components/panels/RenderingDiagnostics";
import { environmentFor } from "../data/planetaryEnvironments";
import { useStationStore } from "../stores/stationStore";
import { StationExperience } from "../features/station/StationExperience";
import { StellarViewport } from "../features/stars/StellarViewport";
import { StellarHud } from "../components/stars/StellarHud";
import { StarInformation } from "../components/stars/StarInformation";
import { useStellarStore } from "../stores/stellarStore";
import { ExoplanetDescentControls } from "../components/stars/ExoplanetDescentControls";
import { StarSearchDialog } from "../components/stars/StarSearchDialog";

export function App() {
  const stationActive = useStationStore((s) => s.active);
  const dialog = useExplorationStore((s) => s.dialog);
  const viewMode = useExplorationStore((s) => s.viewMode);
  const selectedId = useExplorationStore((s) => s.selectedId);
  const lunarPhase = useLunarStore((s) => s.telemetry.phase);
  const lunarActive = !["orbit", "error"].includes(lunarPhase);
  const diagnostics = useRenderingStore((s) => s.diagnosticsEnabled);
  const hasExplorationControls = viewMode === "exploration" && selectedId !== null &&
    (selectedId === "moon" || environmentFor(selectedId) !== undefined);
  useExplorationShortcuts(!stationActive);
  useLiveSpacecraft();
  const starDescent = useStellarStore((state) => !!state.telemetry?.descending);
  const lowQuality = useExplorationStore((s) => s.quality === "low");
  const starsWarm = useExplorationStore((s) => s.starsWarm);
  if (stationActive) return <StationExperience />;
  const stars = viewMode === "stars";
  // One continuous space: on desktop both views stay mounted, the hidden one paused, so moving
  // between the Solar System and the stars is instant. Phones and the low preset free it.
  const keepHidden = KEEP_HIDDEN_VIEWS && !lowQuality;
  const universeMounted = !stars || keepHidden;
  const stellarMounted = stars || (keepHidden && starsWarm);
  const className = stars
    ? `universe-app view-stars ${starDescent ? "is-lunar-active" : ""} ${diagnostics ? "has-diagnostics" : ""}`
    : `universe-app view-${viewMode} ${lunarActive ? "is-lunar-active" : ""} ${hasExplorationControls ? "has-exploration-controls" : ""} ${selectedId === "sun" && viewMode === "exploration" ? "is-solar-observation" : ""} ${diagnostics ? "has-diagnostics" : ""}`;
  return (
    <main className={className}>
      {universeMounted && <UniverseViewport active={!stars} />}
      {stellarMounted && <StellarViewport active={stars} />}
      <div className="viewport-vignette" />
      <TopBar />
      <ExplorationRail />
      {stars ? (
        // Star mode hands the screen to the descent panel while exploring an exoplanet.
        <>
          {!starDescent && <StellarHud />}
          {!starDescent && <StarInformation />}
          <ExoplanetDescentControls />
          {dialog === "search" && <StarSearchDialog />}
        </>
      ) : (
        <>
          <ViewportAnnotations />
          <ObjectInformation />
          <LunarSurfaceControls />
          <PlanetaryDescentControls key={selectedId} />
          <SolarObservationControls />
          <ViewingActions />
          <RenderingDiagnostics />
          {viewMode === "overview" && <ObjectDock />}
          <BottomControls />
          <LoadingScreen />
          {dialog === "search" && <SearchDialog />}
        </>
      )}
      {dialog === "settings" && <SettingsDialog />}
      {dialog === "help" && <HelpDialog />}
    </main>
  );
}
