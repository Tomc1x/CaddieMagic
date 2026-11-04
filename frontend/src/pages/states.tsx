import { useTranslation } from "react-i18next";
import { EmptyState, LinkButton, Button } from "@/components/ui";

const Frame = ({ children }: { children: React.ReactNode }) => <div className="mx-auto max-w-md py-16">{children}</div>;

export function NotFound() {
  const { t } = useTranslation();
  return <Frame><EmptyState emoji="🧺" title={t("We couldn't find that page")} text={t("It may have been moved, or the link is wrong.")} action={<LinkButton to="/">{t("Back home")}</LinkButton>} /></Frame>;
}
export function ErrorPage() {
  const { t } = useTranslation();
  return <Frame><EmptyState emoji="🫙" title={t("Something spilled")} text={t("An unexpected error occurred. Your data is safe.")} action={<Button onClick={() => location.reload()}>{t("Try again")}</Button>} /></Frame>;
}
export function Forbidden() {
  const { t } = useTranslation();
  return <Frame><EmptyState emoji="🔒" title={t("Admins only")} text={t("Ask your household admin for access.")} action={<LinkButton to="/">{t("Back home")}</LinkButton>} /></Frame>;
}
export function OfflinePage() {
  const { t } = useTranslation();
  return <Frame><EmptyState emoji="📡" title={t("You're offline")} text={t("Your shopping list is still available. New products need a connection.")} action={<LinkButton to="/lists">{t("Open my lists")}</LinkButton>} /></Frame>;
}
export function Maintenance() {
  const { t } = useTranslation();
  return <Frame><EmptyState emoji="🛠️" title={t("Back in a few minutes")} text={t("We're updating CaddieMagic.")} /></Frame>;
}
