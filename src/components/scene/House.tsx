"use client";
import { useCallback, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { Opening, Residence, Room } from "@/data/schema";
import { FLOOR_Y, T_EXT, T_INT, TOP, CUT_TOP, buildWalls, openingSpan, roomAt, isPrivate } from "@/lib/build";
import { FLOOR_FINISHES, pick, roomFinish, type Finishes } from "@/data/materials";
import { SIDES, same, type Handlers, type Scope, type Side, type Target } from "@/lib/selection";
import { TILE_M, floorTexture } from "@/lib/textures";
import { Box, Cyl } from "./prims";
import { useMats, type Mats } from "./useMats";
import { isTouch } from "@/lib/perf";
import Roof from "./Roof";
import Furniture from "./Furniture";
import type { Item } from "@/lib/layout";

type V3 = [number, number, number];

const GLOW = "#9A7B56";
const setGlow = (mats: THREE.MeshStandardMaterial[], level: number) => mats.forEach((m) => { m.emissive.set(level ? GLOW : "#000000"); m.emissiveIntensity = level; });

export default function House({ res, finishes, items, cut = false, lights = true, selection = null, scope = "wall", onSelect, onHover }: {
  res: Residence; finishes: Finishes; items: Item[]; cut?: boolean; lights?: boolean;
  selection?: Target | null; scope?: Scope; onSelect?: (t: Target | null) => void; onHover?: (t: Target | null) => void;
}) {
  const mats = useMats(res, finishes);
  // phones: only the four largest rooms get a point light (every light costs every pixel); the rest rely on the soft sky light
  const litRooms = useMemo(() => new Set((isTouch() ? [...res.rooms].sort((a, b) => b.w * b.d - a.w * a.d).slice(0, 4) : res.rooms).map((r) => r.id)), [res]);
  const top = cut ? CUT_TOP : TOP;
  const boxes = useMemo(() => buildWalls(res, top), [res, top]);
  const W = res.footprint.w, D = res.footprint.d;
  const interactive = !!onSelect;
  const hoverKey = useRef<Target | null>(null);

  /** Materials that make up a target. For walls the scope decides how far the selection reaches. */
  const matsOf = useCallback((t: Target, sc: Scope): THREE.MeshStandardMaterial[] => {
    if (t.kind === "wall") {
      if (sc === "wall") return [mats.rooms.get(t.room!)!.walls[t.side!]];
      if (sc === "room") return Object.values(mats.rooms.get(t.room!)!.walls);
      return [...mats.rooms.values()].flatMap((r) => Object.values(r.walls));
    }
    if (t.kind === "cabinet") return sc === "house" ? [...mats.rooms.values()].map((r) => r.cabinet) : [mats.rooms.get(t.room!)!.cabinet];
    if (t.kind === "roof") return [mats.roof];
    if (t.kind === "trim") return [mats.trim];
    if (t.kind === "facade") return [mats.facade, mats.plinth];
    return [];
  }, [mats]);

  useEffect(() => {
    for (const rm of mats.rooms.values()) setGlow([...Object.values(rm.walls), rm.cabinet], 0);
    setGlow([mats.roof, mats.trim, mats.facade, mats.plinth], 0);
    if (selection) setGlow(matsOf(selection, scope), 0.08);
  }, [selection, scope, mats, matsOf]);

  const hoverTarget = useCallback((t: Target | null) => {
    if (same(t, hoverKey.current) && (t !== null || hoverKey.current === null)) return;
    const prev = hoverKey.current;
    if (prev && !same(prev, selection)) setGlow(matsOf(prev, "wall"), 0);
    hoverKey.current = t;
    if (t && !same(t, selection)) setGlow(matsOf(t, "wall"), 0.05);
    onHover?.(t);
  }, [matsOf, selection, onHover]);

  const h: Handlers = useCallback((t: Target) => interactive ? {
    onClick: (e: any) => { if (e.delta > 6) return; e.stopPropagation(); onSelect!(t); },
    onPointerMove: (e: any) => { e.stopPropagation(); hoverTarget(t); },
    onPointerOut: () => hoverTarget(null),
  } : {}, [interactive, onSelect, hoverTarget]);

  type WallBox = { outIdx?: number; axis?: "h" | "v"; rooms?: [string | undefined, string | undefined] };
  /** The material for each broad face comes from the exact wall (room + side) that face belongs to. */
  const wallMatsFor = useMemo(() => {
    const cache = new Map<string, THREE.Material[]>();
    return (b: WallBox) => {
      const key = `${b.outIdx}|${b.axis}|${b.rooms?.join(",")}`;
      if (!cache.has(key)) {
        const horiz = b.axis === "h", plusI = horiz ? 4 : 0, minusI = horiz ? 5 : 1;
        const plusSide: Side = horiz ? "N" : "W", minusSide: Side = horiz ? "S" : "E";
        const m = (id: string | undefined, sd: Side) => (id ? mats.rooms.get(id)?.walls[sd] : undefined);
        const fallback = m(b.rooms?.[0], plusSide) ?? m(b.rooms?.[1], minusSide) ?? mats.wall;
        cache.set(key, [0, 1, 2, 3, 4, 5].map((i) => (i === b.outIdx ? mats.facade : i === plusI ? m(b.rooms?.[0], plusSide) ?? fallback : i === minusI ? m(b.rooms?.[1], minusSide) ?? fallback : fallback)));
      }
      return cache.get(key)!;
    };
  }, [mats]);

  const wallTarget = (b: WallBox, idx?: number): Target | null => {
    if (idx === undefined) return null;
    if (idx === b.outIdx) return { kind: "facade" };
    const horiz = b.axis === "h";
    if (idx === (horiz ? 4 : 0) && b.rooms?.[0]) return { kind: "wall", room: b.rooms[0], side: horiz ? "N" : "W" };
    if (idx === (horiz ? 5 : 1) && b.rooms?.[1]) return { kind: "wall", room: b.rooms[1], side: horiz ? "S" : "E" };
    return null;
  };

  return (
    <group>
      {boxes.map((b, i) => b.kind === "wall" ? (
        <mesh key={i} position={b.pos} material={wallMatsFor(b)} castShadow receiveShadow
          {...(interactive ? {
            onClick: (e: any) => { if (e.delta > 6) return; const t = wallTarget(b, e.face?.materialIndex); if (!t) return; e.stopPropagation(); onSelect!(t); },
            onPointerMove: (e: any) => { e.stopPropagation(); hoverTarget(wallTarget(b, e.face?.materialIndex)); },
            onPointerOut: () => hoverTarget(null),
          } : {})}>
          <boxGeometry args={b.size} />
        </mesh>
      ) : (
        <Box key={i} p={b.pos} s={b.size} m={b.kind === "band" ? mats.plinth : mats.base} />
      ))}
      {res.rooms.map((rm) => <RoomShell key={rm.id} res={res} room={rm} f={finishes} mats={mats} cut={cut} lights={lights && litRooms.has(rm.id)} h={h} selected={selection?.kind === "floor" && (selection.room === rm.id || scope === "house")} />)}
      {res.openings.map((o) => <OpeningMesh key={o.id} o={o} res={res} mats={mats} W={W} D={D} cut={cut} />)}
      <Roof res={res} mats={mats} cut={cut} h={h} />
      <Furniture res={res} items={items} mats={mats} h={h} />
      {selection?.kind === "wall" && !cut && scope !== "house" && (scope === "wall" ? [selection.side!] : SIDES).map((sd) => <WallFrame key={sd} room={res.rooms.find((r) => r.id === selection.room)!} side={sd} />)}
    </group>
  );
}

/** Thin bronze outline just inside a room's wall so the client sees exactly which wall they are painting. */
function WallFrame({ room, side }: { room: Room; side: Side }) {
  const m = useMemo(() => new THREE.MeshBasicMaterial({ color: "#C9A26B", toneMapped: false }), []);
  const k = 0.1, t = 0.03, y0 = FLOOR_Y + 0.12, y1 = TOP - 0.06, yc = (y0 + y1) / 2, hh = y1 - y0;
  const horiz = side === "N" || side === "S";
  const x0 = room.x + 0.1, x1 = room.x + room.w - 0.1, z0 = room.y + 0.1, z1 = room.y + room.d - 0.1;
  const c = side === "N" ? room.y + k : side === "S" ? room.y + room.d - k : side === "W" ? room.x + k : room.x + room.w - k;
  const a0 = horiz ? x0 : z0, a1 = horiz ? x1 : z1, ac = (a0 + a1) / 2, L = a1 - a0;
  const P = (along: number, y: number): [number, number, number] => (horiz ? [along, y, c] : [c, y, along]);
  const S = (len: number, hgt: number): [number, number, number] => (horiz ? [len, hgt, t] : [t, hgt, len]);
  return (
    <group>
      <Box p={P(ac, y0)} s={S(L, t)} m={m} cast={false} recv={false} /><Box p={P(ac, y1)} s={S(L, t)} m={m} cast={false} recv={false} />
      <Box p={P(a0, yc)} s={S(t, hh)} m={m} cast={false} recv={false} /><Box p={P(a1, yc)} s={S(t, hh)} m={m} cast={false} recv={false} />
    </group>
  );
}

function RoomShell({ res, room, f, mats, cut, lights, h, selected }: { res: Residence; room: Room; f: Finishes; mats: Mats; cut: boolean; lights: boolean; h: Handlers; selected: boolean }) {
  const wet = room.kind === "bath" || room.kind === "ensuite";
  const sw = pick(FLOOR_FINISHES, roomFinish(f, room.id, "floor"));
  const floorMat = useMemo(() => {
    const base = wet ? floorTexture("microcement", "#BCC1C5") : floorTexture(sw.tex ?? "microcement", sw.color);
    const t = base.clone(); t.needsUpdate = true;
    t.repeat.set(room.w / TILE_M, room.d / TILE_M); t.offset.set((room.x * 0.37) % 1, (room.y * 0.61) % 1);
    return new THREE.MeshStandardMaterial({ map: t, roughness: wet ? 0.3 : sw.rough ?? 0.5, metalness: 0, envMapIntensity: sw.id === "honed-marble" ? 1.2 : 0.5 });
  }, [wet, sw, room]);
  useEffect(() => () => { floorMat.map?.dispose(); floorMat.dispose(); }, [floorMat]);
  useEffect(() => { setGlow([floorMat], selected ? 0.1 : 0); }, [floorMat, selected]);

  const cx = room.x + room.w / 2, cz = room.y + room.d / 2;
  const nx = Math.max(1, Math.round(room.w / 1.9)), nz = Math.max(1, Math.round(room.d / 1.9));
  const downs: V3[] = [];
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) downs.push([room.x + ((i + 0.5) * room.w) / nx, TOP - 0.02, room.y + ((j + 0.5) * room.d) / nz]);
  const tray = room.kind === "living" || room.kind === "dining";
  const intensity = 4 + room.w * room.d * 0.4;

  return (
    <group>
      <mesh position={[cx, FLOOR_Y + 0.002, cz]} rotation={[-Math.PI / 2, 0, 0]} material={floorMat} receiveShadow {...h({ kind: "floor", room: room.id })}><planeGeometry args={[room.w, room.d]} /></mesh>
      {!cut && (
        <>
          <mesh position={[cx, TOP - 0.003, cz]} rotation={[Math.PI / 2, 0, 0]} material={mats.ceiling} receiveShadow><planeGeometry args={[room.w, room.d]} /></mesh>
          {tray && <TrayCeiling room={room} mats={mats} />}
          {downs.map((p, i) => <mesh key={i} position={p} rotation={[Math.PI / 2, 0, 0]} material={mats.light}><circleGeometry args={[0.07, 16]} /></mesh>)}
          {lights && <pointLight position={[cx, TOP - 0.9, cz]} color="#FFE3C0" intensity={intensity} distance={9} decay={2} />}
          {room.kind === "living" && <Pendant x={cx} z={cz} mats={mats} chandelier={res.id === "residence-03"} />}
        </>
      )}
    </group>
  );
}

function TrayCeiling({ room, mats }: { room: Room; mats: Mats }) {
  const b = 0.45, dh = 0.14, y = TOP - dh / 2;
  const x0 = room.x + 0.06, x1 = room.x + room.w - 0.06, z0 = room.y + 0.06, z1 = room.y + room.d - 0.06;
  return (
    <group>
      <Box p={[(x0 + x1) / 2, y, z0 + b / 2]} s={[x1 - x0, dh, b]} m={mats.ceiling} cast={false} />
      <Box p={[(x0 + x1) / 2, y, z1 - b / 2]} s={[x1 - x0, dh, b]} m={mats.ceiling} cast={false} />
      <Box p={[x0 + b / 2, y, (z0 + z1) / 2]} s={[b, dh, z1 - z0 - 2 * b]} m={mats.ceiling} cast={false} />
      <Box p={[x1 - b / 2, y, (z0 + z1) / 2]} s={[b, dh, z1 - z0 - 2 * b]} m={mats.ceiling} cast={false} />
    </group>
  );
}

function Pendant({ x, z, mats, chandelier }: { x: number; z: number; mats: Mats; chandelier: boolean }) {
  const y = TOP - 0.62;
  if (!chandelier) return (<group><Cyl p={[x, TOP - 0.3, z]} r={0.006} h={0.6} m={mats.black} seg={6} /><mesh position={[x, y, z]} material={mats.light}><sphereGeometry args={[0.22, 20, 14]} /></mesh></group>);
  return (
    <group>
      <Cyl p={[x, TOP - 0.25, z]} r={0.01} h={0.5} m={mats.brass} seg={6} />
      {[0.32, 0.24, 0.16].map((r, i) => <Cyl key={i} p={[x, y - 0.12 + i * 0.1, z]} r={[r * 0.9, r]} h={0.1} m={i === 1 ? mats.light : mats.brass} seg={24} cast={false} />)}
    </group>
  );
}

function OpeningMesh({ o, res, mats, W, D, cut }: { o: Opening; res: Residence; mats: Mats; W: number; D: number; cut: boolean }) {
  const sp = openingSpan(o), h = sp.h, w = o.width, yc = (sp.y0 + sp.y1) / 2;
  const horiz = o.axis === "h";
  const outSign = horiz ? (o.y < D / 2 ? -1 : 1) : o.x < W / 2 ? -1 : 1;
  const rotY = horiz ? 0 : Math.PI / 2;
  const trim = mats.trim, grille = !!res.exterior.windowGrille;
  const ext = o.kind === "window" || o.kind === "entry";
  const th = ext ? T_EXT : T_INT;

  if (cut && sp.y0 > CUT_TOP) return null;
  const arch = (
    <>
      <Box p={[-(w / 2 + 0.028), 0, 0]} s={[0.08, h - 0.02, th + 0.06]} m={trim} cast={false} />
      <Box p={[w / 2 + 0.028, 0, 0]} s={[0.08, h - 0.02, th + 0.06]} m={trim} cast={false} />
      <Box p={[0, h / 2 + 0.028, 0]} s={[w + 0.12, 0.08, th + 0.06]} m={trim} cast={false} />
    </>
  );

  if (o.kind === "window") {
    if (cut) return null;
    const mull = Math.max(0, Math.floor(w / 0.65) - 1);
    return (
      <group position={[o.x, yc, o.y]} rotation={[0, rotY, 0]}>
        <Box p={[0, h / 2 - 0.03, 0]} s={[w, 0.06, 0.2]} m={mats.frame} cast={false} />
        <Box p={[0, -h / 2 + 0.03, 0]} s={[w, 0.06, 0.2]} m={mats.frame} cast={false} />
        <Box p={[-w / 2 + 0.03, 0, 0]} s={[0.06, h, 0.2]} m={mats.frame} cast={false} />
        <Box p={[w / 2 - 0.03, 0, 0]} s={[0.06, h, 0.2]} m={mats.frame} cast={false} />
        {Array.from({ length: mull }, (_, i) => <Box key={i} p={[-w / 2 + ((i + 1) * w) / (mull + 1), 0, 0]} s={[0.035, h - 0.1, 0.1]} m={mats.frame} cast={false} />)}
        {h > 0.9 && <Box p={[0, h * 0.2, 0]} s={[w - 0.1, 0.035, 0.1]} m={mats.frame} cast={false} />}
        <mesh material={mats.glass}><boxGeometry args={[w - 0.08, h - 0.08, 0.012]} /></mesh>
        <Box p={[0, -h / 2 - 0.02, outSign * 0.1]} s={[w + 0.14, 0.04, 0.3]} m={trim} cast={false} />
        {grille && Array.from({ length: Math.max(2, Math.round(h / 0.28)) }, (_, i) => <Box key={"g" + i} p={[0, -h / 2 + ((i + 0.5) * h) / Math.max(2, Math.round(h / 0.28)), outSign * 0.13]} s={[w - 0.06, 0.018, 0.018]} m={mats.frame} cast={false} />)}
        {grille && Array.from({ length: Math.max(2, Math.round(w / 0.3)) }, (_, i) => <Box key={"v" + i} p={[-w / 2 + ((i + 0.5) * w) / Math.max(2, Math.round(w / 0.3)), 0, outSign * 0.13]} s={[0.018, h - 0.06, 0.018]} m={mats.frame} cast={false} />)}
      </group>
    );
  }

  if (cut) return null;
  if (o.kind === "arch") return <group position={[o.x, yc, o.y]} rotation={[0, rotY, 0]}>{arch}</group>;

  // door / entry: leaf swings open 90° into the private (or inner) side
  let s = -1;
  if (o.kind === "door") {
    const n: [number, number] = horiz ? [0, 1] : [1, 0];
    const A = roomAt(res, o.x - n[0] * 0.3, o.y - n[1] * 0.3), B = roomAt(res, o.x + n[0] * 0.3, o.y + n[1] * 0.3);
    s = isPrivate(B) && !isPrivate(A) ? 1 : isPrivate(A) ? -1 : 1;
  }
  const mat = o.kind === "entry" ? mats.entryDoor : mats.door;
  const double = o.kind === "entry" && w > 1.5;
  const sideKey = o.kind === "entry" ? -outSign : s; // entry opens toward the interior
  const L = (along: number, len: number, key: string) => <group key={key}><Box p={[along, 0, sideKey * len * 0.5]} s={[0.045, h - 0.04, len]} m={mat} cast={false} /></group>;
  return (
    <group position={[o.x, yc, o.y]} rotation={[0, rotY, 0]}>
      {arch}
      {double ? <>{L(-w / 2 + 0.03, w / 2 - 0.05, "a")}{L(w / 2 - 0.03, w / 2 - 0.05, "b")}</> : L(-w / 2 + 0.03, w - 0.06, "a")}
    </group>
  );
}
