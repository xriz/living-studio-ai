"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api, type Project } from "@/lib/plan";

const Studio = dynamic(() => import("@/components/Studio"), { ssr: false, loading: () => <p className="p-5 text-muted">3D-Ansicht wird geladen…</p> });

export default function Project3D() {
  const { id } = useParams<{ id: string }>();
  const [project, setProject] = useState<Project | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { api<Project>(`/projects/${id}`).then(setProject, (e) => setError(e.message)); }, [id]);

  if (project?.plan?.confirmed) return <Studio id={id} name={project.name} plan={project.plan} back={`/project/${id}`} />;
  return <main className="space-y-3 p-5">
    {error ? <p role="alert" className="text-danger">{error}</p>
      : <p className="text-muted">{project ? "Der Grundriss ist noch nicht bestätigt." : "Wird geladen…"}</p>}
    <Link href={project ? `/project/${id}` : "/"} className="text-accent">{project ? "Grundriss prüfen" : "Alle Projekte"}</Link>
  </main>;
}
