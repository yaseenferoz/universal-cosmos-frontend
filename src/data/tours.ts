import type { LinkTarget } from "./links";

/**
 * Guided tours: short captioned sequences through places already in the explorer. Each stop is a
 * link target (data/links.ts), so a stop opens exactly as its shared address would, and the
 * address follows along. Captions are written to be read in a few seconds; their figures are
 * the catalogues' values, rounded (the information panels give them in full, with sources).
 */
export interface TourStop {
  target: LinkTarget;
  title: string;
  caption: string;
  /** A binary pulsar seen from far enough out to show its orbit (as its panel's "See its orbit"). */
  view?: "orbit";
}

export interface Tour {
  id: string;
  title: string;
  summary: string;
  stops: readonly TourStop[];
}

export const TOURS: readonly Tour[] = [
  {
    id: "earth-to-m87",
    title: "From Earth to M87*",
    summary: "Outward, one step of scale at a time",
    stops: [
      {
        target: { kind: "object", key: "earth" },
        title: "Earth",
        caption: "Home. Sunlight takes about 8 minutes 20 seconds to get here. Every distance on this tour is measured from this point.",
      },
      {
        target: { kind: "view", view: "overview" },
        title: "The Solar System",
        caption: "Eight planets around an ordinary star. Neptune is 30 times farther out than Earth, so sunlight takes about four hours to reach it.",
      },
      {
        target: { kind: "star", key: "proxima-centauri" },
        title: "Proxima Centauri",
        caption: "The nearest star to the Sun is a small red dwarf 4.2 light-years away. At least one planet orbits it in the zone where water could be liquid.",
      },
      {
        target: { kind: "black-hole", key: "sagittarius-a" },
        title: "Sagittarius A*",
        caption: "The black hole at the centre of our Galaxy, 27,000 light-years away. It has 4.3 million times the Sun's mass, weighed by the stars seen orbiting it.",
      },
      {
        target: { kind: "view", view: "milky-way" },
        title: "The Milky Way",
        caption: "Our Galaxy seen from outside: a model built from its measured structure, since no camera has ever left it. It is a barred spiral of a hundred billion stars or more.",
      },
      {
        target: { kind: "galaxy", key: "andromeda-galaxy" },
        title: "The Andromeda Galaxy",
        caption: "Our largest neighbour, 2.5 million light-years away. The light we see from it left 2.5 million years ago.",
      },
      {
        target: { kind: "black-hole", key: "m87" },
        title: "M87*",
        caption: "This black hole is 55 million light-years away, at the heart of the galaxy M87, and has 6.5 billion times the Sun's mass. In 2019 it became the first black hole ever imaged.",
      },
    ],
  },
  {
    id: "lives-of-stars",
    title: "The lives of stars",
    summary: "From a stellar nursery to a black hole",
    stops: [
      {
        target: { kind: "nebula", key: "orion-nebula" },
        title: "Orion Nebula",
        caption: "Stars are born in clouds of gas and dust. This is the nearest large stellar nursery, 1,400 light-years away. The stars at its centre are only a million years old or so.",
      },
      {
        target: { kind: "cluster", key: "pleiades" },
        title: "Pleiades",
        caption: "Stars born together slowly drift apart. The Pleiades are about 120 million years old, and their brightest stars are hot, blue, and short-lived.",
      },
      {
        target: { kind: "star", key: "sun" },
        title: "The Sun",
        caption: "A middle-aged star. At 4.6 billion years old, it is about halfway through the ten billion years it will spend burning hydrogen in its core.",
      },
      {
        target: { kind: "star", key: "betelgeuse" },
        title: "Betelgeuse",
        caption: "A red supergiant: roughly 18 times the Sun's mass and hundreds of times its width. Massive stars live fast, and this one is expected to explode within about 100,000 years.",
      },
      {
        target: { kind: "nebula", key: "ring-nebula" },
        title: "Ring Nebula",
        caption: "Stars like the Sun end gently, shedding their outer layers to glow around the exposed hot core: a planetary nebula, here 2,600 light-years away. The Sun will make one some 7 to 8 billion years from now.",
      },
      {
        target: { kind: "nebula", key: "crab-nebula" },
        title: "Crab Nebula",
        caption: "A massive star ends in a supernova. This one was seen from Earth in 1054, and its wreckage is still expanding at about 1,500 km/s.",
      },
      {
        target: { kind: "pulsar", key: "crab-pulsar" },
        title: "Crab Pulsar",
        caption: "What is left of the star's core: a neutron star the size of a city, more massive than the Sun, turning 30 times a second. Its beams sweep past Earth on every turn.",
      },
      {
        target: { kind: "black-hole", key: "cygnus-x-1" },
        title: "Cygnus X-1",
        caption: "The heaviest stars can leave a black hole instead. This one, 7,200 light-years away, has 21 times the Sun's mass and feeds on the wind of its blue supergiant companion.",
      },
    ],
  },
  {
    id: "pulsar-clocks",
    title: "Pulsars: clocks in the sky",
    summary: "Spinning neutron stars and what their ticks reveal",
    stops: [
      {
        target: { kind: "pulsar", key: "vela-pulsar" },
        title: "Vela Pulsar",
        caption: "This neutron star, 900 light-years away, turns 11 times a second and is slowing down steadily. Every few years it suddenly spins up a little (a 'glitch'), as its superfluid interior hands spin to the crust.",
      },
      {
        target: { kind: "pulsar", key: "psr-j0437-4715" },
        title: "PSR J0437-4715",
        caption: "This old pulsar was spun up to 174 turns a second by gas from its companion, now a white dwarf. It is the nearest such millisecond pulsar, and so regular that it is timed in the search for gravitational waves.",
        view: "orbit",
      },
      {
        target: { kind: "pulsar", key: "hulse-taylor-pulsar" },
        title: "Hulse–Taylor pulsar",
        caption: "This pulsar orbits another neutron star every 7.75 hours. The orbit shrinks exactly as general relativity predicts for energy lost to gravitational waves, the first evidence, indirect, that they exist (Nobel Prize, 1993).",
        view: "orbit",
      },
      {
        target: { kind: "pulsar", key: "double-pulsar-a" },
        title: "The Double Pulsar",
        caption: "The only known pair of pulsars, orbiting each other every 2.45 hours. We see their orbit almost edge-on. They will merge in under 90 million years.",
        view: "orbit",
      },
      {
        target: { kind: "pulsar", key: "lich" },
        title: "Lich",
        caption: "The first planets ever confirmed beyond the Solar System (1992) orbit this pulsar. Two are about four times Earth's mass, and one about twice the Moon's. They were found from tiny shifts in the timing of its pulses.",
      },
    ],
  },
];

export function tourById(id: string | null): Tour | undefined {
  return id === null ? undefined : TOURS.find((tour) => tour.id === id);
}
