"use client";
import * as THREE from "three";

/** Procedural PBR-style textures drawn on <canvas> (no image files needed). One tile = TILE_M metres. */
export const TILE_M = 2.4;
const cache = new Map<string, THREE.CanvasTexture>();

function rng(seed: number) {
  let a = seed;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function shade(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16); const c = (v: number) => Math.max(0, Math.min(255, Math.round(v + amt)));
  return `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`;
}
function make(size: number, seed: number, draw: (g: CanvasRenderingContext2D, r: () => number, s: number) => void, srgb = true) {
  const c = document.createElement("canvas"); c.width = c.height = size;
  const g = c.getContext("2d")!; draw(g, rng(seed), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function planks(g: CanvasRenderingContext2D, r: () => number, s: number, base: string, cols: number, segLen: number, vary: number) {
  const pw = s / cols;
  for (let c = 0; c < cols; c++) {
    let y = -r() * segLen;
    while (y < s) {
      g.fillStyle = shade(base, (r() - 0.5) * vary); g.fillRect(c * pw, y, pw, segLen);
      for (let k = 0; k < 16; k++) { g.strokeStyle = `rgba(60,40,20,${0.03 + r() * 0.07})`; g.lineWidth = 0.6 + r(); const x = c * pw + r() * pw; g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + (r() - 0.5) * 8, y + segLen * 0.3, x + (r() - 0.5) * 8, y + segLen * 0.7, x, y + segLen); g.stroke(); }
      g.fillStyle = "rgba(0,0,0,.28)"; g.fillRect(c * pw, y, pw, 2);
      y += segLen;
    }
    g.fillStyle = "rgba(0,0,0,.28)"; g.fillRect(c * pw, 0, 2, s);
  }
}

export function floorTexture(kind: string, color: string) {
  const key = `f:${kind}:${color}`; const hit = cache.get(key); if (hit) return hit;
  let t: THREE.CanvasTexture;
  switch (kind) {
    case "oak": t = make(1024, 3, (g, r, s) => planks(g, r, s, color, 10, 512, 26)); break;
    case "greywood": t = make(1024, 5, (g, r, s) => planks(g, r, s, color, 12, 400, 22)); break;
    case "travertine": t = make(1024, 7, (g, r, s) => {
      const n = 4, ts = s / n;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        g.fillStyle = shade(color, (r() - 0.5) * 14); g.fillRect(i * ts, j * ts, ts, ts);
        for (let k = 0; k < 7; k++) { g.strokeStyle = `rgba(120,100,70,${0.05 + r() * 0.07})`; g.lineWidth = 1 + r() * 2; const y = j * ts + r() * ts; g.beginPath(); g.moveTo(i * ts, y); g.bezierCurveTo(i * ts + ts * 0.3, y + (r() - 0.5) * 30, i * ts + ts * 0.7, y + (r() - 0.5) * 30, i * ts + ts, y + (r() - 0.5) * 12); g.stroke(); }
        for (let k = 0; k < 40; k++) { g.fillStyle = "rgba(110,90,60,.12)"; g.fillRect(i * ts + r() * ts, j * ts + r() * ts, 1 + r() * 2, 1 + r() * 2); }
      }
      g.fillStyle = "rgba(120,108,88,.9)"; for (let i = 0; i <= n; i++) { g.fillRect(i * ts - 1.5, 0, 3, s); g.fillRect(0, i * ts - 1.5, s, 3); }
    }); break;
    case "marble": t = make(1024, 9, (g, r, s) => {
      const n = 2, ts = s / n;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        g.fillStyle = shade(color, (r() - 0.5) * 6); g.fillRect(i * ts, j * ts, ts, ts);
        for (let k = 0; k < 6; k++) { g.strokeStyle = `rgba(90,95,105,${0.12 + r() * 0.2})`; g.lineWidth = 0.8 + r() * 2.4; g.beginPath(); let x = i * ts + r() * ts, y = j * ts; g.moveTo(x, y); for (let q = 0; q < 6; q++) { x += (r() - 0.5) * 90; y += ts / 6; g.lineTo(x, y); } g.stroke(); }
      }
      g.fillStyle = "rgba(190,190,188,.9)"; for (let i = 0; i <= n; i++) { g.fillRect(i * ts - 1, 0, 2, s); g.fillRect(0, i * ts - 1, s, 2); }
    }); break;
    default: t = make(1024, 11, (g, r, s) => { // microcement
      g.fillStyle = color; g.fillRect(0, 0, s, s);
      for (let k = 0; k < 60; k++) { const x = r() * s, y = r() * s, rad = 60 + r() * 160; const gr = g.createRadialGradient(x, y, 0, x, y, rad); const dark = r() > 0.5; gr.addColorStop(0, dark ? "rgba(0,0,0,.05)" : "rgba(255,255,255,.06)"); gr.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2); }
      for (let k = 0; k < 5000; k++) { g.fillStyle = `rgba(0,0,0,${r() * 0.04})`; g.fillRect(r() * s, r() * s, 1.5, 1.5); }
    });
  }
  cache.set(key, t); return t;
}

export function grainTexture(color: string) {
  const key = `w:${color}`; const hit = cache.get(key); if (hit) return hit;
  const t = make(512, 21, (g, r, s) => {
    g.fillStyle = "#ffffff"; g.fillRect(0, 0, s, s);
    for (let k = 0; k < 260; k++) { g.strokeStyle = `rgba(0,0,0,${0.04 + r() * 0.13})`; g.lineWidth = 0.6 + r() * 1.6; const x = r() * s; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + (r() - 0.5) * 12, s * 0.3, x + (r() - 0.5) * 12, s * 0.7, x, s); g.stroke(); }
  });
  cache.set(key, t); return t;
}

export function noiseBump() {
  const hit = cache.get("noise"); if (hit) return hit;
  const t = make(256, 33, (g, r, s) => { const d = g.createImageData(s, s); for (let i = 0; i < d.data.length; i += 4) { const v = 110 + r() * 110; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; } g.putImageData(d, 0, 0); }, false);
  t.repeat.set(6, 6); cache.set("noise", t); return t;
}

export function pavingTexture(color: string) {
  const key = `p:${color}`; const hit = cache.get(key); if (hit) return hit;
  const t = make(512, 41, (g, r, s) => {
    g.fillStyle = "rgba(60,60,60,1)"; g.fillRect(0, 0, s, s);
    const rows = 16, bh = s / rows, bw = s / 8;
    for (let j = 0; j < rows; j++) for (let i = -1; i < 9; i++) { g.fillStyle = shade(color, (r() - 0.5) * 30); g.fillRect(i * bw + (j % 2) * bw * 0.5 + 1.5, j * bh + 1.5, bw - 3, bh - 3); }
  });
  cache.set(key, t); return t;
}

export function groundTexture(kind: "grass" | "road") {
  const key = `g:${kind}`; const hit = cache.get(key); if (hit) return hit;
  const t = make(512, kind === "grass" ? 51 : 61, (g, r, s) => {
    g.fillStyle = kind === "grass" ? "#7C8F5E" : "#3A3B3D"; g.fillRect(0, 0, s, s);
    for (let k = 0; k < 9000; k++) { g.fillStyle = kind === "grass" ? `rgba(${40 + r() * 40},${70 + r() * 60},${30 + r() * 30},.35)` : `rgba(255,255,255,${r() * 0.07})`; g.fillRect(r() * s, r() * s, 2, 2 + r() * 3); }
  });
  cache.set(key, t); return t;
}
