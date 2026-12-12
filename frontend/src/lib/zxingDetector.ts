/** Lecteur de codes-barres de repli (WebAssembly), chargé uniquement quand le navigateur n'a pas l'API native
 *  `BarcodeDetector` (Safari sur iPhone, Chrome sur ordinateur…). Le fichier `.wasm` est servi par l'application
 *  elle-même : aucune ressource externe n'est appelée. */
import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";
import wasmUrl from "zxing-wasm/reader/zxing_reader.wasm?url";

type Detected = { rawValue: string };
export type DetectorLike = { detect: (source: HTMLVideoElement) => Promise<Detected[]> };

const MAX_WIDTH = 720; // réduire l'image accélère la lecture sans gêner les codes-barres courants

let ready: Promise<unknown> | null = null;
const init = () =>
  (ready ??= prepareZXingModule({
    overrides: { locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? wasmUrl : prefix + path) },
    fireImmediately: true,
  }));

export async function createZxingDetector(): Promise<DetectorLike> {
  await init();
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas unavailable");

  return {
    async detect(video) {
      const w = video.videoWidth;
      const h = video.videoHeight;
      if (!w || !h) return [];
      const scale = Math.min(1, MAX_WIDTH / w);
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const results = await readBarcodes(image, { formats: ["EAN-13", "EAN-8", "UPC-A", "UPC-E"], tryHarder: true, maxNumberOfSymbols: 1 });
      return results.filter((r) => r.isValid).map((r) => ({ rawValue: r.text }));
    },
  };
}
