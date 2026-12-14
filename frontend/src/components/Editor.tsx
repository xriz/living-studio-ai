"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import Num from "@/components/Num";
import { useHistory } from "@/lib/history";
import { area, centre, contains, FIXTURES, FUNCTIONS, newId, OPENINGS, ROOF_OPENINGS, send, type Fixture, type Opening, type Plan, type Project, type Roof, type RoofOpening, type Room, type Wall, type Zone } from "@/lib/plan";
import { between, ceilingCells, roofsOf } from "@/lib/roof";
import { modelOf, MODELS, SIZES } from "@/lib/skylight";
import { movable, moveCorner, proposeZones, pruneZones, splitAt } from "@/lib/zones";

type Pt = [number, number];
type Kind = "walls" | "openings" | "rooms" | "fixtures" | "zones" | "roofs" | "roof_openings";
type Sel = { kind: Kind; id: string };
type Drag =
  | { type: "pan"; from: Pt; view: View }
  | { type: "end"; id: string; end: 1 | 2 }
  | { type: "opening"; id: string }
  | { type: "vertex"; id: string; index: number }
  | { type: "corner"; id: string; index: number }
  | { type: "roof_opening"; id: string }
  | { type: "fixture"; id: string; from: Pt; x: number; y: number };
type View = { x: number; y: number; w: number; h: number };
type Tool = "select" | "wall" | "calibrate" | "door" | "window" | "opening" | "split" | "roof" | keyof typeof ROOF_OPENINGS | keyof typeof FIXTURES;

const TOOLS: [Tool, string][] = [["select", "Auswählen"], ["calibrate", "Maßstab"], ["wall", "Wand"], ["door", "Tür"], ["window", "Fenster"], ["opening", "Öffnung"]];
const ROOF_TOOLS: [Tool, string][] = [["roof", "Dachschräge"], ["skylight", "Dachfenster"], ["dormer", "Gaube"]];
const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const length = (w: Wall) => dist([w.x1, w.y1], [w.x2, w.y2]);
const m = (v: number) => v.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** A point in the directions of a roof: along its line and away from it under the slope. */
function onRoof(r: Roof, p: Pt) {
  const l = dist([r.x1, r.y1], [r.x2, r.y2]) || 1, ux = (r.x2 - r.x1) / l, uy = (r.y2 - r.y1) / l, x = p[0] - r.x1, y = p[1] - r.y1;
  return { along: x * ux + y * uy, up: (-x * uy + y * ux) * r.side };
}

/** Distance along the wall of the point closest to p. */
function along(w: Wall, p: Pt) {
  const l = length(w) || 1;
  return Math.min(l, Math.max(0, ((p[0] - w.x1) * (w.x2 - w.x1) + (p[1] - w.y1) * (w.y2 - w.y1)) / l));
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
  const [pitch, setPitch] = useState("");
  const [knee, setKnee] = useState("");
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
    hist.push(pruneZones(hist.now, next));
  }
  function undo() { setSel(null); hist.undo(); }
  function redo() { setSel(null); hist.redo(); }

  function patch<T extends Wall | Opening | Room | Fixture | Zone | Roof | RoofOpening>(p: Plan, kind: Kind, id: string, change: Partial<T>): Plan {
    return { ...p, [kind]: (p[kind] as { id: string }[]).map((o) => o.id === id ? { ...o, ...change, ...(kind === "fixtures" ? {} : { confidence: 1 }) } : o) };
  }
  function remove() {
    if (!sel || locked && sel.kind !== "zones") return;
    if (sel.kind === "zones") return merge(sel.id);
    commit({
      ...plan, [sel.kind]: (plan[sel.kind] as { id: string }[]).filter((o) => o.id !== sel.id),
      ...(sel.kind === "walls" ? { openings: plan.openings.filter((o) => o.wall_id !== sel.id) } : {}),
      ...(sel.kind === "roofs" ? { roof_openings: plan.roof_openings.filter((o) => o.roof_id !== sel.id) } : {}),
    });
    setSel(null);
  }
  /** A zone goes to the neighbour with the longest common border. A room with one zone needs none. */
  async function merge(id: string) {
    const z = plan.zones.find((x) => x.id === id), others = plan.zones.filter((x) => x.room_id === z?.room_id && x.id !== id);
    if (!z) return;
    setSel(null);
    if (others.length < 2) return commit({ ...plan, zones: plan.zones.filter((x) => x.room_id !== z.room_id) });
    try {
      for (const o of others) {
        const joined = await send<Pt[][]>("POST", "/union", { polygons: [z.polygon, o.polygon] });
        if (joined.length !== 1) continue;
        setSel({ kind: "zones", id: o.id });
        return commit({ ...plan, zones: plan.zones.filter((x) => x.id !== id).map((x) => x.id === o.id ? { ...x, polygon: joined[0], confidence: 1 } : x) });
      }
    } catch (e) { setError((e as Error).message); }
  }
  function addRoof() {
    const [a, b] = points, p = parseFloat(pitch.replace(",", ".")), k = parseFloat(knee.replace(",", "."));
    if (!(p >= 1 && p <= 85 && k >= 0 && k <= 10)) { setError("Bitte eine Neigung von 1 bis 85 Grad und einen Kniestock bis 10 m eintragen."); return; }
    // Slopes rise into the flat.
    const corners = plan.rooms.flatMap((r) => r.polygon), mid = corners.length ? centre(corners) : [plan.width / 2, plan.height / 2] as Pt;
    const r: Roof = { id: newId(), x1: a[0], y1: a[1], x2: b[0], y2: b[1], side: 1, knee: k, pitch: p, confidence: 1 };
    commit({ ...plan, roofs: [...plan.roofs, { ...r, side: onRoof(r, mid).up >= 0 ? 1 : -1 }] });
    setError("");
    pick("select");
    setSel({ kind: "roofs", id: r.id });
  }
  function addRoofOpening(kind: RoofOpening["kind"], p: Pt) {
    // The slope whose line is nearest, in front of it.
    const r = plan.roofs.map((r) => ({ r, ...onRoof(r, p) })).filter((x) => x.up > 0).sort((a, b) => a.up - b.up)[0];
    if (!scale || !r && (kind === "dormer" || !plan.rooms.some((x) => contains(x.polygon, ...p)))) { setError("Dort ist keine Dachschräge."); return; }
    if (!r) { // no slope there: the window lies in the flat ceiling
      const size = 0.8 / scale, flat: RoofOpening = { id: newId(), roof_id: "", kind, offset: p[0], width: size, start: p[1] - size / 2, depth: size, height: 0, confidence: 0.5, model: "flatfixed", source: "user" };
      commit({ ...plan, roof_openings: [...plan.roof_openings, flat] });
      setError("");
      pick("select");
      setSel({ kind: "roof_openings", id: flat.id });
      return;
    }
    const size = kind === "skylight" ? { width: 0.8 / scale, start: Math.max(0.05 / scale, r.up - 0.5 / scale), depth: 1 / scale, height: 0 } : { width: 2 / scale, start: -0.4 / scale, depth: r.up + 0.4 / scale, height: Math.min(2.3, plan.ceiling_height) };
    // Its size is a guess until somebody checks it.
    const o: RoofOpening = { id: newId(), roof_id: r.r.id, kind, offset: r.along, ...size, confidence: 0.5 };
    commit({ ...plan, roof_openings: [...plan.roof_openings, o] });
    setError("");
    pick("select");
    setSel({ kind: "roof_openings", id: o.id });
  }
  /** Skylights the drawing mentions, as soon as a slope below them is drawn. */
  function useHints() {
    if (!scale) return;
    const used = new Set<string>(), added = (plan.roof_hints ?? []).flatMap((h): RoofOpening[] => {
      const flat = !!MODELS[h.model]?.flat, r = flat ? undefined : plan.roofs.map((r) => ({ r, ...onRoof(r, [h.x, h.y]) })).filter((x) => x.up > 0).sort((a, b) => a.up - b.up)[0];
      if (!flat && !r) return [];
      const across = r ? Math.abs(r.r.x2 - r.r.x1) >= Math.abs(r.r.y2 - r.r.y1) : true, cos = r ? Math.cos(r.r.pitch * Math.PI / 180) : 1;
      const [w, d] = h.box ? across ? [h.box[2], h.box[3]] : [h.box[3], h.box[2]] : h.size ? [h.size[0] / 100 / scale, h.size[1] / 100 * cos / scale] : [0.78 / scale, 1.18 * cos / scale];
      const mid: Pt = h.box ? [h.box[0] + h.box[2] / 2, h.box[1] + h.box[3] / 2] : [h.x, h.y], at = r ? onRoof(r.r, mid) : { along: mid[0], up: mid[1] };
      used.add(h.id);
      return [{ id: newId(), roof_id: r?.r.id ?? "", kind: "skylight", offset: at.along, width: w, start: r ? Math.max(0, at.up - d / 2) : at.up - d / 2, depth: d, height: 0, confidence: h.confidence, model: h.model, source: "plan" }];
    });
    if (!added.length) { setError("Zeichne zuerst die Dachschräge ein, in der die Fenster liegen."); return; }
    setError("");
    commit({ ...plan, roof_openings: [...plan.roof_openings, ...added], roof_hints: plan.roof_hints!.filter((h) => !used.has(h.id)) });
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
    } else if (tool === "calibrate" || tool === "roof") {
      if (points.length < 2) setPoints([...points, snap(p, points[0])]);
    } else if (tool === "split") {
      const q = snap(p, points[0]);
      if (!points.length) { setPoints([q]); return; }
      const next = splitAt(plan, points[0], q);
      if (!next) { setError("Die Linie muss durch einen Raum gehen."); setPoints([]); return; }
      setError("");
      commit(next);
      pick("select");
    } else if (tool in ROOF_OPENINGS) {
      addRoofOpening(tool as RoofOpening["kind"], p);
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
    if (locked && d.type !== "pan" && d.type !== "corner") return;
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
    } else if (d.type === "corner") {
      setDraft(moveCorner(base, d.id, d.index, snap(p)));
    } else if (d.type === "roof_opening") {
      const o = base.roof_openings.find((x) => x.id === d.id)!, own = base.roofs.find((r) => r.id === o.roof_id), at = own ? onRoof(own, p) : { along: p[0], up: p[1] };
      setDraft({ ...base, roof_openings: base.roof_openings.map((x) => x === o ? { ...o, offset: at.along, ...(o.kind === "skylight" ? { start: own ? Math.max(0, at.up - o.depth / 2) : at.up - o.depth / 2 } : {}) } : x) });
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
        return { id: old?.id ?? newId(), name: old?.name ?? `Raum ${i + 1}`, function: old?.function ?? "unknown", polygon, confidence: old?.confidence ?? 0.4, ceiling_height: old?.ceiling_height, labels: old?.labels };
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
  const unsure = ([["walls", plan.walls], ["openings", plan.openings], ["rooms", plan.rooms], ["zones", plan.zones], ["roof_openings", plan.roof_openings]] as [Kind, { id: string; confidence: number }[]][])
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
  const zone = sel?.kind === "zones" ? plan.zones.find((x) => x.id === sel.id) : undefined;
  const roof = sel?.kind === "roofs" ? plan.roofs.find((x) => x.id === sel.id) : undefined;
  const hole = sel?.kind === "roof_openings" ? plan.roof_openings.find((x) => x.id === sel.id) : undefined;
  const s = scale ?? 0.0254 / 72 * 100;
  // Low parts of the rooms. In metres with the origin of the plan, so that only the scale has to be taken back.
  const roofs = useMemo(() => scale && plan.roofs.length + plan.roof_openings.length ? roofsOf(plan, [0, 0], scale) : null, [plan, scale]);
  const low = useMemo(() => roofs && scale ? plan.rooms.flatMap((r) => {
    const cells = ceilingCells(r.polygon.map(([x, y]): Pt => [x * scale, y * scale]), r.ceiling_height ?? plan.ceiling_height, roofs);
    return ([[-1, 1, "#c8553d"], [1, 2, "#e0a92e"]] as [number, number, string][]).flatMap(([a, b, color]) => between(cells, a, b).map((p) => ({ color, points: p.map(([x, y]) => `${x / scale},${y / scale}`).join(" ") })));
  }) : [], [plan.rooms, plan.ceiling_height, roofs, scale]);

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
            {low.map((l, i) => <polygon key={i} points={l.points} fill={l.color} fillOpacity={0.22} pointerEvents="none" />)}
            {plan.zones.map((z) => {
              const [cx, cy] = centre(z.polygon);
              return <g key={z.id} onPointerDown={select("zones", z.id)} data-zone={z.name}>
                <polygon points={z.polygon.join(" ")} fill="var(--accent)" fillOpacity={is("zones", z.id) ? 0.22 : 0.04} stroke={colour("zones", z)} strokeWidth={1.5 * u} strokeDasharray={`${5 * u} ${4 * u}`} />
                <text x={cx} y={cy + 34 * u} fontSize={12 * u} textAnchor="middle" fill="var(--accent)">{z.name}</text>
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
            {scale && plan.roofs.map((r) => {
              const l = dist([r.x1, r.y1], [r.x2, r.y2]) || 1, nx = -(r.y2 - r.y1) / l * r.side, ny = (r.x2 - r.x1) / l * r.side, mx = (r.x1 + r.x2) / 2, my = (r.y1 + r.y2) / 2, c = is("roofs", r.id) ? "var(--accent)" : "#a3462f";
              return <g key={r.id} data-roof onPointerDown={select("roofs", r.id)} stroke={c} fill="none">
                <line x1={r.x1} y1={r.y1} x2={r.x2} y2={r.y2} strokeWidth={4 * u} strokeDasharray={`${12 * u} ${5 * u}`} />
                <path d={`M ${mx} ${my} l ${nx * 40 * u} ${ny * 40 * u}`} strokeWidth={2 * u} />
                <circle cx={mx + nx * 40 * u} cy={my + ny * 40 * u} r={4 * u} fill={c} />
                <text x={mx + nx * 56 * u} y={my + ny * 56 * u} fontSize={12 * u} textAnchor="middle" fill={c} stroke="none">{r.pitch}°, {m(r.knee)} m</text>
              </g>;
            })}
            {scale && roofs?.openings.map((o) => {
              const own = plan.roof_openings.find((x) => x.id === o.id)!;
              return <polygon key={o.id} points={o.corners.map(([x, y]) => `${x / scale},${y / scale}`).join(" ")} fill={o.kind === "skylight" ? "#7fb3cc" : "#c58a6a"} fillOpacity={0.45} stroke={colour("roof_openings", own)} strokeWidth={1.5 * u}
                data-skylight={o.kind === "skylight" ? "" : undefined} onPointerDown={(e) => { if (tool !== "select" || e.button !== 0) return; setSel({ kind: "roof_openings", id: o.id }); begin(e, { type: "roof_opening", id: o.id }); e.stopPropagation(); }}><title>{ROOF_OPENINGS[o.kind]}</title></polygon>;
            })}
            {plan.roof_hints?.map((h) => <g key={h.id} data-hint pointerEvents="none">
              {h.box ? <rect x={h.box[0]} y={h.box[1]} width={h.box[2]} height={h.box[3]} fill="none" stroke="var(--warn)" strokeWidth={2 * u} strokeDasharray={`${4 * u}`} /> : <circle cx={h.x} cy={h.y} r={9 * u} fill="none" stroke="var(--warn)" strokeWidth={2 * u} strokeDasharray={`${4 * u}`} />}
            </g>)}
            {zone && movable(plan.rooms.find((r) => r.id === zone.room_id)!, zone).map(({ p, i }) => <circle key={i} cx={p[0]} cy={p[1]} r={7 * u} fill="#fff" stroke="var(--accent)" strokeWidth={2 * u}
              onPointerDown={(e) => begin(e, { type: "corner", id: zone.id, index: i })} />)}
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
          {locked && <section>
            <button className="btn" aria-pressed={tool === "split"} onClick={() => pick("split")}>Zone teilen</button>
            {tool === "split" && <p className="mt-2 text-sm text-muted">Ziehe in Gedanken eine Linie durch den Raum: klicke Anfang und Ende an.</p>}
          </section>}
          {!locked && <section>
            <h2 className="mb-2 font-medium">Werkzeuge</h2>
            <div className="grid grid-cols-3 gap-1">
              {TOOLS.map(([t, label]) => <button key={t} className="btn" aria-pressed={tool === t} onClick={() => pick(t)}>{label}</button>)}
              {scale && plan.roofs.length > 0 ? ROOF_TOOLS.map(([t, label]) => <button key={t} className="btn" aria-pressed={tool === t} onClick={() => pick(t)}>{label}</button>)
                : scale && <><button className="btn" aria-pressed={tool === "roof"} onClick={() => pick("roof")}>Dachschräge</button><button className="btn" aria-pressed={tool === "skylight"} onClick={() => pick("skylight")}>Dachfenster</button></>}
              {plan.rooms.length > 0 && <button className="btn" aria-pressed={tool === "split"} onClick={() => pick("split")}>Zone teilen</button>}
            </div>
            <label className="mt-2 block text-sm">Element ergänzen
              <select className="field mt-1" value={tool in FIXTURES ? tool : ""} onChange={(e) => e.target.value && pick(e.target.value)}>
                <option value="">Auswählen…</option>
                {Object.entries(FIXTURES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select></label>
            <p className="mt-2 text-sm text-muted">{
              tool === "calibrate" ? "Klicke Anfang und Ende einer Strecke an, deren Länge du kennst."
                : tool === "roof" ? "Klicke Anfang und Ende der Linie an, an der die Schräge unten beginnt (Innenseite des Kniestocks)."
                : tool === "split" ? "Klicke Anfang und Ende einer Linie durch einen Raum an. Es entstehen zwei Nutzungszonen, keine Wand."
                : tool in ROOF_OPENINGS ? "Klicke auf die Dachschräge. Ein Dachfenster ohne Schräge kommt in die ebene Decke."
                : tool === "wall" ? "Klicke Anfang und Ende der Wand an."
                  : tool in OPENINGS ? "Klicke auf die Wand."
                    : tool in FIXTURES ? "Klicke auf die Position im Plan."
                      : "Klicke ein Element an, um es zu bearbeiten."}</p>
            {tool === "calibrate" && points.length === 2 && <form className="mt-2 flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); calibrate(); }}>
              <label className="flex-1 text-sm">Länge in Metern<input autoFocus inputMode="decimal" className="field mt-1" value={reference} onChange={(e) => setReference(e.target.value)} /></label>
              <button className="btn btn-primary">Übernehmen</button></form>}
          </section>}

          {tool === "roof" && points.length === 2 && <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); addRoof(); }}>
            <label className="block text-sm">Dachneigung in Grad<input autoFocus inputMode="decimal" className="field mt-1" value={pitch} onChange={(e) => setPitch(e.target.value)} /></label>
            <label className="block text-sm">Höhe des Kniestocks in m<input inputMode="decimal" className="field mt-1" value={knee} onChange={(e) => setKnee(e.target.value)} /></label>
            <p className="text-sm text-muted">Beides steht im Schnitt oder lässt sich messen. Ohne Kniestock: 0.</p>
            <button className="btn btn-primary">Übernehmen</button></form>}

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
              <Num label="Deckenhöhe dieses Raums in m" value={room.ceiling_height ?? plan.ceiling_height} min={1.8} max={10} onChange={(v) => commit(patch<Room>(plan, "rooms", room.id, { ceiling_height: v }))} />
              <button className="btn" onClick={() => {
                const zones = proposeZones(plan, room);
                if (!zones.length) { setError("Der Name nennt nur eine Nutzung. Nenne den Raum zum Beispiel „Wohnen / Essen / Küche“ oder teile ihn mit dem Werkzeug „Zone teilen“."); return; }
                setError("");
                commit({ ...plan, zones: [...plan.zones.filter((z) => z.room_id !== room.id), ...zones] });
              }}>Nutzungszonen vorschlagen</button>
            </>}
            {fixture?.kind === "beam" && <Num label="Unterkante in m" value={fixture.bottom ?? 2.2} min={0} max={10} onChange={(v) => commit(patch<Fixture>(plan, "fixtures", fixture.id, { bottom: v }))} />}
            {fixture && <>
              <Num label="Breite in m" value={fixture.width * s} min={0.05} max={10} onChange={(v) => commit(patch<Fixture>(plan, "fixtures", fixture.id, { width: v / s }))} />
              <Num label="Tiefe in m" value={fixture.height * s} min={0.05} max={10} onChange={(v) => commit(patch<Fixture>(plan, "fixtures", fixture.id, { height: v / s }))} />
            </>}
            <div className="flex gap-1">
              {wall || opening || room ? <button className="btn" onClick={() => commit(patch(plan, sel.kind, sel.id, {}))}>Als geprüft markieren</button> : null}
              <button className="btn text-danger" onClick={remove}>Entfernen</button></div>
          </section>}

          {zone && <section className="space-y-3">
            <h2 className="font-medium">Zone in {plan.rooms.find((r) => r.id === zone.room_id)?.name}</h2>
            <p className="text-sm text-muted">{scale && `${m(area(zone.polygon) * s * s)} m². `}Zonen sind keine Wände. Ziehe die Ecken, um die Grenze zu verschieben.</p>
            <label className="block text-sm">Name der Zone<input key={zone.id + zone.name} className="field mt-1" maxLength={80} defaultValue={zone.name} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
              onBlur={(e) => { const name = e.target.value.trim(); if (name && name !== zone.name) commit(patch<Zone>(plan, "zones", zone.id, { name })); }} /></label>
            <label className="block text-sm">Nutzung<select className="field mt-1" value={zone.function} onChange={(e) => commit(patch<Zone>(plan, "zones", zone.id, { function: e.target.value }))}>
              {Object.entries(FUNCTIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <div className="flex flex-wrap gap-1">
              {zone.confidence < 0.7 && <button className="btn" onClick={() => commit(patch(plan, "zones", zone.id, {}))}>Als geprüft markieren</button>}
              <button className="btn" onClick={() => merge(zone.id)}>Mit Nachbarzone verbinden</button>
            </div>
          </section>}
          {!locked && roof && <section className="space-y-3">
            <h2 className="font-medium">Dachschräge</h2>
            <Num label="Neigung in Grad" value={roof.pitch} min={1} max={85} step={0.5} onChange={(v) => commit(patch<Roof>(plan, "roofs", roof.id, { pitch: v }))} />
            <Num label="Kniestock in m" value={roof.knee} min={0} max={10} onChange={(v) => commit(patch<Roof>(plan, "roofs", roof.id, { knee: v }))} />
            <p className="text-sm text-muted">Erreicht die Decke ({m(plan.ceiling_height)} m) nach {m(Math.max(0, plan.ceiling_height - roof.knee) / Math.tan(roof.pitch * Math.PI / 180))} m.</p>
            <div className="flex flex-wrap gap-1">
              <button className="btn" onClick={() => commit(patch<Roof>(plan, "roofs", roof.id, { side: roof.side === 1 ? -1 : 1 }))}>Seite wechseln</button>
              <button className="btn text-danger" onClick={remove}>Entfernen</button></div>
          </section>}
          {!locked && hole && <section className="space-y-3">
            <h2 className="font-medium">{ROOF_OPENINGS[hole.kind]}</h2>
            <Num label="Breite in m" value={hole.width * s} min={0.2} max={20} onChange={(v) => commit(patch<RoofOpening>(plan, "roof_openings", hole.id, { width: v / s }))} />
            {hole.kind === "skylight" && hole.roof_id && <Num label="Abstand vom Kniestock in m (im Grundriss)" value={hole.start * s} min={0} max={20} onChange={(v) => commit(patch<RoofOpening>(plan, "roof_openings", hole.id, { start: v / s }))} />}
            <Num label="Tiefe in m (im Grundriss)" value={hole.depth * s} min={0.2} max={20} onChange={(v) => commit(patch<RoofOpening>(plan, "roof_openings", hole.id, { depth: v / s }))} />
            {hole.kind === "skylight" && <>
              <label className="block text-sm">Fenstertyp<select className="field mt-1" value={Object.keys(MODELS).find((k) => MODELS[k] === modelOf(hole))} onChange={(e) => commit(patch<RoofOpening>(plan, "roof_openings", hole.id, { model: e.target.value }))}>
                {Object.entries(MODELS).filter(([, v]) => !!v.flat === !hole.roof_id).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>
              <label className="block text-sm">Größe in cm<select className="field mt-1" value="" onChange={(e) => { const [w, h] = e.target.value.split("x").map(Number), c = Math.cos((plan.roofs.find((r) => r.id === hole.roof_id)?.pitch ?? 0) * Math.PI / 180); commit(patch<RoofOpening>(plan, "roof_openings", hole.id, { width: w / 100 / s, depth: h / 100 * c / s })); }}>
                <option value="" disabled>Größe wählen…</option>{SIZES.map(([w, h]) => <option key={`${w}x${h}`} value={`${w}x${h}`}>{w} × {h}</option>)}</select></label>
              {hole.source === "plan" && <p className="text-sm text-muted">Aus dem PDF gelesen. Bitte Lage und Größe prüfen.</p>}
            </>}
            {hole.kind === "dormer" && <Num label="Deckenhöhe in der Gaube in m" value={hole.height} min={0.5} max={10} onChange={(v) => commit(patch<RoofOpening>(plan, "roof_openings", hole.id, { height: v }))} />}
            <div className="flex flex-wrap gap-1">
              {hole.confidence < 0.7 && <button className="btn" onClick={() => commit(patch(plan, "roof_openings", hole.id, {}))}>Als geprüft markieren</button>}
              <button className="btn text-danger" onClick={remove}>Entfernen</button></div>
          </section>}

          <section className="space-y-2">
            <h2 className="font-medium">Prüfung</h2>
            <p className="text-sm">Maßstab: {scale ? `1:${Math.round(scale / (0.0254 / 72))}` : "unbekannt"}
              {scale && plan.scale_source !== "reference" && <span className="text-warn"> (automatisch erkannt, bitte prüfen)</span>}</p>
            {[...plan.warnings, ...problems].map((w, i) => <p key={i} className="text-sm text-warn">{w}</p>)}
            {!locked && !!plan.roof_hints?.length && <div><p className="text-sm">{plan.roof_hints.length} Dachfenster im PDF gefunden (gestrichelt): {[...new Set(plan.roof_hints.map((h) => h.text))].join(", ")}.</p>
              <button className="btn" onClick={useHints}>Gefundene Dachfenster einsetzen</button><button className="btn" onClick={() => commit({ ...plan, roof_hints: [] })}>Verwerfen</button></div>}
            {!locked && unsure.length > 0 && <button className="btn" onClick={() => { pick("select"); const i = unsure.findIndex((x) => x.id === sel?.id); setSel(unsure[(i + 1) % unsure.length]); }}>{unsure.length} unsicher, nächstes zeigen</button>}
            {!locked && <Num label={`Deckenhöhe in m${plan.ceiling_assumed ? " (Annahme)" : ""}`} value={plan.ceiling_height} min={1.8} max={10} onChange={(v) => commit({ ...plan, ceiling_height: v, ceiling_assumed: false })} />}
          </section>

          <section>
            <h2 className="mb-2 font-medium">Räume</h2>
            <ul>{plan.rooms.map((r) => <li key={r.id}><button className="flex w-full justify-between gap-2 py-1 text-left text-sm hover:text-accent" onClick={() => { pick("select"); setSel({ kind: "rooms", id: r.id }); }}>
              <span className="truncate">{r.name}</span><span className="text-muted tabular-nums">{scale ? `${m(area(r.polygon) * scale * scale)} m²` : ""}</span></button>
              {plan.zones.filter((z) => z.room_id === r.id).map((z) => <button key={z.id} aria-label={`Zone ${z.name}`} className="block w-full truncate py-0.5 pl-4 text-left text-sm text-muted hover:text-accent" onClick={() => { pick("select"); setSel({ kind: "zones", id: z.id }); }}>{z.name}</button>)}</li>)}</ul>
            {!locked && <div className="mt-2 flex flex-wrap gap-1">
              <button className="btn" onClick={recomputeRooms}>Räume aus Wänden berechnen</button>
              <button className="btn" onClick={async () => { await save(hist.now); onReanalyze(); }}>Neu analysieren</button></div>}
          </section>
        </aside>
      </div>
    </div>
  );
}
