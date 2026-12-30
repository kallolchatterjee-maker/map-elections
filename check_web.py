"""Smoke-test the scroll map in headless Chrome (desktop + mobile)."""
import pathlib
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent
URL = (ROOT / "index.html").as_uri()
CHROME = r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, headless=True, args=["--allow-file-access-from-files"])
    for label, vp in [("desktop", {"width": 1440, "height": 900}), ("mobile", {"width": 390, "height": 844})]:
        page = browser.new_page(viewport=vp)
        errors = []
        page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
        page.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type == "error" else None)
        page.goto(URL, wait_until="load")
        page.wait_for_timeout(1200)
        # Scroll to the start of #s2 so the pinned map fills the viewport
        page.evaluate("window.scrollTo({top: document.querySelector('#s2').offsetTop, behavior: 'instant'})")
        page.wait_for_timeout(1000)
        counts = page.evaluate("""() => ({
            acs: document.querySelectorAll('#ac-layer .ac').length,
            zilas: document.querySelectorAll('#zila-layer path').length,
            zones: document.querySelectorAll('#zone-layer .zone-boundary').length,
            route: document.querySelector('#path-done').getAttribute('d').length,
            routeSubpaths: (document.querySelector('#path-done').getAttribute('d').match(/M/g) || []).length,
            routeRegions: window.UP_ROUTE.regions.length,
            routeDays: window.UP_ROUTE.days.length,
            routeLength: document.querySelector('#path-done').getTotalLength(),
            routeTotal: window.UP_ROUTE.route_total,
            trackH: document.querySelector('#s2').offsetHeight,
            panelTitle: document.querySelector('#panel-content h1')?.textContent,
            badge: document.querySelector('#chapter-badge').textContent,
            legendRows: document.querySelectorAll('.legend__party').length,
            rail: document.querySelectorAll('.zone-rail__btn').length,
        })""")
        assert counts["routeSubpaths"] == counts["routeRegions"] == 6, "Each region must have its own SVG subpath"
        assert counts["routeDays"] == 78, "All itinerary day milestones must be present"
        assert abs(counts["routeLength"] - counts["routeTotal"]) / counts["routeTotal"] < 0.01, "SVG route length must match scroll milestones"
        print(label, counts, "errors:", errors)
        page.screenshot(path=str(ROOT / f"_preview_{label}_overview.png"))
        # Hover a visible AC on the overview and read tooltip
        pt = page.evaluate("""() => {
          const a = window.UP_MAP_DATA.acs.find(x => x.no === 322);
          const svg = document.querySelector('#map');
          const p = svg.createSVGPoint(); p.x = a.c[0]; p.y = a.c[1];
          const s = p.matrixTransform(document.querySelector('.camera').getScreenCTM());
          return { x: s.x, y: s.y };
        }""")
        page.mouse.move(pt['x'], pt['y'])
        page.wait_for_timeout(250)
        tip = page.evaluate("""() => ({hidden: document.querySelector('#tooltip').hidden, text: document.querySelector('#tooltip').innerText})""")
        print(label, "tooltip:", tip)
        # Use a real wheel event so ScrollTrigger receives the scroll update.
        target = page.evaluate("document.querySelector('#s2').offsetTop + document.querySelector('#s2').offsetHeight * 0.32")
        page.mouse.wheel(0, target - page.evaluate("window.scrollY"))
        page.wait_for_timeout(3200)
        mid = page.evaluate("""() => ({
            badge: document.querySelector('#chapter-badge').textContent,
            panelTitle: document.querySelector('#panel-content h1')?.textContent,
            focused: document.querySelector('#map').classList.contains('focus-zone'),
            pov: document.querySelector('#pov').getAttribute('transform'),
            cam: document.querySelector('.camera').getAttribute('transform'),
        })""")
        print(label, "mid:", mid)
        assert mid["focused"] and mid["badge"].startswith("अवध क्षेत्र"), "Mid-scroll should follow the Awadh itinerary chapter"
        page.screenshot(path=str(ROOT / f"_preview_{label}_zone.png"))
        page.close()
    browser.close()
