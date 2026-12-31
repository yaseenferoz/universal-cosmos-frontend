import { lazy } from "react";

/**
 * Views loaded on first use, so the first visit downloads only the Solar System view. The star
 * map's interface is fetched ahead (loadStarMode) when the star catalogue is, so switching to it
 * stays instant once it has been prepared.
 */
export const loadStarMode = () => import("./stars/starMode");

export const StellarViewport = lazy(() => loadStarMode().then((m) => ({ default: m.StellarViewport })));
export const StellarHud = lazy(() => loadStarMode().then((m) => ({ default: m.StellarHud })));
export const StarInformation = lazy(() => loadStarMode().then((m) => ({ default: m.StarInformation })));
export const ExoplanetDescentControls = lazy(() => loadStarMode().then((m) => ({ default: m.ExoplanetDescentControls })));
export const StarSearchDialog = lazy(() => loadStarMode().then((m) => ({ default: m.StarSearchDialog })));
export const StellarTarget = lazy(() => loadStarMode().then((m) => ({ default: m.StellarTarget })));
export const NightSkyExperience = lazy(() =>
  import("./sky/NightSkyExperience").then((m) => ({ default: m.NightSkyExperience })));
export const StationExperience = lazy(() =>
  import("./station/StationExperience").then((m) => ({ default: m.StationExperience })));
