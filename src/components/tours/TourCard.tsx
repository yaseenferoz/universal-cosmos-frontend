import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { tourById } from "../../data/tours";
import { useTourStore } from "../../stores/tourStore";

/** The running guided tour's caption and controls (data/tours.ts). Escape, with focus inside, ends it. */
export function TourCard() {
  const tourId = useTourStore((s) => s.tourId);
  const stop = useTourStore((s) => s.stop);
  const nextButton = useRef<HTMLButtonElement>(null);
  // Keyboard users land on Next when a tour starts (the dialog that started it has closed).
  useEffect(() => {
    if (tourId !== null) nextButton.current?.focus({ preventScroll: true });
  }, [tourId]);
  const tour = tourById(tourId);
  const at = tour?.stops[stop];
  if (!tour || !at) return null;
  const { previous, next, end } = useTourStore.getState();
  const first = stop === 0;
  const last = stop === tour.stops.length - 1;
  return (
    <section
      className="tour-card"
      data-hud=""
      aria-label={`Guided tour: ${tour.title}`}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        end();
      }}
    >
      <div className="tour-card-head">
        <span className="tour-kicker">Guided tour · {tour.title}</span>
        <button className="tour-close" aria-label="End the tour" title="End the tour" onClick={end}>
          <X size={15} />
        </button>
      </div>
      <div aria-live="polite" aria-atomic="true">
        <h2>{at.title}</h2>
        <p>{at.caption}</p>
      </div>
      <div className="tour-card-controls">
        {/* aria-disabled rather than disabled, so focus stays on the button at the ends of the tour. */}
        <button aria-disabled={first} aria-label="Previous stop" onClick={() => !first && previous()}>
          <ChevronLeft size={15} /> Back
        </button>
        <span className="tour-progress">
          Stop {stop + 1} of {tour.stops.length}
        </span>
        <button ref={nextButton} className="tour-next" onClick={() => (last ? end() : next())}>
          {last ? "Finish" : "Next"} {!last && <ChevronRight size={15} />}
        </button>
      </div>
    </section>
  );
}
