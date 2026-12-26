export function suspectedAadhaar(text: string): boolean {
  const normal = text.normalize("NFKC").replace(/[०-९]/g, (digit) => String(digit.charCodeAt(0) - 0x0966));
  return /aadha+a?r|आधार/i.test(normal) || /(?<!\d)(?:\d[\s-]*){11}\d(?!\d)/.test(normal);
}
export const containsPan = (text: string) => /[A-Z]{5}\d{4}[A-Z]/i.test(text.normalize("NFKC"));
export const maskPan = (text: string) => text.normalize("NFKC").replace(/[A-Z]{5}\d{4}[A-Z]/gi, (pan) => `******${pan.slice(-4)}`);
export function assertPrivateText(text: string) { if (suspectedAadhaar(text)) throw new Error("Suspected Aadhaar. Use an externally redacted copy."); }
