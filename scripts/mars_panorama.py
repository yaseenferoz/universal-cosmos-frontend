"""Register a rover's 360-degree panorama to measured terrain and package it for the web.

The panorama's pointing comes from the terrain itself: the skyline found in the photograph is
matched against the horizon computed from the stereo heights at the rover's position. The fit
gives the azimuth of the image's left edge and the elevation of its top row, assuming the
published cylindrical projection with square angular pixels across exactly 360 degrees.
"""
from __future__ import annotations

import math
from pathlib import Path

import numpy as np
from PIL import Image

from mars_site_grids import RADIUS, bilinear

Image.MAX_IMAGE_PIXELS = None


class HeightField:
    """Bilinear heights from nested lat/lon grids; the finest grid with an observation wins."""

    def __init__(self, grids: list[tuple[np.ndarray, dict]], global_heights: np.ndarray):
        self.grids = grids  # coarse to fine
        self.global_heights = global_heights

    def sample(self, lat: np.ndarray, lon: np.ndarray) -> np.ndarray:
        rows = (90 - lat) / 180 * self.global_heights.shape[0] - 0.5
        cols = ((lon + 180) % 360) / 360 * self.global_heights.shape[1] - 0.5
        result = bilinear(self.global_heights, np.clip(rows, 0, self.global_heights.shape[0] - 1.001), np.clip(cols, 0, self.global_heights.shape[1] - 1.001))
        for heights, bounds in self.grids:
            r = (bounds['north'] - lat) / (bounds['north'] - bounds['south']) * (heights.shape[0] - 1)
            c = (lon - bounds['west']) / (bounds['east'] - bounds['west']) * (heights.shape[1] - 1)
            value = bilinear(heights, r, c)
            result = np.where(np.isfinite(value), value, result)
        return result


def direction(lat: np.ndarray, lon: np.ndarray) -> np.ndarray:
    p, l = np.radians(lat), np.radians(lon)
    return np.stack([np.cos(p) * np.cos(l), np.sin(p), -np.cos(p) * np.sin(l)], axis=-1)


def horizon_profile(field: HeightField, lat0: float, lon0: float, camera_height_m: float, azimuths_deg: np.ndarray,
                    max_distance_m: float = 80_000, radius: float = RADIUS, nearest_m: float = 4.0) -> tuple[np.ndarray, float]:
    """Elevation (degrees) of the highest terrain along each azimuth, seen from the camera."""
    ground = float(field.sample(np.array([lat0]), np.array([lon0]))[0])
    camera = (radius + ground + camera_height_m) * direction(np.array(lat0), np.array(lon0))
    up = direction(np.array(lat0), np.array(lon0))
    distances = np.geomspace(nearest_m, max_distance_m, 1400)
    delta = distances / radius
    p1 = math.radians(lat0)
    profile = np.empty(len(azimuths_deg))
    for start in range(0, len(azimuths_deg), 90):
        a = np.radians(azimuths_deg[start:start + 90])[:, None]
        lat2 = np.arcsin(np.sin(p1) * np.cos(delta) + np.cos(p1) * np.sin(delta) * np.cos(a))
        lon2 = math.radians(lon0) + np.arctan2(np.sin(a) * np.sin(delta) * np.cos(p1), np.cos(delta) - np.sin(p1) * np.sin(lat2))
        lat_deg, lon_deg = np.degrees(lat2), (np.degrees(lon2) + 180) % 360 - 180
        heights = field.sample(lat_deg, lon_deg)
        points = (radius + heights)[..., None] * direction(lat_deg, lon_deg) - camera
        elevation = np.degrees(np.arcsin(np.clip((points @ up) / np.linalg.norm(points, axis=-1), -1, 1)))
        profile[start:start + 90] = np.nanmax(elevation, axis=1)
    return profile, ground


def skyline_rows(rgb: np.ndarray, search_rows: int, jump_penalty: float = 0.6, max_jump: int = 4) -> np.ndarray:
    """Sky/ground boundary per column: the strongest downward brightness step, kept continuous."""
    luminance = rgb[..., :3].astype(np.float64) @ np.array([0.2126, 0.7152, 0.0722])
    smooth = (luminance[:-2] + 2 * luminance[1:-1] + luminance[2:]) / 4
    step = np.zeros_like(luminance)
    step[2:-2] = smooth[:-2] - smooth[2:]  # brighter above than below
    step = step[:search_rows]
    scale = np.percentile(np.abs(step), 99, axis=0, keepdims=True) + 1e-6
    cost = -np.clip(step / scale, -1, 3)
    columns = cost.shape[1]
    total = cost[:, 0].copy()
    back = np.zeros(cost.shape, dtype=np.int16)
    offsets = np.arange(-max_jump, max_jump + 1)
    for c in range(1, columns):
        candidates = np.full((len(offsets), search_rows), np.inf)
        for i, dr in enumerate(offsets):
            shifted = np.roll(total, dr)
            if dr > 0:
                shifted[:dr] = np.inf
            elif dr < 0:
                shifted[dr:] = np.inf
            candidates[i] = shifted + jump_penalty * abs(dr)
        best = np.argmin(candidates, axis=0)
        total = candidates[best, np.arange(search_rows)] + cost[:, c]
        back[:, c] = offsets[best]
    rows = np.empty(columns, dtype=np.float64)
    r = int(np.argmin(total))
    for c in range(columns - 1, -1, -1):
        rows[c] = r
        r -= back[r, c]
    # Sub-pixel: parabola through the step strength around each chosen row.
    for c in range(columns):
        r = int(rows[c])
        if 1 <= r < search_rows - 1:
            a, b, d = step[r - 1, c], step[r, c], step[r + 1, c]
            denominator = a - 2 * b + d
            if denominator < 0:
                rows[c] = r + 0.5 * (a - d) / denominator
    return rows


def fit_pointing(skyline: np.ndarray, horizon: np.ndarray, horizon_azimuths: np.ndarray, degrees_per_pixel: float):
    """Left-edge azimuth and top elevation that best overlay the photographed skyline on the horizon."""
    columns = np.arange(len(skyline))
    step = horizon_azimuths[1] - horizon_azimuths[0]

    def residuals(left: float) -> tuple[float, float, np.ndarray]:
        azimuth = (left + (columns + 0.5) * degrees_per_pixel) % 360
        h = np.interp(azimuth, horizon_azimuths, horizon, period=360)
        offsets = h + (skyline + 0.5) * degrees_per_pixel
        top = float(np.median(offsets))
        error = offsets - top
        return float(np.median(np.abs(error))), top, error

    coarse = min(np.arange(0, 360, step), key=lambda left: residuals(left)[0])
    fine = min(np.arange(coarse - step, coarse + step, 0.01), key=lambda left: residuals(left)[0])
    score, top, error = residuals(fine)
    inliers = np.abs(error) < 4 * max(score, 0.02)
    # Second pass: refine the top on inliers only, report their RMS.
    top += float(np.mean(error[inliers]))
    error = error - float(np.mean(error[inliers]))
    rms = float(np.sqrt(np.mean(error[inliers] ** 2)))
    second = sorted((residuals(left)[0], left) for left in np.arange(0, 360, step) if abs(((left - fine + 180) % 360) - 180) > 20)[0]
    return dict(leftAzimuthDeg=float(fine % 360), topElevationDeg=top, rmsDeg=rms, inlierFraction=float(inliers.mean()),
                medianAbsDeg=score, runnerUp=dict(leftAzimuthDeg=float(second[1]), medianAbsDeg=float(second[0])))


def ground_chromaticity(rgb: np.ndarray, skyline: np.ndarray) -> list[float]:
    """Mean linear colour of sunlit ground below the skyline, normalised to luminance 1.

    Keeps reddish, unsaturated-to-moderate pixels between a few and ~35 degrees below the horizon,
    which excludes the white and grey rover hardware and the sky.
    """
    linear = np.where(rgb <= 0.04045 * 255, rgb / 255 / 12.92, ((rgb / 255 + 0.055) / 1.055) ** 2.4)
    rows = np.arange(rgb.shape[0])[:, None]
    band = (rows > skyline[None, :] + 0.03 * rgb.shape[0]) & (rows < skyline[None, :] + 0.35 * rgb.shape[0])
    r, g, b = linear[..., 0], linear[..., 1], linear[..., 2]
    reddish = (r > g * 1.15) & (g > b * 1.05) & (r < 0.9)
    pixels = linear[band & reddish]
    mean = pixels.mean(axis=0)
    luminance = float(mean @ np.array([0.2126, 0.7152, 0.0722]))
    return [float(value / luminance) for value in mean]


def write_levels(image: Image.Image, out: Path, prefix: str, url_base: str, widths: list[int], slice_width: int = 2048) -> list[dict]:
    levels = []
    for width in widths:
        height = round(image.height * width / image.width)
        resized = image.resize((width, height), Image.LANCZOS)
        slices = []
        for index in range(width // slice_width):
            name = f'{prefix}-{width}-{index}.jpg'
            resized.crop((index * slice_width, 0, (index + 1) * slice_width, height)).save(out / name, 'JPEG', quality=86, optimize=True, progressive=True)
            slices.append(f'{url_base}/{name}')
        levels.append(dict(width=width, height=height, slices=slices))
    return levels
