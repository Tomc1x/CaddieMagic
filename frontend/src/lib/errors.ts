import { useTranslation } from "react-i18next";
import { ApiError } from "@/lib/api";

/** Texte d'erreur affichable : phrase fixe traduite + détails du serveur (déjà localisés). */
export function useErrorText() {
  const { t } = useTranslation();
  return (e: unknown) => (e instanceof ApiError ? [t(e.message), ...e.errors].join(" ") : t("Something went wrong. Please try again."));
}
