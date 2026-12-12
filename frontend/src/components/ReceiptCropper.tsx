import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { useTranslation } from "react-i18next";
import { ArrowClockwise, Check, CornersOut } from "@phosphor-icons/react";
import { Button } from "@/components/ui";

/** Zone gardée, en fractions de l'image affichée (0 → 1). */
type Box = { x: number; y: number; w: number; h: number };
type Drag = "move" | "nw" | "ne" | "sw" | "se";

const MIN = 0.08; // le cadre garde une taille utilisable
const PREVIEW_SIDE = 900;
const OUTPUT_SIDE = 2400; // assez de détails pour la lecture du ticket, sans envoyer 10 Mo
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Dessine l'image tournée de `rotation` degrés, réduite pour que son grand côté fasse au plus `side` pixels. */
function rotated(img: HTMLImageElement, rotation: number, side: number): HTMLCanvasElement {
  const turn = rotation % 180 !== 0;
  const w = turn ? img.naturalHeight : img.naturalWidth;
  const h = turn ? img.naturalWidth : img.naturalHeight;
  const scale = Math.min(1, side / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  const dw = img.naturalWidth * scale;
  const dh = img.naturalHeight * scale;
  ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
  return canvas;
}

async function crop(img: HTMLImageElement, rotation: number, box: Box): Promise<Blob> {
  const full = rotated(img, rotation, OUTPUT_SIDE);
  const sx = Math.round(box.x * full.width);
  const sy = Math.round(box.y * full.height);
  const sw = Math.max(1, Math.round(box.w * full.width));
  const sh = Math.max(1, Math.round(box.h * full.height));
  const out = document.createElement("canvas");
  out.width = sw;
  out.height = sh;
  out.getContext("2d")!.drawImage(full, sx, sy, sw, sh, 0, 0, sw, sh);
  const blob = await new Promise<Blob | null>((resolve) => out.toBlob(resolve, "image/jpeg", 0.9));
  if (!blob) throw new Error("crop failed");
  return blob;
}

/**
 * Recadrer (et redresser) la photo du ticket avant la lecture : ne garder que le ticket améliore nettement le résultat.
 * `onDone` reçoit l'image recadrée ; « Utiliser la photo entière » renvoie l'original.
 */
export function ReceiptCropper({ file, onDone, onCancel }: { file: File; onDone: (image: Blob) => void; onCancel: () => void }) {
  const { t } = useTranslation();
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [failed, setFailed] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [preview, setPreview] = useState("");
  const [box, setBox] = useState<Box>({ x: 0.05, y: 0.05, w: 0.9, h: 0.9 });
  const [busy, setBusy] = useState(false);
  const area = useRef<HTMLDivElement>(null);
  const drag = useRef<{ kind: Drag; start: { x: number; y: number }; box: Box } | null>(null);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => setImg(image);
    image.onerror = () => setFailed(true);
    image.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    if (!img) return;
    setPreview(rotated(img, rotation, PREVIEW_SIDE).toDataURL("image/jpeg", 0.8));
    setBox({ x: 0.05, y: 0.05, w: 0.9, h: 0.9 });
  }, [img, rotation]);

  // Image illisible par le navigateur : on l'envoie telle quelle, le serveur dira si elle convient.
  useEffect(() => {
    if (failed) onDone(file);
  }, [failed, file, onDone]);

  const point = (e: ReactPointerEvent) => {
    const r = area.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };
  const start = (kind: Drag) => (e: ReactPointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    drag.current = { kind, start: point(e), box };
  };
  const move = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const p = point(e);
    const dx = p.x - d.start.x;
    const dy = p.y - d.start.y;
    const b = d.box;
    if (d.kind === "move") {
      setBox({ ...b, x: clamp(b.x + dx, 0, 1 - b.w), y: clamp(b.y + dy, 0, 1 - b.h) });
      return;
    }
    let { x, y, w, h } = b;
    if (d.kind.includes("w")) { const nx = clamp(b.x + dx, 0, b.x + b.w - MIN); w = b.w + (b.x - nx); x = nx; }
    if (d.kind.includes("e")) w = clamp(b.w + dx, MIN, 1 - b.x);
    if (d.kind.includes("n")) { const ny = clamp(b.y + dy, 0, b.y + b.h - MIN); h = b.h + (b.y - ny); y = ny; }
    if (d.kind.includes("s")) h = clamp(b.h + dy, MIN, 1 - b.y);
    setBox({ x, y, w, h });
  };
  const end = () => { drag.current = null; };

  async function confirm() {
    if (!img || busy) return;
    setBusy(true);
    try {
      onDone(await crop(img, rotation, box));
    } catch {
      onDone(file);
    }
  }

  const handle = (kind: Drag, cls: string) => (
    <span role="presentation" onPointerDown={start(kind)}
      className={`absolute size-7 touch-none rounded-full border-4 border-paper bg-clay shadow-lift ${cls}`} />
  );

  return (
    <div className="grid gap-4">
      <p className="text-sm text-ink-2">{t("Frame only the receipt: drag the corners, or move the frame.")}</p>
      {preview ? (
        <div ref={area} className="relative mx-auto w-full max-w-md touch-none select-none" onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
          <img src={preview} alt={t("Photo of the receipt")} className="block w-full rounded-field" draggable={false} />
          <div aria-hidden className="absolute inset-0 rounded-field bg-ink/45"
            style={{ clipPath: `polygon(0 0,100% 0,100% 100%,0 100%,0 0,${box.x * 100}% ${box.y * 100}%,${box.x * 100}% ${(box.y + box.h) * 100}%,${(box.x + box.w) * 100}% ${(box.y + box.h) * 100}%,${(box.x + box.w) * 100}% ${box.y * 100}%,${box.x * 100}% ${box.y * 100}%)` }} />
          <div aria-label={t("Area kept")} role="img" onPointerDown={start("move")} className="absolute cursor-move border-2 border-paper"
            style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }}>
            {handle("nw", "-left-3.5 -top-3.5")}
            {handle("ne", "-right-3.5 -top-3.5")}
            {handle("sw", "-bottom-3.5 -left-3.5")}
            {handle("se", "-bottom-3.5 -right-3.5")}
          </div>
        </div>
      ) : (
        <div role="status" aria-label={t("Loading")} className="mx-auto h-64 w-full max-w-md animate-pulse rounded-field bg-surface-2" />
      )}
      <div className="flex flex-wrap justify-center gap-2">
        <Button variant="secondary" onClick={() => setRotation((r) => (r + 90) % 360)} disabled={!preview}><ArrowClockwise size={18} aria-hidden />{t("Rotate")}</Button>
        <Button variant="ghost" onClick={() => onDone(file)}><CornersOut size={18} aria-hidden />{t("Use the whole photo")}</Button>
      </div>
      <div className="flex justify-between gap-3">
        <Button variant="ghost" onClick={onCancel}>{t("Cancel")}</Button>
        <Button onClick={() => void confirm()} disabled={!preview || busy}><Check size={18} aria-hidden />{t("Read the receipt")}</Button>
      </div>
    </div>
  );
}
