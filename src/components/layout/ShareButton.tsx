import { Check, Link2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

type Outcome = "copied" | "failed" | null;
const MESSAGE: Record<Exclude<Outcome, null>, string> = {
  copied: "Link to this view copied",
  failed: "Copying failed; the address bar has the link",
};

/**
 * Shares the address, which always names what is on screen (features/links/shareLinks.ts).
 * Touch devices get the system share sheet; elsewhere the link is copied.
 */
export function ShareButton() {
  const [outcome, setOutcome] = useState<Outcome>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const show = (next: Outcome) => {
    setOutcome(next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOutcome(null), 2600);
  };
  const share = async () => {
    const url = window.location.href;
    if (typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches) {
      try {
        await navigator.share({ title: document.title, url });
      } catch {
        // Dismissed, or not allowed: nothing to report.
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      show("copied");
    } catch {
      show("failed");
    }
  };
  return (
    <>
      <button className="icon-button share-trigger" aria-label="Share a link to this view" title="Copy a link to this view" onClick={() => void share()}>
        {outcome === "copied" ? <Check size={19} /> : <Link2 size={19} />}
      </button>
      <span className="sr-only" role="status" aria-live="polite">{outcome ? MESSAGE[outcome] : ""}</span>
      {outcome && <span className="share-toast" aria-hidden="true">{MESSAGE[outcome]}</span>}
    </>
  );
}
