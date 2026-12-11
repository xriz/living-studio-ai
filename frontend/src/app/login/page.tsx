"use client";
import { useState, useSyncExternalStore } from "react";
import { send } from "@/lib/plan";

export default function Login() {
  // The button waits for the scripts. Without them the browser would send the form itself and only reload the page.
  const ready = useSyncExternalStore(() => () => {}, () => true, () => false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const password = new FormData(e.currentTarget).get("password");
    setBusy(true);
    setError("");
    try {
      await send("POST", "/login", { password });
      window.location.replace("/");
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-sm px-5 py-20">
      <p className="text-sm text-muted">Living Studio</p>
      <h1 className="mt-3 text-2xl font-medium">Anmelden</h1>
      <form method="post" onSubmit={submit} className="mt-6 space-y-4">
        <label className="block text-sm">Passwort
          <input name="password" type="password" autoComplete="current-password" required autoFocus className="field mt-1" />
        </label>
        {error && <p role="alert" className="text-danger">{error}</p>}
        <button className="btn btn-primary w-full" disabled={busy || !ready}>{busy ? "Wird angemeldet…" : "Anmelden"}</button>
      </form>
    </main>
  );
}
