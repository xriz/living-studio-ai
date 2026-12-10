import { useState } from "react";

export function useHistory<T>(initial: T | (() => T)) {
  const [h, setH] = useState(() => ({ past: [] as T[], now: initial instanceof Function ? initial() : initial, future: [] as T[] }));
  return {
    ...h,
    push: (next: T) => setH((h) => ({ past: [...h.past.slice(-99), h.now], now: next, future: [] })),
    undo: () => setH((h) => h.past.length ? { past: h.past.slice(0, -1), now: h.past[h.past.length - 1], future: [h.now, ...h.future] } : h),
    redo: () => setH((h) => h.future.length ? { past: [...h.past, h.now], now: h.future[0], future: h.future.slice(1) } : h),
  };
}
