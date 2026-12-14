import type { ThreeEvent } from "@react-three/fiber";
import { BufferGeometry, Float32BufferAttribute, ShapeUtils, Vector2 } from "three";
import type { Pt } from "@/lib/roof";

/** A drag that ends over an object is not a click on it. */
export const clicked = (e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); return e.delta < 5; };

/** A flat shape seen from above, lifted to the height that `y` gives. Texture coordinates are metres on the surface itself. */
export function surface(polygon: Pt[], holes: Pt[][], y: (x: number, z: number) => number, f: [number, number, number]) {
  const rings = [polygon, ...holes].map((r, i) => {
    const v = r.map(([x, z]) => new Vector2(x, z));
    return ShapeUtils.isClockWise(v) === (i > 0) ? v : v.reverse();
  });
  const steep = Math.hypot(f[0], f[1]), dx = steep ? f[0] / steep : 0, dz = steep ? f[1] / steep : 1, stretch = Math.hypot(1, steep);
  const all = rings.flat(), g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(all.flatMap((p) => [p.x, y(p.x, p.y), p.y]), 3));
  g.setAttribute("uv", new Float32BufferAttribute(all.flatMap((p) => [p.x * dz - p.y * dx, (p.x * dx + p.y * dz) * stretch]), 2));
  g.setIndex(ShapeUtils.triangulateShape(rings[0], rings.slice(1)).flat());
  g.computeVertexNormals();
  return g;
}
/** Four corners in order. */
export function quads(list: [number, number, number][][]) {
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(list.flat(2), 3));
  g.setIndex(list.flatMap((_, i) => [0, 1, 2, 0, 2, 3].map((k) => i * 4 + k)));
  g.computeVertexNormals();
  return g;
}
