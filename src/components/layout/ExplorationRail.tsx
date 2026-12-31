import { useLayoutEffect, useRef, type CSSProperties } from "react";
import {
  ArrowUpRight,
  BookOpen,
  Cloud,
  Compass,
  Galaxy,
  HelpCircle,
  Orbit,
  Radio,
  Route,
  Sparkle,
  Sparkles,
  X,
  type LucideIcon,
} from "lucide-react";
import { MILKY_WAY_REF } from "../../data/deep/deepSky";
import { useExplorationStore } from "../../stores/explorationStore";
import { LY_PER_PC } from "../../engine/stars/stellarPhysics";
import { useStellarStore } from "../../stores/stellarStore";
import { distanceText } from "../stars/format";
import { ladderPosition, powerOfTenLabel, RUNGS, type RungId } from "./distanceLadder";

/**
 * From 700 Mpc the 2MASS galaxies (to about 300 Mpc) fit the view, with the camera inside the
 * cosmic web of the redshift surveys and the model, which reaches z = 1 (3 Gpc).
 */
const COSMIC_WEB_DISTANCE_PC = 7e8;

const ICONS: Record<RungId, LucideIcon> = {
  "solar-system": Orbit, stars: Sparkles, clusters: Sparkle, nebulae: Cloud, pulsars: Radio, galaxies: Galaxy, "cosmic-web": Compass,
};

function go(id: RungId) {
  const exploration = useExplorationStore.getState();
  switch (id) {
    case "solar-system": return exploration.setViewMode("overview");
    case "stars": return exploration.setViewMode("stars");
    case "clusters": return exploration.openCollection("Star clusters");
    case "nebulae": return exploration.openCollection("Nebulae");
    case "galaxies": return exploration.openCollection("Galaxies");
    case "pulsars":
      // Pulsars are invisible to the eye: the collection marks them all.
      useStellarStore.getState().setPulsarsShown(true);
      return exploration.openCollection("Pulsars");
    case "cosmic-web":
      exploration.setViewMode("stars");
      return useStellarStore.getState().flyToDeep(MILKY_WAY_REF, COSMIC_WEB_DISTANCE_PC);
  }
}

const close = () => useExplorationStore.setState({ mobileNavigationOpen: false });

/** The exploration menu, opened from the top bar: the navigator. */
export function ExplorationRail() {
  const open = useExplorationStore((s) => s.mobileNavigationOpen);
  return open ? <Navigator /> : null;
}

/**
 * Destinations on a distance ladder: a logarithmic scale of distance from the Sun, each rung at
 * one well-measured example (distanceLadder.ts), with a marker at the camera's own distance in
 * the star view. A drawer over a dimmed view: the scrim closes it, as do Escape and the toggle.
 */
function Navigator() {
  const viewMode = useExplorationStore((s) => s.viewMode);
  // The star view's telemetry (a few times a second), only while the navigator is open.
  const fromSunPc = useStellarStore((s) => (viewMode === "stars" ? s.telemetry?.fromSunPc ?? null : null));
  const panel = useRef<HTMLElement>(null);
  const hereLy = fromSunPc === null ? RUNGS[0].ly : fromSunPc * LY_PER_PC;
  const position = ladderPosition(hereLy);
  const nearest = Math.round(position);
  const here = fromSunPc === null || hereLy < 0.01 ? "In the Solar System · Orion Arm, Milky Way" : `${distanceText(fromSunPc)} from the Sun`;

  // Focus moves into the drawer, and back to its toggle when it closes (before it leaves the page).
  useLayoutEffect(() => {
    const element = panel.current;
    element?.querySelector<HTMLButtonElement>(".ladder-rung.is-here > button")?.focus({ preventScroll: true });
    return () => {
      if (element?.contains(document.activeElement))
        document.querySelector<HTMLButtonElement>(".navigation-toggle")?.focus({ preventScroll: true });
    };
  }, []);

  return (
    <>
      <div className="navigator-scrim" aria-hidden="true" onClick={close} />
      <aside ref={panel} id="navigator" className="navigator" data-hud="" aria-label="Navigate the universe">
        <header className="navigator-head">
          <span className="eyebrow">Navigate</span>
          <span className="navigator-scale">Distance from the Sun · log scale</span>
          <button type="button" className="icon-button small navigator-close" aria-label="Close navigator" onClick={close}>
            <X size={16} aria-hidden="true" />
          </button>
        </header>
        <div className="ladder" style={{ "--here": position, "--rungs": RUNGS.length } as CSSProperties}>
          <span className="ladder-spine" aria-hidden="true" />
          <span className="ladder-here" aria-hidden="true" />
          <ol>
            {RUNGS.map((rung, index) => {
              const Icon = ICONS[rung.id];
              return (
                <li key={rung.id} className={`ladder-rung${index === nearest ? " is-here" : ""}`}>
                  <button type="button" aria-current={index === nearest ? "location" : undefined} onClick={() => go(rung.id)}>
                    <span className="rung-power" aria-hidden="true">{powerOfTenLabel(rung.ly)}<small>ly</small></span>
                    <span className="rung-node" aria-hidden="true" />
                    <Icon size={17} aria-hidden="true" />
                    <span className="rung-text">
                      <strong>{rung.label}</strong>
                      <small>{rung.example}</small>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
        <p className="navigator-here"><span>You are here</span>{here}</p>
        <div className="navigator-more">
          <button type="button" onClick={() => useExplorationStore.getState().openDialog("tours")}>
            <Route size={15} aria-hidden="true" /><span>Guided tours</span>
          </button>
          <a href="/solar-system.html">
            <BookOpen size={15} aria-hidden="true" /><span>Exploration guides</span>
          </a>
          <button type="button" onClick={() => useExplorationStore.getState().openDialog("help")}>
            <HelpCircle size={15} aria-hidden="true" /><span>Flight manual</span><kbd>?</kbd>
          </button>
          <a href="/about.html" aria-label="About Universal Cosmos">
            <ArrowUpRight size={15} aria-hidden="true" /><span>About</span>
          </a>
        </div>
      </aside>
    </>
  );
}
