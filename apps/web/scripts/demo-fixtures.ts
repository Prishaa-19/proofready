import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { writeFile } from "node:fs/promises";
export const fixtureLines = {
  "demo-rent-ledger": ["SAMPLE - DEMO RENT PAYMENT LEDGER", "Synthetic data only. Not a real receipt.", "Landlord name: Mira Sample", "Landlord PAN: ABCDE1234F", "Rent paid: 300000.00", "Period start: 2026-04-01", "Period end: 2027-01-31", "Payment date: 2027-01-31", "Ten monthly rent payments of INR 30000.00.", "No payments evidenced for February or March 2027."],
  "demo-cash-insurance": ["SAMPLE - DEMO HEALTH INSURANCE RECEIPT", "Synthetic data only. Not a real policy.", "Insurer: Sample Insurance Limited", "Policy holder: Asha Sample", "Insured persons: Asha Sample", "Premium paid: 25000.00", "Payment mode: cash", "Payment date: 2026-06-15"],
  "demo-section123": ["SAMPLE - DEMO INVESTMENT SUMMARY", "Synthetic data only. Not an investment statement.", "Investment type: PPF and ELSS", "Amount paid: 180000.00", "Payment date: 2026-06-15", "Name: Asha Sample", "PPF contribution: INR 100000.00", "ELSS investment: INR 80000.00"],
  "demo-rent-agreement": ["SAMPLE - DEMO RENT AGREEMENT", "Synthetic data only. No legal effect or signatures.", "Landlord: Mira Sample", "Tenant: Asha Sample", "Accommodation: Sample Road, Bengaluru", "Period: 1 April 2026 to 31 March 2027", "Monthly rent: INR 30000.00", "For testing document association only."],
};
export async function generateDemoFixtures() {
  const root = new URL("../../../samples/synthetic/", import.meta.url);
  for (const [name, lines] of Object.entries(fixtureLines)) {
    const pdf = await PDFDocument.create(); pdf.setTitle("SAMPLE - synthetic ProofReady demo"); pdf.setProducer("ProofReady synthetic fixture generator");
    const font = await pdf.embedFont(StandardFonts.Helvetica); const page = pdf.addPage([595, 842]);
    page.drawRectangle({ x: 0, y: 746, width: 595, height: 96, color: rgb(0.9, 0.96, 0.93) });
    lines.forEach((line, index) => page.drawText(line, { x: 42, y: 790 - index * 34, size: index === 0 ? 16 : 12, font, color: rgb(0.08, 0.18, 0.14) }));
    page.drawText("SAMPLE - never submit this as a real proof.", { x: 42, y: 44, size: 10, font });
    await writeFile(new URL(`${name}.pdf`, root), await pdf.save());
  }
}
if (process.argv.includes("--generate-fixtures")) { await generateDemoFixtures(); process.stdout.write("Generated four synthetic demo PDFs.\n"); }
