"use client";
import { useMemo } from "react";
import * as THREE from "three";
import type { Residence } from "@/data/schema";
import { FLOOR_Y, TOP } from "@/lib/build";
import { Box, Cyl } from "./prims";
import type { Mats } from "./useMats";
import type { Handlers } from "@/lib/selection";

type V3 = [number, number, number];

function mesh(tris: V3[][]) {
  const pos: number[] = [];
  for (const q of tris) { const t = q.length === 4 ? [q[0], q[1], q[2], q[0], q[2], q[3]] : q; for (const v of t) pos.push(...v); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
}

function hipGeometry(x0: number, x1: number, z0: number, z1: number, y: number, pitch: number) {
  const a = x1 - x0, b = z1 - z0, t = Math.tan((pitch * Math.PI) / 180);
  const A: V3 = [x0, y, z0], B: V3 = [x1, y, z0], C: V3 = [x1, y, z1], Dd: V3 = [x0, y, z1];
  if (a >= b) {
    const rh = (b / 2) * t, zc = (z0 + z1) / 2, R1: V3 = [x0 + b / 2, y + rh, zc], R2: V3 = [x1 - b / 2, y + rh, zc];
    return mesh([[A, B, R2, R1], [Dd, R1, R2, C], [A, R1, Dd], [B, C, R2]]);
  }
  const rh = (a / 2) * t, xc = (x0 + x1) / 2, R1: V3 = [xc, y + rh, z0 + a / 2], R2: V3 = [xc, y + rh, z1 - a / 2];
  return mesh([[A, R1, R2, Dd], [B, C, R2, R1], [A, B, R1], [Dd, R2, C]]);
}

export default function Roof({ res, mats, cut, h }: { res: Residence; mats: Mats; cut: boolean; h: Handlers }) {
  const W = res.footprint.w, D = res.footprint.d, ro = res.roof, ov = ro.overhang, pr = res.porch;
  const entry = res.openings.find((o) => o.kind === "entry")!;
  const geo = useMemo(() => {
    if (ro.type !== "hip") return null;
    const wl = ro.wings?.length ? ro.wings : [{ x: 0, y: 0, w: W, d: D }];
    const hips = wl.map((k, i) => hipGeometry(k.x - ov, k.x + k.w + ov, k.y - ov, k.y + k.d + ov, TOP + i * 0.0, ro.pitchDeg ?? 24));
    let gable: THREE.BufferGeometry | null = null, face: THREE.BufferGeometry | null = null;
    if (ro.frontGable) {
      const { x, w } = ro.frontGable, t = Math.tan(((ro.pitchDeg ?? 24) * Math.PI) / 180), gh = (w / 2) * t;
      const z0 = D - 3.2, z1 = D + pr.d + 0.55, xc = x + w / 2, y = TOP;
      gable = mesh([[[x, y, z0], [xc, y + gh, z0], [xc, y + gh, z1], [x, y, z1]], [[xc, y + gh, z0], [x + w, y, z0], [x + w, y, z1], [xc, y + gh, z1]]]);
      face = mesh([[[x - 0.0, y, z1], [x + w, y, z1], [xc, y + gh, z1]]]);
    }
    return { hips, gable, face };
  }, [ro, W, D, ov, pr.d]);

  if (cut) return <Porch res={res} mats={mats} cut h={h} />;
  return (
    <group>
      {geo?.hips.map((g, i) => <mesh key={i} geometry={g} material={mats.roof} castShadow receiveShadow {...h({ kind: "roof" })} />)}
      {geo?.gable && <mesh geometry={geo.gable} material={mats.roof} castShadow receiveShadow {...h({ kind: "roof" })} />}
      {geo?.face && <mesh geometry={geo.face} material={res.exterior.accent ? mats.accent : mats.facade} castShadow />}
      {ro.type === "flat" && <group {...h({ kind: "roof" })}><FlatRoof res={res} mats={mats} entryX={entry.x} /></group>}
      <Porch res={res} mats={mats} cut={false} h={h} />
    </group>
  );
}

function FlatRoof({ res, mats, entryX }: { res: Residence; mats: Mats; entryX: number }) {
  const W = res.footprint.w, D = res.footprint.d, ov = res.roof.overhang, ph = res.roof.parapet ?? 0.9, t = 0.2;
  const y = TOP + 0.12;
  const L = W + 2 * ov, Dd = D + 2 * ov, cx = W / 2, cz = D / 2;
  return (
    <group>
      <Box p={[cx, TOP + 0.1, cz]} s={[L, 0.2, Dd]} m={mats.trim} />
      <Box p={[cx, y + ph / 2 + 0.1, -ov + t / 2]} s={[L, ph, t]} m={mats.facade} />
      <Box p={[cx, y + ph / 2 + 0.1, D + ov - t / 2]} s={[L, ph, t]} m={mats.facade} />
      <Box p={[-ov + t / 2, y + ph / 2 + 0.1, cz]} s={[t, ph, Dd - 2 * t]} m={mats.facade} />
      <Box p={[W + ov - t / 2, y + ph / 2 + 0.1, cz]} s={[t, ph, Dd - 2 * t]} m={mats.facade} />
      <Box p={[cx, y + ph + 0.14, -ov + t / 2]} s={[L + 0.1, 0.06, t + 0.1]} m={mats.trim} />
      <Box p={[cx, y + ph + 0.14, D + ov - t / 2]} s={[L + 0.1, 0.06, t + 0.1]} m={mats.trim} />
      {res.roof.pergola && (
        <group>
          {[[2.2, 2.4], [W - 2.2, 2.4], [2.2, D - 2.4], [W - 2.2, D - 2.4]].map(([px, pz], i) => <Box key={i} p={[px, TOP + 0.2 + 1.2, pz]} s={[0.08, 2.4, 0.08]} m={mats.steel} />)}
          {[2.4, D - 2.4].map((pz, i) => <Box key={"b" + i} p={[cx, TOP + 0.2 + 2.4, pz]} s={[W - 4.4, 0.08, 0.08]} m={mats.steel} />)}
          {Array.from({ length: 9 }, (_, i) => <Box key={"r" + i} p={[2.2 + ((W - 4.4) * i) / 8, TOP + 0.2 + 2.46, cz]} s={[0.05, 0.05, D - 4.4]} m={mats.steel} />)}
        </group>
      )}
      <Box p={[entryX, TOP + 0.45, D + ov + 0.2]} s={[0.1, 0.1, 0.1]} m={mats.trim} cast={false} />
    </group>
  );
}

function Porch({ res, mats, cut, h }: { res: Residence; mats: Mats; cut: boolean; h: Handlers }) {
  const pr = res.porch, x0 = pr.x, x1 = pr.x + pr.w, z0 = pr.y, z1 = pr.y + pr.d, cx = pr.x + pr.w / 2, ts = 0.3, rise = FLOOR_Y / pr.steps;
  const steel = pr.columnStyle === "steel";
  return (
    <group>
      <Box p={[cx, FLOOR_Y / 2, (z0 + z1) / 2]} s={[pr.w, FLOOR_Y, pr.d]} m={mats.stone} />
      {Array.from({ length: pr.steps - 1 }, (_, i) => (
        <Box key={i} p={[cx, (rise * (pr.steps - 1 - i)) / 2, z1 + ts * (i + 0.5)]} s={[pr.w + 0.3 * 0, rise * (pr.steps - 1 - i), ts]} m={i % 2 ? mats.stone : mats.plinth} />
      ))}
      {!cut && pr.canopy && (
        <group {...h({ kind: "trim" })}>
          <Box p={[cx, TOP + 0.08, (z0 - 0.1 + z1 + 0.5) / 2]} s={[pr.w + 0.5, 0.18, pr.d + 0.6]} m={steel ? mats.black : mats.trim} />
          {!steel && <Box p={[cx, TOP - 0.16, z1 + 0.35]} s={[pr.w + 0.3, 0.32, 0.22]} m={res.exterior.accent ? mats.accent : mats.trim} />}
          <mesh position={[cx, TOP - 0.004, (z0 + z1 + 0.5) / 2]} rotation={[Math.PI / 2, 0, 0]} material={mats.ceiling}><planeGeometry args={[pr.w + 0.5, pr.d + 0.5]} /></mesh>
        </group>
      )}
      {!cut && pr.columns.map(([px, pz], i) => steel
        ? <Box key={i} p={[px, (FLOOR_Y + TOP) / 2, pz]} s={[0.1, TOP - FLOOR_Y, 0.1]} m={mats.black} />
        : <group key={i} {...h({ kind: "trim" })}>
            <Cyl p={[px, FLOOR_Y + 0.12, pz]} r={0.26} h={0.24} m={mats.plinth} seg={24} />
            <Cyl p={[px, (FLOOR_Y + TOP) / 2, pz]} r={[0.16, 0.18]} h={TOP - FLOOR_Y} m={res.exterior.accent ? mats.accent : mats.trim} seg={24} />
            <Cyl p={[px, TOP - 0.1, pz]} r={0.26} h={0.2} m={mats.trim} seg={24} />
          </group>)}
    </group>
  );
}
