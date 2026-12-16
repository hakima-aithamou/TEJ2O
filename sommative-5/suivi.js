import {createClient} from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.0/+esm';
const PARAM_EXAM = new URLSearchParams(location.search).get('exam');
// ?exam=sommative5r : the make-up summative (absent students), authorized student by student.
const {EXAMEN: SOMMATIVE, LETTRES} = await import(PARAM_EXAM === 'sommative5r' ? './questions-reprise.js' : './questions.js');
const REPRISE = SOMMATIVE.id === 'sommative5r';
/* Teacher follow-up of the locked summative test:
   open / close it for a class, see live who is working, blocked or done, unlock, reopen for one student,
   and read each copy with the automatic marking (multiple choice, ordering, Python tests). */
const URL_SB = 'https://dcnfxwtszqeqfaxlbfbl.supabase.co', KEY = 'sb_publishable_UTy7pKbk6xnw6mjRoy08GQ_5OuU1ymE';
const FN_A = URL_SB + '/functions/v1/assiduite';
const db = createClient(URL_SB, KEY);
const app = document.getElementById('app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
// ?exam=formative5 : the formative used as a rehearsal in locked mode (no copy view: its answers stay in the page).
// ?exam=formative5r : the make-up formative (other questions), authorized student by student.
const FORMATIVE = PARAM_EXAM === 'formative5r'
  ? {id: 'formative5r', titre: 'Formative de reprise de l’unité 5 (absents)', duree: 60, parties: [], repetition: true, page: 'reprise.html', reprise: true}
  : {id: 'formative5', titre: 'Formative de l’unité 5 en mode examen (répétition)', duree: 60, parties: [], repetition: true, page: 'index.html'};
const EXAMEN = /^formative5r?$/.test(PARAM_EXAM || '') ? FORMATIVE : SOMMATIVE;
const QUESTIONS = EXAMEN.parties.flatMap(p => p.questions);
let T = null, classe = new URLSearchParams(location.search).get('classe'), copies = [], rel = null, cle = null, ouverte = null, sondage = null;

async function api(body) {
  const {data: {session}} = await db.auth.getSession();
  const r = await fetch(FN_A, {method: 'POST', headers: {'content-type': 'application/json', apikey: KEY, authorization: 'Bearer ' + session.access_token}, body: JSON.stringify(body)});
  const d = await r.json().catch(() => ({error: 'Réponse illisible du serveur.'}));
  if (!r.ok || d.error) throw new Error(d.error || 'Action impossible.');
  return d;
}
const heure = t => t ? new Date(t).toLocaleTimeString('fr-CA', {hour: '2-digit', minute: '2-digit'}) : '';
const eleves = () => {
  const ids = new Set(T.members.filter(m => m.class_id === classe).map(m => m.student_id));
  return T.students.filter(s => ids.has(s.id)).sort((a, b) => (a.last_name + a.first_name).localeCompare(b.last_name + b.first_name, 'fr'));
};
const nomDe = id => { const s = T.students.find(x => x.id === id); return s ? s.first_name + ' ' + s.last_name : 'Élève'; };
function message(t, ok) { const m = document.getElementById('msg'); if (m) { m.textContent = t; m.className = 'etat ' + (ok ? 'ok' : 'ko'); } }

async function charger() {
  const [{data: c, error: e1}, {data: r, error: e2}] = await Promise.all([
    db.from('tej2o_exams').select('*').eq('class_id', classe).eq('exam_id', EXAMEN.id),
    db.from('tej2o_releases').select('enabled,available_at').eq('class_id', classe).eq('activity_id', EXAMEN.id).maybeSingle()]);
  if (e1 || e2) throw (e1 || e2);
  copies = c || []; rel = r;
  // Students chosen by the teacher (Publications → 👥): no row = the whole class.
  const {data: ac} = await db.from('tej2o_access').select('student_ids').eq('class_id', classe).eq('activity_id', EXAMEN.id).maybeSingle();
  permis = ac ? new Set(ac.student_ids || []) : null;
  // Rehearsal: the answer key of the formative is published for the whole class ("corrige" + id).
  if (EXAMEN.repetition) {
    const {data: k} = await db.from('tej2o_releases').select('enabled').eq('class_id', classe).eq('activity_id', 'corrige' + EXAMEN.id).maybeSingle();
    corrigeOuvert = !!(k && k.enabled);
  }
}
let corrigeOuvert = false, permis = null;

// Formative: the student's self-assessment of the written parts after reading the key (no mark).
const NOMS_AE = {e0: 'P4 q1', e1: 'P4 q2', e2: 'P4 q3', e3: 'P4 q4', ecrire: 'P6', py1: 'P7 prog. 1', py2: 'P7 prog. 2'};
function autoEvalTexte(ev) {
  if (!ev || !Object.keys(ev).length) return '<span class="small">pas encore faite</span>';
  const n = v => Object.values(ev).filter(x => x === v).length;
  const revoir = Object.keys(ev).filter(k => ev[k] !== 'ok').map(k => (ev[k] === 'revoir' ? '✗ ' : '½ ') + (NOMS_AE[k] || k));
  return `✓ ${n('ok')} · ½ ${n('presque')} · ✗ ${n('revoir')}${revoir.length ? `<br><span class="small">${esc(revoir.join(', '))}</span>` : ''}`;
}
function autoTexte(a) {
  if (!a || EXAMEN.repetition) return '';
  return `Choix multiples : ${a.qcm}/${a.qcm_total} · C14 : ${a.ordre_14}/${a.ordre_14_total} · C15 : ${a.ordre_15}/${a.ordre_15_total}`;
}

function afficher() {
  const ouvert = !!(rel && rel.enabled && (!rel.available_at || new Date(rel.available_at) <= new Date()));
  const lignes = eleves().map(s => {
    const c = copies.find(x => x.student_id === s.id);
    // A row created only by an authorization (no answer, no exit yet) is shown as "not started".
    const autorise = c && c.status === 'en_cours' && c.exception && !c.exits && !Object.keys(c.answers || {}).length;
    const st = !c || autorise ? 'aucune' : c.status;
    const lib = permis && !permis.has(s.id) && !c ? '🚫 Non autorisé' : autorise ? 'Pas commencée' : {aucune: 'Pas commencée', en_cours: 'En cours', bloquee: '🔒 Bloquée', soumise: EXAMEN.repetition ? '✓ Terminée' : '✓ Envoyée'}[st];
    const dernier = c && c.exit_log.length ? c.exit_log[c.exit_log.length - 1] : null;
    const sorties = c ? `${c.exits}${dernier ? ` <span class="small">(dernière : ${heure(dernier.t)}, ${esc(dernier.raison)})</span>` : ''}` : '';
    const actions = [
      st === 'bloquee' ? `<button data-debloquer="${s.id}">Débloquer</button>` : '',
      st === 'en_cours' && !autorise ? `<button class="danger-btn" data-bloquer="${s.id}" title="Bloquer cet élève (par exemple en cas de tricherie)">🔒 Bloquer</button>` : '',
      !EXAMEN.repetition && (st === 'soumise' || (c && st !== 'aucune')) ? `<button class="secondaire" data-voir="${s.id}">Voir la copie</button>` : '',
      EXAMEN.repetition && c && commence(c) ? lienCopieFormative(s) : '',
      !ouvert && st !== 'soumise' ? `<button class="secondaire" data-exception="${s.id}" data-on="${c && c.exception ? 0 : 1}">${REPRISE || EXAMEN.reprise ? (c && c.exception ? 'Retirer l’autorisation' : '✓ Autoriser la reprise') : (c && c.exception ? 'Retirer la reprise' : 'Rouvrir pour cet élève')}</button>` : ''
    ].join(' ');
    return `<tr><td>${esc(s.first_name)} ${esc(s.last_name)}</td><td><span class="st ${st}">${lib}</span>${c && c.exception ? ' <span class="small">reprise permise</span>' : ''}</td><td>${sorties}</td><td>${c && c.status === 'soumise' ? (EXAMEN.repetition ? autoEvalTexte(c.self_eval) : autoTexte(c.auto)) + ` <span class="small">${heure(c.submitted_at)}</span>` : ''}</td><td>${actions}</td></tr>`;
  }).join('');
  const nb = st => copies.filter(c => c.status === st).length;
  const tab = document.getElementById('tableau');
  tab.innerHTML = `<div class="intro"><div><h1>${EXAMEN.reprise ? 'Formative de reprise (élèves absents)' : EXAMEN.repetition ? 'Répétition : formative en mode examen' : REPRISE ? 'Sommative de reprise (élèves absents)' : 'Suivi de la sommative'}</h1>${REPRISE || EXAMEN.reprise ? '<p class="small">Laisse ' + (EXAMEN.reprise ? 'la formative de reprise fermée' : 'la sommative fermée') + ' et clique sur « ✓ Autoriser la reprise » pour chaque élève absent : lui seul pourra la faire, en mode examen.</p>' : ''}<p class="small">${esc(EXAMEN.titre)} · ${EXAMEN.duree} minutes · page mise à jour toutes les 5 secondes</p></div></div>
    <div class="card"><div class="outils" style="flex-wrap:wrap">
      <label>Classe : <select id="classe">${T.classes.map(c => `<option value="${c.id}" ${c.id === classe ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
      <span class="st ${ouvert ? 'en_cours' : 'aucune'}">${ouvert ? 'Ouverte' : 'Fermée'}${EXAMEN.repetition ? ' en mode examen' : ''}</span>
      <button id="basculer">${EXAMEN.repetition ? (ouvert ? 'Fermer le mode examen' : 'Ouvrir en mode examen') : (ouvert ? 'Fermer la sommative' : 'Ouvrir la sommative')}</button>
      ${EXAMEN.repetition ? '<a href="../formative-5/' + EXAMEN.page + '" target="_blank" rel="noopener" style="color:var(--gold)">Voir la formative' + (EXAMEN.reprise ? ' de reprise' : '') + ' ↗</a>' : '<a href="index.html' + (REPRISE ? '?reprise=1' : '') + '" target="_blank" rel="noopener" style="color:var(--gold)">Aperçu des questions ↗</a> <a href="' + (REPRISE ? 'sommative-unite5-reprise.pdf' : 'sommative-unite5.pdf') + '" target="_blank" rel="noopener" style="color:var(--gold)">🖨 Version imprimable (PDF) ↗</a>\n      <button class="secondaire" id="exporter">⬇ Exporter les copies (CSV)</button>'}
      ${EXAMEN.repetition ? `<button class="secondaire" id="corrige">${corrigeOuvert ? '📖 Corrigé publié — le retirer' : '📖 Publier le corrigé'}</button>` : ''}
      <span id="msg" class="etat"></span></div>
      <p class="small">En cours : ${nb('en_cours')} · Bloquées : ${nb('bloquee')} · Envoyées : ${nb('soumise')} · Élèves : ${eleves().length}</p></div>
    <table class="suivi"><thead><tr><th>Élève</th><th>État</th><th>Sorties</th><th>${EXAMEN.repetition ? 'Autoévaluation de l’élève (parties 4, 6, 7)' : 'Correction automatique'}</th><th>Actions</th></tr></thead><tbody>${lignes || '<tr><td colspan="5">Aucun élève dans cette classe.</td></tr>'}</tbody></table>`;
  document.getElementById('classe').onchange = e => { classe = e.target.value; ouvreCopie = null; document.getElementById('copie').innerHTML = ''; history.replaceState(null, '', '?' + (PARAM_EXAM ? 'exam=' + PARAM_EXAM + '&' : '') + 'classe=' + classe); rafraichir(); };
  document.getElementById('basculer').onclick = () => basculer(!ouvert);
  if (document.getElementById('exporter')) document.getElementById('exporter').onclick = exporter;
  if (document.getElementById('corrige')) document.getElementById('corrige').onclick = async () => {
    const {error} = await db.from('tej2o_releases').upsert({class_id: classe, activity_id: 'corrige' + EXAMEN.id, enabled: !corrigeOuvert, available_at: null}, {onConflict: 'class_id,activity_id'});
    if (error) message('Impossible : ' + error.message); else { message(corrigeOuvert ? 'Corrigé retiré.' : 'Corrigé publié : les élèves qui ont terminé peuvent le voir.', true); rafraichir(); }
  };
  // Teacher block (e.g. cheating): the student's screen locks within a few seconds; unlock as usual.
  tab.querySelectorAll('[data-bloquer]').forEach(b => b.onclick = async () => {
    const qui = nomDe(b.dataset.bloquer);
    if (!confirm('Bloquer ' + qui + ' ? Son écran se bloque dans quelques secondes. Ses réponses sont gardées, et tu pourras le débloquer avec « Débloquer ».')) return;
    b.disabled = true;
    const {error} = await db.rpc('tej2o_exam_teacher_block', {p_class: classe, p_student: b.dataset.bloquer, p_exam: EXAMEN.id, p_reason: 'bloqué par l’enseignante'});
    if (error) { b.disabled = false; message('Impossible : ' + error.message); } else { message(qui + ' est bloqué(e).', true); rafraichir(); }
  });
  tab.querySelectorAll('[data-debloquer]').forEach(b => b.onclick = async () => {
    b.disabled = true;
    const {error} = await db.rpc('tej2o_exam_unlock', {p_class: classe, p_student: b.dataset.debloquer, p_exam: EXAMEN.id});
    if (error) message('Impossible : ' + error.message); else { message(nomDe(b.dataset.debloquer) + ' peut reprendre.', true); rafraichir(); }
  });
  tab.querySelectorAll('[data-exception]').forEach(b => b.onclick = async () => {
    const {error} = await db.rpc('tej2o_exam_exception', {p_class: classe, p_student: b.dataset.exception, p_exam: EXAMEN.id, p_on: b.dataset.on === '1'});
    if (error) message('Impossible : ' + error.message); else rafraichir();
  });
  tab.querySelectorAll('[data-voir]').forEach(b => b.onclick = () => voirCopie(b.dataset.voir));
}

async function basculer(on) {
  const {error} = await db.from('tej2o_releases').upsert({class_id: classe, activity_id: EXAMEN.id, enabled: on, available_at: null}, {onConflict: 'class_id,activity_id'});
  if (error) message('Impossible : ' + error.message); else rafraichir();
}

/* ---------- One student's copy ---------- */
let ouvreCopie = null;
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
function testReussi(sortie, attendu) {
  const lignes = String(sortie || '').split('\n').map(x => x.trim()).filter(Boolean);
  const der = norm(lignes[lignes.length - 1] || '');
  return /^\d+$/.test(attendu) ? new RegExp('(^|[^0-9])' + attendu + '([^0-9]|$)').test(der) : der.includes(norm(attendu));
}

async function voirCopie(id, silencieux) {
  ouvreCopie = id;
  const c = copies.find(x => x.student_id === id); if (!c) return;
  if (!cle) { const {data, error} = await db.rpc('tej2o_exam_key', {p_exam: EXAMEN.id}); if (error) { message('Corrigé illisible : ' + error.message); return; } cle = data; }
  const r = Object.assign({qcm: {}, ordre: {}, ecrit: {}}, c.answers);
  let h = `<div class="card copie"><div class="outils" style="justify-content:space-between"><h2 style="margin:0">Copie de ${esc(nomDe(id))}</h2><button class="secondaire" id="fermerCopie">Fermer la copie</button></div>
    <p class="small">${{en_cours: 'En cours', bloquee: 'Bloquée', soumise: 'Envoyée à ' + heure(c.submitted_at)}[c.status]} · sorties : ${c.exits} · déblocages : ${c.unlocks}</p>`;
  for (const p of EXAMEN.parties) {
    h += `<h3 style="margin-top:18px">Partie ${p.id} — ${esc(p.titre)}</h3>`;
    for (const q of p.questions) {
      if (q.type === 'qcm') {
        const donne = r.qcm[q.n], bon = cle.qcm[q.n];
        h += `<p><b>${q.n}.</b> ${esc(q.texte)}<br>Réponse : <span class="${donne === bon ? 'bon' : 'faux'}">${donne ? donne + ') ' + esc(q.opts[LETTRES.indexOf(donne)]) : '(aucune)'} ${donne === bon ? '✓' : '✗'}</span>${donne === bon ? '' : ` · bonne réponse : <b>${bon}) ${esc(q.opts[LETTRES.indexOf(bon)])}</b>`}<br><span class="small">${esc(cle.why[q.n] || '')}</span></p>`;
      } else if (q.type === 'ordre') {
        const donne = r.ordre[q.n] || [], bons = cle.ordre[q.n];
        const meilleur = bons.reduce((m, o) => { const n = o.filter((x, i) => x === donne[i]).length; return n > m.n ? {n, o} : m; }, {n: -1, o: bons[0]});
        h += `<p><b>${q.n}.</b> ${esc(q.texte)}<br>Ordre donné : ${q.etapes.map((_, i) => `<span class="${donne[i] === meilleur.o[i] ? 'bon' : 'faux'}">${donne[i] || '—'}</span>`).join(', ')} · ${meilleur.n}/${q.etapes.length}<br><span class="small">${esc(cle.ordre_note[q.n])}</span></p>`;
      } else {
        const e = cle.ecrit[q.n], txt = r.ecrit[q.n] || '';
        h += `<div style="margin:12px 0"><p><b>${q.n}.</b> ${esc(q.texte)}</p><div class="py-grille"><div><p class="small">Réponse de l’élève :</p><pre class="algo">${esc(txt) || '(vide)'}</pre>`;
        if (q.type === 'python') h += `<div class="outils"><button data-tests="${q.n}">▶ Lancer les tests</button></div><ul class="tests" id="tests${q.n}"></ul>`;
        h += `</div><div><p class="small">Modèle :</p><pre class="algo">${esc(e.modele)}</pre><div class="verif"><p class="small"><b>À vérifier :</b></p>${e.verif.map(v => `<label><input type="checkbox"> ${esc(v)}</label>`).join('')}</div></div></div></div>`;
      }
    }
  }
  if (c.auto) h += `<p><b>Correction automatique :</b> ${autoTexte(c.auto)}. Les questions ${QUESTIONS.filter(q => q.type !== 'qcm' && q.type !== 'ordre').map(q => q.n).join(', ')} sont à corriger avec le modèle et la liste « À vérifier ».</p>`;
  h += '</div>';
  const zone = document.getElementById('copie'); zone.innerHTML = h;
  document.getElementById('fermerCopie').onclick = () => { ouvreCopie = null; zone.innerHTML = ''; };
  zone.querySelectorAll('[data-tests]').forEach(b => b.onclick = () => lancerTests(b.dataset.tests, r.ecrit[b.dataset.tests] || '', b));
  if (!silencieux) zone.scrollIntoView({behavior: 'smooth'});
}

async function lancerTests(n, code, bouton) {
  const ul = document.getElementById('tests' + n);
  if (!window.PYTHON) { ul.innerHTML = '<li>Python n’a pas pu être chargé.</li>'; return; }
  bouton.disabled = true; ul.innerHTML = '<li>Chargement de Python et exécution…</li>';
  const res = [];
  for (const t of cle.ecrit[n].tests) {
    let r; try { r = await window.PYTHON.run(code, t.in, false); } catch (e) { r = {error: String(e.message || e)}; }
    const ok = !r.error && !r.stopped && testReussi(r.out, t.attendu);
    res.push(`<li class="${ok ? 'bon' : 'faux'}">${ok ? '✓' : '✗'} entrées ${esc(t.in.join(', '))} → attendu « ${esc(t.attendu)} » ; affiché : « ${esc((r.out || '').trim().split('\n').pop() || '')} »${r.error ? ' — erreur : ' + esc(window.PYTHON.explain(r.error).text || r.error) : ''}${r.stopped ? ' — arrêté (trop long)' : ''}</li>`);
  }
  const nb = res.filter(x => x.includes('class="bon"')).length;
  ul.innerHTML = res.join('') + `<li><b>${nb}/${res.length} tests réussis</b></li>`;
  bouton.disabled = false;
}

/* ---------- CSV export of all copies ---------- */
function exporter() {
  const cel = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const tete = ['Élève', 'État', 'Sorties', 'Choix multiples (sur ' + QUESTIONS.filter(q => q.type === 'qcm').length + ')', 'C14 (sur 6)', 'C15 (sur 9)', ...QUESTIONS.filter(q => q.type === 'qcm').map(q => 'Q' + q.n), ...QUESTIONS.filter(q => q.type === 'court').map(q => 'Q' + q.n + ' réponse'), 'Q14', 'Q15', 'Q16 pseudocode', 'Q17 Python', 'Note (%)', 'Niveau', 'Publiée'];
  const lignes = eleves().map(s => {
    const c = copies.find(x => x.student_id === s.id); const r = Object.assign({qcm: {}, ordre: {}, ecrit: {}}, c?.answers); const a = c?.auto || {};
    return [s.first_name + ' ' + s.last_name, c ? c.status : 'pas commencée', c?.exits ?? '', a.qcm ?? '', a.ordre_14 ?? '', a.ordre_15 ?? '',
      ...QUESTIONS.filter(q => q.type === 'qcm').map(q => r.qcm[q.n] || ''), ...QUESTIONS.filter(q => q.type === 'court').map(q => r.ecrit[q.n] || ''), (r.ordre[14] || []).join(''), (r.ordre[15] || []).join(''), r.ecrit[16] || '', r.ecrit[17] || '', notes.get(s.id)?.pct ?? '', notes.get(s.id)?.niveau ?? '', notes.get(s.id)?.publiee ? 'oui' : 'non'].map(cel).join(';');
  });
  const blob = new Blob(['﻿' + [tete.map(cel).join(';'), ...lignes].join('\r\n')], {type: 'text/csv;charset=utf-8'});
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
  a.download = (REPRISE ? 'sommative-reprise-unite5-' : 'sommative-unite5-') + (T.classes.find(c => c.id === classe)?.name || 'classe').replace(/[^\w-]+/g, '_') + '.csv';
  document.body.append(a); a.click(); a.remove();
}

/* ---------- Marks of the summative (Ontario levels 1- to 4+) ----------
   The teacher types a percentage (the level follows) or chooses the level directly. A mark stays hidden from the
   student until the teacher publishes it (table tej2o_exam_marks, column publiee). */
const NIVEAUX = ['4+', '4', '4-', '3+', '3', '3-', '2+', '2', '2-', '1+', '1', '1-', 'R'];
const niveau = p => p == null || p === '' || isNaN(p) ? '' : p >= 95 ? '4+' : p >= 87 ? '4' : p >= 80 ? '4-' : p >= 77 ? '3+' : p >= 73 ? '3' : p >= 70 ? '3-' : p >= 67 ? '2+' : p >= 63 ? '2' : p >= 60 ? '2-' : p >= 57 ? '1+' : p >= 53 ? '1' : p >= 50 ? '1-' : 'R';
let notes = new Map(), sigNotes = '';
/* Formative (teacher only): suggested mark from the parts corrected by the page (1, 2, 3, 5: share of right boxes)
   and the student's self-assessment of parts 4, 6, 7 (✓ = 1, ½ = 0.5, ✗ = 0). Each part counts the same.
   The expected answers are read from the formative page itself, like the page does. */
let attenduF = null;
const normF = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[«»"“”]/g, '"').replace(/\s+/g, '').toLowerCase();
async function chargerCleFormative() {
  if (attenduF) return;
  const html = await (await fetch('../formative-5/' + EXAMEN.page)).text();
  const m = html.match(/const F = (\{.*?\});\n/); if (!m) throw new Error('corrigé de la formative introuvable');
  const F = JSON.parse(m[1]);
  const a = {1: F.mots.map((x, i) => [`m${i}`, [x[1]]]), 2: F.vf.map((v, i) => [`v${i}`, [v[1] ? 'V' : 'F']]), 3: [], 5: []};
  F.traces.forEach((t, j) => { t.rows.forEach((r, i) => r.slice(1).forEach((v, k) => a[3].push([`t${j}-${i}-${k}`, [v]]))); if (t.sortie !== null) a[3].push([`ts${j}`, [t.sortie]]); });
  F.trous.forEach((t, j) => t.lignes.forEach((l, i) => { if (l[1]) a[5].push([`b${j}-${i}`, l[1]]); }));
  attenduF = a;
}
const PARTIES_AE = {4: ['e0', 'e1', 'e2', 'e3'], 6: ['ecrire'], 7: ['py1', 'py2']};
// The mark always covers the whole test: what is not done yet (empty box, answer not self-assessed, copy not sent)
// counts 0, and the mark is computed again each time the student goes further, until everything is done.
// The student's formative, opened in copy mode (answers, automatic correction, self-assessment) in a new tab.
const lienCopieFormative = s => `<a class="secondaire bouton-lien" href="../formative-5/${EXAMEN.page}?copie=${encodeURIComponent(s.id)}&classe=${encodeURIComponent(classe)}&nom=${encodeURIComponent(s.first_name + ' ' + s.last_name)}" target="_blank" rel="noopener">👁 Voir la copie</a>`;
const commence = c => !!c && (c.status === 'soumise' || Object.keys((c.answers && c.answers.page) || {}).length > 0);
function suggestionFormative(c) {
  if (!attenduF || !commence(c)) return null;
  const page = (c.answers && c.answers.page) || {}, ev = c.self_eval || {}, parts = [];
  [1, 2, 3, 5].forEach(n => { const l = attenduF[n]; if (l.length) parts.push(l.filter(([k, ok]) => page[k] != null && ok.some(x => normF(x) === normF(page[k]))).length / l.length); });
  let sansAe = 0;
  Object.values(PARTIES_AE).forEach(ks => {
    sansAe += ks.filter(k => !ev[k]).length;
    parts.push(ks.reduce((t, k) => t + (({ok: 1, presque: 0.5})[ev[k]] || 0), 0) / ks.length);
  });
  // Sent copy: the mark is final, whatever was left undone counts 0 (no waiting). Copy not sent: provisional mark.
  const provisoire = [];
  if (c.status !== 'soumise') {
    provisoire.push('provisoire : pas encore envoyée, ce qui n’est pas fait compte 0');
  } else if (sansAe) {
    provisoire.push('envoyée : ' + sansAe + ' réponse' + (sansAe > 1 ? 's' : '') + ' sans autoévaluation comptent 0');
  }
  return {pct: Math.round(parts.reduce((t, x) => t + x, 0) / parts.length * 100), provisoire};
}
// Marks that follow the site's calculation (auto) are updated with it; a mark typed by the teacher is never changed.
async function synchroAuto() {
  for (const c of copies) {
    const sug = suggestionFormative(c); if (!sug) continue;
    const m = notes.get(c.student_id);
    if (m && (!m.auto || m.pct === sug.pct)) continue;
    const row = {class_id: classe, student_id: c.student_id, exam_id: EXAMEN.id, pct: sug.pct, niveau: niveau(sug.pct), auto: true, publiee: !!(m && m.publiee), updated_at: new Date().toISOString()};
    const {error} = await db.from('tej2o_exam_marks').upsert(row, {onConflict: 'class_id,student_id,exam_id'});
    if (!error) notes.set(c.student_id, row);
  }
}
async function chargerNotes() {
  const {data, error} = await db.from('tej2o_exam_marks').select('student_id,pct,niveau,publiee,auto').eq('class_id', classe).eq('exam_id', EXAMEN.id);
  if (error) throw error;
  notes = new Map((data || []).map(n => [n.student_id, n]));
}
function afficherNotes() {
  const z = document.getElementById('notes'); if (!z) return;
  const FORM = !!EXAMEN.repetition;
  const liste = eleves().filter(s => notes.has(s.id) || copies.some(c => c.student_id === s.id && (c.status === 'soumise' || (FORM && commence(c)))));
  const nbPub = [...notes.values()].filter(n => n.publiee).length, nbSaisies = [...notes.values()].filter(n => n.niveau).length;
  const ligne = s => {
    const n = notes.get(s.id) || {}, c = copies.find(x => x.student_id === s.id);
    return `<tr data-sid="${s.id}"><td>${esc(s.first_name)} ${esc(s.last_name)}</td><td class="small">${c && (c.status === 'soumise' || commence(c)) ? (FORM ? lienCopieFormative(s) : `<button type="button" class="secondaire" data-voir-note="${s.id}">👁 Voir la copie</button>`) + '<br>' : ''}${c && c.status === 'soumise' ? '<span class="st soumise">✓ Terminé · envoyé</span><br>' + (FORM ? autoEvalTexte(c.self_eval) : autoTexte(c.auto)) : c && commence(c) ? '<span class="st bloquee">✗ Pas terminé · pas envoyé</span><br>' + (c.status === 'bloquee' ? '🔒 bloqué en ce moment' : 'en cours') : '<span class="st bloquee">✗ Pas terminé · pas envoyé</span>'}</td>
      <td><input type="number" class="note-pct" min="0" max="100" step="1" value="${n.pct ?? ''}" placeholder="%" style="width:72px" aria-label="Note en pourcentage de ${esc(s.first_name)} ${esc(s.last_name)}"> %${FORM && n.niveau ? (n.auto ? '<br><span class="small">🔄 calculée par le site</span>' : '<br><span class="small">✎ ta note</span>') : ''}</td>
      <td><select class="note-niv" aria-label="Niveau de ${esc(s.first_name)} ${esc(s.last_name)}"><option value="">—</option>${NIVEAUX.map(v => `<option ${n.niveau === v ? 'selected' : ''}>${v}</option>`).join('')}</select></td>
      ${FORM ? (sug => `<td>${sug ? `<b>${niveau(sug.pct)}</b> <span class="small">${sug.pct} %${sug.provisoire.length ? '<br>' + sug.provisoire.join(' · ') : '<br>✓ envoyée, tout est fait'}</span>${n.auto ? '' : ` <button type="button" class="secondaire note-sug" data-pct="${sug.pct}" title="La note suivra de nouveau le calcul du site">↺ Reprendre le calcul du site</button>`}` : '<span class="small">—</span>'}</td>`)(suggestionFormative(c)) : ''}
        <td><label style="white-space:nowrap"><input type="checkbox" class="note-pub" ${n.publiee ? 'checked' : ''} ${n.niveau ? '' : 'disabled'}> ${n.publiee ? '<b style="color:#86efac">publiée</b>' : '<span class="small">non publiée</span>'}</label></td></tr>`;
  };
  z.innerHTML = `<div class="card"><h2 style="margin-top:0">📝 ${FORM ? 'Notes de la formative' + (EXAMEN.reprise ? ' de reprise' : '') : 'Notes de la sommative' + (REPRISE ? ' (reprise)' : '')}</h2>
    ${FORM ? '<p class="small">La note est enregistrée tout de suite, mais <b>l’élève ne voit rien</b> tant que tu ne publies pas sa note (case « publiée » ou bouton ci-dessous). Il la voit ensuite dans son compte. <b>Le site calcule la note</b> : parties 1, 2, 3 et 5 corrigées par la page, et autoévaluation de l’élève pour les parties 4, 6 et 7 (✓ = 1, ½ = 0,5, ✗ = 0), chaque partie compte pareil. La note porte toujours sur toute la formative : tant que l’élève n’a pas fini, ce qui n’est pas fait compte 0 (note provisoire), et la note est recalculée à chaque étape, jusqu’à ce que tout soit fait. Si tu tapes ta propre note, le site ne la change plus (bouton « ↺ » pour revenir au calcul).</p>'
      : '<p class="small">Tape la note en % (le niveau se remplit selon la grille de l’Ontario) ou choisis le niveau directement. Les notes sont enregistrées tout de suite, mais <b>l’élève ne voit rien</b> tant que tu ne publies pas sa note (case « publiée » ou bouton ci-dessous). Il la voit ensuite dans son compte.</p>'}
    <p class="small">4+ : 95–100 · 4 : 87–94 · 4- : 80–86 · 3+ : 77–79 · 3 : 73–76 · 3- : 70–72 · 2+ : 67–69 · 2 : 63–66 · 2- : 60–62 · 1+ : 57–59 · 1 : 53–56 · 1- : 50–52 · R : moins de 50 %</p>
    <div class="outils" style="flex-wrap:wrap"><button id="publierNotes" ${nbSaisies ? '' : 'disabled'}>📢 Publier toutes les notes saisies</button><button class="secondaire" id="retirerNotes" ${nbPub ? '' : 'disabled'}>Retirer la publication</button><span class="small">${nbSaisies} note${nbSaisies > 1 ? 's' : ''} saisie${nbSaisies > 1 ? 's' : ''} · ${nbPub} publiée${nbPub > 1 ? 's' : ''}</span><span id="msgNotes" class="etat"></span></div>
    <table class="suivi"><thead><tr><th>Élève</th><th>${FORM ? 'Autoévaluation (parties 4, 6, 7)' : 'Correction automatique'}</th><th>Note</th><th>Niveau</th>${FORM ? '<th>Suggestion</th>' : ''}<th>Visible par l’élève</th></tr></thead><tbody>${liste.map(ligne).join('') || '<tr><td colspan="${FORM ? 6 : 5}">Aucune copie envoyée pour le moment.</td></tr>'}</tbody></table></div>`;
  const msg = (t, ok) => { const m = document.getElementById('msgNotes'); m.textContent = t; m.className = 'etat ' + (ok ? 'ok' : 'ko'); };
  const sauver = async (sid, champs) => {
    const avant = notes.get(sid) || {publiee: false};
    const n = Object.assign({}, avant, champs);
    if (!n.niveau) n.publiee = false;                  // nothing to show without a level
    const {error} = await db.from('tej2o_exam_marks').upsert({class_id: classe, student_id: sid, exam_id: EXAMEN.id, pct: n.pct ?? null, niveau: n.niveau || null, publiee: !!n.publiee, auto: !!n.auto, updated_at: new Date().toISOString()}, {onConflict: 'class_id,student_id,exam_id'});
    if (error) { msg('Note non enregistrée : ' + error.message); return false; }
    notes.set(sid, Object.assign({student_id: sid}, n)); msg('✓ Enregistré · ' + nomDe(sid) + (n.niveau ? ' : niveau ' + n.niveau + (n.pct != null ? ' (' + n.pct + ' %)' : '') : ''), true);
    return true;
  };
  z.querySelectorAll('[data-voir-note]').forEach(b => b.onclick = () => voirCopie(b.dataset.voirNote));
  z.querySelectorAll('tr[data-sid]').forEach(tr => {
    const sid = tr.dataset.sid, pct = tr.querySelector('.note-pct'), niv = tr.querySelector('.note-niv'), pub = tr.querySelector('.note-pub');
    pct.onchange = async () => {
      const v = pct.value.trim(), p = v === '' ? null : Math.round(Number(v));
      if (p != null && (!(p >= 0) || p > 100)) { msg('La note doit être entre 0 et 100.'); return; }
      niv.value = p == null ? niv.value : niveau(p);
      if (await sauver(sid, {pct: p, niveau: niv.value || null, auto: false})) afficherNotes();
    };
    niv.onchange = async () => { if (await sauver(sid, {niveau: niv.value || null, auto: false})) afficherNotes(); };
    if (pub) pub.onchange = async () => { if (await sauver(sid, {publiee: pub.checked})) afficherNotes(); };
    const sug = tr.querySelector('.note-sug');
    if (sug) sug.onclick = async () => { const p = +sug.dataset.pct; if (await sauver(sid, {pct: p, niveau: niveau(p), auto: true})) afficherNotes(); };
  });
  document.getElementById('publierNotes').onclick = async () => {
    if (!confirm('Publier les ' + nbSaisies + ' notes saisies ? Chaque élève verra sa note dans son compte.')) return;
    const {error} = await db.from('tej2o_exam_marks').update({publiee: true}).eq('class_id', classe).eq('exam_id', EXAMEN.id).not('niveau', 'is', null);
    if (error) { msg('Impossible : ' + error.message); return; }
    await chargerNotes(); afficherNotes(); msg('Notes publiées : les élèves les voient dans leur compte.', true);
  };
  document.getElementById('retirerNotes').onclick = async () => {
    const {error} = await db.from('tej2o_exam_marks').update({publiee: false}).eq('class_id', classe).eq('exam_id', EXAMEN.id);
    if (error) { msg('Impossible : ' + error.message); return; }
    await chargerNotes(); afficherNotes(); msg('Publication retirée : les élèves ne voient plus les notes.', true);
  };
}

async function rafraichir() {
  try {
    await charger(); afficher();
    // The marks section is redrawn only when the list of sent copies changes, and never while the teacher types in it.
    {
      const sig = classe + '|' + copies.filter(c => c.status === 'soumise' || (EXAMEN.repetition && commence(c))).map(c => c.student_id + (EXAMEN.repetition ? c.status + JSON.stringify(c.self_eval || {}) + JSON.stringify((c.answers && c.answers.page) || {}) : '')).sort().join(',');
      if (sig !== sigNotes && !document.querySelector('#notes :focus')) {
        sigNotes = sig;
        if (EXAMEN.repetition) await chargerCleFormative().catch(e => message('Calcul impossible : ' + (e.message || e)));
        await chargerNotes();
        if (EXAMEN.repetition) await synchroAuto();
        afficherNotes();
      }
    }
  } catch (e) { message('Erreur : ' + (e.message || e)); }
}

async function demarrer() {
  const {data: {session}} = await db.auth.getSession();
  if (!session) { app.innerHTML = '<div class="card"><p>Connecte-toi avec ton compte enseignante, puis rouvre cette page.</p><p><a href="../index.html" style="color:var(--gold)">Aller à la connexion</a></p></div>'; return; }
  const {data: me} = await db.rpc('tej2o_me');
  if (me?.role !== 'teacher') { app.innerHTML = '<div class="card"><p>Cette page est réservée à l’enseignante.</p></div>'; return; }
  T = await api({action: 'participation_teacher'});
  const {data: hid} = await db.from('tej2o_hidden_classes').select('class_id');
  const masquees = new Set((hid || []).map(h => h.class_id));
  T.classes = (T.classes || []).filter(c => !masquees.has(c.id));
  if (!classe || !T.classes.some(c => c.id === classe)) classe = T.classes[0]?.id;
  if (!classe) { app.innerHTML = '<div class="card"><p>Aucune classe.</p></div>'; return; }
  app.innerHTML = '<div id="tableau"></div><div id="notes"></div><div id="copie"></div>';
  await rafraichir();
  // Live view: only the table is redrawn, so an open copy keeps its ticks and test results.
  sondage = setInterval(rafraichir, 5000);
}
demarrer().catch(e => { app.innerHTML = `<div class="card"><p>Erreur : ${esc(e.message || e)}</p></div>`; });
