"""Georeferenced grids for the Mars landing-site preparation: site_grids.py on the Mars 2000 sphere.

Coordinates are planetocentric latitude and east-positive longitude in degrees on the IAU Mars 2000
sphere (3,396,190 m). Rasters are the USGS equirectangular mission maps; heights are metres above
the MOLA areoid. Body-fixed axes follow the explorer: +Y north, +X at longitude 0, east-positive
longitude toward -Z.
"""
from __future__ import annotations

from pathlib import Path

import numpy as np

import site_grids
from site_grids import MARS_RADIUS as RADIUS, bilinear, block_mean, clamp_center, height_tier, make_tiles, tangent_frame  # noqa: F401


class Raster(site_grids.Raster):
    """One remote equirectangular GeoTIFF on the Mars 2000 sphere."""

    def __init__(self, url: str, cache: Path, header_bytes: int = 4_000_000):
        super().__init__(url, cache, RADIUS, header_bytes)


def plane_to_latlon(lat0: float, lon0: float, east_m: np.ndarray, north_m: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    return site_grids.plane_to_latlon(lat0, lon0, east_m, north_m, RADIUS)


def plane_image(raster: Raster, lat0: float, lon0: float, size_px: int, pixel_m: float, prefilter: int, max_bytes: int):
    return site_grids.plane_image(raster, lat0, lon0, size_px, pixel_m, prefilter, max_bytes, RADIUS)
