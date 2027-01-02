/* ============================================================================
   Scroll-driven SVG election map — GSAP + ScrollTrigger + DrawSVG + MotionPath
   Stylisation follows the Codrops tutorial exactly:
     <section id="s2"> with pinned full-screen <svg class="map">
     viewBox="0 0 1500 1500" preserveAspectRatio="xMidYMid slice"
     .pov > g (group-level styling) containing a map image, a .path route,
     .dot-start / .dot-end circles, and the tutorial two-group camera rig:
     gsap.quickTo() on .pov > g plus a scroll-tethered .pov scale tween.
   Data: data/up_map_data.json (403 ACs joined on AC No, 2022 results)
   ============================================================================ */

(function () {
  'use strict';

  const VB = 1500;
  const ZONE_ORDER = ['Paschim', 'Braj', 'Awadh', 'Kanpur', 'Gorakhpur', 'Kashi'];
  const PALETTE_LABELS = {
    BJP: 'भाजपा', SP: 'सपा', BSP: 'बसपा', INC: 'कांग्रेस',
    RLD: 'रालोद', ADAL: 'अपना दल', SBSP: 'सभाप',
    NINSHAD: 'निषाद', JDL: 'जनाधिकार', OTHER: 'अन्य',
  };
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const HI_NAMES = window.UP_HI_NAMES || {};
  function hiLookup(cat, val) {
    const m = HI_NAMES[cat] || {};
    return (val != null && m[val]) || val || '';
  }
  function hiZone(val) {
    const z = DATA && DATA.zones && DATA.zones.find((x) => x.name === val);
    return (z && z.hi) || hiLookup('zones', val) || val || '';
  }

  const DEVA_DIGITS = {'०':'0','१':'1','२':'2','३':'3','४':'4','५':'5','६':'6','७':'7','८':'8','९':'9'};
  const DEVA_MONTHS = {'जनवरी':0,'फरवरी':1,'मार्च':2,'अप्रैल':3,'मई':4,'जून':5,'जुलाई':6,'अगस्त':7,'सितम्बर':8,'अक्टूबर':9,'नवम्बर':10,'दिसम्बर':11};
  function devaToNum(s){ return String(s).replace(/[०-९]/g, c => DEVA_DIGITS[c]); }
  function parseDevanagariDate(dateStr){
    const m = String(dateStr).trim().match(/^(\d{1,2})\s+(\S+)\s+(\d{4})$/);
    if (!m) return null;
    const day = parseInt(devaToNum(m[1]), 10);
    const mon = DEVA_MONTHS[m[2]];
    const year = parseInt(m[3], 10);
    if (mon === undefined || isNaN(day) || isNaN(year)) return null;
    return new Date(year, mon, day);
  }
  function todayDateKey(d){ const x = d || new Date(); return x.getDate() + '-' + x.getMonth() + '-' + x.getFullYear(); }
  let todayDayIdx = null;

  let DATA;
  let byAC = new Map();
  let acPaths = new Map();
  let keyframes = [];
  let routeLens = [0];
  let routeTotal = 1;
  let stopMarkers = [];
  let visitedStopIdx = -1;
  let tl = null;
  let xTo, yTo;
  let activeChapterKey = '';
  let activeDayIdx = null;
  let activeDayEl = null;
  let panelScrollLockUntil = 0;
  let selectedAC = null;
  let pinnedTooltip = false;
  let lastProgress = 0;

  const $ = (sel) => document.querySelector(sel);
  const hideLoader = () => {
    const loader = $('#loader');
    if (!loader || loader.classList.contains('is-hidden')) return;
    const finish = () => {
      loader.classList.add('is-hidden');
      setTimeout(() => loader.remove(), 900);
    };
    // Keep the intro visible briefly for a deliberate, sleek reveal.
    const minDelay = 900;
    const elapsed = performance.now() - (window.__loaderStart || 0);
    setTimeout(finish, Math.max(0, minDelay - elapsed));
  };
  window.__loaderStart = performance.now();
  const el = (tag, attrs = {}, text) => {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
    if (text != null) node.textContent = text;
    return node;
  };
  const htmlEsc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (n) => Number(n).toLocaleString('en-IN');

  /* ------------------------------------------------------------------ data */
  function loadData() {
    if (window.UP_MAP_DATA) return Promise.resolve(window.UP_MAP_DATA);
    return fetch('data/up_map_data.json').then((r) => {
      if (!r.ok) throw new Error('Could not load map data');
      return r.json();
    });
  }

  /* ------------------------------------------------- SVG map image + layers */
  function buildMapImage() {
    // The tutorial's <image> element: a soft backdrop that extends well beyond
    // the 1500x1500 viewBox so no edge/seam is ever visible when panning.
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="4500" height="4500" viewBox="-1500 -1500 4500 4500">
      <defs><radialGradient id="g" cx="50%" cy="45%" r="60%">
        <stop offset="0%" stop-color="#FAFBFC"/><stop offset="68%" stop-color="#F1F4F5"/><stop offset="100%" stop-color="#E8ECEE"/>
      </radialGradient></defs>
      <rect x="-1500" y="-1500" width="4500" height="4500" fill="url(#g)"/>
      <path d="${DATA.paths.state}" transform="translate(8 10)" fill="#D9E0E2" opacity=".7" stroke="#D3DBDE" stroke-width="5"/>
      <path d="${DATA.paths.state}" fill="#F8FAFA" opacity=".72"/>
    </svg>`;
    $('.map-image').setAttribute('href', 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
  }

  function buildMap() {
    const acLayer = $('#ac-layer');
    const zilaLayer = $('#zila-layer');
    const zoneLayer = $('#zone-layer');
    const labelsLayer = $('#labels-layer');

    acLayer.innerHTML = zilaLayer.innerHTML = zoneLayer.innerHTML = labelsLayer.innerHTML = '';

    DATA.acs.forEach((a) => {
      const shades = DATA.palette[a.p].shades;
        const path = el('path', {
          class: 'ac',
          d: a.d,
          fill: shades[a.b],
          stroke: '#FFFFFF',
          'stroke-width': '0.25',
          'data-no': a.no,
        tabindex: '0',
        role: 'button',
        'aria-label': `विधानसभा ${a.no} ${hiLookup('ac', a.n)}, ${hiLookup('district', a.z)}, ${hiZone(a.zn)}, 2022 विजेता ${PALETTE_LABELS[a.p] || a.p}`,
      });
      acLayer.appendChild(path);
      acPaths.set(a.no, path);
      byAC.set(a.no, a);
    });

    Object.values(DATA.paths.zilas).forEach((d) => {
      zilaLayer.appendChild(el('path', { class: 'zila-boundary', d, fill: 'none', stroke: 'rgba(14,43,74,.5)', 'stroke-width': '0.4' }));
    });
    ZONE_ORDER.forEach((z) => {
      zoneLayer.appendChild(el('path', { class: 'zone-boundary', 'data-zone': z, d: DATA.paths.zones[z] || '', fill: 'none', stroke: '#0E2B4A', 'stroke-width': '0.9' }));
    });
    zoneLayer.appendChild(el('path', { class: 'state-outline', d: DATA.paths.state, fill: 'none', stroke: '#C8520B', 'stroke-width': '0.7' }));

    const zl = el('g', { id: 'zone-labels' });
    const dil = el('g', { id: 'zila-labels' });
    const al = el('g', { id: 'ac-labels' });
    labelsLayer.append(zl, dil, al);

    DATA.zones.forEach((z) => {
      const y = z.c[1] - 4;
      zl.appendChild(el('text', { class: 'map-label map-label--zone', x: z.c[0], y }, z.hi));
      zl.appendChild(el('text', { class: 'map-label map-label--zone-sub', x: z.c[0], y: y + 20 }, `${z.acs} सीटें`));
    });
    DATA.zilas.forEach((z) => {
      const baseName = z.name.replace(/ (Jila|Mahanagar|Zila|Gramin|Uttar|Dakshin)$/i, '');
      const t = el('text', { class: 'map-label map-label--zila', x: z.c[0], y: z.c[1] }, hiLookup('district', baseName));
      t.dataset.zone = z.zone;
      dil.appendChild(t);
    });
  }

  /* ----------------------------------------------------------- highways */
  function buildHighways() {
    if (!window.UP_HIGHWAYS || !window.UP_HIGHWAYS.paths) return;
    const layer = $('#highway-layer');
    layer.innerHTML = '';
    window.UP_HIGHWAYS.paths.forEach((p) => {
      layer.appendChild(el('path', {
        class: 'highway',
        d: p.d,
      }));
    });
  }

  function buildZoneACLabels(zoneName) {
    const al = $('#ac-labels');
    al.innerHTML = '';
    DATA.acs.filter((a) => a.zn === zoneName).forEach((a) => {
      al.appendChild(el('text', { class: 'map-label map-label--acno', x: a.c[0], y: a.c[1] + 3 }, a.no));
    });
  }

  /* -------------------------------------------------------------- keyframes */
  function sliceView() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const eff = Math.max(vw / VB, vh / VB); // preserveAspectRatio="xMidYMid slice"
    return { vw, vh, eff, visW: vw / eff, visH: vh / eff };
  }

  function panelReserve() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    // Panel is hover-revealed on desktop, so keep the map full-screen.
    if (vw <= 760) return { right: 0, bottom: 0, top: 64 };
    return { right: 0, bottom: 0, top: 64 };
  }

  // Full-bleed ("cover") scaling: always fill the viewport instead of leaving a
  // contained map box with margins around it.
  function fitScale(bb, pad = 1.03) {
    const { eff, vw, vh } = sliceView();
    const r = panelReserve();
    const availW = Math.max(120, vw - r.right) * pad;
    const availH = Math.max(120, vh - r.top - r.bottom) * pad;
    const w = Math.max(1, bb[2] - bb[0]);
    const h = Math.max(1, bb[3] - bb[1]);
    return Math.min(6, Math.max(0.85, Math.max(availW / (w * eff), availH / (h * eff))));
  }

  function buildKeyframes() {
    const stateBB = [1e9, 1e9, -1e9, -1e9];
    DATA.acs.forEach((a) => {
      stateBB[0] = Math.min(stateBB[0], a.bb[0]); stateBB[1] = Math.min(stateBB[1], a.bb[1]);
      stateBB[2] = Math.max(stateBB[2], a.bb[2]); stateBB[3] = Math.max(stateBB[3], a.bb[3]);
    });

    const src = (window.UP_ROUTE && window.UP_ROUTE.keyframes) || [];
    const keyframes = [];
    src.forEach((k) => {
      let scale;
      if (k.type === 'overview' || k.type === 'outro') {
        scale = fitScale(stateBB, 1.03);
      } else {
        const z = DATA.zones.find((x) => x.name === k.zone);
        scale = z ? fitScale(z.bb, 1.03) : 1;
      }
      keyframes.push({
        type: k.type, zone: k.zone, key: k.key, cx: k.cx, cy: k.cy,
        scale, badge: k.badge, detailed_idx: k.detailed_idx,
      });
    });

    // Wire zone metadata for panel / zone-rail jumps (zone-level chapters only).
    DATA.zones.forEach((z) => {
      const zoneKf = keyframes.find((k) => k.zone === z.name);
      const idx = zoneKf ? keyframes.indexOf(zoneKf) : 0;
      z._zoneIndex = idx;
      z._kfIndex = idx;
    });
    return keyframes;
  }

  function buildRoutePath() {
    const regions = window.UP_ROUTE && window.UP_ROUTE.regions;
    if (!regions || !regions.length) throw new Error('No OSM regional routes are available');
    const d = regions.map((region) => {
      const points = region.path;
      if (!points || points.length < 2) throw new Error(`OSM route for ${region.name} is incomplete`);
      return `M${points[0][0]} ${points[0][1]}${points.slice(1).map((point) => `L${point[0]} ${point[1]}`).join('')}`;
    }).join('');
    $('#path-done').setAttribute('d', d);
    $('#path-remaining').setAttribute('d', d);
    const first = regions[0].path[0];
    $('#dot-start').setAttribute('cx', first[0]);
    $('#dot-start').setAttribute('cy', first[1]);
    // .dot-end is now a flag <path> positioned by MotionPathPlugin via x/y transform;
    // no cx/cy attributes to set (that would double-offset a circle).
    routeTotal = window.UP_ROUTE.route_total || 1;
    routeLens = window.UP_ROUTE.route_lens;
    // Precompute route length so the treaded/untreaded split can be driven
    // manually in sync with scroll (instead of relying on DrawSVG scrubbing).
    const routePathLen = $('#path-done').getTotalLength();
    window._routePathLen = routePathLen;
    $('#path-done').style.strokeDasharray = routePathLen;
    $('#path-done').style.strokeDashoffset = routePathLen; // nothing drawn initially
    $('#path-remaining').style.strokeDasharray = routePathLen;
    $('#path-remaining').style.strokeDashoffset = 0; // full remaining initially
  }

  // Place one small marker per unique itinerary assembly directly on the drawn
  // .path, recording its cumulative distance along the route. build_route_data
  // fed the same consecutively-deduplicated stop list to OSRM per region, so
  // walking each region's polyline forward matches every stop to its waypoint.
  function buildStopMarkers() {
    const regions = (window.UP_ROUTE && window.UP_ROUTE.regions) || [];
    const days = (window.UP_ROUTE && window.UP_ROUTE.days) || [];
    const layer = $('#stop-layer');
    const path = $('#path-remaining');
    layer.innerHTML = '';
    stopMarkers = [];
    visitedStopIdx = -1;

    const byZone = new Map();
    days.forEach((d, dayIdx) => {
      if (!byZone.has(d.zone)) byZone.set(d.zone, []);
      byZone.get(d.zone).push({ d, dayIdx });
    });

    regions.forEach((region, ri) => {
      const pts = region.path || [];
      if (pts.length < 2) return;
      const cum = [0];
      for (let i = 1; i < pts.length; i++) {
        cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      }
      const stops = [];
      (byZone.get(region.name) || []).forEach(({ d, dayIdx }) => {
        (d.stops || []).forEach((no) => {
          if (!stops.length || stops[stops.length - 1].ac !== no) stops.push({ ac: no, dayIdx });
        });
      });

      let cursor = 0;
      stops.forEach((s, k) => {
        const c = byAC.get(s.ac);
        const lo = k === 0 ? 0 : Math.max(0, cursor - 1);
        let best = lo;
        let bestD = Infinity;
        for (let i = lo; i < pts.length; i++) {
          const dd = c ? Math.hypot(c.c[0] - pts[i][0], c.c[1] - pts[i][1]) : cum[i];
          if (dd < bestD) { bestD = dd; best = i; }
        }
        cursor = best + 1;
        const lens = (routeLens[ri] || 0) + cum[best];
        const p = path.getPointAtLength(Math.min(routeTotal, lens));
        const node = el('circle', {
          class: 'stop-marker',
          cx: p.x.toFixed(2), cy: p.y.toFixed(2), r: '2.6',
          'data-ac': s.ac, 'data-day-idx': s.dayIdx, 'data-lens': lens.toFixed(2),
          'data-appended': '0',
        });
        // Only render the city marker once the convoy travels past it.
        stopMarkers.push({ lens, node, appended: false });
      });
    });
    stopMarkers.sort((a, b) => a.lens - b.lens);
  }

  // Light up markers passed by .dot-end; render a city marker only when the
  // convoy reaches it, then keep it lit as visited.
  function syncStopMarkers(distance) {
    if (!stopMarkers.length) return;
    let idx = -1;
    while (idx + 1 < stopMarkers.length && stopMarkers[idx + 1].lens <= distance + 0.01) idx++;
    if (idx === visitedStopIdx) return;
    const from = Math.min(visitedStopIdx, idx) + 1;
    const to = Math.max(visitedStopIdx, idx);
    const layer = $('#stop-layer');
    for (let i = from; i <= to; i++) {
      const m = stopMarkers[i];
      const becomingVisited = i <= idx;
      m.node.classList.toggle('is-visited', becomingVisited);
      if (becomingVisited && !m.appended) {
        layer.appendChild(m.node);
        m.appended = true;
      }
    }
    if (visitedStopIdx >= 0) stopMarkers[visitedStopIdx].node.classList.remove('is-current');
    if (idx >= 0) stopMarkers[idx].node.classList.add('is-current');
    visitedStopIdx = idx;
  }

  /* ---------------------------------------------------------- camera rig */
  function cameraOffset(scale) {
    // Bias the stage centre into the area not covered by the panel / bottom sheet
    const { eff, vw, vh } = sliceView();
    const r = panelReserve();
    const cxVisible = (0 + (vw - r.right)) / 2;
    const cyVisible = (r.top + (vh - r.bottom)) / 2;
    return {
      dx: (cxVisible - vw / 2) / (scale * eff),
      dy: (cyVisible - vh / 2) / (scale * eff),
    };
  }

  function chapterForProgress(p) {
    const dist = p * routeTotal;
    let i = 0;
    while (i < keyframes.length - 2 && dist > routeLens[i + 1]) i++;
    const outroAt = window.UP_ROUTE.days[window.UP_ROUTE.days.length - 1].end_lens;
    return dist >= outroAt ? keyframes.length - 1 : i;
  }

  // The itinerary's start_lens/end_lens are cumulative lengths along the same
  // .path that DrawSVG draws and .dot-end follows, so tl.progress() * routeTotal
  // is the exact distance of the moving dot. Everything below is driven from
  // that one value — no separate scroll listener that could drift.
  function dayAtDistance(distance) {
    const days = window.UP_ROUTE && window.UP_ROUTE.days;
    if (!days || !days.length) return null;
    return days.find((item) => distance <= item.end_lens) || days[days.length - 1];
  }

  function panelVisible() {
    const panel = $('#panel');
    const style = getComputedStyle(panel);
    const rect = panel.getBoundingClientRect();
    return style.pointerEvents !== 'none'
      && parseFloat(style.opacity) > 0.2
      && rect.left < window.innerWidth
      && rect.right > 0;
  }

  function revealActiveDay(row) {
    const wrap = $('#panel-content');
    const r = row.getBoundingClientRect();
    const w = wrap.getBoundingClientRect();
    const target = wrap.scrollTop + (r.top + r.height / 2) - (w.top + w.height / 2);
    wrap.scrollTop = Math.max(0, target);
  }

  function syncStops(row, frac) {
    const stops = row.querySelectorAll('.itinerary__stop');
    if (!stops.length) return;
    const idx = Math.min(stops.length - 1, Math.floor(frac * stops.length));
    stops.forEach((s, i) => {
      s.classList.toggle('is-done', i < idx);
      s.classList.toggle('is-current', i === idx);
    });
  }

  function setDayBar(row, pct) {
    const bar = row && row.querySelector('.itinerary__day-bar i');
    if (bar) bar.style.width = `${pct.toFixed(1)}%`;
  }

  function syncItinerary(day, distance) {
    const wrap = $('#panel-content');
    const allDays = (window.UP_ROUTE && window.UP_ROUTE.days) || [];
    const dayIdx = allDays.indexOf(day);
    const span = Math.max(1, day.end_lens - day.start_lens);
    const frac = Math.min(1, Math.max(0, (distance - day.start_lens) / span));

    // Same day: only update the in-day progress bar and current stop.
    if (activeDayIdx === dayIdx && activeDayEl && wrap.contains(activeDayEl)) {
      setDayBar(activeDayEl, frac * 100);
      syncStops(activeDayEl, frac);
      return;
    }

    activeDayIdx = dayIdx;
    activeDayEl = null;
    wrap.querySelectorAll('.itinerary__day').forEach((row) => {
      const idx = Number(row.dataset.dayIdx);
      const active = idx === dayIdx;
      row.classList.toggle('is-active', active);
      row.classList.toggle('is-past', idx < dayIdx);
      row.setAttribute('aria-current', active ? 'step' : 'false');
      if (active) {
        activeDayEl = row;
        setDayBar(row, frac * 100);
        syncStops(row, frac);
      } else {
        setDayBar(row, idx < dayIdx ? 100 : 0);
      }
    });
    wrap.querySelectorAll('.itinerary__zone').forEach((z) => {
      z.classList.toggle('is-active', z.dataset.zoneName === day.zone);
    });
    const counter = $('#itinerary-counter');
    if (counter) counter.textContent = `यात्रा · ${String(dayIdx + 1).padStart(2, '0')} / ${allDays.length}`;
    if (activeDayEl && panelVisible() && performance.now() > panelScrollLockUntil) {
      revealActiveDay(activeDayEl);
    }
  }

  function updateJourneyDay(progress) {
    const distance = progress * routeTotal;
    syncStopMarkers(distance);
    const day = dayAtDistance(distance);
    if (!day) return;
    const region = day.zone_hi.replace(/ क्षेत्र$/, '');
    const label = `${region} · दिन ${String(day.day).padStart(2, '0')} · ${day.date}`;
    const indicator = $('#journey-day');
    if (indicator.textContent !== label) indicator.textContent = label;
    indicator.dataset.zone = day.zone;
    syncItinerary(day, distance);
  }

  // Scrub the page to a distance along .path: the route dot, drawn path, camera,
  // stop markers, masthead and itinerary all follow from that one progress.
  function jumpToDistance(distance) {
    const p = Math.min(1, Math.max(0, distance / routeTotal));
    const scrollable = Math.max(1, $('#s2').offsetHeight - window.innerHeight);
    window.scrollTo({ top: $('#s2').offsetTop + p * scrollable, behavior: 'smooth' });
    panelScrollLockUntil = 0;
    updateJourneyDay(p);
  }

  // Clicking/tapping an itinerary day scrubs to the midpoint of that day's leg.
  function jumpToDay(dayIdx) {
    const day = window.UP_ROUTE && window.UP_ROUTE.days && window.UP_ROUTE.days[dayIdx];
    if (day) jumpToDistance((day.start_lens + day.end_lens) / 2);
  }

  /* --------------------------------------------------------------- timeline */
  const smoothstep = (a, b, x) => {
    if (b <= a) return x >= b ? 1 : 0;
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };

  let scaleAnchors = [];
  let cameraAnchors = null;

  function buildCameraAnchors() {
    // All anchor times are in normalized timeline progress (0..1).
    const times = routeLens.map((L) => L / routeTotal);
    // route_lens[0] === route_lens[1] === 0, so a scale keyframe placed at
    // times[1] would cause an instant zoom jump on the first scroll pixel.
    // Instead place each zone's scale anchor 35% into that zone's leg, with
    // smoothstep easing between anchors so zoom and pan stay continuous.
    scaleAnchors = [{ t: 0, scale: keyframes[0].scale }];
    for (let i = 1; i < keyframes.length - 1; i++) {
      const span = times[i + 1] - times[i];
      scaleAnchors.push({ t: times[i] + span * 0.35, scale: keyframes[i].scale });
    }
    scaleAnchors.push({ t: 1, scale: keyframes[keyframes.length - 1].scale });
    cameraAnchors = {
      introEnd: scaleAnchors[1].t * 0.12,
      outroStart: scaleAnchors[scaleAnchors.length - 2].t,
      outroEnd: 1,
    };
  }

  // Tutorial camera rig: two quickTo() functions tween the inner group's x/y
  // from the inverse position of .dot-end. A quickTo tween with a nonzero
  // duration restarts and lags on every onUpdate during wheel scrolling; see
  // progress(1) below for the synchronous lock to .dot-end.
  function updateCamera(progress, scale) {
    const off = cameraOffset(scale);
    const intro = smoothstep(0, cameraAnchors.introEnd, progress);
    const outro = 1 - smoothstep(cameraAnchors.outroStart, cameraAnchors.outroEnd, progress);
    const follow = Math.min(intro, outro);
    const dotX = Number(gsap.getProperty('.dot-end', 'x')) || keyframes[0].cx;
    const dotY = Number(gsap.getProperty('.dot-end', 'y')) || keyframes[0].cy;
    const cx = keyframes[0].cx + (dotX - keyframes[0].cx) * follow;
    const cy = keyframes[0].cy + (dotY - keyframes[0].cy) * follow;
    // quickTo returns its tween; progress(1) applies the target synchronously
    // in the same onUpdate frame as .dot-end, removing the 1-frame camera lag
    // that otherwise lets the route dot run off-screen while wheel-scrolling.
    xTo(-cx + off.dx).progress(1);
    yTo(-cy + off.dy).progress(1);
  }

  function buildTimeline() {
    if (tl) {
      tl.scrollTrigger && tl.scrollTrigger.kill();
      tl.kill();
    }
    gsap.registerPlugin(ScrollTrigger, DrawSVGPlugin, MotionPathPlugin);

    const total = keyframes.length - 1;
    const s2 = $('#s2');
    const vh = window.innerHeight;
    s2.style.height = `${Math.round((total * 2.0 + 1) * vh)}px`;
    buildCameraAnchors();

    xTo = gsap.quickTo('.pov > g', 'x', { duration: 0.001, overwrite: true });
    yTo = gsap.quickTo('.pov > g', 'y', { duration: 0.001, overwrite: true });
    const initOff = cameraOffset(keyframes[0].scale);
    gsap.set('.pov > g', {
      x: -keyframes[0].cx + initOff.dx,
      y: -keyframes[0].cy + initOff.dy,
      transformOrigin: '0 0',
    });

    // Scroll-tethered zoom (tutorial .fromTo() + .to() chain). Tween a scale
    // state object and write #pov's transform attribute directly so GSAP's SVG
    // origin math can never shift its (750,750) translation.
    const povScale = { value: scaleAnchors[0].scale };
    const setPovScale = () => {
      const s = povScale.value.toFixed(4);
      $('#pov').setAttribute('transform', `matrix(${s},0,0,${s},750,750)`);
    };
    setPovScale();

    // Keep the BJP flag centered on its path point and on the same path as the dark trail.
    gsap.set('.dot-end', { xPercent: -50, yPercent: -50, transformOrigin: '50% 50%' });

    tl = gsap.timeline({
      onUpdate: () => {
        lastProgress = tl.progress();
        setPovScale();
        updateCamera(lastProgress, povScale.value);
        $('#progress-bar').style.width = `${(lastProgress * 100).toFixed(2)}%`;
        applyChapter(chapterForProgress(lastProgress));
        updateJourneyDay(lastProgress);
        // Treaded (dark) and untreaded (light) portions are driven directly
        // from the same timeline progress as the convoy flag, guaranteeing sync.
        const rl = window._routePathLen || 1;
        const p = lastProgress;
        $('#path-done').style.strokeDashoffset = rl * (1 - p);
        $('#path-remaining').style.strokeDashoffset = -rl * p;
      },
      scrollTrigger: {
        trigger: '#s2',
        start: '0 0',
        end: '100% 100%',
        pin: '.map',
        // Tighter than the tutorial's scrub:1 so the timeline (and therefore
        // .dot-end and the camera) catches up within one wheel flick instead
        // of lagging a full second behind the scroll position.
        scrub: 0.4,
      },
    })
      .to('.dot-end', {
        motionPath: {
          path: '#path-done',
          align: '#path-done',
          alignOrigin: [0.5, 0.5],
        },
        duration: total,
        immediateRender: true,
        ease: 'none',
      }, 0);

    tl.fromTo(povScale,
      { value: scaleAnchors[0].scale },
      { value: scaleAnchors[1].scale, duration: (scaleAnchors[1].t - scaleAnchors[0].t) * total, ease: 'power1.inOut', immediateRender: true },
      0,
    );
    for (let i = 2; i < scaleAnchors.length; i++) {
      tl.to(povScale, {
        value: scaleAnchors[i].scale,
        duration: (scaleAnchors[i].t - scaleAnchors[i - 1].t) * total,
        ease: 'power1.inOut',
      }, scaleAnchors[i - 1].t * total);
    }

    ScrollTrigger.refresh();
    if (lastProgress) tl.progress(lastProgress);
  }

  function jumpToKeyframe(index) {
    const scrollable = Math.max(1, $('#s2').offsetHeight - window.innerHeight);
    const top = $('#s2').offsetTop;
    window.scrollTo({ top: top + (routeLens[index] / routeTotal) * scrollable, behavior: 'smooth' });
    applyChapter(index);
  }

  /* --------------------------------------------------------- chapter state */
  function applyChapter(index) {
    const kf = keyframes[index] || keyframes[0];
    if (kf.key === activeChapterKey) return;
    activeChapterKey = kf.key;

    const map = $('#map');
    const zone = kf.zone;
    map.classList.toggle('focus-zone', !!zone);
    map.classList.toggle('show-zone-labels', kf.type === 'overview' || kf.type === 'outro');
    map.classList.toggle('show-zila-labels', kf.type === 'zilas' || kf.type === 'zone');
    map.classList.toggle('show-ac-labels', kf.type === 'acs');

    $('#ac-layer').querySelectorAll('.ac').forEach((p) => {
      const no = Number(p.dataset.no);
      p.classList.toggle('in-zone', !!zone && byAC.get(no).zn === zone);
    });
    $('#zone-layer').querySelectorAll('.zone-boundary').forEach((p) => {
      p.classList.toggle('in-zone', !!zone && p.dataset.zone === zone);
    });
    $('#zila-labels').querySelectorAll('text').forEach((t) => {
      t.style.opacity = !zone ? 1 : (t.dataset.zone === zone ? 1 : 0);
    });

    if (zone && kf.type === 'acs') buildZoneACLabels(zone);

    $('#chapter-badge').textContent = kf.badge || 'अवलोकन';
    $('#zone-rail').querySelectorAll('.zone-rail__btn').forEach((b, i) => {
      b.classList.toggle('is-active', ZONE_ORDER[i] === zone);
    });
    renderPanel(kf);
  }

  /* ----------------------------------------------------------- panel views */
  function itineraryHTML(zoneName) {
    const route = window.UP_ROUTE;
    const days = (route && route.days || []).filter((d) => !zoneName || d.zone === zoneName);
    if (!days.length) return '';

    const byZone = new Map();
    days.forEach((d) => {
      if (!byZone.has(d.zone)) byZone.set(d.zone, []);
      byZone.get(d.zone).push(d);
    });

    let out = `<div class="itinerary"><div class="tally__title"><span>यात्रा क्रम</span><span class="itinerary__counter" id="itinerary-counter">यात्रा · ${String((activeDayIdx ?? -1) + 1).padStart(2, '0')} / ${(route.days || []).length}</span></div>`;
    byZone.forEach((items, zone) => {
      const z = DATA.zones.find((x) => x.name === zone);
      const hi = (items[0] && items[0].zone_hi) || (z && z.hi) || zone;
      out += `<div class="itinerary__zone" data-zone-name="${htmlEsc(zone)}">`;
      out += `<div class="itinerary__zone-head"><span class="itinerary__zone-name">${htmlEsc(hi)}</span><span class="itinerary__zone-sub">${htmlEsc(zone)}</span></div>`;
      out += `<div class="itinerary__days">`;
      items.forEach((d) => {
        const stopText = (d.stops || []).length
          ? (d.stops || []).map((no, i) => {
            const a = byAC.get(Number(no));
            const name = htmlEsc(a ? hiLookup('ac', a.n) : `विधानसभा ${no}`);
            return `<span class="itinerary__stop" data-stop="${i}">${name}</span>${i < d.stops.length - 1 ? '<span class="itinerary__arrow"> → </span>' : ''}`;
          }).join('')
          : '—';
        out += `
          <button type="button" class="itinerary__day${(route.days || []).indexOf(d) === todayDayIdx ? ' is-today' : ''}" data-day="${d.day}" data-day-idx="${(route.days || []).indexOf(d)}" data-zone="${htmlEsc(d.zone)}" aria-current="false">
            <div class="itinerary__day-meta">
              <span class="itinerary__day-num">Day ${d.day}</span>
              <span class="itinerary__day-date">${htmlEsc(d.date || '')}</span>
            </div>
            <div class="itinerary__day-stops">${stopText}</div>
            <span class="itinerary__day-bar" aria-hidden="true"><i></i></span>
          </button>`;
      });
      out += `</div></div>`;
    });
    out += `</div>`;
    return out;
  }

  function overviewPanel() {
    const counts = {};
    DATA.acs.forEach((a) => { counts[a.p] = (counts[a.p] || 0) + 1; });
    const bjp = counts.BJP || 0;
    const days = (window.UP_ROUTE && window.UP_ROUTE.days) ? window.UP_ROUTE.days.length : 0;
    return `
      <div class="panel__kicker">2022 विधानसभा चुनाव</div>
      <h1>उत्तर प्रदेश</h1>
      <h2><small>उत्तर प्रदेश · 403 विधानसभा सीटें</small></h2>
      <p class="panel__lede">6 क्षेत्रों की यात्रा मार्ग स्क्रॉल करें और 2022 विधानसभा परिणाम देखें। विवरण के लिए कोई भी क्षेत्र चुनें।</p>
      <div class="panel__stat-row">
        <div class="stat"><b>403</b><span>सीटें</span><span class="hi">विधानसभा</span></div>
        <div class="stat"><b>6</b><span>क्षेत्र</span><span class="hi">क्षेत्र</span></div>
        <div class="stat"><b>${days}</b><span>दिन</span><span class="hi">यात्रा दिन</span></div>
      </div>
      ${itineraryHTML()}
      <div class="panel__footer">विवरण के लिए कोई भी क्षेत्र चुनें: विधानसभा संख्या, नाम, पार्टी जिला, क्षेत्र और 2022 विजेता।</div>
    `;
  }

  function zoneHeader(z, kicker) {
    return `
      <div class="panel__kicker">${kicker}</div>
      <h1>${htmlEsc(z.hi)}</h1>
      <h2><small>${htmlEsc(z.name)} · क्षेत्र</small></h2>
    `;
  }

  function zoneStats(z) {
    return `
      <div class="panel__stat-row">
        <div class="stat"><b>${z.acs}</b><span>सीटें</span><span class="hi">विधानसभा</span></div>
        <div class="stat"><b>${z.zilas}</b><span>पार्टी जिला</span><span class="hi">पार्टी ज़िले</span></div>
        <div class="stat"><b>${z.districts}</b><span>जिले</span><span class="hi">ज़िले</span></div>
      </div>
    `;
  }

  function zonePanel(z) {
    const chips = z.zilaNames.map((n) => `<button class="chip" type="button" data-zila="${htmlEsc(n)}">${htmlEsc(n.replace(/ (Jila|Mahanagar|Zila)$/i, ''))}</button>`).join('');
    return `${zoneHeader(z, `क्षेत्र ${ZONE_ORDER.indexOf(z.name) + 1}/6`)}
      <p class="panel__lede">${z.acs} विधानसभा · ${z.zilas} पार्टी ज़िले · ${z.districts} प्रशासनिक ज़िले · ${z.ls} लोकसभा सीटें।</p>
      ${zoneStats(z)}
      ${itineraryHTML(z.name)}
      <div class="panel__divider"></div>
      <div class="tally__title"><span>पार्टी ज़िले</span><span>${z.zilas}</span></div>
      <div class="chips">${chips}</div>
      <div class="panel__footer">स्क्रॉल जारी रखें: इस क्षेत्र के पार्टी ज़िले, फिर पूरी विधानसभा सूची और 2022 परिणाम।</div>
    `;
  }

  function zilaPanel(z) {
    const zilas = DATA.zilas.filter((x) => x.zone === z.name);
    const items = zilas.map((g) => {
        const c = DATA.palette[g.top] || DATA.palette.OTHER;
        return `<button class="zila-sweep-item" type="button" data-zila="${htmlEsc(g.name)}"><span class="ac-dot" style="background:${c.base}"></span><b>${htmlEsc(hiLookup('district', g.name))}</b><small>${g.count} विधानसभा · ${htmlEsc(PALETTE_LABELS[g.top] || g.top)}</small></button>`;
    }).join('');
    return `${zoneHeader(z, 'पार्टी जिला स्वीप')}
      <p class="panel__lede">${z.zilas} पार्टी ज़िले, ${z.acs} विधानसभा से बने। सीमाएँ विधानसभा संख्या जोड़ से बनी हैं।</p>
      <div class="zila-sweep-list">${items}</div>
    `;
  }

  function acListHTML(acs) {
    const groups = new Map();
    acs.forEach((a) => {
      if (!groups.has(a.z)) groups.set(a.z, []);
      groups.get(a.z).push(a);
    });
    let out = '<div class="ac-groups">';
    groups.forEach((list, zila) => {
      out += `<div class="ac-group"><div class="ac-group__head"><span>${htmlEsc(hiLookup('district', zila))}</span><small>${list.length} विधानसभा</small></div><ul class="ac-list">`;
      list.forEach((a) => {
        const c = DATA.palette[a.p] || DATA.palette.OTHER;
        out += `<li data-ac="${a.no}" tabindex="0"><span class="ac-no">${a.no}</span><span class="ac-dot" style="background:${c.base}"></span><span class="ac-name" title="${htmlEsc(hiLookup('ac', a.n))}">${htmlEsc(hiLookup('ac', a.n))}</span><span class="ac-party" style="background:${c.base}">${htmlEsc(PALETTE_LABELS[a.p] || a.p)}</span><span class="ac-margin">${a.mp}%</span></li>`;
      });
      out += '</ul></div>';
    });
    return out + '</div>';
  }

  function acPanel(z) {
    const acs = DATA.acs.filter((a) => a.zn === z.name);
    return `${zoneHeader(z, 'विधानसभा सूची और 2022 परिणाम')}
      <p class="panel__lede">${z.acs} क्षेत्र, पार्टी जिला अनुसार। रंग की गहराई = विजय अंतर।</p>
      <div class="controls">
        <input id="ac-search" type="search" placeholder="विधानसभा नाम / संख्या खोजें…" aria-label="विधानसभा खोजें" />
        <select id="ac-filter" aria-label="पार्टी अनुसार फ़िल्टर"><option value="">सभी पार्टियाँ</option>${Object.keys(DATA.palette).map((p) => `<option value="${p}">${htmlEsc(PALETTE_LABELS[p] || p)}</option>`).join('')}</select>
      </div>
      <div id="ac-groups-wrap">${acListHTML(acs)}</div>
      <div class="panel__footer">किसी पंक्ति को चुनें ताकि मानचित्र पर वह क्षेत्र हाइलाइट हो।</div>
    `;
  }

  function outroPanel() {
    const bjp = DATA.acs.filter((a) => a.p === 'BJP').length;
    return `
      <div class="panel__kicker">सारांश</div>
      <h1>2022 परिणाम</h1>
      <h2><small>403 सीटें · 6 क्षेत्र · 98 पार्टी जिले</small></h2>
      <p class="panel__lede">2022 उत्तर प्रदेश चुनाव में भाजपा ने <strong>403 में से ${bjp}</strong> सीटें जीतीं। रंग की गहराई विजय अंतर दर्शाती है।</p>
      <div class="callout">रंग कुंजी सभी मानचित्रों और राज्यों में एक समान है। यह 2022 सामान्य चुनाव परिणाम है, बाद के उपचुनाव नहीं।</div>
      <div class="panel__divider"></div>
      ${itineraryHTML()}
      <div class="panel__divider"></div>
      <div class="tally__title"><span>क्षेत्र</span><span>403 विधानसभा</span></div>
      <div class="chips">${DATA.zones.map((z) => `<button class="chip" type="button" data-jump-zone="${z.name}">${htmlEsc(z.hi)} · ${z.acs}</button>`).join('')}</div>
    `;
  }

  function renderPanel(kf) {
    const wrap = $('#panel-content');
    if (kf.type === 'overview') wrap.innerHTML = overviewPanel();
    else {
      const z = DATA.zones.find((x) => x.name === kf.zone);
      if (kf.type === 'zone') wrap.innerHTML = zonePanel(z);
      else if (kf.type === 'zilas') wrap.innerHTML = zilaPanel(z);
      else if (kf.type === 'acs') wrap.innerHTML = acPanel(z);
      else wrap.innerHTML = outroPanel();
    }
    wrap.scrollTop = 0;
    bindPanelEvents();
    const day = dayAtDistance(lastProgress * routeTotal);
    if (day) {
      activeDayIdx = null;
      activeDayEl = null;
      syncItinerary(day, lastProgress * routeTotal);
    }
  }

  function bindPanelEvents() {
    const wrap = $('#panel-content');
    wrap.querySelectorAll('.itinerary__day').forEach((btn) => {
      btn.addEventListener('click', () => jumpToDay(Number(btn.dataset.dayIdx)));
    });
    wrap.querySelectorAll('[data-zila]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const name = btn.dataset.zila;
        const candidate = keyframes.find((k) => k.zilaNames && k.zilaNames.includes(name));
        if (candidate) jumpToKeyframe(keyframes.indexOf(candidate));
        else {
          const z = DATA.zilas.find((g) => g.name === name);
          if (z && z._kfIndex != null) jumpToKeyframe(z._kfIndex);
        }
      });
    });
    wrap.querySelectorAll('[data-jump-zone]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const z = DATA.zones.find((x) => x.name === btn.dataset.jumpZone);
        if (z) jumpToKeyframe(z._zoneIndex);
      });
    });
    wrap.querySelectorAll('[data-ac]').forEach((li) => {
      const focus = () => selectAC(Number(li.dataset.ac), null);
      li.addEventListener('mouseenter', focus);
      li.addEventListener('focus', focus);
      li.addEventListener('click', focus);
    });
    const search = $('#ac-search');
    const filter = $('#ac-filter');
    if (search && filter) {
      const apply = () => {
        const q = search.value.trim().toLowerCase();
        const p = filter.value;
        const acs = DATA.acs.filter((a) => a.zn === activeChapterKey.split(':')[1]
          && (!p || a.p === p)
          && (!q || a.n.toLowerCase().includes(q) || hiLookup('ac', a.n).toLowerCase().includes(q) || String(a.no).includes(q)));
        $('#ac-groups-wrap').innerHTML = acListHTML(acs);
        bindPanelEvents();
      };
      search.addEventListener('input', apply);
      filter.addEventListener('change', apply);
    }
  }

  /* ---------------------------------------------------------- legend & rail */
  function buildLegend() {
    const wrap = $('#legend-parties');
    const counts = {};
    DATA.acs.forEach((a) => { counts[a.p] = (counts[a.p] || 0) + 1; });
    wrap.innerHTML = Object.entries(DATA.palette).map(([code, info]) => {
      const seats = counts[code] || 0;
      return `
      <div class="legend__party" title="${htmlEsc(info.name)} ? ${htmlEsc(info.hi)} ? ${seats} ?????">
        <span><i class="legend__swatch" style="background:${info.base}"></i>${htmlEsc(PALETTE_LABELS[code] || code)}</span>
        <b class="legend__count">${seats}</b>
      </div>`;
    }).join('');
  }

  function buildZoneRail() {
    const rail = $('#zone-rail');
    rail.innerHTML = DATA.zones.map((z, i) => `
      <button class="zone-rail__btn" type="button" data-zone-idx="${i}" aria-label="Go to ${z.name} zone (${z.hi})" title="${z.name} · ${z.hi}">
        <span class="zone-rail__dot"></span><span class="zone-rail__label">${htmlEsc(z.hi)} · ${z.name}</span>
      </button>
    `).join('');
    rail.querySelectorAll('.zone-rail__btn').forEach((b) => {
      b.addEventListener('click', () => {
        const z = DATA.zones[Number(b.dataset.zoneIdx)];
        const routeDays = (window.UP_ROUTE && window.UP_ROUTE.days) || [];

        // Prefer today's itinerary day when it belongs to this zone; otherwise
        // keep the user on the active day if already in this zone; otherwise
        // jump to the first itinerary day of the clicked zone.
        let targetDayIdx = -1;
        if (todayDayIdx != null && routeDays[todayDayIdx] && routeDays[todayDayIdx].zone === z.name) {
          targetDayIdx = todayDayIdx;
        } else if (activeDayIdx != null && routeDays[activeDayIdx] && routeDays[activeDayIdx].zone === z.name) {
          targetDayIdx = activeDayIdx;
        } else {
          targetDayIdx = routeDays.findIndex((d) => d.zone === z.name);
        }

        if (targetDayIdx >= 0) jumpToDay(targetDayIdx);
        else jumpToKeyframe(z._zoneIndex);
      });
    });
  }

  /* -------------------------------------------------------------- tooltip */
  function showTooltip(a, x, y) {
    const c = DATA.palette[a.p] || DATA.palette.OTHER;
    const tip = $('#tooltip');
    tip.innerHTML = `
      <div class="tooltip__top"><span class="tooltip__no">विधानसभा ${a.no}</span><span class="tooltip__name">${htmlEsc(hiLookup('ac', a.n))}</span></div>
      <div class="tooltip__meta">${htmlEsc(hiLookup('district', a.z))} · ${htmlEsc(hiZone(a.zn))} · लोकसभा ${htmlEsc(hiLookup('ls', a.l))}</div>
      <div class="tooltip__result"><span class="tooltip__swatch" style="background:${c.base}"></span><b>${htmlEsc(PALETTE_LABELS[a.p] || a.p)} · ${htmlEsc(hiLookup('winner', a.w))}</b><span class="tooltip__margin">+${num(a.m)} (${a.mp}%)</span></div>
    `;
    tip.hidden = false;
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    const left = x == null ? window.innerWidth * 0.42 : Math.min(Math.max(10, x + 16), window.innerWidth - w - 10);
    const top = y == null ? window.innerHeight * 0.35 : Math.min(Math.max(70, y - h - 14), window.innerHeight - h - 10);
    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
  }

  function hideTooltip() {
    if (pinnedTooltip) return;
    $('#tooltip').hidden = true;
  }

  function selectAC(no, evt) {
    acPaths.forEach((p) => p.classList.remove('is-selected'));
    const path = acPaths.get(no);
    if (path) path.classList.add('is-selected');
    selectedAC = no;
    pinnedTooltip = true;
    showTooltip(byAC.get(no), evt && evt.clientX, evt && evt.clientY);
  }

  function bindMapInteraction() {
    const layer = $('#ac-layer');
    layer.addEventListener('pointerover', (e) => {
      const path = e.target.closest('.ac');
      if (!path) return;
      showTooltip(byAC.get(Number(path.dataset.no)), e.clientX, e.clientY);
    });
    layer.addEventListener('pointermove', (e) => {
      if (pinnedTooltip || !e.target.closest('.ac')) return;
      const a = byAC.get(Number(e.target.closest('.ac').dataset.no));
      showTooltip(a, e.clientX, e.clientY);
    });
    layer.addEventListener('pointerout', (e) => {
      if (!e.target.closest('.ac')) return;
      hideTooltip();
    });
    layer.addEventListener('click', (e) => {
      const path = e.target.closest('.ac');
      if (!path) return;
      const no = Number(path.dataset.no);
      if (pinnedTooltip && selectedAC === no) {
        pinnedTooltip = false;
        selectedAC = null;
        path.classList.remove('is-selected');
        $('#tooltip').hidden = true;
      } else selectAC(no, e);
    });
    layer.addEventListener('focusin', (e) => {
      const path = e.target.closest('.ac');
      if (path) showTooltip(byAC.get(Number(path.dataset.no)), null, null);
    });
    layer.addEventListener('focusout', hideTooltip);
    document.addEventListener('click', (e) => {
      if (pinnedTooltip && !e.target.closest('.ac') && !e.target.closest('[data-ac]') && !e.target.closest('#tooltip')) {
        pinnedTooltip = false;
        selectedAC = null;
        acPaths.forEach((p) => p.classList.remove('is-selected'));
        $('#tooltip').hidden = true;
      }
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { pinnedTooltip = false; $('#tooltip').hidden = true; } });
  }

  /* --------------------------------------------------- hide masthead on scroll */
  function bindMastheadScroll() {
    const masthead = $('#masthead');
    if (!masthead) return;
    let lastY = window.scrollY;
    let ticking = false;

    const update = () => {
      ticking = false;
      const y = window.scrollY;
      const delta = y - lastY;
      // Hide when scrolling down past the header height; show when scrolling up or near top.
      if (y < 40) {
        masthead.classList.remove('is-hidden');
      } else if (delta > 6) {
        masthead.classList.add('is-hidden');
      } else if (delta < -6) {
        masthead.classList.remove('is-hidden');
      }
      lastY = y;
    };

    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(update);
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    update();
  }

  function bindControls() {
    $('#legend-toggle').addEventListener('click', (e) => {
      const legend = $('#legend');
      const hidden = legend.classList.toggle('is-hidden');
      e.currentTarget.setAttribute('aria-expanded', String(!hidden));
    });
    $('#panel-handle').addEventListener('click', (e) => {
      const panel = $('#panel');
      const isMobile = window.innerWidth <= 760;
      if (isMobile) {
        const open = panel.classList.toggle('is-open');
        panel.classList.toggle('is-collapsed', !open);
        e.currentTarget.setAttribute('aria-expanded', String(open));
      } else {
        const collapsed = panel.classList.toggle('is-collapsed');
        e.currentTarget.setAttribute('aria-expanded', String(!collapsed));
      }
    });
    // Let the reader scroll the itinerary manually without the camera yanking
    // it back to the active day for a few seconds.
    const panelScroll = $('#panel-content');
    const markManualPanelScroll = () => { panelScrollLockUntil = performance.now() + 3000; };
    panelScroll.addEventListener('wheel', markManualPanelScroll, { passive: true });
    panelScroll.addEventListener('touchmove', markManualPanelScroll, { passive: true });

    let resizeTimer;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(buildTimeline, 220);
    });
    window.addEventListener('keydown', (e) => {
      if (e.target.matches('input, select')) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        const cur = Math.max(0, keyframes.findIndex((k) => k.key === activeChapterKey));
        jumpToKeyframe(Math.min(keyframes.length - 1, Math.max(0, cur + (e.key === 'ArrowRight' ? 1 : -1))));
      }
    });
  }

  /* ------------------------------------------------------------------ init */
  loadData().then((d) => {
    DATA = d;
    // Match today's Gregorian date to the itinerary day so the "today" city
    // can be highlighted. Itinerary dates are Devanagari (e.g. 30 दिसम्बर 2026).
    const todayKey = todayDateKey();
    const routeDays = window.UP_ROUTE && window.UP_ROUTE.days ? window.UP_ROUTE.days : [];
    for (let i = 0; i < routeDays.length; i++) {
      const dd = parseDevanagariDate(routeDays[i].date);
      if (dd) { const k = dd.getDate() + '-' + dd.getMonth() + '-' + dd.getFullYear(); if (k === todayKey) { todayDayIdx = i; break; } }
    }
    if (todayDayIdx != null) {
      const td = routeDays[todayDayIdx];
      const elToday = $('#journey-today');
      if (elToday) elToday.textContent = `दिन ${String(td.day).padStart(2, '0')} · ${td.date} (${td.zone_hi || td.zone})`;
    }
    buildMapImage();
    keyframes = buildKeyframes();
    buildMap();
    buildHighways();
    buildRoutePath();
    buildLegend();
    buildZoneRail();
    bindMapInteraction();
    bindControls();
    bindMastheadScroll();
    buildTimeline();
    if (todayDayIdx != null) {
      const td = window.UP_ROUTE.days[todayDayIdx];
      const dist = (td.start_lens + td.end_lens) / 2;
      const p = Math.min(1, Math.max(0, dist / routeTotal));
      const scrollable = Math.max(1, $('#s2').offsetHeight - window.innerHeight);
      window.scrollTo({ top: $('#s2').offsetTop + p * scrollable, behavior: 'instant' });
      lastProgress = p;
      if (tl) tl.progress(p);
      applyChapter(chapterForProgress(p));
      updateJourneyDay(p);
      $('#progress-bar').style.width = `${(p * 100).toFixed(2)}%`;
    } else {
      applyChapter(0);
      updateJourneyDay(0);
      $('#progress-bar').style.width = '0%';
    }
    if (window.innerWidth <= 760) {
      $('#legend').classList.add('is-hidden');
      $('#legend-toggle').setAttribute('aria-expanded', 'false');
    }
    hideLoader();
  }).catch((err) => {
    console.error(err);
    hideLoader();
    $('#panel-content').innerHTML = `<div class="panel__kicker">डेटा त्रुटि</div><h2>मानचित्र डेटा लोड नहीं हो सका</h2><p class="panel__lede">${htmlEsc(err.message)}</p>`;
  });
})();
