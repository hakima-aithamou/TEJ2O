// Left menu during an evaluation (formative and summative of unit 5): calendar, cheat sheet and Python glossaries.
// They open in a panel of the same page, so the student never leaves the exam (no new tab, full screen kept).
(function () {
  const base = new URL('fonctions-python/index.html', document.currentScript.src).href;
  const cal = new URL('calendrier.html', document.currentScript.src).href;
  const memo = new URL('aide-memoire-5/index.html', document.currentScript.src).href;
  const grille = new URL('grille-evaluation.html', document.currentScript.src).href;
  // The empty achievement chart is offered on the summative pages only.
  const avecGrille = /\/sommative-5\//.test(location.pathname);
  const css = document.createElement('style');
  css.textContent = `
  /* Left menu, like the left menu of the site: the glossaries open in a panel next to it. */
  .glo-btns{position:fixed;left:12px;top:90px;z-index:9510;display:flex;flex-direction:column;gap:6px;background:#0b2c23f0;border:1px solid #2c5c4a;border-radius:16px;padding:10px;box-shadow:0 4px 14px rgba(0,0,0,.35)}
  .glo-btns .glo-titre{font:700 12px system-ui,sans-serif;letter-spacing:.05em;text-transform:uppercase;color:#9fbfb2;padding:2px 6px 4px}
  .glo-btns button{display:flex;align-items:center;gap:8px;white-space:nowrap;font:700 14px system-ui,sans-serif;padding:10px 12px;border-radius:10px;border:1px solid transparent;background:transparent;color:#eaf5ef;cursor:pointer;text-align:left}
  .glo-btns button:hover{border-color:#2c5c4a;background:#163a2e}
  .glo-btns button.actif{background:#f2c879;color:#10261f}
  .glo-panneau{position:fixed;top:0;left:0;bottom:0;width:min(560px,92vw);z-index:9500;background:#0f2a22;border-right:2px solid #f2c879;box-shadow:8px 0 24px rgba(0,0,0,.4);display:flex;flex-direction:column;padding-left:var(--glo-rail,0px)}
  .glo-panneau[hidden]{display:none}
  .glo-panneau.large{width:min(1200px,96vw)!important}
  .glo-tete{display:flex;align-items:center;justify-content:space-between;padding:10px 14px;color:#f2c879;font:700 15px system-ui,sans-serif;border-bottom:1px solid #2c5c4a}
  .glo-tete button{font:700 14px system-ui,sans-serif;background:none;border:1px solid #2c5c4a;color:#eaf5ef;border-radius:8px;padding:6px 10px;cursor:pointer}
  .glo-panneau iframe{flex:1;border:0;width:100%;background:#0f2a22}
  @media(min-width:1000px){body.glo-place{padding-left:190px}}
  @media(max-width:999px){.glo-btns{top:auto;bottom:12px;flex-direction:row}.glo-btns .glo-titre{display:none}}
  @media print{.glo-btns,.glo-panneau{display:none!important}}`;
  document.head.appendChild(css);
  const btns = document.createElement('div'); btns.className = 'glo-btns';
  btns.innerHTML = '<div class="glo-titre">TEJ2O</div><button type="button" data-v="calendrier">📅 Calendrier</button><button type="button" data-v="memo">📌 Aide-mémoire</button>' + (avecGrille ? '<button type="button" data-v="grille">📋 Grille d’évaluation</button>' : '') + '<div class="glo-titre">Glossaires</div><button type="button" data-v="fonctions">🧰 Fonctions de Python</button><button type="button" data-v="operateurs">➗ Opérateurs de Python</button>';
  const pan = document.createElement('aside'); pan.className = 'glo-panneau'; pan.hidden = true;
  pan.innerHTML = '<div class="glo-tete"><span id="gloTitre"></span><button type="button" id="gloFermer">✕ Fermer</button></div><iframe title="Glossaire"></iframe>';
  let vue = '';
  function ouvrir(v) {
    if (!pan.hidden && vue === v) { fermer(); return; }
    vue = v; pan.hidden = false;
    pan.classList.toggle('large', v === 'grille');
    pan.querySelector('#gloTitre').textContent = v === 'grille' ? '📋 Grille d’évaluation' : v === 'calendrier' ? '📅 Calendrier des évaluations' : v === 'memo' ? '📌 Aide-mémoire de l’unité 5' : v === 'operateurs' ? '➗ Opérateurs de Python' : '🧰 Fonctions de Python';
    pan.querySelector('iframe').src = v === 'grille' ? grille + '?v=' + Date.now() : v === 'calendrier' ? cal + '?v=' + Date.now() : v === 'memo' ? memo + '?eval=1&v=' + Date.now() : base + '?eval=1&v=' + Date.now() + '#' + v;
    btns.querySelectorAll('button').forEach(b => b.classList.toggle('actif', b.dataset.v === v));
  }
  function fermer() { pan.hidden = true; vue = ''; btns.querySelectorAll('button').forEach(b => b.classList.remove('actif')); }
  btns.addEventListener('click', e => { const b = e.target.closest('button'); if (b) ouvrir(b.dataset.v); });
  pan.querySelector('#gloFermer').onclick = fermer;
  // The panel starts to the right of the menu, so the menu stays visible; the page leaves room for the menu on wide screens.
  const poser = () => { document.body.appendChild(pan); document.body.appendChild(btns); document.body.classList.add('glo-place');
    const largeur = () => { const nav = document.querySelector('.tej-nav'); pan.style.top = (nav ? Math.max(0, nav.getBoundingClientRect().bottom) : 0) + 'px'; pan.style.setProperty('--glo-rail', innerWidth >= 1000 ? (btns.getBoundingClientRect().right + 10) + 'px' : '0px'); pan.style.width = innerWidth >= 1000 ? 'min(' + (560 + btns.getBoundingClientRect().right + 10) + 'px,96vw)' : ''; };
    largeur(); addEventListener('resize', largeur); };
  if (document.body) poser(); else document.addEventListener('DOMContentLoaded', poser);
})();
