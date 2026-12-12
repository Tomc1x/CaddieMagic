/** Application installable et consultable hors ligne : le service worker (public/sw.js) n'est actif qu'en production. */
export function registerServiceWorker() {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      /* sans service worker, l'application fonctionne simplement en ligne */
    });
  });
}

/** À la déconnexion : les données du compte mises en cache pour le hors-ligne sont effacées. */
export function forgetOfflineData() {
  navigator.serviceWorker?.controller?.postMessage("logout");
}
