"""Build compact web-map data for Uttar Pradesh from official-style inputs.

Pipeline (spec section 6):
  1. Read AC metadata workbook -> 403 unique AC numbers, zila, zone.
  2. Join 2022 AC-wise results on AC No (winner party + margin as % of valid votes).
  3. Join AC polygons on AC No, repair geometries, reproject to EPSG:32643 (UTM 43N).
  4. Dissolve ACs by Zila and by Zone to derive boundaries; simplify for web.
  5. Emit data/up_map_data.json consumed by index.html / js/app.js.

Inputs:
  - Scroll-Driven SVG Map Animation with GSAP _ Codrops_files/UP_Metadata_25thDec26.xlsx
  - data/up_ac_2008.geojson    (post-2008 delimitation AC polygons, 403 features, properties.no)
  - data/up_ae2022_results.json (2022 UP assembly results, keyed by AC No)
"""

from __future__ import annotations

import json
import math
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
import openpyxl
from pyproj import Transformer
from shapely.geometry import LineString, MultiLineString, MultiPolygon, Polygon, shape
from shapely import transform
from shapely.ops import unary_union
from shapely.validation import make_valid

ROOT = Path(__file__).resolve().parent
META_XLSX = ROOT / "Scroll-Driven SVG Map Animation with GSAP _ Codrops_files" / "UP_Metadata_25thDec26.xlsx"
AC_GEOJSON = ROOT / "data" / "up_ac_2008.geojson"
RESULTS_JSON = ROOT / "data" / "up_ae2022_results.json"
OUT_JSON = ROOT / "data" / "up_map_data.json"

VIEWBOX = 1500.0
MARGIN = 80.0

ZONE_HINDI = {
    "Paschim": "पश्चिम",
    "Braj": "ब्रज",
    "Awadh": "अवध",
    "Kanpur": "कानपुर-बुन्देलखण्ड",
    "Gorakhpur": "गोरखपुर",
    "Kashi": "काशी",
}
ZONE_ORDER = ["Paschim", "Braj", "Awadh", "Kanpur", "Gorakhpur", "Kashi"]
ZONE_CHECKS = {"Paschim": 71, "Braj": 65, "Awadh": 82, "Kanpur": 52, "Gorakhpur": 62, "Kashi": 71}

# Fixed party palette. Hue = party, shade = winning margin (% of valid votes).
# BJP saffron leads the brand; other parties get distinct, colour-blind-friendlier hues.
PARTIES = {
    "BJP": {"name": "Bharatiya Janata Party", "hi": "भारतीय जनता पार्टी", "base": "#F47C20", "dark": "#B84A09", "light": "#FFD9B8"},
    "SP": {"name": "Samajwadi Party", "hi": "समाजवादी पार्टी", "base": "#D6313B", "dark": "#8E141D", "light": "#F8C8CB"},
    "BSP": {"name": "Bahujan Samaj Party", "hi": "बहुजन समाज पार्टी", "base": "#2463A6", "dark": "#123B6B", "light": "#C5DDF2"},
    "INC": {"name": "Indian National Congress", "hi": "भारतीय राष्ट्रीय कांग्रेस", "base": "#2A9D5C", "dark": "#14653A", "light": "#C8EBD7"},
    "RLD": {"name": "Rashtriya Lok Dal", "hi": "राष्ट्रीय लोक दल", "base": "#17A398", "dark": "#0B625C", "light": "#C5ECE8"},
    "ADAL": {"name": "Apna Dal (Sonelal)", "hi": "अपना दल (सोनेलाल)", "base": "#8E5BB5", "dark": "#5B2F80", "light": "#E2D3F0"},
    "SBSP": {"name": "Suheldev Bharatiya Samaj Party", "hi": "सुहेलदेव भारतीय समाज पार्टी", "base": "#C7779B", "dark": "#8A3C61", "light": "#F5D9E6"},
    "NINSHAD": {"name": "Nishad Party", "hi": "निषाद पार्टी", "base": "#7A8B28", "dark": "#4B5711", "light": "#E2E8BE"},
    "JDL": {"name": "Jan Adhikar Party", "hi": "जन अधिकार पार्टी", "base": "#607D8B", "dark": "#37474F", "light": "#D7E1E6"},
    "OTHER": {"name": "Other", "hi": "अन्य", "base": "#9E9E9E", "dark": "#5F5F5F", "light": "#E8E8E8"},
}


def hex_to_rgb(h: str) -> tuple[int, int, int]:
    h = h.lstrip("#")
    return tuple(int(h[i : i + 2], 16) for i in (0, 2, 4))


def rgb_to_hex(c: tuple[float, float, float]) -> str:
    return "#" + "".join(f"{max(0, min(255, round(v))):02X}" for v in c)


def margin_shades(light: str, base: str, dark: str) -> list[str]:
    """Four shades for margin bands: <5, 5-10, 10-20, 20+."""
    l = hex_to_rgb(light)
    b = hex_to_rgb(base)
    d = hex_to_rgb(dark)
    mix = lambda a, t: tuple(x + (y - x) * t for x, y in zip(a, b))
    mix2 = lambda a, t: tuple(x + (y - x) * t for x, y in zip(a, d))
    return [
        rgb_to_hex(mix(l, 0.25)),
        rgb_to_hex(l),
        rgb_to_hex(b),
        rgb_to_hex(mix2(b, 0.55)),
    ]


def band(mp: float) -> int:
    if mp < 5:
        return 0
    if mp < 10:
        return 1
    if mp < 20:
        return 2
    return 3


def geom_to_path(geom, decimals: int = 1) -> str:
    """Convert a (Multi)Polygon or (Multi)LineString to an SVG path string."""
    if geom is None or geom.is_empty:
        return ""
    if isinstance(geom, (Polygon, MultiPolygon)):
        polys = [geom] if isinstance(geom, Polygon) else list(geom.geoms)
        parts = []
        for poly in polys:
            for ring in [poly.exterior, *poly.interiors]:
                pts = list(ring.coords)
                if len(pts) < 4:
                    continue
                fmt = lambda p: f"{round(p[0], decimals):g} {round(p[1], decimals):g}"
                parts.append("M" + fmt(pts[0]) + "L" + "L".join(fmt(p) for p in pts[1:]) + "Z")
        return "".join(parts)
    if isinstance(geom, (LineString, MultiLineString)):
        lines = [geom] if isinstance(geom, LineString) else list(geom.geoms)
        fmt = lambda p: f"{round(p[0], decimals):g} {round(p[1], decimals):g}"
        return "".join("M" + "L".join(fmt(p) for p in line.coords) for line in lines if len(line.coords) >= 2)
    return ""


def repair(g):
    if not g.is_valid:
        g = make_valid(g)
    if g.is_empty:
        return g
    if isinstance(g, (Polygon, MultiPolygon)):
        # Drop tiny slivers introduced by boundary generalisation
        if g.area < 1e-8:
            return Polygon()
    return g


def main():
    # 1. Metadata
    wb = openpyxl.load_workbook(META_XLSX, data_only=True)
    rows = list(wb.active.iter_rows(values_only=True))[1:]
    meta = {}
    for state, ac_no, ac_name, zila, admin, ls, zone in rows:
        ac_no = int(ac_no)
        assert ac_no not in meta, f"duplicate AC {ac_no}"
        meta[ac_no] = {
            "no": ac_no,
            "name": str(ac_name).strip(),
            "zila": str(zila).strip(),
            "admin": str(admin).strip(),
            "ls": str(ls).strip(),
            "zone": str(zone).strip(),
        }
    assert len(meta) == 403
    zone_totals = Counter(m["zone"] for m in meta.values())
    assert zone_totals == ZONE_CHECKS, f"zone mismatch: {zone_totals}"
    print("Metadata: 403 unique ACs, zone totals OK")

    # 2. Results
    res_raw = json.loads(RESULTS_JSON.read_text(encoding="utf-8"))["ac"]
    results = {}
    for k, v in res_raw.items():
        ac_no = int(k)
        winner = v["w"]
        mp = float(v.get("mp") or 0.0)
        runner = v["r"]
        top = v["c"][0][3] if v.get("c") else 0
        runner_votes = next((c[3] for c in v.get("c", []) if c[1] == runner), 0)
        results[ac_no] = {
            "party": winner if winner in PARTIES else "OTHER",
            "winner": v["c"][0][0] if v.get("c") else "",
            "votes": top,
            "runnerParty": runner,
            "margin": int(v.get("m") or 0),
            "mp": round(mp, 2),
            "band": band(mp),
            "turnout": v.get("t"),
        }
    assert set(results) == set(meta)

    # 3. Geometry: join on AC No, repair, reproject to UTM 43N
    fc = json.loads(AC_GEOJSON.read_text(encoding="utf-8"))
    transformer = Transformer.from_crs("EPSG:4326", "EPSG:32643", always_xy=True)
    to_utm = lambda coords: np.column_stack(transformer.transform(coords[:, 0], coords[:, 1]))
    geoms_utm = {}
    for feat in fc["features"]:
        ac_no = int(feat["properties"]["no"])
        assert ac_no not in geoms_utm, f"duplicate polygon AC {ac_no}"
        g = repair(shape(feat["geometry"]))
        geoms_utm[ac_no] = transform(g, to_utm)
    assert set(geoms_utm) == set(meta), "AC polygon join mismatch"
    print("Geometry: 403 polygons matched once on AC No, reprojected to EPSG:32643")

    all_utm = unary_union(list(geoms_utm.values()))
    minx, miny, maxx, maxy = all_utm.bounds
    # Scale UTM metres -> 1500-unit viewBox, preserving aspect ratio
    span = max(maxx - minx, maxy - miny)
    scale = (VIEWBOX - 2 * MARGIN) / span
    cx_utm, cy_utm = (minx + maxx) / 2, (miny + maxy) / 2
    to_vb = lambda coords: np.column_stack((
        VIEWBOX / 2 + (coords[:, 0] - cx_utm) * scale,
        VIEWBOX / 2 - (coords[:, 1] - cy_utm) * scale,  # flip Y for SVG
    ))

    geoms = {k: transform(g, to_vb).simplify(0.55, preserve_topology=True) for k, g in geoms_utm.items()}
    # Guarantee no empty polygons after simplification
    for k, g in list(geoms.items()):
        if g.is_empty:
            geoms[k] = transform(geoms_utm[k], to_vb)

    # 4. Dissolve by Zila and Zone -> boundaries
    zila_groups = defaultdict(list)
    zone_groups = defaultdict(list)
    for ac_no, m in meta.items():
        zila_groups[(m["zone"], m["zila"])].append(ac_no)
        zone_groups[m["zone"]].append(ac_no)

    def dissolve_lines(keys):
        out = {}
        for key, acs in keys.items():
            u = unary_union([geoms[a] for a in acs])
            boundary = u.boundary.simplify(0.45, preserve_topology=True)
            out["|".join(key) if isinstance(key, tuple) else key] = geom_to_path(boundary)
        return out

    zila_paths = dissolve_lines(zila_groups)
    zone_paths = dissolve_lines(zone_groups)
    state_outline = geom_to_path(unary_union(list(geoms.values())).boundary.simplify(0.45, preserve_topology=True))
    print(f"Dissolved: {len(zone_paths)} zones, {len(zila_paths)} party zilas")

    # 5. AC records (compact arrays to keep JSON small)
    acs = []
    zone_bounds = {}
    for ac_no in sorted(meta):
        m = meta[ac_no]
        r = results[ac_no]
        g = geoms[ac_no]
        minx, miny, maxx, maxy = g.bounds
        rep = g.representative_point()
        acs.append({
            "no": ac_no,
            "n": m["name"],
            "z": m["zila"],
            "a": m["admin"],
            "l": m["ls"],
            "zn": m["zone"],
            "p": r["party"],
            "w": r["winner"],
            "m": r["margin"],
            "mp": r["mp"],
            "b": r["band"],
            "d": geom_to_path(g),
            "c": [round(rep.x, 1), round(rep.y, 1)],
            "bb": [round(minx, 1), round(miny, 1), round(maxx, 1), round(maxy, 1)],
        })
        zb = zone_bounds.setdefault(m["zone"], [1e9, 1e9, -1e9, -1e9])
        zb[0] = min(zb[0], minx)
        zb[1] = min(zb[1], miny)
        zb[2] = max(zb[2], maxx)
        zb[3] = max(zb[3], maxy)

    # Party zila centroids + counts (for zila sweep keyframes)
    zila_info = []
    for (zone, zila), acs_in in sorted(zila_groups.items()):
        g = unary_union([geoms[a] for a in acs_in])
        c = g.representative_point()
        bb = g.bounds
        parties = Counter(results[a]["party"] for a in acs_in)
        zila_info.append({
            "zone": zone,
            "name": zila,
            "count": len(acs_in),
            "acs": sorted(acs_in),
            "c": [round(c.x, 1), round(c.y, 1)],
            "bb": [round(v, 1) for v in bb],
            "top": parties.most_common(1)[0][0],
        })

    zones = []
    for z in ZONE_ORDER:
        acs_in = zone_groups[z]
        bb = zone_bounds[z]
        parties = Counter(results[a]["party"] for a in acs_in)
        zones.append({
            "name": z,
            "hi": ZONE_HINDI[z],
            "acs": len(acs_in),
            "zilas": len({meta[a]["zila"] for a in acs_in}),
            "districts": len({meta[a]["admin"] for a in acs_in}),
            "ls": len({meta[a]["ls"] for a in acs_in}),
            "bb": [round(v, 1) for v in bb],
            "c": [round((bb[0] + bb[2]) / 2, 1), round((bb[1] + bb[3]) / 2, 1)],
            "parties": dict(parties),
            "zilaNames": sorted({meta[a]["zila"] for a in acs_in}),
        })

    palette = {}
    for p, info in PARTIES.items():
        palette[p] = {
            **info,
            "shades": margin_shades(info["light"], info["base"], info["dark"]),
        }

    # Camera journey path (Codrops route echo): overview -> zone centres -> state
    route = [[750.0, 750.0]] + [z["c"] for z in zones] + [[750.0, 750.0]]

    payload = {
        "meta": {
            "state": "Uttar Pradesh",
            "hi": "उत्तर प्रदेश",
            "year": 2022,
            "acCount": 403,
            "zilaCount": len(zila_paths),
            "zoneCount": len(zone_paths),
            "viewBox": VIEWBOX,
            "source": "2022 general election results (not by-election results)",
            "route": route,
        },
        "palette": palette,
        "bands": ["<5%", "5–10%", "10–20%", "20%+"],
        "zones": zones,
        "zilas": zila_info,
        "paths": {
            "state": state_outline,
            "zones": zone_paths,
            "zilas": zila_paths,
        },
        "acs": acs,
    }

    compact = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    OUT_JSON.write_text(compact, encoding="utf-8")
    # JS wrapper so index.html also works when opened directly via file://
    (ROOT / "data" / "up_map_data.js").write_text(f"window.UP_MAP_DATA={compact};\n", encoding="utf-8")
    print(f"Wrote {OUT_JSON} ({OUT_JSON.stat().st_size / 1024:.1f} KB)")
    print("Party totals:", dict(Counter(r["party"] for r in results.values())))
    print("Zone party leads:", {z["name"]: max(z["parties"], key=z["parties"].get) for z in zones})


if __name__ == "__main__":
    main()
