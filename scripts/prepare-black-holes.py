"""Build the black-hole catalogue for the star map (standard library only).

  python scripts/prepare-black-holes.py            # use the cached S-star table
  python scripts/prepare-black-holes.py --refresh  # download it again

Writes public/deep/black-holes.json:
  * Sagittarius A*: mass and distance from the GRAVITY Collaboration 2022 (A&A 657, L12;
    stellar orbits measured with interferometric astrometry), radio position from Reid &
    Brunthaler 2004 (ApJ 616, 872), ring size from the Event Horizon Telescope 2022 (ApJL 930, L12).
  * M87*: mass, distance and ring size from the Event Horizon Telescope 2019 (ApJL 875, L1 and L6),
    VLBI position from the ICRF3 (Charlot et al. 2020).
  * The S-stars' orbital elements around Sagittarius A*: Gillessen et al. 2017 (ApJ 837, 30),
    Table 3, from the VizieR mirror at the CfA. Angles are as published (sky-plane convention:
    Omega east of north, i > 90 deg clockwise on the sky, z away from us); the app converts them.
  * Stellar-mass black holes with a star in orbit: Gaia BH1 (El-Badry et al. 2023, MNRAS 518,
    1057, Table 1), Gaia BH2 (El-Badry et al. 2023, MNRAS 521, 4323, Table 2), Gaia BH3 (Gaia
    Collaboration, Panuzzo et al. 2024, A&A 686, L2, Table 2, combined solution) and Cygnus X-1
    (Miller-Jones et al. 2021, Science 371, 1046). Positions are Gaia DR3's (epoch 2016.0, VizieR
    I/355/gaiadr3). Orbits are the companion star's relative to the black hole, in the same
    sky-plane convention; the separation comes from Kepler's third law with the published masses
    and period (it matches the papers' semi-major axes).

The black holes are drawn at the centre of their host as the star map draws it (the Milky Way
model's centre, M 87's catalogued position); the measured distances are kept here and shown.
"""
from __future__ import annotations

import json
import sys
import urllib.parse
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import deep_sky_sources as sources  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public" / "deep" / "black-holes.json"


def hms(h: float, m: float, s: float) -> float:
    return (h + m / 60 + s / 3600) * 15


def dms(sign: int, d: float, m: float, s: float) -> float:
    return sign * (d + m / 60 + s / 3600)


BLACK_HOLES = [
    {
        "id": "sgr-a",
        "names": ["Sagittarius A*", "Sgr A*", "Sgr A star"],
        "host": "milky-way",
        "raDeg": round(hms(17, 45, 40.0409), 7),
        "decDeg": round(dms(-1, 29, 0, 28.118), 7),
        "positionRef": "2004ApJ...616..872R",
        "massSolar": 4.297e6,
        "massErrorSolar": 0.042e6,
        "distancePc": 8277,
        "distanceErrorPc": 34,
        "massRef": "2022A&A...657L..12G",
        "massMethod": "Orbits of the S-stars (VLT GRAVITY, NACO, SINFONI)",
        "ringUas": 51.8,
        "ringErrorUas": 2.3,
        "imageRef": "2022ApJ...930L..12E",
        "imageUrl": "https://eventhorizontelescope.org/blog/astronomers-reveal-first-image-black-hole-heart-our-galaxy",
        "imageYear": 2022,
    },
    {
        "id": "m87",
        "names": ["M87*", "M87 black hole", "Virgo A*"],
        "host": "M 87",
        "raDeg": round(hms(12, 30, 49.42338), 7),
        "decDeg": round(dms(1, 12, 23, 28.0437), 7),
        "positionRef": "2020A&A...644A.159C",
        "massSolar": 6.5e9,
        "massErrorSolar": 0.7e9,
        "distancePc": 16.8e6,
        "distanceErrorPc": 0.8e6,
        "massRef": "2019ApJ...875L...6E",
        "massMethod": "Size of its ring in the Event Horizon Telescope image",
        "ringUas": 42,
        "ringErrorUas": 3,
        "imageRef": "2019ApJ...875L...1E",
        "imageUrl": "https://eventhorizontelescope.org/press-release-april-10-2019-astronomers-capture-first-image-black-hole",
        "imageYear": 2019,
    },
]


# M87's jet on the sky: position angle about 288 deg (west-northwest) and 17 deg from our line of
# sight, approaching (Walker et al. 2018, ApJ 855, 128).
BLACK_HOLES[1]["jet"] = {"positionAngleDeg": 288, "inclinationDeg": 17, "ref": "2018ApJ...855..128W"}

GAIA_DR3_REF = "2023A&A...674A...1G"
DAY_PER_YEAR = 365.25

# Measured values as printed in each paper; tPeriJd is the companion's periastron (JD).
STELLAR = [
    {
        "id": "gaia-bh1", "names": ["Gaia BH1", "Gaia DR3 4373465352415301632"], "gaia": "4373465352415301632",
        "massSolar": 9.62, "massErrorSolar": 0.18, "distancePc": 477, "distanceErrorPc": 4, "ref": "2023MNRAS.518.1057E",
        "companion": {"name": "Gaia BH1's companion", "kind": "Sun-like star (G dwarf)", "massSolar": 0.93,
                      "temperatureK": 5850, "radiusSolar": 0.99},
        "orbit": {"periodDays": 185.59, "e": 0.451, "iDeg": 126.6, "nodeDeg": 97.8, "periDeg": 12.8, "tPeriJd": 2457389.0 - 1.1},
    },
    {
        "id": "gaia-bh2", "names": ["Gaia BH2", "Gaia DR3 5870569352746779008"], "gaia": "5870569352746779008",
        "massSolar": 8.94, "massErrorSolar": 0.34, "distancePc": 1160, "distanceErrorPc": 20, "ref": "2023MNRAS.521.4323E",
        "companion": {"name": "Gaia BH2's companion", "kind": "red giant", "massSolar": 1.07,
                      "temperatureK": 4604, "radiusSolar": 7.77},
        "orbit": {"periodDays": 1276.7, "e": 0.5176, "iDeg": 34.87, "nodeDeg": 266.9, "periDeg": 130.9, "tPeriJd": 2457389.0 + 49.3},
    },
    {
        # The paper quotes 590 pc without an uncertainty.
        "id": "gaia-bh3", "names": ["Gaia BH3", "Gaia DR3 4318465066420528000"], "gaia": "4318465066420528000",
        "massSolar": 32.70, "massErrorSolar": 0.82, "distancePc": 590, "distanceErrorPc": None, "ref": "2024A&A...686L...2G",
        "companion": {"name": "Gaia BH3's companion", "kind": "very metal-poor giant", "massSolar": 0.76,
                      "temperatureK": 5212, "radiusSolar": 4.936},
        "orbit": {"periodDays": 4253.1, "e": 0.7291, "iDeg": 110.580, "nodeDeg": 136.236, "periDeg": 77.34, "tPeriJd": 2458177.39},
    },
    {
        # i = 180 - 27.51 deg: the radio astrometry shows the orbit clockwise on the sky. The
        # period is the optical ephemeris's; no periastron time is used here (e = 0.019), so the
        # app does not claim where along the orbit the stars are.
        "id": "cyg-x-1", "names": ["Cygnus X-1", "Cyg X-1", "HDE 226868"], "gaia": "2059383668236814720",
        "massSolar": 21.2, "massErrorSolar": 2.2, "distancePc": 2220, "distanceErrorPc": 180, "ref": "2021Sci...371.1046M",
        "companion": {"name": "HDE 226868", "kind": "blue supergiant (O9.7 Iab)", "massSolar": 40.6,
                      "temperatureK": 31100, "radiusSolar": 22.3, "replacesHip": 98298},
        "orbit": {"periodDays": 5.599829, "e": 0.0189, "iDeg": 180 - 27.51, "nodeDeg": 64.0, "periDeg": 306.6, "tPeriJd": None},
    },
]

METHOD = {
    "gaia-bh1": "Gaia astrometric orbit of its companion star, with radial velocities",
    "gaia-bh2": "Gaia astrometric orbit of its companion star, with radial velocities",
    "gaia-bh3": "Gaia astrometric orbit of its companion star, with radial velocities",
    "cyg-x-1": "Its companion's orbit and light curve, at its radio-parallax distance",
}


def gaia_row(source: str, refresh: bool) -> dict[str, str]:
    """One Gaia DR3 source (position at epoch 2016.0, G, BP-RP) from VizieR I/355/gaiadr3."""
    params = {"-source": "I/355/gaiadr3", "-out": "Source,RA_ICRS,DE_ICRS,Gmag,BP-RP", "-oc.form": "dec", "Source": source}
    text = sources.cached(f"gaia-dr3-{source}.tsv", refresh,
                          lambda: sources.fetch(sources.VIZIER + "?" + urllib.parse.urlencode(params))).decode("utf-8", "replace")
    lines = [line for line in text.splitlines() if line and not line.startswith("#")]
    if len(lines) < 4:
        raise RuntimeError(f"Gaia DR3 {source} not found; delete the cached gaia-dr3-{source}.tsv and retry.")
    header, cells = lines[0].split("\t"), lines[3].split("\t")
    row = {key: value.strip() for key, value in zip(header, cells)}
    if row.get("Source") != source:
        raise RuntimeError(f"VizieR returned {row.get('Source')} for Gaia DR3 {source}.")
    return row


def visual_from_gaia(g: float, bp_rp: float) -> float:
    """V from Gaia G and BP-RP (Riello et al. 2021, Table C2: G - V polynomial)."""
    return g - (-0.02704 + 0.01424 * bp_rp - 0.2156 * bp_rp ** 2 + 0.01426 * bp_rp ** 3)


def stellar_black_holes(refresh: bool) -> list[dict]:
    holes = []
    for spec in STELLAR:
        row = gaia_row(spec["gaia"], refresh)
        orbit = dict(spec["orbit"])
        total = spec["massSolar"] + spec["companion"]["massSolar"]
        # Kepler's third law: a (AU)^3 = M (solar masses) P (years)^2.
        orbit["aAu"] = round((total * (orbit["periodDays"] / DAY_PER_YEAR) ** 2) ** (1 / 3), 4)
        companion = dict(spec["companion"])
        companion["apparentV"] = round(visual_from_gaia(float(row["Gmag"]), float(row["BP-RP"])), 2)
        holes.append({
            "id": spec["id"], "kind": "stellar", "names": spec["names"], "host": "milky-way",
            "raDeg": float(row["RA_ICRS"]), "decDeg": float(row["DE_ICRS"]), "positionRef": GAIA_DR3_REF,
            "massSolar": spec["massSolar"], "massErrorSolar": spec["massErrorSolar"],
            "distancePc": spec["distancePc"], "distanceErrorPc": spec["distanceErrorPc"],
            "massRef": spec["ref"], "massMethod": METHOD[spec["id"]],
            "companion": companion, "orbit": orbit, "orbitRef": spec["ref"],
            # Gaia BH1-3 are dormant (no X-rays): nothing falls in. Cygnus X-1 is an X-ray binary.
            "accreting": spec["id"] == "cyg-x-1",
        })
    return holes


def number(value: str) -> float | None:
    try:
        return float(value)
    except ValueError:
        return None


def s_stars(refresh: bool) -> list[dict]:
    stars = []
    for row in sources.vizier_rows("sstars", refresh):
        values = {key: number(row[key]) for key in ("a", "e", "i", "Omega", "w", "Tp", "Per", "Kmag")}
        if any(value is None for value in values.values()) or not row["Star"]:
            continue
        if not (0 <= values["e"] < 1 and values["a"] > 0 and values["Per"] > 0):
            continue
        stars.append({
            "name": row["Star"].strip(),
            "aArcsec": values["a"], "e": values["e"], "iDeg": values["i"],
            "nodeDeg": values["Omega"], "periDeg": values["w"],
            "tPeriYear": values["Tp"], "periodYear": values["Per"],
            # Gillessen et al.: "e" early type (young B stars), "l" late type (old giants).
            "type": "early" if row["SpT"].strip() == "e" else "late" if row["SpT"].strip() == "l" else "unknown",
            "kMag": values["Kmag"],
        })
    if len(stars) < 30:
        raise RuntimeError(f"Expected about 40 S-star orbits, got {len(stars)}.")
    return stars


def main() -> None:
    refresh = "--refresh" in sys.argv
    stars = s_stars(refresh)
    # Both supermassive black holes are fed (faintly): their glowing gas is what the EHT imaged.
    holes = [{"kind": "supermassive", "accreting": True, **hole} for hole in BLACK_HOLES] + stellar_black_holes(refresh)
    catalogue = {
        "meta": {
            "sources": [
                "GRAVITY Collaboration (Abuter et al.) 2022, A&A 657, L12: mass of and distance to Sagittarius A*",
                "Reid & Brunthaler 2004, ApJ 616, 872: radio position of Sagittarius A*",
                "Event Horizon Telescope Collaboration 2022, ApJL 930, L12: Sagittarius A* ring",
                "Event Horizon Telescope Collaboration 2019, ApJL 875, L1 and L6: M87* ring, mass and distance",
                "Charlot et al. 2020, A&A 644, A159 (ICRF3): radio position of M87*",
                "Gillessen et al. 2017, ApJ 837, 30 (VizieR J/ApJ/837/30): S-star orbits",
                "Walker et al. 2018, ApJ 855, 128: direction of M87's jet",
                "El-Badry et al. 2023, MNRAS 518, 1057: Gaia BH1",
                "El-Badry et al. 2023, MNRAS 521, 4323: Gaia BH2",
                "Gaia Collaboration (Panuzzo et al.) 2024, A&A 686, L2: Gaia BH3",
                "Miller-Jones et al. 2021, Science 371, 1046: Cygnus X-1",
                "Gaia Collaboration (Vallenari et al.) 2023, A&A 674, A1 (VizieR I/355/gaiadr3): positions of the stellar-mass black holes",
                "Riello et al. 2021, A&A 649, A3: V from Gaia G and BP-RP",
            ],
            "sStarRef": "2017ApJ...837...30G",
            # Epochs are Julian years (JD 2451545.0 at 2000.0).
            "epochs": "Julian years",
        },
        "blackHoles": holes,
        "sStars": stars,
    }
    OUT.write_text(json.dumps(catalogue, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"Wrote {OUT.relative_to(ROOT)}: {len(holes)} black holes, {len(stars)} S-star orbits.")


if __name__ == "__main__":
    main()
