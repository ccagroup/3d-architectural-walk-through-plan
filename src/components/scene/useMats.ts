"use client";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import type { Residence } from "@/data/schema";
import { CABINET_FINISHES, WALL_FINISHES, facadeColor, pick, roofColor, roomFinish, trimColor, wallFinish, type Finishes, type Swatch } from "@/data/materials";
import { grainTexture, noiseBump } from "@/lib/textures";

const std = (color: string, rough = 0.8, metal = 0, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra });

export type WallSet = Record<"N" | "S" | "E" | "W", THREE.MeshStandardMaterial>;
export interface RoomMat { walls: WallSet; cabinet: THREE.MeshStandardMaterial }
export function useMats(res: Residence, f: Finishes) {
  const m = useMemo(() => {
    const e = res.exterior;
    const rooms = new Map<string, RoomMat>();
    const wm = () => std("#EEE", 0.9, 0, { bumpMap: noiseBump(), bumpScale: 0.4 });
    for (const r of res.rooms) rooms.set(r.id, { walls: { N: wm(), S: wm(), E: wm(), W: wm() }, cabinet: std("#ECEAE4", 0.6) });
    return {
      rooms,
      wall: std("#EEE", 0.9, 0, { bumpMap: noiseBump(), bumpScale: 0.4 }),
      facade: std(e.wall, 0.92, 0, { bumpMap: noiseBump(), bumpScale: 0.5 }),
      accent: std(e.accent ?? e.wall, 0.9),
      plinth: std(e.plinth, 0.85),
      trim: std(e.trim, 0.7),
      roof: std(res.roof.color, 0.55, 0.25, { side: THREE.DoubleSide, bumpMap: noiseBump(), bumpScale: 0.3 }),
      frame: std(e.windowFrame, 0.5, 0.3),
      glass: new THREE.MeshPhysicalMaterial({ color: "#CFE3EC", roughness: 0.03, metalness: 0, transparent: true, opacity: 0.22, envMapIntensity: 1.6, depthWrite: false, side: THREE.DoubleSide }),
      entryDoor: std(e.doorColor, 0.45, 0.1),
      door: std(e.interiorDoor ?? "#8A4B2A", 0.5),
      ceiling: std("#F6F4F0", 0.95, 0, { emissive: "#F3EFE8", emissiveIntensity: 0.32 }),
      base: std("#F4F2EE", 0.6),
      cabinet: std("#ECEAE4", 0.6),
      counter: std("#26272A", 0.35, 0.05),
      panel: std("#6E7276", 0.6),
      fabric: std("#B9AE9F", 0.95), fabricDark: std("#8C8479", 0.95), linen: std("#F2EFE9", 0.95), rug: std("#D9D0C0", 1),
      wood: std("#9C8466", 0.6), stone: std("#D8CDB8", 0.5), black: std("#1E1F21", 0.4, 0.2), steel: std("#B5B8BB", 0.3, 0.85),
      plantG: std("#5E7A4C", 0.9), pot: std("#8C7A66", 0.8), ceramic: std("#F8F8F6", 0.2), tvScreen: std("#0B0C0E", 0.2, 0.3),
      curtain: std("#C8BFB2", 1, 0, { side: THREE.DoubleSide }),
      sheer: new THREE.MeshStandardMaterial({ color: "#FFFFFF", roughness: 1, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }),
      light: new THREE.MeshStandardMaterial({ color: "#FFF4DC", emissive: "#FFE2A8", emissiveIntensity: 2.2 }),
      grass: std("#7C8F5E", 1), paving: std(e.paving, 0.9), mirror: std("#DCE7EA", 0.05, 0.9),
      brass: std("#9A7B56", 0.35, 0.9),
    };
  }, [res]);

  useEffect(() => {
    const paintWall = (mat: THREE.MeshStandardMaterial, w: Swatch) => { mat.color.set(w.color); mat.roughness = w.rough ?? 0.9; mat.bumpScale = (w.bump ?? 0.3) * 1.2; mat.needsUpdate = true; };
    const paintCab = (mat: THREE.MeshStandardMaterial, c: Swatch) => { mat.color.set(c.color); mat.roughness = c.rough ?? 0.6; mat.map = c.tex ? grainTexture(c.color) : null; mat.needsUpdate = true; };
    paintWall(m.wall, pick(WALL_FINISHES, f.wall)); paintCab(m.cabinet, pick(CABINET_FINISHES, f.cabinet));
    for (const [id, rm] of m.rooms) { for (const sd of ["N", "S", "E", "W"] as const) paintWall(rm.walls[sd], pick(WALL_FINISHES, wallFinish(f, id, sd))); paintCab(rm.cabinet, pick(CABINET_FINISHES, roomFinish(f, id, "cabinet"))); }
    m.facade.color.set(facadeColor(res, f));
    m.roof.color.set(roofColor(res, f)); m.trim.color.set(trimColor(res, f));
  }, [m, f, res]);
  return m;
}
export type Mats = ReturnType<typeof useMats>;
