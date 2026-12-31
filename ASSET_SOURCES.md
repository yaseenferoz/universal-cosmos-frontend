# Scientific imagery audit

## ISS models (24 November 2026)

- **Exterior:** [NASA / VTAD International Space Station model](https://science.nasa.gov/resource/international-space-station-3d-model/). Local `public/models/iss-nasa.glb`, 247,547 triangles, original geometry/materials retained. Source 44.5 MB repacked to 17.8 MB by capping embedded textures at 2048 px and converting opaque images to JPEG. Transparent imagery retains alpha. Reference span normalized to 109 m; no current-configuration claim. Exact download URL and input/output SHA-256 in `public/models/iss-exterior-source.json`.
- **Interior:** [NASA Astrobee media / NASA JSC IGOAL](https://github.com/nasa/astrobee_media), pinned revision `1cb0620121099cc848f5a3db480464188dc91ea3`. Seven COLLADA meshes in `public/models/iss-interior` retain original geometry and UVs, native meter units, and registered visual transforms from `model.urdf` (including its corrected Destiny scale). Textures are capped at 2048 px and encoded as WebP retaining alpha. Cupola diffuse-alpha cutouts and lightly transparent glass reveal the Earth backdrop. Lighting and glass opacity are display approximations. `sources.json` records every original URL and SHA-256. Original configuration is historical; storage/equipment today may differ.
- **Navigation:** NASA Astrobee `IssWorld/keepins/keepin.json`, pinned URL in `src/data/issKeepins.json`. Union of simulator free-flight volumes with a 12 cm camera-clearance approximation and bounded swept movement. Source frame: +X forward, +Y starboard, +Z nadir; render frame: +Y zenith, origin at corridor elevation 4.85 m. These volumes do not model astronaut body mechanics.
- **Cupola adaptation:** the original diffuse atlas includes two painted star-field pane islands and two closed-shutter face islands. The renderer hides these four islands for an open-window observation view, retaining the surrounding NASA frames and equipment. This is a rendering adaptation, not measured glass transmission, a shutter mechanism simulation or a real-time camera view.
- **ISS Earth and Sun view:** Earth uses the native 8192 × 4096 NASA Blue Marble cloud-free land/ocean/ice source on capable desktop High/Auto, 4096 × 2048 on Medium or limited hardware, and 2048 × 1024 on Low. The Blue Marble cloud layer was first omitted here because it obscured the land/ocean image; since 27 November it is drawn about 9 km above the surface with a contrast curve (see *ISS lighting and sky* above). High/Auto desktop overlays a feathered 4096 × 4096 crop of NASA Blue Marble Next Generation July 2004 over 10–30°E and 10°N–10°S. Its 500 m source tiles C1/C2 are cropped from 4800 × 4800 native pixels; this close detail does not extend to the rest of Earth. The simulated visit starts near 20°E so the detailed region is initially visible, then follows an illustrative 400 km, 51.6° circular orbit with sidereal Earth rotation. Its separate elapsed clock supports pause, speed, phase scrub, successive orbits, and nearest daylight passes by region. The geographic track, Sun direction and Earth shadow change together, but the chosen initial node, station attitude and Sun phase are illustrative and there is no dated orbital epoch; this is not a live position or ephemeris. The separate planetary view retains its cloud layer. `scripts/prepare-iss-earth.py` and `scripts/prepare-iss-earth-detail.py` reproduce these WebP assets; `public/textures/iss-earth-source.json` and `public/textures/iss-earth-africa-source.json` record source/output hashes. The Sun retains a 0.53° analytic disk with camera glare (see *ISS lighting and sky*) and a screen label, aligned to both station and Earth directional lighting.
- **Orbit model references:** [NASA Space Station Orbit Tutorial](https://eol.jsc.nasa.gov/Tools/orbitTutorial.htm) documents 51.6° inclination, a 90–93 minute period, westward ground-track shift, and daylight changes. The 400 km altitude is a nominal value within [NASA's 370–460 km operating range](https://www.nasa.gov/reference/international-space-station/). Earth's 6378.137 km equatorial radius and sidereal rotation are from the [NASA Earth Fact Sheet](https://nssdc.gsfc.nasa.gov/planetary/factsheet/earthfact.html); the gravitational parameter 398600.4355 km³/s² is rounded from [JPL DE440](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/planets/de440_and_de441.pdf). The model assumes a spherical Earth, constant altitude, no drag, precession, reboost, or dated orbital elements. Its coordinate frame and arbitrary elapsed-zero crossing are documented in `src/engine/station/StationOrbit.ts`.
- NASA assets follow [NASA images and media guidance](https://www.nasa.gov/nasa-brand-center/images-and-media/); no endorsement is implied. Earth backdrop reuses the already credited NASA Blue Marble imagery. No third-party runtime requests or paid services are introduced.

Base imagery verified and downloaded on **2026-11-02**; additional moon maps downloaded on **2026-11-09**. Orbital surface maps originate in the observations linked below, though some source mosaics include gap processing. Ground-level Earth and Mars detail textures are separately identified as generated illustrations below. Observed map pixels are never altered: there are no invented continents, copied storms, or painted craters over observed terrain. Regions a mission never imaged (for example the northern hemispheres of Titania and Triton, the southern hemispheres of Pluto and Charon) show an **illustrative continuation** in the shader: the map's own mean colour with procedural mottling and, only for heavily cratered moons, a generic crater field. The information panel labels these regions. These are historical mosaics for an educational visualization, not live observations, ephemerides, or calibrated scientific measurements.

The executable inventory is [`src/data/imagery.ts`](src/data/imagery.ts). It contains each exact download URL, source page, attribution, usage terms, source dimensions, local variants, color space, processing notes, and limitations. Static files live in `public/textures/`; runtime loading requires no third-party image server. Source downloads remain in ignored `.local/asset-source/`.

### ISS lighting and sky (27 November 2026)

- **The Sun:** a 0.53° disk in the white of a 5772 K blackbody, with limb darkening. Around it, the exterior view draws what a camera exposed for the sunlit station records (the disk is ~46,000 times brighter than a white surface it lights): a blown-out core about a degree across, a halo fading over tens of degrees, 18 diffraction rays (a 9-blade aperture), faint lens reflections and a veil over the frame. This is camera optics, not part of the Sun. It is drawn over the station, as glare forms in the lens, and dims with the fraction of the disk the station hides, from a 16 × 16 render towards the Sun each frame. Inside, it shows only through the windows.
- **Sunset and sunrise:** Earth hides the Sun below its limb, which is 19.8° below the station's horizontal at 400 km. The visible fraction of the disk sets both the glare and the sunlight. Within 2.5° of the limb, the light is reddened and dimmed as it grazes the atmosphere; this is an approximation of Rayleigh extinction.
- **Lighting the station:** in daylight the Sun casts real-time shadows across the station. An environment map provides black space above and Earth below, each ground point lit by the Sun, with Earth's albedo of about 0.3. That supplies earthshine and reflections on metal. There is no sky light from above, and the station is dark in Earth's shadow.
- **Earth:** Blue Marble clouds (a static composite, not live weather) sit about 9 km above the surface, with a contrast curve that drops the map's faint haze values. Black Marble city lights show on the night side only. The high-resolution Africa crop blends into the global map over a soft border.
- **Atmosphere** (`StationAtmosphere.ts`): single scattering by air and aerosol in an exponential atmosphere, using analytic column depths with no ray marching.
  - **Inputs:** Rayleigh optical depth from Hansen & Travis (1974) with an 8 km scale height. Aerosol optical depth is 0.12 at 550 nm, with Ångström exponent 1.3 and a 1.2 km scale height.
  - **Limb:** the glow comes from each line of sight's tangent altitude. It is white near the surface, deep blue higher up and reddened where the sunlight grazes. Over the disk, the same model dims and reddens sunlight on the ground and adds path radiance (aerial perspective).
  - **Approximations:** an empirical gain stands in for multiple scattering, and the sunlight on a path is evaluated at one effective height. There is no ozone absorption and the aerosol load is fixed. The result is a physically shaped illustration, not radiometry.
  - **Airglow:** the green line near 95 km on the night limb is real (oxygen, 557.7 nm). It is drawn only in darkness, and its brightness is raised so a station-exposed view shows what long-exposure photographs record.
- **Station interior:** physically based matte materials on the NASA/IGOAL textures. Lamps sit near each module's overhead, with inverse-square falloff, plus a dim fill and a soft generic room reflection map. Lamp positions and brightness are illustrative, not the ISS lighting layout.
- **Orbit playback** starts at 1× (real time: one orbit in about 92 minutes).

### Live ISS orbit and solar arrays (2 December 2026)

- **Orbit data:** the backend serves the ISS's public SGP4 mean elements (NORAD 25544, CCSDS OMM from [CelesTrak](https://celestrak.org/NORAD/documentation/gp-data-formats.php); U.S. Space Force GP data). It caches them for at least two hours, as CelesTrak asks.
- **Propagation:** the browser propagates them with [satellite.js](https://github.com/shashwatak/satellite-js) 7.2 (MIT), SGP4 in the TEME frame.
  - Earth's rotation uses Greenwich mean sidereal time. Latitude, longitude and altitude are geodetic (WGS 84). The Sun is Vallado's low-precision position for the date (±0.01°).
  - Polar motion, UT1−UTC and the small TEME/true-of-date offsets are ignored.
  - Checked against an independent tracker (wheretheiss.at): positions agreed to 0.12 km on 2 December 2026.
- **Attitude and arrays:** the station's attitude is simplified to face Earth. The arrays track the Sun ideally, through the model's solar alpha joints (S4, P4) and the beta gimbals of its eight wings.
- **Offline:** without the backend, the illustrative orbit described above is used and labelled.

### Live spacecraft in the Solar System view (11 December 2026)

- **Positions:** the ISS, the Hubble Space Telescope (NORAD 20580) and the Tiangong space station (NORAD 48274, tracked by its Tianhe core module) use live SGP4 elements from the same CelesTrak source. Their Earth-fixed positions are turned with the rendered globe's own rotation.
- **Hubble model:** [NASA 3D Resources, Hubble Space Telescope (A)](https://science.nasa.gov/3d-resources/hubble-space-telescope-a/), model by DigitalSpace Corporation. Local `public/models/hubble-nasa.glb`, 7,672 triangles, 877 KB, loaded only when Hubble is selected.
  - `scripts/prepare-hubble.mjs` decodes its Draco geometry (so no decoder ships) and drops duplicate PNG copies of its WebP textures. Geometry, materials and textures are otherwise unchanged.
  - The longest side is scaled to the published 13.3 m length. Its pointing is illustrative, not Hubble's current attitude, and no particular servicing-mission configuration is claimed.
  - Download URL and input/output SHA-256 are in `public/models/hubble-source.json`. NASA media guidelines apply; no endorsement is implied.
- **Tiangong marker:** a simple illustrative marker from published overall dimensions (three modules in a T). It is not a model of the station.
- **Catalogue sources:**
  - Hubble: NASA's [HST fact sheet](https://science.nasa.gov/wp-content/uploads/2023/04/hst_overview_fact_sheet.pdf); about 12,200 kg since the 2009 servicing mission.
  - Tiangong: the [Planetary Society](https://www.planetary.org/space-missions/chinese-space-station). Published masses differ, about 66–70 t for the modules and about 100 t with visiting spacecraft.
  - Tiangong's marker scale (about 40 m across the modules) is approximate.

### Deep-space spacecraft (11 December 2026)

- **Positions:** JWST, Voyager 1 and 2, New Horizons, Parker Solar Probe and Juno follow
  trajectories from [JPL Horizons](https://ssd.jpl.nasa.gov/api/horizons.api), bundled as
  `public/ephemeris/spacecraft-trajectories.bin`. Method, accuracy and provenance by phase are in
  [EPHEMERIS.md](EPHEMERIS.md#deep-space-spacecraft).
- **Models:** four NASA 3D Resources models, loaded only when the craft is selected. The download
  URL, retrieval date and input/output SHA-256 of each are in `public/models/<id>-source.json`.
  - [James Webb Space Telescope (A)](https://science.nasa.gov/3d-resources/james-webb-space-telescope-a/): `jwst-nasa.glb`, simplified from about 494,000 to 131,251 triangles.
  - [Voyager Probe (A)](https://science.nasa.gov/3d-resources/voyager-probe-a/): `voyager-nasa.glb`, shared by both Voyagers.
  - [Juno (A)](https://science.nasa.gov/3d-resources/juno-a/): `juno-nasa.glb`.
  - [Parker Solar Probe](https://science.nasa.gov/3d-resources/parker-solar-probe/): `parker-solar-probe-nasa.glb`.
- **Processing:** `scripts/prepare-spacecraft-models.mjs` decodes the Draco geometry, drops PNG
  copies of WebP textures and joins meshes that share a material. It also removes Parker's
  material-less authoring box, which would draw as a white cube. Geometry is stored with meshopt
  compression; three.js decodes it with its bundled decoder. Materials and textures are otherwise
  as published.
- **Scale:** each model is drawn at true size in metres.
  - JWST, Juno and Parker are authored in metres. JWST is 22.2 m across the sunshield and trim
    flap. Juno's arrays reach 18.5 m along one axis (NASA quotes about 20 m tip to tip). Parker is
    6.6 m from the heat shield to the magnetometer boom's tip.
  - Voyager is scaled so its high-gain antenna is 3.66 m across.
- **Not shown as observed:**
  - Pointing is illustrative. No model shows the craft's live attitude or a particular
    configuration.
  - New Horizons has no NASA model here and is drawn as a simple illustrative marker, sized from
    published dimensions.
- **Catalogue sources:** NASA mission pages for each craft (linked in the app's panel). Masses
  are the figures NASA publishes: launch masses, and 722 kg for each Voyager.

NASA media guidelines apply to the models, and no endorsement is implied.

## Installed inventory

Dimensions below are pixels. Variant sizes are widths; heights retain the source aspect ratio except the one-row ring profile. A repeated size means the source supplies no additional detail; nothing is upscaled.

| Layer | Observation / source | Downloaded dimensions | Low / medium / high | Interpretation |
|---|---|---:|---:|---|
| Earth day | [NASA Blue Marble](https://science.nasa.gov/earth/earth-observatory/the-blue-marble-true-color-global-imagery-at-1km-resolution/) | 8192 × 4096 | 1024 / 2048 / 4096; native 8192 from low orbit | Satellite composite of land, ocean, and ice; published ocean-color enhancement retained. Near Hubble, the ISS or Tiangong (desktop High/Auto, GPUs that take 8192-pixel textures) the native map from `scripts/prepare-iss-earth.py` replaces the 4096 variant; it is uploaded in strips over several frames so the page does not stall. |
| Earth clouds | [NASA Blue Marble cloud composite](https://science.nasa.gov/earth/earth-observatory/the-blue-marble-true-color-global-imagery-at-1km-resolution/) | 2048 × 1024 | 1024 / 2048 / 2048 | Historical cloud pattern, including infrared polar data. Grayscale is an approximate opacity mask. NASA no longer serves the 1 km cloud data (checked 11 December 2026), so from low orbit, where each ~20 km texel spans many pixels, the map is interpolated bicubically and given illustrative fractal texture: each texel shows crisp cloud over its observed fraction of cover (clear stays clear, overcast stays overcast); the structure below 20 km is invented. |
| Earth night | [NASA Black Marble 2016](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/) | 3600 × 1800 | 1024 / 2048 / 3600 | VIIRS nighttime-light composite; source includes a darkened land background. Display emission intensity is illustrative. |
| Moon color | [NASA LRO CGI Moon Kit, 2019 color product](https://svs.gsfc.nasa.gov/4720/) | 4096 × 2048 | 1024 / 2048 / 4096 | LROC color mosaic with NASA's polar albedo substitution and gap processing; explicitly a derived visualization product. |
| Moon normal | [NASA LOLA elevation, `ldem_4.tif`](https://svs.gsfc.nasa.gov/4720/) | 1440 × 720 | 1024 / 1440 / 1440 | Tangent normal derived from measured lunar elevation, without relief amplification. |
| Mercury | [USGS MESSENGER MDIS low-incidence mosaic](https://astrogeology.usgs.gov/search/map/mercury_messenger_mdis_basemap_loi_global_mosaic_166m) | 1024 × 512 | 1024 / 1024 / 1024 | USGS preview of 2012–2015 observations, published in 2016. Monochrome 750 nm reflectance; not natural color. |
| Mars | [JPL/USGS Viking mosaic](https://maps.jpl.nasa.gov/tmaps/mars.html) | 1440 × 720 | 1024 / 1440 / 1440 | Historical observed mosaic, with source processing retained. |
| Jupiter | [NASA Hubble 2015 global map A](https://svs.gsfc.nasa.gov/12021/) | 3600 × 1800 | 1024 / 2048 / 2048 | Observed cloud morphology and Great Red Spot; absent polar coverage is transparent. |
| Saturn atmosphere | [Hubble OPAL 2021 A](https://archive.stsci.edu/hlsp/opal/opal-saturn-cycle-28) | 1800 × 900 | 1024 / 1800 / 1800 | F395N/F502N/F631N preview composite. Ring-obscured and southern coverage is missing. |
| Uranus atmosphere | [Hubble OPAL 2014 A](https://archive.stsci.edu/hlsp/opal/opal-uranus-cycle-22) | 721 × 361 | 721 / 721 / 721 | F467M/F547M/F658N preview composite. Southern polar coverage is missing. |
| Neptune atmosphere | [Hubble OPAL 2015 A](https://archive.stsci.edu/hlsp/opal/opal-neptune-cycle-22) | 721 × 361 | 721 / 721 / 721 | F467M/F547M/F657N preview composite. Northern polar coverage is missing. |
| Saturn rings | [Cassini PIA08389, Expanse of Ice](https://science.nasa.gov/photojournal/expanse-of-ice/) | 11298 × 980 | 1024 / 2048 / 2048 | May 9, 2007 observed natural-color radial scan, reduced to a one-row RGBA profile. Alpha is derived, not measured optical depth. |

## Ground-level landing materials

The Moon landing pass uses the measured Apollo 17 regional DEM and LROC orthophoto described in the terrain documentation; the Jezero Crater site on Mars uses measured HiRISE and CTX terrain (below). The small stones added near the camera on the Moon and in reconstructed Earth and Mars descents are generated display geometry, with generated placement and scale; they are not mapped boulders or measured rock locations. Jezero has none: its rocks are the ones in the rover's photograph. Earth and Mars elevation away from those measured sites is analytic reconstruction, not site geography.

`public/textures/earth-ground-illustrative.webp` and `public/textures/mars-ground-illustrative.webp` were generated with OpenAI ImageGen on 2026-11-09 as repeatable eye-level material illustrations, then downsampled to 1024 × 1024 and encoded as WebP quality 85. The Earth prompt requested dry upland soil, sparse muted grass, and gravel viewed straight down in diffuse light. The Mars prompt requested rust-colored Jezero-inspired regolith with fine dust, small basaltic pebbles, and shallow ripple traces viewed straight down. Neither texture is a NASA observation, a calibrated color measurement, or a georeferenced site image. They appear only in the reconstructed landing terrain, not on the orbital planet maps. At larger camera distances the detail fades back to the broad terrain color.

## Additional moon maps

The following JPL/USGS maps use Voyager, Galileo, or Viking imaging. Each local image is a bounded 1024 or 1440 pixel WebP conversion of the linked 1440 x 720 JPL source. The JPL catalog describes several as "cleaned up" or color derived, so these are historical visualization products rather than original single photographs. Rotation and illumination remain approximations; most moons still use spherical geometry. See [JPL's map disclaimer](https://maps.jpl.nasa.gov/tmaps/).

**Small-body shape models (26 November 2026):** `scripts/prepare-shape-models.py` installs NASA 3D visualization models for Eros, Bennu, Itokawa, Vesta, Hyperion and Arrokoth ([NASA VTAD](https://science.nasa.gov/3d-resources/)) and for Phobos and Deimos (NASA/JPL-Caltech) as `public/models/<id>-nasa.glb`. Geometry is unchanged; embedded PNG textures are re-encoded as JPEG (2048 px cap), shrinking the eight files from 17 MB to 5.6 MB. `src/data/generated/shapeModels.json` records each source page, download URL, credit, vertex/triangle counts, and the principal semi-axes and extent measured from the mesh. At load the renderer centres each mesh on its volume centroid, rotates it to its principal axes (shortest = spin axis, longest = prime-meridian axis; a proper rotation, never mirrored) and scales it to the catalog's volume-equivalent radius, so source units do not matter. The models' long/short axis ratios agree with JPL SBDB/Horizons dimensions within 25% (tested). Their textures are brightness-normalized visualization atlases with baked illumination, so the renderer rescales them to each body's measured geometric albedo and colour (below). Prime meridians and spin phases are approximate; Hyperion's chaotic tumbling is not modeled. If a model fails to load, Phobos and Deimos fall back to their JPL maps and the others to a seeded illustrative shape.

**New global maps (26 November 2026):** `scripts/prepare-body-maps.py` installs Cassini 2014 global maps of Mimas, Tethys, Dione, Rhea, Iapetus and Enceladus ([PIA18437](https://photojournal.jpl.nasa.gov/catalog/PIA18437), [PIA18439](https://photojournal.jpl.nasa.gov/catalog/PIA18439), [PIA18434](https://photojournal.jpl.nasa.gov/catalog/PIA18434), [PIA18438](https://photojournal.jpl.nasa.gov/catalog/PIA18438), [PIA18436](https://photojournal.jpl.nasa.gov/catalog/PIA18436), [PIA18435](https://photojournal.jpl.nasa.gov/catalog/PIA18435); NASA/JPL-Caltech/SSI/LPI), the New Horizons colour map of Pluto ([PIA11707](https://photojournal.jpl.nasa.gov/catalog/PIA11707); NASA/JHUAPL/SwRI), and USGS Astrogeology previews of the New Horizons Charon mosaic, the Dawn/DLR Ceres mosaic and the Voyager 2 Triton colour mosaic. Every map is re-projected to 0 deg longitude at the image centre with east to the right; each source convention comes from its USGS/PDS label where available and was confirmed by circular cross-correlation against a labelled map of the same body (the Cassini PIA maps and PIA11707 are centred on 180 deg and are rolled half a turn). The Cassini maps are IR3/green/UV enhanced-colour products: their chroma is reduced to 12% so they read at roughly natural saturation; Iapetus instead receives a luminance-dependent reddish-brown tint for the dark Cassini Regio material. Unobserved pixels stay transparent (eroded and feathered) for the illustrative continuation. Each record stores the mean linear luminance of its observed pixels so the renderer scales the map to the body's measured albedo. Charon, Ceres and Triton use 1024-pixel previews; the others 2048 pixels.

**Uranus and Neptune colour (26 November 2026):** the Hubble OPAL 2014/2015 filter composites (F467M/F547M with F658N or F657N) are not natural colour. `prepare-body-maps.py` keeps their brightness structure and 30% of their relative colour variation, re-centred on the true colour measured from Irwin et al. 2024 ([MNRAS 527:11521](https://doi.org/10.1093/mnras/stad3761)) in their reprocessed Voyager 2 comparison image (University of Oxford; [The Planetary Society](https://www.planetary.org/space-images/the-true-colors-of-uranus-and-neptune)): linear R/G = 0.721 and B/G = 0.998 for Uranus, 0.605 and 1.195 for Neptune (pale greenish-cyan; Neptune only slightly bluer). Unobserved and registration-fringe latitudes use a zonal-mean continuation. Weather features are historical.

**Small bodies without maps or models (26 November 2026):** about 490 moons, asteroids, comets and dwarf planets use a seeded, illustrative shape (`src/engine/objects/IrregularShape.ts`: a Gaussian-random-sphere log-radius field after Muinonen 1998 plus power-law simple craters, stretched to measured triaxial proportions where published; large unexplored worlds get no craters) and a colour from `src/data/generated/bodyAppearance.json` (`scripts/prepare-body-appearance.py`): geometric albedo and triaxial radii from JPL Horizons satellite data and the JPL Small-Body Database, SMASSII/Tholen classes and B-V from SBDB, irregular-satellite colours from Graykowski & Jewitt 2018 (AJ 155:184), TNO colours from MBOSS-2 (Hainaut et al. 2012, A&A 546:A115), and cited literature values. Colour indices are converted to reflectance relative to the Sun (B-V 0.64, V-R 0.354; Holmberg et al. 2006). Display brightness uses 0.62*(p/0.6)^0.6, which keeps the order of albedos but compresses their range so very dark bodies stay legible. Missing measurements fall back to family-typical values that the information panel marks as illustrative.

| Bodies | Source page | Coverage note |
|---|---|---|
| Phobos, Deimos | [Mars moons](https://maps.jpl.nasa.gov/tmaps/mars.html) | Viking cartographic mosaics. |
| Io, Europa, Ganymede, Callisto | [Jupiter moons](https://maps.jpl.nasa.gov/tmaps/jupiter.html) | Io blends Voyager and Galileo color; the other selected maps are cleaned Voyager mosaics. Io no-data pixels are masked. |
| Enceladus | [Saturn moons](https://maps.jpl.nasa.gov/tmaps/saturn.html) | Cleaned Voyager mosaic; no current plume activity is depicted. |
| Titania | [Uranus moons](https://maps.jpl.nasa.gov/tmaps/uranus.html) | Voyager monochrome map; the unobserved northern hemisphere (sunlit since the 2007 equinox) is an illustrative continuation. |
| Triton | Superseded by the USGS Voyager 2 colour mosaic above | Mainly southern-hemisphere coverage; the rest is an illustrative continuation. |

Titan uses a plain haze colour (its surface is hidden in visible light). Ceres has the Dawn map; Vesta and Bennu use NASA shape models. The asteroid-belt point cloud is an overview-only spatial illustration, not a set of cataloged or measured asteroid positions. The thirteen added objects' approximate physical properties use [JPL satellite physical parameters](https://ssd.jpl.nasa.gov/sats/phys_par/), [JPL satellite mean elements](https://ssd.jpl.nasa.gov/sats/elem/), [JPL small-body elements](https://ssd.jpl.nasa.gov/sb/elem_tables.html), and [NASA Bennu facts](https://science.nasa.gov/solar-system/asteroids/101955-bennu/facts/). JPL explicitly warns that mean elements are not suitable for ephemeris computation; this explorer still uses chosen circular phases.

## Celestial sky background

The background in orbit and at landing uses the celestial-coordinate [NASA SVS Deep Star Maps 2020 Milky Way layer](https://svs.gsfc.nasa.gov/4851/), specifically `milkyway_2020_4k.exr`. It omits bright Hipparcos and Tycho stars but retains broad galactic light and dark dust lanes. The red emission is a restrained enhancement of the measured [NASA LAMBDA Finkbeiner full-sky H-alpha survey](https://lambda.gsfc.nasa.gov/product/foreground/fg_halpha_info.html), version 1.1, nested HEALPix Nside 512 in Rayleighs. `scripts/prepare-sky.py` reprojects that Galactic-coordinate survey into the SVS J2000 celestial projection, thresholds and scales it for display, and converts the linear background into one sRGB WebP map of 2048 x 1024 pixels (0.36 MB). A 4096 x 2048 tier (2.3 MB) was dropped on 28 December 2026: the glow is never sampled finer than 2048 texels around the sky, and the two drew the same sky to within 1/255 on average. H-alpha is much fainter to the eye than this enhanced visualization implies, and the result is not a photometric exposure model. Up to 24,000 small star points come from peaks in the aligned, celestial-coordinate [2012 NASA SVS map](https://svs.gsfc.nasa.gov/3895/). These are source-map pixel locations rather than an independent astrometric catalog. The sky is a two-dimensional image at effectively infinite distance, not volumetric gas or individual nebula geometry. Credit: NASA/Goddard Space Flight Center Scientific Visualization Studio / Ernie Wright; 2020 map also credits ESA/Gaia/DPAC. The H-alpha survey combines WHAM, VTSS, and SHASSA data by Douglas Finkbeiner. The star sources use J2000 celestial coordinates. Planetary and satellite spin axes and prime meridians follow the IAU WGCCRE 2015 rotation models where published (see `EPHEMERIS.md`), so local sky directions match the IAU model's accuracy for those bodies; bodies without a published model keep an illustrative pole and spin phase. The rendered glow samples a fixed coarse mip level (about 0.35 deg per texel) so unresolved stars in the survey image read as smooth Milky Way light instead of magnified grain; stars are drawn separately as crisp points. Stellar proper motion, parallax, atmospheric refraction, clouds, and individual nebula distances are omitted. Daylight and thick haze suppress the surface sky with analytic approximations.

## Processing and scientific limits

Run `python scripts/prepare-imagery.py` with Python, Pillow and NumPy to reproduce the local WebP assets and TypeScript inventory. Images are decoded, resampled with Lanczos, and encoded at WebP quality 90. Normal maps use lossless WebP. Source RGB values are otherwise retained. RGB color textures are tagged sRGB; cloud opacity and normal vectors are linear data.

Run `python scripts/prepare-sky.py` with Python, Pillow, NumPy, OpenCV with OpenEXR support, Astropy, and astropy-healpix to reproduce the sky WebP map and point file. Its 2020 source EXR is linear; the script applies the standard sRGB transfer before WebP encoding. Survey source downloads remain in ignored `.local/asset-source`.

- **Earth:** day, cloud and night layers are separate historical products from different dates. Their simultaneous display is a visualization approximation. Cloud brightness does not measure optical depth; clouds do not depict present weather. No invented ocean or land roughness map is supplied.
- **Moon:** NASA's color product uses LROC 643/566/415 nm channels, LOLA polar albedo and limited gap processing. NASA describes this product as optimized for appearance, not scientific analysis. The normal derives from floating-point LOLA heights in kilometers relative to a 1737.4 km sphere. Longitude derivatives wrap; north/east surface gradients include spherical pixel spacing. The tangent vector is `normalize(-eastSlope, -northSlope, 1)` and uses OpenGL +Y. `cos(latitude)` is bounded at 0.02 near the coordinate singularity. There is no added noise, artificial crater detail, or height amplification.
- **Mercury/Mars:** source mosaics contain baked illumination and are not pure physically calibrated albedo maps. Their displayed normal and roughness parameters remain constant approximations.
- **Gas giants:** these show the observation epoch's atmosphere. They are not a forecast or the current planet. Hubble filter composites are not guaranteed eye-equivalent natural color. Source no-data pixels with any channel ≤12 become transparent. For OPAL maps, no-data masks expand by 10 source pixels for Saturn and 12 for Uranus/Neptune to exclude registration fringes. This conservatively discards edge data; it never fills missing features. The renderer shows an explicitly neutral base in those areas. Jupiter's black polar margins are masked without expansion. Source coverage gaps must remain disclosed.
- **Saturn rings:** crop columns `[434,10308)` and average rows `[480,500)` of the original Cassini scan. Color values remain observed. The C-to-A profile is approximately registered to 74,658–136,780 km from Saturn's center using the observed boundaries and [NASA ring dimensions](https://nssdc.gsfc.nasa.gov/planetary/factsheet/satringfact.html); it is not a precision radial measurement. Alpha uses `0.2126 R + 0.7152 G + 0.0722 B`, divided by 255 when sampled. Brightness-to-opacity is a visual approximation, particularly because the source views the unilluminated side. No calibrated transmittance or phase function is claimed. Rotating this profile around Saturn assumes azimuthal symmetry. D, F, G and E rings, temporal changes and small azimuthal structures are omitted.

## Attribution and use terms

The application's own code is licensed under the GNU AGPL v3 with additional attribution terms (see [LICENSE](LICENSE) and [NOTICE](NOTICE)). That licence does **not** extend to the providers' images, models or catalogues, and no ownership of them is claimed; this audit records their terms.

- NASA Earth products: NASA Goddard Space Flight Center, Reto Stöckli, Robert Simmon, MODIS teams; night lights: NASA Earth Observatory / NASA Goddard / Suomi NPP VIIRS. See [NASA media usage guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/). Credit is included; no agency endorsement is implied.
- Moon products: NASA Scientific Visualization Studio / Ernie Wright / LROC / LOLA. Source page links NASA reproduction guidelines; retain NASA attribution and the distinction between measured elevations and the derived visualization map. The Apollo 17 landing-site panorama is NASA JSC photo JSC2007e045384 (public domain), credited on screen.
- Mercury: NASA / Johns Hopkins Applied Physics Laboratory / Arizona State University / Carnegie Science / Applied Coherent Technology / USGS. The USGS catalog specifies no access constraints and requests author citation. The downloaded preview is hosted by USGS.
- Earth landing sites. Copernicus DEM: "produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved". The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30. Its free and open licence (GLO-30) permits reproduction, distribution, communication to the public, adaptation and modification; it implies no endorsement. Sentinel-2: "Contains modified Copernicus Sentinel data 2023", under the Copernicus Sentinel data legal notice (free, full and open access, including modification). USGS 3DEP and USDA NAIP are U.S. Government works in the public domain, credited to the USGS 3D Elevation Program and the USDA Farm Production and Conservation Business Center. ETOPO1: NOAA National Centers for Environmental Information; free to use and redistribute, not for legal use; cite Amante and Eakins (2009), NOAA Technical Memorandum NESDIS NGDC-24.
- Mars: Courtesy NASA/JPL-Caltech / USGS / Viking. [JPL image policy](https://www.jpl.nasa.gov/jpl-image-use-policy/) permits reuse with attribution subject to its exceptions and prohibits implied endorsement.
- Jupiter: NASA's Goddard Space Flight Center / Space Telescope Science Institute; scientists Amy Simon, Michael Wong and Glenn Orton. [STScI content policy](https://www.stsci.edu/copyright) describes NASA-funded STScI material as freely usable unless otherwise noted and requests attribution.
- OPAL maps: NASA / ESA / STScI / OPAL program, PI Amy Simon. [MAST data use policy](https://archive.stsci.edu/publishing/data-use) and [OPAL archive](https://archive.stsci.edu/hlsp/opal), DOI [10.17909/T9G593](https://doi.org/10.17909/T9G593). Data acquired with NASA/ESA Hubble, archived by STScI, operated by AURA under NASA contract NAS 5-26555. Scientific publications should also cite the papers listed by OPAL, including Simon et al. 2015 and Wong et al. 2020. No restrictive copyright notice was present for these products; they are outside MAST's identified DSS/Guide Star Catalog exceptions.
- Ring source: **NASA/JPL/Space Science Institute**, exactly as credited in PIA08389. This local educational/personal visualization retains the full credit. JPL's policy notes additional restrictions can apply to third-party material; this audit does not assert an unrestricted commercial license for Space Science Institute contributions.

## Missing and rejected imagery

### Illustrative close-up surface materials (16 November 2026)

**23 November 2026 HD tier:** four original 2048 × 2048 JPEGs from the same two CC0 Poly Haven assets are now available as `*-{color,height}-2048.jpg`. Desktop High quality loads this tier; low/medium/auto/mobile retain the existing 1K files. The new tier totals **8,519,918 bytes**. These are native source downloads, not AI upscales. Diffuse uses sRGB; displacement is linear data used only for bounded bump shading. Neither modifies measured Moon elevations or camera collision. `scripts/prepare-surface-detail.ps1` reproduces downloads and checks source byte counts/MD5; `public/textures/surface-detail-sources.json` records exact URLs, SHA-256 and attribution links. Both color and height switch atomically, old/stale textures are disposed, and an unsuccessful upgrade preserves the last complete pair.

The local `dry_ground_rocks-{color,height}.jpg` and `rock_boulder_dry-{color,height}.jpg` files are unmodified 1024 px JPEG diffuse/displacement downloads from Poly Haven: [Dry Ground Rocks, Rob Tuytel](https://polyhaven.com/a/dry_ground_rocks) and [Rock Boulder Dry](https://polyhaven.com/a/rock_boulder_dry). Poly Haven distributes these assets under [CC0](https://polyhaven.com/license). Together the four files total 2,200,449 bytes. They are fetched locally only when entering a surface session.

These terrestrial photographs supply representative soil/stone detail, not geographic observations of a landing site. Non-Earth albedo uses grayscale/tint adaptation in the shader. Moon close-up detail modulates its existing measured regional macro imagery; no DEM elevations or collision samples are modified. Ground textures use a nominal four-meter repeat with a sixteen-meter modulation octave and fade at distance. The displacement image affects lighting normals only. Stones have generated placements/shapes, smoothed normals, and representative photographed material. All added detail is illustrative.

Fine material coordinates are wrapped on the CPU at 4096 meters before GPU interpolation; all repeat periods divide that interval, preventing camera-rebase seams while avoiding planet-radius precision loss. Textures use mipmaps, bounded anisotropy, and explicit disposal. The older `*-ground-illustrative.webp` placeholders are no longer used by the renderer.

- **Sun:** no verified full-sphere photosphere texture is installed. The emissive globe is a plain visual approximation.
- **Venus:** no verified global visible-light cloud mosaic is installed. A plain cloud-colored globe is explicitly approximate. Magellan radar must never be described as visible cloud imagery.
- **Earth:** no verified normal or measured roughness texture is installed.
- **Moon:** no measured roughness map is installed; elevation-derived normals are limited to their 1440 × 720 source.
- **Mercury/Mars:** no normal or measured roughness map is installed. Mercury is explicitly monochrome and limited to 1024 × 512; Mars has only 1440 × 720 source detail. An 11520 × 5760 Mercury browse from NASA's legacy PDS `/test/` host was rejected after pixel inspection found it over 99% blank.
- **Jupiter/Uranus/Neptune:** incomplete atmospheric coverage remains disclosed and uses plain fill regions. Neptune additionally blends from 18° to 28.8° N into a blue-green reconstruction, excluding the preview's residual colored registration fringe and missing northern coverage. This display fill is not measured cloud color.
- **Saturn (24 November 2026):** the orbital renderer reduces valid OPAL pixels to a twelve-sample longitudinal average, retaining muted latitude contrast in a warm reconstructed palette. Longitude-local storms and original filter-composite colors are not reproduced. Sparse southern coverage and ring-obscured regions use low-contrast analytic bands; this is illustrative cloud fill, not measured weather. The body uses the [NASA PDS 1-bar equatorial/polar radii](https://pdsatmospheres.nmsu.edu/data_and_services/atmospheres_data/Cassini/sci-saturn.html), 60,268/54,364 km. Ring boundaries follow the [NSSDCA ring fact sheet](https://nssdc.gsfc.nasa.gov/planetary/factsheet/satringfact.html); representative normal optical depths are C 0.18, B 1.6, Cassini Division 0.045, A 0.65. These are modeling choices within published ranges, not an occultation profile. The unlit-side Cassini scan supplies subtle RGB modulation, with its stored luminance alpha ignored. Filtered procedural ringlets add illustrative radial variation. Viewing-angle transmission, bounded back-side scattering and analytic oblate-planet/ring-plane shadows are approximations. Calibrated photometry, fine named gaps and D/F/G/E rings remain absent. No source bitmap was altered or upscaled in this pass.

The legacy JPL simulator [Saturn](https://maps.jpl.nasa.gov/tmaps/saturn.html) and [Neptune](https://maps.jpl.nasa.gov/tmaps/neptune.html) maps describe fictional artwork, and the legacy [Venus visible texture](https://maps.jpl.nasa.gov/tmaps/venus.html) repeats/clones a limited observation. They were rejected. NASA hosting alone is not evidence that a texture is observational. The [JPL texture collection](https://maps.jpl.nasa.gov/tmaps/) itself warns that some images contain gaps, aesthetic alterations or representative atmosphere artwork.

## Landing environments (26 November 2026)

Every solid moon, asteroid, comet and dwarf planet now offers a **demonstration** descent; none is a measured landing site except the Moon's Apollo 17 region (and, since 28 December 2026, Mars's Jezero Crater).

- **Airless worlds** (`src/data/planetaryEnvironments.ts`, synthesized per body): black sky, unfiltered sunlight, stars at night, and the parent planet and sibling moons drawn by the main scene at their ephemeris positions and true sizes (a "Look at <planet>" control turns toward the planet; from the far hemisphere of a tidally locked moon it never rises). Ground colour comes from the body's measured albedo and colour (or its installed map's mean colour). Terrain is `src/services/terrain/crateredRelief.ts`: seeded simple craters (depth/diameter ≈ 0.2, raised rims) at several size octaves over gentle undulation, with relief and landform scale growing with body size and a per-body crater density from imaged geology (saturated Callisto, Rhea, Mimas; resurfaced Europa, Triton; none on volcanic Io). It sits on a spherical datum, so small bodies' real irregular shapes are not represented at ground level.
- **Titan:** an orange-haze environment informed by Huygens (no solar disk, dim diffuse light, dark pebble plains); lakes, dunes and weather are not modeled.
- **Giant planets** (`src/engine/effects/GiantPlanetAtmosphere.ts`): cloud-level flight about 15 km (Jupiter, Saturn) or 20 km (Uranus, Neptune) above the visible deck. One full-sky shader ray-traces the deck sphere: band colours are the zonal mean of the installed global map at that latitude; finer cloud structure is procedural (tileable noise, zonally stretched); haze uses each planet's atmospheric scale height (NSSDCA: Jupiter 27 km, Saturn 59.5 km, Uranus 27.7 km, Neptune 19.7 km) with a Chapman-limited airmass, so nadir views stay clear and the horizon hazes out. The sky is a translucent single-scattering approximation (bluish H₂ Rayleigh light over Jupiter and Saturn, cyan where methane absorbs red over Uranus and Neptune); it dims, but does not hide, the Sun, moons and Saturn's rings behind it. Night sides show stars, faint moon/ring light and stochastic lightning glows (observed on Jupiter and Saturn; inferred from radio bursts on Uranus and Neptune). Colours and optical depths are illustrative choices informed by these regimes, not radiative-transfer results.

### Surface classes at landing sites (26 November 2026)

Synthesized landing sites no longer share one look. `src/data/surfaceProfiles.ts` assigns each body a surface class from its imaged geology, and the class drives three things: relief features (`src/services/terrain/surfaceRelief.ts`), ground material (`SurfaceDetailMaterial.ts`) and the rock population (`SurfaceScatter.ts`).

| Class | Bodies | Reference observation | Landing view |
|---|---|---|---|
| Rubble pile | asteroids under 1.5 km (Bennu, Ryugu, Itokawa, Didymos, Apophis) | OSIRIS-REx, Hayabusa2, Hayabusa | dense boulders up to ~9 m, partly buried; smooth fine-gravel "seas" |
| Rocky regolith | larger asteroids, Phobos, Deimos, Ceres, Vesta, captured irregular moons, red TNOs | NEAR at Eros, Dawn | dusty cratered plains, brighter fresh slopes, scattered blocks |
| Comet | periodic comets | Rosetta at 67P | terraces and cliffs, active pits, dust ponds, rare bright ice glints |
| Icy cratered | Saturn's, Uranus's and Pluto's mid-size moons | Cassini, Voyager 2, New Horizons | bright ice saturated with craters, angular ice blocks, glossier surface |
| Ridged ice | Europa, Enceladus | Galileo, Cassini | double ridges with sparse reddish-brown lineae, chaos blocks |
| Grooved ice | Ganymede | Galileo | swaths of ~3 km grooves beside dark, older terrain |
| Dark lag | Callisto, Phoebe | Galileo, Cassini | dark lag deposit, frost-capped knobs, saturated craters |
| Volcanic | Io | Galileo, Voyager | yellow sulphur plains, white SO2 frost, black lava in paterae; no impact craters |
| Pebble plain | Titan | Huygens | flat dark plain with rounded 3–16 cm ice pebbles, damp channels |
| Volatile ice | Pluto, Eris, Makemake | New Horizons at Pluto | convection cells, sublimation pits, tholin-stained troughs |
| Cantaloupe | Triton | Voyager 2 | dimpled terrain, dark plume streaks |

Landform sizes are compressed so each class's signature features fall inside the few-kilometre landing view. Landform heights scale with the body's landform size; Europa's ridges, for example, are 100–300 m high.

Where the body has an installed global map, the ground colour at the landing site is sampled from that map: the site's colour relative to the map mean, at the measured-albedo level (`src/engine/terrain/siteColor.ts`). Landing on Pluto's bright plains or in its dark red region therefore differs. The map's kilometre-scale pixels set only the site colour. All landforms, patterns and rocks are seeded and procedural; they illustrate each class's observed geology and are not a map of the actual site.

## Descent physics (29 December 2026)

No data files. Every descent is computed when it starts (`src/engine/navigation/descent/`), from published values.

**Atmospheres.** Pressure is integrated hydrostatically from each measured temperature profile (dp/dh = −ρg, ρ = pM/RT):
- Earth: U.S. Standard Atmosphere 1976, to 86 km.
- Mars: NASA Glenn Research Center Mars atmosphere model (from Mars Global Surveyor, 1996), 699 Pa at the datum.
- Venus: Venus International Reference Atmosphere (Seiff et al. 1985), equatorial.
- Titan: Huygens HASI descent profile (Fulchignoni et al. 2005, Nature 438, 785).
- Jupiter: Galileo probe atmospheric structure (Seiff et al. 1998, JGR 103, 22857).
- Saturn, Uranus, Neptune: Voyager and Cassini radio occultations (Lindal et al. 1985, 1987; Lindal 1992; Schinder et al. 2011).
- These are rounded global means. The giant planets' datum is the 1-bar level.
- Giant exoplanets use an isothermal hydrogen–helium column (μ = 2.3 g/mol) at the equilibrium temperature.

**Vehicles and sequences.** Ballistic coefficients, lift-to-drag ratios, stage triggers and guidance targets are rounded from:
- Apollo: Bennett 1970, *Apollo lunar descent and ascent trajectories*, NASA TM X-58040. This gives the descent orbit, High Gate and Low Gate.
- Mars: Way et al. 2013 (MSL entry, descent and landing performance) and Nelessen et al. 2019 (Mars 2020 EDL system overview).
- Venus: Venera 9–14, as summarised in *Venus* (Hunten et al., eds., 1983).
- Titan: Lebreton et al. 2005, Nature 438, 758 (Huygens descent).
- Earth: Hall and Shayler 2003, *Soyuz: A Universal Spacecraft*.
- Giant planets: Young et al. 1996, Science 272, 837 (Galileo probe).

**Guidance.** Powered stages fly explicit "E-guidance" (Cherry 1964, AIAA 64-638), the law behind Apollo's descent guidance.

**Constants.**
- Each world's GM comes from its catalogue mass and the CODATA 2018 gravitational constant. The Moon uses its GRAIL GM.
- Spin comes from the catalogue's sidereal rotation period.
- Entry speed is √(v∞² + 2GM/r), less the atmosphere's rotation. The approach speeds from interplanetary space (v∞) are mission-typical values.

**Checks.** `descent.test.ts` holds each simulation to its mission's published figures:
- Mars: about 400 s from entry interface to touchdown, parachute at 7–15 km, peak 8–15 g.
- Venus: surface density 60–70 kg/m³, 45–80 min from entry to the ground, landing at 6–9 m/s.
- Titan: surface density 5–5.7 kg/m³, 2–2.8 h under parachutes, landing at 4–6 m/s.
- Jupiter: entry at 46–49 km/s.
- Moon: start at 1.65–1.72 km/s, 380–560 km from the site.
- Earth: the standard atmosphere's pressures at 11 and 20 km.

**Limits.**
- The vehicle is a point mass in a windless atmosphere, flying a constant vertical lift-to-drag ratio.
- Parachutes inflate over a fixed time.
- Results are mission-like, not reconstructions of any flight. They are not ephemerides.

## The total solar eclipse of 2 August 2027 (29 December 2026)

No downloaded files. The published numbers are transcribed into source files, and everything else is computed in the browser.

**Besselian elements.** F. Espenak, NASA Goddard Space Flight Center, [Besselian Elements for the Total Solar Eclipse of 2027 Aug 02](https://eclipse.gsfc.nasa.gov/SEbeselm/SEbeselm2001/SE2027Aug02Tbeselm.html), page dated 2014 Feb 26.
- They were computed from the VSOP87 and ELP2000-85 ephemerides.
- They are transcribed into `src/data/eclipses/eclipse2027.ts`: x, y, d, l1, l2 and μ as polynomials in hours from t0 = 10:00 TDT, and tan f1 and tan f2.
- They are valid from 07:00 to 13:00 TDT, with a published ΔT of 71.7 s.
- The published summary values are transcribed with them: Saros 136 (member 38 of 71), gamma 0.1421, magnitude 1.079.
  - Greatest eclipse: 10:06:37.7 UTC at 25°30.3′ N, 33°11.0′ E, 6 min 22.6 s, path 257.7 km wide.
  - Greatest duration: 6 min 23.2 s at 26°49′ N, 31°08′ E.

**Path table.** [NASA's path of totality for the eclipse](https://eclipse.gsfc.nasa.gov/SEpath/SEpath2001/SE2027Aug02Tpath.html), from the same source. Its rows are transcribed only into `src/engine/eclipse/besselian.test.ts`, to check the computed path:
- the central line within 1 km;
- the limits within 2 km;
- central durations within 1 s;
- Sun altitudes within 1°;
- the times of central maximum within 2 s.

**Credit and use.** NASA's eclipse pages ask that reproduced predictions carry the acknowledgement "Eclipse Predictions by Fred Espenak, NASA's GSFC". The eclipse panel shows it, with a link to the elements page.

**Method.**
- **Local circumstances** follow the Besselian method of the *Explanatory Supplement to the Astronomical Ephemeris* (1961, chapter 9) and Meeus, *Elements of Solar Eclipses 1951–2200* (1989), as used for NASA's tables. They use the tables' reference ellipsoid (flattening 1/298.257). Contact times are found by iteration.
- **Covered share of the Sun** comes from the overlap of two discs.
- **The globe's shader** evaluates the same cones for each pixel of Earth.
- **ΔT.** The app uses its own TT − UTC (69.184 s, UT1 − UTC neglected) instead of NASA's 71.7 s. This moves the shadow about 1 km west and its UTC times about 2.5 s later than NASA's tables.
- **Not modelled:**
  - the lunar limb profile (±1–3 km on the limits, ±1–3 s on durations);
  - refraction.

**Places.** The 16 places in the panel use approximate city-centre coordinates. Which of them see totality is computed from the elements, not copied, and the tests check it.

**The observer's sky.**
- **Sun and Moon** are placed from the same elements.
- **Planets** come from the app's analytic ephemeris (JPL approximate Keplerian elements), with magnitudes from the formulas in Meeus, *Astronomical Algorithms* (chapter 41).
- **Precession to the date** uses the IAU 1976 rates (Meeus, chapter 21), tested against Meeus's example 21.b.
- **Bright stars** (`src/data/eclipses/brightStars.ts`): ICRS J2000 positions and V magnitudes of the 20 brightest stars the view can show, from SIMBAD (CDS) through its Harvard-Smithsonian Center for Astrophysics mirror, queried 29 December 2026. Proper motion is neglected (under 0.02° by 2027).
- **Stars that can never appear.** On eclipse day, Acrux and the Centaurs are 91° to 104° from the Sun, beyond the view's 63° corner, so they are not listed.

**Illustrative, not measured:**
- the sky's colour and brightness as the Sun is covered;
- the magnitude limit for seeing stars;
- the shape of the corona and its streamers;
- the diamond ring;
- the glow around the horizon in totality.

## The sky from the ground (29 December 2026)

One new data file; everything else reuses the app's catalogues and maps or is computed in the browser (`src/engine/sky/`).

**Constellation figures** (`src/data/sky/constellationFigures.ts`, 23 kB).
- Source: [d3-celestial](https://github.com/ofrohn/d3-celestial) by Olaf Frohn, files `data/constellations.lines.json` and `data/constellations.json`, downloaded 29 December 2026.
- `scripts/prepare-constellations.py` (standard library only) keeps the 88 constellations' line figures, Latin and English names, rank and name position. It pairs the two parts of Serpens and rounds J2000 right ascension and declination to 0.01°.
- The IAU defines constellation boundaries, not figures. The lines are one familiar convention, not an official shape.
- Licence: BSD 3-Clause. Its notice, reproduced as the licence requires:

> Copyright (c) 2015, Olaf Frohn
> All rights reserved.
>
> Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:
>
> 1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.
>
> 2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.
>
> 3. Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.
>
> THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

**Reused, unchanged:**
- **Stars:** the HYG v4.1 catalogue already bundled for the star map (`stars/hyg-v41.bin` through `CelestialService`; CC BY-SA 4.0, see Stars below), down to magnitude 9, or 8 at Low quality. Positions are J2000; proper motion is not applied.
- **The Milky Way:** the NASA SVS map described under Celestial sky background. The sky view holds back its red hydrogen-alpha enhancement (red is capped near the starlight's own balance) and removes most of the remaining colour, because the eye sees the Milky Way almost colourless. Its brightness is scaled by the computed sky brightness.
- **The Moon's face:** the LRO colour map used for the Moon elsewhere, turned by the IAU WGCCRE rotation model.
- **Positions:** the app's analytic ephemeris for the planets and Meeus's ELP-2000/82 truncation for the Moon (EPHEMERIS.md).

**Places** (`src/data/sky/skyPlaces.ts`): 23 cities, seven observatories and the two poles, with approximate coordinates, an IANA time zone and a typical light-pollution class. The class is a convenient default, not a measurement of the place's sky.

**Methods and their sources:**
- Precession: IAU 1976 (Meeus, *Astronomical Algorithms*, chapter 21).
- Refraction: Sæmundsson (1986), as given by Meeus (chapter 16).
- Airmass: Kasten and Young (1989). Extinction is 0.25 magnitudes per airmass in V, with red, green and blue at 0.6, 1 and 1.5 times that for the colour of a low Sun or Moon (compressed for the screen).
- Planet magnitudes, including Saturn's rings: Meeus, chapter 41.
- The Moon's brightness and moonlight on the sky: Krisciunas and Schaefer, "A model of the brightness of moonlight", *PASP* 103, 1033 (1991). The scattering function and the extinction terms were checked against the implementation in [specsim](https://specsim.readthedocs.io/en/latest/api/specsim.atmosphere.krisciunas_schaefer.html), and a test reproduces its worked example (19.855 magnitudes per square arcsecond).
- Brightness overhead by light-pollution class: 21.9, 21.3, 19.6 and 18.0 magnitudes per square arcsecond, typical sky-quality-meter readings for Bortle classes 1–2, 3–4, 5–6 and 7–9 (approximate).
- The faintest visible star from the brightness overhead: the relation in [Unihedron's limiting-magnitude calculator](https://unihedron.com/projects/darksky/NELM2BCalc.html), after Schaefer.

**Illustrative, not measured:**
- the twilight brightness curve and how twilight spreads across the sky;
- the glow towards the horizon and its colour by light-pollution class;
- the Milky Way's visibility as the sky brightens;
- the dark ground and its haze line;
- star sizes and glows, and the Moon's tone curve and halo.

## Ambient music and guide-page stars (29 December 2026)

**Track.** "Cosmic Navigation" by Synth-thetic, from [OpenGameArt](https://opengameart.org/content/cosmic-navigation), released under **CC0 1.0** (public domain dedication). No attribution is required, but the explorer credits it in its title text and in Settings. The source is the author's seamless-loop file `cosmic_navigation_loop.flac` (24-bit, 48 kHz, stereo, 153.6 s; SHA-256 `99c2856544539ca3965872d8f8579e96540c287353d27b7b0f51a529d59b9034`). The author's full version, `cosmic_navigation.flac`, is not used.

**Processing.** `scripts/prepare-music.mjs` produces `public/audio/cosmic-navigation.m4a` (2,490,790 bytes; SHA-256 `83c3dbea9a6aa56f257008a54172c1c65305e55efa9cff85347f2539736fd446`):
- It checks the source hash, decodes the FLAC in Chrome and raises the level so the peak is −1.5 dBFS (×1.46). Nothing else in the music is changed.
- It encodes AAC-LC at 128 kbit/s with Chrome's WebCodecs encoder and writes the M4A container itself.
- AAC adds a short silence before the audio and padding after it, so the file holds the last 2,048 samples of the loop, the loop, then its first 8,192 samples. That stream repeats exactly every loop length.
- `src/audio/MusicTrack.ts` loops the window from sample 6,080, sample-exact, so there is no gap or click.
- The script then decodes its own output and checks it: 37.8 dB signal-to-noise against the source, and −35.8 dB at the loop seam.

**Level.** Default volume plays at a gain of 0.15. That is an average of about −35 dBFS RMS, from the source's −22.2 dBFS RMS after normalisation. The Settings slider maps to gain as 0.6·v², a loudness-like curve from silent to 0.6. It fades in over 8 s and out over 1.6 s.

**Guide-page stars.** The guide pages' star sky (`src/guide/`) uses the existing HYG v4.1 catalogue file `public/stars/hyg-v41.bin` (CC BY-SA 4.0, credited in the stars section below) and adds no assets.

## Saturn's rings up close (29 December 2026)

No assets: the ring visit (`src/engine/rings/`) is generated in the browser from published measurements. **Individual particles are illustrative.** No spacecraft has resolved single ring particles. Their sizes, numbers, layer thickness and clumping follow the measurements below, but each particle's shape, spin and position are generated (seeded, repeatable).

**Measured or derived inputs.**
- **Region radii and normal optical depths:** the same values as the main view's ring model (`SATURN_RING_ZONES`). C ring 0.18, B ring 1.6, Cassini Division 0.045, A ring 0.65.
- **Particle size distributions:** power laws n(r) ∝ r^−q with minimum and maximum radii, from French, R. G. & Nicholson, P. D. (2000), "Saturn's rings II. Particle sizes inferred from stellar occultation data", *Icarus* 145, 502–523.
  - C ring: q = 3.1, 1 cm – 10 m.
  - B ring and inner A ring: q = 2.75, 30 cm – 20 m.
  - Cassini Division: q = 2.75, 1 mm – 20 m.
  - Each region's distribution is scaled so that its particles' total cross-section per unit area equals its optical depth (tested in `ringScience.test.ts`).
- **Self-gravity wakes (A ring):**
  - Spacing: the Toomre critical wavelength λ = 4π²GΣ/Ω² for Σ = 400 kg/m², about 58 m at 128,000 km. See Salo, H. (1992), "Gravitational wakes in Saturn's rings", *Nature* 359, 619–621, and Cuzzi, J. N. et al. (2009), "Ring particle composition and size distribution", in *Saturn from Cassini-Huygens* (Springer), ch. 15.
  - Pitch: about 20° from the orbital direction, after Hedman, M. M. et al. (2007), "Self-gravity wake structures in Saturn's A ring revealed by Cassini VIMS", *Astronomical Journal* 133, 2624–2629.
  - Contrast: nearly clear gaps (τ ≈ 0.1) between dense wakes, after Colwell, J. E., Esposito, L. W. & Sremčević, M. (2006), "Self-gravity wakes in Saturn's A ring measured by stellar occultations from Cassini", *Geophysical Research Letters* 33, L07201.
  - The pattern itself (wavy crests, clumps 3.2–4.1 λ long) is illustrative, not an N-body simulation.
- **Layer thickness:** particle heights are Gaussian with σ = 3 m (narrower for particles larger than 3 m), consistent with the ~10 m local thickness inferred for the main rings (Cuzzi et al. 2009).
- **Orbital motion:** Keplerian, GM(Saturn) = 3.7931207 × 10¹⁶ m³/s² (JPL). The visit co-orbits with the particles: about 17.2 km/s and 13.0 h at the A-ring visit point. Tests check this against Pan's and Daphnis's measured periods.
- **Particle reflectance:** A and B rings about 0.55 (bright, slightly red water ice); C ring and Cassini Division about 0.25 (darker, more contaminated). Ice-rich, regolith-covered surfaces: half Lambert, half Lommel–Seeliger, with a narrow opposition surge. These are representative values, not fitted photometry.
- **Light:**
  - The Sun's direction and distance come from the explorer's planetary position model. Saturn's shadow is cast by its oblate globe.
  - Saturnshine is a Lambert sphere with geometric albedo 0.499 (NASA Saturn fact sheet).
  - Sunlight reaching each point falls off with the optical depth above it, at the solar elevation. Each particle draws its own sharp shadow line from that transmission.
  - Light scattered among the particles is approximated as half of the intercepted sunlight times the particle albedo. That is an estimate, not a radiative-transfer solution.

**Rendering approximations.**
- Particles are seeded lumpy, triaxial bodies.
- Each size band (factor 2 in radius) is streamed in a 9 × 9 window of cells, reaching as far as its particles stay a few pixels across.
- Smaller particles are an unresolved sheet with the matching optical depth.
- Beyond 20 km, the main view's ring model takes over.
- The particle budget per quality preset caps how small the drawn particles can be; the panel reports the smallest drawn.

## Jezero Crater, Mars: a measured landing site (28 December 2026)

Landing at Jezero puts the explorer where Perseverance touched down (Octavia E. Butler landing site, 18.4447° N, 77.4508° E, planetocentric, east-positive), on measured terrain, inside the rover's own photograph. Everything here is observed data; nothing at Jezero is procedural except the shading model. `scripts/prepare-mars-jezero.py` reproduces the package from the sources below (helpers in `scripts/remote_tiff.py`, `scripts/mars_site_grids.py` and `scripts/mars_panorama.py`; it reads only the windows it needs from the cloud-optimised GeoTIFFs and caches them in ignored `.local/asset-source`). Output: `public/terrain/mars/` (17 MB: 97 height tiles, three images, six photograph slices, `manifest.json`, and `audit.json` with byte counts and SHA-256 hashes) and `src/services/terrain/marsJezeroManifest.ts`.

| Layer | Source | Spacing used | Extent | Credit |
|---|---|---:|---|---|
| Global height | [MOLA MEGDR](https://pds-geosciences.wustl.edu/missions/mgs/megdr.html) `megt90n000cb.img`, 4 px/degree | ≈15 km | whole planet | NASA/GSFC MOLA Science Team |
| Regional height | [Mars 2020 CTX DEM mosaic](https://astrogeology.usgs.gov/search/map/mars_2020_science_investigation_ctx_dem_mosaic), 20 m | 120 m (6 × 6 means) | ≈61 km, the whole crater | NASA/JPL-Caltech/MSSS; USGS; Mars 2020 science team (Stack et al. 2020) |
| Context height | [Mars 2020 TRN HiRISE DTM](https://astrogeology.usgs.gov/search/map/mars_2020_terrain_relative_navigation_hirise_dtm_mosaic), 1 m | 4 m (4 × 4 means) | 4.1 km | NASA/JPL-Caltech/University of Arizona; USGS (Fergason et al. 2020) |
| Local height | same HiRISE DTM | 1 m (native) | 512 m | as above |
| Regional image | Mars 2020 CTX orthomosaic, 5 m | 30 m | ≈61 km | NASA/JPL-Caltech/MSSS; USGS |
| Context and local images | Mars 2020 TRN HiRISE orthomosaic, 25 cm | 2 m and 25 cm | 4.1 km and 512 m | NASA/JPL-Caltech/University of Arizona; USGS |
| Ground-level photograph | [Mastcam-Z 360° panorama](https://mastcamz.asu.edu/mastcam-zs-360-panorama-collection/) at the Butler site, sols 3 and 11 (21 February and 2 March 2021), natural colour | 8192 or 4096 px around (from 30000) | 360°, +10.2° to −70° | NASA/JPL-Caltech/ASU/MSSS; Mastcam-Z team, LPSC 56 (2025) abstract 1719 |

**Frames and heights.** All products use the IAU Mars 2000 sphere (R = 3,396,190 m). The HiRISE products are equirectangular with a 0° standard parallel; the CTX products use an 18.4663° standard parallel, which the reader applies. Heights are metres relative to the MOLA areoid (GMM3), so MOLA, CTX and HiRISE share one datum: HiRISE sits 1.4 m below CTX (median, spread 2.9 m) where they overlap, and the tiers blend over 5 km, 400 m and 60 m rather than being adjusted. The landing post is at −2,569.8 m (MOLA's coarse bin: −2,459.4 m). Each finer tier is fetched only when the camera needs better than the tier beneath.

**Images.** The orbital images are resampled onto north-up gnomonic grids centred on the site (2048² each, WebP) and draped in the shader by projecting each surface point onto its plane, relative to the camera, so they stay registered at centimetre scale. HiRISE and CTX are single-band brightness with their own acquisition illumination. They are not colour: the shader keeps the global map's colour and multiplies its luminance by each image's brightness relative to the image mean, with an exponent of 0.75; the tint comes from the panorama's sunlit ground. 2.9% of the CTX window has no observation; those pixels are transparent and show the global map.

**The photograph and its registration.** The published panorama is cylindrical. The script assumes it spans exactly 360° with square angular pixels and fits two numbers: the azimuth of its left edge and the elevation of its top row. It traces the skyline in the photograph by dynamic programming and matches it to the horizon computed from the measured heights for a camera 2 m above the landing post, including Mars's curvature. Best fit: left edge at azimuth 132.58°, top row at +10.244° elevation, RMS 0.139° over the 86% of columns that agree (the next-best pointing is four times worse). The bottom is cropped at −70°, so most of the rover deck is cut away. The photograph shows only where Perseverance stood: it carries no depth, so it fades out between 2 and 14 m of walking (and above 6–30 m of height), leaving the measured terrain. It shows only by day, fading in as the Sun rises from −2° to +5°, because it holds the lighting of its own sols, not the simulated hour. The sky and ground behind it are the renderer's; the photograph's own sky dissolves into them over its top 4.5°. The renderer writes the photograph through the inverse of its tone mapping, so it displays as published. A credit line names it whenever any of it is visible, and it can be switched off.

**Limits.** Stereo DEMs smooth features smaller than a few posts; individual rocks seen in the photograph are not in the terrain. Away from the 61 km window, Mars is the MOLA/global-map planet. Jezero's rock and dust detail at the camera is the photograph's; no procedural rocks are added there. Shadows, dust and lighting are the renderer's model, not measurements.

## Gale Crater, Mars: Curiosity's landing site (30 December 2026)

Landing at Gale puts the explorer at Bradbury Landing (4.5895° S, 137.4417° E, planetocentric, east-positive), where Curiosity touched down on 6 August 2012 (UTC), on measured terrain and inside the rover's first full panorama. `scripts/prepare-mars-gale.py` reproduces the package (generic site helpers in `scripts/site_grids.py`, which `scripts/mars_site_grids.py` now wraps for Jezero; panorama helpers in `scripts/mars_panorama.py`). Output: `public/terrain/mars/gale-*` and `bradbury-panorama-*` (10.1 MB: 116 height tiles, two images and six photograph slices), `gale-audit.json` (windows, fit, byte counts and SHA-256 hashes), and `src/services/terrain/marsGaleManifest.ts`. The global MOLA grid is the one Jezero already ships.

| Layer | Source | Spacing used | Extent | Credit |
|---|---|---:|---|---|
| Global height | MOLA MEGDR, 4 px/degree (shared with Jezero) | ≈15 km | whole planet | NASA/GSFC MOLA Science Team |
| Regional height | [MGS MOLA and MEX HRSC blended DEM v2](https://astrogeology.usgs.gov/search/map/mars_mgs_mola_mex_hrsc_blended_dem_global_200m), 200 m | 200 m (native) | 154 km, the whole crater and Mount Sharp | USGS Astrogeology; ESA/DLR/FU Berlin HRSC team; NASA/GSFC MOLA team (Fergason, Hare and Laura 2018) |
| Context height | [MSL Gale merged DEM v3](https://astrogeology.usgs.gov/search/map/mars_msl_gale_merged_dem_1m), 1 m (HiRISE stereo within CTX and HRSC, tied to MOLA) | 4 m (4 × 4 means) | 4.1 km | NASA/JPL-Caltech/University of Arizona; USGS; F. J. Calef III and T. Parker (MSL team) |
| Local height | same DEM | 1 m (native) | 512 m | as above |
| Context and local images | [MSL Gale merged orthophoto mosaic v3](https://astrogeology.usgs.gov/search/map/mars_msl_gale_merged_orthophoto_mosaic_25cm), 25 cm | 2 m and 25 cm | 4.1 km and 512 m | as above |
| Ground-level photograph | [Navcam 360° panorama PIA16140](https://photojournal.jpl.nasa.gov/catalog/PIA16140), left eye, sols 2 and 12 (8 and 18 August 2012), black and white; 7824 × 3337 px, SHA-256 `866fae7b…adf376e2` | 7824 or 4096 px around | 360°, +48.0° to −70° | NASA/JPL-Caltech |

**Frames and heights.** All products use the IAU Mars 2000 sphere (R = 3,396,190 m) and heights above the MOLA areoid. The MSL mosaic is equirectangular with a 0° standard parallel; the blend is in latitude and longitude. Across the context tier the MSL heights sit 12.8 m below the blend (median, spread 11.5 m); the tiers blend over 5 km, 400 m and 60 m rather than being adjusted. The landing post is at −4,501.0 m.

**Images.** As at Jezero, the orbital images are single-band brightness (HiRISE RED where HiRISE exists) with the illumination of their own acquisitions, resampled onto north-up gnomonic grids (2048² each, WebP). The rover photograph is grey too, so there is no measured ground colour to tint them: the colour is the global Viking map's. 2.2% of the 2 m window has no observation; those pixels are transparent. There is no regional image: the 25 cm mosaic has no reduced copies, and averaging it across 154 km would mean reading tens of gigabytes. Beyond about 2 km the ground therefore shows the global map's colour over the 200 m heights.

**The photograph and its registration.** The published mosaic spans 360° across. Its pointing is fitted as at Jezero, with one more number. The skyline is traced as the first strong brightness step below the imaged sky, of either sign: in this mosaic Mount Sharp is brighter than its sky, while the crater rim is darker than the haze above it. The trace is then matched to the horizon computed from the measured heights for a camera 1.9 m above the landing post, including Mars's curvature. Best fit: left edge at azimuth 64.68°, top row at +47.97°, RMS 0.295° over the 78% of columns that agree. The next-best pointing is five times worse. The mosaic's rows are not square: they span 0.80 of a column's angle. With square pixels, Mount Sharp would stand 14.5° above the plain to the east instead of the 10.8° the heights give, and the RMS would be 0.54°. The renderer maps rows linearly over the fitted height, so no resampling is needed. The sky, partly unimaged (black) and partly haze, is made transparent below a skyline that follows the trace where it agrees with the computed horizon. Elsewhere (glare near the Sun, frame seams, low-contrast slopes) it follows the computed horizon, shifted by the trace's offset from the columns on either side. The bottom is cropped at −70°; part of the rover's deck remains in the lower right, as photographed. Display follows Jezero: the photograph fades out between 2 and 14 m of walking and above 6–30 m of height, shows only by day, is credited whenever visible and can be switched off.

**Limits.** Stereo DEMs smooth features smaller than a few posts; the rocks in the photograph are not in the terrain. Near the Sun the rim is washed out by glare in the photograph, and the band between it and the computed horizon keeps the photograph's haze. No procedural rocks are added; the close-up grain is an illustrative material.

## Apollo 17 panorama at Taurus–Littrow (29 December 2026)

Landing on the Moon now puts the explorer where an Apollo 17 astronaut stood during the first moonwalk, about 11 m from the Lunar Module Challenger, inside the crew's own photograph. `scripts/prepare-apollo17-panorama.py` reproduces it (helpers shared with Jezero in `scripts/mars_panorama.py`). Output: `public/terrain/moon/apollo17-lm-panorama-*.webp` (a 4096 × 546 and an 8192 × 1092 level, 0.94 MB in all), `apollo17-panorama-audit.json` (source hash, fit and residuals) and `src/services/terrain/apollo17Panorama.ts`. `src/services/terrain/moonSite.ts` attaches it to the unchanged LROC/LOLA terrain package.

| Item | Source | Credit and terms |
| --- | --- | --- |
| Photograph | "Apollo 17 Landing Site Panorama during EVA 1", NASA Johnson Space Center photo JSC2007e045384, stitched from the 29 Hasselblad frames AS17-147-22493 to 22521 (11–12 December 1972); 16,955 × 2,055 px [file on Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Apollo_17_Landing_Site_Panorama_during_EVA1_JSC2007e045384.jpg), SHA-256 `9fa387f2…aeef8eae` | NASA, public domain. Credited on screen whenever it shows; no endorsement implied |
| Horizon it is fitted to | The explorer's own Moon terrain: LROC NAC Apollo 17 stereo DTM within about 10 km, LOLA beyond (see `LUNAR_DATA.md`) | as for that package |

**Registration.** The published mosaic is not a cylindrical projection: it runs on past 360°, and its tilt and horizontal scale drift from frame to frame. Its pointing therefore comes from the terrain, as at Jezero. The skyline is traced in the photograph (the hills are brighter than the black sky, and than the sky inside the Sun's glare) and matched to the horizon computed from the measured heights at the camera position, with the Moon's curvature. A single tilted cylinder fits to a median 0.37°. A smooth correction (azimuth and the top edge's elevation as piecewise-linear functions of the column, 22 segments held close to a straight line, one vertical scale) brings it to RMS 0.335° over the 94% of columns that agree; the columns where the lunar module hides the skyline are left out. The mosaic is then resampled to a true 360° view with square angular pixels, from +24.7° to −23.3° elevation; where it overlaps itself the two copies are blended across one degree.

**Camera position.** The descent stage (4.22 m across) spans a measured angle at a measured azimuth in the registered image, which places the camera 11.0 m from the lunar module at azimuth 201° (seen from the camera). The module's position is the terrain package's landing region, so expect a metre or two of error. The camera is taken to be 1.5 m above the ground (chest height).

**Display.** The sky, black or grey in the glare, is made transparent, so the rendered sky and stars show through; the lunar module stays wherever it rises above the skyline. As at Jezero, the photograph carries no depth: it fades out between 2 and 14 m of walking and above 6–30 m of height, and shows only while the simulated Sun is up, because it holds the lighting of its own moonwalk, not the simulated hour. It can be switched off in the landing panel. The illustrative close-up stones (see *Ground-level landing materials*) are still drawn; the photograph covers them where it shows.

**Limits.** Stitching seams and the frames' own exposure differences remain, as do the small crosses (the Hasselblad's réseau marks, etched on a glass plate in front of the film for measurement). The registration fixes direction to about a third of a degree, which is a few metres at the distant massifs, but the near ground in the photograph is not matched to the terrain mesh beneath it.

## Tranquility Base and Von Kármán crater: two more lunar landing sites (30 December 2026)

Two more Moon sites stand on measured terrain beside spacecraft that are still there: Tranquility Base, where Apollo 11's lunar module Eagle landed on 20 July 1969, and Von Kármán crater on the far side, where Chang'e 4 landed on 3 January 2019. `scripts/prepare-lunar-sites.py apollo11 change4` reproduces both (helpers in `scripts/site_grids.py` and `scripts/remote_tiff.py`; sources are read with HTTP range requests and cached in ignored `.local/asset-source/lunar-sites`). Output: `public/terrain/moon/apollo11-*` and `change4-*` (6.3 and 6.6 MB: 76 and 77 height tiles and two images each), `apollo11-audit.json` and `change4-audit.json` (windows, agreement, byte counts and SHA-256 hashes), and `src/services/terrain/moonApollo11Manifest.ts` and `moonChange4Manifest.ts`. The global LOLA grid is the one Taurus–Littrow already ships.

| Layer | Tranquility Base (Apollo 11) | Von Kármán (Chang'e 4) | Credit |
|---|---|---|---|
| Global height | LOLA `ldem_4`, 4 px/degree (≈7.6 km), shared | same | NASA/GSFC LOLA team |
| Regional height | [SLDEM2015](https://pds-geosciences.wustl.edu/missions/lro/lola.htm) tile `00N_30N_000_045`, 512 px/degree, 3 × 3 means (178 m), 136 km square | tile `60S_30S_135_180`, same spacing, 96 × 136 km | NASA/GSFC LOLA team and JAXA SELENE (Barker et al. 2016, Icarus 273, 346) |
| Context height | [LROC NAC DTM `NAC_DTM_APOLLO11`](https://data.lroc.im-ldi.com/lroc/view_rdr/NAC_DTM_APOLLO11), 2 m posts, 4 × 4 means (8 m), 3.1 × 8.2 km | [`NAC_DTM_CHANGE4`](https://data.lroc.im-ldi.com/lroc/view_rdr/NAC_DTM_CHANGE4), 5 m posts, 2 × 2 means (10 m), 6.4 km square | NASA/GSFC/Arizona State University, LROC team (Henriksen et al. 2017, Icarus 283, 122) |
| Local height | same DTM, native 2 m, 1.0 km square | same DTM, native 5 m, 2.6 km square | as above |
| Images | the DTM's orthophoto (M150361817, 22 January 2011), 50 cm: 2 m and 50 cm | orthophoto M1303619844 (1 February 2019, four weeks after landing), 1.4 m: 4.2 m and 1.4 m | as above |
| Lander position | 0.67416° N, 23.47314° E, ±0.3 m: the LROC table of human artefacts, 28 July 2016 (Wagner et al. 2017, Icarus 283, 92) | 45.4561° S, 177.5885° E, about 3 m: the LROC team's measurement on this DTM ([LROC image 1100](https://www.lroc.asu.edu/images/1100)) | LROC team |

**Frames and heights.** Heights are metres relative to the 1,737.4 km sphere in the mean Earth/polar axis frame, the frame of the Taurus–Littrow package. The LROC DTMs are equirectangular (standard parallels 1.0° and −45.5°, central meridian 180°, which the reader applies) and tied to LOLA tracks: 7 tracks at 1.81 m RMS for Apollo 11 and 24 at 1.09 m for Chang'e 4. Against SLDEM2015 across their context tiers they sit 0.4 m and 0.7 m lower (median; spread 3.3 and 3.2 m); the tiers blend over 3 km, 300 m and 60 m rather than being adjusted. The ground at Eagle is at −1,927.4 m, against −1,926 m in the LROC table. At Chang'e 4 it is −5,928.4 m, against −5,927 m from the LROC team; Liu et al. (2019, Nature Communications 10, 4229) give −5,935 m in the Chang'E-2 frame. Each tier lies wholly inside observed posts. Apollo 11 is 20 km north of its SLDEM tile's edge at the equator, so its regional tier extends north of the site. Chang'e 4 is 4.4 km from the ragged north end of its stereo strip, and 6.4 km is the largest square around it in which every post is observed.

**The spacecraft.** Neither spacecraft is drawn as a model. Both show in the orbital images, each with its long shadow: Eagle's descent stage in the 50 cm image of 2011, the Chang'e 4 lander as a few pixels in the 1.4 m image. The check crops made by the script confirm each one at its published position. The stereo heights at each position rise 1.6 m and 1.4 m above a plane fitted 10–25 m around it: the spacecraft as stereo matching sees it, smoothed over a few posts. The explorer arrives 20 m west of each spacecraft, facing east towards it. The images keep the lighting of their own dates, so their shadows need not match the simulated Sun.

**Not included.** No ground photograph is registered at these sites. Apollo 11's surface panoramas (for example the USGS mosaic of frames AS11-40-5930 to 5941, 3,744 × 564 pixels) have about 10 pixels per degree, against about 47 in the Apollo 17 mosaic. Their flat mare horizon also gives the skyline fit almost nothing to lock onto. Chang'e 4's panoramas are CNSA/CLEP releases whose reuse terms were not established. As at Taurus–Littrow, the close-up grain and scattered stones are illustrative materials, not observations; stereo matching smooths features smaller than a few posts, so boulders, footprints and the astronauts' equipment are not in the terrain.

## Mount Everest, the Grand Canyon and Meteor Crater: measured sites on Earth (30 December 2026)

Earth's descent can land at three measured places: the summit of Mount Everest, Mather Point on the Grand Canyon's South Rim, and the north rim of Meteor Crater (Barringer Crater) in Arizona. `scripts/prepare-earth-sites.py [everest] [grand-canyon] [meteor-crater]` reproduces them. Earth readers are in `scripts/earth_grids.py`; tiling is shared with the other sites through `scripts/site_grids.py` and `scripts/remote_tiff.py`, which now also decode the floating-point predictor and read cloud-optimised GeoTIFF overviews. Sources are cached in ignored `.local/asset-source/earth`. Output: `public/terrain/earth/` (the shared global grid, then `everest-*`, `grand-canyon-*` and `meteor-crater-*`: 10.8 MB, 10.6 MB and 9.9 MB, each with three images), `*-audit.json` (checks, byte counts and SHA-256 hashes), and `src/services/terrain/earthEverestManifest.ts`, `earthGrandCanyonManifest.ts` and `earthMeteorCraterManifest.ts`.

| Layer | Mount Everest | Grand Canyon (Mather Point) | Meteor Crater (north rim) |
|---|---|---|---|
| Global height | [ETOPO1 Ice Surface](https://www.ngdc.noaa.gov/mgg/global/global.html), 1 arc-minute, read every 3′ through NOAA's [ERDDAP](https://upwell.pfeg.noaa.gov/erddap/griddap/etopo180.html) and averaged into 0.25° cells (shared) | same | same |
| Regional height | [Copernicus DEM GLO-30](https://registry.opendata.aws/copernicus-dem/), 8″ means from the file's 4″ averaged overview (≈250 m); 280 × 190 km | [USGS 3DEP](https://www.usgs.gov/3d-elevation-program), 6.4″ (≈200 m); 180 × 145 km | 3DEP, 6″ (≈185 m); 165 × 135 km |
| Context height | GLO-30, 2″ means (≈60 m); 55 × 49 km | 3DEP lidar (AZ_GrandCanyonNP_2019), 1″ (≈31 m), centred 5 km north to reach the North Rim; 28 × 22 km | 3DEP lidar (AZ_NorthEast_D23), 0.3″ (≈9 m); 7 × 6 km |
| Local height | GLO-30, 1″ posts (≈31 × 27 m); 16 × 14 km | 3DEP lidar, 0.08″ (≈2.5 m); 1.1 × 0.9 km | 3DEP lidar, 0.08″ (≈2.5 m); 1.9 × 1.6 km around the crater |
| Images (2048² each) | [Sentinel-2A L2A](https://registry.opendata.aws/sentinel-2-l2a-cogs/), 13 November 2023, bands 4/3/2: 125 m, 27 m, 10 m | [USDA NAIP](https://naip-usdaonline.hub.arcgis.com/) 30 cm, 15 July 2023: 90 m, 14 m, 60 cm | NAIP 30 cm, 27 June 2023: 80 m, 3.5 m, 90 cm |

**Frames and heights.** All sources use WGS84 with geodetic latitude. The explorer draws a sphere of the WGS84 equatorial radius, 6,378,137 m, the catalogue's 6,378 km. Each geodetic latitude is placed on it unchanged, so the local vertical is the ellipsoid normal and the Sun and stars stand at their true altitudes there. In exchange, distances are 0.45% too long north–south and 0.07% too short east–west at Everest (0.33% and 0.12% in Arizona); the manifests state this. Heights are metres above mean sea level: the EGM2008 geoid for Copernicus, NAVD88 for 3DEP, mean sea level for ETOPO1. ETOPO1's sea floor (down to −9,854 m in these cells) and land below sea level are raised to 0 m, because the explorer draws no water and the sea surface is the visible surface. Grids are in latitude and longitude, so posts are narrower east–west than north–south, by 12% at Everest and 19% in Arizona. 3DEP is read through its ImageServer at twice the post density, sampled bilinearly from the best available DEM, and averaged 2 × 2 into each post.

**Checks** (in the script, which stops when one fails):
- **Coverage.** Every height tier is fully observed. The Everest regional image is 99.4% observed (the swath misses the far south-east corner, which is transparent); every other image is complete.
- **Everest.** The highest post of the Copernicus model is 8,737.8 m, at 27.98917° N, 86.92556° E, about 125 m north of the published summit coordinate. That is 111 m below the 8,848.86 m surveyed by China and Nepal in 2020. The radar model smooths every sharp summit around it: Lhotse is 100 m low, Makalu 242 m, Cho Oyu 35 m, Nuptse 63 m and Ama Dablam 151 m. No height is added, and the shortfall is stated in the descent choice and the source notes. The radar heights are the snow and ice surface (a digital surface model).
- **Where you stand on Everest.** The model's highest post lies 126 m north of the surveyed summit, on the North Face, which the photograph shows in shadow (linear reflectance about 0.01). At the surveyed summit the photograph shows sunlit snow (about 0.6). The explorer therefore lands at the surveyed coordinate, 27.98806° N, 86.92528° E, on the model's surface there: 8,711 m. The first build landed on the model's peak, where the close view came out black.
- **Meteor Crater.** The rim crest, found as the highest post on each of 360 bearings, is 1,197 m across on average (published: about 1.2 km). It stands 170 m above the floor (1,562 m), and the plain 2.5 km out is at 1,683 m. You arrive on the north crest, 582 m from the centre, at 1,719 m.
- **Grand Canyon.** Mather Point is at 2,167.9 m (published: about 2,170 m, 7,120 ft). The lowest context post is the Colorado River, at 706.7 m, and the North Rim near Bright Angel Point is at 2,509 m.
- **Walking.** The explorer walks on measured posts of 5 m or finer, or on a site's finest model where that is coarser: Everest's 31 m posts.

**Images.** Sentinel-2 bottom-of-atmosphere reflectance in bands 4, 3 and 2 (665, 560 and 490 nm) is shown directly as linear red, green and blue (the bands are not exactly the sRGB primaries). The pass is at 10:46 local time, with the Sun 42.5° up at azimuth 161°, so its shadows lie on the north faces. One orbit covers all 16 granules at under 1% cloud; granules from the neighbouring orbits fill a few edge pixels. Each granule is corrected separately, which leaves faint seams between them in the regional image. Earth Search's 2023 granules already carry ESA's −1,000 offset in their values (`earthsearch:boa_offset_applied`), although their band metadata still lists it. Applying it twice turned the Nepal forests black in the first build; the script now honours the flag and stops if over 1% of reflectances come out negative. NAIP is the natural-colour display product of airborne survey cameras: it is balanced per survey block, not calibrated reflectance. It is read in latitude and longitude, averaged in linear light and resampled onto north-up tangent-plane grids. Survey blocks flown on different days meet in visible seams in the two wider Arizona images. All images keep the illumination and season of their own dates; the explorer lights the terrain again.

**Limits.** There is no water rendering, so the Colorado River and the Himalayan lakes are only colour on measured ground. Lidar heights are bare earth: trees and buildings appear only in the colour. The Arizona sites scatter illustrative stones (Meteor Crater's rim does carry real ejecta blocks, but not these); Everest has none (`illustrativeRocks: false`). There is no ground photograph at any of the three. Where patches of different detail meet on steep ground, the gap between them is closed by skirts: vertical walls that hang from every patch's edges, in the edge's colour. On the canyon walls these show as short vertical streaks. Each measured edge's skirt is as deep as the relief along that edge departs from the straight chords that patches one to three levels coarser, or finer, draw along it (up to 4 km). Before, measured skirts stopped at 50 m, and the sky showed through between the Grand Canyon's buttes.

## Stars: 3D stellar neighbourhood (26 November 2026)

**Catalogue.** `scripts/prepare-stars.py` converts the [HYG Database v4.1](https://codeberg.org/astronexus/hyg) (David Nash, astronexus.com) into `public/stars/`:
- `hyg-v41.bin`: 109,401 stars with valid distances (2.2 MB);
- `hyg-v41-names.json`: 6,767 named stars, with IAU proper names, Bayer/Flamsteed and Gliese designations, and multiple-system links;
- `hyg-v41-spect.txt`: spectral types.

HYG merges the Hipparcos (new reduction), Yale Bright Star and Gliese catalogues. **Licence: CC BY-SA 4.0.** The derived files are therefore also CC BY-SA 4.0 and must keep this attribution; this does not change the licence of the application code. The source checksum is recorded in `hyg-v41-names.json`.

**Positions and distances.**
- Positions are J2000 heliocentric Cartesian parsecs, rotated into the engine frame (equatorial → ecliptic → engine axes).
- Distances come from parallaxes and carry their catalogue uncertainties, which grow quickly beyond a few hundred parsecs.
- Positions are for J2000.0. The star map moves them along their measured motions (see *Motion through time* below).

**Rendering.** Star mode (`src/engine/stars/`) is a separate parsec-scale engine with a floating origin, swapped in like the ISS visit.
- **Brightness:** each star's brightness comes from its absolute magnitude and the camera's true distance: m = M + 5 log₁₀ d − 5, with a user-set limiting magnitude (6.5 = naked eye).
- **Colour:** B−V gives effective temperature (Ballesteros 2012). That temperature's blackbody spectrum is integrated against the CIE 1931 observer (Wyman et al. 2013).
- **Physical estimates:** luminosity uses the Torres 2010 bolometric correction and M_bol,☉ = 4.74; radius follows from the Stefan–Boltzmann law. The information panel labels these as estimates.
- **Resolved disks:** linear limb darkening (u = 0.6) plus an eye/camera glare; there is no granulation, and no corona or stellar atmosphere model.
- **Not modelled:** binary orbits (companions sit at catalogue positions); stars outside the catalogue (most stars beyond a few hundred parsecs are fainter than its limit); interstellar extinction.
- **Milky Way:** the background stays the NASA SVS map at infinite distance, so the galaxy's own parallax is not modelled. That matters only over thousands of light-years.

**Motion through time (28 December 2026).** The star map's clock runs at up to 10,000 years per second, and stays within 100,000 years of now. The stars move with it (`src/data/stars/starMotion.ts`). Their velocities are in `public/stars/hyg-v41-motion.bin` (1.4 MB), which loads the first time the clock runs at 100 years per second or faster.
- **Velocities:** HYG v4.1's heliocentric space velocities (vx, vy, vz), computed from Hipparcos proper motions, radial velocities and distances. Only 21,227 stars (about 1 in 5) have a measured radial velocity. HYG gives the rest zero, so they move only across the sky.
- **Barnard's Star:** HYG caps proper motion in declination at 9,999.99 mas/yr. Its motion is therefore recomputed from Gaia DR3 (source 4472832130942575872: pmRA −801.551, pmDE 10,362.394 mas/yr, RV −110.47 km/s) at HYG's distance. That gives 142.4 km/s relative to the Sun, about 3° across the sky per 1,000 years.
- **Companions:** the 433 companions linked to a primary star move with it, so pairs stay together. Their orbits about each other are not modelled.
- **Model:** each star moves in a straight line from its J2000.0 position. Over ±100,000 years, the Galaxy's tidal pull bends those paths relative to the Sun by less than 0.01 pc within a kiloparsec. That is smaller than the error from the measured motions themselves (about 1 mas/yr, or 100″ over 100,000 years). This is a model, not an ephemeris. Close encounters, the stars' own evolution, and stars outside the catalogue that would move into view are not included.
- **Present day:** once loaded, the stars are drawn at today's date and move every half year of clock time. Barnard's Star is now about 4.6′ from its J2000 position. Before the motions load, the J2000.0 positions are used.
- **Star patterns:** away from the present, faint lines join the stars of six familiar patterns: the Big Dipper, Orion, Cassiopeia, the Southern Cross, and the Summer and Winter Triangles (`src/data/stars/starPatterns.ts`). Over 100,000 years, the directions from Merak to Dubhe and from Mizar to Alkaid each turn about 63°, while the bowl's bottom edge turns less than 3°.
- **Planets:** the stand-in planets around the Sun use JPL's approximate elements (Standish), which are valid for 1800–2050. Outside that span the date is moved by whole orbital periods, so each planet repeats its present orbit.

**Sky orientation correction.** The NASA SVS sky assets were built in three.js sphere coordinates, which map equatorial (x, y, z) to (x, z, y): a mirror image with the celestial pole on the ecliptic pole. Before this release the background sky was therefore mirror-reversed and tilted 23.44° relative to the planets: bright stars were 2.5–16° from their true directions as seen from any planet. `DeepSky` now mirrors the texture coordinate and rotates the dome by the obliquity, and `BrightStarField` converts its directions (`src/engine/effects/skyOrientation.ts`). Tests check Sirius, Canopus, Arcturus, Vega, Capella and Rigil Kentaurus against their J2000 RA/Dec, within 0.3° for the map peaks and 0.05° for the catalogue.

## Exoplanet systems (29 December 2026)

**Source.** `scripts/prepare-exoplanets.py` reads the NASA Exoplanet Archive's *Planetary Systems Composite Parameters* table (`pscomppars`: one row per confirmed planet) through its TAP service. It writes `public/stars/exoplanets.json`: 6,462 planets in 4,849 systems from the archive table retrieved on 29 December 2026, about 430 kB gzipped. The query, retrieval date and source checksum are recorded in the file. Run `python scripts/prepare-exoplanets.py --refresh` to update it. The archive asks for this acknowledgement:

> This research has made use of the NASA Exoplanet Archive, which is operated by the California Institute of Technology, under contract with the National Aeronautics and Space Administration under the Exoplanet Exploration Program.

**Hosts.**
- **HYG hosts:** 918 archive host names match HYG stars, by Hipparcos number (811), HD number (53) or position (54). The position match uses HYG proper motion carried to epoch 2016, within 1.5′, with distance and magnitude agreement. Two pairs of host names are the same HYG star, so these give 916 systems, which keep their HYG position.
- **Archive-only hosts:** the other 3,933 hosts are mostly faint Kepler, K2, TESS and M-dwarf hosts that are not in HYG. They are added after the HYG stars, placed from the archive's RA, Dec and distance. Their absolute magnitude is computed from V and distance, or from luminosity, radius and temperature, Gaia G, or (for 276 microlensing hosts with no photometry) a main-sequence mass relation; the star panel says which.
- **Stellar parameters:** for every host, the star panel shows the archive's temperature, radius and mass instead of the B−V estimates.
- **Not placed:** 26 hosts without a distance are left out, such as SPECULOOS-3, Luhman 16 A and PSR B1620-26.

**What is measured and what is not.** The orbit model is in `src/engine/stars/keplerOrbit.ts`.
- **Orbit size and shape:** semi-major axis, eccentricity and period come from the archive, with values the archive calculated flagged as such. Kepler's third law fills a missing semi-major axis or period.
- **Inclination:** measured relative to the plane of the sky, so transiting systems appear edge-on from the Sun's direction. When it is unknown, the orbit is drawn at 60° and the panel says so.
- **Rotation about the line of sight:** the longitude of the ascending node is almost never known. Orbits are drawn with the node toward celestial north, so this rotation is illustrative.
- **Position along the orbit:** follows the published transit or conjunction time, or periastron time, where there is one. Otherwise it is illustrative, and the panel says which.
- **Argument of periastron:** used as published. Host and planet conventions can differ by 180°, which can flip which end of an eccentric orbit faces us.
- **Not modelled:** planet–planet interactions, including TRAPPIST-1's transit-timing variations.
- **Planet size:** archive radius; otherwise Chen & Kipping 2017 from mass.
- **Planet appearance:** see *How each known planet is drawn* below.

**How each known planet is drawn (29 December 2026).** No exoplanet has been imaged as a disk, so the patterns on every globe are illustrative. What they are drawn from is not: published measurements first, then published physics. The rules are in `src/engine/stars/planetAppearance.ts`, `atmosphereRetention.ts` and `rockyAtmospheres.ts`, and the observations in `src/data/stars/observedExoplanets.ts`.
- **Size class.** Rocky below the 1.75 R⊕ radius valley (Fulton et al. 2017), or up to 2.5 R⊕ when a measured mass and radius give at least 70% of Earth-like rock density (Zeng et al. 2016). Then sub-Neptunes, Neptune-like planets and giants. Directly imaged planets with neither radius nor mass are drawn at Jupiter's radius, marked as assumed.
- **Can a rocky planet keep air?** The cosmic shoreline (Zahnle & Catling 2017, ApJ 843, 122): whether a world keeps an atmosphere depends on its escape velocity v and the light it gets, I, as I ∝ v⁴.
  - The paper draws the line by eye, with no number. It is pinned here through Mars: 0.431 times Earth's light at 5.03 km/s.
  - The X-ray and ultraviolet light that strips atmospheres is scaled by (L★/L☉)^−0.6 (the paper's eq. 27), so red dwarfs' planets get many times more of it than their total light suggests: about 93 times for TRAPPIST-1.
  - Below half the line a planet keeps air; from half to twice it has a thin atmosphere at most; beyond twice it is drawn airless.
  - The line sorts the Solar System correctly: Earth, Venus, Titan, Pluto and Triton keep air; Mars, Ganymede, Io and Callisto have thin air at most; the Moon, Mercury and Europa have none.
  - Mass is the archive's when it is no more than an iron planet's for that radius, otherwise Chen & Kipping 2017 from the radius.
- **What kind of air.** For planets that keep air, the habitable-zone limits of Kopparapu et al. 2014 (ApJL 787, L29) for the star's temperature (fitted for 2,600–7,200 K and held at the ends outside), with the runaway-greenhouse limit interpolated between 0.1, 1 and 5 Earth masses.
  - Inside the runaway-greenhouse limit: a Venus-like world under permanent cream clouds.
  - Between the two limits: a temperate world with weathered ground, cloud belts and a blue limb from Rayleigh scattering.
  - Beyond the maximum-greenhouse limit: a frozen world.
  - At an equilibrium temperature of 1,000 K or more: a lava world, under a grey CO₂ haze if it keeps air.
  - The air's pressure and make-up are assumed (1 bar of nitrogen, or 92 bar of CO₂ under Venus's measured temperature profile scaled to the planet's starlight), and the planet panel says so.
- **Measurements override the estimate.** 23 planets have published observations that set their colour, brightness or atmosphere (table below). Where JWST or Spitzer thermal emission rules out a thick atmosphere, the planet is drawn bare whatever the shoreline says.
- **Giants.** The cloud classes of Sudarsky, Burrows & Hubeny 2000, by temperature, and a night-side thermal glow for hot planets.
- **Young giants glowing with their own heat.** For a directly imaged planet, the archive's equilibrium temperature is the blackbody temperature matching its measured luminosity. When that is well above what starlight gives it (1.2 times for imaged planets, 3 times otherwise), its own heat is T_int = (T⁴ − T_eq⁴)^¼, and its cloud class and glow follow that temperature. The glow is scaled into the display's range so its colour survives: HR 8799 b, at about 1,200 K, is deep red. 26 planets qualify, 24 of them imaged. The panel shows the glow temperature.
- **Measured albedos.** A geometric albedo A_g is drawn as a Lambert sphere's reflectance, 1.5 A_g (at most 1). A Bond albedo is used as it is.
- **Lighting.** Every planet is lit by its star's blackbody colour.

| Planet | What was measured | Reference |
| --- | --- | --- |
| HD 189733 b | Geometric albedo 0.40 at 290–450 nm, below 0.12 at 450–570 nm: deep blue | Evans et al. 2013, ApJL 772, L16 |
| TrES-2 b | Geometric albedo 0.025: darker than coal | Kipping & Spiegel 2011, MNRAS 417, L88 |
| WASP-12 b | Geometric albedo below 0.064 | Bell et al. 2017, ApJL 847, L2 |
| HD 209458 b | Geometric albedo 0.038 | Rowe et al. 2008, ApJ 689, 1345 |
| Kepler-7 b | Geometric albedo 0.35, high reflective clouds | Demory et al. 2013, ApJL 776, L25 |
| LTT 9779 b | Geometric albedo 0.73: among the most reflective planets | Hoyer et al. 2023, A&A 675, A81; Saha et al. 2025, A&A 700, A45 |
| GJ 1214 b | Bond albedo 0.51, thick haze or clouds | Kempton et al. 2023, Nature 620, 67 |
| K2-18 b | Methane and CO₂ in a hydrogen-rich atmosphere (noted only) | Madhusudhan et al. 2023, ApJL 956, L13 |
| WASP-39 b | CO₂ and photochemical SO₂ (noted only) | JWST ERS Team 2023, Nature 614, 649; Tsai et al. 2023, Nature 617, 483 |
| KELT-9 b | Dayside about 4,600 K (noted only) | Gaudi et al. 2017, Nature 546, 514 |
| WASP-76 b | Iron condensing on the night side (noted only) | Ehrenreich et al. 2020, Nature 580, 597 |
| 55 Cnc e | Likely a CO/CO₂ atmosphere over a magma ocean | Hu et al. 2024, Nature 630, 609 |
| LHS 1140 b | No hydrogen envelope; tentative nitrogen-rich atmosphere | Cadieux et al. 2024; Damiano et al. 2024, ApJL |
| LHS 3844 b | No thick atmosphere | Kreidberg et al. 2019, Nature 573, 87 |
| TRAPPIST-1 b | No thick atmosphere | Greene et al. 2023, Nature 618, 39 |
| TRAPPIST-1 c | No thick CO₂ atmosphere | Zieba et al. 2023, Nature |
| GJ 1132 b | No significant atmosphere | Xue et al. 2024, ApJL; Bennett et al. 2025, AJ |
| GJ 486 b | No thick atmosphere | Weiner Mansfield et al. 2024, ApJL |
| GJ 367 b | No thick atmosphere | Zhang et al. 2024, ApJL |
| GJ 1252 b | No significant atmosphere | Crossfield et al. 2022, ApJL |
| TOI-1685 b | No heat redistribution: bare rock | Luque et al. 2024, AJ |
| LTT 1445 A b | No thick CO₂ atmosphere | Wachiraphan et al. 2025, AJ 169, 311 |
| Kepler-452 b | 49–62% chance of being rocky; mass unmeasured; the signal is questioned (stated, not drawn) | Jenkins et al. 2015, AJ 150, 56; Mullally et al. 2018, AJ |

**Navigation aids.** The optional rings around stars with planets, the orbit outlines and the planet markers are navigation overlays, not depictions of anything physical.

### Exoplanet descents and the Sun's planets in star mode (26 November 2026)

Every planet with a known orbit can be visited. The descent reuses the Solar System's exploration stack (terrain, rocks, sky domes, cloud-deck flight, navigation). The landing data comes from `src/engine/stars/exoplanetLanding.ts`, registered for the duration of the descent (`src/data/landingRegistry.ts`).

**Measured, from the archive:**
- size and mass, and so surface gravity (minimum or estimated masses are flagged);
- orbit, and so where the star and sibling planets stand in the sky on the date shown;
- the star's angular size;
- the colour of its light, from the star's temperature.

**Assumed, and stated in the descent panel:**
- **Surface or atmosphere.** Rocky planets are those below the 1.75 R⊕ radius valley, or up to 2.5 R⊕ when a measured mass and radius give at least 70% of Earth-like rock density (Zeng et al. 2016). Whether they have air follows the cosmic shoreline and the habitable-zone limits above, or a measurement where there is one. Airless ones get bare ground: regolith, dark basalt above 1,100 K, or frosted rock below 180 K. Temperate ones get weathered ground under a blue, Earth-like sky, entered from orbit by a Soyuz-style capsule through 1 bar of nitrogen. Greenhouse ones get volcanic plains under Venus's sky, reached by a Venera-style lander through 92 bar of CO₂. The air's pressure and make-up are assumptions, stated in the panel. Larger planets are flown above an illustrative cloud deck. The scale height is H = kT/(μ m_u g) with μ = 2.3, and deck colours follow the Sudarsky et al. (2000) temperature classes.
- **Rotation.** Planets inside ≈ 0.4 AU × (M★/M☉)^⅓ are drawn tidally locked (Kasting et al. 1993), so the star stays fixed in their sky. Others get an illustrative 24-hour day (rocky) or 10-hour day (giants). The spin axis is drawn along the orbit normal, with zero obliquity.
- **Brightness.** Lighting is eye-adapted, as in Solar System descents. The light keeps the star's hue at the luminance of sunlight, so a red dwarf's planet is lit orange. The starlight relative to Earth's is shown as a number.
- **Siblings in the sky.** Sibling planets appear as disks when resolved. Otherwise they are points whose brightness is computed from reflected starlight: a Lambert sphere, with distances and phase angle from the orbits, on the stars' magnitude scale.

**Our own planets in star mode.** The Sun's eight planets are placed with JPL's approximate Keplerian elements (Standish), the same analytic model the Solar System view falls back on. Their mean colours and sizes come from the bundled catalogue. Visiting one hands over to the Solar System view, which has the full ephemerides, global maps and surface descents.

## Galaxies, nebulae and the Milky Way model (27 November 2026)

`scripts/prepare-deep-sky.py` (with `scripts/deep_sky_sources.py`, standard library only) builds `public/deep/galaxies.bin` + `galaxies.json` (about 1.4 MB gzipped) and `public/deep/nebulae.json` (about 100 kB gzipped). Tables were retrieved on 27 November 2026 through the VizieR and SIMBAD mirrors at the Harvard-Smithsonian CfA, plus the OpenNGC repository. They are cached in the ignored `.local/asset-source/deep`; `--refresh` downloads them again. Positions are heliocentric parsecs in the stars' engine axes.

**Galaxies (44,200).**
- **Local Volume (859):** Karachentsev, Makarov & Kaisina 2013, *Updated Nearby Galaxy Catalog* (VizieR J/AJ/145/101). Each galaxy keeps its catalogued distance and method: TRGB, Cepheids, Tully–Fisher, surface-brightness fluctuations, group membership, and so on. It also keeps its Holmberg diameter, inclination and absolute B magnitude. Milky Way satellites closer than 20 kpc are left out; they lie inside our Galaxy's model.
- **Beyond:** Huchra et al. 2012, *2MASS Redshift Survey* (VizieR J/ApJS/199/26, Ks ≤ 11.75). Galaxies matched within 20″ to Cosmicflows-4 (Tully et al. 2023, VizieR J/ApJ/944/94) get its distance. That is the group average when the group has at least two measured members (5,852 galaxies), otherwise the galaxy's own distance (5,681).
  - **Redshift distances (31,808 galaxies):** the rest use the Hubble law with H₀ = 74.6 km/s/Mpc, Cosmicflows-4's own scale (Planck's 67.4 would place them about 10% farther). Velocities are taken in the CMB frame (Planck 2018 dipole), and distances are comoving, to first order with q₀ = −0.53. Each galaxy's own motion (a few hundred km/s) shifts these by several Mpc, and stretches clusters along the line of sight.
  - **Left out:** 1,064 entries without a redshift and 33 too slow for the Hubble law. 161 duplicates of Local Volume galaxies only lend them their position angles.
- **Shapes:**
  - **Size, axis ratio and position angle:** from OpenNGC (M. Verga, CC BY-SA 4.0) where listed, otherwise from 2MASS (XSC position angles). The 2MASS K-band extent is scaled by 0.85, the median optical/K ratio of galaxies with both.
  - **Inclination:** from the axis ratio with HyperLEDA's type-dependent edge-on thickness (log r₀ = 0.43 + 0.053 T). Bulge-dominated galaxies can come out less tilted than they are.
  - **Orientation:** which side of a disk is nearer is not known, so one of the two orientations is drawn. Galaxies without a position angle are drawn at a stand-in angle, and the panel says so.
- **Brightness:** an estimate. The visual absolute magnitude comes from B (Local Volume) or Ks, with typical colours by Hubble type.
- **Resolved stars up close (illustrative, 28 December 2026):** when a galaxy grows past about 260 px in radius on screen, beyond what its face-on map can show, it breaks up into points. They are an illustrative sample of its brightest stars, drawn from the same model the glow is ray-marched from (`src/engine/deep/galaxyStarSample.ts`):
  - Disk positions follow the map's old-star, young-star and HII channels, with exponential heights; the bulge follows the volume's bulge profile.
  - Young stars are blue-white supergiants and giants with a few red supergiants; old stars are K and M giants; HII regions are drawn as pink glows.
  - Dust in the mid-plane dims stars by the map's dust channel.
  - 30,000 to 160,000 points by quality preset (30,000 on phones), built a slice per frame.
  - Fully resolved, the points carry half of the galaxy's estimated light and the glow gives up the same half, so the total brightness does not change.
  - No individual star of another galaxy comes from a catalogue, and no planet has been confirmed in another galaxy.
  - Closer still (within 1.5 radii), these points hand over to individually generated procedural stars; see *Procedural stars* below.

**Nebulae (1,671).**
- **Planetary nebulae (669):** Chornay & Walton 2021 (VizieR J/A+A/656/A110), Gaia EDR3 central-star distances. Only reliable matches of confirmed planetary nebulae with a distance are used.
- **HII regions (886):** Anderson et al. 2014, *WISE catalog of Galactic HII regions* (VizieR J/ApJS/212/1), known HII regions with maser-parallax or kinematic distances.
- **Supernova remnants (110):** Green 2025 (VizieR VII/297) for positions and sizes. Distances come from SIMBAD's literature list, preferring the most recent parallax-based value.
- **Named nebulae:** NGC, IC, Messier and Barnard objects from OpenNGC take the best available distance. The order of preference is a catalogue above, SIMBAD's most recent parallax, then OpenNGC's Gaia parallax, then WISE.
- **Curated distances:** a few well-known objects missing from those lists use their parent cloud's published distance, with the reference shown in the panel:
  - Orion B objects (Flame, IC 434, Horsehead): Kounkel et al. 2017;
  - the California and Coalsack clouds: Zucker et al. 2020;
  - the Pleiades nebulosity;
  - the Cygnus Loop: Fesen et al. 2018;
  - Vela: Dodson et al. 2003;
  - Kepler: Sankrit et al. 2016;
  - SN 1006: Winkler et al. 2003;
  - nebulae in the Large and Small Magellanic Clouds: Pietrzyński et al. 2019 and Graczyk et al. 2020.
- **Size:** the catalogued angular outline at the adopted distance.
- **Left out:** nebulae with no published distance (most dark and reflection nebulae).

**Milky Way model** (`src/data/deep/milkyWay.ts`).
- **Measured inputs:**
  - Sun–centre distance R₀ = 8.15 kpc and the log-periodic spiral arms with kinks: Reid et al. 2019, Table 2. Arms are drawn at full strength over their maser-measured azimuths, then extrapolated more faintly.
  - Sun's height 20.8 pc: Bennett & Bovy 2019.
  - Thin and thick disk scales, the 5 kpc bar at 27°, and the stellar mass: Bland-Hawthorn & Gerhard 2016.
  - Frame: the IAU Galactic pole and centre, rotated into the engine axes with the Hipparcos matrix.
- **Illustrative:** star clouds, dust filaments and HII knots.
- **Photographic sky:** within about 300 pc of the Sun the NASA SVS sky is shown; it fades out by 1.5 kpc, and the model fades in between 0.6 and 2.5 kpc.

**Rendering.**
- **Appearance is illustrative.** No galaxy or nebula is drawn from an image.
  - Galaxies use face-on archetype maps generated on the GPU (Sa–Sc, barred, irregular, S0) chosen by Hubble type, exponential disk heights, and closed-form truncated-isothermal bulges.
  - Nebulae use procedural interiors in approximate emission-line colours: Hα + [N II] red, [O III] teal, scattered blue.
- **Brightness:** galaxies and nebulae are drawn 5 magnitudes brighter than the eye sees them, like a long exposure. Far from every large galaxy, an automatic exposure brightens the view by up to 9 more magnitudes (shown in the caption). Surface brightness does not change with distance.
  - Close to or inside a galaxy the same exposure darkens instead (11 December 2026): from 1.6 radii, to −3 magnitudes at half a radius, to −5 (the eye's view, no long-exposure gain) deep in the bulge at 0.02 radii.
  - Before this, every line of sight through a disk saturated to white. The Milky Way counts only where its model is shown, so the view from the Sun is unchanged.
- **Not exact:** nebula brightness is illustrative; the catalogues give no uniform integrated photometry.

### Star clusters (27 November 2026)

`scripts/deep_sky_clusters.py` (run by `prepare-deep-sky.py`) writes `public/deep/clusters.json`: 4,004 open and 139 globular clusters, about 300 kB gzipped.
- **Open clusters:** Hunt & Reffert 2023 (VizieR J/A+A/673/A114), the Gaia DR3 all-sky catalogue. Only open clusters that pass the authors' quality cuts are kept: astrometric significance at least 5 and median CMD class at least 0.5; moving groups are left out. Distances are the maximum-likelihood values from members' parallaxes (16th–84th percentile). Ages, extinctions, radii and member counts come from the same catalogue.
- **Globular clusters:** the Harris catalogue (VizieR VII/202) supplies integrated magnitude, colour, metallicity, core and half-light radii and concentration. Distances are Gaia EDR3 parallaxes (Vasiliev & Baumgardt 2021, VizieR J/MNRAS/505/5978) where better than 5%, otherwise Harris's distance. The age is a typical 12.6 Gyr, assumed.
- **Names:** OpenNGC names (Messier numbers, common names) go to the nearest cluster centre within its half-member radius, one cluster per object. A short list adds popular names such as Pleiades, Hyades and Omega Centauri.

**Stars drawn for a cluster are a statistical sample, not the real members** (`src/engine/deep/clusterPopulation.ts`).
- **How many:** open clusters are scaled from their Gaia member count, taken as the stars brighter than V ≈ 18 at their distance and extinction. Globulars are scaled from their integrated magnitude. Both use the Kroupa (2001) initial mass function from 0.1 M☉.
- **Brightness and colour:** main-sequence stars follow textbook mass–luminosity and mass–radius relations, converted to V with the Torres (2010) bolometric correction.
- **Turnoff and giants:** the main-sequence lifetime is 10 Gyr × M^−2.5, which sets the turnoff mass. Stars up to 4% heavier are giants: a giant branch with dN/dL ∝ L^−1.6, the red clump, a blue horizontal branch for metal-poor globulars, or supergiants in young clusters. Heavier stars are remnants and are not drawn.
- **Positions:** Plummer profiles with the catalogued radii (globulars add a core component), truncated at the tidal radius.
- **Avoiding duplicates:** stars brighter than V = 7.5 from Earth are left out, because HYG already has them as the real stars (e.g. the Pleiades' bright members).
- **What is drawn:** each cluster's brightest sampled stars are always drawn; clusters seen up close get a deeper sample of up to 3,000 (open) or 20,000 (globular) stars. The unresolved rest of the light is a glow with the cluster's profile, on the stars' brightness scale (no long-exposure gain).

### Black holes (28 December 2026)

`scripts/prepare-black-holes.py` (standard library only) writes `public/deep/black-holes.json`, about 15 kB. Masses, distances, orbits, ring sizes and the jet's direction are constants in the script, each with its reference. The S-star table and the Gaia DR3 rows were retrieved on 28 December 2026 through the CfA VizieR mirror.

**Measured values.**
- **Sagittarius A\*:**
  - Mass 4.297 ± 0.042 million M☉ and distance 8,277 ± 34 pc: GRAVITY Collaboration 2022, A&A 657, L12.
  - Radio position: Reid & Brunthaler 2004, ApJ 616, 872.
  - Ring diameter 51.8 ± 2.3 µas: Event Horizon Telescope Collaboration 2022, ApJL 930, L12.
- **M87\*:**
  - Mass 6.5 ± 0.7 billion M☉ at 16.8 ± 0.8 Mpc, and ring diameter 42 ± 3 µas: Event Horizon Telescope Collaboration 2019, ApJL 875, L1 and L6.
  - Radio position: ICRF3 (Charlot et al. 2020, A&A 644, A159).
  - Jet direction: position angle 288° on the sky and 17° from the line of sight, on the side approaching us (Walker et al. 2018, ApJ 855, 128).
- **Stellar-mass black holes**, each with a star in orbit. Values are as printed in each paper:

  | Black hole | Mass (M☉) | Distance (pc) | Companion | Period | e | Source |
  | --- | ---: | ---: | --- | ---: | ---: | --- |
  | Gaia BH1 | 9.62 ± 0.18 | 477 ± 4 | G dwarf, 0.93 M☉, 5,850 K | 185.6 d | 0.451 | El-Badry et al. 2023, MNRAS 518, 1057 |
  | Gaia BH2 | 8.94 ± 0.34 | 1,160 ± 20 | red giant, 1.07 M☉, 4,604 K | 1,276.7 d | 0.518 | El-Badry et al. 2023, MNRAS 521, 4323 |
  | Gaia BH3 | 32.70 ± 0.82 | 590 | very metal-poor giant, 0.76 M☉, 5,212 K | 4,253.1 d | 0.729 | Gaia Collaboration (Panuzzo et al.) 2024, A&A 686, L2 |
  | Cygnus X-1 | 21.2 ± 2.2 | 2,220 ± 180 | HDE 226868, O9.7 Iab, 40.6 M☉, 31,100 K | 5.6 d | 0.019 | Miller-Jones et al. 2021, Science 371, 1046 |

  - The Gaia BHs were found from their companions' astrometric orbits, with radial velocities. Cygnus X-1's mass comes from its companion's orbit and light curve, at its radio-parallax distance.
  - Orbit orientations use the same sky convention as the S-stars. Cygnus X-1's inclination of 27.5° is entered as 152.5°, because its radio astrometry shows the orbit turning clockwise on the sky.
  - Positions are the companions' Gaia DR3 positions (Gaia Collaboration, Vallenari et al. 2023, A&A 674, A1; VizieR I/355/gaiadr3), one query per source.
  - The semi-major axis follows from Kepler's third law: a³ = (M_BH + M_companion) P², in AU, solar masses and years. Values are 1.40, 4.96, 16.55 and 0.244 AU, and a test checks them.
  - Apparent V comes from Gaia G and BP − RP (Riello et al. 2021, A&A 649, A3, the G − V polynomial). It includes dust.
- **S-stars:** 39 orbits around Sgr A\* from Gillessen et al. 2017, ApJ 837, 30 (VizieR J/ApJ/837/30, table 3).
  - Elements are on the sky plane: Ω is measured east of north, i > 90° means clockwise on the sky, and epochs are Julian years.
  - The table's one unbound orbit (S111, e > 1) is left out.

**Placement.**
- Sgr A\* is drawn at its measured distance in its radio direction. That puts it within 150 pc of the Milky Way model's centre (R₀ = 8.15 kpc from Reid et al. 2019).
- M87\* is drawn at the centre of M 87, at the galaxy's catalogued 16.2 Mpc (Cosmicflows-4 group distance), so that it stays inside its galaxy. The panel gives EHT's 16.8 Mpc, which the mass is tied to, and says where it is drawn.
- The stellar-mass black holes are drawn at their companions' Gaia positions and the measured distances.
  - Each companion moves on its orbit relative to the black hole. The black hole's own, smaller orbit about the centre of mass is not drawn.
  - The largest separation is 29 AU (Gaia BH3), 0.05″ from the Sun.
  - Gaia BH1–3's companions are placed along their orbits for the date from the published periastron times. These are Kepler orbits, not ephemerides.
  - Cygnus X-1's elements here have no periastron time, so its companion's place along the orbit is not tracked. The panel and caption say so.
  - HDE 226868 is also in the HYG star catalogue (HIP 98298), at the Hipparcos distance of 595 pc. That copy is removed (`SUPERSEDED_HIP` in `starCatalog.ts`), so the star is drawn once, at 2.22 kpc.
- Event horizon radius: Rs = 2GM/c², 2.953 km per solar mass. Predicted shadow diameter: 2√27 GM/(c²D). Both predicted shadows are within 5 µas of the imaged rings, which a test checks.

**Light bending** (`src/engine/deep/lensing.ts`, `src/engine/core/lensPass.ts`).
- **Computed:** the bending of light around a non-rotating (Schwarzschild) black hole of the measured mass, along exact light paths.
  - The deflection uses elliptic integrals in Carlson's form.
  - Tests check it against brute-force integration, the weak-field series and Bozza's strong-field limit.
  - A table of bending angles is rebuilt for the camera's distance in Schwarzschild radii. The final output pass applies it to each pixel of the finished frame, before tone mapping.
- **Approximations:**
  - The observer hovers in place, rather than orbiting or falling in.
  - Real black holes spin. Spin changes the shadow's size by a few per cent and makes it slightly lopsided.
  - Everything in view is treated as far behind the black hole, including stars close to it.
  - Light that would come from outside the frame is approximated by mirroring the frame at its edge.
  - Only the nearest black hole bends light. The pass switches off where the bending is under 0.1 pixel.
  - Bright stars' glare is capped near the black holes. Glare forms in the eye or camera after the light is bent, so bending it would smear it into false arcs.

**Glowing disks** (`src/engine/deep/accretionDisk.ts`, drawn in the same output pass). The black holes that are being fed have one: Sgr A\*, M87\* and Cygnus X-1. Gaia BH1–3 are dormant and have none. A button in the information panel hides the disks.
- **Computed:**
  - Each pixel's ray is followed along its exact Schwarzschild path to up to three crossings of the disk's plane. So the far side of the disk shows above and below the shadow, and again, thinner, near the photon ring.
  - The light is shifted by gravity and by the gas's circular Keplerian orbits: g = √(1 − 3/(2r)) / (1 − Ωλ), with Ω = √(1/(2r³)), in Schwarzschild radii.
  - Brightness goes as g⁴. The colour is that of a black body at the shifted temperature.
  - A table of ray paths (384 impact parameters × 512 swept angles, from infinity) is built once. Where the camera sits on each path is recomputed as it moves. Tests check the table against each ray's closest approach, its escape angle and the camera's own radius.
- **Illustrative:**
  - The disk itself. Sgr A\* and M87\* are fed by hot, thick, faint flows, which is what the EHT imaged in radio, not a bright thin disk. Cygnus X-1's disk shines mainly in X-rays.
  - Its extent, from the innermost stable orbit at 3 Rs out to 15 Rs, fading over the outer 30%.
  - Its temperatures, chosen for colour: 3,600 K at the peak for the supermassive black holes and 9,000 K for Cygnus X-1. The profile follows the standard thin disk, T ∝ [r⁻³(1 − √(3/r))]^¼.
  - Its brightness, and the streaks in its gas.
- **Orientations:**
  - M87\*: perpendicular to the jet, turning so that the spin points away from Earth (Event Horizon Telescope Collaboration 2019, ApJL 875, L5).
  - Sgr A\*: not measured. It is assumed to be tilted like the clockwise disk of young stars around it (i = 130°, Ω = 96°, Yelda et al. 2014, ApJ 783, 131).
  - Cygnus X-1: in the plane of the companion's orbit.

**M87's jet** (`src/engine/deep/blackHoleJet.ts`).
- **Measured:** its direction (above).
- **Modelled:** its width. It widens as a parabola (w ∝ z^0.58) out to about 2.5 × 10⁵ Rs, then as a cone (Asada & Nakamura 2012, ApJL 745, L28). It is drawn from 30 Rs to 5.4 kpc, which is 1.6 kpc on the sky.
- **Illustrative:** its brightness and colour, and the faint counter-jet.
  - It is dimmed within about 10⁵ Rs, so that the disk and shadow stay in view.
  - It is drawn within 3 Mpc of M87\*. Farther away it is under a few pixels long.
  - Like everything in view, the light bending treats it as behind the black hole.

**Companion stars** (`src/engine/deep/binaryCompanions.ts`).
- Up close, each is a limb-darkened sphere of its measured radius and temperature, with its orbit drawn as a line.
- Its brightness blends between two values. Close by it has its own brightness, from L = R²(T/5,772 K)⁴. From the Sun it has its measured apparent V, which includes dust.

**S-star appearance (estimated).**
- Each star's K magnitude, less A_K = 2.42 (Fritz et al. 2011) and the distance modulus, gives its absolute K magnitude.
- Early-type and unclassified stars are drawn as B stars (25,000 K, V − K = −0.8), and late-type stars as red giants (3,700 K, V − K = +3.8).
- Orbits are Kepler ellipses. They leave out the measured relativistic precession (about 12′ per orbit for S2, GRAVITY Collaboration 2020). They are measured orbits, not ephemerides.

**Illustrative stars around the black holes** (`src/engine/deep/coreStars.ts`). These are statistical samples, not real stars. They use the star-cluster population code (Kroupa IMF, about two stars per solar mass) in Dehnen density profiles.
- **Milky Way nuclear star cluster:**
  - 2.5 × 10⁷ M☉, scale radius 3 pc, inner cusp ρ ∝ r^−1.2, truncated at 25 pc, 10 Gyr old (Schödel et al. 2014; Gallego-Cano et al. 2018).
  - Plus 120 young stars of 15 M☉ and up, about 5 Myr old, between 0.03 and 0.5 pc (Lu et al. 2013 count about 100 O and Wolf–Rayet stars there).
- **M87's core:**
  - A cusp with ρ ∝ r^−1, 3 × 10¹¹ M☉ with a 1.5 kpc scale, sampled within 30 pc, 12.6 Gyr old.
  - It is chosen so that the black hole's sphere of influence (about 250 pc) holds roughly the black hole's own mass. It is not fitted to M87's light.
- **How many:** up to 6,000 (Low), 16,000 (Medium and Auto) or 32,000 (High) stars. They are built when the camera comes within 300 pc of Sgr A\* or 600 pc of M87\*, and released when it leaves.

### Pulsars (28 December 2026)

`scripts/prepare-pulsars.py` (standard library only) writes `public/deep/pulsars.json`, 768 kB (208 kB compressed). It loads with the other deep-sky files, and the star map works without it.

**Source.** The [ATNF Pulsar Catalogue](https://www.atnf.csiro.au/research/pulsar/psrcat/) version 2.9.0 (Manchester, Hobbs, Teoh & Hobbs 2005, AJ 129, 1993), retrieved on 28 December 2026.
- The script downloads the public package (`psrcat_pkg.tar.gz`, SHA-256 `55daa29f…6740c0`, full value in the output file) into the ignored `.local/asset-source/pulsars`. It reads `psrcat.db` from the archive without unpacking it, and nothing in the package is built or run.
- VizieR's copy of the catalogue (B/psr) is older, with 2,536 pulsars and TC93 distances, and is not used.

**Which pulsars (4,211 of 4,503).** Those with a measured spin and a distance.
- Left out: 63 with no spin, 74 with no distance, and 155 whose only distance is the YMW16 model's 25 kpc ceiling. That value means the dispersion measure exceeds all the free electrons the model's Galaxy holds along that line, so it is not a distance.
- Kinds: 3,166 radio pulsars, 841 millisecond pulsars (P < 30 ms with Ṗ under 10⁻¹⁶ or unmeasured), 156 rotating radio transients (RRAT), 31 radio-quiet pulsars (NRAD), 14 magnetars (TYPE AXP) and 3 thermal isolated neutron stars (XINS). Many magnetars have no dispersion measure and so no distance.
- 15 famous pulsars get a common name and a one-line note (`NOTABLE` in the script). Other names are the catalogue's own, including its `_P` suffix on 752 recent survey discoveries, which are mostly from FAST GPPS.

**Measured:**
- Position: the ecliptic coordinates from timing (ELONG/ELAT) where given, else RA/Dec (J2000). Three pulsars' RA/Dec are rounded to the arcminute, up to 10′ from their timing positions. For the rest the two agree to a median 0.14″. The positions are converted to heliocentric parsecs in the stars' axes.
- Spin frequency and its rate of change (F0, F1, or P0, P1 converted), the dispersion measure, the binary period and companion type, the number of glitches, associations (300 in globular clusters, 59 with supernova remnants, 19 with pulsar wind nebulae, 32 in the Magellanic Clouds, 1 in an open cluster), and pulsed high-energy emission.
- The fastest is PSR J1748-2446ad (716.36 turns a second); the slowest is PSR J0901-4046 (75.9 s).
- Pulse widths at 50% and 10% of the peak, W50 (2,817 pulsars) and W10 (2,047), in ms. The magnetic inclination α (MAGINC, 205 pulsars) and impact angle β (IMPANG), from fits of the rotating-vector model to the radio polarization.

**Spin axes from X-ray tori.** Twelve young pulsars' wind nebulae show a torus around the pulsar's equator. Ng & Romani 2008 (ApJ 673, 411, Table 2) fitted each one's axis: its position angle on the sky Ψ (north through east) and its inclination ζ to our line of sight. The Crab Pulsar's is 124.0°, 61.3° (inner torus) and the Vela Pulsar's 130.6°, 63.6°. These are constants in the script (`TORUS_AXES`, written as `axis`). A torus fit doesn't say which end of the axis tilts toward us; the end at Ψ is drawn tilted toward us, which is one of the two mirror images.

**Distances: mostly estimates.** The script uses the catalogue's own best-estimate rule (psrcat's `defineDistance`):
- an independent distance (from an association, HI absorption or similar) if there is one: 481 pulsars;
- else the parallax, if it is significant at 3σ: 50;
- else the distance from the dispersion measure in the YMW16 electron-density model (Yao, Manchester & Wang 2017, ApJ 835, 29): 3,674. This is moved inside the independent limits where those exist (6 more).
- Model distances can be badly off for individual pulsars, sometimes by a factor of two or more. The panel and caption say which kind each distance is, and give the independent limits and the parallax where there are any. The median is 4.5 kpc; the farthest pulsars are in the Magellanic Clouds, 50–60 kpc away.

**Estimated from the spin** (`src/data/deep/pulsars.ts`), for a spinning magnetic dipole with moment of inertia I = 10⁴⁵ g cm²:
- Characteristic age τ = P / 2Ṗ. It overestimates the true age of young pulsars that were born spinning slowly.
- Surface field B = 3.2 × 10¹⁹ √(PṖ) G, compared with Earth's 0.5 G.
- Spin-down power Ė = 4π² I Ṗ / P³, given in solar luminosities.
- Light-cylinder radius R_LC = cP / 2π.
- Tests check these for the Crab Pulsar: 1,257 yr, 3.8 × 10¹² G, 1.2 × 10⁵ L☉ and 1,593 km.

**Beam geometry** (`src/data/deep/pulsarGeometry.ts`).
- Angles. α is the angle between the magnetic and spin axes, ζ the angle between the spin axis and our line of sight, and β = ζ − α the closest a magnetic pole comes to our line of sight. α is the measured MAGINC where there is one, else 45°. β is the measured IMPANG, else 0, so that the beam reaches us, as it must for us to see the pulses. Published angles may refer to either pole (α near 180°); the pole that passes nearer to us is used. For the 12 torus pulsars ζ is the torus inclination.
- Width. The beam's half-width ρ is set by the last open field lines at the emission height r: ρ = θ + atan(½ tan θ), with sin²θ = r/R_LC (about 1.5 √(r/R_LC) for narrow beams).
  - Most pulsars (3,409): r is fitted so that ρ follows Rankin's empirical ρ = 5.4° P^−½ (Rankin 1993, ApJ 405, 285). That is about 190 km from the centre for every pulsar.
  - Fast pulsars (592), mostly millisecond pulsars: r is capped at half the light cylinder, so ρ ≤ 71.6°.
  - Where α, ζ and W10 are all known (190 pulsars): ρ comes from the pulse width instead, cos ρ = cos α cos ζ + sin α sin ζ cos(W10/2) (Gil, Gronkowski & Rudnicki 1984, A&A 132, 312).
  - For 8 pulsars the published angles give a beam that cannot reach us. ρ is widened until it just does, and the panel says so.
- Pulsars the catalogue marks as radio-quiet (NRAD) pulse only in X-rays or gamma rays. They get a radio beam that misses us by 10°. Thermal neutron stars and radio-quiet magnetars get no radio beam.
- The polar caps, the footprints of the open field lines, have θ_pc = asin √(R/R_LC). That is 0.1°–25° across the catalogue (median 1.3°; Crab Pulsar 5.0°, PSR J0437-4715 12°).
- Tests check the beam formulas, that every beam that should reach us does, and the Crab and Vela Pulsars' torus axes.

**Close-up** (`src/engine/deep/pulsarBeacon.ts`, with `neutronStar.ts`, `pulsarMagnetosphere.ts` and `pulsarBeams.ts`). It is drawn in km, centred on the star.
- Framing. The view scale is 8 emission radii for a pulsar with a radio beam (about 1,500 km for most), else 25 star radii (300 km). The close-up is built within 2 × 10⁴ view scales of the camera and released beyond 1.5 times that. The camera arrives at 2 view scales (about 3,000 km for most) and can come within 24 km of the centre. The focused pulsar's diamond marker is hidden within 30 view scales.
- The star is a 12 km sphere, a typical measured radius (NICER and gravitational-wave measurements give about 11–14 km). Its mass is taken as 1.4 M☉ (Schwarzschild radius 4.1 km).
- Light bending. Each pixel's light path is traced back to the surface with the exact Schwarzschild paths the black holes use (`src/engine/deep/lensing.ts`), from a 65-entry table rebuilt as the camera moves. From afar the star looks 14.8 km in radius, R/√(1 − Rs/R), and 75.5% of its surface is in view at once, including part of the far side. Tests check both.
- Surface. At 10⁵–10⁶ K a black body's visible light is far into the Rayleigh–Jeans tail, where every temperature has the same blue-white colour; the surface is drawn in that colour (60,000 K, the hottest the colour routine takes). Its brightness is scaled for display.
- Illustrative surface detail:
  - limb darkening;
  - warmer magnetic poles, with T⁴ ∝ cos²Θ + 0.06 sin²Θ, where Θ is the field's tilt from the vertical (heat flows along the field; Greenstein & Hartke 1983, ApJ 271, 283);
  - brighter polar caps, by a factor that depends on the kind and is strongest for millisecond pulsars, whose hot caps NICER measures;
  - a broader 20° hot spot on magnetars.
- Field lines. Dipole lines r = L sin²θ about the magnetic axis, in 6 planes. Closed lines run from L = 1.6 R out to the last closed line, which touches the light cylinder, and open lines leave the polar caps. Where the light cylinder lies beyond 8 view scales, the lines stop there (RX J1856.5-3754's light cylinder is 340,000 km out). A static dipole is the standard picture well inside the light cylinder; near and beyond it the real field is swept back into the pulsar wind, which is not drawn. The lines are faint guides. They fade where the field is weaker and near the magnetic axis, and their opacity is scaled with the framing so every close-up looks alike.
- Radio beams, in false colour since radio is invisible. Each is ray-marched through the cone (32 steps a pixel on High and Auto, 20 on Medium and on phones at Auto, 12 on Low) of half-width ρ from each magnetic pole. Its brightness peaks at the emission height and falls off beyond it, over 30 emission radii. The star's light-bent disk hides what is behind it.
- Illustrative beam structure:
  - a core and a ring (Rankin's core and conal components);
  - 16 sub-beams in a ring around the magnetic axis (the "carousel" of Ruderman & Sutherland 1975, ApJ 196, 51, mapped by Deshpande & Rankin 1999, ApJ 524, 1008).
- Which way the spin axis points around our line of sight is known only for the 12 torus pulsars. For the rest it is set by a hash of the pulsar's place in the file, so it stays the same between visits.
- The beams turn at the measured rate up to 2 turns a second. Faster pulsars are slowed by the power of ten that brings them below that, and the caption says so (the Crab Pulsar turns 100 times slower than measured).
- The spin axis is a faint dashed line, and the light cylinder a dashed ring where it lies within 6 view scales.

**Binary orbits** (`src/data/deep/pulsarOrbit.ts`, drawn by `src/engine/deep/binaryOrbit.ts`). 572 of the 577 binary pulsars have timing elements, which `binary_orbit` in the script writes: the orbital period PB (to 12 significant figures), the pulsar's projected semi-major axis A1 = a₁ sin i / c (light-seconds), and the eccentricity, longitude of periastron and epoch of periastron (ECC, OM, T0).
- Orbits timed with the ELL1 parameters are converted: e = √(EPS1² + EPS2²), ω = atan2(EPS1, EPS2), T0 = TASC + (ω / 360°) PB.
- Also kept where measured: the change of period PBDOT (95 pulsars; values above 10⁻⁷ are in units of 10⁻¹², as in the catalogue), the periastron advance OMDOT (77), the inclination KIN or SINI (41), the ascending node's position angle KOM (6) and the companion mass M2 (82). 447 orbits have an epoch; the rest are placed from J2000.0 and the panel says their phase is unknown.
- Masses. The pulsar is taken as 1.4 M☉. The mass function f = 4π² x³ / (T☉ P²) (T☉ = G M☉ / c³ = 4.925490947 µs) sets the companion's mass, unless M2 is measured or, for a neutron-star companion, the periastron advance gives the total mass through general relativity: M = (ω̇ (1 − e²) / 3)^{3/2} (P / 2π)^{5/2} / T☉. Hulse–Taylor: 2.83 M☉ in all, companion 1.43 M☉.
- Inclination: measured, else fixed by the mass function when both masses are known, else 60°, the median for randomly oriented orbits. More than 400 orbits use 60°, and the panel says so.
- Merger time, for neutron-star and white-dwarf companions, shown where it is shorter than the age of the Universe: Peters (1964), with Mandel's (2021, RNAAS 5, 223) eccentricity fit, T = T_c (1 − e²)^{7/2} (1 + 0.27 e¹⁰ + 0.33 e²⁰ + 0.2 e¹⁰⁰⁰). The Hulse–Taylor pulsar merges in about 300 million years and the Double Pulsar in 88 million; tests check both against the published values.
- Positions follow a Keplerian ellipse whose periastron advances and period changes at the measured rates, at the star map's clock. As in timing, the pulsar's distance along our line of sight is r sin(ω + ν) sin i. Extrapolating the phase from the epoch is exact only for orbits as steady as their timing model; black-widow orbits wander by seconds to minutes. This is not an ephemeris.
- The orbit is drawn in the pulsar's frame. The pulsar stays at its catalogue position; the centre of mass and the companion move around it, which on screen looks the same as both orbiting the centre of mass. The ascending node's position angle is measured for 6 pulsars; for the rest it is set by a hash of the pulsar's place in the file, like the spin axis.
- **See its orbit** pulls back to 2.6 times the widest separation, 35° above the orbit's plane (the Double Pulsar's orbit is edge-on from Earth). The close-up and the orbits are built within 400 separations of the camera, and the pulsar's marker is hidden within 12.
- Illustrative companions. Sizes: 12 km for a neutron star, Nauenberg's (1972) mass–radius relation for a white dwarf, the Roche lobe (Eggleton 1983) for an ultra-light black-widow companion, which nearly fills it, R⊕ (M / M⊕)^0.27 for a planet, and R☉ M^0.8 (M^0.57 above a solar mass) for a main-sequence star. Colours are black bodies: 9,000 K for white dwarfs, 5,770 K √M for main-sequence stars, and 6,500 K by day and 3,000 K by night for black-widow companions, whose sides facing the pulsar are heated by its wind. Planets are grey, lit by the pulsar. A companion too small to see is a point of light, which fades as its disk grows past a few pixels.

**Markers.** The 4,211 diamonds, coloured by kind, are drawn only after "Mark all pulsars" in a pulsar's panel, or the Pulsars button in the menu. A selected or focused pulsar is always drawn. Up to 10 are labelled: the selection and focus first, then famous pulsars, then the nearest. A label is skipped if its marker is within 110 px across and 16 px up or down of one already labelled, so names don't overprint. A click within 5 px of a pulsar or black-hole marker picks it ahead of the stars around it.

## The cosmic web (29 December 2026)

`scripts/prepare-cosmic-web.py` (numpy; run as `python -P -E scripts/prepare-cosmic-web.py <download-dir>`) writes `public/deep/web-nearby.bin` (5.4 MB), `web-boss.bin` (9.6 MB) and `web-model.bin` (6.1 MB). The file layouts are documented in the script; `src/data/deep/cosmicWeb.ts` parses them and loads them through `CelestialService.getCatalogueFile`. The tables were downloaded on 29 December 2026: the first two from the VizieR mirror at the Harvard-Smithsonian CfA, the BOSS files from data.sdss.org. The script also reads the 2MRS table cached by `prepare-deep-sky.py`, so that galaxies already drawn individually are not drawn twice.

**Distances.** All distances are comoving, on Cosmicflows-4's scale: H₀ = 74.6 km/s/Mpc, flat ΛCDM with Ωm = 0.315 (`src/engine/deep/cosmology.ts` holds the same model). Redshifts are moved into the CMB frame with the Planck 2018 dipole: 369.82 km/s toward l = 264.021°, b = 48.253°, using (1 + z_cmb) = (1 + z_helio)(1 + v·n/c). Positions are heliocentric parsecs in the star map's engine axes: J2000 ecliptic (x, z, −y).

**Measured galaxies (1,872,595).**
- **SDSS main galaxy sample:** Tempel et al. 2017, A&A 602, A100 (VizieR J/A+A/602/A100, 584,449 galaxies, z ≤ 0.2).
  - Their distances suppress the fingers of god (cluster galaxies' motions stretching them along the line of sight). They are on Planck's H₀ = 67.8, so they are rescaled by 67.8/74.6, and their absolute magnitudes shift by +5 log₁₀(74.6/67.8).
  - V comes from g and r by Jester et al. 2005 (V = r + 0.44(g − r) − 0.02, B − V = 0.98(g − r) + 0.22).
  - 8,926 that are also 2MRS galaxies (within 10″, distance ratio below 1.3) are dropped.
- **6dF Galaxy Survey DR3:** Jones et al. 2009, MNRAS 399, 683 (VizieR VII/259). Only redshifts of quality 3–4 with cz > 600 km/s are used.
  - The 2,276 entries beyond z = 0.2 are dropped: the survey's galaxies have a median z of 0.05, and those few are mostly quasars and AGN.
  - V ≈ rF + 0.38(bJ − rF) − A_V, at the luminosity distance; no K-correction.
  - 19,349 matches with 2MRS or SDSS are dropped, leaving 102,673.
- **BOSS DR12 LOWZ + CMASS:** Reid et al. 2016, MNRAS 455, 1553 (`galaxy_DR12v5_CMASSLOWZTOT_North/South`), 0.15 < z < 0.7.
  - m_i is the i-band model magnitude less Galactic extinction. M_V = m_i − DM − z + 0.9: rest-frame V − i ≈ 0.9 for these luminous red galaxies, and an i-band K-correction of about z (Blanton & Roweis 2007). Both are approximate; the median M_V is −22.5.
  - 26,637 matches with the SDSS main sample (5″, ratio below 1.2) are dropped.
- **Brightness:** each galaxy keeps its own luminosity; nothing corrects for incompleteness. The surveys are flux-limited, so far away they record only luminous galaxies, and the map shows exactly that.
- **Storage:** each file is cut into cubes on the Sun's lattice, 128 Mpc for SDSS and 6dF (720 cells) and 192 Mpc for BOSS (2,670 cells). Galaxies are stored cube by cube, brightest first within each.
  - Positions are 16-bit, in units of 23 kpc (SDSS and 6dF) or 71 kpc (BOSS).
  - Magnitudes are in steps of 0.08 mag, and B − V in 32 steps from 0.2 to 1.2.

**The inferred model (illustrative).** One periodic box, 1,024 Mpc across, with 256³ particles.
- **Initial conditions:** a Gaussian density field with the linear ΛCDM spectrum, using the Eisenstein & Hu 1998 no-wiggle transfer function and Planck 2018 parameters: h = 0.674, Ωb = 0.0493, σ8 = 0.811, ns = 0.965. The realisation's σ8 is 0.815.
- **Growth:** particles are moved with the truncated Zel'dovich approximation (Gaussian truncation at 4 Mpc, Ψ_k = i k δ_k / k²); the rms displacement is 13.2 Mpc.
- **Which particles are galaxies:** 499,712 are chosen with probability (1 + δ₈)^0.6, δ₈ being the density smoothed over 8 Mpc. The exponent was calibrated so that the chosen galaxies' clustering, σ8,g = 1.1, matches SDSS galaxies of the same number density (Zehavi et al. 2011, bias ≈ 1.35).
- **Luminosities:** a Schechter function with α = −1.05 and M*_V = −20.88 (Blanton et al. 2003, on this H₀), normalised to the V-band luminosity density measured here from Tempel et al.'s sample with their completeness weights (j_V = 1.14 × 10⁸ L☉/Mpc³; φ* = 5.85 × 10⁻³ Mpc⁻³). The box holds the galaxies brighter than 1.63 L* (M_V < −21.41), dealt brightest first along a random order.
- **Colours:** tied to density (B − V from 0.5 to 0.95), illustrative.
- **Where it is shown:** only where no survey measured the galaxies, from 300 Mpc to z = 1 (3,073 Mpc).
  - A 180 × 90 equal-area sky map records, per cell, how deep the surveys reach. That is the depth at which a survey becomes sparser than the model: SDSS 690 Mpc, 6dF 330 Mpc. It also records BOSS's shell, 636–2,297 Mpc.
  - 58% of the sky is measured beyond 300 Mpc, 26% by BOSS. Edges are softened over 40 Mpc.
  - Unsurveyed space within 300 Mpc, including the Zone of Avoidance, is left empty.
- **Tiling:** the box is tiled on the Sun's lattice. Each copy is turned by one of the cube's 48 symmetries, chosen by a hash (the Sun's copy is unturned), so the repeats do not line up.
- **Ageing with distance:** each particle's displacement is scaled by the linear growth factor D(z) at its distance from the Sun (Heath 1977), so farther structure is younger and less clumped.
- **Second order:** the box is also stored in 8 × 8 × 8 sub-cells of 128 Mpc, brightest first within each, for drawing the copies near the camera.

**Brightness.** Photometry is the catalogued galaxies' (`GalaxyField`). Each galaxy is dimmed by (1 + z)², z being its redshift from the Sun, so from the Sun its flux is that of its luminosity distance. Elsewhere, galaxies keep the dimming they have as seen from Earth: the layer as a whole is Earth's view of the past.
- **Drawing:** a few times a second, `src/engine/deep/cosmicWebPlan.ts` works out, per cube in view, how many of its galaxies are bright enough to draw at their nearest point to the camera. It raises the limit (as a shorter exposure would) until the plan fits the quality budget.
- **Glow:** the light of the rest is carried by a fixed number of glow points per screen pixel, shared among the cubes by their missing flux. Each is a sharp Gaussian (σ = 1 px, 5 px wide) carrying its share of the missing light exactly. Until 31 December 2026 they were soft Gaussians (σ = 2 px, 11 px wide) at two-fifths to half the density, and with the whole web in view they looked out of focus.

**Checks.** The preparation script refuses to write a model whose σ8,g is off by more than 0.15. Tests check:
- comoving distances (z = 1 at 3,073 Mpc) and the growth factor (D(1) = 0.607);
- the planner's flux limit, budget and glow sharing;
- the file parsers;
- that the bundled files are stored brightest first per cube, with the second order a permutation.

**Limits:**
- Redshift-space distances move each galaxy by its peculiar velocity: up to several Mpc, more in clusters, except in Tempel et al.'s corrected sample.
- The model's spectrum shape is Planck's (h = 0.674), while distances are on the Cosmicflows-4 scale (h = 0.746): a scale mismatch of 10%.
- The Zel'dovich approximation does not form compact clusters, and the tiling repeats every 1,024 Mpc.
- The V conversions are approximate, and there are no K-corrections for SDSS or 6dF.

## Procedural stars (illustrative, 29 December 2026)

The HYG catalogue holds 113,331 stars, almost all within a few hundred parsecs of the Sun; the Milky Way has a few hundred billion. Away from the Sun, and inside other galaxies, the explorer fills the sky with **procedural stars**: generated, not observed. None is a catalogued star, and none should be taken as the position, kind or name of a real one. They follow the same model each galaxy's glow is drawn from, so they lie along its arms, bar and bulge (`src/engine/stars/procedural/`).

**What is generated, and from what.**
- **Where stars are.** Number densities per galaxy come from the face-on map its glow is rendered from, evaluated at each point rather than read from the baked texture so every device makes the same stars (`atlasTexel` and `milkyWayTexel` in `src/engine/deep/galaxyMapBake.ts`), with exponential disk heights and the volumes' bulge profile.
  - The Milky Way is normalised to 0.1 stars per pc³ in the mid-plane near the Sun (main-sequence stars and white dwarfs; Reid et al. 2002, AJ 124, 2721). Of these, 12% are thick disk (Jurić et al. 2008, ApJ 673, 864), and 5% of the thin disk is younger than 0.5 Gyr. Scale heights are 100, 300 and 900 pc for young, thin and thick disk; the bar/bulge holds about 4 × 10¹⁰ stars (Bland-Hawthorn & Gerhard 2016, ARA&A 54, 529) in a boxy profile of semi-axes 1.6 × 0.7 × 0.5 kpc.
  - Other galaxies are normalised so that their stars' total light equals the galaxy's estimated visual luminosity (see *Brightness* above), split into bulge, disk and young disk (15% of the disk light) by the same model as the glow. Elliptical and spheroidal galaxies have only a spheroid.
- **What kind of star.** Each disk, thick disk and bulge has its own population: the Kroupa (2001, MNRAS 322, 231) initial mass function, constant star formation over the component's ages (young 0–0.5 Gyr, thin disk 0.5–10, thick disk 10–12, bulge 8–12), and simple evolution: main sequence, a giant phase (red-giant branch, red clump, asymptotic giant branch), supergiants, and white dwarfs from the Kalirai et al. (2008, ApJ 676, 594) initial–final mass relation. Absolute V magnitudes use the Torres (2010, AJ 140, 1158) bolometric correction. Binaries, variability, rotation and stellar remnants other than white dwarfs are not modelled; metallicity is drawn only when a star is picked (see *Metallicity* below).
- **Dust.** A uniform slab in each disk dims and reddens procedural stars along the line of sight: about 1 mag/kpc in the Milky Way's plane, 100 pc thick. The real dust is patchy; this is an average.

**How they are generated.** Space is divided into an octree of cubes, 4,096 pc on a side at the top and halved at each of 16 levels. Each level holds the stars of one band of absolute magnitude, 1.505 mag wide (a factor of two in the distance at which a star shows), from M_V −8 at the top to about +16 at the bottom: the brighter a star, the larger the cube it is stored in, and the farther away its cube is loaded. A cube is loaded only when the brightest star its level could hold would be visible from the camera, one magnitude past the current limit (to V = 9 at most). Its star count is a Poisson draw from the model's expected number, and every star in it is drawn from a random-number stream seeded by a hash of the galaxy, level and cube. Cubes are therefore never stored: leaving and coming back regenerates exactly the same stars, with the same names. This scheme (a magnitude-banded octree, regenerated deterministically on demand) is a common approach in procedural universe engines; the code, model and naming here are this project's own.
- **Names.** "UC" followed by a letter for the level, six characters from the cube's hash and the star's number in it, for example UC G-048V1J-28. They are labels for revisiting, not designations.
- **No duplicates of real stars.** In the Milky Way a generated star is dropped if it lies within 20 pc of the Sun, or would be brighter seen from the Sun than the real stars are complete to: V = 8 with the HYG catalogue alone, and V = 9, 10 or 11 as the Gaia DR3 tiers load (next section). Seen from the Sun the procedural stars therefore add nothing visible; they appear as the explorer moves away.
- **Metallicity.** A picked procedural star gets an [Fe/H] drawn for its population and place, from its own random stream so it is the same every visit: thin disk −0.05 at the Sun's radius with σ 0.2 (Casagrande et al. 2011, A&A 530, A138) and a gradient of −0.06 dex/kpc (Hayden et al. 2014, AJ 147, 116; Genovali et al. 2014, A&A 566, A37), held within −0.8 to +0.35; young thin disk the same with σ 0.1; thick disk −0.5, σ 0.25 (Bensby et al. 2014, A&A 562, A71); bulge 0.0, σ 0.35 (Zoccali et al. 2017, A&A 599, A12). Other galaxies take the same pattern, shifted to their mean from the stellar mass–metallicity relation [Fe/H] = −1.69 + 0.30 log₁₀(M★/10⁶ M☉) (Kirby et al. 2013, ApJ 779, 102), with M★ from their V light at a mass-to-light ratio of 2, and the gradient scaled by their size (`src/engine/stars/procedural/metallicity.ts`).
- **Budget.** At most 196,608 procedural stars are resident on High, 131,072 on Medium and Auto, and 65,536 on Low and phones. Cubes whose stars would look brightest are loaded first, until 85% of that is planned, within 3 ms a frame (2 ms on phones), and the sky is complete down to the magnitude the planning reached. The stellar populations (about 14 ms each) are built one per frame at start-up.
- **Check against the real sky.** Seen from 1 kpc from the Sun, the model gives 8,300 stars brighter than V = 6.5 (the real sky from Earth has about 9,000) and 26,600 brighter than 7.5 (about 25,000). A test keeps this within 4,000–18,000 for V < 6.5.

**Selecting one.** A click picks the nearest bright procedural star as it does a catalogue star. The picked star is copied into one of 32 slots reserved after the catalogue, so it can be selected, flown to and given **imagined planets**, seeded by its address in the octree so they are the same on every visit. Its panel says it is procedural, gives its modelled kind, temperature, luminosity, radius, mass, age and population, and names the galaxy. Procedural stars are not in search, not in the star counts, and have no shareable link of their own (a shared view opens the star map).

**What this is not.** It is not a census and not a prediction of any real star: the positions, kinds and names are illustrative. Only the overall numbers and kinds of stars, and where they cluster, follow published measurements.

## Gaia DR3 stars (29 December 2026)

Where measured stars exist, they come first. **811,211 stars** from ESA's Gaia Data Release 3 fill the Milky Way's cells alongside HYG: every Gaia star brighter than V = 11 that HYG does not already hold.

**Query.** `gaiadr3.gaia_source` joined to the geometric distances of Bailer-Jones et al. 2021 (AJ 161, 147; `external.gaiaedr3_distance`) and the Hipparcos-2 cross-match (`gaiadr3.hipparcos2_best_neighbour`), for G < 11. It was run on the ESA Gaia archive (https://gea.esac.esa.int/archive/) on 29 December 2026, as 28 asynchronous ADQL jobs over source_id ranges, each under the archive's 50,000-row limit. The query text is in `scripts/prepare-gaia.py`. That gave 1,236,322 rows (10,918 G < 11 sources have no Bailer-Jones distance and are not included). The 28 CSV files have a combined SHA-256 of b1118cb6d1fa0705816fdb5875932879a910386475c71b0751b5d807f310247c.

**Selection** (`scripts/prepare-gaia.py`):
- **V.** V is computed from G and BP−RP with Riello et al. 2021 (A&A 649, A3, table C.2; valid for BP−RP −0.5 to 2.75, σ 0.03 mag). Past 2.75 it is continued along its slope, an extrapolation for the reddest dwarfs. 757 stars with no colour are given V = G. Stars are kept to V < 11; 312,960 red stars with G < 11 but V ≥ 11 are left to the procedural stars.
- **Stars HYG already holds are left out:**
  - 96,656 with a Hipparcos match;
  - 2,811 within 80 pc that match a HYG star within 60″ (240″ inside 25 pc, for proper motion between J2000 and J2016), with distances within 60% and V within 1 mag;
  - 12,319 brighter than V 9.5 within 30″ of a HYG star with V within 0.75 mag. These are Hipparcos stars the best-neighbour table misses, often saturated or double.
- **Exoplanet hosts left out.** 365 exoplanet hosts the star map places from the NASA Exoplanet Archive are dropped (within 10″ and 30% in distance).
- **What remains.** About ten stars brighter than G 5 remain without a Hipparcos match. They are mostly resolved companions in bright doubles (γ² And, θ² Eri, the components of β Mus), plus a few large-amplitude variables.
- **Temperatures.** 496,490 stars use GSP-Phot `teff_gspphot`. For the 313,964 without one, the temperature is the median GSP-Phot temperature of stars of the same dereddened colour: a calibration from 713,996 stars, in 0.05-mag bins of BP−RP − E(BP−RP), with E from GSP-Phot or else this explorer's dust slab and E(BP−RP)/A_V = 0.413 (Wang & Chen 2019, ApJ 877, 116). Such stars are flagged in the panel.

**Files** (`public/stars/`):

| File | Stars | Size | SHA-256 |
| --- | --- | --- | --- |
| `gaia-dr3-v9.bin` (V < 9) | 47,419 | 521,641 bytes | 584f44e7b1162a683d2dcd1a891ba5e006dbbd0527eb1934d25edf5c932d2bd0 |
| `gaia-dr3-v10.bin` (9 ≤ V < 10) | 200,869 | 2,209,591 bytes | 5580ef2f06b16122b58bc56f104d0ac94f665f7e0dd4dcded52f71b59a2facdd |
| `gaia-dr3-v11.bin` (10 ≤ V < 11) | 562,923 | 6,192,185 bytes | c8ad7c665640d9897f2573610a6606ce6a70e04bab05b235c2deecfa6938172a |
| `gaia-dr3-v9-ids.bin` | 47,419 | 758,736 bytes | 1fb5ae874bb095bb189e3c71a87624194b406db27ef5b6477b1b99a3392bff9d |
| `gaia-dr3-v10-ids.bin` | 200,869 | 3,213,936 bytes | 27689cbc83a2759e2fbe541c63c424bafbba8634cfed28817e5240a4f7f2b731 |
| `gaia-dr3-v11-ids.bin` | 562,923 | 9,006,800 bytes | 6a641fa224709a276793be46a7bbea010631520f292292758247d602c28a4a07 |

- **Star files.** Each star takes 11 bytes:
  - ICRS RA and Dec at epoch J2016.0, to about 20″;
  - the log of the Bailer-Jones median distance, to 0.02%;
  - G to 0.05 mag and BP−RP to 0.025 mag;
  - Teff, to about 1.3%;
  - [M/H], to 0.025 dex;
  - flags: RUWE > 1.4, and Teff estimated from colour.
- **Identifier files.** These hold the 64-bit source_id, the 16th–84th percentile distances, and exact G and BP−RP (16 bytes per star). The explorer reads one record by HTTP range request when a star is selected, so it never downloads the whole file.

**How they are used.**
- **Loading.** The V < 9 tier loads once the star map has started. The other two load once the camera is more than 10 pc from the Sun (on phones only the 9–10 tier, to limit memory). Each tier is decoded and sorted in steps between frames.
- **Placement.** Each star goes into the procedural octree cell for its position and absolute-magnitude band. The absolute magnitude is V − 5 log₁₀(d/10 pc), less the explorer's dust between the Sun and the star, so the star appears at its measured V from the Sun and dims and reddens correctly from anywhere else.
- **No double counting.** Procedural stars are generated only where they would be fainter, seen from the Sun, than the loaded tiers are complete to.
- **Selecting a star.** A Gaia star can be selected, flown to and given imagined planets like any other. Its panel lists the measured values (Gaia DR3 designation, distance with bounds, G, BP−RP, GSP-Phot temperature and [M/H]) apart from the estimates (V, absolute magnitude, luminosity and radius). Gaia stars are not in search.

**Limits.**
- **Epoch and motion.** Positions are at epoch J2016.0, and Gaia stars do not move with the time control; HYG stars do.
- **Distances.** Bailer-Jones distances depend on a prior beyond a few kiloparsecs and for poor parallaxes; their bounds are shown.
- **Dust.** The model's dust is a smooth slab, not the real patchy dust. A star behind a dark cloud is therefore given an absolute magnitude that is too faint.
- **GSP-Phot values.** GSP-Phot temperatures and metallicities have known systematic errors (Andrae et al. 2023, A&A 674, A27).

**Credit.** This work has made use of data from the European Space Agency (ESA) mission *Gaia* (https://www.cosmos.esa.int/gaia), processed by the *Gaia* Data Processing and Analysis Consortium (DPAC, https://www.cosmos.esa.int/web/gaia/dpac/consortium). Funding for the DPAC has been provided by national institutions, in particular the institutions participating in the *Gaia* Multilateral Agreement. Gaia Collaboration, Vallenari et al. 2023, A&A 674, A1.

**Metallicity and imagined planets.**
- **The relations.** Giant planets around metal-rich stars are far commoner. In the imagined systems, giant-planet odds scale as 10^(1.2 [Fe/H]) (Johnson et al. 2010, PASP 122, 905) and hot-Jupiter odds as 10^(2 [Fe/H]) (Fischer & Valenti 2005, ApJ 622, 1102). Both are normalised so the solar-neighbourhood field (mean −0.05, σ 0.2) averages the rates used before. Small planets do not depend on it (Buchhave et al. 2012, Nature 486, 375).
- **Where [Fe/H] comes from:**
  - Gaia stars: their GSP-Phot [M/H], pulled toward the field mean by σ_field² / (σ_field² + 0.25²) for its errors;
  - procedural stars: the drawn value above;
  - HYG stars: none (field-average odds).
