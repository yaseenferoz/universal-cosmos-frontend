"""Build the pulsar catalogue for the star map (standard library only).

  python scripts/prepare-pulsars.py            # use the cached package
  python scripts/prepare-pulsars.py --refresh  # download it again

Source: the ATNF Pulsar Catalogue (Manchester, Hobbs, Teoh & Hobbs 2005, AJ 129, 1993),
https://www.atnf.csiro.au/research/pulsar/psrcat/, version recorded in the output. The public
database (psrcat.db) is read from the downloadable package, which is cached in the ignored
.local/asset-source/pulsars; nothing in the package is built or run.

Writes public/deep/pulsars.json: one entry per pulsar with a measured spin and a distance.
  * Position: ELONG/ELAT (ecliptic, from timing) where given, else RAJ/DECJ (J2000
    equatorial); heliocentric parsecs in the engine axes (+X equinox, +Y ecliptic
    north), like the stars.
  * Distance: the catalogue's own "best estimate" rule (psrcat's defineDistance): an independent
    distance (association, HI absorption, ...) if there is one; else the parallax if it is
    significant at 3 sigma; else the YMW16 electron-density model distance from the dispersion
    measure, moved inside the independent limits if those exist. Pulsars whose only distance is
    the model's 25 kpc ceiling (the dispersion measure exceeds what the model's Galaxy holds
    along that line) are left out, as are those with no distance at all.
  * Spin: F0 and F1 (or P0 and P1 converted), as measured.
  * Kind: magnetar (TYPE AXP), millisecond (P < 30 ms with Pdot < 1e-16 or unknown), rotating
    radio transient (RRAT), thermal X-ray isolated neutron star (XINS), radio-quiet (NRAD), else
    radio pulsar; flags for pulsed high-energy emission (TYPE HE) and no radio pulses (NRAD).
  * Associations (supernova remnants, globular clusters, the Magellanic Clouds), binary period
    and companion type, glitch count, the pulse widths at 50% and 10% of the peak (W50, W10), and
    the magnetic inclination and impact angles where measured (the app uses them for the beams).
  * Spin axes measured from X-ray pulsar-wind tori (TORUS_AXES below, Ng & Romani 2008).
  * Binary orbits (the first companion's): the Keplerian timing elements, with the low-eccentricity
    ELL1 form (EPS1, EPS2, TASC) converted to eccentricity, periastron and its epoch; the
    periastron advance and orbital period change; and the inclination, node and companion mass
    where measured (binary_orbit below).
A few famous pulsars get their common names and a one-line note (NOTABLE below).
"""
from __future__ import annotations

import datetime
import hashlib
import json
import math
import re
import sys
import io
import tarfile
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".local" / "asset-source" / "pulsars"
OUT = ROOT / "public" / "deep" / "pulsars.json"
URL = "https://www.atnf.csiro.au/research/pulsar/psrcat/downloads/psrcat_pkg.tar.gz"
DATABASE = "psrcat_tar/psrcat.db"
OBLIQUITY = math.radians(23.4392911)
PC_PER_KPC = 1000.0
# YMW16 returns this distance (kpc) when the dispersion measure exceeds the model's column.
MODEL_CEILING_KPC = 25.0
MILLISECOND_PERIOD_S = 0.03
MILLISECOND_PDOT = 1e-16

# Spin axes from fits to X-ray pulsar-wind-nebula tori: Ng, C.-Y. & Romani, R. W. 2008, ApJ 673,
# 411, Table 2 (arXiv:0710.4168; the Crab, Vela, J1930, J2229 and B1706-44 fits are from Ng &
# Romani 2004 and Romani et al. 2005, as that table cites). (position angle of the projected axis,
# degrees N through E; angle between the axis and the line of sight, degrees). For the Crab and
# J0205+6449 the inner torus. The papers do not say which end of the axis tilts toward us.
TORUS_AXES = {
    "J0534+2200": (124.0, 61.3),
    "J0835-4510": (130.63, 63.6),
    "J1930+1852": (91.0, 147.0),
    "J2229+6114": (103.0, 46.0),
    "J1709-4429": (163.6, 53.3),
    "J2021+3651": (45.0, 79.0),
    "J0205+6449": (90.3, 91.6),
    "J0537-6910": (131.0, 92.8),
    "J0540-6919": (144.1, 92.9),
    "J1124-5916": (16.0, 105.0),
    "J1803-2137": (44.0, 90.0),
    "J1833-1034": (45.0, 85.4),
}

# Common names and notes, in the order the app suggests them.
NOTABLE = [
    ("J0534+2200", ["Crab Pulsar"], "The neutron star left by the supernova seen in 1054, at the heart of the Crab Nebula."),
    ("J0835-4510", ["Vela Pulsar"], "A young pulsar in the Vela supernova remnant that glitches, suddenly spinning faster, every few years."),
    ("J0633+1746", ["Geminga"], "One of the brightest gamma-ray sources in the sky, with almost no radio emission."),
    ("J1921+2153", ["CP 1919"], "The first pulsar discovered, by Jocelyn Bell Burnell and Antony Hewish in 1967."),
    ("J1915+1606", ["Hulse–Taylor pulsar"], "The first binary pulsar (1974). Its shrinking orbit was the first evidence of gravitational waves."),
    ("J0737-3039A", ["Double Pulsar A"], "Half of the only known pair of pulsars, which orbit each other every 2.45 hours."),
    ("J0737-3039B", ["Double Pulsar B"], "Half of the only known pair of pulsars, which orbit each other every 2.45 hours."),
    ("J1300+1240", ["Lich"], "The first planets found beyond the Solar System (1992) orbit this pulsar."),
    ("J1939+2134", [], "The first millisecond pulsar discovered (1982)."),
    ("J1748-2446ad", [], "The fastest-spinning pulsar known, in the globular cluster Terzan 5."),
    ("J0437-4715", [], "The nearest and brightest millisecond pulsar known."),
    ("J1745-2900", ["SGR J1745-2900"], "A magnetar 0.1 pc from Sagittarius A* on the sky, the pulsar nearest the Galaxy's central black hole."),
    ("J1856-3754", ["RX J1856.5-3754"], "One of the 'Magnificent Seven', isolated neutron stars seen only by the X-rays from their hot surfaces."),
    ("J0901-4046", [], "The slowest-spinning radio pulsar known, turning once every 76 seconds."),
    ("J0540-6919", [], "The 'Crab twin': a young pulsar in a supernova remnant in the Large Magellanic Cloud."),
]


def source(refresh: bool) -> bytes:
    path = CACHE / "psrcat_pkg.tar.gz"
    if refresh or not path.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        request = urllib.request.Request(URL, headers={"User-Agent": "UniversalCosmosDataPrep/1.0"})
        with urllib.request.urlopen(request, timeout=300) as response:
            path.write_bytes(response.read())
    return path.read_bytes()


def entries(package: bytes) -> tuple[str, list[dict[str, list[str]]]]:
    """The catalogue version and its entries (label -> value, then uncertainty and reference)."""
    with tarfile.open(fileobj=io.BytesIO(package), mode="r:gz") as tar:
        member = tar.getmember(DATABASE)
        handle = tar.extractfile(member)
        assert handle is not None
        text = handle.read().decode("latin-1")
    version = re.search(r"^#CATALOGUE\s+(\S+)", text, re.M)
    rows: list[dict[str, list[str]]] = []
    current: dict[str, list[str]] = {}
    for line in text.splitlines():
        if line.startswith("@"):
            if current:
                rows.append(current)
            current = {}
        elif line.strip() and not line.startswith("#"):
            label, *rest = line.split()
            current.setdefault(label, rest)
    if current:
        rows.append(current)
    return (version.group(1) if version else "unknown"), rows


def number(row: dict[str, list[str]], label: str) -> float | None:
    try:
        value = float(row[label][0])
    except (KeyError, IndexError, ValueError):
        return None
    return value if math.isfinite(value) else None


def uncertainty(row: dict[str, list[str]], label: str) -> float | None:
    """The catalogue's uncertainty: an integer in units of the value's last quoted digit."""
    values = row.get(label, [])
    if len(values) < 2 or not re.fullmatch(r"\d+", values[1]):
        return None
    mantissa, _, exponent = values[0].upper().partition("E")
    decimals = len(mantissa.split(".")[1]) if "." in mantissa else 0
    return int(values[1]) * 10 ** (-decimals + (int(exponent) if exponent else 0))


def sexagesimal(text: str, hours: bool) -> float:
    parts = text.split(":")
    sign = -1.0 if parts[0].startswith("-") else 1.0
    values = [abs(float(p)) for p in parts]
    value = values[0] + (values[1] if len(values) > 1 else 0) / 60 + (values[2] if len(values) > 2 else 0) / 3600
    return sign * value * (15 if hours else 1)


def engine_direction(row: dict[str, list[str]]) -> tuple[float, float, float] | None:
    """Unit vector toward the pulsar in the engine axes (x, z_ecl, -y_ecl). Ecliptic coordinates
    come from timing solutions; where an entry has both, its RAJ/DECJ can be rounded to minutes of
    arc, so the ecliptic ones are preferred (the two agree to a median 0.14 arcsec otherwise)."""
    lon, lat = number(row, "ELONG"), number(row, "ELAT")
    if lon is not None and lat is not None:
        lon, lat = math.radians(lon), math.radians(lat)
        return math.cos(lat) * math.cos(lon), math.sin(lat), -math.cos(lat) * math.sin(lon)
    if "RAJ" not in row or "DECJ" not in row:
        return None
    ra, dec = math.radians(sexagesimal(row["RAJ"][0], True)), math.radians(sexagesimal(row["DECJ"][0], False))
    x, y, z = math.cos(dec) * math.cos(ra), math.cos(dec) * math.sin(ra), math.sin(dec)
    y_ecl = y * math.cos(OBLIQUITY) + z * math.sin(OBLIQUITY)
    z_ecl = -y * math.sin(OBLIQUITY) + z * math.cos(OBLIQUITY)
    return x, z_ecl, -y_ecl


def distance(row: dict[str, list[str]]) -> tuple[float, str] | None:
    """psrcat's best distance (kpc) and how it was found, or None (see the module docstring)."""
    independent, model = number(row, "DIST_A"), number(row, "DIST_DM")
    low, high = number(row, "DIST_AMN"), number(row, "DIST_AMX")
    parallax, error = number(row, "PX"), uncertainty(row, "PX")
    if independent is not None and independent > 0:
        return independent, "independent"
    if parallax is not None and error and parallax > 0 and parallax / error > 3:
        return 1 / parallax, "parallax"
    if low is not None and high is not None and high >= low > 0:
        if model is None:
            return (low + high) / 2, "independent"
        return min(max(model, low), high), "model-bounded"
    if model is not None and 0 < model < MODEL_CEILING_KPC - 1e-6:
        return model, "model"
    return None


def spin(row: dict[str, list[str]]) -> tuple[float, float | None] | None:
    """Spin frequency (Hz) and its derivative (Hz/s)."""
    f0, f1 = number(row, "F0"), number(row, "F1")
    if f0 is None:
        p0, p1 = number(row, "P0"), number(row, "P1")
        if p0 is None or p0 <= 0:
            return None
        f0, f1 = 1 / p0, (-p1 / (p0 * p0) if p1 is not None else None)
    return (f0, f1) if f0 > 0 else None


def split_list(text: str) -> list[str]:
    """Comma-separated items, ignoring commas inside reference brackets."""
    items, depth, start = [], 0, 0
    for i, char in enumerate(text):
        if char == "[":
            depth += 1
        elif char == "]":
            depth = max(0, depth - 1)
        elif char == "," and depth == 0:
            items.append(text[start:i])
            start = i + 1
    items.append(text[start:])
    return [item for item in (re.sub(r"\[[^\]]*\]", "", item).strip() for item in items) if item]


def kind(types: list[str], f0: float, f1: float | None) -> str:
    codes = {t.replace("(?)", "") for t in types}
    if "AXP" in codes:
        return "magnetar"
    if "XINS" in codes:
        return "thermal"
    period, pdot = 1 / f0, (-f1 / (f0 * f0) if f1 is not None else None)
    if period < MILLISECOND_PERIOD_S and (pdot is None or pdot < MILLISECOND_PDOT):
        return "millisecond"
    if "RRAT" in codes:
        return "rrat"
    if "NRAD" in codes:
        return "radio-quiet"
    return "radio"


def significant(value: float, digits: int) -> float:
    return float(f"{value:.{digits}g}")


def binary_orbit(row: dict[str, list[str]]) -> dict:
    """The first companion's orbit, as the app reads it (empty without a projected size A1).

    a1: projected semi-major axis of the pulsar's orbit, light-seconds; ecc; om: longitude of
    periastron, deg; t0: epoch of periastron, MJD (from TASC + om/360 * PB in the ELL1 form,
    where EPS1 = e sin om and EPS2 = e cos om); pbdot: dPB/dt, s/s (psrcat quotes values above
    1e-7 in units of 1e-12); omdot: periastron advance, deg/yr; kin, kom: orbital inclination
    and longitude of the ascending node, deg; sini; m2: companion mass, solar masses.
    """
    a1, pb = number(row, "A1"), number(row, "PB")
    if a1 is None or a1 <= 0 or pb is None or pb <= 0:
        return {}
    ecc, om, t0 = number(row, "ECC"), number(row, "OM"), number(row, "T0")
    eps1, eps2, tasc = number(row, "EPS1"), number(row, "EPS2"), number(row, "TASC")
    if ecc is None and eps1 is not None and eps2 is not None:
        ecc = math.hypot(eps1, eps2)
        om = math.degrees(math.atan2(eps1, eps2)) % 360 if ecc > 0 else 0.0
    if t0 is None and tasc is not None:
        t0 = tasc + (om or 0.0) / 360 * pb
    out: dict = {"a1": significant(a1, 10), "ecc": significant(ecc or 0.0, 8), "om": round(om or 0.0, 6)}
    if t0 is not None:
        out["t0"] = round(t0, 8)
    pbdot = number(row, "PBDOT")
    if pbdot is not None:
        out["pbdot"] = significant(pbdot * 1e-12 if abs(pbdot) > 1e-7 else pbdot, 5)
    for label, key in (("OMDOT", "omdot"), ("KIN", "kin"), ("KOM", "kom"), ("SINI", "sini"), ("M2", "m2")):
        value = number(row, label)
        if value is not None and (key != "sini" or 0 < value <= 1) and (key != "m2" or value > 0):
            out[key] = value
    return out


def build(refresh: bool) -> dict:
    package = source(refresh)
    version, rows = entries(package)
    notable = {name: (index, extra, note) for index, (name, extra, note) in enumerate(NOTABLE)}
    out: list[tuple[tuple[int, str], dict]] = []
    skipped = {"no spin": 0, "no distance": 0, "model ceiling only": 0, "no position": 0}
    methods: dict[str, int] = {}
    kinds: dict[str, int] = {}
    for row in rows:
        jname = row["PSRJ"][0]
        rotation = spin(row)
        if rotation is None:
            skipped["no spin"] += 1
            continue
        found = distance(row)
        if found is None:
            at_ceiling = (number(row, "DIST_DM") or 0) >= MODEL_CEILING_KPC - 1e-6
            skipped["model ceiling only" if at_ceiling else "no distance"] += 1
            continue
        direction = engine_direction(row)
        if direction is None:
            skipped["no position"] += 1
            continue
        kpc, method = found
        pc = kpc * PC_PER_KPC
        f0, f1 = rotation
        types = split_list(row.get("TYPE", [""])[0])
        names = [f"PSR {jname}"]
        if "PSRB" in row:
            names.append(f"PSR {row['PSRB'][0]}")
        famous = notable.get(jname)
        if famous:
            names = famous[1] + names
        entry: dict = {
            "names": names,
            "p": [round(c * pc, 3) for c in direction],
            "d": round(pc, 1),
            "method": method,
            "f0": significant(f0, 12),
            "kind": kind(types, f0, f1),
        }
        if f1 is not None:
            entry["f1"] = significant(f1, 6)
        low, high = number(row, "DIST_AMN"), number(row, "DIST_AMX")
        if low is not None and high is not None and high >= low > 0:
            entry["lo"], entry["hi"] = round(low * PC_PER_KPC, 1), round(high * PC_PER_KPC, 1)
        if method == "parallax":
            entry["px"], entry["pxe"] = number(row, "PX"), significant(uncertainty(row, "PX") or 0, 3)
        dm = number(row, "DM")
        if dm is not None:
            entry["dm"] = dm
        codes = {t.replace("(?)", "") for t in types}
        if "HE" in codes:
            entry["he"] = True
        if "NRAD" in codes:
            entry["nrad"] = True
        assoc = [a for a in split_list(row.get("ASSOC", [""])[0]) if re.match(r"^(SNR|PWN|GC|EXGAL|OC):", a)]
        if assoc:
            entry["assoc"] = assoc
        pb = number(row, "PB")
        if pb is not None and pb > 0:
            entry["pb"] = significant(pb, 12)
            companion = split_list(row.get("BINCOMP", [""])[0])
            if companion:
                entry["companion"] = companion[0]
            entry.update(binary_orbit(row))
        glitches = number(row, "NGLT")
        if glitches:
            entry["glitches"] = int(glitches)
        for label, key in (("MAGINC", "alpha"), ("IMPANG", "beta"), ("W50", "w50"), ("W10", "w10")):
            value = number(row, label)
            if value is not None and (key in ("alpha", "beta") or value > 0):
                entry[key] = value
        if jname in TORUS_AXES:
            entry["axis"] = list(TORUS_AXES[jname])
        if famous:
            entry["note"] = famous[2]
        methods[method] = methods.get(method, 0) + 1
        kinds[entry["kind"]] = kinds.get(entry["kind"], 0) + 1
        out.append(((famous[0] if famous else len(NOTABLE), jname), entry))
    out.sort(key=lambda item: item[0])
    missing = [name for name in notable if not any(f"PSR {name}" in e["names"] for _, e in out)]
    if missing:
        raise SystemExit(f"Notable pulsars missing from the catalogue: {missing}")
    pulsars = [entry for _, entry in out]
    slowest = max(pulsars, key=lambda e: 1 / e["f0"])
    fastest = max(pulsars, key=lambda e: e["f0"])
    print(f"ATNF {version}: {len(rows)} pulsars, {len(pulsars)} placed; skipped {skipped}")
    print(f"distances {methods}; kinds {kinds}")
    print(f"fastest {fastest['names'][0]} {fastest['f0']:.2f} Hz; slowest {slowest['names'][0]} {1 / slowest['f0']:.1f} s")
    print(f"torus axes {sum('axis' in e for e in pulsars)} of {len(TORUS_AXES)} placed; "
          f"W10 {sum('w10' in e for e in pulsars)}, W50 {sum('w50' in e for e in pulsars)}; alpha+beta+W10 {sum('alpha' in e and 'beta' in e and 'w10' in e for e in pulsars)}")
    print(f"binary orbits {sum('a1' in e for e in pulsars)} of {sum('pb' in e for e in pulsars)} binaries; epoch {sum('t0' in e for e in pulsars)}, "
          f"pbdot {sum('pbdot' in e for e in pulsars)}, omdot {sum('omdot' in e for e in pulsars)}, inclination {sum('kin' in e or 'sini' in e for e in pulsars)}, "
          f"node {sum('kom' in e for e in pulsars)}, m2 {sum('m2' in e for e in pulsars)}")
    return {
        "meta": {
            "source": "ATNF Pulsar Catalogue",
            "version": version,
            "url": "https://www.atnf.csiro.au/research/pulsar/psrcat/",
            "reference": "Manchester, R. N., Hobbs, G. B., Teoh, A. & Hobbs, M. 2005, AJ 129, 1993",
            "retrieved": datetime.date.fromtimestamp((CACHE / "psrcat_pkg.tar.gz").stat().st_mtime).isoformat(),
            "sha256": hashlib.sha256(package).hexdigest(),
            "catalogued": len(rows),
            "skipped": skipped,
            "units": "p: heliocentric pc, engine axes; d, lo, hi: pc; f0: Hz; f1: Hz/s; dm: pc/cm^3; px, pxe: mas; pb: days; alpha, beta: deg; w50, w10: ms; axis: [position angle, angle to line of sight] deg; orbit (binary_orbit): a1 lt-s, om, kin, kom deg, t0 MJD, pbdot s/s, omdot deg/yr, m2 solar masses",
            "axes": "Ng & Romani 2008, ApJ 673, 411, Table 2 (X-ray torus fits)",
        },
        "pulsars": pulsars,
    }


def main() -> None:
    data = build("--refresh" in sys.argv)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8", newline="\n")
    print(f"wrote {OUT.relative_to(ROOT)} ({OUT.stat().st_size / 1024:.0f} kB)")


if __name__ == "__main__":
    main()
