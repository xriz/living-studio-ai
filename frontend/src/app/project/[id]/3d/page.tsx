"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { loadBook, parseBook, saver, type Book } from "@/lib/design";
import { api, send, type Plan, type Project } from "@/lib/plan";

const Studio = dynamic(() => import("@/components/Studio"), { ssr: false, loading: () => <p className="p-5 text-muted">3D-Ansicht wird geladen…</p> });

export default function Project3D() {
  const { id } = useParams<{ id: string }>();
  const [project, setProject] = useState<Project | null>(null);
  const [error, setError] = useState("");
  const [designs, setDesigns] = useState<{ book: Book; save: (b: Book) => Promise<void> } | null>(null);
  useEffect(() => {
    Promise.all([api<Project>(`/projects/${id}`), api<{ revision: number; book: unknown }>(`/projects/${id}/designs`)]).then(([p, d]) => {
      // Designs made before they moved to the database are still in this browser.
      setDesigns({ book: d.book ? parseBook(d.book) : loadBook(id), save: saver(id, d.revision) });
      setProject(p);
    }).catch((e) => setError(e.message));
  }, [id]);

  const onPlan = async (plan: Plan) => {
    const { revision } = await send<{ revision: number }>("PUT", `/projects/${id}/plan`, { revision: project!.revision, plan });
    setProject({ ...project!, plan, revision });
  };
  if (project?.plan?.confirmed && designs) return <Studio onPlan={onPlan} id={id} name={project.name} plan={project.plan} load={() => designs.book} save={designs.save} back={`/project/${id}`} />;
  return <main className="space-y-3 p-5">
    {error ? <p role="alert" className="text-danger">{error}</p>
      : <p className="text-muted">{project ? "Der Grundriss ist noch nicht bestätigt." : "Wird geladen…"}</p>}
    <Link href={project ? `/project/${id}` : "/"} className="text-accent">{project ? "Grundriss prüfen" : "Alle Projekte"}</Link>
  </main>;
}
