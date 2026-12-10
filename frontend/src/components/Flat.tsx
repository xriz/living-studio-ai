"use client";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import { DoubleSide, PMREMGenerator, Shape } from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { DEFAULT_FLOOR, DEFAULT_WALL, FLOORS, floorTexture, type Design } from "@/lib/design";
import { faceKey, OUTSIDE, roomAt, walk, type Piece, type Scene, type SceneRoom } from "@/lib/scene";

export type Target = { room: string; wall?: string };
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

function Surroundings({ size }: { size: number }) {
  const get = useThree((s) => s.get);
  useEffect(() => {
    const { gl, scene, invalidate } = get();
    const pmrem = new PMREMGenerator(gl), room = new RoomEnvironment(), map = pmrem.fromScene(room, 0.04);
    scene.environment = map.texture;
    scene.environmentIntensity = 0.3;
    invalidate();
    return () => { scene.environment = null; map.dispose(); room.dispose(); pmrem.dispose(); };
  }, [get]);
  return <>
    <color attach="background" args={["#c9d6dc"]} />
    <hemisphereLight args={["#ffffff", "#b5aa9a", 0.7]} />
    <directionalLight position={[-size * 0.7, size * 1.2, -size * 0.5]} intensity={1.5} castShadow shadow-mapSize={[2048, 2048]}
      shadow-normalBias={0.04} shadow-camera-left={-size} shadow-camera-right={size} shadow-camera-top={size} shadow-camera-bottom={-size} shadow-camera-far={size * 4} />
    <mesh rotation-x={-Math.PI / 2} position-y={-0.08} receiveShadow>
      <circleGeometry args={[size * 4, 64]} />
      <meshStandardMaterial color="#8f9c8b" roughness={1} />
    </mesh>
  </>;
}

function Orbit({ size }: { size: number }) {
  const get = useThree((s) => s.get);
  useEffect(() => {
    const { camera, gl, invalidate } = get();
    camera.position.set(size * 0.35, size * 1.05, size * 0.95);
    const c = new OrbitControls(camera, gl.domElement);
    c.maxPolarAngle = 1.5;
    c.minDistance = 2;
    c.maxDistance = size * 3;
    const changed = () => {
      gl.domElement.dataset.camera = camera.position.toArray().map((v) => v.toFixed(2)).join();
      invalidate();
    };
    c.addEventListener("change", changed);
    c.update();
    changed();
    return () => c.dispose();
  }, [get, size]);
  return null;
}

export type Stick = { x: number; y: number };
function Walk({ scene, start, stickRef, onRoom }: { scene: Scene; start: SceneRoom; stickRef: RefObject<Stick>; onRoom: (id: string) => void }) {
  const get = useThree((s) => s.get);
  const keys = useRef(new Set<string>());
  const look = useRef({ yaw: 0, pitch: 0 });
  const last = useRef("");

  useEffect(() => {
    const { camera, gl } = get();
    camera.position.set(start.centre[0], EYE, start.centre[1]);
    look.current = { yaw: 0, pitch: 0 };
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
    const [x, z] = walk(scene.pieces, camera.position.x, camera.position.z, -sin * f + cos * r, -cos * f - sin * r);
    camera.position.set(x, EYE, z);
    camera.rotation.set(l.pitch, l.yaw, 0, "YXZ");
    gl.domElement.dataset.camera = camera.position.toArray().map((v) => v.toFixed(2)).join();
    const room = roomAt(scene.rooms, x, z)?.id ?? OUTSIDE;
    if (room !== last.current) {
      last.current = room;
      onRoom(room);
    }
  });
  return null;
}

export default function Flat({ scene, design, target, mode, start, stickRef, onSelect, onRoom }: {
  scene: Scene; design: Design; target: Target | null; mode: "orbit" | "walk"; start: SceneRoom; stickRef: RefObject<Stick>;
  onSelect: (t: Target) => void; onRoom: (id: string) => void;
}) {
  return <>
    <Surroundings size={scene.size} />
    {mode === "walk" ? <Walk scene={scene} start={start} stickRef={stickRef} onRoom={onRoom} /> : <Orbit size={scene.size} />}
    {scene.pieces.map((p, i) => <Wall key={i} p={p} design={design} target={target} onSelect={onSelect} />)}
    {/* Slab below the walls, visible as door sill. */}
    {scene.pieces.map((p, i) => <mesh key={i} position={[p.x, -0.04, p.z]} rotation-y={-p.angle} receiveShadow>
      <boxGeometry args={[p.length, 0.078, p.thickness]} /><meshStandardMaterial color="#9b978f" /></mesh>)}
    {scene.panes.map((p, i) => <group key={i} position={[p.x, (p.y0 + p.y1) / 2, p.z]} rotation-y={-p.angle}>
      <mesh><boxGeometry args={[p.length, p.y1 - p.y0, p.thickness]} /><meshStandardMaterial color="#cfe3ea" transparent opacity={0.22} roughness={0.05} /></mesh>
      {[-1, 1].map((s) => <mesh key={s} position-y={s * ((p.y1 - p.y0) / 2 - 0.03)} castShadow><boxGeometry args={[p.length, 0.06, 0.07]} /><meshStandardMaterial color="#f3f3f0" /></mesh>)}
      {[-1, 0, 1].map((s) => <mesh key={s} position-x={s * (p.length / 2 - 0.03)} castShadow><boxGeometry args={[0.06, p.y1 - p.y0, 0.068]} /><meshStandardMaterial color="#f3f3f0" /></mesh>)}
    </group>)}
    {scene.rooms.map((r) => <Floor key={r.id} room={r} material={design.floors[r.id] ?? DEFAULT_FLOOR} height={scene.height} ceiling={mode === "walk"} onSelect={onSelect} />)}
  </>;
}
