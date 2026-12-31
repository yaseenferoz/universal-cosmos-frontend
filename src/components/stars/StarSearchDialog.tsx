import { ArrowUpRight, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { celestialService } from "../../services/api";
import type { CelestialObject } from "../../types/celestial";
import { PlanetSwatch } from "../controls/ObjectDock";
import { useExplorationStore } from "../../stores/explorationStore";
import { useStellarStore } from "../../stores/stellarStore";
import { Modal } from "../panels/Modal";
import { useDeepSkyCatalog } from "./useDeepSkyCatalog";
import { useStarCatalog } from "./useStarCatalog";
import { KIND_ICON, KIND_LABEL } from "./searchKinds";
import { describe, searchUniverse, suggestions, type Result, type SearchFocus } from "./universeSearch";

export function StarSearchDialog() {
  const [query, setQuery] = useState("");
  const catalog = useStarCatalog();
  const deep = useDeepSkyCatalog();
  const focus = useExplorationStore((s): SearchFocus => (s.collection === "Galaxies" ? "galaxies" : s.collection === "Nebulae" ? "nebulae"
    : s.collection === "Star clusters" ? "clusters" : s.collection === "Pulsars" ? "pulsars" : "stars"));
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  const results = useMemo<Result[]>(
    () => (query.trim().length < 2 ? suggestions(catalog, deep, focus) : searchUniverse(catalog, deep, query)),
    [catalog, deep, query, focus],
  );
  // Moons, asteroids, comets and spacecraft are in the Solar System's catalogue: list its matches
  // too, under their own heading (our planets already appear above, through the Sun).
  const trimmed = query.trim();
  const [solar, setSolar] = useState<{ query: string; objects: CelestialObject[] } | null>(null);
  useEffect(() => {
    if (trimmed.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      celestialService.search(trimmed, { signal: controller.signal })
        .then((objects) => { if (!controller.signal.aborted) setSolar({ query: trimmed, objects }); })
        .catch(() => undefined);
    }, 100);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [trimmed]);
  const rows = useMemo(() => results.map((result) => ({ result, row: describe(result, catalog, deep) })), [results, catalog, deep]);
  const listed = new Set(rows.map(({ row }) => row.name.toLowerCase()));
  const solarMatches = trimmed.length >= 2 && solar?.query === trimmed
    ? solar.objects.filter((object) => !listed.has(object.name.toLowerCase())).slice(0, 8) : [];
  const visit = (object: CelestialObject) => useExplorationStore.getState().selectObject(object.id);
  const choose = (result: Result) => {
    if (result.kind === "star") useStellarStore.getState().flyTo(result.star, result.planet);
    else useStellarStore.getState().flyToDeep(result.ref, result.ref.kind === "milky-way" ? 60_000 : undefined);
    useExplorationStore.getState().openDialog(null);
  };
  const counts = [
    catalog && `${catalog.proceduralStart.toLocaleString("en-US")} STARS`,
    catalog && `${(catalog.exoplanets?.planetCount ?? 0).toLocaleString("en-US")} PLANETS`,
    deep && `${deep.galaxies.count.toLocaleString("en-US")} GALAXIES`,
    deep && `${deep.nebulae.nebulae.length.toLocaleString("en-US")} NEBULAE`,
    deep && deep.clusters.clusters.length > 0 && `${deep.clusters.clusters.length.toLocaleString("en-US")} CLUSTERS`,
    deep && deep.pulsars.pulsars.length > 0 && `${deep.pulsars.pulsars.length.toLocaleString("en-US")} PULSARS`,
  ].filter(Boolean);
  return (
    <Modal title="Where to?" eyebrow={counts.length ? `SEARCH ${counts.join(" · ")}` : "SEARCH THE UNIVERSE"} className="search-dialog">
      <form onSubmit={(event) => { event.preventDefault(); if (results[0] !== undefined) choose(results[0]); else if (solarMatches[0]) visit(solarMatches[0]); }}>
        <label className="search-input">
          <Search size={16} aria-hidden="true" />
          <input ref={input} value={query} onChange={(event) => setQuery(event.target.value)}
            placeholder="Sirius, TRAPPIST-1 e, Andromeda, M 42, Pleiades, Sgr A*, Titan…" aria-label="Search stars, planets, galaxies, nebulae, clusters, black holes, pulsars and the Solar System" />
        </label>
      </form>
      <div className="search-result-heading">
        <span>{query.trim().length < 2 ? "SUGGESTIONS" : "SEARCH RESULTS"}</span>
        <span>{results.length} {results.length === 1 ? "OBJECT" : "OBJECTS"}</span>
      </div>
      <div className="search-results" aria-label="Search results" role="listbox">
        {!catalog && !deep ? <p className="empty-state">Loading the catalogues…</p> : results.length === 0 && solarMatches.length === 0
          ? <div className="empty-state"><Search size={28} aria-hidden="true" /><h3>Nothing found</h3><p>No catalogued star, planet, galaxy, nebula, cluster, black hole, pulsar or Solar System body matches.</p></div>
          : results.length === 0 ? <p className="search-none">No star, planet, galaxy, nebula, cluster, black hole or pulsar matches.</p>
          : rows.map(({ result, row }) => {
            const Icon = KIND_ICON[row.kind];
            return (
              <button key={row.key} className="star-search-result" data-kind={row.kind} role="option" aria-selected={false} onClick={() => choose(result)}>
                <span className="result-icon" title={KIND_LABEL[row.kind]}><Icon size={15} aria-hidden="true" /></span>
                <strong>{row.name}</strong>
                <small className="result-detail">{row.detail || KIND_LABEL[row.kind]}</small>
                <small className="result-distance">{row.distance}</small>
              </button>
            );
          })}
        {solarMatches.length > 0 && <>
          <div className="search-result-heading is-other">
            <span>IN THE SOLAR SYSTEM</span>
            <span>{solarMatches.length} {solarMatches.length === 1 ? "OBJECT" : "OBJECTS"}</span>
          </div>
          {solarMatches.map((object) => (
            <button key={object.id} className="search-result" role="option" aria-selected={false} onClick={() => visit(object)}>
              <PlanetSwatch object={object} />
              <span>
                <strong>{object.name}</strong>
                <small>{object.category}{object.parentId && object.parentId !== "sun" ? ` · ${object.parentId}` : ""}</small>
              </span>
              <ArrowUpRight size={17} />
            </button>
          ))}
        </>}
      </div>
      <div className="modal-footer">
        <span>Real catalogue objects · distances from the Sun</span>
        <span>↵ to travel</span>
      </div>
    </Modal>
  );
}
