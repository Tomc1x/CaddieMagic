import { useCallback, useEffect, useRef, useState } from "react";

type Detected = { rawValue: string };
type Detector = { detect: (source: HTMLVideoElement) => Promise<Detected[]> };
declare global {
  interface Window {
    BarcodeDetector?: new (opts?: { formats?: string[] }) => Detector;
  }
}

export type CameraStatus = "starting" | "scanning" | "denied" | "insecure" | "no-detector" | "error";

const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e"];
const TICK_MS = 250;
const COOLDOWN_MS = 2000; // après la fermeture d'un résultat : évite de rouvrir le même code immédiatement

/** Lit les codes-barres avec la caméra arrière (API native `BarcodeDetector`).
 *  `paused` suspend la lecture sans couper la caméra (feuille de résultat ouverte, recherche en cours). */
export function useCameraScanner(onCode: (code: string) => void, paused: boolean) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<CameraStatus>("starting");
  const [torchAvailable, setTorchAvailable] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const trackRef = useRef<MediaStreamTrack | null>(null);

  const onCodeRef = useRef(onCode);
  onCodeRef.current = onCode;
  const pausedRef = useRef(paused);
  const lastRef = useRef<string | null>(null);
  const ignoreUntil = useRef(0);

  useEffect(() => {
    if (pausedRef.current && !paused) {
      lastRef.current = null;
      ignoreUntil.current = Date.now() + COOLDOWN_MS;
    }
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    let stream: MediaStream | undefined;

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) return setStatus("insecure");
      let detector: Detector;
      const Native = window.BarcodeDetector;
      if (Native) {
        try {
          detector = new Native({ formats: FORMATS });
        } catch {
          detector = new Native();
        }
      } else {
        // Pas d'API native : lecteur WebAssembly chargé à la demande (fichier servi par l'application).
        try {
          detector = await (await import("@/lib/zxingDetector")).createZxingDetector();
        } catch {
          if (!cancelled) setStatus("no-detector");
          return;
        }
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      } catch (e) {
        if (!cancelled) setStatus((e as DOMException)?.name === "NotAllowedError" ? "denied" : "error");
        return;
      }
      if (cancelled) return stream.getTracks().forEach((t) => t.stop());

      const track = stream.getVideoTracks()[0] ?? null;
      trackRef.current = track;
      setTorchAvailable(!!(track?.getCapabilities?.() as { torch?: boolean } | undefined)?.torch);
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play().catch(() => undefined);
      }
      setStatus("scanning");

      timer = window.setInterval(async () => {
        if (pausedRef.current || !videoRef.current || Date.now() < ignoreUntil.current) return;
        try {
          const found = await detector.detect(videoRef.current);
          const raw = found[0]?.rawValue;
          if (raw && raw !== lastRef.current && !pausedRef.current) {
            lastRef.current = raw;
            onCodeRef.current(raw);
          }
        } catch {
          /* image pas encore prête : on réessaie au prochain passage */
        }
      }, TICK_MS);
    })();

    return () => {
      cancelled = true;
      if (timer) window.clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
      trackRef.current = null;
    };
  }, []);

  const toggleTorch = useCallback(async () => {
    const track = trackRef.current;
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorchOn(next);
    } catch {
      setTorchAvailable(false);
    }
  }, [torchOn]);

  return { videoRef, status, torchAvailable, torchOn, toggleTorch };
}
