import { afterEach, expect, it, vi } from "vitest";
import { readDocument } from "../browser";
const state = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("tesseract.js", () => ({ createWorker: state.create, OEM: { LSTM_ONLY: 1 } }));
afterEach(() => vi.unstubAllGlobals());
it("terminates an OCR worker even when cancellation happens during worker startup", async () => {
  const terminate = vi.fn().mockResolvedValue(undefined); const recognize = vi.fn();
  let finish!: (worker: { terminate: typeof terminate; recognize: typeof recognize }) => void;
  let started!: () => void; const startup = new Promise<void>((resolve) => { started = resolve; });
  state.create.mockImplementation(() => { started(); return new Promise((resolve) => { finish = resolve; }); });
  vi.stubGlobal("window", { location: { origin: "http://localhost" } });
  vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => ({ drawImage: vi.fn() }) }) });
  vi.stubGlobal("createImageBitmap", vi.fn().mockResolvedValue({ width: 100, height: 100, close: vi.fn() }));
  const controller = new AbortController();
  const reading = readDocument(new File([new Uint8Array([1])], "synthetic.png", { type: "image/png" }), { signal: controller.signal });
  await startup; controller.abort(); finish({ terminate, recognize });
  await expect(reading).rejects.toThrow(); expect(terminate).toHaveBeenCalledTimes(1); expect(recognize).not.toHaveBeenCalled();
});
