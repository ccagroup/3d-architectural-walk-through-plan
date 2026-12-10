import type { Residence, Room, Opening } from "@/data/schema";

/** All vertical dimensions in metres. Interior finished floor sits on a 0.45 m plinth. */
export const FLOOR_Y = 0.45;
export const CEIL = 3.0;
export const TOP = FLOOR_Y + CEIL;       // underside of ceiling / top of walls
export const T_EXT = 0.24;
export const T_INT = 0.12;
export const EYE_Y = FLOOR_Y + 1.65;     // human eye height inside the house
export const CUT_TOP = FLOOR_Y + 1.25;   // wall height in dollhouse cutaway

export interface Box {
  kind: "wall" | "band" | "base";
  pos: [number, number, number];
  size: [number, number, number];
  outIdx?: number;                       // BoxGeometry face index that faces the street/garden
  axis?: "h" | "v";
  rooms?: [string | undefined, string | undefined]; // room on the + face / room on the - face
}

export function openingSpan(o: Opening) {
  const sill = o.kind === "window" ? o.sill ?? 0.95 : 0;
  const h = o.height ?? (o.kind === "window" ? (sill > 1.2 ? 0.6 : 1.3) : o.kind === "entry" ? 2.4 : o.kind === "arch" ? 2.3 : 2.1);
  return { y0: FLOOR_Y + sill, y1: FLOOR_Y + sill + h, h };
}

/** True when two rooms are declared open to each other (either direction). */
export const isOpen = (r: Residence, a: string, b: string) => !!(r.rooms.find((m) => m.id === a)?.openTo?.includes(b) || r.rooms.find((m) => m.id === b)?.openTo?.includes(a));

interface Seg { axis: "h" | "v"; c: number; a: number; b: number; ext: boolean; out: 1 | -1 }

/** Collapse room edges into unique wall segments. Edges covered once = exterior, twice = partition. */
export const wallSegments = (r: Residence) => segments(r);
export interface WallSeg { axis: "h" | "v"; c: number; a: number; b: number; ext: boolean }
function segments(r: Residence): Seg[] {
  const lines = new Map<string, { axis: "h" | "v"; c: number; list: { a: number; b: number; side: 1 | -1; id: string }[] }>();
  const add = (axis: "h" | "v", c: number, a: number, b: number, side: 1 | -1, id: string) => {
    const k = axis + c.toFixed(3);
    if (!lines.has(k)) lines.set(k, { axis, c, list: [] });
    lines.get(k)!.list.push({ a, b, side, id });
  };
  for (const m of r.rooms) {
    add("h", m.y, m.x, m.x + m.w, 1, m.id); add("h", m.y + m.d, m.x, m.x + m.w, -1, m.id);
    add("v", m.x, m.y, m.y + m.d, 1, m.id); add("v", m.x + m.w, m.y, m.y + m.d, -1, m.id);
  }
  const out: Seg[] = [];
  for (const L of lines.values()) {
    const pts = [...new Set(L.list.flatMap((l) => [l.a, l.b].map((v) => +v.toFixed(4))))].sort((x, y) => x - y);
    for (let i = 0; i < pts.length - 1; i++) {
      const p = pts[i], q = pts[i + 1];
      const cov = L.list.filter((l) => l.a <= p + 1e-6 && l.b >= q - 1e-6);
      if (!cov.length) continue;
      if (cov.length === 2 && isOpen(r, cov[0].id, cov[1].id)) continue; // open-plan edge: no wall
      const ext = cov.length === 1, o = (ext ? -cov[0].side : 1) as 1 | -1;
      const prev = out[out.length - 1];
      if (prev && prev.axis === L.axis && prev.c === L.c && prev.ext === ext && prev.out === o && Math.abs(prev.b - p) < 1e-6) prev.b = q;
      else out.push({ axis: L.axis, c: L.c, a: p, b: q, ext, out: o });
    }
  }
  return out;
}

export function buildWalls(r: Residence, top = TOP): Box[] {
  const res: Box[] = [];
  for (const s of segments(r)) {
    const t = s.ext ? T_EXT : T_INT, h = s.axis === "h";
    const a0 = s.a - (h ? 0 : t / 2), b0 = s.b + (h ? 0 : t / 2);
    const ops = r.openings
      .filter((o) => o.axis === s.axis && Math.abs((h ? o.y : o.x) - s.c) < 0.05 && (h ? o.x : o.y) > s.a - 1e-3 && (h ? o.x : o.y) < s.b + 1e-3)
      .sort((p, q) => (h ? p.x - q.x : p.y - q.y));
    const outIdx = s.ext ? (h ? (s.out > 0 ? 4 : 5) : s.out > 0 ? 0 : 1) : undefined;
    const push = (L0: number, L1: number, y0: number, y1: number, band: boolean) => {
      // split at every room boundary so each sub-piece looks into exactly one room per face
      const cuts = [...new Set(r.rooms.flatMap((m) => (h ? [m.x, m.x + m.w] : [m.y, m.y + m.d])))].filter((v) => v > L0 + 1e-3 && v < L1 - 1e-3).sort((p, q) => p - q);
      const bounds = [L0, ...cuts, L1];
      for (let i = 0; i < bounds.length - 1; i++) one(bounds[i], bounds[i + 1], y0, y1, band);
    };
    const one = (l0: number, l1: number, y0: number, y1: number, band: boolean) => {
      y1 = Math.min(y1, top);
      if (l1 - l0 < 1e-3 || y1 - y0 < 1e-3) return;
      const al = (l0 + l1) / 2, len = l1 - l0, yc = (y0 + y1) / 2;
      const pr = roomAt(r, h ? al : s.c + t / 2 + 0.2, h ? s.c + t / 2 + 0.2 : al)?.id, mr = roomAt(r, h ? al : s.c - t / 2 - 0.2, h ? s.c - t / 2 - 0.2 : al)?.id;
      res.push({ kind: "wall", outIdx, axis: s.axis, rooms: [pr, mr], pos: h ? [al, yc, s.c] : [s.c, yc, al], size: h ? [len, y1 - y0, t] : [t, y1 - y0, len] });
      if (y0 < 0.01 && y1 > FLOOR_Y + 0.12 && band) {
        res.push({ kind: "base", pos: h ? [al, FLOOR_Y + 0.06, s.c] : [s.c, FLOOR_Y + 0.06, al], size: h ? [len, 0.12, t + 0.03] : [t + 0.03, 0.12, len] });
      }
      if (s.ext && y0 < 0.01 && band) {
        const bh = Math.min(y1, 1.05), bt = t / 2 + 0.06, off = s.out * (t / 4 + 0.03);
        res.push({ kind: "band", pos: h ? [al, bh / 2, s.c + off] : [s.c + off, bh / 2, al], size: h ? [len, bh, bt] : [bt, bh, len] });
      }
    };
    let cur = a0;
    for (const o of ops) {
      const al = h ? o.x : o.y, st = al - o.width / 2, en = al + o.width / 2, sp = openingSpan(o);
      if (st > cur) push(cur, st, 0, top + 1, true);
      if (o.kind === "window") { push(st, en, 0, sp.y0, true); push(st, en, sp.y1, top + 1, false); }
      else { push(st, en, 0, FLOOR_Y, false); push(st, en, sp.y1, top + 1, false); }
      cur = Math.max(cur, en);
    }
    push(cur, b0, 0, top + 1, true);
  }
  return res;
}

export const roomAt = (r: Residence, x: number, z: number) =>
  r.rooms.find((m) => x >= m.x && x <= m.x + m.w && z >= m.y && z <= m.y + m.d);

/** Door graph — rooms are nodes, doors/arches are edges. Used for walk routes and furniture clear-zones. */
export interface Door { o: Opening; a: string; b: string; n: [number, number] }
export function doorGraph(r: Residence): Door[] {
  const out: Door[] = [];
  for (const o of r.openings) {
    if (o.kind !== "door" && o.kind !== "arch") continue;
    const n: [number, number] = o.axis === "h" ? [0, 1] : [1, 0];
    const A = roomAt(r, o.x - n[0] * 0.3, o.y - n[1] * 0.3), B = roomAt(r, o.x + n[0] * 0.3, o.y + n[1] * 0.3);
    if (A && B && A.id !== B.id) out.push({ o, a: A.id, b: B.id, n });
  }
  // open-plan links: walkable, never drawn
  for (const m of r.rooms) for (const id of m.openTo ?? []) {
    const q = r.rooms.find((x) => x.id === id); if (!q) continue;
    const eq = (u: number, v: number) => Math.abs(u - v) < 1e-6;
    let link: { axis: "h" | "v"; c: number; a: number; b: number; first: Room; second: Room } | null = null;
    const oy0 = Math.max(m.y, q.y), oy1 = Math.min(m.y + m.d, q.y + q.d), ox0 = Math.max(m.x, q.x), ox1 = Math.min(m.x + m.w, q.x + q.w);
    if (eq(m.x + m.w, q.x) && oy1 - oy0 > 0.3) link = { axis: "v", c: q.x, a: oy0, b: oy1, first: m, second: q };
    else if (eq(q.x + q.w, m.x) && oy1 - oy0 > 0.3) link = { axis: "v", c: m.x, a: oy0, b: oy1, first: q, second: m };
    else if (eq(m.y + m.d, q.y) && ox1 - ox0 > 0.3) link = { axis: "h", c: q.y, a: ox0, b: ox1, first: m, second: q };
    else if (eq(q.y + q.d, m.y) && ox1 - ox0 > 0.3) link = { axis: "h", c: m.y, a: ox0, b: ox1, first: q, second: m };
    if (!link) continue;
    const mid = (link.a + link.b) / 2, v = link.axis === "v";
    out.push({ o: { id: `open-${m.id}-${q.id}`, kind: "arch", axis: link.axis, x: v ? link.c : mid, y: v ? mid : link.c, width: link.b - link.a }, a: link.first.id, b: link.second.id, n: v ? [1, 0] : [0, 1] });
  }
  return out;
}
export interface Step { o: Opening; from: string; to: string; dir: [number, number] }
export function route(g: Door[], from: string, to: string): Step[] {
  const prev = new Map<string, { id: string; step: Step }>(); const q = [from]; const seen = new Set([from]);
  while (q.length) {
    const c = q.shift()!; if (c === to) break;
    for (const d of g) {
      const fwd = d.a === c, bwd = d.b === c; if (!fwd && !bwd) continue;
      const nx = fwd ? d.b : d.a; if (seen.has(nx)) continue; seen.add(nx);
      const dir: [number, number] = fwd ? d.n : [-d.n[0], -d.n[1]];
      prev.set(nx, { id: c, step: { o: d.o, from: c, to: nx, dir } }); q.push(nx);
    }
  }
  const steps: Step[] = []; let c = to;
  while (c !== from) { const p = prev.get(c); if (!p) return []; steps.unshift(p.step); c = p.id; }
  return steps;
}
export const isPrivate = (m?: Room) => !!m && ["bedroom", "master", "bath", "ensuite", "store"].includes(m.kind);
