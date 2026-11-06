import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterEach, beforeEach } from "vitest";
import i18n from "@/i18n";

// Les pages sont chargées à la demande : en exécution parallèle, le premier affichage peut dépasser 1 s.
configure({ asyncUtilTimeout: 15000 });

beforeEach(() => {
  localStorage.clear();
  document.cookie = "csrftoken=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
  void i18n.changeLanguage("en");
});

afterEach(() => cleanup());

// jsdom n'implémente pas ces API
window.scrollTo = () => {};
if (!window.matchMedia) {
  window.matchMedia = (q: string) =>
    ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false, onchange: null }) as MediaQueryList;
}
