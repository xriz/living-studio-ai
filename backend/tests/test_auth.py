import os
import subprocess
import sys
import time

import pytest
from fastapi.testclient import TestClient

import auth
from app import app

SECRET = "ein-langes-Passwort"


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(auth, "PASSWORD", SECRET)
    auth.failed.clear()
    with TestClient(app, base_url="https://localhost") as c:
        yield c
    auth.failed.clear()


def login(c, password=SECRET):
    return c.post("/api/login", json={"password": password})


def test_every_route_needs_the_login(client):
    for path, methods in app.openapi()["paths"].items():
        for method in methods:
            if path != "/api/login":
                assert client.request(method, path).status_code == 401, (method, path)
    assert client.get("/docs").status_code == client.get("/openapi.json").status_code == 401


def test_login_and_logout(client):
    assert login(client, "fälsch").status_code == 401
    r = login(client)
    assert r.status_code == 204
    for flag in ("HttpOnly", "Secure", "SameSite=strict", "Path=/"):
        assert flag in r.headers["set-cookie"]
    assert client.get("/api/projects").status_code == 200
    assert client.post("/api/logout").status_code == 204
    assert client.get("/api/projects").status_code == 401


@pytest.mark.parametrize("age,changed", [(-1, False), (60, True)])
def test_old_or_forged_sessions_are_refused(client, monkeypatch, age, changed):
    expires = str(int(time.time()) + age)
    cookie = f"{expires}.{auth.sign(expires)}"
    if changed:
        monkeypatch.setattr(auth, "PASSWORD", SECRET + "neu")
    for value in (cookie, "", ".", "x.y", expires + "."):
        client.cookies.clear()
        assert client.get("/api/projects", headers={"Cookie": f"{auth.COOKIE}={value}"}).status_code == 401


def test_guessing_is_stopped(client):
    for _ in range(auth.TRIES):
        assert login(client, "falsch").status_code == 401
    assert login(client).status_code == 429


@pytest.mark.parametrize("headers,status", [
    ({"Sec-Fetch-Site": "cross-site"}, 403), ({"Sec-Fetch-Site": "same-site"}, 403), ({"Sec-Fetch-Site": "same-origin"}, 200),
    ({"X-Forwarded-Host": "evil.example:3000"}, 400), ({"X-Forwarded-Host": "127.0.0.1:3000"}, 200),
    ({"Host": "evil.example"}, 400),
])
def test_other_websites_are_kept_out_without_a_login_too(client, monkeypatch, headers, status):
    monkeypatch.setattr(auth, "PASSWORD", "")
    assert client.get("/api/session", headers=headers).status_code == status


@pytest.mark.parametrize("password,hosts", [("", "studio.example"), ("zu kurz", "localhost")])
def test_an_unsafe_setup_does_not_start(password, hosts):
    r = subprocess.run([sys.executable, "-c", "import auth"], cwd=os.path.dirname(auth.__file__), capture_output=True,
                       env=os.environ | {"PASSWORD": password, "ALLOWED_HOSTS": hosts})
    assert r.returncode and b"PASSWORD" in r.stderr
