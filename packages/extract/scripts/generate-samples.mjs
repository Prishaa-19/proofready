import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { createCanvas } from "@napi-rs/canvas";
import { mkdir, writeFile } from "node:fs/promises";
import { URL } from "node:url";
import { log } from "node:console";
const directory = new URL("../../../samples/synthetic/", import.meta.url);
await mkdir(directory, { recursive: true });
const fixtures = {
  "rent-receipt": ["SAMPLE - RENT RECEIPT", "Landlord name: Mira Sample", "Landlord PAN: ABCDE1234F", "Rent paid: INR 20,000.25", "Period start: 2026-04-01", "Period end: 2026-04-30", "Payment date: 2026-04-05"],
  "insurance-receipt": ["SAMPLE - INSURANCE RECEIPT", "Insurer: Sample Insurance Limited", "Policy holder: Asha Sample", "Insured persons: Asha Sample; Nila Sample", "Premium paid: INR 25,000.50", "Payment mode: non_cash", "Payment date: 2026-06-15"],
  "home-loan-certificate": ["SAMPLE - HOME LOAN CERTIFICATE", "Lender: Sample Housing Bank", "Interest paid: INR 1,80,000.75", "Principal repaid: INR 60,000.25", "Period start: 2026-04-01", "Period end: 2027-03-31"],
};
for (const [name, lines] of Object.entries(fixtures)) {
  const pdf = await PDFDocument.create(); pdf.setCreationDate(new Date("2026-04-01T00:00:00Z")); pdf.setModificationDate(new Date("2026-04-01T00:00:00Z")); pdf.setTitle("SAMPLE - entirely synthetic");
  const page = pdf.addPage([595, 842]); const font = await pdf.embedFont(StandardFonts.Helvetica);
  page.drawRectangle({ x: 32, y: 738, width: 531, height: 64, color: rgb(0.88, 0.95, 0.93) });
  lines.forEach((line, index) => page.drawText(line, { x: 48, y: 765 - index * 49, size: index ? 15 : 19, font, color: rgb(0.06, 0.2, 0.17) }));
  page.drawText("SAMPLE ONLY - fictional names/PAN; not a valid proof or tax certificate.", { x: 48, y: 65, size: 10, font });
  await writeFile(new URL(`${name}.pdf`, directory), await pdf.save());
}
const canvas = createCanvas(1600, 1100); const context = canvas.getContext("2d");
context.fillStyle = "#f3f1ec"; context.fillRect(0, 0, 1600, 1100); context.translate(35, 20); context.rotate(-0.009);
context.fillStyle = "#161b18"; context.font = "34px Arial";
fixtures["rent-receipt"].forEach((line, index) => context.fillText(line, 70, 110 + index * 100));
context.font = "24px Arial"; context.fillText("SAMPLE ONLY - entirely fictional - not a valid proof", 70, 980);
await writeFile(new URL("rent-receipt-scan.png", directory), canvas.toBuffer("image/png"));
log("Generated four clearly marked synthetic fixtures.");
