"use client";
import { Canvas } from "@react-three/fiber";
import Link from "next/link";
import { Component, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import Flat, { BANDS, EYE, GROUND, type Extras, type Mode, type Pair, type Start, type Stick, type Target } from "@/components/Flat";
import { ceilingKey, copyOf, DEFAULT_WALL, defaultFloor, FLOORS, HEX, MAX_VARIANTS, PANELS, sceneOf, WALL_COLORS, type Book, type Design } from "@/lib/design";
import Num from "@/components/Num";
import { RoofPanel, WindowPanel } from "@/components/RoofPanels";
import type { Placing } from "@/components/RoofWindows";
import Report from "@/components/Report";
import { download } from "@/lib/download";
import { faceWidth, furnishRoom, furnishZone, KINDS, layouts, roomOf, spotFor, STYLES, styled, toItem, toWorld, viewpoint, type Area, type Item, type Spot } from "@/lib/furniture";
import { AROUND, loadLight, loadQuality, QUALITY, remember, sunAt, type Light, type Quality } from "@/lib/light";
import { useHistory } from "@/lib/history";
import { contains, newId, send, type Plan } from "@/lib/plan";
import { applyProposal, request, type Proposal } from "@/lib/proposal";
import { areaBetween, livingSpace } from "@/lib/roof";
import { check, DEFAULT_LOOK, mergeWindows, skylights, type Look } from "@/lib/skylight";
import { buildScene, faceKey, OUTSIDE, roomAt, wallsOf, type Scene } from "@/lib/scene";

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed
      ? <p role="alert" className="p-6">Die 3D-Ansicht konnte nicht gestartet werden. Bitte prüfe, ob WebGL in deinem Browser eingeschaltet ist.</p>
      : this.props.children;
  }
}

/** Reports the colour once the picker closes. React's onChange would add an undo step per mouse move. */
function ColorInput({ value, onPick, label = "Eigene Farbe" }: { value: string; label?: string; onPick: (v: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const el = ref.current!, change = () => onPick(el.value);
    el.addEventListener("change", change);
    return () => el.removeEventListener("change", change);
  });
  return <input ref={ref} key={value} type="color" defaultValue={value} aria-label={label} className="h-9 w-full cursor-pointer rounded-md border border-line bg-transparent p-1" />;
}

function Joystick({ stickRef }: { stickRef: RefObject<Stick> }) {
  const [p, setP] = useState<Stick>({ x: 0, y: 0 });
  const put = (v: Stick) => { stickRef.current = v; setP(v); };
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const b = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - b.x) / b.width * 2 - 1, y = (e.clientY - b.y) / b.height * 2 - 1, n = Math.max(1, Math.hypot(x, y));
    put({ x: x / n, y: y / n });
  };
  // Leaving walk mode with a finger on the stick must not keep the visitor walking.
  useEffect(() => () => { stickRef.current = { x: 0, y: 0 }; }, [stickRef]);
  return <div className="absolute bottom-4 left-4 hidden size-28 touch-none rounded-full bg-black/25 pointer-coarse:block" aria-hidden
    onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); move(e); }} onPointerMove={move}
    onPointerUp={() => put({ x: 0, y: 0 })} onPointerCancel={() => put({ x: 0, y: 0 })}>
    <div className="absolute top-1/2 left-1/2 size-12 rounded-full bg-white/80" style={{ transform: `translate(calc(-50% + ${p.x * 32}px), calc(-50% + ${p.y * 32}px))` }} />
  </div>;
}

const MONTHS = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
const clock = (h: number) => `${Math.floor(h)}:${String(Math.round(h % 1 * 60)).padStart(2, "0")} Uhr`;

function Minimap({ scene, here, markerRef }: { scene: Scene; here: string; markerRef: RefObject<SVGGElement | null> }) {
  const s = scene.size + 1;
  return <svg viewBox={`${-s / 2} ${-s / 2} ${s} ${s}`} aria-hidden data-testid="minimap" className="pointer-events-none absolute top-3 left-3 size-28 rounded-md bg-panel/90 sm:top-14 sm:size-40">
    {scene.rooms.map((r) => <polygon key={r.id} points={r.polygon.join(" ")} strokeWidth={0.15} className={`stroke-muted ${r.id === here ? "fill-accent/30" : "fill-transparent"}`} />)}
    {scene.zones.map((z) => <polygon key={z.id} points={z.polygon.join(" ")} strokeWidth={0.06} strokeDasharray="0.2" className="fill-none stroke-muted" />)}
    <g ref={markerRef}><path d="M0 -0.7 L0.45 0.5 L0 0.25 L-0.45 0.5 Z" className="fill-accent" /></g>
  </svg>;
}

const m2 = (v: number) => v.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Cut through the flat: the ceiling above a line, seen from the front (along x) or from the side. */
function Section({ scene }: { scene: Scene }) {
  // Across the slope there is more to see than along it.
  const [side, setSide] = useState(() => Math.abs(scene.roofs.planes[0]?.n[1] ?? 0) > 0.5);
  const [at, setAt] = useState(0);
  const half = scene.size / 2 + 0.5, steps = 240;
  const points = Array.from({ length: steps + 1 }, (_, i) => {
    const t = -half + (2 * half * i) / steps, x = side ? at : t, z = side ? t : at, r = roomAt(scene.rooms, x, z);
    return { t, h: r && !r.outdoor ? scene.heightAt(x, z) : 0 };
  });
  return <div className="mt-3">
    <svg viewBox={`${-half} ${-scene.height - 0.2} ${2 * half} ${scene.height + 0.5}`} role="img" aria-label="Schnitt durch die Wohnung" className="w-full rounded-md border border-line">
      <polygon points={[`${-half},0`, ...points.map((p) => `${p.t},${-p.h}`), `${half},0`].join(" ")} className="fill-accent/15 stroke-accent" strokeWidth={0.04} />
      {[1, 2].map((h) => <g key={h}><line x1={-half} x2={half} y1={-h} y2={-h} className="stroke-muted" strokeWidth={0.015} strokeDasharray="0.1" /><text x={-half + 0.05} y={-h - 0.05} fontSize={0.28} className="fill-muted">{h} m</text></g>)}
    </svg>
    <label className="mt-1 block text-sm">Schnitt verschieben
      <input type="range" min={-half} max={half} step={0.05} value={at} className="w-full accent-accent" onChange={(e) => setAt(e.target.valueAsNumber)} /></label>
    <button className="btn" onClick={() => setSide(!side)}>Schnitt um 90° drehen</button>
  </div>;
}

/** Only new windows make a new scene, new colours do not. */
const useScene = (plan: Plan, base: Scene, windows: Design["windows"]) => useMemo(() => sceneOf(plan, base, windows), [plan, base, windows]);

export default function Studio({ id, name, plan, load, save, back, sample = false, onPlan }: { id: string; name: string; plan: Plan; load: () => Book; save: (b: Book) => Promise<void>; back: string; sample?: boolean; /** Changes the building, after the user confirmed it. */ onPlan?: (p: Plan) => Promise<void> }) {
  const base = useMemo(() => buildScene(plan), [plan]);
  const history = useHistory(load);
  const [picked, setTarget] = useState<Target | null>(null);
  const [mode, setMode] = useState<Mode>("orbit");
  const [start, setStart] = useState<Start>(base.rooms[0]);
  const [here, setHere] = useState("");
  const [failed, setFailed] = useState("");
  const [report, setReport] = useState<string | null>(null);
  const [slide, setSlide] = useState<number | null>(null);
  const [compare, setCompare] = useState("");
  const [wish, setWish] = useState("");
  const [asking, setAsking] = useState(false);
  const [answer, setAnswer] = useState<{ variant: string; text: string } | null>(null);
  const [note, setNote] = useState("");
  const [light, setLight] = useState(() => loadLight(id));
  const [quality, setQuality] = useState(loadQuality);
  const [extras, setExtras] = useState<Extras>({ roof: false, bands: false, heat: "" });
  const [eye, setEye] = useState(EYE);
  const [placing, setPlacing] = useState<Placing | null>(null);
  const turnRef = useRef<Record<string, number>>({});
  const stickRef = useRef<Stick>({ x: 0, y: 0 });
  const markerRef = useRef<SVGGElement>(null);
  const pairRef = useRef<Pair>({});

  const { now: book, past, future } = history;
  const bookRef = useRef(book), unsavedRef = useRef(false);
  useEffect(() => { bookRef.current = book; }, [book]);
  const variant = book.variants.find((v) => v.id === book.active)!, design = variant.design;
  const other = book.variants.find((v) => v.id === compare && v.id !== book.active);
  const scene = useScene(plan, base, design.windows), otherScene = useScene(plan, base, other?.design.windows);
  // Undo may have removed the selected piece.
  const target = picked?.item && !design.items.some((i) => i.id === picked.item) ? { room: picked.room }
    : picked?.window && !skylights(scene).some((r) => r.id === picked.window) ? null : picked;
  const store = (next: Book) => {
    unsavedRef.current = true;
    save(next).then(() => { unsavedRef.current = false; setFailed(""); }, (e) => setFailed(e.message));
  };
  const pushBook = (next: Book) => { history.push(next); store(next); };
  const push = (next: Design) => pushBook({ ...book, variants: book.variants.map((v) => v === variant ? { ...v, design: next } : v) });
  const undo = () => { if (past.length) { history.undo(); store(past[past.length - 1]); } };
  const redo = () => { if (future.length) { history.redo(); store(future[0]); } };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).matches("input, select, textarea") || !(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z") return;
      e.preventDefault();
      if (e.shiftKey) redo(); else undo();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (unsavedRef.current) e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  const label = (room: string) => room === OUTSIDE ? "Außen" : scene.rooms.find((r) => r.id === room)?.name ?? "";
  const paint = (walls: string[], room: string, color: string) =>
    push({ ...design, walls: { ...design.walls, ...Object.fromEntries(walls.map((w) => [faceKey(w, room), color])) } });

  const walls = target && !target.item && !target.window ? (target.wall ? [target.wall] : wallsOf(scene, target.room)) : [];
  const colors = new Set(walls.map((w) => design.walls[faceKey(w, target!.room)] ?? DEFAULT_WALL));
  const color = colors.size === 1 ? [...colors][0] : null;
  const item = target?.item ? design.items.find((i) => i.id === target.item) : undefined;
  const zone = target?.zone && !target.item ? scene.zones.find((z) => z.id === target.zone) : undefined;
  const floorId = zone?.id ?? target?.room ?? "", zoneFloors = scene.zones.filter((z) => z.part === target?.room && design.floors[z.id]);
  const ceilingId = target?.ceiling === undefined ? "" : ceilingKey(target.ceiling, target.room);
  const place = target && (zone ? `${label(target.room)}: ${zone.name}` : label(target.room));
  const room = target && !target.item && !target.window ? scene.rooms.find((r) => r.id === target.room) : undefined;
  const face = target?.wall ? faceKey(target.wall, target.room) : "";
  const areas = design.areas[face] ?? [], width = target?.wall ? faceWidth(scene, target.wall, target.room) : 0;

  const shine = (change: Partial<Light>) => { const next = { ...light, ...change }; setLight(next); remember(`light:${id}`, JSON.stringify(next)); };
  const setAreas = (list: Area[]) => push({ ...design, areas: { ...design.areas, [face]: list } });
  const setArea = (n: number, change: Partial<Area>) => setAreas(areas.map((a, i) => i === n ? { ...a, ...change } : a));
  const setItem = (next: Item) => push({ ...design, items: design.items.map((i) => i.id === next.id ? next : i) });
  const shift = (change: Partial<Spot>) => {
    if (!item) return;
    const to = { ...toWorld(scene, item), ...change };
    if (roomOf(scene, item.kind, to)) { setNote(""); setItem(toItem(scene, item.kind, to, item.id)); } else setNote("Dort ist kein Platz im Raum.");
  };
  const select = (t: Target | null) => { setNote(""); setPlacing(null); setTarget(t); };
  const setLooks = (ids: string[], change: Partial<Look>) => push({ ...design, looks: { ...design.looks, ...Object.fromEntries(ids.map((k) => [k, { ...DEFAULT_LOOK, ...design.looks?.[k], ...change }])) } });
  const toggle = (k: string) => setLooks([k], { open: design.looks?.[k]?.open ? 0 : 1 });
  const setWindows = (windows: Design["windows"]) => push({ ...design, windows });
  /** Adds a planned window or replaces the one with the same id. */
  const setWindow = (o: NonNullable<Design["windows"]>[number]) => setWindows([...(design.windows ?? []).filter((x) => x.id !== o.id), o]);
  const startPlacing = (p: Placing | null) => { setPlacing(p); if (p) { setNote(""); if (mode === "top") setMode("orbit"); setExtras({ ...extras, roof: true }); } };
  /** The only way from a design into the building. */
  const confirmWindows = async () => {
    if (!onPlan) return;
    const wrong = skylights(scene).find((r) => design.windows?.some((w) => w.id === r.id) && check(scene, r).errors.length);
    if (wrong) { select({ room: "", window: wrong.id }); setNote("Dieses Dachfenster liegt ungültig. Bitte zuerst verschieben oder entfernen."); return; }
    const next = { ...plan, roof_openings: mergeWindows(plan.roof_openings, design.windows).map((o) => ({ id: o.id, roof_id: o.roof_id, kind: o.kind, offset: o.offset, width: o.width, start: o.start, depth: o.depth, height: o.height, confidence: 1,
      model: o.model ?? "", cols: o.cols ?? 1, rows: o.rows ?? 1, gap: o.gap ?? 0.1, extension: o.extension ?? "none" as const, source: o.source === "plan" ? "plan" as const : "user" as const })) };
    try { await onPlan(next); setWindows([]); select(null); } catch (e) { setNote((e as Error).message); }
  };
  // Presentation: first the whole flat, then one room after the other.
  const show = (n: number) => {
    const r = scene.rooms[n - 1];
    if (r) {
      const { at, yaw } = viewpoint(scene, design.items, r);
      setStart({ ...r, centre: at, yaw });
    }
    setMode(r ? "walk" : "orbit");
    select(null);
    setSlide(n);
  };
  const present = () => {
    show(0);
    document.documentElement.requestFullscreen?.().catch(() => {}); // works without, too
  };
  const endShow = () => {
    setSlide(null);
    setMode("orbit");
    if (document.fullscreenElement) document.exitFullscreen();
  };
  useEffect(() => {
    if (slide === null) return;
    const key = (e: KeyboardEvent) => {
      // Page keys are what remote controls for presentations send.
      if (e.key === "PageDown" && slide < scene.rooms.length) show(slide + 1);
      else if (e.key === "PageUp" && slide > 0) show(slide - 1);
      else if (e.key === "Escape") endShow();
    };
    const left = () => { if (!document.fullscreenElement) endShow(); };
    window.addEventListener("keydown", key);
    document.addEventListener("fullscreenchange", left);
    return () => { window.removeEventListener("keydown", key); document.removeEventListener("fullscreenchange", left); };
  });
  /** The picture is only there right after drawing. */
  const snap = (type: string) => {
    const s = pairRef.current.main?.get();
    if (!s) return "";
    s.gl.render(s.scene, s.camera);
    return s.gl.domElement.toDataURL(type, 0.9);
  };
  const fileName = `${name} ${variant.name}`;
  const exportModel = async () => {
    setNote("");
    try {
      const { GLTFExporter } = await import("three/examples/jsm/exporters/GLTFExporter.js");
      const parts = pairRef.current.main!.scene.children.filter((o) => o.name !== GROUND && !("isLight" in o));
      download(new Blob([await new GLTFExporter().parseAsync(parts, { binary: true }) as ArrayBuffer]), fileName, "glb");
    } catch {
      setNote("Das 3D-Modell konnte nicht erzeugt werden.");
    }
  };
  const full = book.variants.length >= MAX_VARIANTS;
  const addVariant = (v: Book["variants"][number]) => pushBook({ ...book, variants: [...book.variants, v], active: v.id });
  const rename = (to: string) => {
    if (to.trim() && to.trim() !== variant.name) pushBook({ ...book, variants: book.variants.map((v) => v === variant ? { ...v, name: to.trim() } : v) });
  };
  const ask = async () => {
    setAsking(true);
    setNote("");
    setAnswer(null);
    try {
      const p = await send<Proposal>("POST", "/proposal", request(scene, design, wish.trim()));
      const { design: next, missing } = applyProposal(scene, design, p);
      if (p.hour !== undefined && p.hour >= 0 && p.hour < 24) shine({ hour: p.hour });
      // The book may have changed while the AI was thinking.
      const now = bookRef.current;
      if (now.variants.length >= MAX_VARIANTS) throw new Error("Es gibt schon zu viele Varianten. Bitte zuerst eine löschen.");
      const v = { id: newId(), name: p.title.trim().slice(0, 80) || "KI-Vorschlag", design: next };
      pushBook({ ...now, variants: [...now.variants, v], active: v.id });
      setCompare(variant.id);
      setAnswer({ variant: v.id, text: p.explanation + (missing ? ` Nicht alles passt hinein: ${missing} Möbel oder Dachfenster fehlen.` : "") });
      setWish("");
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setAsking(false);
    }
  };
  const addItem = (kind: string) => {
    if (!room) return;
    const spot = spotFor(scene, zone ?? room, kind, design.items), next = toItem(scene, kind, spot);
    push({ ...design, items: [...design.items, next] });
    select({ room: room.id, item: next.id });
    if (!roomOf(scene, kind, spot)) setNote("Für dieses Möbel ist der Raum zu klein.");
  };
  const furnishRooms = (list: typeof scene.rooms) => {
    const kept = design.items.filter((i) => { const { x, z } = toWorld(scene, i); return !list.includes(roomAt(scene.rooms, x, z)!); });
    const added = list.flatMap((r) => furnishRoom(scene, r));
    push({ ...design, items: [...kept, ...added] });
    select(target && { room: target.room });
    if (added.every((i) => KINDS[i.kind].hangs || KINDS[i.kind].flat)) setNote("Keine Möbel platziert. Lege im Grundriss die Funktion der Räume fest, oder der Platz reicht nicht.");
  };

  const inside = (polygon: [number, number][], i: Item) => { const { x, z } = toWorld(scene, i); return contains(polygon, x, z); };
  const furnishPart = (z: typeof scene.rooms[number]) => {
    const rest = design.items.filter((i) => !inside(z.polygon, i)), whole = scene.rooms.find((r) => r.id === z.part)!;
    const others = rest.filter((i) => inside(whole.polygon, i));
    push({ ...design, items: [...rest, ...furnishZone(scene, z, others).filter((i) => !others.includes(i))] });
  };
  const rearrange = (r: typeof scene.rooms[number]) => {
    const list = layouts(scene, r), n = turnRef.current[r.id] = ((turnRef.current[r.id] ?? 0) + 1) % list.length;
    push({ ...design, items: [...design.items.filter((i) => !inside(r.polygon, i)), ...list[n].items] });
    setNote(list.length > 1 ? `Anordnung ${n + 1} von ${list.length}, Bewertung ${Math.round(list[n].score * 100)} von 100.` : "Für diesen Raum gibt es nur eine Anordnung.");
  };

  if (report !== null) return <Report scene={scene} plan={plan} name={name} sample={sample} book={book} image={report} onBook={pushBook} onClose={() => setReport(null)} />;
  return (
    <div className="flex h-dvh flex-col">
      {slide === null && <header className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
        <Link href={back} className="btn" aria-label="Zurück">←</Link>
        <h1 className="min-w-0 flex-1 truncate font-medium max-sm:basis-2/3">{name}</h1>
        {sample && <span className="rounded-md bg-panel px-2 py-1 text-sm text-warn">Beispieldaten</span>}
        <button className="btn" disabled={!past.length} onClick={undo}>Rückgängig</button>
        <button className="btn" disabled={!future.length} onClick={redo}>Wiederholen</button>
        <button className="btn" aria-pressed={mode === "orbit"} onClick={() => setMode("orbit")}>Orbit</button>
        <button className="btn" aria-pressed={mode === "top"} onClick={() => setMode("top")}>Von oben</button>
        <button className="btn" aria-pressed={mode === "walk"} onClick={() => {
          setStart({ ...(scene.rooms.find((r) => r.id === target?.room) ?? start) });
          setMode("walk");
        }}>Begehen</button>
        <button className="btn" onClick={present}>Präsentieren</button>
      </header>}
      {failed && <p role="alert" className="bg-panel px-3 py-2 text-sm text-danger">Die letzte Änderung ist nicht gespeichert: {failed}</p>}

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <div className="relative min-h-0 min-w-0 flex-1">
          <Boundary>
            <Canvas shadows="percentage" dpr={[1, QUALITY[quality].dpr]} frameloop={mode === "walk" ? "always" : "demand"} camera={{ fov: 60, near: 0.05, far: 300 }} onPointerMissed={() => { if (!placing) select(null); }} aria-label="3D-Ansicht der Wohnung" role="img">
              <Flat scene={scene} design={design} light={light} quality={quality} here={here} target={target} mode={mode} start={start} eye={eye} extras={extras} pairRef={pairRef} stickRef={stickRef} markerRef={markerRef} placing={placing} onPlace={(o) => { setWindow(o); setPlacing(null); setTarget({ room: "", window: o.id }); }} onToggle={toggle} onSelect={(t) => { if (slide === null && !placing) select(t); }} onMove={setItem} onRoom={setHere} />
            </Canvas>
          </Boundary>
          {other && <p className="pointer-events-none absolute bottom-3 left-3 max-w-[50%] pointer-coarse:bottom-36 truncate rounded-md bg-panel/90 px-3 py-1.5 text-sm font-medium">{variant.name}</p>}
          {sample && !other && <p className="pointer-events-none absolute top-3 left-3 rounded-md bg-panel/90 px-3 py-1.5 text-sm max-sm:hidden">Erfundene Beispielwohnung, kein echter Grundriss</p>}
          {mode === "walk"
            ? <>
              <p role="status" className="pointer-events-none absolute top-3 right-3 rounded-md bg-panel/90 px-3 py-1.5 text-sm">{label(here)}</p>
              {!other && slide === null && <p className="pointer-events-none absolute right-3 bottom-3 rounded-md bg-panel/90 px-3 py-1.5 text-sm pointer-coarse:hidden">Gehen: W A S D. Umsehen: Maus ziehen oder Pfeiltasten.{scene.sloped && " Ducken: C."}</p>}
              <Minimap scene={scene} here={here} markerRef={markerRef} />
              <Joystick stickRef={stickRef} />
            </>
            : !other && slide === null && <p className="pointer-events-none absolute right-3 bottom-3 rounded-md bg-panel/90 px-3 py-1.5 text-sm pointer-coarse:hidden">{mode === "top" ? "Verschieben: ziehen. Zoomen: Mausrad." : "Drehen: ziehen. Zoomen: Mausrad. Verschieben: rechte Maustaste."}</p>}
        </div>
        {other && <div className="relative min-h-0 min-w-0 flex-1 border-line max-md:border-t md:border-l">
          <Boundary>
            <Canvas shadows="percentage" dpr={[1, QUALITY[quality].dpr]} frameloop="demand" camera={{ fov: 60, near: 0.05, far: 300 }} aria-label={`Vergleich: ${other.name}`} role="img">
              <Flat scene={otherScene} design={other.design} light={light} quality={quality} here={here} target={null} mode={mode} start={start} eye={eye} extras={extras} pairRef={pairRef} follow stickRef={stickRef} markerRef={markerRef} onSelect={() => {}} onMove={() => {}} onRoom={() => {}} />
            </Canvas>
          </Boundary>
          <p className="pointer-events-none absolute bottom-3 left-3 max-w-[90%] truncate rounded-md bg-panel/90 px-3 py-1.5 text-sm font-medium">{other.name}</p>
          {slide === null && <div className="absolute top-3 right-3 flex gap-1 rounded-md bg-panel/90">
            <button className="btn" onClick={() => { pushBook({ ...book, active: other.id }); setCompare(variant.id); }}>Seiten tauschen</button>
            <button className="btn" onClick={() => setCompare("")}>Vergleich beenden</button>
          </div>}
        </div>}

        {slide === null && <aside className="max-h-[45dvh] w-full space-y-6 overflow-y-auto border-line p-4 max-md:border-t md:max-h-none md:w-80 md:border-l">
          <section>
            <h2 className="mb-2 font-medium">Räume</h2>
            <ul>{scene.rooms.map((r) => <li key={r.id}>
              <button aria-pressed={target?.room === r.id} className="flex w-full cursor-pointer justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-panel aria-pressed:bg-panel aria-pressed:text-accent"
                onClick={() => { select({ room: r.id }); if (mode === "walk") setStart({ ...r }); }}>
                <span className="truncate">{r.name}</span><span className="text-muted tabular-nums">{m2(r.area)} m²</span>
              </button>
              {scene.zones.filter((z) => z.part === r.id).map((z) => <button key={z.id} aria-pressed={target?.zone === z.id} aria-label={`Zone ${z.name}`} className="flex w-full cursor-pointer justify-between gap-2 rounded-md py-1 pr-2 pl-5 text-left text-sm text-muted hover:bg-panel aria-pressed:bg-panel aria-pressed:text-accent"
                onClick={() => select({ room: r.id, zone: z.id })}><span className="truncate">{z.name}</span><span className="tabular-nums">{m2(z.area)} m²</span></button>)}
            </li>)}</ul>
          </section>

          {!target && <p className="text-sm text-muted">Klicke eine Wand oder einen Boden an, oder wähle einen Raum, um ihn zu gestalten.</p>}
          {note && <p role="alert" className="text-sm text-warn">{note}</p>}
          {!target && <section>
            <h2 className="mb-2 font-medium">Varianten</h2>
            <ul>{book.variants.map((v) => <li key={v.id}>
              <button aria-pressed={v === variant} className="w-full cursor-pointer truncate rounded-md px-2 py-1.5 text-left text-sm hover:bg-panel focus-visible:outline-2 focus-visible:outline-accent aria-pressed:bg-panel aria-pressed:text-accent"
                onClick={() => { if (v !== variant) pushBook({ ...book, active: v.id }); }}>{v.name}</button></li>)}</ul>
            <input key={variant.id + variant.name} className="field mt-2" aria-label="Name der Variante" defaultValue={variant.name} maxLength={80}
              onBlur={(e) => rename(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
            <div className="mt-1 flex flex-wrap">
              <button className="btn" disabled={full} onClick={() => addVariant(copyOf(variant, `${variant.name.slice(0, 70)} (Kopie)`))}>Duplizieren</button>
              <button className="btn text-danger" disabled={book.variants.length < 2} onClick={() => { const variants = book.variants.filter((v) => v !== variant); pushBook({ ...book, variants, active: variants[0].id }); }}>Löschen</button>
            </div>
            {book.variants.length > 1 && <select className="field mt-1" aria-label="Vergleichen mit" value={other?.id ?? ""} onChange={(e) => setCompare(e.target.value)}>
              <option value="">Nicht vergleichen</option>
              {book.variants.filter((v) => v !== variant).map((v) => <option key={v.id} value={v.id}>Vergleichen mit: {v.name}</option>)}
            </select>}
            {full && <p className="mt-1 text-sm text-muted">Mehr als {MAX_VARIANTS} Varianten sind nicht möglich.</p>}
          </section>}
          {!target && scene.sloped && <section>
            <h2 className="mb-2 font-medium">Dachgeschoss</h2>
            <label className="flex min-h-9 items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-accent" checked={extras.roof} onChange={(e) => setExtras({ ...extras, roof: e.target.checked })} />Decken und Dach zeigen</label>
            <label className="flex min-h-9 items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-accent" checked={extras.bands} onChange={(e) => setExtras({ ...extras, bands: e.target.checked })} />Raumhöhen zeigen</label>
            <table className="mt-1 w-full text-sm tabular-nums"><tbody>
              {BANDS.map(([name, low, high, color]) => <tr key={name}><th scope="row" className="text-left font-normal"><span aria-hidden className="mr-2 inline-block size-3 rounded-sm" style={{ background: color }} />{name}</th><td className="text-right">{m2(scene.rooms.reduce((s, r) => s + (r.outdoor ? 0 : areaBetween(r.cells, low, high)), 0))} m²</td></tr>)}
              <tr className="border-t border-line"><th scope="row" className="text-left font-normal">Grundfläche</th><td className="text-right" data-testid="floor-area">{m2(scene.rooms.reduce((s, r) => s + r.area, 0))} m²</td></tr>
              <tr><th scope="row" className="text-left font-medium">Wohnfläche etwa</th><td className="text-right font-medium" data-testid="living-space">{m2(scene.rooms.reduce((s, r) => s + livingSpace(r), 0))} m²</td></tr>
            </tbody></table>
            <p className="mt-1 text-sm text-muted">Nach der Wohnflächenverordnung, nicht amtlich geprüft: ab 2 m ganz, ab 1 m halb, Balkone zu einem Viertel.</p>
            {scene.cramped > 0 && <p className="mt-1 text-sm text-warn">Für {scene.cramped === 1 ? "eine Tür oder ein Fenster" : `${scene.cramped} Türen oder Fenster`} ist das Dach zu niedrig. Prüfe Neigung, Kniestock und Gauben im Grundriss.</p>}
            <Section scene={scene} />
          </section>}
          {!target && <RoofPanel scene={scene} plan={plan} design={design} light={light} extras={extras} placing={placing} note={setNote} onExtras={setExtras} onPlacing={startPlacing} onDesign={push} onSelect={(k) => { if (mode !== "walk") setExtras({ ...extras, roof: true }); select({ room: "", window: k }); }} onConfirm={onPlan && confirmWindows} />}
          {target?.window && <WindowPanel key={target.window} scene={scene} plan={plan} design={design} id={target.window} placing={placing} onPlacing={startPlacing} onWindow={setWindow} onLook={(c) => setLooks([target.window!], c)} onDesign={push} onClose={() => select(null)} />}
          {!target && <section>
            <h2 className="mb-2 font-medium">KI-Assistent</h2>
            <textarea className="field min-h-20 py-1.5" aria-label="Dein Wunsch" placeholder="Zum Beispiel: gemütlicher, mit warmen Farben und mehr Pflanzen" maxLength={1000} value={wish} onChange={(e) => setWish(e.target.value)} />
            <button className="btn btn-primary mt-1" disabled={asking || full || !wish.trim()} onClick={ask}>{asking ? "Die KI denkt nach…" : "Vorschlag holen"}</button>
            {answer?.variant === variant.id && <p role="status" className="mt-2 text-sm">{answer.text}</p>}
            <p className="mt-1 text-sm text-muted">Der Vorschlag wird eine neue Variante. Jede Anfrage kostet Geld. Dein Wunsch und die Raumliste (Namen, Flächen, Farben, Möbel, Zahl der Dachfenster) gehen an Anthropic.</p>
          </section>}
          {!target && <section>
            <h2 className="mb-2 font-medium">Stil</h2>
            <div className="flex flex-wrap gap-1">
              {Object.entries(STYLES).map(([k, s]) => <button key={k} className="btn gap-2" aria-pressed={design.style === k} onClick={() => push({ ...design, ...styled(scene, k) })}>
                <span className="flex" aria-hidden>{[s.wall, s.colors.wood, s.colors.fabric, s.colors.accent].map((c) => <span key={c} className="size-3 border border-line" style={{ background: c }} />)}</span>{s.label}</button>)}
            </div>
            <p className="mt-1 text-sm text-muted">Ein Stil ersetzt alle Wandfarben und Böden der Innenräume.</p>
          </section>}
          {!target && <section>
            <h2 className="mb-2 font-medium">Möbel</h2>
            <button className="btn btn-primary" onClick={() => furnishRooms(scene.rooms)}>Wohnung automatisch möblieren</button>
            {design.items.length > 0 && <button className="btn" onClick={() => push({ ...design, items: [] })}>Alle Möbel entfernen</button>}
            <p className="mt-1 text-sm text-muted">Ersetzt die vorhandenen Möbel. Rückgängig ist möglich.</p>
          </section>}
          {!target && <section>
            <h2 className="mb-2 font-medium">Kosten und Export</h2>
            <button className="btn btn-primary" onClick={() => setReport(snap("image/jpeg"))}>Mengen und Kosten</button>
            <div className="mt-1 flex flex-wrap">
              <button className="btn" onClick={async () => { const url = snap("image/png"); if (url) download(await (await fetch(url)).blob(), fileName, "png"); }}>Bild (PNG)</button>
              <button className="btn" onClick={exportModel}>3D-Modell (GLB)</button>
            </div>
          </section>}
          {!target && <section>
            <h2 className="mb-2 font-medium">Licht und Darstellung</h2>
            <label className="block text-sm">Uhrzeit: {clock(light.hour)}{sunAt(light)[1] < 0 && " (Sonne unter dem Horizont)"}
              <input type="range" min={0} max={23.75} step={0.25} value={light.hour} aria-valuetext={clock(light.hour)} className="mt-1 w-full accent-accent" onChange={(e) => shine({ hour: e.target.valueAsNumber })} /></label>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <label className="block text-sm">Monat
                <select className="field mt-1" value={light.month} onChange={(e) => shine({ month: +e.target.value })}>
                  {MONTHS.map((name, i) => <option key={name} value={i + 1}>{name}</option>)}
                </select></label>
              <Num label="Norden in Grad" value={light.north} min={0} max={359} step={5} onChange={(north) => shine({ north })} />
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <Num label="Breitengrad" value={light.lat} min={35} max={70} step={0.1} onChange={(lat) => shine({ lat })} />
              <Num label="Längengrad" value={light.lon} min={-10} max={30} step={0.1} onChange={(lon) => shine({ lon })} />
              <label className="block text-sm">Himmel<select className="field mt-1" value={light.cloudy ? "1" : ""} onChange={(e) => shine({ cloudy: !!e.target.value })}><option value="">Klar</option><option value="1">Bedeckt</option></select></label>
              <label className="block text-sm">Umgebung (erfunden)<select className="field mt-1" value={light.around} onChange={(e) => shine({ around: e.target.value as Light["around"] })}>{Object.entries(AROUND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            </div>
            <div className="mt-2 flex flex-wrap" role="group" aria-label="Tageszeit">
              {([["Morgen", 8], ["Mittag", 13], ["Abend", 19], ["Nacht", 23]] as const).map(([name, hour]) => <button key={name} className="btn" onClick={() => shine({ hour })}>{name}</button>)}
            </div>
            {mode === "walk" && <div className="mt-2"><Num label="Augenhöhe in m" value={eye} min={1} max={2} onChange={setEye} /></div>}
            <p className="mt-1 text-sm text-muted">Norden: 0 ist im Plan oben, 90 rechts. Der Ort bestimmt nur den Sonnenstand und bleibt in diesem Browser. Zeiten gelten für Mitteleuropa.</p>
            <label className="mt-3 flex min-h-9 items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-accent" checked={light.lamps} onChange={(e) => shine({ lamps: e.target.checked })} />Leuchten an</label>
            {light.lamps && !design.items.some((i) => KINDS[i.kind].lamp !== undefined) && <p className="text-sm text-warn">Noch keine Leuchten vorhanden. Möbliere die Wohnung oder füge in einem Raum eine hinzu.</p>}
            <label className="mt-2 block text-sm">Qualität
              <select className="field mt-1" value={quality} onChange={(e) => { const q = e.target.value as Quality; setQuality(q); remember("quality", q); }}>
                {Object.entries(QUALITY).map(([k, q]) => <option key={k} value={k}>{q.label}</option>)}
              </select></label>
          </section>}
          {item && <section>
            <h2 className="mb-2 font-medium">{KINDS[item.kind].label}, {label(target!.room)}</h2>
            <div className="grid w-fit grid-cols-3">
              {([["↖", -1, -1], ["↑", 0, -1], ["↗", 1, -1], ["←", -1, 0], null, ["→", 1, 0], ["↙", -1, 1], ["↓", 0, 1], ["↘", 1, 1]] as ([string, number, number] | null)[]).map((b, i) => b
                ? <button key={i} className="btn" aria-label={`Verschieben ${b[0]}`} onClick={() => { const w = toWorld(scene, item); shift({ x: w.x + b[1] * 0.1, z: w.z + b[2] * 0.1 }); }}>{b[0]}</button>
                : <span key={i} />)}
            </div>
            <div className="mt-2 flex flex-wrap">
              <button className="btn" onClick={() => shift({ angle: item.angle + Math.PI / 4 })}>Um 45° drehen</button>
              <button className="btn text-danger" onClick={() => { push({ ...design, items: design.items.filter((i) => i.id !== item.id) }); select({ room: target!.room }); }}>Entfernen</button>
            </div>
            <p className="mt-1 text-sm text-muted">Ein Pfeil verschiebt um 10 cm, bezogen auf die Ansicht von oben.{mode !== "walk" && " Du kannst das Möbel auch ziehen."}</p>
          </section>}
          {target && !target.item && !target.window && !zone && !ceilingId && <section>
            <h2 className="mb-2 font-medium">{target.wall ? "Wandfarbe" : "Alle Wände"}, {label(target.room)}</h2>
            <div className="grid grid-cols-7 gap-1.5">
              {WALL_COLORS.map(([hex, title]) => <button key={hex} title={title} aria-label={title} aria-pressed={color === hex} style={{ background: hex }}
                className="aspect-square cursor-pointer rounded-md border border-line outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent aria-pressed:outline-2 aria-pressed:outline-accent"
                onClick={() => paint(walls, target.room, hex)} />)}
            </div>
            <div className="mt-2"><ColorInput value={color ?? DEFAULT_WALL} onPick={(v) => paint(walls, target.room, v)} /></div>
            {target.wall && <button className="btn mt-1" onClick={() => setTarget({ room: target.room })}>Alle Wände hier auswählen</button>}
          </section>}
          {target?.wall && target.room !== OUTSIDE && <section>
            <h2 className="mb-2 font-medium">Wandflächen</h2>
            {areas.map((a, n) => <fieldset key={n} className="mb-3 grid grid-cols-2 gap-2 border-b border-line pb-3">
              <legend className="text-sm text-muted">Fläche {n + 1}</legend>
              <Num label="Von links in m" value={a.left} min={0} max={width} onChange={(left) => setArea(n, { left })} />
              <Num label="Breite in m" value={a.width} min={0.05} max={50} onChange={(v) => setArea(n, { width: v })} />
              <Num label="Unterkante in m" value={a.bottom} min={0} max={scene.height} onChange={(bottom) => setArea(n, { bottom })} />
              <Num label="Höhe in m" value={a.height} min={0.05} max={10} onChange={(height) => setArea(n, { height })} />
              <ColorInput label={`Farbe der Fläche ${n + 1}`} value={a.color} onPick={(v) => setArea(n, { color: v })} />
              <button className="btn" onClick={() => setAreas(areas.filter((_, i) => i !== n))}>Fläche entfernen</button>
            </fieldset>)}
            <button className="btn" onClick={() => setAreas([...areas, { left: 0, width: Math.round(width * 100) / 100, bottom: 0, height: 1.2, color: WALL_COLORS[3][0] }])}>Fläche hinzufügen</button>
            <p className="mt-1 text-sm text-muted">Zum Beispiel ein farbiger Sockel oder ein Streifen. Fenster und Türen bleiben frei.</p>
          </section>}
          {ceilingId && <section>
            <h2 className="mb-2 font-medium">{target!.ceiling ? "Dachschräge" : "Decke"}, {label(target!.room)}</h2>
            <div className="flex flex-wrap gap-1">
              {PANELS.map((k) => <button key={k} className="btn gap-2" aria-pressed={design.ceilings?.[ceilingId] === k} onClick={() => push({ ...design, ceilings: { ...design.ceilings, [ceilingId]: k } })}>
                <span className="size-4 rounded-sm border border-line" style={{ background: FLOORS[k].swatch }} />{FLOORS[k].label}</button>)}
              <button className="btn" onClick={() => push({ ...design, ceilings: Object.fromEntries(Object.entries(design.ceilings ?? {}).filter(([k]) => k !== ceilingId)) })}>Weiß</button>
            </div>
            <div className="mt-2"><ColorInput value={HEX.test(design.ceilings?.[ceilingId] ?? "") ? design.ceilings![ceilingId] : "#f7f6f2"} onPick={(v) => push({ ...design, ceilings: { ...design.ceilings, [ceilingId]: v } })} /></div>
          </section>}
          {target && !target.item && !target.window && !ceilingId && target.room !== OUTSIDE && <section>
            <h2 className="mb-2 font-medium">Boden, {place}</h2>
            <div className="grid grid-cols-2 gap-1">
              {Object.entries(FLOORS).map(([k, f]) => <button key={k} className="btn justify-start! gap-2" aria-pressed={(design.floors[floorId] ?? design.floors[target.room] ?? defaultFloor(scene.rooms.find((r) => r.id === target.room)!)) === k}
                onClick={() => push({ ...design, floors: { ...design.floors, [floorId]: k } })}>
                <span className="size-4 rounded-sm border border-line" style={{ background: f.swatch }} />{f.label}</button>)}
            </div>
            {zone && design.floors[zone.id] && <button className="btn mt-1" onClick={() => push({ ...design, floors: Object.fromEntries(Object.entries(design.floors).filter(([k]) => k !== zone.id)) })}>Wie im übrigen Raum</button>}
            {!zone && zoneFloors.length > 0 && <button className="btn mt-1" onClick={() => push({ ...design, floors: Object.fromEntries(Object.entries(design.floors).filter(([k]) => !zoneFloors.some((z) => z.id === k))) })}>Durchgehend in allen Zonen</button>}
          </section>}
          {room && <section>
            <h2 className="mb-2 font-medium">Möbel, {place}</h2>
            {zone ? <button className="btn btn-primary" onClick={() => furnishPart(zone)}>Zone automatisch möblieren</button> : <>
              <button className="btn btn-primary" onClick={() => furnishRooms([room])}>Raum automatisch möblieren</button>
              <button className="btn" onClick={() => rearrange(room)}>Andere Anordnung</button></>}
            {light.lamps && (zone || !scene.zones.some((z) => z.part === room.id)) && <label className="flex min-h-9 items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-accent" checked={!light.off.includes(floorId)} onChange={(e) => shine({ off: e.target.checked ? light.off.filter((x) => x !== floorId) : [...light.off, floorId] })} />Leuchten hier an</label>}
            <select className="field mt-2" aria-label="Möbel hinzufügen" value="" onChange={(e) => addItem(e.target.value)}>
              <option value="" disabled>Möbel hinzufügen…</option>
              {Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </section>}
          <p className="text-sm text-muted">Tür- und Fensterhöhen{plan.ceiling_assumed ? " sowie die Deckenhöhe" : ""} sind angenommen. Die Gestaltung wird {sample ? "in diesem Browser" : "im Projekt"} gespeichert.</p>
        </aside>}
      </div>
      {slide !== null && <footer className="flex flex-wrap items-center gap-2 border-t border-line px-3 py-2">
        <button className="btn" disabled={slide === 0} aria-label="Vorheriger Raum" onClick={() => show(slide - 1)}>←</button>
        <button className="btn" disabled={slide === scene.rooms.length} aria-label="Nächster Raum" onClick={() => show(slide + 1)}>→</button>
        <p aria-live="polite" className="min-w-0 flex-1 truncate font-medium">{slide ? `${scene.rooms[slide - 1].name}, ${scene.rooms[slide - 1].area.toLocaleString("de-DE", { maximumFractionDigits: 1 })} m²` : name}</p>
        {book.variants.length > 1 && <select className="field w-auto!" aria-label="Gezeigte Variante" value={variant.id} onChange={(e) => pushBook({ ...book, active: e.target.value })}>
          {book.variants.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
        </select>}
        <button className="btn" onClick={endShow}>Präsentation beenden</button>
      </footer>}
    </div>
  );
}
