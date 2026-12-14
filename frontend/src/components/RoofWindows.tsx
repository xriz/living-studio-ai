import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { BoxGeometry, BufferGeometry, CanvasTexture, Color, DoubleSide, Float32BufferAttribute, Group, MathUtils, Matrix4, Object3D, RepeatWrapping, SphereGeometry, SRGBColorSpace, Vector3 } from "three";
import { clicked, quads, surface } from "@/components/shapes";
import { ROOFS } from "@/lib/design";
import { sunAt, type Light } from "@/lib/light";
import type { RoofOpening } from "@/lib/plan";
import { ceilingCells, cheeks, cutOut, heightOf, heights, sidesOf, type Pt, type Rect } from "@/lib/roof";
import { OUTSIDE, type Scene } from "@/lib/scene";
import { check, COVERS, FRAME, FRAMES, frameOf, GLASS, grid, GRID, hole, INNER, modelOf, OUTER, place, rectIn, ROOF, skyGrid, skylights, sunThrough, surface as finish, units, type Frame, type Look, type Port } from "@/lib/skylight";

export type Placing = { make: (scene: Scene, roof: string, x: number, z: number) => RoofOpening | null };
type V3 = [number, number, number];
const BOX = new BoxGeometry(1, 1, 1);
const DOME = new SphereGeometry(1, 24, 12, 0, 2 * Math.PI, 0, Math.PI / 2);

const basis = (f: Frame) => new Matrix4().makeBasis(new Vector3(...f.X), new Vector3(...f.Y), new Vector3(...f.Z)).setPosition(...f.o);
function Bar({ at, size, shadow = true, turn = 0, children }: { at: V3; size: V3; shadow?: boolean; turn?: number; children: ReactNode }) {
  return <mesh geometry={BOX} position={at} scale={size} rotation-x={turn} castShadow={shadow} receiveShadow={shadow}>{children}</mesh>;
}
const Finish = ({ list, v, glow = 0 }: { list: typeof FRAMES; v: string; glow?: number }) => {
  const s = finish(list, v);
  return <meshStandardMaterial color={s.color} metalness={s.metal ?? 0} roughness={s.rough} emissive="#17664f" emissiveIntensity={glow} />;
};
/** Four bars around a rectangle in the plane of the window. */
function Ring({ x, y, w, h, z, depth, bar, children }: { x: number; y: number; w: number; h: number; z: number; depth: number; bar: number; children: ReactNode }) {
  return <>
    {[-1, 1].map((k) => <Bar key={k} at={[x, y + k * (h - bar) / 2, z]} size={[w, bar, depth]}>{children}</Bar>)}
    {[-1, 1].map((k) => <Bar key={k} at={[x + k * (w - bar) / 2, y, z]} size={[bar, h - 2 * bar, depth]}>{children}</Bar>)}
  </>;
}

type Hinge = { axis: V3; turn: "x" | "y"; angle: number };
/** A sash turns around its hinge towards `angle`, not at once. */
function Sash({ hinge, u, look, glow, dome, grip, onToggle }: { hinge: Hinge; u: { x: number; y: number; w: number; h: number }; look: Look; glow: number; dome?: boolean; grip: number; onToggle?: () => void }) {
  const ref = useRef<Group>(null), now = useRef(hinge.angle);
  useFrame(({ invalidate }, dt) => {
    const to = hinge.angle, d = to - now.current;
    if (Math.abs(d) > 1e-4) { now.current += Math.sign(d) * Math.min(Math.abs(d), Math.min(dt, 0.05) * 0.9); invalidate(); }
    ref.current!.rotation[hinge.turn] = now.current;
  });
  const g = GLASS[look.glass], w = u.w - 2 * FRAME, h = u.h - 2 * FRAME, bar = 0.05;
  const [ax, ay] = hinge.axis;
  return <group position={[u.x + ax, u.y + ay, ROOF]}><group ref={ref}><group position={[-u.x - ax, -u.y - ay, 0]}>
    {dome ? <mesh geometry={DOME} position={[u.x, u.y, 0]} rotation-x={Math.PI / 2} scale={[w / 2, 0.22, h / 2]}><meshStandardMaterial color={g.color} transparent opacity={g.opacity + 0.2} roughness={g.rough} side={DoubleSide} /></mesh> : <>
      <Ring x={u.x} y={u.y} w={w} h={h} z={-0.02} depth={0.06} bar={bar}><Finish list={FRAMES} v={look.frame} glow={glow} /></Ring>
      <mesh geometry={BOX} position={[u.x, u.y, -0.01]} scale={[w - 2 * bar, h - 2 * bar, 0.024]}><meshStandardMaterial color={g.color} transparent opacity={g.opacity} roughness={g.rough} /></mesh>
    </>}
    {onToggle && <mesh geometry={BOX} position={[u.x, u.y + grip * (h / 2 - bar / 2), -0.08]} scale={[0.16, 0.03, 0.05]} onClick={(e) => { if (clicked(e)) onToggle(); }}><meshStandardMaterial color="#9aa0a4" metalness={0.8} roughness={0.35} /></mesh>}
  </group></group></group>;
}

/** A blind or shutter that covers a share of the window, from the top. */
function Shade({ u, at, z, color, slats, light, see }: { u: { x: number; y: number; w: number; h: number }; at: number; z: number; color: string; slats?: boolean; light: number; see: boolean }) {
  const w = u.w - 2 * FRAME, h = u.h - 2 * FRAME, top = u.y + h / 2, n = slats ? Math.max(1, Math.round(h * at / 0.05)) : 1, each = h * at / n;
  return <>
    <Bar at={[u.x, top, z]} size={[w, 0.06, 0.06]}><meshStandardMaterial color={color} roughness={0.9} /></Bar>
    {at > 0 && Array.from({ length: n }, (_, i) => <Bar key={i} at={[u.x, top - each * (i + 0.5), z]} size={[w, slats ? 0.042 : each, 0.006]} turn={slats ? 0.5 : 0} shadow={slats || light < 0.45}>
      <meshStandardMaterial color={color} roughness={0.95} transparent={see} opacity={see ? 1 - light * 0.8 : 1} side={DoubleSide} /></Bar>)}
  </>;
}

/** From the hole in the ceiling to the window. `shape` is text, so that it is only built again when it changes. */
function Lining({ shape, color, glow }: { shape: string; color: string; glow: number }) {
  const geometry = useMemo(() => {
    const [w, h, a, b] = JSON.parse(shape) as number[];
    const inner: V3[] = [[-w / 2, a, 0], [w / 2, a, 0], [w / 2, b, 0], [-w / 2, b, 0]], outer: V3[] = [[-w / 2, -h / 2, ROOF], [w / 2, -h / 2, ROOF], [w / 2, h / 2, ROOF], [-w / 2, h / 2, ROOF]];
    return quads(inner.map((p, i) => [p, inner[(i + 1) % 4], outer[(i + 1) % 4], outer[i]]));
  }, [shape]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh geometry={geometry} castShadow receiveShadow><meshStandardMaterial color={color} side={DoubleSide} roughness={1} emissive="#17664f" emissiveIntensity={glow} /></mesh>;
}

/** One skylight with everything around it, in the plane of its roof. */
export function RoofWindow({ scene, rect, look, open, selected, solid, onSelect, onToggle }: { scene: Scene; rect: Rect; look: Look; open: number; selected: boolean; /** Can be clicked. */ solid: boolean; onSelect: () => void; onToggle: () => void }) {
  const f = frameOf(scene, rect), m = modelOf(rect.spec), glow = selected ? 0.35 : 0, all = units(rect, f), rad = m.max * Math.PI / 180;
  const [low, high] = hole(scene, rect, look.lining);
  const hinge = (u: typeof all[number]): Hinge => {
    const [w, h] = [u.w / 2 - FRAME, u.h / 2 - FRAME];
    switch (u.fixed ? "none" : m.hinge) {
      case "centre": return { axis: [0, 0, 0], turn: "x", angle: -rad * open };
      case "high": return { axis: [0, h / 2, 0], turn: "x", angle: -rad * open };
      case "top": return { axis: [0, h, 0], turn: "x", angle: -rad * open };
      case "side": return { axis: [-w, 0, 0], turn: "y", angle: -rad * open };
      default: return { axis: [0, 0, 0], turn: "x", angle: 0 };
    }
  };
  const grip = m.hinge === "centre" || m.hinge === "high" ? 1 : -1, toggle = m.hinge === "none" ? undefined : onToggle;
  return <group matrixAutoUpdate={false} matrix={basis(f)} dispose={null} onClick={solid ? (e) => { if (clicked(e)) onSelect(); } : undefined}>
    <Lining shape={JSON.stringify([f.w, f.h, low, high])} color={look.liningColor} glow={glow} />
    <Ring x={0} y={0} w={f.w + 0.2} h={f.h + 0.2} z={ROOF + 0.025} depth={0.05} bar={0.13}><Finish list={COVERS} v={look.cover} glow={glow} /></Ring>
    {/* Posts between the sashes of a combination. */}
    {all.length > 1 && all.map((u, i) => <group key={i}>
      {u.x + u.w / 2 < f.w / 2 - 0.01 && <Bar at={[u.x + u.w / 2 + (rect.spec.gap ?? 0.1) / 2, u.y, ROOF - 0.04]} size={[rect.spec.gap ?? 0.1, u.h, 0.12]}><Finish list={FRAMES} v={look.frame} /></Bar>}
      {u.y - u.h / 2 > -f.h / 2 + 0.01 && <Bar at={[0, u.y - u.h / 2 - (rect.spec.gap ?? 0.1) / 2, ROOF - 0.04]} size={[f.w, rect.spec.gap ?? 0.1, 0.12]}><Finish list={FRAMES} v={look.frame} /></Bar>}
    </group>)}
    {all.map((u, i) => {
      const half = m.hinge === "balcony" && !u.fixed ? [{ ...u, y: u.y + u.h / 4, h: u.h / 2 }, { ...u, y: u.y - u.h / 4, h: u.h / 2 }] : null, side = Math.PI / 2 - f.pitch;
      const tall = u.h / 2 - FRAME, rail = tall / Math.max(0.2, Math.tan(f.pitch));
      return <group key={i}>
        <Ring x={u.x} y={u.y} w={u.w} h={u.h} z={ROOF - 0.05} depth={0.12} bar={FRAME}><Finish list={FRAMES} v={look.frame} glow={glow} /></Ring>
        {half ? <>
          <Sash u={half[0]} hinge={{ axis: [0, half[0].h / 2 - FRAME, 0], turn: "x", angle: -rad * open }} look={look} glow={glow} grip={-1} onToggle={toggle} />
          <Sash u={half[1]} hinge={{ axis: [0, FRAME - half[1].h / 2, 0], turn: "x", angle: side * open }} look={look} glow={glow} grip={1} />
          {open > 0.7 && [-1, 1].flatMap((a) => [0.5, 1].map((k) => {
            const y = -u.h / 2 + FRAME + u.y + Math.sin(f.pitch) * tall * k + Math.cos(f.pitch) * rail * k / 2, z = ROOF + Math.cos(f.pitch) * tall * k - Math.sin(f.pitch) * rail * k / 2;
            return <Bar key={`${a}${k}`} at={[u.x + a * (u.w / 2 - FRAME), y, z]} size={[0.025, rail * k, 0.025]} turn={-f.pitch}><meshStandardMaterial color="#8d9297" metalness={0.8} roughness={0.35} /></Bar>;
          }))}
        </> : <Sash u={u} hinge={hinge(u)} look={look} glow={glow} dome={m.dome} grip={grip} onToggle={u.fixed ? undefined : toggle} />}
        {look.inner !== "none" && <Shade u={u} at={look.innerAt} z={ROOF - 0.14} color={look.fabric} light={INNER[look.inner].light} slats={INNER[look.inner].slats} see={look.inner !== "blackout" && !INNER[look.inner].slats} />}
        {look.outer !== "none" && <Shade u={u} at={look.outerAt} z={ROOF + 0.07} color={look.outer === "awning" ? "#4a4d50" : finish(COVERS, look.cover).color} light={OUTER[look.outer].light} slats={OUTER[look.outer].slats} see={look.outer === "awning"} />}
        {rect.spec.model === "solar" && <Bar at={[u.x, u.y + u.h / 2 + 0.03, ROOF + 0.055]} size={[u.w * 0.8, 0.1, 0.01]}><meshStandardMaterial color="#1b2740" roughness={0.2} metalness={0.4} /></Bar>}
      </group>;
    })}
  </group>;
}

/** Where a window would go, green or red. */
export function Ghost({ scene, o }: { scene: Scene; o: RoofOpening }) {
  const r = rectIn(scene, o);
  if (!r) return null;
  const f = frameOf(scene, r), ok = !check(scene, r).errors.length;
  return <group matrixAutoUpdate={false} matrix={basis(f)}>
    <mesh geometry={BOX} scale={[f.w, f.h, 0.1]} raycast={() => null} dispose={null}><meshBasicMaterial color={ok ? "#2f9e6b" : "#c8402f"} transparent opacity={0.55} depthTest={false} /></mesh>
  </group>;
}

const skins = new Map<string, CanvasTexture>();
function skinTexture(id: string) {
  let t = skins.get(id);
  if (!t) {
    const el = document.createElement("canvas"), c = el.getContext("2d")!, r = ROOFS[id], n = 256;
    el.width = el.height = n;
    c.fillStyle = r.color;
    c.fillRect(0, 0, n, n);
    c.fillStyle = r.dark;
    if (r.row) for (let k = 0; k < 2; k++) {
      c.fillRect(0, k * n / 2, n, n * 0.04);
      for (let i = 0; i < 2; i++) c.fillRect((i + k / 2) * n / 2, k * n / 2, n * 0.015, n / 2);
    } else for (let i = 0; i < 2; i++) c.fillRect(i * n / 2, 0, n * 0.04, n);
    t = new CanvasTexture(el);
    t.colorSpace = SRGBColorSpace;
    t.wrapS = t.wrapT = RepeatWrapping;
    t.repeat.set(1 / (2 * r.col), 1 / (2 * (r.row || 1)));
    t.anisotropy = 8;
    skins.set(id, t);
  }
  return t;
}
/** The roof from outside, above the known slopes only. Overhang, gutters and the real covering are not known. */
export function RoofSkin({ scene, material }: { scene: Scene; material: string }) {
  const key = JSON.stringify(skylights(scene).map((r) => r.spec));
  const built = useMemo(() => {
    const { planes } = scene.roofs, dormers = { planes, openings: scene.roofs.openings.filter((o) => o.kind === "dormer") };
    // Two slopes against each other meet in a ridge. A single one must not rise for ever.
    const paired = planes.some((p) => planes.some((q) => p.n[0] * q.n[0] + p.n[1] * q.n[1] < -0.9)), cap = paired ? 100 : scene.height;
    const lift = ROOF * Math.max(...planes.map((p) => Math.hypot(1, p.slope)));
    const holes = skylights(scene).filter((r) => r.roof || !paired).map((r) => { const f = frameOf(scene, r); return sidesOf([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]): Pt => { const p = place(f, a * f.w / 2, b * f.h / 2, ROOF); return [p[0], p[2]]; })); });
    const rooms = scene.rooms.filter((r) => !r.outdoor), walls = scene.pieces.filter((p) => p.y1 > 1.5 && p.rooms.some((id) => rooms.some((r) => r.id === id)));
    const shapes: Pt[][] = [...rooms.map((r) => r.polygon), ...walls.map((p) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]): Pt => {
      const u = a * p.length / 2, v = b * p.thickness / 2, c = Math.cos(p.angle), s = Math.sin(p.angle);
      return [p.x + u * c - v * s, p.z + u * s + v * c];
    }))];
    const skin = shapes.flatMap((shape) => ceilingCells(shape, cap, dormers).flatMap((c) => cutOut(c.polygon, holes).map((poly) => surface(poly, [], (x, z) => heightOf(c.f, x, z) + ROOF * Math.hypot(1, c.f[0], c.f[1]), c.f))));
    const top = (x: number, z: number) => { const h = scene.roofAt(x, z), dormer = h > Math.min(...planes.map((p) => heightOf(heights(p), x, z))) + 0.01; return Math.min(cap, h) + (dormer ? ROOF : lift) - 0.005; };
    const sides = walls.flatMap((p) => p.y1 < scene.height - 0.1 || !p.rooms.includes(OUTSIDE) ? [] : [-1, 1].map((k): V3[] => {
      const c = Math.cos(p.angle), s = Math.sin(p.angle);
      const [a, b] = [-1, 1].map((e) => { const u = e * (p.length / 2 - 0.002), v = k * p.thickness / 2; return [p.x + u * c - v * s, p.z + u * s + v * c]; });
      const low = ([x, z]: number[]) => Math.min(p.y1, scene.roofAt(x, z)) - 0.01;
      return [[a[0], low(a), a[1]], [b[0], low(b), b[1]], [b[0], top(b[0], b[1]), b[1]], [a[0], top(a[0], a[1]), a[1]]];
    }));
    const rim = rooms.flatMap((r) => cheeks(r.polygon, r.cells, dormers)).map((q): V3[] => [[q.p[0], Math.min(q.from, q.top), q.p[1]], [q.q[0], Math.min(q.to, q.top), q.q[1]], [q.q[0], q.top + ROOF, q.q[1]], [q.p[0], q.top + ROOF, q.p[1]]]);
    return { skin, sides: quads([...sides, ...rim]) };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key stands for the windows, everything else belongs to the building
  }, [key, scene.rooms]);
  useEffect(() => () => { built.skin.forEach((g) => g.dispose()); built.sides.dispose(); }, [built]);
  return <>
    {built.skin.map((g, i) => <mesh key={i} geometry={g} raycast={() => null} receiveShadow><meshStandardMaterial key={material} map={skinTexture(material)} metalness={ROOFS[material].metal ?? 0} roughness={0.8} side={DoubleSide} /></mesh>)}
    <mesh geometry={built.sides} raycast={() => null} receiveShadow><meshStandardMaterial color="#e4e1da" roughness={0.9} side={DoubleSide} /></mesh>
  </>;
}

/** Soft light of the sky that falls through the windows near the visitor. Always the same number of lamps, because another number rebuilds all materials. */
const PORTALS = 6;
export function SkyLight({ list, near, light }: { list: Port[]; near: string; light: Light }) {
  const get = useThree((s) => s.get), day = MathUtils.smoothstep(sunAt(light)[1], -0.1, 0.35);
  const targets = useMemo(() => Array.from({ length: PORTALS }, () => new Object3D()), []);
  const here = list.filter((p) => p.room === near).sort((a, b) => b.glass * b.light - a.glass * a.light).slice(0, PORTALS);
  useEffect(() => { get().invalidate(); }, [get, list, near]);
  return targets.map((t, i) => {
    const p = here[i], at: V3 = p ? place(p.f, 0, 0, p.depth) : [0, 0, 0], to: V3 = p ? place(p.f, 0, 0, -2) : [0, -1, 0];
    return <group key={i}><primitive object={t} position={to} /><spotLight target={t} position={at} angle={1.2} penumbra={1} distance={7} decay={2} color="#eaf2fb" intensity={p ? 5 * p.glass * p.light * day : 0} /></group>;
  });
}

/** Colours the floor by daylight. Relative values for comparison. */
export const HEATS = { sky: ["Himmelslicht", 0.06, "wenig", "viel"], sun: ["Sonne jetzt", 1, "Schatten", "Sonne"], hours: ["Sonnenstunden am Tag", 6, "0 h", "6 h und mehr"] } as const;
export const heatColor = (k: number) => new Color("#27406b").lerp(new Color("#e8c15a"), Math.min(1, Math.max(0, k)));
export function Heat({ scene, list, kind, light }: { scene: Scene; list: Port[]; kind: keyof typeof HEATS; light: Light }) {
  const g = useMemo(() => {
    const suns = kind === "sun" ? [sunAt(light)] : kind === "hours" ? Array.from({ length: 34 }, (_, i) => sunAt({ ...light, hour: 5 + i / 2 })) : [];
    const pos: number[] = [], col: number[] = [];
    for (const room of scene.rooms) if (!room.outdoor) {
      const mine = list.filter((p) => p.room === room.id);
      const cells = kind === "sky" ? skyGrid(scene, room, mine) : grid(room, (x, z) => suns.filter((s) => mine.some((p) => p.light > 0.05 && sunThrough(p, [x, 0.02, z], s))).length * (kind === "hours" ? 0.5 : 1));
      for (const c of cells) {
        const e = GRID / 2 * 0.96, color = heatColor(c.v / HEATS[kind][1]).toArray();
        for (const [a, b] of [[-e, -e], [-e, e], [e, e], [-e, -e], [e, e], [e, -e]]) { pos.push(c.x + a, 0.025, c.z + b); col.push(...color); }
      }
    }
    const out = new BufferGeometry();
    out.setAttribute("position", new Float32BufferAttribute(pos, 3));
    out.setAttribute("color", new Float32BufferAttribute(col, 3));
    return out;
  }, [scene, list, kind, light]);
  useEffect(() => () => g.dispose(), [g]);
  return <mesh geometry={g} raycast={() => null}><meshBasicMaterial vertexColors transparent opacity={0.75} depthWrite={false} toneMapped={false} /></mesh>;
}
