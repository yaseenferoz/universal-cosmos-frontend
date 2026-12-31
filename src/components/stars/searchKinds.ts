import { CircleDot, Cloud, Galaxy, Orbit, Radio, Sparkles, Sun, type LucideIcon } from "lucide-react";

/** Kinds of star-map search results, with their icons and labels: light enough for the Solar System's search. */
export type RowKind = "star" | "planet" | "galaxy" | "nebula" | "cluster" | "black-hole" | "pulsar";
/** One display row: what it is, its name, a one-line description and its distance from the Sun. */
export interface Row { key: string; kind: RowKind; name: string; detail: string; distance: string }

export const KIND_ICON: Record<RowKind, LucideIcon> = { star: Sun, planet: Orbit, galaxy: Galaxy, nebula: Cloud, cluster: Sparkles, "black-hole": CircleDot, pulsar: Radio };
export const KIND_LABEL: Record<RowKind, string> = { star: "Star", planet: "Planet", galaxy: "Galaxy", nebula: "Nebula", cluster: "Star cluster", "black-hole": "Black hole", pulsar: "Pulsar" };
