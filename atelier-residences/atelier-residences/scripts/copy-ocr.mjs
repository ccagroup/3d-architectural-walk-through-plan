// Copies the offline text-reading (OCR) engine into public/ocr so the plan reader works without internet.
import fs from "node:fs";
import path from "node:path";
const out = path.join(process.cwd(), "public", "ocr");
const src = (...p) => path.join(process.cwd(), "node_modules", ...p);
const jobs = [
  [src("tesseract.js", "dist", "worker.min.js"), "worker.min.js"],
  [src("tesseract.js-core", "tesseract-core-simd-lstm.wasm.js"), "tesseract-core-simd-lstm.wasm.js"],
  [src("tesseract.js-core", "tesseract-core-lstm.wasm.js"), "tesseract-core-lstm.wasm.js"],
  [src("@tesseract.js-data", "eng", "4.0.0_best_int", "eng.traineddata.gz"), "eng.traineddata.gz"],
];
try {
  fs.mkdirSync(out, { recursive: true });
  for (const [from, name] of jobs) { if (fs.existsSync(from)) fs.copyFileSync(from, path.join(out, name)); else console.warn("[ocr] missing", from); }
  console.log("[ocr] engine copied to public/ocr");
} catch (e) { console.warn("[ocr] skipped:", e.message); }
