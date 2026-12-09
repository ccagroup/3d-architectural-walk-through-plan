"use client";
import { Canvas } from "@react-three/fiber";
import { Environment, OrbitControls, Lightformer } from "@react-three/drei";
import * as THREE from "three";
import type { Residence } from "@/data/schema";
import type { Finishes } from "@/data/materials";
import type { Item } from "@/lib/layout";
import House from "./House";

/** Top-down 3D cutaway: walls cut to 1.25 m, roof + ceilings removed, furniture visible. */
export default function Dollhouse({ res, finishes, items }: { res: Residence; finishes: Finishes; items: Item[] }) {
  const W = res.footprint.w, D = res.footprint.d;
  return (
    <Canvas shadows dpr={[1, 1.75]} camera={{ fov: 38, near: 0.1, far: 300, position: [W / 2 + 9, 24, D / 2 + 16] }} gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping }}>
      <color attach="background" args={["#EFECE5"]} />
      <hemisphereLight args={["#FFFFFF", "#CFC8B8", 0.9]} />
      <directionalLight position={[W / 2 - 10, 28, D / 2 + 12]} intensity={2.4} castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-16} shadow-camera-right={16} shadow-camera-top={16} shadow-camera-bottom={-16} shadow-bias={-0.0004} />
      <Environment resolution={128} frames={1}><Lightformer form="rect" intensity={2} position={[0, 8, 4]} scale={[24, 8, 1]} rotation-x={Math.PI / 2.4} /></Environment>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[W / 2, -0.02, D / 2]} receiveShadow><planeGeometry args={[80, 80]} /><meshStandardMaterial color="#E2DED3" roughness={1} /></mesh>
      <House res={res} finishes={finishes} items={items} cut lights={false} />
      <OrbitControls target={[W / 2, 0.4, D / 2]} enablePan={false} minDistance={10} maxDistance={48} maxPolarAngle={Math.PI / 2.05} />
    </Canvas>
  );
}
