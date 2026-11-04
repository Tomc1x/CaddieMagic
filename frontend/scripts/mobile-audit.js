// Audit mobile à coller dans la console du navigateur (ou evaluate_script), avec la fenêtre en 320, 360 et 390 px de large.
// Signale : débordement horizontal, éléments hors écran, zones tactiles < 44 px. Résultat attendu : issues = []
async () => {
  const routes = ["/","/more","/search","/products/new","/products/milk","/products/milk/edit","/products/milk/prices","/lists","/lists/sat","/lists/sat/stores","/lists/sat/shop","/stores","/stores/centre","/stores/centre/aisles","/stock","/stock/s1","/receipts/scan","/receipts/r1","/spending","/recipes","/recipes/new","/recipes/carbonara","/planner","/planner/2026-11-06/evening","/next-trip","/notifications","/settings","/settings/household","/settings/utensils","/settings/habits","/settings/integrations","/login","/signup","/onboarding","/scan"];
  const W = innerWidth, out = [];
  for (const r of routes) {
    history.pushState({}, '', r); dispatchEvent(new PopStateEvent('popstate'));
    await new Promise(res => setTimeout(res, 450));
    const over = document.documentElement.scrollWidth - W;
    const bad = [];
    document.querySelectorAll('body *').forEach(el => {
      const b = el.getBoundingClientRect();
      if (b.width === 0 || b.height === 0) return;
      if (getComputedStyle(el).position === 'fixed') return;
      if (b.right > W + 1 && !el.closest('.overflow-x-auto')) bad.push((el.tagName + '.' + (el.className?.toString().split(' ').slice(0,3).join('.'))).slice(0,60) + ' r=' + Math.round(b.right));
    });
    const small = [...document.querySelectorAll('a, button, input, select, [role=checkbox], [role=switch], [role=radio]')].filter(el => {
      const b = el.getBoundingClientRect(); if (!b.width || !b.height) return false;
      if (el.textContent.trim() === 'Skip to content') return false;
      if (el.tagName === 'A' && b.height >= 40) return false;
      if (el.closest('p') && el.tagName === 'A') return false; // lien dans une phrase
      return b.height < 43 || b.width < 43;
    }).map(el => (el.getAttribute('aria-label') || el.textContent.trim() || el.tagName).slice(0,22) + ' ' + Math.round(el.getBoundingClientRect().width) + 'x' + Math.round(el.getBoundingClientRect().height));
    if (over > 0 || bad.length || small.length) out.push({ r, over, bad: [...new Set(bad)].slice(0,3), small: [...new Set(small)].slice(0,5) });
  }
  return { width: W, issues: out };
}
