import json, os, time, urllib.request, urllib.parse, sys

CACHE = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".cache")
os.makedirs(CACHE, exist_ok=True)
EP = "https://maps.mail.ru/osm/tools/overpass/api/interpreter"
UA = "Mozilla/5.0 (compatible; wargame-atlas/1.0)"

REGIONS = {
    "DE-Brandenburg": (52.85, 12.20, 53.12, 12.58),
    "PL-Wielkopolska": (52.18, 17.35, 52.45, 17.75),
    "DE-Hessen": (50.60, 9.60, 50.88, 10.00),
    "DE-Franken": (49.78, 10.30, 50.06, 10.70),
    "CZ-Bohemia": (50.00, 14.80, 50.28, 15.18),
    "PL-Silesia": (50.60, 17.50, 50.88, 17.90),
}

def overpass(q, tries=5):
    for i in range(tries):
        try:
            data = urllib.parse.urlencode({"data": q}).encode()
            req = urllib.request.Request(EP, data=data, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=180) as r:
                return json.loads(r.read().decode())
        except Exception as e:
            print(f"  retry {i+1}: {e}", file=sys.stderr)
            time.sleep(6)
    return {"elements": []}

out = {}
for name, (a, b, c, d) in REGIONS.items():
    q = f"""[out:json][timeout:120];
node["place"~"^(village|town|hamlet)$"]({a},{b},{c},{d});
out tags center;"""
    print(f"== {name}", file=sys.stderr)
    els = overpass(q).get("elements", [])
    rows = []
    for e in els:
        t = e.get("tags", {})
        if not t.get("name"):
            continue
        rows.append({"name": t["name"], "kind": t["place"],
                     "lat": round(e["lat"], 5), "lon": round(e["lon"], 5),
                     "pop": t.get("population")})
    out[name] = rows
    print(f"  {len(rows)} places", file=sys.stderr)
    time.sleep(2)

json.dump(out, open(os.path.join(CACHE, "regions.json"), "w"), ensure_ascii=False, indent=1)
for name, rows in out.items():
    vs = [r for r in rows if r["kind"] == "village"]
    ts = [r for r in rows if r["kind"] == "town"]
    print(f"\n### {name}  village={len(vs)} town={len(ts)}")
    print("  towns:", ", ".join(f'{t["name"]}({t["lat"]},{t["lon"]})' for t in ts[:6]))
    print("  villages:", ", ".join(v["name"] for v in vs[:14]))
