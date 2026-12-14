from concurrent.futures import ThreadPoolExecutor
from io import BytesIO

import cv2
import numpy as np
import pytest
from PIL import Image
from shapely.geometry import Polygon

from analyze import M_PER_PT, _layout, _main_groups, _roof_hints, _runs, _snap, analyze, render
from sample import LABELS, WALLS, sample_pdf


def check(plan):
    s = plan["m_per_pt"]
    assert len(plan["walls"]) == len(WALLS)
    assert sorted(o["kind"] for o in plan["openings"]) == ["door"] * 4 + ["window"] * 4
    assert sorted(round(o["width"] * s, 1) for o in plan["openings"]) == [.8, .9, .9, 1, 1, 1.5, 1.5, 2]
    areas = {r["name"]: Polygon(r["polygon"]).area * s * s for r in plan["rooms"]}
    # clear sizes: centreline distance minus half of each bounding wall
    expected = {"Wohnen": 5.775 * 4.775, "Schlafen": 3.775 * 3.775, "Bad": 3.775 * 3.775}
    for name, area in expected.items():
        assert areas[name] == pytest.approx(area, rel=.02)
    assert len(areas) == 4


def test_vector():
    plan = analyze(sample_pdf(), 0)
    assert plan["source"] == "vector" and plan["scale_source"] == "text"
    assert "Küche" in [r["name"] for r in plan["rooms"]]
    assert not plan["warnings"]
    check(plan)


def test_scan():
    img, s = render(sample_pdf(), 0)
    buf = BytesIO()
    Image.fromarray(img).convert("L").save(buf, "PDF", resolution=s * 72)
    plan = analyze(buf.getvalue(), 0)
    assert plan["source"] == "scan"
    check(plan)


def test_missing_scale_is_reported_not_invented():
    plan = analyze(sample_pdf(scale_text=False), 0)
    assert plan["m_per_pt"] is None and any("Maßstab" in w for w in plan["warnings"])


def test_parallel_rendering_does_not_crash():
    with ThreadPoolExecutor(4) as pool:
        assert len(list(pool.map(lambda _: render(sample_pdf(), 0), range(12)))) == 12


def test_text_turned_by_90_degrees_is_read():
    plan = analyze(sample_pdf(turned_text=True), 0)
    assert plan["scale_source"] == "text"
    assert {"Wohnen", "Schlafen", "Bad"} <= {r["name"] for r in plan["rooms"]}


def test_a_shaft_does_not_hide_the_wall_behind_it():
    mask = np.zeros((300, 600), np.uint8)
    mask[100:130, 50:550] = 1
    mask[130:190, 200:300] = 1
    assert _runs(mask, 7, 55, 60) == [[115, 50, 550, 30]]


def test_large_coloured_areas_are_no_walls():
    mask = np.zeros((600, 600), np.uint8)
    mask[100:500, 50:550] = 1
    for y in range(140, 500, 50):  # lines of white text
        mask[y:y + 10, 60:400] = 0
    assert _runs(mask, 7, 55, 60) == []


def test_small_drawings_away_from_the_flat_are_dropped():
    flat = [[0, 0, 1000, 30], [800, 0, 1000, 30]]
    assert _main_groups(flat + [[3000, 0, 200, 30]], [], 100) == (flat, [])


def test_wall_reaches_across_a_door_with_short_stubs():
    thick = np.zeros((300, 500), np.uint8)
    cv2.ellipse(thick, (340, 150), (80, 80), 0, 180, 270, 1, 7)
    wall, other = [150, 20, 260, 15], [370, 0, 300, 15]
    _snap([wall], [other], thick, thick, 100)
    assert wall[2] == 370


def test_dimension_chain_gives_the_scale():
    plan = analyze(sample_pdf(scale_text=False, chain=True), 0)
    assert plan["scale_source"] == "dimension"
    assert plan["m_per_pt"] == pytest.approx(M_PER_PT * 100, rel=.01)
    check(plan)


def test_dimension_chain_that_contradicts_the_scale_is_reported():
    plan = analyze(sample_pdf(chain=True).replace(b"M 1:100", b"M 1:200"), 0)
    assert any("Maßketten" in w for w in plan["warnings"])


def test_too_few_or_contradicting_dimensions_are_ignored():
    for old, new in ((b"4,00", b"9,00"), (b"4,00", b"x,00")):
        assert analyze(sample_pdf(scale_text=False, chain=True).replace(old, new), 0)["m_per_pt"] is None


def drawing(*walls):
    """Outline plan as a scan. Walls as pixel lines, 10 px per cm on paper, 1:100 gives 78.7 px per metre at 200 dpi."""
    img = np.full((1000, 1200), 255, np.uint8)
    for a, b, th in walls:
        (x1, y1), (x2, y2) = a, b
        l = np.hypot(x2 - x1, y2 - y1)
        nx, ny = -(y2 - y1) / l * th / 2, (x2 - x1) / l * th / 2
        cv2.fillPoly(img, [np.int32([(x1 + nx, y1 + ny), (x2 + nx, y2 + ny), (x2 - nx, y2 - ny), (x1 - nx, y1 - ny)])], 0)
    buf = BytesIO()
    Image.fromarray(img).save(buf, "PDF", resolution=200)
    return buf.getvalue()


@pytest.mark.parametrize("cut", [(250, 250), (250, 150), (400, 120)])
def test_slanted_wall_closes_the_room(cut):
    dx, dy = cut
    # 800 x 600 px room with one corner cut off, and a door-sized gap in the slanted wall
    a, b = np.array((900 - dx, 200)), np.array((900, 200 + dy))
    walls = [((92, 200), tuple(a), 16), ((900, 200 + dy), (900, 808), 16), ((92, 800), (908, 800), 16), ((100, 192), (100, 808), 16)]
    plan = analyze(drawing(*walls, (tuple(a), tuple(b), 16)), 0)
    slanted = [w for w in plan["walls"] if abs(w["x1"] - w["x2"]) > 5 and abs(w["y1"] - w["y2"]) > 5]
    assert len(slanted) == 1 and len(plan["rooms"]) == 1
    px = 200 / 72
    assert Polygon(plan["rooms"][0]["polygon"]).area * px * px == pytest.approx(800 * 600 - dx * dy / 2, rel=.05)


def test_door_in_a_slanted_wall():
    walls = [((92, 200), (500, 200), 16), ((900, 600), (900, 808), 16), ((92, 800), (908, 800), 16), ((100, 192), (100, 808), 16),
             ((500, 200), (660, 360), 16), ((720, 420), (900, 600), 16)]
    plan = analyze(drawing(*walls), 0)
    slanted = [w for w in plan["walls"] if abs(w["x1"] - w["x2"]) > 5 and abs(w["y1"] - w["y2"]) > 5]
    assert len(slanted) == 1 and len(plan["rooms"]) == 1
    gap = [o for o in plan["openings"] if o["wall_id"] == slanted[0]["id"]]
    for o in plan["openings"]:
        w = next(w for w in plan["walls"] if w["id"] == o["wall_id"])
        length = np.hypot(w["x2"] - w["x1"], w["y2"] - w["y1"])
        assert o["offset"] - o["width"] / 2 > -.01 and o["offset"] + o["width"] / 2 < length + .01
    assert len(gap) == 1
    px = 200 / 72
    assert gap[0]["width"] * px == pytest.approx(85, abs=15)
    assert gap[0]["offset"] * px == pytest.approx(np.hypot(190, 190), abs=15)


def test_short_wall_pieces_beside_a_door_are_found():
    # The door sits between two stubs of 30 cm.
    walls = [((92, 200), (908, 200), 24), ((92, 800), (908, 800), 24), ((100, 190), (100, 810), 24), ((900, 190), (900, 810), 24),
             ((500, 200), (500, 560), 10), ((500, 640), (500, 664), 10), ((500, 736), (500, 800), 10)]
    plan = analyze(drawing(*walls), 0)
    assert len(plan["rooms"]) == 2
    inner = [w for w in plan["walls"] if abs(w["x1"] - 500 * 72 / 200) < 3]
    assert len(inner) == 1 and len([o for o in plan["openings"] if o["wall_id"] == inner[0]["id"]]) == 2


def test_wall_of_two_layers_is_one_wall():
    from analyze import _merge
    merged = _merge([[100, 0, 500, 20], [118, 50, 600, 14]], np.zeros((200, 700), np.uint8), 79)
    assert merged == [[107.5, 0, 600, 35]]


def test_no_wall_without_length():
    plan = analyze(sample_pdf(), 0)
    assert all(abs(w["x1"] - w["x2"]) + abs(w["y1"] - w["y2"]) > 1 for w in plan["walls"])


@pytest.mark.parametrize("skew", [0, .4])
def test_noisy_scan(skew):
    img, s = render(sample_pdf(), 0)
    rng = np.random.default_rng(1)
    page = Image.fromarray(img).convert("L").rotate(skew, fillcolor=255, resample=Image.Resampling.BICUBIC)
    noisy = np.clip(cv2.GaussianBlur(np.array(page), (3, 3), 0) * .9 + 15 + rng.normal(0, 8, (page.height, page.width)), 0, 255)
    buf = BytesIO()
    Image.fromarray(noisy.astype(np.uint8)).save(buf, "PDF", resolution=s * 72)
    plan = analyze(buf.getvalue(), 0)
    assert plan["source"] == "scan" and len(plan["rooms"]) == 4


def test_opening_at_the_very_end_of_a_wall_stays_on_it():
    # Wall ends lie between two pixels, gaps are counted in whole pixels.
    dark = np.zeros((300, 600), np.uint8)
    dark[90:110, 200:500] = 1
    walls, openings = _layout(dark, [[100, 100.5, 500, 20]], [], dark, dark, 5, 1, 100, .9)
    assert len(walls) == len(openings) == 1
    assert openings[0]["offset"] - openings[0]["width"] / 2 >= 0


def test_several_uses_in_one_room_stay_one_room():
    labels = [("Wohnen", 1, 2.5), ("Essen", 3.6, 2.5), ("Küche", 4.3, 6.5), ("Schlafen", 8, 2), ("Bad", 8, 6.5)]
    rooms = {r["name"]: r for r in analyze(sample_pdf(labels=labels), 0)["rooms"]}
    shared = rooms["Wohnen / Essen"]
    assert len(rooms) == 4 and shared["function"] == "living" and shared["confidence"] < .7
    assert [l["function"] for l in shared["labels"]] == ["living", "dining"]
    assert rooms["Bad"]["labels"] == []


@pytest.mark.parametrize("text,hint", [
    ("Dachgeschoss Dachneigung 38° Kniestock: 1,05 m", "Dachneigung 38 Grad, Kniestock 1,05 m"), ("2 m-Linie", "Dachgeschoss"),
    ("Erdgeschoss 1:100 Wohnen 25,30 m", None), ("KSK 12", None),
])
def test_an_attic_is_announced_but_never_invented(text, hint):
    assert (hint in _roof_hints(text)) if hint else _roof_hints(text) is None


def test_drawn_roof_windows_are_found_with_size_and_place():
    plan = analyze(sample_pdf(labels=LABELS + [("DFF 78/118", .9, 1.6), ("DF", 7.2, 1.3), ("Lichtkuppel", 1, 6.5)], dashed=[(.7, 1, 2.2, 1.18), (7, .7, .78, 1)]), 0)
    check(plan)  # the dashes are no walls
    m = plan["m_per_pt"]
    big, small, dome = sorted(plan["roof_hints"], key=lambda h: -h["confidence"])
    assert (big["model"], big["size"], big["confidence"]) == ("pivot", [78, 118], .8)
    assert [v * m for v in big["box"][2:]] == pytest.approx([2.2, 1.18], abs=.12)
    assert small["text"] == "DF" and small["confidence"] == .6 and dome["model"] == "dome" and dome["box"] is None
    assert any("3 Dachfenster" in w for w in plan["warnings"])


def test_no_roof_window_is_made_up():
    # DF without a size or a rectangle can mean anything, and labels outside of the flat belong to other things.
    plan = analyze(sample_pdf(labels=LABELS + [("DF", 1.5, 1.4), ("Dachneigung 38°", 1, 12), ("Dachfenster", 5, 12)]), 0)
    assert plan["roof_hints"] == []
    assert any("Lage ist aber nicht erkennbar" in w for w in plan["warnings"])
    slopes = analyze(sample_pdf(labels=LABELS + [("Dachneigung 38°", 1, 12)]), 0)
    assert slopes["roof_hints"] == [] and any("Keine Dachfenster im Plan" in w for w in slopes["warnings"])
    assert analyze(sample_pdf(), 0)["roof_hints"] == []
