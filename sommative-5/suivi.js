import {createClient} from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.0/+esm';
import {tableauRubrique, CSS_RUBRIQUE, RUBRIQUE, niveauPoints, chargerTables} from '../grille-evaluation.js';
document.head.insertAdjacentHTML('beforeend', '<style>' + CSS_RUBRIQUE + '</style>');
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
      ${EXAMEN.repetition ? '<a href="../formative-5/' + EXAMEN.page + '" target="_blank" rel="noopener" style="color:var(--gold)">Voir la formative' + (EXAMEN.reprise ? ' de reprise' : '') + ' ↗</a>' : '<a href="index.html' + (REPRISE ? '?reprise=1' : '') + '" target="_blank" rel="noopener" style="color:var(--gold)">Aperçu des questions ↗</a> <a href="' + (REPRISE ? 'sommative-unite5-reprise.pdf' : 'sommative-unite5.pdf') + '" target="_blank" rel="noopener" style="color:var(--gold)">🖨 Version imprimable (PDF) ↗</a>\n      <button class="secondaire" id="exporter">⬇ Exporter les copies (CSV)</button> <button class="secondaire" id="exporterComp">⬇ Feuille de calcul des notes par compétence (Excel)</button>'}
      ${EXAMEN.repetition ? `<button class="secondaire" id="corrige">${corrigeOuvert ? '📖 Corrigé publié — le retirer' : '📖 Publier le corrigé'}</button>` : ''}
      <span id="msg" class="etat"></span></div>
      <p class="small">En cours : ${nb('en_cours')} · Bloquées : ${nb('bloquee')} · Envoyées : ${nb('soumise')} · Élèves : ${eleves().length}</p></div>
    <table class="suivi"><thead><tr><th>Élève</th><th>État</th><th>Sorties</th><th>${EXAMEN.repetition ? 'Autoévaluation de l’élève (parties 4, 6, 7)' : 'Correction automatique'}</th><th>Actions</th></tr></thead><tbody>${lignes || '<tr><td colspan="5">Aucun élève dans cette classe.</td></tr>'}</tbody></table>`;
  document.getElementById('classe').onchange = e => { classe = e.target.value; ouvreCopie = null; document.getElementById('copie').innerHTML = ''; history.replaceState(null, '', '?' + (PARAM_EXAM ? 'exam=' + PARAM_EXAM + '&' : '') + 'classe=' + classe); rafraichir(); };
  document.getElementById('basculer').onclick = () => basculer(!ouvert);
  if (document.getElementById('exporterComp')) document.getElementById('exporterComp').onclick = () => exporterCompetences().catch(e => message('Export impossible : ' + (e.message || e)));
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

/* ---------- Copy of a student, marked question by question ----------
   Each question: the student's answer on the left (with the model and the checklist for written answers),
   on the right the mark of the question, its competency (chosen by the teacher) and, for written answers,
   a communication mark out of 100. The site proposes the question mark (multiple choice, ordering, numbers:
   automatic; written answers: share of ticked checklist lines) and the teacher can type her own.
   Result per student: one mark per competency (points of its questions) + communication (average out of 100).
   Everything is kept in tej2o_exam_grading (teacher only); the global mark is no longer computed. */
// Points chosen by the teacher for each question (other questions: multiple choice 1, written answers 1 per checklist line).
const BAREME = {sommative5: {8: 5, 9: 2, 14: 6, 15: 9, 16: 8, 17: 16}, sommative5r: {14: 8, 15: 8, 16: 8, 17: 16}};
// Question 8 of the summative: 1 point per number from 1 to 5 written by the student.
const PAR_NOMBRE = {sommative5: {8: [1, 2, 3, 4, 5]}};
const COMPS = {CC: 'Connaissance et compréhension', MA: 'Mise en application', HP: 'Habiletés de la pensée'};
const COURT = {CC: 'Connaissance', MA: 'Application', HP: 'Pensée'};
// Row of tej2o_exam_grading that holds the teacher's settings of each question (same for every student and class):
// scores.comp = competency, scores.sur = points. A choice stays until the teacher changes it.
const ID_CARTE = '00000000-0000-0000-0000-000000000000';
let carte = {};                                      // question number -> 'CC' | 'MA' | 'HP' | ''
let points = {};                                     // question number -> points chosen by the teacher
let grilles = new Map();                             // student id -> {scores, checks}
let grille = null;                                   // grading of the open copy
let grilleOk = true;                                 // false when the table tej2o_exam_grading cannot be read
// No competency by default: the teacher chooses it for each question.
const compDe = q => carte[q.n] || '';
// Communication mark (out of 100): every question except multiple choice (written answers and ordering).
const ecrite = q => q.type !== 'qcm';
const nbVerif = q => (cle.ecrit[q.n]?.verif || []).length || 1;
const surDe = q => points[q.n] ?? (BAREME[EXAMEN.id] || {})[q.n] ?? (q.type === 'qcm' ? 1 : q.type === 'ordre' ? q.etapes.length : nbVerif(q));
const nombresAttendus = q => (PAR_NOMBRE[EXAMEN.id] || {})[q.n];
const arrondi = x => Math.round(x * 2) / 2;
const nb = x => String(x).replace('.', ',');
const reponses = c => Object.assign({qcm: {}, ordre: {}, ecrit: {}}, c && c.answers);
function suggestion(q, r, g) {
  if (q.type === 'qcm') return r.qcm[q.n] && r.qcm[q.n] === cle.qcm[q.n] ? surDe(q) : 0;
  if (q.type === 'ordre') {
    const donne = r.ordre[q.n] || [];
    const best = Math.max(...cle.ordre[q.n].map(o => o.filter((x, i) => x === donne[i]).length));
    return arrondi(best / q.etapes.length * surDe(q));
  }
  const attendus = nombresAttendus(q);
  if (attendus) {
    const donnes = new Set((String(r.ecrit[q.n] || '').match(/\d+/g) || []).map(Number));
    return arrondi(attendus.filter(x => donnes.has(x)).length / attendus.length * surDe(q));
  }
  return null;                                       // written answer: marked by the teacher
}
const noteDe = (q, r, g) => { const x = (g.scores || {})[q.n]; return x && x.m ? x.v : (suggestion(q, r, g) ?? 0); };
const commentDe = (q, g) => { const x = (g.checks || {})[q.n]; return typeof x === 'string' ? x : ''; };
const commDe = (q, g) => { const x = (g.scores || {})['c' + q.n]; return x ? x.v : null; };
// Marks of one student: points per competency and average communication.
function bilan(c, g) {
  const r = reponses(c), res = {CC: {pts: 0, sur: 0}, MA: {pts: 0, sur: 0}, HP: {pts: 0, sur: 0}}, sans = [], comm = [];
  for (const q of QUESTIONS) {
    const k = compDe(q);
    if (res[k]) { res[k].pts += noteDe(q, r, g); res[k].sur += surDe(q); } else sans.push(q.n);
    if (ecrite(q) && commDe(q, g) != null) comm.push(commDe(q, g));
  }
  const nbEcrites = QUESTIONS.filter(ecrite).length;
  res.comm = comm.length ? Math.round(comm.reduce((t, x) => t + x, 0) / comm.length) : null;
  res.commNb = comm.length; res.commTotal = nbEcrites; res.sans = sans;
  return res;
}
const texteComp = (b, k) => b[k].sur ? `${nb(b[k].pts)} / ${b[k].sur}` : '—';
const texteComm = b => b.comm == null ? '—' : `${b.comm} / 100`;
async function chargerGrilles() {
  if (EXAMEN.repetition) return;
  if (!cle) { const {data, error} = await db.rpc('tej2o_exam_key', {p_exam: EXAMEN.id}); if (error) throw error; cle = data; }
  await chargerTables(db);
  const {data, error} = await db.from('tej2o_exam_grading').select('student_id,scores,checks').eq('class_id', classe).eq('exam_id', EXAMEN.id);
  grilleOk = !error; grilles = new Map(); carte = {}; points = {};
  for (const g of data || []) if (g.student_id === ID_CARTE) { carte = (g.scores && g.scores.comp) || {}; points = (g.scores && g.scores.sur) || {}; }
  for (const g of data || []) {
    if (g.student_id === ID_CARTE) continue;
    const scores = g.scores || {}, checks = Object.assign({}, g.checks || {});
    // Copies marked with the former checklist: the ticked lines become the teacher's mark, the checklist is dropped.
    for (const [n, l] of Object.entries(checks)) {
      if (!Array.isArray(l)) continue;
      const q = QUESTIONS.find(x => x.n === +n);
      if (q && !(scores[n] && scores[n].m)) scores[n] = {v: arrondi(l.filter(Boolean).length / nbVerif(q) * surDe(q)), m: true};
      delete checks[n];
    }
    grilles.set(g.student_id, {scores, checks});
  }
}
// The teacher's choices (competency, points) are saved for all her classes.
async function sauverCarte() {
  const now = new Date().toISOString();
  const rows = T.classes.map(k => ({class_id: k.id, student_id: ID_CARTE, exam_id: EXAMEN.id, scores: {comp: carte, sur: points}, checks: {}, updated_at: now}));
  const {error} = await db.from('tej2o_exam_grading').upsert(rows, {onConflict: 'class_id,student_id,exam_id'});
  return error;
}
function cellNote(q, r) {
  const g = grille.scores[q.n], manuel = !!(g && g.m), sug = suggestion(q, r, grille), k = compDe(q), cm = commDe(q, grille);
  const auto = q.type === 'qcm' ? '🔄 calculée par le site' : q.type === 'ordre' ? '🔄 selon les étapes bien placées'
    : nombresAttendus(q) ? '🔄 selon les nombres de ' + nombresAttendus(q)[0] + ' à ' + nombresAttendus(q).slice(-1)[0] + ' donnés' : '';
  return `<div class="note-q" data-q="${q.n}">
    <p class="small">Note :</p>
    <div class="note-saisie"><input type="number" class="nq" min="0" max="${surDe(q)}" step="0.5" value="${manuel ? g.v : sug ?? ''}" placeholder="—" aria-label="Note de la question ${q.n}"> <span>/ ${nb(surDe(q))}</span></div>
    <p class="small nq-etat">${manuel ? `✎ ta note${sug != null ? `<br><button type="button" class="secondaire nq-sug">↺ Proposition du site : ${nb(sug)}</button>` : ''}` : auto || '<span class="faux">à noter</span>'}</p>
    <p class="small">Compétence : ${k ? `<b>${COURT[k]}</b>` : '<span class="faux">à choisir dans le corrigé</span>'}</p>
    ${ecrite(q) ? `<p class="small">Communication :</p><div class="note-saisie"><input type="number" class="nq-comm" min="0" max="100" step="1" value="${cm ?? ''}" placeholder="—" aria-label="Communication de la question ${q.n}"> <span>/ 100</span></div>` : ''}</div>`;
}

async function voirCopie(id, silencieux) {
  ouvreCopie = id;
  const c = copies.find(x => x.student_id === id); if (!c) return;
  try { await chargerGrilles(); } catch (e) { message('Corrigé illisible : ' + (e.message || e)); return; }
  const r = reponses(c);
  grille = grilles.get(id) || {scores: {}, checks: {}};
  let h = `<div class="card copie"><div class="outils" style="justify-content:space-between"><h2 style="margin:0">Copie de ${esc(nomDe(id))}</h2><div class="outils"><button class="secondaire" id="ouvrirCorrige">📋 Corrigé de l’enseignante</button><button class="secondaire" id="fermerCopie">Fermer la copie</button></div></div>
    <p class="small">${{en_cours: 'En cours', bloquee: 'Bloquée', soumise: 'Envoyée à ' + heure(c.submitted_at)}[c.status]} · sorties : ${c.exits} · déblocages : ${c.unlocks}</p>
    <div class="total-copie" id="totalHaut"></div><p class="etat" id="etatCopie"></p>
    ${grilleOk ? '' : '<p class="etat ko">Les notes ne peuvent pas être gardées : la table tej2o_exam_grading est illisible.</p>'}`;
  for (const p of EXAMEN.parties) {
    h += `<h3 style="margin-top:18px">Partie ${p.id} — ${esc(p.titre)}</h3>`;
    for (const q of p.questions) {
      let gauche = '';
      if (q.type === 'qcm') {
        const donne = r.qcm[q.n], bon = cle.qcm[q.n];
        gauche = `<p class="small">Réponse de l’élève :</p><p><span class="${donne === bon ? 'bon' : 'faux'}">${donne ? donne + ') ' + esc(q.opts[LETTRES.indexOf(donne)]) : '(aucune)'} ${donne === bon ? '✓' : '✗'}</span>${donne === bon ? '' : `<br>Bonne réponse : <b>${bon}) ${esc(q.opts[LETTRES.indexOf(bon)])}</b>`}<br><span class="small">${esc(cle.why[q.n] || '')}</span></p>`;
      } else if (q.type === 'ordre') {
        const donne = r.ordre[q.n] || [], bons = cle.ordre[q.n];
        const meilleur = bons.reduce((m, o) => { const n = o.filter((x, i) => x === donne[i]).length; return n > m.n ? {n, o} : m; }, {n: -1, o: bons[0]});
        gauche = `<p class="small">Réponse de l’élève :</p><p>Ordre donné : ${q.etapes.map((_, i) => `<span class="${donne[i] === meilleur.o[i] ? 'bon' : 'faux'}">${donne[i] || '—'}</span>`).join(', ')} · ${meilleur.n}/${q.etapes.length} bien placées<br><span class="small">${esc(cle.ordre_note[q.n])}</span></p>`;
      } else {
        const e = cle.ecrit[q.n], txt = r.ecrit[q.n] || '';
        gauche = `<div class="py-grille"><div><p class="small">Réponse de l’élève :</p><pre class="algo">${esc(txt) || '(vide)'}</pre>`
          + (q.type === 'python' ? `<div class="outils"><button data-tests="${q.n}">▶ Lancer les tests</button></div><ul class="tests" id="tests${q.n}"></ul>` : '')
          + `</div><div><p class="small">Modèle :</p><pre class="algo">${esc(e.modele)}</pre></div></div>`;
      }
      if (q.type !== 'qcm') gauche += `<p class="small">Commentaire (justification de la note) :</p><textarea class="nq-com" data-com="${q.n}" rows="2" placeholder="Écris ici pourquoi tu donnes cette note…">${esc(commentDe(q, grille))}</textarea>`;
      h += `<div class="q-copie"><div class="q-gauche"><p><b>${q.n}.</b> ${esc(q.texte)}</p>${gauche}</div>${cellNote(q, r)}</div>`;
    }
  }
  h += `<div class="total-copie" id="totalBas"></div><div class="grille-eleve" id="grilleEleve"></div><p class="small">Chaque changement est enregistré tout de suite. La compétence et les points de chaque question se choisissent dans le corrigé de l’enseignante (bouton « 📋 Corrigé de l’enseignante »). La communication est la moyenne des notes de communication données (toutes les questions sauf les choix multiples).</p></div>`;
  const zone = document.getElementById('copie'); zone.innerHTML = h;
  document.getElementById('fermerCopie').onclick = () => { ouvreCopie = null; grille = null; zone.innerHTML = ''; };
  document.getElementById('ouvrirCorrige').onclick = () => voirCorrige();
  zone.querySelectorAll('[data-tests]').forEach(b => b.onclick = () => lancerTests(b.dataset.tests, r.ecrit[b.dataset.tests] || '', b));
  const parN = n => QUESTIONS.find(q => q.n === +n);
  const redessiner = n => { const old = zone.querySelector(`.note-q[data-q="${n}"]`); old.outerHTML = cellNote(parN(n), r); brancher(zone.querySelector(`.note-q[data-q="${n}"]`)); };
  // Number boxes: saved while typing (short pause) and again when leaving the box; redrawn only when leaving it.
  function saisie(inp, cle2, max, final, apres) {
    const v = inp.value === '' ? null : (max === 100 ? Math.round(+String(inp.value).replace(',', '.')) : arrondi(+String(inp.value).replace(',', '.')));
    if (v != null && (!(v >= 0) || v > max)) { etat(`La note doit être entre 0 et ${max}.`, false); return false; }
    const avant = JSON.stringify(grille.scores[cle2]);
    if (v == null) delete grille.scores[cle2]; else grille.scores[cle2] = {v, m: true};
    if (apres) apres(final);
    if (avant !== JSON.stringify(grille.scores[cle2])) enregistrer();
    return true;
  }
  function brancher(cell) {
    const n = cell.dataset.q, q = parN(n), inp = cell.querySelector('.nq'), comm = cell.querySelector('.nq-comm');
    let attente = null;
    const note = final => { clearTimeout(attente); if (!saisie(inp, n, surDe(q), final, f => f ? redessiner(n) : cell.querySelector('.nq-etat').textContent = '✎ ta note') && final) inp.value = (grille.scores[n] || {}).v ?? suggestion(q, r, grille) ?? ''; };
    inp.oninput = () => { clearTimeout(attente); attente = setTimeout(() => note(false), 700); };
    inp.onchange = () => note(true);
    inp.onkeydown = e => { if (e.key === 'Enter') inp.blur(); };
    if (comm) {
      let a2 = null;
      const c2 = final => { clearTimeout(a2); if (!saisie(comm, 'c' + n, 100, final) && final) comm.value = commDe(q, grille) ?? ''; };
      comm.oninput = () => { clearTimeout(a2); a2 = setTimeout(() => c2(false), 700); };
      comm.onchange = () => c2(true);
      comm.onkeydown = e => { if (e.key === 'Enter') comm.blur(); };
    }
    const sug = cell.querySelector('.nq-sug');
    if (sug) sug.onclick = () => { delete grille.scores[n]; redessiner(n); enregistrer(); };
  }
  zone.querySelectorAll('.note-q').forEach(brancher);
  zone.querySelectorAll('[data-com]').forEach(t => {
    let a3 = null;
    const save = () => { clearTimeout(a3); const n = t.dataset.com, v = t.value.trim(); if ((grille.checks[n] || '') === v) return; if (v) grille.checks[n] = v; else delete grille.checks[n]; enregistrer(); };
    t.oninput = () => { clearTimeout(a3); a3 = setTimeout(save, 900); };
    t.onchange = save;
  });
  function afficherTotal() {
    const b = bilan(c, grille);
    const txt = `<div class="comp-grille">${Object.keys(COMPS).map(k => `<div><span class="small">${COMPS[k]}</span><b>${texteComp(b, k)}</b></div>`).join('')}<div><span class="small">Communication (${b.commNb}/${b.commTotal} questions notées)</span><b>${texteComm(b)}</b></div></div>`
      + (b.sans.length ? `<p class="etat ko">Questions sans compétence (pas comptées) : ${b.sans.join(', ')}. Choisis leur compétence dans le corrigé de l’enseignante.</p>` : '');
    document.getElementById('totalHaut').innerHTML = txt; document.getElementById('totalBas').innerHTML = txt;
  }
  function etat(t, ok) { const e = document.getElementById('etatCopie'); if (e) { e.textContent = t; e.className = 'etat ' + (ok ? 'ok' : 'ko'); } message(t, ok); }
  async function enregistrer() {
    afficherTotal(); etat('Enregistrement…', true);
    grilles.set(id, grille);
    const now = new Date().toISOString();
    const {error} = await db.from('tej2o_exam_grading').upsert({class_id: classe, student_id: id, exam_id: EXAMEN.id, scores: grille.scores, checks: grille.checks, updated_at: now}, {onConflict: 'class_id,student_id,exam_id'});
    if (error) { etat('Non enregistré : ' + error.message, false); return; }
    etat('✓ Enregistré à ' + heure(now) + ' · ' + nomDe(id), true);
    if (!document.querySelector('#notes :focus')) afficherNotes();
  }
  /* Student's grid: the 4 competencies and the global mark, proposed by the site and set by the teacher.
     Saving it puts it in the student's account (tej2o_exam_marks.grille, published). */
  const LIGNES = [...Object.keys(COMPS).map(k => [k, COMPS[k]]), ['COMM', 'Communication']];
  const brouillon = {};                              // values typed but not saved yet
  const calculGrille = () => {
    const b = bilan(c, grille), out = {};
    for (const [k] of LIGNES) {
      if (k === 'COMM') out[k] = {pct: b.comm, txt: b.comm == null ? 'pas encore notée' : `moyenne de ${b.commNb} question${b.commNb > 1 ? 's' : ''}`};
      else out[k] = b[k].sur ? {pct: Math.round(b[k].pts / b[k].sur * 100), txt: `${nb(b[k].pts)} / ${nb(b[k].sur)}`} : {pct: null, txt: 'aucune question'};
    }
    const l = LIGNES.map(([k]) => out[k].pct).filter(x => x != null);
    out.GLOBAL = {pct: l.length ? Math.round(l.reduce((t, x) => t + x, 0) / l.length) : null, txt: 'moyenne des compétences'};
    return out;
  };
  function afficherGrille() {
    const z = document.getElementById('grilleEleve'); if (!z) return;
    const calc = calculGrille(), m = notes.get(id) || {}, g = m.grille || null;
        // Not saved yet: each competency is filled from the teacher's conversion tables (points -> level);
    // communication and the global mark stay for the teacher to choose.
    const bl = bilan(c, grille);
    const auto = k => (bl[k] && bl[k].sur ? {niveau: niveauPoints(bl[k].pts, bl[k].sur)} : {niveau: ''});
    const val = k => brouillon[k] || (g && g[k]) || auto(k);
    // Small box of the final mark (last column of the chart): site's calculation, % and level chosen by the teacher.
    const cellule = k => { const v = val(k);
      return `<div class="g-case" data-gk="${k}"><select class="g-niv" aria-label="Note finale ${k === 'GLOBAL' ? 'globale' : k}"><option value="">—</option>${[...NIVEAUX].reverse().map(x => `<option ${v.niveau === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>`; };
    const choisis = Object.fromEntries([...RUBRIQUE.map(r => r.k), 'GLOBAL'].map(k => [k, val(k)]));
    z.innerHTML = `<h3>Grille d’évaluation de l’élève</h3><p class="small">Le site remplit la note finale des 3 compétences avec ta table de conversion des points. Vérifie les critères, change une note si tu veux, puis choisis la communication et la note globale. La case du niveau choisi est encadrée.</p>
      ${tableauRubrique(choisis, cellule)}
      <div class="outils" style="flex-wrap:wrap;margin-top:8px"><button id="sauverGrille">💾 Enregistrer la grille et la mettre dans le compte de l’élève</button>
      ${m.publiee && g ? '<button class="secondaire" id="retirerGrille">Retirer du compte de l’élève</button>' : ''}
      <span class="small">${g ? (m.publiee ? '✓ Dans le compte de l’élève.' : 'Enregistrée, pas dans le compte de l’élève.') : 'Pas encore enregistrée : l’élève ne voit rien.'}</span><span class="etat" id="etatGrille"></span></div>`;
    z.querySelectorAll('.g-case[data-gk]').forEach(cell => {
      const n = cell.querySelector('.g-niv'), k = cell.dataset.gk;
      n.onchange = () => { brouillon[k] = {niveau: n.value}; afficherGrille(); };
    });
    document.getElementById('sauverGrille').onclick = sauverGrille;
    const r2 = document.getElementById('retirerGrille');
    if (r2) r2.onclick = async () => {
      const {error} = await db.from('tej2o_exam_marks').update({publiee: false}).eq('class_id', classe).eq('student_id', id).eq('exam_id', EXAMEN.id);
      if (error) { etatG('Erreur : ' + error.message, false); return; }
      notes.set(id, Object.assign({}, notes.get(id), {publiee: false})); afficherGrille(); if (!document.querySelector('#notes :focus')) afficherNotes();
    };
  }
  const etatG = (t, ok) => { const e = document.getElementById('etatGrille'); if (e) { e.textContent = t; e.className = 'etat ' + (ok ? 'ok' : 'ko'); } };
  async function sauverGrille() {
    const out = {};
    for (const tr of document.querySelectorAll('#grilleEleve .g-case[data-gk]')) {
      const k = tr.dataset.gk;
      out[k] = {niveau: tr.querySelector('.g-niv').value};
    }
    if (!out.GLOBAL.niveau) { etatG('Choisis la note globale avant d’enregistrer.', false); return; }
    const row = {class_id: classe, student_id: id, exam_id: EXAMEN.id, pct: null, niveau: out.GLOBAL.niveau, grille: out, publiee: true, auto: false, updated_at: new Date().toISOString()};
    etatG('Enregistrement…', true);
    const {error} = await db.from('tej2o_exam_marks').upsert(row, {onConflict: 'class_id,student_id,exam_id'});
    if (error) { etatG('Non enregistrée : ' + error.message, false); return; }
    notes.set(id, row); for (const k in brouillon) delete brouillon[k]; afficherGrille(); etatG('✓ Grille enregistrée : ' + nomDe(id) + ' la voit dans son compte.', true);
    if (!document.querySelector('#notes :focus')) afficherNotes();
  }
  const total0 = afficherTotal;
  afficherTotal = () => { total0(); if (!document.querySelector('#grilleEleve :focus')) afficherGrille(); };
  afficherTotal();
  if (!silencieux) zone.scrollIntoView({behavior: 'smooth'});
}

/* ---------- Teacher's answer key: competency and points of each question ----------
   Set once for the test; the choices apply to every student's copy and every class until the teacher changes them. */
async function voirCorrige() {
  ouvreCopie = null; grille = null;
  try { await chargerGrilles(); } catch (e) { message('Corrigé illisible : ' + (e.message || e)); return; }
  const zone = document.getElementById('copie');
  let h = `<div class="card copie"><div class="outils" style="justify-content:space-between"><h2 style="margin:0">📋 Corrigé de l’enseignante${REPRISE ? ' (reprise)' : ''}</h2><button class="secondaire" id="fermerCorrige">Fermer le corrigé</button></div>
    <p class="small">Choisis la compétence et le nombre de points de chaque question. Tes choix sont enregistrés tout de suite et s’appliquent à toutes les copies et à toutes tes classes, jusqu’à ce que tu les changes.</p>
    <div class="total-copie" id="resumeCorrige"></div><p class="etat" id="etatCorrige"></p>`;
  for (const p of EXAMEN.parties) {
    h += `<h3 style="margin-top:18px">Partie ${p.id} — ${esc(p.titre)}</h3>`;
    for (const q of p.questions) {
      let rep = '';
      if (q.type === 'qcm') {
        const bon = cle.qcm[q.n];
        rep = `${q.code ? `<pre class="algo">${esc(q.code)}</pre>` : ''}<p>${q.opts.map((o, i) => LETTRES[i] === bon ? `<span class="bon">${LETTRES[i]}) ${esc(o)} ✓</span>` : `${LETTRES[i]}) ${esc(o)}`).join('<br>')}</p><p class="small">${esc(cle.why[q.n] || '')}</p>`;
      } else if (q.type === 'ordre') {
        const o = cle.ordre[q.n][0];
        rep = `<p>Bon ordre : <b class="bon">${o.join(', ')}</b></p><pre class="algo">${esc(o.map(l => q.etapes[LETTRES.indexOf(l)]).join('\n'))}</pre><p class="small">${esc(cle.ordre_note[q.n] || '')}</p>`;
      } else {
        rep = `${q.code ? `<p class="small">Énoncé :</p><pre class="algo">${esc(q.code)}</pre>` : ''}<p class="small">Réponse attendue :</p><pre class="algo">${esc(cle.ecrit[q.n].modele)}</pre>`;
      }
      const k = compDe(q);
      h += `<div class="q-copie"><div class="q-gauche"><p><b>${q.n}.</b> ${esc(q.texte)}</p>${rep}</div>
        <div class="note-q" data-cq="${q.n}"><p class="small">Points :</p><div class="note-saisie"><input type="number" class="cq-sur" min="0.5" max="100" step="0.5" value="${surDe(q)}" aria-label="Points de la question ${q.n}"></div>
        <p class="small">Compétence :</p><select class="cq-comp${k ? '' : ' a-choisir'}" aria-label="Compétence de la question ${q.n}"><option value="">— à choisir —</option>${Object.entries(COMPS).map(([c, t]) => `<option value="${c}" ${k === c ? 'selected' : ''} title="${t}">${COURT[c]}</option>`).join('')}</select>
        ${ecrite(q) ? '<p class="small">+ communication sur 100</p>' : ''}</div></div>`;
    }
  }
  zone.innerHTML = h + '</div>';
  const etat = (t, ok) => { const e = document.getElementById('etatCorrige'); e.textContent = t; e.className = 'etat ' + (ok ? 'ok' : 'ko'); };
  const resume = () => {
    const tot = {CC: 0, MA: 0, HP: 0}, sans = [];
    QUESTIONS.forEach(q => { const k = compDe(q); if (tot[k] != null) tot[k] += surDe(q); else sans.push(q.n); });
    document.getElementById('resumeCorrige').innerHTML = `<div class="comp-grille">${Object.keys(COMPS).map(k => `<div><span class="small">${COMPS[k]}</span><b>sur ${nb(tot[k])}</b></div>`).join('')}<div><span class="small">Communication</span><b>sur 100</b></div></div>`
      + (sans.length ? `<p class="etat ko">Questions sans compétence : ${sans.join(', ')}</p>` : '<p class="etat ok">✓ Toutes les questions ont une compétence.</p>');
  };
  const sauver = async t => { etat('Enregistrement…', true); const err = await sauverCarte(); if (err) etat('Non enregistré : ' + err.message, false); else { etat('✓ ' + t, true); if (!document.querySelector('#notes :focus')) afficherNotes(); } };
  zone.querySelectorAll('[data-cq]').forEach(cell => {
    const n = cell.dataset.cq, q = QUESTIONS.find(x => x.n === +n), sur = cell.querySelector('.cq-sur'), comp = cell.querySelector('.cq-comp');
    sur.onkeydown = e => { if (e.key === 'Enter') sur.blur(); };
    sur.onchange = () => {
      const v = arrondi(+String(sur.value).replace(',', '.'));
      if (!(v > 0) || v > 100) { etat('Les points doivent être entre 0,5 et 100.', false); sur.value = surDe(q); return; }
      if (v === surDe(q)) return;
      points[n] = v; sur.value = v; resume(); sauver(`Question ${n} : sur ${nb(v)}`);
    };
    comp.onchange = () => {
      carte[n] = comp.value; comp.classList.toggle('a-choisir', !comp.value); resume();
      sauver(`Question ${n} : ${comp.value ? COMPS[comp.value] : 'sans compétence'}`);
    };
  });
  document.getElementById('fermerCorrige').onclick = () => { zone.innerHTML = ''; };
  resume();
  zone.scrollIntoView({behavior: 'smooth'});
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
  const tete = ['Élève', 'État', 'Sorties', 'Choix multiples (sur ' + QUESTIONS.filter(q => q.type === 'qcm').length + ')', 'C14 (sur 6)', 'C15 (sur 9)', ...QUESTIONS.filter(q => q.type === 'qcm').map(q => 'Q' + q.n), ...QUESTIONS.filter(q => q.type === 'court').map(q => 'Q' + q.n + ' réponse'), 'Q14', 'Q15', 'Q16 pseudocode', 'Q17 Python', ...Object.values(COMPS), 'Communication (sur 100)', 'Note (%)', 'Niveau', 'Publiée'];
  const lignes = eleves().map(s => {
    const c = copies.find(x => x.student_id === s.id); const r = Object.assign({qcm: {}, ordre: {}, ecrit: {}}, c?.answers); const a = c?.auto || {};
    return [s.first_name + ' ' + s.last_name, c ? c.status : 'pas commencée', c?.exits ?? '', a.qcm ?? '', a.ordre_14 ?? '', a.ordre_15 ?? '',
      ...QUESTIONS.filter(q => q.type === 'qcm').map(q => r.qcm[q.n] || ''), ...QUESTIONS.filter(q => q.type === 'court').map(q => r.ecrit[q.n] || ''), (r.ordre[14] || []).join(''), (r.ordre[15] || []).join(''), r.ecrit[16] || '', r.ecrit[17] || '', ...(b => [...Object.keys(COMPS).map(k => texteComp(b, k)), b.comm ?? ''])(bilan(c, grilles.get(s.id) || {scores: {}, checks: {}})), notes.get(s.id)?.pct ?? '', notes.get(s.id)?.niveau ?? '', notes.get(s.id)?.publiee ? 'oui' : 'non'].map(cel).join(';');
  });
  const blob = new Blob(['﻿' + [tete.map(cel).join(';'), ...lignes].join('\r\n')], {type: 'text/csv;charset=utf-8'});
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
  a.download = (REPRISE ? 'sommative-reprise-unite5-' : 'sommative-unite5-') + (T.classes.find(c => c.id === classe)?.name || 'classe').replace(/[^\w-]+/g, '_') + '.csv';
  document.body.append(a); a.click(); a.remove();
}

/* ---------- Grid of the marks, grouped by competency (page « Grille » and Excel file) ----------
   Row 1: the blocks (each competency, communication, totals); row 2: the columns (Q16/8).
   Communication: only the questions that have a communication mark. Totals: points of each competency and
   the communication average. A thick vertical line separates the blocks (display only). */
function donneesGrille() {
  const liste = eleves(), cols = [];
  const groupes = Object.keys(COMPS).map(k => [k, QUESTIONS.filter(q => compDe(q) === k)]).filter(([, qs]) => qs.length);
  const sans = QUESTIONS.filter(q => !compDe(q));
  for (const [k, qs] of groupes) qs.forEach(q => cols.push({bloc: COMPS[k], label: `Q${q.n}/${nb(surDe(q))}`, type: 'q', q}));
  sans.forEach(q => cols.push({bloc: 'Sans compétence', label: `Q${q.n}/${nb(surDe(q))}`, type: 'q', q}));
  const commQ = QUESTIONS.filter(q => ecrite(q) && liste.some(s => commDe(q, grilles.get(s.id) || {scores: {}}) != null));
  commQ.forEach(q => cols.push({bloc: 'Communication', label: `Q${q.n}/100`, type: 'c', q}));
  for (const [k, qs] of groupes) cols.push({bloc: 'Totaux', label: `${COURT[k]}/${nb(qs.reduce((t, q) => t + surDe(q), 0))}`, type: 'tot', k});
  if (commQ.length) cols.push({bloc: 'Totaux', label: 'Communication/100', type: 'moy'});
  const lignes = liste.map(s => {
    const c = copies.find(x => x.student_id === s.id), g = grilles.get(s.id) || {scores: {}, checks: {}}, r = reponses(c), b = bilan(c, g);
    const cm = commQ.map(q => commDe(q, g)).filter(v => v != null);
    return {nom: s.first_name + ' ' + s.last_name, c, vals: cols.map(col => {
      if (col.type === 'q') return c ? noteDe(col.q, r, g) : null;
      if (col.type === 'c') return commDe(col.q, g);
      if (col.type === 'tot') return c ? b[col.k].pts : null;
      return cm.length ? Math.round(cm.reduce((t, x) => t + x, 0) / cm.length) : null;
    })};
  });
  const blocs = []; cols.forEach((col, i) => { if (!blocs.length || blocs[blocs.length - 1].nom !== col.bloc) blocs.push({nom: col.bloc, debut: i + 1, n: 0}); blocs[blocs.length - 1].n++; });
  return {cols, lignes, blocs};
}

// Spreadsheet library with cell styles (borders, bold), loaded only when the teacher exports.
const XLSX_URL = 'https://cdn.jsdelivr.net/npm/xlsx-js-style@1.2.0/dist/xlsx.bundle.js';
const chargerXLSX = () => window.XLSX ? Promise.resolve(window.XLSX) : new Promise((ok, ko) => {
  const sc = document.createElement('script'); sc.src = XLSX_URL; sc.onload = () => ok(window.XLSX); sc.onerror = () => ko(new Error('bibliothèque Excel introuvable'));
  document.head.append(sc);
});
async function exporterCompetences() {
  await chargerNotes();
  const X = await chargerXLSX(), {cols, lignes, blocs} = donneesGrille(), A = X.utils.encode_col;
  const l1 = ['Élève', ...cols.map(() => '')], l2 = ['', ...cols.map(c => c.label)];
  blocs.forEach(b => { l1[b.debut] = b.nom; });
  const ws = X.utils.aoa_to_sheet([l1, l2]);
  const merges = [{s: {r: 0, c: 0}, e: {r: 1, c: 0}}, ...blocs.filter(b => b.n > 1).map(b => ({s: {r: 0, c: b.debut}, e: {r: 0, c: b.debut + b.n - 1}}))];
  lignes.forEach((L, i) => {
    const ligne = i + 3;
    ws['A' + ligne] = {t: 's', v: L.nom};
    cols.forEach((col, j) => {
      const C = j + 1, ref = A(C) + ligne;
      if (col.type === 'tot' && L.c) {
        const qs = cols.map((x, k) => [x, k + 1]).filter(([x]) => x.type === 'q' && compDe(x.q) === col.k);
        ws[ref] = {t: 'n', f: qs.map(([, k]) => A(k) + ligne).join('+')};
      } else if (col.type === 'moy' && L.vals[j] != null) {
        const cs = cols.map((x, k) => [x, k + 1]).filter(([x]) => x.type === 'c');
        ws[ref] = {t: 'n', f: `ROUND(AVERAGE(${A(cs[0][1])}${ligne}:${A(cs[cs.length - 1][1])}${ligne}),0)`};
      } else if (L.vals[j] != null) ws[ref] = {t: 'n', v: L.vals[j]};
    });
  });
  // Visual only: a thick vertical line between the blocks of columns, bold lines between the rows.
  const debuts = new Set(blocs.map(b => b.debut)), fin = cols.length, fine = {style: 'thin', color: {rgb: '999999'}}, epais = {style: 'thick', color: {rgb: '000000'}};
  const ligneH = {style: 'medium', color: {rgb: '000000'}};      // each row line drawn bold to read the sheet easily
  for (let R = 0; R <= lignes.length + 1; R++) for (let C = 0; C <= fin; C++) {
    const ref = A(C) + (R + 1), cell = ws[ref] || (ws[ref] = {t: 's', v: ''});
    cell.s = {alignment: {horizontal: C ? 'center' : 'left', vertical: 'center'}, font: R === 0 ? {bold: true, sz: 13} : R === 1 ? {bold: true} : {},          // block names 2 points larger
      border: {top: ligneH, bottom: ligneH, left: debuts.has(C) ? epais : fine, right: debuts.has(C + 1) ? epais : fine}};
  }
  ws['!ref'] = X.utils.encode_range({s: {r: 0, c: 0}, e: {r: lignes.length + 1, c: fin}});
  ws['!merges'] = merges;
  ws['!cols'] = [{wch: 20}, ...cols.map(c => ({wch: c.type === 'tot' || c.type === 'moy' ? 16 : c.type === 'c' ? 9 : 7}))];
  const wb = X.utils.book_new();
  X.utils.book_append_sheet(wb, ws, 'Notes par compétence');
  X.writeFile(wb, (REPRISE ? 'Notes par compétence sommative reprise unité 5 ' : 'Notes par compétence sommative unité 5 ') + (T.classes.find(k => k.id === classe)?.name || 'classe').replace(/[^\p{L}\p{N} _-]+/gu, ' ').trim() + '.xlsx');
}

// Page « Grille » (opened from the left menu of the site, teacher only): the same grid, on screen.
async function afficherGrilleClasse() {
  const z = document.getElementById('grilleClasse'); if (!z) return;
  await charger(); await chargerNotes();
  const {cols, lignes, blocs} = donneesGrille(), debuts = new Set(blocs.map(b => b.debut));
  const bord = i => (debuts.has(i) ? ' class="sep"' : '');
  const nomExam = REPRISE ? 'Sommative de reprise' : 'Sommative';
  z.innerHTML = `<div class="card"><div class="outils" style="justify-content:space-between;flex-wrap:wrap"><h1 style="margin:0">📊 Grille des notes — ${nomExam} · Unité 5</h1>
      <div class="outils"><a class="secondaire bouton-lien" href="?vue=grille${REPRISE ? '' : '&exam=sommative5r'}&classe=${classe}">${REPRISE ? '📊 Grille de la sommative' : '📊 Grille de la reprise'}</a>
      <button id="xlGrille">⬇ Télécharger en Excel</button><a class="secondaire bouton-lien" href="suivi.html${REPRISE ? '?exam=sommative5r&' : '?'}classe=${classe}">✎ Corriger les copies</a></div></div>
    <p><label>Classe : <select id="classeGrille">${T.classes.map(k => `<option value="${k.id}" ${k.id === classe ? 'selected' : ''}>${esc(k.name)}</option>`).join('')}</select></label></p>
    ${QUESTIONS.some(q => !compDe(q)) ? '<p class="etat ko">Certaines questions n’ont pas encore de compétence : choisis-la dans le corrigé de l’enseignante (« Corriger les copies »).</p>' : ''}
    <div class="grille-wrap"><table class="grille-notes"><thead>
      <tr class="blocs"><th rowspan="2" class="nom">Élève</th>${blocs.map(b => `<th colspan="${b.n}" class="sep">${esc(b.nom)}${b.nom === 'Communication' ? ' (sur 100)' : ''}</th>`).join('')}</tr>
      <tr>${cols.map((c, i) => `<th${bord(i + 1)}>${c.type === 'c' ? 'Q' + c.q.n : c.type === 'q' ? esc(c.label) : esc(c.label).replace('/', '<br>/')}</th>`).join('')}</tr></thead>
      <tbody>${lignes.length ? lignes.map(L => `<tr><td class="nom">${esc(L.nom)}</td>${L.vals.map((v, i) => `<td${bord(i + 1)}>${v == null ? '' : nb(v)}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${cols.length + 1}">Aucun élève.</td></tr>`}</tbody></table></div>
    <p class="small">Les notes viennent de la correction des copies. Une case vide : copie pas envoyée ou note pas encore donnée.</p></div>`;
  document.getElementById('xlGrille').onclick = () => exporterCompetences().catch(e => message('Export impossible : ' + (e.message || e)));
  document.getElementById('classeGrille').onchange = e => { classe = e.target.value; history.replaceState(null, '', '?vue=grille' + (REPRISE ? '&exam=sommative5r' : '') + '&classe=' + classe); afficherGrilleClasse(); };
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
  const {data, error} = await db.from('tej2o_exam_marks').select('student_id,pct,niveau,publiee,auto' + (EXAMEN.repetition ? '' : ',grille')).eq('class_id', classe).eq('exam_id', EXAMEN.id);
  if (error) throw error;
  await chargerGrilles();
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
      ${FORM ? '' : (b => Object.keys(COMPS).map(k => `<td><b>${texteComp(b, k)}</b></td>`).join('') + `<td><b>${texteComm(b)}</b>${b.commNb ? `<br><span class="small">${b.commNb}/${b.commTotal} questions</span>` : ''}</td>`)(bilan(c, grilles.get(s.id) || {scores: {}, checks: {}}))}
      <td><input type="number" class="note-pct" min="0" max="100" step="1" value="${n.pct ?? ''}" placeholder="%" style="width:72px" aria-label="Note en pourcentage de ${esc(s.first_name)} ${esc(s.last_name)}"> %${FORM && n.niveau ? (n.auto ? '<br><span class="small">🔄 calculée par le site</span>' : '<br><span class="small">✎ ta note</span>') : ''}</td>
      <td><select class="note-niv" aria-label="Niveau de ${esc(s.first_name)} ${esc(s.last_name)}"><option value="">—</option>${NIVEAUX.map(v => `<option ${n.niveau === v ? 'selected' : ''}>${v}</option>`).join('')}</select></td>
      ${FORM ? (sug => `<td>${sug ? `<b>${niveau(sug.pct)}</b> <span class="small">${sug.pct} %${sug.provisoire.length ? '<br>' + sug.provisoire.join(' · ') : '<br>✓ envoyée, tout est fait'}</span>${n.auto ? '' : ` <button type="button" class="secondaire note-sug" data-pct="${sug.pct}" title="La note suivra de nouveau le calcul du site">↺ Reprendre le calcul du site</button>`}` : '<span class="small">—</span>'}</td>`)(suggestionFormative(c)) : ''}
        <td><label style="white-space:nowrap"><input type="checkbox" class="note-pub" ${n.publiee ? 'checked' : ''} ${n.niveau ? '' : 'disabled'}> ${n.publiee ? '<b style="color:#86efac">publiée</b>' : '<span class="small">non publiée</span>'}</label></td></tr>`;
  };
  z.innerHTML = `<div class="card"><h2 style="margin-top:0">📝 ${FORM ? 'Notes de la formative' + (EXAMEN.reprise ? ' de reprise' : '') : 'Notes de la sommative' + (REPRISE ? ' (reprise)' : '')}</h2>
    ${FORM ? '<p class="small">La note est enregistrée tout de suite, mais <b>l’élève ne voit rien</b> tant que tu ne publies pas sa note (case « publiée » ou bouton ci-dessous). Il la voit ensuite dans son compte. <b>Le site calcule la note</b> : parties 1, 2, 3 et 5 corrigées par la page, et autoévaluation de l’élève pour les parties 4, 6 et 7 (✓ = 1, ½ = 0,5, ✗ = 0), chaque partie compte pareil. La note porte toujours sur toute la formative : tant que l’élève n’a pas fini, ce qui n’est pas fait compte 0 (note provisoire), et la note est recalculée à chaque étape, jusqu’à ce que tout soit fait. Si tu tapes ta propre note, le site ne la change plus (bouton « ↺ » pour revenir au calcul).</p>'
      : '<p class="small"><b>Notes par compétence :</b> elles se calculent dans « Voir la copie », question par question (points des questions de chaque compétence, et communication = moyenne des notes de communication sur 100). Elles restent pour toi : l’élève ne les voit pas.</p><p class="small">Tape la note en % (le niveau se remplit selon la grille de l’Ontario) ou choisis le niveau directement. Les notes sont enregistrées tout de suite, mais <b>l’élève ne voit rien</b> tant que tu ne publies pas sa note (case « publiée » ou bouton ci-dessous). Il la voit ensuite dans son compte.</p>'}
    <p class="small">4+ : 95–100 · 4 : 87–94 · 4- : 80–86 · 3+ : 77–79 · 3 : 73–76 · 3- : 70–72 · 2+ : 67–69 · 2 : 63–66 · 2- : 60–62 · 1+ : 57–59 · 1 : 53–56 · 1- : 50–52 · R : moins de 50 %</p>
    ${FORM ? '' : '<div class="outils"><button class="secondaire" id="corrigeEns">📋 Corrigé de l’enseignante : compétences et points</button></div>'}
    <div class="outils" style="flex-wrap:wrap"><button id="publierNotes" ${nbSaisies ? '' : 'disabled'}>📢 Publier toutes les notes saisies</button><button class="secondaire" id="retirerNotes" ${nbPub ? '' : 'disabled'}>Retirer la publication</button><span class="small">${nbSaisies} note${nbSaisies > 1 ? 's' : ''} saisie${nbSaisies > 1 ? 's' : ''} · ${nbPub} publiée${nbPub > 1 ? 's' : ''}</span><span id="msgNotes" class="etat"></span></div>
    <table class="suivi"><thead><tr><th>Élève</th><th>${FORM ? 'Autoévaluation (parties 4, 6, 7)' : 'Correction automatique'}</th>${FORM ? '' : Object.keys(COMPS).map(k => `<th>${COMPS[k]}</th>`).join('') + '<th>Communication</th>'}<th>${FORM ? 'Note' : 'Note à publier (facultatif)'}</th><th>Niveau</th>${FORM ? '<th>Suggestion</th>' : ''}<th>Visible par l’élève</th></tr></thead><tbody>${liste.map(ligne).join('') || '<tr><td colspan="${FORM ? 6 : 5}">Aucune copie envoyée pour le moment.</td></tr>'}</tbody></table></div>`;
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
  if (document.getElementById('corrigeEns')) document.getElementById('corrigeEns').onclick = () => voirCorrige();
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
  // Wide tables (marks, copies, grids): the page uses the whole width of the window.
  app.classList.add('pleine-largeur');
  if (new URLSearchParams(location.search).get('vue') === 'grille' && !EXAMEN.repetition) {
    document.title = 'TEJ2O | Grille des notes · ' + (REPRISE ? 'Sommative de reprise' : 'Sommative') + ' · Unité 5';
    app.innerHTML = '<p class="etat" id="msg"></p><div id="grilleClasse"></div>'; await afficherGrilleClasse(); return;
  }
  app.innerHTML = '<div id="tableau"></div><div id="notes"></div><div id="copie"></div>';
  await rafraichir();
  // Live view: only the table is redrawn, so an open copy keeps its ticks and test results.
  sondage = setInterval(rafraichir, 5000);
}
demarrer().catch(e => { app.innerHTML = `<div class="card"><p>Erreur : ${esc(e.message || e)}</p></div>`; });
