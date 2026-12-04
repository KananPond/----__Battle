import json, math, os, sys, traceback

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from atlas_core import (CACHE, N, KM, CELL, LC_COLOR, DEN_COLOR,
                        bbox, fetch_osm, fetch_dem, write_json)

RX, RY, SCALE = 48.0, 36.0, 0.72
VBW, VBH = 2400, 2700
OX, OY = 120.0, 228.0
BASE = dict(LC_COLOR)
BASE["U"] = "#2E2B24"
BASE["u"] = "#302E27"


def hex_m(c, r):
    return ((c + 0.5) * CELL, (r + 0.5) * CELL + (c % 2) * CELL / 2)


def px(xm):
    return OX + xm * SCALE


def py(ym):
    return OY + (3000.0 - ym) * SCALE


def hexpts(c, r):
    xm, ym = hex_m(c, r)
    cx, cy = px(xm), py(ym)
    return [(cx - RX / 2, cy - RY), (cx + RX / 2, cy - RY), (cx + RX, cy),
            (cx + RX / 2, cy + RY), (cx - RX / 2, cy + RY), (cx - RX, cy)]


def hex_neighbors(c, r):
    """六个邻格，与 Dev/Exp_js/src/protocol/hex.js 的 neighbors() 逐条一致。

    奇数列向北偏半格，所以奇偶两套偏移不同：奇数列的东北/东南邻在 r+1/r，
    偶数列在 r/r-1。用 3×3 方格窗口代替会把跨列的非邻格算进来。
    """
    if c % 2 == 1:
        return [(c, r + 1), (c, r - 1), (c + 1, r + 1), (c + 1, r), (c - 1, r + 1), (c - 1, r)]
    return [(c, r + 1), (c, r - 1), (c + 1, r), (c + 1, r - 1), (c - 1, r), (c - 1, r - 1)]


def hex_ring(c, r):
    """自身 + 六个邻格，格式 (col, row)，按边界裁掉越界项。"""
    return [(cc, rr) for cc, rr in [(c, r)] + hex_neighbors(c, r) if 0 <= cc < N and 0 <= rr < N]



def pts_attr(p):
    return " ".join(f"{x:.1f},{y:.1f}" for x, y in p)


def poly_area(p):
    s = 0.0
    for i in range(len(p) - 1):
        s += p[i][0] * p[i + 1][1] - p[i + 1][0] * p[i][1]
    return abs(s) / 2.0


def inside(pt, poly):
    x, y = pt
    c = False
    n = len(poly)
    for i in range(n):
        x1, y1 = poly[i]
        x2, y2 = poly[(i + 1) % n]
        if ((y1 > y) != (y2 > y)) and (x < (x2 - x1) * (y - y1) / (y2 - y1 + 1e-12) + x1):
            c = not c
    return c


def dist_seg(p, a, b):
    px_, py_ = p
    ax, ay = a
    bx, by = b
    dx, dy = bx - ax, by - ay
    if dx == 0 and dy == 0:
        return math.hypot(px_ - ax, py_ - ay)
    t = max(0, min(1, ((px_ - ax) * dx + (py_ - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(px_ - (ax + t * dx), py_ - (ay + t * dy))


def classify(site, els, B):
    lat0 = (B[0] + B[2]) / 2
    KY = 111320.0
    KX = KY * math.cos(math.radians(lat0))

    def to_m(lat, lon):
        return ((lon - B[1]) * KX, (lat - B[0]) * KY)

    bld, forest, water, roads, streams = [], [], [], [], []
    mil = False

    for e in els:
        tags = e.get("tags", {})
        if tags.get("landuse") == "military":
            mil = True
        if e["type"] == "relation":
            if tags.get("natural") == "wood" or tags.get("landuse") == "forest":
                for m in e.get("members", []):
                    g = m.get("geometry")
                    if g and len(g) >= 3 and m.get("role") in ("outer", ""):
                        forest.append([to_m(p["lat"], p["lon"]) for p in g if "lat" in p])
            continue
        g = e.get("geometry") or []
        if len(g) < 2:
            continue
        p = [to_m(q["lat"], q["lon"]) for q in g]
        if "building" in tags:
            if len(p) >= 3:
                bld.append(p)
        elif "highway" in tags:
            roads.append({"cls": tags["highway"], "p": p})
        elif "waterway" in tags:
            streams.append({"kind": tags["waterway"], "p": p})
        elif tags.get("natural") == "water":
            if len(p) >= 3:
                water.append(p)
        elif tags.get("natural") == "wood" or tags.get("landuse") == "forest":
            if len(p) >= 3:
                forest.append(p)

    pts = []
    for r in range(N):
        for c in range(N):
            xm, ym = hex_m(c, r)
            pts.append((B[0] + ym / KY, B[1] + xm / KX))
    elev = fetch_dem(site, B, pts)
    vals = sorted(v for row in elev for v in row)
    lo, hi = vals[0], vals[-1]
    relief = hi - lo
    if relief < 25:
        TH_H = TH_h = hi + 1
    else:
        TH_H = vals[int(len(vals) * 0.90)]
        TH_h = vals[int(len(vals) * 0.70)]

    bcent = []
    for p in bld:
        bcent.append(((sum(q[0] for q in p) / len(p), sum(q[1] for q in p) / len(p)), poly_area(p)))

    land, den, area_sum, cnt = [], [], [], []
    for r in range(N):
        lr, dr, ar, cr = [], [], [], []
        for c in range(N):
            xm, ym = hex_m(c, r)
            pt = (xm, ym)
            h = elev[r][c]
            in_w = any(inside(pt, w) for w in water)
            riv = False
            for s in streams:
                lim = 40 if s["kind"] in ("river", "canal") else 22
                for a, b in zip(s["p"], s["p"][1:]):
                    if dist_seg(pt, a, b) < lim:
                        riv = True
                        break
                if riv:
                    break
            in_f = any(inside(pt, f) for f in forest)
            if in_w or riv:
                lc = "W"
            elif in_f:
                lc = "F"
            elif h >= TH_H:
                lc = "H"
            elif h >= TH_h:
                lc = "h"
            else:
                lc = "O"
            lr.append(lc)

            s_area, s_cnt = 0.0, 0
            for (bx, by), a in bcent:
                if abs(bx - xm) <= 50 and abs(by - ym) <= 50:
                    s_area += a
                    s_cnt += 1
            ratio = s_area / (CELL * CELL)
            d = 0 if s_cnt == 0 else (1 if ratio < 0.10 else (2 if ratio < 0.26 else 3))
            dr.append(d)
            ar.append(round(ratio, 4))
            cr.append(s_cnt)
        land.append(lr)
        den.append(dr)
        area_sum.append(ar)
        cnt.append(cr)

    land = smooth_land(land)

    terr = []
    for r in range(N):
        row = []
        for c in range(N):
            if land[r][c] == "W":
                row.append("W")
            elif den[r][c] >= 2:
                row.append("U")
            elif den[r][c] == 1:
                row.append("u")
            else:
                row.append(land[r][c])
        terr.append(row)

    return dict(bld=bld, bcent=bcent, forest=forest, water=water, roads=roads,
                streams=streams, elev=elev, land=land, ter=terr, den=den,
                area=area_sum, bcount=cnt, military=mil,
                proj=(KX, KY), bbox=B)


def hex_distance(a, b):
    """六角格距离，与 hex.js 的 distance() 同式（odd-q offset → cube）。

    注意不能用 abs(dr)+abs(dc)：offset 坐标下的曼哈顿距离 7，对应的真实格距可能只有 5~6，
    会造成「看起来间隔 7 格、实际只隔 5 格」的目标点。
    """
    q1, r1 = a
    q2, r2 = b
    rr1 = r1 - q1 // 2
    rr2 = r2 - q2 // 2
    s1 = -q1 - rr1
    s2 = -q2 - rr2
    return max(abs(q1 - q2), abs(rr1 - rr2), abs(s1 - s2))


MIN_OBJ_GAP = 7


def pick_objectives(T, D, E):
    cands = []
    ev = sorted(v for row in E for v in row)
    lo, hi = ev[0], ev[-1]
    for r in range(N):
        for c in range(N):
            if T[r][c] == "W":
                continue
            if r < 3 or r > N - 4 or c < 3 or c > N - 4:
                continue
            score = D[r][c] * 6 + (E[r][c] - lo) / max(1.0, hi - lo) * 10
            cands.append((score, r, c))
    cands.sort(reverse=True)
    out = []

    def far(r, c):
        return all(hex_distance((c, r), (cc, rr)) >= MIN_OBJ_GAP for _, rr, cc in out)

    for _, r, c in cands:
        if len(out) >= 5:
            break
        if far(r, c):
            out.append((0, r, c))
    if len(out) < 5:
        # 候选点不够时逐步放宽，但绝不低于下限的一半——宁可报错也不出非法图
        for gap in range(MIN_OBJ_GAP - 1, MIN_OBJ_GAP // 2 - 1, -1):
            for _, r, c in cands:
                if len(out) >= 5:
                    break
                if all((r, c) != (rr, cc) and hex_distance((c, r), (cc, rr)) >= gap for _, rr, cc in out):
                    out.append((0, r, c))
            if len(out) >= 5:
                break
    return [(i + 1, c, r) for i, (_, r, c) in enumerate(out)]


def smooth_land(L):
    NAT = {"O", "h", "H"}
    out = [row[:] for row in L]
    for r in range(N):
        for c in range(N):
            if L[r][c] not in NAT:
                continue
            cnt = {}
            for cc, rr in hex_ring(c, r):
                if L[rr][cc] in NAT:
                    cnt[L[rr][cc]] = cnt.get(L[rr][cc], 0) + 1
            if not cnt:
                continue
            out[r][c] = max(cnt.items(), key=lambda x: x[1])[0]
    return out


def shade(E):
    raw = []
    for r in range(N):
        row = []
        for c in range(N):
            hx = E[r][min(N - 1, c + 1)] - E[r][max(0, c - 1)]
            hy = E[min(N - 1, r + 1)][c] - E[max(0, r - 1)][c]
            row.append(max(-1.0, min(1.0, (-hx * 0.7 - hy * 0.7) / 40.0)))
        raw.append(row)
    out = []
    for r in range(N):
        row = []
        for c in range(N):
            s, n = 0.0, 0
            for cc, rr in hex_ring(c, r):
                s += raw[rr][cc]
                n += 1
            row.append(s / n)
        out.append(row)
    return out


def render(site, M):
    T, D, E, L = M["ter"], M["den"], M["elev"], M["land"]
    S = M["proj"]
    B = M["bbox"]

    def mp(x, y):
        return px(x), py(y)

    s = []
    a = s.append
    a(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {VBW} {VBH}" width="100%" '
      f'font-family="Noto Sans SC, Source Han Sans SC, system-ui, sans-serif">')
    a(f'<rect width="{VBW}" height="{VBH}" fill="#0B1016"/>')
    a('<defs>')
    a('<pattern id="wood" width="10" height="10" patternUnits="userSpaceOnUse">'
      '<circle cx="2.5" cy="2.5" r="1.4" fill="#2E6040"/><circle cx="7.5" cy="6.5" r="1.4" fill="#2E6040"/>'
      '</pattern>')
    a('<pattern id="den2" width="7" height="7" patternUnits="userSpaceOnUse">'
      '<path d="M0 7L7 0" stroke="#B9A47E" stroke-width="1.1" opacity="0.85"/></pattern>')
    a(f'<clipPath id="mapclip"><rect x="{OX-10}" y="{OY-10}" width="2190" height="2200"/></clipPath>')
    a('</defs>')

    a(f'<text x="120" y="66" fill="#EDE8DC" font-size="42" font-weight="500">'
      f'{site["name"]} · {site["theme"]}</text>')
    a(f'<text x="120" y="106" fill="#93A0AD" font-size="22">'
      f'{site["id"]}　|　{site["region"]}　|　中心 {site["lat"]:.5f}N, {site["lon"]:.5f}E　|　'
      f'3km × 3km · 30 × 30 六角格</text>')
    a(f'<text x="120" y="140" fill="#6E7C8A" font-size="19">'
      f'校验范围　S {B[0]:.5f}　W {B[1]:.5f}　N {B[2]:.5f}　E {B[3]:.5f}</text>')

    for r in range(N):
        for c in range(N):
            a(f'<polygon points="{pts_attr(hexpts(c, r))}" fill="{BASE[M["land"][r][c]]}"/>')

    sh = shade(E)
    for r in range(N):
        for c in range(N):
            v = sh[r][c]
            if abs(v) < 0.06:
                continue
            col = "#FFFFFF" if v > 0 else "#000000"
            a(f'<polygon points="{pts_attr(hexpts(c, r))}" fill="{col}" opacity="{abs(v)*0.26:.3f}"/>')

    a('<g clip-path="url(#mapclip)">')

    fp = []
    for f in M["forest"]:
        f0 = [mp(x, y) for x, y in f]
        fp.append("M" + " L".join(f"{x:.1f} {y:.1f}" for x, y in f0) + " Z")
    if fp:
        a(f'<path d="{" ".join(fp)}" fill="url(#wood)" fill-rule="evenodd" opacity="0.95"/>')

    tiers = {1: [], 2: [], 3: []}
    for p in M["bld"]:
        cx = sum(q[0] for q in p) / len(p)
        cy = sum(q[1] for q in p) / len(p)
        c = min(N - 1, max(0, int(cx / CELL)))
        r = min(N - 1, max(0, int((cy - (c % 2) * CELL / 2) / CELL)))
        d = D[r][c]
        if d == 0:
            d = 1
        pp = [mp(x, y) for x, y in p]
        tiers[d].append("M" + " L".join(f"{x:.1f} {y:.1f}" for x, y in pp) + " Z")

    for d in (1, 2, 3):
        if not tiers[d]:
            continue
        a(f'<path d="{" ".join(tiers[d])}" fill="{DEN_COLOR[d]}" fill-rule="evenodd" '
          f'stroke="#0B1016" stroke-width="{0.5 if d==1 else 0.9}"/>')

    for st in M["streams"]:
        if st["kind"] == "ditch":
            continue
        p = [mp(x, y) for x, y in st["p"]]
        d = "M" + " L".join(f"{x:.1f} {y:.1f}" for x, y in p)
        w = 7 if st["kind"] in ("river", "canal") else 3
        a(f'<path d="{d}" fill="none" stroke="#0E2F49" stroke-width="{w+3}" stroke-linecap="round"/>')
        a(f'<path d="{d}" fill="none" stroke="#4FA8D8" stroke-width="{w}" stroke-linecap="round"/>')

    for rd in M["roads"]:
        p = [mp(x, y) for x, y in rd["p"]]
        d = "M" + " L".join(f"{x:.1f} {y:.1f}" for x, y in p)
        w = {"trunk": 9, "primary": 7.5, "secondary": 6, "tertiary": 5,
             "unclassified": 3.4, "residential": 3.2, "service": 2}.get(rd["cls"], 2)
        a(f'<path d="{d}" fill="none" stroke="#1A1712" stroke-width="{w+2.4}" stroke-linecap="round"/>')
        a(f'<path d="{d}" fill="none" stroke="#D9C58C" stroke-width="{w}" stroke-linecap="round"/>')

    a('</g>')

    gp = []
    for r in range(N):
        for c in range(N):
            gp.append(pts_attr(hexpts(c, r)))
    a('<g fill="none" stroke="#0B1016" stroke-width="1.3" opacity="0.55">')
    for g in gp:
        a(f'<polygon points="{g}"/>')
    a('</g>')

    for i, c, r in M["obj"]:
        xm, ym = hex_m(c, r)
        cx, cy = px(xm), py(ym)
        a(f'<circle cx="{cx:.0f}" cy="{cy:.0f}" r="26" fill="#0B1016" opacity="0.75"/>')
        a(f'<circle cx="{cx:.0f}" cy="{cy:.0f}" r="21" fill="none" stroke="#E2574C" stroke-width="5"/>')
        a(f'<text x="{cx:.0f}" y="{cy+8:.0f}" fill="#F3A19A" font-size="22" font-weight="500" '
          f'text-anchor="middle">O{i}</text>')

    for c in range(0, N, 5):
        xm, _ = hex_m(c, 0)
        a(f'<text x="{px(xm):.0f}" y="{OY+2246:.0f}" fill="#5F6B78" font-size="18" text-anchor="middle">{c}</text>')
    for r in range(0, N, 5):
        xm, ym = hex_m(0, r)
        a(f'<text x="{OX-58:.0f}" y="{py(ym)+7:.0f}" fill="#5F6B78" font-size="18" text-anchor="end">{r}</text>')

    for i in range(5):
        la = B[0] + (B[2] - B[0]) * i / 4
        y = py((la - B[0]) * 111320.0)
        a(f'<line x1="{OX-30}" y1="{y:.0f}" x2="{OX-18}" y2="{y:.0f}" stroke="#4A5561" stroke-width="2"/>')
        a(f'<text x="{OX-38}" y="{y+6:.0f}" fill="#7C8894" font-size="16" text-anchor="end">{la:.4f}</text>')
    for i in range(5):
        lo = B[1] + (B[3] - B[1]) * i / 4
        x = px((lo - B[1]) * M["proj"][0])
        a(f'<line x1="{x:.0f}" y1="{OY+2196}" x2="{x:.0f}" y2="{OY+2208}" stroke="#4A5561" stroke-width="2"/>')
        a(f'<text x="{x:.0f}" y="{OY+2278:.0f}" fill="#7C8894" font-size="16" text-anchor="middle">{lo:.4f}</text>')

    sx = OX
    sy = OY + 2320
    a(f'<line x1="{sx}" y1="{sy}" x2="{sx+1000*SCALE:.0f}" y2="{sy}" stroke="#C9D2DA" stroke-width="4"/>')
    for i in (0, 1):
        xx = sx + i * 1000 * SCALE
        a(f'<line x1="{xx:.0f}" y1="{sy-9}" x2="{xx:.0f}" y2="{sy+9}" stroke="#C9D2DA" stroke-width="4"/>')
    a(f'<text x="{sx+1000*SCALE+16:.0f}" y="{sy+8}" fill="#C9D2DA" font-size="21">1 km</text>')

    a(f'<g transform="translate({VBW-150},{OY-40})">'
      f'<path d="M0 40L0 -6M0 -6L-9 8M0 -6L9 8" stroke="#93A0AD" stroke-width="3.4" fill="none"/>'
      f'<text x="0" y="-16" fill="#93A0AD" font-size="20" text-anchor="middle">N</text></g>')

    ly = 2604
    a(f'<text x="120" y="{ly}" fill="#93A0AD" font-size="20">地形</text>')
    items = [("开阔地", "O"), ("缓丘", "h"), ("高地", "H"), ("树林", "F"), ("河流", "W")]
    for i, (lab, k) in enumerate(items):
        x = 200 + i * 150
        a(f'<rect x="{x}" y="{ly-15}" width="26" height="18" rx="3" fill="{BASE[k]}" stroke="#3A4550"/>')
        a(f'<text x="{x+34}" y="{ly}" fill="#A9B4BF" font-size="19">{lab}</text>')

    a(f'<text x="980" y="{ly}" fill="#93A0AD" font-size="20">建筑密度</text>')
    for i, (lab, d) in enumerate([("零散", 1), ("村落", 2), ("密集街区", 3)]):
        x = 1090 + i * 150
        a(f'<rect x="{x}" y="{ly-15}" width="26" height="18" rx="3" fill="{DEN_COLOR[d]}" stroke="#3A4550"/>')
        a(f'<text x="{x+34}" y="{ly}" fill="#A9B4BF" font-size="19">{lab}</text>')

    a(f'<line x1="1580" y1="{ly-6}" x2="1620" y2="{ly-6}" stroke="#D9C58C" stroke-width="5"/>')
    a(f'<text x="1628" y="{ly}" fill="#A9B4BF" font-size="19">道路</text>')
    a(f'<line x1="1710" y1="{ly-6}" x2="1750" y2="{ly-6}" stroke="#4FA8D8" stroke-width="5"/>')
    a(f'<text x="1758" y="{ly}" fill="#A9B4BF" font-size="19">河流</text>')
    a(f'<circle cx="1846" cy="{ly-6}" r="12" fill="none" stroke="#E2574C" stroke-width="4"/>')
    a(f'<text x="1866" y="{ly}" fill="#A9B4BF" font-size="19">目标点</text>')
    a(f'<text x="120" y="{ly+44}" fill="#55616D" font-size="17">'
      f'数据：OpenStreetMap contributors (ODbL) + EU-DEM v1.1 25m　|　'
      f'自绘六角格，未使用境外地图瓦片　|　坐标为推演范围，不作导航用途</text>')
    a("</svg>")
    return "\n".join(s)


def build(site, outdir):
    print(f"[{site['id']}] fetch osm", file=sys.stderr)
    els = fetch_osm(site)["elements"]
    B = bbox((site["lat"], site["lon"]), KM)
    print(f"[{site['id']}] classify ({len(els)} el)", file=sys.stderr)
    M = classify(site, els, B)
    M["obj"] = pick_objectives(M["ter"], M["den"], M["elev"])

    svg = render(site, M)
    svg_path = os.path.join(outdir, site["id"] + ".svg")
    tmp_svg = svg_path + ".tmp"
    with open(tmp_svg, "w", encoding="utf-8") as f:
        f.write(svg)
    os.replace(tmp_svg, svg_path)

    stats = {}
    for r in range(N):
        for c in range(N):
            stats[M["ter"][r][c]] = stats.get(M["ter"][r][c], 0) + 1

    cfg = {
        "id": site["id"], "name": site["name"], "tier": site["tier"],
        "region": site["region"], "theme": site["theme"],
        "center": {"lat": site["lat"], "lon": site["lon"]},
        "bbox": {"south": round(B[0], 6), "west": round(B[1], 6),
                 "north": round(B[2], 6), "east": round(B[3], 6)},
        "grid": {"cols": N, "rows": N, "hex_m": int(CELL), "size_m": 3000},
        "military_in_bbox": M["military"],
        "composition": stats,
        "objectives": [{"id": f"O{i}", "hex": [c, r]} for i, c, r in M["obj"]],
        "terrain": M["ter"],
        "landcover": M["land"],
        "building_density": M["den"],
        "elevation_m": [[round(v, 1) for v in row] for row in M["elev"]],
        "sources": ["OpenStreetMap contributors (ODbL)", "EU-DEM v1.1 25m via opentopodata.org"],
        "note": ("坐标供校验；地形由真实地理数据推算，六角格为推演抽象，不作导航用途。"
                 "terrain / landcover / building_density / elevation_m 均为 [row][col]，"
                 "row 0 = 最南一行、col 0 = 最西一列（R-1.1：左下为 [0,0]，row 增大向北）。"),
    }
    write_json(os.path.join(outdir, site["id"] + ".json"), cfg)
    print(f"[{site['id']}] ok  {stats}  obj={M['obj']}", file=sys.stderr)
    return cfg


if __name__ == "__main__":
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    sites = json.load(open(os.path.join(root, "tools", "atlas_sites.json"), encoding="utf-8"))
    which = sys.argv[1] if len(sys.argv) > 1 else None
    outdir = os.path.join(root, "Dev", "Maps")
    fails = []
    for s in sites:
        if which and s["id"] != which:
            continue
        try:
            build(s, outdir)
        except Exception:
            print(f"[{s['id']}] FAILED", file=sys.stderr)
            traceback.print_exc()
            fails.append(s["id"])
    if fails:
        print(f"FAILED {len(fails)}: {fails}", file=sys.stderr)
        sys.exit(1)
    if which:
        print(f"built {which}", file=sys.stderr)
