import type { Residence, Room, Fixture } from "@/data/schema";
import { FLOOR_Y } from "./build";

export type ItemType = "sofa" | "coffee" | "rug" | "armchair" | "plant" | "bed" | "diningSet" | "island" | "fridge" | "wc" | "basin" | "shower" | "sidetable" | "floorlamp" | "ottoman" | "console";
const DEF: Record<string, [number, number]> = { sofa: [2.3, 0.95], armchair: [0.85, 0.85], coffee: [1.1, 0.6], rug: [2.9, 2.0], plant: [0.5, 0.5], sidetable: [0.45, 0.45], floorlamp: [0.35, 0.35], ottoman: [0.6, 0.6], island: [1.9, 0.85], fridge: [0.75, 0.7], console: [1.2, 0.35], diningSet: [1.75, 1.95] };
const FACE = { N: Math.PI, S: 0, E: Math.PI / 2, W: -Math.PI / 2 } as const;
export interface Item { id: string; type: ItemType; x: number; z: number; rot: number; w: number; d: number; room: string; meta?: Record<string, number> }
interface Rect { x0: number; x1: number; z0: number; z1: number }
interface Cand { x: number; z: number; rot: number; c?: number }
type Side = "N" | "S" | "W" | "E";

const rectOf = (x: number, z: number, w: number, d: number, rot: number): Rect => {
  const sw = Math.abs(Math.sin(rot)) > 0.5; const hw = (sw ? d : w) / 2, hd = (sw ? w : d) / 2;
  return { x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd };
};
const hit = (a: Rect, b: Rect, m = 0) => a.x0 < b.x1 + m && a.x1 > b.x0 - m && a.z0 < b.z1 + m && a.z1 > b.z0 - m;
const SIDE = {
  N: { rot: 0 }, S: { rot: Math.PI }, W: { rot: Math.PI / 2 }, E: { rot: -Math.PI / 2 },
} as const;
const wallLen = (m: Room, s: Side) => (s === "N" || s === "S" ? m.w : m.d);
function wallPose(m: Room, s: Side, u: number, depth: number) {
  const k = 0.14 + depth;
  if (s === "N") return { x: m.x + u, z: m.y + k };
  if (s === "S") return { x: m.x + u, z: m.y + m.d - k };
  if (s === "W") return { x: m.x + k, z: m.y + u };
  return { x: m.x + m.w - k, z: m.y + u };
}
const cardinal = (dx: number, dz: number): [number, number] => (Math.abs(dx) > Math.abs(dz) ? [Math.sign(dx), 0] : [0, Math.sign(dz) || 1]);

export function layoutHouse(r: Residence, path: [number, number][]): Item[] {
  const items: Item[] = []; let nid = 0;
  const hasDining = r.rooms.some((m) => m.kind === "dining");

  for (const room of r.rooms) {
    const manual = r.decor?.filter((q) => q.room === room.id);
    if (manual?.length) {
      for (const q of manual) { const [dw, dd] = DEF[q.type]; items.push({ id: `i${nid++}`, type: q.type as ItemType, x: q.x, z: q.z, rot: FACE[q.face ?? "S"], w: q.w ?? dw, d: q.d ?? dd, room: room.id }); }
      continue;
    }
    const fx = r.fixtures.filter((f) => f.room === room.id);
    const obstacles: Rect[] = fx.map((f) => ({ x0: f.x - 0.02, x1: f.x + f.w + 0.02, z0: f.y - 0.02, z1: f.y + f.d + 0.02 }));
    for (const o of r.openings) {
      if (o.kind === "window") continue;
      if (o.x < room.x - 0.2 || o.x > room.x + room.w + 0.2 || o.y < room.y - 0.2 || o.y > room.y + room.d + 0.2) continue;
      const hw = o.width / 2 + 0.1;
      obstacles.push(o.axis === "h" ? { x0: o.x - hw, x1: o.x + hw, z0: o.y - 0.9, z1: o.y + 0.9 } : { x0: o.x - 0.9, x1: o.x + 0.9, z0: o.y - hw, z1: o.y + hw });
    }
    const placed: Rect[] = [];
    const inside = (rc: Rect) => rc.x0 >= room.x + 0.13 && rc.x1 <= room.x + room.w - 0.13 && rc.z0 >= room.y + 0.13 && rc.z1 <= room.y + room.d - 0.13;
    const penalty = (rc: Rect) => {
      let p = inside(rc) ? 0 : 1000;
      for (const o of obstacles) if (hit(rc, o)) p += 100;
      for (const q of placed) if (hit(rc, q, 0.05)) p += 100;
      for (const [px, pz] of path) if (px > rc.x0 - 0.4 && px < rc.x1 + 0.4 && pz > rc.z0 - 0.4 && pz < rc.z1 + 0.4) { p += 45; break; }
      return p;
    };
    const place = (type: ItemType, w: number, d: number, cands: Cand[], essential = false, meta?: Record<string, number>, solid = true) => {
      let best: { c: Cand; t: number; p: number } | null = null;
      for (const c of cands) {
        const p = solid ? penalty(rectOf(c.x, c.z, w, d, c.rot)) : (inside(rectOf(c.x, c.z, w, d, c.rot)) ? 0 : 1000);
        const t = p + (c.c ?? 0);
        if (!best || t < best.t) best = { c, t, p };
      }
      if (!best || (best.p >= 100 && !essential)) return null;
      const it: Item = { id: `i${nid++}`, type, x: best.c.x, z: best.c.z, rot: best.c.rot, w, d, room: room.id, meta };
      items.push(it); if (solid) placed.push(rectOf(it.x, it.z, w, d, it.rot));
      return it;
    };
    const winOn = (s: Side, u: number, w: number) => r.openings.some((o) => {
      if (o.kind !== "window") return false;
      const line = s === "N" ? room.y : s === "S" ? room.y + room.d : s === "W" ? room.x : room.x + room.w;
      const horiz = s === "N" || s === "S";
      if (horiz !== (o.axis === "h") || Math.abs((horiz ? o.y : o.x) - line) > 0.05) return false;
      const a = (horiz ? o.x - room.x : o.y - room.y); return Math.abs(a - u) < o.width / 2 + w / 2;
    });
    const wallCands = (w: number, d: number, sides: Side[] = ["N", "S", "W", "E"], winCost = 0): Cand[] => {
      const out: Cand[] = [];
      for (const s of sides) {
        const len = wallLen(room, s);
        for (let u = w / 2 + 0.2; u <= len - w / 2 - 0.2 + 1e-6; u += 0.3) {
          const p = wallPose(room, s, u, d / 2);
          out.push({ x: p.x, z: p.z, rot: SIDE[s].rot, c: Math.abs(u - len / 2) * 0.08 + (winCost && winOn(s, u, w) ? winCost : 0) });
        }
      }
      return out;
    };
    const corners = (w: number, d: number): Cand[] => [
      { x: room.x + 0.14 + w / 2, z: room.y + 0.14 + d / 2, rot: 0 }, { x: room.x + room.w - 0.14 - w / 2, z: room.y + 0.14 + d / 2, rot: 0 },
      { x: room.x + 0.14 + w / 2, z: room.y + room.d - 0.14 - d / 2, rot: 0 }, { x: room.x + room.w - 0.14 - w / 2, z: room.y + room.d - 0.14 - d / 2, rot: 0 },
    ];
    const plant = () => place("plant", 0.5, 0.5, corners(0.5, 0.5).map((c) => ({ ...c, c: 0 })));

    if (room.kind === "living") {
      const tv = fx.find((f) => f.kind === "tv-unit");
      if (tv) {
        const c = { x: tv.x + tv.w / 2, z: tv.y + tv.d / 2 };
        const n = tv.w < tv.d ? ([Math.sign(room.x + room.w / 2 - c.x) || 1, 0] as [number, number]) : ([0, Math.sign(room.y + room.d / 2 - c.z) || 1] as [number, number]);
        const lat: [number, number] = [-n[1], n[0]], f: [number, number] = [-n[0], -n[1]], rot = Math.atan2(f[0], f[1]);
        const cands: Cand[] = [];
        for (const a of [2.9, 2.5, 3.3, 2.1]) for (const l of [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8]) cands.push({ x: c.x + n[0] * a + lat[0] * l, z: c.z + n[1] * a + lat[1] * l, rot, c: Math.abs(a - 2.9) * 0.3 + Math.abs(l) * 0.2 });
        const sofa = place("sofa", 2.3, 0.95, cands, true);
        if (sofa) {
          const cp = { x: sofa.x + f[0] * 1.55, z: sofa.z + f[1] * 1.55 };
          place("rug", 2.9, 2.0, [{ x: sofa.x + f[0] * 0.95, z: sofa.z + f[1] * 0.95, rot }], true, undefined, false);
          place("coffee", 1.1, 0.6, [{ ...cp, rot }], false);
          for (const sg of [1, -1]) place("armchair", 0.85, 0.85, [{ x: cp.x + lat[0] * 1.9 * sg, z: cp.z + lat[1] * 1.9 * sg, rot: Math.atan2(-lat[0] * sg, -lat[1] * sg) }]);
        }
      } else {
        place("sofa", 2.3, 0.95, wallCands(2.3, 0.95), true);
      }
      plant();
    } else if (room.kind === "dining") {
      const cands: Cand[] = [];
      for (const dx of [0, 0.4, -0.4, 0.8, -0.8]) for (const dz of [0, 0.3, -0.3]) for (const rot of [0, Math.PI / 2]) cands.push({ x: room.x + room.w / 2 + dx, z: room.y + room.d / 2 + dz, rot });
      place("diningSet", 1.75, 1.95, cands, true); plant();
    } else if (room.kind === "kitchen") {
      const big = room.w * room.d >= 17 && !hasDining;
      if (big) {
        const cands: Cand[] = [];
        for (const dx of [0, 0.4, -0.4]) for (const dz of [0.9, 1.3, 0.5]) cands.push({ x: room.x + room.w / 2 + dx, z: room.y + room.d - 1.7 + dz - 0.9, rot: 0, c: dz * 0.1 });
        place("diningSet", 1.75, 1.95, cands, false);
      }
      const ic: Cand[] = [];
      for (const dx of [0, 0.4, -0.4, 0.8, -0.8]) for (const dz of [0, 0.4, -0.4, 0.8, -0.8]) for (const rot of [0, Math.PI / 2]) ic.push({ x: room.x + room.w / 2 + dx, z: room.y + room.d / 2 + dz - (big ? 1.1 : 0), rot, c: Math.abs(dx) * 0.1 + Math.abs(dz) * 0.1 });
      place("island", 1.5, 0.85, ic, false);
      place("fridge", 0.75, 0.7, wallCands(0.75, 0.7));
    } else if (room.kind === "master" || room.kind === "bedroom") {
      const bw = room.kind === "master" ? 1.8 : 1.6;
      place("bed", bw + 1.0, 2.15, wallCands(bw + 1.0, 2.15, ["N", "S", "W", "E"], 3), true, { bedW: bw });
    } else if (room.kind === "bath" || room.kind === "ensuite") {
      place("shower", 0.95, 0.95, corners(0.95, 0.95), true);
      place("wc", 0.42, 0.72, wallCands(0.42, 0.72), true);
      place("basin", 0.55, 0.45, wallCands(0.55, 0.45), true);
    } else if (room.kind === "hall") {
      plant();
    }
  }
  return items;
}

/** Where the camera should look when it stops in a room. */
export function focusFor(r: Residence, items: Item[], room: Room, stand: [number, number], dir: [number, number]): [number, number, number] {
  const mine = items.filter((i) => i.room === room.id);
  const fx = r.fixtures.filter((f: Fixture) => f.room === room.id);
  const cen = (f: Fixture, y: number): [number, number, number] => [f.x + f.w / 2, FLOOR_Y + y, f.y + f.d / 2];
  let t: [number, number, number] | undefined;
  if (room.kind === "living") { const f = fx.find((q) => q.kind === "tv-unit"); if (f) t = cen(f, 1.25); }
  else if (room.kind === "kitchen") { const k = fx.filter((q) => q.kind === "kitchen-run"); if (k.length) t = [k.reduce((s, q) => s + q.x + q.w / 2, 0) / k.length, FLOOR_Y + 1.3, k.reduce((s, q) => s + q.y + q.d / 2, 0) / k.length]; }
  else if (room.kind === "store") { const f = fx.find((q) => q.kind === "shelving"); if (f) t = cen(f, 1.0); }
  else if (room.kind === "bedroom" || room.kind === "master") { const b = mine.find((i) => i.type === "bed"); if (b) t = [b.x, FLOOR_Y + 1.0, b.z]; }
  else if (room.kind === "dining") { const b = mine.find((i) => i.type === "diningSet"); if (b) t = [b.x, FLOOR_Y + 0.8, b.z]; }
  else if (room.kind === "bath" || room.kind === "ensuite") { const b = mine.find((i) => i.type === "shower"); if (b) t = [b.x, FLOOR_Y + 1.1, b.z]; }
  if (!t || Math.hypot(t[0] - stand[0], t[2] - stand[1]) < 1.9) t = [stand[0] + dir[0] * 3, FLOOR_Y + 1.2, stand[1] + dir[1] * 3];
  return t;
}
