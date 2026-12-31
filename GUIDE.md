# Universal Cosmos guide

This guide describes each part of the explorer in detail, along with its scales, rendering and backend integration. For an overview and setup instructions, see the [README](README.md). Sources and limits for every dataset are in [ASSET_SOURCES.md](ASSET_SOURCES.md).

**Contents**

- [Controls](#controls)
- [Sharing a view and guided tours](#sharing-a-view-and-guided-tours)
- [The Solar System](#the-solar-system)
- [Observing the Sun and exposure](#observing-the-sun-and-exposure)
- [The total solar eclipse of 2 August 2027](#the-total-solar-eclipse-of-2-august-2027)
- [The sky tonight from the ground](#the-sky-tonight-from-the-ground)
- [Landing on the Moon](#landing-on-the-moon)
- [Landing at Jezero Crater, Mars](#landing-at-jezero-crater-mars)
- [Landing at Gale Crater, Mars](#landing-at-gale-crater-mars)
- [Landing on Earth: Everest, the Grand Canyon and Meteor Crater](#landing-on-earth-everest-the-grand-canyon-and-meteor-crater)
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
| Actions around the selected object | T, or select its name tag | Tap its name tag |

**Opening view.** The explorer opens in Earth orbit, with the navigation menu and detailed information collapsed.

**Panels and menus:**
- Search is always available, and it searches everything from either view. In the Solar System, a query of two or more letters also lists stars, exoplanets, galaxies, nebulae, clusters, black holes and pulsars under **Beyond the Solar System**; choosing one switches to the star map and flies there. Among the stars, matching moons, asteroids, comets and spacecraft appear under **In the Solar System**, and choosing one returns there. The star catalogues load on the first such query (about a second), not at start-up, and then stay loaded.
- The destination strip appears only in Solar System Overview.
- The navigation menu (the top bar's menu button) opens the navigator: a drawer over the dimmed view, with every destination on a distance ladder (below). Select outside it, press `Escape` or use its close button to dismiss it.
- Object details open as a side panel on desktop and as a sheet above the time console on phones; while it is open, the Explore launcher and the target's tag step aside.
- **Folded panels on phones.** The sheets that open by themselves start folded, so the view stays clear. These are a star, planet, galaxy, pulsar or black hole selected among the stars, and the 2027 eclipse.
  - Folded, a sheet is one bar with the object's name, an up arrow and the close button. Tap the bar or the arrow to open it, and the down arrow to fold it again.
  - The choice carries to the next sheet while the page stays open, so if you open one to read it, the next one opens too.
  - The Explore and Sun panels fold the same way: a small tab with the name and an arrow, which opens the landing sites, descents and solar readouts.
  - **Landings.** A landing opens on a clear view.
    - The surface panel folds to a small tab (for example **Surface · Mars**). Its arrow opens the place, photo credits, readouts and **Return to orbit**.
    - The time console and the walking pad fold behind a **Controls** tab at the bottom right. Its arrow brings them back and folds them away again. That choice also carries to the next landing.
    - While the card is folded, a strip under the top bar shows what the landing is doing: loading the site, preparing the terrain, then each descent stage with its height, a progress bar for the descent's mission time and a skip button. On touchdown it says **Landed** and fades.
    - **At night**, a landing shows a small horizon instrument with the Sun below the line, and **Skip to daylight**. **Stay in the night** shrinks it to a chip under the top bar, which offers the same skip. After the skip, the Sun climbs the dial and the instrument fades. Exoplanet descents offer **Time-lapse to sunrise** (or, on a tidally locked planet, **Go to the twilight band**).
  - **One panel at a time.** Opening a panel folds whichever was open: the object sheet, the Explore or Sun panel, the action ring, a star's sheet or the landing controls. Two never stack over the view.
  - Landscape phones fold their panels too. Desktops never fold.
  - Text fields use 16 px type on touch screens, so tapping Search on an iPhone no longer zooms the whole page.
- On phones, the viewing actions (Visit ISS, Look at Sun, Go to Day Side) are in the action ring and the object sheet, and rendering diagnostics are in Settings, so the view stays clear. Everything else at the bottom (the Explore launcher, the Sun's observation panel, the overview's destinations, the walking pad) rests on the time console, and the descent panel scrolls rather than run under it. Panels never overlap one another at any size; this is checked with an overlap audit at desktop, phone (portrait and landscape) and small-phone sizes, in orbit, mid-descent and on the surface.
- Selecting an object in the overview enters Exploration mode and travels toward it.
- The menu's **Galaxies**, **Nebulae** and **Star clusters** collections switch to star mode and open search on that collection. **Deep space · cosmic web** flies out past the Milky Way.

**Camera.** Click or tab into the viewport before using the movement keys. The orbit camera rotates around the selected body. Free flight supports looking, translating, panning and zooming.

**Time:**
- The clock starts at current UTC in Real time mode.
- The **time dial** along the bottom edge mirrors the mode dial: Real time, 1 minute per second and 0.01, 0.1, 1, 10 and 100 simulated days per second sit on its arc, and its needle swings to the one in use. Play and pause are at its centre, **Now** on its left and the camera and reset view on its right.
- Real time resynchronizes when a hidden tab resumes.
- Pause freezes orbital and axial motion; you can still look and move around.
- **Now** returns to current UTC. **Reset view** restores the selected or last exploration target, or the full overview.

**Keyboard shortcuts:** `/` opens search, `?` opens the flight manual, `T` opens the action ring around the selected object and `M` turns the music on or off.

**The instrument display.** The interface is drawn like an instrument's display: monospaced labels and readouts, a curved mode dial at the top (Exploration, Overview, Stars) whose needle swings to the active view, and its mirror image, the time dial, at the bottom.
- **Panels** are instrument plates: chamfered corners, a hairline edge, and on the top edge a lit needle and a run of ticks taken from the dials. They are drawn in background layers, so a scrolling panel's frame stays still.
- **The navigator** puts each destination on a distance ladder, a logarithmic scale of distance from the Sun with one well-measured example on each rung: Neptune (4 light-hours), Proxima Centauri (4.2 light-years), the Hyades (150), the Orion Nebula (1,300), the Crab Pulsar (6,500), Andromeda (2.5 million) and the galaxy surveys of the cosmic web (billions). In the star map, a marker on the ladder shows your own distance from the Sun.
- **Among the stars**, the faintest-star slider and the destinations (stars with planets, search, our Galaxy, home to the Sun, back to the Solar System) are a tool plate at the top left on desktops and one row of icons on phones. A focused planet's exploration panel sits on the right (on phones, above the tools); while the planet's own sheet is open it stands in for the panel, with its **Land** button. The star map's time dial carries its eight rates, from real time to 10,000 years per second, with the run-backwards switch at its centre.
- **Target reticle.** Corner brackets frame the selected object wherever it is on screen, sized to its disk (Saturn's include its rings). The reticle steps aside when the object fills the view, during descents and inside the rings.
- **Live readouts.** The tag above the brackets updates a few times a second from the engine's own measurements, never from the exaggerated overview layout:
  - In the Solar System, it shows the altitude above the surface (or the range to the centre for spacecraft and small bodies). It also shows the apparent diameter, 2·asin(r/d), and the modelled distance from the Sun. For the Sun it adds the light time.
  - Among the stars, it shows the camera's true range to the star, planet or galaxy, and a star's apparent magnitude from where you are.
- **Action ring.** Select the tag, tap it, or press `T` for a ring of actions around the object:
  - In the Solar System: details, descend, fly into Saturn's rings, visit the ISS, the 2027 eclipse and the sky tonight (on Earth), go to the day side, face the Sun, free flight or orbit, and reset view.
  - Among the stars: fly to, enter the Solar System (at the Sun) and release.

  Each action is one a panel already offers, sent the same way. Arrow keys move round the ring, and `Escape` closes it without clearing the selection.

  On a phone the open ring is the one panel: the object's tag, the viewing actions, the star view's tools and a folded sheet step aside until it closes, and tapping the tag moves focus into the ring.
- **How it stays smooth.** The engine moves the reticle each frame by writing CSS custom properties to it, as it moves the object labels; React re-renders only when the selection or the 400 ms telemetry changes. Reduced-motion settings stop the dial and ring animations, and forced-colours mode draws the linework in system colours.

**Ambient music.** A slow space-ambient piece plays while you explore: "Cosmic Navigation" by Synth-thetic, released into the public domain (CC0) on [OpenGameArt](https://opengameart.org/content/cosmic-navigation).
- It is the composer's seamless-loop version, 2 minutes 33.6 seconds long, and it repeats with no gap or click (`src/audio/MusicTrack.ts`).
- It is kept quiet: at the default volume its average level is about −35 dB below full scale, and it fades in over eight seconds.
- **Settings → Music volume** sets it from silent to fuller. The slider follows loudness, so each step sounds even.
- It is one 2.5 MB file (`public/audio/cosmic-navigation.m4a`), loaded only when music first plays.

Browsers allow sound only after you interact, so it starts with your first click, tap or key press. The bars in the top bar sway while it plays. Select them, or press `M`, to turn it off; the site remembers your choice and the volume. It fades out and pauses while the tab is hidden.

## Sharing a view and guided tours

**Shareable links.** The address always names what is on screen, so a copied address opens the same place. The link button in the top bar copies it, or opens the system share sheet on touch devices.

| Address | Opens |
| --- | --- |
| `/` | Earth, the opening view |
| `/?object=saturn` | A Solar System body in Exploration mode |
| `/?view=overview`, `/?view=stars`, `/?view=milky-way` | Solar System Overview, the star map, or the Milky Way from outside |
| `/?star=sirius`, `/?star=hip-8102` | A star, by proper name or else HIP number |
| `/?exoplanet=trappist-1-e` | An exoplanet |
| `/?galaxy=andromeda-galaxy`, `/?nebula=orion-nebula`, `/?cluster=pleiades` | A galaxy, nebula or star cluster |
| `/?black-hole=m87`, `/?pulsar=crab-pulsar` | A black hole or pulsar (catalogue names such as `j0534+2200` also work) |
| `/?eclipse=2027-08-02` | The total solar eclipse of 2 August 2027, from Luxor |
| `/?sky=paranal`, `/?sky=-33.87_151.21`, `/?sky=tonight` | The sky from a listed place, from a latitude and longitude, or from the last place chosen |

- Keys are the names in lower case, with punctuation and spaces as hyphens. Where two objects share a name, later ones get `~` and a number.
- Moving around replaces the address rather than adding to the browser's history, so Back still leaves the site. The tab title names the place.
- A link to something that does not exist opens the view it belongs to.

**Guided tours.** Open the menu and choose **Guided tours**:
- **From Earth to M87\*** (7 stops): Earth, the Solar System, Proxima Centauri, Sagittarius A\*, the Milky Way, the Andromeda Galaxy and M87\*.
- **The lives of stars** (8 stops): the Orion Nebula, the Pleiades, the Sun, Betelgeuse, the Ring Nebula, the Crab Nebula, the Crab Pulsar and Cygnus X-1.
- **Pulsars: clocks in the sky** (5 stops): the Vela Pulsar, then the orbits of PSR J0437-4715, the Hulse–Taylor pulsar and the Double Pulsar, then Lich and its planets.

The camera flies to each stop and a card gives a short caption. **Next** and **Back** move between stops, the close button or Escape (with focus in the card) ends the tour, and Next has the keyboard focus when a tour starts. Each stop opens exactly as its shared link would, so the address follows the tour. On narrow screens the card stands in for the information sheet, which returns when the tour ends.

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

**Search and overview.** Search accepts "asteroids", "moons" and "Saturn moons", and also finds stars, exoplanets and the deep sky (see Panels and menus). Overview groups destinations by parent and shows a planet's small moons when it is selected.

**What you can do at each body.** The eight planets support reconstructed descents. Earth (Mount Everest, the Grand Canyon and Meteor Crater), the Moon (Taurus–Littrow, Tranquility Base and Von Kármán crater) and Mars (Jezero and Gale craters) have measured landing terrain. The other bodies offer orbital exploration only.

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

**Eclipses.** Finite-disk occultation affects solar visibility and the illumination of the receiving body separately, so a camera eclipse doesn't darken the whole Solar System. Eclipses follow the modelled geometry and are not a substitute for published eclipse predictions. The one exception is the Moon's shadow on Earth during the 2027 total eclipse, which is drawn from NASA's published elements (next section).

See [SOLAR_SOURCES.md](SOLAR_SOURCES.md) for sources, constants, exposure choices and approximation limits.

## The total solar eclipse of 2 August 2027

On 2 August 2027 the Moon's shadow crosses southern Spain, North Africa, Egypt, Arabia and Somalia. In Upper Egypt, near Sohag, totality lasts up to 6 minutes 23 seconds; at Luxor it lasts 6 minutes 20 seconds. The explorer draws the eclipse from NASA's published predictions and computes, for any place, when it happens and how it looks.

**Opening it:**
- Select Earth, then **Total solar eclipse** on its information sheet.
- Or choose **Eclipse 2027** in Earth's action ring.
- Or open `/?eclipse=2027-08-02`.

The view opens at Luxor. If the clock is outside the eclipse, it moves to four minutes before totality there and runs at 1 minute per second.

**On the globe:**
- A band marks the path of totality between its northern and southern limits, with the central line through it. A ring marks the chosen place.
- The Moon's shadow moves across Earth with the clock. Its outer part (the penumbra) darkens the ground where the Sun is partly covered, and its dark core (the umbra) fills the band where the Sun is completely covered. The band tints the ground rather than covering it, so the umbra stays black inside it.
- **Shadow crossing Earth** shows the whole globe and runs the clock at 0.01 days (14.4 minutes) per second, from three minutes before the umbra first touches Earth.

**The sky frame** shows what an observer at the chosen place sees:
- **Sun**: the Sun close up. In the partial phases it is seen through a solar filter. In totality the filter comes off for the corona, with the diamond ring just before and after.
- **Sky**: 110° of sky around the Sun, with the horizon and compass points when they are in view. As the Sun is covered, the sky darkens and the planets and brightest stars come out. In totality at Luxor these include Venus, 2.8° from the Sun nine days before it passes behind it, Mercury (10°), Jupiter (22°), Procyon, Sirius, Capella and Betelgeuse. Labels move aside, with a leader line if needed, so they never cover each other, the Sun or the captions. A label with no free space is left out.

**Choosing a place:**
- The list holds 13 places in the path, from Cádiz to Bosaso, and three just outside it: Seville, Cairo and Aswan.
- **Pick on globe** takes the next point you tap or click on Earth.
- **My location** uses your browser's location. It stays on your device and is not part of the shared link.

**Readouts** for the chosen place:
- whether it sees totality;
- the start and end of totality (UTC) and how long it lasts;
- the time of maximum;
- the partial phases (first and last contact);
- the Sun's height and direction at maximum;
- a countdown to the real date.

Places outside the path show their greatest coverage instead. A contact with the Sun below the horizon is marked "(Sun down)".

**Watching it:**
- **Watch totality from…** starts the clock four minutes before totality and looks down on the place.
- The time slider covers the whole eclipse on Earth, from the shadow's first touch to its last, in 10-second steps. Moving it pauses the clock.
- The line under the sky frame gives the place's phase as the clock runs:
  - before the eclipse, the time until it begins;
  - in the partial phase, the share of the Sun covered and the time until totality;
  - in totality, the time left;
  - afterwards, that it has ended.

**How it is computed:**
- **Inputs.** The shadow comes from NASA's Besselian elements for the eclipse, by Fred Espenak (GSFC), valid from 07:00 to 13:00 TDT. They give the position of the shadow's axis and the sizes of the shadow cones as polynomials in time.
- **Each place.** For every place and every frame, the browser computes the observer's position on the fundamental plane, on the reference ellipsoid of NASA's tables, and from it the covered share of the Sun, the contact times and the Sun's altitude.
- **The globe.** The globe's shader does the same for each pixel of Earth, so the shadow is not a drawn spot.
- **Checks against NASA's tables.** The tests compare the results with NASA's path table:
  - the central line within 1 km;
  - the limits within 2 km;
  - the durations and Sun altitudes along the path;
  - the greatest eclipse and greatest duration;
  - the sunrise and sunset ends of the track.
- **ΔT.** NASA's tables assumed ΔT = 71.7 s. The app uses its own TT − UTC, 69.184 s. That puts the shadow about 1 km west of NASA's tables and its times about 2.5 s later.
- **Not modelled:**
  - the Moon's mountains and valleys at its edge, which move the limits by 1–3 km and the durations by 1–3 s;
  - atmospheric refraction.
- **Place coordinates.** The listed places are city centres.
- **The sky.** The Sun and Moon in the sky come from the same elements. The planets come from the app's own ephemeris (JPL approximate Keplerian elements) and the stars from SIMBAD's J2000 positions, all precessed to the date.
- **Illustrative.** The sky's colour and brightness, the faintest star that shows, the corona's shape, the diamond ring and the sunset glow around the horizon in totality.

**Safety.** Looking at the partly covered Sun without a certified solar filter damages the eyes. Only during totality itself is it safe to look with the naked eye.

## The sky tonight from the ground

Stand anywhere on Earth and see its sky at any moment of the night: the catalogued stars, the planets and the Moon where they really are, the constellations, and the Milky Way where the sky is dark enough to show it.

**Opening it:**
- Select Earth, then **Sky tonight** on its information sheet.
- Or choose **Sky tonight** in Earth's action ring.
- Or open `/?sky=paranal` (any listed place's key) or `/?sky=-33.87_151.21` (a latitude and longitude). `/?sky=tonight` uses the place last chosen, or one picked from your device's time zone.

It opens at the real time if it is already dark there (the Sun at least 6° below the horizon). Otherwise it opens at the moment the sky gets dark tonight.

**Choosing a place.** The place name at the top opens the list:
- 23 cities on every inhabited continent, seven dark-sky observatories (Mauna Kea, Kitt Peak, Paranal, La Palma, Hanle, Siding Spring and Mount John) and both poles.
- **Use my location** asks the browser for your position. It stays on your device, is used only to draw the sky, and is not put in the shared link.
- A latitude and longitude. Times for these are in UTC; listed places use their own time zones.

**Looking around:**
- Drag to look around. Pinch, scroll or press `+` and `−` to zoom, from 180° down to 1°. The arrow keys turn the view.
- Tap or click a star, a planet or the Moon for its card: where it is now, its brightness and distance, when it rises, is highest and sets tonight, and when it is best seen.
  - **Centre** turns the view to it.
  - **Visit in 3D** flies there, in the star map or the Solar System.
- Compass points sit on the horizon. Names of stars, planets and constellations are left out rather than cover each other or a panel.
- `Escape` closes the panel on a phone, then clears the selection, then returns to Earth.

**Time.** The bar at the bottom holds:
- **Now**, which follows the real clock, and **Tonight**, which jumps to tonight's darkness;
- one-hour steps, and run or pause, at real time or 1 minute, 10 minutes or 1 hour per second;
- a slider from local noon to the next noon, its track coloured by daylight, twilight and darkness.

**Tonight panel:**
- sunset, the start and end of full darkness, and sunrise (or that the sky stays in twilight, or the Sun stays up or down all day);
- the Moon's phase, and when it rises, is highest and sets;
- each planet's brightness and its best viewing window: at least 5° up while the Sun is at least 6° below the horizon.

**Layers panel:**
- constellation figures and names; names of stars, planets and the Moon; the horizon grid and the ecliptic; the ground (turned off, the sky below the horizon shows); binoculars (about 3 magnitudes fainter).
- **Light pollution:** dark site, rural, suburban or city. Each place starts with its typical class. The panel gives the resulting sky brightness overhead and the faintest star the eye could see.

**How it is computed:**
- **Stars.** HYG v4.1 J2000 positions and magnitudes, down to magnitude 9 (about 78,000 stars), or 8 at the Low quality preset. Which of them show depends on the sky's brightness and the star's height. Colours come from B−V through a black body.
- **The frame.** Precession from J2000 to the date (IAU 1976), Earth's rotation (GMST) and the place's latitude and longitude give each object's altitude and azimuth. Nutation, aberration and proper motion are not applied: each is under an arcminute for nearly every star (Barnard's Star, the fastest, has moved about 4.6′ since 2000).
- **The atmosphere.** Refraction (Sæmundsson's formula) lifts objects near the horizon by up to about half a degree. Extinction of 0.25 magnitudes per airmass (Kasten and Young's airmass) dims and reddens them.
- **The Moon.**
  - Its position comes from Meeus's truncation of ELP-2000/82 (*Astronomical Algorithms*, chapter 47), seen from the observer's place on the WGS84 ellipsoid, so its parallax of up to a degree is included.
  - Its phase, the tilt of its lit side and its libration follow from the Sun's direction and the IAU rotation model, applied to the LRO map.
  - Its brightness follows Krisciunas and Schaefer (1991).
- **The planets.** The app's analytic ephemeris (JPL approximate Keplerian elements), seen from the observer. Magnitudes follow Meeus chapter 41, including Saturn's rings.
- **Rise, set and darkness.** Altitudes are sampled every 10 minutes and the crossings refined to half a second. The Sun rises and sets at −0.833°; civil, nautical and astronomical twilight end at −6°, −12° and −18°.
- **Sky brightness.**
  - The light-pollution class sets the brightness overhead: 21.9, 21.3, 19.6 or 18.0 magnitudes per square arcsecond.
  - Twilight adds light that depends on the Sun's depth below the horizon.
  - Moonlight follows Krisciunas and Schaefer's scattering model, computed for every pixel from its angle to the Moon.
  - The faintest visible star comes from the brightness overhead, by Schaefer's relation as used in Unihedron's limiting-magnitude calculator.
- **Illustrative, not measured:**
  - the colours of the sky and of twilight, and the glow towards the horizon;
  - the Milky Way's brightness: NASA's SVS map with its added hydrogen-alpha layer held back and most of its colour removed, as night vision sees it;
  - the dark ground, the sizes and glows of stars, and the Moon's tone and halo.
- **Not modelled:** clouds and weather, the local skyline, the observer's height above sea level, changes in airglow, the zodiacal light, and artificial satellites.

## Landing on the Moon

1. In Moon Exploration mode, the **Lunar landing sites** card lists three sites: **Land at Taurus–Littrow** (Apollo 17), **Land at Tranquility Base** (Apollo 11) and **Land at Von Kármán crater** (Chang'e 4). The steps below describe Taurus–Littrow; the other two follow them.
2. The explorer loads measured regional data, approaches the Apollo 17 region and descends. You can cancel loading; failed requests offer a retry. You land about 11 metres from the Lunar Module Challenger, facing it.
3. **The crew's own photograph surrounds you.** It is the panorama an astronaut took there during the first moonwalk (11–12 December 1972), stitched by NASA from 29 Hasselblad frames. Its skyline is matched to the horizon computed from the measured heights, so the massifs line up with the terrain, and its sky is transparent, so the rendered sky and stars show above it. It shows only while the Sun is up at the site. Walk away and it fades over about 14 metres into the measured terrain. **Surface photograph: shown/hidden** in the expanded card turns it off.
4. Drag the viewport, or use the arrow keys, to look around. Walk within the prepared region with **W / A / S / D** or the on-screen arrows; hold Shift to walk faster. The observer's eye height can be set from 1.2 to 2.5 metres.
5. The surface panel shows latitude and longitude, datum elevation, height above terrain, modelled Sun altitude, source spacing and loading status. Collapse the panel with its chevron to clear the view. The Moon has a black, airless sky.
6. Choose **Return to orbit** to ascend and resume ordinary exploration.

**The landing region.** The site is at 20.1908° N, 30.7717° E.
- NASA LROC stereo elevation and registered orthophotos cover a 2.56 km square at 5-metre sampling.
- Around it, a 20.48 km square of context is sampled at 40 metres.
- A coarse global LOLA grid supplies distant terrain.
- The packaged terrain is about 6.52 MB and loads through bounded requests and caches.

**What the data can't show.** Five-metre sampling doesn't resolve rocks, footprints or centimetre-scale soil. Close-up grain and scattered stones are explicitly illustrative; they don't change measured elevations or collision. Stereo artefacts, missing context coverage and lighting baked into the orthophotos remain, and are disclosed.

**Tranquility Base and Von Kármán crater.**
- At Tranquility Base you arrive 20 m west of Apollo 11's lunar module Eagle, facing it. The stereo heights are measured every 2 m within 500 m, and the orbital image is 50 cm.
- In Von Kármán crater, on the far side, you arrive 20 m west of the Chang'e 4 lander. The heights there are every 5 m and the image is 1.4 m. Earth never rises on the far side: **Look at Earth** points below the horizon.
- Neither spacecraft is drawn as a model. Each shows in the orbital image on the ground, with the shadow of the day it was photographed, and as a low rise of about 1.5 m in the measured heights. There is no ground photograph at either site.

See [LUNAR_DATA.md](LUNAR_DATA.md) for coverage, accuracy, attribution and preparation, and [PLANETARY_ENGINE.md](PLANETARY_ENGINE.md) for the coordinate, rendering and navigation architecture.

## Landing at Jezero Crater, Mars

1. Select Mars and choose **Land at Jezero Crater**. (**Descend here (reconstructed)** still lands on generated terrain below the current view.)
2. The explorer loads the site, flies to the Octavia E. Butler landing site (18.4447° N, 77.4508° E) and sets you down where Perseverance touched down on 18 February 2021, facing the delta to the west-southwest.
3. **Perseverance's own photograph surrounds you.** It is the Mastcam-Z 360° panorama taken from the rover's mast on sols 3 and 11. It is placed by matching its skyline to the horizon computed from the stereo heights, so the crater rim, the delta and the butte Kodiak line up with the terrain. Walk away and it fades over about 14 metres into the measured terrain; walk back and it returns. **Surface photograph: shown/hidden** in the expanded card turns it off.
4. The photograph was taken by day, so it is hidden at night. If you land at night, **Skip to daylight** moves the clock to the next local morning.
5. Walk with **W / A / S / D** or the on-screen arrows wherever the heights are measured at 5 m or finer: about 4 km around the site.

**The data.**
- Within 256 m: HiRISE stereo heights every 1 m and the 25 cm HiRISE image, from the mosaics USGS prepared for the rover's terrain-relative navigation during landing.
- Within about 2 km: the same heights averaged to 4 m, and the image at 2 m.
- Across the crater (about 61 km): CTX stereo heights at 120 m and the CTX image at 30 m.
- Beyond: MOLA laser altimetry at 4 samples per degree.
- The CTX and HiRISE heights agree to a median of 1.4 m where they overlap.

**What the data can't show.** The orbital images are black and white (HiRISE RED filter, CTX). Their colour is the rover photograph's ground colour at the global map's brightness, and they keep the shadows of their own acquisition times. Rocks smaller than about a metre are not in the terrain; near the rover they are only in the photograph. The photograph has no depth, which is why it fades as you move. There is no rover model and no generated rocks at this site. Close-up grain is an illustrative material texture.

## Landing at Gale Crater, Mars

1. Select Mars and choose **Land at Gale Crater**.
2. The explorer loads the site and flies Curiosity's sky-crane landing to Bradbury Landing (4.5895° S, 137.4417° E), where the rover touched down on 6 August 2012. You face south-east, toward Mount Sharp.
3. **Curiosity's own photograph surrounds you.** It is the black-and-white Navcam panorama the rover took from its mast on sols 2 and 12. Its skyline is matched to the horizon computed from the measured heights, so Mount Sharp and the crater rim line up with the terrain, and its sky is transparent. Part of the rover's deck is in the lower right, as photographed. It fades as you walk away, shows only by day, and **Surface photograph: shown/hidden** turns it off.
4. Walk with **W / A / S / D** or the on-screen arrows wherever the heights are measured at 5 m or finer: about 4 km around the site.

**The data.**
- Within 256 m: stereo heights every 1 m and the 25 cm orbital image, from the merged mosaics the Curiosity team built from HiRISE for landing and rover operations.
- Within about 2 km: the same heights averaged to 4 m, and the image at 2 m.
- Across the crater and Mount Sharp (about 154 km): HRSC stereo and MOLA heights at 200 m.
- Beyond: MOLA laser altimetry at 4 samples per degree.

**What the data can't show.** The orbital images and the photograph are black and white, so the ground's colour is the global Viking map's. Beyond about 2 km there is no detailed image, only the global map over the 200 m heights. Rocks smaller than about a metre are not in the terrain; near the rover they are only in the photograph. There is no rover model and no generated rocks at this site.

## Landing on Earth: Everest, the Grand Canyon and Meteor Crater

1. Select Earth and choose **Land at Mount Everest**, **Land at the Grand Canyon** or **Land at Meteor Crater**. (**Descend here (reconstructed)** still lands on generated terrain below the current view.)
2. The explorer loads the site and flies Earth's Soyuz-style capsule return to it: entry, drogue and main parachutes, then the soft-landing rockets. No capsule could land on Everest's summit; the flight is only the way there.
3. Walk with **W / A / S / D** or the on-screen arrows. The panel's elevation is metres above sea level. If it is night at the site, **Skip to daylight** moves the clock to the next morning there.

**Mount Everest.** You stand at the surveyed summit, facing south-east towards Lhotse and Makalu. The height model's surface there is 8,711 m.
- The model's own highest point, 8,738 m, is 126 m north on the North Face. That face is in shadow in the photograph, so the landing uses the surveyed position.
- Within about 7 km: radar heights every 30 m and Sentinel-2 colour at 10 m, from the satellite's pass on 13 November 2023.
- Across the Khumbu and the Rongbuk glaciers (about 50 km): the heights averaged to about 60 m, and the colour at 27 m.
- From Shishapangma to Kangchenjunga (about 280 by 190 km): heights averaged to about 250 m, and the colour at 125 m.
- Beyond: ETOPO1 at 0.25°.
- **The model's summit is 8,738 m, 111 m below the surveyed 8,848.86 m.** Radar smooths sharp peaks; Lhotse is 100 m low and Makalu 242 m. Nothing is added to restore them.
- You can walk on the 30 m posts. The explorer's cloud layer sits 1,800 m above sea level and is drawn only from below, so there are no clouds from Everest.

**The Grand Canyon from Mather Point.** You stand at the overlook on the South Rim, 2,168 m above sea level, facing north across the canyon.
- Within about 500 m: lidar heights every 2.5 m and aerial colour at 60 cm, flown on 15 July 2023.
- Across the canyon to the North Rim (about 28 by 22 km): lidar heights averaged to 31 m, and the colour at 14 m. The lowest point is the Colorado River, at 707 m, 1,460 m below you.
- Out to the San Francisco Peaks (about 180 by 145 km): heights every 200 m, and the colour at 90 m.

**Meteor Crater.** You stand on the north rim crest, 1,719 m above sea level, facing south into the crater, where Apollo crews trained in geology.
- Within about 800 m: lidar heights every 2.5 m and aerial colour at 90 cm, flown on 27 June 2023. The rim crest is 1,197 m across and stands 170 m above the crater floor.
- About 7 by 6 km around: heights every 9 m, colour at 3.5 m.
- Out to the San Francisco Peaks (about 165 by 135 km): heights every 185 m, colour at 80 m.

**What the data can't show.** Each photograph is a single date, with the shadows and season of that date: November snow at Everest, summer at the Arizona sites. There is no water: rivers and lakes are the photograph's colour on the measured ground, and oceans are flat land at 0 m. The lidar heights are bare earth, so the South Rim's forest and the buildings appear only as colour on the ground. At Everest the heights are the snow and ice surface. The Arizona sites have illustrative scattered stones; Everest has none. Where patches of different detail meet on steep ground, a short vertical streak can show: the wall that closes the gap between them.

## Planetary descents

**Starting a descent:**
- On Mercury, Venus, Earth or Mars, choose **Descend to surface** (on Earth and Mars, **Descend here (reconstructed)**, next to the measured landings).
- On Jupiter, Saturn, Uranus and Neptune, choose **Descend into atmosphere**. Movement is held 25 km above the catalogue reference radius, because these planets have no solid surface to land on.

On desktops the descend button stays visible when details are collapsed. On phones the folded Explore tab shows only the planet's name and an arrow; tap it for the descent and landing buttons. Once a descent starts, the return button stays visible on every screen. Expand the planet card for coordinates, altitude, modelled Sun altitude and environment limits. **Return to orbit** restores orbital exploration.

**How each world is landed on.** Every descent is flown from physics, after the mission that landed there (or would). The atmosphere is built from measured temperature profiles. Each stage of the vehicle (heat shield, parachutes, engines) has its own drag or guidance, and the vehicle's path through that air is calculated step by step.

| World | Modelled on | Stages | Real length | Peak load |
|---|---|---|---|---|
| Moon, Mercury and other airless worlds | Apollo lunar module | Braking burn, approach, landing, touchdown | About 11 min at the Moon | 0.4 g |
| Mars | Perseverance | Guided entry, supersonic parachute, powered descent, sky crane | About 6½ min | About 10 g |
| Venus | Venera landers | Entry, parachutes through the clouds, free fall on the drag disk | About 67 min | About 150 g |
| Titan | Huygens | Entry, main parachute, stabiliser parachute | About 2 h 20 min | About 12 g |
| Earth | Soyuz return | Entry, drogue parachutes, main parachute, soft-landing rockets | About 24 min | About 4 g |
| Jupiter, Saturn, Uranus, Neptune | Galileo probe | Entry (47 km/s at Jupiter), parachute to cloud level | About 3 min at Jupiter | About 290 g at Jupiter |

- Airless worlds smaller than the Moon get the Apollo descent scaled down to their size and gravity. On Ceres the lander starts about 4 km up at 370 m/s. Heavier airless worlds keep Apollo's gates and its 1 m/s touchdown, and brake from a faster orbit.
- Giant exoplanets get the Galileo-style probe, flown through a hydrogen–helium atmosphere at the planet's equilibrium temperature.
- Rocky exoplanets that can keep air (see *How known planets are drawn*) get a Soyuz-style capsule through an assumed 1 bar of nitrogen, entering from their own orbital speed, or a Venera-style lander through 92 bar of CO₂ if they are past the runaway-greenhouse limit. Airless ones get the powered descent.
- You approach the site along the great circle from where you were, so the descent carries on the way you came in.

**The descent readout.** While you descend, the card shows:
- the current stage, and a bar with one segment per stage;
- mission time since the entry (or since the engine lit);
- height, speed, vertical speed and the load felt (in Earth g, with the peak for the whole descent);
- the Mach number;
- how much faster than real time it is shown.

A descent of minutes or hours is shown in about twenty seconds. Each stage runs at its own constant speed-up, and the last metres slow to real time. **Skip to surface** (or **Skip to clouds**) lands at once.

**What the descents are not.** They are simulations with mission-like vehicles, not reconstructions of any flight.
- The vehicle is a point with no winds.
- It flies a constant lift-to-drag ratio, and parachutes open over a fixed time.
- The atmospheres are global averages.
- Arrival speeds from interplanetary space are typical values.
- The view looks 25° below the flight path, toward the ground ahead. Over terrain higher than the site, it keeps a few metres of clearance.

**What you are seeing.** These eight environments use labelled generated terrain or haze, body-specific colours and modelled solar illumination. They are not measured landing sites or weather simulations.
- Mars has reconstructed layered uplands, shallow dunes, slope-dependent dust and bedrock colours, and dusty haze.
- Mercury has irregular crater bowls and rims.
- Earth has rolling dry uplands.
- Venus has rocky plains with diffuse daylight.
- Giant-planet atmospheres use irregular, multiscale cloud variation.

**Lighting.** Local illumination separates direct and scattered light, and there is no artificial solar ambient light at night.

**Texture detail.** Desktop **High** quality loads 2048-pixel photographic soil and stone detail; other presets and phones use 1024-pixel maps. Higher texture resolution doesn't increase measured terrain resolution.

See [PLANETARY_APPEARANCE_AUDIT.md](PLANETARY_APPEARANCE_AUDIT.md) for validation and remaining limits.

## Inside Saturn's rings

**Getting there.** Select Saturn and choose **Fly into the rings** on its card. A seven-second flight (instant with reduced motion) brings you 40 m above the ring plane on the day side, on the face the Sun lights. **Return to orbit**, or `Esc`, flies back out.

**Moving.**
- Drag to look around.
- `W` `A` `S` `D` or the arrows drift across the rings. `Q` and `E`, Page Up and Page Down, the mouse wheel or a pinch sink and rise, from inside the particle layer to 5 km above it. Hold `Shift` to hurry.
- The on-screen pad does the same on touch screens.
- You stay in orbit with the ring particles, so they hang around you instead of streaming past at 17 km/s.

**The four regions.** Each has its measured radius, optical depth (how much light the ring blocks) and particle sizes.

| Region | Distance from Saturn | Optical depth | Particle radii | Size power law |
|---|---|---|---|---|
| C ring | 84,000 km | 0.18 | 1 cm – 10 m | r^−3.1 |
| B ring | 105,000 km | 1.6 | 30 cm – 20 m | r^−2.75 |
| Cassini Division | 120,000 km | 0.045 | 1 mm – 20 m | r^−2.75 |
| A ring | 128,000 km | 0.65 | 30 cm – 20 m | r^−2.75 |

- The size ranges and power laws are those fitted to occultation data by French and Nicholson (2000). Small particles far outnumber large ones, yet in the A and B rings the metre-sized and larger ones block most of the light.
- The particles are water ice, dusted with darker material. The C ring and the Cassini Division are darker than the A and B rings.
- Most particles lie in a layer about ten metres thick around the mid-plane; the biggest stick out of it.
- In the A ring, the particles' own gravity gathers them into trailing clumps, self-gravity wakes. Their spacing is the Toomre wavelength 4π²GΣ/Ω², about 58 m at the visit point for a surface density of 400 kg/m². They are canted about 20° from the orbital direction, as Cassini occultations show. Between them, the ring is nearly clear.

**Light.**
- The Sun is at its real elevation above the ring plane, for the date shown. Because it is so far away it is nearly a point, so particles cast sharp shadows on each other.
- How much sunlight reaches a point follows from the optical depth above it. Each particle has its own shadow line, so near the mid-plane most particles are in shadow when the Sun is low.
- Shadowed surfaces still receive light scattered among the particles, and Saturnshine from the planet's lit side. From the A ring, Saturn's disk is 56° across.
- Saturn's shadow falls across the rings on the night side.

**What is generated.** No spacecraft has photographed individual ring particles. Each particle, its lumpy shape, spin and place is generated repeatably from the statistics above. Particles too small to see are drawn as a thin sheet with the matching optical depth. The wake pattern has the measured spacing, pitch and contrast, but it is not an N-body simulation. Beyond 20 km, the rings are the main view's ring model.

**Performance.** The visit draws up to 20,000 (Low), 50,000 (Medium and Auto) or 90,000 (High) particles. Each is drawn with fewer triangles the smaller it looks on screen. Phones use the Low budget.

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
| More stars | ESA Gaia DR3, to V = 11, with Bailer-Jones et al. 2021 distances (stars HYG does not hold) | 811,211 |
| Exoplanets | NASA Exoplanet Archive, Planetary Systems Composite Parameters | 6,462 in 4,849 systems |
| Galaxies | Updated Nearby Galaxy Catalog; 2MASS Redshift Survey with Cosmicflows-4 distances | 44,200 |
| Cosmic web | SDSS main galaxy sample (Tempel et al. 2017), 6dF Galaxy Survey DR3, BOSS DR12; a ΛCDM model where none measured | 1,872,595 measured |
| Nebulae | Planetary nebulae (Chornay & Walton 2021), HII regions (WISE), supernova remnants (Green 2025), named OpenNGC objects | 1,671 |
| Star clusters | Hunt & Reffert 2023 (Gaia DR3 open clusters), Harris catalogue (globular clusters) | 4,143 |
| Black holes | GRAVITY 2022 and the Event Horizon Telescope (Sgr A\*, M87\*); El-Badry et al. 2023, Gaia Collaboration 2024 and Miller-Jones et al. 2021 (stellar-mass); Gillessen et al. 2017 (S-star orbits) | 6, with 39 S-star orbits and 4 companion stars |
| Pulsars | ATNF Pulsar Catalogue 2.9.0 (Manchester et al. 2005) | 4,211 |

**Planetary systems from afar.** Near the Sun, **Stars with planets** rings each host star. Once you are more than about 800 pc (2,600 light-years) from the Sun, beyond where the catalogue's stars show, every known system appears on its own as a teal dot.
- Labels name the systems with the most planets, the farthest and the nearest, wherever there is room. Select one to see its planets, then fly there.
- A legend counts them: all 4,849 are inside the Milky Way, 9 in 10 within about 4,700 light-years of the Sun, and none is confirmed in another galaxy.
- The streaks in the dots are survey selection, not structure: the Kepler field towards Cygnus, and microlensing towards the Galactic centre, out to about 28,000 light-years.
- The dots are a navigation overlay at each catalogue position, not a rendering of the stars.

**How known planets are drawn.** No exoplanet has been photographed as a disk; even NASA's pictures of them are artist's concepts. Each globe here is drawn from the planet's measured size, mass, orbit and star, using published physics:
- **Can it keep air?** The cosmic shoreline (Zahnle & Catling 2017) compares the planet's escape velocity with the X-ray and ultraviolet light from its star. It sorts the Solar System correctly, and it says most planets close to red dwarfs have lost their air.
- **What kind of world?** For planets that keep air, the habitable-zone limits (Kopparapu et al. 2014) decide: Venus-like under permanent clouds, temperate with clouds and a blue limb, or frozen.
- **Measurements first.** 23 planets have published measurements that override the estimate: HD 189733 b's deep blue, TrES-2 b's coal-black, LTT 9779 b's bright clouds, and JWST's finding that TRAPPIST-1 b and c, LHS 3844 b and others are bare rock. The planet panel says what was measured, by whom, and what is estimated.
- **Young giants glow.** Directly imaged giants such as HR 8799 b are hot from their formation and glow red with their own heat; the panel gives the glow temperature.
- Kepler-452 b, for example, is drawn as a temperate world with clouds. Its mass has never been measured, its radius gives only about a 50–60% chance it is rocky, and a later study questions whether it is a planet at all; the panel says so.

**Black holes.** Search for "black hole", "stellar-mass black holes", Sagittarius A\*, M87\*, Cygnus X-1 or Gaia BH1, BH2 or BH3.
- **Fly to the shadow** stops 40 Schwarzschild radii away, where the shadow and the ring of bent starlight fill the view. You can zoom in to 2 radii.
- **See the S-stars orbit** pulls back to 0.06 pc around Sgr A\*, where its 39 measured stars and their orbits show. The time control speeds them up to a year per second.
- **Stellar-mass black holes:** Gaia BH1, BH2 and BH3, and Cygnus X-1, each with its companion star. **See its companion's orbit** pulls back until the measured orbit fits the view, and the time control moves the star along it.
  - Cygnus X-1's companion, HDE 226868, has the measured size, shape and tilt of its orbit, but its place along the orbit is not tracked.
- **Glowing disks** circle Sgr A\*, M87\* and Cygnus X-1, the black holes being fed. The path of each ray of their light is computed, so the far side shows over the shadow. The disks themselves are illustrative, and the information panel can hide them.
- **M87's jet** points in its measured direction, 17° from our line of sight. Its glow is illustrative.
- The bending of light is computed from general relativity for a non-rotating black hole of the measured mass. The information panel lists its approximations.

**Pulsars.** Open **Pulsars** in the menu, or search for "pulsars", "millisecond pulsars", "magnetars", a common name (Crab, Vela, Geminga, CP 1919, Lich) or a catalogue name (J0437-4715, B1913+16).
- The panel gives the measured spin and how fast it slows, the distance and how it was found, and estimates from the spin: the characteristic age, the magnetic field, the energy shed and the light cylinder. It also lists binary companions, glitches and associations with supernova remnants or clusters.
- **Mark all pulsars** draws all 4,211 as diamonds, coloured by kind. From a few thousand light-years out they trace the Galactic plane. 300 are in globular clusters, 49 of them in Terzan 5 alone.
- **Fly to** stops about 3,000 km from the neutron star; you can scroll in to 24 km from its centre.
  - The 12 km star's gravity bends its own light, so about three-quarters of its surface is in view at once. Its hot polar caps are brighter.
  - Faint dipole field lines loop out toward the light cylinder, where the field would have to turn faster than light.
  - The two radio beams are drawn in false colour from each magnetic pole. Their width comes from the period (Rankin's relation), or from the measured pulse width for 190 pulsars. They sweep across the Sun, as they must for us to see the pulses; radio-quiet pulsars' beams miss us.
  - For 12 young pulsars, the spin axis is the one measured from the X-ray torus around them.
  - Fast pulsars are shown turning 10, 100 or 1,000 times slower, and the caption says by how much.
- Most distances (3,674 of 4,211) are estimates from the dispersion measure, the delay of the pulses by free electrons along the way. The panel says which ones.
- **Binary pulsars.** 572 binary pulsars have orbital elements from timing. Their panels give the orbit and the companion's kind and mass, the orbit's tilt, and, where measured, the periastron advance and the change of period. For neutron-star and white-dwarf companions they also give the time until gravitational waves bring the two together, where that is shorter than the age of the Universe.
  - **See its orbit** pulls back until the orbit fits, 35° above its plane. The companion and both orbits about their centre of mass are drawn where the timing elements put them at the star map's clock, and the time control moves them.
  - The pulsar is taken as 1.4 solar masses. The companion's mass is measured for 82 pulsars, comes from the periastron advance for double neutron stars, and otherwise from the mass function at the measured tilt or, for more than 400, an assumed 60°. The panel says which.
  - The orbit's orientation on the sky is measured for only 6 pulsars. The companions' sizes and colours come from rules for each kind, and black-widow companions are drawn heated on the side facing the pulsar.

**Stars through time.** The time control runs at up to 10,000 years per second, forwards or backwards (the rewind button), within 100,000 years of now. Each star moves in a straight line at its measured velocity. You can watch the Big Dipper lose its shape, or Barnard's Star cross a degree of sky in about 330 years. **Now** returns to the present.
- Away from the present, faint lines join six familiar patterns: the Big Dipper, Orion, Cassiopeia, the Southern Cross, and the Summer and Winter Triangles.
- Only about 1 star in 5 has a measured speed towards or away from us. The rest move only across the sky.
- Companion stars move with their primary star. Their orbits about each other are not modelled.
- The motions (1.4 MB) load the first time the clock runs at 100 years per second or faster.
- Our own planets' orbital elements hold for 1800–2050. Outside those years, the planets repeat those orbits.
- This is a straight-line model, not an ephemeris. The sources list its approximations.

**Gaia stars.** Measured stars come first. Beyond HYG, 811,211 stars from ESA's Gaia DR3 fill the Milky Way: every Gaia star brighter than V = 11 that HYG does not hold.
- **When they load:** the brightest tier (V < 9, about half a megabyte) loads with the star map, so the sky seen from the Sun is measured down to the faintest star shown. The fainter tiers (8 MB) load once you are more than 10 parsecs (33 light-years) from the Sun. Phones load the 9–10 tier but not the faintest.
- **Select one:** its panel reads GAIA DR3 STAR. It gives the star's Gaia DR3 designation, its distance with the 16th–84th percentile bounds, G, BP−RP, and Gaia's temperature and metallicity where Gaia derived them. These are kept apart from the estimates made from them: V, absolute magnitude, luminosity and radius. The designation arrives a moment after you select the star, as one small request.
- **Limits:** positions are at epoch J2016.0, and Gaia stars do not move with the time control. Gaia stars are not in search. Their absolute magnitudes remove this explorer's smooth dust model, not the real patchy dust.

**Procedural stars.** Measured stars thin out with distance from the Sun (Gaia's reach to V = 11 is a few thousand light-years for giants, a few hundred for stars like the Sun), and no other galaxy has catalogued stars. Beyond them the sky fills with procedural stars, generated from the model of the galaxy you are in. They are generated only where they would be fainter, seen from the Sun, than the measured stars reach, so the two never double up.
- **Where you see them:** fly a thousand light-years or more from the Sun, or into another galaxy (within about one and a half of its radii, where its glow hands over to them). The caption names the galaxy whose stars are around you. From the Sun they add nothing visible: the catalogue already holds every star bright enough to see.
- **What they are:** dwarfs, giants, supergiants and white dwarfs in the numbers expected for each part of the galaxy: blue young stars along the arms, old red giants in the bulge. Dust in the disk dims and reddens them.
- **The same stars every visit:** each region is generated from a fixed seed whenever it comes into view, so leaving and coming back brings back the same stars with the same names, such as UC G-048V1J-28.
- **Select one** like any star. Its panel says it is procedural and gives its modelled kind, temperature, mass, age and metallicity. Double-click it or choose **Fly to this star** to visit it and its imagined planets.
- **Metallicity:** drawn for the star's population: thin disk near solar, falling outward, thick disk about a third of solar, bulge near solar. Other galaxies are shifted by their mass (small galaxies are metal-poor). Imagined giant planets follow it: metal-rich stars have more, as observed (Johnson et al. 2010; Fischer & Valenti 2005).
- Up to 200,000 are shown at a time on High (130,000 on Medium and Auto, 65,000 on Low and phones). Procedural stars are not in search and have no link of their own.

**The cosmic web.** Fly out past the Milky Way (the menu's **Deep space · cosmic web**). From about 30 million light-years out, the large-scale structure fades in, and the caption says what you are looking at.
- **Measured galaxies:** 1.87 million from three redshift surveys, each placed at the distance its redshift gives:
  - the SDSS main galaxy sample, to 2.7 billion light-years, with Tempel et al.'s correction for the way galaxies' motions in clusters stretch them along the line of sight;
  - the 6dF Galaxy Survey, across the southern sky;
  - the luminous galaxies of BOSS DR12, from 2 to 7.5 billion light-years (redshift 0.15 to 0.7).
- **What they show:** each galaxy keeps its own measured brightness. The surveys could only record galaxies bright enough for their telescopes, so far away only luminous ones appear. Within a billion light-years, the empty parts of the sky are where no survey looked, including the band behind our Galaxy's dust.
- **Inferred structure:** everywhere else, out to redshift 1 (10 billion light-years), a model fills the space no survey has measured.
  - It is one simulated box, 3.3 billion light-years across, of 500,000 luminous galaxies. The box starts from the Planck 2018 spectrum of the early Universe, and its structure is grown with the Zel'dovich approximation.
  - The box is repeated, each copy turned, so the copies don't line up.
  - Its galaxies cluster as strongly as real galaxies of the same brightness. Farther away, the structure is drawn younger and less clumped, as light from there left it long ago.
  - It shows what the structure there is like, not where any real galaxy is. **Inferred structure** switches it off.
- **Brightness:** the galaxies are as seen from Earth. Each is dimmed by its luminosity distance, so from the Sun it has the apparent brightness the surveys measured. Galaxies too faint to see one by one still add their light, as a faint glow.
- **Limits:**
  - Redshift distances move each galaxy by its own motion, up to tens of millions of light-years.
  - Seen from very far out, the model's repeats can show as a faint pattern.
  - The V-band brightnesses are converted from other bands and are approximate.

**What's illustrative:**
- Every procedural star: its position, kind and name. Only their overall numbers, kinds and layout follow published measurements.
- The patterns on exoplanet globes and their surfaces, and the air assumed on rocky exoplanets. What kind of world each is, and its colour where measured, follow the data (see *How known planets are drawn*).
- The interiors of nebulae.
- The spiral patterns of galaxies other than our own.
- Clusters' individual stars, which are sampled statistically from each cluster's measured distance and population.
- The stars around the black holes, apart from Sgr A\*'s S-stars. They are samples of the nuclear star cluster's measured mass and profile, and an illustrative core for M87.
- The black holes' glowing disks, and the brightness of M87's jet.
- The pulsars' close-ups: the beams' inner structure, the warmer magnetic poles and the brightness of the caps. The beams' width mostly follows an empirical rule, their tilt from the spin axis is measured for only about 200 pulsars, and which way the spin axis points is known for only 12.
- Binary pulsars' companions: their look, their size (from rules for each kind) and, for most, the orbit's orientation on the sky and its tilt.
- The fine structure of the Milky Way model. Its overall shape follows the measured spiral arms of Reid et al. 2019.
- The inferred cosmic web: a ΛCDM model of what the structure is like where no survey has measured the galaxies, not a map of real ones.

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

**Approximations.** Atmospheric scattering, exposure, roughness, cloud opacity, night-light emission, ring transparency and shadows are approximations, not calibrated observations. Relativistic effects are out of scope. The only real-date eclipse prediction is the total solar eclipse of 2 August 2027, from NASA's published elements; other eclipses follow the modelled geometry.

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
- Only the body in focus casts into the shadow map. The sunlight's shadow camera reaches from that body all the way towards the Sun, so a moon between them would otherwise throw a hard black disc onto the planet.
- Eclipse shadows from other bodies are computed separately, from finite disks.

## Rendering quality

**Textures.** Local WebP textures load progressively: a small map first, then the quality tier for the selected body and for any world filling much of the view (Earth behind Hubble). Source resolution is never invented by upscaling.
- From low orbit (Hubble, the ISS, Tiangong) on desktop High or Auto, Earth switches to its native 8192 × 4096 Blue Marble map once the 4096 map would be magnified, and back once a 1024 map would do. That map is 128 MB on the GPU, so it is uploaded a strip per frame (about 6 ms each) instead of in one ~300 ms stall, while the previous map stays on screen.
- Spacecraft models compile their shaders in the background before they appear.

| Preset | Maximum pixel ratio | Base star count | Maximum surface width | Shadow map |
| --- | ---: | ---: | ---: | ---: |
| Low | 1 | 1,000 | 1,024 px | Off |
| Medium | 1.5 | 1,600 | 2,048 px | 1,024 px |
| High | 2 | 2,400 | 4,096 px | 2,048 px |

**Auto** uses Medium on computers and Low's content on touch devices (star counts, texture sizes, no shadows), then adjusts the pixel ratio to the frame rate.
- On a phone it does not stay at Low's 1×, which a 3× screen magnified into a soft image. It starts at 1.5× and climbs in steps to 2× while frames keep 50 a second. Anything above 1× is kept only while frames stay at 45 a second or more, so a phone too slow for it ends at 1×, as before.
- Everywhere, two slow intervals in a row (under 28 frames a second) lower the ratio by 0.15, down to 0.5×. A single long frame, such as a catalogue being parsed, does not count. A ratio that proved too slow is not retried for a minute.
- Lighter scenes use fixed ratios on phones: the sky tonight 2× at Auto, the eclipse's view from the ground up to 2×, and the ISS 1.5×.

**Galaxy and nebula volumes.** Ray-marched volumes cost their step count for every pixel they cover. From inside a galaxy's disk that is about 100 steps over the whole screen, enough to stall an integrated GPU.
- So volumes draw into a separate, lower-resolution buffer that is blended over the scene. Stars, planets and labels stay at full resolution.
- The buffer is sized to a per-frame budget of ray steps for each preset. Below its minimum size (a fifth of the screen in each direction), the step count drops to no less than half.
- The budget halves when frames drop. It grows again only while it limits the resolution and frames stay fast, and not straight back to a level that just dropped frames.
- Without floating-point render targets, volumes draw at full resolution as before.

**Stars moving through time.** While the clock runs at 100 years per second or faster, the star positions are recomputed every half year of clock time, so on every frame at the fastest rates. Moving the stars and re-expressing them about the floating origin takes about 3 ms on a desktop CPU. The floating origin stays put until the star you follow has drifted 1,000 viewing distances. That saves re-expressing the galaxies and clusters (about 5 ms) on every frame.

**Pulsars.** The 4,211 markers are one point draw, and a pulsar's close-up exists only near it. It is a light-bent sphere, two ray-marched beam volumes (drawn only inside each beam's cone, at 32 steps a pixel on High and Auto, 20 on Medium and on phones at Auto, and 12 on Low), up to about 10,000 field-line segments and two dashed guides. In a headless Chrome test at 1366 × 768, the Crab Pulsar's close-up ran at about 50 frames a second. A binary pulsar adds its companion (one sphere and one glow) and two 256-segment orbit lines. With every pulsar marked, choosing labels and picking take well under 1 ms (0.6 ms and 0.2 ms on a desktop CPU), because each projects the markers in one pass over the positions.

**Cosmic web.** On an integrated GPU (Direct3D 11 through ANGLE), every point submitted costs about 10 ns, even one too faint to draw. The web holds 1.87 million survey galaxies, plus 500,000 model galaxies in each of over a hundred copies of the box, so it never submits them all.
- **Cubes:** each survey's galaxies are stored in cubes, 400 million light-years on a side for SDSS and 6dF and 600 million for BOSS, brightest first in each. The model's box is also stored a second way, cut into 8 × 8 × 8 sub-cubes, again brightest first. The copies near the camera draw from the sub-cubes, so the nearest galaxies come first; farther copies draw from the whole box.
- **Planning:** a few times a second, and while the view turns, each cube in view draws just its galaxies that are bright enough to see from the camera. That stops at a budget per preset, measured and inferred galaxies counted separately:

| Preset | Measured galaxies | Inferred galaxies | Glow points per pixel |
| --- | ---: | ---: | ---: |
| Low | 100,000 | 80,000 | 0.05 |
| Medium and Auto | 250,000 | 200,000 | 0.1 |
| High | 1,000,000 | 800,000 | 0.2 |
| Phones | 80,000 | 60,000 | 0.05 |

- **Glow:** the light of the galaxies left out is carried by a set number of glow points, shared among the cubes by their missing light, so each carries about the same. They are small sharp points, so from far out the web looks finely grained rather than out of focus.
- **Cost:** a plan takes 3 to 10 ms on a desktop CPU. In headless Chrome on Intel UHD 630 graphics at 1366 × 768, the view from 2.3 billion light-years took about 15 ms of GPU time a frame, so it held 60 frames a second.
- **Out of sight:** beyond 2 Mpc from the Sun, no catalogued star or cluster star can reach the drawing limit, so they are not submitted at all.

**Light bending near black holes** happens in the final output pass: one table lookup per pixel, and only while a black hole bends light by more than 0.1 pixel. The table (768 entries) is rebuilt on the CPU, in 1 to 2 ms, when the camera's distance changes by more than 0.4%.
- **Disks:** the disk adds up to three lookups per pixel, in a table of ray paths (384 × 512, half-float).
  - The table is built once, when a disk is first seen.
  - A small table of where the camera sits on each path (384 entries) is rebuilt along with the bending table.
  - The disk fades out below 3 pixels across, and the pass skips it there.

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
  features/             Full-screen experiences (exploration, stars, station), shareable links and guided tours
  components/           Navigation, controls, search and information panels
  data/                 Sourced catalogues and the imagery provenance manifest
  engine/               Direct Three.js scene and animation lifecycle
    coordinates/        Scientific/display coordinate separation and floating origin
    core/               Renderer and universe orchestration
    deep/               Galaxies, nebulae, clusters, black holes, pulsars and the Milky Way model
    effects/            Starfield and sky background
    ephemeris/          Offline analytic ephemerides
    navigation/         Camera movement and cinematic travel
    terrain/            Cube-sphere quadtree, visibility, terrain meshes
    loaders/            Progressive texture loading and resource leases
    objects/            Celestial geometry, materials and atmosphere/night shaders
    solar/              Photosphere, eclipse geometry, solar lighting and exposure
    eclipse/            The 2027 eclipse: Besselian elements, shadow, path, sky and local circumstances
    sky/                The sky from the ground: frame, Sun, Moon and planets, sky brightness, rise and set, renderer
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
- four linked HTML guides: `/solar-system.html`, `/moon-landing.html`, `/iss.html` and `/stars-and-galaxies.html`;
- the privacy policy, terms of use and credits at `/privacy.html`, `/terms.html` and `/credits.html`, linked from every page's footer.

They work without JavaScript or WebGL, and deployment publishes them from `dist/`. `sitePages` in `scripts/site-seo.ts` lists them for the build, the canonical links and the sitemap; a new page must be added there.

**Layout.** The pages run the full width of the screen (up to 90 rem). Text sits on thin plates (`rgb(3 6 12 / 0.48)`, a hairline edge and corner ticks) that flow down balanced columns: three where there is room, two for a pair of plates, one on phones. Wide plates span the page with their text in two columns. The voyage caption sits in the top bar above 64 rem and along the bottom below it, where the footer leaves room for it.

**The privacy policy** describes the public site: GoatCounter at its standard settings, the browser's local storage (the music setting only), location kept in the browser, AWS hosting, and the backend's logs (method, path without the query, status and timing; IP addresses held in memory for rate limiting only). Change it when any of these change. Contact is through GitHub issues.

**The mark and icons.** `src/brand/markGeometry.ts` defines the mark: the large body, the small body on its orbit and L1–L5, in a 24-unit view box. Everything else is drawn from it:
- `scripts/site-brand.ts`, a Vite plugin, replaces `<!-- lagrange-mark -->` in each page's brand with the bold mark, and `<!-- boot-screen -->` in `index.html` with the loading screen (`src/brand/bootMarkup.ts`). Its styles are inline in `index.html`, so it is drawn at first paint.
- The app's `LoadingScreen` renders the same markup and takes over from the static screen before its first paint, copying each animation's current time (`src/brand/bootScreen.ts`). Views without it fade the static screen out. The turn runs on an HTML wrapper, so the compositor keeps it moving while the app builds the scene.
- `node scripts/prepare-icons.ts` (Node 22.18 or later) writes `public/favicon.svg`, `public/favicon.ico` (16, 32 and 48 px PNGs) and `public/apple-touch-icon.png` (180 px, opaque). Run it after changing the geometry; tests fail while the files are stale.

With JavaScript and WebGL2, each page draws the real sky behind its text (`src/guide/`). It shows the HYG v4.1 catalogue stars that reach naked-eye brightness (magnitude 6.5) anywhere along the trip, at their J2000 measured positions; colours come from B−V, through the blackbody temperature. Scrolling the page moves the viewpoint in a straight line from the Sun toward the star named on the page's `<html data-voyage>` attribute, so the parallax and brightening are real. The trip stops where that star shines at magnitude −6. Proper motion is ignored. It loads the same catalogue file as the star map, through the CelestialService. It is skipped when the browser asks to save data, and with reduced motion the view stays at the Sun.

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
- the 2027 eclipse against NASA's published path and durations, its sky (precession against Meeus's worked example) and sky-label placement;
- the sky from the ground: altitudes against the eclipse sky, Polaris's height, refraction and airmass, the Moon's phases and parallax, Saturn's ring tilt and brightness, sky brightness against Krisciunas and Schaefer's worked example, and sunrise and sunset at London, Tromsø and the South Pole;
- star and deep-sky catalogue decoding;
- ISS navigation, orbit, sunlight and atmosphere.

Browser validation records are in [VALIDATION.md](VALIDATION.md). Browser inspection doesn't establish performance or gesture behaviour on every physical device.

**Dependency audit (2026-11-02).** `npm audit --omit=dev` reported no vulnerabilities. The development toolchain reports moderate entries from one [minimatch advisory](https://github.com/advisories/GHSA-g3hv-75wg-m249) through ESLint. These are not part of the browser runtime. Don't run `npm audit fix --force` without reviewing its incompatible changes.
