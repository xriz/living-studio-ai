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
# These uses often share one room without walls between them.
OPEN_PLAN = ("living", "dining", "kitchen", "office")
FUNCTIONS = {
    "living": r"wohn|living|lounge",
    "bedroom": r"schlaf|bedroom|eltern",
    "kitchen": r"k[üu]che|kueche|kochen|kitchen",
    "bathroom": r"^bad|badezimmer|dusch|bath|^wc|toilet",
    "hall": r"flur|diele|gard|gang\b|eingang|entr|hall|corridor",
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
        x, y, w, h, area = stats[i].tolist()
        if w >= 0.95 * m.shape[1]:  # page decoration
            continue
        if h > 2.5 * max_t:
            # A coloured area, or a wall with a flat slanted one at its end: only the latter is mostly empty.
            if 3 * length < w and area < 0.3 * w * h:
                part = (lab[y:y + h, x:x + w] == i).astype(np.uint8)
                part = cv2.copyMakeBorder(part, 0, 0, w, w, cv2.BORDER_CONSTANT)
                out += [[r[0] + y, r[1] + x - w, r[2] + x - w, r[3]] for r in _runs(part, t, 3 * length, max_t)]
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
    """Join collinear pieces across door and window gaps, and the layers of one wall."""
    out = []
    for r in sorted(runs, key=lambda r: r[1]):
        for o in out:
            gap, shift = r[1] - o[2], abs(r[0] - o[0])
            low, high = min(r[0] - r[3] / 2, o[0] - o[3] / 2), max(r[0] + r[3] / 2, o[0] + o[3] / 2)
            if gap < 0 and shift <= (r[3] + o[3]) / 2 + 0.03 * ppm and high - low <= 0.6 * ppm:
                o[:] = [(low + high) / 2, o[1], max(o[2], r[2]), high - low]
                break
            if shift <= max(r[3], o[3]) / 2 and (
                gap <= 1.4 * ppm or gap <= 4 * ppm and (
                    # Thick walls in one line are outer walls, the gap is a terrace door or a glass front.
                    min(r[3], o[3]) >= 0.2 * ppm or _is_window(dark, o[0], o[3], o[2], r[1]))
            ):
                o[2], o[3] = max(o[2], r[2]), max(o[3], r[3])
                break
        else:
            out.append(list(r))
    return out


def _erase(solid, hor, ver, ppm):
    rest = solid.copy()
    pad = max(2, int(0.02 * ppm))
    for img, walls in ((rest, hor), (rest.T, ver)):
        for y, a, b, th in walls:
            img[max(0, int(y - th / 2) - pad):int(y + th / 2) + pad + 1, int(a):int(b) + 1] = 0
    return rest


def _short(rest, hor, ver, t, ppm):
    """Pieces too short for _runs: what is left of the solid parts once the long walls are erased."""
    n, _, stats, _ = cv2.connectedComponentsWithStats(rest)
    out = ([], [])
    for x, y, w, h, area in stats[1:].tolist():
        if not (t <= min(w, h) <= 0.6 * ppm and 0.1 * ppm <= max(w, h) <= 1.2 * ppm and area >= 0.8 * w * h):
            continue
        for k, (walls, crossing, axis, a, length, th) in enumerate(
                ((hor, ver, y + h / 2, x, w, h), (ver, hor, x + w / 2, y, h, w))):
            near = 0.1 * ppm
            attached = any(c[1] - near <= axis <= c[2] + near and a - near <= c[0] + c[3] / 2 and
                           a + length + near >= c[0] - c[3] / 2 for c in crossing)
            in_line = any(abs(axis - o[0]) <= o[3] / 2 and 0.6 <= th / o[3] <= 1.7 for o in walls)
            if length >= th and attached or in_line:
                out[k].append([axis, a, a + length, th])
    return out


def _bridge(walls, others, ppm):
    """Join collinear walls across a wide gap that crossing walls divide into door-sized parts."""
    walls.sort(key=lambda w: w[1])
    out = []
    for w in walls:
        for o in out:
            stops = [c[0] for c in others if o[2] < c[0] < w[1] and c[1] - 0.2 * ppm <= o[0] <= c[2] + 0.2 * ppm]
            steps = np.diff(sorted([o[2], *stops, w[1]]))
            if stops and abs(w[0] - o[0]) <= max(w[3], o[3]) / 2 + 0.03 * ppm and max(steps) <= 1.5 * ppm:
                o[2] = max(o[2], w[2])
                break
        else:
            out.append(w)
    walls[:] = out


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


def _meet(x, y, dx, dy, others, reach):
    """Distance from a wall end (x, y) along its direction to the nearest crossing wall axis, or None."""
    best = None
    for x1, y1, x2, y2, th in others:
        l = float(np.hypot(x2 - x1, y2 - y1))
        ux, uy = (x2 - x1) / l, (y2 - y1) / l
        det = dx * uy - dy * ux
        if abs(det) < 0.08:
            continue
        s = ((x1 - x) * uy - (y1 - y) * ux) / det
        u = ((x1 - x) * dy - (y1 - y) * dx) / det
        if abs(s) <= th / 2 / abs(det) + reach and -reach <= u <= l + reach and (best is None or abs(s) < abs(best)):
            best = s
    return best


def _slanted(rest, dark, thick, t, ppm):
    """Walls at any other angle: turn the picture until they are horizontal, then look as usual."""
    contours, _ = cv2.findContours(rest, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    groups = []
    for c in contours:
        (_, _), (w, h), angle = cv2.minAreaRect(c)
        if w < h:
            w, h, angle = h, w, angle + 90
        if w < 0.55 * ppm or not t <= h <= 0.6 * ppm or cv2.contourArea(c) < 0.75 * w * h or min(angle % 90, 90 - angle % 90) < 5:
            continue
        for g in groups:
            if abs((angle - g[0] + 90) % 180 - 90) < 3:
                g[1].append(c)
                break
        else:
            groups.append((angle, [c]))
    out = []
    size = int(np.hypot(*rest.shape)) + 2
    for angle, shapes in groups:
        m = cv2.getRotationMatrix2D((rest.shape[1] / 2, rest.shape[0] / 2), angle, 1)
        m[:, 2] += size / 2 - np.array([rest.shape[1] / 2, rest.shape[0] / 2])
        back = cv2.invertAffineTransform(m)
        mask = cv2.drawContours(np.zeros_like(rest), shapes, -1, 1, -1)
        mask, da, tk = (cv2.warpAffine(i, m, (size, size), flags=cv2.INTER_NEAREST) for i in (mask, dark, thick))
        for axis, a, b, th in _merge(_runs(mask, max(3, t - 2), int(0.4 * ppm), 0.6 * ppm), da, ppm):
            (x1, y1), (x2, y2) = (back @ (x, axis, 1) for x in (a, b))
            out.append(([float(x1), float(y1), float(x2), float(y2), th], mask, da, tk, axis, a, b))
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
    # Ends that miss the next wall by less than their own thickness still close a room, loose ends are ignored.
    longer = [LineString([(w["x1"] - dx, w["y1"] - dy), (w["x2"] + dx, w["y2"] + dy)]) for w, l in zip(walls, lines) if l.length
              for dx, dy in [((w["x2"] - w["x1"]) / l.length * w["thickness"], (w["y2"] - w["y1"]) / l.length * w["thickness"])]]
    for face in polygonize(unary_union(longer)):
        net = face.difference(body)
        if net.geom_type == "MultiPolygon":
            net = max(net.geoms, key=lambda g: g.area)
        if not net.is_empty:
            rooms.append(Polygon(net.exterior))
    return rooms


def _layout(solid, hor, ver, dark, thick, t, s, ppm, confidence):
    rest = _erase(solid, hor, ver, ppm)
    short = _short(rest, hor, ver, t, ppm)
    slanted = _slanted(rest, dark, thick, t, ppm)
    hor, ver = _merge(hor + short[0], dark, ppm), _merge(ver + short[1], dark.T, ppm)
    for _ in range(2):
        _snap(hor, ver, dark, thick, ppm)
        _snap(ver, hor, dark.T, thick.T, ppm)
        _bridge(hor, ver, ppm)
        _bridge(ver, hor, ppm)

    # Pulling both ends onto the same axis leaves nothing of a short wall.
    hor, ver = ([w for w in g if w[2] - w[1] > 0.05 * ppm] for g in (hor, ver))
    hor, ver = _main_groups(hor, ver, ppm)
    reach = 0.25 * ppm
    if slanted:
        straight = [[a, y, b, y, th] for y, a, b, th in hor] + [[x, a, x, b, th] for x, a, b, th in ver]
        found = []
        for i, (w, *_, a, b) in enumerate(slanted):
            others = straight + [o[0] for j, o in enumerate(slanted) if j != i]
            l = float(np.hypot(w[2] - w[0], w[3] - w[1]))
            dx, dy = (w[2] - w[0]) / l, (w[3] - w[1]) / l
            s1, s2 = _meet(w[0], w[1], dx, dy, others, reach), _meet(w[2], w[3], dx, dy, others, reach)
            if s1 is not None and s2 is not None:  # loose slanted strokes are furniture or stairs
                found.append((i, [w[0] + dx * s1, w[1] + dy * s1, w[2] + dx * s2, w[3] + dy * s2, w[4]], a + s1))
        lines = [f[1] for f in found]
        for group, vertical in ((hor, False), (ver, True)):
            for w in group:
                for k in (1, 2):
                    x, y, dx, dy = (w[0], w[k], 0, 1) if vertical else (w[k], w[0], 1, 0)
                    s0, s1 = (_meet(x, y, dx, dy, o, reach) for o in (straight, lines))
                    if s1 is not None and (s0 is None or abs(s1) < abs(s0)):
                        w[k] += s1
    walls, openings = [], []

    def add_openings(wall, so, da, tk, axis, a, b, th, start, end, flip):
        for g0, g1 in _gaps(so, axis, a, b, 0.4 * ppm):
            # Gaps are whole pixels and snapping moves wall ends, but openings must stay on the wall.
            left, right = max(0, g0 - start), min(end - start, g1 - start)
            if right - left < 0.4 * ppm:
                continue
            o = dict(id=new_id(), wall_id=wall["id"], kind="opening", offset=(left + right) / 2 / s,
                     width=(right - left) / s, hinge="start", swing=1, confidence=0.4)
            if _is_window(da, axis, th, g0, g1):
                o.update(kind="window", confidence=0.8)
            elif door := _door(tk, axis, th, g0, g1):
                # swing +1 is the side of the normal (-dy, dx); for vertical walls that is -x.
                o.update(kind="door", confidence=0.8, hinge=door[0], swing=door[1] * flip)
            openings.append(o)

    def add_wall(c, th):
        wall = dict(zip(("x1", "y1", "x2", "y2"), (v / s for v in c)), id=new_id(), thickness=th / s, confidence=confidence)
        walls.append(wall)
        return wall

    if slanted:
        for i, line, start in found:
            (_, mask, da, tk, axis, a, b) = slanted[i]
            add_openings(add_wall(line[:4], line[4]), mask, da, tk, axis, a, b, line[4], start, start + float(np.hypot(line[2] - line[0], line[3] - line[1])), 1)
    for group, vertical in ((hor, False), (ver, True)):
        so, da, tk = (solid.T, dark.T, thick.T) if vertical else (solid, dark, thick)
        for axis, a, b, th in group:
            wall = add_wall([axis, a, axis, b] if vertical else [a, axis, b, axis], th)
            add_openings(wall, so, da, tk, axis, a, b, th, a, b, -1 if vertical else 1)
    return walls, openings


def _rooms(walls, openings, words, s, ppm):
    """Adds the rooms and how plausible they are: labelled rooms count for, nameless ones against."""
    rooms, ratios = [], []
    score = 0
    for poly in find_rooms(walls):
        if poly.area * s * s < 0.5 * ppm * ppm:  # gaps between double walls
            continue
        here = [w for w in words if poly.contains(Point(w[1], w[2]))]
        inside = [w[0] for w in here]
        label = next((w for w in inside if _function(w)), None) or next(
            (w for w in inside if re.search(r"zimmer|room", w.lower())), None)
        areas = re.findall(r"(\d{1,3}[.,]\d{1,2})\s*(?:m²|m2|qm)", " ".join(inside))
        if len(areas) == 1:  # several: rooms run together because a wall is missing
            ratios.append((float(areas[0].replace(",", ".")) / poly.area) ** 0.5)
        uses = {}
        for text, x, y in here:
            if (use := _function(text)) and use not in uses:
                uses[use] = (text, x, y)
        # Several areas mean several rooms that ran together, one area with several names means open plan.
        shared = len(uses) > 1 and len(areas) < 2 and all(u in OPEN_PLAN for u in uses)
        score += (1 if label else -0.5) + (1 if len(areas) == 1 else 0)
        rooms.append(dict(id=new_id(), name=" / ".join(u[0] for u in uses.values()) if shared else label or f"Raum {len(rooms) + 1}",
                          function=next(u for u in OPEN_PLAN if u in uses) if shared else label and _function(label) or "unknown",
                          polygon=[list(c) for c in poly.exterior.coords[:-1]],
                          labels=[dict(function=u, x=x, y=y) for u, (_, x, y) in uses.items()] if shared else [],
                          confidence=0.8 if label and not shared and len(areas) < 2 else 0.4))
    return walls, openings, rooms, ratios, score


def _function(text):
    return next((f for f, rx in FUNCTIONS.items() if re.search(rx, text.lower())), None)


def _ticks(dark, x, y, reach, r):
    """Ends of the dimension segment whose number stands at (x, y), in pixels along x, or None."""
    h, w = dark.shape
    x = int(x)
    for dy in sorted(range(-reach, reach + 1), key=abs):
        row = int(y) + dy
        if not r <= row < h - r or not r < x < w - r:
            continue
        line = dark[row - 1:row + 2].any(axis=0)
        if not line[x]:
            continue
        left, right = x, x
        while left > 0 and line[left - 1]:
            left -= 1
        while right < w - 1 and line[right + 1]:
            right += 1
        if right - left < 4 * r:
            continue
        # A tick sticks out of the line on both sides.
        part = dark[row - r:row + r + 1, left:right + 1]
        tall = np.flatnonzero(part[:r - 1].mean(axis=0) + part[r + 2:].mean(axis=0) > 0.9)
        marks = [float(g.mean()) for g in np.split(tall, np.flatnonzero(np.diff(tall) > 3) + 1) if len(g)]
        before, after = [v + left for v in marks if v + left < x], [v + left for v in marks if v + left > x]
        if before and after:
            a, b = before[-1], after[0]
            if abs((a + b) / 2 - x) <= 0.2 * (b - a):  # the number stands in the middle
                return a, b
    return None


def _dimension_scale(words, dark, s):
    """Metres per point from dimension chains, if at least three numbers agree."""
    found = []
    reach, r = int(12 * s), max(3, int(2.5 * s))
    for text, x, y in words:
        if re.fullmatch(r"\d{1,2}[.,]\d{2,3}", text):
            metres = float(text.replace(",", "."))
        elif re.fullmatch(r"\d{2,4}", text):
            metres = int(text) / (1000 if len(text) == 4 else 100)
        else:
            continue
        if not 0.3 <= metres <= 30:
            continue
        for img, u, v in ((dark, x, y), (dark.T, y, x)):
            if seg := _ticks(img, u * s, v * s, reach, r):
                found.append(metres * s / (seg[1] - seg[0]))
                break
    if len(found) < 3:
        return None
    mid = float(np.median(found))
    agree = [f for f in found if abs(f / mid - 1) <= 0.02]
    return float(np.mean(agree)) if len(agree) >= 3 and len(agree) * 2 > len(found) else None


def _roof_hints(text):
    """What the text says about sloped ceilings. Only a hint for the user: nothing is built from it."""
    number = r"\s*[:=]?\s*(?:ca\.?\s*)?(\d{1,2}(?:[.,]\d{1,2})?)"
    facts = [f"{name} {m[1]} {unit}" for name, rx, unit in (
        ("Dachneigung", r"(?:dachneigung|neigung|\bDN)" + number + r"\s*°", "Grad"),
        ("Kniestock", r"(?:kniestock|drempel|\bKS)(?:h[öo]he)?" + number + r"\s*m?\b", "m"),
        ("Firsthöhe", r"first(?:h[öo]he)?" + number + r"\s*m?\b", "m"),
    ) if (m := re.search(rx, text, re.I))]
    if not facts and not re.search(r"dachgescho|dachschr[äa]ge|kniestock|drempel|dachfl[äa]chenfenster|\bDFF\b|gaube|[12](?:[.,]0+)?\s*m\s*-?\s*linie", text, re.I):
        return None
    return ("Hinweise auf ein Dachgeschoss gefunden. Bitte Dachschrägen einzeichnen."
            + (f" Im Plan steht: {', '.join(facts)}." if facts else ""))


# How plans call roof windows. DF alone is also used for other things, so it needs a drawn rectangle or a size.
SKYLIGHTS = (
    ("balcony", r"dachbalkon|cabrio"), ("dome", r"lichtkuppel"), ("flatfixed", r"flachdachfenster|oberlicht"), ("exit", r"dachausstieg"),
    ("toppivot", r"klapp-?schwing"), ("top", r"klappfenster"), ("pivot", r"schwingfenster|dachfl[äa]chenfenster|dachwohnfenster|dachfenster|roof ?window|skylight|velux|fakro|^roto$|^d[fw]f[ .]?\d*$|^df[ .]?\d*$"),
)


def _skylights(words, rooms, dark, s, ppm):
    """Roof windows that the drawing names. Only hints, because the slope they lie in is not known yet."""
    found = []
    # Straight lines only, dashes joined and made a little longer, so that the corners of dashed rectangles close.
    k, long = max(3, int(0.12 * ppm)), max(8, int(0.33 * ppm))

    def straight(flat):
        kernel = (lambda n: np.ones((1, n), np.uint8)) if flat else (lambda n: np.ones((n, 1), np.uint8))
        joined = cv2.morphologyEx(dark, cv2.MORPH_CLOSE, kernel(k))
        return cv2.dilate(cv2.morphologyEx(joined, cv2.MORPH_OPEN, kernel(long)), kernel(2 * k + 1))

    lines = straight(True) | straight(False)
    boxes = None
    for i, (text, x, y) in enumerate(words):
        model = next((m for m, rx in SKYLIGHTS if re.search(rx, text, re.I)), None)
        if not model or not any(Polygon(r["polygon"]).contains(Point(x, y)) for r in rooms):
            continue
        near = [w for w in words if w[0] != text and abs(w[1] - x) < 1.5 * ppm / s and abs(w[2] - y) < 0.5 * ppm / s]
        size = next((m for t in [text] + [w[0] for w in near] if (m := re.search(r"(\d{2,3})\s*[/x×]\s*(\d{2,3})", t))), None)
        size = [float(size[1]), float(size[2])] if size and all(30 <= float(v) <= 400 for v in size.groups()) else None
        if boxes is None:
            contours, _ = cv2.findContours(lines, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)
            rects = ((c, cv2.boundingRect(c)) for c in contours)
            boxes = [b for c, b in rects if all(0.35 * ppm <= v <= 2.8 * ppm for v in b[2:]) and cv2.contourArea(c) > 0.85 * b[2] * b[3]]
        inside = [b for b in boxes if b[0] <= x * s <= b[0] + b[2] and b[1] <= y * s <= b[1] + b[3]]
        # The smallest one around the word is the window, larger ones are rooms or furniture.
        box = min(inside, key=lambda b: b[2] * b[3]) if inside else None
        if re.fullmatch(r"DF[ .]?\d*", text, re.I) and not box and not size:
            continue
        here = (box[0] + box[2] / 2, box[1] + box[3] / 2) if box else (x * s, y * s)
        if any(abs(here[0] - f[0]) < 0.4 * ppm and abs(here[1] - f[1]) < 0.4 * ppm for f, _ in found):
            continue
        label = text + (f" {size[0]:.0f}/{size[1]:.0f}" if size and "/" not in text else "")
        found.append((here, dict(id=new_id(), x=here[0] / s, y=here[1] / s, text=label[:80], model=model, size=size,
                                 box=[v / s for v in box] if box else None, confidence=0.8 if box and size else 0.6 if box or size else 0.3)))
    return [h for _, h in found][:100]


def analyze(pdf: bytes, page: int) -> dict:
    img, s = render(pdf, page)
    gray = cv2.cvtColor(img, cv2.COLOR_RGB2GRAY)
    with pdfplumber.open(BytesIO(pdf)) as doc:
        p = doc.pages[page]
        words, scanned = _words(p, gray, s)
        width, height = float(p.width), float(p.height)
        # Sections and elevations are often on other pages.
        everything = " ".join([w[0] for w in words] + [q.extract_text() or "" for q in doc.pages if q is not p])

    text = " ".join(w[0] for w in words)
    m = re.search(r"\b1\s*:\s*(20|25|50|75|100|125|150|200|250|500)\b", text)
    m_per_pt, scale_source = (M_PER_PT * int(m[1]), "text") if m else (None, None)

    dark = (gray < 180).astype(np.uint8)
    by_dimension = _dimension_scale(words, dark, s)
    if m_per_pt is None and by_dimension:
        m_per_pt, scale_source = by_dimension, "dimension"

    # Without a known scale 1:100 is assumed, only to size the search windows.
    ppm = s / (m_per_pt or M_PER_PT * 100)
    t, length = max(3, int(0.07 * ppm)), max(8, int(0.55 * ppm))

    thick = cv2.dilate(dark, np.ones((5, 5), np.uint8))

    def detect(mask):
        solid = cv2.morphologyEx(mask, cv2.MORPH_OPEN, np.ones((t, t), np.uint8))
        return (solid, _runs(solid, t, length, 0.6 * ppm), _runs(solid.T.copy(), t, length, 0.6 * ppm))

    def total(d):
        return sum(w[2] - w[1] for w in d[1] + d[2])

    # Every office draws walls differently. Read the plan in several ways and keep the one with the most plausible rooms.
    drawn, pale = dark, (img.min(axis=2) < 200).astype(np.uint8)
    masks = [drawn, _fill_hollow(drawn, ppm), pale]
    if total(detect(masks[1])) > 1.5 * total(detect(drawn)):
        masks[:2] = masks[1::-1]  # drawn as outlines, the filled reading wins a tie
    masks += [cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8)) for m in masks]  # white hatching in walls
    readings = []
    for i, mask in enumerate(masks):
        sure = 0.9 if mask is drawn and i == 0 and not scanned else 0.6
        readings.append(_rooms(*_layout(*detect(mask), dark, thick, t, s, ppm, sure), words, s, ppm))
    walls, openings, rooms, ratios, _ = max(readings, key=lambda r: r[-1])

    warnings = [hint] if (hint := _roof_hints(everything)) else []
    roof_windows = _skylights(words, rooms, dark, s, s / (m_per_pt or M_PER_PT * 100))
    if roof_windows:
        warnings.append(f"{len(roof_windows)} Dachfenster im Plan erkannt. Bitte Dachschräge einzeichnen, dann lassen sie sich einsetzen.")
    elif re.search(r"dachfl[äa]chenfenster|dachfenster|velux|\bDFF\b", everything, re.I):
        warnings.append("Das PDF nennt Dachfenster, ihre Lage ist aber nicht erkennbar. Bitte von Hand einzeichnen.")
    elif hint:
        warnings.append("Keine Dachfenster im Plan erkannt. In 3D kannst du dir welche vorschlagen lassen.")
    if ratios:
        by_area = float(np.median(ratios))
        if m_per_pt is None:
            m_per_pt, scale_source = by_area, "area"
        elif abs(by_area / m_per_pt - 1) > 0.05:
            warnings.append("Maßstabsangabe und Raumflächen im Plan widersprechen sich. Bitte Referenzstrecke setzen.")
    if by_dimension and abs(by_dimension / m_per_pt - 1) > 0.05:
        warnings.append("Maßstab und Maßketten im Plan widersprechen sich. Bitte Referenzstrecke setzen.")
    if m_per_pt is None:
        warnings.append("Kein Maßstab erkannt. Bitte Referenzstrecke setzen.")
    if not walls:
        warnings.append("Keine Wände erkannt. Bitte manuell zeichnen.")
    elif not rooms:
        warnings.append("Keine geschlossenen Räume erkannt. Bitte Wände prüfen.")

    return dict(page=page, width=width, height=height, source="scan" if scanned else "vector",
                m_per_pt=m_per_pt, scale_source=scale_source, ceiling_height=2.6, ceiling_assumed=True,
                walls=walls, openings=openings, rooms=rooms, fixtures=[], roof_hints=roof_windows, warnings=warnings, confirmed=False)


# Own process, so that a broken PDF can neither block nor crash the server:
# analyze.py analyze <pdf> <page>, render <pdf> <page> <png>  or  pages <pdf>
if __name__ == "__main__":
    with open(sys.argv[2], "rb") as f:
        data = f.read()
    if sys.argv[1] == "analyze":
        print(json.dumps(analyze(data, int(sys.argv[3]))))
    elif sys.argv[1] == "pages":
        with pdfplumber.open(BytesIO(data)) as doc:
            print(len(doc.pages))
    elif not cv2.imwrite(sys.argv[4], cv2.cvtColor(render(data, int(sys.argv[3]))[0], cv2.COLOR_RGB2BGR)):
        sys.exit("PNG could not be written")
