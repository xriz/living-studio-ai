"use client";
import dynamic from "next/dynamic";
import { loadBook, saveBook, type Book } from "@/lib/design";
import { SAMPLE } from "@/lib/sample";

const Studio = dynamic(() => import("@/components/Studio"), { ssr: false, loading: () => <p className="p-5 text-muted">3D-Ansicht wird geladen…</p> });

const load = () => loadBook("demo"), save = (b: Book) => saveBook("demo", b);

export default function Demo() {
  return <Studio id="demo" name="Beispielwohnung" plan={SAMPLE} load={load} save={save} back="/" sample />;
}
