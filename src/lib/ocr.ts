/** Reads the text on a floor plan (room names) with a locally bundled OCR engine. Returns words with centres in 0..1 image coordinates. */
export interface Word { text: string; cx: number; cy: number; conf: number }

export async function readWords(src: string, maxSide = 2400): Promise<Word[]> {
  const im = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("image")); i.src = src; });
  const k = Math.min(3, maxSide / Math.max(im.width, im.height)), c = document.createElement("canvas");
  c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
  const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng", 1, { workerPath: "/ocr/worker.min.js", corePath: "/ocr", langPath: "/ocr", gzip: true } as never);
  try {
    // sparse text finds labels scattered around a drawing
    await worker.setParameters({ tessedit_pageseg_mode: "11" as never });
    const { data } = await worker.recognize(c);
    return ((data.words ?? []) as { text: string; confidence: number; bbox: { x0: number; x1: number; y0: number; y1: number } }[]).map((w) => ({ text: w.text, conf: w.confidence, cx: (w.bbox.x0 + w.bbox.x1) / 2 / c.width, cy: (w.bbox.y0 + w.bbox.y1) / 2 / c.height }));
  } finally { await worker.terminate(); }
}

export interface LabelRoom { text: string; cx: number; cy: number; w: number; d: number }
/** Finds "3.60 x 3.80 m" size labels (and the room name printed above them) in OCR output. */
export function sizeLabels(words: Word[]): LabelRoom[] {
  const re = /^(\d{1,2}[.,]\d{1,2})[xX×*](\d{1,2}[.,]\d{1,2})m?$/, out: LabelRoom[] = [];
  for (let i = 0; i < words.length; i++) {
    for (let n = 1; n <= 3 && i + n <= words.length; n++) {
      const g = words.slice(i, i + n);
      if (g.some((w) => Math.abs(w.cy - g[0].cy) > 0.02)) break;
      const m = re.exec(g.map((w) => w.text).join("").replace(/\s/g, "")); if (!m) continue;
      const A = parseFloat(m[1].replace(",", ".")), B = parseFloat(m[2].replace(",", "."));
      if (!(A > 0.8 && A < 12 && B > 0.8 && B < 12)) continue;
      const cx = g.reduce((t, w) => t + w.cx, 0) / n, cy = g.reduce((t, w) => t + w.cy, 0) / n;
      const name = words.filter((w) => w.conf > 30 && /^[A-Za-z][A-Za-z\-]{2,}$/.test(w.text) && Math.abs(w.cx - cx) < 0.11 && w.cy < cy + 0.004 && w.cy > cy - 0.075).sort((p, q) => Math.round(p.cy * 120) - Math.round(q.cy * 120) || p.cx - q.cx).map((w) => w.text).join(" ");
      out.push({ text: name, cx, cy, w: A, d: B }); i += n - 1; break;
    }
  }
  return out;
}

export interface AreaLabel { text: string; cx: number; cy: number; area: number }
/** Finds "23.3 m²" labels with the room name printed above them. */
export function areaLabels(words: Word[]): AreaLabel[] {
  const out: AreaLabel[] = [];
  for (let i = 0; i < words.length; i++) {
    const t = words[i].text.replace(",", ".");
    let area = NaN, used = 1;
    const m1 = /^(\d{1,3}(?:\.\d{1,2})?)m[²2?*°³]?$/.exec(t);
    if (m1) area = parseFloat(m1[1]);
    else if (/^\d{1,3}\.\d{1,2}$/.test(t) && words[i + 1] && /^m[²2?³*°]?$/.test(words[i + 1].text) && Math.abs(words[i + 1].cy - words[i].cy) < 0.02) { area = parseFloat(t); used = 2; }
    else if (/^\d{1,3}\.\d$/.test(t)) area = parseFloat(t);   // unit lost by OCR: one decimal under a name is almost always an area
    if (!(area >= 1.5 && area <= 150)) continue;
    const cx = words[i].cx, cy = words[i].cy;
    const name = words.filter((w) => w.conf > 30 && /^[A-Za-z][A-Za-z\-#0-9]{2,}$/.test(w.text) && Math.abs(w.cx - cx) < 0.09 && w.cy < cy - 0.004 && w.cy > cy - 0.075).sort((p, q) => Math.round(p.cy * 120) - Math.round(q.cy * 120) || p.cx - q.cx).map((w) => w.text).join(" ");
    if (name) out.push({ text: name, cx, cy: cy - (name.split(" ").length > 1 ? 0.012 : 0.008), area });
    i += used - 1;
  }
  return out;
}
