import json
import logging
import os
import re
import shutil
import subprocess
import sys
import threading
import uuid
from contextlib import asynccontextmanager
from datetime import datetime
from pathlib import Path
from typing import Annotated, Literal

from fastapi import FastAPI, HTTPException, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, ConfigDict, Field, model_validator
from shapely.geometry import Polygon
from shapely.ops import unary_union
from sqlalchemy import DateTime, ForeignKey, String, create_engine, func, select
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column
from starlette.middleware.trustedhost import TrustedHostMiddleware

import analyze as an
import assistant
import auth

ROOT = Path(__file__).parent.parent
DATA = Path(os.environ.get("DATA_DIR", ROOT / ".data" / "files"))
MAX_BYTES, MAX_PAGES = 25 * 1024 * 1024, 50
engine = create_engine(os.environ.get("DATABASE_URL", "postgresql+psycopg://studio@127.0.0.1:5433/studio"),
                       pool_pre_ping=True)
# LIMIT plus QUEUE must stay below proxyTimeout in frontend/next.config.ts.
LIMIT, QUEUE = 120, 20
# shortcut: one analysis at a time per process, move to a job queue when several users upload at once
analysis_lock = threading.Lock()


class Base(DeclarativeBase):
    pass


class Project(Base):
    __tablename__ = "project"
    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    pages: Mapped[int]
    plan: Mapped[dict | None] = mapped_column(JSONB)
    revision: Mapped[int] = mapped_column(default=0)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(),
                                                 onupdate=func.now())


class Designs(Base):
    __tablename__ = "designs"
    project_id: Mapped[str] = mapped_column(ForeignKey("project.id", ondelete="CASCADE"), primary_key=True)
    book: Mapped[dict] = mapped_column(JSONB)
    revision: Mapped[int]


Function = Literal["unknown", "living", "bedroom", "kitchen", "bathroom", "hall", "office", "child", "guest", "dining",
                   "storage", "balcony", "terrace"]
Id = Field(pattern=r"^[0-9a-f]{32}$")


class Model(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class Wall(Model):
    id: str = Id
    x1: float
    y1: float
    x2: float
    y2: float
    thickness: float = Field(gt=0)
    confidence: float = Field(ge=0, le=1)

    @property
    def length(self):
        return ((self.x2 - self.x1) ** 2 + (self.y2 - self.y1) ** 2) ** .5


class Opening(Model):
    id: str = Id
    wall_id: str
    kind: Literal["door", "window", "opening"]
    offset: float
    width: float = Field(gt=0)
    hinge: Literal["start", "end"]
    swing: Literal[1, -1]
    confidence: float = Field(ge=0, le=1)


class Label(Model):
    function: str = Field(max_length=20)
    x: float
    y: float


class Room(Model):
    id: str = Id
    name: str = Field(min_length=1, max_length=80)
    function: Function
    polygon: list[tuple[float, float]] = Field(min_length=3, max_length=500)
    confidence: float = Field(ge=0, le=1)
    ceiling_height: float | None = Field(default=None, ge=1.8, le=10)
    labels: list[Label] = Field(default=[], max_length=20)


class Zone(Model):
    """Part of a room with a use of its own. Never a wall."""
    id: str = Id
    room_id: str
    name: str = Field(min_length=1, max_length=80)
    function: Function
    polygon: list[tuple[float, float]] = Field(min_length=3, max_length=500)
    confidence: float = Field(ge=0, le=1)


class Roof(Model):
    """Sloped ceiling. It starts at the knee wall, on the line, and rises to one side of it. Heights in metres."""
    id: str = Id
    x1: float
    y1: float
    x2: float
    y2: float
    side: Literal[1, -1]
    knee: float = Field(ge=0, le=10)
    pitch: float = Field(ge=1, le=85)
    confidence: float = Field(ge=0, le=1)


class RoofOpening(Model):
    """Rectangle seen from above. `offset` is its middle along the line of the roof, `start` its distance from it."""
    id: str = Id
    roof_id: str
    kind: Literal["skylight", "dormer"]
    offset: float
    width: float = Field(gt=0)
    start: float
    depth: float = Field(gt=0)
    height: float = Field(ge=0, le=10)
    confidence: float = Field(ge=0, le=1)
    model: str = Field(default="", max_length=20)
    cols: int = Field(default=1, ge=1, le=4)
    rows: int = Field(default=1, ge=1, le=3)
    gap: float = Field(default=.1, ge=0, le=2)
    extension: Literal["none", "vertical", "below", "above"] = "none"
    source: Literal["plan", "user", "proposal"] = "user"


class RoofHint(Model):
    """A skylight the drawing mentions, before anybody knows its slope."""
    id: str = Id
    x: float
    y: float
    text: str = Field(max_length=80)
    model: str = Field(max_length=20)
    size: tuple[float, float] | None
    box: tuple[float, float, float, float] | None
    confidence: float = Field(ge=0, le=1)


class Fixture(Model):
    id: str = Id
    kind: Literal["radiator", "shaft", "sanitary", "kitchen", "stairs", "column", "beam"]
    bottom: float = Field(default=2.2, ge=0, le=10)
    x: float
    y: float
    width: float = Field(gt=0)
    height: float = Field(gt=0)


class Plan(Model):
    page: int = Field(ge=0)
    width: float
    height: float
    source: Literal["vector", "scan"]
    m_per_pt: float | None = Field(gt=0, le=10)
    scale_source: Literal["text", "dimension", "area", "reference"] | None
    ceiling_height: float = Field(ge=1.8, le=10)
    ceiling_assumed: bool
    walls: list[Wall] = Field(max_length=2000)
    openings: list[Opening] = Field(max_length=2000)
    rooms: list[Room] = Field(max_length=500)
    fixtures: list[Fixture] = Field(max_length=1000)
    warnings: list[str]
    confirmed: bool
    schema_version: Literal[2] = 2
    zones: list[Zone] = Field(default=[], max_length=500)
    roofs: list[Roof] = Field(default=[], max_length=40)
    roof_openings: list[RoofOpening] = Field(default=[], max_length=100)
    roof_hints: list[RoofHint] = Field(default=[], max_length=100)

    @model_validator(mode="after")
    def consistent(self):
        rooms, roofs = {r.id for r in self.rooms}, {r.id for r in self.roofs}
        if any(z.room_id not in rooms for z in self.zones):
            raise ValueError("Eine Zone gehört zu keinem Raum")
        if any(o.roof_id not in roofs and (o.roof_id or o.kind == "dormer") for o in self.roof_openings):
            raise ValueError("Eine Gaube oder ein Dachfenster gehört zu keiner Dachschräge")
        if any((r.x1, r.y1) == (r.x2, r.y2) for r in self.roofs):
            raise ValueError("Eine Dachschräge hat keine Länge")
        walls = {w.id: w for w in self.walls}
        for o in self.openings:
            w = walls.get(o.wall_id)
            if not w:
                raise ValueError("Öffnung gehört zu keiner Wand")
            if self.confirmed and (o.offset - o.width / 2 < -.01 or o.offset + o.width / 2 > w.length + .01):
                raise ValueError("Eine Öffnung ragt über ihre Wand hinaus")
        if self.confirmed:
            if self.m_per_pt is None:
                raise ValueError("Ohne Maßstab kann der Grundriss nicht bestätigt werden")
            if not self.rooms:
                raise ValueError("Der Grundriss enthält noch keinen Raum")
            if any(not Polygon(r.polygon).is_valid for r in self.rooms):
                raise ValueError("Eine Raumgrenze überschneidet sich selbst")
        return self


# What plans lack that were stored before schema version 2.
SINCE_2 = {"schema_version": 2, "zones": [], "roofs": [], "roof_openings": [], "roof_hints": []}


class Save(Model):
    revision: int
    plan: Plan


Key = Annotated[str, Field(max_length=80)]


class Area(Model):
    left: float
    width: float
    bottom: float
    height: float
    color: assistant.Hex


class Item(Model):
    id: Key
    kind: Key
    x: float
    y: float
    angle: float


class PlannedWindow(RoofOpening):
    """A skylight of a design. The building only gets it when the user confirms it."""
    kind: Literal["skylight"]
    removed: bool = False


Part = Annotated[float, Field(ge=0, le=1)]


class Look(Model):
    frame: Key
    cover: Key
    glass: Key
    lining: Literal["bevel", "straight"]
    liningColor: assistant.Hex
    open: Part
    inner: Key
    innerAt: Part
    outer: Key
    outerAt: Part
    fabric: assistant.Hex


class Design(Model):
    walls: dict[Key, assistant.Hex] = Field(max_length=10000)
    floors: dict[Key, Key] = Field(max_length=500)
    areas: dict[Key, Annotated[list[Area], Field(max_length=100)]] = Field(max_length=10000)
    items: list[Item] = Field(max_length=2000)
    style: Key | None = None
    ceilings: dict[Key, Key] = Field(default={}, max_length=1000)
    windows: list[PlannedWindow] = Field(default=[], max_length=60)
    looks: dict[Key, Look] = Field(default={}, max_length=200)
    roof: Key | None = None


class Variant(Model):
    id: str = Id
    name: str = Field(min_length=1, max_length=80)
    design: Design


class Book(Model):
    variants: list[Variant] = Field(min_length=1, max_length=12)
    active: str
    prices: dict[Key, Annotated[float, Field(ge=0, le=1e6)]] = Field(default={}, max_length=200)

    @model_validator(mode="after")
    def consistent(self):
        ids = [v.id for v in self.variants]
        if self.active not in ids or len(set(ids)) < len(ids):
            raise ValueError("Die Varianten passen nicht zusammen")
        return self


class SaveBook(Model):
    revision: int
    book: Book


class Rename(Model):
    name: str = Field(min_length=1, max_length=120)


class Walls(Model):
    walls: list[Wall] = Field(max_length=2000)


@asynccontextmanager
async def lifespan(_):
    Base.metadata.create_all(engine)
    yield


app = FastAPI(title="Living Studio", lifespan=lifespan)
app.middleware("http")(auth.guard)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=auth.HOSTS)
app.include_router(auth.router)


def load(db, pid):
    p = db.get(Project, pid)
    if not p:
        raise HTTPException(404, "Projekt nicht gefunden")
    return p


def out(p):
    return dict(id=p.id, name=p.name, pages=p.pages, plan=p.plan and SINCE_2 | p.plan, revision=p.revision)


@app.get("/api/projects")
def index():
    with Session(engine) as db:
        rows = db.execute(select(Project.id, Project.name, Project.updated_at,
                                 Project.plan["confirmed"].as_boolean().label("confirmed"))
                          .order_by(Project.updated_at.desc()))
        return [dict(r._mapping) for r in rows]


@app.post("/api/projects", status_code=201)
def create(file: UploadFile):
    data = file.file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "Die Datei ist größer als 25 MB")
    if not data.startswith(b"%PDF-"):
        raise HTTPException(415, "Bitte eine PDF-Datei hochladen")
    pid = uuid.uuid4().hex
    folder = DATA / pid
    folder.mkdir(parents=True)
    try:
        (folder / "plan.pdf").write_bytes(data)
        try:
            pages = int(worker("pages", folder / "plan.pdf"))
        except HTTPException as e:
            raise HTTPException(e.status_code, "Die PDF-Datei ist beschädigt oder geschützt") if e.status_code == 422 else e
        if not 1 <= pages <= MAX_PAGES:
            raise HTTPException(422, f"Die PDF muss 1 bis {MAX_PAGES} Seiten haben")
        name = re.sub(r"\.pdf$", "", file.filename or "", flags=re.I)[:120].strip() or "Neues Projekt"
        with Session(engine) as db:
            p = Project(id=pid, name=name, pages=pages, revision=0)
            db.add(p)
            db.commit()
            return out(p)
    except BaseException:
        shutil.rmtree(folder, ignore_errors=True)
        raise


@app.get("/api/projects/{pid}")
def get(pid: str):
    with Session(engine) as db:
        return out(load(db, pid))


@app.patch("/api/projects/{pid}")
def rename(pid: str, body: Rename):
    with Session(engine) as db:
        p = load(db, pid)
        p.name = body.name
        db.commit()
        return out(p)


@app.delete("/api/projects/{pid}", status_code=204)
def delete(pid: str):
    with Session(engine) as db:
        db.delete(load(db, pid))
        db.commit()
    shutil.rmtree(DATA / pid, ignore_errors=True)


def worker(*args):
    """Runs analyze.py in its own process: a PDF that hangs or crashes does not take the server with it."""
    try:
        return subprocess.run([sys.executable, an.__file__, *map(str, args)], capture_output=True, check=True,
                              timeout=LIMIT).stdout
    except subprocess.TimeoutExpired:
        raise HTTPException(504, "Diese Seite ist zu aufwendig, die Verarbeitung wurde abgebrochen")
    except subprocess.CalledProcessError as e:
        logging.error("analyze.py failed: %s", e.stderr.decode(errors="replace"))
        raise HTTPException(422, "Diese Seite konnte nicht verarbeitet werden")


def check_page(p, page):
    if not 0 <= page < p.pages:
        raise HTTPException(404, "Diese Seite gibt es nicht")


@app.get("/api/projects/{pid}/pages/{page}.png")
def page_image(pid: str, page: int):
    with Session(engine) as db:
        check_page(load(db, pid), page)
    target = DATA / pid / f"{page}.png"
    if not target.exists():
        tmp = target.with_name(uuid.uuid4().hex + ".png")
        worker("render", DATA / pid / "plan.pdf", page, tmp)
        tmp.replace(target)
    return FileResponse(target, headers={"Cache-Control": "private, max-age=3600"})


@app.post("/api/projects/{pid}/analyze")
def run_analysis(pid: str, page: int = 0):
    """Returns a proposal. Nothing is stored until the client saves it."""
    with Session(engine) as db:
        check_page(load(db, pid), page)
    if not analysis_lock.acquire(timeout=QUEUE):
        raise HTTPException(503, "Gerade läuft eine andere Analyse. Bitte gleich noch einmal versuchen.")
    try:
        return SINCE_2 | json.loads(worker("analyze", DATA / pid / "plan.pdf", page))
    finally:
        analysis_lock.release()


@app.post("/api/rooms")
def rooms(body: Walls):
    """Closed areas between the given walls."""
    return [[list(c) for c in r.exterior.coords[:-1]] for r in an.find_rooms([w.model_dump() for w in body.walls])]


class Shapes(Model):
    polygons: list[Annotated[list[tuple[float, float]], Field(min_length=3, max_length=500)]] = Field(max_length=20)


@app.post("/api/union")
def union(body: Shapes):
    """Outlines of neighbouring shapes joined together. The tiny margin closes rounding gaps between them."""
    joined = unary_union([Polygon(p).buffer(.01, join_style="mitre") for p in body.polygons]).buffer(-.01, join_style="mitre")
    parts = [g for g in getattr(joined, "geoms", [joined]) if not g.is_empty]
    return [[list(c) for c in g.simplify(.001).exterior.coords[:-1]] for g in parts]


@app.put("/api/projects/{pid}/plan")
def save(pid: str, body: Save):
    with Session(engine) as db:
        p = db.scalar(select(Project).where(Project.id == pid).with_for_update())
        if not p:
            raise HTTPException(404, "Projekt nicht gefunden")
        if p.revision != body.revision:
            raise HTTPException(409, "Das Projekt wurde in einem anderen Fenster geändert. Bitte neu laden.")
        check_page(p, body.plan.page)
        p.plan = body.plan.model_dump(mode="json")
        p.revision += 1
        db.commit()
        return {"revision": p.revision}


@app.get("/api/projects/{pid}/designs")
def get_designs(pid: str):
    with Session(engine) as db:
        load(db, pid)
        d = db.get(Designs, pid)
        return {"revision": d.revision, "book": d.book} if d else {"revision": 0, "book": None}


@app.put("/api/projects/{pid}/designs")
def save_designs(pid: str, body: SaveBook):
    with Session(engine) as db:
        # The project row is the lock, because the first save has no row of its own yet.
        if not db.scalar(select(Project.id).where(Project.id == pid).with_for_update()):
            raise HTTPException(404, "Projekt nicht gefunden")
        d = db.get(Designs, pid) or Designs(project_id=pid, revision=0)
        if d.revision != body.revision:
            raise HTTPException(409, "Die Gestaltung wurde in einem anderen Fenster geändert. Bitte neu laden.")
        d.book = body.book.model_dump(mode="json")
        d.revision += 1
        db.add(d)
        db.commit()
        return {"revision": d.revision}


@app.post("/api/proposal")
def proposal(wish: assistant.Wish) -> assistant.Proposal:
    """Costs money: one request to the Claude API. Sends the wish and the list of rooms, no project name and no PDF."""
    return assistant.propose(wish)
