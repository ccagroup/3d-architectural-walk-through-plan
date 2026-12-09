"use client";
import type * as THREE from "three";
type V3 = [number, number, number];
export function Box({ p, s, m, r, cast = true, recv = true }: { p: V3; s: V3; m: THREE.Material | THREE.Material[]; r?: V3; cast?: boolean; recv?: boolean }) {
  return <mesh position={p} rotation={r} material={m} castShadow={cast} receiveShadow={recv}><boxGeometry args={s} /></mesh>;
}
export function Cyl({ p, r, h, m, seg = 20, cast = true }: { p: V3; r: number | [number, number]; h: number; m: THREE.Material; seg?: number; cast?: boolean }) {
  const [rt, rb] = typeof r === "number" ? [r, r] : r;
  return <mesh position={p} material={m} castShadow={cast} receiveShadow><cylinderGeometry args={[rt, rb, h, seg]} /></mesh>;
}
