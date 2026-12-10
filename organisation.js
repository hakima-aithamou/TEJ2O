/* Course layout chosen by the teacher: order of the units on the home page (the first one is the current unit),
   order of the lessons (each lesson keeps its homework), and the titles of units and lessons.
   Stored in tej2o_layout; students read their teacher's layout with tej2o_layout_get(). */

const $$ = (s, r = document) => [...r.querySelectorAll(s)];
let L = {}, db = null, defauts = null;

// Original order and titles, read once from the page (used when the teacher has changed nothing).
function lireDefauts() {
  // Default order: open units first, latest one on top (it is the current unit), then the units still to come.
  const cartes = $$('.ucard[data-u]'), ouvertes = cartes.filter(c => !c.classList.contains('soon')).map(c => +c.dataset.u).sort((a, b) => b - a);
  const d = {ordre: [...ouvertes, ...cartes.filter(c => c.classList.contains('soon')).map(c => +c.dataset.u).sort((a, b) => a - b)], unites: {}, lecons: {}, titres: {}};
  $$('.ucard[data-u]').forEach(c => { d.unites[c.dataset.u] = c.querySelector('.ut-t').textContent.trim(); });
  $$('section.unit[data-unit]').forEach(sec => $$('.lgrid', sec).forEach((g, i) => {
    d.lecons[sec.dataset.unit + '-' + i] = $$('.lcard[data-n]', g).map(c => +c.dataset.n);
  }));
  $$('.lcard[data-n]').forEach(c => { d.titres[c.dataset.n] = c.querySelector('h3').textContent.trim(); });
  return d;
}

const ordreUnites = () => {
  const o = (L.ordre || []).filter(u => defauts.ordre.includes(u));
  return [...o, ...defauts.ordre.filter(u => !o.includes(u))];
};
const ordreGrille = k => {
  const base = defauts.lecons[k] || [], o = ((L.lecons || {})[k] || []).filter(n => base.includes(n));
  return [...o, ...base.filter(n => !o.includes(n))];
};
const titreUnite = u => (L.unites || {})[u] || defauts.unites[u];
const titreLecon = n => (L.titres || {})[n] || defauts.titres[n];

// Display number of a lesson inside its unit, following the chosen order.
export function numero(n) {
  for (const sec of $$('section.unit[data-unit]')) {
    const tout = $$('.lgrid', sec).flatMap((g, i) => ordreGrille(sec.dataset.unit + '-' + i));
    const k = tout.indexOf(n);
    if (k >= 0) return k + 1;
  }
  return n > 6 ? n - 6 : n;
}

export function appliquer() {
  // Units: the first one goes in "Unité en cours", the others below in the chosen order.
  const ordre = ordreUnites(), cour = document.getElementById('uCourante'), autres = document.getElementById('uAutres');
  ordre.forEach((u, i) => { const c = document.querySelector(`.ucard[data-u="${u}"]`); if (c) (i === 0 ? cour : autres).append(c); });
  for (const u of ordre) {
    const t = titreUnite(u), c = document.querySelector(`.ucard[data-u="${u}"]`);
    if (c && document.activeElement !== c.querySelector('.ut-t')) c.querySelector('.ut-t').textContent = t;
    if (c?.tagName === 'A') c.setAttribute('aria-label', `Unité ${u} : ${t}`);
    // Menu entries and unit headers that read "Unité N · title".
    $$('.menu .sub > a > span, .eyebrow').filter(e => e.textContent.startsWith(`Unité ${u} · `)).forEach(e => { e.textContent = `Unité ${u} · ${t}`; });
  }
  // Menu: units in the same order as the home page.
  const subs = $$('.menu .sub');
  if (subs.length) { const p = subs[0].parentNode; ordre.forEach(u => { const s = subs.find(x => x.querySelector('a > span')?.textContent.startsWith(`Unité ${u} · `)); if (s) p.append(s); }); }
  // Lessons: order inside each group, then numbers and titles.
  $$('section.unit[data-unit]').forEach(sec => $$('.lgrid', sec).forEach((g, i) => {
    ordreGrille(sec.dataset.unit + '-' + i).forEach(n => { const c = g.querySelector(`.lcard[data-n="${n}"]`); if (c) g.append(c); });
  }));
  $$('.lcard[data-n]').forEach(c => {
    const n = +c.dataset.n, h = c.querySelector('h3');
    c.querySelector('.lnum').textContent = 'Leçon ' + numero(n);
    if (document.activeElement !== h) h.textContent = titreLecon(n);
  });
  $$('.m-lecon[data-lecon]').sort((a, b) => numero(+a.dataset.lecon) - numero(+b.dataset.lecon)).forEach(a => {
    const n = +a.dataset.lecon; a.querySelector('span').textContent = `Leçon ${numero(n)} · ${titreLecon(n)}`;
    // Keep each menu item in its own column (algorithms / Python).
    a.parentNode.append(a);
  });
}

// ---------- Teacher: organize mode ----------
let tEnr = null;
function enregistrer() {
  clearTimeout(tEnr);
  const z = document.getElementById('orgEtat'); if (z) z.textContent = '⏳ Enregistrement…';
  tEnr = setTimeout(async () => {
    const {error} = await db.from('tej2o_layout').upsert({data: L, updated_at: new Date().toISOString()}, {onConflict: 'teacher_id'});
    if (z) z.textContent = error ? '⚠️ Non enregistré : ' + error.message : '✓ Enregistré';
  }, 500);
}

function deplacerUnite(u, d) {
  const o = ordreUnites(), i = o.indexOf(u), j = i + d;
  if (j < 0 || j >= o.length) return;
  [o[i], o[j]] = [o[j], o[i]]; L.ordre = o; appliquer(); enregistrer();
}
function deplacerLecon(k, n, d) {
  const o = ordreGrille(k), i = o.indexOf(n), j = i + d;
  if (j < 0 || j >= o.length) return;
  [o[i], o[j]] = [o[j], o[i]]; (L.lecons ||= {})[k] = o; appliquer(); enregistrer();
}
const cleGrille = card => { const sec = card.closest('section.unit'), g = card.closest('.lgrid'); return sec.dataset.unit + '-' + $$('.lgrid', sec).indexOf(g); };

function outils(prev, next) {
  const b = document.createElement('span'); b.className = 'org-outils';
  b.innerHTML = `<button type="button" data-org="-1" title="${prev}">◀</button><span class="org-poignee" title="Glisser pour déplacer">⠿</span><button type="button" data-org="1" title="${next}">▶</button>`;
  return b;
}

function activerEdition(on) {
  document.body.classList.toggle('organiser', on);
  document.getElementById('orgBtn').textContent = on ? '✓ Terminer' : '✏️ Organiser';
  document.getElementById('orgAide').hidden = !on;
  $$('.ucard[data-u]').forEach(c => {
    c.draggable = on; c.querySelector('.ut-t').contentEditable = on ? 'plaintext-only' : 'false';
    if (on && !c.querySelector('.org-outils')) c.append(outils('Monter cette unité', 'Descendre cette unité'));
  });
  $$('.lcard[data-n]').forEach(c => {
    c.draggable = on; c.querySelector('h3').contentEditable = on ? 'plaintext-only' : 'false';
    if (on && !c.querySelector('.org-outils')) c.append(outils('Avancer cette leçon', 'Reculer cette leçon'));
  });
  if (!on) $$('.org-outils').forEach(x => x.remove());
}

export async function initOrganisation(client, teacher) {
  db = client;
  // Wrap each unit title in its own span so that it can be edited without touching the status badges.
  $$('.ucard[data-u] .utitre').forEach(t => {
    if (t.querySelector('.ut-t')) return;
    const s = document.createElement('span'); s.className = 'ut-t';
    while (t.firstChild && !(t.firstChild.classList?.contains('uetat'))) s.append(t.firstChild);
    t.prepend(s);
  });
  defauts = lireDefauts();
  try { const {data} = await db.rpc('tej2o_layout_get'); L = data && typeof data === 'object' ? data : {}; } catch (e) { L = {}; }
  appliquer();
  if (!teacher) return;

  const barre = document.createElement('div'); barre.className = 'org-barre';
  barre.innerHTML = `<div id="orgAide" class="org-aide" hidden><b>Mode organisation</b> · Glisse une carte ou utilise ◀ ▶ pour changer l’ordre. Clique sur un titre pour le modifier. La première unité devient « Unité en cours ». <span id="orgEtat"></span> <button type="button" id="orgReset" class="org-lien">Revenir à l’ordre d’origine</button></div><button type="button" id="orgBtn">✏️ Organiser</button>`;
  document.body.append(barre);
  let on = false;
  document.getElementById('orgBtn').onclick = () => { on = !on; activerEdition(on); };
  document.getElementById('orgReset').onclick = () => { if (!confirm('Remettre l’ordre et les titres d’origine ?')) return; L = {}; appliquer(); enregistrer(); };

  // In organize mode, cards are not links.
  document.addEventListener('click', e => {
    if (!on) return;
    const b = e.target.closest('[data-org]');
    if (b) {
      e.preventDefault(); e.stopPropagation();
      const d = +b.dataset.org, u = b.closest('.ucard[data-u]'), l = b.closest('.lcard[data-n]');
      if (u) deplacerUnite(+u.dataset.u, d); else if (l) deplacerLecon(cleGrille(l), +l.dataset.n, d);
      return;
    }
    if (e.target.closest('.ucard[data-u], .lcard[data-n]')) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  // Titles: saved when leaving the field (an empty title goes back to the original one). Enter ends the edit.
  document.addEventListener('keydown', e => { if (on && e.key === 'Enter' && e.target.isContentEditable) { e.preventDefault(); e.target.blur(); } });
  document.addEventListener('focusout', e => {
    if (!on || !e.target.isContentEditable) return;
    const t = e.target.textContent.replace(/\s+/g, ' ').trim(), u = e.target.closest('.ucard[data-u]'), l = e.target.closest('.lcard[data-n]');
    if (u) { const k = u.dataset.u; L.unites ||= {}; if (!t || t === defauts.unites[k]) delete L.unites[k]; else L.unites[k] = t; }
    else if (l) { const k = l.dataset.n; L.titres ||= {}; if (!t || t === defauts.titres[k]) delete L.titres[k]; else L.titres[k] = t; }
    else return;
    appliquer(); enregistrer();
  });
  // Drag and drop: a unit onto another unit, or a lesson onto another lesson of the same group.
  let tire = null;
  document.addEventListener('dragstart', e => {
    if (!on) return;
    if (e.target.isContentEditable) { e.preventDefault(); return; }
    tire = e.target.closest?.('.ucard[data-u], .lcard[data-n]'); if (tire) { tire.classList.add('org-tire'); e.dataTransfer.effectAllowed = 'move'; }
  });
  document.addEventListener('dragend', () => { tire?.classList.remove('org-tire'); $$('.org-cible').forEach(x => x.classList.remove('org-cible')); tire = null; });
  const cible = e => {
    if (!tire) return null;
    const c = e.target.closest?.(tire.classList.contains('ucard') ? '.ucard[data-u]' : '.lcard[data-n]');
    if (!c || c === tire) return null;
    if (c.classList.contains('lcard') && cleGrille(c) !== cleGrille(tire)) return null;
    return c;
  };
  document.addEventListener('dragover', e => { const c = cible(e); if (c) { e.preventDefault(); $$('.org-cible').forEach(x => x !== c && x.classList.remove('org-cible')); c.classList.add('org-cible'); } });
  document.addEventListener('drop', e => {
    const c = cible(e); if (!c) return; e.preventDefault();
    if (tire.classList.contains('ucard')) {
      const o = ordreUnites().filter(u => u !== +tire.dataset.u); o.splice(o.indexOf(+c.dataset.u) + (ordreUnites().indexOf(+tire.dataset.u) < ordreUnites().indexOf(+c.dataset.u) ? 1 : 0), 0, +tire.dataset.u);
      L.ordre = o;
    } else {
      const k = cleGrille(tire), base = ordreGrille(k), a = +tire.dataset.n, b = +c.dataset.n;
      const o = base.filter(n => n !== a); o.splice(o.indexOf(b) + (base.indexOf(a) < base.indexOf(b) ? 1 : 0), 0, a);
      (L.lecons ||= {})[k] = o;
    }
    appliquer(); enregistrer();
  });
}
