import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, Copy } from "@phosphor-icons/react";
import { Button } from "@/components/ui";

/** Champ en lecture seule + bouton « Copier » (avec repli si le presse-papiers est indisponible). */
export function CopyLink({ value, label }: { value: string; label?: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setFailed(false);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setFailed(true); // l'utilisateur peut toujours sélectionner le lien à la main
    }
  }

  return (
    <div className="grid gap-1">
      <div className="flex items-center gap-2">
        <input readOnly aria-label={label ?? t("Invitation link")} value={value} onFocus={(e) => e.currentTarget.select()}
          className="min-h-12 w-full min-w-0 rounded-field border-2 border-transparent bg-surface-2 px-3 text-sm focus-visible:border-focus focus-visible:outline-none" />
        <Button variant="secondary" onClick={copy} className="shrink-0">
          {copied ? <Check size={18} weight="bold" aria-hidden /> : <Copy size={18} aria-hidden />}
          {t("Copy link")}
        </Button>
      </div>
      <p role="status" className="min-h-5 text-sm text-ink-2">
        {copied ? t("Link copied") : failed ? t("Couldn't copy automatically — select the link and copy it.") : ""}
      </p>
    </div>
  );
}
