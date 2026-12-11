"use client";
import dynamic from "next/dynamic";
import { loadBook, saveBook, type Book } from "@/lib/design";
import { ATTIC } from "@/lib/sample";

const Studio = dynamic(() => import("@/components/Studio"), { ssr: false, loading: () => <p className="p-5 text-muted">3D-Ansicht wird geladen…</p> });

const load = () => loadBook("demo-dach"), save = (b: Book) => saveBook("demo-dach", b);

export default function AtticDemo() {
  return <Studio id="demo-dach" name="Beispiel Dachgeschoss" plan={ATTIC} load={load} save={save} back="/" sample />;
}
