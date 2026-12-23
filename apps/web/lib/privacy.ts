// Deliberately conservative. False positives require an externally redacted copy.
export function suspectedAadhaar(text: string): boolean {
  const normal = text.normalize("NFKC").replace(/[०-९]/g, (digit) => String(digit.charCodeAt(0) - 0x0966));
  return /aadha+a?r|आधार/i.test(normal) || /(?<!\d)(?:\d[\s-]*){11}\d(?!\d)/.test(normal);
}
export function containsPan(text: string): boolean { return /[A-Z]{5}\d{4}[A-Z]/i.test(text); }
export function maskedPanText(text: string): string { return text.replace(/[A-Z]{5}\d{4}[A-Z]/gi, (pan) => `******${pan.slice(-4)}`); }
