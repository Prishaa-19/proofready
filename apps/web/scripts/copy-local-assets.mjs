import { copyFile, mkdir, readdir, cp } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const target = fileURLToPath(new URL("../public/vendor/", import.meta.url));
await mkdir(target, { recursive: true });
const tesseractDir = dirname(require.resolve("tesseract.js/package.json"));
const coreDir = dirname(createRequire(join(tesseractDir, "package.json")).resolve("tesseract.js-core/package.json"));
const pdfDir = dirname(require.resolve("pdfjs-dist/package.json"));
const englishDir = dirname(require.resolve("@tesseract.js-data/eng/package.json"));
await copyFile(join(tesseractDir, "dist/worker.min.js"), join(target, "ocr-worker.min.js"));
for (const name of await readdir(coreDir)) {
  if (/^tesseract-core.*\.wasm(\.js)?$/.test(name)) await copyFile(join(coreDir, name), join(target, name));
}
await copyFile(join(englishDir, "4.0.0_best_int/eng.traineddata.gz"), join(target, "eng.traineddata.gz"));
await copyFile(join(pdfDir, "build/pdf.worker.min.mjs"), join(target, "pdf.worker.min.mjs"));
for (const folder of ["cmaps", "standard_fonts", "wasm"]) await cp(join(pdfDir, folder), join(target, folder), { recursive: true });
console.log("Prepared same-origin PDF/OCR runtime assets (no document data).");
