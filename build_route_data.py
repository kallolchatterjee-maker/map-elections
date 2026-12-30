"""Build the scroll-map route and daily milestones from the Yatra itinerary."""

from __future__ import annotations

import json
import math
import re
import time
import urllib.error
import urllib.request
from pathlib import Path

import numpy as np
from pyproj import Transformer
from shapely import transform
from shapely.geometry import LineString, MultiPolygon, Polygon, shape
from shapely.ops import unary_union
from shapely.validation import make_valid

ROOT = Path(__file__).resolve().parent
ITINERARY = ROOT / "Scroll-Driven SVG Map Animation with GSAP _ Codrops_files" / "6.md"
AC_GEOJSON = ROOT / "data" / "up_ac_2008.geojson"
OUT_JSON = ROOT / "data" / "up_route.json"
OUT_JS = ROOT / "data" / "up_route.js"
OSRM_URL = "https://router.project-osrm.org/route/v1/driving"
# OSRM `driving` profile: Dijkstra-based contraction-hierarchy routing over the
# full OSM drivable network, including minor/residential/unclassified roads.
# The convoy cursor (.dot-end) follows this computed path via MotionPathPlugin.
OSRM_DELAY_SECONDS = 1.0
VIEWBOX = 1500.0
MARGIN = 80.0
# Keep route geometry close to the full OSRM polyline (minor OSM roads included
# by the OSRM `driving` profile). Low tolerance = more points, fuller route.
ROUTE_SIMPLIFY_TOLERANCE = 0.02

ZONES = [
    ("Paschim", "पश्चिम क्षेत्र"),
    ("Braj", "ब्रज क्षेत्र"),
    ("Awadh", "अवध क्षेत्र"),
    ("Kanpur", "कानपुर-बुन्देलखण्ड क्षेत्र"),
    ("Gorakhpur", "गोरखपुर क्षेत्र"),
    ("Kashi", "काशी क्षेत्र"),
]

# The Paschim table names places but omits constituency numbers. These stops
# follow the itinerary's place-to-constituency associations in the map data.
PASCHIM_STOPS = [
    [1, 3], [3, 9, 10], [10, 12, 13, 14, 15, 45],
    [45, 22, 23, 21, 24, 20], [20, 26, 36, 35, 37],
    [37, 28, 29, 30, 31], [31, 33, 32, 111, 42],
    [42, 40, 39, 60, 46, 49, 48, 47], [44, 51, 52, 53],
    [53, 55, 56], [56, 54, 57, 58, 59, 64], [64, 70, 69, 65],
]


def parse_itinerary():
    days = []
    section = None
    heading_re = re.compile(r"##\s+(\d+)\.\s+")
    day_re = re.compile(r"\*\*(\d{2})\*\*")
    stop_re = re.compile(r"(?<![\d.])(\d{1,3})\.\s")

    for line in ITINERARY.read_text(encoding="utf-8").splitlines():
        heading = heading_re.match(line)
        if heading:
            section = int(heading.group(1))
            continue
        if section is None or not line.lstrip().startswith("|"):
            continue

        cells = re.split(r"(?<!\\)\|", line)
        if len(cells) < 6:
            continue
        day_match = day_re.search(cells[1])
        if not day_match:
            continue

        stops = [int(value) for value in stop_re.findall(cells[4])]
        days.append({
            "section": section,
            "day": int(day_match.group(1)),
            "date": cells[2].strip(),
            "stops": stops,
        })

    expected_days = [12, 13, 14, 13, 13, 13]
    actual_days = [sum(day["section"] == i for day in days) for i in range(1, 7)]
    if actual_days != expected_days:
        raise ValueError(f"Unexpected itinerary day counts: {actual_days}")

    west = [day for day in days if day["section"] == 1]
    for day, stops in zip(west, PASCHIM_STOPS):
        day["stops"] = stops
    if any(not day["stops"] for day in days):
        raise ValueError("An itinerary day has no mapped constituency stops")
    return days


def build_projection():
    geojson = json.loads(AC_GEOJSON.read_text(encoding="utf-8"))
    to_utm = Transformer.from_crs("EPSG:4326", "EPSG:32643", always_xy=True)
    to_wgs84 = Transformer.from_crs("EPSG:32643", "EPSG:4326", always_xy=True)

    def project_geometry(coords):
        return np.column_stack(to_utm.transform(coords[:, 0], coords[:, 1]))

    geometries = {}
    for feature in geojson["features"]:
        ac_no = int(feature["properties"]["no"])
        if ac_no in geometries:
            raise ValueError(f"Duplicate AC polygon {ac_no}")
        geometry = shape(feature["geometry"])
        if not geometry.is_valid:
            geometry = make_valid(geometry)
        if geometry.is_empty:
            raise ValueError(f"AC {ac_no} polygon is empty")
        if isinstance(geometry, (Polygon, MultiPolygon)) and geometry.area < 1e-8:
            geometry = Polygon()
        geometries[ac_no] = transform(geometry, project_geometry)

    if len(geometries) != 403:
        raise ValueError(f"Expected 403 AC polygons, got {len(geometries)}")

    bounds = unary_union(list(geometries.values())).bounds
    minx, miny, maxx, maxy = bounds
    scale = (VIEWBOX - 2 * MARGIN) / max(maxx - minx, maxy - miny)
    center_x, center_y = (minx + maxx) / 2, (miny + maxy) / 2
    centers = {}
    for ac_no, geometry in geometries.items():
        point = geometry.representative_point()
        centers[ac_no] = to_wgs84.transform(point.x, point.y)

    def to_viewbox(lon, lat):
        x, y = to_utm.transform(lon, lat)
        return [
            round(VIEWBOX / 2 + (x - center_x) * scale, 2),
            round(VIEWBOX / 2 - (y - center_y) * scale, 2),
        ]

    return centers, to_viewbox


def request_osrm(coordinates, zone):
    coord_path = ";".join(f"{lon:.6f},{lat:.6f}" for lon, lat in coordinates)
    url = f"{OSRM_URL}/{coord_path}?steps=true&overview=false&geometries=geojson&alternatives=false"
    # overview=false returns full per-step road geometry (not a simplified overview
    # polyline), so the drawn route preserves the minor-road detail OSRM computes.
    request = urllib.request.Request(
        url,
        headers={"User-Agent": "Map-Elections itinerary route builder"},
    )

    for attempt in range(3):
        try:
            with urllib.request.urlopen(request, timeout=90) as response:
                data = json.loads(response.read().decode("utf-8"))
        except urllib.error.HTTPError as error:
            if error.code not in (429, 502, 503, 504) or attempt == 2:
                raise RuntimeError(f"OSRM request for {zone} failed with HTTP {error.code}") from error
            time.sleep(2 ** attempt)
            continue
        except (urllib.error.URLError, TimeoutError) as error:
            if attempt == 2:
                raise RuntimeError(f"OSRM request for {zone} failed: {error}") from error
            time.sleep(2 ** attempt)
            continue

        if data.get("code") != "Ok" or not data.get("routes"):
            raise RuntimeError(f"OSRM could not route {zone}: {data.get('message', data.get('code'))}")
        return data

    raise RuntimeError(f"OSRM request for {zone} failed after retries")


def region_stops(zone_days):
    stops = []
    day_indexes = []
    for day in zone_days:
        first = None
        last = None
        for ac_no in day["stops"]:
            if not stops or stops[-1] != ac_no:
                stops.append(ac_no)
            index = len(stops) - 1
            if first is None:
                first = index
            last = index
        day_indexes.append((first, last))
    return stops, day_indexes


def build_region_route(zone, zone_hi, zone_days, ac_coordinates, to_viewbox, offset):
    stops, day_indexes = region_stops(zone_days)
    if len(stops) < 2:
        raise ValueError(f"{zone} needs at least two unique route stops")
    missing = sorted(set(stops) - ac_coordinates.keys())
    if missing:
        raise ValueError(f"{zone} itinerary references unknown AC numbers: {missing}")

    response = request_osrm([ac_coordinates[ac_no] for ac_no in stops], zone)
    route = response["routes"][0]
    legs = route.get("legs", [])
    if len(legs) != len(stops) - 1:
        raise ValueError(f"OSRM returned {len(legs)} legs for {zone}, expected {len(stops) - 1}")

    path = []
    length = 0.0
    waypoint_lengths = [0.0]
    previous = None
    for leg in legs:
        leg_points = [
            to_viewbox(*coord)
            for step in leg.get("steps", [])
            for coord in step.get("geometry", {}).get("coordinates", [])
        ]
        if leg.get("distance", 0) > 0 and len(leg_points) < 2:
            raise ValueError(f"OSRM returned an empty road geometry for {zone}")
        if len(leg_points) > 2:
            leg_points = [
                [round(x, 2), round(y, 2)]
                for x, y in LineString(leg_points).simplify(
                    ROUTE_SIMPLIFY_TOLERANCE, preserve_topology=False
                ).coords
            ]
        for point in leg_points:
            if previous is None:
                path.append(point)
                previous = point
            else:
                segment = math.dist(previous, point)
                if segment > 0.001:
                    length += segment
                    path.append(point)
                    previous = point
        waypoint_lengths.append(round(length, 2))

    if len(path) < 2:
        raise ValueError(f"OSRM route for {zone} contains fewer than two map points")

    days = []
    for day, (first, last) in zip(zone_days, day_indexes):
        days.append({
            "zone": zone,
            "zone_hi": zone_hi,
            "day": day["day"],
            "date": day["date"],
            "start_lens": round(offset + waypoint_lengths[first], 2),
            "end_lens": round(offset + waypoint_lengths[last], 2),
            "stops": day["stops"],
        })

    return {
        "name": zone,
        "hi": zone_hi,
        "path": path,
        "length": round(length, 2),
        "distance_km": round(route["distance"] / 1000, 1),
        "duration_hours": round(route["duration"] / 3600, 1),
        "data_version": response.get("data_version"),
    }, days, stops


def build_route():
    ac_coordinates, to_viewbox = build_projection()
    itinerary = parse_itinerary()
    regions = []
    route_days = []
    zone_stops = {}
    keyframes = [{
        "type": "overview", "zone": None, "key": "overview",
        "cx": 750.0, "cy": 750.0, "badge": "अवलोकन · Overview",
        "detailed_idx": 0,
    }]
    route_lens = [0.0]
    length = 0.0

    for index, (zone, zone_hi) in enumerate(ZONES):
        if index:
            time.sleep(OSRM_DELAY_SECONDS)
        zone_days = [day for day in itinerary if day["section"] == index + 1]
        region, days, _ = build_region_route(
            zone, zone_hi, zone_days, ac_coordinates, to_viewbox, length
        )
        regions.append(region)
        route_days.extend(days)
        zone_stops[zone] = [ac_no for day in zone_days for ac_no in day["stops"]]
        cx, cy = region["path"][0]
        keyframes.append({
            "type": "zone", "zone": zone, "key": f"zone:{zone}",
            "cx": cx, "cy": cy, "badge": f"{zone_hi} · यात्रा",
        })
        route_lens.append(round(length, 2))
        length += region["length"]

    route_lens.append(round(length, 2))
    keyframes.append({
        "type": "outro", "zone": None, "key": "outro",
        "cx": 750.0, "cy": 750.0, "badge": "सारांश · Summary",
        "detailed_idx": 0,
    })
    if len(route_lens) != len(keyframes) or any(a > b for a, b in zip(route_lens, route_lens[1:])):
        raise ValueError("Route chapter milestones do not align with the six regions")

    return {
        "zone_order": [name for name, _ in ZONES],
        "zone_hi": dict(ZONES),
        "zone_ac_stops": zone_stops,
        "regions": regions,
        "days": route_days,
        "keyframes": keyframes,
        "route_lens": route_lens,
        "route_total": round(length, 2),
        "routing": {
            "engine": "OSRM",
            "profile": "driving",
            "service": OSRM_URL,
            "attribution": "© OpenStreetMap contributors",
        },
    }


if __name__ == "__main__":
    data = build_route()
    OUT_JSON.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    OUT_JS.write_text("window.UP_ROUTE=" + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
    point_count = sum(len(region["path"]) for region in data["regions"])
    print(f"Built {len(data['days'])} daily milestones across {len(data['regions'])} regional routes ({point_count} points).")
