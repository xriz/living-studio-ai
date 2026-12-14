"use client";
import { useFrame, useThree, type RootState, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { BackSide, BoxGeometry, BufferAttribute, Color, DoubleSide, MathUtils, MOUSE, Object3D, Plane, PMREMGenerator, Shape, SphereGeometry, TOUCH, Vector3 } from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { Ghost, Heat, RoofSkin, RoofWindow, SkyLight, type Placing } from "@/components/RoofWindows";
import { clicked, quads, surface } from "@/components/shapes";
import { ceilingKey, DEFAULT_WALL, defaultFloor, FLOORS, floorTexture, HEX, type Design } from "@/lib/design";
import { areaBoxes, DEFAULT_STYLE, KINDS, obstacles, partsOf, roomOf, startIn, STYLES, toItem, toWorld, type Item } from "@/lib/furniture";
import { QUALITY, sunAt, type Light, type Quality } from "@/lib/light";
import { contains, type RoofOpening } from "@/lib/plan";
import { between, cheeks, cutOut, heightOf, sidesOf, type Cell, type Pt } from "@/lib/roof";
import { DEFAULT_LOOK, frameOf, freeOpening, glassShare, hole, place as placeAt, ports, roomOfWindow, skylights, swung, modelOf } from "@/lib/skylight";
import { faceKey, OUTSIDE, roomAt, walk, type Door, type Piece, type Scene, type SceneRoom } from "@/lib/scene";

export type Target = { room: string; /** A skylight. */ window?: string; wall?: string; item?: string; zone?: string; /** Part of the ceiling: a slope, a dormer or "" for the flat part. */ ceiling?: string };
export type Mode = "orbit" | "top" | "walk";
const SPEED = 2;
export const EYE = 1.65, DUCKED = 1.1;
/** What else is shown. */
export type Extras = { roof: boolean; bands: boolean; /** Daylight on the floor. */ heat: "" | "sky" | "sun" | "hours" };
/** An upright box whose top follows the roof. */
function Box({ p, scene }: { p: Piece; scene: Scene }) {
  const geometry = useMemo(() => {
    const g = new BoxGeometry(p.length, p.y1 - p.y0, p.thickness);
    if (!scene.sloped) return g;
    const v = g.getAttribute("position"), mid = (p.y0 + p.y1) / 2, c = Math.cos(p.angle), s = Math.sin(p.angle);
    for (let i = 0; i < v.count; i++) if (v.getY(i) > 0) {
      // Slightly inside, so that a wall that ends at a dormer takes the height on its own side.
      const x = v.getX(i) * 0.999, z = v.getZ(i) * 0.999;
      v.setY(i, Math.max(p.y0, Math.min(p.y1, scene.roofAt(p.x + x * c - z * s, p.z + x * s + z * c))) - mid);
    }
    g.computeVertexNormals();
    return g;
  }, [p, scene]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <primitive object={geometry} attach="geometry" />;
}

function Wall({ p, scene, design, target, onSelect }: { p: Piece; scene: Scene; design: Design; target: Target | null; onSelect: (t: Target) => void }) {
  // Box material order: +x, -x, +y, -y, +z, -z. The two ends only show outside, at the corners of the building.
  const faces = [OUTSIDE, OUTSIDE, null, null, p.rooms[0], p.rooms[1]];
  return (
    <mesh position={[p.x, (p.y0 + p.y1) / 2, p.z]} rotation-y={-p.angle} castShadow receiveShadow
      onClick={(e) => {
        const room = faces[e.face?.materialIndex ?? 2];
        if (clicked(e) && room) onSelect({ room, wall: p.wall });
      }}>
      <Box p={p} scene={scene} />
      {faces.map((room, i) => {
        const active = i > 3 && target?.wall === p.wall && target.room === room;
        return <meshStandardMaterial key={i} attach={`material-${i}`} roughness={0.9}
          color={room ? design.walls[faceKey(p.wall, room)] ?? DEFAULT_WALL : "#e4e1da"}
          emissive="#17664f" emissiveIntensity={active ? 0.3 : 0} />;
      })}
    </mesh>
  );
}

/** Skirting boards on both sides of a wall, only indoors and where the wall reaches the floor. */
function Skirting({ p, rooms }: { p: Piece; rooms: SceneRoom[] }) {
  if (p.y0 > 0) return null;
  return <group position={[p.x, 0.035, p.z]} rotation-y={-p.angle}>
    {p.rooms.map((id, i) => rooms.some((r) => r.id === id && !r.outdoor) && <mesh key={i} position-z={(i ? -1 : 1) * (p.thickness / 2 + 0.006)} receiveShadow>
      <boxGeometry args={[p.length, 0.07, 0.012]} /><meshStandardMaterial color="#fbfaf7" roughness={0.6} /></mesh>)}
  </group>;
}

function DoorView({ door: { frame: f, leaf: l } }: { door: Door }) {
  const h = f.y1;
  return <>
    <group position={[f.x, 0, f.z]} rotation-y={-f.angle}>
      {[-1, 1].map((s) => <mesh key={s} position={[s * (f.length / 2 - 0.02), h / 2, 0]} castShadow><boxGeometry args={[0.04, h, f.thickness]} /><meshStandardMaterial color="#f3f3f0" /></mesh>)}
      <mesh position-y={h - 0.02}><boxGeometry args={[f.length, 0.04, f.thickness - 0.002]} /><meshStandardMaterial color="#f3f3f0" /></mesh>
    </group>
    <group position={[l.x, 0, l.z]} rotation-y={-l.angle}>
      <mesh position-y={h / 2 - 0.015} castShadow receiveShadow><boxGeometry args={[l.length, h - 0.05, l.thickness]} /><meshStandardMaterial color="#ece8df" roughness={0.6} /></mesh>
      <mesh position={[l.length / 2 - 0.1, 1.05, 0]}><boxGeometry args={[0.12, 0.02, 0.14]} /><meshStandardMaterial color="#77797a" metalness={0.8} roughness={0.35} /></mesh>
    </group>
  </>;
}

const ceiling = (scene: Scene, x: number, z: number) => Math.min(scene.height, scene.heightAt(x, z));

function Furniture({ item, scene, style, lit, selected, movable, onSelect, onMove }: {
  item: Item; scene: Scene; style: string; lit: boolean; selected: boolean; movable: boolean; onSelect: () => void; onMove: (i: Item) => void;
}) {
  const get = useThree((s) => s.get);
  const grab = useRef<{ plane: Plane; dx: number; dz: number } | null>(null);
  const [draft, setDraft] = useState<Item | null>(null);
  const at = toWorld(scene, draft ?? item), colors = STYLES[style].colors;
  const orbit = (enabled: boolean) => { const c = get().controls as OrbitControls | null; if (c) c.enabled = enabled; };
  const drop = (e: ThreeEvent<PointerEvent>, keep: boolean) => {
    if (!grab.current) return;
    grab.current = null;
    (e.target as Element).releasePointerCapture(e.pointerId);
    orbit(true);
    if (keep && draft) onMove(draft);
    setDraft(null);
  };
  return <group position={[at.x, KINDS[item.kind].hangs ? ceiling(scene, at.x, at.z) - 0.02 : 0, at.z]} rotation-y={-at.angle}
    onClick={(e) => { if (clicked(e)) onSelect(); }}
    // Only the selected piece can be dragged, so that turning the view never moves furniture by accident.
    onPointerDown={(e) => {
      if (!selected || !movable || e.button !== 0) return;
      e.stopPropagation();
      (e.target as Element).setPointerCapture(e.pointerId);
      orbit(false);
      grab.current = { plane: new Plane(new Vector3(0, 1, 0), -e.point.y), dx: e.point.x - at.x, dz: e.point.z - at.z };
    }}
    onPointerMove={(e) => {
      const g = grab.current, p = g && e.ray.intersectPlane(g.plane, new Vector3());
      if (!p) return;
      const to = { x: p.x - g.dx, z: p.z - g.dz, angle: item.angle };
      if (roomOf(scene, item.kind, to)) setDraft(toItem(scene, item.kind, to, item.id));
    }}
    onPointerUp={(e) => drop(e, true)} onPointerCancel={(e) => drop(e, false)}>
    {partsOf(scene, item.kind, at).map(([role, x, y, z, w, h, d], i) => <mesh key={i} position={[x, y + h / 2, z]} castShadow={role !== "glass" && role !== "light"} receiveShadow>
      <boxGeometry args={[w, h, d]} />
      <meshStandardMaterial color={colors[role]} roughness={role === "glass" ? 0.1 : 0.75} transparent={role === "glass"} opacity={role === "glass" ? 0.4 : 1}
        emissive={selected ? "#17664f" : "#ffd9a0"} emissiveIntensity={selected ? 0.4 : lit && role === "light" ? 1.2 : 0} />
    </mesh>)}
  </group>;
}

/** A zone has its own floor lying on the one of the room. Both use the same coordinates, so equal floors show no seam. */
function Floor({ room, zones = [], material, onSelect }: { room: SceneRoom; zones?: SceneRoom[]; material: string; onSelect: (t: Target) => void }) {
  const shape = useMemo(() => {
    const s = new Shape();
    room.polygon.forEach(([x, z], i) => { if (i) s.lineTo(x, -z); else s.moveTo(x, -z); });
    return s;
  }, [room]);
  return <>
    <mesh rotation-x={-Math.PI / 2} position-y={room.part ? 0.002 : 0} receiveShadow onClick={(e) => { if (clicked(e)) onSelect({ room: room.part ?? room.id, zone: room.part ? room.id : zones.find((z) => contains(z.polygon, e.point.x, e.point.z))?.id }); }}>
      <shapeGeometry args={[shape]} />
      <meshStandardMaterial map={floorTexture(material)} roughness={FLOORS[material].roughness} />
    </mesh>
  </>;
}


function Ceiling({ scene, room, design, target, placing, onHover, onSelect }: { scene: Scene; room: SceneRoom; design: Design; target: Target | null; placing: Placing | null; onHover: (at: { roof: string; x: number; z: number } | null, click: boolean) => void; onSelect: (t: Target) => void }) {
  // Only what cuts this ceiling counts, so that moving a window leaves all other ceilings alone.
  const cuts = JSON.stringify(skylights(scene).filter((r) => roomOfWindow(scene, r)?.id === room.id).map((r) => {
    const f = frameOf(scene, r), [low, high] = hole(scene, r, (design.looks?.[r.id] ?? DEFAULT_LOOK).lining);
    return { roof: r.roof, corners: [[-1, low], [1, low], [1, high], [-1, high]].map(([a, y]) => { const p = placeAt(f, a * f.w / 2, y, 0); return [p[0], p[2]]; }) };
  }));
  const built = useMemo(() => {
    const holes = JSON.parse(cuts) as { roof: string; corners: Pt[] }[];
    const parts = room.cells.flatMap((c) => cutOut(c.polygon, holes.filter((h) => h.roof === c.id).map((h) => sidesOf(h.corners))).map((polygon) => ({ c, ceiling: surface(polygon, [], (x, z) => heightOf(c.f, x, z) - (c.id ? 0 : 0.02), c.f) })));
    const sides = cheeks(room.polygon, room.cells, { planes: [], openings: scene.roofs.openings.filter((o) => o.kind === "dormer") });
    return { parts, sides: sides.length ? quads(sides.map((s) => [[s.p[0], Math.min(s.from, s.top), s.p[1]], [s.q[0], Math.min(s.to, s.top), s.q[1]], [s.q[0], s.top, s.q[1]], [s.p[0], s.top, s.p[1]]])) : null };
    // Dormers only change together with the room's cells.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cuts, room]);
  useEffect(() => () => { for (const p of built.parts) p.ceiling.dispose(); built.sides?.dispose(); }, [built]);
  return <>
    {built.parts.map(({ c, ceiling }, i) => {
      const look = design.ceilings?.[ceilingKey(c.id, room.id)] ?? "#f7f6f2", plain = HEX.test(look);
      return <mesh key={i} geometry={ceiling} castShadow receiveShadow
        onPointerMove={placing ? (e) => { e.stopPropagation(); onHover({ roof: c.id, x: e.point.x, z: e.point.z }, false); } : undefined} onPointerOut={placing ? () => onHover(null, false) : undefined}
        onClick={(e) => { if (!clicked(e)) return; if (placing) onHover({ roof: c.id, x: e.point.x, z: e.point.z }, true); else onSelect({ room: room.id, ceiling: c.id }); }}>
        <meshStandardMaterial key={look} color={plain ? look : "#ffffff"} map={plain ? null : floorTexture(look)} side={DoubleSide} roughness={1} emissive="#17664f" emissiveIntensity={target?.room === room.id && target.ceiling === c.id ? 0.3 : 0} />
      </mesh>;
    })}
    {built.sides && <mesh geometry={built.sides} castShadow receiveShadow><meshStandardMaterial color="#f7f6f2" side={DoubleSide} roughness={1} /></mesh>}
  </>;
}

/** Colours the floor where the ceiling is below 1 m and below 2 m. */
export const BANDS: [string, number, number, string][] = [["unter 1 m", -1, 1, "#c8553d"], ["1 bis 2 m", 1, 2, "#e0a92e"], ["ab 2 m", 2, Infinity, "#4f9a6a"]];
function Bands({ cells }: { cells: Cell[] }) {
  const shapes = useMemo(() => BANDS.flatMap(([, low, high, color]) => between(cells, low, high).map((p) => ({ color, g: surface(p, [], () => 0.02, [0, 0, 0]) }))), [cells]);
  useEffect(() => () => shapes.forEach((s) => s.g.dispose()), [shapes]);
  return shapes.map(({ color, g }, i) => <mesh key={i} geometry={g} raycast={() => null}><meshBasicMaterial color={color} transparent opacity={0.55} side={DoubleSide} depthWrite={false} /></mesh>);
}

/** Not part of the flat, left out of the 3D export. */
export const GROUND = "ground";
const NIGHT = new Color("#0e1622"), DAY = new Color("#c9d6dc"), LOW = new Color("#ff9d5c"), HIGH = new Color("#fff7ea");
/** Gradient sky with the sun in it, and invented houses or trees. */
function Sky({ size, light, day }: { size: number; light: Light; day: number }) {
  const dome = useMemo(() => {
    const g = new SphereGeometry(size * 9, 24, 12), v = g.getAttribute("position"), colors = new Float32Array(v.count * 3);
    const low = NIGHT.clone().lerp(DAY, day), high = NIGHT.clone().lerp(new Color(light.cloudy ? "#9aa7ae" : "#6d9fc9"), day);
    for (let i = 0; i < v.count; i++) low.clone().lerp(high, MathUtils.clamp(v.getY(i) / (size * 6), 0, 1)).toArray(colors, i * 3);
    g.setAttribute("color", new BufferAttribute(colors, 3));
    return g;
  }, [size, day, light.cloudy]);
  useEffect(() => () => dome.dispose(), [dome]);
  const [x, y, z] = sunAt(light);
  return <group name={GROUND}>
    <mesh geometry={dome} raycast={() => null}><meshBasicMaterial vertexColors side={BackSide} toneMapped={false} /></mesh>
    {y > 0 && !light.cloudy && <mesh position={[x * size * 8, y * size * 8, z * size * 8]} raycast={() => null}><sphereGeometry args={[size * 0.2, 16, 8]} /><meshBasicMaterial color={LOW.clone().lerp(HIGH, MathUtils.smoothstep(y, 0, 0.3))} toneMapped={false} /></mesh>}
    {light.around !== "none" && Array.from({ length: 40 }, (_, i) => {
      // The same neat disorder every time.
      const rnd = (k: number) => Math.abs(Math.sin(i * 12.9 + k * 78.2)) , a = i / 40 * 2 * Math.PI, r = size * (1.6 + rnd(1) * 1.4), h = light.around === "city" ? 5 + rnd(2) * 9 : 4 + rnd(2) * 5;
      return <mesh key={i} position={[Math.cos(a) * r, h / 2 - 0.1, Math.sin(a) * r]} rotation-y={-a} raycast={() => null}>
        {light.around === "city" ? <boxGeometry args={[5, h, 4]} /> : <coneGeometry args={[1.6, h, 8]} />}
        <meshStandardMaterial color={light.around === "city" ? ["#c9beb0", "#b7aea4", "#d3cabd"][i % 3] : ["#5d7a55", "#6b8a60", "#52704c"][i % 3]} roughness={1} /></mesh>;
    })}
  </group>;
}
function Surroundings({ size, light, quality, inside }: { size: number; light: Light; quality: Quality; /** Share of the sky's light that reaches the visitor. */ inside: number }) {
  const get = useThree((s) => s.get);
  const [x, y, z] = sunAt(light), map = QUALITY[quality].sun;
  // Civil dusk ends 6 degrees below the horizon.
  const day = MathUtils.smoothstep(y, -0.1, 0.35), sun = MathUtils.smoothstep(y, 0, 0.3);
  useEffect(() => {
    const { gl, scene, invalidate } = get();
    const pmrem = new PMREMGenerator(gl), room = new RoomEnvironment(), map = pmrem.fromScene(room, 0.04);
    scene.environment = map.texture;
    invalidate();
    return () => { scene.environment = null; map.dispose(); room.dispose(); pmrem.dispose(); };
  }, [get]);
  useEffect(() => {
    get().scene.environmentIntensity = (0.03 + 0.27 * day) * inside;
    get().invalidate();
  }, [get, day, inside]);
  return <>
    <color attach="background" args={[NIGHT.clone().lerp(DAY, day)]} />
    <Sky size={size} light={light} day={day} />
    <hemisphereLight args={["#ffffff", "#e6dfd3"]} intensity={(0.08 + 0.62 * day) * inside} />
    <directionalLight key={map} position={[x * size * 2, Math.max(0, y) * size * 2, z * size * 2]} color={LOW.clone().lerp(HIGH, sun)} intensity={(light.cloudy ? 0.1 : 2) * sun}
      castShadow={map > 0} shadow-mapSize={[map, map]} shadow-normalBias={0.04}
      shadow-camera-left={-size} shadow-camera-right={size} shadow-camera-top={size} shadow-camera-bottom={-size} shadow-camera-far={size * 4} />
    <mesh name={GROUND} rotation-x={-Math.PI / 2} position-y={-0.08} receiveShadow>
      <circleGeometry args={[size * 4, 64]} />
      <meshStandardMaterial color="#8f9c8b" roughness={1} />
    </mesh>
  </>;
}

// shortcut: at most 12 lamps shine, every lamp costs time on every pixel. Only some cast shadows, the others shine through walls.
const LAMPS = 12;
/** The room or, if it has any, the zone a piece stands in. */
const placeOf = (scene: Scene, i: Item) => { const { x, z } = toWorld(scene, i); return (roomAt(scene.zones, x, z) ?? roomAt(scene.rooms, x, z))?.id ?? OUTSIDE; };
const litAt = (scene: Scene, light: Light, i: Item) => light.lamps && !light.off.includes(placeOf(scene, i));
function Lamps({ items, scene, near, quality }: { items: Item[]; scene: Scene; near: string; quality: Quality }) {
  const room = (i: Item) => { const { x, z } = toWorld(scene, i); return roomAt(scene.rooms, x, z)?.id; };
  const lamps = items.filter((i) => KINDS[i.kind].lamp !== undefined);
  // The lamps of the visitor's room first: they get the shadows.
  const sorted = [...lamps.filter((i) => room(i) === near), ...lamps.filter((i) => room(i) !== near)].slice(0, LAMPS);
  return sorted.map((i, n) => {
    const { x, z } = toWorld(scene, i), k = KINDS[i.kind];
    const y = (k.hangs ? ceiling(scene, x, z) : 0) + k.lamp!;
    return k.hangs && n < QUALITY[quality].lamps
      ? <Spot key={n} x={x} y={y} z={z} />
      : <pointLight key={n} position={[x, y, z]} color="#ffdcae" intensity={k.hangs ? 9 : 5} distance={7} decay={2} />;
  });
}

/** Ceiling lamp with shadows. Point lights would need cube shadow maps, which show broken patterns on some graphics cards. */
function Spot({ x, y, z }: { x: number; y: number; z: number }) {
  const target = useMemo(() => new Object3D(), []);
  return <>
    <primitive object={target} position={[x, 0, z]} />
    <spotLight target={target} position={[x, y, z]} angle={1.25} penumbra={0.6} color="#ffdcae" intensity={14} distance={7} decay={2}
      castShadow shadow-mapSize={[1024, 1024]} shadow-camera-near={0.1} shadow-camera-far={8} shadow-normalBias={0.04} shadow-bias={-0.0005} />
    {/* A little light upwards, for the ceiling. */}
    <pointLight position={[x, y, z]} color="#ffdcae" intensity={3} distance={5} decay={2} />
  </>;
}

function Orbit({ size, height, top }: { size: number; height: number; top: boolean }) {
  const get = useThree((s) => s.get);
  useEffect(() => {
    const { camera, gl, invalidate, set, size: view } = get();
    const c = new OrbitControls(camera, gl.domElement);
    set({ controls: c });
    if (top) {
      // North stays up. The whole flat fits into the view, at 60 degrees field of view.
      camera.position.set(0, height + size * 0.6 * Math.sqrt(3) * Math.max(1, view.height / view.width), 0.001);
      c.enableRotate = false;
      c.mouseButtons.LEFT = MOUSE.PAN;
      c.touches.ONE = TOUCH.PAN;
      c.touches.TWO = TOUCH.DOLLY_PAN;
    } else {
      camera.position.set(size * 0.35, size * 1.05, size * 0.95);
      c.maxPolarAngle = 1.5;
    }
    c.minDistance = 2;
    c.maxDistance = size * 3;
    const changed = () => {
      gl.domElement.dataset.camera = camera.position.toArray().map((v) => v.toFixed(2)).join();
      invalidate();
    };
    c.addEventListener("change", changed);
    c.update();
    changed();
    return () => { set({ controls: null }); c.dispose(); };
  }, [get, size, height, top]);
  return null;
}

export type Stick = { x: number; y: number };
/** Where a walk begins. */
export type Start = SceneRoom & { yaw?: number };
function Walk({ scene, items, blocked, start, eye, stickRef, markerRef, onRoom }: { scene: Scene; items: Item[]; /** Open sashes. */ blocked: Piece[]; start: Start; eye: number; stickRef: RefObject<Stick>; markerRef: RefObject<SVGGElement | null>; onRoom: (id: string) => void }) {
  const get = useThree((s) => s.get);
  const keys = useRef(new Set<string>());
  const look = useRef({ yaw: 0, pitch: 0 });
  const last = useRef("");
  const ducked = useRef(false);

  const startRef = useRef<Pt>([0, 0]);
  // Only counts when a walk begins, not while furniture is changed during one.
  useEffect(() => { startRef.current = startIn(scene, items, start, Math.min(1.8, eye + 0.1)); });
  useEffect(() => {
    const { camera, gl } = get();
    camera.position.set(startRef.current[0], EYE, startRef.current[1]);
    look.current = { yaw: start.yaw ?? 0, pitch: 0 };
    last.current = "";
    const el = gl.domElement, held = keys.current;
    let pointer: number | null = null, px = 0, py = 0;
    const down = (e: PointerEvent) => { if (pointer === null) { pointer = e.pointerId; px = e.clientX; py = e.clientY; } };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      const l = look.current;
      l.yaw += (e.clientX - px) * 0.004;
      l.pitch = Math.max(-1.4, Math.min(1.4, l.pitch + (e.clientY - py) * 0.004));
      px = e.clientX;
      py = e.clientY;
    };
    const up = (e: PointerEvent) => { if (e.pointerId === pointer) pointer = null; };
    const keydown = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).matches("input, select, textarea") || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code.startsWith("Arrow")) e.preventDefault();
      if (e.code === "KeyC" && !e.repeat) ducked.current = !ducked.current;
      held.add(e.code);
    };
    const keyup = (e: KeyboardEvent) => held.delete(e.code);
    const blur = () => held.clear();
    el.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    window.addEventListener("keydown", keydown);
    window.addEventListener("keyup", keyup);
    window.addEventListener("blur", blur);
    return () => {
      held.clear();
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      window.removeEventListener("keydown", keydown);
      window.removeEventListener("keyup", keyup);
      window.removeEventListener("blur", blur);
    };
  }, [get, start]);

  useFrame(({ camera, gl }, delta) => {
    const dt = Math.min(delta, 0.1), l = look.current;
    const on = (...codes: string[]) => codes.some((c) => keys.current.has(c)) ? 1 : 0;
    l.yaw += (on("ArrowLeft") - on("ArrowRight")) * 1.6 * dt;
    let f = on("KeyW", "ArrowUp") - on("KeyS", "ArrowDown") - stickRef.current.y, r = on("KeyD") - on("KeyA") + stickRef.current.x;
    const n = Math.max(1, Math.hypot(f, r));
    f *= (SPEED * dt) / n;
    r *= (SPEED * dt) / n;
    const sin = Math.sin(l.yaw), cos = Math.cos(l.yaw);
    const block = f || r ? [...scene.solid, ...obstacles(scene, items, camera.position.x, camera.position.z), ...blocked] : scene.solid;
    // Whoever ducked stays down until there is room to stand up.
    const tall = eye + 0.1, low = eye > DUCKED && (ducked.current || camera.position.y < eye - 0.01 && scene.heightAt(camera.position.x, camera.position.z) < tall), y = low ? DUCKED : eye;
    const [x, z] = walk(block, camera.position.x, camera.position.z, -sin * f + cos * r, -cos * f - sin * r, 0.25, scene.sloped ? (a, b) => scene.heightAt(a, b) >= y + 0.1 : undefined);
    camera.position.set(x, y, z);
    camera.rotation.set(l.pitch, l.yaw, 0, "YXZ");
    gl.domElement.dataset.camera = camera.position.toArray().map((v) => v.toFixed(2)).join();
    markerRef.current?.setAttribute("transform", `translate(${x} ${z}) rotate(${-l.yaw * 180 / Math.PI})`);
    const room = roomAt(scene.rooms, x, z)?.id ?? OUTSIDE;
    if (room !== last.current) {
      last.current = room;
      onRoom(room);
    }
  });
  return null;
}

/** Two views side by side: the second one copies the camera of the first. */
export type Pair = { main?: RootState; redraw?: () => void };
function Lead({ pairRef }: { pairRef: RefObject<Pair> }) {
  useFrame((main) => { pairRef.current.main = main; pairRef.current.redraw?.(); });
  return null;
}
function Follow({ pairRef }: { pairRef: RefObject<Pair> }) {
  const get = useThree((s) => s.get);
  useEffect(() => {
    const pair = pairRef.current;
    pair.redraw = () => get().invalidate();
    return () => { pair.redraw = undefined; };
  }, [get, pairRef]);
  useFrame(({ camera }) => {
    const lead = pairRef.current.main?.camera;
    if (lead) camera.position.copy(lead.position);
    if (lead) camera.quaternion.copy(lead.quaternion);
  });
  return null;
}

export default function Flat({ scene, design, target, mode, light, quality, here, start, eye, extras, pairRef, follow = false, placing = null, onPlace, onToggle, stickRef, markerRef, onSelect, onMove, onRoom }: {
  scene: Scene; design: Design; light: Light; quality: Quality; here: string; target: Target | null; mode: Mode; start: Start; eye: number; extras: Extras; pairRef: RefObject<Pair>; follow?: boolean; placing?: Placing | null; onPlace?: (o: RoofOpening) => void; /** A handle was clicked. */ onToggle?: (id: string) => void; stickRef: RefObject<Stick>; markerRef: RefObject<SVGGElement | null>;
  onSelect: (t: Target) => void; onMove: (i: Item) => void; onRoom: (id: string) => void;
}) {
  const areas = useMemo(() => areaBoxes(scene, design.areas), [scene, design.areas]);
  const looks = useMemo(() => design.looks ?? {}, [design.looks]);
  const lit = useMemo(() => ports(scene, looks), [scene, looks]);
  const visited = mode === "walk" ? scene.rooms.find((r) => r.id === here && !r.outdoor) : undefined;
  // A picture, not a calculation: a room without daylight gets a fifth of the sky's light, an eighth of its floor as glass gives all of it.
  const inside = visited ? 0.4 + 0.6 * Math.min(1, glassShare(visited, lit) / 0.1) : 1;
  const opened = useMemo(() => skylights(scene).map((r) => { const wish = (looks[r.id] ?? DEFAULT_LOOK).open; return { r, open: wish ? freeOpening(scene, r, design.items, wish) : 0 }; }), [scene, looks, design.items]);
  const blocked = useMemo(() => opened.flatMap(({ r, open }) => swung(scene, r, open)), [scene, opened]);
  const roofed = mode === "walk" || extras.roof;
  const [ghost, setGhost] = useState<RoofOpening | null>(null);
  const hover = (at: { roof: string; x: number; z: number } | null, click: boolean) => {
    const o = at && placing && placing.make(scene, at.roof, at.x, at.z);
    setGhost(click ? null : o);
    if (click && o) onPlace?.(o);
  };
  return <>
    <Surroundings size={scene.size} light={light} quality={quality} inside={inside} />
    {light.lamps && <Lamps items={design.items.filter((i) => litAt(scene, light, i))} scene={scene} near={here} quality={quality} />}
    {follow ? <Follow pairRef={pairRef} /> : <Lead pairRef={pairRef} />}
    {follow ? null : mode === "walk" ? <Walk scene={scene} items={design.items} blocked={blocked} start={start} eye={eye} stickRef={stickRef} markerRef={markerRef} onRoom={onRoom} /> : <Orbit size={scene.size} height={scene.height} top={mode === "top"} />}
    {[...scene.pieces, ...scene.posts].map((p, i) => <Wall key={i} p={p} scene={scene} design={design} target={target} onSelect={onSelect} />)}
    {scene.pieces.map((p, i) => <Skirting key={i} p={p} rooms={scene.rooms} />)}
    {scene.doors.map((d, i) => <DoorView key={i} door={d} />)}
    {areas.map((a, i) => <mesh key={i} position={[a.x, (a.y0 + a.y1) / 2, a.z]} rotation-y={-a.angle} receiveShadow>
      <Box p={a} scene={scene} /><meshStandardMaterial color={a.color} roughness={0.9} /></mesh>)}
    {design.items.map((i) => <Furniture key={i.id} item={i} scene={scene} style={design.style ?? DEFAULT_STYLE} lit={litAt(scene, light, i)} selected={target?.item === i.id} movable={mode !== "walk"}
      onSelect={() => onSelect({ room: roomAt(scene.rooms, toWorld(scene, i).x, toWorld(scene, i).z)?.id ?? OUTSIDE, item: i.id })} onMove={onMove} />)}
    {/* Slab below the walls, visible as door sill. */}
    {scene.pieces.map((p, i) => <mesh key={i} position={[p.x, -0.04, p.z]} rotation-y={-p.angle} receiveShadow>
      <boxGeometry args={[p.length, 0.078, p.thickness]} /><meshStandardMaterial color="#9b978f" /></mesh>)}
    {scene.panes.map((p, i) => <group key={i} position={[p.x, (p.y0 + p.y1) / 2, p.z]} rotation-y={-p.angle}>
      <mesh><boxGeometry args={[p.length, p.y1 - p.y0, p.thickness]} /><meshStandardMaterial color="#cfe3ea" transparent opacity={0.22} roughness={0.05} /></mesh>
      {[-1, 1].map((s) => <mesh key={s} position-y={s * ((p.y1 - p.y0) / 2 - 0.03)} castShadow><boxGeometry args={[p.length, 0.06, 0.07]} /><meshStandardMaterial color="#f3f3f0" /></mesh>)}
      {[-1, 0, 1].map((s) => <mesh key={s} position-x={s * (p.length / 2 - 0.03)} castShadow><boxGeometry args={[0.06, p.y1 - p.y0, 0.068]} /><meshStandardMaterial color="#f3f3f0" /></mesh>)}
    </group>)}
    {scene.rooms.map((r) => <Floor key={r.id} room={r} zones={scene.zones.filter((z) => z.part === r.id)} material={design.floors[r.id] ?? defaultFloor(r)} onSelect={onSelect} />)}
    {scene.zones.map((z) => design.floors[z.id] && design.floors[z.id] !== design.floors[z.part!] && <Floor key={z.id} room={z} material={design.floors[z.id]} onSelect={onSelect} />)}
    {roofed && scene.rooms.map((r) => !r.outdoor && <Ceiling key={r.id} scene={scene} room={r} design={design} target={target} placing={placing} onHover={hover} onSelect={onSelect} />)}
    {roofed && opened.map(({ r, open }) => <RoofWindow key={r.id + modelOf(r.spec).hinge} scene={scene} rect={r} look={looks[r.id] ?? DEFAULT_LOOK} open={open} selected={target?.window === r.id} solid={!placing}
      onSelect={() => onSelect({ room: roomOfWindow(scene, r)?.id ?? OUTSIDE, window: r.id })} onToggle={() => onToggle?.(r.id)} />)}
    {extras.roof && mode !== "walk" && scene.sloped && <RoofSkin scene={scene} material={design.roof ?? "tile"} />}
    {placing && ghost && <Ghost scene={scene} o={ghost} />}
    {mode === "walk" && quality !== "low" && <SkyLight list={lit} near={here} light={light} />}
    {extras.heat && <Heat scene={scene} list={lit} kind={extras.heat} light={light} />}
    {extras.bands && scene.rooms.map((r) => !r.outdoor && <Bands key={r.id} cells={r.cells} />)}
  </>;
}
