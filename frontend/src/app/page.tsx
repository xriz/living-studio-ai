"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, send, type Project } from "@/lib/plan";

type Row = { id: string; name: string; updated_at: string; confirmed: boolean | null };

export default function Home() {
  const router = useRouter();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [error, setError] = useState("");
  const [login, setLogin] = useState(false);

  const load = () => api<Row[]>("/projects").then(setRows, (e) => setError(e.message));
  useEffect(() => {
    load();
    api<{ login: boolean }>("/session").then((s) => setLogin(s.login), () => {});
  }, []);

  async function upload(file?: File) {
    if (!file || busy) return;
    setBusy(true);
    setError("");
    try {
      const body = new FormData();
      body.append("file", file);
      const p = await api<Project>("/projects", { method: "POST", body });
      router.push(`/project/${p.id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  async function act(fn: () => Promise<unknown>) {
    setError("");
    try { await fn(); await load(); } catch (e) { setError((e as Error).message); }
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-12 sm:py-20">
      <div className="flex min-h-9 items-center justify-between">
        <p className="text-sm text-muted">Living Studio</p>
        {login && <button className="btn" onClick={() => act(() => api("/logout", { method: "POST" }))}>Abmelden</button>}
      </div>
      <h1 className="mt-3 text-4xl font-medium tracking-tight text-balance sm:text-5xl">Vom Grundriss zur Wohnung</h1>
      <p className="mt-4 max-w-prose text-muted">Lade einen Grundriss als PDF hoch. Wände, Türen, Fenster und Räume werden erkannt, du prüfst und korrigierst sie und gehst dann in 3D durch die Räume.</p>

      <label
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); upload(e.dataTransfer.files[0]); }}
        className={`mt-10 flex min-h-48 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed p-6 text-center focus-within:ring-2 focus-within:ring-accent ${over ? "border-accent bg-panel" : "border-line"}`}>
        <span className="font-medium">{busy ? "Wird hochgeladen…" : "PDF hierher ziehen oder auswählen"}</span>
        <span className="mt-1 text-sm text-muted">Bis 25 MB</span>
        <input type="file" accept="application/pdf,.pdf" className="sr-only" disabled={busy}
          onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      <p className="mt-4 text-sm text-muted">Noch kein Grundriss zur Hand? <Link href="/demo" className="text-accent underline underline-offset-4">Beispielwohnung in 3D ansehen</Link> oder <Link href="/demo/dach" className="text-accent underline underline-offset-4">ein Dachgeschoss mit offenem Wohnbereich</Link></p>
      {error && <p role="alert" className="mt-4 text-danger">{error}</p>}

      <h2 className="mt-14 text-lg font-medium">Projekte</h2>
      {rows?.length === 0 && <p className="mt-3 text-muted">Noch keine Projekte.</p>}
      <ul className="mt-3 divide-y divide-line border-y border-line empty:hidden">
        {rows?.map((r) => (
          <li key={r.id} className="flex items-center gap-2 py-3">
            <Link href={`/project/${r.id}`} className="min-w-0 flex-1 hover:text-accent">
              <span className="block truncate">{r.name}</span>
              <span className="block text-sm text-muted">
                {r.confirmed ? "Bestätigt" : r.confirmed === false ? "In Prüfung" : "Nicht analysiert"}, {new Date(r.updated_at).toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" })}
              </span>
            </Link>
            {r.confirmed && <Link href={`/project/${r.id}/3d`} className="btn">3D</Link>}
            <button className="btn" onClick={() => {
              const name = prompt("Neuer Name", r.name)?.trim();
              if (name) act(() => send("PATCH", `/projects/${r.id}`, { name }));
            }}>Umbenennen</button>
            <button className="btn" onClick={() => {
              if (confirm(`„${r.name}“ mit Original-PDF endgültig löschen?`)) act(() => api(`/projects/${r.id}`, { method: "DELETE" }));
            }}>Löschen</button>
          </li>
        ))}
      </ul>
    </main>
  );
}
