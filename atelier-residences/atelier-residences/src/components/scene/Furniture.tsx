"use client";
import type { Fixture, Residence } from "@/data/schema";
import { FLOOR_Y, roomAt } from "@/lib/build";
import type { Item } from "@/lib/layout";
import { Box, Cyl } from "./prims";
import type { Mats } from "./useMats";
import type { Handlers } from "@/lib/selection";

type V3 = [number, number, number];

export default function Furniture({ res, items, mats, h }: { res: Residence; items: Item[]; mats: Mats; h: Handlers }) {
  return (
    <group>
      {items.map((it) => (
        <group key={it.id} position={[it.x, FLOOR_Y, it.z]} rotation={[0, it.rot, 0]}>
          <ItemMesh it={it} mats={{ ...mats, cabinet: mats.rooms.get(it.room)?.cabinet ?? mats.cabinet }} />
        </group>
      ))}
      {res.fixtures.map((f) => <FixtureMesh key={f.id} f={f} res={res} mats={mats} h={h} />)}
      {res.openings.filter((o) => o.kind === "window" && o.width >= 1.0).map((o) => <Curtains key={o.id} o={o} res={res} mats={mats} />)}
    </group>
  );
}

function ItemMesh({ it, mats }: { it: Item; mats: Mats }) {
  const { w, d } = it;
  switch (it.type) {
    case "sofa": return <Sofa w={w} d={d} mats={mats} />;
    case "armchair": return <Sofa w={w} d={d} mats={mats} chair />;
    case "rug": return <Box p={[0, 0.008, 0]} s={[w, 0.016, d]} m={mats.rug} cast={false} />;
    case "coffee": return <group><Box p={[0, 0.2, 0]} s={[w, 0.4, d]} m={mats.stone} /><Box p={[0, 0.42, 0]} s={[w - 0.2, 0.025, d - 0.15]} m={mats.wood} cast={false} /></group>;
    case "plant": return <Plant mats={mats} />;
    case "bed": return <Bed bw={it.meta?.bedW ?? 1.6} d={d} mats={mats} />;
    case "diningSet": return <Dining mats={mats} />;
    case "island": {
      const n = Math.max(2, Math.floor(w / 0.62)), ys = (i: number) => -((n - 1) * 0.6) / 2 + i * 0.6;
      return (
        <group>
          <Box p={[0, 0.43, 0]} s={[w - 0.08, 0.86, d - 0.04]} m={mats.cabinet} />
          <Box p={[0, 0.9, 0.02]} s={[w, 0.05, d + 0.1]} m={mats.stone} />
          {[-1, 1].map((sd) => <Box key={sd} p={[sd * (w / 2 - 0.02), 0.45, 0.02]} s={[0.04, 0.9, d + 0.1]} m={mats.stone} />)}
          <Box p={[0, 0.06, -0.01]} s={[w - 0.2, 0.1, d - 0.1]} m={mats.black} cast={false} />
          <Lines len={w - 0.1} h={0.7} y={0.45} z={-d / 2 - 0.003} mats={mats} handles />
          {Array.from({ length: n }, (_, i) => (
            <group key={i} position={[ys(i), 0, d / 2 + 0.42]}>
              <Cyl p={[0, 0.66, 0]} r={0.17} h={0.06} m={mats.wood} />
              <Box p={[0, 0.9, 0.12]} s={[0.3, 0.2, 0.04]} m={mats.wood} cast={false} />
              <Cyl p={[0, 0.33, 0]} r={0.025} h={0.66} m={mats.black} seg={8} />
              <Cyl p={[0, 0.3, 0]} r={0.15} h={0.02} m={mats.black} seg={12} />
            </group>
          ))}
          {[-0.5, 0, 0.5].filter((x) => Math.abs(x) < w / 2 - 0.2).map((x, i) => (
            <group key={"p" + i} position={[x * (w / 1.1), 0, 0]}>
              <Cyl p={[0, 2.15, 0]} r={0.004} h={1.3} m={mats.black} seg={4} cast={false} />
              <mesh position={[0, 1.5, 0]} material={mats.light}><sphereGeometry args={[0.13, 14, 12]} /></mesh>
            </group>
          ))}
        </group>
      );
    }
    case "sidetable": return (
      <group>
        <Cyl p={[0, 0.24, 0]} r={0.2} h={0.03} m={mats.stone} seg={20} />
        <Cyl p={[0, 0.12, 0]} r={0.02} h={0.24} m={mats.black} seg={8} />
        <Cyl p={[0, 0.5, 0]} r={0.2} h={0.03} m={mats.wood} seg={20} />
        <Cyl p={[0, 0.7, 0]} r={0.012} h={0.4} m={mats.black} seg={6} />
        <mesh position={[0, 0.82, 0]} material={mats.light}><cylinderGeometry args={[0.09, 0.14, 0.18, 14]} /></mesh>
      </group>
    );
    case "floorlamp": return (
      <group>
        <Cyl p={[0, 0.01, 0]} r={0.14} h={0.02} m={mats.black} seg={16} />
        <Cyl p={[0, 0.85, 0]} r={0.014} h={1.7} m={mats.black} seg={8} />
        <mesh position={[0, 1.65, 0]} material={mats.light}><cylinderGeometry args={[0.13, 0.19, 0.3, 16]} /></mesh>
      </group>
    );
    case "ottoman": return <group><Box p={[0, 0.2, 0]} s={[w, 0.4, d]} m={mats.fabricDark} /><Box p={[0, 0.41, 0]} s={[w - 0.04, 0.06, d - 0.04]} m={mats.fabric} /></group>;
    case "console": return (
      <group>
        <Box p={[0, 0.72, 0]} s={[w, 0.04, d]} m={mats.wood} />
        {[-1, 1].map((sd) => <Box key={sd} p={[sd * (w / 2 - 0.03), 0.36, 0]} s={[0.04, 0.72, d - 0.04]} m={mats.black} cast={false} />)}
        <Box p={[0, 0.3, 0]} s={[w - 0.1, 0.03, d - 0.06]} m={mats.wood} cast={false} />
      </group>
    );
    case "fridge": return <group><Box p={[0, 0.9, 0]} s={[w, 1.8, d]} m={mats.steel} /><Box p={[-w / 2 + 0.07, 1.05, d / 2 + 0.01]} s={[0.02, 0.5, 0.02]} m={mats.black} cast={false} /><Box p={[0, 1.2, d / 2 + 0.002]} s={[w, 0.01, 0.004]} m={mats.black} cast={false} /></group>;
    case "wc": return (
      <group>
        <Box p={[0, 0.2, 0.08]} s={[0.36, 0.4, 0.5]} m={mats.ceramic} />
        <Box p={[0, 0.41, 0.08]} s={[0.38, 0.03, 0.52]} m={mats.ceramic} />
        <Box p={[0, 0.58, -0.3]} s={[0.38, 0.4, 0.14]} m={mats.ceramic} />
      </group>
    );
    case "basin": return (
      <group>
        <Cyl p={[0, 0.38, -0.05]} r={0.07} h={0.76} m={mats.ceramic} seg={14} />
        <Box p={[0, 0.82, 0]} s={[0.55, 0.14, 0.42]} m={mats.ceramic} />
        <Cyl p={[0, 0.98, -0.14]} r={0.014} h={0.2} m={mats.steel} seg={8} />
        <Box p={[0, 1.55, -d / 2 + 0.01]} s={[0.5, 0.7, 0.02]} m={mats.mirror} cast={false} />
      </group>
    );
    case "shower": return (
      <group>
        <Box p={[0, 0.025, 0]} s={[w, 0.05, d]} m={mats.ceramic} />
        <mesh position={[w / 2 - 0.01, 1.05, 0]} material={mats.glass}><boxGeometry args={[0.012, 2.0, d]} /></mesh>
        <mesh position={[0, 1.05, d / 2 - 0.01]} material={mats.glass}><boxGeometry args={[w, 2.0, 0.012]} /></mesh>
        <Cyl p={[-w / 2 + 0.1, 1.2, -d / 2 + 0.06]} r={0.012} h={2.2} m={mats.black} seg={8} />
        <Cyl p={[-w / 2 + 0.2, 2.15, -d / 2 + 0.2]} r={0.11} h={0.02} m={mats.black} seg={16} />
      </group>
    );
  }
}

function Sofa({ w, d, mats, chair = false }: { w: number; d: number; mats: Mats; chair?: boolean }) {
  const armW = chair ? 0.14 : 0.2, n = chair ? 1 : 3;
  return (
    <group>
      <Box p={[0, 0.17, 0]} s={[w, 0.34, d]} m={mats.fabricDark} />
      <Box p={[0, 0.62, -d / 2 + 0.11]} s={[w, 0.56, 0.22]} m={mats.fabric} />
      <Box p={[-w / 2 + armW / 2, 0.38, 0]} s={[armW, 0.46, d]} m={mats.fabric} />
      <Box p={[w / 2 - armW / 2, 0.38, 0]} s={[armW, 0.46, d]} m={mats.fabric} />
      {Array.from({ length: n }, (_, i) => <Box key={i} p={[-(w - 2 * armW) / 2 + ((i + 0.5) * (w - 2 * armW)) / n, 0.42, 0.1]} s={[(w - 2 * armW) / n - 0.02, 0.14, d - 0.3]} m={mats.fabric} />)}
      {!chair && [-0.8, 0.8].map((x, i) => <Box key={"c" + i} p={[x, 0.66, -d / 2 + 0.34]} s={[0.42, 0.38, 0.12]} m={mats.stone} r={[0.2, 0, 0]} cast={false} />)}
    </group>
  );
}

function Plant({ mats }: { mats: Mats }) {
  return (
    <group>
      <Cyl p={[0, 0.2, 0]} r={[0.2, 0.15]} h={0.4} m={mats.pot} />
      {[[0, 0.8, 0, 0.3], [0.12, 1.05, 0.05, 0.22], [-0.1, 0.95, -0.06, 0.24], [0.02, 1.25, 0, 0.16]].map(([x, y, z, r], i) => <mesh key={i} position={[x, y, z]} material={mats.plantG} castShadow><icosahedronGeometry args={[r, 1]} /></mesh>)}
    </group>
  );
}

function Bed({ bw, d, mats }: { bw: number; d: number; mats: Mats }) {
  const L = 2.0, z0 = -d / 2;
  const stand = (s: number) => (
    <group position={[s * (bw / 2 + 0.3), 0, z0 + 0.26]}>
      <Box p={[0, 0.22, 0]} s={[0.46, 0.44, 0.42]} m={mats.wood} />
      <Cyl p={[0, 0.64, 0]} r={0.015} h={0.4} m={mats.black} seg={8} />
      <mesh position={[0, 0.9, 0]} material={mats.light}><cylinderGeometry args={[0.1, 0.15, 0.2, 14]} /></mesh>
    </group>
  );
  return (
    <group>
      <Box p={[0, 0.5, z0 + 0.05]} s={[bw + 0.2, 1.0, 0.1]} m={mats.wood} />
      <Box p={[0, 0.17, z0 + 0.1 + L / 2]} s={[bw + 0.06, 0.34, L]} m={mats.wood} />
      <Box p={[0, 0.45, z0 + 0.1 + L / 2]} s={[bw - 0.04, 0.22, L - 0.1]} m={mats.linen} />
      <Box p={[0, 0.575, z0 + 0.1 + L * 0.65]} s={[bw - 0.02, 0.04, L * 0.7]} m={mats.fabric} />
      {[-1, 1].map((s) => <Box key={s} p={[s * bw * 0.24, 0.62, z0 + 0.5]} s={[bw * 0.4, 0.14, 0.4]} m={mats.linen} />)}
      <Box p={[0, 0.6, z0 + 0.1 + L - 0.15]} s={[bw - 0.02, 0.06, 0.3]} m={mats.fabricDark} cast={false} />
      {stand(-1)}{stand(1)}
    </group>
  );
}

function Dining({ mats }: { mats: Mats }) {
  const chair = (x: number, z: number, rot: number, k: string) => (
    <group key={k} position={[x, 0, z]} rotation={[0, rot, 0]}>
      <Box p={[0, 0.45, 0]} s={[0.42, 0.05, 0.42]} m={mats.wood} />
      <Box p={[0, 0.78, -0.2]} s={[0.42, 0.55, 0.04]} m={mats.wood} />
      {[[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]].map(([a, b], i) => <Box key={i} p={[a, 0.22, b]} s={[0.04, 0.44, 0.04]} m={mats.black} cast={false} />)}
    </group>
  );
  return (
    <group>
      <Box p={[0, 0.74, 0]} s={[1.6, 0.05, 0.9]} m={mats.wood} />
      {[[-0.7, -0.35], [0.7, -0.35], [-0.7, 0.35], [0.7, 0.35]].map(([a, b], i) => <Box key={i} p={[a, 0.36, b]} s={[0.06, 0.72, 0.06]} m={mats.black} cast={false} />)}
      {[-0.4, 0.4].flatMap((x, i) => [chair(x, -0.7, 0, `a${i}`), chair(x, 0.7, Math.PI, `b${i}`)])}
      {chair(-1.0, 0, -Math.PI / 2, "e1")}{chair(1.0, 0, Math.PI / 2, "e2")}
    </group>
  );
}

/* ───────── built-ins (read from res.fixtures) ───────── */
function Lines({ len, h, y, z, mats, handles }: { len: number; h: number; y: number; z: number; mats: Mats; handles?: boolean }) {
  const n = Math.max(1, Math.round(len / 0.55));
  return (
    <group>
      {Array.from({ length: n - 1 }, (_, i) => <Box key={i} p={[-len / 2 + ((i + 1) * len) / n, y, z]} s={[0.008, h, 0.004]} m={mats.black} cast={false} recv={false} />)}
      {handles && Array.from({ length: n }, (_, i) => <Box key={"h" + i} p={[-len / 2 + ((i + 0.5) * len) / n + 0.04, y + h * 0.2, z + 0.012]} s={[0.012, 0.16, 0.014]} m={mats.black} cast={false} recv={false} />)}
    </group>
  );
}

function FixtureMesh({ f, res, mats: base, h }: { f: Fixture; res: Residence; mats: Mats; h: Handlers }) {
  const mats = { ...base, cabinet: base.rooms.get(f.room)?.cabinet ?? base.cabinet };
  const room = res.rooms.find((r) => r.id === f.room)!;
  const cx = f.x + f.w / 2, cz = f.y + f.d / 2;
  const alongZ = f.w < f.d, len = alongZ ? f.d : f.w, dep = alongZ ? f.w : f.d;
  const rcx = room.x + room.w / 2, rcz = room.y + room.d / 2;
  const nx = alongZ ? Math.sign(rcx - cx) || 1 : 0, nz = alongZ ? 0 : Math.sign(rcz - cz) || 1;
  const rot = Math.atan2(nx, nz);
  const g = (kids: React.ReactNode) => <group position={[cx, FLOOR_Y, cz]} rotation={[0, rot, 0]} {...h({ kind: "cabinet", room: f.room })}>{kids}</group>;
  const fr = dep / 2 + 0.003;
  switch (f.kind) {
    case "tv-unit": return g(<>
      <Box p={[0, 0.25, 0]} s={[len, 0.5, dep]} m={mats.cabinet} />
      <Lines len={len} h={0.44} y={0.25} z={fr} mats={mats} />
      <Box p={[0, 1.25, -dep / 2 + 0.03]} s={[len, 2.5, 0.06]} m={mats.panel} />
      {Array.from({ length: Math.floor(len / 0.09) }, (_, i) => <Box key={i} p={[-len / 2 + 0.05 + i * 0.09, 1.25, -dep / 2 + 0.075]} s={[0.04, 2.5, 0.03]} m={mats.panel} cast={false} />)}
      <Box p={[0, 1.55, -dep / 2 + 0.13]} s={[Math.min(1.5, len - 0.4), 0.85, 0.05]} m={mats.tvScreen} />
      <Box p={[0, 2.05, -dep / 2 + 0.2]} s={[len - 0.2, 0.04, 0.3]} m={mats.cabinet} />
    </>);
    case "kitchen-run": {
      const back = alongZ ? (nx > 0 ? cx - dep / 2 - room.x : room.x + room.w - (cx + dep / 2)) : (nz > 0 ? cz - dep / 2 - room.y : room.y + room.d - (cz + dep / 2));
      const onWall = back < 0.3;
      return g(<>
        <Box p={[0, 0.045, 0]} s={[len - 0.04, 0.09, dep - 0.08]} m={mats.black} cast={false} />
        <Box p={[0, 0.49, 0]} s={[len, 0.8, dep]} m={mats.cabinet} />
        <Box p={[0, 0.915, 0.012]} s={[len + 0.01, 0.045, dep + 0.04]} m={mats.stone} />
        {onWall && <Box p={[0, 1.24, -dep / 2 + 0.012]} s={[len, 0.6, 0.024]} m={mats.stone} cast={false} />}
        <Lines len={len} h={0.74} y={0.49} z={fr} mats={mats} handles />
        {f.detail === "sink" && <group position={[0, 0.94, 0.02]}>
          <Box p={[0, 0, 0]} s={[Math.min(0.8, len - 0.3), 0.012, 0.42]} m={mats.steel} cast={false} />
          <Box p={[0, 0.001, 0]} s={[Math.min(0.7, len - 0.4), 0.014, 0.34]} m={mats.black} cast={false} />
          <Cyl p={[0, 0.16, -0.2]} r={0.012} h={0.3} m={mats.steel} seg={8} />
          <Box p={[0, 0.3, -0.12]} s={[0.018, 0.018, 0.2]} m={mats.steel} cast={false} />
        </group>}
        {f.detail === "hob" && <group position={[0, 0.942, 0.02]}>
          <Box p={[0, 0, 0]} s={[0.6, 0.012, 0.5]} m={mats.black} cast={false} />
          {[[-0.14, -0.1], [0.14, -0.1], [-0.14, 0.12], [0.14, 0.12]].map(([a, b], i) => <Cyl key={i} p={[a, 0.01, b]} r={0.075} h={0.004} m={mats.steel} seg={20} />)}
        </group>}
      </>);
    }
    case "wall-cabinets": return g(<>
      <Box p={[0, 1.9, 0]} s={[len, f.h, dep]} m={mats.cabinet} />
      <Lines len={len} h={f.h - 0.06} y={1.9} z={fr} mats={mats} handles />
      <Box p={[0, 1.48, dep / 2 - 0.05]} s={[len - 0.1, 0.02, 0.05]} m={mats.light} cast={false} />
    </>);
    case "wardrobe": return g(<>
      <Box p={[0, f.h / 2, 0]} s={[len, f.h, dep]} m={mats.cabinet} />
      <Lines len={len} h={f.h - 0.1} y={f.h / 2} z={fr} mats={mats} handles />
    </>);
    case "shelving": return g(<>
      {[-1, 1].map((s) => <Box key={s} p={[s * (len / 2 - 0.02), f.h / 2, 0]} s={[0.04, f.h, dep]} m={mats.cabinet} />)}
      <Box p={[0, f.h / 2, -dep / 2 + 0.01]} s={[len, f.h, 0.02]} m={mats.cabinet} />
      {Array.from({ length: 6 }, (_, i) => <Box key={i} p={[0, 0.05 + (i * (f.h - 0.1)) / 5, 0]} s={[len - 0.04, 0.03, dep]} m={mats.cabinet} />)}
    </>);
    default: return null;
  }
}

function Curtains({ o, res, mats }: { o: import("@/data/schema").Opening; res: Residence; mats: Mats }) {
  const horiz = o.axis === "h", W = res.footprint.w, D = res.footprint.d;
  const outSign = horiz ? (o.y < D / 2 ? -1 : 1) : o.x < W / 2 ? -1 : 1;
  const inN: V3 = horiz ? [0, 0, -outSign] : [-outSign, 0, 0];
  const room = roomAt(res, o.x + inN[0] * 0.4, o.y + inN[2] * 0.4);
  if (!room || !["living", "bedroom", "master"].includes(room.kind)) return null;
  const w = o.width, z = -outSign * 0.21;
  return (
    <group position={[o.x, FLOOR_Y + 1.42, o.y]} rotation={[0, horiz ? 0 : Math.PI / 2, 0]}>
      <mesh position={[0, 0, z]} material={mats.sheer}><planeGeometry args={[w + 0.3, 2.7]} /></mesh>
      {[-1, 1].map((s) => <Box key={s} p={[s * (w / 2 + 0.22), 0, z - outSign * 0.03]} s={[0.5, 2.7, 0.07]} m={mats.curtain} cast={false} />)}
      <Box p={[0, 1.38, z]} s={[w + 1.0, 0.025, 0.025]} m={mats.black} cast={false} />
    </group>
  );
}
