"use client";
import { useRef, type MutableRefObject } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import type * as THREE from "three";
import type { Tour } from "@/lib/tour";

export interface LookState { yaw: number; pitch: number; dragging: boolean }

/** Moves the eye along the pre-computed route as `progress` (0..1) changes, plus free-look offsets from dragging. */
export default function CameraRig({ tour, progress, look }: { tour: Tour; progress: MutableRefObject<number>; look: MutableRefObject<LookState> }) {
  const { camera, size } = useThree();
  const fovRef = useRef(0);
  const sm = useRef(progress.current), last = useRef(progress.current);
  useFrame((_, dt) => {
    sm.current += (progress.current - sm.current) * (1 - Math.exp(-Math.min(dt, 0.1) * 5));
    const u = Math.min(1, Math.max(0, sm.current)), f = u * (tour.n - 1), i = Math.floor(f), j = Math.min(tour.n - 1, i + 1), t = f - i;
    const P = tour.pos, Dv = tour.dir;
    const px = P[i * 3] + (P[j * 3] - P[i * 3]) * t, py = P[i * 3 + 1] + (P[j * 3 + 1] - P[i * 3 + 1]) * t, pz = P[i * 3 + 2] + (P[j * 3 + 2] - P[i * 3 + 2]) * t;
    let dx = Dv[i * 3] + (Dv[j * 3] - Dv[i * 3]) * t, dy = Dv[i * 3 + 1] + (Dv[j * 3 + 1] - Dv[i * 3 + 1]) * t, dz = Dv[i * 3 + 2] + (Dv[j * 3 + 2] - Dv[i * 3 + 2]) * t;
    const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
    const moving = Math.abs(sm.current - last.current) > 2e-5; last.current = sm.current;
    const L = look.current;
    if (moving && !L.dragging) { const k = Math.exp(-Math.min(dt, 0.1) * 1.4); L.yaw *= k; L.pitch *= k; }
    // portrait phones see a very narrow slice at fov 70, so widen the vertical fov as the screen gets taller
    const asp = size.width / Math.max(1, size.height), fov = asp >= 1.2 ? 70 : Math.min(98, 70 + (1.2 - asp) * 38);
    if (Math.abs(fov - fovRef.current) > 0.05) { fovRef.current = fov; (camera as THREE.PerspectiveCamera).fov = fov; camera.updateProjectionMatrix(); }
    camera.rotation.order = "YXZ";
    camera.position.set(px, py, pz);
    camera.rotation.set(Math.asin(Math.max(-1, Math.min(1, dy))) + L.pitch, Math.atan2(-dx, -dz) + L.yaw, 0);
  });
  return null;
}
