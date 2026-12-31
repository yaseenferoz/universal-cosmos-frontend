"""Build the deep-space spacecraft trajectories from JPL Horizons.

Run once (standard library only):
  python scripts/prepare-spacecraft-trajectories.py

Writes src/data/generated/spacecraftTrajectories.json (index, provenance, validation) and
public/ephemeris/spacecraft-trajectories.bin (samples).

Source
- JPL Horizons API geometric state vectors (ecliptic J2000, ICRF, TDB):
  https://ssd.jpl.nasa.gov/api/horizons.api
  Spacecraft: JWST -170, Voyager 1 -31, Voyager 2 -32, New Horizons -98,
  Parker Solar Probe -96, Juno -61.

Method
Each trajectory is split into segments by coordinate center:
- a base segment over the whole coverage, relative to the Sun (Voyagers, New Horizons,
  Parker), Earth (JWST) or Jupiter (Juno);
- encounter segments while the craft is near a body (launch from Earth, planetary flybys),
  relative to that body, so the app draws each flyby relative to the body as it displays it.
  The app's planets come from approximate mean elements that can be thousands to a million km
  off; without this a flyby could pass through the drawn planet. The app blends between the
  base and an encounter segment over the ramps at the encounter's ends.

Samples hold position and velocity, interpolated at runtime with cubic Hermite splines.
They are chosen adaptively: a daily (or finer) grid is fetched, windows where that grid is
too coarse for the tolerance are refetched twelve times finer (down to one minute), and the
union is thinned greedily, keeping every fetched state within half the tolerance of the
spline. Tolerance: max(1 km, 1e-5 of the distance from the segment's center). Base samples inside an
encounter's core are not needed and are not checked.

Gaps: inside a gap in a craft's trajectory files Horizons returns zero or frozen states without
an error. Every response is checked, and a known gap is declared per craft and bridged with
two-body orbits about the Sun from the states on either side, blended (see `bridge`). The app
labels bridged stretches as approximate.

Validation: states at times on no fetched grid (60 pseudo-random times on the base, 20 in each
encounter's core, and three in every ramp) are compared with the splines; the largest error
relative to the tolerance is stored.

HORIZONS_CACHE=<directory> caches the API responses between runs.
"""
from __future__ import annotations

import datetime
import hashlib
import json
import math
import os
import struct
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

HORIZONS = "https://ssd.jpl.nasa.gov/api/horizons.api"
ROOT = Path(__file__).resolve().parent.parent
OUT_INDEX = ROOT / "src" / "data" / "generated" / "spacecraftTrajectories.json"
OUT_BIN = ROOT / "public" / "ephemeris" / "spacecraft-trajectories.bin"
ASSET = "/ephemeris/spacecraft-trajectories.bin"

# Horizons body-center codes for the app's bodies.
CENTERS = {
    "sun": "10", "earth": "399", "venus": "299", "jupiter": "599", "saturn": "699",
    "uranus": "799", "neptune": "899", "pluto": "999", "arrokoth": "2486958",
}
# An encounter segment covers the time the craft is closer than this to the body, km.
ENCOUNTER_RADIUS_KM = {
    "earth": 1.5e6, "venus": 1.0e6, "jupiter": 5e7, "saturn": 5e7, "uranus": 3e7,
    "neptune": 3e7, "pluto": 5e7, "arrokoth": 1e7,
}
# Bodies whose Horizons ephemeris as a center ends early (TDB): encounter scans stop there.
CENTER_STOP = {"arrokoth": "2034-01-01 00:00"}
TOL_REL = 1e-5
TOL_FLOOR_KM = 1.0
LEVEL_FACTOR = 12
MIN_STEP_MIN = 1.0
MAX_ROWS = 40_000
RAMP_FRACTION = 0.25
RAMP_STATES = 48

# Trajectory provenance, transcribed from each target's Horizons header (retrieved with the
# data). Each phase runs until `until` (TDB, ISO); the last phase runs to the end of coverage.
CRAFT = [
    {
        "id": "jwst", "command": "-170", "base": "earth", "start": "2021-12-25 13:02", "stop": "2031-12-06 00:00",
        "stepMin": 1440, "encounters": [],
        "trail": {"pastDays": 90, "futureDays": 90},
        "phases": [
            {"until": "2026-12-07T00:01:00Z", "kind": "reconstructed",
             "note": "Goddard Flight Dynamics Facility definitive (as-flown) ephemeris from tracking"},
            {"until": None, "kind": "predicted",
             "note": "Goddard prediction, including planned station-keeping, beyond the last tracking data"},
        ],
    },
    {
        "id": "voyager-1", "command": "-31", "base": "sun", "start": "1977-09-05 14:00", "stop": "2099-12-31 00:00",
        "stepMin": 1440, "encounters": ["earth", "jupiter", "saturn"],
        "trail": None,
        "phases": [
            {"until": "1981-01-01T00:00:00Z", "kind": "mission-design",
             "note": "patched-conic mission-design trajectory built to match the encounters roughly; not a tracking solution"},
            {"until": "1992-04-24T00:00:00Z", "kind": "reconstructed",
             "note": "2022 refit by R. Jacobson of the 1981–1992 two-way tracking data (DE440)"},
            {"until": None, "kind": "predicted",
             "note": "extrapolation of the 2022 refit: no two-way tracking has been possible since 1992 (formal pointing uncertainty about 1.7 arcseconds in 2030)"},
        ],
    },
    {
        "id": "voyager-2", "command": "-32", "base": "sun", "start": "1977-08-20 15:33", "stop": "2099-12-31 00:00",
        "stepMin": 1440, "encounters": ["earth", "jupiter", "saturn", "uranus", "neptune"],
        "trail": None,
        "phases": [
            {"until": "1989-08-29T00:00:00Z", "kind": "mission-design",
             "note": "patched-conic mission-design trajectory built to match the encounters roughly; not a tracking solution"},
            {"until": "1992-07-17T00:00:00Z", "kind": "reconstructed",
             "note": "2022 refit by R. Jacobson of the 1989–1992 two-way tracking data (DE440)"},
            {"until": None, "kind": "predicted",
             "note": "extrapolation of the 2022 refit: no two-way tracking has been possible since 1992"},
        ],
    },
    {
        "id": "new-horizons", "command": "-98", "base": "sun", "start": "2006-01-19 19:52", "stop": "2049-12-31 00:00",
        "stepMin": 1440, "encounters": ["earth", "jupiter", "pluto", "arrokoth"],
        "trail": None,
        "phases": [
            {"until": "2026-07-20T19:11:55Z", "kind": "reconstructed",
             "note": "New Horizons navigation (KinetX) trajectory fitted to tracking"},
            {"until": None, "kind": "predicted",
             "note": "navigation prediction beyond the last tracking data"},
        ],
    },
    {
        "id": "parker-solar-probe", "command": "-96", "base": "sun", "start": "2018-08-12 08:17", "stop": "2032-12-31 00:00",
        "stepMin": 1440, "encounters": ["earth", "venus"],
        "trail": {"pastDays": 180, "futureDays": 90},
        # Horizons lists trajectory files through 2033, but returns zero (or frozen) states from
        # 2026-11-16 00:01 to 2027-04-05 00:01 TDB (checked 2026-12-11). That stretch is bridged.
        "gaps": [("2026-11-16 00:00", "2027-04-05 01:00")],
        "phases": [
            {"until": "2026-11-15T00:00:00Z", "kind": "reconstructed",
             "note": "mission trajectory fitted to post-launch tracking"},
            {"until": "2026-11-16T00:00:00Z", "kind": "predicted",
             "note": "navigation prediction beyond the last tracking data"},
            {"until": "2027-04-05T01:00:00Z", "kind": "bridged",
             "note": "Horizons serves no Parker states from 16 November 2026 to 5 April 2027, so this stretch is a two-body orbit about the Sun, propagated from the Horizons states on either side and blended. Over spans this long such an orbit drifts by about 10,000 km from Horizons"},
            {"until": None, "kind": "predicted",
             "note": "reference planning trajectory beyond the last tracking data"},
        ],
    },
    {
        # Juno is included from its approach to Jupiter (its 2011–2016 cruise is not).
        "id": "juno-spacecraft", "command": "-61", "base": "jupiter", "start": "2016-06-01 00:00", "stop": "2028-09-02 01:00",
        "stepMin": 360, "encounters": [],
        "trail": {"pastDays": 40, "futureDays": 10},
        "phases": [
            {"until": "2026-11-23T00:00:00Z", "kind": "reconstructed",
             "note": "JPL navigation reconstruction from tracking"},
            {"until": None, "kind": "predicted",
             "note": "JPL navigation planning prediction"},
        ],
    },
]

JD_UNIX = 2440587.5


def jd_to_ms(jd: float) -> float:
    return (jd - JD_UNIX) * 86_400_000.0


def calendar_jd(text: str) -> float:
    moment = datetime.datetime.strptime(text, "%Y-%m-%d %H:%M").replace(tzinfo=datetime.timezone.utc)
    return JD_UNIX + moment.timestamp() / 86400.0


def iso_to_ms(text: str) -> float:
    return datetime.datetime.fromisoformat(text.replace("Z", "+00:00")).timestamp() * 1000.0


def ms_to_iso(ms: float) -> str:
    return datetime.datetime.fromtimestamp(ms / 1000.0, datetime.timezone.utc).strftime("%Y-%m-%d %H:%M")


def post(params: dict, attempts: int = 5) -> str:
    data = urllib.parse.urlencode(params).encode()
    # HORIZONS_CACHE=<directory> keeps responses between runs (development only).
    cache = os.environ.get("HORIZONS_CACHE")
    cached = Path(cache) / f"{hashlib.sha256(data).hexdigest()}.txt" if cache else None
    if cached and cached.exists():
        return cached.read_text(encoding="utf-8")
    for attempt in range(attempts):
        try:
            with urllib.request.urlopen(urllib.request.Request(HORIZONS, data=data), timeout=300) as response:
                result = json.loads(response.read().decode("utf-8"))
            text = result.get("result", "")
            if "$$SOE" not in text:
                raise ValueError(result.get("error") or text[-500:])
            if cached:
                cached.parent.mkdir(parents=True, exist_ok=True)
                cached.write_text(text, encoding="utf-8")
            return text
        except Exception as error:  # noqa: BLE001 - retry transient failures
            if attempt == attempts - 1:
                raise
            print(f"  retry after {error}", file=sys.stderr)
            time.sleep(4 * (attempt + 1))
    raise RuntimeError("unreachable")


def check_rows(rows: list, command: str) -> list:
    """Inside a gap in a spacecraft's trajectory files Horizons returns zero or frozen states, not
    an error. Refuse them: such a stretch must be declared in the craft's `gaps`."""
    for k, p in enumerate(rows):
        frozen = k > 0 and p[1:4] == rows[k - 1][1:4] and p[0] != rows[k - 1][0]
        if norm(p[1:4]) == 0.0 or frozen:
            raise ValueError(f"{command}: no valid Horizons state at {ms_to_iso(p[0])} TDB (zero or frozen); declare a gap")
    return rows


def parse(text: str) -> list[tuple[float, ...]]:
    rows = []
    for line in text.split("$$SOE")[1].split("$$EOE")[0].strip().splitlines():
        values = [v.strip() for v in line.split(",")]
        rows.append((jd_to_ms(float(values[0])), *(float(v) for v in values[2:8])))
    return rows


def base_query(command: str, center: str) -> dict:
    return {
        "format": "json", "COMMAND": f"'{command}'", "EPHEM_TYPE": "VECTORS", "CENTER": f"'500@{center}'",
        "REF_PLANE": "ECLIPTIC", "REF_SYSTEM": "ICRF", "VEC_TABLE": "2", "OUT_UNITS": "KM-S",
        "CSV_FORMAT": "YES", "TIME_TYPE": "TDB", "OBJ_DATA": "NO", "VEC_LABELS": "NO",
    }


def grid(command: str, center: str, start_jd: float, stop_jd: float, step_min: float) -> list[tuple[float, ...]]:
    """Uniform grid [start, stop] (JD TDB) at step_min minutes, in chunks."""
    rows: list[tuple[float, ...]] = []
    step_days = step_min / 1440.0
    chunk = MAX_ROWS * step_days
    t = start_jd
    while t < stop_jd - 1e-9:
        end = min(stop_jd, t + chunk)
        steps = max(1, math.ceil((end - t) / step_days - 1e-6))
        query = base_query(command, center)
        # An integer STEP_SIZE divides [start, stop] into that many equal intervals (each at most
        # step_min), so the grid never runs past `stop`.
        query.update({"START_TIME": f"'JD {t:.9f}'", "STOP_TIME": f"'JD {end:.9f}'", "STEP_SIZE": f"'{steps}'"})
        rows += check_rows(parse(post(query)), command)
        t = end
        time.sleep(0.2)
    return rows


def at_times(command: str, center: str, jds: list[float]) -> list[tuple[float, ...]]:
    rows: list[tuple[float, ...]] = []
    for k in range(0, len(jds), 80):  # Horizons truncates TLIST at 80 epochs
        query = base_query(command, center)
        query.update({"TLIST": " ".join(f"'{jd:.9f}'" for jd in jds[k:k + 80]), "TLIST_TYPE": "JD"})
        rows += check_rows(parse(post(query)), command)
        time.sleep(0.2)
    return rows


def norm(v) -> float:
    return math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])


def hermite(a, b, t: float):
    """Cubic Hermite position at t (ms) between states a and b: (t, x, y, z, vx, vy, vz)."""
    h = (b[0] - a[0]) / 1000.0
    s = (t - a[0]) / (b[0] - a[0])
    s2, s3 = s * s, s * s * s
    h00, h10, h01, h11 = 2 * s3 - 3 * s2 + 1, s3 - 2 * s2 + s, -2 * s3 + 3 * s2, s3 - s2
    return [h00 * a[1 + i] + h10 * h * a[4 + i] + h01 * b[1 + i] + h11 * h * b[4 + i] for i in range(3)]


def closest_approach(points: list) -> dict:
    """Minimum distance from the center: the nearest state, refined by ternary search on the
    Hermite curve through its neighbours (a fast flyby falls between grid states)."""
    i = min(range(len(points)), key=lambda k: norm(points[k][1:4]))
    best_t, best_d = points[i][0], norm(points[i][1:4])
    for a, b in ((i - 1, i), (i, i + 1)):
        if a < 0 or b >= len(points):
            continue
        lo, hi = points[a][0], points[b][0]
        for _ in range(80):
            m1, m2 = lo + (hi - lo) / 3, hi - (hi - lo) / 3
            if norm(hermite(points[a], points[b], m1)) < norm(hermite(points[a], points[b], m2)):
                hi = m2
            else:
                lo = m1
        t = (lo + hi) / 2
        d = norm(hermite(points[a], points[b], t))
        if d < best_d:
            best_t, best_d = t, d
    return {"tdbMs": round(best_t), "distanceKm": round(best_d, 1)}


def error_km(a, b, p) -> float:
    q = hermite(a, b, p[0])
    return norm((q[0] - p[1], q[1] - p[2], q[2] - p[3]))


def tolerance(p) -> float:
    return max(TOL_FLOOR_KM, TOL_REL * norm(p[1:4]))


def inside(t: float, windows: list[tuple[float, float]]) -> bool:
    return any(a < t < b for a, b in windows)


def merge(windows: list[tuple[float, float]]) -> list[tuple[float, float]]:
    out: list[list[float]] = []
    for a, b in sorted(windows):
        if out and a <= out[-1][1]:
            out[-1][1] = max(out[-1][1], b)
        else:
            out.append([a, b])
    return [(a, b) for a, b in out]


def hot_windows(points, step_ms: float, skip) -> list[tuple[float, float]]:
    """Windows where spacing `step_ms` cannot meet the tolerance (Hermite error scales as h⁴)."""
    hot = []
    for i in range(len(points) - 2):
        a, m, b = points[i], points[i + 1], points[i + 2]
        # Only evenly spaced triples of this level's grid (a chunk's last steps can be shorter).
        if abs((m[0] - a[0]) - (b[0] - m[0])) > 1.0 or m[0] - a[0] > step_ms + 1.0 or inside(m[0], skip):
            continue
        if error_km(a, b, m) / 16.0 > tolerance(m):
            hot.append((a[0] - step_ms, b[0] + step_ms))
    return merge(hot)


def truth(command: str, center: str, start_jd: float, stop_jd: float, step_min: float, skip) -> list[tuple[float, ...]]:
    points = grid(command, center, start_jd, stop_jd, step_min)
    level = points
    step = step_min
    while step / LEVEL_FACTOR >= MIN_STEP_MIN - 1e-9:
        windows = hot_windows(level, step * 60_000.0, skip)
        if not windows:
            break
        step /= LEVEL_FACTOR
        level = []
        lo, hi = jd_to_ms(start_jd), jd_to_ms(stop_jd)
        for a, b in windows:
            a, b = max(a, lo), min(b, hi)
            level += grid(command, center, JD_UNIX + a / 86_400_000.0, JD_UNIX + b / 86_400_000.0, step)
        print(f"    {len(windows)} windows refined to {step:.3g} min ({len(level)} states)", file=sys.stderr)
        points += level
    unique: dict[int, tuple[float, ...]] = {}
    for p in points:
        unique.setdefault(round(p[0]), p)
    return [unique[k] for k in sorted(unique)]


def decimate(points, skip) -> list[tuple[float, ...]]:
    """Greedy: from each kept state, the farthest state whose spline fits everything between."""
    # Half the tolerance at fetched states keeps the spline within it between them.
    def fits(a: int, e: int) -> bool:
        return all(inside(points[k][0], skip) or error_km(points[a], points[e], points[k]) <= 0.5 * tolerance(points[k])
                   for k in range(a + 1, e))
    kept = [0]
    a = 0
    n = len(points)
    while a < n - 1:
        good, span = a + 1, 1
        while a + span * 2 < n and fits(a, a + span * 2):
            span *= 2
            good = a + span
        bad = min(n - 1, a + span * 2)
        if bad > good and fits(a, bad):
            good = bad
        else:
            while bad - good > 1:
                mid = (good + bad) // 2
                if fits(a, mid):
                    good = mid
                else:
                    bad = mid
        kept.append(good)
        a = good
    return [points[k] for k in kept]


def find_windows(craft: dict, body: str, start_jd: float, stop_jd: float):
    """Times the craft is within the body's encounter radius (6-hour scan), with closest approach."""
    if body in CENTER_STOP:
        stop_jd = min(stop_jd, calendar_jd(CENTER_STOP[body]))
    radius = ENCOUNTER_RADIUS_KM[body]
    windows = []
    for a_jd, b_jd in pieces(start_jd, stop_jd, gap_windows(craft)):
        current = None
        for p in grid(craft["command"], CENTERS[body], a_jd, b_jd, 360):
            if norm(p[1:4]) < radius:
                current = [p[0], p[0]] if current is None else [current[0], p[0]]
            elif current is not None:
                windows.append(current)
                current = None
        if current is not None:
            windows.append(current)
    pad = 6 * 3_600_000.0
    lo, hi = jd_to_ms(start_jd), jd_to_ms(stop_jd)
    return [(max(lo, a - pad), min(hi, b + pad)) for a, b in windows]


def validate(craft: dict, segments, start_ms: float, stop_ms: float) -> dict:
    """Compare splines with Horizons at times off every fetched grid."""
    worst_ratio, worst_km, count, worst_at = 0.0, 0.0, 0, None
    ramps = ramp_windows(segments[1:])
    for seg_index, seg in enumerate(segments):
        samples = seg["samples"]
        core = (seg["startTdb"] + seg["rampIn"], seg["stopTdb"] - seg["rampOut"])
        skip = seg.get("skip", [])
        n = 60 if seg_index == 0 else 20
        times = []
        for k in range(n):
            # Golden-ratio sequence: deterministic, irrational offsets miss every grid.
            f = (k * 0.6180339887498949 + 0.1234567) % 1.0
            t = seg["startTdb"] + f * (seg["stopTdb"] - seg["startTdb"])
            if seg_index > 0:
                t = core[0] + f * (core[1] - core[0]) if core[1] > core[0] else t
            if not inside(t, skip) and start_ms < t < stop_ms:
                times.append(t)
        for a, b in ramps:
            if seg["startTdb"] <= a and b <= seg["stopTdb"]:
                times += [a + f * (b - a) for f in (0.1234567, 0.5123457, 0.8765432)]
        if not times:
            continue
        rows = at_times(craft["command"], CENTERS[seg["center"]], [JD_UNIX + t / 86_400_000.0 for t in times])
        for p in rows:
            j = max(0, min(len(samples) - 2, next((i for i in range(len(samples) - 1) if samples[i + 1][0] >= p[0]), len(samples) - 2)))
            e = error_km(samples[j], samples[j + 1], p)
            count += 1
            worst_km = max(worst_km, e)
            if e / tolerance(p) > worst_ratio:
                worst_ratio, worst_at = e / tolerance(p), (seg["center"], ms_to_iso(p[0]), round(e, 1))
    if worst_at:
        print(f"  worst: {worst_at[2]} km relative to {worst_at[0]} at {worst_at[1]} TDB", file=sys.stderr)
    return {"points": count, "maxErrorKm": round(worst_km, 3), "maxErrorToTolerance": round(worst_ratio, 3)}


GM_SUN = 1.32712440041e11  # km^3/s^2 (DE440)
BRIDGE_STEP_S = 30.0
BRIDGE_OUTPUT_MIN = 10.0


def gap_windows(craft: dict) -> list[tuple[float, float]]:
    """Declared gaps in Horizons coverage (TDB ms)."""
    return [(jd_to_ms(calendar_jd(a)), jd_to_ms(calendar_jd(b))) for a, b in craft.get("gaps", [])]


def pieces(start_jd: float, stop_jd: float, gaps) -> list[tuple[float, float]]:
    """[start, stop] (JD) without the gaps."""
    out, t = [], start_jd
    for a, b in gaps:
        a_jd, b_jd = JD_UNIX + a / 86_400_000.0, JD_UNIX + b / 86_400_000.0
        if a_jd > t:
            out.append((t, a_jd))
        t = max(t, b_jd)
    if t < stop_jd:
        out.append((t, stop_jd))
    return out


def two_body(state, t0_ms: float, times_ms: list[float]) -> list[list[float]]:
    """Heliocentric Keplerian states at `times_ms` (all on one side of t0), RK4 at BRIDGE_STEP_S."""
    def deriv(y):
        r = norm(y[:3])
        k = -GM_SUN / (r * r * r)
        return [y[3], y[4], y[5], k * y[0], k * y[1], k * y[2]]
    y, t, out = list(state), t0_ms, []
    for target in times_ms:
        while abs(target - t) > 1e-6:
            h = math.copysign(min(BRIDGE_STEP_S * 1000.0, abs(target - t)), target - t) / 1000.0
            k1 = deriv(y)
            k2 = deriv([y[i] + h / 2 * k1[i] for i in range(6)])
            k3 = deriv([y[i] + h / 2 * k2[i] for i in range(6)])
            k4 = deriv([y[i] + h * k3[i] for i in range(6)])
            y = [y[i] + h / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]) for i in range(6)]
            t += h * 1000.0
        out.append(list(y))
    return out


def bridge(before, after) -> tuple[list[tuple[float, ...]], float]:
    """States across a gap: two-body orbits propagated forward from `before` and backward from
    `after`, blended with a smoothstep so position and velocity match both ends. Returns the
    states and how far the forward orbit misses `after` (km)."""
    a, b = before[0], after[0]
    n = max(2, math.ceil((b - a) / (BRIDGE_OUTPUT_MIN * 60_000.0)))
    times = [a + (b - a) * k / n for k in range(n + 1)]
    forward = two_body(before[1:], a, times)
    backward = two_body(after[1:], b, times[::-1])[::-1]
    span_s = (b - a) / 1000.0
    states = []
    for t, f, g in zip(times, forward, backward):
        u = (t - a) / (b - a)
        w, dw = u * u * (3 - 2 * u), 6 * u * (1 - u) / span_s
        pos = [(1 - w) * f[i] + w * g[i] for i in range(3)]
        vel = [(1 - w) * f[3 + i] + w * g[3 + i] + dw * (g[i] - f[i]) for i in range(3)]
        states.append((t, *pos, *vel))
    return states, norm([forward[-1][i] - after[1 + i] for i in range(3)])


def ramp_windows(encounters) -> list[tuple[float, float]]:
    """Intervals (TDB ms) where the base is blended with an encounter segment."""
    ramps = []
    for e in encounters:
        if e["rampIn"] > 0:
            ramps.append((e["startTdb"], e["startTdb"] + e["rampIn"]))
        if e["rampOut"] > 0:
            ramps.append((e["stopTdb"] - e["rampOut"], e["stopTdb"]))
    return ramps


def build(craft: dict) -> dict:
    start_jd, stop_jd = calendar_jd(craft["start"]), calendar_jd(craft["stop"])
    start_ms, stop_ms = jd_to_ms(start_jd), jd_to_ms(stop_jd)
    print(f"{craft['id']}: {craft['start']} → {craft['stop']}", file=sys.stderr)
    encounters = []
    for body in craft["encounters"]:
        for a, b in find_windows(craft, body, start_jd, stop_jd):
            ramp_in = 0.0 if a <= start_ms else RAMP_FRACTION * (b - a)
            ramp_out = 0.0 if b >= stop_ms else RAMP_FRACTION * (b - a)
            encounters.append({"center": body, "startTdb": a, "stopTdb": b, "rampIn": ramp_in, "rampOut": ramp_out})
    encounters.sort(key=lambda e: e["startTdb"])
    cores = [(e["startTdb"] + e["rampIn"], e["stopTdb"] - e["rampOut"]) for e in encounters]
    print(f"  base ({craft['base']})", file=sys.stderr)
    gaps = gap_windows(craft)
    base_points = []
    for a_jd, b_jd in pieces(start_jd, stop_jd, gaps):
        base_points += truth(craft["command"], CENTERS[craft["base"]], a_jd, b_jd, craft["stepMin"], cores)
    bridges = []
    for a, b in gaps:
        assert craft["base"] == "sun" and not any(inside(t, cores) for t in (a, b)), "bridges are heliocentric, outside flybys"
        before = next(p for p in base_points if abs(p[0] - a) < 1.0)
        after = next(p for p in base_points if abs(p[0] - b) < 1.0)
        states, miss = bridge(before, after)
        base_points += states
        bridges.append({"startTdb": a, "stopTdb": b, "method": "two-body bridge", "endpointMissKm": round(miss, 1)})
        print(f"    bridged {ms_to_iso(a)} -> {ms_to_iso(b)}: {len(states)} states, two-body miss {miss:,.0f} km", file=sys.stderr)
    base_points = sorted({round(p[0]): p for p in base_points}.values(), key=lambda p: p[0])
    # The base is blended with each encounter over its ramps, which can be shorter than the base
    # grid step (a fast flyby lasts about a day). Fetch every ramp at RAMP_STATES states or more.
    ramps = ramp_windows(encounters)
    for a, b in ramps:
        step = max(MIN_STEP_MIN, min(craft["stepMin"], (b - a) / 60_000.0 / RAMP_STATES))
        base_points += grid(craft["command"], CENTERS[craft["base"]], JD_UNIX + a / 86_400_000.0, JD_UNIX + b / 86_400_000.0, step)
    if ramps:
        base_points = sorted({round(p[0]): p for p in base_points}.values(), key=lambda p: p[0])
        print(f"    {len(ramps)} ramps sampled ({len(base_points)} states)", file=sys.stderr)
    base = {"center": craft["base"], "startTdb": start_ms, "stopTdb": stop_ms, "rampIn": 0.0, "rampOut": 0.0,
            "samples": decimate(base_points, cores), "skip": cores + gaps}
    print(f"  base: {len(base_points)} states -> {len(base['samples'])} samples", file=sys.stderr)
    segments = [base]
    for e in encounters:
        a_jd, b_jd = JD_UNIX + e["startTdb"] / 86_400_000.0, JD_UNIX + e["stopTdb"] / 86_400_000.0
        points = truth(craft["command"], CENTERS[e["center"]], a_jd, b_jd, 60, [])
        e["closestApproach"] = closest_approach(points)
        e["samples"] = decimate(points, [])
        print(f"  {e['center']}: {len(points)} states -> {len(e['samples'])} samples, closest {e['closestApproach']['distanceKm']:.0f} km", file=sys.stderr)
        segments.append(e)
    validation = validate(craft, segments, start_ms, stop_ms)
    print(f"  validation: {validation}", file=sys.stderr)
    return {"segments": segments, "validation": validation, "startTdb": start_ms, "stopTdb": stop_ms, "bridges": bridges}


def main() -> None:
    only = set(sys.argv[1:])
    previous = json.loads(OUT_INDEX.read_text(encoding="utf-8")) if only and OUT_INDEX.exists() else None
    old_blob = OUT_BIN.read_bytes() if previous else b""
    blob = bytearray()
    index: dict[str, dict] = {}
    for craft in CRAFT:
        if only and craft["id"] not in only and previous and craft["id"] in previous["craft"]:
            entry = previous["craft"][craft["id"]]
            for seg in entry["segments"]:
                chunk = old_blob[seg["offset"] * 56:(seg["offset"] + seg["count"]) * 56]
                seg["offset"] = len(blob) // 56
                blob += chunk
            index[craft["id"]] = entry
            continue
        built = build(craft)
        segments = []
        for seg in built["segments"]:
            offset = len(blob) // 56
            for s in seg["samples"]:
                blob += struct.pack("<7d", *s)
            record = {k: seg[k] for k in ("center", "startTdb", "stopTdb", "rampIn", "rampOut")}
            if "closestApproach" in seg:
                record["closestApproach"] = seg["closestApproach"]
            record.update({"offset": offset, "count": len(seg["samples"])})
            segments.append(record)
        index[craft["id"]] = {
            "horizonsId": craft["command"], "parentFrame": craft["base"],
            "startTdb": built["startTdb"], "stopTdb": built["stopTdb"],
            "phases": [{**phase, "until": iso_to_ms(phase["until"]) if phase["until"] else None} for phase in craft["phases"]],
            "trail": craft["trail"], "segments": segments, "validation": built["validation"],
        }
        if built["bridges"]:
            index[craft["id"]]["bridges"] = built["bridges"]
    OUT_BIN.parent.mkdir(parents=True, exist_ok=True)
    OUT_BIN.write_bytes(bytes(blob))
    OUT_INDEX.write_text(json.dumps({
        "generated": time.strftime("%Y-%m-%d"),
        "source": HORIZONS,
        "format": "little-endian float64 per sample: TDB ms since 1970 (TDB scale), x, y, z km, vx, vy, vz km/s; ecliptic J2000 (ICRF); relative to the segment center",
        "tolerance": f"max({TOL_FLOOR_KM:g} km, {TOL_REL:g} x distance from the segment center)",
        "asset": ASSET, "bytes": len(blob),
        "craft": index,
    }, indent=1), encoding="utf-8")
    print(f"wrote {len(blob)} bytes for {len(index)} spacecraft", file=sys.stderr)


if __name__ == "__main__":
    main()
