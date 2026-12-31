"""Prepare the Gaia DR3 stars brighter than V = 11 that the star map's catalogue does not hold.

Source: ESA Gaia Data Release 3 (gaiadr3.gaia_source; Gaia Collaboration, Vallenari et al. 2023,
A&A 674, A1), with the geometric distances of Bailer-Jones et al. 2021 (AJ 161, 147;
external.gaiaedr3_distance) and the Hipparcos-2 cross-match (gaiadr3.hipparcos2_best_neighbour),
queried from the ESA Gaia archive (https://gea.esac.esa.int/archive/) in source_id ranges of
fewer than 50,000 rows (the archive's limit per query):

  SELECT g.source_id, g.ra, g.dec, g.phot_g_mean_mag AS gmag, g.bp_rp, g.teff_gspphot AS teff,
         g.mh_gspphot AS mh, g.ebpminrp_gspphot AS ebr, g.ruwe, d.r_med_geo AS r,
         d.r_lo_geo AS rlo, d.r_hi_geo AS rhi, h.original_ext_source_id AS hip
  FROM gaiadr3.gaia_source AS g
  JOIN external.gaiaedr3_distance AS d ON d.source_id = g.source_id
  LEFT OUTER JOIN gaiadr3.hipparcos2_best_neighbour AS h ON h.source_id = g.source_id
  WHERE g.phot_g_mean_mag < 11 AND g.source_id >= <lo> AND g.source_id < <hi>

usage: python -I scripts/prepare-gaia.py <directory of part-*.csv> [repository root]

Left out: stars with a Hipparcos match (the HYG catalogue holds them), stars within 80 pc that
match a HYG star by position and brightness (Gliese/Yale stars without a Hipparcos number),
stars brighter than V = 9.5 within 30" of a HYG star of similar V (Hipparcos stars the
best-neighbour table leaves out), and exoplanet hosts the star map places from the NASA
Exoplanet Archive. V comes from G and BP-RP
(Riello et al. 2021, A&A 649, A3, table C.2); stars are kept to V < 11, split into three files by
V (< 9, 9-10, 10-11) so the brightest load first.

Files (little-endian), stars/gaia-dr3-v<limit>.bin:
  header 32 bytes: "UCGA", version u32 = 1, count u32, record bytes u32 = 11, V min f32, V max f32,
  8 bytes reserved; then per star (by source_id):
  ra u16 (deg * 65536 / 360), dec i16 (deg * 32767 / 90), distance u16 (log10 pc * 65535 / 5),
  G u8 ((G + 1.5) * 20), BP-RP u8 ((BP-RP + 1) * 40, 255 = none),
  Teff u8 (1 + 254 * log(T / 2000) / log(30), 0 = none), [M/H] i8 (dex * 40, -128 = none),
  flags u8 (1: RUWE > 1.4, 2: Teff estimated from colour, not GSP-Phot).
Details, stars/gaia-dr3-v<limit>-ids.bin (read a record at a time): the same header, record 16,
then per star: source_id u64, distance lower and upper bounds u16 (as above), G u16 ((G + 1.5) *
1000), BP-RP u16 ((BP-RP + 1) * 1000, 65535 = none).
Positions are ICRS at epoch J2016.0.
"""
import csv
import glob
import hashlib
import json
import math
import os
import struct
import sys

import numpy as np

TIERS = [(-5.0, 9.0), (9.0, 10.0), (10.0, 11.0)]
OBLIQUITY = math.radians(23.4392911)
# The star map's Milky Way dust (galaxyDensity.ts): 1 mag/kpc in the plane, 100 pc scale height;
# the Sun 20.8 pc above the plane. E(BP-RP) / A_V = 0.413 (Wang & Chen 2019, ApJ 877, 116).
DUST_PER_PC, DUST_HEIGHT_PC, SUN_HEIGHT_PC, E_BPRP_PER_AV = 1e-3, 100.0, 20.8, 0.413
# ICRS -> Galactic rotation (Hipparcos introduction, vol. 1, sect. 1.5.3).
ICRS_TO_GAL = np.array([
    [-0.0548755604162154, -0.8734370902348850, -0.4838350155487132],
    [0.4941094278755837, -0.4448296299600112, 0.7469822444972189],
    [-0.8676661490190047, -0.1980763734312015, 0.4559837761750669],
])


def g_minus_v(colour: np.ndarray) -> np.ndarray:
    """Riello et al. 2021 table C.2 (valid for -0.5 < BP-RP < 2.75, sigma 0.03 mag); continued past
    2.75 along its slope there (an extrapolation for the reddest dwarfs), clamped at -0.5."""
    c = np.clip(colour, -0.5, 2.75)
    poly = -0.02704 + 0.01424 * c - 0.2156 * c ** 2 + 0.01426 * c ** 3
    slope = 0.01424 - 2 * 0.2156 * 2.75 + 3 * 0.01426 * 2.75 ** 2
    return np.where(colour > 2.75, poly + slope * (colour - 2.75), poly)


def slab_extinction(z_a: float, z_b: np.ndarray, length: np.ndarray) -> np.ndarray:
    """galaxyDensity.ts slabExtinction, vectorised (V magnitudes)."""
    ea, eb = math.exp(-abs(z_a) / DUST_HEIGHT_PC), np.exp(-np.abs(z_b) / DUST_HEIGHT_PC)
    dz = np.abs(z_b - z_a)
    column = np.where(z_a * z_b >= 0, np.abs(ea - eb), 2 - ea - eb)
    slanted = DUST_PER_PC * length * DUST_HEIGHT_PC * column / np.maximum(dz, 1e-9)
    flat = DUST_PER_PC * length * 0.5 * (ea + eb)
    return np.where(dz < 1e-3 * DUST_HEIGHT_PC, flat, slanted)


def number(value: str) -> float:
    return float(value) if value not in ("", "null", "NaN") else math.nan


def read_parts(directory: str) -> dict[str, np.ndarray]:
    files = sorted(glob.glob(os.path.join(directory, "part-*.csv")))
    if not files:
        raise SystemExit(f"no part-*.csv in {directory}")
    columns: dict[str, list] = {k: [] for k in ("source_id", "ra", "dec", "gmag", "bp_rp", "teff", "mh", "ebr", "ruwe", "r", "rlo", "rhi", "hip")}
    digest = hashlib.sha256()
    for path in files:
        with open(path, "rb") as handle:
            digest.update(handle.read())
        with open(path, newline="", encoding="utf-8") as handle:
            for row in csv.DictReader(handle):
                columns["source_id"].append(int(row["source_id"]))
                columns["hip"].append(int(row["hip"]) if row["hip"] else 0)
                for key in ("ra", "dec", "gmag", "bp_rp", "teff", "mh", "ebr", "ruwe", "r", "rlo", "rhi"):
                    columns[key].append(number(row[key]))
    out = {k: np.array(v, dtype=np.uint64 if k == "source_id" else np.int64 if k == "hip" else np.float64) for k, v in columns.items()}
    print(f"{len(files)} parts, {len(out['ra']):,} rows, sha256 {digest.hexdigest()}")
    return out


def unit_vectors(ra_deg: np.ndarray, dec_deg: np.ndarray) -> np.ndarray:
    ra, dec = np.radians(ra_deg), np.radians(dec_deg)
    return np.stack([np.cos(dec) * np.cos(ra), np.cos(dec) * np.sin(ra), np.sin(dec)], axis=1)


def engine_axes(eq: np.ndarray) -> np.ndarray:
    """Equatorial unit/positions -> engine axes (x, z_ecl, -y_ecl), as prepare-stars.py."""
    y_ecl = eq[:, 1] * math.cos(OBLIQUITY) + eq[:, 2] * math.sin(OBLIQUITY)
    z_ecl = -eq[:, 1] * math.sin(OBLIQUITY) + eq[:, 2] * math.cos(OBLIQUITY)
    return np.stack([eq[:, 0], z_ecl, -y_ecl], axis=1)


def hyg_positions(root: str) -> tuple[np.ndarray, np.ndarray]:
    data = open(os.path.join(root, "public", "stars", "hyg-v41.bin"), "rb").read()
    count, record = struct.unpack_from("<I", data, 8)[0], struct.unpack_from("<I", data, 12)[0]
    rows = np.frombuffer(data, dtype=np.uint8, offset=16, count=count * record).reshape(count, record)
    xyz = rows[:, 0:12].copy().view("<f4").reshape(count, 3).astype(np.float64)
    abs_mag = rows[:, 12:14].copy().view("<i2").reshape(count).astype(np.float64) / 100
    return xyz, abs_mag


def match_directions(targets: np.ndarray, target_dist: np.ndarray, reference: np.ndarray, ref_dist: np.ndarray,
                     radius_arcsec: np.ndarray, max_ratio: float, target_mag: np.ndarray | None = None,
                     ref_mag: np.ndarray | None = None, max_mag_difference: float = 99.0) -> np.ndarray:
    """For each target unit vector, whether a reference star lies within its radius, distance ratio and
    (when magnitudes are given) magnitude difference."""
    matched = np.zeros(len(targets), dtype=bool)
    if not len(targets) or not len(reference):
        return matched
    cell = math.radians(0.5)
    def key(v: np.ndarray) -> np.ndarray:
        lon = np.floor((np.arctan2(v[:, 1], v[:, 0]) + math.pi) / cell).astype(np.int64)
        lat = np.floor((np.arcsin(np.clip(v[:, 2], -1, 1)) + math.pi / 2) / cell).astype(np.int64)
        return lat * 100000 + lon
    # Bucket the targets by direction and look around each reference star (the smaller set is walked).
    buckets: dict[int, list[int]] = {}
    for t, k in enumerate(key(targets)):
        buckets.setdefault(int(k), []).append(t)
    cos_limit = np.cos(np.radians(radius_arcsec / 3600))
    for i, k in enumerate(key(reference)):
        lat, lon = divmod(int(k), 100000)
        for dl in (-1, 0, 1):
            for dn in (-1, 0, 1):
                for t in buckets.get((lat + dl) * 100000 + lon + dn, ()):
                    if not matched[t] and float(targets[t] @ reference[i]) >= cos_limit[t] \
                            and max(target_dist[t], ref_dist[i]) / max(min(target_dist[t], ref_dist[i]), 1e-6) < max_ratio \
                            and (target_mag is None or ref_mag is None or abs(target_mag[t] - ref_mag[i]) < max_mag_difference):
                        matched[t] = True
    return matched


def main() -> None:
    directory = sys.argv[1]
    root = sys.argv[2] if len(sys.argv) > 2 else os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    d = read_parts(directory)
    n_all = len(d["ra"])
    colour = d["bp_rp"]
    has_colour = np.isfinite(colour)
    # A star without BP-RP is given V = G (its colour is unknown; G - V is within +-0.3 mag for most stars).
    v = d["gmag"] - np.where(has_colour, g_minus_v(np.nan_to_num(colour)), 0.0)
    keep = (d["hip"] == 0) & np.isfinite(d["r"]) & (d["r"] > 0) & (v < TIERS[-1][1])
    print(f"Hipparcos matches dropped: {(d['hip'] != 0).sum():,}; V >= 11 dropped: {((d['hip'] == 0) & (v >= TIERS[-1][1])).sum():,}")

    eq = unit_vectors(d["ra"], d["dec"])
    engine = engine_axes(eq)
    # HYG stars without a Hipparcos number (Gliese, Yale) near the Sun: match by direction and brightness.
    hyg_xyz, hyg_abs = hyg_positions(root)
    hyg_dist = np.linalg.norm(hyg_xyz, axis=1)
    near_ref = (hyg_dist > 0) & (hyg_dist < 120)
    near = np.where(keep & (d["r"] < 80))[0]
    hyg_unit = hyg_xyz[near_ref] / hyg_dist[near_ref, None]
    # Proper motions over the 16 years between HYG's J2000 and Gaia's J2016 epochs reach tens of arcseconds near the Sun.
    # Same star: within the radius, distances within 60% and V within 1 mag (a resolved companion
    # of a catalogued star is usually much fainter, and is kept).
    radius = np.where(d["r"][near] < 25, 240.0, 60.0)
    hyg_v = hyg_abs[near_ref] + 5 * np.log10(hyg_dist[near_ref] / 10)
    hyg_matched = match_directions(engine[near], d["r"][near], hyg_unit, hyg_dist[near_ref], radius, 1.6, v[near], hyg_v, 1.0)
    keep[near[hyg_matched]] = False
    print(f"HYG positional matches within 80 pc dropped: {hyg_matched.sum():,} (of {len(near):,}; HYG reference {near_ref.sum():,})")
    # Bright stars the Hipparcos cross-match missed (it leaves out some saturated and double stars;
    # Hipparcos is complete to V ~ 7.3): within 30" of a HYG star with V within 0.75 mag, at any
    # distance (Gaia distances of very bright stars are poor).
    all_ref = hyg_dist > 0
    all_unit = hyg_xyz[all_ref] / hyg_dist[all_ref, None]
    all_v = hyg_abs[all_ref] + 5 * np.log10(hyg_dist[all_ref] / 10)
    bright = np.where(keep & (v < 9.5))[0]
    bright_matched = match_directions(engine[bright], d["r"][bright], all_unit, hyg_dist[all_ref], np.full(len(bright), 30.0), 1e9, v[bright], all_v, 0.75)
    keep[bright[bright_matched]] = False
    print(f"bright stars matching a HYG star dropped: {bright_matched.sum():,} (of {len(bright):,} kept with V < 9.5)")

    # Exoplanet hosts placed from the archive (not in HYG): match by direction (10") and distance (30%).
    systems = json.load(open(os.path.join(root, "public", "stars", "exoplanets.json"), encoding="utf-8"))["systems"]
    hosts = np.array([s["pos"] for s in systems if "pos" in s], dtype=np.float64)
    host_dist = np.linalg.norm(hosts, axis=1)
    candidates = np.where(keep)[0]
    host_matched = match_directions(engine[candidates], d["r"][candidates], hosts / host_dist[:, None], host_dist, np.full(len(candidates), 10.0), 1.3)
    keep[candidates[host_matched]] = False
    print(f"exoplanet hosts dropped: {host_matched.sum():,} (of {len(hosts):,} archive-placed hosts)")

    # Temperatures: GSP-Phot where it exists; otherwise the median GSP-Phot temperature of stars of
    # the same intrinsic colour, the colour dereddened with GSP-Phot's E(BP-RP) or else the map's dust.
    teff, ebr = d["teff"], d["ebr"]
    gal = eq @ ICRS_TO_GAL.T
    z_star = SUN_HEIGHT_PC + d["r"] * gal[:, 2]
    e_slab = E_BPRP_PER_AV * slab_extinction(SUN_HEIGHT_PC, z_star, d["r"])
    intrinsic = colour - np.where(np.isfinite(ebr), ebr, e_slab)
    calibrate = np.isfinite(teff) & np.isfinite(intrinsic) & np.isfinite(ebr)
    edges = np.arange(-0.6, 4.01, 0.05)
    centres, medians = [], []
    which = np.digitize(intrinsic[calibrate], edges)
    for b in range(1, len(edges)):
        sample = teff[calibrate][which == b]
        if len(sample) >= 30:
            centres.append(0.5 * (edges[b - 1] + edges[b]))
            medians.append(float(np.median(sample)))
    estimated = ~np.isfinite(teff) & np.isfinite(intrinsic)
    teff_out = teff.copy()
    teff_out[estimated] = np.exp(np.interp(intrinsic[estimated], centres, np.log(medians)))
    print(f"GSP-Phot Teff: {np.isfinite(teff[keep]).sum():,} of {keep.sum():,}; from colour: {estimated[keep].sum():,}; "
          f"none (no colour): {(~np.isfinite(teff_out) & keep).sum():,}; calibration {centres[0]:.2f}-{centres[-1]:.2f} from {calibrate.sum():,} stars")
    print("  calibration (BP-RP)0 -> Teff:", ", ".join(f"{c:.2f}:{t:.0f}" for c, t in list(zip(centres, medians))[::8]))

    def quant(x: np.ndarray, scale: float, offset: float, lo: int, hi: int) -> np.ndarray:
        return np.clip(np.round((x + offset) * scale), lo, hi)

    order = np.argsort(d["source_id"], kind="stable")
    total = 0
    for limit_lo, limit_hi in TIERS:
        rows = order[keep[order] & (v[order] >= limit_lo) & (v[order] < limit_hi)]
        count = len(rows)
        total += count
        main = np.zeros(count, dtype=[("ra", "<u2"), ("dec", "<i2"), ("r", "<u2"), ("g", "u1"), ("c", "u1"), ("t", "u1"), ("mh", "i1"), ("f", "u1")])
        main["ra"] = np.round(d["ra"][rows] * 65536 / 360).astype(np.int64) % 65536
        main["dec"] = np.round(d["dec"][rows] * 32767 / 90)
        main["r"] = quant(np.log10(d["r"][rows]), 65535 / 5, 0, 0, 65535)
        main["g"] = quant(d["gmag"][rows], 20, 1.5, 0, 255)
        c = colour[rows]
        main["c"] = np.where(np.isfinite(c), quant(np.nan_to_num(c), 40, 1, 0, 254), 255)
        t = teff_out[rows]
        main["t"] = np.where(np.isfinite(t), np.clip(np.round(1 + 254 * np.log(np.nan_to_num(t, nan=2000) / 2000) / math.log(30)), 1, 255), 0)
        mh = d["mh"][rows]
        main["mh"] = np.where(np.isfinite(mh), np.clip(np.round(np.nan_to_num(mh) * 40), -127, 127), -128)
        main["f"] = (np.nan_to_num(d["ruwe"][rows]) > 1.4).astype(np.uint8) | (estimated[rows].astype(np.uint8) << 1)
        ids = np.zeros(count, dtype=[("id", "<u8"), ("lo", "<u2"), ("hi", "<u2"), ("g", "<u2"), ("c", "<u2")])
        ids["id"] = d["source_id"][rows]
        ids["lo"] = quant(np.log10(np.maximum(d["rlo"][rows], 1e-3)), 65535 / 5, 0, 0, 65535)
        ids["hi"] = quant(np.log10(np.maximum(d["rhi"][rows], 1e-3)), 65535 / 5, 0, 0, 65535)
        ids["g"] = quant(d["gmag"][rows], 1000, 1.5, 0, 65534)
        ids["c"] = np.where(np.isfinite(c), quant(np.nan_to_num(c), 1000, 1, 0, 65534), 65535)
        name = f"gaia-dr3-v{int(limit_hi)}"
        for suffix, array, record in (("", main, 11), ("-ids", ids, 16)):
            header = b"UCGA" + struct.pack("<IIIff8x", 1, count, record, max(limit_lo, -2.0), limit_hi)
            path = os.path.join(root, "public", "stars", f"{name}{suffix}.bin")
            body = header + array.tobytes()
            open(path, "wb").write(body)
            print(f"{path}: {count:,} stars, {len(body):,} bytes, sha256 {hashlib.sha256(body).hexdigest()}")
    print(f"kept {total:,} of {n_all:,}")


main()
