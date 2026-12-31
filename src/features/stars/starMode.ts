/**
 * Everything the star map adds to the interface, gathered so that it loads as one chunk (see
 * features/lazyViews.ts) rather than with the Solar System view.
 */
export { StellarViewport } from "./StellarViewport";
export { StellarHud } from "../../components/stars/StellarHud";
export { StarInformation } from "../../components/stars/StarInformation";
export { ExoplanetDescentControls } from "../../components/stars/ExoplanetDescentControls";
export { StarSearchDialog } from "../../components/stars/StarSearchDialog";
export { StellarTarget } from "../../components/hud/StellarTarget";
