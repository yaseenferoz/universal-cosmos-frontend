import { Crosshair, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent } from "react";
import type { TargetChannel } from "../../engine/hud/targetChannel";
import { useExplorationStore } from "../../stores/explorationStore";
import { PHONE_PANEL_QUERY, useMediaQuery } from "../../hooks/useMediaQuery";
import { usePhonePanel } from "../../hooks/usePhonePanel";
import { nextRingIndex, ringSlots } from "./actionRing";

export interface RingAction {
  id: string;
  label: string;
  icon: LucideIcon;
  run: () => void;
  /** Tooltip with the longer description. */
  title?: string;
}

export interface Readout {
  label: string;
  value: string;
}

interface Props {
  channel: TargetChannel;
  /** Changes with the selection, so the ring closes when the target changes. */
  targetKey: string;
  name: string;
  readouts: readonly Readout[];
  actions: readonly RingAction[];
}

/**
 * Corner brackets on the selected object, a tag with its name and live readouts, and a radial
 * ring of actions around it (opened from the tag or with T). The engine moves the reticle each
 * frame through `channel` (CSS custom properties); React renders only when the selection, the
 * 400 ms telemetry or the ring changes. Hidden by the channel while the target is off screen.
 */
export function TargetReticle({ channel, targetKey, name, readouts, actions }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const tag = useRef<HTMLButtonElement>(null);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  // The ring is open for one target; selecting another closes it without an effect.
  const [openFor, setOpenFor] = useState<string | null>(null);
  const open = openFor === targetKey && actions.length > 0;
  const ringId = useId();
  const slots = useMemo(() => ringSlots(actions.length), [actions.length]);
  // On a phone the ring folds any open panel, and opening one closes the ring.
  usePhonePanel("action-ring", open, () => setOpenFor(null));
  const phone = useMediaQuery(PHONE_PANEL_QUERY);

  useEffect(() => {
    channel.attach(root.current);
    return () => channel.attach(null);
  }, [channel]);

  const close = useCallback((refocus: boolean) => {
    setOpenFor(null);
    if (refocus) tag.current?.focus();
  }, []);

  // T toggles the ring (focusing its first action); Escape closes it before it clears the selection.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (useExplorationStore.getState().dialog || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement
        || (target instanceof HTMLElement && target.isContentEditable)) return;
      if (event.key === "Escape" && open) {
        event.stopPropagation();
        close(root.current?.contains(document.activeElement) ?? false);
      } else if ((event.key === "t" || event.key === "T") && actions.length > 0) {
        event.preventDefault();
        if (open) close(true);
        // Only while the target is on screen (the channel marks the reticle placed).
        else if (root.current?.getAttribute("data-placed") === "true") {
          setOpenFor(targetKey);
          requestAnimationFrame(() => buttons.current[0]?.focus());
        }
      }
    };
    // A press anywhere but the ring or its tag closes it (the tag's own click toggles it).
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (tag.current?.contains(target) || root.current?.querySelector(".action-ring")?.contains(target)) return;
      setOpenFor(null);
    };
    window.addEventListener("keydown", onKeyDown, { capture: true });
    if (open) window.addEventListener("pointerdown", onPointerDown, { capture: true });
    return () => {
      window.removeEventListener("keydown", onKeyDown, { capture: true });
      window.removeEventListener("pointerdown", onPointerDown, { capture: true });
    };
  }, [open, close, targetKey, actions.length]);

  const onRingKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const index = buttons.current.findIndex((button) => button === document.activeElement);
    const next = nextRingIndex(Math.max(index, 0), event.key, actions.length);
    if (next === null) return;
    event.preventDefault();
    buttons.current[next]?.focus();
  };

  return (
    <div ref={root} className="target-reticle" aria-label={`Target: ${name}`} role="group">
      <span className="reticle-corner is-tl" aria-hidden="true" />
      <span className="reticle-corner is-tr" aria-hidden="true" />
      <span className="reticle-corner is-bl" aria-hidden="true" />
      <span className="reticle-corner is-br" aria-hidden="true" />
      <span className="reticle-tick is-n" aria-hidden="true" />
      <span className="reticle-tick is-e" aria-hidden="true" />
      <span className="reticle-tick is-s" aria-hidden="true" />
      <span className="reticle-tick is-w" aria-hidden="true" />
      <button
        ref={tag}
        type="button"
        className="reticle-tag"
        aria-expanded={open}
        aria-controls={open ? ringId : undefined}
        aria-label={`${open ? "Close" : "Open"} actions for ${name} (T)`}
        disabled={actions.length === 0}
        onClick={() => {
          if (open) close(false);
          else {
            setOpenFor(targetKey);
            // On a phone the tag steps aside while the ring is open (instrument.css): focus moves in.
            if (phone) requestAnimationFrame(() => buttons.current[0]?.focus());
          }
        }}
      >
        <span className="reticle-name"><Crosshair size={11} aria-hidden="true" />{name}</span>
        {readouts.length > 0 && (
          <span className="reticle-readouts" aria-hidden="true">
            {readouts.map((readout) => (
              <span key={readout.label}><b>{readout.label}</b>{readout.value}</span>
            ))}
          </span>
        )}
      </button>
      {open && (
        <div id={ringId} className="action-ring" role="toolbar" aria-label={`Actions for ${name}`} onKeyDown={onRingKey}>
          <span className="ring-track" aria-hidden="true" />
          {actions.map((action, index) => {
            const slot = slots[index];
            const Icon = action.icon;
            return (
              <button
                key={action.id}
                ref={(element) => { buttons.current[index] = element; }}
                type="button"
                className="ring-action"
                data-side={slot.side}
                title={action.title}
                tabIndex={index === 0 ? 0 : -1}
                style={{ "--cos": slot.cos, "--sin": slot.sin } as CSSProperties}
                onClick={() => {
                  setOpenFor(null);
                  action.run();
                }}
              >
                <Icon size={17} aria-hidden="true" />
                <span>{action.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
