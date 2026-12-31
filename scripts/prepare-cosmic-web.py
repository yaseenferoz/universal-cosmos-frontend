"""Build the cosmic-web layers for the star map: measured redshift surveys, then a LCDM model.

Usage: python -P -E scripts/prepare-cosmic-web.py <download-dir> [--seed N]

<download-dir> holds the downloaded survey tables (untrusted data, read only as numbers):
  tempel17.tsv   Tempel et al. 2017, A&A 602, A100, table1 (SDSS DR12 main galaxy sample,
                 584,449 galaxies, z <= 0.2): VizieR J/A+A/602/A100/table1, columns
                 RAJ2000,DEJ2000,zcmb,Distcor,gMAG,rMAG,Lr,w,GroupID,Ngal,Rank.
  6dfgs.tsv      Jones et al. 2009, 6dF Galaxy Survey DR3: VizieR VII/259/6dfgs, columns
                 _RAJ2000,_DEJ2000,bJmag,rFmag,cz,e_cz,q_cz,AV.
  boss-North.fits.gz, boss-South.fits.gz
                 SDSS-III BOSS DR12 large-scale-structure catalogues (Reid et al. 2016),
                 galaxy_DR12v5_CMASSLOWZTOT_{North,South}.fits.gz from data.sdss.org/sas/dr12/boss/lss/.
It also reads the 2MRS table cached by prepare-deep-sky.py (.local/asset-source/deep/2mrs.tsv),
so galaxies the star map already draws individually are not drawn twice.

Writes public/deep/:
  web-nearby.bin   SDSS main sample + 6dFGS galaxies (not in 2MRS)
  web-boss.bin     BOSS LOWZ + CMASS galaxies, 0.15 < z < 0.7
  web-model.bin    one periodic LCDM box of model galaxies (truncated Zel'dovich approximation)
                   and the sky coverage of the measured surveys

Galaxy files (version 2): 32-byte header ("UCWG", version, count, scale pc, survey bits, cell
size Mpc, cell count), then the cells and the galaxies. Space is cut into cubes of the cell size
on the Sun's lattice (cube (i, j, k) spans i..i+1 cell sizes on each axis); the galaxies are
stored cube by cube, brightest first within each (ties in random order), so the app can draw,
per cube, just the galaxies bright enough to be seen from the camera:
  int32 i, j, k, n  per cell: lattice index and number of galaxies, in storage order
  int16 x, y, z, p  per galaxy: heliocentric position / scale, engine axes (J2000 ecliptic:
                    x, z_ecl, -y_ecl); p (as uint16) = light | kind << 8, with absolute V
                    magnitude M = -30 + 0.08 * light, kind bits 0-4 colour (B-V = 0.2 + code/31)
                    and bits 5-7 survey (0 SDSS, 1 6dFGS, 2 BOSS)
Distances are comoving, on Cosmicflows-4's scale (H0 = 74.6 km/s/Mpc; flat LCDM, Omega_m = 0.315),
like the star map's other galaxies. Tempel et al.'s finger-of-god-suppressed distances (Planck
H0 = 67.8) are rescaled to it; 6dFGS and BOSS distances come from CMB-frame redshifts.

Each galaxy keeps its own measured luminosity: every survey is flux-limited, so far away it
records only the luminous galaxies, and the map shows exactly that.

The model's galaxies are the luminous end of the V-band luminosity function: a Schechter function
with the SDSS slope (alpha = -1.05) and characteristic luminosity (Blanton et al. 2003), normalised
to the luminosity density measured here from the SDSS sample with Tempel et al.'s completeness
weights, above the luminosity at which it holds as many galaxies as the box (so the box's number
density, 4.7e-4 per Mpc^3, matches galaxies brighter than about 1.8 L*). Luminosities are dealt
brightest first along the (random) particle order, so a prefix is both a fair spatial subsample
and a flux-limited selection: the app draws, per tile, the galaxies bright enough to be seen.

Model file (version 2): 64-byte header ("UCWM", version, count, grid N, box Mpc, smoothing Mpc,
sigma8, bias exponent, faintest absolute V magnitude, fill start Mpc, fill end Mpc, coverage
width, height, texture width, sub-grid S, sub-cell Mpc), then the coverage map (width x height RGBA8 cells, equal-area: rows in
sin(dec) from the south, columns in RA from 0h; near depth, BOSS inner and outer edges in 16 Mpc
units), then two RGBA8 textures (texture width x count / width), the particles in random order:
  qx, qy, qz, density   Lagrangian grid cell (0..N-1); density 128 + 64 log10(1 + delta), the
                        displaced particles' density smoothed over 8 Mpc
  px, py, pz, light     Zel'dovich displacement at z = 0, 128 + 2 x Mpc (clipped to +-63.5 Mpc);
                        absolute V magnitude, -30 + 0.08 x light (non-decreasing along the order)
then the box cut into S^3 sub-cells (cube (i, j, k) at index (i S + j) S + k, by each
particle's z = 0 position; displacements can carry a particle up to 64 Mpc past its sub-cell):
  int32 n               per sub-cell: its number of particles
  r, g, b, 0            a second order of the particles, sub-cell by sub-cell and brightest first
                        within each: particle index r + 256 g + 65536 b (an RGBA8 texture again)
Tiles far from the camera are drawn along the first order (a prefix of the whole box); tiles
around it per sub-cell, along the second, so the galaxies nearest the camera are drawn first.
The app moves each particle by D(z) * displacement, D the linear growth factor at the distance
it is drawn (structure seen farther away is seen younger), and shows the model only where no
survey has measured the galaxies.
"""
from __future__ import annotations

import argparse
import gzip
import math
import struct
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public" / "deep"
TWOMRS = ROOT / ".local" / "asset-source" / "deep" / "2mrs.tsv"

H0 = 74.6
OMEGA_M = 0.315
C_KMS = 299_792.458
TEMPEL_H0 = 67.8
OBLIQUITY = math.radians(23.4392911)
CMB_SPEED, CMB_L, CMB_B = 369.82, 264.021, 48.253
GALACTIC = np.array([
    (-0.0548755604, -0.8734370902, -0.4838350155),
    (0.4941094279, -0.4448296300, 0.7469822445),
    (-0.8676661490, -0.1980763734, 0.4559837762),
])
# Model: Planck 2018 (TT,TE,EE+lowE+lensing): Omega_m h^2 and Omega_b h^2 shape the spectrum.
PLANCK_H, OMEGA_B, SIGMA8, N_S = 0.674, 0.0493, 0.811, 0.965
BOX_MPC, GRID = 1024.0, 256
SMOOTH_MPC = 4.0
DENSITY_SMOOTH_MPC = 8.0
TEXTURE_WIDTH = 1024
# Sub-cells per box side for drawing the tiles around the camera (128 Mpc each).
SUB_GRID = 8
MODEL_POINTS = TEXTURE_WIDTH * 488
# Galaxies are picked from the particles with probability (1 + delta_8)^BIAS_EXPONENT. 0.6 gives the
# model's galaxies sigma8,g ~ 1.1, the clustering of SDSS galaxies of the same number density
# (1.5e-3 h^3/Mpc^3, b ~ 1.35 for sigma8 = 0.81; Zehavi et al. 2011, ApJ 736, 59); the script prints it.
BIAS_EXPONENT = 0.6
TARGET_SIGMA8_G = 1.1
FILL_START_MPC, FILL_END_Z = 300.0, 1.0
# Schechter V-band luminosity function: the SDSS slope and characteristic magnitude (Blanton et al.
# 2003, ApJ 592, 819: alpha = -1.05, M* - 5 log h = -20.44 in 0.1r), here for h = 0.746 and
# V - 0.1r = +0.2 (typical galaxy colours); phi* from the luminosity density measured below.
SCHECHTER_ALPHA = -1.05
SCHECHTER_M_STAR_V = -20.44 + 5 * math.log10(H0 / 100) + 0.2
COVER_UNIT_MPC = 16.0
COVER_W, COVER_H = 180, 90
MAG_ZERO, MAG_STEP = -30.0, 0.08
# Cells the app plans each survey's drawing by (Mpc): about a thousand or two per file.
NEARBY_CELL_MPC, BOSS_CELL_MPC = 128.0, 192.0
M_SUN_V = 4.81


def log(*parts) -> None:
    print(*parts, flush=True)


# ---------------------------------------------------------------- geometry and cosmology

def unit_radec(ra_deg: np.ndarray, dec_deg: np.ndarray) -> np.ndarray:
    ra, dec = np.radians(ra_deg), np.radians(dec_deg)
    return np.stack([np.cos(dec) * np.cos(ra), np.cos(dec) * np.sin(ra), np.sin(dec)], axis=1)


def engine_axes(u: np.ndarray) -> np.ndarray:
    y_ecl = u[:, 1] * math.cos(OBLIQUITY) + u[:, 2] * math.sin(OBLIQUITY)
    z_ecl = -u[:, 1] * math.sin(OBLIQUITY) + u[:, 2] * math.cos(OBLIQUITY)
    return np.stack([u[:, 0], z_ecl, -y_ecl], axis=1)


def cmb_direction() -> np.ndarray:
    l, b = math.radians(CMB_L), math.radians(CMB_B)
    g = np.array([math.cos(b) * math.cos(l), math.cos(b) * math.sin(l), math.sin(b)])
    return GALACTIC.T @ g


_Z = np.linspace(0, 3, 30001)
_E = np.sqrt(OMEGA_M * (1 + _Z) ** 3 + 1 - OMEGA_M)
_DC = np.concatenate([[0], np.cumsum((1 / _E[1:] + 1 / _E[:-1]) / 2 * np.diff(_Z))]) * C_KMS / H0


def comoving_mpc(z: np.ndarray) -> np.ndarray:
    return np.interp(z, _Z, _DC)


def cmb_redshift(z_helio: np.ndarray, u: np.ndarray) -> np.ndarray:
    # (1 + z_cmb) = (1 + z_helio) (1 + v_sun . n / c), to first order in the solar motion.
    return (1 + z_helio) * (1 + CMB_SPEED * (u @ cmb_direction()) / C_KMS) - 1


def coverage_cell(u: np.ndarray) -> np.ndarray:
    """Equal-area sky cell: rows in sin(dec), columns in RA (same layout as the app)."""
    ra = np.degrees(np.arctan2(u[:, 1], u[:, 0])) % 360
    row = np.clip(((u[:, 2] + 1) / 2 * COVER_H).astype(int), 0, COVER_H - 1)
    col = np.clip((ra / 360 * COVER_W).astype(int), 0, COVER_W - 1)
    return row * COVER_W + col


CELL_SR = 4 * math.pi / (COVER_W * COVER_H)


# ---------------------------------------------------------------- inputs

def read_tsv(path: Path, columns: list[str]) -> dict[str, np.ndarray]:
    lines = [line for line in path.read_text("utf-8", "replace").splitlines() if line and not line.startswith("#")]
    header = lines[0].split("\t")
    index = [header.index(c) for c in columns]
    out: dict[str, list[float]] = {c: [] for c in columns}
    for line in lines[3:]:
        cells = line.split("\t")
        if len(cells) != len(header):
            continue
        for c, i in zip(columns, index):
            text = cells[i].strip()
            try:
                out[c].append(float(text) if text else math.nan)
            except ValueError:
                out[c].append(math.nan)
    return {c: np.array(v, dtype=np.float64) for c, v in out.items()}


def read_fits_table(path: Path, wanted: list[str]) -> dict[str, np.ndarray]:
    """The first binary-table extension of a gzipped FITS file (enough for the BOSS LSS files)."""
    with gzip.open(path, "rb") as f:
        def header() -> dict[str, str]:
            cards: dict[str, str] = {}
            while True:
                block = f.read(2880)
                if len(block) < 2880:
                    raise RuntimeError(f"{path.name}: truncated FITS header")
                for i in range(0, 2880, 80):
                    card = block[i:i + 80].decode("ascii", "replace")
                    key = card[:8].strip()
                    if key == "END":
                        return cards
                    if card[8:10] == "= ":
                        cards[key] = card[10:].split("/")[0].strip().strip("'").strip()
        primary = header()
        size = 0
        if int(primary.get("NAXIS", "0")) > 0:
            size = abs(int(primary["BITPIX"])) // 8 * math.prod(int(primary[f"NAXIS{i}"]) for i in range(1, int(primary["NAXIS"]) + 1))
        f.read(((size + 2879) // 2880) * 2880)
        ext = header()
        if ext.get("XTENSION") != "BINTABLE":
            raise RuntimeError(f"{path.name}: no binary table")
        row_bytes, rows, fields = int(ext["NAXIS1"]), int(ext["NAXIS2"]), int(ext["TFIELDS"])
        codes = {"L": "?", "B": "u1", "I": ">i2", "J": ">i4", "K": ">i8", "E": ">f4", "D": ">f8", "A": "S", "X": "u1"}
        names, formats, offsets, offset = [], [], [], 0
        for n in range(1, fields + 1):
            name, form = ext[f"TTYPE{n}"], ext[f"TFORM{n}"]
            repeat = int(form[:-1]) if len(form) > 1 else 1
            code = form[-1]
            if code == "X":
                repeat = (repeat + 7) // 8
            width = {"L": 1, "B": 1, "I": 2, "J": 4, "K": 8, "E": 4, "D": 8, "A": 1, "X": 1}[code] * repeat
            dtype = f"S{repeat}" if code == "A" else (codes[code] if repeat == 1 else (codes[code], (repeat,)))
            names.append(name)
            formats.append(dtype)
            offsets.append(offset)
            offset += width
        if offset != row_bytes:
            raise RuntimeError(f"{path.name}: unexpected row layout")
        data = np.frombuffer(f.read(row_bytes * rows), dtype=np.dtype({"names": names, "formats": formats, "offsets": offsets, "itemsize": row_bytes}))
    log(f"  {path.name}: {rows:,} rows")
    missing = [name for name in wanted if name not in names]
    if missing:
        raise RuntimeError(f"{path.name}: no column {', '.join(missing)}")
    return {name: np.array(data[name]) for name in wanted}


# ---------------------------------------------------------------- matching

def match_mask(targets: np.ndarray, target_d: np.ndarray, refs: np.ndarray, ref_d: np.ndarray, radius_arcsec: float, max_ratio: float) -> np.ndarray:
    """True where a target has a reference within the radius and a distance ratio below max_ratio."""
    cell = math.radians(radius_arcsec / 3600)
    keys = np.floor(refs / cell).astype(np.int64)
    base = 1 << 20

    def pack(k: np.ndarray) -> np.ndarray:
        return ((k[:, 0] + base) << 42) | ((k[:, 1] + base) << 21) | (k[:, 2] + base)

    ref_keys = pack(keys)
    order = np.argsort(ref_keys)
    sorted_keys = ref_keys[order]
    tkeys = np.floor(targets / cell).astype(np.int64)
    found = np.zeros(len(targets), dtype=bool)
    cos_limit = math.cos(cell)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for dz in (-1, 0, 1):
                probe = pack(tkeys + np.array([dx, dy, dz]))
                lo = np.searchsorted(sorted_keys, probe, "left")
                hi = np.searchsorted(sorted_keys, probe, "right")
                # Each reference cell holds a handful of galaxies: walk the runs.
                todo = np.nonzero(hi > lo)[0]
                step = 0
                while len(todo):
                    j = order[lo[todo] + step]
                    close = np.einsum("ij,ij->i", targets[todo], refs[j]) >= cos_limit
                    ratio = np.maximum(target_d[todo], ref_d[j]) / np.maximum(np.minimum(target_d[todo], ref_d[j]), 1e-3)
                    found[todo[close & (ratio < max_ratio)]] = True
                    step += 1
                    todo = todo[lo[todo] + step < hi[todo]]
    return found


# ---------------------------------------------------------------- survey statistics

def survey_sky(cells: np.ndarray) -> float:
    """Solid angle (sr) of the sky cells a survey covers (those holding a tenth of the median count)."""
    occupied = np.bincount(cells, minlength=COVER_W * COVER_H)
    return float((occupied >= max(3, np.median(occupied[occupied > 0]) * 0.1)).sum() * CELL_SR)


def depth_where_sparse(d: np.ndarray, sky_sr: float, density: float, start: float) -> float:
    """First distance beyond `start` where the survey's number density falls below `density`."""
    edges = np.arange(0, d.max() + 40, 20.0)
    count = np.bincount(np.digitize(d, edges) - 1, minlength=len(edges))[: len(edges) - 1].astype(float)
    volume = sky_sr / 3 * (edges[1:] ** 3 - edges[:-1] ** 3)
    n = np.convolve(count, np.ones(5) / 5, "same") / np.maximum(np.convolve(volume, np.ones(5) / 5, "same"), 1)
    centres = (edges[1:] + edges[:-1]) / 2
    beyond = np.nonzero((centres > start) & (n < density))[0]
    return float(centres[beyond[0]]) if len(beyond) else float(centres[-1])


def upper_gamma(s: float, x: np.ndarray | float) -> np.ndarray:
    """Upper incomplete gamma function for any real s, by integrating t^s e^-t over log t."""
    x = np.atleast_1d(np.asarray(x, dtype=np.float64))
    u = np.linspace(0, 1, 4001)
    out = np.empty_like(x)
    for i, start in enumerate(x):
        log_t = math.log(start) + u * (math.log(start + 60) - math.log(start))
        t = np.exp(log_t)
        out[i] = np.trapezoid(t ** s * np.exp(-t), log_t)
    return out


def schechter_magnitudes(j_v: float, count: int, volume: float, rng: np.random.Generator) -> tuple[np.ndarray, float, float]:
    """`count` absolute V magnitudes (brightest first) from the bright end of the Schechter function holding count/volume galaxies."""
    l_star = 10 ** (-0.4 * (SCHECHTER_M_STAR_V - M_SUN_V))
    phi_star = j_v / (l_star * math.gamma(SCHECHTER_ALPHA + 2))
    density = count / volume
    # x_min = L_min / L* with phi* Gamma(alpha + 1, x_min) = density.
    grid = np.logspace(-2, 1.5, 400)
    numbers = phi_star * upper_gamma(SCHECHTER_ALPHA + 1, grid)
    x_min = float(np.exp(np.interp(-math.log(density), -np.log(numbers), np.log(grid))))
    # Inverse-CDF sampling over x >= x_min.
    xs = np.exp(np.linspace(math.log(x_min), math.log(x_min + 40), 20000))
    mid = np.sqrt(xs[1:] * xs[:-1])
    cdf = np.concatenate([[0], np.cumsum(np.diff(xs) * mid ** SCHECHTER_ALPHA * np.exp(-mid))])
    cdf /= cdf[-1]
    x = np.interp(np.sort(rng.random(count))[::-1], cdf, xs)
    return SCHECHTER_M_STAR_V - 2.5 * np.log10(x), phi_star, x_min


# ---------------------------------------------------------------- outputs

def galaxy_records(pos_mpc: np.ndarray, mag: np.ndarray, bv: np.ndarray, survey: np.ndarray, cell_mpc: float,
                   rng: np.random.Generator) -> tuple[bytes, bytes, int, float]:
    light = np.clip(np.round((mag - MAG_ZERO) / MAG_STEP), 0, 255).astype(np.int64)
    lattice = np.floor(pos_mpc / cell_mpc).astype(np.int64)
    # Cube by cube (any fixed order), brightest first within a cube, ties shuffled.
    tie = rng.permutation(len(pos_mpc))
    order = np.lexsort((tie, light, lattice[:, 2], lattice[:, 1], lattice[:, 0]))
    lattice, light = lattice[order], light[order]
    cells, first, counts = np.unique(lattice, axis=0, return_index=True, return_counts=True)
    cells, counts = cells[np.argsort(first)], counts[np.argsort(first)]
    pos_pc = pos_mpc[order] * 1e6
    scale = float(np.abs(pos_pc).max() / 32760)
    colour = np.clip(np.round((bv[order] - 0.2) * 31), 0, 31).astype(np.int64)
    kind = colour | (survey[order].astype(np.int64) << 5)
    records = np.empty((len(order), 4), "<i2")
    records[:, :3] = np.round(pos_pc / scale)
    records[:, 3] = (light | (kind << 8)).astype("<u2").view("<i2")
    table = np.column_stack([cells, counts]).astype("<i4")
    return table.tobytes(), records.tobytes(), len(cells), scale


def write_galaxies(name: str, pos_mpc: np.ndarray, mag: np.ndarray, bv: np.ndarray, survey: np.ndarray, cell_mpc: float,
                   rng: np.random.Generator) -> None:
    table, body, cells, scale = galaxy_records(pos_mpc, mag, bv, survey, cell_mpc, rng)
    bits = int(np.bitwise_or.reduce(1 << np.unique(survey).astype(int)))
    head = struct.pack("<4sIIfIfI4x", b"UCWG", 2, len(pos_mpc), scale, bits, cell_mpc, cells)
    (OUT / name).write_bytes(head + table + body)
    log(f"  wrote {name}: {len(pos_mpc):,} galaxies in {cells:,} cells of {cell_mpc:.0f} Mpc, "
        f"{len(head) + len(table) + len(body):,} bytes, scale {scale:.0f} pc")


# ---------------------------------------------------------------- LCDM model

def eisenstein_hu_no_wiggle(k_mpc: np.ndarray) -> np.ndarray:
    """Eisenstein & Hu 1998 (ApJ 496, 605) zero-baryon-oscillation transfer function, k in 1/Mpc."""
    h = PLANCK_H
    om, ob = OMEGA_M * h * h, OMEGA_B * h * h
    fb = OMEGA_B / OMEGA_M
    theta = 2.7255 / 2.7
    s = 44.5 * np.log(9.83 / om) / np.sqrt(1 + 10 * ob ** 0.75)
    alpha = 1 - 0.328 * np.log(431 * om) * fb + 0.38 * np.log(22.3 * om) * fb * fb
    gamma = OMEGA_M * h * (alpha + (1 - alpha) / (1 + (0.43 * k_mpc * s) ** 4))
    q = (k_mpc / h) * theta * theta / gamma
    l0 = np.log(2 * math.e + 1.8 * q)
    c0 = 14.2 + 731 / (1 + 62.5 * q)
    return l0 / (l0 + c0 * q * q)


def linear_power(k_mpc: np.ndarray) -> np.ndarray:
    """P(k) in Mpc^3 at z = 0, normalised to sigma8 in spheres of 8/h Mpc."""
    def shape(k: np.ndarray) -> np.ndarray:
        return k ** N_S * eisenstein_hu_no_wiggle(k) ** 2
    k = np.logspace(-5, 2, 20000)
    x = k * 8 / PLANCK_H
    window = 3 * (np.sin(x) - x * np.cos(x)) / x ** 3
    sigma2 = np.trapezoid(k * k * shape(k) * window ** 2, k) / (2 * math.pi ** 2)
    return shape(k_mpc) * SIGMA8 ** 2 / sigma2


def lcdm_box(rng: np.random.Generator) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """One periodic box: Gaussian initial density with the LCDM spectrum, truncated Zel'dovich displacements."""
    n, length = GRID, BOX_MPC
    cell = length / n
    log(f"  LCDM box: {n}^3 grid, {length:.0f} Mpc, sigma8 {SIGMA8}, smoothing {SMOOTH_MPC} Mpc")
    delta_k = np.fft.rfftn(rng.standard_normal((n, n, n), dtype=np.float32))
    kx = (2 * math.pi * np.fft.fftfreq(n, d=cell)).astype(np.float32)
    kz = (2 * math.pi * np.fft.rfftfreq(n, d=cell)).astype(np.float32)
    k2 = kx[:, None, None] ** 2 + kx[None, :, None] ** 2 + kz[None, None, :] ** 2
    # White noise of unit variance per cell has power cell^3; scale it to P(k), then truncate.
    amplitude = np.sqrt(linear_power(np.sqrt(np.maximum(k2, 1e-12))) / cell ** 3).astype(np.float32)
    amplitude *= np.exp(-0.5 * k2 * SMOOTH_MPC ** 2)
    amplitude[0, 0, 0] = 0
    delta_k *= amplitude
    del amplitude
    # Check the normalisation: rms density in top-hat spheres of 8/h Mpc (before truncation).
    x = np.sqrt(k2) * (8 / PLANCK_H)
    x[0, 0, 0] = 1
    tophat = 3 * (np.sin(x) - x * np.cos(x)) / x ** 3
    tophat /= np.exp(-0.5 * k2 * SMOOTH_MPC ** 2)
    log(f"  sigma8 of the realisation: {float(np.fft.irfftn(delta_k * tophat, s=(n, n, n), axes=(0, 1, 2)).std()):.3f}")
    del x, tophat
    k2[0, 0, 0] = 1
    displacement = np.empty((3, n, n, n), dtype=np.float32)
    for axis, kv in enumerate((kx[:, None, None], kx[None, :, None], kz[None, None, :])):
        displacement[axis] = np.fft.irfftn(1j * kv / k2 * delta_k, s=(n, n, n), axes=(0, 1, 2))
    del delta_k
    rms = float(np.sqrt((displacement.astype(np.float64) ** 2).sum(axis=0).mean()))
    log(f"  rms displacement {rms:.1f} Mpc (3-D)")
    # Density of the displaced particles: nearest-cell counts smoothed over DENSITY_SMOOTH_MPC.
    grid = np.arange(n, dtype=np.float32)
    flat = np.zeros((n, n, n), dtype=np.int64)
    for axis in range(3):
        shape = [1, 1, 1]
        shape[axis] = n
        index = np.floor(grid.reshape(shape) + 0.5 + displacement[axis] / cell).astype(np.int64) % n
        flat = flat * n + index
    counts = np.bincount(flat.ravel(), minlength=n ** 3).reshape(n, n, n).astype(np.float32)
    kernel = np.exp(-0.5 * k2 * DENSITY_SMOOTH_MPC ** 2)
    kernel[0, 0, 0] = 1  # keep the mean (k2 holds 1 there to avoid dividing by zero)
    smooth = np.fft.irfftn(np.fft.rfftn(counts) * kernel, s=(n, n, n), axes=(0, 1, 2)).astype(np.float32)
    del kernel, counts
    density = np.maximum(smooth.ravel()[flat.ravel()], 0.02)
    del smooth, flat
    log(f"  smoothed density at the particles: median {np.median(density):.2f}, 99th percentile {np.percentile(density, 99):.1f}")
    # Weighted sampling without replacement (exponential keys): probability (1 + delta)^bias.
    keys = rng.exponential(size=n ** 3) / density.astype(np.float64) ** BIAS_EXPONENT
    chosen = np.argpartition(keys, MODEL_POINTS)[:MODEL_POINTS]
    del keys
    chosen = chosen[rng.permutation(MODEL_POINTS)]
    q = np.stack(np.unravel_index(chosen, (n, n, n)), axis=1).astype(np.uint8)
    disp = np.stack([displacement[axis].ravel()[chosen] for axis in range(3)], axis=1)
    log(f"  chose {MODEL_POINTS:,} particles with probability (1 + delta)^{BIAS_EXPONENT}")
    sigma = galaxy_sigma8(q, disp, rng)
    log(f"  their clustering at z = 0: sigma8,g = {sigma:.2f} (SDSS galaxies of this number density: ~{TARGET_SIGMA8_G})")
    if abs(sigma - TARGET_SIGMA8_G) > 0.15:
        raise RuntimeError("model clustering is off its calibration")
    return q, disp, density[chosen]


def galaxy_sigma8(q: np.ndarray, disp: np.ndarray, rng: np.random.Generator) -> float:
    """rms of counts in top-hat spheres of 8/h Mpc (shot noise removed) for the particles at z = 0."""
    n, cell = GRID, BOX_MPC / GRID
    pos = ((q + rng.random(q.shape) - 0.5) * cell + disp) % BOX_MPC
    index = np.floor(pos / cell).astype(np.int64) % n
    counts = np.bincount((index[:, 0] * n + index[:, 1]) * n + index[:, 2], minlength=n ** 3).reshape(n, n, n)
    mean = len(q) / n ** 3
    k = 2 * math.pi * np.fft.fftfreq(n, d=cell)
    kz = 2 * math.pi * np.fft.rfftfreq(n, d=cell)
    radius = 8 / PLANCK_H
    x = np.maximum(np.sqrt(k[:, None, None] ** 2 + k[None, :, None] ** 2 + kz[None, None, :] ** 2) * radius, 1e-6)
    window = 3 * (np.sin(x) - x * np.cos(x)) / x ** 3
    window[0, 0, 0] = 0
    smoothed = np.fft.irfftn(np.fft.rfftn(counts / mean - 1) * window, s=(n, n, n), axes=(0, 1, 2))
    shot = cell ** 3 / (mean * 4 / 3 * math.pi * radius ** 3)
    return math.sqrt(max(float(smoothed.var()) - shot, 0))


def coverage_map(surveys: list[tuple[np.ndarray, bool, float, float]]) -> np.ndarray:
    """Per sky cell (RGBA8, 16 Mpc units): near depth (the deepest survey covering it), BOSS inner and outer edges."""
    near = np.full(COVER_W * COVER_H, FILL_START_MPC)
    boss = np.zeros((COVER_W * COVER_H, 2))
    for cells, kind_boss, inner, outer in surveys:
        occupied = np.bincount(cells, minlength=COVER_W * COVER_H)
        covered = occupied >= max(3, np.median(occupied[occupied > 0]) * 0.1)
        if kind_boss:
            boss[covered] = (inner, outer)
        else:
            near[covered] = np.maximum(near[covered], outer)
    log(f"  coverage: {(near > FILL_START_MPC).mean() * 100:.0f}% of the sky measured beyond {FILL_START_MPC:.0f} Mpc, "
        f"{(boss[:, 1] > 0).mean() * 100:.0f}% by BOSS")
    rgba = np.full((COVER_W * COVER_H, 4), 255, dtype=np.uint8)
    rgba[:, 0] = np.clip(np.round(near / COVER_UNIT_MPC), 0, 255)
    rgba[:, 1] = np.clip(np.round(boss[:, 0] / COVER_UNIT_MPC), 0, 255)
    rgba[:, 2] = np.clip(np.round(boss[:, 1] / COVER_UNIT_MPC), 0, 255)
    return rgba


# ---------------------------------------------------------------- main

def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("downloads", type=Path)
    parser.add_argument("--seed", type=int, default=20261229)
    args = parser.parse_args()
    rng = np.random.default_rng(args.seed)
    dl: Path = args.downloads

    log("2MRS (already drawn individually)")
    mrs = read_tsv(TWOMRS, ["RAJ2000", "DEJ2000", "cz"])
    mrs_u = unit_radec(mrs["RAJ2000"], mrs["DEJ2000"])
    mrs_d = comoving_mpc(np.maximum(cmb_redshift(np.nan_to_num(mrs["cz"]) / C_KMS, mrs_u), 1e-4))

    log("SDSS main galaxy sample (Tempel et al. 2017)")
    t = read_tsv(dl / "tempel17.tsv", ["RAJ2000", "DEJ2000", "zcmb", "Distcor", "gMAG", "rMAG", "w"])
    ok = np.isfinite(t["Distcor"]) & np.isfinite(t["rMAG"]) & np.isfinite(t["gMAG"]) & (t["Distcor"] > 0)
    for key in t:
        t[key] = t[key][ok]
    s_u = unit_radec(t["RAJ2000"], t["DEJ2000"])
    s_d = t["Distcor"] * TEMPEL_H0 / H0
    gr = t["gMAG"] - t["rMAG"]
    # Jester et al. 2005: V and B - V from g and r; Tempel's magnitudes assume H0 = 67.8 (distances rescaled above).
    s_mv = t["rMAG"] + 0.44 * gr - 0.02 + 5 * math.log10(H0 / TEMPEL_H0)
    s_bv = 0.98 * gr + 0.22
    s_cells = coverage_cell(s_u)
    s_sky = survey_sky(s_cells)
    # Luminosity density: Tempel et al.'s weights restore the light of galaxies below the flux limit.
    weight = np.where(np.isfinite(t["w"]) & (t["w"] > 0), t["w"], 1.0)
    shell = (s_d > 100) & (s_d < 500)
    j_v = float((10 ** (-0.4 * (s_mv - M_SUN_V)) * weight)[shell].sum() / (s_sky / 3 * (500 ** 3 - 100 ** 3)))
    log(f"  {len(s_d):,} galaxies over {s_sky * (180 / math.pi) ** 2:,.0f} deg^2; V-band luminosity density {j_v:.3g} Lsun/Mpc^3")
    dup = match_mask(s_u, s_d, mrs_u, mrs_d, 10, 1.3)
    log(f"  {dup.sum():,} also in 2MRS: dropped")

    log("6dF Galaxy Survey DR3")
    six = read_tsv(dl / "6dfgs.tsv", ["bJmag", "rFmag", "cz", "q_cz", "AV", "_RAJ2000", "_DEJ2000"])
    ok = np.isfinite(six["cz"]) & (six["q_cz"] >= 3) & (six["cz"] > 600) & np.isfinite(six["rFmag"]) & np.isfinite(six["_RAJ2000"])
    # The K-selected galaxies have a median z of 0.05; the few entries beyond z = 0.2 are mostly
    # quasars and AGN, and the uncorrected V below would not hold for them.
    far = ok & (six["cz"] > 0.2 * C_KMS)
    ok &= ~far
    for key in six:
        six[key] = six[key][ok]
    f_u = unit_radec(six["_RAJ2000"], six["_DEJ2000"])
    f_z = cmb_redshift(six["cz"] / C_KMS, f_u)
    f_d = comoving_mpc(f_z)
    bj = np.where(np.isfinite(six["bJmag"]), six["bJmag"], six["rFmag"] + 1.1)
    av = np.nan_to_num(six["AV"])
    # V from the photographic bJ and rF (V ~ rF + 0.38 (bJ - rF)), less Galactic extinction; no K-correction (small at the median z of 0.05).
    f_mv = six["rFmag"] + 0.38 * (bj - six["rFmag"]) - av - 5 * np.log10(np.maximum(f_d * (1 + f_z), 1e-3) * 1e5)
    f_bv = 0.62 * (bj - six["rFmag"]) + 0.05
    f_cells = coverage_cell(f_u)
    f_sky = survey_sky(f_cells)
    dup6 = match_mask(f_u, f_d, mrs_u, mrs_d, 10, 1.3) | match_mask(f_u, f_d, s_u, s_d, 10, 1.3)
    log(f"  {len(f_d):,} galaxies (quality 3-4, z < 0.2; {far.sum():,} beyond dropped) over {f_sky * (180 / math.pi) ** 2:,.0f} deg^2;"
        f" {dup6.sum():,} in 2MRS or SDSS: dropped")

    log("BOSS DR12 LOWZ + CMASS")
    parts = [read_fits_table(dl / f"boss-{s}.fits.gz", ["RA", "DEC", "Z", "MODELFLUX", "EXTINCTION"]) for s in ("North", "South")]
    b = {key: np.concatenate([p[key] for p in parts]) for key in parts[0]}
    ok = np.isfinite(b["Z"]) & (b["Z"] > 0.15) & (b["Z"] < 0.7)
    for key in b:
        b[key] = b[key][ok]
    b_u = unit_radec(b["RA"].astype(np.float64), b["DEC"].astype(np.float64))
    b_z = cmb_redshift(b["Z"].astype(np.float64), b_u)
    b_d = comoving_mpc(b_z)
    # i-band model magnitude (nanomaggies), less Galactic extinction; for these luminous red galaxies
    # rest-frame V - i ~ 0.9 and the i-band K-correction ~ z (Blanton & Roweis 2007), both approximate.
    flux_i = np.maximum(b["MODELFLUX"][:, 3].astype(np.float64), 1e-3)
    m_i = 22.5 - 2.5 * np.log10(flux_i) - b["EXTINCTION"][:, 3].astype(np.float64)
    b_mv = m_i - 5 * np.log10(b_d * (1 + b_z) * 1e5) - b_z + 0.9
    b_bv = np.full(len(b_d), 0.95)
    b_cells = coverage_cell(b_u)
    b_sky = survey_sky(b_cells)
    dupb = match_mask(b_u, b_d, s_u, s_d, 5, 1.2)
    log(f"  {len(b_d):,} galaxies over {b_sky * (180 / math.pi) ** 2:,.0f} deg^2; {dupb.sum():,} in the SDSS main sample: dropped")
    log(f"  absolute V: median {np.median(b_mv):.2f}, 5-95% {np.percentile(b_mv, 5):.2f} to {np.percentile(b_mv, 95):.2f}")

    OUT.mkdir(parents=True, exist_ok=True)
    keep_s, keep_f, keep_b = ~dup, ~dup6, ~dupb
    near_pos = np.concatenate([engine_axes(s_u[keep_s]) * s_d[keep_s, None], engine_axes(f_u[keep_f]) * f_d[keep_f, None]])
    near_mag = np.concatenate([s_mv[keep_s], f_mv[keep_f]])
    near_bv = np.concatenate([s_bv[keep_s], f_bv[keep_f]])
    near_survey = np.concatenate([np.zeros(keep_s.sum()), np.ones(keep_f.sum())])
    write_galaxies("web-nearby.bin", near_pos, near_mag, near_bv, near_survey, NEARBY_CELL_MPC, rng)
    write_galaxies("web-boss.bin", engine_axes(b_u[keep_b]) * b_d[keep_b, None], b_mv[keep_b], b_bv[keep_b], np.full(keep_b.sum(), 2),
                   BOSS_CELL_MPC, rng)

    log("LCDM model")
    q, disp, dens = lcdm_box(rng)
    point_density = MODEL_POINTS / BOX_MPC ** 3
    s_depth = depth_where_sparse(s_d, s_sky, point_density, 100)
    f_depth = depth_where_sparse(f_d, f_sky, point_density, 100)
    edges = np.percentile(b_d, [1, 99])
    log(f"  measured depth where a survey is sparser than the model: SDSS {s_depth:.0f} Mpc, 6dFGS {f_depth:.0f} Mpc; BOSS {edges[0]:.0f}-{edges[1]:.0f} Mpc")
    cover = coverage_map([(s_cells, False, 0, s_depth), (f_cells, False, 0, f_depth), (b_cells, True, float(edges[0]), float(edges[1]))])
    mags, phi_star, x_min = schechter_magnitudes(j_v, MODEL_POINTS, BOX_MPC ** 3, rng)
    log(f"  Schechter V: M* {SCHECHTER_M_STAR_V:.2f}, alpha {SCHECHTER_ALPHA}, phi* {phi_star:.3g}/Mpc^3; "
        f"model galaxies brighter than {x_min:.2f} L* (M_V < {mags.max():.2f}), brightest {mags.min():.2f}")
    fill_end = float(comoving_mpc(np.array([FILL_END_Z]))[0])
    head = struct.pack("<4sIIIfffffffIIIIf", b"UCWM", 2, MODEL_POINTS, GRID, BOX_MPC, SMOOTH_MPC, SIGMA8, BIAS_EXPONENT,
                       float(mags.max()), FILL_START_MPC, fill_end, COVER_W, COVER_H, TEXTURE_WIDTH, SUB_GRID, BOX_MPC / SUB_GRID)
    assert len(head) == 64
    first = np.empty((MODEL_POINTS, 4), dtype=np.uint8)
    first[:, :3] = q
    first[:, 3] = np.clip(np.round(np.log10(dens) * 64 + 128), 0, 255)
    second = np.empty((MODEL_POINTS, 4), dtype=np.uint8)
    second[:, :3] = np.clip(np.round(disp * 2) + 128, 1, 255)
    second[:, 3] = np.clip(np.round((mags - MAG_ZERO) / MAG_STEP), 0, 255)
    # Sub-cells by the z = 0 position as the app computes it (Lagrangian cell less half the box, plus the stored displacement).
    stored = (second[:, :3].astype(np.float64) - 128) / 2
    at_z0 = q.astype(np.float64) * (BOX_MPC / GRID) - BOX_MPC / 2 + stored
    sub = np.clip(np.floor((at_z0 + BOX_MPC / 2) / (BOX_MPC / SUB_GRID)).astype(np.int64), 0, SUB_GRID - 1)
    sub_index = (sub[:, 0] * SUB_GRID + sub[:, 1]) * SUB_GRID + sub[:, 2]
    order = np.lexsort((np.arange(MODEL_POINTS), sub_index))
    counts = np.bincount(sub_index, minlength=SUB_GRID ** 3).astype("<i4")
    ordered = np.zeros((MODEL_POINTS, 4), dtype=np.uint8)
    ordered[:, 0], ordered[:, 1], ordered[:, 2] = order & 255, (order >> 8) & 255, (order >> 16) & 255
    log(f"  {SUB_GRID ** 3} sub-cells of {BOX_MPC / SUB_GRID:.0f} Mpc: {counts.min():,} to {counts.max():,} particles")
    body = cover.tobytes() + first.tobytes() + second.tobytes() + counts.tobytes() + ordered.tobytes()
    (OUT / "web-model.bin").write_bytes(head + body)
    log(f"  wrote web-model.bin: {MODEL_POINTS:,} galaxies to {fill_end:.0f} Mpc (z = {FILL_END_Z}), {len(head) + len(body):,} bytes")


if __name__ == "__main__":
    sys.exit(main())
