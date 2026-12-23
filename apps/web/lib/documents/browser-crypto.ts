// WebCrypto AES-GCM is interoperable with the existing server encryption envelope.
const encode = (bytes: Uint8Array) => btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
const decode = (text: string) => Uint8Array.from(atob(text), (character) => character.charCodeAt(0));
export async function encryptUpload(bytes: Uint8Array<ArrayBuffer>) {
  const rawKey = crypto.getRandomValues(new Uint8Array(32)); const nonce = crypto.getRandomValues(new Uint8Array(12));
  try {
    const key = await crypto.subtle.importKey("raw", rawKey, "AES-GCM", false, ["encrypt"]);
    const encrypted = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, bytes));
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    return { body: encrypted.slice(0, -16), fileKey: encode(rawKey), nonce: encode(nonce), tag: encode(encrypted.slice(-16)),
      sha256: Array.from(hash, (byte) => byte.toString(16).padStart(2, "0")).join("") };
  } finally { rawKey.fill(0); }
}
export async function decryptDownload(bytes: Uint8Array<ArrayBuffer>, metadata: { key: string; nonce: string; tag: string }) {
  const raw = decode(metadata.key);
  try {
    const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
    const combined = new Uint8Array(bytes.length + 16); combined.set(bytes); combined.set(decode(metadata.tag), bytes.length);
    return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: decode(metadata.nonce) }, key, combined));
  } finally { raw.fill(0); }
}
