import json, math, os, sys, time, urllib.request, urllib.parse

CACHE = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".cache")
os.makedirs(os.path.join(CACHE, "osm"), exist_ok=True)
EP = "https://maps.mail.ru/osm/tools/overpass/api/interpreter"
UA = "Mozilla/5.0 (compatible; wargame-atlas/1.0)"

N = 30
KM = 3.0
CELL = KM * 1000.0 / N
VB = 2400
PAD = 130
TOPY = 230
MAPW = VB - 2 * PAD
MAPH = MAPW

LC_COLOR = {"O": "#44532F", "h": "#565A36", "H": "#6B5330", "F": "#1C3526", "W": "#163D5A"}
DEN_COLOR = {1: "#8C7B5C", 2: "#B9A47E", 3: "#E0CFA8"}


def bbox(center, km):
    lat, lon = center
    dlat = (km / 2) / 111.32
    dlon = (km / 2) / (111.32 * math.cos(math.radians(lat)))
    return (lat - dlat, lon - dlon, lat + dlat, lon + dlon)


def overpass(q, tries=9):
    for i in range(tries):
        try:
            data = urllib.parse.urlencode({"data": q}).encode()
            req = urllib.request.Request(EP, data=data, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=300) as r:
                return json.loads(r.read().decode())
        except Exception as e:
            print(f"    retry {i+1}: {e}", file=sys.stderr)
            time.sleep(10)
    raise RuntimeError("overpass failed")


def fetch_osm(site):
    p = os.path.join(CACHE, "osm", site["id"] + ".json")
    if os.path.exists(p):
        return json.load(open(p, encoding="utf-8"))
    B = bbox((site["lat"], site["lon"]), KM)
    bb = f"{B[0]:.5f},{B[1]:.5f},{B[2]:.5f},{B[3]:.5f}"
    q = f"""[out:json][timeout:300];
(
  way["building"]({bb});
  way["highway"~"^(trunk|primary|secondary|tertiary|unclassified|residential|service)$"]({bb});
  way["waterway"~"^(river|stream|canal|ditch)$"]({bb});
  way["natural"="water"]({bb});
  way["natural"="wood"]({bb});
  rel["natural"="wood"]({bb});
  way["landuse"="forest"]({bb});
  rel["landuse"="forest"]({bb});
  way["landuse"="military"]({bb});
  relation["landuse"="military"]({bb});
);
out geom;"""
    d = overpass(q)
    json.dump(d, open(p, "w", encoding="utf-8"))
    time.sleep(2)
    return d


def fetch_dem(site, B, points=None):
    p = os.path.join(CACHE, site["id"] + ".dem.json")
    if os.path.exists(p):
        return json.load(open(p))["grid"]
    if points is None:
        points = []
        for r in range(N):
            for c in range(N):
                points.append((B[0] + (B[2] - B[0]) * (r + .5) / N,
                               B[1] + (B[3] - B[1]) * (c + .5) / N))
    pts = points
    vals = []
    for i in range(0, len(pts), 100):
        chunk = pts[i:i + 100]
        locs = "|".join(f"{a:.6f},{b:.6f}" for a, b in chunk)
        url = f"https://api.opentopodata.org/v1/eudem25m?locations={urllib.parse.quote(locs)}"
        for k in range(4):
            try:
                with urllib.request.urlopen(url, timeout=90) as r:
                    d = json.loads(r.read().decode())
                if d.get("status") != "OK":
                    raise RuntimeError(d.get("status"))
                vals.extend([x["elevation"] for x in d["results"]])
                break
            except Exception as e:
                print(f"    dem retry {k+1}: {e}", file=sys.stderr)
                time.sleep(5)
        else:
            vals.extend([None] * len(chunk))
        time.sleep(1.1)
    grid = [vals[r * N:(r + 1) * N] for r in range(N)]
    med = sorted(v for row in grid for v in row if v)[len([v for row in grid for v in row if v]) // 2]
    grid = [[v if v is not None else med for v in row] for row in grid]
    json.dump({"grid": grid}, open(p, "w"))
    return grid
