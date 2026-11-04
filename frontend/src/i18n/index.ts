import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { fr } from "./fr";

/** Les clés SONT les textes anglais (langue par défaut). Seul le français a un dictionnaire. */
const saved = localStorage.getItem("lang");
const initial = saved ?? "en"; // anglais par défaut (priorité produit)

void i18n.use(initReactI18next).init({
  resources: { fr: { translation: fr } },
  lng: initial,
  fallbackLng: "en",
  keySeparator: false,
  nsSeparator: false,
  interpolation: { escapeValue: false },
  returnEmptyString: false,
});

document.documentElement.lang = initial;
export function setLang(lng: "en" | "fr") {
  localStorage.setItem("lang", lng);
  document.documentElement.lang = lng;
  void i18n.changeLanguage(lng);
}
export default i18n;
