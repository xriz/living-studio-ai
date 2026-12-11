"""One shared password for the whole installation. Without PASSWORD the app is open and only runs locally."""
import hashlib
import hmac
import os
import time

from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

PASSWORD = os.environ.get("PASSWORD", "")
HOSTS = os.environ.get("ALLOWED_HOSTS", "127.0.0.1,localhost").split(",")
COOKIE, DAYS = "__Host-session", 30
TRIES, WINDOW = 10, 15 * 60

if PASSWORD and len(PASSWORD) < 16:
    raise RuntimeError("PASSWORD muss mindestens 16 Zeichen haben")
if not PASSWORD and set(HOSTS) - {"127.0.0.1", "localhost"}:
    raise RuntimeError("Ohne PASSWORD läuft die App nur auf 127.0.0.1 und localhost")

router = APIRouter()
# shortcut: failed logins are counted per process, move to the database when several processes run
failed: dict[str, list[float]] = {}


def sign(expires: str):
    return hmac.new(PASSWORD.encode(), f"session:{expires}".encode(), hashlib.sha256).hexdigest()


def valid(cookie: str):
    expires, _, signature = cookie.partition(".")
    # Bytes, because compare_digest refuses text with umlauts.
    return hmac.compare_digest(signature.encode(), sign(expires).encode()) and int(expires) > time.time()


async def guard(request: Request, call_next):
    # Next replaces the Host header and puts the browser's one here, so the host check alone does not stop DNS rebinding.
    host = request.headers.get("x-forwarded-host")
    if host and host.rsplit(":", 1)[0] not in HOSTS:
        return JSONResponse({"detail": "Unbekannter Hostname"}, 400)
    # Other websites must not trigger anything here, not even without a login.
    if request.headers.get("sec-fetch-site", "none") not in ("same-origin", "none"):
        return JSONResponse({"detail": "Anfrage von einer fremden Seite"}, 403)
    if PASSWORD and request.url.path != "/api/login" and not valid(request.cookies.get(COOKIE, "")):
        return JSONResponse({"detail": "Deine Anmeldung ist abgelaufen. Melde dich in einem neuen Tab an und "
                                       "versuche es dann hier noch einmal."}, 401)
    return await call_next(request)


class Login(BaseModel):
    password: str = Field(max_length=1000)


@router.post("/api/login", status_code=204)
async def login(body: Login, request: Request, response: Response):
    now, ip = time.time(), request.client.host
    for k, times in list(failed.items()):
        failed[k] = [t for t in times if t > now - WINDOW]
        if not failed[k]:
            del failed[k]
    if len(failed.get(ip, [])) >= TRIES:
        raise HTTPException(429, "Zu viele Versuche. Bitte in 15 Minuten noch einmal versuchen.")
    if not PASSWORD or not hmac.compare_digest(body.password.encode(errors="replace"), PASSWORD.encode()):
        failed.setdefault(ip, []).append(now)
        raise HTTPException(401, "Das Passwort stimmt nicht")
    failed.pop(ip, None)
    expires = str(int(now) + DAYS * 86400)
    response.set_cookie(COOKIE, f"{expires}.{sign(expires)}", max_age=DAYS * 86400, secure=True, httponly=True,
                        samesite="strict")


@router.post("/api/logout", status_code=204)
def logout(response: Response):
    response.delete_cookie(COOKIE, secure=True, httponly=True, samesite="strict")


@router.get("/api/session")
def session():
    return {"login": bool(PASSWORD)}
