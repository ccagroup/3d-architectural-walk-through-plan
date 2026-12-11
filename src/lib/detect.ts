/**
 * FLOOR-PLAN IMAGE → ROOM RECTANGLES
 * Pure image processing (no AI service, no network). Pipeline:
 *   1. shrink the image, mark "wall" pixels (dark lines, or white walls on a coloured render)
 *   2. remove thin strokes (door arcs, furniture, text) and bridge door/window gaps in straight walls
 *   3. label the enclosed free-space regions = rooms; split L-shapes into rectangles
 *   4. convert to metres from ONE known width, inflate to wall centre-lines and snap shared edges together
 * Works best on clean line drawings / CAD plans; renders and photos need the sensitivity slider and some manual clean-up.
 */
export interface Img { data: ArrayLike<number>; width: number; height: number }
export interface Rect { x: number; y: number; w: number; h: number }
export type WallMode = "auto" | "dark" | "light";
export interface DetectOpts { mode: WallMode; sensitivity: number; widthM: number }
export interface Detection {
  w: number; h: number;              // analysis size (px)
  ppm: number;                       // pixels per metre
  bx: number; by: number;            // top-left of the plan inside the image (px)
  wallPx: number;                    // wall thickness (px)
  mode: "dark" | "light";
  mask: Uint8Array;                  // wall pixels after clean-up (for the overlay)
  labels: Int32Array;                // free-space component per pixel (0 = wall / exterior)
  comps: { id: number; rects: Rect[] }[];
  rooms: Rect[];                     // detected rooms, in metres, relative to the plan's top-left corner (snapped)
  rawRects: Rect[];                  // same rooms in analysis pixels (interior only, before inflating)
  warnings: string[];
}

/* ---------- basic image helpers ---------- */
export function downscale(src: Img, maxSide: number): Img {
  const k = Math.min(1, maxSide / Math.max(src.width, src.height));
  if (k >= 1) return src;
  const w = Math.max(1, Math.round(src.width * k)), h = Math.max(1, Math.round(src.height * k));
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y / k), y1 = Math.min(src.height, Math.max(y0 + 1, Math.floor((y + 1) / k)));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x / k), x1 = Math.min(src.width, Math.max(x0 + 1, Math.floor((x + 1) / k)));
      let r = 0, g = 0, b = 0, n = 0;
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { const i = (yy * src.width + xx) * 4; r += src.data[i]; g += src.data[i + 1]; b += src.data[i + 2]; n++; }
      const o = (y * w + x) * 4; out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = 255;
    }
  }
  return { data: out, width: w, height: h };
}

/** Typical paper brightness (median) — lets us treat light-grey CAD linework as ink. */
function paperLum(img: Img): number {
  const { data, width: w, height: h } = img, hist = new Int32Array(256), step = Math.max(1, Math.floor((w * h) / 60000));
  let n = 0; for (let i = 0; i < w * h; i += step) { hist[Math.round(0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2])]++; n++; }
  let acc = 0; for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= n * 0.5) return v; }
  return 240;
}
const inkThreshold = (img: Img, s: number) => Math.max(60, paperLum(img) - (70 - 50 * s));

function wallMask(img: Img, mode: "dark" | "light", s: number): Uint8Array {
  const { data, width: w, height: h } = img, m = new Uint8Array(w * h);
  const dT = inkThreshold(img, s), lT = 245 - (30 + 70 * s);
  for (let i = 0; i < w * h; i++) {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2], l = 0.299 * r + 0.587 * g + 0.114 * b, sat = Math.max(r, g, b) - Math.min(r, g, b);
    m[i] = mode === "dark" ? (l < dT ? 1 : 0) : l > lT && sat < 48 ? 1 : 0;
  }
  return m;
}

/** Ink density in a (2r+1)² window — hatched / filled wall bands are dense, furniture lines, text and dimension strings are not. */
function densityMask(img: Img, inkT: number, r: number, thr: number): Uint8Array {
  const { data, width: w, height: h } = img, W1 = w + 1, ii = new Int32Array(W1 * (h + 1));
  for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; row += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2] < inkT ? 1 : 0; ii[(y + 1) * W1 + x + 1] = ii[y * W1 + x + 1] + row; } }
  const m = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) { const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1); for (let x = 0; x < w; x++) { const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1); const n = ii[y1 * W1 + x1] - ii[y0 * W1 + x1] - ii[y1 * W1 + x0] + ii[y0 * W1 + x0]; m[y * w + x] = n / ((y1 - y0) * (x1 - x0)) > thr ? 1 : 0; } }
  return m;
}

function guessMode(img: Img, s: number): "dark" | "light" {
  const { data, width: w, height: h } = img; let dark = 0, white = 0; const n = w * h, dT = inkThreshold(img, s);
  for (let i = 0; i < n; i++) { const l = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]; if (l < dT) dark++; if (l > 235) white++; }
  // line drawing: mostly white paper with a minority of dark pixels
  return white / n > 0.45 && dark / n < 0.3 ? "dark" : "light";
}

/** Separable square erosion / dilation (radius r). */
function morph(src: Uint8Array, w: number, h: number, r: number, dilate: boolean): Uint8Array {
  if (r <= 0) return src;
  const tmp = new Uint8Array(w * h), out = new Uint8Array(w * h), hit = dilate ? 1 : 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v = dilate ? 0 : 1; const a = Math.max(0, x - r), b = Math.min(w - 1, x + r);
    for (let k = a; k <= b; k++) if (src[y * w + k] === hit) { v = hit; break; }
    tmp[y * w + x] = v;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v = dilate ? 0 : 1; const a = Math.max(0, y - r), b = Math.min(h - 1, y + r);
    for (let k = a; k <= b; k++) if (tmp[k * w + x] === hit) { v = hit; break; }
    out[y * w + x] = v;
  }
  return out;
}

/** Fill gaps up to `L` px between wall pixels along rows and columns (door and window openings in straight walls). */
function bridgeGaps(src: Uint8Array, w: number, h: number, L: number): Uint8Array {
  const out = Uint8Array.from(src);
  for (let y = 0; y < h; y++) { let last = -1; for (let x = 0; x < w; x++) if (src[y * w + x]) { if (last >= 0 && x - last > 1 && x - last - 1 <= L) for (let k = last + 1; k < x; k++) out[y * w + k] = 1; last = x; } }
  for (let x = 0; x < w; x++) { let last = -1; for (let y = 0; y < h; y++) if (src[y * w + x]) { if (last >= 0 && y - last > 1 && y - last - 1 <= L) for (let k = last + 1; k < y; k++) out[k * w + x] = 1; last = y; } }
  return out;
}

function planBox(mask: Uint8Array, w: number, h: number) {
  const col = new Int32Array(w), row = new Int32Array(h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x]) { col[x]++; row[y]++; }
  const tx = Math.max(3, Math.round(h * 0.03)), ty = Math.max(3, Math.round(w * 0.03));
  let x0 = 0, x1 = w - 1, y0 = 0, y1 = h - 1;
  while (x0 < w - 1 && col[x0] < tx) x0++; while (x1 > 0 && col[x1] < tx) x1--;
  while (y0 < h - 1 && row[y0] < ty) y0++; while (y1 > 0 && row[y1] < ty) y1--;
  return { x0, y0, x1, y1 };
}

/** Keeps the building: the biggest connected wall network (drops frames, title blocks, dimension strings). */
function keepMain(mask: Uint8Array, w: number, h: number): Uint8Array {
  const lab = new Int32Array(w * h), q = new Int32Array(w * h), comps: { area: number; x0: number; y0: number; x1: number; y1: number }[] = [{ area: 0, x0: 0, y0: 0, x1: 0, y1: 0 }];
  for (let i = 0; i < w * h; i++) {
    if (!mask[i] || lab[i]) continue;
    const id = comps.length, c = { area: 0, x0: w, y0: h, x1: 0, y1: 0 }; let qs = 0, qe = 0; q[qe++] = i; lab[i] = id;
    while (qs < qe) {
      const p = q[qs++], x = p % w, y = (p - x) / w; c.area++;
      if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x; if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const n = yy * w + xx; if (mask[n] && !lab[n]) { lab[n] = id; q[qe++] = n; } }
    }
    comps.push(c);
  }
  let best = 1; for (let k = 2; k < comps.length; k++) if (comps[k].area > comps[best].area) best = k;
  if (comps.length < 2) return mask;
  const M = comps[best], keep = new Uint8Array(comps.length);
  for (let k = 1; k < comps.length; k++) { const c = comps[k]; keep[k] = k === best || (c.x0 >= M.x0 - 4 && c.x1 <= M.x1 + 4 && c.y0 >= M.y0 - 4 && c.y1 <= M.y1 + 4 && c.area >= M.area * 0.01) ? 1 : 0; }
  const out = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) if (lab[i] && keep[lab[i]]) out[i] = 1; return out;
}

function strokeWidth(mask: Uint8Array, w: number, h: number): number {
  const runs: number[] = [];
  const step = Math.max(1, Math.floor(Math.min(w, h) / 120));
  for (let y = 0; y < h; y += step) { let n = 0; for (let x = 0; x <= w; x++) { if (x < w && mask[y * w + x]) n++; else { if (n > 0 && n <= 40) runs.push(n); n = 0; } } }
  for (let x = 0; x < w; x += step) { let n = 0; for (let y = 0; y <= h; y++) { if (y < h && mask[y * w + x]) n++; else { if (n > 0 && n <= 40) runs.push(n); n = 0; } } }
  if (!runs.length) return 3;
  runs.sort((a, b) => a - b); return runs[Math.floor(runs.length / 2)];
}

/** Largest all-ones rectangle in a binary grid. */
function maxRect(g: Uint8Array, bw: number, bh: number): Rect & { area: number } {
  const hgt = new Int32Array(bw); let best = { x: 0, y: 0, w: 0, h: 0, area: 0 };
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) hgt[x] = g[y * bw + x] ? hgt[x] + 1 : 0;
    const st: number[] = [];
    for (let x = 0; x <= bw; x++) {
      const c = x === bw ? 0 : hgt[x];
      while (st.length && hgt[st[st.length - 1]] >= c) {
        const hh = hgt[st.pop()!], l = st.length ? st[st.length - 1] + 1 : 0, ww = x - l;
        if (hh * ww > best.area) best = { x: l, y: y - hh + 1, w: ww, h: hh, area: hh * ww };
      }
      st.push(x);
    }
  }
  return best;
}

/* ---------- main ---------- */
export function detectRooms(src: Img, o: DetectOpts): Detection {
  const a = detectWith(src, o, false);
  if (a.mode !== "dark") return a;
  const b = detectWith(src, o, true);
  const score = (d: Detection) => d.rooms.reduce((t, r) => t + r.w * r.h, 0);
  const best = score(b) > score(a) * 1.15 ? b : a;
  return best;
}

function detectWith(src: Img, o: DetectOpts, useDensity: boolean): Detection {
  const warnings: string[] = [];
  const img = downscale(src, 900), w = img.width, h = img.height, s = Math.min(1, Math.max(0, o.sensitivity));
  const mode = o.mode === "auto" ? guessMode(img, s) : o.mode;
  let mask = wallMask(img, mode, s);
  if (mode === "dark" && useDensity) {
    // architectural drawings: walls are dense (hatched / filled / double-lined) bands, everything else is thin ink
    const b0 = planBox(mask, w, h), ppm0 = Math.max(1, (b0.x1 - b0.x0 + 1) / Math.max(1, o.widthM));
    const dm = keepMain(densityMask(img, inkThreshold(img, s), Math.max(1, Math.round(0.07 * ppm0)), 0.55 - 0.34 * s), w, h);
    let n = 0; for (let i = 0; i < dm.length; i++) n += dm[i];
    if (n > w * h * 0.004) mask = dm;
  }

  // stroke width → thin strokes (arcs, furniture, text) are removed when walls are solid
  let sw = strokeWidth(mask, w, h);
  if (sw < 4 && mode === "dark") {
    // line drawings: walls are the thicker strokes; furniture, text and dimension lines are hairlines. Keep only strokes ≥3 px.
    const op = morph(morph(mask, w, h, 1, false), w, h, 1, true); let n0 = 0, n1 = 0;
    for (let i = 0; i < mask.length; i++) { n0 += mask[i]; n1 += op[i]; }
    if (n1 > w * h * 0.004 && n1 > n0 * 0.12) { const m2 = keepMain(op, w, h); const sw2 = strokeWidth(m2, w, h); if (sw2 >= 3) { mask = m2; sw = sw2; } }
  }
  if (sw >= 4) { const r = Math.max(1, Math.min(5, Math.round(sw / (mode === "light" ? 2.6 : 4)))); mask = morph(morph(mask, w, h, r, false), w, h, r, true); sw = strokeWidth(mask, w, h); }
  else warnings.push("Walls look like thin outlines, so door arcs and furniture may split rooms. Raise the sensitivity or fix rooms by hand.");

  const box = planBox(mask, w, h);
  const ppm = Math.max(1, (box.x1 - box.x0 + 1) / Math.max(1, o.widthM));
  const L = Math.max(4, Math.round(1.1 * ppm));
  const closed = bridgeGaps(mask, w, h, L);
  // wider openings (sliding doors, arches) are allowed along the plan's outer walls so rooms don't leak outside
  const L2 = Math.round(2.6 * ppm), edge = Math.max(2, Math.round(sw * 2));
  for (let y = 0; y < h; y++) { const onEdge = Math.abs(y - box.y0) <= edge || Math.abs(y - box.y1) <= edge; if (!onEdge) continue; let last = -1; for (let x = 0; x < w; x++) if (mask[y * w + x]) { if (last >= 0 && x - last - 1 <= L2) for (let k = last + 1; k < x; k++) closed[y * w + k] = 1; last = x; } }
  for (let x = 0; x < w; x++) { const onEdge = Math.abs(x - box.x0) <= edge || Math.abs(x - box.x1) <= edge; if (!onEdge) continue; let last = -1; for (let y = 0; y < h; y++) if (mask[y * w + x]) { if (last >= 0 && y - last - 1 <= L2) for (let k = last + 1; k < y; k++) closed[k * w + x] = 1; last = y; } }

  // label free space
  const labels = new Int32Array(w * h), q = new Int32Array(w * h);
  const info: { id: number; area: number; x0: number; y0: number; x1: number; y1: number; border: boolean }[] = [];
  let id = 0;
  for (let i = 0; i < w * h; i++) {
    if (closed[i] || labels[i]) continue;
    id++; let qs = 0, qe = 0; q[qe++] = i; labels[i] = id;
    const c = { id, area: 0, x0: w, y0: h, x1: 0, y1: 0, border: false };
    while (qs < qe) {
      const p = q[qs++], x = p % w, y = (p - x) / w; c.area++;
      if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x; if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) c.border = true;
      if (x > 0 && !closed[p - 1] && !labels[p - 1]) { labels[p - 1] = id; q[qe++] = p - 1; }
      if (x < w - 1 && !closed[p + 1] && !labels[p + 1]) { labels[p + 1] = id; q[qe++] = p + 1; }
      if (y > 0 && !closed[p - w] && !labels[p - w]) { labels[p - w] = id; q[qe++] = p - w; }
      if (y < h - 1 && !closed[p + w] && !labels[p + w]) { labels[p + w] = id; q[qe++] = p + w; }
    }
    info.push(c);
  }

  const minDim = 0.6 * ppm, minArea = (0.9 * ppm) ** 2;
  const keep = info.filter((c) => !c.border && c.area >= minArea && c.x1 - c.x0 >= minDim && c.y1 - c.y0 >= minDim
    && c.x0 >= box.x0 - sw && c.x1 <= box.x1 + sw && c.y0 >= box.y0 - sw && c.y1 <= box.y1 + sw);
  const keepIds = new Set(keep.map((c) => c.id));
  for (let i = 0; i < labels.length; i++) if (labels[i] && !keepIds.has(labels[i])) labels[i] = 0;

  // split each region into rectangles
  const comps: Detection["comps"] = [], raw: Rect[] = [];
  for (const c of keep) {
    const bw = c.x1 - c.x0 + 1, bh = c.y1 - c.y0 + 1, g = new Uint8Array(bw * bh);
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) g[y * bw + x] = labels[(c.y0 + y) * w + c.x0 + x] === c.id ? 1 : 0;
    let left = c.area; const rects: Rect[] = [];
    for (let k = 0; k < 8; k++) {
      const m = maxRect(g, bw, bh);
      if (m.area < Math.max(minArea * 0.6, c.area * 0.1) || m.w < minDim * 0.8 || m.h < minDim * 0.8) break;
      rects.push({ x: c.x0 + m.x, y: c.y0 + m.y, w: m.w, h: m.h });
      for (let y = m.y; y < m.y + m.h; y++) for (let x = m.x; x < m.x + m.w; x++) g[y * bw + x] = 0;
      left -= m.area; if (left < c.area * 0.08) break;
    }
    // merge neighbours that together make one rectangle (a hole or a door arc split them)
    let again = true;
    while (again) {
      again = false;
      outer: for (let a = 0; a < rects.length; a++) for (let b = a + 1; b < rects.length; b++) {
        const A = rects[a], B = rects[b], t = 4;
        const sameX = Math.abs(A.x - B.x) <= t && Math.abs(A.w - B.w) <= t, sameY = Math.abs(A.y - B.y) <= t && Math.abs(A.h - B.h) <= t;
        if (sameX && (B.y - (A.y + A.h) <= t && B.y >= A.y || A.y - (B.y + B.h) <= t && A.y >= B.y)) { const y0 = Math.min(A.y, B.y), y1 = Math.max(A.y + A.h, B.y + B.h); rects.splice(b, 1); rects[a] = { x: A.x, y: y0, w: A.w, h: y1 - y0 }; again = true; break outer; }
        if (sameY && (B.x - (A.x + A.w) <= t && B.x >= A.x || A.x - (B.x + B.w) <= t && A.x >= B.x)) { const x0 = Math.min(A.x, B.x), x1 = Math.max(A.x + A.w, B.x + B.w); rects.splice(b, 1); rects[a] = { x: x0, y: A.y, w: x1 - x0, h: A.h }; again = true; break outer; }
      }
    }
    comps.push({ id: c.id, rects }); raw.push(...rects);
  }
  const tiny = raw.filter((r) => (r.w * r.h) / (ppm * ppm) < 3.5).length;
  if (raw.length >= 3 && tiny / raw.length > 0.5) warnings.push("Many tiny rooms were found. This looks like a coloured render or photo, which can't be read reliably. Press Undo, then trace the rooms with “Draw rooms” (your plan stays underneath as a guide).");
  { // drop slivers: dimension strings, title-block cells, furniture outlines
    let dropped = 0;
    for (let i = raw.length - 1; i >= 0; i--) { const r = raw[i], a = (r.w * r.h) / (ppm * ppm), m = Math.min(r.w, r.h) / ppm; if (m < 1.0 || a < 2.4) { raw.splice(i, 1); dropped++; } }
    if (dropped) warnings.push(`${dropped} tiny shape${dropped === 1 ? "" : "s"} (smaller than a closet) ${dropped === 1 ? "was" : "were"} ignored.`);
  }
  if (!raw.length) warnings.push("No enclosed rooms were found. Try the other wall colour option, change the sensitivity, or draw the rooms by hand.");

  // → metres, inflate to wall centre-lines, snap shared edges
  const half = sw / 2, M = (v: number) => v / ppm;
  let rooms: Rect[] = raw.map((r) => ({ x: M(r.x - half - box.x0), y: M(r.y - half - box.y0), w: M(r.w + sw), h: M(r.h + sw) }));
  rooms = snapEdges(rooms, Math.max(0.16, M(sw * 1.8)));
  return { w, h, ppm, bx: box.x0, by: box.y0, wallPx: sw, mode, mask: closed, labels, comps, rooms, rawRects: raw, warnings };
}

/** Pull nearly-equal edges together so neighbouring rooms share exactly one wall line (5 cm grid). */
export function snapEdges(rooms: Rect[], tol: number): Rect[] {
  const snap = (vals: number[]) => {
    const sorted = [...new Set(vals.map((v) => +v.toFixed(4)))].sort((a, b) => a - b), map = new Map<number, number>();
    let grp: number[] = [];
    const flush = () => { if (!grp.length) return; const m = Math.round((grp.reduce((a, b) => a + b, 0) / grp.length) * 20) / 20; grp.forEach((g) => map.set(g, m)); grp = []; };
    for (const v of sorted) { if (grp.length && v - grp[grp.length - 1] > tol) flush(); grp.push(v); }
    flush(); return map;
  };
  const mx = snap(rooms.flatMap((r) => [r.x, r.x + r.w])), my = snap(rooms.flatMap((r) => [r.y, r.y + r.h]));
  return rooms.map((r) => { const x0 = mx.get(+r.x.toFixed(4))!, x1 = mx.get(+(r.x + r.w).toFixed(4))!, y0 = my.get(+r.y.toFixed(4))!, y1 = my.get(+(r.y + r.h).toFixed(4))!; return { x: x0, y: y0, w: Math.max(0.5, x1 - x0), h: Math.max(0.5, y1 - y0) }; });
}

/** "Smart room": the rectangle of enclosed free space under a click (image pixels), in metres. */
export function roomAtPixel(d: Detection, px: number, py: number): Rect | null {
  const x = Math.round(px), y = Math.round(py); if (x < 0 || y < 0 || x >= d.w || y >= d.h) return null;
  // search a small neighbourhood in case the click landed on a thin line
  let lab = 0; for (let r = 0; r <= 6 && !lab; r++) for (let dy = -r; dy <= r && !lab; dy++) for (let dx = -r; dx <= r; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < d.w && yy < d.h && d.labels[yy * d.w + xx]) { lab = d.labels[yy * d.w + xx]; break; } }
  const c = d.comps.find((k) => k.id === lab); if (!c || !c.rects.length) return null;
  const r = c.rects.find((k) => x >= k.x && x <= k.x + k.w && y >= k.y && y <= k.y + k.h) ?? c.rects[0];
  const half = d.wallPx / 2;
  const m = { x: (r.x - half - d.bx) / d.ppm, y: (r.y - half - d.by) / d.ppm, w: (r.w + d.wallPx) / d.ppm, h: (r.h + d.wallPx) / d.ppm };
  const qv = (v: number) => Math.round(v * 20) / 20;
  return { x: qv(m.x), y: qv(m.y), w: Math.max(0.5, qv(m.w)), h: Math.max(0.5, qv(m.h)) };
}

/* ---------- naming ---------- */
export type GuessKind = "living" | "dining" | "kitchen" | "store" | "bedroom" | "master" | "bath" | "ensuite" | "hall";
const KEYS: [RegExp, GuessKind][] = [
  [/en[\s-]?suite/i, "ensuite"], [/master|primary/i, "master"], [/bed|room\s*[0-9]|br\b/i, "bedroom"], [/kitchen|kitch/i, "kitchen"], [/dining|dinning|diner/i, "dining"],
  [/sitting|living|lounge|family/i, "living"], [/wc|toilet|bath|shower|sh\b|washroom|lav/i, "bath"], [/store|pantry|closet|wardrobe|laundry|utility|dress/i, "store"],
  [/corridor|hall|passage|lobby|foyer|entrance|porch/i, "hall"],
];
export const kindFromText = (t: string): GuessKind | null => { for (const [re, k] of KEYS) if (re.test(t)) return k; return null; };

/** Shape/size based first guess when no text could be read. Rooms are in metres. */
export function guessKinds(rooms: Rect[]): GuessKind[] {
  const area = rooms.map((r) => r.w * r.h), big = area.indexOf(Math.max(...area));
  return rooms.map((r, i) => {
    const a = area[i], long = Math.max(r.w, r.h) / Math.min(r.w, r.h);
    if (i === big && a > 14) return "living";
    if (long > 2.6 && Math.min(r.w, r.h) < 2.3) return "hall";
    if (a < 5) return "store";
    return "bedroom";
  });
}

/* ---------- seeded growth: rooms from printed labels ---------- */
export interface Seed { cx: number; cy: number; area?: number }   // cx, cy = fractions of the image; area in m²
export interface Seeded { w: number; h: number; ppm: number; bx: number; by: number; rects: (Rect | null)[] }

/** Grows a rectangle outward from each label until it meets a wall (thick stroke), a neighbour, or its printed area. */
export function seedRooms(src: Img, widthM: number, seeds: Seed[]): Seeded {
  const img = downscale(src, 900), w = img.width, h = img.height;
  const ink = wallMask(img, "dark", 0.5);
  const walls = morph(morph(ink, w, h, 1, false), w, h, 1, true);
  const box = planBox(walls, w, h), ppm = Math.max(1, (box.x1 - box.x0 + 1) / Math.max(1, widthM));
  const R: { x0: number; y0: number; x1: number; y1: number; on: boolean[] }[] = seeds.map((s) => { const cx = Math.round(s.cx * w), cy = Math.round(s.cy * h); return { x0: cx - 3, y0: cy - 3, x1: cx + 3, y1: cy + 3, on: [true, true, true, true] }; });
  const lim = (i: number) => (seeds[i].area ? seeds[i].area! * 1.08 : 45) * ppm * ppm;
  const wallHit = (x0: number, y0: number, x1: number, y1: number) => { let n = 0, t = 0; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { t++; if (x < 0 || y < 0 || x >= w || y >= h || walls[y * w + x]) n++; } return t === 0 || n / t > 0.12; };
  const overlap = (i: number, x0: number, y0: number, x1: number, y1: number) => R.some((o, j) => j !== i && x0 <= o.x1 + 1 && x1 >= o.x0 - 1 && y0 <= o.y1 + 1 && y1 >= o.y0 - 1);
  const maxIter = Math.round(14 * ppm);
  for (let it = 0; it < maxIter; it++) {
    let any = false;
    for (let i = 0; i < R.length; i++) {
      const r = R[i]; if (!r.on.some(Boolean)) continue;
      if ((r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1) >= lim(i)) { r.on = [false, false, false, false]; continue; }
      for (let d = 0; d < 4; d++) {
        if (!r.on[d]) continue;
        const nx0 = d === 0 ? r.x0 - 1 : r.x0, nx1 = d === 1 ? r.x1 + 1 : r.x1, ny0 = d === 2 ? r.y0 - 1 : r.y0, ny1 = d === 3 ? r.y1 + 1 : r.y1;
        // the new strip only
        const sx0 = d === 0 ? nx0 : r.x0, sx1 = d === 1 ? nx1 : r.x1, sy0 = d === 2 ? ny0 : r.y0, sy1 = d === 3 ? ny1 : r.y1;
        const sx0b = d === 1 ? nx1 : sx0, sx1b = d === 0 ? nx0 : sx1, sy0b = d === 3 ? ny1 : sy0, sy1b = d === 2 ? ny0 : sy1;
        if (wallHit(sx0b, sy0b, sx1b, sy1b) || overlap(i, nx0, ny0, nx1, ny1) || nx0 < box.x0 - 2 || nx1 > box.x1 + 2 || ny0 < box.y0 - 2 || ny1 > box.y1 + 2) { r.on[d] = false; continue; }
        r.x0 = nx0; r.x1 = nx1; r.y0 = ny0; r.y1 = ny1; any = true;
      }
    }
    if (!any) break;
  }
  const half = 0.1 * ppm; // grow to the wall centre-line
  const rects = R.map((r) => {
    const rw = (r.x1 - r.x0 + 1) / ppm, rh = (r.y1 - r.y0 + 1) / ppm;
    if (rw < 1.0 || rh < 1.0) return null;
    return { x: (r.x0 - half - box.x0) / ppm, y: (r.y0 - half - box.y0) / ppm, w: rw + 0.2, h: rh + 0.2 };
  });
  return { w, h, ppm, bx: box.x0, by: box.y0, rects };
}
