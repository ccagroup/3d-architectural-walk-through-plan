/** Reads the text on a floor plan (room names) with a locally bundled OCR engine. Returns words with centres in 0..1 image coordinates. */
export interface Word { text: string; cx: number; cy: number; conf: number }

export async function readWords(src: string, maxSide = 2400): Promise<Word[]> {
  const im = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("image")); i.src = src; });
  const k = Math.min(2.2, maxSide / Math.max(im.width, im.height)), c = document.createElement("canvas");
  c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
  const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng", 1, { workerPath: "/ocr/worker.min.js", corePath: "/ocr", langPath: "/ocr", gzip: true } as never);
  try {
    // sparse text finds labels scattered around a drawing
    await worker.setParameters({ tessedit_pageseg_mode: "11" as never });
    const { data } = await worker.recognize(c);
    return (data.words ?? []).map((w) => ({ text: w.text, conf: w.confidence, cx: (w.bbox.x0 + w.bbox.x1) / 2 / c.width, cy: (w.bbox.y0 + w.bbox.y1) / 2 / c.height }));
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
