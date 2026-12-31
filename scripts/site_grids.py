"""Georeferenced grids for the measured landing-site preparation scripts (NumPy only).

Coordinates are planetocentric latitude and east-positive longitude in degrees on a body sphere
(Mars 2000: 3,396,190 m; Moon: 1,737,400 m). Sources are mission maps in simple cylindrical
(equirectangular) projection, either projected in metres with a standard parallel and central
meridian read from the GeoTIFF keys, or plain latitude/longitude grids. Body-fixed axes follow the
explorer: +Y north, +X at longitude 0, east-positive longitude toward -Z.
"""
from __future__ import annotations

import math
from pathlib import Path

import numpy as np

from remote_tiff import RangeReader, read_layout, read_strips_parallel, read_window_parallel

MARS_RADIUS = 3396190.0
MOON_RADIUS = 1737400.0

# GeoTIFF key ids (GeoTIFF 1.0, section 6.2).
MODEL_TYPE, SEMI_MAJOR = 1024, 2057
STANDARD_PARALLEL, FALSE_EASTING, FALSE_NORTHING = 3078, 3082, 3083
NATURAL_ORIGIN_LONGITUDE, CENTER_LONGITUDE = 3080, 3088


def wrap_longitude(lon):
    return (np.asarray(lon, dtype=np.float64) + 180) % 360 - 180


def geo_keys(layout) -> dict[int, float | str | int]:
    """The GeoKeyDirectory as {key: value}, with doubles and ASCII values resolved."""
    keys, doubles, ascii_ = layout.extra['geo_keys'], layout.extra['geo_doubles'], layout.extra['geo_ascii']
    values: dict[int, float | str | int] = {}
    for i in range(4, 4 + 4 * keys[3], 4):
        key, location, count, offset = keys[i:i + 4]
        if location == 0:
            values[key] = offset
        elif location == 34736:
            values[key] = float(doubles[offset])
        elif location == 34737:
            values[key] = ascii_[offset:offset + count].rstrip('|')
    return values


class Raster:
    """One remote simple-cylindrical GeoTIFF and its pixel geometry (pixel-is-area)."""

    def __init__(self, url: str, cache: Path, radius: float, header_bytes: int = 4_000_000, workers: int = 16):
        self.url = url
        self.workers = workers
        self.cache = cache
        self.radius = radius
        self.layout = read_layout(RangeReader(url, cache, header_bytes))
        self.width, self.height = self.layout.width, self.layout.height
        keys = geo_keys(self.layout)
        if float(keys.get(SEMI_MAJOR, 0)) != radius:
            raise RuntimeError(f'{url}: expected a sphere of radius {radius} m, found {keys.get(SEMI_MAJOR)}')
        if tuple(self.layout.tiepoint[:3]) != (0.0, 0.0, 0.0):
            raise RuntimeError(f'{url}: expected the tie point at raster corner (0, 0)')
        self.geographic = keys.get(MODEL_TYPE) == 2
        self.standard_parallel = 0.0 if self.geographic else float(keys.get(STANDARD_PARALLEL, 0.0))
        self.central_meridian = 0.0 if self.geographic else float(keys.get(CENTER_LONGITUDE, keys.get(NATURAL_ORIGIN_LONGITUDE, 0.0)))
        if not self.geographic and (float(keys.get(FALSE_EASTING, 0)) != 0 or float(keys.get(FALSE_NORTHING, 0)) != 0):
            raise RuntimeError(f'{url}: false easting or northing is not supported')
        self.metres_per_radian = radius * math.cos(math.radians(self.standard_parallel))
        self.x0, self.y0 = self.layout.tiepoint[3], self.layout.tiepoint[4]
        self.dx, self.dy = self.layout.pixel_scale[0], self.layout.pixel_scale[1]

    def col(self, lon):
        if self.geographic:
            return (wrap_longitude(lon) - self.x0) / self.dx - 0.5
        return (self.metres_per_radian * np.radians(wrap_longitude(np.asarray(lon) - self.central_meridian)) - self.x0) / self.dx - 0.5

    def row(self, lat):
        y = np.asarray(lat, dtype=np.float64) if self.geographic else self.radius * np.radians(lat)
        return (self.y0 - y) / self.dy - 0.5

    def lon(self, col):
        x = self.x0 + (np.asarray(col) + 0.5) * self.dx
        return wrap_longitude(x if self.geographic else self.central_meridian + np.degrees(x / self.metres_per_radian))

    def lat(self, row):
        y = self.y0 - (np.asarray(row) + 0.5) * self.dy
        return y if self.geographic else np.degrees(y / self.radius)

    def window(self, row0: int, row1: int, col0: int, col1: int, max_bytes: int) -> np.ndarray:
        if self.layout.compression == 1:
            return read_window_parallel(self.url, self.layout, row0, row1, col0, col1, self.cache, max_bytes,
                                        workers=self.workers, chunk_bytes=(4 << 20) * max(1, 16 // self.workers))
        return read_strips_parallel(self.url, self.layout, row0, row1, col0, col1, self.cache, max_bytes, workers=self.workers)


class RawGrid:
    """A PDS3 raw latitude/longitude grid (pixel-registered rows of little-endian float32)."""

    def __init__(self, url: str, cache: Path, radius: float, width: int, height: int, west: float, north: float,
                 pixels_per_degree: float, scale: float = 1.0, workers: int = 4):
        from remote_tiff import TiffLayout
        self.workers = workers
        self.url, self.cache, self.radius, self.width, self.height = url, cache, radius, width, height
        self.west, self.north, self.ppd, self.scale = west, north, pixels_per_degree, scale
        self.layout = TiffLayout(width=width, height=height, bits=32, sample_format=3, samples=1, compression=1, predictor=1,
                                 tiled=False, block_width=width, block_height=1, offsets=[r * width * 4 for r in range(height)],
                                 counts=[width * 4] * height, big_endian=False)

    def col(self, lon):
        return (np.asarray(lon, dtype=np.float64) % 360 - self.west) * self.ppd - 0.5

    def row(self, lat):
        return (self.north - np.asarray(lat, dtype=np.float64)) * self.ppd - 0.5

    def lon(self, col):
        return wrap_longitude(self.west + (np.asarray(col) + 0.5) / self.ppd)

    def lat(self, row):
        return self.north - (np.asarray(row) + 0.5) / self.ppd

    def window(self, row0: int, row1: int, col0: int, col1: int, max_bytes: int) -> np.ndarray:
        values = read_window_parallel(self.url, self.layout, row0, row1, col0, col1, self.cache, max_bytes,
                                      workers=self.workers, chunk_bytes=8 << 20)
        return values.astype(np.float32) * self.scale


def block_mean(values: np.ndarray, step: int, minimum_valid: float = 0.75, zero_is_missing: bool = False) -> np.ndarray:
    """Mean of each step x step block; NaN where fewer than `minimum_valid` of its samples exist.

    Works through the array in bands, so a gigapixel 8-bit window never becomes a float copy.
    """
    rows, cols = values.shape[0] // step, values.shape[1] // step
    out = np.empty((rows, cols), dtype=np.float32)
    band = max(1, 2_000_000 // max(1, cols * step * step))
    for r in range(0, rows, band):
        count = min(band, rows - r)
        blocks = values[r * step:(r + count) * step, :cols * step].astype(np.float64)
        if zero_is_missing:
            blocks[blocks <= 0] = np.nan
        blocks = blocks.reshape(count, step, cols, step)
        valid = np.isfinite(blocks)
        counts = valid.sum(axis=(1, 3))
        sums = np.where(valid, blocks, 0).sum(axis=(1, 3))
        with np.errstate(invalid='ignore', divide='ignore'):
            mean = sums / counts
        mean[counts < minimum_valid * step * step] = np.nan
        out[r:r + count] = mean
    return out


def height_tier(raster, center_lat: float, center_lon: float, posts: int, step: int, max_bytes: int,
                posts_north: int | None = None, valid_range: float = 30000):
    """`posts` (east) x `posts_north` inclusive posts of step x step block means, nearest the centre."""
    rows_out = posts_north or posts
    span_x, span_y = posts * step, rows_out * step
    col0 = int(round(float(raster.col(center_lon)))) - span_x // 2
    row0 = int(round(float(raster.row(center_lat)))) - span_y // 2
    if col0 < 0 or row0 < 0 or col0 + span_x > raster.width or row0 + span_y > raster.height:
        raise RuntimeError(f'{raster.url}: the requested {span_x} x {span_y}-pixel window leaves the source coverage')
    data = raster.window(row0, row0 + span_y - 1, col0, col0 + span_x - 1, max_bytes).astype(np.float32)
    data[~np.isfinite(data) | (data < -valid_range) | (data > valid_range)] = np.nan
    grid = block_mean(data, step)
    centre = (step - 1) / 2
    bounds = dict(west=float(raster.lon(col0 + centre)), east=float(raster.lon(col0 + (posts - 1) * step + centre)),
                  north=float(raster.lat(row0 + centre)), south=float(raster.lat(row0 + (rows_out - 1) * step + centre)))
    return grid, bounds, dict(rows=[row0, row0 + span_y - 1], cols=[col0, col0 + span_x - 1])


def clamp_center(raster, lat: float, lon: float, span: int, margin: int = 4, span_north: int | None = None) -> tuple[float, float]:
    """Move a window centre the least distance that keeps the window inside the source."""
    span_y = span_north or span
    col = min(max(float(raster.col(lon)), span / 2 + margin), raster.width - span / 2 - margin)
    row = min(max(float(raster.row(lat)), span_y / 2 + margin), raster.height - span_y / 2 - margin)
    return float(raster.lat(row)), float(raster.lon(col))


def tangent_frame(lat: float, lon: float) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Up, east and north unit vectors in body-fixed axes."""
    p, l = math.radians(lat), math.radians(lon)
    up = np.array([math.cos(p) * math.cos(l), math.sin(p), -math.cos(p) * math.sin(l)])
    east = np.array([-math.sin(l), 0.0, -math.cos(l)])
    north = np.array([-math.sin(p) * math.cos(l), math.cos(p), math.sin(p) * math.sin(l)])
    return up, east, north


def plane_to_latlon(lat0: float, lon0: float, east_m: np.ndarray, north_m: np.ndarray, radius: float) -> tuple[np.ndarray, np.ndarray]:
    """Gnomonic (radial) projection from the tangent plane at (lat0, lon0) back to the sphere."""
    up, east, north = tangent_frame(lat0, lon0)
    x = radius * up[0] + east_m * east[0] + north_m * north[0]
    y = radius * up[1] + east_m * east[1] + north_m * north[1]
    z = radius * up[2] + east_m * east[2] + north_m * north[2]
    return np.degrees(np.arctan2(y, np.hypot(x, z))), np.degrees(np.arctan2(-z, x))


def bilinear(source: np.ndarray, rows: np.ndarray, cols: np.ndarray) -> np.ndarray:
    """Bilinear samples at fractional (row, col); NaN outside or next to missing samples."""
    height, width = source.shape
    r0, c0 = np.floor(rows).astype(np.int64), np.floor(cols).astype(np.int64)
    inside = (r0 >= 0) & (c0 >= 0) & (r0 < height - 1) & (c0 < width - 1)
    r0c, c0c = np.clip(r0, 0, height - 2), np.clip(c0, 0, width - 2)
    tr, tc = rows - r0c, cols - c0c
    a, b = source[r0c, c0c], source[r0c, c0c + 1]
    c, d = source[r0c + 1, c0c], source[r0c + 1, c0c + 1]
    value = (a * (1 - tc) + b * tc) * (1 - tr) + (c * (1 - tc) + d * tc) * tr
    return np.where(inside, value, np.nan)


def plane_image(raster, lat0: float, lon0: float, size_px: int, pixel_m: float, prefilter: int, max_bytes: int, radius: float):
    """An orthophoto resampled onto a north-up tangent-plane grid centred at (lat0, lon0).

    `prefilter` box-averages the source first, so a coarser output does not alias. Source value 0
    is no data. Returns the grid (NaN for missing), its lat/lon bounding box and the plane extent.
    """
    half = size_px * pixel_m / 2
    edge = np.linspace(-half, half, 65)
    ring_e = np.concatenate([edge, np.full(65, half), edge[::-1], np.full(65, -half)])
    ring_n = np.concatenate([np.full(65, half), edge[::-1], np.full(65, -half), edge])
    ring_lat, ring_lon = plane_to_latlon(lat0, lon0, ring_e, ring_n, radius)
    pad = 3 * prefilter
    col0 = int(math.floor(float(np.min(raster.col(ring_lon))))) - pad
    col1 = int(math.ceil(float(np.max(raster.col(ring_lon))))) + pad
    row0 = int(math.floor(float(raster.row(ring_lat.max())))) - pad
    row1 = int(math.ceil(float(raster.row(ring_lat.min())))) + pad
    col0, row0 = max(0, col0), max(0, row0)
    col1, row1 = min(raster.width - 1, col1), min(raster.height - 1, row1)
    source = raster.window(row0, row1, col0, col1, max_bytes)
    reduced = block_mean(source, prefilter, minimum_valid=0.9, zero_is_missing=True)
    del source
    centres = (np.arange(size_px) + 0.5) * pixel_m - half
    east_m, north_m = np.meshgrid(centres, -centres)
    lat, lon = plane_to_latlon(lat0, lon0, east_m, north_m, radius)
    offset = (prefilter - 1) / 2
    rows = (raster.row(lat) - row0 - offset) / prefilter
    cols = (raster.col(lon) - col0 - offset) / prefilter
    image = bilinear(reduced, rows, cols)
    bounds = dict(west=float(ring_lon.min()), east=float(ring_lon.max()), south=float(ring_lat.min()), north=float(ring_lat.max()))
    plane = dict(latDeg=lat0, lonDeg=lon0, west=-half, east=half, south=-half, north=half)
    return image, bounds, plane


def make_tiles(heights: np.ndarray, bounds: dict, tier: str, spacing: float, source_id: str, prefix: str, out: Path,
               url_base: str, imagery: dict | None) -> list[dict]:
    """Split an (m * 128 + 1) x (n * 128 + 1)-post grid into 129-post tiles that share their edge posts."""
    rows, cols = heights.shape[0] - 1, heights.shape[1] - 1
    if rows % 128 or cols % 128 or rows <= 0 or cols <= 0:
        raise RuntimeError('Tier grids must have a multiple of 128, plus one, posts on each side')
    tiles = []
    for y in range(rows // 128):
        for x in range(cols // 128):
            y0, x0 = y * 128, x * 128
            grid = np.ascontiguousarray(heights[y0:y0 + 129, x0:x0 + 129], dtype='<f4')
            tile_id = f'{prefix}-{tier}-{x}-{y}'
            path = out / f'{tile_id}.f32'
            grid.tofile(path)
            tiles.append(dict(
                id=tile_id, url=f'{url_base}/{tile_id}.f32',
                bounds=dict(west=bounds['west'] + (bounds['east'] - bounds['west']) * x0 / cols,
                            east=bounds['west'] + (bounds['east'] - bounds['west']) * (x0 + 128) / cols,
                            south=bounds['north'] - (bounds['north'] - bounds['south']) * (y0 + 128) / rows,
                            north=bounds['north'] - (bounds['north'] - bounds['south']) * y0 / rows),
                width=129, height=129, resolutionM=spacing, sourceId=source_id, byteLength=path.stat().st_size,
                tier=tier, **({'imagery': imagery} if imagery else {})))
    return tiles


def srgb_encode(linear: np.ndarray) -> np.ndarray:
    linear = np.clip(linear, 0, 1)
    return np.where(linear <= 0.0031308, linear * 12.92, 1.055 * np.power(linear, 1 / 2.4) - 0.055)
