"""Prepare measured terrain, orbital imagery and the rover panorama at Perseverance's landing site.

Everything packaged here is an observation; no relief, rocks or colour are invented. The site is the
Octavia E. Butler landing site in Jezero Crater, Mars, where Perseverance touched down on 2021-02-18.

Height tiers (metres above the MOLA areoid, planetocentric, east-positive):
  global    MOLA MEGDR 4 pixels per degree (about 14.8 km)
  regional  CTX stereo DEM, 20 m posts box-averaged to 120 m, about 61 km across the crater
  context   HiRISE stereo DTM, 1 m posts box-averaged to 4 m, about 4.1 km around the site
  local     HiRISE stereo DTM at its 1 m posts, 512 m around the site
Imagery is the single-band CTX and HiRISE (RED filter) orthomosaics, resampled onto north-up
tangent-plane grids so the renderer can place 25 cm pixels without single-precision drift.

Requires NumPy and Pillow; sources are read with HTTP range requests and cached in .local.
Run: python scripts/prepare-mars-jezero.py
"""
from __future__ import annotations

import hashlib
import json
import math
import sys
from pathlib import Path
from urllib.request import Request, urlopen

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from mars_site_grids import RADIUS, Raster, bilinear, clamp_center, height_tier, make_tiles, plane_image  # noqa: E402
from mars_panorama import HeightField, fit_pointing, ground_chromaticity, horizon_profile, skyline_rows, write_levels  # noqa: E402
from remote_tiff import USER_AGENT  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / '.local' / 'asset-source' / 'mars-jezero'
RANGES = CACHE / 'ranges'
OUT = ROOT / 'public' / 'terrain' / 'mars'
URL_BASE = '/terrain/mars'
SITE_LAT, SITE_LON = 18.4447, 77.4508          # Octavia E. Butler landing site (NASA/JPL)
CRATER_LAT, CRATER_LON = 18.38, 77.58           # Jezero Crater centre (IAU Gazetteer)
TRN = 'https://planetarymaps.usgs.gov/mosaic/mars2020_trn/'
S3 = 'https://asc-pds-services.s3.us-west-2.amazonaws.com/mosaic/mars2020_trn/'
HIRISE_DTM = 'HiRISE/JEZ_hirise_soc_006_DTM_MOLAtopography_DeltaGeoid_1m_Eqc_latTs0_lon0_blend40.tif'
HIRISE_ORTHO = 'HiRISE/JEZ_hirise_soc_006_orthoMosaic_25cm_Eqc_latTs0_lon0_first.tif'
CTX_DEM = 'CTX/ScienceInvestigationMaps_JPL/M20_JezeroCrater_CTXDEM_20m.tif'
CTX_ORTHO = 'CTX/ScienceInvestigationMaps_JPL/M20_JezeroCrater_CTXortho_mosaic_5m.tif'
MOLA = 'https://pds-geosciences.wustl.edu/mgs/mgs-m-mola-5-megdr-l3-v1/mgsl_300x/meg004/megt90n000cb.img'
MOLA_PAGE = 'https://pds-geosciences.wustl.edu/missions/mgs/megdr.html'
TRN_PAGE = 'https://astrogeology.usgs.gov/search/map/mars_2020_terrain_relative_navigation_hirise_dtm_mosaic'
CTX_PAGE = 'https://astrogeology.usgs.gov/search/map/mars_2020_science_investigation_ctx_dem_mosaic'
PANORAMA_URL = 'https://mcz-images.sese.asu.edu/Mastcam-Z_360_Butler_Landing_1_Sols03-11_R0_natural.jpg'
PANORAMA_PAGE = 'https://mastcamz.asu.edu/mastcam-zs-360-panorama-collection/'
PANORAMA_FILE = CACHE / 'panorama' / 'Mastcam-Z_360_Butler_Landing_1_Sols03-11_R0_natural.jpg'
CAMERA_HEIGHT_M = 2.0      # Mastcam-Z on the remote sensing mast, about 2 m above the ground
LOWEST_ELEVATION_DEG = -70  # below this the published mosaic is smeared towards the nadir


def prepare_panorama(field: HeightField) -> tuple[dict, list[float], dict]:
    print('Registering the Mastcam-Z panorama against the computed horizon', flush=True)
    image = Image.open(PANORAMA_FILE)
    full_width, full_height = image.size
    preview = Image.open(PANORAMA_FILE)
    preview.draft('RGB', (full_width // 8, full_height // 8))
    small = np.asarray(preview.convert('RGB'), dtype=np.float64)
    degrees_per_pixel = 360 / small.shape[1]
    azimuths = np.arange(0, 360, 0.25)
    horizon, ground = horizon_profile(field, SITE_LAT, SITE_LON, CAMERA_HEIGHT_M, azimuths)
    skyline = skyline_rows(small, search_rows=int(small.shape[0] * 0.3))
    fit = fit_pointing(skyline, horizon, azimuths, degrees_per_pixel)
    tint = ground_chromaticity(small, skyline)
    print(f'  left edge azimuth {fit["leftAzimuthDeg"]:.2f} deg, top {fit["topElevationDeg"]:.2f} deg, '
          f'RMS {fit["rmsDeg"]:.3f} deg ({fit["inlierFraction"]:.2f} inliers); runner-up {fit["runnerUp"]}', flush=True)
    full_degrees = 360 / full_width
    keep_rows = min(full_height, int((fit['topElevationDeg'] - LOWEST_ELEVATION_DEG) / full_degrees))
    image.draft('RGB', (full_width // 2, full_height // 2))
    image = image.convert('RGB')
    image = image.crop((0, 0, image.width, round(keep_rows * image.width / full_width)))
    levels = write_levels(image, OUT, 'butler-panorama', URL_BASE, [4096, 8192])
    panorama = dict(
        id='mastcam-z-butler-360-1', title='Mastcam-Z 360° panorama at the Octavia E. Butler landing site',
        byline="Perseverance's own photograph",
        acquired='Sols 3 and 11 (21 February and 2 March 2021): 34 mm right-eye frames in natural colour',
        credit='NASA/JPL-Caltech/ASU/MSSS',
        reference='Mastcam-Z team, 56th Lunar and Planetary Science Conference (2025), abstract 1719',
        sourceUrl=PANORAMA_PAGE, assetUrl=PANORAMA_URL, latDeg=SITE_LAT, lonDeg=SITE_LON, cameraHeightM=CAMERA_HEIGHT_M,
        standing='where the mast camera stood, 2 m up',
        leftAzimuthDeg=round(fit['leftAzimuthDeg'], 3), topElevationDeg=round(fit['topElevationDeg'], 3),
        heightDeg=round(keep_rows * full_degrees, 3), registrationRmsDeg=round(fit['rmsDeg'], 3),
        registration='Pointing fitted by matching the photographed skyline to the horizon computed from the HiRISE, CTX and MOLA heights at the rover; the published cylindrical projection is taken to span 360 degrees with square angular pixels.',
        levels=levels)
    audit = dict(fit=fit, groundM=ground, groundChromaticity=tint, skylineRowsPreview=[round(float(v), 2) for v in skyline[::25]],
                 horizonDeg=[round(float(v), 3) for v in horizon[::8]], source=PANORAMA_URL, sourceSize=[full_width, full_height])
    return panorama, tint, audit


def srgb_encode(linear: np.ndarray) -> np.ndarray:
    linear = np.clip(linear, 0, 1)
    return np.where(linear <= 0.0031308, linear * 12.92, 1.055 * np.power(linear, 1 / 2.4) - 0.055)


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


def global_mola() -> tuple[np.ndarray, dict]:
    path = CACHE / 'mola' / 'megt90n000cb.img'
    path.parent.mkdir(parents=True, exist_ok=True)
    if not path.exists():
        with urlopen(Request(MOLA, headers={'User-Agent': USER_AGENT}), timeout=120) as response:
            data = response.read()
        if len(data) != 1440 * 720 * 2:
            raise RuntimeError('Unexpected MOLA MEGDR size')
        path.write_bytes(data)
    heights = np.frombuffer(path.read_bytes(), dtype='>i2').reshape(720, 1440).astype(np.float32)
    # MEGDR column 0 is centred on 0.125 E; the explorer's global grids start at -179.875.
    heights = np.roll(heights, -720, axis=1)
    path_out = OUT / 'mola-global-4ppd.f32'
    np.ascontiguousarray(heights, dtype='<f4').tofile(path_out)
    tile = dict(id='mola-global-4ppd', url=f'{URL_BASE}/{path_out.name}',
                bounds=dict(west=-179.875, east=179.875, south=-89.875, north=89.875), width=1440, height=720,
                resolutionM=2 * math.pi * RADIUS / 1440, sourceId='mola-megdr-4ppd', byteLength=path_out.stat().st_size, tier='global')
    return heights, tile


def sample_global(heights: np.ndarray, lat: float, lon: float) -> float:
    x = ((lon + 180) % 360) / 360 * 1440 - 0.5
    y = (90 - lat) / 180 * 720 - 0.5
    x0, y0 = int(math.floor(x)), int(math.floor(y))
    tx, ty = x - x0, y - y0
    a, b = heights[y0, x0 % 1440], heights[y0, (x0 + 1) % 1440]
    c, d = heights[y0 + 1, x0 % 1440], heights[y0 + 1, (x0 + 1) % 1440]
    return float((a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for pattern in ('jezero-*', 'butler-panorama-*'):
        for stale in OUT.glob(pattern):
            stale.unlink()
    print('Reading source headers', flush=True)
    hirise_dtm, hirise_ortho = Raster(S3 + HIRISE_DTM, RANGES), Raster(S3 + HIRISE_ORTHO, RANGES)
    ctx_dem, ctx_ortho = Raster(S3 + CTX_DEM, RANGES), Raster(S3 + CTX_ORTHO, RANGES)
    if (hirise_dtm.x0, hirise_dtm.y0) != (hirise_ortho.x0, hirise_ortho.y0) or hirise_dtm.dx != 4 * hirise_ortho.dx:
        raise RuntimeError('The HiRISE orthomosaic must share the DTM registration')

    print('Global MOLA heights', flush=True)
    mola, global_tile = global_mola()

    print('Regional CTX heights (120 m posts)', flush=True)
    regional_lat, regional_lon = clamp_center(ctx_dem, CRATER_LAT, CRATER_LON, 513 * 6)
    regional, regional_bounds, regional_window = height_tier(ctx_dem, regional_lat, regional_lon, 513, 6, 120_000_000)
    print('Context HiRISE heights (4 m posts)', flush=True)
    context, context_bounds, context_window = height_tier(hirise_dtm, SITE_LAT, SITE_LON, 1025, 4, 500_000_000)
    print('Local HiRISE heights (1 m posts)', flush=True)
    local, local_bounds, local_window = height_tier(hirise_dtm, SITE_LAT, SITE_LON, 513, 1, 60_000_000)
    for name, grid, required in [('regional', regional, 0.99), ('context', context, 1.0), ('local', local, 1.0)]:
        fraction = float(np.isfinite(grid).mean())
        if fraction < required:
            raise RuntimeError(f'{name} heights are only {fraction:.4f} observed')

    # Agreement between the CTX and HiRISE stereo models where both exist (reported, not adjusted).
    rows = np.linspace(0, 1024, 33).astype(int)
    lat = context_bounds['north'] - (context_bounds['north'] - context_bounds['south']) * rows / 1024
    lon = context_bounds['west'] + (context_bounds['east'] - context_bounds['west']) * rows / 1024
    grid_lat, grid_lon = np.meshgrid(lat, lon, indexing='ij')
    ry = (regional_bounds['north'] - grid_lat) / (regional_bounds['north'] - regional_bounds['south']) * 512
    rx = (grid_lon - regional_bounds['west']) / (regional_bounds['east'] - regional_bounds['west']) * 512
    differences = context[np.ix_(rows, rows)] - bilinear(regional, ry, rx)
    ctx_offset = float(np.nanmedian(differences))
    mola_site = sample_global(mola, SITE_LAT, SITE_LON)
    print(f'HiRISE minus CTX: median {ctx_offset:.1f} m, spread {float(np.nanstd(differences)):.1f} m; '
          f'site HiRISE {float(local[256, 256]):.1f} m, MOLA {mola_site:.1f} m', flush=True)

    print('Local HiRISE image (25 cm)', flush=True)
    local_image, local_image_bounds, local_plane = plane_image(hirise_ortho, SITE_LAT, SITE_LON, 2048, 0.25, 1, 400_000_000)
    print('Context HiRISE image (2 m)', flush=True)
    context_image, context_image_bounds, context_plane = plane_image(hirise_ortho, SITE_LAT, SITE_LON, 2048, 2.0, 8, 2_200_000_000)
    print('Regional CTX image (30 m)', flush=True)
    regional_image, regional_image_bounds, regional_plane = plane_image(ctx_ortho, regional_lat, regional_lon, 2048, 30.0, 6, 400_000_000)

    field = HeightField([(regional, regional_bounds), (context, context_bounds), (local, local_bounds)], mola)
    panorama, chromaticity, panorama_audit = prepare_panorama(field)
    tint = dict(tintLinear=[round(value, 4) for value in chromaticity],
                tintSource='Chromaticity of the sunlit ground in the Mastcam-Z natural-colour panorama; brightness from the global map')
    imagery = {}
    for tier, values, bounds, plane, resolution, source_id, minimum in [
        # The CTX mosaic's edge crosses the crater-wide window; those pixels stay transparent.
        ('regional', regional_image, regional_image_bounds, regional_plane, 30.0, 'ctx-jezero-5m', 0.95),
        ('context', context_image, context_image_bounds, context_plane, 2.0, 'hirise-jezero-25cm', 0.999),
        ('local', local_image, local_image_bounds, local_plane, 0.25, 'hirise-jezero-25cm', 0.999),
    ]:
        saved = save_monochrome(f'jezero-{tier}-image', values, minimum)
        imagery[tier] = dict(url=saved['url'], bounds=bounds, sourceResolutionM=resolution, sourceId=source_id, plane=plane,
                             monochrome=dict(meanLinear=saved['meanLinear'], **(tint or {})))
        print(f'  {tier}: mean {saved["meanLinear"]:.3f}, observed {saved["observedFraction"]:.4f}', flush=True)

    tiles = [global_tile]
    tiles += make_tiles(regional, regional_bounds, 'regional', 120, 'ctx-jezero-dem', 'jezero', OUT, URL_BASE, imagery['regional'])
    tiles += make_tiles(context, context_bounds, 'context', 4, 'hirise-jezero-dtm', 'jezero', OUT, URL_BASE, imagery['context'])
    tiles += make_tiles(local, local_bounds, 'local', 1, 'hirise-jezero-dtm', 'jezero', OUT, URL_BASE, imagery['local'])

    sources = [
        dict(id='mola-megdr-4ppd', title='MOLA Mission Experiment Gridded Data Record, 4 pixels per degree',
             sourceUrl=MOLA_PAGE, assetUrl=MOLA, attribution='NASA/GSFC MOLA Science Team (Smith et al.)',
             license='NASA PDS publicly released mission data; cite the MOLA team.', nativeResolutionM=2 * math.pi * RADIUS / 1440,
             notes='Median topography per 0.25 degree bin, metres above the GMM3 areoid; interpolated where a bin holds no shot. Global context only.'),
        dict(id='ctx-jezero-dem', title='Mars 2020 science investigation CTX DEM mosaic of Jezero Crater, 20 m',
             sourceUrl=CTX_PAGE, assetUrl=TRN + CTX_DEM, attribution='NASA/JPL-Caltech/MSSS; USGS Astrogeology; Mars 2020 science team (Stack et al. 2020)',
             license='Public domain USGS/NASA mission product; please cite the authors.', nativeResolutionM=20,
             notes=f'Box-averaged to 120 m over the crater. Its heights sit {ctx_offset:.1f} m (median) from the HiRISE DTM in their overlap; the tiers blend rather than adjust.'),
        dict(id='hirise-jezero-dtm', title='Mars 2020 terrain-relative-navigation HiRISE DTM mosaic, 1 m',
             sourceUrl=TRN_PAGE, assetUrl=TRN + HIRISE_DTM, attribution='NASA/JPL-Caltech/University of Arizona; USGS Astrogeology (Fergason et al. 2020)',
             license='Public domain USGS/NASA mission product; please cite the authors.', nativeResolutionM=1,
             notes='Stereo heights tied to MOLA topography relative to the areoid. 1 m posts within 256 m of the landing site, 4 m box averages within about 2 km. Stereo matching smooths features smaller than a few posts.'),
        dict(id='hirise-jezero-25cm', title='Mars 2020 terrain-relative-navigation HiRISE orthomosaic, 25 cm',
             sourceUrl=TRN_PAGE, assetUrl=TRN + HIRISE_ORTHO, attribution='NASA/JPL-Caltech/University of Arizona; USGS Astrogeology (Fergason et al. 2020)',
             license='Public domain USGS/NASA mission product; please cite the authors.', nativeResolutionM=0.25,
             notes='Single-band RED-filter brightness with the illumination of its acquisitions. Colour comes from the rover panorama ground, not from this image.'),
        dict(id='ctx-jezero-5m', title='Mars 2020 science investigation CTX orthomosaic of Jezero Crater, 5 m',
             sourceUrl=CTX_PAGE, assetUrl=S3 + CTX_ORTHO, attribution='NASA/JPL-Caltech/MSSS; USGS Astrogeology; Mars 2020 science team',
             license='Public domain USGS/NASA mission product; please cite the authors.', nativeResolutionM=5,
             notes='Single-band brightness box-averaged to 30 m over the crater.'),
    ]
    # Arrive facing west-southwest, toward the delta front and the butte Kodiak in the panorama.
    landing = dict(id='octavia-e-butler', label='Jezero Crater · Perseverance landing site', latDeg=SITE_LAT, lonDeg=SITE_LON,
                   radiusM=400, desiredResolutionM=1, headingDeg=262)
    measured = [grid[np.isfinite(grid)] for grid in (regional, context, local)]
    manifest = dict(
        id='mars-jezero', version='2026-12-28-v1', bodyId='mars', radiusM=RADIUS,
        minElevationM=float(min(mola.min(), *(values.min() for values in measured))),
        maxElevationM=float(max(mola.max(), *(values.max() for values in measured))),
        globalResolutionM=global_tile['resolutionM'],
        coordinates='Planetocentric latitude/east-positive longitude in degrees on the IAU Mars 2000 sphere (3396190 m). Heights are metres above the MOLA areoid, drawn above that sphere, so absolute radii differ from the true ones by the local areoid undulation. Body-fixed +Y north, +X lon0, east-positive longitude toward -Z. Grids contain inclusive posts, row0 north.',
        elevationUnits='meters', encoding='float32-le', landingRegion=landing, sources=sources, tiles=tiles,
        regionalBounds=regional_bounds, contextBounds=context_bounds, localBounds=local_bounds,
        regionalBlendM=5000, contextBlendM=400, localBlendM=60, panoramas=[panorama])
    payload = json.dumps(manifest, indent=2, ensure_ascii=False)
    (OUT / 'manifest.json').write_text(payload + '\n', encoding='utf-8')
    (ROOT / 'src/services/terrain/marsJezeroManifest.ts').write_text(
        'import type { TerrainManifest } from "../../types/terrain";\n\n'
        '/** Generated by scripts/prepare-mars-jezero.py; real measured source grids only. */\n'
        f'export const marsJezeroTerrainManifest: TerrainManifest = {payload};\n', encoding='utf-8')
    audit = dict(
        landingSampleM=float(local[256, 256]), molaAtSiteM=mola_site, hiriseMinusCtxMedianM=ctx_offset,
        hiriseMinusCtxSpreadM=float(np.nanstd(differences)),
        windows=dict(regional=regional_window, context=context_window, local=local_window),
        regionalCenter=[regional_lat, regional_lon],
        sources=dict(dem=TRN + HIRISE_DTM, orthophoto=TRN + HIRISE_ORTHO, ctxDem=TRN + CTX_DEM, ctxOrtho=S3 + CTX_ORTHO, mola=MOLA),
        files={p.name: dict(bytes=p.stat().st_size, sha256=hashlib.sha256(p.read_bytes()).hexdigest())
               for p in sorted(OUT.iterdir()) if p.suffix in ('.f32', '.webp', '.jpg')})
    audit['panorama'] = panorama_audit
    (OUT / 'audit.json').write_text(json.dumps(audit, indent=2) + '\n', encoding='utf-8')
    print('Prepared', len(tiles), 'height grids; packaged', sum(p.stat().st_size for p in OUT.iterdir()), 'bytes', flush=True)


if __name__ == '__main__':
    main()
