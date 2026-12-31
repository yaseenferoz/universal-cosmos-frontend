import { ArrowRight } from "lucide-react";
import { TOURS } from "../../data/tours";
import { useExplorationStore } from "../../stores/explorationStore";
import { useTourStore } from "../../stores/tourStore";
import { Modal } from "../panels/Modal";

/** Chooses a guided tour (data/tours.ts); the tour card then takes over. */
export function ToursDialog() {
  const start = (id: string) => {
    useExplorationStore.getState().openDialog(null);
    useTourStore.getState().start(id);
  };
  return (
    <Modal title="Take a guided tour." eyebrow="GUIDED TOURS" className="tours-dialog">
      <p className="modal-intro">
        The camera flies between catalogued objects, with a short caption at each stop. Choose Next when you are ready; you can
        leave the tour at any time, and each stop's address can be shared.
      </p>
      <ul className="tour-list">
        {TOURS.map((tour) => (
          <li key={tour.id}>
            <button className="tour-option" onClick={() => start(tour.id)}>
              <strong>{tour.title}</strong>
              <span>
                {tour.summary} · {tour.stops.length} stops
              </span>
              <ArrowRight size={16} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
