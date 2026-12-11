"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Residence, RoomKind } from "@/data/schema";
import { PALETTES, generateResidence, type Draft, type PaletteId } from "@/lib/generate";
import { loadImage, saveImage, shrinkImage, type PlanImage } from "@/lib/customStore";
import { canon, chainOf, compilePlan, derive, emptyPlan, moveChain, openingOnWall, planBounds, prune, r2, regionAt, residenceToPlan, snapOpening, suggestDoors, type OKind, type PlanModel, type POpen, type PTag, type PWall } from "@/lib/plan";

/* ───────────────────────── constants ───────────────────────── */
const KINDS: { id: RoomKind; label: string; short: string; fill: string }[] = [
  { id: "living", label: "Living room", short: "Living", fill: "#EFE3C8" }, { id: "dining", label: "Dining", short: "Dining", fill: "#F0E6CC" }, { id: "kitchen", label: "Kitchen", short: "Kitchen", fill: "#E8DEC6" },
  { id: "bedroom", label: "Bedroom", short: "Bedroom", fill: "#DFE8DD" }, { id: "master", label: "Master bedroom", short: "Master", fill: "#D5E2D9" }, { id: "bath", label: "Bathroom / WC", short: "Bath", fill: "#D9E4EC" },
  { id: "ensuite", label: "En-suite", short: "En-suite", fill: "#CFDDE7" }, { id: "store", label: "Store / pantry / closet", short: "Store", fill: "#E9E0D3" }, { id: "hall", label: "Corridor / lobby", short: "Corridor", fill: "#F3EFE6" },
];
const fillOf = (k: RoomKind) => KINDS.find((x) => x.id === k)?.fill ?? "#F3EFE6";
type Tool = "select" | "wall" | "rect" | "divider" | "door" | "window" | "arch" | "entry" | "tag" | "erase" | "pan";
const TOOLS: { id: Tool; label: string; key: string; hint: string; icon: string }[] = [
  { id: "select", label: "Select / move", key: "V", hint: "Click a wall, door or label. Drag a wall to move it, drag a door along its wall.", icon: "M5 3l14 7-6 2-2 6z" },
  { id: "wall", label: "Wall", key: "W", hint: "Click to start, click for each corner. Type a length and press Enter. Double-click / Esc to finish.", icon: "M3 19L19 3M5 21l16-16" },
  { id: "rect", label: "Room box", key: "R", hint: "Drag a rectangle to draw four walls at once.", icon: "M4 6h16v12H4z" },
  { id: "divider", label: "Open divider", key: "B", hint: "Separates two areas without a wall (open-plan). Same drawing as a wall.", icon: "M3 12h4M10 12h4M17 12h4" },
  { id: "door", label: "Door", key: "1", hint: "Click on a wall to place an interior door.", icon: "M6 21V4h8l4 3v14M6 21h12" },
  { id: "window", label: "Window", key: "2", hint: "Click on an outside wall to place a window.", icon: "M4 6h16v12H4zM12 6v12M4 12h16" },
  { id: "arch", label: "Archway", key: "3", hint: "A wide opening with no door — joins two rooms.", icon: "M5 21V10a7 7 0 0114 0v11" },
  { id: "entry", label: "Entrance", key: "4", hint: "Click on an outside wall: the main front door. The house turns so this side faces the street.", icon: "M5 21V4h14v17M9 13h.01M3 21h18" },
  { id: "tag", label: "Room label", key: "T", hint: "Pick a room type below, then click inside a closed room to name it.", icon: "M4 5h16v10H9l-5 4z" },
  { id: "erase", label: "Erase", key: "E", hint: "Click or drag over walls, doors and labels to delete them.", icon: "M4 16l8-10 8 8-5 5H8zM9 21h11" },
  { id: "pan", label: "Pan", key: "H", hint: "Drag to move the view. (Also: hold Space, or the middle mouse button.)", icon: "M8 11V5a1.5 1.5 0 013 0v5m0-1V4a1.5 1.5 0 013 0v6m0-3a1.5 1.5 0 013 0v7a6 6 0 01-6 6h-1a6 6 0 01-5-3l-2-4a1.5 1.5 0 012-2l2 2" },
];
const KEYS: Record<string, Tool> = { v: "select", w: "wall", r: "rect", b: "divider", "1": "door", "2": "window", "3": "arch", "4": "entry", t: "tag", e: "erase", h: "pan" };
const OW: Record<OKind, number> = { door: 0.9, window: 1.2, arch: 1.8, entry: 1.0 };
const STEPS = [0.05, 0.1, 0.25, 0.5];
const WALL_T = 0.2;
const PAPER = "#FBF9F4", INK = "#2B2B2E", BRONZE = "#9A7B56";
const spec = "font-sans uppercase tracking-[0.16em] text-[10.5px]";
const lab = `${spec} text-charcoal/50 block mb-1`;
const field = "w-full border border-hairline bg-white/60 px-3 py-2 text-[13px] outline-none focus:border-bronze";

const blank = (): Draft => ({ id: `custom-${Date.now().toString(36)}`, title: "My Residence", style: "", rooms: [], entryRoom: "", roof: "hip", entranceGable: true, palette: "alabaster", porchStyle: "round", autoWindows: true });
const AUTO = "atelier.editor.new";
const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);
function segDist(px: number, py: number, w: PWall) {
  const dx = w.x2 - w.x1, dy = w.y2 - w.y1, l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - w.x1) * dx + (py - w.y1) * dy) / l2));
  return dist(px, py, w.x1 + t * dx, w.y1 + t * dy);
}
const nameFor = (kind: RoomKind, tags: PTag[]) => { const base = KINDS.find((k) => k.id === kind)!.short; const n = tags.filter((t) => t.kind === kind).length; return n === 0 ? base : `${base} ${n + 1}`; };

type Sel = { t: "wall"; id: string } | { t: "open"; id: string } | { t: "tag"; id: string } | null;
type Drag =
  | { m: "pan"; sx: number; sy: number; ox: number; oy: number }
  | { m: "wall"; start: PWall[]; chain: PWall[]; sx: number; sy: number; horiz: boolean; opens: POpen[] }
  | { m: "open"; id: string }
  | { m: "tag"; id: string }
  | { m: "rect"; sx: number; sy: number }
  | { m: "img"; sx: number; sy: number; ox: number; oy: number }
  | { m: "erase" };

interface Props { initial: Draft | null; existing: Residence[]; onClose: () => void; onSave: (d: Draft) => void; onDelete?: () => void }

export default function AddResidencePanel({ initial, existing, onClose, onSave, onDelete }: Props) {
  /* ---------- state ---------- */
  const [draft, setDraft] = useState<Draft>(() => initial ?? blank());
  const [plan, setPlanState] = useState<PlanModel>(() => {
    if (initial?.plan) return initial.plan;
    if (initial) { try { return residenceToPlan(generateResidence(initial, "00")); } catch { return emptyPlan(); } }
    return emptyPlan();
  });
  const [img, setImg] = useState<PlanImage | null>(() => (initial ? loadImage(initial.id) : null));
  const [tool, setTool] = useState<Tool>("wall");
  const [sel, setSel] = useState<Sel>(null);
  const [tab, setTab] = useState<"draw" | "house">("draw");
  const [kind, setKind] = useState<RoomKind>("living");
  const [step, setStep] = useState(0.1);
  const [view, setView] = useState({ s: 40, ox: 60, oy: 60 });
  const [size, setSize] = useState({ w: 900, h: 600 });
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null);
  const [start, setStart] = useState<{ x: number; y: number }[]>([]);   // wall chain being drawn (last = current anchor)
  const [rectA, setRectA] = useState<{ x: number; y: number } | null>(null);
  const [lenBuf, setLenBuf] = useState("");
  const [toast, setToast] = useState("");
  const [moveImg, setMoveImg] = useState(false);
  const [scalePts, setScalePts] = useState<{ x: number; y: number }[] | null>(null);
  const [realLen, setRealLen] = useState("");
  const [over, setOver] = useState(false);
  const [small, setSmall] = useState(false);
  const [space, setSpace] = useState(false);
  const [restored, setRestored] = useState(false);

  const wrap = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const hist = useRef<string[]>([]);
  const fut = useRef<string[]>([]);
  const drag = useRef<Drag | null>(null);
  const justSet = useRef(false);
  const down = useRef<{ x: number; y: number } | null>(null);
  const planRef = useRef(plan); planRef.current = plan;
  const viewRef = useRef(view); viewRef.current = view;
  const toastT = useRef<ReturnType<typeof setTimeout>>();

  const say = useCallback((t: string) => { setToast(t); clearTimeout(toastT.current); toastT.current = setTimeout(() => setToast(""), 3200); }, []);
  const set = (p: Partial<Draft>) => setDraft((d) => ({ ...d, ...p }));

  /* ---------- plan edits with undo ---------- */
  const setPlan = useCallback((p: PlanModel, pushHistory = true) => {
    if (pushHistory) { hist.current.push(JSON.stringify(planRef.current)); if (hist.current.length > 200) hist.current.shift(); fut.current = []; }
    setPlanState(p);
  }, []);
  const undo = useCallback(() => { const s = hist.current.pop(); if (!s) return; fut.current.push(JSON.stringify(planRef.current)); setPlanState(JSON.parse(s)); setSel(null); setStart([]); }, []);
  const redo = useCallback(() => { const s = fut.current.pop(); if (!s) return; hist.current.push(JSON.stringify(planRef.current)); setPlanState(JSON.parse(s)); setSel(null); }, []);
  const commit = (walls: PWall[], opens = planRef.current.opens, tags = planRef.current.tags) => setPlan(prune({ walls, opens, tags }));

  /* ---------- derived ---------- */
  const walls = useMemo(() => canon(plan.walls), [plan.walls]);
  const dv = useMemo(() => derive(plan, walls), [plan, walls]);
  const comp = useMemo(() => compilePlan(plan), [plan]);
  const xsKeys = useMemo(() => { const xs = new Set<number>(), ys = new Set<number>(); walls.forEach((w) => { xs.add(w.x1); xs.add(w.x2); ys.add(w.y1); ys.add(w.y2); }); return { xs: [...xs], ys: [...ys] }; }, [walls]);
  const hasContent = walls.length > 0;

  /* ---------- screen <-> plan ---------- */
  const toPlan = (cx: number, cy: number) => { const r = svg.current!.getBoundingClientRect(), v = viewRef.current; return { x: (cx - r.left - v.ox) / v.s, y: (cy - r.top - v.oy) / v.s }; };
  const snap = (p: { x: number; y: number }, free = false) => {
    if (free) return { x: r2(p.x), y: r2(p.y) };
    const v = viewRef.current, tol = 9 / v.s;
    let x = Math.round(p.x / step) * step, y = Math.round(p.y / step) * step;
    for (const c of xsKeys.xs) if (Math.abs(c - p.x) < tol) { x = c; break; }
    for (const c of xsKeys.ys) if (Math.abs(c - p.y) < tol) { y = c; break; }
    return { x: r2(x), y: r2(y) };
  };
  /** keep a drawn wall straight: lock to the dominant axis */
  const ortho = (a: { x: number; y: number }, p: { x: number; y: number }) => (Math.abs(p.x - a.x) >= Math.abs(p.y - a.y) ? { x: p.x, y: a.y } : { x: a.x, y: p.y });

  const fit = useCallback((box?: { x: number; y: number; w: number; d: number } | null) => {
    const b = box ?? planBounds(planRef.current) ?? { x: -1, y: -1, w: 21, d: 13 };
    const pad = 70, s = Math.max(8, Math.min(140, Math.min((size.w - pad * 2) / Math.max(b.w, 1), (size.h - pad * 2) / Math.max(b.d, 1))));
    setView({ s, ox: (size.w - b.w * s) / 2 - b.x * s, oy: (size.h - b.d * s) / 2 - b.y * s });
  }, [size.w, size.h]);
  const zoomAt = (f: number, cx?: number, cy?: number) => setView((v) => { const mx = cx ?? size.w / 2, my = cy ?? size.h / 2, s = Math.max(8, Math.min(220, v.s * f)), k = s / v.s; return { s, ox: mx - (mx - v.ox) * k, oy: my - (my - v.oy) * k }; });

  /* ---------- lifecycle ---------- */
  useEffect(() => {
    setSmall(window.innerWidth < 900 || window.matchMedia("(pointer: coarse)").matches);
    if (!initial) { try { const a = JSON.parse(localStorage.getItem(AUTO) ?? "null"); if (a?.plan?.walls?.length) { setDraft({ ...blank(), ...a.draft }); setPlanState(a.plan); setImg(loadImage(a.draft?.id)); setRestored(true); } } catch { /* ignore */ } }
  }, [initial]);
  useEffect(() => {
    const el = wrap.current; if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el); setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, [small]);
  const first = useRef(true);
  useEffect(() => { if (size.w > 100 && first.current) { first.current = false; fit(); } }, [size.w, fit]);
  useEffect(() => { if (restored) fit(); }, [restored]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {      // autosave an unfinished new drawing
    if (initial) return; const t = setTimeout(() => { try { if (plan.walls.length) localStorage.setItem(AUTO, JSON.stringify({ draft, plan })); else localStorage.removeItem(AUTO); } catch { /* full */ } }, 600);
    return () => clearTimeout(t);
  }, [plan, draft, initial]);
  useEffect(() => { const t = setTimeout(() => saveImage(draft.id, img), 400); return () => clearTimeout(t); }, [img, draft.id]);
  useEffect(() => {      // wheel zoom (non-passive)
    const el = svg.current; if (!el) return;
    const h = (e: WheelEvent) => { e.preventDefault(); const r = el.getBoundingClientRect(); zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX - r.left, e.clientY - r.top); };
    el.addEventListener("wheel", h, { passive: false }); return () => el.removeEventListener("wheel", h);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- finishing a wall chain ---------- */
  const endChain = () => { setStart([]); setLenBuf(""); };
  const addWall = (a: { x: number; y: number }, b: { x: number; y: number }, open: boolean) => {
    if (dist(a.x, a.y, b.x, b.y) < 0.05) return false;
    commit([...planRef.current.walls, { id: "", x1: a.x, y1: a.y, x2: b.x, y2: b.y, open }]); return true;
  };

  /* ---------- keyboard ---------- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement; const typing = el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT");
      if (e.key === " " && !typing) { setSpace(e.type === "keydown"); if (e.type === "keydown") e.preventDefault(); return; }
      if (e.type !== "keydown" || typing) return;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
      if ((e.ctrlKey || e.metaKey) && k === "y") { e.preventDefault(); redo(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (start.length && (/^[0-9.]$/.test(e.key) || e.key === "Backspace" || e.key === "Enter") && (tool === "wall" || tool === "divider")) {
        if (e.key === "Enter") {
          const L = parseFloat(lenBuf), a = start[start.length - 1], h = hover;
          if (L > 0 && h) { const o = ortho(a, h), dx = Math.sign(o.x - a.x), dy = Math.sign(o.y - a.y); const b = { x: r2(a.x + (dx || 0) * L), y: r2(a.y + (dy || 0) * L) }; if (dx || dy) { addWall(a, b, tool === "divider"); setStart((s) => [...s, b]); } }
          setLenBuf("");
        } else if (e.key === "Backspace") setLenBuf((s) => s.slice(0, -1)); else setLenBuf((s) => (s + e.key).slice(0, 6));
        e.preventDefault(); return;
      }
      if (KEYS[k]) { setTool(KEYS[k]); endChain(); setRectA(null); return; }
      if (e.key === "Escape") { if (start.length || rectA || scalePts) { endChain(); setRectA(null); setScalePts(null); } else { setSel(null); setTool("select"); } return; }
      if ((e.key === "Delete" || e.key === "Backspace") && sel) { removeSel(); e.preventDefault(); return; }
      if (k === "0") fit();
    };
    window.addEventListener("keydown", onKey); window.addEventListener("keyup", onKey);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("keyup", onKey); };
  }); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- hit tests ---------- */
  const hitOpen = (p: { x: number; y: number }) => plan.opens.find((o) => { const along = o.axis === "h" ? p.x - o.x : p.y - o.y, perp = o.axis === "h" ? p.y - o.y : p.x - o.x; return Math.abs(along) <= o.width / 2 + 0.08 && Math.abs(perp) <= 0.28; });
  const hitTag = (p: { x: number; y: number }) => plan.tags.find((t) => Math.abs(p.x - t.x) < Math.max(0.6, t.name.length * 0.13) && Math.abs(p.y - t.y) < 0.4);
  const hitWall = (p: { x: number; y: number }) => { const tol = Math.max(0.16, 7 / viewRef.current.s); let best: PWall | null = null, bd = tol; for (const w of walls) { const d = segDist(p.x, p.y, w); if (d < bd) { bd = d; best = w; } } return best; };

  const removeSel = () => {
    if (!sel) return;
    if (sel.t === "wall") { commit(walls.filter((w) => w.id !== sel.id)); }
    else if (sel.t === "open") commit(walls, plan.opens.filter((o) => o.id !== sel.id));
    else commit(walls, plan.opens, plan.tags.filter((t) => t.id !== sel.id));
    setSel(null);
  };
  const eraseAt = (p: { x: number; y: number }) => {
    const cur = planRef.current, cw = canon(cur.walls);
    const t = cur.tags.find((t) => Math.abs(p.x - t.x) < Math.max(0.6, t.name.length * 0.13) && Math.abs(p.y - t.y) < 0.4);
    if (t) { setPlanState({ ...cur, tags: cur.tags.filter((x) => x.id !== t.id) }); return; }
    const o = cur.opens.find((o) => { const al = o.axis === "h" ? p.x - o.x : p.y - o.y, pe = o.axis === "h" ? p.y - o.y : p.x - o.x; return Math.abs(al) <= o.width / 2 + 0.08 && Math.abs(pe) <= 0.28; });
    if (o) { setPlanState({ ...cur, opens: cur.opens.filter((x) => x.id !== o.id) }); return; }
    const tol = Math.max(0.16, 7 / viewRef.current.s); let best: PWall | null = null, bd = tol; for (const w of cw) { const d = segDist(p.x, p.y, w); if (d < bd) { bd = d; best = w; } }
    if (best) setPlanState(prune({ ...cur, walls: cw.filter((w) => w.id !== best!.id) }));
  };

  /* ---------- placing openings ---------- */
  const place = (k: OKind, p: { x: number; y: number }, commitIt: boolean) => {
    const w = OW[k], sn = snapOpening(walls, p.x, p.y, w, 0.5);
    if (!sn) return null;
    const clash = plan.opens.some((o) => o.axis === sn.axis && Math.abs(sn.axis === "h" ? o.y - sn.y : o.x - sn.x) < 0.05 && Math.abs(sn.axis === "h" ? o.x - sn.x : o.y - sn.y) < (o.width + w) / 2 + 0.05);
    if (clash) return { ...sn, bad: true as const };
    if (commitIt) {
      const id = `o${Date.now().toString(36)}${Math.floor(Math.random() * 99)}`;
      let opens = plan.opens;
      if (k === "entry") opens = opens.map((o) => (o.kind === "entry" ? { ...o, kind: "door" as OKind } : o));
      setPlan({ ...plan, opens: [...opens, { id, kind: k, x: sn.x, y: sn.y, axis: sn.axis, width: w, ...(k === "window" ? {} : {}) }] });
      setSel({ t: "open", id });
    }
    return { ...sn, bad: false as const };
  };
  const preview = hover && (tool === "door" || tool === "window" || tool === "arch" || tool === "entry") ? place(tool, hover, false) : null;

  /* ---------- pointer ---------- */
  const onDown = (e: React.PointerEvent) => {
    if (e.button === 2) { endChain(); return; }
    svg.current!.setPointerCapture(e.pointerId);
    const raw = toPlan(e.clientX, e.clientY), p = snap(raw);
    down.current = { x: e.clientX, y: e.clientY };
    if (e.button === 1 || tool === "pan" || space) { drag.current = { m: "pan", sx: e.clientX, sy: e.clientY, ox: view.ox, oy: view.oy }; return; }
    if (scalePts) { const np = [...scalePts, { x: raw.x, y: raw.y }]; setScalePts(np.slice(0, 2)); return; }
    if (moveImg && img) { drag.current = { m: "img", sx: raw.x, sy: raw.y, ox: img.ox, oy: img.oy }; hist.current.push(JSON.stringify(planRef.current)); return; }
    if (tool === "select") {
      const t = hitTag(raw), o = !t && hitOpen(raw), w = !t && !o ? hitWall(raw) : null;
      if (t) { setSel({ t: "tag", id: t.id }); hist.current.push(JSON.stringify(plan)); fut.current = []; drag.current = { m: "tag", id: t.id }; }
      else if (o) { setSel({ t: "open", id: o.id }); hist.current.push(JSON.stringify(plan)); fut.current = []; drag.current = { m: "open", id: o.id }; }
      else if (w) { setSel({ t: "wall", id: w.id }); const chain = chainOf(walls, w); hist.current.push(JSON.stringify(plan)); fut.current = []; drag.current = { m: "wall", start: walls, chain, sx: raw.x, sy: raw.y, horiz: w.y1 === w.y2, opens: plan.opens }; }
      else { setSel(null); drag.current = { m: "pan", sx: e.clientX, sy: e.clientY, ox: view.ox, oy: view.oy }; }
      return;
    }
    if (tool === "wall" || tool === "divider") {
      if (!start.length) { setStart([p]); justSet.current = true; }
      else justSet.current = false;
      return;
    }
    if (tool === "rect") { setRectA(p); drag.current = { m: "rect", sx: p.x, sy: p.y }; return; }
    if (tool === "erase") { drag.current = { m: "erase" }; hist.current.push(JSON.stringify(plan)); fut.current = []; eraseAt(raw); return; }
    if (tool === "door" || tool === "window" || tool === "arch" || tool === "entry") {
      const r = place(tool, raw, true);
      if (!r) say("Click on a wall — walls light up when the cursor is close enough.");
      else if (r.bad) say("There is no room for it there — another door or window is in the way.");
      return;
    }
    if (tool === "tag") {
      const ri = regionAt(dv, raw.x, raw.y);
      if (ri < 0) { say("Click inside a closed room. Close its walls first (gaps keep rooms joined)."); return; }
      const ex = dv.regions[ri].tags[0];
      if (ex) { setSel({ t: "tag", id: ex.id }); say(`That room is already labelled “${ex.name}” — change it on the right.`); return; }
      const id = `t${Date.now().toString(36)}`;
      setPlan({ ...plan, tags: [...plan.tags, { id, x: r2(raw.x), y: r2(raw.y), name: nameFor(kind, plan.tags), kind }] }); setSel({ t: "tag", id });
    }
  };

  const onMove = (e: React.PointerEvent) => {
    const raw = toPlan(e.clientX, e.clientY), p = snap(raw);
    setHover(p);
    const d = drag.current; if (!d) return;
    if (d.m === "pan") { setView((v) => ({ ...v, ox: d.ox + e.clientX - d.sx, oy: d.oy + e.clientY - d.sy })); return; }
    if (d.m === "img") { setImg((im) => (im ? { ...im, ox: r2(d.ox + raw.x - d.sx), oy: r2(d.oy + raw.y - d.sy) } : im)); return; }
    if (d.m === "erase") { eraseAt(raw); return; }
    if (d.m === "wall") {
      const delta = Math.round(((d.horiz ? raw.y - d.sy : raw.x - d.sx)) / step) * step;
      const moved = moveChain(d.start, d.chain, r2(delta));
      const c0 = d.chain[0], line = d.horiz ? c0.y1 : c0.x1, a = Math.min(...d.chain.map((c) => (d.horiz ? c.x1 : c.y1))), b = Math.max(...d.chain.map((c) => (d.horiz ? c.x2 : c.y2)));
      const opens = d.opens.map((o) => (d.horiz ? (o.axis === "h" && Math.abs(o.y - line) < 0.02 && o.x >= a - 0.01 && o.x <= b + 0.01 ? { ...o, y: r2(o.y + delta) } : o) : (o.axis === "v" && Math.abs(o.x - line) < 0.02 && o.y >= a - 0.01 && o.y <= b + 0.01 ? { ...o, x: r2(o.x + delta) } : o)));
      setPlanState({ walls: moved, opens, tags: planRef.current.tags });
      setSel(null); return;
    }
    if (d.m === "open") {
      const o = planRef.current.opens.find((x) => x.id === d.id); if (!o) return;
      const sn = snapOpening(canon(planRef.current.walls), raw.x, raw.y, o.width, 0.6); if (!sn) return;
      if (planRef.current.opens.some((x) => x.id !== o.id && x.axis === sn.axis && Math.abs(sn.axis === "h" ? x.y - sn.y : x.x - sn.x) < 0.05 && Math.abs(sn.axis === "h" ? x.x - sn.x : x.y - sn.y) < (x.width + o.width) / 2 + 0.05)) return;
      setPlanState({ ...planRef.current, opens: planRef.current.opens.map((x) => (x.id === o.id ? { ...x, ...sn } : x)) }); return;
    }
    if (d.m === "tag") { setPlanState({ ...planRef.current, tags: planRef.current.tags.map((t) => (t.id === d.id ? { ...t, x: r2(raw.x), y: r2(raw.y) } : t)) }); return; }
  };

  const onUp = (e: React.PointerEvent) => {
    const d = drag.current; drag.current = null;
    const moved = down.current ? dist(down.current.x, down.current.y, e.clientX, e.clientY) > 5 : false;
    const raw = toPlan(e.clientX, e.clientY), p = snap(raw);
    if (d?.m === "rect" && rectA) {
      const x1 = Math.min(rectA.x, p.x), x2 = Math.max(rectA.x, p.x), y1 = Math.min(rectA.y, p.y), y2 = Math.max(rectA.y, p.y);
      setRectA(null);
      if (x2 - x1 >= 0.3 && y2 - y1 >= 0.3) commit([...plan.walls, { id: "", x1, y1, x2, y2: y1 }, { id: "", x1: x2, y1, x2, y2 }, { id: "", x1: x2, y1: y2, x2: x1, y2 }, { id: "", x1, y1: y2, x2: x1, y2: y1 }]);
      return;
    }
    if (d?.m === "wall" || d?.m === "open" || d?.m === "tag") {
      if (!moved) { hist.current.pop(); return; }
      setPlanState((cur) => { const pr = prune(cur); return pr; }); return;
    }
    if (d?.m === "img" && !moved) hist.current.pop();
    if (!d && (tool === "wall" || tool === "divider") && start.length) {
      if (justSet.current && !moved) { justSet.current = false; return; }
      const a = start[start.length - 1], b = ortho(a, p);
      if (addWall(a, b, tool === "divider")) {
        const closed = start.length > 1 && dist(b.x, b.y, start[0].x, start[0].y) < 0.02;
        if (closed) endChain(); else setStart((s) => [...s, b]);
      }
      justSet.current = false; setLenBuf("");
    }
  };

  /* ---------- plan image ---------- */
  const loadFile = async (f: File | undefined | null) => {
    if (!f || !f.type.startsWith("image/")) { if (f) say("Please drop an image (PNG, JPG, WebP)."); return; }
    try {
      const { src, ratio } = await shrinkImage(f, 1800);
      const wM = Math.max(8, Math.round((size.w / view.s) * 0.7));
      setImg({ src, ratio, w: wM, ox: Math.round(-view.ox / view.s + 1), oy: Math.round(-view.oy / view.s + 1), opacity: 0.45 });
      say("Plan loaded. Use “Set scale” so 1 m on the plan equals 1 m on the grid, then trace over it.");
    } catch { say("Could not read that image."); }
  };
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => { const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith("image/")); if (f) { e.preventDefault(); loadFile(f); } };
    window.addEventListener("paste", onPaste); return () => window.removeEventListener("paste", onPaste);
  }); // eslint-disable-line react-hooks/exhaustive-deps
  const applyScale = () => {
    if (!scalePts || scalePts.length < 2 || !img) return;
    const real = parseFloat(realLen), cur = dist(scalePts[0].x, scalePts[0].y, scalePts[1].x, scalePts[1].y);
    if (!(real > 0) || cur < 0.01) { say("Enter the real length in metres."); return; }
    const k = real / cur, p0 = scalePts[0];
    setImg({ ...img, w: r2(img.w * k), ox: r2(p0.x + (img.ox - p0.x) * k), oy: r2(p0.y + (img.oy - p0.y) * k) });
    setScalePts(null); setRealLen(""); say(`Plan scaled — ${real} m. Now trace the walls.`);
  };

  /* ---------- helpers for the sidebar ---------- */
  const setTag = (id: string, p: Partial<PTag>) => setPlan({ ...plan, tags: plan.tags.map((t) => (t.id === id ? { ...t, ...p } : t)) });
  const setOpen = (id: string, p: Partial<POpen>) => { const next = plan.opens.map((o) => (o.id === id ? { ...o, ...p } : o)); const o = next.find((x) => x.id === id)!; if (!openingOnWall(walls, o)) { say("That would not fit on the wall."); return; } setPlan({ ...plan, opens: next }); };
  const toggleWallOpen = (id: string) => { const w = walls.find((x) => x.id === id); if (!w) return; commit(walls.map((x) => (x.id === id ? { ...x, open: !x.open, id: "" } : x))); setSel(null); };
  const suggest = () => { const add = suggestDoors(plan); if (!add.length) { say("No spare shared walls to put a door on — draw a door yourself."); return; } setPlan({ ...plan, opens: [...plan.opens, ...add.map((o, i) => ({ ...o, id: `sd${Date.now().toString(36)}${i}` }))] }); say(`Added ${add.length} door${add.length > 1 ? "s" : ""} — move or delete them as you like.`); };
  const startFrom = (id: string) => { const r = existing.find((x) => x.id === id); if (!r) return; setPlan(residenceToPlan(r)); setSel(null); setTimeout(() => fit(planBounds(residenceToPlan(r))), 30); say(`Copied the layout of ${r.title}. Change anything you like.`); };
  const clearAll = () => { if (!hasContent || confirm("Clear the whole drawing and start over?")) { setPlan(emptyPlan()); setSel(null); endChain(); if (!initial) { try { localStorage.removeItem(AUTO); } catch { /* */ } } } };

  const rooms = dv.regions;
  const area = r2(rooms.reduce((s, r) => s + r.area, 0));
  const beds = plan.tags.filter((t) => t.kind === "bedroom" || t.kind === "master").length;
  const b = planBounds(plan);
  const canSave = comp.errors.length === 0 && !!hasContent;
  const lost = comp.errors.some((e) => e.includes("no way in"));

  const gen = useMemo(() => { if (!canSave) return null; try { return generateResidence({ ...draft, plan, rooms: comp.rooms, entryRoom: comp.entryRoom }, "00"); } catch { return null; } }, [canSave, draft, plan, comp]);
  const save = () => {
    if (!canSave) return;
    saveImage(draft.id, img);
    try { localStorage.removeItem(AUTO); } catch { /* */ }
    onSave({ ...draft, plan, rooms: comp.rooms.map((r) => ({ ...r })), entryRoom: comp.entryRoom, links: undefined, entryX: undefined });
  };
  const download = (name: string, data: unknown) => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  const importJson = async (f: File | undefined) => {
    if (!f) return;
    try { const v = JSON.parse(await f.text()); const dr = (v.draft ?? v) as Draft; const pl = dr.plan; if (!pl?.walls) throw new Error(); setDraft({ ...blank(), ...dr, id: draft.id }); setPlan(pl); setSel(null); setTimeout(() => fit(planBounds(pl)), 30); } catch { alert("That file has no drawn plan in it."); }
  };

  /* ───────────────────────── render pieces ───────────────────────── */
  const s = view.s;
  const grid = useMemo(() => {
    const minor = s >= 70 ? 0.5 : s >= 22 ? 1 : s >= 11 ? 5 : 10, major = minor >= 5 ? 10 * (minor / 5) : 5;
    const x0 = -view.ox / s, y0 = -view.oy / s, x1 = (size.w - view.ox) / s, y1 = (size.h - view.oy) / s;
    let a = "", m = "";
    for (let x = Math.ceil(x0 / minor) * minor; x <= x1; x += minor) { const px = Math.round(x * s + view.ox) + 0.5; const isM = Math.abs(Math.round(x / major) * major - x) < 1e-6; (isM ? (m += `M${px} 0V${size.h}`) : (a += `M${px} 0V${size.h}`)); }
    for (let y = Math.ceil(y0 / minor) * minor; y <= y1; y += minor) { const py = Math.round(y * s + view.oy) + 0.5; const isM = Math.abs(Math.round(y / major) * major - y) < 1e-6; (isM ? (m += `M0 ${py}H${size.w}`) : (a += `M0 ${py}H${size.w}`)); }
    return { a, m, minor };
  }, [view, size, s]);

  const fs = Math.max(0.26, 12 / s);        // label size in metres so text stays ~12 px
  const lenLabel = (x: number, y: number, t: string, key: string) => <text key={key} x={x} y={y} fontSize={fs * 0.9} textAnchor="middle" fill={BRONZE} stroke={PAPER} strokeWidth={fs * 0.28} paintOrder="stroke" style={{ fontFamily: "Inter, sans-serif", fontWeight: 600 }}>{t}</text>;

  const OpenSym = ({ o, ghost, bad, selected }: { o: { kind: OKind; x: number; y: number; axis: "h" | "v"; width: number }; ghost?: boolean; bad?: boolean; selected?: boolean }) => {
    const w = o.width, col = bad ? "#B04A3A" : o.kind === "entry" ? BRONZE : INK;
    return (
      <g transform={`translate(${o.x} ${o.y}) rotate(${o.axis === "v" ? 90 : 0})`} opacity={ghost ? 0.7 : 1}>
        <rect x={-w / 2} y={-0.125} width={w} height={0.25} fill={PAPER} />
        {o.kind === "window" && <g stroke="#5B7C95" strokeWidth={0.035}><line x1={-w / 2} x2={w / 2} y1={-0.07} y2={-0.07} /><line x1={-w / 2} x2={w / 2} y1={0} y2={0} /><line x1={-w / 2} x2={w / 2} y1={0.07} y2={0.07} /></g>}
        {(o.kind === "door" || o.kind === "entry") && <g stroke={col} strokeWidth={o.kind === "entry" ? 0.06 : 0.04} fill="none"><line x1={-w / 2} y1={0} x2={-w / 2} y2={-w} /><path d={`M${-w / 2} ${-w} A${w} ${w} 0 0 1 ${w / 2} 0`} strokeWidth={0.02} strokeDasharray="0.08 0.06" /></g>}
        {o.kind === "arch" && <g stroke={col} strokeWidth={0.03} strokeDasharray="0.1 0.07"><line x1={-w / 2} x2={w / 2} y1={-0.12} y2={-0.12} /><line x1={-w / 2} x2={w / 2} y1={0.12} y2={0.12} /></g>}
        <line x1={-w / 2} x2={-w / 2} y1={-0.13} y2={0.13} stroke={col} strokeWidth={0.04} /><line x1={w / 2} x2={w / 2} y1={-0.13} y2={0.13} stroke={col} strokeWidth={0.04} />
        {o.kind === "entry" && <g transform={`rotate(${o.axis === "v" ? -90 : 0})`}><text x={0} y={o.axis === "v" ? 0.1 : 0.62} textAnchor="middle" fontSize={fs * 0.8} fill={BRONZE} style={{ fontFamily: "Inter, sans-serif", fontWeight: 700, letterSpacing: "0.1em" }} stroke={PAPER} strokeWidth={fs * 0.25} paintOrder="stroke">ENTRY</text></g>}
        {selected && <rect x={-w / 2 - 0.06} y={-0.3} width={w + 0.12} height={0.6} fill="none" stroke={BRONZE} strokeWidth={0.03} />}
      </g>
    );
  };

  const selWall = sel?.t === "wall" ? walls.find((w) => w.id === sel.id) : null;
  const selOpen = sel?.t === "open" ? plan.opens.find((o) => o.id === sel.id) : null;
  const selTag = sel?.t === "tag" ? plan.tags.find((t) => t.id === sel.id) : null;
  const hoverWall = hover && (tool === "select" || tool === "erase") && !drag.current ? hitWall(hover) : null;
  const rectPrev = rectA && hover ? { x: Math.min(rectA.x, hover.x), y: Math.min(rectA.y, hover.y), w: Math.abs(hover.x - rectA.x), d: Math.abs(hover.y - rectA.y) } : null;
  const anchor = start.length ? start[start.length - 1] : null;
  const tip = anchor && hover ? ortho(anchor, hover) : null;
  const cursor = tool === "pan" || space ? "grab" : tool === "select" ? "default" : tool === "erase" ? "not-allowed" : "crosshair";
  const toolInfo = TOOLS.find((t) => t.id === tool)!;

  if (small) {
    return (
      <div className="fixed inset-0 z-[100] bg-alabaster flex flex-col items-center justify-center p-8 text-center">
        <p className="title text-3xl mb-3">Plan editor</p>
        <p className="text-[14px] text-charcoal/70 max-w-sm mb-6">Drawing a floor plan needs a mouse and a large screen. Open this page on a desktop or laptop to add a residence — you can still walk through every residence on your phone.</p>
        <button onClick={onClose} className="spec px-6 py-3 bg-charcoal text-alabaster">Back</button>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[100] bg-alabaster flex flex-col select-none" onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); loadFile(e.dataTransfer.files?.[0]); }}>
      {/* top bar */}
      <header className="h-12 shrink-0 border-b border-hairline flex items-center gap-3 px-4">
        <span className="title text-xl">{initial ? "Edit residence" : "New residence"}</span>
        <span className={`${spec} text-charcoal/40 hidden xl:block`}>Draw walls on the grid · place doors &amp; windows · label rooms</span>
        <div className="flex-1" />
        <label className={`${spec} text-charcoal/50`}>Snap</label>
        <select value={step} onChange={(e) => setStep(+e.target.value)} className="border border-hairline bg-transparent text-[12px] px-2 py-1">{STEPS.map((v) => <option key={v} value={v}>{v * 100} cm</option>)}</select>
        <div className="flex border border-hairline">
          <button title="Zoom out" onClick={() => zoomAt(1 / 1.25)} className="w-8 h-7 hover:text-bronze">−</button>
          <button title="Fit (0)" onClick={() => fit()} className={`${spec} px-2 border-x border-hairline hover:text-bronze`}>Fit</button>
          <button title="Zoom in" onClick={() => zoomAt(1.25)} className="w-8 h-7 hover:text-bronze">+</button>
        </div>
        <div className="flex border border-hairline">
          <button title="Undo (Ctrl+Z)" onClick={undo} className={`${spec} px-3 h-7 hover:text-bronze`}>Undo</button>
          <button title="Redo (Ctrl+Y)" onClick={redo} className={`${spec} px-3 h-7 border-l border-hairline hover:text-bronze`}>Redo</button>
        </div>
        <button onClick={clearAll} className={`${spec} px-3 h-7 border border-hairline hover:text-bronze`}>Clear</button>
        <button onClick={onClose} className={`${spec} px-4 h-7 border border-charcoal hover:bg-charcoal hover:text-alabaster transition-colors`}>Close</button>
      </header>

      <div className="flex-1 min-h-0 flex">
        {/* tool rail */}
        <nav className="w-[68px] shrink-0 border-r border-hairline flex flex-col items-center py-2 gap-1 overflow-y-auto">
          {TOOLS.map((t) => (
            <button key={t.id} onClick={() => { setTool(t.id); endChain(); setRectA(null); setMoveImg(false); setScalePts(null); }} title={`${t.label} (${t.key})`}
              className={`w-14 py-1.5 flex flex-col items-center gap-0.5 border ${tool === t.id ? "border-bronze bg-bronze/10 text-bronze" : "border-transparent hover:bg-charcoal/5"}`}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={t.icon} /></svg>
              <span className="text-[9.5px] leading-none tracking-wide">{t.label.split(" ")[0]}</span>
              <span className="text-[8.5px] text-charcoal/35 leading-none">{t.key}</span>
            </button>
          ))}
        </nav>

        {/* canvas */}
        <div ref={wrap} className="flex-1 min-w-0 relative overflow-hidden" style={{ background: PAPER }}>
          <svg ref={svg} width={size.w} height={size.h} className="absolute inset-0 touch-none" style={{ cursor }}
            onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerLeave={() => setHover(null)} onContextMenu={(e) => e.preventDefault()}
            onDoubleClick={() => { if (start.length) endChain(); }}>
            <path d={grid.a} stroke="#E7E1D3" strokeWidth={1} fill="none" />
            <path d={grid.m} stroke="#D3CBB9" strokeWidth={1} fill="none" />
            {/* origin cross */}
            <g transform={`translate(${view.ox} ${view.oy})`} stroke="#C8BFA9" strokeWidth={1}><path d="M-8 0H8M0 -8V8" /></g>

            <g transform={`translate(${view.ox} ${view.oy}) scale(${s})`}>
              {img && <image href={img.src} x={img.ox} y={img.oy} width={img.w} height={img.w * img.ratio} opacity={img.opacity} preserveAspectRatio="none" pointerEvents="none" />}
              {/* rooms */}
              {rooms.map((rg) => { const tg = rg.tags[0]; return <g key={rg.idx} pointerEvents="none">{rg.rects.map((r, i) => <rect key={i} x={r.x} y={r.y} width={r.w} height={r.d} fill={tg ? fillOf(tg.kind) : "#EFE9DC"} opacity={img ? 0.55 : 0.9} stroke="none" />)}</g>; })}
              {/* open dividers */}
              {walls.filter((w) => w.open).map((w) => <line key={w.id} x1={w.x1} y1={w.y1} x2={w.x2} y2={w.y2} stroke={BRONZE} strokeWidth={0.07} strokeDasharray="0.25 0.15" pointerEvents="none" />)}
              {/* walls */}
              {walls.filter((w) => !w.open).map((w) => <line key={w.id} x1={w.x1} y1={w.y1} x2={w.x2} y2={w.y2} stroke={INK} strokeWidth={WALL_T} strokeLinecap="square" pointerEvents="none" />)}
              {(selWall || (hoverWall && !selWall)) && [selWall ?? hoverWall].map((w) => w && <line key="h" x1={w.x1} y1={w.y1} x2={w.x2} y2={w.y2} stroke={tool === "erase" ? "#B04A3A" : BRONZE} strokeWidth={WALL_T + 0.08} strokeLinecap="square" opacity={0.55} pointerEvents="none" />)}
              {selWall && lenLabel((selWall.x1 + selWall.x2) / 2, (selWall.y1 + selWall.y2) / 2 - 0.3, `${r2(Math.hypot(selWall.x2 - selWall.x1, selWall.y2 - selWall.y1)).toFixed(2)} m`, "sl")}
              {/* openings */}
              {plan.opens.map((o) => <g key={o.id} pointerEvents="none"><OpenSym o={o} selected={sel?.t === "open" && sel.id === o.id} bad={!openingOnWall(walls, o)} /></g>)}
              {preview && <OpenSym o={{ kind: tool as OKind, x: preview.x, y: preview.y, axis: preview.axis, width: OW[tool as OKind] }} ghost bad={preview.bad} />}
              {/* labels */}
              {rooms.map((rg) => { const tg = rg.tags[0]; const cx = tg ? tg.x : rg.seed[0], cy = tg ? tg.y : rg.seed[1]; return (
                <g key={"l" + rg.idx} pointerEvents="none" style={{ fontFamily: "Inter, sans-serif" }}>
                  <text x={cx} y={cy} textAnchor="middle" fontSize={fs} fontWeight={600} fill={tg ? INK : "#9C5A4A"} stroke={PAPER} strokeWidth={fs * 0.22} paintOrder="stroke" opacity={sel?.t === "tag" && sel.id === tg?.id ? 1 : 0.92}>{tg ? tg.name : "Unlabelled"}</text>
                  <text x={cx} y={cy + fs * 1.15} textAnchor="middle" fontSize={fs * 0.82} fill="#6B665D" stroke={PAPER} strokeWidth={fs * 0.2} paintOrder="stroke">{r2(rg.area).toFixed(1)} m²</text>
                </g>); })}
              {selTag && <circle cx={selTag.x} cy={selTag.y} r={0.18} fill="none" stroke={BRONZE} strokeWidth={0.04} pointerEvents="none" />}
              {/* drawing previews */}
              {anchor && tip && <>
                <line x1={anchor.x} y1={anchor.y} x2={tip.x} y2={tip.y} stroke={tool === "divider" ? BRONZE : INK} strokeWidth={tool === "divider" ? 0.07 : WALL_T} strokeDasharray={tool === "divider" ? "0.25 0.15" : undefined} strokeLinecap="square" opacity={0.55} pointerEvents="none" />
                {lenLabel((anchor.x + tip.x) / 2, (anchor.y + tip.y) / 2 - 0.35, `${lenBuf ? lenBuf + " m ⏎" : dist(anchor.x, anchor.y, tip.x, tip.y).toFixed(2) + " m"}`, "dl")}
                <circle cx={anchor.x} cy={anchor.y} r={0.1} fill={BRONZE} />
              </>}
              {rectPrev && <><rect x={rectPrev.x} y={rectPrev.y} width={rectPrev.w} height={rectPrev.d} fill="none" stroke={INK} strokeWidth={WALL_T} opacity={0.5} />{lenLabel(rectPrev.x + rectPrev.w / 2, rectPrev.y + rectPrev.d / 2, `${rectPrev.w.toFixed(2)} × ${rectPrev.d.toFixed(2)} m`, "rl")}</>}
              {hover && (tool === "wall" || tool === "divider" || tool === "rect") && !drag.current?.m && <circle cx={hover.x} cy={hover.y} r={Math.max(0.07, 4 / s)} fill={BRONZE} pointerEvents="none" />}
              {scalePts && scalePts.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={Math.max(0.1, 5 / s)} fill="#B04A3A" />)}
              {scalePts && scalePts.length === 2 && <line x1={scalePts[0].x} y1={scalePts[0].y} x2={scalePts[1].x} y2={scalePts[1].y} stroke="#B04A3A" strokeWidth={0.05} />}
            </g>
          </svg>

          {/* empty state */}
          {!hasContent && !start.length && !img && (
            <div className="absolute left-1/2 top-[22%] -translate-x-1/2 text-center pointer-events-none">
              <p className="title text-[26px] text-charcoal/80">Draw your plan on the grid</p>
              <p className="text-[13px] text-charcoal/55 mt-2 max-w-md">Pick <b>Wall</b> (W), click a start point, then click each corner. Each grid square is 1 m. <br />Or <b>drop a plan image</b> anywhere to trace over it — optional.</p>
            </div>
          )}
          {!hasContent && <div className="absolute left-4 top-4 flex gap-2">
            <label className={`${spec} px-3 py-2 border border-hairline bg-alabaster/90 hover:border-bronze hover:text-bronze cursor-pointer`}>Upload plan to trace (optional)<input type="file" accept="image/*" className="hidden" onChange={(e) => { loadFile(e.target.files?.[0]); e.target.value = ""; }} /></label>
            {existing.length > 0 && <select value="" onChange={(e) => e.target.value && startFrom(e.target.value)} className={`${spec} px-3 py-2 border border-hairline bg-alabaster/90 max-w-[230px]`}><option value="">Start from a residence…</option>{existing.map((r) => <option key={r.id} value={r.id}>{r.number} · {r.title}</option>)}</select>}
          </div>}

          {/* HUD */}
          <div className="absolute left-4 bottom-4 right-4 flex items-end justify-between pointer-events-none">
            <div className="bg-alabaster/92 border border-hairline px-3 py-2 max-w-[560px] text-[12.5px] text-charcoal/75"><b className="text-charcoal">{toolInfo.label}</b> — {toolInfo.hint}</div>
            <div className="text-[11px] text-charcoal/45 bg-alabaster/80 px-2 py-1 border border-hairline">{hover ? `${hover.x.toFixed(2)} , ${hover.y.toFixed(2)} m` : ""} · grid {grid.minor} m · scroll to zoom</div>
          </div>
          {tool === "tag" && <div className="absolute left-1/2 -translate-x-1/2 top-4 bg-alabaster/95 border border-hairline p-2 flex flex-wrap gap-1 max-w-[640px] justify-center">
            {KINDS.map((k) => <button key={k.id} onClick={() => setKind(k.id)} className={`px-2.5 py-1 text-[12px] border ${kind === k.id ? "border-bronze text-bronze" : "border-hairline"}`} style={{ background: kind === k.id ? undefined : k.fill }}>{k.label}</button>)}
          </div>}
          {toast && <div className="absolute left-1/2 -translate-x-1/2 top-16 bg-charcoal text-alabaster text-[13px] px-4 py-2 shadow-lg max-w-[560px] text-center">{toast}</div>}
          {restored && <div className="absolute right-4 top-4 bg-alabaster border border-hairline px-3 py-2 text-[12px] flex items-center gap-3">Restored your unfinished drawing. <button className="underline text-bronze" onClick={() => { setRestored(false); }}>OK</button></div>}
          {over && <div className="absolute inset-3 border-2 border-dashed border-bronze bg-bronze/5 flex items-center justify-center title text-2xl text-bronze pointer-events-none">Drop the plan image to trace it</div>}
        </div>

        {/* sidebar */}
        <aside className="w-[330px] shrink-0 border-l border-hairline flex flex-col bg-alabaster">
          <div className="flex border-b border-hairline">
            {(["draw", "house"] as const).map((t) => <button key={t} onClick={() => setTab(t)} className={`flex-1 ${spec} py-3 ${tab === t ? "bg-charcoal text-alabaster" : "hover:text-bronze"}`}>{t === "draw" ? `Plan (${rooms.length})` : "House & Style"}</button>)}
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-5">
            {tab === "draw" && <>
              {/* selection */}
              {selWall && <section><p className={lab}>Wall</p><p className="text-[13px] mb-2">{r2(Math.hypot(selWall.x2 - selWall.x1, selWall.y2 - selWall.y1)).toFixed(2)} m · {selWall.open ? "open divider (no wall)" : "solid wall"}</p>
                <div className="flex gap-2"><button onClick={() => toggleWallOpen(selWall.id)} className={`${spec} px-3 py-2 border border-hairline hover:border-bronze`}>{selWall.open ? "Make solid" : "Make open"}</button><button onClick={removeSel} className={`${spec} px-3 py-2 border border-hairline hover:text-[#B04A3A]`}>Delete</button></div></section>}
              {selOpen && <section><p className={lab}>{selOpen.kind === "entry" ? "Entrance door" : selOpen.kind}</p>
                <div className="grid grid-cols-4 gap-1 mb-3">{(["door", "window", "arch", "entry"] as OKind[]).map((k) => <button key={k} onClick={() => setOpen(selOpen.id, { kind: k })} className={`${spec} py-2 border ${selOpen.kind === k ? "border-bronze text-bronze bg-bronze/5" : "border-hairline"}`}>{k === "entry" ? "Front" : k}</button>)}</div>
                <label className={lab}>Width — {selOpen.width.toFixed(2)} m</label><input type="range" className="w-full accent-[#9A7B56]" min={0.6} max={4} step={0.05} value={selOpen.width} onChange={(e) => setOpen(selOpen.id, { width: +e.target.value })} />
                {selOpen.kind === "window" && <><label className={`${lab} mt-3`}>Sill height — {(selOpen.sill ?? 0.9).toFixed(2)} m</label><input type="range" className="w-full accent-[#9A7B56]" min={0.3} max={1.6} step={0.05} value={selOpen.sill ?? 0.9} onChange={(e) => setOpen(selOpen.id, { sill: +e.target.value })} /></>}
                <button onClick={removeSel} className={`${spec} mt-3 px-3 py-2 border border-hairline hover:text-[#B04A3A]`}>Delete</button></section>}
              {selTag && <section><p className={lab}>Room label</p><input className={field} value={selTag.name} onChange={(e) => setTag(selTag.id, { name: e.target.value })} />
                <div className="grid grid-cols-2 gap-1 mt-2">{KINDS.map((k) => <button key={k.id} onClick={() => setTag(selTag.id, { kind: k.id })} className={`px-2 py-1.5 text-[12px] border text-left ${selTag.kind === k.id ? "border-bronze text-bronze" : "border-hairline"}`} style={{ background: k.fill }}>{k.label}</button>)}</div>
                <button onClick={removeSel} className={`${spec} mt-3 px-3 py-2 border border-hairline hover:text-[#B04A3A]`}>Delete label</button></section>}

              {/* rooms */}
              <section>
                <p className={lab}>Rooms</p>
                {rooms.length === 0 ? <p className="text-[13px] text-charcoal/50">Close a loop of walls and it becomes a room. Then label it with the Room label tool (T).</p> :
                  <ul className="space-y-1">{rooms.map((rg) => { const tg = rg.tags[0]; return (
                    <li key={rg.idx} className="flex items-center gap-2 text-[13px]">
                      <i className="w-3 h-3 border border-hairline shrink-0" style={{ background: tg ? fillOf(tg.kind) : "#EFE9DC" }} />
                      {tg ? <button className="flex-1 text-left truncate hover:text-bronze" onClick={() => { setSel({ t: "tag", id: tg.id }); }}>{tg.name}</button>
                        : <button className="flex-1 text-left text-[#9C5A4A] hover:text-bronze" onClick={() => { const id = `t${Date.now().toString(36)}`; setPlan({ ...plan, tags: [...plan.tags, { id, x: r2(rg.seed[0]), y: r2(rg.seed[1]), name: nameFor(kind, plan.tags), kind }] }); setSel({ t: "tag", id }); }}>+ label as {KINDS.find((k) => k.id === kind)!.short}</button>}
                      <span className="text-charcoal/45 tabular-nums">{rg.area.toFixed(1)} m²</span>
                    </li>); })}</ul>}
              </section>

              {/* image */}
              <section className="border-t border-hairline pt-4">
                <p className={lab}>Plan image to trace (optional)</p>
                {!img ? <label className={`${spec} inline-block px-3 py-2 border border-hairline hover:border-bronze hover:text-bronze cursor-pointer`}>Upload image<input type="file" accept="image/*" className="hidden" onChange={(e) => { loadFile(e.target.files?.[0]); e.target.value = ""; }} /></label> : <div className="space-y-3">
                  <div><label className={lab}>Opacity — {Math.round(img.opacity * 100)}%</label><input type="range" className="w-full accent-[#9A7B56]" min={0.1} max={1} step={0.05} value={img.opacity} onChange={(e) => setImg({ ...img, opacity: +e.target.value })} /></div>
                  <div className="flex flex-wrap gap-2">
                    <button onClick={() => { setScalePts([]); setMoveImg(false); say("Click two points on the plan whose real distance you know (e.g. the ends of a wall with a dimension)."); }} className={`${spec} px-3 py-2 border ${scalePts ? "border-bronze text-bronze" : "border-hairline hover:border-bronze"}`}>Set scale</button>
                    <button onClick={() => { setMoveImg(!moveImg); setScalePts(null); }} className={`${spec} px-3 py-2 border ${moveImg ? "border-bronze text-bronze bg-bronze/5" : "border-hairline hover:border-bronze"}`}>Move image</button>
                    <button onClick={() => { setImg(null); setMoveImg(false); setScalePts(null); }} className={`${spec} px-3 py-2 border border-hairline hover:text-[#B04A3A]`}>Remove</button>
                  </div>
                  {scalePts && scalePts.length === 2 && <div className="flex gap-2 items-end"><div className="flex-1"><label className={lab}>Real length (m)</label><input autoFocus className={field} value={realLen} onChange={(e) => setRealLen(e.target.value)} onKeyDown={(e) => e.key === "Enter" && applyScale()} placeholder="e.g. 4.5" /></div><button onClick={applyScale} className={`${spec} px-3 py-2.5 bg-charcoal text-alabaster`}>Apply</button></div>}
                  {moveImg && <p className="text-[12px] text-charcoal/55">Drag on the canvas to slide the image. Press “Move image” again when done.</p>}
                </div>}
              </section>
              {existing.length > 0 && hasContent && <section><p className={lab}>Start from an existing residence</p><select value="" onChange={(e) => { if (e.target.value && confirm("Replace the current drawing with that layout?")) startFrom(e.target.value); }} className={field}><option value="">Choose…</option>{existing.map((r) => <option key={r.id} value={r.id}>{r.number} · {r.title}</option>)}</select></section>}
            </>}

            {tab === "house" && <>
              <div><label className={lab}>Residence name</label><input className={field} value={draft.title} onChange={(e) => set({ title: e.target.value })} /></div>
              <div><label className={lab}>Style line</label><input className={field} placeholder="e.g. Contemporary courtyard bungalow" value={draft.style} onChange={(e) => set({ style: e.target.value })} /></div>
              <div><label className={lab}>Roof</label>
                <div className="grid grid-cols-3 gap-2">{(["hip", "gable", "flat"] as const).map((r) => <button key={r} onClick={() => set({ roof: r })} className={`${spec} py-2 border ${draft.roof === r ? "border-bronze text-bronze bg-bronze/5" : "border-hairline"}`}>{r}</button>)}</div>
                {draft.roof === "hip" && <label className="flex items-center gap-2 mt-2 text-[13px]"><input type="checkbox" checked={draft.entranceGable} onChange={(e) => set({ entranceGable: e.target.checked })} />Gabled projection over the entrance</label>}
                {draft.roof === "hip" && comp.rooms.length > 0 && <p className="text-[12px] text-charcoal/50 mt-1">L- and U-shaped plans get a hip over each wing.</p>}
              </div>
              <div><label className={lab}>Porch</label>
                <div className="grid grid-cols-2 gap-2">{(["round", "steel"] as const).map((p) => <button key={p} onClick={() => set({ porchStyle: p })} className={`${spec} py-2 border ${draft.porchStyle === p ? "border-bronze text-bronze bg-bronze/5" : "border-hairline"}`}>{p === "round" ? "Round columns" : "Steel canopy"}</button>)}</div>
              </div>
              <label className="flex items-start gap-2 text-[13px]"><input type="checkbox" className="mt-1" checked={draft.autoWindows !== false} onChange={(e) => set({ autoWindows: e.target.checked })} /><span>Add windows automatically to rooms where I haven’t placed one<span className="block text-[12px] text-charcoal/50">Turn off to get exactly the windows you drew.</span></span></label>
              <div><label className={lab}>Facade palette</label>
                <div className="space-y-2">{(Object.keys(PALETTES) as PaletteId[]).map((id) => { const p = PALETTES[id]; return (
                  <button key={id} onClick={() => set({ palette: id })} className={`w-full flex items-center gap-3 px-3 py-2 border text-left ${draft.palette === id ? "border-bronze bg-bronze/5" : "border-hairline hover:border-charcoal/30"}`}>
                    <span className="flex"><i className="block w-6 h-6 border border-hairline" style={{ background: p.swatch[0] }} /><i className="block w-6 h-6 border border-hairline -ml-px" style={{ background: p.swatch[1] }} /></span><span className="text-[13px]">{p.name}</span>
                  </button>); })}</div>
                <p className="text-[12px] text-charcoal/50 mt-2">Every wall, floor and cabinet can still be repainted afterwards in “Customize Finishes”.</p>
              </div>
              <div className="flex gap-3 pt-1">
                <button onClick={() => download(`${draft.id}.json`, { draft: { ...draft, plan } })} disabled={!hasContent} className={`${spec} px-3 py-2 border border-hairline hover:border-bronze disabled:opacity-40`}>Export JSON</button>
                <label className={`${spec} px-3 py-2 border border-hairline hover:border-bronze cursor-pointer`}>Import<input type="file" accept="application/json,.json" className="hidden" onChange={(e) => { importJson(e.target.files?.[0]); e.target.value = ""; }} /></label>
              </div>
            </>}
          </div>

          <div className="shrink-0 border-t border-hairline p-4 space-y-3 bg-alabaster">
            <p className={`${spec} text-charcoal/60`}>{beds} bedroom{beds === 1 ? "" : "s"} · {area} m²{b ? ` · ${b.w.toFixed(1)} × ${b.d.toFixed(1)} m` : ""}{comp.rot ? ` · turned ${comp.rot}° so the entrance faces the street` : ""}</p>
            {lost && <button onClick={suggest} className={`${spec} px-3 py-2 border border-bronze text-bronze hover:bg-bronze/5`}>Suggest doors for me</button>}
            {(comp.errors.length > 0 || comp.warnings.length > 0) && hasContent && <ul className="text-[12px] leading-snug space-y-1 max-h-28 overflow-y-auto">
              {comp.errors.slice(0, 4).map((m, i) => <li key={"e" + i} className="text-[#8A3B2E]">• {m}</li>)}
              {comp.warnings.map((m, i) => <li key={"w" + i} className="text-charcoal/55">• {m}</li>)}
            </ul>}
            {!hasContent && <p className="text-[12px] text-charcoal/50">Nothing drawn yet.</p>}
            <div className="flex gap-2">
              <button onClick={save} disabled={!canSave || !gen} className={`flex-1 ${spec} py-3 bg-charcoal text-alabaster hover:bg-bronze transition-colors disabled:opacity-35 disabled:hover:bg-charcoal`}>{initial ? "Update & walk through" : "Generate 3D & walk through"}</button>
              {onDelete && <button onClick={() => { if (confirm("Delete this residence?")) onDelete(); }} className={`${spec} px-3 border border-hairline hover:text-bronze`}>Delete</button>}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
