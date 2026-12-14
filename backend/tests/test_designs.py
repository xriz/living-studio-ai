import json

import anthropic
import httpx2
import pytest
from test_app import client, upload  # noqa: F401

import assistant

A, B = "a" * 32, "b" * 32


def book(**change):
    design = {"walls": {"w:r": "#123456"}, "floors": {"r": "oak"}, "areas": {}, "items": [
        {"id": "i", "kind": "sofa", "x": 1, "y": 2, "angle": 0}], "style": "modern", "ceilings": {"flat:r": "oak"}, "roof": "slate",
              "windows": [{"id": B, "roof_id": A, "kind": "skylight", "offset": 1, "width": 2, "start": 3, "depth": 4, "height": 0, "confidence": .5,
                           "model": "pivot", "cols": 1, "rows": 1, "gap": .1, "extension": "none", "source": "proposal", "removed": False}],
              "looks": {B: {"frame": "oak", "cover": "zinc", "glass": "sun", "lining": "bevel", "liningColor": "#ffffff", "open": .5, "inner": "blackout", "innerAt": 1,
                              "outer": "none", "outerAt": 0, "fabric": "#ffffff"}}}
    return {"variants": [{"id": A, "name": "Hell", "design": design}, {"id": B, "name": "Dunkel", "design": design}],
            "active": B, "prices": {"wall": 2.5}} | change


def test_variants_survive_the_round_trip_and_go_with_the_project(client):
    url = f"/api/projects/{upload(client).json()['id']}"
    assert client.get(url + "/designs").json() == {"revision": 0, "book": None}
    assert client.put(url + "/designs", json={"revision": 0, "book": book()}).json() == {"revision": 1}
    assert client.get(url + "/designs").json() == {"revision": 1, "book": book()}
    # A second window with an old state must not overwrite.
    assert client.put(url + "/designs", json={"revision": 0, "book": book(active=A)}).status_code == 409
    assert client.put(url + "/designs", json={"revision": 1, "book": book(active=A)}).json() == {"revision": 2}
    assert client.delete(url).status_code == 204
    assert client.get(url + "/designs").status_code == 404
    assert client.put(url + "/designs", json={"revision": 0, "book": book()}).status_code == 404


@pytest.mark.parametrize("change", [{"active": "c" * 32}, {"prices": {"wall": -1}}, {"variants": []}, {"variants": book()["variants"][:1] * 2},
                                    {"variants": [book()["variants"][1] | {"name": ""}]}])
def test_bad_variants_are_refused(client, change):
    url = f"/api/projects/{upload(client).json()['id']}/designs"
    assert client.put(url, json={"revision": 0, "book": book(**change)}).status_code == 422


WISH = {"wish": "Bitte wärmer", "style": None, "rooms": [
    {"name": "Wohnen", "function": "living", "area": 24.5, "walls": ["#f4f2ec"], "floor": "oak", "furniture": ["sofa"]}]}
PROPOSAL = {"title": "Warm", "explanation": "Wärmere Farben.", "style": "classic", "hour": -1,
            "rooms": [{"room": 1, "wall": "#b9825f", "floor": None, "furniture": ["sofa", "plant"], "windows": {
                "add": 1, "remove": False, "larger": False, "model": "pivot", "change_model": False, "panes": 1, "frame": "oak", "inner": "", "outer": "", "open": -1, "closed": -1}}]}


@pytest.fixture
def claude(monkeypatch):
    """The real SDK, answered by `reply` instead of the paid API."""
    sent = []

    def reply(status=200, text=json.dumps(PROPOSAL), stop="end_turn", body=None):
        def handler(request):
            sent.append(request)
            return httpx2.Response(status, json=body or {
                "id": "msg_1", "type": "message", "role": "assistant", "model": "claude-opus-5-5", "stop_reason": stop,
                "content": [{"type": "text", "text": text}] if text else [], "usage": {"input_tokens": 1, "output_tokens": 1}})
        monkeypatch.setattr(assistant, "connect", lambda: anthropic.Anthropic(
            api_key="test", max_retries=0, http_client=anthropic.DefaultHttpxClient(transport=httpx2.MockTransport(handler))))
        return sent
    return reply


def test_a_wish_becomes_a_proposal(client, claude):
    sent = claude()
    assert client.post("/api/proposal", json=WISH).json() == PROPOSAL
    body = json.loads(sent[0].content)
    assert body["model"] == "claude-opus-5-5" and body["fallbacks"] == "default"
    assert "server-side-fallback-2026-07-01" in sent[0].headers["anthropic-beta"]
    schema = json.dumps(body["output_config"]["format"])
    assert "json_schema" in schema and "floorlamp" in schema
    text = json.dumps(body["messages"], ensure_ascii=False)
    assert "Bitte wärmer" in text and "Wohnen" in text


@pytest.mark.parametrize("reply,status", [
    ({"stop": "refusal", "text": ""}, 422),
    ({"stop": "max_tokens", "text": '{"title": "Wa'}, 502),
    ({"text": json.dumps(PROPOSAL | {"style": "barock"})}, 502),
    ({"status": 401, "body": {"type": "error", "error": {"type": "authentication_error", "message": "x"}}}, 503),
    ({"status": 429, "body": {"type": "error", "error": {"type": "rate_limit_error", "message": "x"}}}, 503),
    ({"status": 400, "body": {"type": "error", "error": {"type": "invalid_request_error", "message": "Your credit balance is too low"}}}, 503),
    ({"status": 500, "body": {"type": "error", "error": {"type": "api_error", "message": "x"}}}, 502),
])
def test_every_failure_of_the_ai_is_explained(client, claude, reply, status):
    claude(**reply)
    r = client.post("/api/proposal", json=WISH)
    assert r.status_code == status and "KI" in r.json()["detail"]


def test_without_credentials_and_with_bad_input_nothing_is_sent(client, claude):
    r = client.post("/api/proposal", json=WISH)
    assert r.status_code == 503 and "README" in r.json()["detail"]
    sent = claude()
    assert client.post("/api/proposal", json=WISH | {"wish": ""}).status_code == 422
    assert client.post("/api/proposal", json=WISH | {"rooms": []}).status_code == 422
    assert not sent
