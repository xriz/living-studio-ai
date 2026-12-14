/** Month 1 to 12, clock time in hours, `north` as degrees clockwise from the top of the plan. */
export type Light = { month: number; hour: number; north: number; lamps: boolean; /** Rooms and zones whose lamps stay off. */ off: string[];
  /** Degrees. Only for the sun, never sent anywhere. */ lat: number; lon: number; cloudy: boolean; /** Invented surroundings. */ around: keyof typeof AROUND };
export const AROUND = { none: "Keine", trees: "Bäume", city: "Häuser" } as const;
export const DEFAULT_LIGHT: Light = { month: 6, hour: 10, north: 0, lamps: false, off: [], lat: 51, lon: 10, cloudy: false, around: "none" };

/** `sun` is the edge of the sun's shadow map, `lamps` how many lamps cast shadows. */
export const QUALITY = {
  low: { label: "Niedrig", dpr: 1, sun: 0, lamps: 0 },
  medium: { label: "Mittel", dpr: 2, sun: 2048, lamps: 0 },
  high: { label: "Hoch", dpr: 2, sun: 4096, lamps: 4 },
} as const;
export type Quality = keyof typeof QUALITY;

/** Direction to the sun in the 3D world (y is up), on the 21st of the month. */
export function sunAt({ month, hour, north, lat, lon }: Light): [number, number, number] {
  const LATITUDE = lat * Math.PI / 180;
  const day = 30.4 * (month - 1) + 21, tilt = 23.44 * Math.PI / 180 * Math.sin(2 * Math.PI * (284 + day) / 365);
  const summertime = month >= 4 && month <= 10 ? 1 : 0;
  const turn = (hour - summertime - 1 + lon / 15 - 12) * Math.PI / 12;
  const east = -Math.cos(tilt) * Math.sin(turn);
  const toNorth = Math.sin(tilt) * Math.cos(LATITUDE) - Math.cos(tilt) * Math.cos(turn) * Math.sin(LATITUDE);
  const up = Math.sin(LATITUDE) * Math.sin(tilt) + Math.cos(LATITUDE) * Math.cos(tilt) * Math.cos(turn);
  const n = north * Math.PI / 180;
  return [east * Math.cos(n) + toNorth * Math.sin(n), up, east * Math.sin(n) - toNorth * Math.cos(n)];
}

export function loadLight(id: string): Light {
  try {
    const v = JSON.parse(localStorage.getItem(`light:${id}`) ?? "{}");
    const num = (x: unknown, min: number, max: number, other: number) => typeof x === "number" && x >= min && x <= max ? x : other;
    return {
      month: Math.round(num(v.month, 1, 12, DEFAULT_LIGHT.month)), hour: num(v.hour, 0, 24, DEFAULT_LIGHT.hour),
      north: num(v.north, 0, 359, DEFAULT_LIGHT.north), lamps: v.lamps === true, lat: num(v.lat, 35, 70, DEFAULT_LIGHT.lat), lon: num(v.lon, -10, 30, DEFAULT_LIGHT.lon), cloudy: v.cloudy === true, around: Object.hasOwn(AROUND, String(v.around)) ? v.around : "none", off: Array.isArray(v.off) ? v.off.filter((x: unknown) => typeof x === "string") : [],
    };
  } catch {
    return DEFAULT_LIGHT;
  }
}
export function loadQuality(): Quality {
  try {
    const v = localStorage.getItem("quality") ?? "";
    return Object.hasOwn(QUALITY, v) ? v as Quality : "medium";
  } catch {
    return "medium";
  }
}
/** A view setting, not worth a warning when the browser refuses to store it. */
export function remember(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* see above */ }
}
