import type { SkyLayers } from "../../engine/sky/NightSkyEngine";
import { LIGHT_POLLUTION, LIGHT_POLLUTION_ORDER, type LightPollution } from "../../engine/sky/skyBrightness";

const LAYERS: readonly { key: keyof SkyLayers; label: string; detail: string }[] = [
  { key: "constellations", label: "Constellations", detail: "The 88 figures and their names" },
  { key: "labels", label: "Names", detail: "Bright stars, planets, the Moon" },
  { key: "guides", label: "Horizon grid and ecliptic", detail: "Altitude rings, compass bearings, the Sun's path" },
  { key: "ground", label: "Ground", detail: "Off: see the sky below the horizon" },
  { key: "binoculars", label: "Binoculars", detail: "About 3 magnitudes fainter than the eye" },
];

interface Props {
  layers: SkyLayers;
  light: LightPollution;
  limitMag: number;
  zenithMag: number;
  onToggle: (layer: keyof SkyLayers) => void;
  onLight: (light: LightPollution) => void;
}

/** What is drawn, and how much the sky is lit by towns. */
export function SkyLayersPanel({ layers, light, limitMag, zenithMag, onToggle, onLight }: Props) {
  return (
    <div className="sky-layers">
      <h2 className="eyebrow">Show</h2>
      <ul className="sky-toggle-list">
        {LAYERS.map((layer) => (
          <li key={layer.key}>
            <button type="button" className="sky-toggle" aria-pressed={layers[layer.key]} onClick={() => onToggle(layer.key)}>
              <span className="sky-toggle-box" aria-hidden="true" />
              <span>{layer.label}<small>{layer.detail}</small></span>
            </button>
          </li>
        ))}
      </ul>
      <h2 className="eyebrow">Light pollution</h2>
      <div className="sky-segments" role="radiogroup" aria-label="Light pollution">
        {LIGHT_POLLUTION_ORDER.map((option) => (
          <button key={option} type="button" role="radio" aria-checked={light === option} onClick={() => onLight(option)}>
            {LIGHT_POLLUTION[option].label}<small>{LIGHT_POLLUTION[option].bortle}</small>
          </button>
        ))}
      </div>
      <p className="sky-note">
        Overhead the sky is {zenithMag.toFixed(1)} mag/arcsec², so stars down to magnitude {limitMag.toFixed(1)} show
        {layers.binoculars ? " (with binoculars)" : ""}. The class is a typical value, not a measurement of this place.
      </p>
    </div>
  );
}
