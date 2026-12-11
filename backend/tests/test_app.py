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
