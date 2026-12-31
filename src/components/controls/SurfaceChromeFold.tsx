import { ChevronDown, ChevronUp } from "lucide-react";
import { PHONE_PANEL_QUERY, useMediaQuery } from "../../hooks/useMediaQuery";
import { useSurfaceChromeStore } from "../../stores/surfaceChromeStore";
import { usePhonePanel } from "../../hooks/usePhonePanel";

/**
 * The arrow (bottom right) that shows or hides the time console and the walking pad during a
 * landing on a phone. Folded, it is a small "Controls" tab; open, it sits above the console.
 */
export function SurfaceChromeFold() {
  const phone = useMediaQuery(PHONE_PANEL_QUERY);
  const folded = useSurfaceChromeStore((state) => state.folded);
  usePhonePanel("surface-controls", !folded, () => useSurfaceChromeStore.setState({ folded: true }));
  if (!phone) return null;
  return (
    <button
      type="button"
      className="surface-chrome-fold"
      aria-expanded={!folded}
      aria-label={folded ? "Show time and walking controls" : "Hide time and walking controls"}
      onClick={() => useSurfaceChromeStore.getState().toggle()}
    >
      {folded && <span>Controls</span>}
      {folded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
    </button>
  );
}
