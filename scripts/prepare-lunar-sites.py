"""Prepare measured terrain and orbital imagery at two more lunar landing sites.

  apollo11  Tranquility Base, where the Apollo 11 lunar module Eagle landed on 20 July 1969
  change4   Von Kármán crater on the far side, where Chang'e 4 landed on 3 January 2019

Everything packaged here is an observation; no relief, rocks or colour are invented.

Height tiers (metres relative to the 1,737.4 km sphere, planetocentric, east-positive, mean Earth frame):
  global    LOLA 4 pixels per degree (about 7.6 km), the file the Taurus-Littrow package already ships
  regional  SLDEM2015 (LOLA with SELENE Terrain Camera), 512 pixels per degree box-averaged 3 x 3
  context   LROC NAC stereo DTM, box-averaged (8 m at Apollo 11, 10 m at Chang'e 4)
  local     LROC NAC stereo DTM at its native posts (2 m at Apollo 11, 5 m at Chang'e 4)
Imagery is the LROC NAC orthophoto of each DTM (single-band brightness with the illumination of its
acquisition), resampled onto north-up tangent-plane grids around the landing site.

Lander positions: Apollo 11 from the LROC team's table of anthropogenic features (28 July 2016;
Wagner et al. 2017, Icarus 283, 92), Chang'e 4 from the LROC team's measurement on this DTM
(LROC image 1100, 2019). Both are in the same mean Earth/polar axis frame as the terrain.

Requires NumPy and Pillow; sources are read with HTTP range requests and cached in .local.
Run: python scripts/prepare-lunar-sites.py [apollo11|change4 ...]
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
from site_grids import MOON_RADIUS as RADIUS, Raster, RawGrid, bilinear, clamp_center, height_tier, make_tiles, plane_image, srgb_encode  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / '.local' / 'asset-source' / 'lunar-sites'
RANGES = CACHE / 'ranges'
OUT = ROOT / 'public' / 'terrain' / 'moon'
URL_BASE = '/terrain/moon'
LROC = 'https://pds.mcp.nasa.gov/data/store/img/lunar_reconnaissance_orbiter/pds4/lroc/lro-l-lroc-5-rdr/LROLRC_2001/'
LROC_PAGE = 'https://data.lroc.im-ldi.com/lroc/view_rdr/'
SLDEM = 'https://pds-geosciences.wustl.edu/lro/lro-l-lola-3-rdr-v1/lrolol_1xxx/data/sldem2015/tiles/float_img/'
SLDEM_PAGE = 'https://pds-geosciences.wustl.edu/missions/lro/lola.htm'
MOON_MANIFEST_TS = ROOT / 'src' / 'services' / 'terrain' / 'moonManifest.ts'

SITES = {
    'apollo11': dict(
        id='moon-apollo11', prefix='apollo11', module='moonApollo11Manifest.ts', export='moonApollo11TerrainManifest',
        landing_id='tranquility-base', label='Tranquility Base · Apollo 11 landing site',
        lat=0.67416, lon=23.47314,
        position='Lunar module Eagle (descent stage) from the LROC table of anthropogenic features, 28 July 2016 (Wagner et al. 2017): 0.67416 N, 23.47314 E, uncertainty 0.3 m',
        dtm='NAC_DTM_APOLLO11', ortho='M150361817_50CM', ortho_m=0.5, posting=2.0, rms=1.81, precision=0.77, tracks=7,
        acquired='22 January 2011 (NAC pairs M150361817 and M150368601)',
        context_step=4, context_posts=(385, 1025), local_posts=513,
        local_image=(2048, 0.5, 1), context_image=(2048, 2.0, 4),
        sldem='SLDEM2015_512_00N_30N_000_045_FLOAT.IMG', sldem_west=0, sldem_north=30,
        # Arrive 20 m west of the descent stage, facing it (east).
        arrive=(270, 20.0), heading=90),
    'change4': dict(
        id='moon-change4', prefix='change4', module='moonChange4Manifest.ts', export='moonChange4TerrainManifest',
        landing_id='von-karman', label="Von Kármán crater · Chang'e 4 landing site",
        lat=-45.4561, lon=177.5885,
        position="Chang'e 4 lander as located by the LROC team on this DTM (LROC image 1100, 2019): 45.4561 S, 177.5885 E, about 3 m uncertainty",
        dtm='NAC_DTM_CHANGE4', ortho='M1303619844_140CM', ortho_m=1.4, posting=5.0, rms=1.09, precision=1.5, tracks=24,
        acquired='1 February 2019 (NAC pairs M1303619844 and M1303640934), four weeks after the landing',
        # The lander is 4.4 km from the strip's ragged north end: 6.4 km is the largest square
        # around it with every post observed.
        context_step=2, context_posts=(641, 641), local_posts=513,
        local_image=(2048, 1.4, 1), context_image=(2048, 4.2, 3),
        sldem='SLDEM2015_512_60S_30S_135_180_FLOAT.IMG', sldem_west=135, sldem_north=-30,
        arrive=(270, 20.0), heading=90),
}
SLDEM_STEP, SLDEM_POSTS = 3, 769


def offset_position(lat: float, lon: float, azimuth_deg: float, distance_m: float) -> tuple[float, float]:
    """Point `distance_m` from (lat, lon) along an azimuth (degrees clockwise from north)."""
    delta, a, p1 = distance_m / RADIUS, math.radians(azimuth_deg), math.radians(lat)
    p2 = math.asin(math.sin(p1) * math.cos(delta) + math.cos(p1) * math.sin(delta) * math.cos(a))
    l2 = math.radians(lon) + math.atan2(math.sin(a) * math.sin(delta) * math.cos(p1), math.cos(delta) - math.sin(p1) * math.sin(p2))
    return math.degrees(p2), math.degrees(l2)


def moon_global() -> tuple[np.ndarray, dict]:
    """The LOLA 4 ppd grid already packaged for Taurus-Littrow (scripts/prepare-lunar-terrain.py)."""
    text = MOON_MANIFEST_TS.read_text(encoding='utf-8')
    manifest = json.loads(text[text.index('= {') + 2: text.rstrip().rindex('}') + 1])
    tile = next(t for t in manifest['tiles'] if t['tier'] == 'global')
    source = next(s for s in manifest['sources'] if s['id'] == tile['sourceId'])
    heights = np.fromfile(ROOT / 'public' / tile['url'].lstrip('/'), dtype='<f4').reshape(tile['height'], tile['width'])
    return heights.astype(np.float64), tile, source


def save_monochrome(name: str, values: np.ndarray, minimum_valid: float) -> dict:
    """8-bit orthophoto DN, treated as linear relative brightness, stored sRGB-encoded for precision."""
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


def grid_at(heights: np.ndarray, bounds: dict, lat, lon):
    rows = (bounds['north'] - lat) / (bounds['north'] - bounds['south']) * (heights.shape[0] - 1)
    cols = (lon - bounds['west']) / (bounds['east'] - bounds['west']) * (heights.shape[1] - 1)
    return bilinear(heights, np.asarray(rows, dtype=np.float64), np.asarray(cols, dtype=np.float64))


def lander_relief(heights: np.ndarray, bounds: dict, lat: float, lon: float, posting: float) -> float:
    """How far the stereo surface at the lander rises above a plane fitted 10-25 m around it (m)."""
    row = (bounds['north'] - lat) / (bounds['north'] - bounds['south']) * (heights.shape[0] - 1)
    col = (lon - bounds['west']) / (bounds['east'] - bounds['west']) * (heights.shape[1] - 1)
    north = np.broadcast_to((row - np.arange(heights.shape[0]))[:, None] * posting, heights.shape)
    east = np.broadcast_to((np.arange(heights.shape[1]) - col)[None, :] * posting, heights.shape)
    distance = np.hypot(north, east)
    ring = (distance >= 10) & (distance <= 25)
    plane = np.linalg.lstsq(np.column_stack([np.ones(ring.sum()), east[ring], north[ring]]), heights[ring], rcond=None)[0]
    inner = distance <= max(4.0, posting)
    return float((heights[inner] - (plane[0] + plane[1] * east[inner] + plane[2] * north[inner])).max())


def prepare(key: str) -> None:
    site = SITES[key]
    prefix = site['prefix']
    for stale in OUT.glob(f'{prefix}-*'):
        stale.unlink()
    print(f'== {site["label"]}', flush=True)
    # The LROC archive throttles many parallel requests: a few large ones.
    dtm = Raster(LROC + f'DATA/SDP/NAC_DTM/{key.upper()}/{site["dtm"]}.TIF', RANGES, RADIUS, workers=2)
    ortho = Raster(LROC + f'EXTRAS/BROWSE/NAC_DTM/{key.upper()}/{site["dtm"]}_{site["ortho"]}.TIF', RANGES, RADIUS, workers=2)
    if abs(dtm.x0 - ortho.x0) > dtm.dx or abs(dtm.y0 - ortho.y0) > dtm.dy or abs(dtm.dx / ortho.dx - site['posting'] / site['ortho_m']) > 1e-6:
        raise RuntimeError('The orthophoto must share the DTM registration')
    sldem = RawGrid(SLDEM + site['sldem'], RANGES, RADIUS, 23040, 15360, site['sldem_west'], site['sldem_north'], 512, scale=1000)
    global_heights, global_tile, global_source = moon_global()

    print('Regional SLDEM2015 heights', flush=True)
    span = SLDEM_POSTS * SLDEM_STEP
    regional_lat, regional_lon = clamp_center(sldem, site['lat'], site['lon'], span)
    regional, regional_bounds, regional_window = height_tier(sldem, regional_lat, regional_lon, SLDEM_POSTS, SLDEM_STEP, 260_000_000)
    step = site['context_step']
    posts_east, posts_north = site['context_posts']
    context_lat, context_lon = clamp_center(dtm, site['lat'], site['lon'], posts_east * step, margin=24, span_north=posts_north * step)
    print(f'Context LROC heights ({site["posting"] * step:g} m posts)', flush=True)
    context, context_bounds, context_window = height_tier(dtm, context_lat, context_lon, posts_east, step, 200_000_000, posts_north)
    print(f'Local LROC heights ({site["posting"]:g} m posts)', flush=True)
    local, local_bounds, local_window = height_tier(dtm, site['lat'], site['lon'], site['local_posts'], 1, 60_000_000)
    for name, grid, required in [('regional', regional, 1.0), ('context', context, 0.9995), ('local', local, 1.0)]:
        fraction = float(np.isfinite(grid).mean())
        print(f'  {name}: {grid.shape[1]} x {grid.shape[0]} posts, {fraction:.5f} observed', flush=True)
        if fraction < required:
            raise RuntimeError(f'{name} heights are only {fraction:.4f} observed')

    # Agreement between the LROC and SLDEM2015 models across the context tier (reported, not adjusted).
    rows = np.linspace(0, context.shape[0] - 1, 41).astype(int)
    cols = np.linspace(0, context.shape[1] - 1, 21).astype(int)
    lat = context_bounds['north'] - (context_bounds['north'] - context_bounds['south']) * rows / (context.shape[0] - 1)
    lon = context_bounds['west'] + (context_bounds['east'] - context_bounds['west']) * cols / (context.shape[1] - 1)
    grid_lat, grid_lon = np.meshgrid(lat, lon, indexing='ij')
    differences = context[np.ix_(rows, cols)] - grid_at(regional, regional_bounds, grid_lat, grid_lon)
    offset, spread = float(np.nanmedian(differences)), float(np.nanstd(differences))
    site_height = float(grid_at(local, local_bounds, site['lat'], site['lon']))
    relief = lander_relief(local, local_bounds, site['lat'], site['lon'], site['posting'])
    print(f'  the stereo surface rises {relief:.2f} m at the lander above the ground 10-25 m around it', flush=True)
    print(f'  LROC minus SLDEM2015: median {offset:.1f} m, spread {spread:.1f} m; ground at the lander {site_height:.1f} m', flush=True)

    print('Local orthophoto', flush=True)
    size, pixel, prefilter = site['local_image']
    local_image, local_image_bounds, local_plane = plane_image(ortho, site['lat'], site['lon'], size, pixel, prefilter, 400_000_000, RADIUS)
    print('Context orthophoto', flush=True)
    size, pixel, prefilter = site['context_image']
    context_image, context_image_bounds, context_plane = plane_image(ortho, site['lat'], site['lon'], size, pixel, prefilter, 400_000_000, RADIUS)

    ortho_id, dtm_id, sldem_id = f'lroc-{prefix}-ortho', f'lroc-{prefix}-dtm', f'sldem2015-{prefix}'
    imagery = {}
    for tier, values, bounds, plane, resolution, minimum in [
        ('context', context_image, context_image_bounds, context_plane, site['context_image'][1], 0.5),
        ('local', local_image, local_image_bounds, local_plane, site['local_image'][1], 0.999),
    ]:
        saved = save_monochrome(f'{prefix}-{tier}-image', values, minimum)
        imagery[tier] = dict(url=saved['url'], bounds=bounds, sourceResolutionM=resolution, sourceId=ortho_id, plane=plane,
                             monochrome=dict(meanLinear=saved['meanLinear']))
        print(f'  {tier} image: mean {saved["meanLinear"]:.3f}, observed {saved["observedFraction"]:.4f}', flush=True)

    # A close look at the lander in the orbital image, to check the coordinates by eye.
    centre = local_image.shape[0] // 2
    reach = int(30 / site['local_image'][1])
    crop = np.nan_to_num(local_image[centre - reach:centre + reach, centre - reach:centre + reach]).astype(np.uint8)
    check = CACHE / f'{prefix}-lander-check.png'
    CACHE.mkdir(parents=True, exist_ok=True)
    Image.fromarray(crop).resize((crop.shape[1] * 4, crop.shape[0] * 4), Image.NEAREST).save(check)

    tiles = [global_tile]
    tiles += make_tiles(regional, regional_bounds, 'regional', round(SLDEM_STEP * 2 * math.pi * RADIUS / (360 * 512), 1), sldem_id, prefix, OUT, URL_BASE, None)
    tiles += make_tiles(context, context_bounds, 'context', site['posting'] * step, dtm_id, prefix, OUT, URL_BASE, imagery['context'])
    tiles += make_tiles(local, local_bounds, 'local', site['posting'], dtm_id, prefix, OUT, URL_BASE, imagery['local'])

    dtm_url = LROC + f'DATA/SDP/NAC_DTM/{key.upper()}/{site["dtm"]}.TIF'
    sources = [
        global_source,
        dict(id=sldem_id, title='SLDEM2015: LOLA and SELENE Terrain Camera merged lunar DEM, 512 pixels per degree',
             sourceUrl=SLDEM_PAGE, assetUrl=SLDEM + site['sldem'], attribution='NASA/GSFC LOLA team and JAXA SELENE (Barker et al. 2016, Icarus 273, 346)',
             license='NASA PDS publicly released mission data; cite Barker et al. 2016.', nativeResolutionM=round(2 * math.pi * RADIUS / (360 * 512), 1),
             notes=f'Box-averaged 3 x 3 (about {SLDEM_STEP * 59.2:.0f} m north-south) over {SLDEM_POSTS} x {SLDEM_POSTS} posts. Its heights sit {offset:.1f} m (median, spread {spread:.1f} m) from the LROC DTM in their overlap; the tiers blend rather than adjust.'),
        dict(id=dtm_id, title=f'LROC NAC stereo DTM {site["dtm"]}, {site["posting"]:g} m posts',
             sourceUrl=LROC_PAGE + site['dtm'], assetUrl=dtm_url, attribution='NASA/GSFC/Arizona State University / LROC team (Henriksen et al. 2017, Icarus 283, 122)',
             license='NASA PDS publicly released mission data; retain NASA/GSFC/ASU attribution.', nativeResolutionM=site['posting'],
             relativePrecisionM=site['precision'], lolaComparisonRmsM=site['rms'],
             notes=f'Planetocentric, east-positive, relative to the 1737.4 km sphere; tied to {site["tracks"]} LOLA tracks with {site["rms"]} m RMS. Acquired {site["acquired"]}. Native posts within {site["local_posts"] // 2 * site["posting"]:.0f} m of the lander; box means beyond. Stereo matching smooths features smaller than a few posts; individual boulders are not resolved.'),
        dict(id=ortho_id, title=f'LROC NAC orthophoto {site["ortho"].split("_")[0]}, {site["ortho_m"]:g} m',
             sourceUrl=LROC_PAGE + site['dtm'], assetUrl=LROC + f'EXTRAS/BROWSE/NAC_DTM/{key.upper()}/{site["dtm"]}_{site["ortho"]}.TIF',
             attribution='NASA/GSFC/Arizona State University / LROC team', license='NASA PDS publicly released mission data; retain NASA/GSFC/ASU attribution.',
             nativeResolutionM=site['ortho_m'],
             notes=f'Single-band brightness orthorectified on the DTM, with the illumination and shadows of {site["acquired"].split(" (")[0]}. It sets brightness only; the colour is the global map beneath.'),
    ]
    arrive_lat, arrive_lon = offset_position(site['lat'], site['lon'], *site['arrive'])
    landing = dict(id=site['landing_id'], label=site['label'], latDeg=round(arrive_lat, 7), lonDeg=round(arrive_lon, 7),
                   radiusM=400, desiredResolutionM=site['posting'], headingDeg=site['heading'])
    measured = [grid[np.isfinite(grid)] for grid in (regional, context, local)]
    manifest = dict(
        id=site['id'], version='2026-12-30-v1', bodyId='moon', radiusM=RADIUS,
        minElevationM=float(min(global_heights.min(), *(values.min() for values in measured))),
        maxElevationM=float(max(global_heights.max(), *(values.max() for values in measured))),
        globalResolutionM=global_tile['resolutionM'],
        coordinates='Planetocentric latitude/east-positive longitude in degrees, mean Earth/polar axis frame. Heights are metres relative to the 1737400 m sphere. Body-fixed +Y north, +X lon0, east-positive longitude toward -Z. Grids contain inclusive posts, row0 north.',
        elevationUnits='meters', encoding='float32-le', landingRegion=landing, sources=sources, tiles=tiles,
        regionalBounds=regional_bounds, contextBounds=context_bounds, localBounds=local_bounds,
        regionalBlendM=3000, contextBlendM=300, localBlendM=60, illustrativeRocks=True,
        lander=dict(latDeg=site['lat'], lonDeg=site['lon'], position=site['position'], reliefM=round(relief, 1)))
    payload = json.dumps(manifest, indent=2, ensure_ascii=False)
    (ROOT / 'src' / 'services' / 'terrain' / site['module']).write_text(
        'import type { TerrainManifest } from "../../types/terrain";\n\n'
        '/** Generated by scripts/prepare-lunar-sites.py; real measured source grids only. */\n'
        f'export const {site["export"]}: TerrainManifest = {payload};\n', encoding='utf-8', newline='\n')
    audit = dict(
        landerGroundM=site_height, lrocMinusSldemMedianM=offset, lrocMinusSldemSpreadM=spread,
        windows=dict(regional=regional_window, context=context_window, local=local_window), regionalCenter=[regional_lat, regional_lon],
        contextCenter=[context_lat, context_lon], sources=dict(dtm=dtm_url, orthophoto=sources[3]['assetUrl'], sldem=SLDEM + site['sldem']),
        files={p.name: dict(bytes=p.stat().st_size, sha256=hashlib.sha256(p.read_bytes()).hexdigest())
               for p in sorted(OUT.glob(f'{prefix}-*')) if p.suffix in ('.f32', '.webp')})
    (OUT / f'{prefix}-audit.json').write_text(json.dumps(audit, indent=2) + '\n', encoding='utf-8')
    size_bytes = sum(p.stat().st_size for p in OUT.glob(f'{prefix}-*'))
    print(f'Prepared {len(tiles)} height grids; packaged {size_bytes} bytes; lander check image {check}', flush=True)


if __name__ == '__main__':
    for name in sys.argv[1:] or list(SITES):
        prepare(name)
