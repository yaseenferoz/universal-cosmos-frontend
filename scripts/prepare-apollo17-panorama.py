"""Register the Apollo 17 landing-site panorama to the measured terrain and package it for the web.

Source: "Apollo 17 Landing Site Panorama during EVA 1", NASA Johnson Space Center photo
JSC2007e045384, assembled from the 29 Hasselblad frames AS17-147-22493 to AS17-147-22521 taken
during the first moonwalk (11-12 December 1972) a few metres from the Lunar Module Challenger.
Public domain (NASA); the full-resolution file is read from Wikimedia Commons.

The stitched mosaic is not an exact cylindrical projection: it runs on past 360 degrees, and its
tilt and horizontal scale drift from frame to frame. Its pointing therefore comes from the terrain:

1. The skyline is traced in the photograph: the hills are brighter than the sky above them, both
   against the black sky and inside the Sun's glare.
2. The horizon is computed from the heights the explorer renders (LROC NAC stereo terrain within
   about 10 km, LOLA beyond) at the camera position.
3. A smooth correction is fitted: azimuth and the elevation of the image's top edge as
   piecewise-linear functions of the column, with one vertical scale, and neighbouring knots held
   close to a straight line. Columns where the lunar module hides the skyline are left out.
4. The mosaic is resampled into a true 360-degree cylindrical image with square angular pixels.
   Where it overlaps itself the two copies are blended across one degree.
5. The sky (black, or grey in the glare) becomes transparent so the rendered sky shows through;
   the lunar module stays wherever it rises above the skyline.

Camera position: the descent stage (4.22 m across) spans a measured angle in the registered image
at a measured azimuth; that places the camera about 10 m from the LM, whose position is the
landing region of the Moon terrain manifest (LROC). Expect a metre or two of error.

Requires NumPy and Pillow. The source is cached in .local.
Run: python scripts/prepare-apollo17-panorama.py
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
from mars_panorama import HeightField, horizon_profile, skyline_rows  # noqa: E402
from remote_tiff import USER_AGENT  # noqa: E402

Image.MAX_IMAGE_PIXELS = None

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / '.local' / 'asset-source' / 'apollo17-panorama'
OUT = ROOT / 'public' / 'terrain' / 'moon'
URL_BASE = '/terrain/moon'
MODULE = ROOT / 'src' / 'services' / 'terrain' / 'apollo17Panorama.ts'
AUDIT = OUT / 'apollo17-panorama-audit.json'
MANIFEST_TS = ROOT / 'src' / 'services' / 'terrain' / 'moonManifest.ts'

SOURCE_URL = 'https://upload.wikimedia.org/wikipedia/commons/2/2c/Apollo_17_Landing_Site_Panorama_during_EVA1_JSC2007e045384.jpg'
SOURCE_PAGE = 'https://commons.wikimedia.org/wiki/File:Apollo_17_Landing_Site_Panorama_during_EVA1_JSC2007e045384.jpg'
SOURCE_SHA256 = '9fa387f296d1d1b4320a83c17d9232ffb38180560136e38731e2f774aeef8eae'
SOURCE_FILE = CACHE / 'Apollo_17_Landing_Site_Panorama_during_EVA1_JSC2007e045384.jpg'

RADIUS = 1737400.0
CAMERA_HEIGHT_M = 1.5        # Hasselblad on the chest bracket of the suit
DESCENT_STAGE_M = 4.22       # descent stage width without the landing gear
# Columns of the descent stage's left and right edges in the full-resolution source, read from the
# image (the silver blanket at left, the edge behind the forward leg at right).
DESCENT_STAGE_COLUMNS = (13750, 14760)
# Source columns where the lunar module rises through the skyline (full resolution), left out of the fit.
LM_COLUMNS = (13380, 14960)
# A white label bar along the bottom edge of the published mosaic (full resolution: columns, first row).
LABEL_BAR = (14420, 15045, 2036)
FIT_REDUCTION = 4            # fit on a quarter-resolution copy
KNOT_COLUMNS = 192           # quarter-resolution columns between correction knots (about 17 degrees)
OUTPUT_WIDTHS = [4096, 8192]
SLICE_WIDTH = 2048
SEAM_BLEND_DEG = 1.0


def download() -> Path:
    if SOURCE_FILE.exists() and hashlib.sha256(SOURCE_FILE.read_bytes()).hexdigest() == SOURCE_SHA256:
        return SOURCE_FILE
    SOURCE_FILE.parent.mkdir(parents=True, exist_ok=True)
    print('Downloading the panorama from Wikimedia Commons', flush=True)
    with urlopen(Request(SOURCE_URL, headers={'User-Agent': USER_AGENT}), timeout=300) as response:
        data = response.read()
    digest = hashlib.sha256(data).hexdigest()
    if digest != SOURCE_SHA256:
        raise SystemExit(f'Unexpected panorama checksum {digest}')
    SOURCE_FILE.write_bytes(data)
    return SOURCE_FILE


def moon_manifest() -> dict:
    text = MANIFEST_TS.read_text(encoding='utf-8')
    return json.loads(text[text.index('= {') + 2: text.rstrip().rindex('}') + 1])


def height_field(manifest: dict) -> HeightField:
    """The same height posts the explorer renders: LOLA globally, then the LROC context and local tiers."""
    grids, global_heights = [], None
    for tier in ('global', 'context', 'local'):
        for tile in manifest['tiles']:
            if tile['tier'] != tier:
                continue
            values = np.fromfile(ROOT / 'public' / tile['url'].lstrip('/'), dtype='<f4')
            values = values.reshape(tile['height'], tile['width']).astype(np.float64)
            if tier == 'global':
                global_heights = values
            else:
                grids.append((values, tile['bounds']))
    if global_heights is None:
        raise SystemExit('The Moon manifest has no global tier')
    return HeightField(grids, global_heights)


def offset_position(lat: float, lon: float, azimuth_deg: float, distance_m: float) -> tuple[float, float]:
    """Point `distance_m` from (lat, lon) along an azimuth (degrees clockwise from north)."""
    delta, a, p1 = distance_m / RADIUS, math.radians(azimuth_deg), math.radians(lat)
    p2 = math.asin(math.sin(p1) * math.cos(delta) + math.cos(p1) * math.sin(delta) * math.cos(a))
    l2 = math.radians(lon) + math.atan2(math.sin(a) * math.sin(delta) * math.cos(p1), math.cos(delta) - math.sin(p1) * math.sin(p2))
    return math.degrees(p2), math.degrees(l2)


class Correction:
    """Azimuth and top-edge elevation as piecewise-linear functions of the (edge) column, plus a vertical scale."""

    def __init__(self, knots: np.ndarray, azimuth: np.ndarray, top: np.ndarray, vertical: float):
        self.knots, self.azimuth, self.top, self.vertical = knots, azimuth, top, vertical

    def vector(self) -> np.ndarray:
        return np.concatenate([self.azimuth, self.top, [self.vertical]])

    def with_vector(self, v: np.ndarray) -> 'Correction':
        n = len(self.knots)
        return Correction(self.knots, v[:n], v[n:2 * n], float(v[-1]))

    def az(self, column_edge: np.ndarray) -> np.ndarray:
        return np.interp(column_edge, self.knots, self.azimuth, left=np.nan, right=np.nan)

    def top_at(self, column_edge: np.ndarray) -> np.ndarray:
        return np.interp(column_edge, self.knots, self.top)


def fit_correction(skyline: np.ndarray, valid: np.ndarray, horizon: np.ndarray, horizon_az: np.ndarray,
                   width: int) -> tuple[Correction, np.ndarray, dict]:
    """Global pointing (with a tilted axis) first, then the smooth correction by robust Gauss-Newton."""
    centres = np.arange(width) + 0.5
    h = lambda azimuth: np.interp(azimuth % 360, horizon_az, horizon, period=360)  # noqa: E731

    def global_residual(left: float, scale: float, vertical: float):
        azimuth = left + centres * scale
        offsets = h(azimuth) + (skyline + 0.5) * vertical
        r = np.radians(azimuth)
        A = np.stack([np.ones(width), np.cos(r), np.sin(r)], 1)[valid]
        y = offsets[valid]
        weights = np.ones(len(y))
        for _ in range(4):
            coef, *_ = np.linalg.lstsq(A * weights[:, None], y * weights, rcond=None)
            error = y - A @ coef
            weights = (np.abs(error) < 3 * (np.median(np.abs(error)) + 1e-3)).astype(float)
        return float(np.median(np.abs(error))), coef

    nominal = 360 / width
    best = None
    for scale in np.linspace(0.85, 1.0, 61) * nominal * 1.08:
        for left in np.arange(0, 360, 1.0):
            score, coef = global_residual(left, scale, scale)
            if best is None or score < best[0]:
                best = (score, left, scale, coef)
    _, left, scale, _ = best
    for vertical_ratio in np.linspace(0.85, 1.15, 31):
        for scale2 in np.linspace(scale * 0.997, scale * 1.003, 13):
            for left2 in np.arange(left - 1, left + 1, 0.05):
                score, coef = global_residual(left2, scale2, scale2 * vertical_ratio)
                if score < best[0]:
                    best = (score, left2, scale2, coef, vertical_ratio)
    score, left, scale, coef = best[:4]
    vertical = scale * (best[4] if len(best) > 4 else 1.0)
    first = dict(medianAbsDeg=score, leftAzimuthDeg=left % 360, degreesPerColumn=scale, verticalRatio=vertical / scale,
                 topDeg=float(coef[0]), tiltDeg=float(math.hypot(coef[1], coef[2])),
                 tiltTowardDeg=float(math.degrees(math.atan2(coef[2], coef[1])) % 360))

    knots = np.linspace(0, width, int(round(width / KNOT_COLUMNS)) + 1)
    azimuth0 = left + knots * scale
    r0 = np.radians(azimuth0)
    correction = Correction(knots, azimuth0, coef[0] + coef[1] * np.cos(r0) + coef[2] * np.sin(r0), vertical)
    n = len(knots)
    columns = centres[valid]
    rows = skyline[valid] + 0.5
    smooth_azimuth, smooth_top = 6.0, 6.0

    def residuals(c: Correction, weights: np.ndarray) -> np.ndarray:
        elevation = c.top_at(columns) - rows * c.vertical
        data = (elevation - h(c.az(columns))) * weights
        curvature_az = smooth_azimuth * (c.azimuth[:-2] - 2 * c.azimuth[1:-1] + c.azimuth[2:])
        curvature_top = smooth_top * (c.top[:-2] - 2 * c.top[1:-1] + c.top[2:])
        return np.concatenate([data, curvature_az, curvature_top])

    weights = np.ones(len(columns))
    damping = 1e-2
    for iteration in range(40):
        v = correction.vector()
        f = residuals(correction, weights)
        J = np.empty((len(f), len(v)))
        for k in range(len(v)):
            step = np.zeros_like(v)
            step[k] = 1e-3 if k < 2 * n else 1e-6
            J[:, k] = (residuals(correction.with_vector(v + step), weights) - f) / step[k]
        lhs = J.T @ J
        lhs += damping * np.diag(np.diag(lhs) + 1e-9)
        delta = np.linalg.solve(lhs, -J.T @ f)
        candidate = correction.with_vector(v + delta)
        if np.sum(residuals(candidate, weights) ** 2) < np.sum(f ** 2):
            correction, damping = candidate, max(damping / 3, 1e-6)
        else:
            damping *= 5
        # Re-weight (Tukey-like): columns far from the fit (rover, astronaut, foreground) count less.
        error = correction.top_at(columns) - rows * correction.vertical - h(correction.az(columns))
        mad = np.median(np.abs(error)) + 1e-3
        weights = np.clip(1 - (error / (6 * mad)) ** 2, 0, 1)
        if np.max(np.abs(delta[:2 * n])) < 1e-4 and iteration > 8:
            break
    error = np.full(width, np.nan)
    error[valid] = correction.top_at(columns) - rows * correction.vertical - h(correction.az(columns))
    return correction, error, first


def sky_alpha(rgb: np.ndarray, skyline_row: np.ndarray, hardware: np.ndarray) -> np.ndarray:
    """1 for ground and hardware, 0 for sky.

    Everything above the traced skyline is sky (black, grey in the Sun's glare, and the faint stitching
    streaks in it), kept one pixel generous so no hilltop is clipped. In the `hardware` columns the lunar
    module rises above the skyline: there only the near-black sky around it is removed.
    """
    luminance = rgb.astype(np.float64) @ np.array([0.2126, 0.7152, 0.0722])
    rows = np.arange(rgb.shape[0])[:, None] + 0.5
    below = np.clip(rows - (skyline_row[None, :] + 0.5) + 1.5, 0, 1)
    dark_sky = np.clip((luminance - 4) / 6, 0, 1)
    return np.where(hardware[None, :], np.maximum(below, dark_sky), below)


def resample(image: np.ndarray, rows: np.ndarray, columns: np.ndarray) -> np.ndarray:
    """Bilinear samples of `image` (H, W, C) at pixel-centre coordinates; outside reads as zero."""
    height, width = image.shape[:2]
    r0, c0 = np.floor(rows).astype(int), np.floor(columns).astype(int)
    fr, fc = (rows - r0)[..., None], (columns - c0)[..., None]
    out = np.zeros(rows.shape + (image.shape[2],), dtype=np.float64)
    for dr, wr in ((0, 1 - fr), (1, fr)):
        for dc, wc in ((0, 1 - fc), (1, fc)):
            rr, cc = r0 + dr, c0 + dc
            inside = (rr >= 0) & (rr < height) & (cc >= 0) & (cc < width)
            values = image[np.clip(rr, 0, height - 1), np.clip(cc, 0, width - 1)].astype(np.float64)
            out += np.where(inside[..., None], values, 0) * wr * wc
    return out


def main() -> None:
    source = download()
    manifest = moon_manifest()
    lm_lat, lm_lon = manifest['landingRegion']['latDeg'], manifest['landingRegion']['lonDeg']
    field = height_field(manifest)
    full = Image.open(source).convert('RGB')
    full_width, full_height = full.size
    quarter = np.asarray(full.reduce(FIT_REDUCTION), dtype=np.float64)
    q_height, q_width = quarter.shape[:2]
    print(f'Source {full_width} x {full_height}; fitting at {q_width} x {q_height}', flush=True)

    # The hills are brighter than the sky above them: trace the strongest dark-to-bright step.
    skyline = skyline_rows(255 - quarter, search_rows=int(q_height * 0.65))
    centres = np.arange(q_width) + 0.5
    lm = (centres * FIT_REDUCTION > LM_COLUMNS[0]) & (centres * FIT_REDUCTION < LM_COLUMNS[1])
    valid = ~lm & (skyline > 3)

    camera_lat, camera_lon = lm_lat, lm_lon
    azimuths = np.arange(0, 360, 0.05)
    for attempt in range(2):
        horizon, ground = horizon_profile(field, camera_lat, camera_lon, CAMERA_HEIGHT_M, azimuths,
                                          max_distance_m=60_000, radius=RADIUS, nearest_m=20)
        correction, error, first = fit_correction(skyline, valid, horizon, azimuths, q_width)
        # The lunar module's direction and apparent size place the camera.
        left_edge, right_edge = (np.array(DESCENT_STAGE_COLUMNS) / FIT_REDUCTION)
        lm_azimuth = float(correction.az(np.array([(left_edge + right_edge) / 2]))[0]) % 360
        spanned = float(correction.az(np.array([right_edge]))[0] - correction.az(np.array([left_edge]))[0])
        distance = (DESCENT_STAGE_M / 2) / math.sin(math.radians(spanned) / 2)
        camera_lat, camera_lon = offset_position(lm_lat, lm_lon, (lm_azimuth + 180) % 360, distance)
        inliers = np.isfinite(error) & (np.abs(error) < 1.0)
        print(f'  pass {attempt + 1}: global fit {first["medianAbsDeg"]:.3f} deg median, tilt {first["tiltDeg"]:.2f} deg; '
              f'corrected median {np.nanmedian(np.abs(error)):.3f} deg, RMS {math.sqrt(np.mean(error[inliers] ** 2)):.3f} deg '
              f'({inliers.sum() / valid.sum():.2f} inliers); LM at azimuth {lm_azimuth:.1f}, {distance:.1f} m', flush=True)

    rms = float(math.sqrt(np.mean(error[inliers] ** 2)))
    # One 360-degree window of the mosaic; the overlap beyond it is used for the seam blend.
    column_edges = np.arange(q_width + 1, dtype=np.float64)
    azimuth_edges = correction.az(column_edges)
    blend_columns = SEAM_BLEND_DEG / first['degreesPerColumn']
    candidates = []
    for start in np.arange(blend_columns, q_width, 4.0):
        end = np.interp(azimuth_edges[int(start)] + 360, azimuth_edges, column_edges, right=np.nan)
        if not np.isfinite(end) or end + blend_columns >= q_width:
            break
        window = slice(int(start), int(end))
        segment = error[window]
        lm_inside = lm[window].any()
        candidates.append((np.nanmean(np.abs(segment)) + (0 if lm_inside else 0), float(start)))
    if not candidates:
        raise SystemExit('The mosaic does not cover 360 degrees')
    start = min(candidates)[1]
    left_azimuth = float(azimuth_edges[int(start)])

    # Output grid: square angular pixels, columns uniform in azimuth across exactly 360 degrees.
    half = np.asarray(full.reduce(2), dtype=np.float64)
    del full
    h_height, h_width = half.shape[:2]
    to_half = h_width / q_width
    quarter_edges_for_half = (np.arange(h_width) + 0.5) / to_half
    hardware = np.zeros(h_width, dtype=bool)
    hardware[int(LM_COLUMNS[0] / 2):int(LM_COLUMNS[1] / 2)] = True
    # The trace climbs faint, narrow stitching streaks in the sky: where it rises well above its
    # running median, the median marks the skyline. Behind the lunar module the trace follows the
    # module's outline, so the fitted terrain horizon marks it there.
    window = 15
    padded = np.pad(skyline, window, mode='edge')
    median = np.median(np.lib.stride_tricks.sliding_window_view(padded, 2 * window + 1), axis=1)
    spikes = skyline < median - 3
    expected = (correction.top_at(centres) - np.interp(correction.az(centres) % 360, azimuths, horizon, period=360)) / correction.vertical - 0.5
    skyline_quarter = np.where(lm, expected, np.where(spikes, median, skyline))
    print(f'  skyline: {spikes.mean():.3f} of columns were streaks; {lm.mean():.3f} behind the lunar module', flush=True)
    skyline_half = (np.interp(quarter_edges_for_half, centres, skyline_quarter + 0.5) * to_half) - 0.5
    alpha_half = sky_alpha(half, skyline_half, hardware)
    alpha_half[int(LABEL_BAR[2] / 2):, int(LABEL_BAR[0] / 2):int(LABEL_BAR[1] / 2) + 1] = 0
    # Premultiplied, so sky colour does not bleed into the edges when resampling.
    rgba = np.concatenate([half * alpha_half[..., None], alpha_half[..., None] * 255], axis=2).astype(np.float32)
    del half

    tops = correction.top_at(column_edges)
    top_deg = float(np.max(tops))
    bottom_deg = float(np.min(tops - q_height * correction.vertical))
    width = OUTPUT_WIDTHS[-1]
    pixel_deg = 360 / width
    height = int(math.ceil((top_deg - bottom_deg) / pixel_deg))
    out_azimuth = left_azimuth + (np.arange(width) + 0.5) * pixel_deg
    out_elevation = top_deg - (np.arange(height) + 0.5) * pixel_deg

    def source_columns(azimuth: np.ndarray) -> np.ndarray:
        return np.interp(azimuth, azimuth_edges, column_edges, left=np.nan, right=np.nan)

    early = source_columns(out_azimuth)
    late = source_columns(out_azimuth + 360)
    weight_late = np.clip(1 - (out_azimuth - left_azimuth) / SEAM_BLEND_DEG, 0, 1) * np.isfinite(late)

    def sample(columns_q: np.ndarray) -> np.ndarray:
        cols = np.where(np.isfinite(columns_q), columns_q, -10.0)
        top = correction.top_at(cols)
        rows_q = (top[None, :] - out_elevation[:, None]) / correction.vertical       # edge units
        rows_h = rows_q * to_half - 0.5
        cols_h = np.broadcast_to(cols * to_half - 0.5, rows_h.shape)
        return resample(rgba, rows_h, cols_h)

    result = np.empty((height, width, 4), dtype=np.uint8)
    for chunk in range(0, width, 512):
        part = slice(chunk, chunk + 512)
        w = weight_late[part][None, :, None]
        image = sample(early[part]) * (1 - w)
        if np.any(w > 0):
            image += sample(np.where(weight_late[part] > 0, late[part], early[part])) * w
        alpha = image[..., 3:4] / 255
        rgb = np.where(alpha > 1e-3, image[..., :3] / np.maximum(alpha, 1e-3), 0)  # un-premultiply
        result[:, part] = np.concatenate([np.clip(rgb, 0, 255), np.clip(alpha * 255, 0, 255)], axis=2).round().astype(np.uint8)
    del rgba
    registered = Image.fromarray(result, 'RGBA')

    for pattern in ('apollo17-lm-panorama-*.webp',):
        for stale in OUT.glob(pattern):
            stale.unlink()
    levels = []
    for level_width in OUTPUT_WIDTHS:
        level_height = round(height * level_width / width)
        level = registered if level_width == width else registered.resize((level_width, level_height), Image.LANCZOS)
        slices = []
        for index in range(level_width // SLICE_WIDTH):
            name = f'apollo17-lm-panorama-{level_width}-{index}.webp'
            level.crop((index * SLICE_WIDTH, 0, (index + 1) * SLICE_WIDTH, level_height)).save(OUT / name, 'WEBP', quality=84, method=6)
            slices.append(f'{URL_BASE}/{name}')
        levels.append(dict(width=level_width, height=level_height, slices=slices))

    panorama = dict(
        id='apollo17-lm-eva1',
        title='Apollo 17 panorama beside the Lunar Module Challenger',
        byline='Apollo 17 crew photograph',
        acquired='First moonwalk, 11–12 December 1972: 29 Hasselblad frames (AS17-147-22493 to 22521)',
        credit='NASA (Johnson Space Center photo JSC2007e045384)',
        reference='Apollo 17 surface photography, magazine 147; assembled panorama published by NASA JSC',
        sourceUrl=SOURCE_PAGE, assetUrl=SOURCE_URL,
        latDeg=round(camera_lat, 7), lonDeg=round(camera_lon, 7), cameraHeightM=CAMERA_HEIGHT_M,
        standing='where the astronaut stood, camera at chest height (about 1.5 m)',
        leftAzimuthDeg=round(left_azimuth % 360, 3), topElevationDeg=round(top_deg, 3),
        heightDeg=round(height * pixel_deg, 3), registrationRmsDeg=round(rms, 3), skyMasked=True,
        registration=('The stitched mosaic runs past 360 degrees and its tilt and scale drift between frames, so it was '
                      'resampled to a true 360-degree view: its traced skyline was fitted to the horizon computed from the '
                      'LROC and LOLA heights by a smooth correction of azimuth and tilt. The camera position comes from '
                      "the lunar module's direction and apparent size, to within a metre or two. The sky is made transparent."),
        levels=levels)
    lm_heading = round(float(lm_azimuth), 1)
    module = (
        'import type { SurfacePanorama } from "../../types/terrain";\n\n'
        '/** Generated by scripts/prepare-apollo17-panorama.py; registered NASA photograph, see that script. */\n'
        f'export const apollo17Panorama: SurfacePanorama = {json.dumps(panorama, indent=2, ensure_ascii=False)};\n\n'
        '/** Azimuth (degrees clockwise from north) from the camera to the lunar module. */\n'
        f'export const APOLLO17_LM_AZIMUTH_DEG = {lm_heading};\n')
    MODULE.write_text(module, encoding='utf-8', newline='\n')
    audit = dict(source=SOURCE_URL, sha256=SOURCE_SHA256, sourceSize=[full_width, full_height], globalFit=first,
                 correction=dict(knotsQuarterColumns=correction.knots.tolist(), azimuthDeg=[round(v, 3) for v in correction.azimuth],
                                 topDeg=[round(v, 3) for v in correction.top], verticalDegPerQuarterRow=correction.vertical),
                 residualRmsDeg=rms, inlierFraction=float(inliers.sum() / valid.sum()), groundM=ground,
                 lm=dict(latDeg=lm_lat, lonDeg=lm_lon, azimuthFromCameraDeg=lm_azimuth, distanceM=distance),
                 window=dict(startQuarterColumn=start, leftAzimuthDeg=left_azimuth % 360))
    AUDIT.write_text(json.dumps(audit, indent=1), encoding='utf-8')
    print(f'Wrote {len(levels)} levels, camera at {camera_lat:.6f}, {camera_lon:.6f}; residual RMS {rms:.3f} deg', flush=True)


if __name__ == '__main__':
    main()
