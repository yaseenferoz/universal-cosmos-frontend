import { RefreshCw } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { LagrangeMark } from "../../brand/LagrangeMark";
import { bootContent } from "../../brand/bootMarkup";
import { adoptBootScreen, BOOT_FADE_MS } from "../../brand/bootScreen";
import { useExplorationStore } from "../../stores/explorationStore";

/** A constant of the mark's geometry and fixed text, not user content. */
const LOADING_MARKUP = bootContent();

export function LoadingScreen() {
  const status = useExplorationStore((s) => s.status);
  const error = useExplorationStore((s) => s.error);
  const screen = useRef<HTMLDivElement>(null);
  const [gone, setGone] = useState(status === "ready");

  // Take over from index.html's static screen before the first paint, so nothing flickers.
  useLayoutEffect(() => {
    if (screen.current) adoptBootScreen(screen.current);
  }, []);

  // Fade out once the scene is ready, then leave the tree.
  useEffect(() => {
    if (status !== "ready") {
      setGone(false);
      return;
    }
    const timer = window.setTimeout(() => setGone(true), BOOT_FADE_MS);
    return () => window.clearTimeout(timer);
  }, [status]);

  if (gone) return null;
  if (status === "error") {
    return (
      <div ref={screen} className="boot is-still" role="alert">
        <LagrangeMark className="boot-mark" />
        <p className="boot-eyebrow">Universal Cosmos</p>
        <h1 className="boot-title">A moment of turbulence.</h1>
        <p className="boot-line">{error}</p>
        <p className="error-help">
          A browser with WebGL 2 and hardware acceleration is required. If
          using the HTTP adapter, check the backend URL and connection.
        </p>
        <button className="travel-button" onClick={() => window.location.reload()}>
          <RefreshCw size={16} />
          Try again
        </button>
      </div>
    );
  }
  return (
    <div
      ref={screen}
      className={`boot${status === "ready" ? " is-leaving" : ""}`}
      role="status"
      dangerouslySetInnerHTML={{ __html: LOADING_MARKUP }}
    />
  );
}
