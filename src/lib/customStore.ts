import type { Draft } from "./generate";

/** Custom residences live in this browser's localStorage (drafts only; the 3D model is regenerated from them). */
const KEY = "atelier.custom.v1";
const IMG = (id: string) => `atelier.plan.${id}`;

export function loadDrafts(): Draft[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
}
export function saveDrafts(list: Draft[]) { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* storage unavailable */ } }

export interface PlanImage { src: string; w: number; ox: number; oy: number; opacity: number; ratio: number }
export function loadImage(id: string): PlanImage | null { try { const v = localStorage.getItem(IMG(id)); return v ? JSON.parse(v) : null; } catch { return null; } }
export function saveImage(id: string, img: PlanImage | null) { try { if (img) localStorage.setItem(IMG(id), JSON.stringify(img)); else localStorage.removeItem(IMG(id)); } catch { /* too large / unavailable */ } }

/** Down-scale an uploaded plan so it stays small enough to keep in the browser. */
export function shrinkImage(file: File, max = 1500): Promise<{ src: string; ratio: number }> {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onerror = () => rej(new Error("read"));
    fr.onload = () => {
      const im = new Image();
      im.onerror = () => rej(new Error("decode"));
      im.onload = () => {
        const k = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement("canvas");
        c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
        const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
        res({ src: c.toDataURL("image/jpeg", 0.72), ratio: c.height / c.width });
      };
      im.src = String(fr.result);
    };
    fr.readAsDataURL(file);
  });
}
