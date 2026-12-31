"""Earth sources for the measured landing sites (standard library, NumPy, SciPy for NetCDF, Pillow).

Every source here is on WGS84 with geodetic latitude, east-positive longitude and heights above
mean sea level (EGM2008 or NAVD88 orthometric heights). The explorer draws a sphere of the WGS84
equatorial radius (6,378,137 m) and places each geodetic latitude on it unchanged, so the local
vertical stays the ellipsoid normal (the Sun and stars stand at their true altitudes) while
horizontal distances are off by at most about 0.5 percent north-south and 0.2 percent east-west
at these latitudes. Everything downloaded is cached under the given directory; services that
throttle are read with at most two connections.

Readers:
  etopo_global       ETOPO1 Ice Surface, 1 arc-minute, block-averaged to 0.25 degree (NOAA ERDDAP)
  CopernicusDem      Copernicus GLO-30 DEM tiles, one-degree cloud-optimised GeoTIFFs on AWS, and
                     their internal overviews (2, 4 and 8 arc-seconds)
  export_image       an ArcGIS ImageServer exportImage window in latitude/longitude (USGS 3DEP
                     elevation and NAIP orthoimagery), split into requests the server accepts
  Sentinel2Scene     one Sentinel-2 L2A granule's 10 m bands and their overviews (Earth Search STAC)
"""
from __future__ import annotations

import hashlib
import io
import json
import math
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

import numpy as np

from remote_tiff import USER_AGENT, RangeReader, TiffLayout, read_layout, read_window
from site_grids import bilinear, plane_to_latlon

EARTH_RADIUS = 6378137.0
WGS84_INVERSE_FLATTENING = 298.257223563
ETOPO_URL = 'https://upwell.pfeg.noaa.gov/erddap/griddap/etopo180'
COPERNICUS_BUCKET = 'https://copernicus-dem-30m.s3.amazonaws.com'
STAC_SEARCH = 'https://earth-search.aws.element84.com/v1/search'


def fetch(url: str, path: Path, data: bytes | None = None, headers: dict | None = None, attempts: int = 5,
          timeout: int = 300) -> bytes:
    """GET (or POST `data`) once and keep the response; retries with back-off, longer after a 429."""
    if path.exists() and path.stat().st_size > 0:
        return path.read_bytes()
    path.parent.mkdir(parents=True, exist_ok=True)
    for attempt in range(attempts):
        try:
            request = Request(url, data=data, headers={'User-Agent': USER_AGENT, **(headers or {})})
            with urlopen(request, timeout=timeout) as response:
                body = response.read()
            break
        except (HTTPError, OSError) as error:
            if isinstance(error, HTTPError) and error.code in (400, 403, 404):
                raise
            if attempt == attempts - 1:
                raise
            code = getattr(error, 'code', None)
            # Throttling (429) and an overloaded gateway (5xx) get longer pauses than a dropped connection.
            time.sleep((30 if code == 429 else 10 if code and code >= 500 else 2) * 2 ** attempt)
    partial = path.with_suffix(path.suffix + '.part')
    partial.write_bytes(body)
    partial.replace(path)
    return body


class LocalReader:
    """The RangeReader interface over bytes already in memory."""

    def __init__(self, data: bytes):
        self.data = data

    def read(self, start: int, length: int) -> bytes:
        chunk = self.data[start:start + length]
        if len(chunk) != length:
            raise RuntimeError('Read past the end of the TIFF')
        return chunk


def decode_tiff(data: bytes) -> np.ndarray:
    reader = LocalReader(data)
    layout = read_layout(reader)
    return read_window(reader, layout, 0, layout.height - 1, 0, layout.width - 1)


# --- ETOPO1 global context -------------------------------------------------------------------

def etopo_global(cache: Path) -> tuple[np.ndarray, dict]:
    """ETOPO1 Ice Surface as a 1440 x 720 grid of 0.25-degree cells (row 0 north, column 0 at
    -179.875), from every third 1-minute post with trapezoid weights, so each cell is the mean of
    the bilinear surface over it. Ocean and below-sea-level cells are raised to 0 m: the explorer
    draws no water, so the sea surface is the visible surface."""
    query = 'altitude%5B(-90.0):3:(90.0)%5D%5B(-180.0):3:(180.0)%5D'
    url = f'{ETOPO_URL}.nc?{query}'
    path = cache / 'etopo1-ice-3min.nc'
    fetch(url, path, timeout=900)
    from scipy.io import netcdf_file
    with netcdf_file(path, 'r', mmap=False) as nc:
        lat = np.array(nc.variables['latitude'][:], dtype=np.float64)
        lon = np.array(nc.variables['longitude'][:], dtype=np.float64)
        altitude = np.array(nc.variables['altitude'][:], dtype=np.float64)
    if altitude.shape != (3601, 7201) or abs(lat[0] + 90) > 1e-9 or abs(lon[0] + 180) > 1e-9 or abs(lat[1] - lat[0] - 0.05) > 1e-9:
        raise RuntimeError(f'Unexpected ETOPO1 grid {altitude.shape}, starting at {lat[0]}, {lon[0]}')
    if np.any(altitude == 32767):
        raise RuntimeError('ETOPO1 holds missing values')

    def trapezoid(values: np.ndarray, axis: int) -> np.ndarray:
        moved = np.moveaxis(values, axis, 0)
        cells = (moved.shape[0] - 1) // 5
        inner = moved[:cells * 5].reshape(cells, 5, *moved.shape[1:]).sum(axis=1)
        mean = (inner - 0.5 * moved[0:cells * 5:5] + 0.5 * moved[5:cells * 5 + 1:5]) / 5
        return np.moveaxis(mean, 0, axis)

    cells = trapezoid(trapezoid(altitude, 0), 1)[::-1]  # south-up to north-up
    raw = cells.astype(np.float32)
    heights = np.maximum(raw, 0).astype(np.float32)
    source = dict(url=url, query='every third 1-minute post (3-minute spacing), trapezoid-averaged to 0.25 degree',
                  rawMinM=float(raw.min()), rawMaxM=float(raw.max()))
    return heights, source


# --- Copernicus DEM GLO-30 --------------------------------------------------------------------

class CopernicusDem:
    """A latitude/longitude mosaic of Copernicus GLO-30 one-degree tiles at one overview level.

    Level 0 holds 1 arc-second posts registered on whole arc-seconds (PixelIsPoint); overview `k`
    averages or decimates 2^k x 2^k of them (the file does not say which; `overview_check`
    measures it). Pixels are treated as areas: pixel (r, c) of level k covers 2^k arc-seconds
    centred where its source posts are centred.
    """

    def __init__(self, cache: Path, level: int = 0, max_bytes: int = 400_000_000, workers: int = 8):
        self.cache, self.level, self.workers = cache, level, workers
        self.max_bytes = max_bytes
        self.factor = 2 ** level
        self.per_degree = 3600 // self.factor
        self.step = 1 / self.per_degree
        # Area edges of the level-0 posts sit half an arc-second west and north of the whole seconds.
        self.west_edge = -180 - 0.5 / 3600
        self.north_edge = 90 + 0.5 / 3600
        self.width, self.height = 360 * self.per_degree, 180 * self.per_degree
        self.url = f'{COPERNICUS_BUCKET} (level {level})'
        self._tiles: dict[tuple[int, int], tuple[RangeReader, TiffLayout] | None] = {}

    @staticmethod
    def tile_url(lat_south: int, lon_west: int) -> str:
        name = f'Copernicus_DSM_COG_10_{"N" if lat_south >= 0 else "S"}{abs(lat_south):02d}_00_' \
               f'{"E" if lon_west >= 0 else "W"}{abs(lon_west):03d}_00_DEM'
        return f'{COPERNICUS_BUCKET}/{name}/{name}.tif'

    def col(self, lon):
        return (np.asarray(lon, dtype=np.float64) - self.west_edge) / self.step - 0.5

    def row(self, lat):
        return (self.north_edge - np.asarray(lat, dtype=np.float64)) / self.step - 0.5

    def lon(self, col):
        return self.west_edge + (np.asarray(col, dtype=np.float64) + 0.5) * self.step

    def lat(self, row):
        return self.north_edge - (np.asarray(row, dtype=np.float64) + 0.5) * self.step

    def tile(self, lat_south: int, lon_west: int) -> tuple[RangeReader, TiffLayout] | None:
        key = (lat_south, lon_west)
        if key not in self._tiles:
            url = self.tile_url(lat_south, lon_west)
            reader = RangeReader(url, self.cache, self.max_bytes, header_bytes=32768)
            try:
                full = read_layout(reader)
            except HTTPError as error:
                if error.code not in (403, 404):
                    raise
                self._tiles[key] = None  # no tile: open ocean
                return None
            if full.width != 3600 or full.height != 3600:
                raise RuntimeError(f'{url}: expected 3600 x 3600 posts at this latitude, found {full.width} x {full.height}')
            tie, scale = full.tiepoint, full.pixel_scale
            if abs(tie[3] - lon_west) > 1e-9 or abs(tie[4] - (lat_south + 1)) > 1e-9 or abs(scale[0] - 1 / 3600) > 1e-12:
                raise RuntimeError(f'{url}: unexpected georeferencing {tie} {scale}')
            layout = read_layout(reader, self.level) if self.level else full
            if layout.width != self.per_degree or layout.height != self.per_degree:
                raise RuntimeError(f'{url}: overview {self.level} is {layout.width} px, expected {self.per_degree}')
            self._tiles[key] = (reader, layout)
        return self._tiles[key]

    def window(self, row0: int, row1: int, col0: int, col1: int, max_bytes: int = 0) -> np.ndarray:
        out = np.full((row1 - row0 + 1, col1 - col0 + 1), np.nan, dtype=np.float32)
        n = self.per_degree
        jobs = []
        for tile_row in range(row0 // n, row1 // n + 1):
            for tile_col in range(col0 // n, col1 // n + 1):
                lat_south, lon_west = 89 - tile_row, tile_col - 180
                found = self.tile(lat_south, lon_west)
                if found is None:
                    out[max(row0, tile_row * n) - row0:min(row1, tile_row * n + n - 1) - row0 + 1,
                        max(col0, tile_col * n) - col0:min(col1, tile_col * n + n - 1) - col0 + 1] = 0
                    continue
                reader, layout = found
                r0, r1 = max(row0, tile_row * n) - tile_row * n, min(row1, tile_row * n + n - 1) - tile_row * n
                c0, c1 = max(col0, tile_col * n) - tile_col * n, min(col1, tile_col * n + n - 1) - tile_col * n
                jobs.append((reader, layout, r0, r1, c0, c1, tile_row * n - row0, tile_col * n - col0))
        prefetch_blocks([(reader, layout, r0, r1, c0, c1) for reader, layout, r0, r1, c0, c1, _, _ in jobs], self.workers)
        for reader, layout, r0, r1, c0, c1, dr, dc in jobs:
            values = read_window(reader, layout, r0, r1, c0, c1).astype(np.float32)
            out[dr + r0:dr + r1 + 1, dc + c0:dc + c1 + 1] = values
        out[(out < -1000) | (out > 9000)] = np.nan
        return out


def prefetch_blocks(jobs: list, workers: int) -> None:
    """Fetch the tiled blocks behind several windows in parallel, into each reader's range cache."""
    wanted = []
    for reader, layout, r0, r1, c0, c1 in jobs:
        across = math.ceil(layout.width / layout.block_width)
        for block_row in range(r0 // layout.block_height, r1 // layout.block_height + 1):
            for block_col in range(c0 // layout.block_width, c1 // layout.block_width + 1):
                index = block_row * across + block_col
                wanted.append((reader, layout.offsets[index], layout.counts[index]))
    with ThreadPoolExecutor(max(1, workers)) as pool:
        list(pool.map(lambda job: job[0].read(job[1], job[2]), wanted))


# --- ArcGIS ImageServer (USGS 3DEP, NAIP) -----------------------------------------------------

def export_image(service: str, bbox: tuple[float, float, float, float], width: int, height: int, cache: Path, *,
                 pixel_type: str, image_format: str, bands: list[int] | None = None, max_px: int = 2000,
                 workers: int = 2) -> np.ndarray:
    """An exportImage window: `width` x `height` area pixels over bbox (west, south, east, north),
    geographic WGS84, row 0 north. Larger windows are assembled from requests of at most `max_px`.
    The returned extent of every request is checked against the one asked for. A request the gateway
    keeps timing out on (5xx after every retry) is made again as four quarters, down to 256 px."""
    west, south, east, north = bbox
    dx, dy = (east - west) / width, (north - south) / height
    chunks = [(r0, min(r0 + max_px, height), c0, min(c0 + max_px, width))
              for r0 in range(0, height, max_px) for c0 in range(0, width, max_px)]

    def request(r0: int, r1: int, c0: int, c1: int) -> np.ndarray:
        box = (west + c0 * dx, north - r1 * dy, west + c1 * dx, north - r0 * dy)
        params = dict(bbox=','.join(f'{v:.10f}' for v in box), bboxSR=4326, imageSR=4326, size=f'{c1 - c0},{r1 - r0}',
                      format=image_format, pixelType=pixel_type, interpolation='RSP_BilinearInterpolation', f='json')
        if bands:
            params['bandIds'] = ','.join(str(b) for b in bands)
        url = f'{service}/exportImage?{urlencode(params)}'
        key = hashlib.sha256(url.encode()).hexdigest()[:24]
        image_path = cache / f'export-{key}.{"tif" if image_format == "tiff" else image_format}'
        meta_path = cache / f'export-{key}.json'
        if not image_path.exists():
            meta_path.unlink(missing_ok=True)
            meta = json.loads(fetch(url, meta_path))
            if 'href' not in meta:
                meta_path.unlink(missing_ok=True)
                raise RuntimeError(f'{service}: {meta.get("error", meta)}')
            extent = meta['extent']
            got = (extent['xmin'], extent['ymin'], extent['xmax'], extent['ymax'])
            if meta['width'] != c1 - c0 or meta['height'] != r1 - r0 or max(abs(a - b) for a, b in zip(got, box)) > 1e-3 * min(dx, dy):
                meta_path.unlink(missing_ok=True)
                raise RuntimeError(f'{service}: the server changed the window to {got}, {meta["width"]} x {meta["height"]}')
            fetch(meta['href'], image_path)
        data = image_path.read_bytes()
        if image_format == 'tiff':
            array = decode_tiff(data)
        else:
            from PIL import Image
            array = np.asarray(Image.open(io.BytesIO(data)).convert('RGB'))
        if array.shape[:2] != (r1 - r0, c1 - c0):
            raise RuntimeError(f'{service}: expected {(r1 - r0, c1 - c0)} pixels, received {array.shape}')
        return array

    def one(chunk: tuple[int, int, int, int]) -> tuple[tuple[int, int, int, int], np.ndarray]:
        r0, r1, c0, c1 = chunk
        try:
            return chunk, request(r0, r1, c0, c1)
        except HTTPError as error:
            if error.code < 500 or min(r1 - r0, c1 - c0) <= 256:
                raise
        rm, cm = (r0 + r1) // 2, (c0 + c1) // 2
        print(f'  {service.rsplit("/", 2)[-2]}: retrying a {c1 - c0} x {r1 - r0} window as four quarters', flush=True)
        array: np.ndarray | None = None
        for quarter in ((r0, rm, c0, cm), (r0, rm, cm, c1), (rm, r1, c0, cm), (rm, r1, cm, c1)):
            part = one(quarter)[1]
            if array is None:
                array = np.empty((r1 - r0, c1 - c0) + part.shape[2:], dtype=part.dtype)
            array[quarter[0] - r0:quarter[1] - r0, quarter[2] - c0:quarter[3] - c0] = part
        assert array is not None
        return chunk, array

    out: np.ndarray | None = None
    with ThreadPoolExecutor(max(1, workers)) as pool:
        for (r0, r1, c0, c1), array in pool.map(one, chunks):
            if out is None:
                out = np.empty((height, width) + array.shape[2:], dtype=array.dtype)
            out[r0:r1, c0:c1] = array
    assert out is not None
    return out


class GeoGrid:
    """An in-memory latitude/longitude grid of area pixels (row 0 north) with the Raster interface."""

    def __init__(self, values: np.ndarray, bbox: tuple[float, float, float, float], url: str = 'memory'):
        self.values, self.url = values, url
        self.height, self.width = values.shape[:2]
        self.west, self.south, self.east, self.north = bbox
        self.dx, self.dy = (self.east - self.west) / self.width, (self.north - self.south) / self.height

    def col(self, lon):
        return (np.asarray(lon, dtype=np.float64) - self.west) / self.dx - 0.5

    def row(self, lat):
        return (self.north - np.asarray(lat, dtype=np.float64)) / self.dy - 0.5

    def lon(self, col):
        return self.west + (np.asarray(col, dtype=np.float64) + 0.5) * self.dx

    def lat(self, row):
        return self.north - (np.asarray(row, dtype=np.float64) + 0.5) * self.dy

    def window(self, row0: int, row1: int, col0: int, col1: int, max_bytes: int = 0) -> np.ndarray:
        return self.values[row0:row1 + 1, col0:col1 + 1]


def post_box(lat: float, lon: float, posts_east: int, posts_north: int, step_deg: float) -> tuple[float, float, float, float]:
    """Area bbox whose pixel centres are the posts of a grid centred on (lat, lon)."""
    half_e, half_n = posts_east * step_deg / 2, posts_north * step_deg / 2
    return lon - half_e, lat - half_n, lon + half_e, lat + half_n


def post_bounds(box: tuple[float, float, float, float], posts_east: int, posts_north: int) -> dict:
    west, south, east, north = box
    dx, dy = (east - west) / posts_east, (north - south) / posts_north
    return dict(west=west + dx / 2, east=east - dx / 2, south=south + dy / 2, north=north - dy / 2)


# --- Sentinel-2 L2A ---------------------------------------------------------------------------

def utm_forward(lat, lon, zone: int, north: bool = True) -> tuple[np.ndarray, np.ndarray]:
    """WGS84 latitude/longitude to UTM easting/northing (Krueger series to n^3, millimetre accuracy)."""
    a, f = EARTH_RADIUS, 1 / WGS84_INVERSE_FLATTENING
    n = f / (2 - f)
    big_a = a / (1 + n) * (1 + n ** 2 / 4 + n ** 4 / 64)
    alpha = (n / 2 - 2 * n ** 2 / 3 + 5 * n ** 3 / 16, 13 * n ** 2 / 48 - 3 * n ** 3 / 5, 61 * n ** 3 / 240)
    phi = np.radians(np.asarray(lat, dtype=np.float64))
    dlam = np.radians(np.asarray(lon, dtype=np.float64) - (zone * 6 - 183))
    e2n = 2 * math.sqrt(n) / (1 + n)
    t = np.sinh(np.arctanh(np.sin(phi)) - e2n * np.arctanh(e2n * np.sin(phi)))
    xi = np.arctan2(t, np.cos(dlam))
    eta = np.arctanh(np.sin(dlam) / np.sqrt(1 + t ** 2))
    east, northing = eta.copy(), xi.copy()
    for j, coefficient in enumerate(alpha, start=1):
        east += coefficient * np.cos(2 * j * xi) * np.sinh(2 * j * eta)
        northing += coefficient * np.sin(2 * j * xi) * np.cosh(2 * j * eta)
    k0 = 0.9996
    return 500000 + k0 * big_a * east, (0 if north else 10000000) + k0 * big_a * northing


def stac_search(cache: Path, bbox: list[float], datetime: str, max_cloud: float, limit: int = 200) -> list[dict]:
    body = json.dumps(dict(collections=['sentinel-2-l2a'], bbox=bbox, datetime=datetime, limit=limit,
                           query={'eo:cloud_cover': {'lt': max_cloud}})).encode()
    key = hashlib.sha256(body).hexdigest()[:20]
    result = json.loads(fetch(STAC_SEARCH, cache / f'stac-{key}.json', data=body, headers={'Content-Type': 'application/json'}))
    return result['features']


class Sentinel2Scene:
    """The red, green and blue 10 m bands (B04, B03, B02) of one L2A granule, read as BOA reflectance."""

    BANDS = ('red', 'green', 'blue')

    def __init__(self, item: dict, cache: Path, level: int, max_bytes: int = 300_000_000, workers: int = 4):
        self.item, self.id, self.level, self.workers = item, item['id'], level, workers
        epsg = int(item['properties']['proj:epsg'])
        if not (32601 <= epsg <= 32660 or 32701 <= epsg <= 32760):
            raise RuntimeError(f'{self.id}: unexpected projection EPSG:{epsg}')
        self.zone, self.north = epsg % 100, epsg < 32700
        # Granules Earth Search re-encoded already have ESA's BOA_ADD_OFFSET (-1000) in their values,
        # though their band metadata still lists it; it must not be applied twice.
        offset_applied = bool(item['properties'].get('earthsearch:boa_offset_applied'))
        self.bands = []
        for name in self.BANDS:
            asset = item['assets'][name]
            info = asset['raster:bands'][0]
            reader = RangeReader(asset['href'], cache, max_bytes, header_bytes=65536)
            full = read_layout(reader)
            layout = read_layout(reader, level) if level else full
            if full.pixel_scale[0] != 10 or tuple(full.tiepoint[:3]) != (0.0, 0.0, 0.0):
                raise RuntimeError(f'{asset["href"]}: unexpected georeferencing')
            pixel = full.pixel_scale[0] * full.width / layout.width
            self.bands.append(dict(reader=reader, layout=layout, x0=full.tiepoint[3], y0=full.tiepoint[4], pixel=pixel,
                                   scale=float(info.get('scale', 1e-4)), offset=0.0 if offset_applied else float(info.get('offset', 0.0)),
                                   nodata=info.get('nodata', 0), href=asset['href']))

    def sample(self, lat: np.ndarray, lon: np.ndarray) -> np.ndarray:
        """Linear BOA reflectance (red, green, blue) at each point; NaN outside the granule's data."""
        east, north = utm_forward(lat, lon, self.zone, self.north)
        out = np.full(lat.shape + (3,), np.nan, dtype=np.float32)
        for index, band in enumerate(self.bands):
            layout = band['layout']
            cols = (east - band['x0']) / band['pixel'] - 0.5
            rows = (band['y0'] - north) / band['pixel'] - 0.5
            inside = (cols >= 0) & (rows >= 0) & (cols < layout.width - 1) & (rows < layout.height - 1)
            if not inside.any():
                return out
            r0, r1 = int(np.floor(rows[inside].min())), int(np.ceil(rows[inside].max())) + 1
            c0, c1 = int(np.floor(cols[inside].min())), int(np.ceil(cols[inside].max())) + 1
            r1, c1 = min(r1, layout.height - 1), min(c1, layout.width - 1)
            prefetch_blocks([(band['reader'], layout, r0, r1, c0, c1)], self.workers)
            values = read_window(band['reader'], layout, r0, r1, c0, c1).astype(np.float64)
            values[values == band['nodata']] = np.nan
            reflectance = values * band['scale'] + band['offset']
            negative = float(np.mean(reflectance[np.isfinite(reflectance)] < -0.01))
            if negative > 0.01:
                raise RuntimeError(f'{band["href"]}: {negative:.3f} of the reflectances are negative; check the offset')
            out[..., index] = np.where(inside, bilinear(reflectance, rows - r0, cols - c0), np.nan)
        return out


def plane_grid(lat0: float, lon0: float, size_px: int, pixel_m: float, radius: float = EARTH_RADIUS):
    """Latitude/longitude of every pixel of a north-up tangent-plane image, its bbox and plane extent."""
    half = size_px * pixel_m / 2
    centres = (np.arange(size_px) + 0.5) * pixel_m - half
    east_m, north_m = np.meshgrid(centres, -centres)
    lat, lon = plane_to_latlon(lat0, lon0, east_m, north_m, radius)
    edge = np.linspace(-half, half, 65)
    ring_lat, ring_lon = plane_to_latlon(lat0, lon0, np.concatenate([edge, np.full(65, half), edge[::-1], np.full(65, -half)]),
                                         np.concatenate([np.full(65, half), edge[::-1], np.full(65, -half), edge]), radius)
    bounds = dict(west=float(ring_lon.min()), east=float(ring_lon.max()), south=float(ring_lat.min()), north=float(ring_lat.max()))
    plane = dict(latDeg=lat0, lonDeg=lon0, west=-half, east=half, south=-half, north=half)
    return lat, lon, bounds, plane
