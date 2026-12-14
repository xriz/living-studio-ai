import pytest
from fastapi.testclient import TestClient

import app as api
from app import Base, app, engine
from sample import sample_pdf


@pytest.fixture
def client():
    Base.metadata.drop_all(engine)
    with TestClient(app, base_url="http://localhost") as c:
        yield c


def upload(c, data=None):
    return c.post("/api/projects", files={"file": ("Musterwohnung.pdf", data or sample_pdf(), "application/pdf")})


def test_project_survives_the_full_round_trip(client):
    p = upload(client).json()
    assert p["name"] == "Musterwohnung" and p["plan"] is None
    url = f"/api/projects/{p['id']}"
    plan = client.post(url + "/analyze").json()
    assert client.get(url).json()["plan"] is None
    plan["confirmed"] = True
    assert client.put(url + "/plan", json={"revision": 0, "plan": plan}).json() == {"revision": 1}
    stored = client.get(url).json()["plan"]
    assert stored["confirmed"] and len(stored["walls"]) == 7
    assert client.put(url + "/plan", json={"revision": 0, "plan": plan}).status_code == 409
    assert client.get(url + "/pages/0.png").content.startswith(b"\x89PNG")
    assert client.get(url + "/pages/1.png").status_code == 404
    assert len(client.post("/api/rooms", json={"walls": stored["walls"]}).json()) == 4
    assert client.get("/api/projects").json()[0]["confirmed"] is True
    assert client.delete(url).status_code == 204
    assert client.get(url).status_code == 404


@pytest.mark.parametrize("data,status", [(b"<html>", 415), (b"%PDF-1.4 broken", 422)])
def test_bad_upload(client, data, status):
    assert upload(client, data).status_code == status
    assert client.get("/api/projects").json() == []


@pytest.mark.parametrize("change", [
    {"m_per_pt": None}, {"rooms": []}, {"walls": []},
])
def test_invalid_plan_cannot_be_confirmed(client, change):
    url = f"/api/projects/{upload(client).json()['id']}"
    plan = client.post(url + "/analyze").json() | change | {"confirmed": True}
    assert client.put(url + "/plan", json={"revision": 0, "plan": plan}).status_code == 422


@pytest.mark.parametrize("limit,content,status", [(.01, None, 504), (60, b"%PDF-1.4 broken", 422)])
def test_a_bad_pdf_does_not_block_the_next_analysis(client, monkeypatch, limit, content, status):
    bad, good = (f"/api/projects/{upload(client).json()['id']}/analyze" for _ in range(2))
    if content:
        (api.DATA / bad.split("/")[3] / "plan.pdf").write_bytes(content)
    with monkeypatch.context() as m:
        m.setattr(api, "LIMIT", limit)
        assert client.post(bad).status_code == status
    assert client.post(good).status_code == 200


def confirmed(client):
    url = f"/api/projects/{upload(client).json()['id']}"
    return url, client.post(url + "/analyze").json()


def test_a_project_from_before_zones_and_roofs_opens_and_saves_without_loss(client):
    url, plan = confirmed(client)
    old = {k: v for k, v in plan.items() if k not in api.SINCE_2}
    old["rooms"] = [{k: v for k, v in r.items() if k != "labels"} for r in old["rooms"]]
    with api.Session(engine) as db:
        db.get(api.Project, url.split("/")[-1]).plan = old
        db.commit()
    now = client.get(url).json()["plan"]
    assert now == old | api.SINCE_2
    assert client.put(url + "/plan", json={"revision": 0, "plan": now}).status_code == 200
    stored = client.get(url).json()["plan"]
    for key in ("walls", "openings", "m_per_pt", "ceiling_height"):
        assert stored[key] == old[key], key


def test_zones_and_roofs_survive_the_round_trip(client):
    url, plan = confirmed(client)
    room, rid = plan["rooms"][0], "c" * 32
    plan["zones"] = [dict(id="a" * 32, room_id=room["id"], name="Essen", function="dining", polygon=room["polygon"], confidence=1)]
    plan["roofs"] = [dict(id=rid, x1=0, y1=0, x2=100, y2=0, side=1, knee=1.05, pitch=38.5, confidence=1)]
    plan["roof_openings"] = [dict(id="d" * 32, roof_id=rid, kind="dormer", offset=50, width=20, start=-5, depth=30, height=2.3, confidence=.5),
                             dict(id="e" * 32, roof_id="", kind="skylight", offset=50, width=20, start=-5, depth=30, height=0, confidence=.5,
                                  model="dome", cols=2, rows=1, gap=.2, extension="none", source="proposal")]
    plan["roof_hints"] = [dict(id="f" * 32, x=1, y=2, text="DFF", model="pivot", size=[78, 118], box=None, confidence=.6)]
    assert client.put(url + "/plan", json={"revision": 0, "plan": plan}).status_code == 200
    stored = client.get(url).json()["plan"]
    for key in ("zones", "roofs", "roof_hints"):
        assert stored[key] == plan[key], key
    # Windows of plans from before get the new fields.
    assert stored["roof_openings"][0] == plan["roof_openings"][0] | dict(model="", cols=1, rows=1, gap=.1, extension="none", source="user")
    assert stored["roof_openings"][1] == plan["roof_openings"][1]


@pytest.mark.parametrize("key,bad", [
    ("zones", dict(id="a" * 32, room_id="x", name="E", function="dining", polygon=[[0, 0], [1, 0], [1, 1]], confidence=1)),
    ("roofs", dict(id="a" * 32, x1=0, y1=0, x2=0, y2=0, side=1, knee=1, pitch=40, confidence=1)),
    ("roofs", dict(id="a" * 32, x1=0, y1=0, x2=9, y2=0, side=1, knee=1, pitch=90, confidence=1)),
    ("roof_openings", dict(id="a" * 32, roof_id="x", kind="skylight", offset=0, width=1, start=0, depth=1, height=0, confidence=1)),
])
def test_impossible_zones_and_roofs_are_refused(client, key, bad):
    url, plan = confirmed(client)
    assert client.put(url + "/plan", json={"revision": 0, "plan": plan | {key: [bad]}}).status_code == 422


def test_zones_can_be_joined(client):
    body = {"polygons": [[[0, 0], [2, 0], [2, 2], [0, 2]], [[2, 0], [4, 0], [4, 2], [2, 2]]]}
    (joined,) = client.post("/api/union", json=body).json()
    assert len(joined) == 4
    body["polygons"][1] = [[9, 9], [10, 9], [10, 10]]
    assert len(client.post("/api/union", json=body).json()) == 2
