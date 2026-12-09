"use client";
import type { MutableRefObject } from "react";
import { Canvas } from "@react-three/fiber";
import * as THREE from "three";
import type { Residence } from "@/data/schema";
import type { Finishes } from "@/data/materials";
import type { Tour } from "@/lib/tour";
import House from "./House";
import Site from "./Site";
import CameraRig, { type LookState } from "./CameraRig";
import type { Scope, Target } from "@/lib/selection";

export default function Scene({ res, finishes, tour, progress, look, paused, selection, scope, onSelect, onHover }: { res: Residence; finishes: Finishes; tour: Tour; progress: MutableRefObject<number>; look: MutableRefObject<LookState>; paused: boolean; selection: Target | null; scope: Scope; onSelect: (t: Target | null) => void; onHover: (t: Target | null) => void }) {
  return (
    <Canvas
      shadows={{ type: THREE.PCFSoftShadowMap }} dpr={[1, 1.75]} frameloop={paused ? "never" : "always"}
      camera={{ fov: 70, near: 0.05, far: 700, position: [0, 3, 30] }}
      gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 0.95, powerPreference: "high-performance" }}
    >
      <color attach="background" args={["#DCE6EC"]} />
      <Site res={res} />
      <House res={res} finishes={finishes} items={tour.items} selection={selection} scope={scope} onSelect={onSelect} onHover={onHover} />
      <CameraRig tour={tour} progress={progress} look={look} />
    </Canvas>
  );
}
