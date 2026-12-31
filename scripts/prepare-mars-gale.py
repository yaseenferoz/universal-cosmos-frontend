"""Prepare measured terrain, orbital imagery and the rover panorama at Curiosity's landing site.

Everything packaged here is an observation; no relief, rocks or colour are invented. The site is
Bradbury Landing in Gale Crater, Mars, where Curiosity touched down on 6 August 2012 (UTC).

Height tiers (metres above the MOLA areoid, planetocentric, east-positive, IAU Mars 2000 sphere):
  global    MOLA MEGDR 4 pixels per degree (about 14.8 km), the file the Jezero package already ships
  regional  HRSC and MOLA blended DEM v2, 200 m posts, about 154 km across the whole crater
  context   MSL Gale merged DEM (HiRISE within CTX, HRSC and MOLA), 1 m box-averaged to 4 m, 4.1 km
  local     the same DEM at its 1 m posts, 512 m around the landing site
Imagery is the MSL Gale merged orthophoto mosaic (single-band, HiRISE RED where HiRISE exists),
resampled onto north-up tangent-plane grids. Beyond about 2 km the ground shows the global map.

The photograph is the left eye of the Navigation camera's 360-degree panorama from the landing
site (PIA16140, sols 2 and 12). Navcam is a black-and-white camera, so the photograph is grey. Its
pointing, and the angular height of its rows, are fitted by matching the photographed skyline to the
horizon computed from these heights.

Requires NumPy and Pillow; sources are read with HTTP range requests and cached in .local.
Run: python scripts/prepare-mars-gale.py
"""
from __future__ import annotations

import hashlib
import json
import math
import sys
from pathlib import Path
from urllib.request import Request, urlopen

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parent))
from site_grids import MARS_RADIUS as RADIUS, Raster, bilinear, clamp_center, height_tier, make_tiles, plane_image, srgb_encode  # noqa: E402
from mars_panorama import HeightField, fit_pointing, horizon_profile  # noqa: E402
from remote_tiff import USER_AGENT  # noqa: E402

Image.MAX_IMAGE_PIXELS = None

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / '.local' / 'asset-source' / 'mars-gale'
RANGES = CACHE / 'ranges'
OUT = ROOT / 'public' / 'terrain' / 'mars'
URL_BASE = '/terrain/mars'
JEZERO_TS = ROOT / 'src' / 'services' / 'terrain' / 'marsJezeroManifest.ts'
SITE_LAT, SITE_LON = -4.5895, 137.4417          # Bradbury Landing (NASA/JPL)
CRATER_LAT, CRATER_LON = -5.37, 137.81          # Gale Crater centre (IAU Gazetteer)
DEM = 'https://planetarymaps.usgs.gov/mosaic/Mars/MSL/MSL_Gale_DEM_Mosaic_1m_v3.tif'
DEM_PAGE = 'https://astrogeology.usgs.gov/search/map/mars_msl_gale_merged_dem_1m'
ORTHO = 'https://asc-pds-services.s3.us-west-2.amazonaws.com/mosaic/MSL_Gale_Orthophoto_Mosaic_25cm_v3.tif'
ORTHO_PAGE = 'https://astrogeology.usgs.gov/search/map/mars_msl_gale_merged_orthophoto_mosaic_25cm'
HRSC = 'https://planetarymaps.usgs.gov/mosaic/Mars/HRSC_MOLA_Blend/Mars_HRSC_MOLA_BlendDEM_Global_200mp_v2.tif'
HRSC_PAGE = 'https://astrogeology.usgs.gov/search/map/mars_mgs_mola_mex_hrsc_blended_dem_global_200m'
PANORAMA_URL = 'https://assets.science.nasa.gov/content/dam/science/psd/photojournal/pia/pia16/pia16140/tiff/PIA16140_fig1.tif'
PANORAMA_PAGE = 'https://photojournal.jpl.nasa.gov/catalog/PIA16140'
PANORAMA_SHA256 = '866fae7bfbedc6607b3a70c780693cc92343dff6648bb3f54d85cb31adf376e2'
PANORAMA_FILE = CACHE / 'panorama' / 'PIA16140_fig1.tif'
CAMERA_HEIGHT_M = 1.9       # Navcam on the remote sensing mast, about 1.9 m above the ground
LOWEST_ELEVATION_DEG = -70  # the bottom is the rover deck and then the unimaged nadir
FIT_REDUCTION = 4
SKYLINE_TOLERANCE_DEG = 0.6  # traced skyline farther than this from the fitted horizon is replaced by it
EDGE_THRESHOLD = 10          # brightness step (8-bit, quarter resolution) that counts as the skyline
# The published mosaic's rows need not span the same angle as its columns (the columns span exactly
# 360 degrees); the ratio is fitted along with the pointing.
VERTICAL_SCALES = np.round(np.arange(0.70, 1.0001, 0.01), 2)


def download_panorama() -> Path:
    if PANORAMA_FILE.exists() and hashlib.sha256(PANORAMA_FILE.read_bytes()).hexdigest() == PANORAMA_SHA256:
        return PANORAMA_FILE
    PANORAMA_FILE.parent.mkdir(parents=True, exist_ok=True)
    with urlopen(Request(PANORAMA_URL, headers={'User-Agent': USER_AGENT}), timeout=300) as response:
        data = response.read()
    if hashlib.sha256(data).hexdigest() != PANORAMA_SHA256:
        raise SystemExit('Unexpected panorama checksum')
    PANORAMA_FILE.write_bytes(data)
    return PANORAMA_FILE


def jezero_global() -> tuple[np.ndarray, dict, dict]:
    """The MOLA 4 ppd grid already packaged for Jezero (scripts/prepare-mars-jezero.py)."""
    text = JEZERO_TS.read_text(encoding='utf-8')
    manifest = json.loads(text[text.index('= {') + 2: text.rstrip().rindex('}') + 1])
    tile = next(t for t in manifest['tiles'] if t['tier'] == 'global')
    source = next(s for s in manifest['sources'] if s['id'] == tile['sourceId'])
    heights = np.fromfile(ROOT / 'public' / tile['url'].lstrip('/'), dtype='<f4').reshape(tile['height'], tile['width'])
    return heights.astype(np.float64), tile, source


def save_monochrome(name: str, values: np.ndarray, minimum_valid: float) -> dict:
    """8-bit mosaic DN, treated as linear relative brightness, stored sRGB-encoded for precision."""
    valid = np.isfinite(values)
    if valid.mean() < minimum_valid:
        raise RuntimeError(f'{name}: only {valid.mean():.4f} of the pixels are observed')
    linear = np.where(valid, values, 0) / 255
    grey = np.round(srgb_encode(linear) * 255).astype(np.uint8)
    path = OUT / f'{name}.webp'
    if valid.all():
        Image.fromarray(grey, 'L').save(path, 'WEBP', quality=88, method=6)
    else:
        alpha = np.where(valid, 255, 0).astype(np.uint8)
        Image.fromarray(np.dstack([grey, alpha]), 'LA').save(path, 'WEBP', quality=88, method=6)
    return dict(url=f'{URL_BASE}/{path.name}', meanLinear=float(linear[valid].mean()), observedFraction=float(valid.mean()))


def first_edges(small: np.ndarray, threshold: float, search_rows: int) -> np.ndarray:
    """Per column, the first strong brightness step of either sign below the imaged sky.

    In this mosaic Mount Sharp is brighter than its sky while the crater rim is darker than the haze
    above it, so the sign of the step is not fixed. The edge of the unimaged (black) sky is not one.
    """
    smooth = small.copy()
    smooth[1:-1] = (small[:-2] + 2 * small[1:-1] + small[2:]) / 4
    step = np.zeros_like(small)
    step[2:-2] = smooth[:-4] - smooth[4:]
    black = small < 4
    near_black = black.copy()
    for shift in range(1, 5):
        near_black[shift:] |= black[:-shift]
        near_black[:-shift] |= black[shift:]
    strength = np.where(near_black, 0, np.abs(step))[:search_rows]
    rows = np.full(small.shape[1], np.nan)
    for c in range(small.shape[1]):
        strong = np.nonzero(strength[:, c] > threshold)[0]
        if len(strong) == 0:
            continue
        r = int(strong[0])
        while r + 1 < search_rows and strength[r + 1, c] >= strength[r, c]:
            r += 1
        rows[c] = r
        if 1 <= r < search_rows - 1:
            a, b, d = strength[r - 1, c], strength[r, c], strength[r + 1, c]
            if a - 2 * b + d < 0:
                rows[c] = r + 0.5 * (a - d) / (a - 2 * b + d)
    missing = np.isnan(rows)
    if missing.mean() > 0.2:
        raise RuntimeError(f'No skyline edge in {missing.mean():.2f} of the columns')
    columns = np.arange(len(rows))
    rows[missing] = np.interp(columns[missing], columns[~missing], rows[~missing], period=len(rows))
    # A five-column running median removes single-column jumps onto the mosaic's frame seams.
    wrapped = np.concatenate([rows[-2:], rows, rows[:2]])
    return np.median(np.lib.stride_tricks.sliding_window_view(wrapped, 5), axis=1)


def fit_scaled_pointing(skyline: np.ndarray, horizon: np.ndarray, azimuths: np.ndarray, degrees: float) -> dict:
    """fit_pointing for each candidate row scale; the scale whose skyline matches best wins."""
    best: dict | None = None
    for scale in VERTICAL_SCALES:
        fit = fit_pointing((skyline + 0.5) * scale - 0.5, horizon, azimuths, degrees)
        if best is None or fit['medianAbsDeg'] < best['medianAbsDeg']:
            best = dict(fit, verticalScale=float(scale))
    assert best is not None
    return best


def prepare_panorama(field: HeightField) -> tuple[dict, dict]:
    print('Registering the Navcam panorama against the computed horizon', flush=True)
    full = Image.open(download_panorama()).convert('L')
    width, height = full.size
    small = np.asarray(full.reduce(FIT_REDUCTION), dtype=np.float64)
    degrees = 360 / small.shape[1]
    azimuths = np.arange(0, 360, 0.1)
    horizon, ground = horizon_profile(field, SITE_LAT, SITE_LON, CAMERA_HEIGHT_M, azimuths, max_distance_m=120_000, radius=RADIUS)
    skyline = first_edges(small, EDGE_THRESHOLD, int(small.shape[0] * 0.45))
    fit = fit_scaled_pointing(skyline, horizon, azimuths, degrees)
    scale = fit['verticalScale']
    row_degrees = degrees * scale
    print(f'  left edge azimuth {fit["leftAzimuthDeg"]:.2f} deg, top {fit["topElevationDeg"]:.2f} deg, rows {scale:.2f} of a column, '
          f'RMS {fit["rmsDeg"]:.3f} deg ({fit["inlierFraction"]:.2f} inliers); runner-up {fit["runnerUp"]}', flush=True)

    # The skyline used for the sky mask: the trace where it agrees with the terrain horizon; where it
    # does not (unimaged black sky, glare, low-contrast slopes) the fitted horizon, shifted by the
    # trace's offset interpolated from the agreeing columns on either side, so the outline stays continuous.
    columns = np.arange(small.shape[1])
    expected = (fit['topElevationDeg'] - np.interp((fit['leftAzimuthDeg'] + (columns + 0.5) * degrees) % 360, azimuths, horizon, period=360)) / row_degrees - 0.5
    # Near the Sun the haze is saturated, and the trace there follows the glare, not the rim.
    glare = np.array([small[max(0, int(r) - 4):max(1, int(r)), c].max() >= 250 for c, r in enumerate(skyline)])
    agree = (np.abs(skyline - expected) * row_degrees < SKYLINE_TOLERANCE_DEG) & ~glare
    correction = np.interp(columns, columns[agree], (skyline - expected)[agree], period=len(columns))
    # A nine-column (1.7 degree) running median drops narrow jumps of the trace onto seams.
    wrapped = np.concatenate([correction[-4:], correction, correction[:4]])
    mask_rows = expected + np.median(np.lib.stride_tricks.sliding_window_view(wrapped, 9), axis=1)
    print(f'  {agree.mean():.2f} of columns keep the traced skyline in the sky mask', flush=True)
    diagnostic = Image.fromarray(small.astype(np.uint8)).convert('RGB')
    draw = ImageDraw.Draw(diagnostic)
    draw.line([(c, float(skyline[c])) for c in columns], fill=(255, 60, 60))
    draw.line([(c, float(expected[c])) for c in columns], fill=(60, 255, 60))
    diagnostic.save(CACHE / 'gale-panorama-fit.png')

    keep_rows = min(height, int((fit['topElevationDeg'] - LOWEST_ELEVATION_DEG) / (360 / width * scale)))
    grey = np.asarray(full, dtype=np.float64)[:keep_rows]
    rows = np.arange(keep_rows)[:, None] + 0.5
    skyline_full = np.interp((np.arange(width) + 0.5) / FIT_REDUCTION, columns + 0.5, mask_rows + 0.5) * FIT_REDUCTION
    alpha = np.clip(rows - skyline_full[None, :] + 1.5 * FIT_REDUCTION, 0, 1)
    rgba = np.dstack([grey, grey, grey, alpha * 255]).round().astype(np.uint8)
    registered = Image.fromarray(rgba, 'RGBA')
    for stale in OUT.glob('bradbury-panorama-*'):
        stale.unlink()
    levels = []
    for level_width, slices in ((4096, 2), (width, 4)):
        level_height = round(keep_rows * level_width / width)
        level = registered if level_width == width else registered.resize((level_width, level_height), Image.LANCZOS)
        names = []
        for index in range(slices):
            name = f'bradbury-panorama-{level_width}-{index}.webp'
            left, right = round(index * level_width / slices), round((index + 1) * level_width / slices)
            level.crop((left, 0, right, level_height)).save(OUT / name, 'WEBP', quality=84, method=6)
            names.append(f'{URL_BASE}/{name}')
        levels.append(dict(width=level_width, height=level_height, slices=names))
    panorama = dict(
        id='navcam-bradbury-360', title='Navcam 360° panorama at Bradbury Landing',
        byline="Curiosity's own photograph (black-and-white Navcam)",
        acquired='Sols 2 and 12 (8 and 18 August 2012): left-eye Navigation camera frames',
        credit='NASA/JPL-Caltech', reference='NASA Photojournal PIA16140 (left-eye view)',
        sourceUrl=PANORAMA_PAGE, assetUrl=PANORAMA_URL, latDeg=SITE_LAT, lonDeg=SITE_LON, cameraHeightM=CAMERA_HEIGHT_M,
        standing='where the mast camera stood, about 1.9 m up',
        leftAzimuthDeg=round(fit['leftAzimuthDeg'], 3), topElevationDeg=round(fit['topElevationDeg'], 3),
        heightDeg=round(keep_rows * 360 / width * scale, 3), registrationRmsDeg=round(fit['rmsDeg'], 3), skyMasked=True,
        registration=f'Pointing fitted by matching the photographed skyline (Mount Sharp and the crater rim) to the horizon computed from the MSL, HRSC and MOLA heights at the rover. The published mosaic spans 360 degrees across; its rows are fitted to span {scale:.2f} of a column\'s angle. The sky, partly unimaged, is made transparent.',
        levels=levels)
    audit = dict(fit=fit, groundM=ground, maskAgreement=float(agree.mean()), skylineRows=[round(float(v), 2) for v in skyline[::20]],
                 horizonDeg=[round(float(v), 3) for v in horizon[::10]], source=PANORAMA_URL, sha256=PANORAMA_SHA256, sourceSize=[width, height])
    return panorama, audit


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for stale in OUT.glob('gale-*'):
        stale.unlink()
    print('Reading source headers', flush=True)
    dem = Raster(DEM, RANGES, RADIUS, workers=8)
    ortho = Raster(ORTHO, RANGES, RADIUS, header_bytes=40_000_000)
    hrsc = Raster(HRSC, RANGES, RADIUS, header_bytes=40_000_000, workers=4)
    if not hrsc.geographic:
        raise RuntimeError('Expected the HRSC/MOLA blend in latitude/longitude')
    mola, global_tile, global_source = jezero_global()

    print('Regional HRSC/MOLA heights (200 m posts)', flush=True)
    regional_lat, regional_lon = clamp_center(hrsc, CRATER_LAT, CRATER_LON, 769)
    regional, regional_bounds, regional_window = height_tier(hrsc, regional_lat, regional_lon, 769, 1, 20_000_000)
    print('Context MSL heights (4 m posts)', flush=True)
    context, context_bounds, context_window = height_tier(dem, SITE_LAT, SITE_LON, 1025, 4, 600_000_000)
    print('Local MSL heights (1 m posts)', flush=True)
    local, local_bounds, local_window = height_tier(dem, SITE_LAT, SITE_LON, 513, 1, 80_000_000)
    for name, grid, required in [('regional', regional, 0.999), ('context', context, 1.0), ('local', local, 1.0)]:
        fraction = float(np.isfinite(grid).mean())
        print(f'  {name}: {fraction:.5f} observed', flush=True)
        if fraction < required:
            raise RuntimeError(f'{name} heights are only {fraction:.4f} observed')

    # Agreement between the MSL mosaic and the HRSC/MOLA blend where both exist (reported, not adjusted).
    rows = np.linspace(0, 1024, 33).astype(int)
    lat = context_bounds['north'] - (context_bounds['north'] - context_bounds['south']) * rows / 1024
    lon = context_bounds['west'] + (context_bounds['east'] - context_bounds['west']) * rows / 1024
    grid_lat, grid_lon = np.meshgrid(lat, lon, indexing='ij')
    ry = (regional_bounds['north'] - grid_lat) / (regional_bounds['north'] - regional_bounds['south']) * 768
    rx = (grid_lon - regional_bounds['west']) / (regional_bounds['east'] - regional_bounds['west']) * 768
    differences = context[np.ix_(rows, rows)] - bilinear(regional, ry, rx)
    offset, spread = float(np.nanmedian(differences)), float(np.nanstd(differences))
    site_height = float(local[256, 256])
    print(f'MSL minus HRSC/MOLA: median {offset:.1f} m, spread {spread:.1f} m; site {site_height:.1f} m', flush=True)

    print('Local orthophoto (25 cm)', flush=True)
    local_image, local_image_bounds, local_plane = plane_image(ortho, SITE_LAT, SITE_LON, 2048, 0.25, 1, 400_000_000, RADIUS)
    print('Context orthophoto (2 m)', flush=True)
    context_image, context_image_bounds, context_plane = plane_image(ortho, SITE_LAT, SITE_LON, 2048, 2.0, 8, 2_200_000_000, RADIUS)

    field = HeightField([(regional, regional_bounds), (context, context_bounds), (local, local_bounds)], mola)
    panorama, panorama_audit = prepare_panorama(field)
    imagery = {}
    for tier, values, bounds, plane, resolution in [
        ('context', context_image, context_image_bounds, context_plane, 2.0),
        ('local', local_image, local_image_bounds, local_plane, 0.25),
    ]:
        # The orthophoto mosaic has gaps beyond the HiRISE strips; those pixels show the global map.
        saved = save_monochrome(f'gale-{tier}-image', values, 0.95 if tier == 'context' else 0.999)
        imagery[tier] = dict(url=saved['url'], bounds=bounds, sourceResolutionM=resolution, sourceId='msl-gale-ortho', plane=plane,
                             monochrome=dict(meanLinear=saved['meanLinear']))
        print(f'  {tier}: mean {saved["meanLinear"]:.3f}, observed {saved["observedFraction"]:.4f}', flush=True)

    tiles = [global_tile]
    tiles += make_tiles(regional, regional_bounds, 'regional', 200, 'hrsc-mola-blend-200m', 'gale', OUT, URL_BASE, None)
    tiles += make_tiles(context, context_bounds, 'context', 4, 'msl-gale-dem', 'gale', OUT, URL_BASE, imagery['context'])
    tiles += make_tiles(local, local_bounds, 'local', 1, 'msl-gale-dem', 'gale', OUT, URL_BASE, imagery['local'])

    sources = [
        global_source,
        dict(id='hrsc-mola-blend-200m', title='Mars MGS MOLA and MEX HRSC blended DEM, global, 200 m (v2)',
             sourceUrl=HRSC_PAGE, assetUrl=HRSC, attribution='USGS Astrogeology; DLR/FU Berlin/ESA HRSC team; NASA/GSFC MOLA team (Fergason, Hare and Laura 2018)',
             license='Public domain USGS/NASA product; HRSC data courtesy ESA/DLR/FU Berlin; please cite the authors.', nativeResolutionM=200,
             notes=f'Metres above the MOLA areoid; HRSC stereo where it exists, MOLA elsewhere. 769 x 769 posts over the whole crater. The MSL mosaic sits {offset:.1f} m (median, spread {spread:.1f} m) from it in their overlap; the tiers blend rather than adjust.'),
        dict(id='msl-gale-dem', title='MSL Gale merged DEM mosaic, 1 m (v3)',
             sourceUrl=DEM_PAGE, assetUrl=DEM, attribution='NASA/JPL-Caltech/University of Arizona; USGS Astrogeology; F. J. Calef III and T. Parker (MSL team)',
             license='USGS PDS Annex product, no use constraints; please credit the authors.', nativeResolutionM=1,
             notes='HiRISE stereo DEMs within CTX and HRSC DEMs, tied to MOLA, built for the landing-safety assessment and rover operations. 1 m posts within 256 m of the landing site, 4 m box averages within about 2 km. Stereo matching smooths features smaller than a few posts.'),
        dict(id='msl-gale-ortho', title='MSL Gale merged orthophoto mosaic, 25 cm (v3)',
             sourceUrl=ORTHO_PAGE, assetUrl=ORTHO, attribution='NASA/JPL-Caltech/University of Arizona; USGS Astrogeology; F. J. Calef III and T. Parker (MSL team)',
             license='USGS PDS Annex product, no use constraints; please credit the authors.', nativeResolutionM=0.25,
             notes='Single-band brightness (HiRISE RED orthophotos within CTX and HRSC images) with the illumination of its acquisitions. It sets brightness only; the colour is the global map beneath.'),
    ]
    # Arrive facing south-east, toward Mount Sharp (Aeolis Mons) in the panorama.
    landing = dict(id='bradbury-landing', label='Gale Crater · Curiosity landing site', latDeg=SITE_LAT, lonDeg=SITE_LON,
                   radiusM=400, desiredResolutionM=1, headingDeg=150)
    measured = [grid[np.isfinite(grid)] for grid in (regional, context, local)]
    manifest = dict(
        id='mars-gale', version='2026-12-30-v1', bodyId='mars', radiusM=RADIUS,
        minElevationM=float(min(mola.min(), *(values.min() for values in measured))),
        maxElevationM=float(max(mola.max(), *(values.max() for values in measured))),
        globalResolutionM=global_tile['resolutionM'],
        coordinates='Planetocentric latitude/east-positive longitude in degrees on the IAU Mars 2000 sphere (3396190 m). Heights are metres above the MOLA areoid, drawn above that sphere, so absolute radii differ from the true ones by the local areoid undulation. Body-fixed +Y north, +X lon0, east-positive longitude toward -Z. Grids contain inclusive posts, row0 north.',
        elevationUnits='meters', encoding='float32-le', landingRegion=landing, sources=sources, tiles=tiles,
        regionalBounds=regional_bounds, contextBounds=context_bounds, localBounds=local_bounds,
        regionalBlendM=5000, contextBlendM=400, localBlendM=60, panoramas=[panorama])
    payload = json.dumps(manifest, indent=2, ensure_ascii=False)
    (ROOT / 'src/services/terrain/marsGaleManifest.ts').write_text(
        'import type { TerrainManifest } from "../../types/terrain";\n\n'
        '/** Generated by scripts/prepare-mars-gale.py; real measured source grids only. */\n'
        f'export const marsGaleTerrainManifest: TerrainManifest = {payload};\n', encoding='utf-8', newline='\n')
    audit = dict(
        landingSampleM=site_height, mslMinusHrscMedianM=offset, mslMinusHrscSpreadM=spread,
        windows=dict(regional=regional_window, context=context_window, local=local_window), regionalCenter=[regional_lat, regional_lon],
        sources=dict(dem=DEM, orthophoto=ORTHO, hrsc=HRSC),
        files={p.name: dict(bytes=p.stat().st_size, sha256=hashlib.sha256(p.read_bytes()).hexdigest())
               for p in sorted(OUT.iterdir()) if p.name.startswith(('gale-', 'bradbury-'))},
        panorama=panorama_audit)
    (OUT / 'gale-audit.json').write_text(json.dumps(audit, indent=2) + '\n', encoding='utf-8')
    print('Prepared', len(tiles), 'height grids; packaged',
          sum(p.stat().st_size for p in OUT.iterdir() if p.name.startswith(('gale-', 'bradbury-'))), 'bytes', flush=True)


if __name__ == '__main__':
    main()
