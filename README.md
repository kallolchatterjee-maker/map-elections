# Uttar Pradesh 2022 Election Scroll Map (Phase 2)

Scroll-driven SVG web map built from `election_maps_spec.md` (§7) using the [Codrops "Scroll-Driven SVG Map Animation with GSAP"](https://tympanus.net/Tutorials/ScrollMap/) camera rig described in `map.txt.txt`, with BJP colours, lotus emblem, tricolour branding and bilingual Poppins + Hindi typography.

Open `index.html` directly in a browser (works offline via `data/up_map_data.js`), or serve the folder with `python -m http.server 8000`.

## What's included

- **Pinned SVG camera rig** (`.pov > .camera`, `viewBox="0 0 1500 1500"`), scrubbed by GSAP ScrollTrigger; a saffron journey route is drawn with `DrawSVGPlugin` and traced by a dot via `MotionPathPlugin`, exactly as in the tutorial.
- **Scroll sequence:** UP overview → each of the 6 zones (Paschim, Braj, Awadh, Kanpur, Gorakhpur, Kashi) → its party zilas → full AC list with 2022 results → state summary.
- **All 403 ACs** with real polygon geometry joined on **AC No** (not name), 98 dissolved Party Zila boundaries, 6 dissolved Zone boundaries, and the state outline.
- **Result colour:** hue = 2022 winning party (BJP saffron leads the fixed party palette); shade = winning margin as a share of valid votes in four bands (`<5%`, `5–10%`, `10–20%`, `20%+`). Legend states clearly that these are **2022 general election results, not later by-election results**.
- **Interaction:** hover or tap any AC for number, name, zila, zone, winner, party and margin; zone rail and party-zila chips jump to camera keyframes; AC list supports search and party filter; `←` / `→` step through chapters. Scroll-driven animation runs regardless of the system `prefers-reduced-motion` setting.
- **Branding / typography:** BJP saffron `#F47C20`, tricolour saffron–white–green, deep navy `#0E2B4A`, lotus mark; **Poppins** for Latin/numerals paired with **Noto Sans Devanagari** for Hindi (Poppins itself has no Devanagari glyphs, so this pairing keeps Hindi shaping correct). The colour legend is bilingual.

## Data sources and pipeline

| Input | Source |
|---|---|
| AC metadata (403 rows: AC No, name, zila, district, Lok Sabha, zone) | `Scroll-Driven SVG Map Animation with GSAP _ Codrops_files/UP_Metadata_25thDec26.xlsx` |
| AC polygons (403 features, `properties.no`) | [`india-borders/india-borders.github.io`](https://github.com/india-borders/india-borders.github.io) `data/09/boundaries/2008_ac.json` → `data/up_ac_2008.geojson` |
| 2022 AC-wise results (winner, party, margin votes & % of valid votes) | `data/09/results/up_ae2022.json` → `data/up_ae2022_results.json` |

Run `python build_map_data.py` to regenerate `data/up_map_data.json` and `data/up_map_data.js`:

1. Join metadata and results to AC polygons on **AC No**.
2. Repair invalid geometries (`make_valid`), reproject WGS84 → **EPSG:32643 (UTM 43N)**, scale into the 1500-unit viewBox.
3. Simplify ACs for web (0.55 viewBox units ≈ 285 m) and dissolve by `Zila` and `Zone` to derive boundaries; no slivers, no empty polygons.
4. Emit compact path data, per-AC attributes, zone/zila centroids and camera keyframes.

Run `python build_route_data.py` to regenerate `data/up_route.json` and `data/up_route.js` from the dated routes in `Scroll-Driven SVG Map Animation with GSAP _ Codrops_files/6.md`. The generator sends one ordered waypoint request per region to the public OSRM driving service, converts its OpenStreetMap road geometry into the map viewBox, and keeps each region as a separate path. It lightly simplifies each routed leg for responsive SVG animation while preserving the ordered stop points. It waits between regional requests; internet access is required. Scroll progress follows the routed geometry and the masthead reports the active region/day/date. The Paschim table does not number its stops, so those localities use associated AC representative points before OSRM snaps them to roads. The route follows the fastest drivable OSM roads between those approximate waypoints; it is not a surveyed or official itinerary.

**Checks passed:** 403 unique AC numbers; every polygon matched exactly once; zone AC totals 71 / 65 / 82 / 52 / 62 / 71 = 403; 98 party zilas and 6 zones dissolved; 2022 party totals BJP 255, SP 111, ADAL 12, RLD 8, SBSP 6, NINSHAD 6, INC 2, JDL 2, BSP 1; zero JS errors in desktop and mobile headless-Chrome runs (`python check_web.py`).

## Reuse for other states

`build_map_data.py` is config-driven at the top (`ZONE_HINDI`, `ZONE_ORDER`, `ZONE_CHECKS`, `PARTIES`, input paths). Add the state's metadata workbook, AC GeoJSON keyed by AC No, and 2022 results JSON, then run the same script and point `index.html` at the new data file.

## Open points from the spec

- Official Party Zila / Zone boundaries and Mahanagar cuts are still to be confirmed; current zila/zone outlines are derived by dissolving the AC polygons on the metadata's `Zila` and `Zone` columns.
- Hindi AC and zila names are not in the workbook; Hindi is used for zone names and UI labels only. Spelling normalisation (e.g. `Unnav`, `Aazamgarh`, `Shahjahapur`, `Bulandashahar`, `Muradabad`) is still pending before print.
- The highway overlay is sourced from `INDIAN-SHAPEFILES INDIA_NATIONAL_HIGHWAY.geojson`; the routed itinerary uses OSRM's broader OSM driving network, which can include local roads and state highways.
- Map and route data attribution: © OpenStreetMap contributors. Routing service: OSRM project demo server (not intended as a production routing backend).
- Phase 1 vector print PDFs (A0 state + 6 zone sheets) are separate from this Phase 2 web build.
