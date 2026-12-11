"""Deterministic floor plan analysis. All geometry is in PDF points, origin top-left, y down."""
import json
import re
import sys
import threading
import uuid
from io import BytesIO

import cv2
import numpy as np
import pdfplumber
import pytesseract
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import polygonize, unary_union

M_PER_PT = 0.0254 / 72
MAX_SIDE_PX = 5000
pdfium_lock = threading.Lock()  # PDFium is not thread-safe, parallel use kills the process
FUNCTIONS = {
    "living": r"wohn|living|lounge",
    "bedroom": r"schlaf|bedroom|eltern",
    "kitchen": r"k[üu]che|kueche|kochen|kitchen",
    "bathroom": r"^bad|badezimmer|dusch|bath|^wc|toilet",
    "hall": r"flur|diele|gang\b|eingang|entr|hall|corridor",
    "office": r"arbeit|b[üu]ro|office|study",
    "child": r"kind|child",
    "guest": r"gast|g[äa]ste|guest",
    "dining": r"^essen|esszimmer|dining",
    "storage": r"abstell|hwr|hauswirt|lager|storage",
    "balcony": r"balkon|loggia|balcony",
    "terrace": r"terrasse|terrace",
}


def new_id():
    return uuid.uuid4().hex


def render(pdf: bytes, page: int):
    """Page as RGB array plus pixels per point."""
    with pdfium_lock, pdfplumber.open(BytesIO(pdf)) as doc:
        p = doc.pages[page]
        dpi = min(200, MAX_SIDE_PX / max(p.width, p.height) * 72)
        return np.array(p.to_image(resolution=dpi).original.convert("RGB")), dpi / 72


def _words(p, gray, s):
    # Plans turned by 90 degrees: the reading direction follows from the rotation of most letters.
    turned = [c["matrix"][1] for c in p.chars if not c["upright"]]
    up = sum(b > 0 for b in turned) * 2 >= len(turned)
    words = [(w["text"], (w["x0"] + w["x1"]) / 2, (w["top"] + w["bottom"]) / 2)
             for w in p.extract_words(line_dir_rotated="ltr" if up else "rtl", char_dir_rotated="btt" if up else "ttb")]
    if words:
        return words, False
    langs = "+".join(x for x in pytesseract.get_languages() if x in ("deu", "eng"))
    # Tesseract misses labels next to solid walls, so blank the walls first.
    walls = cv2.morphologyEx((gray < 180).astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    gray = np.where(cv2.dilate(walls, np.ones((7, 7), np.uint8)) > 0, 255, gray).astype(np.uint8)
    d = pytesseract.image_to_data(gray, lang=langs or None, config="--psm 11",
                                  output_type=pytesseract.Output.DICT, timeout=60)
    return [(t.strip(), (x + w / 2) / s, (y + h / 2) / s)
            for t, x, y, w, h, c in zip(d["text"], d["left"], d["top"], d["width"], d["height"], d["conf"])
            if t.strip() and float(c) > 40], True


def _runs(solid, t, length, max_t):
    """Horizontal wall pieces as [axis, start, end, thickness]."""
    m = cv2.morphologyEx(solid, cv2.MORPH_OPEN, np.ones((t, length), np.uint8))
    n, lab, stats, _ = cv2.connectedComponentsWithStats(m)
    out = []
    for i in range(1, n):
        x, y, w, h, _ = stats[i].tolist()
        if w >= 0.95 * m.shape[1] or h > 2.5 * max_t:  # page decoration, coloured areas
            continue
        if h <= max_t:
            if w > h:
                out.append([y + h / 2, x, x + w, h])
            continue
        part = lab[y:y + h, x:x + w] == i
        # A shaft or pillar next to a wall makes one blob. The rows that run the full length are the wall.
        rows = part.sum(axis=1)
        edges = np.flatnonzero(np.diff(np.concatenate([[False], rows >= 0.8 * rows.max(), [False]]).astype(int)))
        for r0, r1 in edges.reshape(-1, 2).tolist():
            cols = np.flatnonzero(part[r0:r1].any(axis=0))
            a, b, th = x + int(cols[0]), x + int(cols[-1]) + 1, r1 - r0
            if b - a > th and t <= th <= max_t:
                out.append([y + (r0 + r1) / 2, a, b, th])
    return out


def _is_window(dark, axis, th, a, b):
    """Two or more thin lines running along the whole gap."""
    trim = (b - a) * 0.05
    band = dark[max(0, int(axis - th / 2 - 3)):int(axis + th / 2 + 4), int(a + trim):int(b - trim)]
    if not band.size:
        return False
    rows = np.concatenate([[False], band.mean(axis=1) > 0.85])
    return int(np.sum(rows[1:] & ~rows[:-1])) >= 2


def _door(thick, axis, th, a, b):
    """Quarter circle around one end of the gap: (hinge, side) or None."""
    r, best = b - a, (0.75, None)
    ang = np.radians(np.linspace(15, 75, 40))
    for hinge, cx, d in (("start", a, 1), ("end", b, -1)):
        for side in (1, -1):
            for off in (0, th / 2, -th / 2):
                xs = (cx + d * r * np.cos(ang)).astype(int)
                ys = (axis + off + side * r * np.sin(ang)).astype(int)
                ok = (xs >= 0) & (ys >= 0) & (xs < thick.shape[1]) & (ys < thick.shape[0])
                hit = thick[ys[ok], xs[ok]].sum() / len(ang)
                if hit > best[0]:
                    best = (hit, (hinge, side))
    return best[1]


def _gaps(solid, axis, a, b, least):
    row = int(axis)
    line = solid[max(0, row - 1):row + 2, int(a):int(b)].any(axis=0)
    edges = np.flatnonzero(np.diff(np.concatenate([[True], line, [True]]).astype(int)))
    return [(int(a) + x, int(a) + y) for x, y in edges.reshape(-1, 2).tolist() if y - x >= least]


def _merge(runs, dark, ppm):
    """Join collinear pieces across door and window gaps."""
    out = []
    for r in sorted(runs, key=lambda r: r[1]):
        for o in out:
            gap = r[1] - o[2]
            if abs(r[0] - o[0]) <= max(r[3], o[3]) / 2 and (
                gap <= 1.4 * ppm or gap <= 4 * ppm and _is_window(dark, o[0], o[3], o[2], r[1])
            ):
                o[2], o[3] = max(o[2], r[2]), max(o[3], r[3])
                break
        else:
            out.append(list(r))
    return out


def _snap(walls, others, dark, thick, ppm):
    """Pull wall ends onto the axis of the crossing wall."""
    for w in walls:
        for i in (1, 2):
            sign = 1 if i == 2 else -1
            best = None
            for o in others:
                if not o[1] - 0.4 * ppm <= w[0] <= o[2] + 0.4 * ppm:
                    continue
                d = (o[0] - w[i]) * sign
                if abs(d) <= o[3] / 2 + 0.15 * ppm:
                    ok = True
                elif 0 < d <= 4 * ppm:
                    a, b = sorted((w[i], o[0] - sign * o[3] / 2))
                    # Short wall stubs beside the door are not detected as walls, so try narrower doors too.
                    stubs = (0, 0.12 * ppm, 0.24 * ppm)
                    ok = _is_window(dark, w[0], w[3], a, b) or (d <= 1.6 * ppm and any(
                        b - a - p - q > 0.5 * ppm and _door(thick, w[0], w[3], a + p, b - q) for p in stubs for q in stubs))
                else:
                    ok = False
                if ok and (best is None or abs(d) < abs(best - w[i])):
                    best = o[0]
            if best is not None:
                w[i] = best


def _fill_hollow(dark, ppm):
    """Fill thin white areas that are enclosed by lines: walls drawn as outlines."""
    n, lab, stats, _ = cv2.connectedComponentsWithStats(1 - dark, connectivity=4)
    dist = cv2.distanceTransform(1 - dark, cv2.DIST_L2, 3)
    out = dark.copy()
    for i in range(1, n):
        x, y, w, h, area = stats[i]
        if max(w, h) < 0.5 * ppm or area < 0.02 * ppm * ppm:
            continue
        box = (slice(y, y + h), slice(x, x + w))
        sel = lab[box] == i
        if dist[box][sel].max() <= 0.27 * ppm:
            out[box][sel] = 1
    return out


def _main_groups(hor, ver, ppm):
    """Drop walls far away from the flat: logos, legends and scale bars."""
    lines = [LineString([(a, y), (b, y)]) for y, a, b, _ in hor] + [LineString([(x, a), (x, b)]) for x, a, b, _ in ver]
    merged = unary_union([l.buffer(0.75 * ppm) for l in lines])
    areas = list(getattr(merged, "geoms", [merged]))
    group = [next((i for i, g in enumerate(areas) if g.intersects(l)), -1) for l in lines]
    size = {g: sum(l.length for l, k in zip(lines, group) if k == g) for g in set(group)}
    keep = [size[g] >= 0.25 * max(size.values()) for g in group]
    return [w for w, k in zip(hor, keep) if k], [w for w, k in zip(ver, keep[len(hor):]) if k]


def find_rooms(walls):
    lines = [LineString([(w["x1"], w["y1"]), (w["x2"], w["y2"])]) for w in walls]
    body = unary_union([l.buffer(w["thickness"] / 2, cap_style="square") for l, w in zip(lines, walls)])
    rooms = []
    for face in polygonize(unary_union(lines)):
        net = face.difference(body)
        if net.geom_type == "MultiPolygon":
            net = max(net.geoms, key=lambda g: g.area)
        if not net.is_empty:
            rooms.append(Polygon(net.exterior))
    return rooms


def _function(text):
    return next((f for f, rx in FUNCTIONS.items() if re.search(rx, text.lower())), None)


def analyze(pdf: bytes, page: int) -> dict:
    img, s = render(pdf, page)
    gray = cv2.cvtColor(img, cv2.COLOR_RGB2GRAY)
    with pdfplumber.open(BytesIO(pdf)) as doc:
        p = doc.pages[page]
        words, scanned = _words(p, gray, s)
        width, height = float(p.width), float(p.height)

    text = " ".join(w[0] for w in words)
    m = re.search(r"\b1\s*:\s*(20|25|50|75|100|125|150|200|250|500)\b", text)
    m_per_pt, scale_source = (M_PER_PT * int(m[1]), "text") if m else (None, None)

    # Without a known scale 1:100 is assumed, only to size the search windows.
    ppm = s / (m_per_pt or M_PER_PT * 100)
    dark = (gray < 180).astype(np.uint8)
    t, length = max(3, int(0.07 * ppm)), max(8, int(0.55 * ppm))

    def detect(mask):
        solid = cv2.morphologyEx(mask, cv2.MORPH_OPEN, np.ones((t, t), np.uint8))
        return (solid, _merge(_runs(solid, t, length, 0.6 * ppm), dark, ppm),
                _merge(_runs(solid.T.copy(), t, length, 0.6 * ppm), dark.T, ppm))

    def total(d):
        return sum(w[2] - w[1] for w in d[1] + d[2])

    found, hollow = detect(dark), detect(_fill_hollow(dark, ppm))
    outlined = total(hollow) > 1.5 * total(found)
    solid, hor, ver = hollow if outlined else found

    thick = cv2.dilate(dark, np.ones((5, 5), np.uint8))
    for _ in range(2):
        _snap(hor, ver, dark, thick, ppm)
        _snap(ver, hor, dark.T, thick.T, ppm)

    hor, ver = _main_groups(hor, ver, ppm)
    walls, openings = [], []
    for group, vertical in ((hor, False), (ver, True)):
        so, da, tk = (solid.T, dark.T, thick.T) if vertical else (solid, dark, thick)
        for axis, a, b, th in group:
            c = [axis, a, axis, b] if vertical else [a, axis, b, axis]
            wall = dict(zip(("x1", "y1", "x2", "y2"), (v / s for v in c)),
                        id=new_id(), thickness=th / s, confidence=0.6 if outlined or scanned else 0.9)
            walls.append(wall)
            for g0, g1 in _gaps(so, axis, a, b, 0.4 * ppm):
                o = dict(id=new_id(), wall_id=wall["id"], kind="opening", offset=((g0 + g1) / 2 - a) / s,
                         width=(g1 - g0) / s, hinge="start", swing=1, confidence=0.4)
                if _is_window(da, axis, th, g0, g1):
                    o.update(kind="window", confidence=0.8)
                elif door := _door(tk, axis, th, g0, g1):
                    # swing +1 is the side of the normal (-dy, dx); for vertical walls that is -x.
                    o.update(kind="door", confidence=0.8, hinge=door[0], swing=door[1] * (-1 if vertical else 1))
                openings.append(o)

    rooms, ratios = [], []
    for poly in find_rooms(walls):
        if poly.area * s * s < 0.5 * ppm * ppm:  # gaps between double walls
            continue
        inside = [w[0] for w in words if poly.contains(Point(w[1], w[2]))]
        label = next((w for w in inside if _function(w)), None) or next(
            (w for w in inside if re.search(r"zimmer|room", w.lower())), None)
        areas = re.findall(r"(\d{1,3}[.,]\d{1,2})\s*(?:m²|m2|qm)", " ".join(inside))
        if len(areas) == 1:  # several: rooms run together because a wall is missing
            ratios.append((float(areas[0].replace(",", ".")) / poly.area) ** 0.5)
        rooms.append(dict(id=new_id(), name=label or f"Raum {len(rooms) + 1}",
                          function=label and _function(label) or "unknown",
                          polygon=[list(c) for c in poly.exterior.coords[:-1]],
                          confidence=0.8 if label else 0.4))

    warnings = []
    if ratios:
        by_area = float(np.median(ratios))
        if m_per_pt is None:
            m_per_pt, scale_source = by_area, "area"
        elif abs(by_area / m_per_pt - 1) > 0.05:
            warnings.append("Maßstabsangabe und Raumflächen im Plan widersprechen sich. Bitte Referenzstrecke setzen.")
    if m_per_pt is None:
        warnings.append("Kein Maßstab erkannt. Bitte Referenzstrecke setzen.")
    if not walls:
        warnings.append("Keine Wände erkannt. Bitte manuell zeichnen.")
    elif not rooms:
        warnings.append("Keine geschlossenen Räume erkannt. Bitte Wände prüfen.")

    return dict(page=page, width=width, height=height, source="scan" if scanned else "vector",
                m_per_pt=m_per_pt, scale_source=scale_source, ceiling_height=2.6, ceiling_assumed=True,
                walls=walls, openings=openings, rooms=rooms, fixtures=[], warnings=warnings, confirmed=False)


# Own process, so that a broken PDF can neither block nor crash the server:
# analyze.py analyze <pdf> <page>  or  analyze.py render <pdf> <page> <png>
if __name__ == "__main__":
    with open(sys.argv[2], "rb") as f:
        data = f.read()
    if sys.argv[1] == "analyze":
        print(json.dumps(analyze(data, int(sys.argv[3]))))
    elif not cv2.imwrite(sys.argv[4], cv2.cvtColor(render(data, int(sys.argv[3]))[0], cv2.COLOR_RGB2BGR)):
        sys.exit("PNG could not be written")
