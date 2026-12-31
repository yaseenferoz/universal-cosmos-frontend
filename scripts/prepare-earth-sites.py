"""Prepare measured terrain and imagery at three places on Earth for the surface explorer.

Everything packaged here is a measurement; no relief, rocks or colour are invented.
  Mount Everest   Copernicus DEM GLO-30 heights and Sentinel-2 L2A colour (13 November 2023)
  Grand Canyon    USGS 3DEP lidar heights and USDA NAIP colour (July 2023), at Mather Point
  Meteor Crater   USGS 3DEP lidar heights and NAIP colour (June 2023), on the north rim

Height tiers, coarse to fine (metres above mean sea level; geodetic latitude on a sphere of the
WGS84 equatorial radius, see earth_grids.py):
  global    ETOPO1 Ice Surface, 0.25-degree cell means, the sea floor raised to sea level (shared)
  regional  roughly 200 m posts across 140-250 km, so distant ranges stand on the horizon
  context   10-60 m posts across the view
  local     2-30 m posts where the explorer stands
Imagery is resampled onto north-up tangent-plane grids, one per tier.

Requires NumPy, SciPy and Pillow; sources are cached in .local/asset-source/earth.
Run: python scripts/prepare-earth-sites.py [everest] [grand-canyon] [meteor-crater]
"""
from __future__ import annotations

import hashlib
import json
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from earth_grids import (EARTH_RADIUS as RADIUS, CopernicusDem, GeoGrid, Sentinel2Scene, etopo_global,  # noqa: E402
                         export_image, plane_grid, post_bounds, post_box, stac_search)
from site_grids import bilinear, block_mean, height_tier, make_tiles, srgb_encode  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / '.local' / 'asset-source' / 'earth'
RANGES, EXPORTS, STAC = CACHE / 'ranges', CACHE / 'exports', CACHE / 'stac'
OUT = ROOT / 'public' / 'terrain' / 'earth'
URL_BASE = '/terrain/earth'
VERSION = '2026-12-30-v1'
DEP = 'https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer'
NAIP = 'https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer'
NAIP_NATIVE_M = 0.3
METRES_PER_DEGREE = RADIUS * math.pi / 180

COPERNICUS_NOTICE = ('produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH '
                     '2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved')
COPERNICUS_LIABILITY = ('The organisations in charge of the Copernicus programme by law or by delegation do not incur any '
                        'liability for any use of the Copernicus WorldDEM-30.')


def srgb_decode(encoded: np.ndarray) -> np.ndarray:
    return np.where(encoded <= 0.04045, encoded / 12.92, np.power((encoded + 0.055) / 1.055, 2.4))


def scale_note(lat: float) -> str:
    """How far the sphere's distances at this latitude are from the WGS84 ellipsoid's."""
    e2 = (2 - 1 / 298.257223563) / 298.257223563
    w = 1 - e2 * math.sin(math.radians(lat)) ** 2
    north = 1 / ((1 - e2) / w ** 1.5) - 1
    east = math.sqrt(w) - 1
    return f'{north * 100:.2f} percent long north-south and {-east * 100:.2f} percent short east-west'


def coordinates_text(lat: float, height_datum: str) -> str:
    return (f'Geodetic latitude and east-positive longitude in degrees on WGS84, drawn unchanged on a sphere of the WGS84 '
            f'equatorial radius (6378137 m): the local vertical is the ellipsoid normal, so the Sun and stars stand at their '
            f'true altitudes, while distances here are {scale_note(lat)}. Heights are metres above {height_datum}, drawn above '
            f'that sphere. Body-fixed +Y north, +X lon0, east-positive longitude toward -Z. Grids contain inclusive posts, row0 north.')


def save_rgb(name: str, linear: np.ndarray, minimum_valid: float) -> dict:
    """Linear colour stored sRGB-encoded; pixels without data are transparent (the global map shows)."""
    valid = np.isfinite(linear).all(axis=2)
    if valid.mean() < minimum_valid:
        raise RuntimeError(f'{name}: only {valid.mean():.4f} of the pixels are observed')
    encoded = np.round(srgb_encode(np.where(valid[..., None], linear, 0)) * 255).astype(np.uint8)
    path = OUT / f'{name}.webp'
    if valid.all():
        Image.fromarray(encoded, 'RGB').save(path, 'WEBP', quality=86, method=6)
    else:
        alpha = np.where(valid, 255, 0).astype(np.uint8)
        Image.fromarray(np.dstack([encoded, alpha]), 'RGBA').save(path, 'WEBP', quality=86, method=6)
    return dict(url=f'{URL_BASE}/{path.name}', observedFraction=float(valid.mean()),
                meanLinear=[round(float(v), 4) for v in np.nanmean(np.where(valid[..., None], linear, np.nan), axis=(0, 1))])


def sample_tier(grid: np.ndarray, bounds: dict, lat, lon) -> np.ndarray:
    rows = (bounds['north'] - np.asarray(lat)) / (bounds['north'] - bounds['south']) * (grid.shape[0] - 1)
    cols = (np.asarray(lon) - bounds['west']) / (bounds['east'] - bounds['west']) * (grid.shape[1] - 1)
    return bilinear(grid, rows, cols)


def require_complete(name: str, grid: np.ndarray) -> None:
    fraction = float(np.isfinite(grid).mean())
    print(f'  {name}: {fraction:.5f} observed, {np.nanmin(grid):.1f} to {np.nanmax(grid):.1f} m', flush=True)
    if fraction < 1:
        raise RuntimeError(f'{name} heights are only {fraction:.5f} observed')


# --- shared global tier -------------------------------------------------------------------

def global_tier() -> tuple[np.ndarray, dict, dict]:
    heights, info = etopo_global(CACHE)
    path = OUT / 'etopo1-global-4ppd.f32'
    data = np.ascontiguousarray(heights, dtype='<f4').tobytes()
    if not path.exists() or path.read_bytes() != data:  # shared by every site: rewrite only on change
        partial = path.with_suffix('.part')
        partial.write_bytes(data)
        partial.replace(path)
    tile = dict(id='etopo1-global-4ppd', url=f'{URL_BASE}/{path.name}',
                bounds=dict(west=-179.875, east=179.875, south=-89.875, north=89.875), width=1440, height=720,
                resolutionM=2 * math.pi * RADIUS / 1440, sourceId='etopo1-ice', byteLength=path.stat().st_size, tier='global')
    source = dict(
        id='etopo1-ice', title='ETOPO1 Global Relief Model, Ice Surface, 1 arc-minute',
        sourceUrl='https://www.ngdc.noaa.gov/mgg/global/global.html', assetUrl=info['url'],
        attribution='NOAA National Centers for Environmental Information (Amante and Eakins 2009), read through NOAA ERDDAP',
        license='NOAA: may be used and redistributed for free; not intended for legal use. Cite Amante, C. and B. W. Eakins (2009), '
                'ETOPO1 1 Arc-Minute Global Relief Model, NOAA Technical Memorandum NESDIS NGDC-24.',
        nativeResolutionM=1852,
        notes=f'Mean of each 0.25-degree cell (every third 1-minute post, trapezoid-weighted), metres above mean sea level. The sea floor '
              f'(down to {info["rawMinM"]:.0f} m in these cells) and land below sea level are raised to 0 m, because the explorer draws '
              'no water: the sea surface is the visible surface. Global context only.')
    return heights, tile, source


def global_sample(heights: np.ndarray, lat: float, lon: float) -> float:
    return float(bilinear(heights, np.array([(89.875 - lat) * 4]), np.array([(lon + 179.875) * 4]))[0])


# --- USGS 3DEP and NAIP -------------------------------------------------------------------

def dep_tier(lat: float, lon: float, posts_east: int, posts_north: int, step_arcsec: float, oversample: int = 2):
    """3DEP heights at posts of `step_arcsec`, each the mean of oversample x oversample bilinear
    samples the ImageServer takes from its best-available DEMs (1 m lidar here)."""
    box = post_box(lat, lon, posts_east, posts_north, step_arcsec / 3600)
    raw = export_image(DEP, box, posts_east * oversample, posts_north * oversample, EXPORTS,
                       pixel_type='F32', image_format='tiff', max_px=4000).astype(np.float32)
    raw[~np.isfinite(raw) | (raw < -500) | (raw > 9000)] = np.nan
    return block_mean(raw, oversample, minimum_valid=1.0), post_bounds(box, posts_east, posts_north)


def naip_plane(lat0: float, lon0: float, size_px: int, pixel_m: float):
    """NAIP natural colour (bands 1-3) on a tangent-plane grid. The ImageServer window is read in
    latitude/longitude at half the output spacing (or native), averaged in linear light, then
    resampled bilinearly. All-zero pixels are no data."""
    lat, lon, bounds, plane = plane_grid(lat0, lon0, size_px, pixel_m, RADIUS)
    oversample = 2 if pixel_m >= 2 * NAIP_NATIVE_M else 1
    step = pixel_m / oversample / METRES_PER_DEGREE
    pad = 3 * step * oversample
    west, north = bounds['west'] - pad / math.cos(math.radians(lat0)), bounds['north'] + pad
    width = int(math.ceil((bounds['east'] + pad / math.cos(math.radians(lat0)) - west) / step / oversample)) * oversample
    height = int(math.ceil((north - bounds['south'] + pad) / step / oversample)) * oversample
    box = (west, north - height * step, west + width * step, north)
    # Fine scales in requests of at most 1024 px: 2000 px ones there time out at the gateway.
    raw = export_image(NAIP, box, width, height, EXPORTS, pixel_type='U8', image_format='png', bands=[0, 1, 2],
                       max_px=2000 if pixel_m >= 20 else 1024)
    missing = raw.max(axis=2) == 0
    reduced = GeoGrid(np.empty((height // oversample, width // oversample), dtype=np.uint8), box)  # geometry only
    out = np.empty((size_px, size_px, 3), dtype=np.float32)
    rows, cols = reduced.row(lat), reduced.col(lon)
    for channel in range(3):
        values = srgb_decode(raw[..., channel].astype(np.float32) / 255).astype(np.float32)
        values[missing] = np.nan
        out[..., channel] = bilinear(block_mean(values, oversample, minimum_valid=0.9), rows, cols)
    return out, bounds, plane


def naip_source(year_note: str) -> dict:
    return dict(
        id='usda-naip', title='USDA National Agriculture Imagery Program (NAIP) orthoimagery, 30 cm',
        sourceUrl='https://naip-usdaonline.hub.arcgis.com/', assetUrl=NAIP,
        attribution='USDA Farm Production and Conservation Business Center (FSA Aerial Photography Field Office), via the USGS National Map',
        license='U.S. Government work, public domain.', nativeResolutionM=NAIP_NATIVE_M,
        notes=f'Natural colour (bands 1-3) from airborne survey cameras, {year_note}. Display colour balanced per survey block, not '
              'calibrated reflectance; summer shadows are short. Read in latitude/longitude, averaged in linear light, resampled onto '
              'north-up plane grids.')


def dep_source(project: str) -> dict:
    return dict(
        id='usgs-3dep', title='USGS 3D Elevation Program (3DEP), best-available DEM',
        sourceUrl='https://www.usgs.gov/3d-elevation-program', assetUrl=DEP,
        attribution=f'U.S. Geological Survey, 3D Elevation Program; lidar project {project}',
        license='U.S. Government work, public domain; please credit the USGS.', nativeResolutionM=1,
        notes=f'Bare-earth lidar DEM ({project}) at 1 m, with 1/3 arc-second (about 10 m) seamless DEM beyond the survey; heights above '
              'NAVD88 (about mean sea level). Read through the ImageServer in latitude/longitude with bilinear sampling and averaged '
              '2 x 2 into each post.')


# --- Mount Everest ------------------------------------------------------------------------

EVEREST_SUMMIT = (27.98806, 86.92528)   # surveyed summit (China-Nepal 2020: 8848.86 m)
EVEREST_HEIGHT_M = 8848.86
EVEREST_DATE = '2023-11-13'
PEAKS = [('Lhotse', 27.96167, 86.93306, 8516), ('Makalu', 27.88972, 87.08889, 8485), ('Cho Oyu', 28.09417, 86.66083, 8188),
         ('Nuptse', 27.96722, 86.88611, 7861), ('Ama Dablam', 27.86139, 86.86139, 6812)]


def copernicus_peak(dem: CopernicusDem, lat: float, lon: float, radius_px: int = 40) -> tuple[float, float, float]:
    r, c = int(round(float(dem.row(lat)))), int(round(float(dem.col(lon))))
    window = dem.window(r - radius_px, r + radius_px, c - radius_px, c + radius_px)
    i, j = np.unravel_index(np.nanargmax(window), window.shape)
    return float(window[i, j]), float(dem.lat(r - radius_px + i)), float(dem.lon(c - radius_px + j))


def sentinel_items(bbox: list[float]) -> list[dict]:
    """Granules of the 13 November 2023 Sentinel-2A pass (one orbit, all under 1% cloud), then the
    neighbouring orbit three days later and 3 December 2023 for any corner the swath misses."""
    passes = [('2023-11-13', 'S2A'), ('2023-11-16', 'S2A'), ('2023-12-03', 'S2A')]
    found = stac_search(STAC, bbox, '2023-11-13T00:00:00Z/2023-12-03T23:59:59Z', 2)
    items = []
    for date, satellite in passes:
        chosen = [item for item in found if item['properties']['datetime'][:10] == date and item['id'].startswith(satellite)]
        chosen.sort(key=lambda item: (item['properties'].get('s2:nodata_pixel_percentage', 0), item['properties']['eo:cloud_cover']))
        items += chosen
    if not items or items[0]['properties']['datetime'][:10] != EVEREST_DATE:
        raise RuntimeError('The 13 November 2023 granules were not found')
    return items


def sentinel_plane(lat0: float, lon0: float, size_px: int, pixel_m: float, level: int):
    """Fill the plane from each granule in turn, opening only those whose footprint still overlaps
    pixels without data."""
    lat, lon, bounds, plane = plane_grid(lat0, lon0, size_px, pixel_m, RADIUS)
    out = np.full((size_px, size_px, 3), np.nan, dtype=np.float32)
    used = []
    for item in sentinel_items([bounds['west'], bounds['south'], bounds['east'], bounds['north']]):
        missing = ~np.isfinite(out).all(axis=2)
        if not missing.any():
            break
        west, south, east, north = item['bbox']
        near = missing & (lat >= south) & (lat <= north) & (lon >= west) & (lon <= east)
        if not near.any():
            continue
        scene = Sentinel2Scene(item, RANGES, level)
        values = scene.sample(lat[near], lon[near])
        filled = np.isfinite(values).all(axis=1)
        if filled.any():
            out[near] = values
            used.append(dict(id=scene.id, pixels=int(filled.sum())))
            print(f'    {scene.id}: {int(filled.sum())} pixels', flush=True)
    return np.clip(out, 0, 1), bounds, plane, used


def everest() -> dict:
    lat0, lon0 = EVEREST_SUMMIT
    print('Everest: Copernicus GLO-30 heights', flush=True)
    full = CopernicusDem(RANGES, 0)
    summit_m, summit_lat, summit_lon = copernicus_peak(full, lat0, lon0)
    regional, regional_bounds, _ = height_tier(CopernicusDem(RANGES, 2), lat0, lon0, 1281, 2, 0, posts_north=769, valid_range=9000)
    context, context_bounds, _ = height_tier(CopernicusDem(RANGES, 1), lat0, lon0, 897, 1, 0, valid_range=9000)
    local, local_bounds, _ = height_tier(full, summit_lat, summit_lon, 513, 1, 0, valid_range=9000)
    for name, grid in [('regional', regional), ('context', context), ('local', local)]:
        require_complete(name, grid)
    # The explorer stands at the surveyed summit, on the model's surface there. The model's own highest
    # post lies north of it, on the North Face, which the photograph shows in shadow.
    landing_m = float(sample_tier(local, local_bounds, np.array([lat0]), np.array([lon0]))[0])
    offset_m = math.hypot((summit_lat - lat0) * METRES_PER_DEGREE, (summit_lon - lon0) * METRES_PER_DEGREE * math.cos(math.radians(lat0)))
    print(f'  surveyed summit: model surface {landing_m:.1f} m; the model\'s highest post {summit_m:.1f} m lies {offset_m:.0f} m away',
          flush=True)
    peaks = [dict(name='Everest', surveyedM=EVEREST_HEIGHT_M, modelM=summit_m, latDeg=summit_lat, lonDeg=summit_lon)]
    for name, lat, lon, height in PEAKS:
        model, plat, plon = copernicus_peak(full, lat, lon)
        peaks.append(dict(name=name, surveyedM=height, modelM=model, latDeg=plat, lonDeg=plon))
    for peak in peaks:
        print(f'  {peak["name"]}: model {peak["modelM"]:.0f} m, surveyed {peak["surveyedM"]:.0f} m', flush=True)

    print('Everest: Sentinel-2 imagery', flush=True)
    imagery = {}
    for tier, size, pixel, level, required in [('regional', 2048, 125.0, 3, 0.97), ('context', 2048, 27.0, 1, 1.0), ('local', 2048, 10.0, 0, 1.0)]:
        values, bounds, plane, used = sentinel_plane(summit_lat, summit_lon, size, pixel, level)
        saved = save_rgb(f'everest-{tier}-image', values, required)
        imagery[tier] = dict(url=saved['url'], bounds=bounds, sourceResolutionM=pixel, sourceId='sentinel-2-l2a', plane=plane)
        print(f'  {tier}: observed {saved["observedFraction"]:.4f}, mean {saved["meanLinear"]}, granules {[u["id"] for u in used]}', flush=True)
        imagery[tier + '-audit'] = dict(saved, granules=used)

    deficit = EVEREST_HEIGHT_M - summit_m
    sources = [
        dict(id='copernicus-glo30', title='Copernicus DEM GLO-30 (Copernicus WorldDEM-30), 1 arc-second',
             sourceUrl='https://registry.opendata.aws/copernicus-dem/', assetUrl=CopernicusDem.tile_url(27, 86),
             attribution=COPERNICUS_NOTICE,
             license=f'Copernicus DEM GLO-30 licence (free and open instance): reproduction, distribution and modification permitted. {COPERNICUS_LIABILITY}',
             nativeResolutionM=30,
             notes=f'Digital surface model (snow and ice surface) from TanDEM-X radar interferometry, 2011-2015, heights above the EGM2008 '
                   f'geoid. Regional posts are 8 arc-second means (from the file\'s 4 arc-second averaged overview), context 2 arc-second '
                   f'means, local the 1 arc-second posts (about 31 m north-south, 27 m east-west). Radar smooths sharp summits: the model\'s '
                   f'highest post on Everest is {summit_m:.0f} m, {deficit:.0f} m below the surveyed {EVEREST_HEIGHT_M} m (2020), and lies '
                   f'{offset_m:.0f} m north of the surveyed summit, where the model\'s surface is {landing_m:.0f} m; Lhotse '
                   f'stands {peaks[1]["surveyedM"] - peaks[1]["modelM"]:.0f} m and Makalu {peaks[2]["surveyedM"] - peaks[2]["modelM"]:.0f} m '
                   'low. Nothing is added to restore them.'),
        dict(id='sentinel-2-l2a', title='Copernicus Sentinel-2A Level-2A surface reflectance, 13 November 2023',
             sourceUrl='https://registry.opendata.aws/sentinel-2-l2a-cogs/', assetUrl=scene_asset(summit_lat, summit_lon),
             attribution='Contains modified Copernicus Sentinel data 2023; processed by ESA, cloud-optimised by Element 84 (Earth Search)',
             license='Copernicus Sentinel data legal notice: free, full and open access, including reproduction, distribution, '
                     'communication to the public, adaptation and modification.',
             nativeResolutionM=10,
             notes='Bottom-of-atmosphere reflectance in bands 4, 3 and 2 (665, 560 and 490 nm), shown directly as linear red, green and '
                   'blue (the bands are not exactly the sRGB primaries). One orbit at about 10:30 local time, the Sun 42 degrees high in '
                   'the south-south-east, so its shadows remain on north faces; the explorer lights the terrain again. Granules of the '
                   'neighbouring orbits fill the corners the swath misses. Regional colour is read from the 80 m overview, context from '
                   'the 20 m overview.'),
    ]
    return dict(
        id='earth-everest', prefix='everest', label='Mount Everest · summit', lat=lat0, lon=lon0,
        heading=140, landing_label='Mount Everest · the surveyed summit', desired=30, landing_radius=400,
        tiers=[('regional', regional, regional_bounds, 'copernicus-glo30', 8 * 30.87), ('context', context, context_bounds, 'copernicus-glo30', 2 * 30.87),
               ('local', local, local_bounds, 'copernicus-glo30', 30.87)],
        blends=dict(regionalBlendM=8000, contextBlendM=1500, localBlendM=300),
        imagery=imagery, sources=sources, illustrativeRocks=False,
        coordinates=coordinates_text(lat0, 'the EGM2008 geoid (about mean sea level)'),
        audit=dict(peaks=peaks, summitDeficitM=deficit, surveyedSummitModelM=landing_m, modelPeakOffsetM=offset_m))


def scene_asset(lat: float, lon: float) -> str:
    for item in sentinel_items([lon - 0.01, lat - 0.01, lon + 0.01, lat + 0.01]):
        scene = Sentinel2Scene(item, RANGES, 0)
        if np.isfinite(scene.sample(np.array([lat]), np.array([lon]))).all():
            return scene.bands[0]['href']
    raise RuntimeError('No granule covers the summit')


# --- Grand Canyon (Mather Point) ----------------------------------------------------------

MATHER_POINT = (36.0617, -112.1077)


def grand_canyon() -> dict:
    lat, lon = MATHER_POINT
    view_lat = lat + 5000 / METRES_PER_DEGREE  # the context tier reaches across to the North Rim
    print('Grand Canyon: 3DEP heights', flush=True)
    regional, regional_bounds = dep_tier(view_lat, lon, 897, 897, 6.4)
    context, context_bounds = dep_tier(view_lat, lon, 897, 897, 1.0)
    local, local_bounds = dep_tier(lat, lon, 513, 513, 0.08)
    for name, grid in [('regional', regional), ('context', context), ('local', local)]:
        require_complete(name, grid)
    site_m = float(sample_tier(local, local_bounds, np.array([lat]), np.array([lon]))[0])
    river_m = float(np.nanmin(context))
    north_rim = float(sample_tier(context, context_bounds, np.array([36.198]), np.array([-112.052]))[0])
    print(f'  Mather Point {site_m:.1f} m, lowest context post {river_m:.1f} m, Bright Angel Point {north_rim:.1f} m', flush=True)

    print('Grand Canyon: NAIP imagery', flush=True)
    imagery = {}
    for tier, centre, size, pixel in [('regional', (view_lat, lon), 2048, 90.0), ('context', (view_lat, lon), 2048, 14.0), ('local', (lat, lon), 2048, 0.6)]:
        values, bounds, plane = naip_plane(centre[0], centre[1], size, pixel)
        saved = save_rgb(f'grand-canyon-{tier}-image', values, 0.999)
        imagery[tier] = dict(url=saved['url'], bounds=bounds, sourceResolutionM=pixel, sourceId='usda-naip', plane=plane)
        imagery[tier + '-audit'] = saved
        print(f'  {tier}: observed {saved["observedFraction"]:.4f}, mean {saved["meanLinear"]}', flush=True)
    return dict(
        id='earth-grand-canyon', prefix='grand-canyon', label='Grand Canyon · Mather Point', lat=lat, lon=lon,
        heading=0, landing_label='Grand Canyon · Mather Point, South Rim', desired=2, landing_radius=400,
        tiers=[('regional', regional, regional_bounds, 'usgs-3dep', 6.4 * 30.8), ('context', context, context_bounds, 'usgs-3dep', 30.8),
               ('local', local, local_bounds, 'usgs-3dep', 0.08 * 30.8)],
        blends=dict(regionalBlendM=6000, contextBlendM=800, localBlendM=60),
        imagery=imagery, sources=[dep_source('AZ_GrandCanyonNP_2019'), naip_source('flown 15 July 2023 over the canyon')],
        coordinates=coordinates_text(lat, 'NAVD88 (about mean sea level); the global tier is ETOPO1 above mean sea level'),
        audit=dict(matherPointM=site_m, lowestContextM=river_m, brightAnglePointM=north_rim))


# --- Meteor Crater (Barringer Crater) -----------------------------------------------------

CRATER_CENTRE = (35.0272, -111.0225)


def meteor_crater() -> dict:
    lat, lon = CRATER_CENTRE
    print('Meteor Crater: 3DEP heights', flush=True)
    regional, regional_bounds = dep_tier(lat, lon, 897, 897, 6.0)
    context, context_bounds = dep_tier(lat, lon, 769, 769, 0.3)
    local, local_bounds = dep_tier(lat, lon, 769, 769, 0.08)
    for name, grid in [('regional', regional), ('context', context), ('local', local)]:
        require_complete(name, grid)
    # The rim crest along each of 360 bearings: the highest post 300-900 m from the centre.
    radius = np.arange(300, 900, 2.0)
    bearings = np.radians(np.arange(0, 360, 1.0))
    crest = []
    for bearing in bearings:
        plat = lat + radius * math.cos(bearing) / METRES_PER_DEGREE
        plon = lon + radius * math.sin(bearing) / (METRES_PER_DEGREE * math.cos(math.radians(lat)))
        profile = sample_tier(local, local_bounds, plat, plon)
        k = int(np.nanargmax(profile))
        crest.append((radius[k], profile[k], plat[k], plon[k]))
    crest_radius = np.array([c[0] for c in crest])
    crest_height = np.array([c[1] for c in crest])
    floor_m = float(np.nanmin(local))
    north = crest[0]
    diameter = float(np.mean(crest_radius[:180] + crest_radius[180:]))
    depth = float(np.mean(crest_height) - floor_m)
    plain = float(np.nanmedian(sample_tier(context, context_bounds,
                                           lat + 2500 * np.cos(bearings) / METRES_PER_DEGREE,
                                           lon + 2500 * np.sin(bearings) / (METRES_PER_DEGREE * math.cos(math.radians(lat))))))
    print(f'  rim crest diameter {diameter:.0f} m, mean crest {np.mean(crest_height):.0f} m, floor {floor_m:.0f} m, depth {depth:.0f} m, '
          f'plain 2.5 km out {plain:.0f} m; north crest {north[1]:.0f} m at {north[0]:.0f} m', flush=True)

    print('Meteor Crater: NAIP imagery', flush=True)
    imagery = {}
    for tier, size, pixel in [('regional', 2048, 80.0), ('context', 2048, 3.5), ('local', 2048, 0.9)]:
        values, bounds, plane = naip_plane(lat, lon, size, pixel)
        saved = save_rgb(f'meteor-crater-{tier}-image', values, 0.999)
        imagery[tier] = dict(url=saved['url'], bounds=bounds, sourceResolutionM=pixel, sourceId='usda-naip', plane=plane)
        imagery[tier + '-audit'] = saved
        print(f'  {tier}: observed {saved["observedFraction"]:.4f}, mean {saved["meanLinear"]}', flush=True)
    return dict(
        id='earth-meteor-crater', prefix='meteor-crater', label='Meteor Crater · north rim', lat=float(north[2]), lon=float(north[3]),
        heading=180, landing_label='Meteor Crater · north rim', desired=2, landing_radius=400,
        tiers=[('regional', regional, regional_bounds, 'usgs-3dep', 6.0 * 30.8), ('context', context, context_bounds, 'usgs-3dep', 0.3 * 30.8),
               ('local', local, local_bounds, 'usgs-3dep', 0.08 * 30.8)],
        blends=dict(regionalBlendM=5000, contextBlendM=300, localBlendM=60),
        imagery=imagery, sources=[dep_source('AZ_NorthEast_D23'), naip_source('flown 27 June 2023 over the crater')],
        coordinates=coordinates_text(lat, 'NAVD88 (about mean sea level); the global tier is ETOPO1 above mean sea level'),
        audit=dict(rimCrestDiameterM=diameter, meanCrestM=float(np.mean(crest_height)), floorM=floor_m, depthM=depth, plainM=plain,
                   northCrest=dict(radiusM=float(north[0]), heightM=float(north[1]), latDeg=float(north[2]), lonDeg=float(north[3]))))


# --- packaging ----------------------------------------------------------------------------

def package(site: dict, global_heights: np.ndarray, global_tile: dict, global_source: dict) -> None:
    prefix = site['prefix']
    tiles = [global_tile]
    for tier, grid, bounds, source_id, spacing in site['tiers']:
        tiles += make_tiles(grid, bounds, tier, round(spacing, 2), source_id, prefix, OUT, URL_BASE, site['imagery'][tier])
    bounds = {tier: b for tier, _, b, _, _ in site['tiers']}
    heights = [grid for _, grid, _, _, _ in site['tiers']]
    landing = dict(id=f'{prefix}-landing', label=site['landing_label'], latDeg=round(site['lat'], 7), lonDeg=round(site['lon'], 7),
                   radiusM=site['landing_radius'], desiredResolutionM=site['desired'], headingDeg=site['heading'])
    manifest = dict(
        id=site['id'], version=VERSION, bodyId='earth', radiusM=RADIUS,
        minElevationM=float(min(global_heights.min(), *(float(np.nanmin(g)) for g in heights))),
        maxElevationM=float(max(global_heights.max(), *(float(np.nanmax(g)) for g in heights))),
        globalResolutionM=global_tile['resolutionM'], coordinates=site['coordinates'],
        elevationUnits='meters', encoding='float32-le', landingRegion=landing, sources=[global_source, *site['sources']], tiles=tiles,
        regionalBounds=bounds['regional'], contextBounds=bounds['context'], localBounds=bounds['local'], **site['blends'])
    if 'illustrativeRocks' in site:
        manifest['illustrativeRocks'] = site['illustrativeRocks']
    name = ''.join(part.capitalize() for part in prefix.split('-'))
    payload = json.dumps(manifest, indent=2, ensure_ascii=False)
    (ROOT / f'src/services/terrain/earth{name}Manifest.ts').write_text(
        'import type { TerrainManifest } from "../../types/terrain";\n\n'
        '/** Generated by scripts/prepare-earth-sites.py; real measured source grids only. */\n'
        f'export const earth{name}TerrainManifest: TerrainManifest = {payload};\n', encoding='utf-8', newline='\n')
    files = {p.name: dict(bytes=p.stat().st_size, sha256=hashlib.sha256(p.read_bytes()).hexdigest())
             for p in sorted(OUT.iterdir()) if p.name.startswith(f'{prefix}-') and not p.name.endswith('.json')}
    audit = dict(site['audit'], landing=landing, landingHeightM=float(sample_tier(heights[-1], bounds['local'],
                                                                                    np.array([site['lat']]), np.array([site['lon']]))[0]),
                 globalAtLandingM=global_sample(global_heights, site['lat'], site['lon']),
                 imagery={k: v for k, v in site['imagery'].items() if k.endswith('-audit')}, files=files)
    (OUT / f'{prefix}-audit.json').write_text(json.dumps(audit, indent=2) + '\n', encoding='utf-8', newline='\n')
    print(f'{site["id"]}: {len(tiles)} grids, {sum(f["bytes"] for f in files.values())} bytes packaged', flush=True)


def main() -> None:
    builders = {'everest': everest, 'grand-canyon': grand_canyon, 'meteor-crater': meteor_crater}
    chosen = sys.argv[1:] or list(builders)
    for name in chosen:
        if name not in builders:
            raise SystemExit(f'Unknown site {name}; choose from {", ".join(builders)}')
    OUT.mkdir(parents=True, exist_ok=True)
    global_heights, global_tile, global_source = global_tier()
    for name in chosen:
        for stale in OUT.glob(f'{name}-*'):
            stale.unlink()
        package(builders[name](), global_heights, global_tile, global_source)


if __name__ == '__main__':
    main()
