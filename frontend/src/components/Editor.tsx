"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useHistory } from "@/lib/history";
import { area, centre, contains, FIXTURES, FUNCTIONS, newId, OPENINGS, send, type Fixture, type Opening, type Plan, type Project, type Room, type Wall } from "@/lib/plan";

type Pt = [number, number];
type Kind = "walls" | "openings" | "rooms" | "fixtures";
type Sel = { kind: Kind; id: string };
type Drag =
  | { type: "pan"; from: Pt; view: View }
  | { type: "end"; id: string; end: 1 | 2 }
  | { type: "opening"; id: string }
  | { type: "vertex"; id: string; index: number }
  | { type: "fixture"; id: string; from: Pt; x: number; y: number };
type View = { x: number; y: number; w: number; h: number };
type Tool = "select" | "wall" | "calibrate" | "door" | "window" | "opening" | keyof typeof FIXTURES;

const TOOLS: [Tool, string][] = [["select", "Auswählen"], ["calibrate", "Maßstab"], ["wall", "Wand"], ["door", "Tür"], ["window", "Fenster"], ["opening", "Öffnung"]];
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const length = (w: Wall) => dist([w.x1, w.y1], [w.x2, w.y2]);
const m = (v: number) => v.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Distance along the wall of the point closest to p. */
function along(w: Wall, p: Pt) {
  const l = length(w) || 1;
  return Math.min(l, Math.max(0, ((p[0] - w.x1) * (w.x2 - w.x1) + (p[1] - w.y1) * (w.y2 - w.y1)) / l));
}

function Num({ label, value, min, max, step = 0.01, onChange }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void }) {
  const shown = String(+value.toFixed(2));
  return <label className="block text-sm">{label}
    <input key={shown} className="field mt-1" type="number" defaultValue={shown} min={min} max={max} step={step}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      onBlur={(e) => {
        const v = e.target.valueAsNumber;
        if (v >= min && v <= max) { if (e.target.value !== shown) onChange(v); } else e.target.value = shown;
      }} /></label>;
}

export default function Editor({ project, initial, onReanalyze }: { project: Project; initial: Plan; onReanalyze: () => void }) {
  const router = useRouter();
  const hist = useHistory(initial);
  const [draft, setDraft] = useState<Plan | null>(null);
  const [sel, setSel] = useState<Sel | null>(null);
  const [tool, setTool] = useState<Tool>("select");
  const [points, setPoints] = useState<Pt[]>([]);
  const [cursor, setCursor] = useState<Pt | null>(null);
  const [reference, setReference] = useState("");
  const [opacity, setOpacity] = useState(0.5);
  const [view, setView] = useState<View>({ x: 0, y: 0, w: initial.width, h: initial.height });
  const [error, setError] = useState("");
  const [status, setStatus] = useState<"saved" | "dirty" | "saving">("saved");
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  const revision = useRef(project.revision);
  const saved = useRef<Plan>(initial);
  const queue = useRef(Promise.resolve());

  const plan = draft ?? hist.now;
  const locked = plan.confirmed;
  const scale = plan.m_per_pt;
  const u = view.w / 900; // about one screen pixel
  const wallOf = (o: Opening) => plan.walls.find((w) => w.id === o.wall_id)!;

  function commit(next: Plan) {
    setDraft(null);
    hist.push(next);
  }
  function undo() { setSel(null); hist.undo(); }
  function redo() { setSel(null); hist.redo(); }

  function patch<T extends Wall | Opening | Room | Fixture>(p: Plan, kind: Kind, id: string, change: Partial<T>): Plan {
    return { ...p, [kind]: (p[kind] as { id: string }[]).map((o) => o.id === id ? { ...o, ...change, ...(kind === "fixtures" ? {} : { confidence: 1 }) } : o) };
  }
  function remove() {
    if (!sel || locked) return;
    commit({
      ...plan, [sel.kind]: (plan[sel.kind] as { id: string }[]).filter((o) => o.id !== sel.id),
      ...(sel.kind === "walls" ? { openings: plan.openings.filter((o) => o.wall_id !== sel.id) } : {}),
    });
    setSel(null);
  }
  function pick(t: Tool) { setTool(t); setPoints([]); setReference(""); setSel(null); }

  // Saves run one after the other, so each uses the revision the previous one returned.
  function save(target: Plan) {
    return queue.current = queue.current.then(async () => {
      if (saved.current === target) return;
      setStatus("saving");
      try {
        revision.current = (await send<{ revision: number }>("PUT", `/projects/${project.id}/plan`, { revision: revision.current, plan: target })).revision;
        saved.current = target;
        setError("");
        setStatus("saved");
      } catch (e) {
        setError((e as Error).message);
        setStatus("dirty");
      }
    });
  }
  useEffect(() => {
    const t = setTimeout(() => save(hist.now), 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hist.now]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (saved.current !== hist.now) e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hist.now]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).matches("input, select, textarea")) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if (e.key === "Delete" || e.key === "Backspace") remove();
      else if (e.key === "Escape") pick("select");
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  function zoom(f: number, at?: Pt) {
    setView((v) => {
      const k = Math.min(initial.width * 1.5, Math.max(initial.width / 40, v.w * f)) / v.w;
      const [cx, cy] = at ?? [v.x + v.w / 2, v.y + v.h / 2];
      return { x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k, w: v.w * k, h: v.h * k };
    });
  }
  function toPlan(e: { clientX: number; clientY: number }): Pt {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse());
    return [p.x, p.y];
  }
  // React attaches wheel listeners passively, so preventDefault needs a native one.
  useEffect(() => {
    const el = svg.current!;
    const wheel = (e: WheelEvent) => { e.preventDefault(); zoom(Math.exp(e.deltaY * 0.0015), toPlan(e)); };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Snap to wall ends, then to a straight line from the anchor. */
  function snap(p: Pt, anchor?: Pt, skip?: string): Pt {
    for (const w of plan.walls) if (w.id !== skip)
      for (const q of [[w.x1, w.y1], [w.x2, w.y2]] as Pt[]) if (dist(p, q) < 9 * u) return q;
    if (anchor) {
      if (Math.abs(p[0] - anchor[0]) < 9 * u) return [anchor[0], p[1]];
      if (Math.abs(p[1] - anchor[1]) < 9 * u) return [p[0], anchor[1]];
    }
    return p;
  }

  function addOpening(w: Wall, p: Pt) {
    const l = length(w), width = Math.min(l, (tool === "window" ? 1.2 : 0.9) / (scale ?? 0.0353));
    const o: Opening = {
      id: newId(), wall_id: w.id, kind: tool as Opening["kind"], width, hinge: "start", swing: 1, confidence: 1,
      offset: Math.min(l - width / 2, Math.max(width / 2, along(w, p))),
    };
    commit({ ...plan, openings: [...plan.openings, o] });
    pick("select");
    setSel({ kind: "openings", id: o.id });
  }

  function down(e: React.PointerEvent) {
    if (e.button !== 0) return;
    const p = toPlan(e);
    if (tool === "wall") {
      const q = snap(p, points[0]);
      if (!points.length) { setPoints([q]); return; }
      if (dist(points[0], q) < 2 * u) return;
      const w: Wall = { id: newId(), x1: points[0][0], y1: points[0][1], x2: q[0], y2: q[1], thickness: 0.115 / (scale ?? 0.0353), confidence: 1 };
      commit({ ...plan, walls: [...plan.walls, w] });
      setPoints([]);
    } else if (tool === "calibrate") {
      if (points.length < 2) setPoints([...points, snap(p, points[0])]);
    } else if (tool in FIXTURES) {
      const size = 0.6 / (scale ?? 0.0353);
      const f: Fixture = { id: newId(), kind: tool, x: p[0] - size / 2, y: p[1] - size / 2, width: size, height: size };
      commit({ ...plan, fixtures: [...plan.fixtures, f] });
      pick("select");
      setSel({ kind: "fixtures", id: f.id });
    } else {
      if (tool === "select") setSel(null);
      begin(e, { type: "pan", from: [e.clientX, e.clientY], view });
    }
  }
  function begin(e: React.PointerEvent, d: Drag) {
    e.stopPropagation();
    if (locked && d.type !== "pan") return;
    drag.current = d;
    svg.current!.setPointerCapture(e.pointerId);
  }
  function move(e: React.PointerEvent) {
    const p = toPlan(e), d = drag.current, base = hist.now;
    if (points.length) setCursor(snap(p, points[0]));
    if (!d) return;
    if (d.type === "pan") {
      const k = 1 / svg.current!.getScreenCTM()!.a;
      setView({ ...d.view, x: d.view.x - (e.clientX - d.from[0]) * k, y: d.view.y - (e.clientY - d.from[1]) * k });
    } else if (d.type === "end") {
      const w = base.walls.find((x) => x.id === d.id)!;
      const q = snap(p, d.end === 1 ? [w.x2, w.y2] : [w.x1, w.y1], w.id);
      setDraft(patch<Wall>(base, "walls", w.id, d.end === 1 ? { x1: q[0], y1: q[1] } : { x2: q[0], y2: q[1] }));
    } else if (d.type === "opening") {
      const o = base.openings.find((x) => x.id === d.id)!, w = base.walls.find((x) => x.id === o.wall_id)!;
      const l = length(w);
      setDraft(patch<Opening>(base, "openings", o.id, { offset: Math.max(o.width / 2, Math.min(l - o.width / 2, along(w, p))) }));
    } else if (d.type === "vertex") {
      const r = base.rooms.find((x) => x.id === d.id)!;
      setDraft(patch<Room>(base, "rooms", r.id, { polygon: r.polygon.map((q, i) => i === d.index ? p : q) }));
    } else {
      setDraft(patch<Fixture>(base, "fixtures", d.id, { x: d.x + p[0] - d.from[0], y: d.y + p[1] - d.from[1] }));
    }
  }
  function up() {
    drag.current = null;
    if (draft) commit(draft);
  }

  async function recomputeRooms() {
    try {
      const polys = await send<Pt[][]>("POST", "/rooms", { walls: plan.walls });
      const left = [...plan.rooms];
      const rooms = polys.map((polygon, i): Room => {
        const k = left.findIndex((r) => contains(polygon, ...centre(r.polygon)));
        const old = k >= 0 ? left.splice(k, 1)[0] : null;
        return { id: old?.id ?? newId(), name: old?.name ?? `Raum ${i + 1}`, function: old?.function ?? "unknown", polygon, confidence: old?.confidence ?? 0.4 };
      });
      commit({ ...plan, rooms });
      setSel(null);
    } catch (e) { setError((e as Error).message); }
  }

  function calibrate() {
    const metres = parseFloat(reference.replace(",", "."));
    const d = points.length === 2 ? dist(points[0], points[1]) : 0;
    if (!(metres > 0) || !d) return;
    commit({ ...plan, m_per_pt: metres / d, scale_source: "reference", warnings: plan.warnings.filter((w) => !w.includes("Referenzstrecke")) });
    pick("select");
  }

  const problems = [
    ...(scale ? [] : ["Maßstab fehlt"]),
    ...(plan.rooms.length ? [] : ["Kein Raum vorhanden"]),
    ...plan.openings.filter((o) => o.offset - o.width / 2 < -0.01 || o.offset + o.width / 2 > length(wallOf(o)) + 0.01)
      .map((o) => `${OPENINGS[o.kind]} ragt über die Wand hinaus`),
  ];
  const unsure = ([["walls", plan.walls], ["openings", plan.openings], ["rooms", plan.rooms]] as [Kind, { id: string; confidence: number }[]][])
    .flatMap(([kind, list]) => list.filter((o) => o.confidence < 0.7).map((o) => ({ kind, id: o.id })));
  const is = (kind: Kind, id: string) => sel?.kind === kind && sel.id === id;
  const colour = (kind: Kind, o: { id: string; confidence: number }) => is(kind, o.id) ? "var(--accent)" : o.confidence < 0.7 ? "var(--warn)" : "var(--wall)";
  const select = (kind: Kind, id: string) => (e: React.PointerEvent) => {
    if (tool !== "select" || e.button !== 0) return;
    e.stopPropagation();
    setSel({ kind, id });
  };

  const wall = sel?.kind === "walls" ? plan.walls.find((x) => x.id === sel.id) : undefined;
  const opening = sel?.kind === "openings" ? plan.openings.find((x) => x.id === sel.id) : undefined;
  const room = sel?.kind === "rooms" ? plan.rooms.find((x) => x.id === sel.id) : undefined;
  const fixture = sel?.kind === "fixtures" ? plan.fixtures.find((x) => x.id === sel.id) : undefined;
  const s = scale ?? 0.0254 / 72 * 100;

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
        <Link href="/" onClick={() => save(hist.now)} className="btn" aria-label="Alle Projekte">←</Link>
        <h1 className="min-w-0 flex-1 truncate font-medium max-sm:basis-2/3">{project.name}</h1>
        <span className="text-sm text-muted" role="status">{{ saving: "Speichert…", dirty: "Nicht gespeichert", saved: "Gespeichert" }[status]}</span>
        <button className="btn" disabled={!hist.past.length} onClick={undo}>Rückgängig</button>
        <button className="btn" disabled={!hist.future.length} onClick={redo}>Wiederholen</button>
        <button className="btn" onClick={() => save(hist.now)}>Speichern</button>
        {locked
          ? <>
            <button className="btn" onClick={() => commit({ ...plan, confirmed: false })}>Architektur bearbeiten</button>
            <Link href={`/project/${project.id}/3d`} className="btn btn-primary" onClick={async (e) => {
              e.preventDefault();
              await save(hist.now);
              if (saved.current === hist.now) router.push(`/project/${project.id}/3d`);
            }}>In 3D öffnen</Link></>
          : <button className="btn btn-primary" disabled={problems.length > 0} onClick={() => { pick("select"); commit({ ...plan, confirmed: true }); }}>Grundriss bestätigen</button>}
      </header>
      {error && <p role="alert" className="bg-panel px-3 py-2 text-sm text-danger">{error}</p>}

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <div className="relative min-h-0 flex-1 bg-white">
          <svg ref={svg} viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} className={`size-full touch-none select-none ${tool === "select" ? "" : "cursor-crosshair"}`}
            onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; setDraft(null); }}>
            <image href={`/api/projects/${project.id}/pages/${plan.page}.png`} width={plan.width} height={plan.height} opacity={opacity} />
            {plan.rooms.map((r) => {
              const [cx, cy] = centre(r.polygon);
              return <g key={r.id} onPointerDown={select("rooms", r.id)} data-room={r.name}>
                <polygon points={r.polygon.join(" ")} fill={is("rooms", r.id) ? "var(--accent)" : "#5b7f95"} fillOpacity={0.14}
                  stroke={r.confidence < 0.7 ? "var(--warn)" : "none"} strokeWidth={2 * u} strokeDasharray={`${6 * u}`} />
                <text x={cx} y={cy} fontSize={13 * u} textAnchor="middle" fill="#1d1d1b">{r.name}
                  {scale && <tspan x={cx} dy={16 * u}>{m(area(r.polygon) * scale * scale)} m²</tspan>}</text>
              </g>;
            })}
            {plan.walls.map((w) => <line key={w.id} x1={w.x1} y1={w.y1} x2={w.x2} y2={w.y2} stroke={colour("walls", w)} strokeOpacity={0.75}
              strokeWidth={w.thickness} strokeLinecap="square"
              onPointerDown={(e) => {
                if (tool === "door" || tool === "window" || tool === "opening") { e.stopPropagation(); addOpening(w, toPlan(e)); }
                else select("walls", w.id)(e);
              }} />)}
            {plan.openings.map((o) => {
              const w = wallOf(o), deg = Math.atan2(w.y2 - w.y1, w.x2 - w.x1) * 180 / Math.PI, r = o.width;
              const hx = o.hinge === "start" ? -r / 2 : r / 2;
              return <g key={o.id} transform={`translate(${w.x1} ${w.y1}) rotate(${deg}) translate(${o.offset} 0)`} stroke={colour("openings", o)} fill="none"
                onPointerDown={(e) => { if (tool !== "select" || e.button !== 0) return; setSel({ kind: "openings", id: o.id }); begin(e, { type: "opening", id: o.id }); e.stopPropagation(); }}>
                <rect x={-r / 2} y={-w.thickness / 2 - u} width={r} height={w.thickness + 2 * u} fill="#fff" stroke="none" />
                <rect x={-r / 2} y={-w.thickness / 2} width={r} height={w.thickness} strokeWidth={1.5 * u} strokeDasharray={o.kind === "opening" ? `${4 * u}` : undefined} />
                {o.kind === "window" && <line x1={-r / 2} x2={r / 2} strokeWidth={1.5 * u} />}
                {o.kind === "door" && <path d={`M ${hx} 0 V ${o.swing * r} A ${r} ${r} 0 0 ${(o.swing === 1) === (o.hinge === "start") ? 0 : 1} ${-hx} 0`} strokeWidth={1.5 * u} />}
              </g>;
            })}
            {plan.fixtures.map((f) => <g key={f.id} onPointerDown={(e) => { if (tool !== "select" || e.button !== 0) return; setSel({ kind: "fixtures", id: f.id }); const p = toPlan(e); begin(e, { type: "fixture", id: f.id, from: p, x: f.x, y: f.y }); }}>
              <rect x={f.x} y={f.y} width={f.width} height={f.height} fill="#8a6d3b" fillOpacity={0.35} stroke={is("fixtures", f.id) ? "var(--accent)" : "#8a6d3b"} strokeWidth={1.5 * u} />
              <text x={f.x + f.width / 2} y={f.y - 4 * u} fontSize={11 * u} textAnchor="middle">{FIXTURES[f.kind]}</text>
            </g>)}
            {!locked && wall && ([1, 2] as const).map((end) => <circle key={end} cx={end === 1 ? wall.x1 : wall.x2} cy={end === 1 ? wall.y1 : wall.y2} r={8 * u}
              fill="#fff" stroke="var(--accent)" strokeWidth={2 * u}
              // eslint-disable-next-line react-hooks/refs -- begin only runs on pointer down
              onPointerDown={(e) => begin(e, { type: "end", id: wall.id, end })} />)}
            {!locked && room?.polygon.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={7 * u} fill="#fff" stroke="var(--accent)" strokeWidth={2 * u}
              onPointerDown={(e) => begin(e, { type: "vertex", id: room.id, index: i })} />)}
            {points.length > 0 && (points[1] ?? cursor) && <line x1={points[0][0]} y1={points[0][1]} x2={(points[1] ?? cursor)![0]} y2={(points[1] ?? cursor)![1]} stroke="var(--accent)" strokeWidth={2 * u} pointerEvents="none" />}
            {points.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={4 * u} fill="var(--accent)" pointerEvents="none" />)}
          </svg>
          <div className="absolute bottom-3 left-3 flex items-center gap-1 rounded-md bg-panel p-1">
            <button className="btn" aria-label="Verkleinern" onClick={() => zoom(1.25)}>−</button>
            <button className="btn" aria-label="Vergrößern" onClick={() => zoom(0.8)}>+</button>
            <button className="btn" onClick={() => setView({ x: 0, y: 0, w: initial.width, h: initial.height })}>Einpassen</button>
            <label className="flex items-center gap-2 px-2 text-sm">PDF <input type="range" min={0} max={1} step={0.05} value={opacity} onChange={(e) => setOpacity(+e.target.value)} className="w-20 accent-(--accent)" /></label>
          </div>
        </div>

        <aside className="max-h-[45dvh] w-full space-y-6 overflow-y-auto border-line p-4 max-md:border-t md:max-h-none md:w-80 md:border-l">
          {!locked && <section>
            <h2 className="mb-2 font-medium">Werkzeuge</h2>
            <div className="grid grid-cols-3 gap-1">
              {TOOLS.map(([t, label]) => <button key={t} className="btn" aria-pressed={tool === t} onClick={() => pick(t)}>{label}</button>)}
            </div>
            <label className="mt-2 block text-sm">Element ergänzen
              <select className="field mt-1" value={tool in FIXTURES ? tool : ""} onChange={(e) => e.target.value && pick(e.target.value)}>
                <option value="">Auswählen…</option>
                {Object.entries(FIXTURES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select></label>
            <p className="mt-2 text-sm text-muted">{
              tool === "calibrate" ? "Klicke Anfang und Ende einer Strecke an, deren Länge du kennst."
                : tool === "wall" ? "Klicke Anfang und Ende der Wand an."
                  : tool in OPENINGS ? "Klicke auf die Wand."
                    : tool in FIXTURES ? "Klicke auf die Position im Plan."
                      : "Klicke ein Element an, um es zu bearbeiten."}</p>
            {tool === "calibrate" && points.length === 2 && <form className="mt-2 flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); calibrate(); }}>
              <label className="flex-1 text-sm">Länge in Metern<input autoFocus inputMode="decimal" className="field mt-1" value={reference} onChange={(e) => setReference(e.target.value)} /></label>
              <button className="btn btn-primary">Übernehmen</button></form>}
          </section>}

          {locked && <p>Der Grundriss ist bestätigt und geschützt.</p>}

          {!locked && sel && (wall || opening || room || fixture) && <section className="space-y-3">
            <h2 className="font-medium">{wall ? "Wand" : opening ? OPENINGS[opening.kind] : room ? "Raum" : FIXTURES[fixture!.kind]}</h2>
            {!scale && !room && <p className="text-sm text-warn">Ohne Maßstab sind Maße nur geschätzt.</p>}
            {wall && <>
              <p className="text-sm text-muted">Länge {m(length(wall) * s)} m</p>
              <Num label="Wandstärke in m" value={wall.thickness * s} min={0.03} max={1.5} onChange={(v) => commit(patch<Wall>(plan, "walls", wall.id, { thickness: v / s }))} />
            </>}
            {opening && <>
              <label className="block text-sm">Art<select className="field mt-1" value={opening.kind} onChange={(e) => commit(patch<Opening>(plan, "openings", opening.id, { kind: e.target.value as Opening["kind"] }))}>
                {Object.entries(OPENINGS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
              <Num label="Breite in m" value={opening.width * s} min={0.3} max={12} onChange={(v) => commit(patch<Opening>(plan, "openings", opening.id, { width: v / s }))} />
              {opening.kind === "door" && <div className="flex gap-1">
                <button className="btn" onClick={() => commit(patch<Opening>(plan, "openings", opening.id, { hinge: opening.hinge === "start" ? "end" : "start" }))}>Anschlag wechseln</button>
                <button className="btn" onClick={() => commit(patch<Opening>(plan, "openings", opening.id, { swing: opening.swing === 1 ? -1 : 1 }))}>Seite wechseln</button></div>}
            </>}
            {room && <>
              <label className="block text-sm">Name<input key={room.id + room.name} className="field mt-1" maxLength={80} defaultValue={room.name}
                onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                onBlur={(e) => { const name = e.target.value.trim(); if (name && name !== room.name) commit(patch<Room>(plan, "rooms", room.id, { name })); }} /></label>
              <label className="block text-sm">Funktion<select className="field mt-1" value={room.function} onChange={(e) => commit(patch<Room>(plan, "rooms", room.id, { function: e.target.value }))}>
                {Object.entries(FUNCTIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            </>}
            {fixture && <>
              <Num label="Breite in m" value={fixture.width * s} min={0.05} max={10} onChange={(v) => commit(patch<Fixture>(plan, "fixtures", fixture.id, { width: v / s }))} />
              <Num label="Tiefe in m" value={fixture.height * s} min={0.05} max={10} onChange={(v) => commit(patch<Fixture>(plan, "fixtures", fixture.id, { height: v / s }))} />
            </>}
            <div className="flex gap-1">
              {wall || opening || room ? <button className="btn" onClick={() => commit(patch(plan, sel.kind, sel.id, {}))}>Als geprüft markieren</button> : null}
              <button className="btn text-danger" onClick={remove}>Entfernen</button></div>
          </section>}

          <section className="space-y-2">
            <h2 className="font-medium">Prüfung</h2>
            <p className="text-sm">Maßstab: {scale ? `1:${Math.round(scale / (0.0254 / 72))}` : "unbekannt"}
              {scale && plan.scale_source !== "reference" && <span className="text-warn"> (automatisch erkannt, bitte prüfen)</span>}</p>
            {[...plan.warnings, ...problems].map((w, i) => <p key={i} className="text-sm text-warn">{w}</p>)}
            {!locked && unsure.length > 0 && <button className="btn" onClick={() => { pick("select"); const i = unsure.findIndex((x) => x.id === sel?.id); setSel(unsure[(i + 1) % unsure.length]); }}>{unsure.length} unsicher, nächstes zeigen</button>}
            {!locked && <Num label={`Deckenhöhe in m${plan.ceiling_assumed ? " (Annahme)" : ""}`} value={plan.ceiling_height} min={1.8} max={10} onChange={(v) => commit({ ...plan, ceiling_height: v, ceiling_assumed: false })} />}
          </section>

          <section>
            <h2 className="mb-2 font-medium">Räume</h2>
            <ul>{plan.rooms.map((r) => <li key={r.id}><button className="flex w-full justify-between gap-2 py-1 text-left text-sm hover:text-accent" onClick={() => { pick("select"); setSel({ kind: "rooms", id: r.id }); }}>
              <span className="truncate">{r.name}</span><span className="text-muted tabular-nums">{scale ? `${m(area(r.polygon) * scale * scale)} m²` : ""}</span></button></li>)}</ul>
            {!locked && <div className="mt-2 flex flex-wrap gap-1">
              <button className="btn" onClick={recomputeRooms}>Räume aus Wänden berechnen</button>
              <button className="btn" onClick={async () => { await save(hist.now); onReanalyze(); }}>Neu analysieren</button></div>}
          </section>
        </aside>
      </div>
    </div>
  );
}
