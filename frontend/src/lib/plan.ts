export type Wall = { id: string; x1: number; y1: number; x2: number; y2: number; thickness: number; confidence: number };
export type Opening = {
  id: string; wall_id: string; kind: "door" | "window" | "opening"; offset: number; width: number;
  hinge: "start" | "end"; swing: 1 | -1; confidence: number;
};
export type Room = { id: string; name: string; function: string; polygon: [number, number][]; confidence: number };
export type Fixture = { id: string; kind: string; x: number; y: number; width: number; height: number };
/** Geometry is in PDF points (origin top-left, y down). Metres = points * m_per_pt. */
export type Plan = {
  page: number; width: number; height: number; source: "vector" | "scan"; m_per_pt: number | null;
  scale_source: "text" | "dimension" | "area" | "reference" | null; ceiling_height: number; ceiling_assumed: boolean;
  walls: Wall[]; openings: Opening[]; rooms: Room[]; fixtures: Fixture[]; warnings: string[]; confirmed: boolean;
};
export type Project = { id: string; name: string; pages: number; plan: Plan | null; revision: number };

export const OPENINGS = { door: "Tür", window: "Fenster", opening: "Öffnung" } as const;
export const FIXTURES: Record<string, string> = {
  radiator: "Heizkörper", shaft: "Schacht", sanitary: "Sanitäranschluss", kitchen: "Küchenanschluss",
  stairs: "Treppe", column: "Stütze",
};
export const FUNCTIONS: Record<string, string> = {
  unknown: "Nicht zugewiesen", living: "Wohnen", bedroom: "Schlafen", kitchen: "Küche", bathroom: "Bad / WC",
  hall: "Flur", office: "Arbeiten", child: "Kind", guest: "Gast", dining: "Essen", storage: "Abstellraum",
  balcony: "Balkon", terrace: "Terrasse",
};

export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

export function area(p: [number, number][]) {
  return Math.abs(p.reduce((s, [x, y], i) => {
    const [a, b] = p[(i + 1) % p.length];
    return s + x * b - a * y;
  }, 0)) / 2;
}

export function contains(p: [number, number][], x: number, y: number) {
  let inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i], [xj, yj] = p[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export const centre = (p: [number, number][]): [number, number] => [
  p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let r: Response;
  try {
    r = await fetch("/api" + path, init);
  } catch {
    throw new Error("Der Server ist nicht erreichbar");
  }
  // Only when loading: leaving the page while saving would lose the changes.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- no router outside of components
  if (r.status === 401 && !init?.method) window.location.assign("/login");
  if (!r.ok) {
    const detail = (await r.json().catch(() => null))?.detail;
    throw new Error(Array.isArray(detail) ? detail.map((d) => d.msg.replace("Value error, ", "")).join(", ")
      : detail ?? `Serverfehler ${r.status}`);
  }
  return r.status === 204 ? (undefined as T) : r.json();
}

export const send = <T,>(method: string, path: string, body: unknown) =>
  api<T>(path, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
