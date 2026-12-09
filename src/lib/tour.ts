import * as THREE from "three";
import type { Residence, Vec3 } from "@/data/schema";
import { EYE_Y, doorGraph, roomAt, route } from "./build";
import { layoutHouse, focusFor, type Item } from "./layout";

export interface StopMeta { id: string; label: string; pill: boolean; at: number; callout?: { title: string; detail: string } }
export interface Tour { items: Item[]; stops: StopMeta[]; length: number; n: number; pos: Float32Array; dir: Float32Array }

const N = 3000;
const smooth = (x: number) => x * x * (3 - 2 * x);

/** Generates a continuous first-person route from the street, through the door, to each stop room. */
export function buildTour(r: Residence): Tour {
  const entry = r.openings.find((o) => o.kind === "entry")!;
  const ex = entry.x, D = entry.y, pd = r.porch.d, lotFront = -3 + r.lot.d;
  const pts: Vec3[] = []; const looks: (Vec3 | null)[] = [];
  const push = (p: Vec3, look: Vec3 | null = null) => { pts.push(p); looks.push(look); return pts.length - 1; };
  const defs: { idx: number; meta: Omit<StopMeta, "at">; room?: string }[] = [];
  const face: Vec3 = [ex, 2.4, D];

  defs.push({ idx: push([ex - 5, 3.5, lotFront + 5], face), meta: { id: "exterior", label: "Exterior", pill: true, callout: r.tour.intro } });
  push([ex - 2.2, 2.5, D + pd + 11], face); push([ex - 0.5, 1.95, D + pd + 6], face);
  push([ex, 1.65, D + pd + 3.4], [ex, 2.2, D]);
  defs.push({ idx: push([ex, 1.65, D + pd + 1.6], [ex, 2.1, D - 1]), meta: { id: "porch", label: "Porch", pill: false, callout: r.tour.porch } });
  push([ex, 1.9, D + pd + 0.45], [ex, 2.1, D - 2]);
  push([ex, EYE_Y, D + pd - 0.3]); push([ex, EYE_Y, D + 0.6]); push([ex, EYE_Y, D]); push([ex, EYE_Y, D - 0.7]);

  const graph = doorGraph(r);
  let cur = roomAt(r, ex, D - 0.4)!;
  let arrive: [number, number] = [0, -1]; let doorPt: [number, number] = [ex, D];
  const stands: { idx: number; room: string; dir: [number, number]; xz: [number, number]; look?: [number, number] }[] = [];
  for (const st of r.tour.stops) {
    const target = r.rooms.find((m) => m.id === st.room)!;
    if (target.id !== cur.id) {
      for (const s of route(graph, cur.id, target.id)) {
        const { o, dir } = s;
        push([o.x - dir[0] * 0.8, EYE_Y, o.y - dir[1] * 0.8]); push([o.x, EYE_Y, o.y]); push([o.x + dir[0] * 0.8, EYE_Y, o.y + dir[1] * 0.8]);
        arrive = dir; doorPt = [o.x, o.y]; cur = r.rooms.find((m) => m.id === s.to)!;
      }
    }
    const lat: [number, number] = [-arrive[1], arrive[0]];
    const cx = cur.x + cur.w / 2, cz = cur.y + cur.d / 2;
    const side = Math.sign((cx - doorPt[0]) * lat[0] + (cz - doorPt[1]) * lat[1]) || 1;
    let sx = doorPt[0] + arrive[0] * 1.25 + lat[0] * 0.4 * side, sz = doorPt[1] + arrive[1] * 1.25 + lat[1] * 0.4 * side;
    sx = Math.min(Math.max(sx, cur.x + 0.6), cur.x + cur.w - 0.6); sz = Math.min(Math.max(sz, cur.y + 0.6), cur.y + cur.d - 0.6);
    for (const v of st.via ?? []) push([v[0], EYE_Y, v[1]]);
    if (st.at) { sx = st.at[0]; sz = st.at[1]; }
    const idx = push([sx, EYE_Y, sz]);
    stands.push({ idx, room: cur.id, dir: arrive, xz: [sx, sz], look: st.look });
    defs.push({ idx, room: st.room, meta: { id: st.room, label: st.pill ?? st.room, pill: !!st.pill, callout: st.callout } });
  }

  // furniture avoids the walking line
  const samples: [number, number][] = [];
  for (let i = 4; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1]; const L = Math.hypot(b[0] - a[0], b[2] - a[2]); for (let t = 0; t < L; t += 0.25) samples.push([a[0] + ((b[0] - a[0]) * t) / L, a[2] + ((b[2] - a[2]) * t) / L]); }
  const items = layoutHouse(r, samples);
  for (const s of stands) { const room = r.rooms.find((m) => m.id === s.room)!; looks[s.idx] = s.look ? [s.look[0], 1.4, s.look[1]] : focusFor(r, items, room, s.xz, s.dir); }

  // spline -> arc-length table
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, "centripetal");
  const per = 40, M = (pts.length - 1) * per;
  const raw: THREE.Vector3[] = []; const cum = [0];
  for (let k = 0; k <= M; k++) { raw.push(curve.getPoint(k / M)); if (k) cum.push(cum[k - 1] + raw[k].distanceTo(raw[k - 1])); }
  const total = cum[M];
  const pos = new Float32Array(N * 3), dir = new Float32Array(N * 3), fidx: number[] = [];
  let k = 0;
  for (let j = 0; j < N; j++) {
    const s = (j / (N - 1)) * total; while (k < M - 1 && cum[k + 1] < s) k++;
    const fr = (s - cum[k]) / Math.max(1e-6, cum[k + 1] - cum[k]); const p = raw[k].clone().lerp(raw[Math.min(M, k + 1)], fr);
    pos.set([p.x, p.y, p.z], j * 3); fidx.push(((k + fr) / M) * (pts.length - 1));
  }
  for (let j = 0; j < N; j++) {
    const a = Math.max(0, j - 3), b = Math.min(N - 1, j + 3);
    let tx = pos[b * 3] - pos[a * 3], tz = pos[b * 3 + 2] - pos[a * 3 + 2]; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
    const f = fidx[j], i = Math.min(pts.length - 2, Math.floor(f)), fr = smooth(f - i);
    const la = looks[i], lb = looks[i + 1];
    const wa = la ? 1 : 0, wb = lb ? 1 : 0, w = wa + (wb - wa) * fr;
    const tgt = la && lb ? [la[0] + (lb[0] - la[0]) * fr, la[1] + (lb[1] - la[1]) * fr, la[2] + (lb[2] - la[2]) * fr] : (la ?? lb ?? [0, 0, 0]);
    let dx = tx, dy = 0, dz = tz;
    if (w > 0) {
      let vx = tgt[0] - pos[j * 3], vy = tgt[1] - pos[j * 3 + 1], vz = tgt[2] - pos[j * 3 + 2]; const vl = Math.hypot(vx, vy, vz) || 1; vx /= vl; vy /= vl; vz /= vl;
      dx = tx + (vx - tx) * w; dy = vy * w; dz = tz + (vz - tz) * w;
    }
    const dl = Math.hypot(dx, dy, dz) || 1; dir.set([dx / dl, dy / dl, dz / dl], j * 3);
  }
  const stops: StopMeta[] = defs.map((d) => ({ ...d.meta, at: cum[d.idx * per] / total }));
  return { items, stops, length: total, n: N, pos, dir };
}
