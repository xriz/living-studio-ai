"use client";
import { Canvas } from "@react-three/fiber";
import Link from "next/link";
import { Component, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import Flat, { type Mode, type Stick, type Target } from "@/components/Flat";
import { DEFAULT_WALL, defaultFloor, FLOORS, loadDesign, saveDesign, WALL_COLORS, type Design } from "@/lib/design";
import Num from "@/components/Num";
import { faceWidth, furnish, KINDS, roomOf, spotFor, STYLES, styled, toItem, toWorld, type Area, type Item, type Spot } from "@/lib/furniture";
import { loadLight, loadQuality, QUALITY, remember, sunAt, type Light, type Quality } from "@/lib/light";
import { useHistory } from "@/lib/history";
import type { Plan } from "@/lib/plan";
import { buildScene, faceKey, OUTSIDE, roomAt, type Scene } from "@/lib/scene";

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
    <g ref={markerRef}><path d="M0 -0.7 L0.45 0.5 L0 0.25 L-0.45 0.5 Z" className="fill-accent" /></g>
  </svg>;
}

export default function Studio({ id, name, plan, back, sample = false }: { id: string; name: string; plan: Plan; back: string; sample?: boolean }) {
  const scene = useMemo(() => buildScene(plan), [plan]);
  const history = useHistory(() => loadDesign(id));
  const [picked, setTarget] = useState<Target | null>(null);
  const [mode, setMode] = useState<Mode>("orbit");
  const [start, setStart] = useState(scene.rooms[0]);
  const [here, setHere] = useState("");
  const [stored, setStored] = useState(true);
  const [note, setNote] = useState("");
  const [light, setLight] = useState(() => loadLight(id));
  const [quality, setQuality] = useState(loadQuality);
  const stickRef = useRef<Stick>({ x: 0, y: 0 });
  const markerRef = useRef<SVGGElement>(null);

  const { now: design, past, future } = history;
  // Undo may have removed the selected piece.
  const target = picked?.item && !design.items.some((i) => i.id === picked.item) ? { room: picked.room } : picked;
  const push = (next: Design) => { history.push(next); setStored(saveDesign(id, next)); };
  const undo = () => { if (past.length) { history.undo(); setStored(saveDesign(id, past[past.length - 1])); } };
  const redo = () => { if (future.length) { history.redo(); setStored(saveDesign(id, future[0])); } };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).matches("input, select") || !(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z") return;
      e.preventDefault();
      if (e.shiftKey) redo(); else undo();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  const label = (room: string) => room === OUTSIDE ? "Außen" : scene.rooms.find((r) => r.id === room)?.name ?? "";
  const roomWalls = (room: string) => [...new Set(scene.pieces.filter((p) => p.rooms.includes(room)).map((p) => p.wall))];
  const paint = (walls: string[], room: string, color: string) =>
    push({ ...design, walls: { ...design.walls, ...Object.fromEntries(walls.map((w) => [faceKey(w, room), color])) } });

  const walls = target && !target.item ? (target.wall ? [target.wall] : roomWalls(target.room)) : [];
  const colors = new Set(walls.map((w) => design.walls[faceKey(w, target!.room)] ?? DEFAULT_WALL));
  const color = colors.size === 1 ? [...colors][0] : null;
  const item = target?.item ? design.items.find((i) => i.id === target.item) : undefined;
  const room = target && !target.item ? scene.rooms.find((r) => r.id === target.room) : undefined;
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
  const select = (t: Target | null) => { setNote(""); setTarget(t); };
  const addItem = (kind: string) => {
    if (!room) return;
    const spot = spotFor(scene, room, kind, design.items), next = toItem(scene, kind, spot);
    push({ ...design, items: [...design.items, next] });
    select({ room: room.id, item: next.id });
    if (!roomOf(scene, kind, spot)) setNote("Für dieses Möbel ist der Raum zu klein.");
  };
  const furnishRooms = (list: typeof scene.rooms) => {
    const kept = design.items.filter((i) => { const { x, z } = toWorld(scene, i); return !list.includes(roomAt(scene.rooms, x, z)!); });
    const added = list.flatMap((r) => furnish(scene, r));
    push({ ...design, items: [...kept, ...added] });
    select(target && { room: target.room });
    if (added.every((i) => KINDS[i.kind].hangs)) setNote("Keine Möbel platziert. Lege im Grundriss die Funktion der Räume fest, oder der Platz reicht nicht.");
  };

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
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
      </header>
      {!stored && <p role="alert" className="bg-panel px-3 py-2 text-sm text-danger">Dein Browser lässt kein Speichern zu. Die Gestaltung geht beim Schließen verloren.</p>}

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <div className="relative min-h-0 flex-1">
          <Boundary>
            <Canvas shadows="percentage" dpr={[1, QUALITY[quality].dpr]} frameloop={mode === "walk" ? "always" : "demand"} camera={{ fov: 60, near: 0.05, far: 300 }} onPointerMissed={() => select(null)} aria-label="3D-Ansicht der Wohnung" role="img">
              <Flat scene={scene} design={design} light={light} quality={quality} here={here} target={target} mode={mode} start={start} stickRef={stickRef} markerRef={markerRef} onSelect={select} onMove={setItem} onRoom={setHere} />
            </Canvas>
          </Boundary>
          {sample && <p className="pointer-events-none absolute top-3 left-3 rounded-md bg-panel/90 px-3 py-1.5 text-sm max-sm:hidden">Erfundene Beispielwohnung, kein echter Grundriss</p>}
          {mode === "walk"
            ? <>
              <p role="status" className="pointer-events-none absolute top-3 right-3 rounded-md bg-panel/90 px-3 py-1.5 text-sm">{label(here)}</p>
              <p className="pointer-events-none absolute right-3 bottom-3 rounded-md bg-panel/90 px-3 py-1.5 text-sm pointer-coarse:hidden">Gehen: W A S D. Umsehen: Maus ziehen oder Pfeiltasten.</p>
              <Minimap scene={scene} here={here} markerRef={markerRef} />
              <Joystick stickRef={stickRef} />
            </>
            : <p className="pointer-events-none absolute right-3 bottom-3 rounded-md bg-panel/90 px-3 py-1.5 text-sm pointer-coarse:hidden">{mode === "top" ? "Verschieben: ziehen. Zoomen: Mausrad." : "Drehen: ziehen. Zoomen: Mausrad. Verschieben: rechte Maustaste."}</p>}
        </div>

        <aside className="max-h-[45dvh] w-full space-y-6 overflow-y-auto border-line p-4 max-md:border-t md:max-h-none md:w-80 md:border-l">
          <section>
            <h2 className="mb-2 font-medium">Räume</h2>
            <ul>{scene.rooms.map((r) => <li key={r.id}>
              <button aria-pressed={target?.room === r.id} className="flex w-full cursor-pointer justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-panel aria-pressed:bg-panel aria-pressed:text-accent"
                onClick={() => { select({ room: r.id }); if (mode === "walk") setStart({ ...r }); }}>
                <span className="truncate">{r.name}</span><span className="text-muted tabular-nums">{r.area.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m²</span>
              </button></li>)}</ul>
          </section>

          {!target && <p className="text-sm text-muted">Klicke eine Wand oder einen Boden an, oder wähle einen Raum, um ihn zu gestalten.</p>}
          {note && <p role="alert" className="text-sm text-warn">{note}</p>}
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
            <p className="mt-1 text-sm text-muted">Norden: 0 ist im Plan oben, 90 rechts. Der Sonnenstand gilt für die Mitte Deutschlands.</p>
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
          {target && !target.item && <section>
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
          {target && !target.item && target.room !== OUTSIDE && <section>
            <h2 className="mb-2 font-medium">Boden, {label(target.room)}</h2>
            <div className="grid grid-cols-2 gap-1">
              {Object.entries(FLOORS).map(([k, f]) => <button key={k} className="btn justify-start! gap-2" aria-pressed={(design.floors[target.room] ?? defaultFloor(scene.rooms.find((r) => r.id === target.room)!)) === k}
                onClick={() => push({ ...design, floors: { ...design.floors, [target.room]: k } })}>
                <span className="size-4 rounded-sm border border-line" style={{ background: f.swatch }} />{f.label}</button>)}
            </div>
          </section>}
          {room && <section>
            <h2 className="mb-2 font-medium">Möbel, {room.name}</h2>
            <button className="btn btn-primary" onClick={() => furnishRooms([room])}>Raum automatisch möblieren</button>
            <select className="field mt-2" aria-label="Möbel hinzufügen" value="" onChange={(e) => addItem(e.target.value)}>
              <option value="" disabled>Möbel hinzufügen…</option>
              {Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </section>}
          <p className="text-sm text-muted">Tür- und Fensterhöhen{plan.ceiling_assumed ? " sowie die Deckenhöhe" : ""} sind angenommen. Die Gestaltung wird in diesem Browser gespeichert.</p>
        </aside>
      </div>
    </div>
  );
}
