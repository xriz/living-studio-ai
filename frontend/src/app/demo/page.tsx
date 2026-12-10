"use client";
import dynamic from "next/dynamic";
import { SAMPLE } from "@/lib/sample";

const Studio = dynamic(() => import("@/components/Studio"), { ssr: false, loading: () => <p className="p-5 text-muted">3D-Ansicht wird geladen…</p> });

export default function Demo() {
  return <Studio id="demo" name="Beispielwohnung" plan={SAMPLE} back="/" sample />;
}
