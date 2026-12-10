"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Residence, RoomKind } from "@/data/schema";
import { PALETTES, allAdjacent, autoLinks, generateResidence, normalize, outerSpans, validate, type Draft, type DraftRoom, type PaletteId } from "@/lib/generate";
import { loadImage, saveImage, shrinkImage, type PlanImage } from "@/lib/customStore";
import { detectRooms, roomAtPixel, guessKinds, kindFromText, seedRooms, snapEdges, type Detection } from "@/lib/detect";
import { readWords, sizeLabels, areaLabels } from "@/lib/ocr";

const KINDS: { id: RoomKind; label: string; fill: string }[] = [
  { id: "living", label: "Living room", fill: "#EFE6D2" }, { id: "dining", label: "Dining", fill: "#F1E9D6" }, { id: "kitchen", label: "Kitchen", fill: "#E9E2D2" },
  { id: "bedroom", label: "Bedroom", fill: "#E4EAE2" }, { id: "master", label: "Master bedroom", fill: "#DCE5DF" }, { id: "bath", label: "Bathroom / WC", fill: "#DDE6EC" },
  { id: "ensuite", label: "En-suite", fill: "#D5E1E8" }, { id: "store", label: "Pantry / store / closet", fill: "#ECE4DA" }, { id: "hall", label: "Corridor / lobby", fill: "#F4F1EA" },
];
const kindFill = (k: RoomKind) => KINDS.find((x) => x.id === k)?.fill ?? "#F4F1EA";
const MIN_CW = 30, MIN_CH = 22;               // minimum canvas extent in metres
const SHORT: Record<string, string> = { living: "Living", dining: "Dining", kitchen: "Kitchen", bedroom: "Bedroom", master: "Master", bath: "Bath / WC", ensuite: "En-suite", store: "Store", hall: "Corridor" };
const GENERIC = /^(room|living room|sitting area|kitchen|dining( room)?|bedroom|master bedroom|bath(room)?( \/ wc)?|wc|en-?suite|store|pantry|corridor|hall)( \d+)?$/i;
const q = (v: number) => Math.round(v * 20) / 20;
const num = (s: string, fb: number) => { const v = parseFloat(s); return Number.isFinite(v) ? v : fb; };

const blank = (): Draft => ({ id: `custom-${Date.now().toString(36)}`, title: "My Residence", style: "", rooms: [], entryRoom: "", roof: "hip", entranceGable: true, palette: "alabaster", porchStyle: "round" });

type Drag =
  | { mode: "draw"; sx: number; sy: number; cx: number; cy: number }
  | { mode: "move"; id: string; sx: number; sy: number; o: DraftRoom }
  | { mode: "resize"; id: string; h: "nw" | "ne" | "sw" | "se"; o: DraftRoom }
  | { mode: "image"; sx: number; sy: number; ox: number; oy: number };

interface Props { initial: Draft | null; existing: Residence[]; onClose: () => void; onSave: (d: Draft) => void; onDelete?: () => void }

export default function AddResidencePanel({ initial, existing, onClose, onSave, onDelete }: Props) {
  const [draft, setDraft] = useState<Draft>(() => initial ?? blank());
  const [sel, setSel] = useState<string | null>(null);
  const [tab, setTab] = useState<"rooms" | "house">("rooms");
  const [img, setImg] = useState<PlanImage | null>(() => (initial ? loadImage(initial.id) : null));
  const [zoom, setZoom] = useState(34);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [scaleMode, setScaleMode] = useState<[number, number][] | null>(null);
  const [realLen, setRealLen] = useState("");
  const [moveImg, setMoveImg] = useState(false);
  const [tool, setTool] = useState<"draw" | "select" | "click">("draw");
  const [det, setDet] = useState<Detection | null>(null);
  const [widthM, setWidthM] = useState("12");
  const [wallMode, setWallMode] = useState<"auto" | "dark" | "light">("auto");
  const [sens, setSens] = useState(0.5);
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState<string[]>([]);
  const [showWalls, setShowWalls] = useState(false);
  const [maskUrl, setMaskUrl] = useState("");
  const [readNames, setReadNames] = useState(true);
  const [over, setOver] = useState(false);
  const hist = useRef<string[]>([]);
  const fut = useRef<string[]>([]);
  const wrap = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const counter = useRef(draft.rooms.length);

  const set = (p: Partial<Draft>) => setDraft((d) => ({ ...d, ...p }));
  const setRoom = (id: string, p: Partial<DraftRoom>) => setDraft((d) => ({ ...d, rooms: d.rooms.map((r) => (r.id === id ? { ...r, ...p } : r)) }));
  const rooms = draft.rooms;
  const room = rooms.find((r) => r.id === sel) ?? null;
  const extX = rooms.length ? Math.max(...rooms.map((r) => r.x + r.w)) : 0, extY = rooms.length ? Math.max(...rooms.map((r) => r.y + r.d)) : 0;
  const CW = Math.max(MIN_CW, Math.ceil(Math.max(extX + 6, img ? img.ox + img.w + 2 : 0)));
  const CH = Math.max(MIN_CH, Math.ceil(Math.max(extY + 6, img ? img.oy + img.w * img.ratio + 2 : 0)));

  /* undo / redo of the room list */
  const snap = () => { hist.current.push(JSON.stringify(draft.rooms)); if (hist.current.length > 80) hist.current.shift(); fut.current = []; };
  const undo = () => { const p = hist.current.pop(); if (p === undefined) return; fut.current.push(JSON.stringify(draft.rooms)); setDraft((d) => ({ ...d, rooms: JSON.parse(p) })); setSel(null); };
  const redo = () => { const p = fut.current.pop(); if (p === undefined) return; hist.current.push(JSON.stringify(draft.rooms)); setDraft((d) => ({ ...d, rooms: JSON.parse(p) })); setSel(null); };
  useEffect(() => { const t = setTimeout(() => fit(), 80); return () => clearTimeout(t); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [det, img?.src]);
  const fit = () => { const b = wrap.current?.getBoundingClientRect(); if (b) setZoom(Math.max(14, Math.min(70, Math.floor(Math.min(b.width / CW, b.height / CH))))); };

  /* entrance room: keep it valid automatically */
  const norm = useMemo(() => normalize(draft), [draft]);
  const entryOptions = useMemo(() => norm.filter((m) => outerSpans(norm, m, "S").some(([a, b]) => b - a >= 0.9)), [norm]);
  useEffect(() => {
    if (!rooms.length) return;
    if (!entryOptions.some((m) => m.id === draft.entryRoom) && entryOptions.length) {
      const pick = entryOptions.find((m) => m.kind === "living") ?? entryOptions.find((m) => m.kind === "hall") ?? entryOptions[0];
      setDraft((d) => ({ ...d, entryRoom: pick.id, entryX: undefined }));
    }
  }, [entryOptions, draft.entryRoom, rooms.length]);

  const report = useMemo(() => validate(draft), [draft]);
  const gen = useMemo(() => { if (report.errors.length) return null; try { return generateResidence(draft, "00"); } catch { return null; } }, [draft, report]);
  const links = draft.links ?? autoLinks(draft);

  /* ---------- geometry helpers ---------- */
  const toM = (e: { clientX: number; clientY: number }) => { const b = svg.current!.getBoundingClientRect(); return { x: (e.clientX - b.left) / zoom, y: (e.clientY - b.top) / zoom }; };
  const snapEdge = (v: number, axis: "x" | "y", skip?: string) => {
    let best = q(v), bd = 0.15;
    for (const r of rooms) { if (r.id === skip) continue; for (const e of axis === "x" ? [r.x, r.x + r.w] : [r.y, r.y + r.d]) if (Math.abs(e - v) < bd) { bd = Math.abs(e - v); best = e; } }
    return best;
  };
  const snapMove = (o: DraftRoom, d: number, axis: "x" | "y", skip: string) => {
    const a = axis === "x" ? o.x : o.y, len = axis === "x" ? o.w : o.d, n0 = a + d;
    const s0 = snapEdge(n0, axis, skip), s1 = snapEdge(n0 + len, axis, skip) - len;
    const near = (s: number) => Math.abs(s - n0);
    return near(s0) <= near(s1) ? s0 : s1;
  };

  const addRoom = (x: number, y: number, w: number, d: number) => {
    snap(); counter.current += 1;
    const kind: RoomKind = !rooms.length ? "living" : "bedroom";
    const idn = `r${counter.current}-${Math.random().toString(36).slice(2, 5)}`;
    const names = rooms.filter((r) => r.kind === kind).length;
    const name = kind === "living" ? "Living Room" : `Bedroom ${names + 1}`;
    setDraft((dr) => ({ ...dr, rooms: [...dr.rooms, { id: idn, name, kind, x, y, w, d }] }));
    setSel(idn); setTab("rooms");
  };

  const onDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    const p = toM(e); (e.currentTarget as Element).setPointerCapture(e.pointerId);
    if (scaleMode) { setScaleMode((s) => (s && s.length < 2 ? [...s, [p.x, p.y]] : s)); return; }
    if (moveImg && img) { setDrag({ mode: "image", sx: p.x, sy: p.y, ox: img.ox, oy: img.oy }); return; }
    const hit = [...rooms].reverse().find((r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.d);
    if (tool === "click") { if (hit) setSel(hit.id); else clickRoom(p); return; }
    if (tool === "select") {
      if (hit) { snap(); setSel(hit.id); setDrag({ mode: "move", id: hit.id, sx: p.x, sy: p.y, o: { ...hit } }); } else setSel(null);
      return;
    }
    // draw tool: always starts a rectangle; a plain click (no drag) selects the room under the pointer instead
    setDrag({ mode: "draw", sx: snapEdge(p.x, "x"), sy: snapEdge(p.y, "y"), cx: snapEdge(p.x, "x"), cy: snapEdge(p.y, "y") });
  };
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!drag) return; const p = toM(e);
    if (drag.mode === "draw") setDrag({ ...drag, cx: snapEdge(p.x, "x"), cy: snapEdge(p.y, "y") });
    else if (drag.mode === "move") setRoom(drag.id, { x: Math.max(0, snapMove(drag.o, p.x - drag.sx, "x", drag.id)), y: Math.max(0, snapMove(drag.o, p.y - drag.sy, "y", drag.id)) });
    else if (drag.mode === "image" && img) setImg({ ...img, ox: +(drag.ox + p.x - drag.sx).toFixed(2), oy: +(drag.oy + p.y - drag.sy).toFixed(2) });
    else if (drag.mode === "resize") {
      const o = drag.o, px = snapEdge(p.x, "x", drag.id), py = snapEdge(p.y, "y", drag.id);
      let x0 = o.x, x1 = o.x + o.w, y0 = o.y, y1 = o.y + o.d;
      if (drag.h.includes("w")) x0 = Math.min(px, x1 - 0.5); else x1 = Math.max(px, x0 + 0.5);
      if (drag.h.includes("n")) y0 = Math.min(py, y1 - 0.5); else y1 = Math.max(py, y0 + 0.5);
      setRoom(drag.id, { x: Math.max(0, q(x0)), y: Math.max(0, q(y0)), w: q(x1 - x0), d: q(y1 - y0) });
    }
  };
  const onUp = () => {
    if (drag?.mode === "draw") { const x = Math.min(drag.sx, drag.cx), y = Math.min(drag.sy, drag.cy), w = Math.abs(drag.cx - drag.sx), d = Math.abs(drag.cy - drag.sy); if (w >= 0.8 && d >= 0.8) addRoom(x, y, q(w), q(d)); else if (w < 0.3 && d < 0.3) { const hit = [...rooms].reverse().find((r) => drag.sx >= r.x && drag.sx <= r.x + r.w && drag.sy >= r.y && drag.sy <= r.y + r.d); setSel(hit?.id ?? null); } }
    setDrag(null);
  };

  const removeRoom = (id: string) => { snap(); setDraft((d) => ({ ...d, rooms: d.rooms.filter((r) => r.id !== id).map((r) => ({ ...r, openTo: r.openTo?.filter((o) => o !== id) })), links: d.links?.filter(([a, b]) => a !== id && b !== id) })); setSel(null); };

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement; if (/INPUT|SELECT|TEXTAREA/.test(t.tagName)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") { e.preventDefault(); redo(); return; }
      if (!sel) return;
      const st = e.shiftKey ? 0.5 : 0.05, r = rooms.find((x) => x.id === sel); if (!r) return;
      if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); removeRoom(sel); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); setRoom(sel, { x: Math.max(0, q(r.x - st)) }); }
      else if (e.key === "ArrowRight") { e.preventDefault(); setRoom(sel, { x: q(r.x + st) }); }
      else if (e.key === "ArrowUp") { e.preventDefault(); setRoom(sel, { y: Math.max(0, q(r.y - st)) }); }
      else if (e.key === "ArrowDown") { e.preventDefault(); setRoom(sel, { y: q(r.y + st) }); }
    };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  });

  /* ---------- plan image ---------- */
  const upload = async (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith("image/")) { setNote(["That file is not an image. Use a PNG, JPG or WebP of your floor plan."]); return; }
    setBusy("Loading plan…"); setNote([]);
    try {
      const { src, ratio } = await shrinkImage(f, 1600);
      const w = Math.min(24, 20 / Math.max(1, ratio));
      setImg({ src, ratio, w, ox: 1, oy: 1, opacity: 0.8 }); setDet(null); setMaskUrl(""); setShowWalls(false); setTab("rooms");
      setNote(["Plan loaded. Type the real width of the house (outer wall to outer wall) and press “Read plan”."]);
      setTimeout(fit, 60);
    } catch { setNote(["That image could not be read. Try a PNG or JPG."]); }
    setBusy("");
  };
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => { const f = Array.from(e.clipboardData?.files ?? []).find((x) => x.type.startsWith("image/")); if (f) { e.preventDefault(); upload(f); } };
    window.addEventListener("paste", onPaste); return () => window.removeEventListener("paste", onPaste);
  });

  const pixelsOf = (src: string) => new Promise<{ data: Uint8ClampedArray; width: number; height: number }>((res, rej) => {
    const im = new Image(); im.onerror = () => rej(new Error("decode"));
    im.onload = () => { const c = document.createElement("canvas"); c.width = im.width; c.height = im.height; const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, c.width, c.height); res({ data: d.data, width: d.width, height: d.height }); };
    im.src = src;
  });

  /** Closes small gaps so neighbours share a wall, then leaves out rooms that still touch nothing. */
  const tidyRooms = (made: DraftRoom[]) => {
    const rs = made.map((r) => ({ ...r }));
    for (let pass = 0; pass < 2; pass++) for (const A of rs) for (const B of rs) {
      if (A === B) continue;
      const yo = Math.min(A.y + A.d, B.y + B.d) - Math.max(A.y, B.y), xo = Math.min(A.x + A.w, B.x + B.w) - Math.max(A.x, B.x);
      const gx = B.x - (A.x + A.w), gy = B.y - (A.y + A.d);
      if (yo >= 1 && gx > 0.001 && gx <= 0.9) { const m = q(A.x + A.w + gx / 2); A.w = q(m - A.x); B.w = q(B.x + B.w - m); B.x = m; }
      else if (xo >= 1 && gy > 0.001 && gy <= 0.9) { const m = q(A.y + A.d + gy / 2); A.d = q(m - A.y); B.d = q(B.y + B.d - m); B.y = m; }
    }
    let kept = rs; const dropped: string[] = [];
    for (let g = 0; g < 6; g++) {
      const rep = validate({ ...draft, rooms: kept, entryRoom: "", links: undefined });
      const bad = kept.filter((r) => rep.errors.some((e) => e.startsWith(`${r.name} cannot be reached`)));
      if (!bad.length || kept.length - bad.length < 2) break;
      bad.forEach((x) => dropped.push(x.name)); kept = kept.filter((r) => !bad.includes(r));
    }
    return { kept, dropped };
  };
  const tidyNow = () => {
    snap(); const { kept, dropped } = tidyRooms(rooms);
    setDraft((dr) => ({ ...dr, rooms: kept, entryRoom: "", entryX: undefined, links: undefined }));
    setNote([dropped.length ? `Closed small gaps between rooms. Left out ${dropped.join(", ")} (no shared wall) — add ${dropped.length === 1 ? "it" : "them"} again with Draw rooms next to the others.` : "Closed small gaps between rooms."]);
  };

  const runDetect = async () => {
    if (!img) return;
    const wm = num(widthM, 0);
    if (wm < 3 || wm > 60) { setNote(["Enter the real width of the house in metres (outer wall to outer wall as drawn), e.g. 12.5."]); return; }
    if (rooms.length && !confirm("Replace the rooms you have drawn with the detected ones?")) return;
    setBusy("Finding walls and rooms…"); setNote([]);
    await new Promise((r) => setTimeout(r, 40));
    try {
      const px = await pixelsOf(img.src);
      const d = detectRooms(px, { mode: wallMode, sensitivity: sens, widthM: wm });
      setDet(d);
      const ox = 1.5 - d.bx / d.ppm, oy = 1.5 - d.by / d.ppm;
      if (d.rooms.length || readNames) setImg({ ...img, w: +(d.w / d.ppm).toFixed(3), ox: +ox.toFixed(3), oy: +oy.toFixed(3), opacity: 0.45 });
      const mc = document.createElement("canvas"); mc.width = d.w; mc.height = d.h; const mg = mc.getContext("2d")!, md = mg.createImageData(d.w, d.h);
      for (let i = 0; i < d.mask.length; i++) if (d.mask[i]) { md.data[i * 4] = 190; md.data[i * 4 + 1] = 60; md.data[i * 4 + 2] = 40; md.data[i * 4 + 3] = 150; }
      mg.putImageData(md, 0, 0); setMaskUrl(mc.toDataURL());
      const kinds = guessKinds(d.rooms), counts: Record<string, number> = {};
      const mk = (i: number, kind: RoomKind, name?: string): DraftRoom => {
        counts[kind] = (counts[kind] ?? 0) + 1; const r = d.rooms[i];
        const label = kind === "living" ? "Living Room" : kind === "bedroom" ? `Bedroom ${counts[kind]}` : kind === "bath" ? `Bathroom ${counts[kind]}` : kind === "hall" ? "Corridor" : KINDS.find((k) => k.id === kind)!.label;
        return { id: `d${i}-${Math.random().toString(36).slice(2, 5)}`, name: name || label, kind, x: q(r.x + 1.5), y: q(r.y + 1.5), w: q(r.w), d: q(r.h) };
      };
      let list = d.rooms.map((_, i) => mk(i, kinds[i] as RoomKind));
      snap(); setDraft((dr) => ({ ...dr, rooms: list, entryRoom: "", entryX: undefined, links: undefined })); setSel(null); setTool("select");
      setNote([`Found ${list.length} room${list.length === 1 ? "" : "s"}. Check the sizes, then fix any name or type.`, ...(list.length < 4 ? ["This picture is too open or low-resolution to trace automatically. Fastest way: choose “Click a room” and click inside each room on the plan — each click fills that room to its walls. (A larger, sharper plan image also reads better.)"] : []), ...d.warnings]);
      if (readNames) {
        setBusy("Reading the room names on your plan…");
        try {
          const words = await readWords(img.src);
          const labs = sizeLabels(words);
          if (labs.length >= 4) {
            // the plan prints each room's size: build the rooms from those labels (far more reliable than tracing hatched walls)
            const mw = labs.reduce((t, l) => t + l.w, 0) / labs.length;
            const xs = labs.map((l) => l.cx), span = Math.max(...xs) - Math.min(...xs) || 0.5;
            const pm = Math.max(0.5, wm - mw) / span / d.w;                // metres per analysed pixel
            const raw = labs.map((l) => ({ ...l, x0: l.cx * d.w * pm - (l.w + 0.2) / 2, y0: l.cy * d.h * pm - (l.d + 0.2) / 2, w2: l.w + 0.2, d2: l.d + 0.2 }));
            const mx = Math.min(...raw.map((r) => r.x0)), my = Math.min(...raw.map((r) => r.y0));
            const cnt: Record<string, number> = {};
            const made: DraftRoom[] = raw.map((r, i) => {
              const k = (r.text ? kindFromText(r.text) : null) ?? (r.w * r.d > 11 ? "bedroom" : "store");
              cnt[k] = (cnt[k] ?? 0) + 1;
              const nice = r.text.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) || (KINDS.find((x) => x.id === k)?.label ?? "Room");
              return { id: `l${i}-${Math.random().toString(36).slice(2, 5)}`, name: nice.slice(0, 28), kind: k as RoomKind, x: q(r.x0 - mx + 1.5), y: q(r.y0 - my + 1.5), w: q(r.w2), d: q(r.d2) };
            });
            // trim overlaps so neighbouring rooms share a wall instead of colliding
            for (let a = 0; a < made.length; a++) for (let b = a + 1; b < made.length; b++) {
              const A = made[a], B = made[b], ox = Math.min(A.x + A.w, B.x + B.w) - Math.max(A.x, B.x), oy = Math.min(A.y + A.d, B.y + B.d) - Math.max(A.y, B.y);
              if (ox <= 0.001 || oy <= 0.001) continue;
              if (ox <= oy) { if (A.x < B.x) { const m = q(B.x + ox / 2); A.w = q(m - A.x); B.w = q(B.x + B.w - m); B.x = m; } else { const m = q(A.x + ox / 2); B.w = q(m - B.x); A.w = q(A.x + A.w - m); A.x = m; } }
              else { if (A.y < B.y) { const m = q(B.y + oy / 2); A.d = q(m - A.y); B.d = q(B.y + B.d - m); B.y = m; } else { const m = q(A.y + oy / 2); B.d = q(m - B.y); A.d = q(A.y + A.d - m); A.y = m; } }
            }
            const bedN: Record<string, number> = {};
            made.forEach((m) => { if (m.kind === "bedroom" && !/\d/.test(m.name) && made.filter((z) => z.kind === "bedroom").length > 1) { bedN.b = (bedN.b ?? 0) + 1; m.name = `${m.name} ${bedN.b}`; } });
            snap(); setDraft((dr) => ({ ...dr, rooms: made, entryRoom: "", entryX: undefined, links: undefined }));
            setImg((im) => im && { ...im, w: +(d.w * pm).toFixed(3), ox: +(1.5 - mx).toFixed(3), oy: +(1.5 - my).toFixed(3), opacity: 0.45 });
            setNote([`Built ${made.length} rooms from the size labels printed on your plan (${labs.length} found). Positions are approximate — drag rooms so the walls line up with the plan underneath, then fix any name.`]);
            setTimeout(fit, 60); setBusy(""); return;
          }
          const al = areaLabels(words);
          if (al.length >= 3) {
            // the plan prints "Kitchen 23.3 m²": grow a room outward from each label until it meets a wall or reaches that area
            const sr = seedRooms(px, wm, al.map((a) => ({ cx: a.cx, cy: a.cy, area: a.area })));
            const ok = al.map((a, i) => ({ a, r: sr.rects[i] })).filter((z) => z.r) as { a: typeof al[number]; r: { x: number; y: number; w: number; h: number } }[];
            if (ok.length >= 3) {
              const sn = snapEdges(ok.map((z) => z.r), 0.45);
              const cnt: Record<string, number> = {};
              const made: DraftRoom[] = ok.map((z, i) => {
                const k = kindFromText(z.a.text) ?? (z.a.area >= 9 ? "bedroom" : "store");
                cnt[k] = (cnt[k] ?? 0) + 1;
                const nice = z.a.text.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\bGt\b/, "GT");
                return { id: `a${i}-${Math.random().toString(36).slice(2, 5)}`, name: nice.slice(0, 28), kind: k as RoomKind, x: q(sn[i].x + 1.5), y: q(sn[i].y + 1.5), w: q(sn[i].w), d: q(sn[i].h) };
              });
              const { kept, dropped } = tidyRooms(made);
              setDraft((dr) => ({ ...dr, rooms: kept, entryRoom: "", entryX: undefined, links: undefined }));
              
              setImg((im) => im && { ...im, w: +(sr.w / sr.ppm).toFixed(3), ox: +(1.5 - sr.bx / sr.ppm).toFixed(3), oy: +(1.5 - sr.by / sr.ppm).toFixed(3), opacity: 0.45 });
              setNote([...(dropped.length ? [`Left out ${dropped.join(", ")} — no shared wall with another room. Add ${dropped.length === 1 ? "it" : "them"} with Draw rooms next to the rest.`] : []), `Built ${kept.length} rooms from the names and areas printed on your plan. Open-plan spaces and rooms without a printed area may be missing — use Draw rooms to add them, and drag edges to fine-tune.`]);
              setTimeout(fit, 60); setBusy(""); return;
            }
          }
          const counts2: Record<string, number> = {}; let named = 0;
          list = list.map((rm, i) => {
            const rr = d.rawRects[i]; if (!rr) return rm;
            const inside = words.filter((w) => w.conf > 35 && w.cx * d.w >= rr.x && w.cx * d.w <= rr.x + rr.w && w.cy * d.h >= rr.y && w.cy * d.h <= rr.y + rr.h).sort((a, b) => a.cy - b.cy || a.cx - b.cx);
            const txt = inside.map((w) => w.text.replace(/[^A-Za-z0-9\/-]/g, "")).filter((t) => /[A-Za-z]{2,}/.test(t) || /^\d{1,2}$/.test(t)).join(" ").trim();
            const k = txt ? kindFromText(txt) : null; if (!k) return rm;
            counts2[k] = (counts2[k] ?? 0) + 1; named++;
            const nice = txt.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()).replace(/^(Bed|Bedroom|Br|Room)\s*0?(\d+)$/, (_m, _a, n) => `Bedroom ${n}`).replace(/^Bed$/, "Bedroom").replace(/^(Wc|Toilet)$/, "WC").replace(/^Sh$/, "Shower");
            const nm = /\d/.test(nice) || k === "living" || k === "hall" || k === "kitchen" || k === "dining" ? nice : counts2[k] > 1 || k === "bedroom" ? `${nice} ${counts2[k]}` : nice;
            return { ...rm, kind: k as RoomKind, name: nm.slice(0, 28) };
          });
          setDraft((dr) => ({ ...dr, rooms: list }));
          setNote((n) => [`Read ${named} room name${named === 1 ? "" : "s"} from the plan${named < list.length ? "; the others are guesses — click a room to set its type" : ""}.`, ...n.slice(0, 1).filter((x) => !x.startsWith("Read")), ...d.warnings]);
        } catch { setNote((n) => [...n, "Could not read the text on the plan, so names are guesses. Click a room to set its type."]); }
      }
      setTimeout(fit, 60);
    } catch { setNote(["Could not analyse that image. Try a clearer picture of the plan."]); }
    setBusy("");
  };

  /** "Click a room": fill the enclosed area under the click with a room. */
  const clickRoom = (p: { x: number; y: number }) => {
    if (!det || !img) { setNote(["Press “Read plan” first, then click inside a room."]); return; }
    const k = img.w / det.w;                                  // canvas metres per analysed pixel
    const r = roomAtPixel(det, (p.x - img.ox) / k, (p.y - img.oy) / k);
    if (!r) { setNote(["No enclosed room under that click. Use “Draw rooms” for that one."]); return; }
    const x = img.ox + (r.x * det.ppm + det.bx) * k, y = img.oy + (r.y * det.ppm + det.by) * k, w = r.w * det.ppm * k, d = r.h * det.ppm * k;
    if (rooms.some((m) => Math.abs(m.x - q(x)) < 0.3 && Math.abs(m.y - q(y)) < 0.3 && Math.abs(m.w - q(w)) < 0.5)) return;
    addRoom(q(x), q(y), q(w), q(d));
  };
  const applyScale = () => {
    if (!scaleMode || scaleMode.length < 2 || !img) return;
    const m = Math.hypot(scaleMode[1][0] - scaleMode[0][0], scaleMode[1][1] - scaleMode[0][1]), real = num(realLen, 0);
    if (m > 0.05 && real > 0.2) {
      const k = real / m, [ax, ay] = scaleMode[0];
      setImg({ ...img, w: +(img.w * k).toFixed(3), ox: +(ax - (ax - img.ox) * k).toFixed(3), oy: +(ay - (ay - img.oy) * k).toFixed(3) });
    }
    setScaleMode(null); setRealLen("");
  };

  /* ---------- starters / import / export ---------- */
  const startFrom = (id: string) => {
    if (rooms.length && !confirm("Replace the rooms you have drawn?")) return;
    snap();
    if (id === "blank") { setDraft((d) => ({ ...d, rooms: [], entryRoom: "", links: undefined })); setSel(null); return; }
    const src = existing.find((r) => r.id === id); if (!src) return;
    setDraft((d) => ({ ...d, rooms: src.rooms.map((r) => ({ id: r.id, name: r.name, kind: r.kind, x: r.x, y: r.y, w: r.w, d: r.d, openTo: r.openTo })), entryRoom: "", entryX: undefined, links: undefined, roof: src.roof.type }));
    setSel(null);
  };
  const download = (name: string, data: unknown) => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  const importJson = async (f: File | undefined) => {
    if (!f) return;
    try { const v = JSON.parse(await f.text()); const dr = (v.draft ?? v) as Draft; if (!Array.isArray(dr.rooms)) throw new Error(); setDraft({ ...blank(), ...dr, id: draft.id }); setSel(null); } catch { alert("That file is not a residence draft."); }
  };

  const save = () => { if (report.errors.length) return; saveImage(draft.id, img); onSave({ ...draft, rooms: norm.map((r) => ({ ...r })), entryX: draft.entryX }); };

  /* ---------- derived view data ---------- */
  const bounds = norm.length ? { w: Math.max(...norm.map((r) => r.x + r.w)), d: Math.max(...norm.map((r) => r.y + r.d)) } : { w: 0, d: 0 };
  const area = Math.round(rooms.reduce((s, r) => s + r.w * r.d, 0));
  const beds = rooms.filter((r) => r.kind === "bedroom" || r.kind === "master").length;
  const adj = room ? allAdjacent(draft, room.id) : [];
  const toggleLink = (a: string, b: string) => {
    const cur = draft.links ?? autoLinks(draft), has = cur.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
    set({ links: has ? cur.filter(([x, y]) => !((x === a && y === b) || (x === b && y === a))) : [...cur, [a, b]] });
  };
  const toggleOpen = (a: string, b: string) => {
    setDraft((d) => ({ ...d, rooms: d.rooms.map((r) => {
      if (r.id === a) { const on = r.openTo?.includes(b) || d.rooms.find((x) => x.id === b)?.openTo?.includes(a); return { ...r, openTo: on ? (r.openTo ?? []).filter((o) => o !== b) : [...(r.openTo ?? []), b] }; }
      if (r.id === b) return { ...r, openTo: (r.openTo ?? []).filter((o) => o !== a) };
      return r;
    }), links: d.links?.filter(([x, y]) => !((x === a && y === b) || (x === b && y === a))) }));
  };
  const isOpen = (a: string, b: string) => !!(rooms.find((r) => r.id === a)?.openTo?.includes(b) || rooms.find((r) => r.id === b)?.openTo?.includes(a));
  const field = "w-full border border-hairline bg-white/60 px-2 py-1.5 text-[13px] outline-none focus:border-bronze";
  const lab = "spec text-charcoal/50 block mb-1";

  return (
    <div className="fixed inset-0 z-50 bg-alabaster flex flex-col" data-ui>
      <header className="h-14 shrink-0 flex items-center justify-between px-4 md:px-6 border-b border-hairline">
        <div className="flex items-baseline gap-4"><span className="title text-xl">{initial ? "Edit Residence" : "Add New Residence"}</span><span className="spec text-charcoal/45 hidden md:inline">Trace your floor plan · the 3D house is generated from it</span></div>
        <button onClick={onClose} className="spec px-3 py-1.5 hover:text-bronze">Close ✕</button>
      </header>

      <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
        {/* ───── canvas ───── */}
        <section className="flex-1 min-w-0 flex flex-col border-b lg:border-b-0 lg:border-r border-hairline">
          <div className="shrink-0 flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 border-b border-hairline bg-travertine/30">
            <label className="spec px-3 py-1.5 border border-hairline bg-alabaster cursor-pointer hover:border-bronze hover:text-bronze">Upload plan<input type="file" accept="image/*" className="hidden" onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} /></label>
            {img && <>
              <button onClick={() => { setScaleMode([]); setRealLen(""); setMoveImg(false); }} className={`spec px-3 py-1.5 border ${scaleMode ? "border-bronze text-bronze" : "border-hairline"} bg-alabaster hover:border-bronze`}>Set scale</button>
              <button onClick={() => { setMoveImg((v) => !v); setScaleMode(null); }} className={`spec px-3 py-1.5 border ${moveImg ? "border-bronze text-bronze" : "border-hairline"} bg-alabaster hover:border-bronze`}>{moveImg ? "Done moving" : "Move plan"}</button>
              <label className="spec flex items-center gap-2">Opacity<input type="range" min={0.1} max={1} step={0.05} value={img.opacity} onChange={(e) => setImg({ ...img, opacity: +e.target.value })} className="w-24 accent-[#9A7B56]" /></label>
              <button onClick={() => setImg(null)} className="spec text-charcoal/50 hover:text-charcoal">Remove plan</button>
            </>}
            <span className="flex-1" />
            <span className="flex border border-hairline">{(["draw", "click", "select"] as const).map((t) => <button key={t} disabled={t === "click" && !det} title={t === "click" ? (det ? "Click inside a room on your plan to fill it" : "Available after “Read plan”") : undefined} onClick={() => setTool(t)} className={`spec px-3 py-1.5 ${tool === t ? "bg-charcoal text-alabaster" : "bg-alabaster hover:text-bronze"} disabled:opacity-35 disabled:hover:text-charcoal`}>{t === "draw" ? "Draw rooms" : t === "click" ? "Click a room" : "Move / resize"}</button>)}</span>
            <span className="flex border border-hairline"><button onClick={undo} title="Undo (Ctrl+Z)" className="spec px-3 py-1.5 bg-alabaster hover:text-bronze">Undo</button><button onClick={redo} title="Redo (Ctrl+Shift+Z)" className="spec px-3 py-1.5 bg-alabaster hover:text-bronze border-l border-hairline">Redo</button></span>
            <span className="spec flex items-center gap-2">Zoom<button onClick={fit} className="px-2 border border-hairline" title="Fit the plan in the window">Fit</button><button onClick={() => setZoom((z) => Math.max(14, z - 4))} className="px-2 border border-hairline">−</button><button onClick={() => setZoom((z) => Math.min(70, z + 4))} className="px-2 border border-hairline">+</button></span>
          </div>
          {scaleMode && (
            <div className="shrink-0 px-4 py-2 bg-bronze/10 border-b border-hairline text-[13px] flex flex-wrap items-center gap-3">
              {scaleMode.length < 2 ? <span>Click two points on your plan whose real distance you know (e.g. both ends of a labelled wall). {scaleMode.length}/2</span> : <>
                <span>Real distance between those points:</span>
                <input autoFocus value={realLen} onChange={(e) => setRealLen(e.target.value)} onKeyDown={(e) => e.key === "Enter" && applyScale()} placeholder="metres" className="w-24 border border-hairline px-2 py-1 bg-white" /><span>m</span>
                <button onClick={applyScale} className="spec px-3 py-1.5 bg-charcoal text-alabaster">Apply</button>
              </>}
              <button onClick={() => setScaleMode(null)} className="spec text-charcoal/50">Cancel</button>
            </div>
          )}
          <div ref={wrap} className="relative flex-1 min-h-0 overflow-auto bg-[#EFECE6]" onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); upload(e.dataTransfer.files?.[0]); }}>
            {!img && !rooms.length && (
              <div className="absolute inset-0 z-10 flex items-center justify-center p-6 pointer-events-none">
                <label className={`pointer-events-auto cursor-pointer text-center max-w-[460px] w-full border-2 border-dashed px-8 py-12 bg-alabaster/95 transition-colors ${over ? "border-bronze bg-bronze/10" : "border-charcoal/30 hover:border-bronze"}`}>
                  <span className="title text-3xl block">Drop your floor plan here</span>
                  <span className="block mt-3 text-[13px] text-charcoal/60 leading-relaxed">or click to choose an image (PNG, JPG, WebP). You can also paste one with Ctrl+V. The plan is read for walls, rooms and names, then built in 3D.</span>
                  <span className="inline-block mt-5 spec px-4 py-2.5 bg-charcoal text-alabaster">Choose floor plan image</span>
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} />
                </label>
              </div>
            )}
            {busy && <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 spec bg-charcoal text-alabaster px-4 py-2 shadow-lg">{busy}</div>}
            <svg ref={svg} width={CW * zoom} height={CH * zoom} viewBox={`0 0 ${CW} ${CH}`} className={`block touch-none select-none ${scaleMode || (tool === "draw" && !moveImg) ? "cursor-crosshair" : "cursor-move"}`} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
              <defs><pattern id="g1" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M1 0H0V1" fill="none" stroke="#1A1A1A" strokeOpacity=".07" strokeWidth=".02" /></pattern><pattern id="g5" width="5" height="5" patternUnits="userSpaceOnUse"><path d="M5 0H0V5" fill="none" stroke="#1A1A1A" strokeOpacity=".14" strokeWidth=".03" /></pattern></defs>
              <rect width={CW} height={CH} fill="#F7F5F0" /><rect width={CW} height={CH} fill="url(#g1)" /><rect width={CW} height={CH} fill="url(#g5)" />
              {img && showWalls && maskUrl && det && <image href={maskUrl} x={img.ox} y={img.oy} width={img.w} height={img.w * img.ratio} preserveAspectRatio="none" pointerEvents="none" />}
              {img && <image href={img.src} x={img.ox} y={img.oy} width={img.w} height={img.w * img.ratio} opacity={img.opacity} preserveAspectRatio="none" pointerEvents="none" />}
              {rooms.map((r) => (
                <g key={r.id}>
                  <rect x={r.x} y={r.y} width={r.w} height={r.d} fill={kindFill(r.kind)} fillOpacity={img ? 0.55 : 0.9} stroke={r.id === sel ? "#9A7B56" : "#1A1A1A"} strokeWidth={r.id === sel ? 0.1 : 0.07} />
                  <text x={r.x + r.w / 2} y={r.y + r.d / 2 - 0.1} textAnchor="middle" fontFamily="Cormorant Garamond, serif" fontSize={Math.min(0.62, Math.max(0.3, r.w / (r.name.length * 0.42)))} fill="#1A1A1A" pointerEvents="none">{r.name}</text>
                  <text x={r.x + r.w / 2} y={r.y + r.d / 2 + 0.45} textAnchor="middle" fontFamily="Inter, sans-serif" fontSize={0.3} letterSpacing=".03" fill="#1A1A1A" fillOpacity=".55" pointerEvents="none">{r.w.toFixed(2)} × {r.d.toFixed(2)} m</text>
                </g>
              ))}
              {gen && (<g pointerEvents="none">
                {gen.fixtures.map((f) => <rect key={f.id} x={f.x} y={f.y} width={f.w} height={f.d} fill="#9A7B56" fillOpacity=".3" />)}
                {gen.openings.map((o) => { const h = o.axis === "h"; const a = { x1: h ? o.x - o.width / 2 : o.x, x2: h ? o.x + o.width / 2 : o.x, y1: h ? o.y : o.y - o.width / 2, y2: h ? o.y : o.y + o.width / 2 };
                  return <g key={o.id}><line {...a} stroke="#F7F5F0" strokeWidth=".26" /><line {...a} stroke={o.kind === "window" ? "#3B7FA6" : o.kind === "entry" ? "#9A7B56" : "#1A1A1A"} strokeWidth={o.kind === "window" ? 0.1 : o.kind === "entry" ? 0.16 : 0.06} strokeDasharray={o.kind === "arch" ? ".2 .15" : undefined} /></g>; })}
                {bounds.w > 0 && <text x={bounds.w / 2} y={bounds.d + 0.9} textAnchor="middle" fontFamily="Inter" fontSize={0.34} letterSpacing=".12" fill="#1A1A1A" fillOpacity=".5">STREET · SOUTH</text>}
              </g>)}
              {room && tool === "select" && (["nw", "ne", "sw", "se"] as const).map((h) => (
                <rect key={h} x={(h.includes("w") ? room.x : room.x + room.w) - 0.2} y={(h.includes("n") ? room.y : room.y + room.d) - 0.2} width={0.4} height={0.4} fill="#F7F5F0" stroke="#9A7B56" strokeWidth=".07" className="cursor-nwse-resize"
                  onPointerDown={(e) => { e.stopPropagation(); (svg.current as Element).setPointerCapture(e.pointerId); snap(); setDrag({ mode: "resize", id: room.id, h, o: { ...room } }); }} />
              ))}
              {drag?.mode === "draw" && <rect x={Math.min(drag.sx, drag.cx)} y={Math.min(drag.sy, drag.cy)} width={Math.abs(drag.cx - drag.sx)} height={Math.abs(drag.cy - drag.sy)} fill="#9A7B56" fillOpacity=".15" stroke="#9A7B56" strokeWidth=".08" strokeDasharray=".3 .2" pointerEvents="none" />}
              {scaleMode?.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r={0.2} fill="#9A7B56" pointerEvents="none" />)}
              {scaleMode?.length === 2 && <line x1={scaleMode[0][0]} y1={scaleMode[0][1]} x2={scaleMode[1][0]} y2={scaleMode[1][1]} stroke="#9A7B56" strokeWidth=".08" pointerEvents="none" />}
              
            </svg>
          </div>
          <p className="shrink-0 px-4 py-2 spec text-charcoal/45 border-t border-hairline normal-case tracking-wide text-[11px]">Draw rooms: drag a rectangle (click a room to select it) · Move / resize: drag a room or its corners · arrow keys nudge (Shift = 0.5 m) · Delete removes · edges snap to neighbours · doors <span className="text-charcoal">━</span> windows <span className="text-[#3B7FA6]">━</span> entrance <span className="text-bronze">━</span> are placed automatically</p>
        </section>

        {/* ───── sidebar ───── */}
        <aside className="lg:w-[380px] shrink-0 flex flex-col min-h-0 max-h-[46vh] lg:max-h-none">
          <div className="shrink-0 flex border-b border-hairline">
            {(["rooms", "house"] as const).map((t) => <button key={t} onClick={() => setTab(t)} className={`flex-1 spec py-3 ${tab === t ? "bg-charcoal text-alabaster" : "hover:text-bronze"}`}>{t === "rooms" ? `Rooms (${rooms.length})` : "House & Style"}</button>)}
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-5">
            {tab === "rooms" && <>
              {img ? (
                <div className="border border-bronze/50 bg-bronze/5 p-3 space-y-3">
                  <p className="spec text-bronze">1 · Read the plan</p>
                  <div><label className={lab}>Real width of the house in the picture (m) — outer wall to outer wall</label><input type="number" min={3} step={0.1} className={field} value={widthM} onChange={(e) => setWidthM(e.target.value)} onKeyDown={(e) => e.key === "Enter" && runDetect()} /></div>
                  <div className="grid grid-cols-2 gap-2">
                    <div><label className={lab}>Walls are</label><select className={field} value={wallMode} onChange={(e) => setWallMode(e.target.value as "auto" | "dark" | "light")}><option value="auto">Auto-detect</option><option value="dark">Dark lines (drawing)</option><option value="light">White walls (render)</option></select></div>
                    <div><label className={lab}>Sensitivity {Math.round(sens * 100)}%</label><input type="range" min={0.1} max={0.95} step={0.05} value={sens} onChange={(e) => setSens(+e.target.value)} className="w-full accent-[#9A7B56] mt-2" /></div>
                  </div>
                  <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={readNames} onChange={(e) => setReadNames(e.target.checked)} />Also read room names (OCR)</label>
                  <div className="flex gap-2">
                    <button onClick={runDetect} disabled={!!busy} className="flex-1 spec py-2.5 bg-charcoal text-alabaster hover:bg-bronze transition-colors disabled:opacity-40">{det ? "Read again" : "Read plan"}</button>
                    {det && <button onClick={() => setShowWalls((v) => !v)} className={`spec px-3 border ${showWalls ? "border-bronze text-bronze" : "border-hairline"}`}>{showWalls ? "Hide walls" : "Show walls"}</button>}
                  </div>
                  {note.length > 0 && <ul className="text-[12px] leading-snug space-y-1 text-charcoal/70">{note.map((n, i) => <li key={i}>• {n}</li>)}</ul>}
                  <p className="text-[11px] text-charcoal/45 leading-snug">Best on clean line drawings. If the result is off: change “Walls are”, nudge sensitivity, or use <b>Click a room</b> / <b>Draw rooms</b> to add what's missing and <b>Move / resize</b> to fix edges.</p>
                </div>
              ) : note.length > 0 && <ul className="text-[12px] text-[#8A3B2E] space-y-1">{note.map((n, i) => <li key={i}>• {n}</li>)}</ul>}
              <div className="flex gap-2">
                <select className={field} value="" onChange={(e) => { if (e.target.value) startFrom(e.target.value); }}><option value="">Start from…</option><option value="blank">Blank canvas</option>{existing.map((r) => <option key={r.id} value={r.id}>Copy rooms of Residence {r.number}</option>)}</select>
                <button onClick={() => addRoom(1, 1, 3.5, 3.5)} className="spec px-3 border border-hairline hover:border-bronze whitespace-nowrap">+ Room</button>
              </div>
              <ul className="border border-hairline divide-y divide-hairline max-h-40 overflow-y-auto">
                {rooms.length === 0 && <li className="p-3 text-[13px] text-charcoal/50">No rooms yet — drag on the canvas.</li>}
                {rooms.map((r) => <li key={r.id}><button onClick={() => setSel(r.id)} className={`w-full text-left px-3 py-2 flex justify-between text-[13px] ${r.id === sel ? "bg-bronze/10" : "hover:bg-travertine/40"}`}><span>{r.name}</span><span className="text-charcoal/40">{(r.w * r.d).toFixed(1)} m²</span></button></li>)}
              </ul>
              {room ? (
                <div className="space-y-3">
                  <div><label className={lab}>Name</label><input className={field} value={room.name} onChange={(e) => setRoom(room.id, { name: e.target.value })} /></div>
                  <div><label className={lab}>Type</label><div className="flex flex-wrap gap-1.5">{KINDS.map((k) => <button key={k.id} onClick={() => { snap(); setRoom(room.id, { kind: k.id, ...(GENERIC.test(room.name.trim()) ? { name: k.id === "bedroom" ? `Bedroom ${rooms.filter((r) => r.kind === "bedroom").length + 1}` : SHORT[k.id] === "Living" ? "Living Room" : SHORT[k.id] } : {}) }); }} className={`spec px-2 py-1 border ${room.kind === k.id ? "border-bronze text-bronze bg-bronze/5" : "border-hairline hover:border-charcoal/40"}`}>{SHORT[k.id]}</button>)}</div></div>
                  <div className="grid grid-cols-4 gap-2">
                    {(["x", "y", "w", "d"] as const).map((k) => <div key={k}><label className={lab}>{k === "x" ? "X (m)" : k === "y" ? "Y (m)" : k === "w" ? "Width" : "Depth"}</label><input type="number" step={0.05} min={0} className={field} value={room[k]} onChange={(e) => setRoom(room.id, { [k]: Math.max(k === "x" || k === "y" ? 0 : 0.5, num(e.target.value, room[k])) })} /></div>)}
                  </div>
                  {adj.length > 0 && <div>
                    <label className={lab}>Neighbours — door or open-plan</label>
                    <ul className="border border-hairline divide-y divide-hairline">
                      {adj.map(({ other, ok }) => { const open = isOpen(room.id, other.id), door = links.some(([a, b]) => (a === room.id && b === other.id) || (b === room.id && a === other.id)); return (
                        <li key={other.id} className="px-3 py-2 flex items-center justify-between gap-2 text-[13px]">
                          <span className="truncate">{other.name}</span>
                          <span className="flex gap-3 shrink-0">
                            <label className={`flex items-center gap-1 ${!ok && !open ? "opacity-35" : ""}`} title="Door or archway between these rooms"><input type="checkbox" disabled={!ok || open} checked={door} onChange={() => toggleLink(room.id, other.id)} />Door</label>
                            <label className="flex items-center gap-1" title="No wall between these rooms"><input type="checkbox" checked={open} onChange={() => toggleOpen(room.id, other.id)} />Open</label>
                          </span>
                        </li>); })}
                    </ul>
                    {draft.links && <button onClick={() => set({ links: undefined })} className="spec text-bronze mt-2">Reset doors to automatic</button>}
                  </div>}
                  <button onClick={() => removeRoom(room.id)} className="spec text-charcoal/50 hover:text-charcoal">Delete room</button>
                </div>
              ) : <p className="text-[13px] text-charcoal/50">Select a room to rename it, set its type and size, and choose which neighbours get a door or are open-plan.</p>}
            </>}

            {tab === "house" && <>
              <div><label className={lab}>Residence name</label><input className={field} value={draft.title} onChange={(e) => set({ title: e.target.value })} /></div>
              <div><label className={lab}>Style line</label><input className={field} placeholder="e.g. Contemporary courtyard bungalow" value={draft.style} onChange={(e) => set({ style: e.target.value })} /></div>
              <div><label className={lab}>Entrance room (front door on its south wall)</label>
                <select className={field} value={draft.entryRoom} onChange={(e) => set({ entryRoom: e.target.value, entryX: undefined })}>{entryOptions.length === 0 && <option value="">Draw a room that touches the south edge</option>}{entryOptions.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
                {gen && (() => { const E = norm.find((m) => m.id === draft.entryRoom); const en = gen.openings.find((o) => o.kind === "entry"); if (!E || !en) return null; const sp = outerSpans(norm, E, "S")[0]; return sp ? <div className="mt-2"><label className={lab}>Door position along the wall</label><input type="range" className="w-full accent-[#9A7B56]" min={sp[0] + 0.8} max={sp[1] - 0.8} step={0.05} value={en.x} onChange={(e) => set({ entryX: +e.target.value })} /></div> : null; })()}
              </div>
              <div><label className={lab}>Roof</label>
                <div className="grid grid-cols-3 gap-2">{(["hip", "gable", "flat"] as const).map((r) => <button key={r} onClick={() => set({ roof: r })} className={`spec py-2 border ${draft.roof === r ? "border-bronze text-bronze bg-bronze/5" : "border-hairline"}`}>{r}</button>)}</div>
                {draft.roof === "hip" && <label className="flex items-center gap-2 mt-2 text-[13px]"><input type="checkbox" checked={draft.entranceGable} onChange={(e) => set({ entranceGable: e.target.checked })} />Gabled projection over the entrance</label>}
              </div>
              <div><label className={lab}>Porch</label>
                <div className="grid grid-cols-2 gap-2">{(["round", "steel"] as const).map((p) => <button key={p} onClick={() => set({ porchStyle: p })} className={`spec py-2 border ${draft.porchStyle === p ? "border-bronze text-bronze bg-bronze/5" : "border-hairline"}`}>{p === "round" ? "Round columns" : "Steel canopy"}</button>)}</div>
              </div>
              <div><label className={lab}>Facade palette</label>
                <div className="space-y-2">{(Object.keys(PALETTES) as PaletteId[]).map((id) => { const p = PALETTES[id]; return (
                  <button key={id} onClick={() => set({ palette: id })} className={`w-full flex items-center gap-3 px-3 py-2 border text-left ${draft.palette === id ? "border-bronze bg-bronze/5" : "border-hairline hover:border-charcoal/30"}`}>
                    <span className="flex"><i className="block w-6 h-6 border border-hairline" style={{ background: p.swatch[0] }} /><i className="block w-6 h-6 border border-hairline -ml-px" style={{ background: p.swatch[1] }} /></span><span className="text-[13px]">{p.name}</span>
                  </button>); })}</div>
                <p className="text-[12px] text-charcoal/50 mt-2">Every wall, floor and cabinet can still be repainted afterwards in “Customize Finishes”.</p>
              </div>
              <div className="flex gap-3 pt-1">
                <button onClick={() => gen && download(`${draft.id}.json`, { draft, residence: gen })} disabled={!gen} className="spec px-3 py-2 border border-hairline hover:border-bronze disabled:opacity-40">Export JSON</button>
                <label className="spec px-3 py-2 border border-hairline hover:border-bronze cursor-pointer">Import<input type="file" accept="application/json,.json" className="hidden" onChange={(e) => { importJson(e.target.files?.[0]); e.target.value = ""; }} /></label>
              </div>
            </>}
          </div>

          <div className="shrink-0 border-t border-hairline p-4 space-y-3 bg-alabaster">
            <p className="spec text-charcoal/60">{beds} bedroom{beds === 1 ? "" : "s"} · {area} m² · {bounds.w.toFixed(1)} × {bounds.d.toFixed(1)} m</p>
            {report.errors.some((e) => e.includes("cannot be reached")) && <button onClick={tidyNow} className="spec px-3 py-2 border border-bronze text-bronze hover:bg-bronze/5">Fix gaps between rooms</button>}
            {rooms.some((r) => r.w < 0.9 || r.d < 0.9) && <button onClick={() => { snap(); setDraft((dr) => ({ ...dr, rooms: dr.rooms.filter((r) => r.w >= 0.9 && r.d >= 0.9), entryRoom: "", entryX: undefined, links: undefined })); setSel(null); }} className="spec px-3 py-2 border border-bronze text-bronze hover:bg-bronze/5">Remove tiny rooms ({rooms.filter((r) => r.w < 0.9 || r.d < 0.9).length})</button>}
            {(report.errors.length > 0 || report.warnings.length > 0) && <ul className="text-[12px] leading-snug space-y-1 max-h-24 overflow-y-auto">
              {report.errors.slice(0, 4).map((m, i) => <li key={"e" + i} className="text-[#8A3B2E]">• {m}</li>)}
              {report.warnings.map((m, i) => <li key={"w" + i} className="text-charcoal/55">• {m}</li>)}
            </ul>}
            <div className="flex gap-2">
              <button onClick={save} disabled={report.errors.length > 0} className="flex-1 spec py-3 bg-charcoal text-alabaster hover:bg-bronze transition-colors disabled:opacity-35 disabled:hover:bg-charcoal">{initial ? "Update & walk through" : "Generate 3D & walk through"}</button>
              {onDelete && <button onClick={() => { if (confirm("Delete this residence?")) onDelete(); }} className="spec px-3 border border-hairline hover:text-bronze">Delete</button>}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
