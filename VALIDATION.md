# Validation record

## 25 November 2026: moving Earth observation from the ISS

The user screenshot showed the Cupola repeatedly over the same African terrain. The ISS visit now runs its own illustrative 400 km circular orbit at 51.6° inclination. Earth-fixed longitude includes sidereal rotation, giving a west-shifting ground track over successive revolutions; station-relative sunlight and Earth occultation follow the same orbital phase. Play/pause, 1×–1200× speed, a phase scrubber, previous/next orbit, and jumps to nearby modeled daylight passes let the viewer move to different regions. Geography readout is throttled to twice per second rather than updating React each frame. Unit tests cover period, latitude limits, westward shift, nadir geography, and daylight passes across every named region. Headless Chrome confirmed the Cupola moving from Africa to Sahara, a jump to daylight over Australia (around 20°S, 134°E in one run), Pause holding the geographic readout, and Next orbit changing it. This is a historical cloud-free mosaic and a modeled route, not live ISS tracking, current weather, or a TLE propagation. `npm run typecheck`, `npm run lint`, `npm test -- --maxWorkers=2 --testTimeout=30000` (301/301), and `npm run build` passed. The production build reports the existing Three.js bundle-size advisory.

## 25 November 2026: Cupola regional detail and Sun render check

Headless Chrome at 1600 × 900 confirmed the Sunward preset displays the 0.53° solar disk, wider glare and a readable Sun label. The Cupola render revealed that the earlier fixed orientation placed the nadir over the equatorial Atlantic. A local ray/UV check identified the correct quaternion order to center about 20°E. The Cupola now shows central Africa through the open NASA window frames. A feathered 4096² crop from NASA's July 2004, 500 m Blue Marble Next Generation C1/C2 tiles adds visible rivers and terrain structure there on High/Auto desktop. The source remains a historical cloud-free composite; the surrounding global mosaic is from a different year. The view remains a fixed illustration, not live ISS positioning or current cloud cover. Visual checks used headless Chrome with software WebGL; native hardware and touch were not rechecked. `npm run typecheck`, `npm run lint`, `npm test -- --maxWorkers=2 --testTimeout=30000` (297/297), and `npm run build` passed. The local frontend and regional asset returned HTTP 200 at `http://127.0.0.1:5173/`. The existing Three.js bundle-size advisory remains.

## 24 November 2026: ISS Earth detail and Sun follow-up

User screenshots showed the 2K cloud mask obscuring the 4K Earth map and the physically small solar disk hard to find. ISS-only Earth rendering now uses NASA's original 8192 × 4096 Blue Marble cloud-free source where GPU texture size and screen width allow, with 4K/2K fallbacks. The ISS view omits the lower-resolution clouds; the planetary Earth mode is unchanged. The Sun still has a 0.53° disk, now with broader glare and a camera-projected Sun label when in frame. The Sunward preset offsets the station from the solar line of sight. The 8K source is historical NASA imagery, not current orbital photography. `public/textures/iss-earth-source.json` records exact provenance and hashes.

## 24 November 2026: station Earth clarity and visible Sun

The ISS viewer now uses the already packaged 4K NASA Earth surface map at medium/high quality, bounds anisotropic filtering, and reduces the lower-resolution historical cloud layer's opacity from 0.88 to 0.26. A 0.53° solar disk and halo share the exterior and Earth lighting direction; the Sunward view preset points toward it with the station offset from the line of sight. Source data, scientific limits, and quality behavior are documented in ASSET_SOURCES.md. Native Windows browser automation was unavailable during this follow-up (the Computer Use helper's native pipe was missing), so the new appearance could not be visually rechecked in the browser; prior ISS exterior/interior/Cupola visual checks are recorded below.

`npm run typecheck`, `npm run lint`, `npm test -- --maxWorkers=2 --testTimeout=30000` (295/295), and `npm run build` passed. The local frontend responded HTTP 200 at `http://127.0.0.1:5173/`. The production build reports the existing Three.js chunk-size advisory.

## 24 November 2026: ISS exterior and interior

Added the ISS as catalog object 33 in local and HTTP-supplement modes, with a lightweight orbital marker and a separate meter-scale visit. NASA VTAD exterior model; seven registered NASA Astrobee/IGOAL modules; free-flight keep-in bounds, touch/keyboard movement, module selector, Cupola view, hideable controls, exterior orbit presets and return to Earth. The planetary renderer is disposed for the visit and restored afterward; model resources, input handlers and observers are disposed on exit. Quality presets bound antialiasing/pixel ratio. Orbits, hardware configuration, attitude, lighting, navigation and Cupola window adaptations are qualified in the UI and asset notes.

Desktop Chrome visual checks at `http://127.0.0.1:5173/` confirmed Earth → Visit ISS, NASA exterior rendering and drag fly-around, the connected Unity corridor, textured Kibo/Destiny interiors, Cupola's open-window Earth view, hide/show controls, Escape from interior to exterior, and return to functioning Earth exploration. Native mobile/touch hardware and exhaustive per-preset GPU performance were not tested.

Typecheck, lint and production build passed. The final full test run passed 293 of 294 tests; the unchanged solar granulation test exceeded its 5-second limit during concurrent build/host load. That test passed separately with `npm test -- src/engine/solar/GranulationTexture.test.ts --maxWorkers=1 --testTimeout=30000` (4.55 seconds for the file). All 294 tests are accounted for; no persistent timeout changed. Seven new station tests cover module entry points, connected hatch traversal including Cupola, swept wall confinement, ISS service discovery/non-ephemeris behavior, fixed-altitude prograde equatorial orbital math, and disposal of shared geometry/materials/textures. An older satellite-profile assertion was narrowed to natural satellites because a station has no planetary surface-descent mode.

Asset integrity checks confirmed seven module meshes, all 37 referenced texture paths present locally, 30 textures bounded to 2048px, valid exterior GLB byte length, and parsable preparation scripts. Interior assets total 30.6 MB and exterior 17.8 MB, loaded only for the station visit/interior entry. Production emits the existing-style large Three.js chunk advisory (717 kB before gzip); the build succeeds. No dependencies, credentials, publishing or pushes were added.

## 18 November 2026: Moon and Mars realism

Mars now has continuous body-fixed reconstructed uplands, benches, erosion variation and shallow dunes, shared by rendered geometry and collision. Elevation/slope attributes drive dusty versus exposed-rock materials, and generated stones have flatter fracture-like shapes. Meter-space haze applies to ground and stones before tone mapping and has no solar radiance at deep night. The Moon keeps its measured heights and registered imagery with a bounded, explicitly artistic display contrast remap. Ground specular response is reduced to remove mirror-white grazing bands. No source raster, dependency, texture asset, tile budget or instance-count limit was added or enlarged.

Native Chrome comparisons completed **9 environments × 3 Sun angles at both low and high quality**, with **0 environment failures** per pass. Inspection confirmed gray lunar hills with retained image detail, distinct Martian relief and stones, distance haze, and substantially reduced bright sunset bands. A live main-app Mars descent near **23.409° N, 96.000° W** reached **1.7 m above terrain** in modeled daylight. Drag-to-look and short forward-control inputs were exercised, with a close-range rock/soil inspection and no shader/WebGL errors in the final console. This is not a long walking traverse or a collision qualification for individual stones.

`npm run typecheck`, `npm run lint`, `npm test -- --maxWorkers=2` (**256 tests / 48 files**), and `npm run build` passed. New regressions cover relief bounds/continuity, longitude seams, mesh/collision height consistency, coarse/fine skirt coverage, bounded lunar display reflectance, and haze illumination/extinction. Production engine chunk: **154.35 kB / 45.29 kB gzip**.

Limits: Martian geography, rock placement, grain and atmospheric parameters are illustrative; lunar source shadows remain baked into imagery. Repetition and coarse distant triangles can still be visible. Medium/auto were not separately compared in the fixed-view grid, physical mobile performance was not profiled, and additional satellite landings remain deferred. See [PLANETARY_APPEARANCE_AUDIT.md](PLANETARY_APPEARANCE_AUDIT.md) and [LUNAR_DATA.md](LUNAR_DATA.md).

## 17 November 2026: surface and sky follow-up verified

After the desktop was unlocked, the native Chrome appearance diagnostic completed nine supported environments at daylight, sunset and night in both low and high quality, with zero environment failures in each pass. The high-quality diagnostic now enables the same PCF shadow settings as the main renderer. No shader/WebGL errors were visible in the final console inspection.

Grazing-light ground speckling was substantially reduced while daylight texture remained. Lunar regional imagery now continues onto the surrounding hills instead of dropping to the global mosaic when the landing image loads. Bright hill/valley contrast, baked source illumination and coarse distant geometry remain visible limitations. This fixed-camera check does not qualify mobile performance, all sites, motion or medium/auto presets. See [PLANETARY_APPEARANCE_AUDIT.md](PLANETARY_APPEARANCE_AUDIT.md) for every planet/satellite's capability and scientific-appearance review.

`npm run typecheck`, `npm run lint`, `npm test -- --maxWorkers=2` (249 tests in 45 files), and `npm run build` passed. No dependencies were added.

## 16 November 2026: surface material and stone correction

The user's Earth screenshot showed large rectangular texture cells and flat-shaded icosahedral stones. Fine material coordinates previously reconstructed planet-sized positions inside the shader. The new shared surface material wraps the CPU origin at 4096 meters, keeps fine GPU coordinates small, and uses seamless triplanar photographic material samples with mipmaps/anisotropy and derivative bump shading. Four unmodified CC0 Poly Haven 1K diffuse/height JPEGs add 2.20 MB. The old illustrative WebP ground placeholders are no longer sampled. All solid surface demonstrations share this material; giant atmospheres remain groundless.

Stone geometry now welds shared vertices before computing smooth normals, has more irregular relief, uses photographed stone detail, and sits partly embedded in the sampled ground. Instance counts remain bounded at 90/180/320. Moon imagery and DEM/collision remain intact; added grain and stones are explicitly marked illustrative in the controls and source documentation.

Live Chrome checks verified Earth in daylight and at close range without the rectangular grid; Mars showed tinted soil and irregular shaded stones; Moon descent reached the measured region and displayed grayscale fine grain/stones in modeled daylight. Console inspection showed no rendering errors. Lunar distant terrain remains coarse, with visible source-image brightness differences; this update does not make those datasets photorealistic or resolve unmeasured geography. Mobile/low-quality budgets remain bounded but were not exhaustively re-profiled on physical devices.

`npm run typecheck`, `npm run lint`, and `npm run build` passed. `npm test -- --maxWorkers=2` passed all 234 tests in 44 files, including new millimeter-precision, wrap-continuity, and late-texture-disposal regressions. Source/asset provenance is in `ASSET_SOURCES.md`.

## 16 November 2026: discoverable descent and Neptune corrections

Descent/cancel/return actions now remain outside the collapsible details on the Moon and all eight supported planets. Reconstruction notices stay visible on planetary cards. Telemetry from another body cannot mark the newly selected planet as an active session. Mobile launchers retain a 44 px primary action, and giant sessions use an atmospheric label.

The live Neptune view exposed residual colored registration artifacts in the Hubble preview. The renderer now fades 18–28.8° N into the disclosed plain reconstruction, retaining usable coverage elsewhere. Atmospheric entry also exposed a white-out: the sky's square-root irradiance and minimum brightness conflicted with the global exposure compensation. The sky now uses the same linear incident irradiance scale as terrain. A regression checks inverse-square consistency from Venus to Neptune and invalid input handling.

Live Chrome inspection at localhost:5173 verified Venus's cream orbital cloud reconstruction, visible descent action, and arrival at its amber-haze surface demonstration. Neptune's northern artifact disappeared; its atmospheric demonstration reached 25.0 km above the reference radius with blue-green haze, then returned to the orbital view and restored descent/orbit controls. These are visual demonstrations, not measured local weather. The final narrow-screen layout and measured Moon descent were not manually retested in this session.

`npm run typecheck`, `npm run lint`, and `npm run build` passed. The final full suite passed with `npm test -- --maxWorkers=2`: 231 tests in 43 files. Unrestricted runs hit the existing 5-second timeout in CPU-heavy granulation/terrain checks (including one run overlapping build/lint); limiting worker contention passed without changing assertions or timeouts. Existing planetary navigation tests cover entry, collision/altitude, movement, and return for all eight planets. Frontend port 5173 and backend port 4000 remained listening.

Implementation session: 2026-11-02. Platform: Windows, Node.js 24.15.0, npm 11.12.1.

## Automated checks

| Check                       | Result                                                                           |
| --------------------------- | -------------------------------------------------------------------------------- |
| `npm run typecheck`         | Pass: strict TypeScript                                                          |
| `npm run lint`              | Pass: ESLint and React hooks rules                                               |
| `npm test`                  | Pass: 169 tests in 29 files (final Sun milestone gate)                           |
| `npm run build`             | Pass: production output; engine and renderer dependencies split into lazy chunks |
| Local Vite HTTP response    | 200 at `http://localhost:5173/`                                                  |
| Production dependency audit | No reported vulnerabilities                                                      |

## Solar rendering correction — 3 November 2026

The correction gate passed after the HDR, exposure, illumination, camera, and diagnostics changes: `npm run typecheck`, `npm run lint`, `npm test` (**202 tests in 35 files**), and `npm run build`. The latter produced the expected lazy engine and Three.js chunks; no runtime dependency was added.

Chrome inspection at `http://localhost:5173/` confirmed the active GPU scene, populated rendering diagnostics, and a working **Go to Day Side** control. Before the action, the Moon diagnostics reported a 149,840,910 km Sun-center distance, 31.923 arcmin apparent solar diameter, and a 54.94 degree phase (78.7% lit); the action visibly moved the view to the bright hemisphere. Diagnostics report the camera, modeled object position, directions, FOV, phase, and effective exposure at the existing 400 ms telemetry cadence. The panel remains responsive after a full browser reload.

The correction also fixed a residual OrbitControls-damping path that could rotate a newly focused world away from its requested hemisphere. The renderer now composes the world and lunar pass in a bounded linear HDR target before one output transform when supported; it falls back explicitly to direct output when a floating-point target is unavailable. The optional solar-detail filter is separate from ordinary automatic exposure, and the bounded glare control is an optical display approximation rather than a change to the Sun's physical disk.

During the gate, an already-installed `node_modules/typescript/lib/typescript.js` was found corrupted. It was restored from the lockfile-verified TypeScript 5.9.3 package; no package manifest or lockfile changed. The repair is local tooling state, not a repository artifact.

Tests cover coordinate hierarchies and reference epochs, orbital periodicity, floating-origin invariants, quality bounds, free-flight dolly continuation, focus-loss keyboard cleanup, camera-flight completion and cancellation, catalog/search behavior, adapter response validation, abort/error handling, incomplete remote systems, UTC display formatting, and independent selection/time/reset commands.

Visual-correction tests additionally protect uniform kilometer/radius ratios, independent overview scaling, portrait camera fitting, mode-specific resets, last-target restoration, night-side emission and atmosphere bounds, linear versus sRGB texture handling, request sharing, late-completion disposal, and timed-out texture fetches. Integration gates passed at 54, 58 and 59 tests as the Earth/material, coordinate/mode, and remaining-asset/loading changes landed. The final gate passed 62 tests including tilted-ring viewing geometry and repeated missing-imagery reporting. These were combined integration gates, not ten isolated browser benchmarks.

All 36 asset-variant references were decoded and checked against their declared dimensions. The final inventory contains 12 source/derived layers and 24 WebP files totaling approximately 7.6 MB. No source raster is upscaled to imply extra detail. See `ASSET_SOURCES.md` for source-specific pixel checks and exclusions.

Independent source review resulted in fixes for interrupted gestures, frame-loop failure handling, GPU context loss, premature camera distance constraints, initial camera placement, free-flight limits, dialog keyboard focus, invalid environment configuration, and incomplete backend catalogs.

## Running backend integration

On 2026-11-02, connected the frontend to the running backend at `http://localhost:4000` using the ignored `.env.local`. Dev and preview scripts use `http://localhost:5173` with a strict port to match the backend's exact allowed origin. The frontend dev server was left running at the user's request.

A live smoke test exercised the actual TypeScript HTTP adapter with an `Origin: http://localhost:5173` header. Solar System loading, Earth details by backend UUID, and Earth search returned HTTP 200 with the matching CORS header. The adapter returned all ten supported bodies; empty and single-character queries filtered that fetched catalog without invalid backend requests. Vite's served configuration was checked to contain HTTP mode and the correct backend URL.

Regression coverage includes the actual success/data/meta envelopes, UUID and parent consistency, bounded paginated search, short queries, missing bodies, error responses, independent cancellation, and preserving reference-data provenance. The API currently supplies identity records; physical/display values remain explicitly attributed bundled references. No backend files or database records were changed. Scientific TDB ephemeris playback remains deferred.

## Browser inspection

During the visual-correction session, native Windows control of Chrome became available. Actual GPU rendering was inspected at `http://localhost:5173`, with the running HTTP backend enabled. This supersedes the earlier backend-only session's unavailable-browser limitation.

- Inspected the original cartoon-style baseline and the corrected Earth closeup, cloud layer, thin limb, illuminated hemisphere, and dark space. Checked the final ImageBitmap loader orientation against recognizable Asia/Australia geography.
- Inspected the LRO Moon closeup and Hubble Jupiter map. Verified overview displays all major destinations with compressed-distance/exaggerated-size labeling, and destination selection returns to Exploration.
- Exercised backend Saturn search and Enter-to-travel. Inspected Saturn's partial map, neutral missing coverage, and loaded radial ring texture; the first view exposed a nearly edge-on ring composition. Rechecked the corrected 25-degree ring-plane view through overview-to-Saturn travel in the browser; the radial rings and gaps were clearly visible.
- Inspected Chrome responsive emulation at 400 × 844, 400 × 712, 320 × 712 and 740 × 400 landscape. Earth remained fully framed. Opened and dismissed the mobile information bottom sheet while essential controls remained visible. A 400 × 307 short-window check exposed crowded header controls, prompting a dedicated narrow/short layout rule.
- Switched Auto, Low, Medium and High through Settings in the live desktop browser. Sampled telemetry showed 60 fps for Auto/Low/Medium and 55 fps for High with the settings panel open at a roughly 1180 × 694 CSS-pixel viewport. These are brief observations on this machine, not sustained benchmarks or mobile performance claims. Restored Auto afterward.
- Paused simulation and dragged the camera around Earth. Inspected the VIIRS lights across the Americas on the dark hemisphere and their absence on the sunlit surface. Reset returned to the orbital composition; playback was resumed.

## Moon surface milestone — 2026-11-02

The final integrated Moon implementation passed `npm run typecheck`, `npm run lint`, `npm test` (106 tests in 22 files), and `npm run build`. No runtime dependency was added. The earlier 62-test visual-correction gate above remains a historical baseline.

New coverage protects lunar datum and coordinate conversion, cube-face boundaries, camera-relative centimeter precision, outward mesh winding, unequal-LOD skirts, horizon/frustum selection, budgets and hysteresis, depth-16 underfoot refinement, visible-triangle collision, parent fallback, eviction, asynchronous disposal, and shadow-pass exclusion of seam skirts. Provider tests exercise bilinear interpolation, missing data, concurrency, cancellation, byte budgets and the native-fetch receiver regression. Packaged data tests verify tile shapes, shared edges and the landing datum. Navigation tests exercise descent/ascent, tangent movement, eye height, missing fine coverage, input release and collision correction after refinement. Sun-frame and inverse-square tests protect the lighting transform.

Actual Chrome screenshots were inspected with the HTTP backend enabled:

- Lunar orbit starts with the sourced globe and the Taurus–Littrow descent action.
- Descent reaches the prepared region and settles at 20.1908° N, 30.7717° E, approximately −2627.0 m datum elevation and 1.7 m observer height. Intermediate readouts switch from coarse source spacing to 5 m; the settled data cache is about 6.0 MiB.
- Ground screenshots show measured hills and black sky. Pointer drag changes the look direction. Changing eye height to 2.5 m updates ground clearance. No invented rocks or footprints appear.
- The final arrival pitch faces slightly above the local tangent so the regional hills and black sky are both visible without a first drag. Medium quality was selected on the surface and inspected as additional meshes refined. Auto sampled 60 fps on this machine with the settings panel open; this is a brief observation, not a sustained benchmark.
- Inspected the lunar controls at 400 × 712 responsive emulation, including the surface movement pad, eye-height selector, return action and collapsible telemetry panel. Collapsing the panel leaves the viewport and persistent return control available.
- Completed an uninterrupted descent and return at 320 × 568. The compact panel scrolls independently above the movement pad; the persistent return button remains accessible. After ascent, the Moon globe, descent action and Orbit camera controls are restored.
- Browser testing caught an illegal native-fetch receiver on first descent; it was fixed and covered by a regression test. Orbital shadow acne prompted an altitude limit and meter-scaled bias. Seam skirts are now excluded from shadow casting while remaining in the color pass.

The detailed terrain is one regional slice, not global five-meter Moon coverage. Native sampling is 5 m; finer mesh spacing is interpolation. Stereo source errors and orthophoto baked illumination remain visible limitations. Low/Auto-mobile budgets preserve underfoot refinement and disable shadow maps; physical-device thermal, sustained frame-time and GPU-memory benchmarks remain unperformed. Lifecycle/cache budgets and disposal are covered by tests, not a claim of a measured long-duration GPU profile. See `LUNAR_DATA.md` and `PLANETARY_ENGINE.md`.

## Sun milestone — 2026-11-02

Completed the implementation audit and Milestone 1 of the Solar System upgrade. The final code gate passed `npm run typecheck`, `npm run lint`, `npm test` (169 tests in 29 files), and `npm run build`. No runtime dependency was added. The 106-test Moon gate above remains the prior milestone's historical result.

New coverage protects physical angular diameter, inverse-square irradiance through the near-Sun range, finite foreground depth, partial/total/annular and overlapping occultation, frame-rate-independent exposure, manual/automatic transitions, subpixel optical metering, quality budgets and disposal, per-fragment lighting hooks, floating-origin invariance, local lunar horizon/illumination separation, and Sun distance preservation across portrait/landscape resize. These tests exercise geometry, state and lifecycle; they are not a substitute for GPU inspection.

Actual Chrome rendering was inspected with the HTTP backend enabled:

- Sun search and travel opened the dedicated white photosphere. At the default close view, telemetry reported 0.0191 AU and 1687.20 arcminutes. Limb darkening was visible; unresolved granulation faded at full-disk scale. At approximately 0.0050 AU, procedural cells became visible. Lowering exposure made them clearer. These cells are an illustrative scale reconstruction, not observed solar imagery.
- Mean-distance controls reported Mercury 0.3870 AU / 82.61 arcminutes / 9,085.6 W/m²; Earth 1.0000 AU / 31.97 arcminutes / 1,361 W/m²; Jupiter 5.2040 AU / 6.14 arcminutes / 50.3 W/m²; and Neptune 30.1809 AU / 1.06 arcminutes / 1.5 W/m². These are the catalog's mean-distance presets, not date-specific planetary locations. The shrinking rendered disk and distant optical point were inspected.
- Changed exposure compensation to −2 EV and switched to manual: the current exposure was retained (about −17.6 EV). Restored automatic exposure with zero compensation. Switched High, Low and Auto in Settings; the scene remained available. Unit tests cover the Medium budget and resource replacement as well. Brief frame-rate samples are not a sustained benchmark.
- Inspected 320 × 568 and 400 × 712 responsive emulation. Solar telemetry scrolls independently, the distance selector works, and collapsing the panel exposes the viewport. The distant Sun remained a small visible point with the panel collapsed. Sun camera distance is retained across resize; its disk can consequently extend beyond a narrow viewport at a close approach. Reset/presets remain available.
- Used a local, clearly labeled synthetic-alignment fixture importing the production `SunRenderer`, `SolarExposure`, and visibility math. At 1 AU, the full disk and a 49.54%-visible partial crescent rendered under the same −16 EV filter. At total occultation, +2 EV exposed the faint analytic corona around a black foreground sphere, with no solar disk or halo leaking through its center. A separate 30.1-AU panel rendered the unresolved point with a physical diameter of 0.135 drawing-buffer pixels and automatic exposure near −9.13 EV. These artificial alignments validate the renderer, not real eclipse dates or a catalog-driven eclipse event.
- Rechecked the Moon's orbit-to-ground-to-orbit path with the shared solar lighting. Descent reached 20.1908° N, 30.7717° E, about −2627.0 m datum elevation and 1.7 m eye height. Measured hills and black sky remained visible; the source-spacing readout was 5 m and the cache about 6.0 MiB. Return restored the orbit camera and descent action. Earth's globe and other existing planetary materials were also inspected during integration; this was not a new exhaustive eight-planet benchmark.
- Rechecked frontend and backend HTTP responses: both returned 200, and the Solar System endpoint returned `Access-Control-Allow-Origin: http://localhost:5173`. The ignored local environment remains connected to the running backend.

Visual/review defects fixed during this milestone:

- The first distant-Sun check was excessively dim because automatic solar-target metering assumed a resolved photosphere at every distance. Metering now accounts for the same bounded two-pixel optical sample as the renderer, preserving radius and emitted flux; the corrected distant point was inspected again.
- Resize previously changed the physical distance of a selected Sun viewpoint. Sun views now retain distance while projection/composition update; ordinary world fitting is preserved and covered by regression tests.
- A near-photosphere view washed out overlay text. Solar observation now provides dark backing for the header and viewport annotations.
- Camera occultation could incorrectly dim the whole lunar terrain pass, and a below-mean-radius valley could be treated as an observer inside the Moon. External-body terrain attenuation and the sampled local horizon are now separate. Early ascent retains that local datum, and changed eclipse illumination applies before the current terrain frame renders.

Screenshots are saved under the ignored local directory `.local/qa/solar/`: `photosphere.png`, `granulation-manual.png`, `mobile-320.png`, `mobile-400.png`, `neptune-mobile.png`, `neptune-mobile-collapsed.png`, `eclipse-top.png`, `eclipse-bottom.png`, `lunar-surface.png`, and `lunar-return.png`. `neptune.png` records the earlier dim-point defect. The reproducible local fixture is `.local/qa/solar/eclipse.html`, served by Vite at `/.local/qa/solar/eclipse.html`; neither the fixture nor screenshots are production assets.

Remaining limits: the GPU eclipse check uses controlled synthetic alignments, not a real-date ephemeris or an end-to-end catalog alignment. Receiving-body eclipse shading has math/shader integration coverage but was not visually compared with an observational eclipse dataset. Corona structure, static granulation, ambient illumination and exposure are qualified display models. Simultaneous occluders differ between the CPU visibility union and the bounded material shader; detailed terrain horizons, rings and atmospheres are not included in analytic solar visibility. Physical-mobile performance, multi-touch and sustained GPU memory tests remain unperformed. See `SOLAR_SOURCES.md` for formulas, authoritative references and approximation boundaries. Catalog expansion and later descent/environment work remain Milestones 2–9 in `SOLAR_SYSTEM_ROADMAP.md`.

## Verification limits (all milestones)

The 9 November 2026 clock correction starts playback at current UTC, adds a Real time speed that resynchronizes after a hidden tab resumes, and makes Reset time return to current UTC. It also labels the date as current or simulated UTC while retaining the explicit modeled-orbit warning; a compact UTC time remains visible in the narrow-screen toolbar. Pure clock tests cover UTC conversion, real-time resynchronization, pausing, and accelerated playback. Nebulae and galaxies remain planned because no observed catalog or volume data is installed; the navigation now says "planned" directly. This clock change does not turn modeled circular paths into ephemerides. `npm run typecheck`, `npm run lint`, `npm test` (217 tests in 38 files), and `npm run build` passed.

A further user screenshot on 9 November 2026 exposed overstrong radial streaks, lens reflections drawn over Earth's opaque disk, and a large default planetary-descent panel. The correction reduces ray and veil intensity, depth-tests the reflections at the Sun's projected distance, and starts the planetary panel collapsed. The dark Earth in that image is a night-side view with visible city lights; a front-lit globe and an in-frame Sun cannot be obtained from the same exterior camera position without changing viewing geometry. The updated optical result still needs a fresh GPU screenshot.

The SpaceEngine side-by-side screenshot supplied on 9 November 2026 showed a wider blue optical glow, numerous soft rays, lens reflections, and a denser star field than the local view. In response, the analytic solar glare now has a broader quality-bounded screen footprint and mixed angular lobes; one small screen-space point cloud adds colored lens reflections at Medium and High only. The illustrative star draw range increased within the existing fixed geometry allocation. `npm run typecheck`, `npm run lint`, `npm test` (215 tests in 37 files), and `npm run build` passed. The browser access host remained unavailable, so the revised GPU image and mobile frame time still need direct inspection; no observational fidelity claim is made for these optics.

On 9 November 2026, a follow-up visual pass changed the opening focus from the Moon to Earth, raised the visibility of the illustrative background stars, softened the solar glare spokes into low-contrast directional scatter, and reorganized narrow-screen controls. Lunar and solar detail panels start collapsed at widths up to 720 px; their controls remain available when expanded. The gate passed `npm run typecheck`, `npm run lint`, `npm test` (215 tests in 37 files), and `npm run build`. The browser access host remained unavailable, so the user's supplied screenshot guided the changes and new desktop/mobile GPU screenshots remain to be inspected.

The 9 November 2026 solar optics refinement added bounded eight-direction glare streaks and a faint wide veil to the existing analytic halo. The optical effect remains separate from the physical solar disk and the approximate corona. `npm run typecheck`, `npm run lint`, `npm test` (215 tests in 37 files), and `npm run build` passed. The connected browser host was unavailable during this session, so a new GPU screenshot comparison with the supplied SpaceEngine reference remains outstanding.

Responsive emulation runs on the desktop GPU; it is not a physical phone benchmark. Physical multi-touch gestures, low-end mobile thermals, sustained memory/frame-time profiling, and GPU context loss were not exercised on real devices. Automated math/lifecycle tests do not replace those checks. Frame rate is available in Settings as sampled telemetry, not a performance guarantee.

Source maps contain historical observations and documented processing; they are not live spacecraft views. The coordinate phases, lighting/exposure, constant roughness, atmospheric limb, cloud opacity and ring transparency remain approximations. Ring/cloud shadow maps are approximate and are disabled at Low quality. Backend ephemeris integration and catalogs beyond the Solar System remain explicitly deferred.

## 9 November 2026: local moons and asteroid catalog

The local service now exposes 23 named bodies: the baseline ten, ten additional moons, and Ceres, Vesta, and Bennu. Nine added moons use downloaded JPL/USGS historical maps; Io, Titania, and Triton mask black no-data pixels. Source alpha coverage at 1440 x 720 is approximately 93.8%, 37.8%, and 20.3% respectively. The latter two remain visibly incomplete. Titan and the three asteroid/dwarf-planet bodies use explicitly labeled plain-color markers. Saturn's missing Hubble regions now use a warm uniform placeholder instead of a stark gray one; no observed data were invented. The Overview asteroid-belt points are illustrative, not individual catalog records or measured positions. The opt-in HTTP adapter retains its ten supported backend identities.

`npm run typecheck`, `npm run lint`, `npm test` (217 tests in 38 files), and `npm run build` passed. Vite returned HTTP 200 for a new local moon texture. The browser GPU view was not available for a new screenshot in this pass, so final rendered appearance and mobile frame time still need direct inspection.

## 9 November 2026: landing sky repair

The analytic atmospheric sphere now follows the meter-scale landing camera; previously it stayed at the planet center and could not cover the viewport. A NASA SVS J2000 celestial star map is stored locally in 2048 and 4096 WebP tiers. The engine centers it on the global camera during landing so physical Sun and planet renderers remain in front, then overlays analytic haze and local terrain. Daylight reduces the background; dense cloud-level haze obscures it. The source map is catalog-derived celestial sky data, while its alignment to modeled planetary axes and the day/night extinction are approximations. No individual three-dimensional nebula field is installed.

Both local texture URLs returned HTTP 200. A headless Chrome smoke run loaded the application UI without page errors, but its WebGL canvas was black, so that run cannot verify final GPU appearance. `npm run typecheck`, `npm run lint`, `npm test` (220 tests in 40 files), and `npm run build` passed.

## 9 November 2026: night-sky sharpness

The user's Earth surface screenshot and a live desktop inspection showed that individual stars in the stretched SVS sky texture appeared as soft blobs. The landing sky now draws 24,000 bright peaks extracted from the same NASA map as bounded screen-space points. A median-filtered copy of that map supplies broad Milky Way structure without enlarged star disks. This is a visual reconstruction from map pixels, not calibrated apparent magnitudes or local celestial coordinates. The binary source layer is 672,000 bytes; all point directions are finite and normalized. The local asset URL returned HTTP 200.

`npm run typecheck`, `npm run lint`, `npm test` (222 tests in 41 files), and `npm run build` passed. A second live screenshot after the final asset regeneration could not be captured because Windows Computer Use stopped when it could not verify the browser URL; final visual appearance still needs a browser refresh and inspection.

## 9 November 2026: visible Milky Way structure

The median-filtered 2012 star map did not retain enough diffuse structure to resemble the user's SpaceEngine reference. The orbit and landing background now uses NASA SVS's separate 2020 Milky Way layer in the same J2000 celestial projection, converted from its linear EXR to sRGB WebP. Its dark lanes and broad galactic light remain visible while bright stars use the existing small point layer. This is a static sky image with illustrative exposure, not volumetric nebula gas or calibrated local sky timing. The source asset is kept in ignored `.local/asset-source` and the shipped WebP tiers are 365 KB and 2.34 MB.

The background also blends a restrained red layer from NASA LAMBDA's measured Finkbeiner H-alpha survey (version 1.1, nested HEALPix Nside 512). The asset preparation reprojects Galactic survey coordinates to the J2000 celestial image, thresholds the faint signal, and softly scales it for visibility. The final 2048 WebP was inspected as a whole-sky image: gas regions follow the galactic band and the dust lanes remain distinguishable. H-alpha visibility is enhanced and is not a naked-eye or photometric prediction. Browser-based WebGL capture was unavailable because the browser access host did not connect; the live camera composition still needs direct visual inspection.

The local 2048 texture URL returned HTTP 200 (360,066 bytes). The point layer still contains 24,000 finite unit directions. `npm run typecheck`, `npm run lint`, `npm test` (222 tests in 41 files), and `npm run build` passed after the final sky changes.

The star-point layer now renders at far depth with depth testing, so opaque planet and moon disks occlude it. The same four required checks passed after this occlusion fix.

## 9 November 2026: overbright soft sky correction

The user's Moon-orbit screenshot showed the 2020 diffuse map filling the viewport as an overbright, enlarged soft texture. The default desktop view had been selecting the 2048-pixel tier even though a 4096-pixel tier existed. Desktop automatic, medium, and high quality now use the 4096-pixel tier; mobile and low quality keep the bounded 2048-pixel tier. The diffuse shader compresses bright source values and lowers its strength so the dark sky and sharp point stars remain dominant. The prepared H-alpha layer also uses less spatial smoothing. A native browser inspection after the shader change showed a darker, less intrusive background around the Moon, although a direct match to the user's exact camera orientation was unavailable.

The new 4096 asset URL returned HTTP 200. `npm run typecheck`, `npm run lint`, `npm test` (223 tests in 41 files), and `npm run build` passed.

## 24 November 2026: moon and asteroid discovery

The 32-body catalog is available in both service modes. HTTP mode retains its ten validated backend identities and supplements them with explicitly local references; missing backend connectivity still surfaces an error. Added nine major Saturnian/Uranian moons, parent-qualified and plural collection search, grouped Overview destinations, and moon links in planet information panels. New bodies are labeled orbital markers with unavailable imagery/descent; this is not an exhaustive satellite catalog.

`npm run typecheck`, `npm run lint`, and `npm run build` passed. The full 283-test run passed 279 tests initially: three existing geometry tests exceeded the default five-second timeout on the slow host, and the new synchronous-period assertion used exact floating-point equality. After correcting that assertion to a numerical tolerance, all eight tests in the three affected files passed with one worker and a 30-second timeout. No production or repository timeout was changed. Service regressions cover parent/plural queries, all 32 HTTP destinations, immutable bundled details, no fabricated UUID/detail requests, and unavailable ephemerides. `git diff --check` passed.

The local frontend returned HTTP 200 at `http://127.0.0.1:5173/`. Live visual verification remains incomplete: Windows browser activation timed out on both the initial and recovery attempts. Layout, focus behavior, and travel from the new controls still require a direct browser check. Earlier terrain/UTC improvements remain present and are included in the passing build/tests.

## 24 November 2026: Saturn globe and ring correction

Saturn now uses the 1-bar polar/equatorial radius ratio at every globe LOD, with the ring plane retaining its equatorial dimensions. OPAL partial coverage is reduced to muted longitudinal-average latitude bands in a disclosed warm reconstruction, removing colored missing-coverage patches. Rings ignore the unlit-side scan's luminance alpha: representative optical depths, view-angle transmission, filtered illustrative ringlets and analytic oblate-planet/ring shadows replace binary alpha-tested shadows. Radial texture coordinates are evaluated per fragment to avoid interpolation spokes. Ring rendering uses one transparent pass without depth writes; no bitmap regeneration, new downloads, or dependencies were required. Detailed provenance and limits are in ASSET_SOURCES.md and in-app imagery notes.

Live Chrome verification at `http://127.0.0.1:5173/` confirmed the final globe and rings render after reload, travel to Saturn works, and Go to Day Side changes the view successfully. The colored OPAL patches seen in the first inspection were removed in the final inspection; the Cassini Division, finer radial variation, oblate silhouette and planet shadow are visible. This is a qualitative desktop check, not calibrated photometry, a complete mobile/performance audit, or a current scientific observation.

Final typecheck, lint, production build and whitespace checks passed. The final full run passed 286 of 287 tests; one existing terrain eviction test exceeded its five-second timeout under host contention. All six tests in that file then passed with `npm test -- src/engine/terrain/PlanetTerrainRenderer.test.ts --maxWorkers=1 --testTimeout=30000`. Four new Saturn tests cover geometry/physical-radius separation, major-ring transmission, and shader composition with stable floating-origin transforms. No persistent test timeout was changed.

## 11 December 2026: deep-space spacecraft

JWST, Voyager 1 and 2, New Horizons, Parker Solar Probe and Juno now follow JPL Horizons vector tables (ecliptic J2000, TDB) retrieved on 11 December 2026 and bundled as a 931,336-byte binary. Each sampled trajectory was checked against Horizons states held out of the sampling. The largest error was at most half the tolerance for five craft and 0.64 of it for Parker; the tolerance is 10⁻⁵ of the distance from the parent body, with a 1 km minimum. Recovered closest approaches include Arrokoth at 3,537 km and Pluto at 13,676 km from its centre (New Horizons), and Jupiter at 348,435 km (Voyager 1). Horizons returns no Parker states from 16 November 2026 to 5 April 2027. That stretch is a two-body orbit propagated from the states on either side (1,939 km apart where the two propagations meet, before blending), and the app labels it "Approximate orbit (gap in Horizons)". The Juno spacecraft's id is `juno-spacecraft`: the earlier id `juno` had displaced the asteroid 3 Juno, which is restored. A test now guards against id collisions.

A headless Chrome check against `http://localhost:5173/` at 12:00 UTC on 11 December 2026 gave these readouts:

- Voyager 1: 172.61 AU from the Sun, light time from Earth 24 h 2 min.
- Voyager 2: 144.71 AU, 20 h 9 min.
- New Horizons: 66.27 AU.
- Parker Solar Probe: 0.38 AU at 48.47 km/s, with the approximate-orbit caption.
- Juno: 3,754,510 km (52.52 Jupiter radii) from Jupiter's centre.
- JWST: 1.698 million km from Earth.

On 1 January 1970 Voyager 1 is hidden (before launch). On 5 March 1979 it appears at Jupiter with the "approximate" caption (mission-design trajectory) at 5.29 AU and 36.09 km/s. The page reported no errors. The craft are lit by inverse-square sunlight, and each trail passes through its craft. Headless screenshots render below full resolution, so the line aliasing in them is not representative.

Performance was compared with the deployed commit 92b2aa1 in interleaved headless runs, forcing the high-performance GPU and measuring JS ms per frame. The first build cost more: 3.3 → 5.1 ms at start and 4.1 → 5.3 ms in Overview (medians of 3). It also drew more: 44 vs 40 draw calls at start and 153 vs 123 in Overview. Three changes followed:

- All nine spacecraft markers are merged into one mesh per material.
- Spacecraft no longer count as eclipse casters, since their shadows end long before reaching another body.
- Unavailable craft are skipped as lit receivers, and the caster loop no longer allocates.

Draw calls are now 27 at start (baseline 40) and 127 in Overview (baseline 123). The host slowed about fourfold for both builds before the final runs, so the final timings come from that state. At start the median is 13.2 ms against 14.6 ms. In Overview the minimum is 16.2 ms against 16.6 ms, but the medians are noisy (19.9 vs 16.7 ms). CPU-profile busy time is 18.2 vs 19.9 ms at start and 23.1 vs 23.5 ms in Overview. This is parity within noise, not a full-speed measurement.

`npm run typecheck`, `npm run lint` and `npm run build` passed. The full suite passed 560 of 561 tests in 99 files. The CPU-heavy `GranulationTexture` test exceeded its 5-second timeout under host contention, then passed alone in 2.5 s. No timeout was changed. Earlier in the session, before the slowdown, the full suite passed 558 of 558.

## 16 December 2026: continuous space and startup stalls

The Solar System view and the star map now behave as one space on desktop. Zooming out past the Solar System view's outer limit (about 67 AU) continues into the star map at the same distance and direction from the Sun; both engines use the same ecliptic axes. Zooming in on the Sun in the star map returns. Clicking a catalogue star (magnitude 6.5 or brighter as seen from the Sun) in the Solar System sky shows its name, distance and magnitude, with a "Fly there" button. On desktop the hidden view stays alive but suspended (no frames), so switching back is instant; phones and Low quality unmount it. The overview is compressed, not to scale, so leaving from it starts the star map at a nominal 100 AU.

Startup stalls came from shaders compiled at first draw and from large texture uploads. Shaders now compile in parallel (KHR_parallel_shader_compile) before the first draw. The galaxy maps are baked on the CPU in a Web Worker, because ANGLE D3D11 still compiled the procedural bake shaders at first draw (3.4–13 s) even after a parallel precompile. Screenshots of the Milky Way from outside and of Andromeda match the GPU-baked maps of 102da6f. Production builds, headless Chrome, high-performance GPU forced, medians of 3 interleaved runs against 102da6f:

- Cold shader cache: ready 8,403 → 6,036 ms, total blocking time 4,889 → 3,092 ms, longest task 1,685 → 1,508 ms, tasks over 200 ms 6 → 4, longest task after ready 59 → 0 ms.
- Warm driver cache (re-check after all changes): ready 1,416 → 1,141 ms, total blocking time 642 → 303 ms, longest task 327 → 288 ms, tasks over 200 ms 2 → 1.

The switch between views was profiled with one continuous zoom-out from Earth's close view (100 px wheel notches every 60 ms). The exit came after 107 notches. Four changes keep the switch smooth:

- The star map is now built hidden about 20 notches before the edge. Its construction is one task of 260–300 ms during the zoom-out.
- The ray-marched galaxy volume's shader compiled during the first frame among the stars (~320 ms). Volume meshes were created on first need, so the warm-up never saw them; one galaxy and one nebula volume now exist, hidden, from the start.
- The star map's 4096 × 2048 sky map uploaded whole in its first frame (~60 ms). It now uploads in strips of about 6 ms on a timer while the view is hidden.
- Arriving at the Sun turned sunlight shadows off, so every lit material switched shader variant and stalled at first draw (~270 ms). The Sun neither casts nor receives shadows, so they now stay on throughout the exploration view.

Results:

- The exit's longest task fell from 369–445 ms to 103–119 ms.
- The return fell from 406–415 ms to no long tasks.
- A second round trip had no long tasks either way.

A dev-server run left at 66.09 AU and arrived in the star map along the same direction, [-0.696, 0.163, 0.699]. It returned at 22.89 AU along that direction with the Sun selected. Clicking Menkar in the Solar System sky showed "249 light-years · magnitude 2.5", and "Fly there" arrived at Menkar. "Back to Solar System" restored the previous view. The page reported no errors.

The wheel zoom speed now grows with distance (0.8 near a body up to 4 far out), so the edge is about 110 notches from Earth's close view rather than over 300. Unit tests cover the edge push and notch conversion, sky-star picking, zoom speed, the CPU bake, and the volume warm-up pool. Pinch-to-leave and tap-to-pick are covered only by unit tests and were not checked on a touch device. `npm run typecheck`, `npm run lint`, `npm test` (578/578 in 102 files) and `npm run build` passed. The existing Three.js bundle-size advisory remains. The main chunk is 814 kB; it was not split further, because the engines already load on demand.

## 16 December 2026 (later): star-trip hand-over, HUD overlap, day phase, exoplanet limits

**Hand-over to the star map.** On a star trip, the first frame among the stars froze for 1.6–2.5 s in a fresh browser profile. Most of that time Chrome's GPU process was compiling its own raster pipelines for the newly shown panels; those are cached on disk per profile. Our synchronous GL calls waited behind that queue: three.js reads uniforms on a program's first use, and the HDR targets re-checked framebuffer completeness after every resize. The hidden star map now renders one primed frame and reads every linked program's uniforms and attributes while it is still hidden. The HDR targets no longer re-check completeness on resize, since that depends on format and samples, not size. Galaxy-label selection fell from 10.6 to 5.5 ms per pass. Production build, headless Chrome, high-performance GPU forced:

- Warm profile: the hand-over's animation-frame gap fell from 283–450 ms to 167–183 ms; longest task 145–160 ms.
- Fresh profile: our main-thread task is about 174 ms, but a one-time gap of about 2.3 s remains. That gap is Chrome's own pipeline compilation, which the page cannot pre-warm; the second launch with the same profile shows none.

**HUD overlap.** Star, planet and galaxy labels now hide where they would fall under a panel marked `data-hud`. Panel rectangles are measured every 250 ms, not every frame. The star-map captions, controls and hint share one dock: a three-column grid on desktop and a column on phones, with the information sheet placed above the measured dock. The Sun panel's title is one line. A Playwright audit checked six viewports (1917×885, 1536×730, 1366×768, 390×844, 348×512, 844×390). It covered the exploration view, the Sun, the star map with and without a selected star, and a landing. Before the change it found overlaps at several sizes in the Sun, star-map, selected-star and landing views. After it found none, and the page reported no errors.

**Day phase on exoplanet surfaces.** After landing, "Sunrise", "Noon" and "Sunset" run a time-lapse to that moment at the explorer's site. Exoplanet rotation periods are unknown, so the day length is assumed and the panel says so. On tidally locked planets the star never moves, so "Twilight band" and "Star overhead" move the explorer across the surface instead, by the shorter way. Longitude telemetry includes that travel. A dev-server run gave these star altitudes:

- Kepler-62 f, sunrise: −5.1° → 3.7° → 7.9° → 10.0°. Noon reached 89.9°.
- Kepler-1093 c (tidally locked), "Star overhead": 89.2° at longitude 0.000°. That run came before the shorter-way change, which unit tests cover.

Through the haze of sub-Neptune and giant-planet atmospheres, the star's disk and dawn colours are still not visible; this is a known limit.

**Exoplanet mass and radius limits.** The NASA Exoplanet Archive flags some masses and radii as upper or lower limits (`pl_bmasselim`, `pl_radelim`). `scripts/prepare-exoplanets.py` now omits those values. The archive table is unchanged (same retrieval date and SHA-256); 237 masses and 5 radii were dropped. For example, Kepler-62 f's 35 M⊕ was an upper limit, which had given it 17.6 g surface gravity; gravity is now estimated from its radius (between 1 and 3 g). Thirty-four measured pairs remain denser than pure iron allows (Zeng et al. 2016, R ≈ 0.77 M^0.27). Where the mass exceeds 1.3 times that limit for its radius, the landing estimates gravity from the radius and says why.

Planet surfaces outside the Solar System are illustrative. Every exoplanet of one class shares one procedural shader, varied only by seed, and none is an observation.

`npm run typecheck`, `npm run lint`, `npm test` (589/589 in 104 files) and `npm run build` passed. The main chunk is 817 kB, against 811 kB for 102da6f built the same way.

## 16 December 2026 (evening): exoplanet appearance

Planets in the star map previously shared one look per class, and hot planets glowed evenly over the whole disk, most strongly on the night side. Kepler-21 b, for example, was a uniform orange ball with no terminator. The appearance is still illustrative, but now:

- **Classes.** Lava worlds (rocky, T_eq ≥ 1000 K, so the substellar point exceeds basalt's 1300–1700 K melting range), hot rock, rock, cold rock, sub-Neptunes, Neptune-like planets and Sudarsky giant classes.
- **Variation.** Palette, brightness, craters, frost, belt count and contrast, eddies and storms vary with a seed from the planet's name. The same planet looks the same everywhere.
- **Thermal glow.** Computed rather than painted: Planck emission at the local temperature, T⁴ = T_ss⁴ [(1 − ε) μ + ε/4]. ε is 0 for airless rock. For giants it falls from 0.8 to 0.2 as they get hotter (after Komacek & Showman 2016). The glow is in the same units as reflected light, using (R★/a)² = 4 (T_eq/T★)⁴. Three Planck samples (627, 532 and 424 nm) reproduce the CIE blackbody colour within 3% (red), 14% (green) and 9% (blue, above 2300 K). Kepler-21 b's dayside now outshines its reflected light, its night side is dark, and a 1000 K hot Jupiter glows at under 1% of its reflected light. Unit tests cover these.
- **Surfaces.** Craters with relief, polar frost below about 280 K, and lava seas with drifting crust plates. Gas giants have irregular belts, eddies and ovals.
- **Haze.** Hazy planets get a limb halo. Its scale height is 1% of the radius: about right for warm sub-Neptunes, far thicker than real for giants.

Solar System planets in the star map keep their measured colours; only Mercury shows craters.

**Shader compile time.** The first version was one program with uniform branches. ANGLE/D3D11 took 28.7 s to link it, and the first flight to a planet froze for 18 s. It is now three programs (rock, lava, cloud deck), selected by a define. Noise comes from a 64³ lattice texture, one fetch per octave, and crater relief uses an analytic slope instead of a screen-space derivative of a loop's result. In a fresh browser profile, the variants link in 287–598 ms and the halo in 56–106 ms; the previous planet shader (121684b) took 1,027 ms. All four programs are now pre-compiled at startup; the old one compiled during the first planet view.

**Performance.** Production builds against 121684b, headless Chrome, high-performance GPU forced:

- Flying to Kepler-21 b immediately after opening the star map: the longest task was 167–303 ms against 254–496 ms (3 interleaved runs each). Total blocking time varied too widely to compare.
- Flying after the star map had settled: no long tasks.
- With TRAPPIST-1 e or eps Eri b filling a 1600 × 900 view: 2.1–5.1 ms of GPU time per frame against 2.7–3.6 ms (2 runs each, noisy).

**Visual check.** Screenshots of Kepler-21 b, 55 Cnc e, TRAPPIST-1 e, K2-18 b, GJ 436 b, GJ 1132 b, GJ 1214 b, LHS 3844 b, Proxima Cen b, TOI-700 d, HD 209458 b, 51 Peg b, KELT-9 b, 47 UMa c, eps Eri b, Jupiter, Earth and Mars, with no page errors. Fixed along the way:

- Blocky relief at crater edges: each crater now adds its own continuous profile.
- Beads along hazy limbs: the halo fades in over two pixels from the exact limb, and the globe's view direction now interpolates exactly.

**Limits.** Surfaces under red dwarfs look orange because they are lit by an orange star. The descent globe and ground come from the shared exploration renderer: on a lava world they are dark basalt without the glow. Rings are not drawn; none has been observed around these planets.

`npm run typecheck`, `npm run lint` and `npm run build` passed. `npm test` passed 593/593 in 104 files with four workers. With the default worker count, the CPU-heavy GranulationTexture and PlanetTerrainRenderer tests hit their 5-second timeouts; both pass alone, and no timeout was changed. The main chunk is 820 kB.

## 16 December 2026 (night): the host star seen through a thick atmosphere

During a descent into a sub-Neptune or giant, the host star disappeared behind the haze, even at sunrise with the camera facing it. The sky dome dims what lies behind it by its transmittance, about 0.05 at 10° altitude for a zenith optical depth of 0.55. The star's disk, though, was drawn at display radiance 1.7, the level used in the star map so that star colours stay visible. The Solar System Sun, by comparison, is drawn at 16,384.

Now, while the exploration scene is active, the host's disk radiance is set so that the disk delivers the same irradiance, 3.1 display units, that lights the ground: radiance × solid angle × 0.8 (limb darkening) × luminance = 3.1. It is capped at 30,000 to stay inside half-float range; disks the size of the Sun's or smaller reach the cap. In the star map the disk keeps 1.7. Unit tests cover the 3.1 balance, visibility through a transmittance of 0.05, a red star needing more radiance than a white one, and the cap.

**Visual check** (dev server, headless Chrome with D3D11):

- **Kepler-1093 c (cloud deck).** Landed with the star at 25.0°; "Twilight band" took it through 15.8° to 10.0°, and "Star overhead" to 89.2°. The disk is visible through the haze in every sunrise frame. Before the change it was hidden.
- **Kepler-62 f (airless rock).** The star appears as a saturated disk, like the Sun from the Moon. The bright orange point 4° above it is Kepler-62 b, a sibling drawn by the existing sky renderer (about magnitude −8 from f). No page errors on either planet.

**Limits.** The disk is not reddened along long slant paths; only the sky dome in front of it dims it. The radiance switches when the exploration scene takes over, the same moment its sky and ground appear.

`npm run typecheck`, `npm run lint` and `npm run build` passed. `npm test` with four workers: one test failed in the first of four runs (its name was not captured); the next three full runs passed 594/594.

## 16 December 2026 (late): imagined planets, lava glow on the ground

**Imagined planets.** Stars with no known planets now get an imagined system (`engine/stars/imaginedSystems.ts`), so any star can be explored. It is built from the star as the star map draws it (temperature from B−V, luminosity and radius from the magnitude), with:

- the star's stage (dwarf, giant, supergiant, white dwarf) and mass;
- orbits outside the star and its 2000 K zone, and beyond the engulfed region of giants and white dwarfs;
- compact inner systems with similar neighbouring masses and period ratios of mostly 1.3–2.5;
- hot Jupiters around 1% of stars;
- giants beyond the snow line, more often around heavier stars, and otherwise ice giants;
- radii from rock-and-iron plus hydrogen-envelope relations, with photoevaporation stripping envelopes from small, hot planets;
- every neighbouring pair at least 8 mutual Hill radii apart, with no crossing orbits;
- orbits kept within a quarter of a catalogued companion's projected separation.

Sources are cited in the module. Stars above 8 M☉ get none. Systems are seeded by the Hipparcos number, so a star always gets the same one.

Imagined systems are never added to the catalogue's `systems`, so search, the "stars with planets" rings, the galaxy-scale census and the star's measured facts stay real. Each planet's name ends in "(imagined)", and the panels, captions and descent controls say "imagined, not observed". Orbits and labels are violet. The star panel can hide them; hiding ends a descent to one and flies back to its star.

Checks, in headless Chrome against the dev server:

- **Vega:** 2 imagined planets, at 16 AU (a 3.6 R⊕ sub-Neptune) and beyond. Fly-to, the planet panel, a descent into the atmosphere, hiding (the engine dropped the system and flew back to Vega) and showing again all worked.
- **Arcturus:** imagined planets beyond the engulfed zone.
- **Betelgeuse:** none, with the reason given.
- **Spread:** across 390 catalogue stars, 388 got systems (2.2 planets on average). Generation took 0.6 ms median and 5.8 ms at most, on the main thread at first selection, then cached.
- No page errors.

Unit tests cover the stage and mass relations, limits, determinism, Hill stability, photoevaporation, the mass–radius relations, the companion limit, and separation from the real catalogue.

**Lava glow on the ground.** Descents to lava worlds now glow. The ground's temperature at the site is T_ss μ^¼ (bare rock, μ the star's zenith cosine there). Above basalt's 1300–1700 K melting range, procedural cracks, pools and the terrain's channels melt. The glow is Planck emission at that temperature (hot zones 6% above it, crust 10% below), scaled against the descent's own starlight, so molten rock and sunlit rock keep their true ratio. A unit test checks that scaling.

On 55 Cnc e (T_ss ≈ 2750 K), the site was orange between dark crust plates with the star at 25°, yellow-hot with the star overhead, and near dark at 10° (about 1780 K, where emission is 1% of the overhead value). The night side is solid and dark. Terrain and rock programs are already compiled per landing body, so the glow adds no extra programs.

`npm run typecheck`, `npm run lint` and `npm run build` passed. `npm test` passed 608/608 in 105 files with four workers. In one run of a subset, PlanetTerrainRenderer hit its 5-second timeout under parallel load and passed alone (the known flake). The main chunk is 828 kB, up from 820 kB: the panels import the generator.

## 29 December 2026: the total solar eclipse of 2 August 2027

The eclipse is computed from NASA's Besselian elements (`src/data/eclipses/eclipse2027.ts`, `src/engine/eclipse/`). The guide's eclipse section describes the feature, and ASSET_SOURCES.md its provenance.

**Unit tests.**
- **Against NASA's path table:** the central line within 1 km, the limits within 2 km, central durations within 1 s, Sun altitudes within 1° and central maxima within 2 s.
- **Published values:** gamma, greatest eclipse, greatest duration (6 min 23 s), the Moon/Sun ratio of 1.079, and the sunrise and sunset ends of the umbra's track.
- **Places:** which listed places see totality (not Seville, Cairo or Aswan), and that Moscow gets a small partial eclipse and Tokyo none.
- **The sky:** precession against Meeus's example 21.b; at Luxor's maximum the Sun is 82° up, Venus 2.8° from it, Mercury 10° and Jupiter 22°.
- **Sky labels:** no label overlaps another label, a caption or the Sun, and leader lines keep off text.
- **The globe:** the shader's projection matches the local circumstances.
- **Screen points:** a tapped screen point maps back to latitude and longitude on the turned globe.
- **Shadow casting:** only the focused body casts into the shadow map.

**Checks in headless Chrome, against a production build:**
- **A hard black disc on Earth during the eclipse.**
  - Cause: the Moon sat inside the sunlight's shadow-map frustum, which reaches from the focused body all the way towards the Sun, and cast its own silhouette, 1,737 km in radius.
  - Fix: only the focused body casts into the shadow map now. The disc is gone, and the soft computed umbra and penumbra remain.
- **Where the umbra falls.** At Luxor's maximum, a frame with the path hidden puts the darkest point on the Luxor marker.
  - The band's earlier fill (normal blending at 0.3) lifted the black umbra so far that the darkest visible ground lay more than 100 km away, just outside the band.
  - The band now multiplies the ground by a tint. In the same frames, the umbra is black inside the band at Luxor, and at Tarifa, where the low Sun stretches it, along the band.
- **Sky labels.** In the totality sky at Luxor and Tarifa, labels had overlapped (Venus and Mercury), run off the frame (Sirius, Betelgeuse, Capella) and crossed the caption.
  - After the placement fix, every label is clear.
  - Venus, which sits inside the Sun's glow, is labelled with a leader line.
- **Overlaps.** Seven viewports (1366 × 768, 1917 × 885, 1536 × 730, 390 × 844, 360 × 740, 844 × 390 and 348 × 512), each in seven states:
  - the panel open;
  - the sky view;
  - scrolled to the end;
  - picking on the globe;
  - the shadow crossing Earth;
  - the panel closed;
  - Earth's sheet reopened.

  No panel, dial, tag or button overlapped another, and there were no page errors.

`npm run typecheck`, `npm run lint` and `npm run build` passed. `npm test` passed 909/909 in 151 files.

## 29 December 2026: the sky tonight from the ground

The sky view (`src/engine/sky/`, `src/features/sky/`) draws the sky from a place on Earth. The guide's sky section describes it, and ASSET_SOURCES.md its sources.

**Unit tests.**
- **The frame:** precession matches the eclipse sky's; altitudes and azimuths match the eclipse sky's for the same instant; Polaris stays within 1° of the latitude's height; projection round trips; refraction and airmass values; the reddening of a low disc.
- **The bodies:** the Moon's phases on three dates in March 2025; its parallax close to the horizontal parallax times cos(altitude); Saturn's ring tilt under 0.5° on 23 March 2025 and over 26° on 16 October 2017, and Saturn brighter with open rings; Jupiter about −2.7 at its January 2026 opposition.
- **Sky brightness:** the naked-eye limit for 22.1 and 21.0 magnitudes per square arcsecond (6.67 and 6.12); specsim's moonlight example (19.855); twilight brightening steadily; a dark site above magnitude 6.4 and a city below 4.2; a high full Moon brightening the zenith to 17–18.8.
- **Rise and set:** London's sunset and sunrise on 21 June and 21 December 2025 within 3 minutes of published times; the midnight Sun and polar night at Tromsø; polar night at the South Pole; Betelgeuse, Polaris and Canopus over a night.
- **The store, text and links:** places, light classes and layers; times, compass points and viewing windows; `?sky=` round trips.

**Checks in headless Chrome, against a production build:**
- **Nothing but the backdrop drew.** The shared projection shader named a variable `flat`, a reserved word in GLSL ES 3.0, so the star, planet and line shaders failed to compile. Renamed; every layer draws.
- **The sky's orientation.** From Paranal at 22:01 local time on 29 December, Orion stands in the north-east with Rigel above Betelgeuse, Sirius and Canopus are high, and the Milky Way runs through Gemini, Canis Major, Puppis, Vela and Carina, as it should seen from 24.6° south. Canopus's card gives magnitude −0.62, 309 light-years and a highest point of 62°, which is 90° − (52.7° − 24.6°). From London at 20:59, Saturn is in Pisces and, later, Jupiter is near Regulus.
- **The Milky Way.**
  - It was rose-coloured, from the map's added hydrogen-alpha, which the eye cannot see. Red is now capped and most colour removed.
  - Faint grain in the map streaked radially around the south celestial pole. Sampling is coarser towards the poles, and the streaks are gone.
- **The Moon.**
  - It was a dull grey disc. A tone curve now keeps the face bright without losing the maria, and a halo helps find it in wide views.
  - Its dark limb was black against a city sky, but sky glow lies in front of the Moon. Its light now adds to the sky, and the stars, planets and Milky Way behind its disc are occulted in their own shaders.
  - A waning gibbous Moon over London at 03:00 shows its lit side towards the Sun, 46° below the horizon in the east-north-east. Rising, it is orange; by day it is pale, with the blue sky over its dark side.
- **City skies** were a strong brown. The display curve and the glow colours were toned down.
- **Centre** left low objects 12° below the middle of the view, so zooming in lost them. It now centres exactly; choosing a planet from the list still lifts the view a little.
- **Overlaps.** Seven viewports (1366 × 768, 1917 × 885, 1536 × 730, 390 × 844, 360 × 740, 844 × 390 and 348 × 512), each in seven states: as opened, the Tonight panel, scrolled to its end, an object selected, Layers, Place, and the panel closed. For each, no two panels intersect, every panel stays on screen, no control overlaps another or leaves its panel, and no name sits under a panel.
  - The first run found the card's clear button on top of the panel's close button, the close button over the first control of Layers and Place, overlapping tap areas in the time bar on phones (the app-wide 44-pixel touch rule uses negative margins), the clock spilling out of the landscape header, and the speed menu spilling out at 348 pixels.
  - Fixes: the panel has a title row with its close button, and the clear button sits with the card's actions; touch sizes in the sky view have no negative margins; the zoom buttons hide below 520 pixels and the hour steps below 380; on phones the panel rises from the time bar to at most about half the screen.
  - After the fixes, all 49 states pass. On phones every touch target is at least 32 × 32 pixels, except the place name in the header (30 pixels tall).
- **Speed.** Dragging the view holds 16.7 ms per frame (the display's 60 Hz). A CPU profile over 7.6 s of dragging spent 55 ms in the sky engine's own update. The Low preset renders a reduced canvas and stars to magnitude 8, also at 60 Hz.
- **Visit in 3D** from Canopus's card opens `?star=canopus` in the star map.

**Not checked:** real phones and touch gestures (pinch was tested only through code paths), the integrated GPU's frame time, and the place search with a screen reader.

`npm run typecheck`, `npm run lint` and `npm run build` passed. `npm test` passed 947/947 in 157 files.

## 30 December 2026: Gale Crater, Tranquility Base and Von Kármán crater

Three more measured landing sites: Curiosity's at Gale Crater on Mars, Apollo 11's at Tranquility Base and Chang'e 4's in Von Kármán crater on the Moon. ASSET_SOURCES.md has their sources and limits; the guide's landing sections describe them.

**Preparation checks** (in the scripts, which stop when one fails):
- **Coverage.** Every height tier is fully observed, and each finer tier lies inside the coarser one. Chang'e 4's first 7.7 km context square was 3.4% unobserved at the ragged end of its stereo strip, so it is now the largest fully observed square, 6.4 km. Of the image windows, 2.2% of Gale's 2 m window, 23% of Apollo 11's 2 m window and 12% of Chang'e 4's 4.2 m window lie beyond the orthophotos; they are transparent.
- **Agreement between models** (median, spread): MSL minus HRSC/MOLA −12.8 m, 11.5 m; LROC minus SLDEM2015 −0.4 m, 3.3 m at Apollo 11 and −0.7 m, 3.2 m at Chang'e 4.
- **Frames.**
  - The ground under Eagle is at −1,927.4 m, against −1,926 m in the LROC table.
  - Under Chang'e 4 it is at −5,928.4 m, against −5,927 m from the LROC team.
  - Bradbury Landing is at −4,501.0 m above the areoid.
- **The landers.** A 60 m crop of each orbital image, centred on the published position, shows the spacecraft there with its shadow. The stereo heights rise 1.6 m (Eagle) and 1.4 m (Chang'e 4) at those positions.
- **Curiosity's photograph.**
  - The first fit failed: RMS 0.91°, and the next-best pointing was almost as good. The skyline tracer looks for sky brighter than the ground below it, but in this mosaic Mount Sharp is brighter than its sky, so it traced the mountain's foot.
  - The tracer now takes the first strong step of either sign below the imaged sky.
  - The fit also measures the rows' angular size: 0.80 of a column's (RMS 0.30°, against 0.54° with square pixels). The next-best pointing is five times worse.
  - The sky mask follows the trace, smoothed across frame seams and glare. Checked by eye over an orange background: Mount Sharp and the rim have no notches or steps.
- **Reproducible.** Re-running both lunar sites from cache gives identical package bytes.

**Unit tests** (`measuredSiteAssets.test.ts`, 20 tests):
- every file at its listed size;
- nesting and tile counts;
- identical edge posts between neighbouring tiles;
- the landing sample on the finest tier, inside the expected height range, under the expected image layers;
- registry loading;
- the explorer 20 m west of each lander, facing it, and the published lander positions;
- the lander rise between 0.5 and 3 m;
- the photograph's fit and transparent sky;
- the compass offset across the 180° meridian.

**Checks in headless Chrome, against a production build:**
- **Landings.** Each site loads and lands, with no page errors. Gale opens facing Mount Sharp inside the photograph, credited on screen; walking away fades it into the terrain. Chang'e 4 lands at −5,929.7 m.
- **Bug found:** the Moon card's first button (Taurus–Littrow) read "Loading site…" while nothing was loading. Its id is `null`, the same as "not loading". Fixed.
- **Overlaps.** Seven viewports (1366 × 768, 1917 × 885, 1536 × 730, 390 × 844, 360 × 740, 844 × 390, 348 × 512): Moon and Mars cards as opened and toggled, and the surface at Tranquility Base as landed and toggled.
  - With three sites, the Moon card and the Mars card (two sites) reached the body's caption at 1366 × 768 and 1536 × 730. The live site was clear except for the open Mars card at 1536 × 730.
  - Fixes:
    - buttons read "Land at {place}", with a two-line summary;
    - the idle note is one sentence;
    - on desktop the card ends 8 px above the caption, whose top was measured at 259 px from the bottom.
  - At 348 × 512, five overlaps were already on the live site and are fixed:
    - the top buttons ran 4 px off screen (now 42 px wide below 360 px);
    - the open card covered the target's tag in orbit (the tag now steps aside);
    - on the surface the open card covered the mode dial and the information button (its top now stays at 152 px).
  - After the fixes, all 42 states pass.
- **Noticed, not changed:** at Gale a faint vertical line, about 5 levels brighter than the sky, appears in the rendered Mars sky in one direction. It remains with the photograph hidden, so it comes from the existing sky renderer.

**Not checked:** real phones, and walking the full extent of each site.

`npm run typecheck`, `npm run lint` and `npm run build` passed. `npm test` passed 967/967 in 158 files.

## 30 December 2026: folding panels on phones

On phones, panels covered most of the view. The sheets that open by themselves now start folded to one bar: a selected star, planet, galaxy, pulsar or black hole, and the 2027 eclipse. The Explore and Sun panels fold to a small tab. The guide's "Panels and menus" section describes the behaviour. The search field also lost a second focus ring drawn inside its frame.

**How much of a 390 × 844 screen shows the scene** (sampled every 6 px, headless Chrome, production build):
- star map with a star, exoplanet, pulsar, black hole or galaxy selected: 29% before, 65–70% after;
- the eclipse: 41% before, 75% after;
- the Moon and Mars in orbit: 63% before, 76–78% after;
- Earth and Saturn in orbit: 68–69% before, 77–78% after.

**Checks in headless Chrome, against a production build,** at 390 × 844, 360 × 740, 430 × 932, 348 × 512 and 844 × 390, and at 1366 × 768 and 1536 × 730 (where nothing folds):
- **Folding.** Tapping where the name is drawn opens the sheet, since the whole folded bar is the arrow's target. Another star chosen in the same visit opens unfolded. The arrow folds the sheet again. A reload starts folded.
- **Eclipse.** Picking a place on the globe keeps the place controls on screen, and the arrow is hidden while picking.
- **Explore and Sun panels.** Moon, Mars, Earth, Saturn and Sun panels pass folded and opened.
- **Overlaps.** Every state passes an audit of every visible pair of panels, controls spilling out of their panel, and controls overlapping inside it.
- **One problem fixed.** At 348 × 512 the Sun's open panel covered the Sun's tag. Opening that panel was unchanged by this work, so the overlap was probably there before (the earlier audits did not cover it). The tag now steps aside, as it does for the Moon card.
- **Keyboard.** Tab reaches the arrow, which shows the focus frame, and Enter opens the sheet.
- **Search.** The text box draws no ring of its own; its frame lights up instead.
- **One retry.** One desktop load came up without its stylesheet, a one-off failed request. The same state passed when rerun.
- The folded eclipse picture is hidden, so its canvas has no size and it skips drawing.

**Not changed:** the Solar System's object sheet. It opens only when you choose its information button, and closes back to it.

**Not checked:** real phones.

`npm run typecheck`, `npm run lint` and `npm run build` passed. `npm test` passed 969/969 in 159 files.

## 30 December 2026: measured sites on Earth

Earth's descent can now land at three measured places: the summit of Mount Everest, Mather Point on the Grand Canyon's South Rim, and the north rim of Meteor Crater. Before, every landing on Earth was on generated terrain that is not real geography. ASSET_SOURCES.md has the sources, frames and limits; the guide describes the landings.

**Preparation checks** (in `scripts/prepare-earth-sites.py`, which stops when one fails):
- **Coverage.** Every height tier is fully observed, and each finer tier lies inside the coarser one. Everest's regional image is 99.4% observed (the satellite swath misses its far south-east corner, which is transparent). Every other image is complete.
- **Reading the files.**
  - Copernicus stores floating-point heights with a byte-plane predictor, which the range reader now decodes.
  - The overviews it reads are exact 2 × 2 means of the full-resolution posts, to 0.001 m.
  - The UTM conversion for Sentinel-2 reproduces each granule's published footprint, which lies exactly 1.000 m inside the tile edges.
- **Everest.**
  - The model's highest post is 8,737.8 m, about 125 m north of the published summit and 111 m below the surveyed 8,848.86 m.
  - Five neighbouring peaks are low by 35–242 m in the same model.
  - The shortfall is stated in the site's summary and its source notes.
- **Meteor Crater.** The rim crest is 1,197 m across and 170 m above the floor, and you arrive on its north crest, 582 m from the centre.
- **Grand Canyon.** Mather Point is at 2,167.9 m (published: about 2,170 m). The Colorado River below is at 706.7 m.
- **Bugs found while preparing.**
  - **Sentinel-2 offset.** The first Everest image subtracted Sentinel-2's offset twice: Earth Search's 2023 granules already include it, although their band metadata still lists it. The forests of Nepal came out black. The script now honours the granules' flag and stops if more than 1% of reflectances are negative. After the fix, the regional image's mean reflectance rose from 0.075, 0.059 and 0.042 (red, green, blue) to 0.150, 0.137 and 0.107.
  - **Cache race.** Two runs of the script at once wrote the same cache files and truncated compressed blocks. Cache files are now written whole and then renamed.
  - **Aerial-photo timeouts.** The aerial-photo server timed out on 2,000 px requests at fine scales. Those now ask for 1,024 px, and a window that keeps timing out is fetched as four quarters.
- **Images, checked by eye.**
  - Everest's close image shows the summit pyramid, with sunlit snow on the south-east and the North Face in shadow.
  - Meteor Crater's shows the crater, the visitor centre and the ejecta blocks on the rim.
  - The Grand Canyon's shows Mather Point and the visitor centre, with the river in the middle image.
  - The two wider Arizona images show seams between survey blocks.

**Unit tests** (`earthSiteAssets.test.ts`, 22 tests):
- every file at its listed size;
- the WGS84 sphere and the shared global grid;
- nesting, tile counts and finite edge posts;
- the landing sample on the finest tier, under colour images;
- credits, including the Copernicus licence notices word for word;
- registry loading;
- Everest's landing at the surveyed summit, with the model's own peak found 90–160 m north and its shortfall and position in the notes and the summary;
- Meteor Crater's rim, depth and landing on the north crest;
- the Grand Canyon's rim above the Colorado River, found by searching the canyon floor;
- in the navigation tests, walking on a site's coarser finest model where it allows one;
- the phone fold of the surface controls (`surfaceChromeStore.test.ts`);
- in the terrain tests, coarse and fine patches meeting across 200 m of measured relief with no gap from either side. Under the old 50 m skirts it fails with a 67 m crack.

**Checks in headless Chrome, against a production build:**
- **Landing.** At 1366 × 768 and 390 × 844, every site lands in 20–22 s with no page errors:
  - Everest at 27.9881° N, 86.9253° E, 8,711.3 m, on 31 m posts;
  - the Grand Canyon at 36.0617° N, 112.1077° W, 2,167.9 m, on 2 m posts;
  - Meteor Crater at 35.0324° N, 111.0225° W, 1,719.2 m, on 2 m posts.
- **Bugs found in the browser.**
  - **Everest would not land.** Walking needed posts of 5 m or finer, and Everest's finest are 31 m. Each site now walks on its own finest model where that is coarser than 5 m.
  - **The sky at the summit.** Above the cloud deck at 1,800 m, the sky shader found the deck behind the viewer: a black band above the horizon and cloud overhead. The deck is now drawn only from below.
  - **A black summit.** The model's highest post lies 126 m north of the surveyed summit, on the North Face, which is in shadow in the satellite image (reflectance about 0.01, against about 0.6 for the sunlit snow). The first build landed there and the close view came out black. You now stand at the surveyed summit, on the model's surface there.
  - **The far horizon.** The camera's far plane came from the height above the ground beneath, so from the summit the farthest ranges were cut off behind a pale band. It now uses the greater of that and the height above sea level.
  - **Sky between the buttes.** From Mather Point, flat bright patches of sky showed between the buttes. Deeper test skirts removed them, so they were gaps where patches of different detail meet, deeper than the 50 m skirts. Measured skirts now follow each edge's relief, and the gaps show as short vertical streaks.
- **The Earth card** passes the overlap audit closed and open at 1366 × 768, 1917 × 885, 1536 × 730, 390 × 844, 360 × 740, 844 × 390 and 348 × 512. At 360 × 740 the open card had covered the information button and the target's tag. It now stops 172 px below the top, and the tag steps aside while it is open.
- **The phone surface fold** (from the user's screenshot at Jezero). Landing on a phone folds the surface card to its Surface tab, and the time console and walking pad behind a Controls arrow at the bottom right. At 390 × 844, 360 × 740, 430 × 932, 844 × 390 and 348 × 512, at Jezero, Meteor Crater and Tranquility Base, all 75 states pass the overlap audit with no page errors: landed, card open, controls open, both open, and folded again. At 1366 × 768 nothing folds, and the time console and walking pad stay visible. Two overlaps were found and fixed:
  - with both open, the card covered the Controls arrow, which now steps aside while the card is open;
  - at 844 × 390 and 348 × 512, the walking pad covered the open arrow, which now waits on the left on short screens.

**Not checked:** real phones, and walking the full extent of each site.

`npm run typecheck`, `npm run lint` and `npm run build` passed. `npm test` passed 995/995 in 161 files.

## 31 December 2026: phone panels, night landings, one search and a sharper cosmic web

Six problems reported from phones:
- opening a second panel stacked it over the first;
- after a landing on the night side, the way to daylight was inside a folded panel;
- the landing progress was inside the panel too;
- search in the Solar System found nothing beyond it;
- tapping the search box on an iPhone zoomed the whole page;
- the star map zoomed fully out looked blurry.

**What changed:**
- **One panel at a time on phones.** A small registry (`phonePanelStore.ts`) folds the open panel when another opens. It covers the object sheet, the Explore, Sun, ring-visit and exoplanet panels, the action ring, a star's sheet and the surface controls. While the object sheet is open, the Sun's folded tab steps aside too.
- **The action ring on phones.** It is one of those panels. While it is open, the target's tag, the viewing actions, the star view's tools and a folded sheet step aside, and tapping the tag moves focus into the ring.
- **Night prompt.** After a landing at night (star below −1°), a horizon instrument shows how far the Sun is below the horizon, with **Skip to daylight** and **Stay in the night**. Then a chip stays under the top bar. On exoplanets it offers the twilight band or a time-lapse to sunrise.
- **Landing strip.** On phones a strip above the view shows the stage, height and a progress bar, with a skip button. It says "Landed" on touchdown in daylight and then clears; at night the night prompt takes over.
- **One search.** The Solar System search also finds stars, exoplanets, galaxies, nebulae, clusters, black holes and pulsars, and travels to them on the star map. The star map's search finds planets and moons. The star catalogues load on the first query of two or more letters, not when the search opens.
- **No zoom on focus.** On touch screens, text fields use 16 px type, so iOS Safari no longer zooms the page when one is focused.
- **Cosmic web glow.** Galaxies too faint to draw one by one were carried by soft 11 px glow points (σ = 2 px). With the whole web in view they made a haze of out-of-focus blobs. They are now sharp 5 px points (σ = 1 px) with the same light per point flux, at 2 to 2.5 times the density. The web's total light is unchanged.
- **Adaptive resolution.** Automatic quality now lowers the render resolution only after two slow intervals in a row. A single long frame (a catalogue parsed, a shader linked) had lowered it, and a lowered ratio is not retried for a minute. In one phone-sized run, a 266 ms frame while the web loaded dropped the star map to 0.85× for over a minute.

**Unit tests** (14 new: 13 in four new files, and one for adaptive resolution):
- the panel registry: another panel folds the open one, a late release does not clear the new one, a double release is harmless;
- the night horizon's offsets and readings;
- the landing strip's label, detail, readout, progress and skip for each phase, and the distance format ("46,589 km");
- the cross-view search on the real catalogues: Sirius, TRAPPIST-1 e, the Andromeda Galaxy, the Orion Nebula, the Pleiades, Cygnus X-1 and the Crab Pulsar; the Sun and Saturn are left out of the "beyond" results but found by the star map's search; one letter finds nothing;
- adaptive resolution: one long frame, or two apart, changes nothing; two slow intervals in a row step down.

**Checks in headless Chrome, against a production build:**
- **Panels.** Every pair of openers (Explore or Sun card, object sheet, action ring, star sheet, menu) was opened in both orders at Earth, the Moon, the Sun, Saturn, Kepler-452 b and Sirius, at 390 × 844, 844 × 390 and 348 × 512, and audited for overlaps.
  - Before: the Earth and Sun cards stacked on the object sheet, and the Sun card on the ring.
  - The first run after the change flagged the action ring over the target's tag, the viewing actions, the star view's tools and a folded sheet (27 states, all at Sirius or on short screens). These were not new: the ring had not been audited in landscape or among the stars.
  - After the fixes, at Earth, the Sun, Kepler-452 b and Sirius: all 48 states pass at 390 × 844, all 48 at 844 × 390 and all 36 at 348 × 512. Opening the ring or a sheet over the open card folds the card.
- **Night prompt.** Everest at 18:00 UTC on 31 December, at 390 × 844, 360 × 740, 430 × 932, 844 × 390 and 348 × 512: all 45 states pass (arrived, stay, Controls open, sheet open and closed, card open and closed, rising, daylight). It reads "Sun 84.0° below the horizon", near the −85° of lower culmination there. At 1366 × 768 no prompt appears.
- **Landing strip.** Meteor Crater, Everest, Tranquility Base and Jezero at 390 × 844, 844 × 390 and 348 × 512: each strip runs from "Preparing" through every stage to touchdown in 16–25 s, its bar from about 0.01 to 0.999, and is gone 4.5 s later. In daylight it says "Landed"; at night (Everest, Tranquility Base) the night prompt shows instead. One overlap was found and fixed: at 844 × 390 at the Moon, the wider viewing-actions bar reached the night prompt. It now steps aside while the prompt is open, since it repeats the prompt's Skip to daylight.
- **Surface fold.** At Jezero, Meteor Crater and Tranquility Base, at 390 × 844, 360 × 740, 430 × 932, 844 × 390 and 348 × 512, all 90 states pass: landed, card open, Controls open, card opened over the Controls (which fold), Controls again, folded. While the card is open the Controls arrow stays aside, as before. One headless page crashed on loading after 14 landings in one browser; that case passed when rerun.
- **Search.** At 1366 × 768 and 390 × 844, no star catalogue was requested before the first query. The first "Sirius" listed it as a star after 0.9 s (desktop) and 1.1 s (phone), including loading the catalogues; "Andromeda" then took 0.2–0.3 s. Choosing a result flew there on the star map, and from the star map "Titan" returned to the Solar System at Titan.
- **Text fields.** The search field's type is 16 px on the phone and 12 px on desktop.
- **Cosmic web.** Zoomed fully out (32.6 billion light-years), the web is now a finely grained sphere rather than a haze, and at 9.7 billion light-years on a phone its points are sharp rather than blobs. GPU time for the web's two draws, against a build of the previous commit (headless Chrome, Intel UHD 630, 1366 × 768, two runs each): from 524 million light-years, 7.0–7.2 ms before and 7.0–7.1 ms after; from 25.7 billion light-years, 7.5–7.9 ms before and 5.2–5.4 ms after, with the whole frame down from 13.7–14.1 ms to 11.4–12.0 ms. The filaments do not show from outside: through the whole sphere, dozens of the web's cells overlap along each line of sight.

**Bundle:** the main chunk is 519,814 bytes (510,547 before). The star catalogue loader stays out of it.

**Not checked:** real phones, including iOS Safari's focus zoom and frame rates.

`npm run typecheck`, `npm run lint` and `npm run build` passed. `npm test` passed 1,009/1,009 in 165 files.

## 31 December 2026: a sharper view on iPhones

Phones at Auto drew Low's preset at 1× on 3× screens, so each rendered pixel covered nine screen pixels and the view looked soft.

**What changed:**
- **Phone Auto.** Phones at Auto keep Low's content (geometry, textures and effects) but draw at up to 2×. They start at 1.5× and climb by 0.15 after two fast intervals (50 frames a second or more).
- **Giving it back.** Above Low's own 1×, the extra sharpness is kept only while frames stay at 45 a second or more. Two slow intervals in a row step it down by 0.15, not below 1×, unless frames fall under 28 a second, when the usual floor of 0.5× applies.
- **HDR budget.** The HDR targets on phones at Auto are bounded at 1.7 million pixels, so a 2× phone fits and a large tablet is drawn below 2×.

**Unit tests** (3 new and one changed):
- the quality budget: touch devices at Auto use Low's content above Low's 1×;
- adaptive resolution on a touch device at Auto: it starts at 1.5× and climbs to 2× while frames stay fast, and gives the extra back, down to 1×, below 45 frames a second;
- the HDR pipeline draws phones at Auto at 2× and tablets within the budget.

**Checks in headless Chrome, against a production build, emulating 390 × 844 at a device ratio of 3:** on Earth and on the Moon's surface the ratio started at 1.50× and rose to 1.65× and then 1.80× at 16.7 ms frames; the star map and the sky tonight reached 2.00×. GPU timings were not usable, because the emulated phone shared the desktop's GPU.

**Not checked:** real iPhones, and their frame rates at the new ratios.

## 31 December 2026: the Lagrange mark, the loading screen and the guide pages

The owner chose a new mark: a star, a planet on a dashed orbit and its five Lagrange points. The owner also asked for a loading animation, favicons that read at every size, full-width see-through guide pages, privacy, terms and credits pages, and the creator's name out of the navigator.

**What changed:**
- **One geometry.** The mark is drawn in the planet's co-rotating frame: L4 60° ahead on the orbit, L5 60° behind, L3 opposite, and L1 and L2 on either side of the planet. One module (`src/brand/markGeometry.ts`) draws it for the app, the guide pages, the favicons and the loading screen. The orbit's dashes break around each point.
- **Icons by size.** `favicon.svg` switches between four drawings with media queries on its own size: fine above 56 px; bold below that; bold with 12 dashes at 40 px; at 20 px a solid ring with L3, L4 and L5 only. At each drawing's design size the star's centre falls on a pixel centre. `favicon.ico` (16, 32 and 48 px) and the 180 px `apple-touch-icon.png` are rendered from the same geometry by a supersampling rasteriser in the repository (`node scripts/prepare-icons.ts`).
- **Loading screen.** The mark is in `index.html` and its styles are inline, so it shows at first paint. The orbit turns once in 20 s, and L1 to L5 light in turn over 6 s, each with its label below. React takes over the same markup at the same point in the animation, and it fades once the first view is ready. The turn runs on the compositor, so it keeps going while scripts block the page. With reduced motion it holds still.
- **Top bar.** The Lucide orbit icon is replaced by the bold mark.
- **Navigator.** The About button reads "About". The creator's name stays on the About page.
- **Guide pages.** They now run full width (up to 90 rem). Each section is a thin translucent plate, so the real stars behind show through. Plates flow in balanced columns, and long text wraps on narrow screens. Every page has a footer linking About, Privacy, Terms of use, Credits and licences, and the source code.
- **New pages.** Privacy, terms and credits, each with its own voyage star (Arcturus, Fomalhaut and Pollux):
  - The privacy page describes what the code does. One setting (music) is kept in local storage. Location for the sky tonight stays in the browser. Requests go only to the site's own API and to GoatCounter. GoatCounter keeps totals, sets no cookies and does not store IP addresses.
  - Contact is through GitHub issues.
- **Page content.** The About, Solar System, landing, station and stars pages now cover descents, the 2027 eclipse, the sky tonight, eight landing sites, Gaia's stars and global search.

**Unit tests** (21 new, in three new files):
- the geometry: L4 and L5 at ±60° and L3 at 180° on the orbit, L1 and L2 on the planet's line, the drawing centred in its box, the orbit broken around each point, each size's drawing chosen and pixel-snapped, and `public/favicon.svg` identical to the generated one;
- the icon files: PNG checksums, a PNG and ICO round trip, ink at the star, transparent corners, the 32 px image in `favicon.ico` and a 180 × 180 touch icon;
- the pages: every published page links the three icons, guide pages carry and fill the mark, footers mark only their own page as current, and `index.html` holds the loading screen and its inline rules.

**Checks in headless Chrome, against a production build:**
- **Icons.** The favicon's media queries switch at 16 and 32 px, and the ICO images match what Chrome draws from the SVG. At 16 px the ring, the star and four points stay separate.
- **Loading.** The page's scripts were held back 2 s. At 1366 × 768 and at 390 × 844 the turn continues across React's takeover at the same angle, without errors. The screen leaves after about 7.5 s (desktop) and 5.1 s (phone).
- **Guide pages.** All eight pages at 1440 × 900, 1024 × 768, 390 × 844, 844 × 390 and 348 × 512: no page scrolls sideways, and the voyage caption never covers the brand or the button. One overflow was found and fixed: at 390 px the credits page's long addresses ran 17 px wide.
- **Panels.** After the top-bar change, the phone overlap audit was run again at Earth, the Moon, the Sun, Saturn, Kepler-452 b and Sirius. Every pair of openers was tried in both orders. All 72 states pass at each of 390 × 844, 844 × 390 and 348 × 512. Two headless pages crashed and one run timed out after many loads, as before, so the views they had not reached were run again on their own.

**Bundle:** the main chunk is 523,692 bytes (519,814 before).

**Not checked:** how the icons look in iOS home screens, the Windows taskbar and search results.

`npm run typecheck`, `npm run lint` and `npm run build` passed. `npm test` passed 1,033/1,033 in 168 files.

## Dependency review

The locked runtime dependencies have no reported audit findings. Twelve moderate development-tool entries stem from the same minimatch glob-pattern advisory; they are not browser-runtime code. The current ESLint toolchain requires an older major than the patched minimatch major. This is documented in README; no force downgrade or unverified transitive override was applied.
