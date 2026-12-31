import { useState, type FormEvent } from "react";
import { LocateFixed } from "lucide-react";
import { SKY_PLACES, customPlace, type SkyPlace } from "../../data/sky/skyPlaces";

const GROUPS: readonly { kind: SkyPlace["kind"]; title: string }[] = [
  { kind: "city", title: "Cities" }, { kind: "observatory", title: "Dark-sky observatories" }, { kind: "pole", title: "The poles" },
];

interface Props {
  current: SkyPlace;
  onChoose: (place: SkyPlace) => void;
}

/** Where to stand: your location (asked for only on request, never sent anywhere), a listed place, or coordinates. */
export function SkyPlacePicker({ current, onChoose }: Props) {
  const [filter, setFilter] = useState("");
  const [locating, setLocating] = useState<"idle" | "busy" | "error">("idle");
  const [lat, setLat] = useState(current.latDeg.toFixed(2));
  const [lon, setLon] = useState(current.lonDeg.toFixed(2));
  const query = filter.trim().toLowerCase();
  const locate = () => {
    if (!("geolocation" in navigator)) return setLocating("error");
    setLocating("busy");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating("idle");
        const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
        onChoose({ ...customPlace(position.coords.latitude, position.coords.longitude, "Your location", "device"), timeZone });
      },
      () => setLocating("error"),
      { maximumAge: 600_000, timeout: 15_000 },
    );
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const latitude = Number(lat), longitude = Number(lon);
    if (Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180)
      onChoose(customPlace(latitude, longitude));
  };
  return (
    <div className="sky-places">
      <button type="button" className="sky-locate" onClick={locate} disabled={locating === "busy"}>
        <LocateFixed size={15} aria-hidden="true" />
        <span>{locating === "busy" ? "Finding your location…" : "Use my location"}<small>Stays on this device; used only to draw the sky</small></span>
      </button>
      {locating === "error" && <p className="sky-note" role="alert">Your location is unavailable. Choose a place or type coordinates.</p>}
      <label className="sky-filter">
        <span className="sr-only">Find a place</span>
        <input type="search" placeholder="Find a place" value={filter} onChange={(event) => setFilter(event.target.value)} />
      </label>
      {GROUPS.map((group) => {
        const places = SKY_PLACES.filter((place) => place.kind === group.kind && (!query || place.name.toLowerCase().includes(query)));
        if (places.length === 0) return null;
        return (
          <section key={group.kind} aria-label={group.title}>
            <h2 className="eyebrow">{group.title}</h2>
            <ul className="sky-place-list">
              {places.map((place) => (
                <li key={place.id}>
                  <button type="button" aria-current={place.id === current.id ? "true" : undefined} onClick={() => onChoose(place)}>
                    {place.name}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <form className="sky-coordinates" onSubmit={submit} aria-label="Coordinates">
        <h2 className="eyebrow">Coordinates</h2>
        <label>Latitude<input inputMode="decimal" value={lat} onChange={(event) => setLat(event.target.value)} aria-describedby="sky-coordinate-hint" /></label>
        <label>Longitude<input inputMode="decimal" value={lon} onChange={(event) => setLon(event.target.value)} aria-describedby="sky-coordinate-hint" /></label>
        <button type="submit">Go</button>
        <small id="sky-coordinate-hint">Degrees; north and east positive. Times then show in UTC.</small>
      </form>
    </div>
  );
}
