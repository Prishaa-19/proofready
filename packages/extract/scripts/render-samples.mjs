import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createCanvas, DOMMatrix, Path2D, ImageData } from "@napi-rs/canvas";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { URL } from "node:url";
Object.assign(globalThis, { DOMMatrix, Path2D, ImageData });
const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
const require = createRequire(import.meta.url);
const standardFontDataUrl = join(dirname(require.resolve("pdfjs-dist/package.json")), "standard_fonts").replaceAll("\\", "/") + "/";
const target = new URL("../../../tmp/pdfs/", import.meta.url); await mkdir(target, { recursive: true });
for (const name of ["rent-receipt", "insurance-receipt", "home-loan-certificate", "protected-sample", "demo-rent-ledger", "demo-cash-insurance", "demo-section123", "demo-rent-agreement"]) {
  const task = getDocument({ data: new Uint8Array(await readFile(new URL(`../../../samples/synthetic/${name}.pdf`, import.meta.url))), standardFontDataUrl, password: name === "protected-sample" ? "sample-password" : undefined });
  try { const pdf = await task.promise; const page = await pdf.getPage(1); const viewport = page.getViewport({ scale: 1.4 });
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    await page.render({ canvas, canvasContext: canvas.getContext("2d"), viewport }).promise;
    await writeFile(new URL(`${name}.png`, target), canvas.toBuffer("image/png"));
  } finally { await task.destroy(); }
}
