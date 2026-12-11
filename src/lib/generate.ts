import { compilePlan, type PlanModel } from "./plan";
import type { Residence, Room, RoomKind, Opening, Fixture, TourStop, Roof, Porch } from "@/data/schema";

/**
 * PLAN → RESIDENCE GENERATOR
 * The "Add New Residence" panel stores a small, editable `Draft` (rectangles in metres + a few choices).
 * This file turns that draft into a full `Residence` (doors, windows, fixtures, porch, roof, walkthrough).
 * It is deterministic, so only the draft is ever saved.
 */
export interface DraftRoom { id: string; name: string; kind: RoomKind; x: number; y: number; w: number; d: number; openTo?: string[]; group?: string }
export type PaletteId = "alabaster" | "terracotta" | "sage" | "bronze" | "midnight";
export interface Draft {
  id: string;
  title: string;
  style: string;
  rooms: DraftRoom[];
  entryRoom: string;
  entryX?: number;                       // optional door centre along the entry room's south wall
  roof: "hip" | "gable" | "flat";
  entranceGable: boolean;                // hip roofs: gabled projection over the porch
  palette: PaletteId;
  porchStyle: "round" | "steel";
  links?: [string, string][];            // explicit door list; undefined = automatic
  plan?: PlanModel;                      // drawn walls / doors / windows (tracing editor); when set it decides rooms, doors and windows
  autoWindows?: boolean;                 // drawn plans: add windows to rooms that have none (default true)
}

export const PALETTES: Record<PaletteId, { name: string; wall: string; roof: string; roofName: string; trim: string; accent: string; plinth: string; paving: string; door: string; swatch: [string, string]; defaults: Residence["defaults"] }> = {
  alabaster: { name: "Alabaster & Charcoal", wall: "#EDE6D8", roof: "#4A4D52", roofName: "Charcoal roof tiles", trim: "#F6F2EA", accent: "#F1E7C8", plinth: "#8E8478", paving: "#B3A79A", door: "#5B4636", swatch: ["#EDE6D8", "#4A4D52"], defaults: { wall: "chalk-limewash", floor: "honed-travertine", cabinet: "matte-white-lacquer" } },
  terracotta: { name: "Terracotta Clay", wall: "#DDBFA6", roof: "#8A4A34", roofName: "Terracotta roof tiles", trim: "#F3ECE2", accent: "#EAD3BE", plinth: "#7E6A5C", paving: "#BCA593", door: "#4A2E22", swatch: ["#DDBFA6", "#8A4A34"], defaults: { wall: "blush-clay", floor: "sand-microcement", cabinet: "terracotta-timber" } },
  sage: { name: "Sage & Oak", wall: "#CBD0BE", roof: "#5B5F57", roofName: "Slate-grey roof tiles", trim: "#F4F2EA", accent: "#E4E8D8", plinth: "#80806F", paving: "#B5B2A2", door: "#6A4E36", swatch: ["#CBD0BE", "#5B5F57"], defaults: { wall: "sage-matte", floor: "european-oak", cabinet: "sage-lacquer" } },
  bronze: { name: "Travertine & Bronze", wall: "#E3D8C3", roof: "#7A5C3E", roofName: "Brushed bronze standing seam", trim: "#F6F1E6", accent: "#EFE4CD", plinth: "#8C7F6C", paving: "#BDB09B", door: "#3E2F24", swatch: ["#E3D8C3", "#7A5C3E"], defaults: { wall: "travertine-stone", floor: "honed-travertine", cabinet: "smoked-walnut" } },
  midnight: { name: "Midnight Modern", wall: "#4A4D55", roof: "#222326", roofName: "Black standing seam", trim: "#E9E7E2", accent: "#D9D6CE", plinth: "#2F3034", paving: "#8D8A86", door: "#1E1E20", swatch: ["#4A4D55", "#222326"], defaults: { wall: "dove-grey", floor: "polished-microcement", cabinet: "smoked-walnut" } },
};

const q = (v: number) => Math.round(v * 20) / 20;               // 5 cm grid so shared edges match exactly
const EPS = 1e-6;
type Side = "N" | "S" | "E" | "W";
type Span = [number, number];

export function normalize(d: Draft): DraftRoom[] {
  const rooms = d.rooms.map((r) => ({ ...r, x: q(r.x), y: q(r.y), w: q(r.w), d: q(r.d) }));
  if (!rooms.length) return rooms;
  const mx = Math.min(...rooms.map((r) => r.x)), my = Math.min(...rooms.map((r) => r.y));
  return rooms.map((r) => ({ ...r, x: q(r.x - mx), y: q(r.y - my) }));
}

/** Parts of a room's side that face the outside (not covered by another room). */
export function outerSpans(rooms: DraftRoom[], m: DraftRoom, side: Side): Span[] {
  const h = side === "N" || side === "S";
  const c = side === "N" ? m.y : side === "S" ? m.y + m.d : side === "W" ? m.x : m.x + m.w;
  const a0 = h ? m.x : m.y, b0 = h ? m.x + m.w : m.y + m.d;
  let free: Span[] = [[a0, b0]];
  for (const o of rooms) {
    if (o.id === m.id) continue;
    const oc = side === "N" ? o.y + o.d : side === "S" ? o.y : side === "W" ? o.x + o.w : o.x;
    if (Math.abs(oc - c) > EPS) continue;
    const oa = h ? o.x : o.y, ob = h ? o.x + o.w : o.y + o.d;
    free = free.flatMap(([a, b]) => (ob <= a + EPS || oa >= b - EPS ? [[a, b] as Span] : [[a, Math.min(b, oa)] as Span, [Math.max(a, ob), b] as Span])).filter(([a, b]) => b - a > 0.2);
  }
  return free;
}

/** Shared wall between two rooms: axis, wall coordinate and span. */
function shared(a: DraftRoom, b: DraftRoom): { axis: "h" | "v"; c: number; span: Span } | null {
  const o = (a0: number, a1: number, b0: number, b1: number): Span | null => { const s = Math.max(a0, b0), e = Math.min(a1, b1); return e - s > 0.3 ? [s, e] : null; };
  if (Math.abs(a.x + a.w - b.x) < EPS) { const s = o(a.y, a.y + a.d, b.y, b.y + b.d); if (s) return { axis: "v", c: b.x, span: s }; }
  if (Math.abs(b.x + b.w - a.x) < EPS) { const s = o(a.y, a.y + a.d, b.y, b.y + b.d); if (s) return { axis: "v", c: a.x, span: s }; }
  if (Math.abs(a.y + a.d - b.y) < EPS) { const s = o(a.x, a.x + a.w, b.x, b.x + b.w); if (s) return { axis: "h", c: b.y, span: s }; }
  if (Math.abs(b.y + b.d - a.y) < EPS) { const s = o(a.x, a.x + a.w, b.x, b.x + b.w); if (s) return { axis: "h", c: a.y, span: s }; }
  return null;
}

const isOpenPair = (rooms: DraftRoom[], a: string, b: string) => !!(rooms.find((r) => r.id === a)?.openTo?.includes(b) || rooms.find((r) => r.id === b)?.openTo?.includes(a));
const PUBLIC: RoomKind[] = ["living", "dining", "kitchen", "hall"];
const PRIVATE: RoomKind[] = ["bedroom", "master", "bath", "ensuite", "store"];

function weight(a: DraftRoom, b: DraftRoom): number {
  const k = [a.kind, b.kind].sort().join("+");
  const has = (x: RoomKind) => a.kind === x || b.kind === x;
  if (has("ensuite")) return has("master") ? 1 : has("bedroom") ? 3 : 20;
  if (has("hall") && (PRIVATE.includes(a.kind) || PRIVATE.includes(b.kind))) return has("store") ? 3 : 1;
  if (k === "hall+living") return 1;
  if (k === "dining+living" || k === "dining+kitchen") return 2;
  if (k === "kitchen+store") return 2;
  if (k === "kitchen+living") return 3;
  if (has("hall")) return 2;
  if (has("master") && has("store")) return 2;
  if (has("bath") && (has("bedroom") || has("master"))) return 6;
  if (has("living") && PRIVATE.includes(a.kind === "living" ? b.kind : a.kind)) return 9;
  if (has("kitchen") && (PRIVATE.some((p) => p === a.kind || p === b.kind))) return 12;
  return 10;
}

/** Automatic door plan: a minimum-weight spanning tree rooted at the entry room. Open-plan pairs count as already joined. */
export function autoLinks(d: Draft): [string, string][] {
  const rooms = normalize(d);
  const parent = new Map(rooms.map((r) => [r.id, r.id]));
  const find = (x: string): string => (parent.get(x) === x ? x : (parent.set(x, find(parent.get(x)!)), parent.get(x)!));
  const join = (a: string, b: string) => parent.set(find(a), find(b));
  for (const r of rooms) for (const o of r.openTo ?? []) if (parent.has(o)) join(r.id, o);
  const edges: { a: DraftRoom; b: DraftRoom; w: number }[] = [];
  for (let i = 0; i < rooms.length; i++) for (let j = i + 1; j < rooms.length; j++) {
    const s = shared(rooms[i], rooms[j]); if (!s || s.span[1] - s.span[0] < 1.0 || isOpenPair(rooms, rooms[i].id, rooms[j].id)) continue;
    edges.push({ a: rooms[i], b: rooms[j], w: weight(rooms[i], rooms[j]) - (s.span[1] - s.span[0]) * 0.01 });
  }
  edges.sort((p, r) => p.w - r.w);
  const out: [string, string][] = [];
  for (const e of edges) if (find(e.a.id) !== find(e.b.id)) { join(e.a.id, e.b.id); out.push([e.a.id, e.b.id]); }
  return out;
}

export function allAdjacent(d: Draft, id: string): { other: DraftRoom; ok: boolean }[] {
  const rooms = normalize(d), m = rooms.find((r) => r.id === id); if (!m) return [];
  return rooms.filter((o) => o.id !== id).map((o) => { const s = shared(m, o); return s ? { other: o, ok: s.span[1] - s.span[0] >= 1.0 && !isOpenPair(rooms, id, o.id) } : null; }).filter(Boolean) as { other: DraftRoom; ok: boolean }[];
}

export interface Report { errors: string[]; warnings: string[] }
export function validate(d: Draft): Report {
  const errors: string[] = [], warnings: string[] = [];
  const rooms = normalize(d);
  if (rooms.length < 2) { errors.push("No rooms yet — press “Read plan”, or draw the rooms over your plan."); return { errors, warnings }; }
  const small = rooms.filter((r) => r.w < 0.9 || r.d < 0.9);
  if (small.length === 1) errors.push(`${small[0].name} is narrower than 0.9 m (${small[0].w.toFixed(2)} × ${small[0].d.toFixed(2)} m).`);
  else if (small.length > 1) errors.push(`${small.length} rooms are narrower than 0.9 m (${small.slice(0, 3).map((r) => r.name).join(", ")}${small.length > 3 ? "…" : ""}). Use “Remove tiny rooms” below.`);
  for (let i = 0; i < rooms.length; i++) for (let j = i + 1; j < rooms.length; j++) {
    const a = rooms[i], b = rooms[j];
    const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), oy = Math.min(a.y + a.d, b.y + b.d) - Math.max(a.y, b.y);
    if (ox > 0.06 && oy > 0.06) errors.push(`${a.name} overlaps ${b.name}.`);
  }
  const E = rooms.find((r) => r.id === d.entryRoom);
  if (!E) errors.push("Choose an entrance room.");
  else if (!outerSpans(rooms, E, "S").some(([a, b]) => b - a >= 0.9)) errors.push(`${E.name} has no outer south wall for the front door — pick another entrance room or move it to the front.`);
  if (!errors.length) {
    const links = d.links ?? autoLinks(d);
    const seen = new Set<string>([d.entryRoom]); let grew = true;
    while (grew) { grew = false; for (const r of rooms) for (const o of rooms) if (seen.has(r.id) && !seen.has(o.id) && (isOpenPair(rooms, r.id, o.id) || links.some(([a, b]) => (a === r.id && b === o.id) || (b === r.id && a === o.id)))) { seen.add(o.id); grew = true; } }
    for (const r of rooms) if (!seen.has(r.id)) errors.push(`${r.name} cannot be reached by a door — it needs to share a wall (1 m+) with another room.`);
  }
  if (!rooms.some((r) => r.kind === "bedroom" || r.kind === "master")) warnings.push("No bedroom yet.");
  const W = Math.max(...rooms.map((r) => r.x + r.w)), D = Math.max(...rooms.map((r) => r.y + r.d));
  const area = rooms.reduce((s, r) => s + r.w * r.d, 0);
  if (area < W * D * 0.82) warnings.push("The rooms don't fill the outer rectangle — the roof will cover the full bounding box.");
  return { errors, warnings };
}

/* ---------- helpers for fixtures ---------- */
function sideInfo(m: DraftRoom, side: Side) {
  const h = side === "N" || side === "S";
  return { h, a: h ? m.x : m.y, b: h ? m.x + m.w : m.y + m.d, c: side === "N" ? m.y : side === "S" ? m.y + m.d : side === "W" ? m.x : m.x + m.w };
}
function subtract(span: Span, blocks: Span[]): Span[] {
  let free: Span[] = [span];
  for (const [ba, bb] of blocks) free = free.flatMap(([a, b]) => (bb <= a || ba >= b ? [[a, b] as Span] : [[a, Math.min(b, ba)] as Span, [Math.max(a, bb), b] as Span])).filter(([a, b]) => b - a > 0.05);
  return free;
}
const longest = (s: Span[]): Span | null => s.reduce<Span | null>((best, x) => (!best || x[1] - x[0] > best[1] - best[0] ? x : best), null);

export function generateResidence(d: Draft, number: string): Residence {
  const C = d.plan ? compilePlan(d.plan) : null;
  if (C && C.errors.length) throw new Error(C.errors[0]);
  const rooms = C ? normalize({ ...d, rooms: C.rooms }) : normalize(d);
  const W = Math.max(...rooms.map((r) => r.x + r.w)), D = Math.max(...rooms.map((r) => r.y + r.d));
  const pal = PALETTES[d.palette] ?? PALETTES.alabaster;
  const E = rooms.find((r) => r.id === (C ? C.entryRoom : d.entryRoom)) ?? rooms[0];
  const openings: Opening[] = [];

  /* front door + porch */
  const man = C ? C.openings[0] : null;
  const eSpan = (man ? longest(outerSpans(rooms, E, "S").filter(([a, b]) => man.x >= a - 0.01 && man.x <= b + 0.01)) : null) ?? longest(outerSpans(rooms, E, "S").map(([a, b]) => [a, b] as Span)) ?? [E.x, E.x + E.w];
  const doorW = man ? man.width : eSpan[1] - eSpan[0] >= 1.6 ? 1.0 : 0.9;
  const ex = man ? man.x : q(Math.min(Math.max(d.entryX ?? (eSpan[0] + eSpan[1]) / 2, eSpan[0] + doorW / 2 + 0.3), eSpan[1] - doorW / 2 - 0.3));
  const ey = man ? man.y : E.y + E.d;
  if (C) openings.push(...C.openings); else openings.push({ id: "o-entry", kind: "entry", x: ex, y: ey, axis: "h", width: doorW, height: 2.4, swing: "in" });
  const pw = Math.max(1.6, Math.min(3.6, eSpan[1] - eSpan[0])), px = q(Math.min(Math.max(ex - pw / 2, eSpan[0]), eSpan[1] - pw));
  const porch: Porch = { x: px, y: ey, w: pw, d: 1.8, steps: 3, columnStyle: d.porchStyle, columns: pw >= 2.2 ? [[px + 0.3, ey + 1.6], [px + pw - 0.3, ey + 1.6]] : [], canopy: d.porchStyle === "steel" };

  /* windows: the longest outer wall of each room, plus a second on another side for big rooms */
  const blocked = (axis: "h" | "v", c: number): Span[] => openings.filter((o) => o.axis === axis && Math.abs((axis === "h" ? o.y : o.x) - c) < 0.05).map((o) => { const m = axis === "h" ? o.x : o.y; return [m - o.width / 2 - 0.3, m + o.width / 2 + 0.3] as Span; });
  const hasOwnWindow = (m: DraftRoom) => rooms.filter((r) => r.group && r.group === m.group).some((r) => openings.some((o) => o.kind === "window" && (o.axis === "h" ? Math.abs(o.y - r.y) < 0.06 || Math.abs(o.y - (r.y + r.d)) < 0.06 : Math.abs(o.x - r.x) < 0.06 || Math.abs(o.x - (r.x + r.w)) < 0.06) && (o.axis === "h" ? o.x >= r.x - 0.01 && o.x <= r.x + r.w + 0.01 : o.y >= r.y - 0.01 && o.y <= r.y + r.d + 0.01)));
  for (const m of rooms) {
    if (m.kind === "hall") continue;
    if (C && (d.autoWindows === false || hasOwnWindow(m))) continue;
    const small = m.kind === "bath" || m.kind === "ensuite" || m.kind === "store";
    const cand: { side: Side; span: Span }[] = [];
    (["N", "S", "E", "W"] as Side[]).forEach((s) => outerSpans(rooms, m, s).forEach((sp) => { const si = sideInfo(m, s); const fr = subtract(sp, blocked(si.h ? "h" : "v", si.c)); const best = longest(fr); if (best && best[1] - best[0] >= 0.9) cand.push({ side: s, span: best }); }));
    cand.sort((p, r) => r.span[1] - r.span[0] - (p.span[1] - p.span[0]));
    const count = small ? 1 : m.w * m.d > 12 && cand.length > 1 ? 2 : 1;
    let n = 0, i = 0;
    for (const c of cand) {
      if (n >= count) break; i++;
      const len = c.span[1] - c.span[0], si = sideInfo(m, c.side);
      const w = small ? 0.6 : Math.min(m.kind === "living" ? 2.6 : 1.8, Math.max(0.8, len - 1.0));
      const mid = q((c.span[0] + c.span[1]) / 2);
      openings.push({ id: `w-${m.id}-${i}`, kind: "window", x: si.h ? mid : si.c, y: si.h ? si.c : mid, axis: si.h ? "h" : "v", width: q(w), ...(small ? { sill: 1.5 } : {}) });
      n++;
    }
  }

  /* interior doors */
  const links = C ? C.links : d.links ?? autoLinks(d);
  for (const [a, b] of C ? [] : links) {
    const A = rooms.find((r) => r.id === a), B = rooms.find((r) => r.id === b); if (!A || !B) continue;
    const s = shared(A, B); if (!s) continue;
    const pub = PUBLIC.includes(A.kind) && PUBLIC.includes(B.kind);
    const small = PRIVATE.includes(A.kind) && ["bath", "ensuite", "store"].includes(A.kind) || ["bath", "ensuite", "store"].includes(B.kind);
    const len = s.span[1] - s.span[0];
    const mid = q((s.span[0] + s.span[1]) / 2);
    const arch = pub && A.kind !== "hall" && B.kind !== "hall" && len >= 2.2;
    const width = arch ? q(Math.min(2.0, len - 0.6)) : small ? 0.8 : 0.9;
    openings.push({ id: `d-${a}-${b}`, kind: arch ? "arch" : "door", axis: s.axis, x: s.axis === "h" ? mid : s.c, y: s.axis === "h" ? s.c : mid, width, ...(arch ? {} : { swing: "in" as const }) });
  }

  /* fixtures */
  const fixtures: Fixture[] = [];
  const wallBlocks = (m: DraftRoom, side: Side, kinds: Opening["kind"][]): Span[] => {
    const si = sideInfo(m, side); const out: Span[] = [];
    for (const o of openings) {
      if (!kinds.includes(o.kind) || o.axis !== (si.h ? "h" : "v")) continue;
      if (Math.abs((si.h ? o.y : o.x) - si.c) > 0.05) continue;
      const mid = si.h ? o.x : o.y; out.push([mid - o.width / 2 - 0.15, mid + o.width / 2 + 0.15]);
    }
    for (const oid of m.openTo ?? []) { const t = rooms.find((r) => r.id === oid); const s = t && shared(m, t); if (s && s.axis === (si.h ? "h" : "v") && Math.abs(s.c - si.c) < 0.05) out.push([s.span[0] - 0.1, s.span[1] + 0.1]); }
    for (const t of rooms) { if (!(t.openTo ?? []).includes(m.id)) continue; const s = shared(m, t); if (s && s.axis === (si.h ? "h" : "v") && Math.abs(s.c - si.c) < 0.05) out.push([s.span[0] - 0.1, s.span[1] + 0.1]); }
    return out;
  };
  const freeOn = (m: DraftRoom, side: Side, kinds: Opening["kind"][], margin = 0.12): Span | null => {
    const si = sideInfo(m, side); return longest(subtract([si.a + margin, si.b - margin], wallBlocks(m, side, kinds)));
  };
  /** rectangle hugging a wall: `len` along the wall, `depth` out from it */
  const onWall = (m: DraftRoom, side: Side, from: number, len: number, depth: number) => {
    const t = 0.1;
    switch (side) {
      case "N": return { x: from, y: m.y + t, w: len, d: depth };
      case "S": return { x: from, y: m.y + m.d - t - depth, w: len, d: depth };
      case "W": return { x: m.x + t, y: from, w: depth, d: len };
      default: return { x: m.x + m.w - t - depth, y: from, w: depth, d: len };
    }
  };
  const SIDES: Side[] = ["N", "E", "S", "W"];
  const solid = ["door", "entry", "arch"] as Opening["kind"][];
  const all = ["door", "entry", "arch", "window"] as Opening["kind"][];
  let fid = 0; const r2 = (v: number) => Math.round(v * 100) / 100;
  const fx = (kind: Fixture["kind"], room: string, r: { x: number; y: number; w: number; d: number }, h: number, detail?: Fixture["detail"]) => fixtures.push({ id: `f${++fid}`, kind, room, x: r2(r.x), y: r2(r.y), w: r2(r.w), d: r2(r.d), h, ...(detail ? { detail } : {}) });

  for (const m of rooms) {
    if (m.kind === "kitchen") {
      let best: { side: Side; span: Span } | null = null;
      for (const s of SIDES) { const sp = freeOn(m, s, solid); if (sp && (!best || sp[1] - sp[0] > best.span[1] - best.span[0])) best = { side: s, span: sp }; }
      if (best) {
        const len = Math.min(4.2, best.span[1] - best.span[0]), a = best.span[0];
        const si = sideInfo(m, best.side);
        const hobSplit = len >= 2.6;
        const sinkLen = hobSplit ? q(len * 0.58) : len;
        fx("kitchen-run", m.id, onWall(m, best.side, a, sinkLen, 0.6), 0.9, "sink");
        if (hobSplit) fx("kitchen-run", m.id, onWall(m, best.side, a + sinkLen, len - sinkLen, 0.6), 0.9, "hob");
        const wf = longest(subtract([a, a + len], wallBlocks(m, best.side, ["window"])));
        if (wf && wf[1] - wf[0] > 0.8) fx("wall-cabinets", m.id, onWall(m, best.side, wf[0], wf[1] - wf[0], 0.35), 0.8);
        void si;
      }
    } else if (m.kind === "living") {
      let best: { side: Side; span: Span } | null = null;
      for (const s of SIDES) { const sp = freeOn(m, s, all, 0.4); if (sp && sp[1] - sp[0] >= 1.8 && (!best || sp[1] - sp[0] > best.span[1] - best.span[0])) best = { side: s, span: sp }; }
      if (best) { const c = (best.span[0] + best.span[1]) / 2; fx("tv-unit", m.id, onWall(m, best.side, q(c - 1.0), 2.0, 0.5), 2.4); }
    } else if (m.kind === "bedroom" || m.kind === "master") {
      let best: { side: Side; span: Span } | null = null;
      for (const s of SIDES) { const sp = freeOn(m, s, all, 0.12); if (sp && (!best || sp[1] - sp[0] > best.span[1] - best.span[0])) best = { side: s, span: sp }; }
      if (best) { const len = Math.min(m.kind === "master" ? 3.0 : 2.4, best.span[1] - best.span[0]); if (len >= 1.2) fx("wardrobe", m.id, onWall(m, best.side, best.span[0], len, 0.6), 2.4); }
    } else if (m.kind === "bath" || m.kind === "ensuite") {
      let best: { side: Side; span: Span } | null = null;
      for (const s of SIDES) { const sp = freeOn(m, s, all, 0.1); if (sp && (!best || sp[1] - sp[0] > best.span[1] - best.span[0])) best = { side: s, span: sp }; }
      if (best && best.span[1] - best.span[0] >= 0.7) fx("vanity", m.id, onWall(m, best.side, best.span[0], Math.min(0.8, best.span[1] - best.span[0]), 0.5), 0.9);
    } else if (m.kind === "store") {
      let best: { side: Side; span: Span } | null = null;
      for (const s of SIDES) { const sp = freeOn(m, s, all, 0.1); if (sp && (!best || sp[1] - sp[0] > best.span[1] - best.span[0])) best = { side: s, span: sp }; }
      if (best && best.span[1] - best.span[0] >= 0.8) fx("shelving", m.id, onWall(m, best.side, best.span[0], Math.min(2.4, best.span[1] - best.span[0]), 0.4), 2.2);
    }
  }

  /* walkthrough order: depth-first from the entrance, public rooms first */
  const adj = new Map<string, string[]>(rooms.map((r) => [r.id, []]));
  for (const [a, b] of links) { adj.get(a)?.push(b); adj.get(b)?.push(a); }
  for (const r of rooms) for (const o of r.openTo ?? []) if (adj.has(o)) { adj.get(r.id)!.push(o); adj.get(o)!.push(r.id); }
  const rank = (id: string) => { const k = rooms.find((r) => r.id === id)!.kind; return k === "living" ? 0 : k === "dining" ? 1 : k === "kitchen" ? 2 : k === "hall" ? 3 : k === "store" ? 6 : k === "bath" ? 5 : k === "bedroom" ? 4 : 7; };
  const order: string[] = []; const seen = new Set<string>();
  const dfs = (id: string) => { seen.add(id); order.push(id); [...(adj.get(id) ?? [])].sort((a, b) => rank(a) - rank(b)).forEach((n) => { if (!seen.has(n)) dfs(n); }); };
  dfs(E.id);
  for (const r of rooms) if (!seen.has(r.id)) order.push(r.id);

  const f1 = (n: number) => n.toFixed(1);
  const DETAIL: Record<RoomKind, string> = {
    living: "Lounge · TV wall · seating group", dining: "Dining table for six", kitchen: "Stone worktops · sink and hob", store: "Storage with full-height shelving", bedroom: "Built-in wardrobe · natural light",
    master: "Built-in wardrobe · principal bedroom", bath: "Shower · WC · vanity", ensuite: "Private bathroom", hall: "Circulation",
  };
  const bedN = new Map<string, number>(); let bn = 1;
  const grpSeen = new Set<string>();
  const stops: TourStop[] = order.filter((id) => { const g = rooms.find((r) => r.id === id)?.group; if (!g) return true; if (grpSeen.has(g)) return false; grpSeen.add(g); return true; }).map((id) => {
    const m0 = rooms.find((r) => r.id === id)!;
    const parts = m0.group ? rooms.filter((r) => r.group === m0.group) : [m0];
    const m = parts.length > 1 ? { ...m0, w: Math.max(...parts.map((r) => r.x + r.w)) - Math.min(...parts.map((r) => r.x)), d: Math.max(...parts.map((r) => r.y + r.d)) - Math.min(...parts.map((r) => r.y)) } : m0;
    const pill = m.kind === "living" || m.kind === "dining" || m.kind === "kitchen" || m.kind === "bedroom" || m.kind === "master" ? m.name : undefined;
    if (m.kind === "bedroom") bedN.set(id, bn++);
    return { room: id, ...(pill ? { pill } : {}), callout: { title: m.name, detail: `${f1(m.w)} × ${f1(m.d)} m · ${DETAIL[m.kind]}` } };
  });

  const wings = d.roof === "hip" ? footprintWings(rooms) : null;
  const roof: Roof = d.roof === "flat"
    ? { type: "flat", overhang: 0.35, parapet: 0.9, terrace: false, material: pal.roofName.replace("roof tiles", "membrane"), color: pal.roof }
    : d.roof === "gable"
      ? { type: "gable", pitchDeg: 26, ridgeAxis: W >= D ? "x" : "y", overhang: 0.6, material: pal.roofName, color: pal.roof }
      : { type: "hip", pitchDeg: 28, overhang: 0.6, ...(wings ? { wings } : {}), ...(d.entranceGable && Math.abs(ey - D) < 0.06 ? { frontGable: { x: px, w: Math.max(pw, 2.6) } } : {}), material: pal.roofName, color: pal.roof };

  const beds = rooms.filter((r) => r.kind === "bedroom" || r.kind === "master").length;
  return {
    id: d.id, number,
    title: d.title || "Untitled Residence",
    style: d.style || `${beds}-bedroom ${d.roof} residence`,
    orientation: "South-facing",
    footprint: { w: W, d: D },
    lot: { w: Math.round(W * 2), d: Math.round(D + 22) },
    rooms: rooms.map<Room>((r) => ({ id: r.id, name: r.name, kind: r.kind, x: r.x, y: r.y, w: r.w, d: r.d, ...(r.openTo?.length ? { openTo: r.openTo } : {}) })),
    openings, fixtures, porch, roof,
    exterior: { wall: pal.wall, plinth: pal.plinth, trim: pal.trim, windowFrame: "#26262A", doorColor: "#2A2A2C", paving: pal.paving, accent: pal.accent, interiorDoor: pal.door, windowGrille: false },
    defaults: pal.defaults,
    tour: {
      intro: { title: "Exterior Facade", detail: `${d.style || "Custom residence"} · ${PALETTES[d.palette]?.name ?? ""}` },
      porch: { title: "Entrance", detail: `${f1(doorW)} m front door · ${d.porchStyle === "steel" ? "steel canopy" : "round columns"}` },
      stops,
    },
  };
}

/** Non-rectangular footprints: cover the union of the rooms with a few large rectangles (one hip each). */
export function footprintWings(rooms: DraftRoom[]): { x: number; y: number; w: number; d: number }[] | null {
  const xs = [...new Set(rooms.flatMap((r) => [r.x, r.x + r.w]))].sort((a, b) => a - b), ys = [...new Set(rooms.flatMap((r) => [r.y, r.y + r.d]))].sort((a, b) => a - b);
  const nx = xs.length - 1, ny = ys.length - 1; if (nx < 1 || ny < 1) return null;
  const inU = (i: number, j: number) => rooms.some((r) => xs[i] >= r.x - EPS && xs[i + 1] <= r.x + r.w + EPS && ys[j] >= r.y - EPS && ys[j + 1] <= r.y + r.d + EPS);
  const U = Array.from({ length: ny }, (_, j) => Array.from({ length: nx }, (_, i) => inU(i, j)));
  let total = 0, area = 0; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (U[j][i]) area += (xs[i + 1] - xs[i]) * (ys[j + 1] - ys[j]);
  total = (xs[nx] - xs[0]) * (ys[ny] - ys[0]);
  if (area > total * 0.985) return null;
  const left = U.map((row) => row.slice()), out: { x: number; y: number; w: number; d: number }[] = [];
  while (out.length < 8) {
    let best: [number, number, number, number] | null = null, ba = 0;
    for (let j0 = 0; j0 < ny; j0++) for (let i0 = 0; i0 < nx; i0++) for (let j1 = j0; j1 < ny; j1++) {
      let ok = true, i1 = i0 - 1;
      for (let i = i0; i < nx && ok; i++) { for (let j = j0; j <= j1; j++) if (!U[j][i]) { ok = false; break; } if (ok) i1 = i; }
      if (i1 < i0) continue;
      for (let e = i0; e <= i1; e++) { let fresh = false; for (let j = j0; j <= j1 && !fresh; j++) for (let i = i0; i <= e; i++) if (left[j][i]) { fresh = true; break; } if (!fresh) continue;
        const a = (xs[e + 1] - xs[i0]) * (ys[j1 + 1] - ys[j0]); if (a > ba) { ba = a; best = [i0, j0, e, j1]; } }
    }
    if (!best) break;
    const [i0, j0, e, j1] = best; out.push({ x: xs[i0], y: ys[j0], w: xs[e + 1] - xs[i0], d: ys[j1 + 1] - ys[j0] });
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= e; i++) left[j][i] = false;
    if (!left.some((row) => row.some(Boolean))) break;
  }
  return out.length > 1 ? out : null;
}

export const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "room";
