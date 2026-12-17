<div align="center">

# Universal Cosmos

**A space explorer in your browser, built on real data.**<br>
Float through the ISS, walk on measured lunar terrain, then fly past 113,000 real stars to galaxies hundreds of millions of light-years away.

### [Open the live site →](https://www.universalcosmos.space)

[![Deploy](https://github.com/yaseenferoz/universal-cosmos-frontend/actions/workflows/deploy-frontend.yml/badge.svg)](https://github.com/yaseenferoz/universal-cosmos-frontend/actions/workflows/deploy-frontend.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-r187-222222?logo=threedotjs&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646cff?logo=vite&logoColor=white)
[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg)](LICENSE)

![Earth from orbit in Universal Cosmos](docs/screenshots/earth-orbit.jpg)

</div>

## About

Universal Cosmos is a 3D space explorer that runs in any modern browser, on desktop or phone. Everything you can visit comes from real measurements or published catalogues:

- **The planets** are where they are right now, placed for the current date and time.
- **The Moon's surface** is NASA-measured terrain.
- **The International Space Station** is NASA's own 3D model, inside and out.
- **Stars, exoplanets, galaxies, nebulae and star clusters** come from astronomical catalogues, each placed at its measured distance.

Where no measurements exist, such as the ground on Venus, the look of an exoplanet or the inside of a nebula, the app shows an illustration and labels it as one. Nothing reconstructed is presented as an observation.

## Gallery

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/iss-exterior.jpg" alt="The ISS above Earth's limb"><br><b>The ISS</b>: NASA's exterior model above a modelled atmosphere</td>
    <td width="50%"><img src="docs/screenshots/iss-interior.jpg" alt="Inside the Columbus module"><br><b>Inside the station</b>: Columbus, one of seven NASA interior modules</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/moon-surface.jpg" alt="Lunar surface at Taurus–Littrow"><br><b>On the Moon</b>: NASA-measured terrain at the Apollo 17 landing site</td>
    <td><img src="docs/screenshots/saturn.jpg" alt="Saturn and its rings"><br><b>Saturn</b>: Hubble-derived cloud bands and Cassini ring colours</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/milky-way.jpg" alt="The Milky Way seen from outside"><br><b>The Milky Way</b>: a model built from its measured spiral arms</td>
    <td><img src="docs/screenshots/andromeda.jpg" alt="The Andromeda Galaxy"><br><b>Andromeda</b>: one of 44,200 galaxies placed at catalogue distances</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/orion-nebula.jpg" alt="The Orion Nebula among nearby stars"><br><b>The Orion Nebula</b>: 1,412 light-years away, one of 1,671 nebulae</td>
    <td><img src="docs/screenshots/overview.jpg" alt="Solar System overview"><br><b>Solar System overview</b>: today's planet positions at a readable scale</td>
  </tr>
</table>

## Features

### The Solar System
- **515 real objects:** the Sun, 8 planets, 458 moons, dwarf planets, asteroids, comets, and nine spacecraft:
  - in Earth orbit: the ISS, the Hubble Space Telescope (NASA's 3D model) and China's Tiangong station;
  - in deep space: the James Webb Space Telescope, Voyager 1 and 2, New Horizons, Parker Solar Probe and Juno.
- **Earth-orbiting spacecraft in their real positions:** with the backend connected, the ISS, Hubble and Tiangong are placed live from their public orbital elements (CelesTrak, SGP4), over the right spot on the turning Earth. Their panels show the live altitude, the ground point below, and the period and inclination from the elements.
- **Deep-space spacecraft on their real trajectories:** the six deep-space craft follow NASA JPL Horizons trajectories, bundled with the app and labelled as flown, predicted or approximate. Each shows its path as a trail, its distance from the Sun and Earth, and how long its signals take to reach Earth. Flybys are drawn at their true distance from the planet. JWST, the Voyagers, Juno and Parker use NASA's 3D models.
- **Positions for the current date and time,** computed in the browser and checked against NASA JPL's Horizons system. Details are in [EPHEMERIS.md](EPHEMERIS.md).
- **Two scales:**
  - *Exploration* uses one true scale for both distances and sizes.
  - *Overview* enlarges the planets and compresses distances so the whole system fits on screen, and says so.
- **The Sun** can be observed close up with automatic or manual exposure, and eclipses follow from the modelled geometry.
- **Earth from low orbit:** near Hubble or the ISS, Earth switches to NASA's full 8192-pixel Blue Marble map, streamed to the GPU without stalling the page. Below the cloud map's 20 km resolution, cloud texture is illustrative and keeps the observed cover.

### Land on the Moon
- Descend to Taurus–Littrow, the Apollo 17 landing site, and walk around.
- The ground uses NASA elevation data measured every 5 metres.
- The Sun moves across the sky with the clock.

### Descend to the other planets
- Land on Mercury, Venus, Earth or Mars, or drop into the atmospheres of Jupiter, Saturn, Uranus and Neptune.
- These environments are reconstructions, and the app labels them that way.

### Visit the ISS
- **NASA's 3D models:** the exterior, plus seven connected interior modules: Unity, Destiny, Harmony, Columbus, Kibo, Tranquility and the Cupola.
- **Earth below:** its atmospheric glow and haze are computed from how air and haze scatter sunlight. The station passes through a sunset every 92 minutes, and at night you see city lights and a faint green airglow line.
- **Where it really is, right now:** the station is placed from its current public orbital elements (CelesTrak), computed with SGP4. Earth below, the Sun and the day–night line follow the true time, and positions agree with independent trackers to within about a kilometre. You can still speed up, scrub or jump ahead, then return to live. Without the backend (offline mode), an illustrative orbit is shown and labelled.
- **Solar arrays track the Sun,** as the real station's rotary joints and gimbals turn them.
- **The Sun as a camera sees it:** a blown-out disk with diffraction rays and glare that washes over the station, fading when hardware covers it.

### Stars and exoplanets
- **113,331 stars** from the HYG v4.1 catalogue, in 3D at their measured distances. You can fly to any of them.
- **6,447 confirmed planets** in 4,837 systems, from the NASA Exoplanet Archive. Planet surfaces and colours are illustrative.
- **Imagined planets for every other star:** stars with no known planets get a plausible system, drawn from the statistics of known planets and the star's own light, on stable orbits. They are labelled "imagined" everywhere (violet in the view), never appear in search or the planet counts, and can be hidden from the star's panel.
- **Planetary systems from galaxy scale:** zoom out and every known system stays marked, so you can see that they all crowd around the Sun inside the Milky Way. Select one to fly to it.

### Galaxies, nebulae and star clusters
- **44,200 galaxies** from the *Updated Nearby Galaxy Catalog* and the *2MASS Redshift Survey*, with Cosmicflows-4 distances.
- **1,671 nebulae with published distances:** planetary nebulae, star-forming (HII) regions and supernova remnants.
- **4,143 star clusters:** open clusters from Gaia DR3 and globular clusters from the Harris catalogue.
- **The Milky Way:** a model of our Galaxy built from its measured spiral arms. You can fly out of it, look back, and keep going to the cosmic web.

### Works on any screen
- Mouse, keyboard and touch controls.
- Layouts for phones in both portrait and landscape.
- Low, Medium, High and Auto quality presets, which limit resolution and detail on slower devices.

## How the science is handled

- **Measured** values are shown with their source, units and epoch in the information panel.
- **Modelled** values say they are models. Examples are planet positions from ephemerides, the ISS orbit, and galaxy distances estimated from redshift.
- **Illustrative** content is labelled on screen. This covers exoplanet surfaces, planetary landscapes, nebula interiors and the Galaxy's fine structure.
- **Imagined** planets, around stars with none known, are not observations of any kind. They are labelled as imagined wherever they appear.
- Scientific coordinates and display coordinates are kept separate, and every deliberate exaggeration is disclosed.

The full source, processing and limits of every image, model and catalogue are documented in [ASSET_SOURCES.md](ASSET_SOURCES.md).

## Tech stack

| Area | Tools |
| --- | --- |
| Interface | React 19, TypeScript (strict), Tailwind CSS, Lucide icons |
| 3D engine | Three.js r187, used directly. The engine owns the render loop, cameras, picking and GPU resources; React only draws the interface and never re-renders per frame. |
| State and motion | Zustand, GSAP |
| Build and tests | Vite 8, Vitest (490 tests), ESLint |
| Optional backend | Express, PostgreSQL and Prisma: [universal-cosmos-backend](https://github.com/yaseenferoz/universal-cosmos-backend) |
| Hosting | GitHub Actions, Amazon S3 and CloudFront |

## Getting started

You need **Node.js 22.12 or newer** (24 LTS recommended) and a browser with WebGL 2 and hardware acceleration.

```sh
git clone https://github.com/yaseenferoz/universal-cosmos-frontend.git
cd universal-cosmos-frontend
npm install
npm run dev
```

Open <http://localhost:5173>. You don't need a backend, API key or paid service: all catalogues, imagery, terrain and models ship in `public/`.

```sh
npm run build     # production build in dist/
npm run preview   # serve the production build at http://localhost:5173
```

To try it on a phone on the same trusted network, run `npm run dev -- --host 0.0.0.0` and open the computer's LAN address.

### Configuration

Copy `.env.example` to `.env.local` and restart the dev server after any change.

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_DATA_SOURCE` | `local` | `local` uses the bundled catalogue. `http` loads objects and catalogues from the backend. |
| `VITE_API_BASE_URL` | `http://localhost:4000` | Backend origin or same-origin prefix; `/api/v1` is appended. |
| `SITE_URL` | none | Public HTTPS origin, used for canonical links and the sitemap in production builds. |
| `GOOGLE_SITE_VERIFICATION` | none | Optional Google Search Console verification tag. |
| `GOATCOUNTER_CODE` | none | Optional [GoatCounter](https://www.goatcounter.com) site code. Production builds then count page views (no cookies, no IP addresses stored), and the About page says so. |

`VITE_*` values become public in the built site, so never put secrets in them.

### Using the backend

The backend serves the Solar System catalogue and, once imported, the star and deep-sky catalogues from PostgreSQL. To use it:

1. Start [universal-cosmos-backend](https://github.com/yaseenferoz/universal-cosmos-backend) as its README describes.
2. In `.env.local`, set `VITE_DATA_SOURCE=http`.
3. Import the catalogues once, from the backend folder:

   ```sh
   npm run ingest -- dataset --key all --dir ../universal-cosmos-frontend/public
   ```

If a catalogue hasn't been imported, the explorer falls back to its bundled copy and says so on screen. See the [backend integration notes](GUIDE.md#backend-integration) for the API contract.

## Controls

| Action | Desktop | Touch |
| --- | --- | --- |
| Look around / rotate | Left-drag | One-finger drag |
| Zoom | Mouse wheel | Pinch |
| Pan | Right-drag | Two-finger drag |
| Select an object | Click | Tap |
| Travel to an object | Double-click | Double-tap |
| Move (free flight, surfaces, ISS interior) | W A S D, Q / E for down and up | On-screen arrows |
| Search | `/` | Search button |
| Flight manual (help) | `?` | Menu → Flight manual |
| Go back / close a panel | Escape | Close button |

The [user guide](GUIDE.md) covers every mode in detail.

## Project structure

```text
src/
  app/          Application shell
  features/     Full-screen experiences: Solar System, stars and deep sky, ISS
  components/   Interface: panels, search, controls, information cards
  engine/       Three.js engine: renderer, cameras, ephemerides, terrain, stars, station
  data/         Catalogue loaders and sourced reference data
  services/     Data access through one CelestialService (bundled files or the backend)
  stores/       Zustand state
  styles/       Responsive CSS
public/         Prepared catalogues, textures, terrain and 3D models
scripts/        Reproducible data-preparation scripts (Python)
docs/           README screenshots
```

## Quality checks and deployment

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

Every push to `main` runs these checks in GitHub Actions, then publishes `dist/` to Amazon S3 behind CloudFront. The build reads `SITE_URL`, `GOOGLE_SITE_VERIFICATION` and `GOATCOUNTER_CODE` from the repository's Actions variables.

## Documentation

| Document | Contents |
| --- | --- |
| [GUIDE.md](GUIDE.md) | Detailed user guide, scales, rendering, backend API and search-engine setup |
| [ASSET_SOURCES.md](ASSET_SOURCES.md) | Every image, model and catalogue: source, processing, licence and limits |
| [EPHEMERIS.md](EPHEMERIS.md) | How Solar System bodies are positioned, and how accurately |
| [SOLAR_SOURCES.md](SOLAR_SOURCES.md) | Solar constants, exposure and approximations |
| [LUNAR_DATA.md](LUNAR_DATA.md) | Moon terrain data, coverage and preparation |
| [PLANETARY_ENGINE.md](PLANETARY_ENGINE.md) | Coordinate systems, rendering and navigation architecture |
| [VALIDATION.md](VALIDATION.md) | Test and browser validation records |
| [SOLAR_SYSTEM_ROADMAP.md](SOLAR_SYSTEM_ROADMAP.md) | Roadmap and known dataset gaps |
| [AGENTS.md](AGENTS.md) | Development rules for contributors |

## Data and credits

Universal Cosmos stands on openly published science. The main sources:

- **NASA:**
  - Earth: Blue Marble, Black Marble.
  - Moon: LRO and LROC terrain, LOLA.
  - ISS: the 3D model and the Astrobee interior models.
  - Spacecraft: the 3D models of Hubble, JWST, Voyager, Juno and Parker Solar Probe (NASA 3D Resources).
  - Planets: MESSENGER, Viking, Hubble (including OPAL) and Cassini imagery.
- **NASA JPL:** Horizons and Solar System Dynamics orbital data.
- **Stars:** [HYG Database v4.1](https://codeberg.org/astronexus/hyg) by David Nash (CC BY-SA 4.0).
- **Exoplanets:** [NASA Exoplanet Archive](https://exoplanetarchive.ipac.caltech.edu/). *This research has made use of the NASA Exoplanet Archive, which is operated by the California Institute of Technology, under contract with the National Aeronautics and Space Administration under the Exoplanet Exploration Program.*
- **Galaxies:**
  - Karachentsev, Makarov & Kaisina 2013 (*Updated Nearby Galaxy Catalog*).
  - Huchra et al. 2012 (*2MASS Redshift Survey*).
  - Tully et al. 2023 (*Cosmicflows-4*).
- **Nebulae:**
  - Chornay & Walton 2021 (planetary nebulae).
  - Anderson et al. 2014 (*WISE catalog of Galactic HII regions*).
  - Green 2025 (supernova remnants).
- **Star clusters:**
  - Hunt & Reffert 2023 (Gaia DR3 open clusters).
  - The Harris catalogue (globular clusters).
  - Vasiliev & Baumgardt 2021.
- **Names, sizes and orientations:** [OpenNGC](https://github.com/mattiaverga/OpenNGC) by Mattia Verga (CC BY-SA 4.0).
- **The Milky Way's structure:** Reid et al. 2019.
- **Catalogue access:** tables were retrieved through the VizieR and SIMBAD services of CDS, Strasbourg, using their mirrors at the Harvard-Smithsonian Center for Astrophysics.

Files derived from CC BY-SA sources are themselves CC BY-SA 4.0. These are the star catalogue, and the names and shapes used for galaxies, nebulae and clusters. No agency endorsement is implied. Full credits and usage terms are in [ASSET_SOURCES.md](ASSET_SOURCES.md).

## License

Universal Cosmos is free and open-source software, © 2026 Yaseen Feroz. It is licensed under the [GNU Affero General Public License v3](LICENSE), with the additional terms in [NOTICE](NOTICE).

**You can** use, study, copy, change and share it, including in commercial projects.

**If you share or host a modified version, you must:**
1. Keep the credit **"Universal Cosmos by Yaseen Feroz"** in the code and visible on the app's About page.
2. Mark the version as modified. It must not present itself as the original Universal Cosmos, or use that name or logo as its own brand.
3. Publish its complete source code under the same licence. This applies even if you only run it as a website.

The licence covers this project's own code and documentation. Third-party data, imagery and 3D models keep their own terms:
- The star catalogue and the galaxy, nebula and cluster names and shapes are derived from CC BY-SA 4.0 sources, so those files stay CC BY-SA 4.0.
- NASA imagery and models follow NASA's media guidelines.

Credit lines and usage terms for each are listed above and in [ASSET_SOURCES.md](ASSET_SOURCES.md).

## Author

Created and developed by **Yaseen Feroz** ([@yaseenferoz](https://github.com/yaseenferoz)).
