import { Camera, CameraOff, Moon } from "lucide-react";
import { useLunarStore } from "../../stores/lunarStore";
import type { LunarTelemetry } from "../../types/lunar";
import type { TerrainManifest } from "../../types/terrain";
import { nearbyOffset } from "../../services/terrain/siteOffset";
import { showsIllustrativeRocks } from "../../services/terrain/measuredSites";

const distance = (meters: number) => meters >= 1000 ? `${(meters / 1000).toFixed(2)} km` : `${meters.toFixed(1)} m`;

/** Where the spacecraft that landed here stands: it is in the orbital image, not drawn as a model. */
export function LanderNote({ manifest }: { manifest: TerrainManifest | undefined }) {
  const lander = manifest?.lander;
  if (!manifest || !lander) return null;
  const { metres, direction } = nearbyOffset(manifest.landingRegion, lander, manifest.radiusM);
  const relief = lander.reliefM !== undefined && lander.reliefM >= 0.3
    ? ` The stereo heights rise about ${lander.reliefM.toFixed(1)} m where it stands: the spacecraft itself, smoothed over a few posts by stereo matching.`
    : "";
  return <p>
    The spacecraft is not drawn as a model: it shows in the orbital image on the ground, with its shadow,
    about {Math.round(metres)} m {direction} of where you arrive.{relief} {lander.position}.
  </p>;
}

/** Credit line for the registered photograph while it is on screen; shown even when collapsed. */
export function SurfacePhotoCredit({ telemetry, manifest }: { telemetry: LunarTelemetry; manifest: TerrainManifest | undefined }) {
  const panorama = manifest?.panoramas?.[0];
  if (!panorama || !telemetry.photoVisible) return null;
  return <p className="surface-photo-credit" role="status">
    <Camera size={13} aria-hidden="true" /> {panorama.byline} · {panorama.acquired.split(":")[0]} · {panorama.credit}
  </p>;
}

/**
 * At night the photograph (taken by day) is hidden, and while the Sun is low it is faded; point to
 * Skip to daylight. Shown even when collapsed.
 */
export function SurfaceNightNote({ telemetry }: { telemetry: LunarTelemetry }) {
  if (telemetry.phase !== "surface" || !telemetry.photoAvailable || telemetry.solarAltitudeDeg > 3) return null;
  return <p className="surface-photo-credit" role="status">
    <Moon size={13} aria-hidden="true" /> {telemetry.solarAltitudeDeg < 0 ? "Night at the site." : "The Sun is low at the site."} The
    surface photograph shows in full by day: use Skip to daylight.
  </p>;
}

/** Show or hide the registered photograph, and say where it can be seen. */
export function SurfacePhotoToggle({ telemetry, manifest }: { telemetry: LunarTelemetry; manifest: TerrainManifest | undefined }) {
  const photoEnabled = useLunarStore(state => state.photoEnabled);
  const panorama = manifest?.panoramas?.[0];
  if (!telemetry.photoAvailable || !panorama) return null;
  return <div className="surface-photo">
    <button type="button" className="surface-photo-toggle" aria-pressed={photoEnabled}
      onClick={() => useLunarStore.getState().setPhotoEnabled(!photoEnabled)}>
      {photoEnabled ? <Camera size={14} /> : <CameraOff size={14} />}
      Surface photograph: {photoEnabled ? "shown" : "hidden"}
    </button>
    <p>
      {panorama.title}, {panorama.acquired}. It surrounds you {panorama.standing}, and fades as you walk away or
      after sunset, leaving the measured terrain.
      {telemetry.phase === "surface" && !telemetry.photoVisible && photoEnabled && telemetry.solarAltitudeDeg > 3 && " Walk back to the landing spot to see it."}
    </p>
  </div>;
}

/** Source, credit and registration of the photograph, for a provenance section. */
export function SurfacePhotoSource({ manifest }: { manifest: TerrainManifest | undefined }) {
  const panorama = manifest?.panoramas?.[0];
  if (!panorama) return null;
  return <p>
    <a href={panorama.sourceUrl} target="_blank" rel="noreferrer">{panorama.title}</a><br />
    {panorama.credit}. {panorama.reference}.<br />
    {panorama.registration} Fit residual {panorama.registrationRmsDeg.toFixed(2)}°.
  </p>;
}

/** What the heights are measured from, and the smallest landforms they can hold. */
function heightLimits(manifest: TerrainManifest): string {
  if (manifest.bodyId === "earth") return "Heights are metres above mean sea level, from airborne lidar or satellite radar; each model smooths anything smaller than about two of its posts, so boulders and single trees are not in the terrain.";
  const datum = manifest.bodyId === "mars" ? "metres above the MOLA areoid"
    : `metres relative to a ${(manifest.radiusM / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 })} km sphere`;
  return `Heights are ${datum}; stereo matching smooths anything smaller than a few posts, so individual rocks under about a metre are not in the terrain.`;
}

/** Colour photographs keep their own colour; single-band ones set brightness over the global map. */
function imageryLimits(manifest: TerrainManifest): string {
  const layers = manifest.tiles.flatMap(tile => tile.imagery ? [tile.imagery] : []);
  if (layers.length && layers.every(layer => !layer.monochrome))
    return "The images are colour photographs from aircraft or satellites, shown as taken, with the shadows and season of their own dates.";
  const tinted = layers.some(layer => layer.monochrome?.tintLinear);
  const instruments = manifest.sources.some(source => source.id.includes("ctx")) ? "HiRISE RED, CTX" : "HiRISE RED and other single-band mosaics";
  return `The orbital images are single-band (${instruments}); ${tinted ? "their colour is the rover photograph's ground colour at the global map's brightness" : "they set brightness only, over the global map's colour"}, and they keep the shadows of their own acquisition times.`;
}

/** Readouts, photograph control and provenance for a measured site on a body other than the Moon. */
export function MeasuredSitePanel({ telemetry, manifest }: { telemetry: LunarTelemetry; manifest: TerrainManifest | undefined }) {
  const datum = manifest?.bodyId === "mars" ? "Elevation (areoid)" : manifest?.bodyId === "earth" ? "Elevation (sea level)" : "Datum elevation";
  return <>
    {telemetry.phase === "loading" ? <p role="status">Loading measured heights and images…</p> : <>
      <dl className="lunar-readouts">
        <div><dt>Latitude / longitude</dt><dd>{telemetry.latDeg.toFixed(4)}° / {telemetry.lonDeg.toFixed(4)}° E</dd></div>
        <div><dt>Height above terrain</dt><dd>{distance(telemetry.altitudeM)}</dd></div>
        <div><dt>{datum}</dt><dd>{telemetry.elevationM.toFixed(1)} m</dd></div>
        <div><dt>Sun altitude</dt><dd>{telemetry.solarAltitudeDeg.toFixed(1)}°</dd></div>
      </dl>
      <p className="lunar-stream-status">
        Height posts here: {telemetry.resolutionM >= 1000 ? `${(telemetry.resolutionM / 1000).toFixed(1)} km` : `${telemetry.resolutionM.toFixed(0)} m`} · {telemetry.visibleTiles} terrain patches · {telemetry.pendingTiles} loading
      </p>
    </>}
    <SurfacePhotoToggle telemetry={telemetry} manifest={manifest} />
    {telemetry.coverageNotice && <p className="lunar-coverage" role="status">{telemetry.coverageNotice}</p>}
    {manifest && <details className="lunar-source-details">
      <summary>Measurements & limits</summary>
      <p>
        Every height and image pixel here is a measurement. {heightLimits(manifest)} {imageryLimits(manifest)}
        {showsIllustrativeRocks(manifest) ? " Scattered stones and close-up grain are illustrative." : " Close-up grain is an illustrative material texture."}
      </p>
      <LanderNote manifest={manifest} />
      <SurfacePhotoSource manifest={manifest} />
      {manifest.sources.map(source => <p key={source.id}>
        <a href={source.sourceUrl} target="_blank" rel="noreferrer">{source.title}</a><br />
        {source.attribution}<br />
        {source.notes}
      </p>)}
    </details>}
  </>;
}
