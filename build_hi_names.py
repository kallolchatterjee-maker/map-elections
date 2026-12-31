"""Generate Hindi names for constituencies, districts, LS seats and winners.

Reads data/up_map_data.json and writes:
  - data/up_hi_names.json  (reusable JSON dictionary)
  - data/up_hi_names.js    (window.UP_HI_NAMES for file:// and GitHub Pages)
"""

import json
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA_FILE = ROOT / "data" / "up_map_data.json"
OUT_JSON = ROOT / "data" / "up_hi_names.json"
OUT_JS = ROOT / "data" / "up_hi_names.js"

STRIP_SUFFIX = (
    " Jila", " Mahanagar", " Zila", " Gramin", " Uttar", " Dakshin",
)


def strip_zila_suffix(name: str) -> str:
    for suffix in STRIP_SUFFIX:
        if name.endswith(suffix):
            return name[: -len(suffix)]
    return name


def translate_batch(strings):
    joined = "\n".join(strings)
    url = (
        "https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=hi&dt=t&q="
        + urllib.parse.quote(joined)
    )
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
            translated = "".join(seg[0] or "" for seg in (payload[0] or []))
            parts = [p.strip().lstrip("-–— ").strip() for p in translated.split("\n")]
            if len(parts) == len(strings) and all(parts):
                return parts
        except Exception as exc:
            print(f"  retry after error: {exc}")
        time.sleep(1.5)

    # Fallback: translate one by one so a single odd line cannot break a batch.
    out = []
    for s in strings:
        q = urllib.parse.quote(s)
        url = f"https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=hi&dt=t&q={q}"
        try:
            with urllib.request.urlopen(url, timeout=30) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
            out.append("".join(seg[0] or "" for seg in (payload[0] or [])).strip() or s)
        except Exception:
            out.append(s)
        time.sleep(0.2)
    return out


def main():
    data = json.loads(DATA_FILE.read_text(encoding="utf-8"))
    acs = data["acs"]
    zilas = data["zilas"]
    zones = data["zones"]

    ac_names = sorted({a["n"] for a in acs if a.get("n")})
    district_names = sorted(
        {a["z"] for a in acs if a.get("z")}
        | {a["a"] for a in acs if a.get("a")}
        | {z["name"] for z in zilas if z.get("name")}
        | {strip_zila_suffix(z["name"]) for z in zilas if z.get("name")}
        | {strip_zila_suffix(a["z"]) for a in acs if a.get("z")}
    )
    ls_names = sorted({a["l"] for a in acs if a.get("l")})
    winner_names = sorted({a["w"] for a in acs if a.get("w")})

    all_unique = sorted(set(ac_names + district_names + ls_names + winner_names))
    cache = {}
    batch_size = 50
    print(f"Translating {len(all_unique)} unique strings...")
    for i in range(0, len(all_unique), batch_size):
        batch = all_unique[i : i + batch_size]
        results = translate_batch(batch)
        for en, hi in zip(batch, results):
            cache[en] = hi
        print(f"  {min(i + batch_size, len(all_unique))}/{len(all_unique)}")
        time.sleep(0.3)

    result = {
        "zones": {z["name"]: z["hi"] for z in zones},
        "ac": {n: cache.get(n, n) for n in ac_names},
        "district": {n: cache.get(n, n) for n in district_names},
        "ls": {n: cache.get(n, n) for n in ls_names},
        "winner": {n: cache.get(n, n) for n in winner_names},
    }

    compact = json.dumps(result, ensure_ascii=False, separators=(",", ":"))
    OUT_JSON.write_text(compact, encoding="utf-8")
    OUT_JS.write_text("window.UP_HI_NAMES=" + compact + ";\n", encoding="utf-8")
    print(f"Wrote {OUT_JSON.name} and {OUT_JS.name}")


if __name__ == "__main__":
    main()
