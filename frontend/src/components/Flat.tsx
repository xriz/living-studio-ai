"use client";
import { useFrame, useThree, type RootState, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Color, DoubleSide, MathUtils, MOUSE, Object3D, Plane, PMREMGenerator, Shape, TOUCH, Vector3 } from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { DEFAULT_WALL, defaultFloor, FLOORS, floorTexture, type Design } from "@/lib/design";
import { areaBoxes, DEFAULT_STYLE, KINDS, obstacles, roomOf, STYLES, toItem, toWorld, type Item } from "@/lib/furniture";
import { QUALITY, sunAt, type Light, type Quality } from "@/lib/light";
import { faceKey, OUTSIDE, roomAt, walk, type Door, type Piece, type Scene, type SceneRoom } from "@/lib/scene";

export type Target = { room: string; wall?: string; item?: string };
export type Mode = "orbit" | "top" | "walk";
const EYE = 1.65, SPEED = 2;
/** A drag that ends over an object is not a click on it. */
const clicked = (e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); return e.delta < 5; };

function Wall({ p, design, target, onSelect }: { p: Piece; design: Design; target: Target | null; onSelect: (t: Target) => void }) {
  // Box material order: +x, -x, +y, -y, +z, -z. The two ends only show outside, at the corners of the building.
  const faces = [OUTSIDE, OUTSIDE, null, null, p.rooms[0], p.rooms[1]];
  return (
    <mesh position={[p.x, (p.y0 + p.y1) / 2, p.z]} rotation-y={-p.angle} castShadow receiveShadow
      onClick={(e) => {
        const room = faces[e.face?.materialIndex ?? 2];
        if (clicked(e) && room) onSelect({ room, wall: p.wall });
      }}>
      <boxGeometry args={[p.length, p.y1 - p.y0, p.thickness]} />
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
  return <group position={[at.x, KINDS[item.kind].hangs ? scene.height - 0.02 : 0, at.z]} rotation-y={-at.angle}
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
    {KINDS[item.kind].parts.map(([role, x, y, z, w, h, d], i) => <mesh key={i} position={[x, y + h / 2, z]} castShadow={role !== "glass" && role !== "light"} receiveShadow>
      <boxGeometry args={[w, h, d]} />
      <meshStandardMaterial color={colors[role]} roughness={role === "glass" ? 0.1 : 0.75} transparent={role === "glass"} opacity={role === "glass" ? 0.4 : 1}
        emissive={selected ? "#17664f" : "#ffd9a0"} emissiveIntensity={selected ? 0.4 : lit && role === "light" ? 1.2 : 0} />
    </mesh>)}
  </group>;
}

function Floor({ room, material, height, ceiling, onSelect }: { room: SceneRoom; material: string; height: number; ceiling: boolean; onSelect: (t: Target) => void }) {
  const shape = useMemo(() => {
    const s = new Shape();
    room.polygon.forEach(([x, z], i) => { if (i) s.lineTo(x, -z); else s.moveTo(x, -z); });
    return s;
  }, [room]);
  return <>
    <mesh rotation-x={-Math.PI / 2} receiveShadow onClick={(e) => { if (clicked(e)) onSelect({ room: room.id }); }}>
      <shapeGeometry args={[shape]} />
      <meshStandardMaterial map={floorTexture(material)} roughness={FLOORS[material].roughness} />
    </mesh>
    {ceiling && <mesh rotation-x={-Math.PI / 2} position-y={height - 0.02} castShadow>
      <shapeGeometry args={[shape]} />
      <meshStandardMaterial color="#f7f6f2" side={DoubleSide} roughness={1} />
    </mesh>}
  </>;
}

/** Not part of the flat, left out of the 3D export. */
export const GROUND = "ground";
const NIGHT = new Color("#0e1622"), DAY = new Color("#c9d6dc"), LOW = new Color("#ff9d5c"), HIGH = new Color("#fff7ea");
function Surroundings({ size, light, quality }: { size: number; light: Light; quality: Quality }) {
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
    get().scene.environmentIntensity = 0.03 + 0.27 * day;
    get().invalidate();
  }, [get, day]);
  return <>
    <color attach="background" args={[NIGHT.clone().lerp(DAY, day)]} />
    <hemisphereLight args={["#ffffff", "#b5aa9a"]} intensity={0.08 + 0.62 * day} />
    <directionalLight key={map} position={[x * size * 2, Math.max(0, y) * size * 2, z * size * 2]} color={LOW.clone().lerp(HIGH, sun)} intensity={2 * sun}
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
function Lamps({ items, scene, near, quality }: { items: Item[]; scene: Scene; near: string; quality: Quality }) {
  const room = (i: Item) => { const { x, z } = toWorld(scene, i); return roomAt(scene.rooms, x, z)?.id; };
  const lamps = items.filter((i) => KINDS[i.kind].lamp !== undefined);
  // The lamps of the visitor's room first: they get the shadows.
  const sorted = [...lamps.filter((i) => room(i) === near), ...lamps.filter((i) => room(i) !== near)].slice(0, LAMPS);
  return sorted.map((i, n) => {
    const { x, z } = toWorld(scene, i), k = KINDS[i.kind];
    const y = (k.hangs ? scene.height : 0) + k.lamp!;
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
function Walk({ scene, items, start, stickRef, markerRef, onRoom }: { scene: Scene; items: Item[]; start: Start; stickRef: RefObject<Stick>; markerRef: RefObject<SVGGElement | null>; onRoom: (id: string) => void }) {
  const get = useThree((s) => s.get);
  const keys = useRef(new Set<string>());
  const look = useRef({ yaw: 0, pitch: 0 });
  const last = useRef("");

  useEffect(() => {
    const { camera, gl } = get();
    camera.position.set(start.centre[0], EYE, start.centre[1]);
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
    const block = f || r ? [...scene.solid, ...obstacles(scene, items, camera.position.x, camera.position.z)] : scene.solid;
    const [x, z] = walk(block, camera.position.x, camera.position.z, -sin * f + cos * r, -cos * f - sin * r);
    camera.position.set(x, EYE, z);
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

export default function Flat({ scene, design, target, mode, light, quality, here, start, pairRef, follow = false, stickRef, markerRef, onSelect, onMove, onRoom }: {
  scene: Scene; design: Design; light: Light; quality: Quality; here: string; target: Target | null; mode: Mode; start: Start; pairRef: RefObject<Pair>; follow?: boolean; stickRef: RefObject<Stick>; markerRef: RefObject<SVGGElement | null>;
  onSelect: (t: Target) => void; onMove: (i: Item) => void; onRoom: (id: string) => void;
}) {
  const areas = useMemo(() => areaBoxes(scene, design.areas), [scene, design.areas]);
  return <>
    <Surroundings size={scene.size} light={light} quality={quality} />
    {light.lamps && <Lamps items={design.items} scene={scene} near={here} quality={quality} />}
    {follow ? <Follow pairRef={pairRef} /> : <Lead pairRef={pairRef} />}
    {follow ? null : mode === "walk" ? <Walk scene={scene} items={design.items} start={start} stickRef={stickRef} markerRef={markerRef} onRoom={onRoom} /> : <Orbit size={scene.size} height={scene.height} top={mode === "top"} />}
    {scene.pieces.map((p, i) => <Wall key={i} p={p} design={design} target={target} onSelect={onSelect} />)}
    {scene.pieces.map((p, i) => <Skirting key={i} p={p} rooms={scene.rooms} />)}
    {scene.doors.map((d, i) => <DoorView key={i} door={d} />)}
    {areas.map((a, i) => <mesh key={i} position={[a.x, (a.y0 + a.y1) / 2, a.z]} rotation-y={-a.angle} receiveShadow>
      <boxGeometry args={[a.length, a.y1 - a.y0, a.thickness]} /><meshStandardMaterial color={a.color} roughness={0.9} /></mesh>)}
    {design.items.map((i) => <Furniture key={i.id} item={i} scene={scene} style={design.style ?? DEFAULT_STYLE} lit={light.lamps} selected={target?.item === i.id} movable={mode !== "walk"}
      onSelect={() => onSelect({ room: roomAt(scene.rooms, toWorld(scene, i).x, toWorld(scene, i).z)?.id ?? OUTSIDE, item: i.id })} onMove={onMove} />)}
    {/* Slab below the walls, visible as door sill. */}
    {scene.pieces.map((p, i) => <mesh key={i} position={[p.x, -0.04, p.z]} rotation-y={-p.angle} receiveShadow>
      <boxGeometry args={[p.length, 0.078, p.thickness]} /><meshStandardMaterial color="#9b978f" /></mesh>)}
    {scene.panes.map((p, i) => <group key={i} position={[p.x, (p.y0 + p.y1) / 2, p.z]} rotation-y={-p.angle}>
      <mesh><boxGeometry args={[p.length, p.y1 - p.y0, p.thickness]} /><meshStandardMaterial color="#cfe3ea" transparent opacity={0.22} roughness={0.05} /></mesh>
      {[-1, 1].map((s) => <mesh key={s} position-y={s * ((p.y1 - p.y0) / 2 - 0.03)} castShadow><boxGeometry args={[p.length, 0.06, 0.07]} /><meshStandardMaterial color="#f3f3f0" /></mesh>)}
      {[-1, 0, 1].map((s) => <mesh key={s} position-x={s * (p.length / 2 - 0.03)} castShadow><boxGeometry args={[0.06, p.y1 - p.y0, 0.068]} /><meshStandardMaterial color="#f3f3f0" /></mesh>)}
    </group>)}
    {scene.rooms.map((r) => <Floor key={r.id} room={r} material={design.floors[r.id] ?? defaultFloor(r)} height={scene.height} ceiling={mode === "walk" && !r.outdoor} onSelect={onSelect} />)}
  </>;
}
