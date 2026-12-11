"use client";
import { useState, type MutableRefObject } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { isTouch } from "@/lib/perf";
import * as THREE from "three";
import type { Residence } from "@/data/schema";
import type { Finishes } from "@/data/materials";
import type { Tour } from "@/lib/tour";
import House from "./House";
import Site from "./Site";
import CameraRig, { type LookState } from "./CameraRig";
import type { Scope, Target } from "@/lib/selection";

/** Watches the frame rate on phones and quietly lowers the render resolution if it stays under ~38 fps. */
function Adaptive({ min }: { min: number }) {
  const setDpr = useThree((st) => st.setDpr), gl = useThree((st) => st.gl);
  const acc = useState(() => ({ t: 0, n: 0, dpr: Math.min(gl.getPixelRatio(), 1.25), warm: 0 }))[0];
  useFrame((_, dt) => {
    if (dt > 0.5) return;                                 // tab switch / hitch
    acc.warm += dt; if (acc.warm < 2) return;             // let shaders compile first
    acc.t += dt; acc.n++;
    if (acc.t >= 1.5) {
      const fps = acc.n / acc.t; acc.t = 0; acc.n = 0;
      if (fps < 38 && acc.dpr > min) { acc.dpr = Math.max(min, +(acc.dpr - 0.15).toFixed(2)); setDpr(acc.dpr); }
    }
  });
  return null;
}

export default function Scene({ res, finishes, tour, progress, look, paused, selection, scope, onSelect, onHover }: { res: Residence; finishes: Finishes; tour: Tour; progress: MutableRefObject<number>; look: MutableRefObject<LookState>; paused: boolean; selection: Target | null; scope: Scope; onSelect: (t: Target | null) => void; onHover: (t: Target | null) => void }) {
  const [lite] = useState(isTouch);
  return (
    <Canvas
      shadows={{ type: lite ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap }} dpr={lite ? [0.7, 1.25] : [1, 1.75]} frameloop={paused ? "never" : "always"}
      camera={{ fov: 70, near: 0.05, far: lite ? 400 : 700, position: [0, 3, 30] }}
      gl={{ antialias: !lite, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 0.95, powerPreference: "high-performance" }}
    >
      {lite && <Adaptive min={0.7} />}
      <color attach="background" args={["#DCE6EC"]} />
      <Site res={res} lite={lite} />
      <House res={res} finishes={finishes} items={tour.items} selection={selection} scope={scope} onSelect={onSelect} onHover={onHover} />
      <CameraRig tour={tour} progress={progress} look={look} />
    </Canvas>
  );
}
