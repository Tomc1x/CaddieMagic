import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Flashlight, Keyboard, Plus, X } from "@phosphor-icons/react";
import { AddToListSheet } from "@/components/AddToList";
import { AddToStockSheet } from "@/components/AddToStock";
import { Button, Field, IconButton, LinkButton, NutriScore, ProductPic, Sheet, cx } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { LOW_CONFIDENCE, lookupBarcode, productKey, type Product } from "@/lib/catalog";
import { qtyLabel } from "@/lib/format";
import { receiptKey, updateLine, useReceipt } from "@/lib/receipts";
import { useCameraScanner, type CameraStatus } from "@/lib/useCameraScanner";

type Result =
  | { kind: "found"; product: Product }
  | { kind: "missing"; code: string }
  | { kind: "down"; code: string; message: string };

const cameraMessage: Partial<Record<CameraStatus, string>> = {
  denied: "Camera access was denied. You can still enter the code manually.",
  insecure: "The camera needs a secure (https) connection. Enter the code manually for now.",
  "no-detector": "This browser can't read barcodes with the camera yet. Enter the code manually.",
  error: "We couldn't start the camera. Enter the code manually.",
};

export function Scanner() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [params] = useSearchParams();

  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [code, setCode] = useState("");
  const [manualError, setManualError] = useState("");
  const [addingTo, setAddingTo] = useState<number | null>(null);
  const [stocking, setStocking] = useState(false);
  const busyRef = useRef(false);

  // Adresse /scan?receipt=… : on identifie un par un les produits d'un ticket que la liste ne connaît pas.
  const receiptId = params.get("receipt") ?? undefined;
  const receipt = useReceipt(receiptId);
  const missing = receipt.data?.lines.filter((l) => l.state === "unknown") ?? [];
  const target = missing[0];
  const linked = useRef<string | null>(null);
  const done = !!receiptId && receipt.isSuccess && !target;
  useEffect(() => {
    if (done) nav(`/receipts/${receiptId}`, { replace: true });
  }, [done, nav, receiptId]);

  async function lookup(raw: string, fromManual = false) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const product = await lookupBarcode(raw);
      qc.setQueryData(productKey(product.id), product);
      setManualOpen(false);
      if (target) {
        await updateLine(receiptId!, target.id, { product_id: product.id });
        linked.current = raw;
        await qc.invalidateQueries({ queryKey: receiptKey(receiptId!) });
      } else {
        setResult({ kind: "found", product });
      }
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      if (status === 404) {
        setManualOpen(false);
        setResult({ kind: "missing", code: raw });
      } else if (status === 422 && fromManual) {
        setManualError(t((e as ApiError).message));
      } else if (status === 422) {
        /* code lu par la caméra sans chiffre de contrôle valide : on l'ignore et on continue de scanner */
      } else {
        setManualOpen(false);
        setResult({ kind: "down", code: raw, message: e instanceof ApiError ? t(e.message) : t("Something went wrong. Please try again.") });
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  // Le même code encore visible par la caméra ne doit pas s'attribuer au produit suivant.
  const camera = useCameraScanner((c) => { if (c !== linked.current) void lookup(c); }, busy || manualOpen || result !== null || done);
  const created = target ? `&receipt=${receiptId}&line=${target.id}` : "";
  async function skip() {
    await updateLine(receiptId!, target!.id, { decision: "secondary" });
    await qc.invalidateQueries({ queryKey: receiptKey(receiptId!) });
  }

  // Adresse /scan?code=… (depuis la recherche) : lance la recherche immédiatement.
  const started = useRef(false);
  useEffect(() => {
    const fromUrl = params.get("code");
    if (fromUrl && !started.current) {
      started.current = true;
      void lookup(fromUrl);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function submitManual(e: FormEvent) {
    e.preventDefault();
    const c = code.trim();
    if (!/^\d{8,14}$/.test(c)) return setManualError(t("Enter 8 to 14 digits"));
    setManualError("");
    void lookup(c, true);
  }

  const notice = cameraMessage[camera.status];

  return (
    <div className="fixed inset-0 z-40 grid grid-rows-[auto_1fr_auto] bg-[oklch(18%_0.02_50)] text-white">
      <div className="relative z-10 flex items-center justify-between p-4">
        <IconButton label={t("Close")} onClick={() => (receiptId ? nav(`/receipts/${receiptId}`, { replace: true }) : nav(-1))} className="text-white hover:bg-white/10"><X size={26} /></IconButton>
        <h1 className="font-heading text-xl">{t("Scan a product")}</h1>
        {camera.torchAvailable ? (
          <IconButton label={t("Torch")} aria-pressed={camera.torchOn} onClick={() => void camera.toggleTorch()}
            className={cx("text-white hover:bg-white/10", camera.torchOn && "bg-saffron text-on-saffron hover:bg-saffron")}>
            <Flashlight size={24} weight={camera.torchOn ? "fill" : "regular"} />
          </IconButton>
        ) : <span className="size-12" aria-hidden />}
      </div>

      <div className="relative grid place-items-center overflow-hidden">
        <video ref={camera.videoRef} playsInline muted autoPlay aria-hidden className={cx("absolute inset-0 size-full object-cover", camera.status !== "scanning" && "hidden")} />
        <div aria-hidden className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_30%,oklch(14%_0.02_50/0.75))]" />
        <div className="relative grid h-48 w-[78%] max-w-sm place-items-center rounded-card border-2 border-saffron">
          {busy && <span role="status" className="rounded-full bg-black/60 px-4 py-2 font-semibold">{t("Looking up…")}</span>}
        </div>
        <p className="absolute bottom-6 px-8 text-center text-white/90" role={notice ? "status" : undefined}>
          {notice ? t(notice) : camera.status === "starting" ? t("Starting the camera…") : t("Point the camera at a barcode")}
        </p>
      </div>

      <div className="pb-safe grid gap-3 p-4">
        {target && (
          <div className="grid gap-2 rounded-card bg-black/40 p-3">
            <p className="text-sm text-white/80">{missing.length === 1 ? t("1 product left") : t("{{n}} products left", { n: missing.length })}</p>
            <p className="truncate text-lg font-semibold">{target.label}</p>
            <Button variant="ghost" className="min-h-11 text-white" onClick={() => void skip()}>{t("Not worth tracking")}</Button>
          </div>
        )}
        <Button variant="secondary" onClick={() => { setManualError(""); setManualOpen(true); }}><Keyboard size={20} aria-hidden />{t("Enter the code manually")}</Button>
      </div>

      <Sheet open={manualOpen} onClose={() => setManualOpen(false)} title={t("Enter a barcode")}>
        <form className="grid gap-4" onSubmit={submitManual} noValidate>
          <Field label={t("Barcode")} inputMode="numeric" autoFocus value={code} onChange={(e) => setCode(e.target.value)} error={manualError} hint={t("8 to 13 digits")} />
          <Button type="submit" disabled={busy}>{busy ? t("Looking up…") : t("Look up")}</Button>
        </form>
      </Sheet>

      <Sheet open={result?.kind === "found"} onClose={() => setResult(null)} title={t("Product found")}>
        {result?.kind === "found" && (
          <div className="grid gap-4">
            <div className="flex items-center gap-4">
              <ProductPic emoji="🛒" />
              <div className="min-w-0">
                <h3 className="text-lg">{result.product.name}</h3>
                <p className="text-ink-2">{[result.product.brand, qtyLabel(result.product.quantity, result.product.unit)].filter(Boolean).join(" · ")}</p>
                {result.product.nutri_score && <div className="mt-1"><NutriScore grade={result.product.nutri_score} /></div>}
              </div>
            </div>
            {result.product.confidence < LOW_CONFIDENCE && <p className="rounded-field bg-clay-soft p-3 text-sm">{t("This product came from a less reliable source — check its details.")}</p>}
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => setAddingTo(result.product.id)}><Plus size={18} aria-hidden />{t("Add to list")}</Button>
              <Button variant="secondary" onClick={() => setStocking(true)}>{t("Add to stock")}</Button>
              <LinkButton to={`/products/${result.product.id}`} variant="secondary">{t("View details")}</LinkButton>
              <LinkButton to={`/products/${result.product.id}/prices`} variant="ghost">{t("Add a price")}</LinkButton>
              <Button variant="ghost" onClick={() => setResult(null)}>{t("Scan another")}</Button>
            </div>
          </div>
        )}
      </Sheet>

      <AddToListSheet productId={addingTo ?? 0} open={addingTo !== null} onClose={() => setAddingTo(null)} />
      <AddToStockSheet product={result?.kind === "found" ? result.product : null} open={stocking} onClose={() => setStocking(false)} />

      <Sheet open={result?.kind === "missing"} onClose={() => setResult(null)} title={t("We couldn't find it")}>
        {result?.kind === "missing" && (
          <>
            <p className="mb-4 text-ink-2">{t("We checked every source. Add it once and CaddieMagic will remember it for next time.")}</p>
            <LinkButton to={`/products/new?barcode=${result.code}${created}`} className="w-full">{t("Create this product")}</LinkButton>
          </>
        )}
      </Sheet>

      <Sheet open={result?.kind === "down"} onClose={() => setResult(null)} title={t("Sources unreachable")}>
        {result?.kind === "down" && (
          <div className="grid gap-4">
            <p>{result.message}</p>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => { const c = result.code; setResult(null); void lookup(c); }}>{t("Try again")}</Button>
              <LinkButton to={`/products/new?barcode=${result.code}${created}`} variant="secondary">{t("Create this product")}</LinkButton>
            </div>
          </div>
        )}
      </Sheet>
    </div>
  );
}
