# Universal Cosmos guide

This guide describes each part of the explorer in detail, along with its scales, rendering and backend integration. For an overview and setup instructions, see the [README](README.md). Sources and limits for every dataset are in [ASSET_SOURCES.md](ASSET_SOURCES.md).

**Contents**

- [Controls](#controls)
- [The Solar System](#the-solar-system)
- [Observing the Sun and exposure](#observing-the-sun-and-exposure)
- [Landing on the Moon](#landing-on-the-moon)
- [Planetary descents](#planetary-descents)
- [Visiting the ISS](#visiting-the-iss)
- [Stars, galaxies, nebulae and clusters](#stars-galaxies-nebulae-and-clusters)
- [Scientific model and scales](#scientific-model-and-scales)
- [Imagery and lighting](#imagery-and-lighting)
- [Rendering quality](#rendering-quality)
- [Architecture](#architecture)
- [Backend integration](#backend-integration)
- [Search engine setup](#search-engine-setup)
- [Validation](#validation)

## Controls

| Action | Desktop | Touch |
| --- | --- | --- |
| Rotate / look | Left-drag | One-finger drag |
| Zoom | Mouse wheel | Pinch with two fingers |
| Pan | Right-drag | Two-finger drag |
| Select a body | Click | Tap |
| Travel to a body | Double-click | Double-tap |
| Move | W / A / S / D | Rotate, pan, zoom and focus controls |
| Move vertically | Q / E | Two-finger pan |
| Leave focus / close a panel | Escape | Close or reset-view button |

**Opening view.** The explorer opens in Earth orbit, with the navigation menu and detailed information collapsed.

**Panels and menus:**
- Search is always available.
- The destination strip appears only in Solar System Overview.
- The navigation menu works on both desktop and mobile.
- Object details open as a side panel on desktop and as a compact bottom sheet on phones.
- Selecting an object in the overview enters Exploration mode and travels toward it.
- The menu's **Galaxies**, **Nebulae** and **Star clusters** collections switch to star mode and open search on that collection. **Deep space · cosmic web** flies out past the Milky Way.

**Camera.** Click or tab into the viewport before using the movement keys. The orbit camera rotates around the selected body. Free flight supports looking, translating, panning and zooming.

**Time:**
- The clock starts at current UTC in Real time mode.
- The time menu also offers 0.01, 0.1, 1, 10 and 100 simulated days per second.
- Real time resynchronizes when a hidden tab resumes.
- Pause freezes orbital and axial motion; you can still look and move around.
- **Reset time** returns to current UTC. **Reset view** restores the selected or last exploration target, or the full overview.

**Keyboard shortcuts:** `/` opens search and `?` opens the flight manual.

## The Solar System

The catalogue contains 515 real objects:
- the Sun, the eight planets and Earth's Moon;
- 458 natural satellites: every moon JPL lists for Mars, Jupiter, Saturn, Uranus, Neptune and Pluto, except Daphnis and S/2025 U 1;
- dwarf planets: Pluto, Eris, Haumea, Makemake, Gonggong, Quaoar, Orcus and Sedna;
- notable asteroids: Ceres, Vesta, Pallas, Hygiea, Psyche, Eros, Itokawa, Ryugu, Bennu, Didymos, Apophis and others;
- Arrokoth and seven periodic comets;
- three spacecraft in Earth orbit: the International Space Station, the Hubble Space Telescope and the Tiangong space station;
- six deep-space spacecraft: the James Webb Space Telescope, Voyager 1 and 2, New Horizons, Parker Solar Probe and Juno.

**Spacecraft positions.** With the backend connected, each spacecraft is placed from its current public orbital elements (CelesTrak; NORAD 25544, 20580 and 48274), propagated with SGP4 for the displayed moment.
- The position is turned with exactly the rotation used to draw Earth (sidereal spin and pole), so the craft sits over its true ground point.
- The information panel shows the live altitude, the ground point, and the period and inclination from the elements. The position caption says "Live orbit (SGP4)", with the elements' epoch.
- Elements are refreshed every few hours and are not used more than 14 days from their epoch, for example when you speed time far ahead. Then, and in offline mode, each craft follows an illustrative circular orbit at its nominal altitude and inclination, labelled "Modeled circular orbit".
- Hubble uses NASA's simplified 3D model, loaded when you select it; its pointing is illustrative. Tiangong is a simple illustrative marker. Only the ISS has an interior (Visit ISS).

**Deep-space spacecraft.** JWST, the Voyagers, New Horizons, Parker Solar Probe and Juno follow trajectories from NASA JPL's Horizons system, bundled with the app (no network request to JPL). Details are in [EPHEMERIS.md](EPHEMERIS.md#deep-space-spacecraft).
- **Panel.** The information panel shows:
  - the distance from the Sun and from Earth (for Juno, from Jupiter in Jupiter radii);
  - the speed relative to the Sun, Earth or Jupiter;
  - the one-way light time from Earth, which is how old the craft's latest signal is when it arrives.
- **Position caption.** It says which kind of trajectory applies at the displayed date:
  - "as flown": reconstructed from tracking;
  - "predicted": beyond the last tracking data;
  - "approximate": the Voyagers' early mission-design trajectory;
  - "Approximate orbit (gap in Horizons)": Parker from 16 November 2026 to 5 April 2027, a two-body bridge because Horizons currently serves no states there.
- **Trail.** A trail shows the path: past brighter, future fainter. Voyager and New Horizons show their whole journey; the others show a window around the displayed date.
  - In Overview, trails are drawn around the craft's parent at the compressed Overview scale.
  - In Exploration they appear when the craft is selected.
- **Flybys.** During a flyby the craft is placed relative to the planet as drawn, so it passes at the true distance from the planet even though the planet's own position is approximate.
- **Coverage.** Outside its coverage a craft is hidden:
  - JWST, the Voyagers, New Horizons and Parker from launch;
  - Juno only from June 2016, on its approach to Jupiter (its cruise from Earth is not included);
  - until the end of each trajectory (2028–2099).
- **Models.** JWST, the Voyagers, Juno and Parker use NASA's 3D models at true size. New Horizons is an illustrative marker. Their pointing is illustrative.

**Where the data comes from.** The 474 JPL-generated bodies come from `scripts/prepare-solar-system-bodies.py` ([EPHEMERIS.md](EPHEMERIS.md)). Most of them have no surface map, so they are drawn as plain spheres. Sizes without a published measurement are labelled "Not measured".

**Search and overview.** Search accepts "asteroids", "moons" and "Saturn moons". Overview groups destinations by parent and shows a planet's small moons when it is selected.

**What you can do at each body.** The eight planets support reconstructed descents. Earth's Moon has measured landing terrain. The other bodies offer orbital exploration only.

**Positions.** Planets and the Moon are placed by offline analytic ephemerides. Every other moon, dwarf planet, asteroid and comet uses JPL orbits fitted to, or sampled from, Horizons. All of these are validated against Horizons, with the accuracy given per body in [EPHEMERIS.md](EPHEMERIS.md). Only the ISS follows a chosen phase on a circular path.

**Nine added moons.** The nine Saturnian and Uranian moons added earlier take their values from [JPL physical parameters](https://ssd.jpl.nasa.gov/sats/phys_par/) and [JPL mean elements](https://ssd.jpl.nasa.gov/sats/elem/):
- mean radius and GM, with mass and surface gravity derived from GM;
- mean distance and period from the J2000 SAT441/URA182 elements.

Their synchronous rotation and zero axial tilt are display approximations.

**HTTP mode.** In HTTP mode, ten core identities come from the backend and the rest from the bundled catalogue. Backend UUIDs are never invented for bodies the backend doesn't have.

This is an educational visualization, not a navigation instrument. For research-grade positions, use [JPL Horizons](https://ssd.jpl.nasa.gov/horizons/).

## Observing the Sun and exposure

**Opening the Sun.** Select the Sun through search or Solar System Overview to open its observation controls.
- The Sun keeps its 695,700 km nominal radius.
- Its panel reports distance from the solar centre, apparent diameter, unobscured irradiance and the visible fraction of the photosphere.
- Distance presets place the observer at Mercury-, Earth-, Jupiter- or Neptune-like mean orbital distances. They don't move to those planets' actual positions.
- The Sun supports approach and observation, but not landing.

**Exposure settings.** **Settings** provides:
- global automatic exposure, exposure compensation and manual exposure;
- a faint-corona toggle;
- bounded optical-glare strength.

These controls also apply to the Moon's surface view. Each +1 EV doubles exposure, and switching to manual keeps the current exposure. Overview normalizes illumination for its diagrammatic presentation.

**How automatic exposure works.** It prioritizes the selected world's illumination and limits the effect of a visible Sun to one EV. It is not a GPU image histogram or a calibrated camera meter.

**Solar detail filter.** This is an explicit, off-by-default automatic-exposure mode for inspecting the photosphere. It dims the rest of the scene on purpose and never changes physical illumination.

**Look at Sun and Go to Day Side.** In Exploration mode, **Look at Sun** turns the camera without moving it, and **Go to Day Side** travels around the selected world to its lit hemisphere.

**Diagnostics.** The rendering-diagnostics button shows low-rate model-space camera and Sun values: distance, angular diameter, positions, directions, field of view, phase and exposure.

**Physical lighting.** Sunlight follows the inverse-square law, normalized to 1,361 W/m² at 1 AU. Where the device supports it, the world and lunar passes are composed in one bounded linear HDR target followed by a single output transform. Other devices use an identified direct-output fallback.

**The photosphere.** It is white, with approximate limb darkening and synthetic, resolution-aware granulation.
- The optional corona is an analytic visualization and is omitted at Low quality.
- The glare control is a bounded camera-optics approximation.
- Neither represents observed solar activity: no prominence or sunspot data is installed.

**Eclipses.** Finite-disk occultation affects solar visibility and the illumination of the receiving body separately, so a camera eclipse doesn't darken the whole Solar System. Eclipses follow the modelled geometry and are not a substitute for published eclipse predictions.

See [SOLAR_SOURCES.md](SOLAR_SOURCES.md) for sources, constants, exposure choices and approximation limits.

## Landing on the Moon

1. In Moon Exploration mode, choose **Descend to surface** on the Taurus–Littrow card.
2. The explorer loads measured regional data, approaches the Apollo 17 region and descends. You can cancel loading; failed requests offer a retry.
3. Drag the viewport, or use the arrow keys, to look around. Walk within the prepared region with **W / A / S / D** or the on-screen arrows; hold Shift to walk faster. The observer's eye height can be set from 1.2 to 2.5 metres.
4. The surface panel shows latitude and longitude, datum elevation, height above terrain, modelled Sun altitude, source spacing and loading status. Collapse the panel with its chevron to clear the view. The Moon has a black, airless sky.
5. Choose **Return to orbit** to ascend and resume ordinary exploration.

**The landing region.** The site is at 20.1908° N, 30.7717° E.
- NASA LROC stereo elevation and registered orthophotos cover a 2.56 km square at 5-metre sampling.
- Around it, a 20.48 km square of context is sampled at 40 metres.
- A coarse global LOLA grid supplies distant terrain.
- The packaged terrain is about 6.52 MB and loads through bounded requests and caches.

**What the data can't show.** Five-metre sampling doesn't resolve rocks, footprints or centimetre-scale soil. Close-up grain and scattered stones are explicitly illustrative; they don't change measured elevations or collision. Stereo artefacts, missing context coverage and lighting baked into the orthophotos remain, and are disclosed.

See [LUNAR_DATA.md](LUNAR_DATA.md) for coverage, accuracy, attribution and preparation, and [PLANETARY_ENGINE.md](PLANETARY_ENGINE.md) for the coordinate, rendering and navigation architecture.

## Planetary descents

**Starting a descent:**
- On Mercury, Venus, Earth or Mars, choose **Descend to surface**.
- On Jupiter, Saturn, Uranus and Neptune, choose **Descend into atmosphere**. Movement is held 25 km above the catalogue reference radius, because these planets have no solid surface to land on.

The descend and return button stays visible when details are collapsed, including on phones. Expand the planet card for coordinates, altitude, modelled Sun altitude and environment limits. **Return to orbit** restores orbital exploration.

**What you are seeing.** These eight environments use labelled generated terrain or haze, body-specific colours and modelled solar illumination. They are not measured landing sites or weather simulations.
- Mars has reconstructed layered uplands, shallow dunes, slope-dependent dust and bedrock colours, and dusty haze.
- Mercury has irregular crater bowls and rims.
- Earth has rolling dry uplands.
- Venus has rocky plains with diffuse daylight.
- Giant-planet atmospheres use irregular, multiscale cloud variation.

**Lighting.** Local illumination separates direct and scattered light, and there is no artificial solar ambient light at night.

**Texture detail.** Desktop **High** quality loads 2048-pixel photographic soil and stone detail; other presets and phones use 1024-pixel maps. Higher texture resolution doesn't increase measured terrain resolution.

See [PLANETARY_APPEARANCE_AUDIT.md](PLANETARY_APPEARANCE_AUDIT.md) for validation and remaining limits.

## Visiting the ISS

**Getting there.** Select **Earth → Visit ISS**, or search for **ISS**.

**Outside the station.** Drag to orbit NASA's exterior model, and scroll or pinch to approach. Use **Sunward view** to see the solar disk.

**Inside the station.** Choose **Enter station** to go inside NASA Astrobee / IGOAL textured geometry for Unity, Destiny, Harmony, Columbus, Kibo, Tranquility and the Cupola.
- Drag to look; use W A S D or the arrows to float, and Q / E to move down and up. Touch buttons and module jumps are also available.
- Hatches connect the modules, and NASA simulator keep-in volumes bound movement.
- **Go to Cupola** gives the window view of Earth.

**Earth observation controls:**
- play or pause the modelled orbit;
- set its speed (starting at 1×, real time);
- scrub through the current orbit;
- move between successive ground tracks;
- jump to the next daylight pass over a named region.

**On phones.** The controls start closed so the station fills the screen, and open as a sheet.

**Leaving.** **Return to Earth** restores planetary exploration. Escape goes from the interior to the exterior, then back to Earth.

**Live orbit.** With the backend connected, the station is shown where the ISS really is:
- The backend fetches the ISS's public orbital elements (NORAD 25544) from CelesTrak, at most every two hours.
- The browser propagates them with SGP4 for the moment shown. Earth turns by sidereal time, and the Sun is placed for the date (±0.01°).
- Altitude, the limb and sunrise/sunset timing use the real orbit (about 415–440 km above the ground, varying around each orbit).
- A **LIVE** marker shows when you're seeing the present moment. Pausing, changing speed, scrubbing, skipping or jumping to a region leaves live mode; **Back to live** returns.
- Positions match independent trackers to about a kilometre near the element epoch, and accuracy degrades with time from it. The panel shows the epoch's age, warns past three days, and stops using elements older than 14 days.
- The station's attitude is simplified to face Earth.

**Offline (illustrative) orbit.** Without the backend, a circular 400 km, 51.6° orbit is shown instead, with a Kepler period of about 92.6 minutes. Its starting point, Sun direction and attitude are illustrative, and there is no dated epoch.

**Solar arrays.** The arrays turn to face the Sun as on the real station. The solar alpha rotary joints turn the outboard trusses, and a beta gimbal turns each of the eight wings. Tracking is ideal: there are no feathering or parking modes.

**Not included:** Russian modules, current visiting spacecraft and astronaut dynamics.

**Light and atmosphere:**
- **The Sun** is a 0.53° white disk with limb darkening. Earth hides it below the limb, which sits about 20° below the horizontal at the station's altitude (19.8° at 400 km).
- **Its glare** is what a camera exposed for the sunlit station records: a blown-out core about a degree across, a halo, 18 diffraction rays and faint lens reflections. It is drawn over the station, as glare forms in the lens, and fades as station hardware covers the disk. Inside, it shows through the windows only.
- **The atmosphere** is computed from single scattering by air and haze. The limb fades from white near the ground to deep blue, and haze softens the disk. At sunset the band reddens, and at night a green oxygen airglow line appears, shown brighter than the eye would see it.
- **The station** casts real-time shadows in sunlight. It picks up light reflected from Earth, and is dark in Earth's shadow.
- **The interior** uses physically based materials, with lamps near each module's overhead.

**Imagery.** The backdrop uses NASA's Blue Marble at 8K on capable desktop GPUs, with 4K and 2K fallbacks, plus a sharper 500 m crop over central Africa. These are historical NASA models and images, not a current scan or live view.

**Reproducing the assets.** Run `python scripts/prepare-iss.py`, `prepare-iss-exterior.py`, `prepare-iss-earth.py` and `prepare-iss-earth-detail.py`. The detail crop needs Pillow and NumPy.

Sources, revisions, hashes and the full lighting notes are in [ASSET_SOURCES.md](ASSET_SOURCES.md).

## Stars, galaxies, nebulae and clusters

**Getting there.** Switch to **Stars** at the top of the screen, or pick a collection from the menu.

**Catalogue positions.** Positions are heliocentric and in true 3D, using the catalogue distances.

| Layer | Source | Count |
| --- | --- | ---: |
| Stars | HYG Database v4.1 (Hipparcos, Yale Bright Star and Gliese) | 113,331 |
| Exoplanets | NASA Exoplanet Archive, Planetary Systems Composite Parameters | 6,447 in 4,837 systems |
| Galaxies | Updated Nearby Galaxy Catalog; 2MASS Redshift Survey with Cosmicflows-4 distances | 44,200 |
| Nebulae | Planetary nebulae (Chornay & Walton 2021), HII regions (WISE), supernova remnants (Green 2025), named OpenNGC objects | 1,671 |
| Star clusters | Hunt & Reffert 2023 (Gaia DR3 open clusters), Harris catalogue (globular clusters) | 4,143 |

**Planetary systems from afar.** Near the Sun, **Stars with planets** rings each host star. Once you are more than about 800 pc (2,600 light-years) from the Sun, beyond where the catalogue's stars show, every known system appears on its own as a teal dot.
- Labels name the systems with the most planets, the farthest and the nearest, wherever there is room. Select one to see its planets, then fly there.
- A legend counts them: all 4,837 are inside the Milky Way, 9 in 10 within about 4,700 light-years of the Sun, and none is confirmed in another galaxy.
- The streaks in the dots are survey selection, not structure: the Kepler field towards Cygnus, and microlensing towards the Galactic centre, out to about 28,000 light-years.
- The dots are a navigation overlay at each catalogue position, not a rendering of the stars.

**What's illustrative:**
- Exoplanet surfaces and colours, and the exoplanet descents.
- The interiors of nebulae.
- The spiral patterns of galaxies other than our own.
- Clusters' individual stars, which are sampled statistically from each cluster's measured distance and population.
- The fine structure of the Milky Way model. Its overall shape follows the measured spiral arms of Reid et al. 2019.

**Distances.** Most distant galaxies have redshift distances, using H₀ = 74.6 km/s/Mpc on the Cosmicflows-4 scale. The information panel says which kind of distance each object has.

## Scientific model and scales

**The core catalogue** contains the Sun, Mercury, Venus, Earth, the Moon, Mars, Jupiter, Saturn, Uranus and Neptune; local mode adds the bodies listed above. Bundled physical quantities are rounded reference values, with explicit units, from NASA's [Planetary Fact Sheets](https://nssdc.gsfc.nasa.gov/planetary/factsheet/).

**HTTP mode.** Object identities, parent relationships and the ten core bodies' measurements come from the backend, which seeds the same NASA values with units and sources. Bodies beyond those ten keep the bundled values.

**Scales:**
- **Exploration** uses **10,000 km per render unit** for both orbital distances and radii, so distance-to-radius ratios are preserved.
- **The Moon landing** uses a separate local coordinate system in metres.
- Physical positions in kilometres, overview display positions and camera-relative render coordinates are kept separate. Parent relationships are resolved on the CPU, and a floating origin keeps nearby GPU geometry precise.
- **Lunar terrain** elevations refer to a **1,737,400 m sphere**, separate from the rounded catalogue radius. Latitude and east-positive longitude map to double-precision Moon-fixed coordinates.

**Time.** Positions are computed for the displayed date. The simulation clock counts days from `2026-01-01T00:00:00Z`; this is a time reference, not an orbital epoch. A body's mean orbital distance in the catalogue is not its current distance from the camera or from another body.

**Backgrounds.** In Solar System mode, the background uses historical sky maps and image-derived star points; star mode uses the HYG catalogue itself.

**Approximations.** Atmospheric scattering, exposure, roughness, cloud opacity, night-light emission, ring transparency and shadows are approximations, not calibrated observations. Relativistic effects and real-date eclipse prediction are out of scope.

**Overview scale.** The **overview-only** scale deliberately enlarges bodies and compresses distances:

| Body | Display radius | Display orbital radius | Orbital parent |
| --- | ---: | ---: | --- |
| Sun | 5 | 0 | — |
| Mercury | 0.48 | 10 | Sun |
| Venus | 0.85 | 14 | Sun |
| Earth | 0.90 | 19 | Sun |
| Moon | 0.245 | 2.3 | Earth |
| Mars | 0.65 | 25 | Sun |
| Jupiter | 2.50 | 37 | Sun |
| Saturn | 2.10 | 49 | Sun |
| Uranus | 1.35 | 61 | Sun |
| Neptune | 1.30 | 73 | Sun |

These values keep the size ordering recognizable and small bodies visible. They intentionally don't preserve true size or distance ratios.

## Imagery and lighting

**Earth and the Moon:**
- Earth uses Blue Marble daytime geography and cloud composites, plus Black Marble night lights.
- The orbital Moon globe uses NASA's LRO colour product and a normal map derived from LOLA elevation, without relief amplification.

**The other planets:**
- Mercury and Mars use MESSENGER and Viking mosaics.
- Jupiter, Uranus and Neptune use historical Hubble imagery.
- Saturn uses Hubble-derived latitude bands in a disclosed warm cloud reconstruction, an oblate globe and Cassini-modulated ring colour. Representative optical depths separate its main rings and the Cassini Division; fine ringlets and analytic shadows are illustrative.

**Missing observations** are not filled with invented geography or bands:
- Hubble maps have partial coverage, and the unavailable regions use a plain fill.
- Neptune's northern coverage fades into an identified blue-green reconstruction.
- No verified full-sphere visible-light Venus cloud map or solar photosphere texture exists, so Venus uses an identified cream, low-contrast cloud reconstruction.
- Mercury's map is monochrome, and some Hubble composites are not calibrated natural colour.

**Earth from low orbit.** NASA's cloud composite has ~20 km texels (the 1 km data is no longer served), so near Hubble or the ISS each texel spans many pixels. There the clouds are interpolated bicubically and given illustrative fractal texture: each texel shows crisp cloud over the share of it the map says is cloudy, so clear sky stays clear and overcast stays overcast, but the structure below 20 km is invented. Further out the clouds are the map alone.

**Planet lighting.** Planets use lit, non-metallic materials, directional sunlight and a dark night hemisphere. Earth has a separate cloud layer, night-side-only city lights and a sunlight-aware atmospheric limb. Medium and High quality enable shadow maps, including cloud and ring shadows.

## Rendering quality

**Textures.** Local WebP textures load progressively: a small map first, then the quality tier for the selected body and for any world filling much of the view (Earth behind Hubble). Source resolution is never invented by upscaling.
- From low orbit (Hubble, the ISS, Tiangong) on desktop High or Auto, Earth switches to its native 8192 × 4096 Blue Marble map once the 4096 map would be magnified, and back once a 1024 map would do. That map is 128 MB on the GPU, so it is uploaded a strip per frame (about 6 ms each) instead of in one ~300 ms stall, while the previous map stays on screen.
- Spacecraft models compile their shaders in the background before they appear.

| Preset | Maximum pixel ratio | Base star count | Maximum surface width | Shadow map |
| --- | ---: | ---: | ---: | ---: |
| Low | 1 | 1,000 | 1,024 px | Off |
| Medium | 1.5 | 1,600 | 2,048 px | 1,024 px |
| High | 2 | 2,400 | 4,096 px | 2,048 px |

**Auto** starts at Low on touch devices and Medium otherwise, then lowers the pixel ratio if the frame rate drops.

**Galaxy and nebula volumes.** Ray-marched volumes cost their step count for every pixel they cover. From inside a galaxy's disk that is about 100 steps over the whole screen, enough to stall an integrated GPU.
- So volumes draw into a separate, lower-resolution buffer that is blended over the scene. Stars, planets and labels stay at full resolution.
- The buffer is sized to a per-frame budget of ray steps for each preset. Below its minimum size (a fifth of the screen in each direction), the step count drops to no less than half.
- The budget halves when frames drop. It grows again only while it limits the resolution and frames stay fast, and not straight back to a level that just dropped frames.
- Without floating-point render targets, volumes draw at full resolution as before.

**Resource lifecycle:**
- Shared texture leases prevent duplicate loads and free GPU textures when they are no longer used.
- Stale results can't overwrite a newer selection.
- Results that arrive after teardown are released.

**Moon terrain** has quality-specific budgets for visible patches, cached geometry, segment count and per-frame builds. Phones use fewer concurrent requests and a smaller cache. Lower quality changes rendered geometry and textures, not the provenance or claimed resolution of the data.

Actual performance depends on the device, browser and viewport, so these presets are not frame-rate guarantees.

## Architecture

```text
src/
  app/                  React application shell
  features/             Full-screen experiences: exploration, stars, station
  components/           Navigation, controls, search and information panels
  data/                 Sourced catalogues and the imagery provenance manifest
  engine/               Direct Three.js scene and animation lifecycle
    coordinates/        Scientific/display coordinate separation and floating origin
    core/               Renderer and universe orchestration
    deep/               Galaxies, nebulae, clusters and the Milky Way model
    effects/            Starfield and sky background
    ephemeris/          Offline analytic ephemerides
    navigation/         Camera movement and cinematic travel
    terrain/            Cube-sphere quadtree, visibility, terrain meshes
    loaders/            Progressive texture loading and resource leases
    objects/            Celestial geometry, materials and atmosphere/night shaders
    solar/              Photosphere, eclipse geometry, solar lighting and exposure
    stars/              Star and exoplanet rendering, star-mode navigation
    station/            ISS models, orbit, atmosphere and lighting
  services/             CelestialService: local files or the HTTP backend
  stores/               Zustand selection, settings and playback state
  styles/               Responsive interface styling
  types/                Catalogue, API, terrain and telemetry contracts
```

**React and the engine.** React handles the interface. The engine owns animation, rendering, the camera, picking and resource lifecycles, and never updates React state every frame. Keep scientific calculations behind the data and coordinate interfaces, not inside display transforms.

**The lunar pass** reuses the main renderer and animation loop.
- Cube-sphere patches subdivide through a bounded quadtree and keep their parents while detail loads.
- Patches are culled against the horizon and frustum, and skirts hide seams between levels of detail.
- Camera-relative tile geometry preserves local precision.

## Backend integration

**Setting it up:**
1. Start the separate [universal-cosmos-backend](https://github.com/yaseenferoz/universal-cosmos-backend) with its database migrated and seeded, as its README describes. It defaults to `http://localhost:4000`.
2. Create `.env.local` in this repository:

   ```dotenv
   VITE_DATA_SOURCE=http
   VITE_API_BASE_URL=http://localhost:4000
   ```

3. Restart `npm run dev` and open **`http://localhost:5173`**.

**Origins and ports.**
- The backend's default `FRONTEND_ORIGIN` allows that exact origin; `http://127.0.0.1:5173` is a different origin and is rejected.
- The dev and preview scripts both use port 5173 with strict-port behaviour, so stop one before starting the other.
- For a phone, the backend URL must be reachable from the phone and match the backend's `FRONTEND_ORIGIN`. On a phone, `localhost` refers to the phone itself.

**Environment variables.** Set `VITE_DATA_SOURCE=local` to use the offline catalogue. `.env.local` is ignored by Git. `VITE_*` values are public build-time configuration, so never put secrets in them. `VITE_API_BASE_URL` is an origin or same-origin prefix; the adapter appends `/api/v1`.

**Catalogues from the backend.** In HTTP mode, stars, exoplanet systems, galaxies, nebulae and star clusters load through `CelestialService.getCatalogueFile()`. It reads `/api/v1/datasets/files/...`, which serves files rebuilt from the backend's PostgreSQL records with ETag revalidation.
- Import them once with `npm run ingest -- dataset --key all --dir ../universal-cosmos-frontend/public` (see the backend README).
- After that, changing records in the backend changes what the explorer shows.
- If a file isn't available, the explorer uses its bundled copy and says so on screen.

**Measurements from the backend.** The ten core bodies take their radius, mass, surface gravity, sidereal rotation, axial tilt, mean distance and orbital period from `/systems/solar` when present, with units checked. Missing values, or values in unexpected units, keep the bundled reference, and the information panel says which applies.

**How the adapter reads responses.** It consumes the backend's `{ "success": true, "data": ..., "meta": ... }` envelope and reports HTTP, network and invalid-response errors. It maps backend slugs to the renderer's stable IDs and keeps the backend UUIDs for object requests.

| Backend endpoint | Frontend use |
| --- | --- |
| `GET /api/v1/systems/solar` | Load the hierarchy rooted at the Sun and map supported object identities. |
| `GET /api/v1/search?q=Earth` | Search the backend for queries of at least two characters; shorter queries filter the loaded catalogue. |
| `GET /api/v1/objects/:uuid` | Request an object's details by UUID; HTTP 404 maps to `null`. |
| `GET /api/v1/datasets` | List imported catalogue datasets with versions and counts. |
| `GET /api/v1/datasets/files/:group/:file` | Catalogue files (stars, exoplanets, galaxies, nebulae, clusters) rebuilt from stored records. |
| `GET /api/v1/spacecraft/:id/elements` | Current SGP4 mean elements from CelesTrak for `iss`, `hubble` and `tiangong`: the station's live orbit and the spacecraft in the Solar System view. |

**Ephemerides.** Body positions come from the offline ephemerides in `src/engine/ephemeris` ([EPHEMERIS.md](EPHEMERIS.md)). The backend's `/api/v1/ephemeris/:uuid` returns ICRF vector windows from Horizons. That playback isn't connected yet, so the HTTP service reports `status: "unavailable"` rather than sending an incompatible request.

## Search engine setup

**What gets published.** The production build includes:
- the homepage;
- an About page at `/about.html`;
- four linked HTML guides: `/solar-system.html`, `/moon-landing.html`, `/iss.html` and `/stars-and-galaxies.html`.

They work without JavaScript or WebGL, and deployment publishes them from `dist/`.

**Steps:**
1. **Set `SITE_URL`.** In the GitHub repository, open **Settings → Secrets and variables → Actions → Variables** and set `SITE_URL` to the exact public HTTPS origin, such as `https://cosmos.example.com`. If you build elsewhere, set it in the build environment or in `.env.production.local`. The build uses it for canonical links, the homepage's site-name data and `dist/sitemap.xml`, and advertises the sitemap in `dist/robots.txt`.
2. **Add the site to [Google Search Console](https://search.google.com/search-console).**
   - For a custom domain, choose **Domain** and add Google's TXT record to your DNS.
   - For an address such as a CloudFront hostname, choose **URL prefix** and **HTML tag** verification. Put only the tag's `content` value in the Actions variable `GOOGLE_SITE_VERIFICATION`, or in the build environment.
3. **Check the deployed files.** Deploy, then open the live `/robots.txt`, `/sitemap.xml` and the three guides to confirm they're served correctly.
4. **Submit the sitemap.** In Search Console, submit `sitemap.xml`, then use **URL Inspection → Request indexing** on the homepage.

See Google's guidance on [ownership verification](https://support.google.com/webmasters/answer/9008080), [sitemaps](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap) and [recrawling](https://developers.google.com/search/docs/crawling-indexing/ask-google-to-recrawl).

## Validation

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

**What the automated tests cover:**
- the backend contract;
- coordinate mapping and the ephemerides against Horizons fixtures;
- camera framing and mode transitions;
- texture and resource lifecycles;
- terrain coordinates, levels of detail, shared tile edges, height sampling and collision;
- solar size, irradiance, eclipse geometry and exposure;
- star and deep-sky catalogue decoding;
- ISS navigation, orbit, sunlight and atmosphere.

Browser validation records are in [VALIDATION.md](VALIDATION.md). Browser inspection doesn't establish performance or gesture behaviour on every physical device.

**Dependency audit (2026-11-02).** `npm audit --omit=dev` reported no vulnerabilities. The development toolchain reports moderate entries from one [minimatch advisory](https://github.com/advisories/GHSA-g3hv-75wg-m249) through ESLint. These are not part of the browser runtime. Don't run `npm audit fix --force` without reviewing its incompatible changes.
