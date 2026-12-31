<div align="center">

# Universal Cosmos

**A space explorer in your browser, built on real data.**<br>
Float through the ISS, land on measured terrain on the Moon, Mars and Earth, then fly past 924,000 real stars to galaxies billions of light-years away.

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
- **Black holes:** Sagittarius A\*, M87\* and four stellar-mass black holes have their measured masses, and light bends around them as general relativity predicts.
- **Pulsars:** 4,211 from the ATNF Pulsar Catalogue, each spinning at its measured rate.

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
- **The Sun** can be observed close up with automatic or manual exposure, and eclipses follow from the modelled geometry (the 2027 eclipse below uses NASA's predictions).
- **Earth from low orbit:** near Hubble or the ISS, Earth switches to NASA's full 8192-pixel Blue Marble map, streamed to the GPU without stalling the page. Below the cloud map's 20 km resolution, cloud texture is illustrative and keeps the observed cover.

### Watch the total solar eclipse of 2 August 2027
- The Moon's shadow sweeps across Spain, North Africa, Egypt and Arabia, computed from NASA's published eclipse predictions. The path of totality is drawn on the globe, and the shadow darkens the ground as it passes.
- Stand at Luxor, at Tarifa, at another place on the path, or at any point you tap. You see the Sun close up, the corona in totality, and the darkened sky with Venus, Mercury, Jupiter and the bright stars in their real places.
- For any spot: whether it sees totality, when it starts and ends, how long it lasts and how high the Sun is. The figures agree with NASA's tables to within 2 km and 2 seconds.
- Open it from Earth's sheet, or with `/?eclipse=2027-08-02`.

### See tonight's sky from where you stand
- Choose a city, an observatory, a pole, any latitude and longitude, or share your location (it stays on your device). The sky appears as it is from the ground at that moment.
- About 78,000 catalogued stars, the planets and the Moon in their real places, with refraction and extinction near the horizon. The Moon shows its real phase, tilt and face, and turns orange as it rises.
- Constellation figures, the Milky Way where the sky is dark enough, and light pollution from a dark site to a city, which sets how many stars you can see.
- Tonight's sunset, darkness, moonrise and the best time to see each planet. Tap any star or planet for its card, then fly to it in 3D.
- Open it from Earth's sheet, or with `/?sky=paranal`.

### Land on the Moon
- Descend to Taurus–Littrow, the Apollo 17 landing site, and walk around.
- You arrive where an astronaut stood on the first moonwalk in December 1972, inside the crew's own panorama of the Lunar Module Challenger. The photograph is lined up with the surrounding mountains by the measured terrain, and the real sky and stars show above it.
- The ground uses NASA elevation data measured every 5 metres.
- The Sun moves across the sky with the clock.
- Or land beside Apollo 11's Eagle at Tranquility Base, or beside Chang'e 4 in Von Kármán crater on the far side, on stereo terrain measured every 2 and 5 metres. Both spacecraft show in the orbital images on the ground.

### Stand where Perseverance and Curiosity landed
- Land in Jezero Crater or Gale Crater on Mars, on stereo terrain measured from orbit every metre around each rover's landing spot.
- The rover's own 360° photograph surrounds you, lined up with the crater rim, and at Gale with Mount Sharp, by the terrain itself. Walk away and it fades into the measured ground.

### Stand on Everest, the Grand Canyon and Meteor Crater
- Land on Earth at Mount Everest's summit, at Mather Point on the Grand Canyon's South Rim, or on the rim of Meteor Crater, where Apollo crews trained.
- The ground is measured: USGS lidar every 2.5 metres in Arizona and Copernicus radar every 30 metres on Everest, under real aerial and Sentinel-2 satellite colour.
- Radar smooths sharp peaks, so Everest's model stands 111 metres below the surveyed summit. The explorer says so rather than adding the missing height.

### Descend to the other planets
- Land on Mercury, Venus, Earth or Mars, or drop into the atmospheres of Jupiter, Saturn, Uranus and Neptune.
- These environments are reconstructions, and the app labels them that way.

### Every descent flown from physics
- Each world is landed on the way its missions did it:
  - an Apollo powered descent on the Moon and other airless worlds;
  - Perseverance's entry, parachute and sky crane on Mars;
  - the Venera landers' fall through Venus's clouds;
  - Huygens's two hours under parachutes at Titan;
  - a Soyuz return on Earth;
  - the Galileo probe's 47 km/s plunge into Jupiter and the other giants.
- The path is calculated through atmospheres built from measured temperature profiles.
- A live readout shows the stage, mission clock, height, speed, g-load, Mach number and how much the descent is sped up.

### Fly into Saturn's rings
- Choose **Fly into the rings** on Saturn's card to come down 40 m above the ring plane, among ice particles from centimetre pebbles to 20 m boulders.
- Choose the C ring, B ring, Cassini Division or A ring. Each has its measured optical depth and the particle sizes fitted to spacecraft occultations. In the A ring the particles gather into trailing clumps, self-gravity wakes, about 60 m apart.
- You orbit with the particles, at 17 km/s in the A ring. The Sun sits at its real height above the rings and casts sharp shadows between particles. Saturn's shadow and Saturnshine are included too.
- No spacecraft has photographed single ring particles, so each particle's shape and place are generated from those measurements. The panel says which is which.

### Visit the ISS
- **NASA's 3D models:** the exterior, plus seven connected interior modules: Unity, Destiny, Harmony, Columbus, Kibo, Tranquility and the Cupola.
- **Earth below:** its atmospheric glow and haze are computed from how air and haze scatter sunlight. The station passes through a sunset every 92 minutes, and at night you see city lights and a faint green airglow line.
- **Where it really is, right now:** the station is placed from its current public orbital elements (CelesTrak), computed with SGP4. Earth below, the Sun and the day–night line follow the true time, and positions agree with independent trackers to within about a kilometre. You can still speed up, scrub or jump ahead, then return to live. Without the backend (offline mode), an illustrative orbit is shown and labelled.
- **Solar arrays track the Sun,** as the real station's rotary joints and gimbals turn them.
- **The Sun as a camera sees it:** a blown-out disk with diffraction rays and glare that washes over the station, fading when hardware covers it.

### Stars and exoplanets
- **113,331 stars** from the HYG v4.1 catalogue, in 3D at their measured distances. You can fly to any of them.
- **811,211 more measured stars from ESA's Gaia DR3:** every Gaia star brighter than V = 11 that HYG does not hold, at its Bailer-Jones distance with Gaia's temperature and metallicity. They stream in as you leave the Sun. Select one for its Gaia DR3 designation and measured values. Procedural stars only fill in fainter than Gaia reaches.
- **Metallicity-aware imagined planets:** metal-rich stars get giant planets more often (Johnson et al. 2010; Fischer & Valenti 2005). The metallicity comes from Gaia where it was measured, and otherwise from each galaxy's populations and mass–metallicity relation.
- **6,462 confirmed planets** in 4,849 systems, from the NASA Exoplanet Archive. Each is drawn from its measured size, mass, orbit and star: whether a rocky planet can keep air follows the cosmic shoreline, what kind of world it is follows the habitable-zone limits, and 23 planets use published measurements of their colour, brightness or atmosphere. Directly imaged young giants glow with their own heat. Surface patterns are illustrative.
- **Imagined planets for every other star:** stars with no known planets get a plausible system, drawn from the statistics of known planets and the star's own light, on stable orbits. They are labelled "imagined" everywhere (violet in the view), never appear in search or the planet counts, and can be hidden from the star's panel.
- **Stars through time:** run the clock up to 100,000 years forwards or back, and every star moves at its measured velocity, in a straight line. The Big Dipper loses its shape and Barnard's Star crosses the sky.
- **Planetary systems from galaxy scale:** zoom out and every known system stays marked, so you can see that they all crowd around the Sun inside the Milky Way. Select one to fly to it.

### Galaxies, nebulae and star clusters
- **44,200 galaxies** from the *Updated Nearby Galaxy Catalog* and the *2MASS Redshift Survey*, with Cosmicflows-4 distances.
- **1,671 nebulae with published distances:** planetary nebulae, star-forming (HII) regions and supernova remnants.
- **4,143 star clusters:** open clusters from Gaia DR3 and globular clusters from the Harris catalogue.
- **Galaxies resolve into stars up close:** fly into one and its glow breaks up into tens of thousands of stars along its arms, with pink star-forming regions and a golden bulge. These are an illustrative sample drawn from the galaxy's model, not catalogued stars.
- **Procedural stars, everywhere the catalogue ends:** away from the Sun, and inside other galaxies, the sky fills with generated stars, up to about 200,000 at a time. They follow each galaxy's arms, bar and bulge, with realistic numbers of dwarfs, giants and supergiants for its age, and are the same on every visit. Select one, fly to it and visit its imagined planets. They are labelled procedural, not observed.
- **The Milky Way:** a model of our Galaxy built from its measured spiral arms. You can fly out of it, look back, and keep going to the cosmic web.
- **The cosmic web:** 1.87 million galaxies where the SDSS, 6dF and BOSS redshift surveys measured them, out to 7.5 billion light-years, each at the distance its redshift gives and with its own measured brightness.
  - Where no survey has looked, out to 10 billion light-years, a ΛCDM model fills in the structure. It starts from the Planck 2018 spectrum of the early Universe and clusters like real galaxies.
  - The model is labelled as inferred, because it shows what the structure there is like, not where real galaxies are. It can be switched off.
- **Six black holes**, with light bending computed from general relativity for a non-rotating black hole:
  - **Two supermassive black holes:** Sagittarius A\* and M87\*, with masses and distances from GRAVITY and the Event Horizon Telescope.
    - 39 S-stars circle Sgr A\* on their measured orbits, and a time control speeds them up.
    - M87's jet points in its measured direction.
  - **Four stellar-mass black holes:** Gaia BH1, BH2 and BH3, and Cygnus X-1, each with its companion star on the measured orbit.
  - The black holes that are being fed have a glowing disk. Each ray of its light follows a computed path, so its far side shows over the shadow.
  - The disks, the jet's glow and the other stars around the supermassive black holes are labelled illustrative.
- **4,211 pulsars** from the ATNF Pulsar Catalogue: radio and millisecond pulsars, magnetars, rotating radio transients and radio-quiet pulsars.
  - Each has its measured spin and spin-down. Its age, magnetic field and energy output are estimated from them.
  - Most distances come from the dispersion measure and the YMW16 model, and the panel says so.
  - Up close, the neutron star's gravity bends its own light, and its dipole field lines and false-colour radio beams are drawn. The beam widths follow the period or the measured pulse width, and 12 spin axes come from X-ray tori. The beams' inner structure is illustrative, and fast pulsars are slowed down so you can watch them turn.
  - 572 binary pulsars have their companion on the orbit their timing measures, moving with the clock, and their panels give the companion's mass and the orbit's tilt. For double neutron stars like the Hulse–Taylor pulsar, the panels also say when gravitational waves will bring the pair together.

### Share a view, or take a guided tour
- **Shareable links:** the address always names what is on screen, such as `/?pulsar=crab-pulsar` or `/?galaxy=andromeda-galaxy`, and the link button copies or shares it.
- **Guided tours:** three captioned tours fly between real objects: *From Earth to M87\**, *The lives of stars* and *Pulsars: clocks in the sky*. Start them from the menu.

### Ambient music
- A slow, soft space-ambient piece plays in the background: "Cosmic Navigation" by Synth-thetic, released into the public domain (CC0). It loops without a seam about every 2½ minutes.
- It starts very quietly and fades in over eight seconds. **Settings → Music volume** goes from silent to fuller.
- It's on by default and starts with your first click or key press (browsers allow sound only after one). The bars in the top bar, or the `M` key, turn it off. The site remembers your choice and the volume.

### Real stars on the guide pages
- The About page, the guides and the privacy, terms and credits pages show the real sky behind the text: catalogue stars at their measured directions, distances, brightnesses and colours. The text sits on thin, see-through plates across the full width, so the stars stay in view.
- Scrolling a page travels toward a nearby star (Sirius, Alpha Centauri, Procyon, Altair, Vega, Arcturus, Fomalhaut or Pollux), and every star shifts by its true parallax as you go. A caption gives the distance travelled and how bright the Sun now looks behind you.
- Every page's footer links the [privacy policy](https://www.universalcosmos.space/privacy.html), the [terms of use](https://www.universalcosmos.space/terms.html) and the [credits and licences](https://www.universalcosmos.space/credits.html) for every data source, image, model, library and piece of music.

### The mark
- The logo is a small body on its orbit and the five Lagrange points of the pair: L1 and L2 either side of it, L3 opposite, and L4 and L5 sixty degrees ahead and behind. It is drawn in the frame that turns with the orbit, where the five points stand still. The points sit much farther from the small body than they really do, so that they can be seen.
- While the explorer loads, the frame turns about the large body and the points light up in order, L1 to L5. The loading screen is part of the page itself, so it appears at the first paint, before the app's script arrives.
- The favicon has a drawing for each size: the full mark above 56 px, a bolder mark with 18 dashes at 48 px and 12 at 32 px, and at 16 px a solid orbit without L1 and L2, which would merge with the small body. At 16, 32 and 48 px the large body sits on a pixel centre, so it is drawn sharp.

### An instrument display
- The interface reads like an instrument: bracketed panels, monospaced readouts and a curved mode dial.
- A reticle frames the selected object, with live readouts measured by the engine: altitude, apparent size and distance from the Sun, or among the stars, range and apparent magnitude.
- Press `T`, or tap the object's name tag, for a radial ring of its actions (descend, day side, face the Sun, fly to…).

### Works on any screen
- Mouse, keyboard and touch controls.
- Layouts for phones in both portrait and landscape. On a phone one panel is open at a time, a strip above the view shows how a landing is going, and a landing on the night side offers to skip to daylight.
- One search for everything: from the Solar System it also finds stars, exoplanets, galaxies, nebulae, clusters, black holes and pulsars, and from the stars it finds planets and moons. The star catalogues load only once you type.
- Low, Medium, High and Auto quality presets, which limit resolution and detail on slower devices.

## How the science is handled

- **Measured** values are shown with their source, units and epoch in the information panel.
- **Modelled** values say they are models. Examples are planet positions from ephemerides, the ISS orbit, and galaxy distances estimated from redshift.
- **Illustrative** content is labelled on screen. This covers exoplanet surfaces, planetary landscapes, nebula interiors, the Galaxy's fine structure, the stars, disks and jet glow around the black holes, the pulsars' beam structure and surface detail, the look of binary pulsars' companions, and the procedural stars that fill the Galaxy and other galaxies beyond the catalogue.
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
| Share this view | Link button | Link button (share sheet) |
| Guided tours | Menu → Guided tours | Menu → Guided tours |
| Flight manual (help) | `?` | Menu → Flight manual |
| Ambient music on or off | `M` or the music bars | Music bars in the top bar |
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
  brand/        The mark's geometry, the loading screen and the icon encoders
  guide/        The real-star sky behind the guide pages
public/         Prepared catalogues, textures, terrain, 3D models and icons
scripts/        Reproducible data-preparation scripts (Python), the icon script and the build's page plugins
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
- **The 2027 eclipse:** Besselian elements and path tables, "Eclipse Predictions by Fred Espenak, NASA's GSFC". Bright-star positions are from SIMBAD.
- **The sky from the ground:** constellation figures from [d3-celestial](https://github.com/ofrohn/d3-celestial) by Olaf Frohn (BSD 3-Clause; notice in ASSET_SOURCES.md). Moonlight and the Moon's brightness after Krisciunas & Schaefer 1991.
- **Stars:**
  - [HYG Database v4.1](https://codeberg.org/astronexus/hyg) by David Nash (CC BY-SA 4.0).
  - ESA [Gaia](https://www.cosmos.esa.int/gaia) Data Release 3 (Gaia Collaboration, Vallenari et al. 2023), with distances from Bailer-Jones et al. 2021. *This work has made use of data from the European Space Agency (ESA) mission Gaia, processed by the Gaia Data Processing and Analysis Consortium (DPAC). Funding for the DPAC has been provided by national institutions, in particular the institutions participating in the Gaia Multilateral Agreement.*
- **Exoplanets:** [NASA Exoplanet Archive](https://exoplanetarchive.ipac.caltech.edu/). *This research has made use of the NASA Exoplanet Archive, which is operated by the California Institute of Technology, under contract with the National Aeronautics and Space Administration under the Exoplanet Exploration Program.*
- **Galaxies:**
  - Karachentsev, Makarov & Kaisina 2013 (*Updated Nearby Galaxy Catalog*).
  - Huchra et al. 2012 (*2MASS Redshift Survey*).
  - Tully et al. 2023 (*Cosmicflows-4*).
- **Cosmic web:**
  - Tempel et al. 2017 (SDSS DR12 main galaxy sample, with groups and corrected distances).
  - Jones et al. 2009 (*6dF Galaxy Survey*, DR3).
  - Reid et al. 2016 (SDSS-III BOSS DR12 large-scale-structure catalogues). *Funding for SDSS-III has been provided by the Alfred P. Sloan Foundation, the Participating Institutions, the National Science Foundation, and the U.S. Department of Energy Office of Science.*
  - The model: Planck Collaboration 2020 (cosmological parameters), Eisenstein & Hu 1998 (transfer function), Blanton et al. 2003 (luminosity function) and Zehavi et al. 2011 (galaxy clustering).
- **Nebulae:**
  - Chornay & Walton 2021 (planetary nebulae).
  - Anderson et al. 2014 (*WISE catalog of Galactic HII regions*).
  - Green 2025 (supernova remnants).
- **Star clusters:**
  - Hunt & Reffert 2023 (Gaia DR3 open clusters).
  - The Harris catalogue (globular clusters).
  - Vasiliev & Baumgardt 2021.
- **Black holes:**
  - GRAVITY Collaboration 2022 (mass of and distance to Sagittarius A\*).
  - Event Horizon Telescope Collaboration 2019 and 2022 (M87\*'s mass and distance, both rings).
  - Gillessen et al. 2017 (S-star orbits).
  - Walker et al. 2018 (the direction of M87's jet) and Asada & Nakamura 2012 (its width).
  - El-Badry et al. 2023 (Gaia BH1 and BH2), Gaia Collaboration 2024 (Gaia BH3) and Miller-Jones et al. 2021 (Cygnus X-1).
  - Gaia DR3 (positions) and Riello et al. 2021 (V magnitudes from Gaia photometry).
  - Yelda et al. 2014 (the young-star disk whose tilt the Sgr A\* disk borrows).
- **Pulsars:** the [ATNF Pulsar Catalogue](https://www.atnf.csiro.au/research/pulsar/psrcat/) 2.9.0 (Manchester et al. 2005), with YMW16 model distances (Yao, Manchester & Wang 2017), beam widths after Rankin 1993 and Gil et al. 1984, and torus spin axes from Ng & Romani 2008.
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
