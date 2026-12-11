"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import Editor from "@/components/Editor";
import { keepIds, withZones } from "@/lib/zones";
import { api, send, type Plan, type Project } from "@/lib/plan";

export default function ProjectPage() {
  const { id } = useParams<{ id: string }>();
  const [project, setProject] = useState<Project | null>(null);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [choose, setChoose] = useState(false);
  const [error, setError] = useState("");

  const reload = useCallback(() => api<Project>(`/projects/${id}`).then((p) => {
    setProject(p);
    setPage(p.plan?.page ?? 0);
  }, (e) => setError(e.message)), [id]);
  useEffect(() => { reload(); }, [reload]);

  async function analyze() {
    if (!project) return;
    setBusy(true);
    setError("");
    try {
      const plan = keepIds(project.plan, withZones(await api<Plan>(`/projects/${id}/analyze?page=${page}`, { method: "POST" })));
      const { revision } = await send<{ revision: number }>("PUT", `/projects/${id}/plan`, { revision: project.revision, plan });
      setProject({ ...project, plan, revision });
      setChoose(false);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  if (project?.plan && !choose)
    return <Editor key={project.revision} project={project} initial={project.plan}
      onReanalyze={async () => { await reload(); setChoose(true); }} />;

  return (
    <main className="mx-auto w-full max-w-4xl px-5 py-8">
      <Link href="/" className="text-sm text-muted hover:text-accent">Alle Projekte</Link>
      {error && <p role="alert" className="mt-4 text-danger">{error}</p>}
      {!project && !error && <p className="mt-4 text-muted">Wird geladen…</p>}
      {project && <>
        <h1 className="mt-3 text-2xl font-medium">{project.name}</h1>
        <div className="mt-5 flex flex-wrap items-center gap-2">
          {project.pages > 1 && <label>Seite{" "}
            <select className="field w-auto" value={page} disabled={busy} onChange={(e) => setPage(+e.target.value)}>
              {Array.from({ length: project.pages }, (_, i) => <option key={i} value={i}>{i + 1}</option>)}
            </select></label>}
          <button className="btn btn-primary" disabled={busy} onClick={analyze}>{busy ? "Wird analysiert…" : "Grundriss analysieren"}</button>
          {choose && <button className="btn" disabled={busy} onClick={() => setChoose(false)}>Abbrechen</button>}
        </div>
        {choose && <p className="mt-3 text-sm text-muted">Eine neue Analyse ersetzt deine bisherigen Korrekturen.</p>}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/api/projects/${id}/pages/${page}.png`} alt={`Grundriss, Seite ${page + 1}`} className="mt-5 w-full rounded-lg border border-line bg-white" />
      </>}
    </main>
  );
}
