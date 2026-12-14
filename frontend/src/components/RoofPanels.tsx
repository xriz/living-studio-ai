import { useState, type ReactNode } from "react";
import { HEATS, heatColor, type Placing } from "@/components/RoofWindows";
import type { Extras } from "@/components/Flat";
import Num from "@/components/Num";
import { ROOFS, type Design } from "@/lib/design";
import { KINDS, toWorld } from "@/lib/furniture";
import { sunAt, type Light } from "@/lib/light";
import type { Plan, RoofOpening } from "@/lib/plan";
import type { Pt } from "@/lib/roof";
import { roomAt, type Scene } from "@/lib/scene";
import { check, COVERS, DEFAULT_LOOK, edges, FRAMES, frameOf, freeOpening, GLASS, glare, glassArea, glassShare, INNER, modelOf, MODELS, OUTER, planeOf, ports, rectIn, roomOfWindow, skyGrid, skylights, SIZES, suggest, windowAt, type Look, type PlannedWindow } from "@/lib/skylight";

const m = (v: number) => v.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function Choice({ label, value, list, onChange }: { label: string; value: string; list: Record<string, { label: string }>; onChange: (v: string) => void }) {
  return <label className="block text-sm">{label}<select className="field mt-1" value={value} onChange={(e) => onChange(e.target.value)}>
    {!Object.hasOwn(list, value) && <option value={value}>Eigene Farbe</option>}
    {Object.entries(list).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>;
}
/** Only tells the result when the slider is let go, so that one move is one undo step. */
function Percent({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const [draft, setDraft] = useState<number | null>(null), v = draft ?? Math.round(value * 100);
  const done = () => { if (draft !== null && draft !== Math.round(value * 100)) onChange(draft / 100); setDraft(null); };
  return <label className="block text-sm">{label}: {v} %<input type="range" min={0} max={100} step={5} value={v} className="w-full accent-accent" onChange={(e) => setDraft(e.target.valueAsNumber)} onPointerUp={done} onKeyUp={done} onBlur={done} /></label>;
}
const Swatch = ({ value, label, onChange }: { value: string; label: string; onChange: (v: string) => void }) =>
  <label className="block text-sm">{label}<input key={value} type="color" className="field mt-1" defaultValue={value} onBlur={(e) => { if (e.target.value !== value) onChange(e.target.value); }} /></label>;
const statusOf = (plan: Plan, design: Design, id: string) => {
  const built = plan.roof_openings.some((o) => o.id === id), planned = design.windows?.some((o) => o.id === id);
  return built ? planned ? "Änderung vorgeschlagen" : "Bestand" : "Planungsvorschlag";
};
const Notes = ({ children }: { children: ReactNode }) => <p className="mt-1 text-sm text-muted">{children}</p>;

/** Roof windows, shades and daylight of the whole flat. */
export function RoofPanel({ scene, plan, design, light, extras, placing, note, onExtras, onPlacing, onDesign, onSelect, onConfirm }: {
  scene: Scene; plan: Plan; design: Design; light: Light; extras: Extras; placing: Placing | null; note: (t: string) => void; onExtras: (e: Extras) => void; onPlacing: (p: Placing | null) => void; onDesign: (d: Design) => void; onSelect: (id: string) => void; onConfirm?: () => void;
}) {
  const [model, setModel] = useState(scene.sloped ? "pivot" : "flatfixed");
  const [size, setSize] = useState("78x118");
  const [sure, setSure] = useState(false);
  const [target, setTarget] = useState("");
  const list = skylights(scene), looks = design.looks ?? {}, changes = design.windows ?? [];
  const spots = scene.rooms.flatMap((r) => r.outdoor ? [] : [r, ...scene.zones.filter((z) => z.part === r.id)]);
  const [w, h] = size.split("x").map((v) => +v / 100);
  const all = (change: (r: typeof list[number], l: Look) => Partial<Look>) => onDesign({ ...design, looks: { ...looks, ...Object.fromEntries(list.map((r) => { const l = looks[r.id] ?? DEFAULT_LOOK; return [r.id, { ...l, ...change(r, l) }]; })) } });
  const choose = (o: Record<string, typeof MODELS[string]>) => Object.fromEntries(Object.entries(o).filter(([, v]) => scene.sloped || v.flat));
  const lit = ports(scene, looks), dazzled = extras.heat ? glare(scene, design.items, lit, (hour) => sunAt({ ...light, hour })) : [];
  const propose = () => {
    const found = (target ? spots.filter((r) => r.id === target) : spots.filter((r) => !scene.zones.some((z) => z.part === r.id))).reduce<PlannedWindow[]>((done, r) =>
      [...done, ...suggest(scene, r, design.items, target ? 1 : undefined, { model }, target ? [w * 100, h * 100] : undefined)], []);
    // Two proposals for neighbouring zones must not overlap each other.
    let now = scene;
    const good = found.filter((o) => {
      const next = { ...now, roofs: { ...now.roofs, openings: [...now.roofs.openings, ...toRects(now, o)] } };
      if (toRects(now, o).some((r) => check(next, r).errors.length)) return false;
      now = next;
      return true;
    });
    if (!good.length) return note("Kein weiteres Dachfenster vorgeschlagen: Es ist schon genug Glas da, oder keine Dachfläche ist frei.");
    onExtras({ ...extras, roof: true });
    onDesign({ ...design, windows: [...changes, ...good] });
    note(`${good.length === 1 ? "Ein Dachfenster" : `${good.length} Dachfenster`} als Planungsvorschlag eingesetzt.`);
  };
  return <section className="space-y-3">
    <h2 className="font-medium">Dachfenster</h2>
    {list.length > 0 && <ul>{list.map((r, i) => { const bad = check(scene, r).errors.length > 0; return <li key={r.id}>
      <button className="flex w-full cursor-pointer justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-panel" aria-label={`Dachfenster ${i + 1}`} onClick={() => onSelect(r.id)}>
        <span className="truncate">{i + 1}. {modelOf(r.spec).label}{bad && <span className="text-danger"> (ungültig)</span>}</span><span className="truncate text-muted">{roomOfWindow(scene, r)?.name ?? statusOf(plan, design, r.id)}</span></button></li>; })}</ul>}
    {list.length > 0 && <div className="flex flex-wrap">
      <button className="btn" onClick={() => all((r, l) => ({ open: modelOf(r.spec).hinge === "none" ? l.open : 1 }))}>Alle öffnen</button>
      <button className="btn" onClick={() => all(() => ({ open: 0 }))}>Alle schließen</button>
      <button className="btn" onClick={() => all((_, l) => ({ innerAt: l.inner === "none" ? 0 : 1, outerAt: l.outer === "none" ? 0 : 1 }))}>Sonnenschutz zu</button>
      <button className="btn" onClick={() => all(() => ({ innerAt: 0, outerAt: 0 }))}>Sonnenschutz auf</button>
      <button className="btn" onClick={() => all((r, l) => ["bedroom", "child", "guest"].includes(roomOfWindow(scene, r)?.fn ?? "") ? { inner: "blackout", innerAt: 1 } : l)}>Schlafräume verdunkeln</button>
      <button className="btn" onClick={() => all(() => ({ outer: "awning", outerAt: 0.8 }))}>Hitzeschutz</button>
    </div>}
    <div className="grid grid-cols-2 gap-2">
      <Choice label="Neues Fenster" value={model} list={choose(MODELS)} onChange={setModel} />
      <label className="block text-sm">Größe in cm<select className="field mt-1" value={size} onChange={(e) => setSize(e.target.value)}>{SIZES.map(([a, b]) => <option key={`${a}x${b}`} value={`${a}x${b}`}>{a} × {b}</option>)}</select></label>
    </div>
    <div className="flex flex-wrap gap-1">
      <button className="btn" aria-pressed={!!placing} onClick={() => onPlacing(placing ? null : { make: (s, roof, x, z) => !roof === !!MODELS[model].flat ? windowAt(s, roof, x, z, w, h, { model }) : null })}>Dachfenster hinzufügen</button>
      <button className="btn" onClick={propose}>Vorschlag machen</button>
      <select className="field" aria-label="Vorschlag für" value={target} onChange={(e) => setTarget(e.target.value)}><option value="">Vorschlag für die ganze Wohnung</option>{spots.map((r) => <option key={r.id} value={r.id}>Ein Fenster für: {r.name}</option>)}</select>
    </div>
    {placing && <p role="status" className="text-sm text-warn">{MODELS[model].flat ? "Klicke auf die ebene Decke." : "Klicke auf eine Dachschräge."} Grün passt, Rot passt nicht.</p>}
    <Notes>Neue Fenster sind Planungsvorschläge dieser Variante. Sparren, Dämmung und Statik sind nicht bekannt: Ein Fachplaner muss jede neue Öffnung prüfen.</Notes>
    {changes.length > 0 && onConfirm && <div>
      {sure ? <><p className="text-sm text-warn">Das ändert den bestätigten Grundriss für alle Varianten.</p><button className="btn btn-primary" onClick={() => { setSure(false); onConfirm(); }}>Ja, in den Grundriss übernehmen</button><button className="btn" onClick={() => setSure(false)}>Abbrechen</button></>
        : <button className="btn" onClick={() => setSure(true)}>Vorschläge in den Grundriss übernehmen</button>}</div>}
    {scene.sloped && <Choice label="Dach außen (vorläufig)" value={design.roof ?? "tile"} list={ROOFS} onChange={(roof) => onDesign({ ...design, roof })} />}

    <h2 className="font-medium">Tageslicht</h2>
    <label className="block text-sm">Anzeige<select className="field mt-1" value={extras.heat} onChange={(e) => onExtras({ ...extras, heat: e.target.value as Extras["heat"] })}><option value="">Aus</option>{Object.entries(HEATS).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</select></label>
    {extras.heat && <>
      <div className="flex items-center gap-2 text-sm">{HEATS[extras.heat][2]}<span aria-hidden className="h-3 flex-1 rounded-sm" style={{ background: `linear-gradient(to right, #${heatColor(0).getHexString()}, #${heatColor(1).getHexString()})` }} />{HEATS[extras.heat][3]}</div>
      <table className="w-full text-sm tabular-nums"><thead><tr className="text-right text-muted"><th scope="col" className="text-left font-normal">Raum</th><th scope="col" className="font-normal">Glas zu Boden</th><th scope="col" className="font-normal">dunkel</th></tr></thead>
        <tbody>{scene.rooms.filter((r) => !r.outdoor).map((r) => { const cells = skyGrid(scene, r, lit); return <tr key={r.id} className="text-right"><th scope="row" className="max-w-32 truncate text-left font-normal">{r.name}</th><td>{Math.round(glassShare(r, lit) * 100)} %</td><td>{Math.round(cells.filter((c) => c.v < 0.01).length / (cells.length || 1) * 100)} %</td></tr>; })}</tbody></table>
      {dazzled.map(({ item, hours }) => <p key={item.id} className="text-sm text-warn">{KINDS[item.kind].label} in {roomAt(scene.rooms, toWorld(scene, item).x, toWorld(scene, item).z)?.name}: etwa {m(hours)} h direkte Sonne am 21. des Monats, Blendung möglich.</p>)}
      <Notes>Vereinfachter Vergleich ohne Reflexionen, Nachbarhäuser und Licht aus anderen Räumen. Keine Lux-Werte, kein Nachweis. „Glas zu Boden“ berücksichtigt Glasart und Sonnenschutz.</Notes>
    </>}
  </section>;
}
const toRects = (scene: Scene, o: RoofOpening) => { const r = rectIn(scene, o); return r ? [r] : []; };

/** Everything about one window. Geometry goes into the plan of this variant, looks and states into its design. */
export function WindowPanel({ scene, plan, design, id, placing, onPlacing, onWindow, onLook, onDesign, onClose }: {
  scene: Scene; plan: Plan; design: Design; id: string; placing: Placing | null; onPlacing: (p: Placing | null) => void; onWindow: (o: PlannedWindow) => void; onLook: (c: Partial<Look>) => void; onDesign: (d: Design) => void; onClose: () => void;
}) {
  const r = skylights(scene).find((x) => x.id === id);
  if (!r) return null;
  const o = r.spec, f = frameOf(scene, r), l = design.looks?.[id] ?? DEFAULT_LOOK, model = modelOf(o), { errors, warnings } = check(scene, r), at = edges(f), s = scene.scale, cos = Math.cos(f.pitch);
  const status = statusOf(plan, design, id), open = freeOpening(scene, r, design.items, l.open);
  const set = (change: Partial<RoofOpening>) => onWindow({ ...o, ...change, source: "proposal", confidence: 0.5 });
  const resize = (w: number, h: number) => set({ width: w / s, depth: h * cos / s });
  const fits = Object.fromEntries(Object.entries(MODELS).filter(([, v]) => !!v.flat === !o.roof_id)), key = Object.keys(MODELS).find((k) => MODELS[k] === model)!;
  const plane = planeOf(scene, o.roof_id);
  const size = SIZES.find(([a, b]) => Math.abs(a / 100 - f.w) < 0.005 && Math.abs(b / 100 - f.h) < 0.005);
  return <section className="space-y-3">
    <div className="flex items-center"><h2 className="flex-1 font-medium">{model.label}{roomOfWindow(scene, r) && `, ${roomOfWindow(scene, r)!.name}`}</h2><button className="btn" onClick={onClose}>Fertig</button></div>
    <p className="text-sm">{status}. <span className="text-muted">Herstellerneutrales Planungsmodell.</span></p>
    {errors.map((t) => <p key={t} role="alert" className="text-sm text-danger">{t}</p>)}
    {warnings.map((t) => <p key={t} className="text-sm text-warn">{t}</p>)}
    {model.hint && <p className="text-sm text-warn">{model.hint}</p>}

    {model.hinge !== "none" && <><Percent key={`o${l.open}`} label="Geöffnet" value={l.open} onChange={(v) => onLook({ open: v })} />
      <div className="flex flex-wrap"><button className="btn" onClick={() => onLook({ open: l.open ? 0 : 1 })}>{l.open ? "Schließen" : "Öffnen"}</button><button className="btn" onClick={() => onLook({ open: 0.15 })}>Lüften</button></div>
      {open < l.open - 0.01 && <p className="text-sm text-warn">Öffnet nur bis {Math.round(open * 100)} %: Ein Möbel oder Balken ist im Weg.</p>}</>}
    <Choice label="Sonnenschutz innen" value={l.inner} list={INNER} onChange={(inner) => onLook({ inner, innerAt: inner === "none" ? 0 : l.innerAt || 1 })} />
    {l.inner !== "none" && <><Percent key={`i${l.innerAt}`} label="Innen geschlossen" value={l.innerAt} onChange={(v) => onLook({ innerAt: v })} /><Swatch label="Stofffarbe" value={l.fabric} onChange={(fabric) => onLook({ fabric })} /></>}
    <Choice label="Sonnenschutz außen" value={l.outer} list={OUTER} onChange={(outer) => onLook({ outer, outerAt: outer === "none" ? 0 : l.outerAt || 1 })} />
    {l.outer !== "none" && <Percent key={`a${l.outerAt}`} label="Außen geschlossen" value={l.outerAt} onChange={(v) => onLook({ outerAt: v })} />}

    <div className="grid grid-cols-2 gap-2">
      <Choice label="Rahmen" value={l.frame} list={FRAMES} onChange={(frame) => onLook({ frame })} />
      <Swatch label="Eigene Rahmenfarbe" value={/^#/.test(l.frame) ? l.frame : FRAMES[l.frame].color} onChange={(frame) => onLook({ frame })} />
      <Choice label="Außenabdeckung" value={l.cover} list={COVERS} onChange={(cover) => onLook({ cover })} />
      <Choice label="Glas" value={l.glass} list={GLASS} onChange={(glass) => onLook({ glass })} />
      <Choice label="Laibung" value={l.lining} list={{ bevel: { label: "Oben waagerecht, unten senkrecht" }, straight: { label: "Rechtwinklig" } }} onChange={(v) => onLook({ lining: v as Look["lining"] })} />
      <Swatch label="Farbe der Laibung" value={l.liningColor} onChange={(liningColor) => onLook({ liningColor })} />
    </div>

    <h3 className="text-sm font-medium">Bauart und Lage</h3>
    <Choice label="Fenstertyp" value={key} list={fits} onChange={(v) => set({ model: v })} />
    <label className="block text-sm">Größe in cm<select className="field mt-1" value={size ? size.join("x") : ""} onChange={(e) => { const [a, b] = e.target.value.split("x").map(Number); resize(a / 100, b / 100); }}>
      {!size && <option value="">Eigene Größe</option>}{SIZES.map(([a, b]) => <option key={`${a}x${b}`} value={`${a}x${b}`}>{a} × {b}</option>)}</select></label>
    <div className="grid grid-cols-2 gap-2">
      <Num label="Breite gesamt in m" value={f.w} min={0.3} max={12} onChange={(v) => resize(v, f.h)} /><Num label="Höhe gesamt in m" value={f.h} min={0.3} max={8} onChange={(v) => resize(f.w, v)} />
      <Num label="Flügel nebeneinander" value={o.cols ?? 1} min={1} max={4} step={1} onChange={(v) => { const c = Math.round(v); resizeUnits(c, o.rows ?? 1); }} /><Num label="Flügel übereinander" value={o.rows ?? 1} min={1} max={3} step={1} onChange={(v) => resizeUnits(o.cols ?? 1, Math.round(v))} />
      <Num label="Abstand der Flügel in m" value={o.gap ?? 0.1} min={0} max={2} onChange={(gap) => set({ gap })} />
      <Choice label="Zusatzelement" value={o.extension ?? "none"} list={{ none: { label: "Keines" }, ...(o.roof_id ? { vertical: { label: "Senkrecht im Kniestock" } } : {}), ...((o.rows ?? 1) > 1 ? { below: { label: "Untere Reihe fest" }, above: { label: "Obere Reihe fest" } } : {}) }} onChange={(v) => set({ extension: v as RoofOpening["extension"] })} />
    </div>
    <div className="flex flex-wrap">
      <button className="btn" aria-pressed={!!placing} onClick={() => onPlacing(placing ? null : { make: (sc, roof, x, z) => !roof === !o.roof_id ? windowAt(sc, roof, x, z, f.w, f.h, { model: key, cols: o.cols, rows: o.rows, gap: o.gap, extension: o.extension, id: o.id, height: 0 }) : null })}>Verschieben per Klick</button>
      {([["←", -0.1, 0], ["→", 0.1, 0], ["↑", 0, 0.1], ["↓", 0, -0.1]] as const).map(([t, a, b]) => <button key={t} className="btn" aria-label={`Fenster verschieben ${t}`} onClick={() => set({ offset: o.offset + a / s, start: o.start + b / s })}>{t}</button>)}
      <button className="btn" onClick={() => { const c = [(r.corners[0][0] + r.corners[2][0]) / 2, (r.corners[0][1] + r.corners[2][1]) / 2], t: Pt = plane ? plane.t : [1, 0], d = f.w + 0.2; onWindow(windowAt(scene, o.roof_id, c[0] + t[0] * d, c[1] + t[1] * d, f.w, f.h, { model: key, cols: o.cols, rows: o.rows, gap: o.gap, extension: o.extension })); }}>Duplizieren</button>
      <button className="btn text-danger" onClick={() => status === "Planungsvorschlag" ? onDesign({ ...design, windows: design.windows!.filter((x) => x.id !== id) }) : onWindow({ ...o, removed: true })}>Entfernen</button>
      {status === "Änderung vorgeschlagen" && <button className="btn" onClick={() => onDesign({ ...design, windows: design.windows!.filter((x) => x.id !== id) })}>Zurück zum Bestand</button>}
    </div>
    <dl className="grid grid-cols-2 gap-x-2 text-sm"><dt className="text-muted">Unterkante</dt><dd>{m(at.bottom)} m</dd><dt className="text-muted">Oberkante</dt><dd>{m(at.top)} m</dd><dt className="text-muted">Dachneigung</dt><dd>{Math.round(f.pitch * 180 / Math.PI)}°</dd>
      {plane && <><dt className="text-muted">Vom Kniestock</dt><dd>{m(r.up[0] / cos)} m</dd></>}<dt className="text-muted">Glasfläche</dt><dd>{m(glassArea(r, f))} m²</dd><dt className="text-muted">Öffnung im Dach</dt><dd>{m(f.w)} × {m(f.h)} m</dd><dt className="text-muted">Herkunft</dt><dd>{{ plan: "aus dem PDF", user: "eingezeichnet", proposal: "Vorschlag" }[o.source ?? "user"]}</dd></dl>
    {placing && <p role="status" className="text-sm text-warn">Klicke auf die neue Stelle. Grün passt, Rot passt nicht.</p>}
    <Notes>„Breite“ und „Höhe“ sind das Außenmaß. Es entspricht hier der Öffnung. Das genaue Rohbaumaß nennt der Hersteller.</Notes>
  </section>;

  /** More sashes of the same size. */
  function resizeUnits(cols: number, rows: number) {
    const gap = o.gap ?? 0.1, c0 = o.cols ?? 1, r0 = o.rows ?? 1, w = (f.w - gap * (c0 - 1)) / c0, h = (f.h - gap * (r0 - 1)) / r0;
    set({ cols, rows, width: (w * cols + gap * (cols - 1)) / s, depth: (h * rows + gap * (rows - 1)) * cos / s, ...(rows < 2 && (o.extension === "below" || o.extension === "above") ? { extension: "none" } : {}) });
  }
}
