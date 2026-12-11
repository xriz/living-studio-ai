from concurrent.futures import ThreadPoolExecutor
from io import BytesIO

import cv2
import numpy as np
import pytest
from PIL import Image
from shapely.geometry import Polygon

from analyze import _main_groups, _runs, _snap, analyze, render
from sample import WALLS, sample_pdf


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
