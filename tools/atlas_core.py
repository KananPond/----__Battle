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


def write_json(path, obj):
    """原子写 JSON：先写临时文件再 replace，避免中途被杀留下截断文件。"""
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f)
    os.replace(tmp, path)


def read_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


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
        return read_json(p)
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
    write_json(p, d)
    time.sleep(2)
    return d


def fetch_dem(site, B, points):
    """按给定采样点取高程。

    采样点必须由调用方用 hex_m 生成（六角格心）。这里刻意不提供「方格网」默认值——
    以前那个默认分支和 classify 传入的六角点是两套坐标，谁不传 points 就会写出一份方格网
    DEM，而缓存键只有 site id，错一次就永久缓存。
    """
    if points is None:
        raise ValueError("fetch_dem 需要显式传入六角格心采样点（用 atlas_build.hex_m 生成）")
    p = os.path.join(CACHE, site["id"] + ".dem.json")
    if os.path.exists(p):
        return read_json(p)["grid"]
    pts = points
    vals = []
    for i in range(0, len(pts), 100):
        chunk = pts[i:i + 100]
        locs = "|".join(f"{a:.6f},{b:.6f}" for a, b in chunk)
        url = f"https://api.opentopodata.org/v1/eudem25m?locations={urllib.parse.quote(locs)}"
        got = None
        for k in range(4):
            try:
                req = urllib.request.Request(url, headers={"User-Agent": UA})
                with urllib.request.urlopen(req, timeout=90) as r:
                    d = json.loads(r.read().decode("utf-8"))
                if d.get("status") != "OK":
                    raise RuntimeError(d.get("status"))
                res = d.get("results") or []
                if len(res) != len(chunk):
                    raise RuntimeError(f"DEM 返回 {len(res)} 条，请求了 {len(chunk)} 条")
                got = [x["elevation"] for x in res]
                break
            except Exception as e:
                print(f"    dem retry {k+1}: {e}", file=sys.stderr)
                time.sleep(5)
        if got is None:
            raise RuntimeError(f"DEM 采样失败：{site['id']} 第 {i // 100 + 1} 批，4 次重试均未成功")
        vals.extend(got)
        time.sleep(1.1)
    if len(vals) != N * N:
        raise RuntimeError(f"DEM 点数不符：{site['id']} 收到 {len(vals)}，应为 {N * N}")
    grid = [vals[r * N:(r + 1) * N] for r in range(N)]
    known = [v for row in grid for v in row if v is not None]
    if not known:
        raise RuntimeError(f"DEM 全为空：{site['id']}")
    med = sorted(known)[len(known) // 2]
    grid = [[v if v is not None else med for v in row] for row in grid]
    write_json(p, {"grid": grid})
    return grid
