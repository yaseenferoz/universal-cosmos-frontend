import { ArrowUpRight, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { celestialService } from "../../services/api";
import type { CelestialObject } from "../../types/celestial";
import { useExplorationStore } from "../../stores/explorationStore";
import { PlanetSwatch } from "../controls/ObjectDock";
import { Modal } from "../panels/Modal";
import { KIND_ICON, KIND_LABEL } from "../stars/searchKinds";
import type { UniverseMatch } from "../stars/universeSearch";

/** Matches beyond the Solar System for one query; null while they are being looked up. */
interface Beyond { query: string; matches: UniverseMatch[] | null; error: boolean }

/** Queries this long or longer also search the star map's catalogues. */
const BEYOND_MIN_LENGTH = 2;

export function SearchDialog() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<CelestialObject[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [beyond, setBeyond] = useState<Beyond | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setBusy(true);
    setError(null);
    const timer = window.setTimeout(() => {
      celestialService
        .search(query, { signal: controller.signal })
        .then((objects) => {
          if (!controller.signal.aborted) {
            setResults(objects);
            setBusy(false);
          }
        })
        .catch((reason: unknown) => {
          if (!controller.signal.aborted) {
            setError(
              reason instanceof Error
                ? reason.message
                : "Search is unavailable. Please try again.",
            );
            setBusy(false);
          }
        });
    }, 100);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);
  // Stars, exoplanets, galaxies, nebulae, clusters, black holes and pulsars: their search and
  // catalogues load on the first query (then stay loaded for the star map), so opening Search
  // and the Solar System's own results stay as quick as before.
  const trimmed = query.trim();
  useEffect(() => {
    if (trimmed.length < BEYOND_MIN_LENGTH) return;
    let live = true;
    setBeyond({ query: trimmed, matches: null, error: false });
    const timer = window.setTimeout(() => {
      import("../stars/universeSearch")
        .then((module) => module.searchBeyondSolarSystem(trimmed))
        .then((matches) => { if (live) setBeyond({ query: trimmed, matches, error: false }); })
        .catch(() => { if (live) setBeyond({ query: trimmed, matches: [], error: true }); });
    }, 150);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [trimmed]);
  const selectObject = useExplorationStore((s) => s.selectObject);
  const searchingBeyond = trimmed.length >= BEYOND_MIN_LENGTH;
  const current = searchingBeyond && beyond?.query === trimmed ? beyond : null;
  const beyondMatches = current?.matches ?? [];
  const travel = (match: UniverseMatch) => {
    useExplorationStore.getState().openDialog(null);
    const place = match.result.kind === "deep" ? { ref: match.result.ref } : { star: match.result.star, planet: match.result.planet };
    void import("../../features/stars/starMapLinks").then((module) => module.travelOnStarMap(place));
  };
  const beyondDone = current !== null && current.matches !== null && !current.error;
  const nothingAnywhere = !busy && results.length === 0 && (!searchingBeyond || (beyondDone && beyondMatches.length === 0));
  return (
    <Modal
      title="Where will you go?"
      eyebrow="FIND YOUR NEXT PERSPECTIVE"
      className="search-dialog"
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy && !error && results[0]) selectObject(results[0].id);
          else if (!busy && beyondMatches[0]) travel(beyondMatches[0]);
        }}
      >
        <label className="search-input">
          <Search size={20} />
          <input
            ref={input}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Saturn moons, Sirius, Andromeda, Crab Pulsar…"
            aria-label="Search the Solar System, stars, planets, galaxies, nebulae, clusters, black holes and pulsars"
            autoComplete="off"
            maxLength={100}
          />
          <kbd>ESC</kbd>
        </label>
      </form>
      <div className="destination-filters" aria-label="Browse destinations">
        {["All", "Moons", "Asteroids", "Saturn moons", "Uranus moons"].map((label) => (
          <button key={label} aria-pressed={query === (label === "All" ? "" : label)}
            onClick={() => setQuery(label === "All" ? "" : label)}>{label}</button>
        ))}
      </div>
      <div className="search-result-heading">
        <span>{query ? "IN THE SOLAR SYSTEM" : "OUR SOLAR SYSTEM"}</span>
        <span>
          {busy
            ? "SEARCHING…"
            : `${results.length} ${results.length === 1 ? "OBJECT" : "OBJECTS"}`}
        </span>
      </div>
      <div
        className="search-results"
        aria-label="Search results"
        aria-busy={busy || (searchingBeyond && current?.matches === null)}
      >
        {error ? (
          <p className="empty-state" role="alert">
            {error}
          </p>
        ) : nothingAnywhere ? (
          <div className="empty-state">
            <Search size={28} />
            <h3>Nothing found</h3>
            <p>No Solar System body, star, planet, galaxy, nebula, cluster, black hole or pulsar matches.</p>
          </div>
        ) : !busy && results.length === 0 ? (
          <p className="search-none">No Solar System body matches.</p>
        ) : (
          results.map((object) => (
            <button
              key={object.id}
              className="search-result"
              disabled={busy}
              onClick={() => selectObject(object.id)}
            >
              <PlanetSwatch object={object} />
              <span>
                <strong>{object.name}</strong>
                <small>{object.category}{object.parentId && object.parentId !== "sun" ? ` · ${object.parentId}` : ""}</small>
              </span>
              <ArrowUpRight size={17} />
            </button>
          ))
        )}
        {searchingBeyond && !nothingAnywhere && (
          <>
            <div className="search-result-heading is-other">
              <span>BEYOND THE SOLAR SYSTEM</span>
              <span>{current?.matches == null ? "SEARCHING THE STARS…" : `${beyondMatches.length} ${beyondMatches.length === 1 ? "OBJECT" : "OBJECTS"}`}</span>
            </div>
            {current?.error && <p className="search-none" role="alert">The star catalogues could not be loaded. Check the connection and retry.</p>}
            {current?.matches?.length === 0 && !current.error && <p className="search-none">No star, planet, galaxy, nebula, cluster, black hole or pulsar matches.</p>}
            {beyondMatches.map(({ result, row }) => {
              const Icon = KIND_ICON[row.kind];
              return (
                <button key={row.key} className="star-search-result" data-kind={row.kind} onClick={() => travel({ result, row })}>
                  <span className="result-icon" title={KIND_LABEL[row.kind]}><Icon size={15} aria-hidden="true" /></span>
                  <strong>{row.name}</strong>
                  <small className="result-detail">{row.detail || KIND_LABEL[row.kind]}</small>
                  <small className="result-distance">{row.distance}</small>
                </button>
              );
            })}
          </>
        )}
      </div>
      <div className="modal-footer">
        <span>Real bodies, stars and galaxies · catalogues are not exhaustive</span>
        <span>↵ to travel</span>
      </div>
    </Modal>
  );
}
