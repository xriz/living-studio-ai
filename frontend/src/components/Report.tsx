"use client";
import { useMemo } from "react";
import Num from "@/components/Num";
import { costs, csv, rowSum, sizes, total } from "@/lib/costs";
import { defaultFloor, FLOORS, type Book } from "@/lib/design";
import { download } from "@/lib/download";
import type { Plan } from "@/lib/plan";
import { livingSpace } from "@/lib/roof";
import type { Scene } from "@/lib/scene";

const euro = (v: number) => v.toLocaleString("de-DE", { style: "currency", currency: "EUR" });
const num = (v: number) => v.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function Report({ scene, plan, name, sample, book, image, onBook, onClose }: {
  scene: Scene; plan: Plan; name: string; sample: boolean; book: Book; image: string; onBook: (b: Book) => void; onClose: () => void;
}) {
  const variant = book.variants.find((v) => v.id === book.active)!, design = variant.design;
  const lists = useMemo(() => book.variants.map((v) => ({ v, rows: costs(scene, v.design, book.prices) })), [scene, book]);
  const rows = lists.find((l) => l.v === variant)!.rows, rooms = useMemo(() => scene.rooms.map((r) => ({ r, s: sizes(scene, design, r.id) })), [scene, design]);

  return <main className="mx-auto max-w-4xl space-y-6 p-4">
    <div className="flex flex-wrap items-center gap-2 print:hidden">
      <button className="btn" onClick={onClose}>← Zurück zur 3D-Ansicht</button>
      <span className="flex-1" />
      <button className="btn" onClick={() => download(new Blob([csv(rows)], { type: "text/csv" }), `${name} ${variant.name} Kosten`, "csv")}>Tabelle (CSV)</button>
      <button className="btn btn-primary" onClick={() => window.print()}>Drucken oder als PDF speichern</button>
    </div>
    <header>
      <h1 className="text-2xl font-medium">{name}</h1>
      <p className="text-muted">{variant.name}, {new Date().toLocaleDateString("de-DE")}{sample && <span className="text-warn">, Beispieldaten</span>}</p>
    </header>
    {/* eslint-disable-next-line @next/next/no-img-element -- a picture made in this browser */}
    {image && <img src={image} alt={`3D-Ansicht, ${variant.name}`} className="max-h-[60vh] w-full rounded-md object-cover" />}

    <section>
      <h2 className="mb-2 font-medium">Räume</h2>
      <div className="overflow-x-auto"><table className="w-full text-sm tabular-nums">
        <thead><tr className="border-b border-line text-right text-muted"><th scope="col" className="py-1 text-left font-normal">Raum</th><th scope="col" className="text-left font-normal">Boden</th><th scope="col" className="font-normal">Fläche</th>{scene.sloped && <th scope="col" className="font-normal">Wohnfläche*</th>}<th scope="col" className="font-normal">Wände</th><th scope="col" className="font-normal">Fußleisten</th></tr></thead>
        <tbody>{rooms.map(({ r, s }) => <tr key={r.id} className="border-b border-line text-right"><th scope="row" className="py-1 text-left font-normal">{r.name}</th>
          <td className="text-left">{FLOORS[design.floors[r.id] ?? defaultFloor(r)].label}</td><td>{num(r.area)} m²</td>{scene.sloped && <td>{num(livingSpace(r))} m²</td>}<td>{r.outdoor ? "–" : `${num(s.wall)} m²`}</td><td>{r.outdoor ? "–" : `${num(s.skirting)} m`}</td></tr>)}</tbody>
      </table></div>
      {scene.sloped && <p className="mt-2 text-sm text-muted">* Nach der Wohnflächenverordnung, nicht amtlich geprüft: ab 2 m Höhe ganz, ab 1 m halb, Balkone zu einem Viertel.</p>}
    </section>

    <section className="print:break-before-page">
      <h2 className="mb-2 font-medium">Kosten</h2>
      <p className="mb-2 text-sm text-warn">Die vorgegebenen Preise sind frei geschätzt. Bitte trage deine eigenen ein. Nur Material, ohne Verschnitt, Arbeit und Lieferung.</p>
      <div className="overflow-x-auto"><table className="w-full text-sm tabular-nums">
        <thead><tr className="border-b border-line text-right text-muted"><th scope="col" className="py-1 text-left font-normal">Position</th><th scope="col" className="font-normal">Menge</th><th scope="col" className="w-32 pl-3 font-normal">Preis in €</th><th scope="col" className="pl-3 font-normal">Summe</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.key} className="border-b border-line text-right"><th scope="row" className="py-1 text-left font-normal">{r.label}</th><td>{r.unit === "Stück" ? r.amount : num(r.amount)} {r.unit}</td>
          <td className="pl-3"><Num label={`Preis für ${r.label} je ${r.unit}`} bare value={r.price} min={0} max={1e6} onChange={(v) => onBook({ ...book, prices: { ...book.prices, [r.key]: v } })} /></td>
          <td className="pl-3 whitespace-nowrap">{euro(rowSum(r))}</td></tr>)}</tbody>
        <tfoot><tr className="text-right font-medium"><th scope="row" colSpan={3} className="py-2 text-left font-medium">Gesamt</th><td data-testid="total">{euro(total(rows))}</td></tr></tfoot>
      </table></div>
    </section>

    {lists.length > 1 && <section className="break-inside-avoid">
      <h2 className="mb-2 font-medium">Varianten im Vergleich</h2>
      <ul>{lists.map(({ v, rows }) => <li key={v.id} className={`flex justify-between gap-2 border-b border-line py-1 text-sm ${v === variant ? "font-medium" : ""}`}><span>{v.name}</span><span className="tabular-nums">{euro(total(rows))}</span></li>)}</ul>
    </section>}
    <p className="text-sm text-muted">Alle Maße stammen aus dem Grundriss. Tür- und Fensterhöhen{plan.ceiling_assumed ? " sowie die Deckenhöhe" : ""} sind angenommen. Möbel, die schon da sind, kannst du mit dem Preis 0 herausrechnen.</p>
  </main>;
}
