import { beforeEach, describe, expect, it } from "vitest";
import { TOURS } from "../data/tours";
import { useTourStore } from "./tourStore";

const initialState = useTourStore.getState();
beforeEach(() => useTourStore.setState(initialState, true));
const [tour] = TOURS;

describe("tour state", () => {
  it("starts at the first stop and steps within the tour", () => {
    const store = useTourStore.getState();
    store.start(tour.id);
    expect(useTourStore.getState()).toMatchObject({ tourId: tour.id, stop: 0 });
    store.previous();
    expect(useTourStore.getState().stop).toBe(0);
    store.next();
    store.next();
    expect(useTourStore.getState().stop).toBe(2);
    store.previous();
    expect(useTourStore.getState().stop).toBe(1);
    store.go(tour.stops.length + 5);
    expect(useTourStore.getState().stop).toBe(tour.stops.length - 1);
    store.next();
    expect(useTourStore.getState().stop).toBe(tour.stops.length - 1);
  });

  it("ignores unknown tours and moves without one, and ends cleanly", () => {
    const store = useTourStore.getState();
    store.start("nowhere");
    store.next();
    expect(useTourStore.getState()).toMatchObject({ tourId: null, stop: 0 });
    store.start(tour.id);
    store.go(3);
    store.end();
    expect(useTourStore.getState()).toMatchObject({ tourId: null, stop: 0 });
  });

  it("restarts a tour from its first stop", () => {
    const store = useTourStore.getState();
    store.start(tour.id);
    store.go(2);
    store.start(TOURS[1].id);
    expect(useTourStore.getState()).toMatchObject({ tourId: TOURS[1].id, stop: 0 });
  });
});
