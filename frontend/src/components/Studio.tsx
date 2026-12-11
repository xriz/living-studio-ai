"use client";
import { Canvas } from "@react-three/fiber";
import Link from "next/link";
import { Component, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import Flat, { type Mode, type Stick, type Target } from "@/components/Flat";
import { DEFAULT_WALL, defaultFloor, FLOORS, loadDesign, saveDesign, WALL_COLORS, type Design } from "@/lib/design";
import { useHistory } from "@/lib/history";
import type { Plan } from "@/lib/plan";
import { buildScene, faceKey, OUTSIDE, type Scene } from "@/lib/scene";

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
function ColorInput({ value, onPick }: { value: string; onPick: (v: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const el = ref.current!, change = () => onPick(el.value);
    el.addEventListener("change", change);
    return () => el.removeEventListener("change", change);
  });
  return <input ref={ref} key={value} type="color" defaultValue={value} aria-label="Eigene Farbe" className="h-9 w-full cursor-pointer rounded-md border border-line bg-transparent p-1" />;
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
  const [target, setTarget] = useState<Target | null>(null);
  const [mode, setMode] = useState<Mode>("orbit");
  const [start, setStart] = useState(scene.rooms[0]);
  const [here, setHere] = useState("");
  const [stored, setStored] = useState(true);
  const stickRef = useRef<Stick>({ x: 0, y: 0 });
  const markerRef = useRef<SVGGElement>(null);

  const { now: design, past, future } = history;
  const push = (next: Design) => { history.push(next); setStored(saveDesign(id, next)); };
  const undo = () => { if (past.length) { history.undo(); setStored(saveDesign(id, past[past.length - 1])); } };
  const redo = () => { if (future.length) { history.redo(); setStored(saveDesign(id, future[0])); } };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).matches("input") || !(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z") return;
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

  const walls = target ? (target.wall ? [target.wall] : roomWalls(target.room)) : [];
  const colors = new Set(walls.map((w) => design.walls[faceKey(w, target!.room)] ?? DEFAULT_WALL));
  const color = colors.size === 1 ? [...colors][0] : null;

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
            <Canvas shadows="percentage" dpr={[1, 2]} frameloop={mode === "walk" ? "always" : "demand"} camera={{ fov: 60, near: 0.05, far: 300 }} onPointerMissed={() => setTarget(null)} aria-label="3D-Ansicht der Wohnung" role="img">
              <Flat scene={scene} design={design} target={target} mode={mode} start={start} stickRef={stickRef} markerRef={markerRef} onSelect={setTarget} onRoom={setHere} />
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
                onClick={() => { setTarget({ room: r.id }); if (mode === "walk") setStart({ ...r }); }}>
                <span className="truncate">{r.name}</span><span className="text-muted tabular-nums">{r.area.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m²</span>
              </button></li>)}</ul>
          </section>

          {!target && <p className="text-sm text-muted">Klicke eine Wand oder einen Boden an, oder wähle einen Raum, um ihn zu gestalten.</p>}
          {target && <section>
            <h2 className="mb-2 font-medium">{target.wall ? "Wandfarbe" : "Alle Wände"}, {label(target.room)}</h2>
            <div className="grid grid-cols-7 gap-1.5">
              {WALL_COLORS.map(([hex, title]) => <button key={hex} title={title} aria-label={title} aria-pressed={color === hex} style={{ background: hex }}
                className="aspect-square cursor-pointer rounded-md border border-line outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent aria-pressed:outline-2 aria-pressed:outline-accent"
                onClick={() => paint(walls, target.room, hex)} />)}
            </div>
            <div className="mt-2"><ColorInput value={color ?? DEFAULT_WALL} onPick={(v) => paint(walls, target.room, v)} /></div>
            {target.wall && <button className="btn mt-1" onClick={() => setTarget({ room: target.room })}>Alle Wände hier auswählen</button>}
          </section>}
          {target && target.room !== OUTSIDE && <section>
            <h2 className="mb-2 font-medium">Boden, {label(target.room)}</h2>
            <div className="grid grid-cols-2 gap-1">
              {Object.entries(FLOORS).map(([k, f]) => <button key={k} className="btn justify-start! gap-2" aria-pressed={(design.floors[target.room] ?? defaultFloor(scene.rooms.find((r) => r.id === target.room)!)) === k}
                onClick={() => push({ ...design, floors: { ...design.floors, [target.room]: k } })}>
                <span className="size-4 rounded-sm border border-line" style={{ background: f.swatch }} />{f.label}</button>)}
            </div>
          </section>}
          <p className="text-sm text-muted">Tür- und Fensterhöhen{plan.ceiling_assumed ? " sowie die Deckenhöhe" : ""} sind angenommen. Die Gestaltung wird in diesem Browser gespeichert.</p>
        </aside>
      </div>
    </div>
  );
}
