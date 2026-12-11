import type { Opening, Residence, RoomKind } from "@/data/schema";
import type { DraftRoom } from "./generate";

/**
 * TRACING-EDITOR MODEL
 * The person draws straight walls on a metre grid, drops doors / windows / arches on them and labels the rooms.
 * Everything below turns that drawing into rectangles ("pieces"), doors and an entrance the 3D generator understands.
 * Plan coordinates: metres, +x east, +y south. Walls are always horizontal or vertical.
 */
export type OKind = "door" | "window" | "arch" | "entry";
export interface PWall { id: string; x1: number; y1: number; x2: number; y2: number; open?: boolean }   // open = divider only (no wall is built)
export interface POpen { id: string; kind: OKind; x: number; y: number; axis: "h" | "v"; width: number; sill?: number }
export interface PTag { id: string; x: number; y: number; name: string; kind: RoomKind }
export interface PlanModel { walls: PWall[]; opens: POpen[]; tags: PTag[] }
export interface Rect { x: number; y: number; w: number; d: number }

export const emptyPlan = (): PlanModel => ({ walls: [], opens: [], tags: [] });
export const r2 = (v: number) => Math.round(v * 100) / 100;
const EPS = 1e-6;
const key = (v: number) => Math.round(v * 100);
export const wallId = (w: { x1: number; y1: number; x2: number; y2: number; open?: boolean }) => `${w.x1},${w.y1},${w.x2},${w.y2}${w.open ? "o" : ""}`;

/* ───────────────────────── walls ───────────────────────── */

/** Canonical walls: duplicates merged, overlaps merged, and every wall split wherever another wall meets it. */
export function canon(input: PWall[]): PWall[] {
  type Iv = { c: number; a: number; b: number; open: boolean };
  const H: Iv[] = [], V: Iv[] = [];
  for (const w of input) {
    const x1 = r2(w.x1), y1 = r2(w.y1), x2 = r2(w.x2), y2 = r2(w.y2);
    if (Math.abs(y1 - y2) < EPS && Math.abs(x1 - x2) >= 0.05) H.push({ c: y1, a: Math.min(x1, x2), b: Math.max(x1, x2), open: !!w.open });
    else if (Math.abs(x1 - x2) < EPS && Math.abs(y1 - y2) >= 0.05) V.push({ c: x1, a: Math.min(y1, y2), b: Math.max(y1, y2), open: !!w.open });
  }
  const out: PWall[] = [];
  const run = (own: Iv[], cross: Iv[], horiz: boolean) => {
    const byC = new Map<number, Iv[]>();
    for (const i of own) { const k = key(i.c); const l = byC.get(k); if (l) l.push(i); else byC.set(k, [i]); }
    byC.forEach((list) => {
      const c = list[0].c, pts = new Set<number>();
      for (const i of list) { pts.add(i.a); pts.add(i.b); }
      for (const x of cross) if (c >= x.a - EPS && c <= x.b + EPS) pts.add(x.c);
      const ps = [...pts].sort((p, q) => p - q);
      for (let k = 0; k < ps.length - 1; k++) {
        const a = ps[k], b = ps[k + 1]; if (b - a < 0.05) continue;
        const mid = (a + b) / 2; let any = false, solid = false;
        for (const i of list) if (mid > i.a && mid < i.b) { any = true; if (!i.open) solid = true; }
        if (!any) continue;
        const w: PWall = horiz ? { id: "", x1: a, y1: c, x2: b, y2: c } : { id: "", x1: c, y1: a, x2: c, y2: b };
        if (!solid) w.open = true;
        w.id = wallId(w); out.push(w);
      }
    });
  };
  run(H, V, true); run(V, H, false);
  return out;
}

/** The straight run of collinear, end-to-end walls that contains `w` (what moves when you drag one wall). */
export function chainOf(walls: PWall[], w: PWall): PWall[] {
  const horiz = w.y1 === w.y2, same = (o: PWall) => (horiz ? o.y1 === o.y2 && o.y1 === w.y1 : o.x1 === o.x2 && o.x1 === w.x1) && !!o.open === !!w.open;
  const list = walls.filter(same), chain = new Set<PWall>([w]);
  const a0 = (o: PWall) => (horiz ? o.x1 : o.y1), b0 = (o: PWall) => (horiz ? o.x2 : o.y2);
  let grew = true;
  while (grew) { grew = false; for (const o of list) if (!chain.has(o) && [...chain].some((c) => Math.abs(b0(c) - a0(o)) < EPS || Math.abs(b0(o) - a0(c)) < EPS)) { chain.add(o); grew = true; } }
  return [...chain];
}

/** Move a wall run sideways by `d` metres; walls that end on it stretch so corners stay joined. */
export function moveChain(walls: PWall[], chain: PWall[], d: number): PWall[] {
  const horiz = chain[0].y1 === chain[0].y2, ids = new Set(chain.map((c) => c.id));
  const line = horiz ? chain[0].y1 : chain[0].x1, a = Math.min(...chain.map((c) => (horiz ? c.x1 : c.y1))), b = Math.max(...chain.map((c) => (horiz ? c.x2 : c.y2)));
  const out: PWall[] = [];
  for (const o of walls) {
    if (ids.has(o.id)) { out.push(horiz ? { ...o, y1: r2(o.y1 + d), y2: r2(o.y2 + d) } : { ...o, x1: r2(o.x1 + d), x2: r2(o.x2 + d) }); continue; }
    const oh = o.y1 === o.y2;
    if (oh === horiz) { out.push(o); continue; }                      // parallel, untouched
    // perpendicular wall: stretch an end that sits on the moving line
    const p = { ...o };
    if (horiz) { // o is vertical; its ends have y1/y2
      const x = o.x1; if (x >= a - EPS && x <= b + EPS) { if (Math.abs(o.y1 - line) < EPS) p.y1 = r2(o.y1 + d); if (Math.abs(o.y2 - line) < EPS) p.y2 = r2(o.y2 + d); }
    } else {
      const y = o.y1; if (y >= a - EPS && y <= b + EPS) { if (Math.abs(o.x1 - line) < EPS) p.x1 = r2(o.x1 + d); if (Math.abs(o.x2 - line) < EPS) p.x2 = r2(o.x2 + d); }
    }
    out.push(p);
  }
  return out;
}

/* ───────────────────────── regions (rooms) ───────────────────────── */

export interface Region { idx: number; rects: Rect[]; area: number; seed: [number, number]; tags: PTag[] }
export interface Derived { xs: number[]; ys: number[]; rc: number[][]; regions: Region[]; vb: number[][]; hb: number[][] }

const bisect = (a: number[], v: number) => { let lo = 0, hi = a.length - 1; if (v < a[0] || v > a[hi]) return -1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (a[m] <= v) lo = m; else hi = m; } return lo; };

/** Which closed areas the walls make. Gaps in a wall keep two areas joined (open plan); “open” dividers split them without a wall. */
export function derive(m: PlanModel, walls: PWall[] = canon(m.walls)): Derived {
  const xsS = new Set<number>(), ysS = new Set<number>();
  for (const w of walls) { xsS.add(w.x1); xsS.add(w.x2); ysS.add(w.y1); ysS.add(w.y2); }
  const xs = [...xsS].sort((a, b) => a - b), ys = [...ysS].sort((a, b) => a - b);
  const nx = xs.length - 1, ny = ys.length - 1;
  if (nx < 1 || ny < 1) return { xs, ys, rc: [], regions: [], vb: [], hb: [] };
  const xi = new Map(xs.map((v, i) => [key(v), i])), yi = new Map(ys.map((v, i) => [key(v), i]));
  const vb = Array.from({ length: nx + 1 }, () => new Array<number>(ny).fill(0)), hb = Array.from({ length: ny + 1 }, () => new Array<number>(nx).fill(0));
  for (const w of walls) {
    const val = w.open ? 1 : 2;
    if (w.x1 === w.x2) { const i = xi.get(key(w.x1))!, j0 = yi.get(key(w.y1))!, j1 = yi.get(key(w.y2))!; for (let j = Math.min(j0, j1); j < Math.max(j0, j1); j++) vb[i][j] = Math.max(vb[i][j], val); }
    else { const j = yi.get(key(w.y1))!, i0 = xi.get(key(w.x1))!, i1 = xi.get(key(w.x2))!; for (let i = Math.min(i0, i1); i < Math.max(i0, i1); i++) hb[j][i] = Math.max(hb[j][i], val); }
  }
  const rc: number[][] = Array.from({ length: ny }, () => new Array<number>(nx).fill(-1));   // -1 unvisited, -2 outside, >=0 region
  const flood = (si: number, sj: number, tag: number) => {
    const st: [number, number][] = [[si, sj]]; rc[sj][si] = tag; const cells: [number, number][] = [];
    while (st.length) {
      const [i, j] = st.pop()!; cells.push([i, j]);
      const nb: [number, number, boolean][] = [[i - 1, j, vb[i][j] === 0], [i + 1, j, vb[i + 1][j] === 0], [i, j - 1, hb[j][i] === 0], [i, j + 1, hb[j + 1][i] === 0]];
      for (const [a, b, ok] of nb) if (ok && a >= 0 && b >= 0 && a < nx && b < ny && rc[b][a] === -1) { rc[b][a] = tag; st.push([a, b]); }
    }
    return cells;
  };
  // outside = everything reachable from beyond the border
  for (let j = 0; j < ny; j++) { if (vb[0][j] === 0 && rc[j][0] === -1) flood(0, j, -2); if (vb[nx][j] === 0 && rc[j][nx - 1] === -1) flood(nx - 1, j, -2); }
  for (let i = 0; i < nx; i++) { if (hb[0][i] === 0 && rc[0][i] === -1) flood(i, 0, -2); if (hb[ny][i] === 0 && rc[ny - 1][i] === -1) flood(i, ny - 1, -2); }
  const regions: Region[] = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (rc[j][i] === -1) {
    const idx = regions.length, cells = flood(i, j, idx);
    const area = cells.reduce((s, [a, b]) => s + (xs[a + 1] - xs[a]) * (ys[b + 1] - ys[b]), 0);
    let best = cells[0], ba = -1;
    for (const [a, b] of cells) { const ca = (xs[a + 1] - xs[a]) * (ys[b + 1] - ys[b]); if (ca > ba) { ba = ca; best = [a, b]; } }
    const set = new Set(cells.map(([a, b]) => b * nx + a));
    regions.push({ idx, rects: decompose(set, xs, ys, nx, ny), area, seed: [(xs[best[0]] + xs[best[0] + 1]) / 2, (ys[best[1]] + ys[best[1] + 1]) / 2], tags: [] });
  }
  for (const t of m.tags) {
    const i = bisect(xs, t.x), j = bisect(ys, t.y); if (i < 0 || j < 0 || i >= nx || j >= ny) continue;
    const r = rc[j][i]; if (r >= 0) regions[r].tags.push(t);
  }
  return { xs, ys, rc, regions, vb, hb };
}

/** Cells of one area → the fewest axis-aligned rectangles (rows-first or columns-first, whichever is simpler). */
function decompose(cells: Set<number>, xs: number[], ys: number[], nx: number, ny: number): Rect[] {
  const run = (rowsFirst: boolean) => {
    const used = new Set<number>(), out: Rect[] = [];
    const A = rowsFirst ? ny : nx, B = rowsFirst ? nx : ny;
    const has = (a: number, b: number) => { const k = rowsFirst ? a * nx + b : b * nx + a; return cells.has(k) && !used.has(k); };
    const mark = (a: number, b: number) => used.add(rowsFirst ? a * nx + b : b * nx + a);
    for (let a = 0; a < A; a++) for (let b = 0; b < B; b++) {
      if (!has(a, b)) continue;
      let wB = 1; while (b + wB < B && has(a, b + wB)) wB++;
      let hA = 1; outer: while (a + hA < A) { for (let k = 0; k < wB; k++) if (!has(a + hA, b + k)) break outer; hA++; }
      for (let p = 0; p < hA; p++) for (let k = 0; k < wB; k++) mark(a + p, b + k);
      out.push(rowsFirst ? { x: xs[b], y: ys[a], w: xs[b + wB] - xs[b], d: ys[a + hA] - ys[a] } : { x: xs[a], y: ys[b], w: xs[a + hA] - xs[a], d: ys[b + wB] - ys[b] });
    }
    return out;
  };
  const r1 = run(true), r3 = run(false);
  const best = r3.length < r1.length ? r3 : r1;
  return best.map((r) => ({ x: r2(r.x), y: r2(r.y), w: r2(r.w), d: r2(r.d) }));
}

/** Region index at a plan point (−1 = outside / on a wall). */
export function regionAt(dv: Derived, x: number, y: number): number {
  const i = bisect(dv.xs, x), j = bisect(dv.ys, y);
  if (i < 0 || j < 0 || !dv.rc[j] || dv.rc[j][i] === undefined) return -2;
  return dv.rc[j][i];
}

/* ───────────────────────── openings ───────────────────────── */

/** Is [t0,t1] along a wall line fully covered by solid wall? */
export function coveredByWall(walls: PWall[], axis: "h" | "v", c: number, t0: number, t1: number): boolean {
  for (let t = t0 + 0.02; t <= t1 - 0.02 + 1e-9; t += 0.05) {
    const ok = walls.some((w) => !w.open && (axis === "h" ? w.y1 === w.y2 && Math.abs(w.y1 - c) < 0.01 && t >= w.x1 - 0.011 && t <= w.x2 + 0.011 : w.x1 === w.x2 && Math.abs(w.x1 - c) < 0.01 && t >= w.y1 - 0.011 && t <= w.y2 + 0.011));
    if (!ok) return false;
  }
  return true;
}

export function openingOnWall(walls: PWall[], o: POpen): boolean {
  const c = o.axis === "h" ? o.y : o.x, t = o.axis === "h" ? o.x : o.y;
  return coveredByWall(walls, o.axis, c, t - o.width / 2, t + o.width / 2);
}

/** Nearest solid wall to a point, with the opening position projected onto it. */
export function snapOpening(walls: PWall[], px: number, py: number, width: number, tol = 0.45): { axis: "h" | "v"; x: number; y: number } | null {
  let best: { axis: "h" | "v"; x: number; y: number; dist: number } | null = null;
  for (const w of walls) {
    if (w.open) continue;
    const horiz = w.y1 === w.y2, a = horiz ? w.x1 : w.y1, b = horiz ? w.x2 : w.x1 === w.x2 ? w.y2 : w.y2;
    const t = horiz ? px : py, c = horiz ? w.y1 : w.x1, dist = Math.abs((horiz ? py : px) - c);
    if (dist > tol || t < a - 0.1 || t > b + 0.1) continue;
    if (!best || dist < best.dist) best = { axis: horiz ? "h" : "v", x: horiz ? t : c, y: horiz ? c : t, dist };
  }
  if (!best) return null;
  // keep the opening on the full wall run it sits on, and off the corners
  const horiz = best.axis === "h", c = horiz ? best.y : best.x, t = horiz ? best.x : best.y;
  const segs = walls.filter((w) => !w.open && (horiz ? w.y1 === w.y2 && Math.abs(w.y1 - c) < 0.01 : w.x1 === w.x2 && Math.abs(w.x1 - c) < 0.01)).map((w) => (horiz ? [w.x1, w.x2] : [w.y1, w.y2]) as [number, number]).sort((p, q) => p[0] - q[0]);
  let lo = t, hi = t;
  for (const [a, b] of segs) if (t >= a - 0.1 && t <= b + 0.1) { lo = a; hi = b; break; }
  for (let k = 0; k < 6; k++) for (const [a, b] of segs) { if (Math.abs(a - hi) < 0.011) hi = Math.max(hi, b); if (Math.abs(b - lo) < 0.011) lo = Math.min(lo, a); }
  const half = width / 2 + 0.12;
  if (hi - lo < width + 0.24) return null;
  const tt = Math.min(Math.max(Math.round(t * 20) / 20, lo + half), hi - half);
  return horiz ? { axis: "h", x: r2(tt), y: c } : { axis: "v", x: c, y: r2(tt) };
}

/* ───────────────────────── compile ───────────────────────── */

export interface Compiled {
  rooms: DraftRoom[]; openings: Opening[]; entryRoom: string; links: [string, string][];
  errors: string[]; warnings: string[]; rot: 0 | 90 | 180 | 270; bounds: { w: number; d: number };
}

const overlapSpan = (a0: number, a1: number, b0: number, b1: number): [number, number] | null => { const s = Math.max(a0, b0), e = Math.min(a1, b1); return e - s > 0.3 ? [s, e] : null; };
function sharedEdge(a: Rect, b: Rect): { axis: "h" | "v"; c: number; span: [number, number] } | null {
  if (Math.abs(a.x + a.w - b.x) < EPS) { const s = overlapSpan(a.y, a.y + a.d, b.y, b.y + b.d); if (s) return { axis: "v", c: b.x, span: s }; }
  if (Math.abs(b.x + b.w - a.x) < EPS) { const s = overlapSpan(a.y, a.y + a.d, b.y, b.y + b.d); if (s) return { axis: "v", c: a.x, span: s }; }
  if (Math.abs(a.y + a.d - b.y) < EPS) { const s = overlapSpan(a.x, a.x + a.w, b.x, b.x + b.w); if (s) return { axis: "h", c: b.y, span: s }; }
  if (Math.abs(b.y + b.d - a.y) < EPS) { const s = overlapSpan(a.x, a.x + a.w, b.x, b.x + b.w); if (s) return { axis: "h", c: a.y, span: s }; }
  return null;
}
const inRect = (r: Rect, x: number, y: number) => x >= r.x - 1e-6 && x < r.x + r.w - 1e-6 && y >= r.y - 1e-6 && y < r.y + r.d - 1e-6;

export function compilePlan(m: PlanModel): Compiled {
  const walls = canon(m.walls), dv = derive(m, walls);
  const errors: string[] = [], warnings: string[] = [];
  type Piece = DraftRoom & { region: number };
  let pieces: Piece[] = [];
  const unnamed: string[] = [];
  dv.regions.forEach((rg, ri) => {
    const tag = rg.tags[0];
    if (rg.tags.length > 1) warnings.push(`“${tag.name}” area has ${rg.tags.length} labels — keep one, or split it with a wall or divider.`);
    if (!tag) unnamed.push(`Room ${ri + 1}`);
    rg.rects.forEach((r, k) => pieces.push({ id: `rm${ri}p${k}`, name: tag?.name ?? `Room ${ri + 1}`, kind: tag?.kind ?? "store", x: r.x, y: r.y, w: r.w, d: r.d, group: `g${ri}`, region: ri }));
  });
  if (unnamed.length) warnings.push(`${unnamed.length} room${unnamed.length > 1 ? "s have" : " has"} no label yet — use the Room tool (T) and pick a type.`);
  if (pieces.length < 2) { errors.push("Close at least two rooms with walls."); return { rooms: [], openings: [], entryRoom: "", links: [], errors, warnings, rot: 0, bounds: { w: 0, d: 0 } }; }

  // pieces of one area are open to each other; areas split by an “open divider” are open to each other too
  const link = (a: Piece, b: Piece) => { (a.openTo ??= []); if (!a.openTo.includes(b.id)) a.openTo.push(b.id); };
  const wallKindAt = (axis: "h" | "v", c: number, t: number) => { let k = 0; for (const w of walls) { const hit = axis === "h" ? w.y1 === w.y2 && Math.abs(w.y1 - c) < 0.01 && t >= w.x1 && t <= w.x2 : w.x1 === w.x2 && Math.abs(w.x1 - c) < 0.01 && t >= w.y1 && t <= w.y2; if (hit) k = Math.max(k, w.open ? 1 : 2); } return k; };
  for (let i = 0; i < pieces.length; i++) for (let j = i + 1; j < pieces.length; j++) {
    const A = pieces[i], B = pieces[j], s = sharedEdge(A, B); if (!s) continue;
    if (A.region === B.region) { link(A, B); continue; }
    let allOpen = true;
    for (let t = s.span[0] + 0.05; t < s.span[1]; t += 0.1) if (wallKindAt(s.axis, s.c, t) !== 1) { allOpen = false; break; }
    if (allOpen) link(A, B);
  }

  // shift to the origin
  const mx = Math.min(...pieces.map((p) => p.x)), my = Math.min(...pieces.map((p) => p.y));
  pieces = pieces.map((p) => ({ ...p, x: r2(p.x - mx), y: r2(p.y - my) }));
  const pieceAt = (x: number, y: number) => pieces.find((p) => inRect(p, x, y));

  // openings
  type Cooked = { o: POpen; a?: Piece; b?: Piece; kind: OKind };
  const cooked: Cooked[] = [];
  let dropped = 0;
  for (const o of m.opens) {
    if (!openingOnWall(walls, o)) { dropped++; continue; }
    const sx = o.x - mx, sy = o.y - my, n = o.axis === "h" ? [0, 0.3] : [0.3, 0];
    const a = pieceAt(sx - n[0], sy - n[1]), b = pieceAt(sx + n[0], sy + n[1]);
    if (o.kind === "window") { if ((!a) === (!b)) { if (a && b) warnings.push("A window on an inside wall was ignored."); dropped += !a && !b ? 1 : 0; continue; } cooked.push({ o, a, b, kind: "window" }); continue; }
    if (!a && !b) { dropped++; continue; }
    if (a && b) { cooked.push({ o, a, b, kind: o.kind === "entry" ? "door" : o.kind }); if (o.kind === "entry") errors.push("The entrance door must be on an outside wall."); continue; }
    cooked.push({ o, a, b, kind: "entry" });   // door or arch on an outside wall = exterior door
  }
  if (dropped) warnings.push(`${dropped} door/window${dropped > 1 ? "s were" : " was"} not on a wall and ${dropped > 1 ? "were" : "was"} ignored.`);

  const mainIdx = cooked.findIndex((c) => c.o.kind === "entry" && c.kind === "entry");
  const fallback = cooked.findIndex((c) => c.kind === "entry");
  const entryIdx = mainIdx >= 0 ? mainIdx : fallback;
  if (entryIdx < 0) { errors.push("Place an entrance door (tool 4) on an outside wall."); return { rooms: pieces, openings: [], entryRoom: pieces[0].id, links: [], errors, warnings, rot: 0, bounds: { w: 0, d: 0 } }; }
  if (mainIdx < 0) warnings.push("The entrance is an ordinary outside door — use the Entrance tool (4) to mark the front door.");
  const main = cooked[entryIdx];
  // which way does the entrance face?  Turn the plan so that way is the street (south).
  const sx0 = main.o.x - mx, sy0 = main.o.y - my;
  const outSide = main.o.axis === "h" ? (main.a ? "S" : "N") : (main.a ? "E" : "W");   // a = the room on the minus side
  const rot: 0 | 90 | 180 | 270 = outSide === "S" ? 0 : outSide === "E" ? 90 : outSide === "N" ? 180 : 270;
  void sx0; void sy0;

  const Wd = Math.max(...pieces.map((p) => p.x + p.w)), Dd = Math.max(...pieces.map((p) => p.y + p.d));
  const tp = (x: number, y: number): [number, number] => rot === 0 ? [x, y] : rot === 90 ? [Dd - y, x] : rot === 180 ? [Wd - x, Dd - y] : [y, Wd - x];
  const tr = (p: Rect): Rect => rot === 0 ? p : rot === 90 ? { x: Dd - (p.y + p.d), y: p.x, w: p.d, d: p.w } : rot === 180 ? { x: Wd - (p.x + p.w), y: Dd - (p.y + p.d), w: p.w, d: p.d } : { x: p.y, y: Wd - (p.x + p.w), w: p.d, d: p.w };
  const swap = rot === 90 || rot === 270;
  const finalPieces: Piece[] = pieces.map((p) => ({ ...p, ...(() => { const t = tr(p); return { x: r2(t.x), y: r2(t.y), w: r2(t.w), d: r2(t.d) }; })() }));
  const bounds = swap ? { w: Dd, d: Wd } : { w: Wd, d: Dd };

  const order = [cooked[entryIdx], ...cooked.filter((_, i) => i !== entryIdx)];
  const openings: Opening[] = []; const links: [string, string][] = [];
  order.forEach((c, i) => {
    const [x, y] = tp(c.o.x - mx, c.o.y - my), axis: "h" | "v" = swap ? (c.o.axis === "h" ? "v" : "h") : c.o.axis;
    const kind: Opening["kind"] = c.kind === "entry" ? "entry" : c.kind;
    const op: Opening = { id: i === 0 ? "o-entry" : `o${i}`, kind, x: r2(x), y: r2(y), axis, width: c.o.width };
    if (kind === "entry") { op.height = 2.4; op.swing = "in"; } else if (kind === "door") op.swing = "in";
    if (kind === "window" && c.o.sill !== undefined) op.sill = c.o.sill;
    openings.push(op);
    if ((kind === "door" || kind === "arch") && c.a && c.b) links.push([c.a.id, c.b.id]);
  });
  const e0 = openings[0];
  const entryPiece = finalPieces.find((p) => inRect(p, e0.x, e0.y - 0.3));
  if (!entryPiece) { errors.push("The entrance door must open into a room."); return { rooms: finalPieces, openings, entryRoom: finalPieces[0].id, links, errors, warnings, rot, bounds }; }

  // everything must be reachable from the entrance
  const adj = new Map<string, string[]>(finalPieces.map((p) => [p.id, []]));
  for (const [a, b] of links) { adj.get(a)!.push(b); adj.get(b)!.push(a); }
  for (const p of finalPieces) for (const o of p.openTo ?? []) { adj.get(p.id)!.push(o); adj.get(o)?.push(p.id); }
  const seen = new Set<string>([entryPiece.id]), st = [entryPiece.id];
  while (st.length) { const id = st.pop()!; for (const n of adj.get(id) ?? []) if (!seen.has(n)) { seen.add(n); st.push(n); } }
  const lost = new Set<string>();
  for (const p of finalPieces) if (!seen.has(p.id)) lost.add(p.name);
  lost.forEach((n) => errors.push(`${n} has no way in — add a door (1) or archway (3) on one of its walls, or turn a wall into an open divider.`));
  const tiny = finalPieces.filter((p) => p.w < 0.9 || p.d < 0.9);
  if (tiny.length) errors.push(`${tiny[0].name} is narrower than 0.9 m — move a wall.`);
  if (!finalPieces.some((p) => p.kind === "bedroom" || p.kind === "master")) warnings.push("No bedroom yet.");
  return { rooms: finalPieces, openings, entryRoom: entryPiece.id, links, errors, warnings, rot, bounds };
}

/* ───────────────────────── import an existing house ───────────────────────── */

/** Turn a generated or built-in residence back into editable walls, doors and room labels. */
export function residenceToPlan(res: Residence): PlanModel {
  const walls: PWall[] = [], opens: POpen[] = [], tags: PTag[] = [];
  const open: Rect[] = [];
  const rs = res.rooms;
  const openPair = (a: string, b: string) => !!(rs.find((r) => r.id === a)?.openTo?.includes(b) || rs.find((r) => r.id === b)?.openTo?.includes(a));
  const spans: { axis: "h" | "v"; c: number; a: number; b: number }[] = [];
  for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) if (openPair(rs[i].id, rs[j].id)) { const s = sharedEdge(rs[i], { x: rs[j].x, y: rs[j].y, w: rs[j].w, d: rs[j].d }); if (s) spans.push({ axis: s.axis, c: s.c, a: s.span[0], b: s.span[1] }); }
  const add = (x1: number, y1: number, x2: number, y2: number) => {
    const horiz = y1 === y2, c = horiz ? y1 : x1;
    let parts: [number, number][] = [[horiz ? x1 : y1, horiz ? x2 : y2]];
    for (const s of spans) if (s.axis === (horiz ? "h" : "v") && Math.abs(s.c - c) < 0.01) parts = parts.flatMap(([a, b]) => (s.b <= a || s.a >= b ? [[a, b] as [number, number]] : [[a, Math.min(b, s.a)] as [number, number], [Math.max(a, s.b), b] as [number, number]])).filter(([a, b]) => b - a > 0.04);
    for (const [a, b] of parts) walls.push(horiz ? { id: "", x1: a, y1: c, x2: b, y2: c } : { id: "", x1: c, y1: a, x2: c, y2: b });
  };
  for (const r of rs) { add(r.x, r.y, r.x + r.w, r.y); add(r.x, r.y + r.d, r.x + r.w, r.y + r.d); add(r.x, r.y, r.x, r.y + r.d); add(r.x + r.w, r.y, r.x + r.w, r.y + r.d); }
  for (const s of spans) walls.push(s.axis === "h" ? { id: "", x1: s.a, y1: s.c, x2: s.b, y2: s.c, open: true } : { id: "", x1: s.c, y1: s.a, x2: s.c, y2: s.b, open: true });
  void open;
  res.openings.forEach((o, i) => opens.push({ id: `p${i}`, kind: o.kind, x: o.x, y: o.y, axis: o.axis, width: o.width, ...(o.sill !== undefined ? { sill: o.sill } : {}) }));
  rs.forEach((r, i) => tags.push({ id: `t${i}`, x: r2(r.x + r.w / 2), y: r2(r.y + r.d / 2), name: r.name, kind: r.kind }));
  return { walls: canon(walls), opens, tags };
}

/** Bounding box of everything drawn (walls). */
export function planBounds(m: PlanModel): Rect | null {
  if (!m.walls.length) return null;
  const x0 = Math.min(...m.walls.map((w) => Math.min(w.x1, w.x2))), x1 = Math.max(...m.walls.map((w) => Math.max(w.x1, w.x2)));
  const y0 = Math.min(...m.walls.map((w) => Math.min(w.y1, w.y2))), y1 = Math.max(...m.walls.map((w) => Math.max(w.y1, w.y2)));
  return { x: x0, y: y0, w: x1 - x0, d: y1 - y0 };
}

/* ───────────────────────── helpers for the editor ───────────────────────── */

/** Drop doors / windows that no longer sit on a solid wall. */
export function prune(m: PlanModel): PlanModel {
  const walls = canon(m.walls);
  return { walls, opens: m.opens.filter((o) => openingOnWall(walls, o)), tags: m.tags };
}

/** Doors to add so every closed room can be reached: joins each unreachable room to a reachable neighbour (halls and living rooms preferred). */
export function suggestDoors(m: PlanModel): POpen[] {
  const walls = canon(m.walls), dv = derive(m, walls), n = dv.regions.length; if (n < 2) return [];
  const kindOf = (i: number) => dv.regions[i].tags[0]?.kind ?? "store";
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (x: number): number => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  const join = (a: number, b: number) => { if (a >= 0 && b >= 0) parent[find(a)] = find(b); };
  const sideRegions = (axis: "h" | "v", x: number, y: number): [number, number] => axis === "h" ? [regionAt(dv, x, y - 0.1), regionAt(dv, x, y + 0.1)] : [regionAt(dv, x - 0.1, y), regionAt(dv, x + 0.1, y)];
  for (const w of walls) if (w.open) { const axis = w.y1 === w.y2 ? "h" : "v"; const [a, b] = sideRegions(axis, (w.x1 + w.x2) / 2, (w.y1 + w.y2) / 2); join(a, b); }
  let entryR = -1;
  for (const o of m.opens) { if (o.kind === "window") continue; const [a, b] = sideRegions(o.axis, o.x, o.y); if (a >= 0 && b >= 0) join(a, b); else if (o.kind === "entry") entryR = Math.max(a, b); }
  if (entryR < 0) { let ba = -1; dv.regions.forEach((r, i) => { if (r.area > ba) { ba = r.area; entryR = i; } }); }
  const out: POpen[] = [], used = [...m.opens];
  const rank = (k: RoomKind) => (k === "hall" ? 0 : k === "living" ? 1 : k === "dining" ? 2 : k === "kitchen" ? 3 : 5);
  for (let guard = 0; guard < n * 2; guard++) {
    let best: { o: POpen; a: number; b: number; w: number } | null = null;
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
      if (find(a) === find(b)) continue;
      const ina = find(a) === find(entryR), inb = find(b) === find(entryR); if (!ina && !inb) continue;
      for (const ra of dv.regions[a].rects) for (const rb of dv.regions[b].rects) {
        const s = sharedEdge(ra, rb); if (!s) continue;
        const dw = 0.9, t0 = s.span[0] + 0.12, t1 = s.span[1] - 0.12; if (t1 - t0 < dw) continue;
        let t = (t0 + t1) / 2; const cand = [t, ...[0.3, 0.6, 0.9, 1.2].flatMap((d) => [t - d, t + d])];
        for (const tc of cand) {
          if (tc - dw / 2 < t0 - 1e-6 || tc + dw / 2 > t1 + 1e-6) continue;
          const op: POpen = { id: `s${out.length}`, kind: "door", axis: s.axis, x: s.axis === "h" ? r2(tc) : s.c, y: s.axis === "h" ? s.c : r2(tc), width: dw };
          if (!openingOnWall(walls, op)) continue;
          if (used.some((u) => u.axis === op.axis && Math.abs((op.axis === "h" ? u.y - op.y : u.x - op.x)) < 0.05 && Math.abs((op.axis === "h" ? u.x - op.x : u.y - op.y)) < (u.width + dw) / 2 + 0.1)) continue;
          const w = Math.min(rank(kindOf(a)), rank(kindOf(b))) * 10 - (s.span[1] - s.span[0]);
          if (!best || w < best.w) best = { o: op, a, b, w };
          break;
        }
      }
    }
    if (!best) break;
    out.push(best.o); used.push(best.o); join(best.a, best.b);
  }
  return out;
}
