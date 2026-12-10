/** Reads the text on a floor plan (room names) with a locally bundled OCR engine. Returns words with centres in 0..1 image coordinates. */
export interface Word { text: string; cx: number; cy: number; conf: number }

export async function readWords(src: string, maxSide = 1800): Promise<Word[]> {
  const im = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("image")); i.src = src; });
  const k = Math.min(1, maxSide / Math.max(im.width, im.height)), c = document.createElement("canvas");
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
