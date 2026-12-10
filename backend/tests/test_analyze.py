from concurrent.futures import ThreadPoolExecutor
from io import BytesIO

import pytest
from PIL import Image
from shapely.geometry import Polygon

from analyze import analyze, render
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
