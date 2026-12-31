/**
 * Shareable links: the address names what is on screen, so a copied or shared address opens
 * there. One query parameter per kind of target, e.g. `?object=saturn`, `?star=sirius`,
 * `?pulsar=crab-pulsar`, `?exoplanet=trappist-1-e`, `?eclipse=2027-08-02` (the eclipse panel on
 * Earth), `?sky=tokyo` (the night sky from a place; `?sky=35.68_139.77` for coordinates, `?sky=tonight`
 * for a city near the viewer), or `?view=overview`. The default view
 * (Earth in the Solar System) is the bare address.
 *
 * Keys are slugs of names, so links stay readable and survive catalogue rebuilds. Where two
 * objects share a slug, the later ones are written `slug~index` (data/stars/starLinks.ts).
 */
export type LinkKind = "sky" | "eclipse" | "object" | "star" | "exoplanet" | "galaxy" | "nebula" | "cluster" | "black-hole" | "pulsar";
export type LinkView = "overview" | "stars" | "milky-way";
export type LinkTarget = { kind: "view"; view: LinkView } | { kind: LinkKind; key: string };

/** In the order they are read when an address has more than one. */
export const LINK_KINDS: readonly LinkKind[] = ["sky", "eclipse", "object", "exoplanet", "star", "pulsar", "black-hole", "cluster", "nebula", "galaxy"];
const VIEWS: readonly LinkView[] = ["overview", "stars", "milky-way"];
const MAX_KEY_LENGTH = 120;

/** Lower case, accents and apostrophes dropped, any other run of punctuation or space as one hyphen; "+" is kept (pulsar names). */
export function linkSlug(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9+]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** The target named by an address's query string, or null for the default view or nonsense. */
export function parseLink(search: string): LinkTarget | null {
  const params = new URLSearchParams(search);
  const view = params.get("view");
  for (const kind of LINK_KINDS) {
    const raw = params.get(kind);
    if (raw === null) continue;
    // A "+" typed into an address arrives as a space; keys have no spaces, so it was a "+".
    const key = raw.trim().toLowerCase().replace(/ /g, "+");
    if (key.length > 0 && key.length <= MAX_KEY_LENGTH) return { kind, key };
  }
  return view !== null && (VIEWS as readonly string[]).includes(view) ? { kind: "view", view: view as LinkView } : null;
}

/** The query string for a target ("" for the default view), with a leading "?". */
export function formatLink(target: LinkTarget | null): string {
  if (target === null) return "";
  const params = new URLSearchParams();
  if (target.kind === "view") params.set("view", target.view);
  else params.set(target.kind, target.key);
  return `?${params.toString()}`;
}

export function sameLink(a: LinkTarget | null, b: LinkTarget | null): boolean {
  return formatLink(a) === formatLink(b);
}
