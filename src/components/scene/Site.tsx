"use client";
import { useMemo } from "react";
import * as THREE from "three";
import { Environment, Lightformer, Sky } from "@react-three/drei";
import type { Residence } from "@/data/schema";
import { groundTexture, pavingTexture } from "@/lib/textures";
import { Box, Cyl } from "./prims";

export default function Site({ res, sunShadows = true, lite = false }: { res: Residence; sunShadows?: boolean; lite?: boolean }) {
  const W = res.footprint.w, D = res.footprint.d, pr = res.porch;
  const entry = res.openings.find((o) => o.kind === "entry")!, ex = entry.x;
  const lx0 = W / 2 - res.lot.w / 2, lx1 = W / 2 + res.lot.w / 2, zB = -3, zF = -3 + res.lot.d;
  const grass = useMemo(() => { const t = groundTexture("grass").clone(); t.repeat.set(70, 70); t.needsUpdate = true; return new THREE.MeshStandardMaterial({ map: t, roughness: 1 }); }, []);
  const road = useMemo(() => { const t = groundTexture("road").clone(); t.repeat.set(40, 3); t.needsUpdate = true; return new THREE.MeshStandardMaterial({ map: t, roughness: 0.95 }); }, []);
  const paveW = 11, paveZ0 = pr.y + pr.d + 0.9, paveZ1 = zF - 0.3;
  const pave = useMemo(() => { const t = pavingTexture(res.exterior.paving).clone(); t.repeat.set(paveW / 1.76, (paveZ1 - paveZ0) / 1.76); t.needsUpdate = true; return new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 }); }, [res, paveZ0, paveZ1]);
  const wallMat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#E6E0D2", roughness: 0.95 }), []);
  const cap = useMemo(() => new THREE.MeshStandardMaterial({ color: "#CFC8B8", roughness: 0.8 }), []);
  const trunk = useMemo(() => new THREE.MeshStandardMaterial({ color: "#6B5440", roughness: 1 }), []);
  const leaf = useMemo(() => new THREE.MeshStandardMaterial({ color: "#56713F", roughness: 0.95 }), []);
  const leaf2 = useMemo(() => new THREE.MeshStandardMaterial({ color: "#6B8A4C", roughness: 0.95 }), []);

  const trees = useMemo(() => {
    const out: [number, number, number][] = [];
    for (let z = zB + 2; z < zF - 3; z += 5.5) { out.push([lx0 + 1.3, z, 1 + ((z * 7) % 3) * 0.15]); out.push([lx1 - 1.3, z + 2.2, 0.9 + ((z * 5) % 3) * 0.15]); }
    return out;
  }, [lx0, lx1, zB, zF]);
  const shrubs: number[] = []; for (let x = 0.8; x < W; x += 1.7) if (x < pr.x - 0.5 || x > pr.x + pr.w + 0.5) shrubs.push(x);

  const sun: [number, number, number] = [W / 2 - 14, 26, D / 2 + 30];
  return (
    <group>
      <Sky distance={4500} sunPosition={[-0.45, 0.62, 0.8]} turbidity={3.2} rayleigh={1.1} mieCoefficient={0.004} mieDirectionalG={0.8} />
      <Environment resolution={lite ? 128 : 256} frames={1} background={false}>
        <Lightformer form="rect" intensity={1.5} position={[0, 8, 6]} scale={[30, 8, 1]} rotation-x={Math.PI / 2.4} color="#FFF6E5" />
        <Lightformer form="rect" intensity={0.7} position={[-12, 3, 0]} scale={[12, 6, 1]} rotation-y={Math.PI / 2} color="#BFD8EE" />
        <Lightformer form="rect" intensity={0.6} position={[12, 3, 4]} scale={[12, 6, 1]} rotation-y={-Math.PI / 2} color="#FFFFFF" />
      </Environment>
      <hemisphereLight args={["#DCE9F5", "#8A7A62", lite ? 0.55 : 0.3]} />
      <directionalLight
        position={sun} target-position={[W / 2, 0, D / 2]} intensity={3.4} color="#FFF1DA" castShadow={sunShadows}
        shadow-mapSize={lite ? [1536, 1536] : [4096, 4096]} shadow-camera-left={-24} shadow-camera-right={24} shadow-camera-top={24} shadow-camera-bottom={-24}
        shadow-camera-near={1} shadow-camera-far={90} shadow-bias={-0.0003} shadow-normalBias={0.04}
      />
      <fog attach="fog" args={["#DCE6EC", 55, 260]} />

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[W / 2, -0.02, D / 2]} material={grass} receiveShadow><planeGeometry args={[400, 400]} /></mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[ex, 0.01, (paveZ0 + paveZ1) / 2]} material={pave} receiveShadow><planeGeometry args={[paveW, paveZ1 - paveZ0]} /></mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[W / 2, 0.012, zF + 4.5]} material={road} receiveShadow><planeGeometry args={[400, 9]} /></mesh>

      {/* boundary wall */}
      <Box p={[(lx0 + lx1) / 2, 0.9, zB]} s={[lx1 - lx0, 1.8, 0.22]} m={wallMat} />
      <Box p={[lx0, 0.9, (zB + zF) / 2]} s={[0.22, 1.8, zF - zB]} m={wallMat} />
      <Box p={[lx1, 0.9, (zB + zF) / 2]} s={[0.22, 1.8, zF - zB]} m={wallMat} />
      <Box p={[(lx0 + ex - 3.5) / 2, 0.3, zF]} s={[ex - 3.5 - lx0, 0.6, 0.22]} m={wallMat} />
      <Box p={[(lx1 + ex + 3.5) / 2, 0.3, zF]} s={[lx1 - ex - 3.5, 0.6, 0.22]} m={wallMat} />
      {[-3.5, 3.5].map((dx) => <group key={dx}><Box p={[ex + dx, 0.95, zF]} s={[0.5, 1.9, 0.5]} m={wallMat} /><Box p={[ex + dx, 1.94, zF]} s={[0.62, 0.08, 0.62]} m={cap} /></group>)}

      {trees.map(([x, z, s], i) => (
        <group key={i} position={[x, 0, z]} scale={s}>
          <Cyl p={[0, 1.2, 0]} r={[0.1, 0.16]} h={2.4} m={trunk} seg={8} />
          <mesh position={[0, 3.3, 0]} material={leaf} castShadow><icosahedronGeometry args={[1.5, 1]} /></mesh>
          <mesh position={[0.5, 4.0, 0.2]} material={leaf2} castShadow><icosahedronGeometry args={[1.0, 1]} /></mesh>
        </group>
      ))}
      {shrubs.map((x, i) => <mesh key={i} position={[x, 0.3, D + 0.65]} material={i % 2 ? leaf : leaf2} castShadow><icosahedronGeometry args={[0.38, 1]} /></mesh>)}
    </group>
  );
}
