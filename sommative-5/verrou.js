import {createClient} from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.0/+esm';
/* Locked mode for an existing activity page (used by the unit 5 formative as a rehearsal of the summative).
   Usage: <script type="module" src="../sommative-5/verrou.js?exam=formative5&cle=tej2o-formative5"></script>
   When the teacher opens the activity in locked mode for the class (release "formative5"), the student must work
   in full screen; leaving it blocks the activity until the teacher unlocks it from sommative-5/suivi.html.
   The answers kept by the page in this browser (localStorage key "cle") are sent with each block and at the end.
   When the locked mode is not open, the page works as before. */
const params = new URL(import.meta.url).searchParams;
const EXAM = params.get('exam'), CLE = params.get('cle');
const URL_SB = 'https://dcnfxwtszqeqfaxlbfbl.supabase.co', KEY = 'sb_publishable_UTy7pKbk6xnw6mjRoy08GQ_5OuU1ymE';
const db = createClient(URL_SB, KEY);
// The unit 5 formative shows its full answer key right after the student sends it (no publication needed).
const CORRIGE_DIRECT = EXAM === 'formative5' || EXAM === 'formative5r';
let classe = null, jeton = null, etat = 'libre', sondage = null, fini = false, corrigePublie = CORRIGE_DIRECT, deblocages = 0;
/* A block stays until the teacher unlocks: it is also noted in this browser (with the number of unlocks known then).
   If the block never reached the server (closed page, lost connection), it is sent again when the page reopens,
   unless the teacher unlocked in the meantime (more unlocks than noted). */
const NOTE_BLOC = 'tej2o-bloc-' + EXAM;
const noteBloc = () => { try { return JSON.parse(localStorage.getItem(NOTE_BLOC) || 'null'); } catch (e) { return null; } };
const oublierBloc = () => { try { localStorage.removeItem(NOTE_BLOC); } catch (e) {} };
async function confirmerBloc(raison) {
  for (let i = 0; i < 5; i++) {
    const {data, error} = await db.rpc('tej2o_exam_block', {p_class: classe, p_exam: EXAM, p_answers: reponses(), p_reason: raison});
    if (!error && data) return data;
    await new Promise(r => setTimeout(r, 2000));
  }
  return null;
}
async function corrigeEstPublie() {
  if (CORRIGE_DIRECT) return true;
  const {data} = await db.from('tej2o_releases').select('class_id').eq('activity_id', 'corrige' + EXAM).eq('class_id', classe);
  return !!(data && data.length);
}
// The page shows its own corrections (window.FORMATIVE_AUTO and FORMATIVE_CORRIGE, defined by formative.js):
// right after sending, the objective parts in green / red; once the teacher publishes the key, the expected answers
// and the models, with the student's self-assessment of the written parts saved here.
function voirCorrige() { document.querySelector('.verrou-corr')?.remove(); if (window.FORMATIVE_CORRIGE) window.FORMATIVE_CORRIGE(); }
function voirAuto() { if (window.FORMATIVE_AUTO) window.FORMATIVE_AUTO(); }
function boutonCorrige() {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'verrou-fin verrou-corr'; b.textContent = '📖 Voir le corrigé';
  b.onclick = voirCorrige; document.body.append(b);
}
window.FORMATIVE_SAUVER_AUTOEVAL = async ev => {
  if (!classe) return;
  const {error} = await db.rpc('tej2o_exam_self_eval', {p_class: classe, p_exam: EXAM, p_eval: ev});
  if (error) console.error('Autoévaluation', error);
};
// While the key is not published, a student who sent the activity checks every 15 s and gets the button when it is.
function attendreCorrige() {
  clearInterval(sondage);
  sondage = setInterval(async () => { if (await corrigeEstPublie()) { clearInterval(sondage); corrigePublie = true; boutonCorrige(); } }, 15000);
}
db.auth.onAuthStateChange((_e, s) => { jeton = s?.access_token || jeton; });

const reponses = () => { try { return {page: JSON.parse(localStorage.getItem(CLE) || '{}')}; } catch (e) { return {}; } };
const css = document.createElement('style');
css.textContent = `.verrou-voile{position:fixed;inset:0;z-index:9999;background:radial-gradient(circle at 90% 0%,#20523e,#071d18 60%);display:grid;place-items:center;padding:16px;overflow:auto}
.verrou-voile .boite{max-width:620px;width:100%;background:linear-gradient(145deg,#123c30,#0d2b23);border:1px solid #376456;border-radius:17px;padding:22px;color:#f2f7f2}
.verrou-voile .boite.alerte{border:2px solid #e8ac88;background:#3a2018}.verrou-voile h1{color:#e9c77c;margin-top:0}.verrou-voile .alerte h1{color:#ffc6a5}
.verrou-voile li{margin:6px 0}.verrou-fin{position:fixed;right:16px;bottom:16px;z-index:9000;font-size:16px;padding:12px 18px;box-shadow:0 4px 14px #0008}
body.verrouille .barre,body.verrouille .tej-nav a{display:none!important}`;
document.head.append(css);

function voile(html) {
  let v = document.querySelector('.verrou-voile');
  if (!v) { v = document.createElement('div'); v.className = 'verrou-voile'; document.body.append(v); }
  v.innerHTML = html; return v;
}
const retirerVoile = () => document.querySelector('.verrou-voile')?.remove();

function accueil(reprise) {
  const v = voile(`<div class="boite"><h1>${reprise ? 'Ton activité est débloquée' : 'Mode examen'}</h1>
    <p>Ton enseignante a ouvert cette activité <b>en mode examen</b>, comme pour la sommative.</p><ul>
    <li>Tu travailles <b>en plein écran</b>.</li>
    <li>Si tu sors du plein écran, changes d’onglet ou de fenêtre, ou fermes la page, <b>l’activité est bloquée</b>. Seule ton enseignante peut la débloquer.</li>
    <li>Tes réponses sont gardées.</li>
    <li>Quand tu as fini, clique sur <b>✓ J’ai terminé</b>, en bas à droite.</li></ul>
    <p style="text-align:center"><button type="button" id="verrouGo" style="font-size:18px;padding:14px 24px">${reprise ? 'Reprendre en plein écran' : 'Commencer en plein écran'}</button></p><p id="verrouMsg" style="color:#bdd1c8;font-size:13px"></p></div>`);
  v.querySelector('#verrouGo').onclick = async () => {
    try { await document.documentElement.requestFullscreen(); }
    catch (e) { v.querySelector('#verrouMsg').textContent = 'Le plein écran a été refusé. Réessaie, ou demande de l’aide à ton enseignante.'; return; }
    etat = 'actif'; retirerVoile(); boutonFin();
  };
}

function boutonFin() {
  if (document.querySelector('.verrou-fin')) return;
  const b = document.createElement('button'); b.type = 'button'; b.className = 'verrou-fin'; b.textContent = '✓ J’ai terminé';
  b.onclick = () => {
    const v = voile(`<div class="boite"><h1>Tu as terminé ?</h1><p>Après l’envoi, l’activité est finie et tu ne pourras plus la modifier en mode examen.</p><p><button type="button" id="verrouOui">Oui, j’ai terminé</button> <button type="button" id="verrouNon" style="background:transparent;color:#e9c77c;border:1px solid #e9c77c">Non, je continue</button></p><p id="verrouMsg"></p></div>`);
    v.querySelector('#verrouNon').onclick = retirerVoile;
    v.querySelector('#verrouOui').onclick = async () => {
      const {data, error} = await db.rpc('tej2o_exam_submit', {p_class: classe, p_exam: EXAM, p_answers: reponses()});
      if (error) { v.querySelector('#verrouMsg').textContent = '⚠ Pas envoyé : ' + error.message; return; }
      versEtat(data);
    };
  };
  document.body.append(b);
}

// Key combinations that leave full screen, the tab or the window: the block is sent as soon as the key is pressed,
// before the browser acts. Ctrl alone stays allowed (Ctrl+Z, Ctrl+A… are needed to write code).
const MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
function toucheDeSortie(e) {
  const k = (e.key || '').toLowerCase(), mod = e.ctrlKey || e.metaKey, nomMod = e.metaKey ? 'Cmd' : 'Ctrl';
  // AltGr (French keyboards: @ # { } [ ] | \) is seen as Ctrl + Alt: it must never block.
  if (e.getModifierState && e.getModifierState('AltGraph')) return null;
  if (['escape', 'f11', 'f12', 'f5', 'browserback', 'browserforward', 'browserhome'].includes(k)) return 'touche ' + e.key;
  if ((k === 'meta' || k === 'os') && !MAC) return 'touche Windows';
  if (e.altKey && ['tab', 'f4', 'arrowleft', 'arrowright', 'home', 'escape'].includes(k)) return 'Alt + ' + e.key;
  if (mod && e.shiftKey && ['i', 'j', 'c', 'n', 't', 'w', 'tab'].includes(k)) return nomMod + ' + Maj + ' + e.key;
  if (mod && e.altKey && ['i', 'j', 'delete'].includes(k)) return nomMod + ' + Alt + ' + e.key;
  if (mod && ['w', 't', 'n', 'q', 'r', 'l', 'h', 'm', 'tab', 'pageup', 'pagedown', 'f4', 'escape'].includes(k)) return nomMod + ' + ' + e.key;
  return null;
}

function bloquer(raison) {
  if (etat !== 'actif' || fini) return;
  // A drop-down list being opened is not leaving the page.
  if (raison === 'autre fenêtre' && document.activeElement && document.activeElement.tagName === 'SELECT') return;
  etat = 'bloque';
  try { localStorage.setItem(NOTE_BLOC, JSON.stringify({u: deblocages, raison})); } catch (e) {}
  // If the page stays open, the block is confirmed through a normal request (with retries) after the keepalive one.
  setTimeout(() => confirmerBloc(raison), 1500);
  try {
    fetch(URL_SB + '/rest/v1/rpc/tej2o_exam_block', {method: 'POST', keepalive: true,
      headers: {apikey: KEY, Authorization: 'Bearer ' + jeton, 'Content-Type': 'application/json'},
      body: JSON.stringify({p_class: classe, p_exam: EXAM, p_answers: reponses(), p_reason: raison})});
  } catch (e) { /* the page is closing */ }
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  afficherBloque();
}

function afficherBloque(parProf) {
  document.querySelector('.verrou-fin')?.remove();
  voile(`<div class="boite alerte"><h1>🔒 Ton activité est bloquée</h1><p>${parProf ? 'Ton enseignante a bloqué ton activité.' : 'Tu es sorti du mode examen (plein écran, onglet ou fenêtre).'} Tes réponses sont gardées.</p><p><b>Lève la main : seule ton enseignante peut la débloquer.</b></p><p style="font-size:13px">Cette page se mettra à jour toute seule quand elle sera débloquée.</p></div>`);
  clearInterval(sondage);
  sondage = setInterval(async () => {
    const {data} = await db.from('tej2o_exams').select('status,unlocks').eq('class_id', classe).eq('exam_id', EXAM).maybeSingle();
    // Unlocked only when the teacher did it (one more unlock than when the block happened).
    if (data && data.status !== 'bloquee' && data.unlocks > deblocages) { clearInterval(sondage); deblocages = data.unlocks; oublierBloc(); versEtat(data.status); }
    else if (data && data.status === 'en_cours') confirmerBloc((noteBloc() || {}).raison || 'sortie');
  }, 4000);
}

function versEtat(st) {
  if (st === 'bloquee') { etat = 'bloque'; afficherBloque(); }
  else if (st === 'en_cours') { etat = 'accueil'; accueil(true); }
  else if (st === 'soumise') {
    fini = true; etat = 'fini'; document.querySelector('.verrou-fin')?.remove();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    const v = voile(`<div class="boite"><h1>✓ Activité terminée</h1><p>Merci ! Ton enseignante sait que tu as terminé.</p><p><button type="button" id="verrouVoirAuto">✓ Voir ma formative corrigée</button></p><p id="verrouCorr">${corrigePublie ? '' : 'Les parties corrigées automatiquement sont déjà prêtes. Le corrigé complet sera disponible quand ton enseignante le publiera.'}</p><p><a href="../site.html#unite-5" style="color:#e9c77c">← Retour au site TEJ2O</a></p></div>`);
    const montrer = () => { v.querySelector('#verrouCorr').innerHTML = '<button type="button" id="verrouVoirCorr">📖 Voir le corrigé</button>'; v.querySelector('#verrouVoirCorr').onclick = () => { retirerVoile(); document.body.classList.remove('verrouille'); voirCorrige(); }; };
    v.querySelector('#verrouVoirAuto').onclick = () => { retirerVoile(); document.body.classList.remove('verrouille'); if (corrigePublie) voirCorrige(); else { voirAuto(); attendreCorrige(); } };
    if (corrigePublie) montrer();
    else { clearInterval(sondage); sondage = setInterval(async () => { if (await corrigeEstPublie()) { clearInterval(sondage); corrigePublie = true; if (document.querySelector('.verrou-voile')) montrer(); else boutonCorrige(); } }, 15000); }
  } else if (st === 'fermee') { fini = true; etat = 'libre'; document.body.classList.remove('verrouille'); retirerVoile(); document.querySelector('.verrou-fin')?.remove(); }
}

async function demarrer() {
  const {data: {session}} = await db.auth.getSession();
  if (!session) return;
  jeton = session.access_token;
  const {data: me} = await db.rpc('tej2o_me');
  if (!me || me.role !== 'student') return;
  const ids = (me.classes || []).map(c => c.id);
  if (!ids.length) return;
  // Exam mode only while the teacher keeps it open; afterwards the activity is free again.
  // A student who sent the activity sees the answer key once the teacher publishes it ("corrige" + EXAM).
  const [{data: pubs}, {data: miennes}] = await Promise.all([
    db.from('tej2o_releases').select('class_id,activity_id').in('activity_id', [EXAM, 'corrige' + EXAM]).in('class_id', ids),
    db.from('tej2o_exams').select('class_id,status,answers,self_eval').eq('exam_id', EXAM)]);
  const envoyee = (miennes || []).find(m => m.status === 'soumise');
  if (envoyee) {
    classe = envoyee.class_id;
    if (window.FORMATIVE_RESTAURER && envoyee.answers) window.FORMATIVE_RESTAURER(envoyee.answers.page);
    if (window.FORMATIVE_AUTOEVAL_INIT) window.FORMATIVE_AUTOEVAL_INIT(envoyee.self_eval);
    corrigePublie = CORRIGE_DIRECT || (pubs || []).some(r => r.activity_id === 'corrige' + EXAM && r.class_id === classe);
    // The sent formative is always shown corrected: full key if published, otherwise the automatic part.
    if (corrigePublie) voirCorrige(); else { voirAuto(); attendreCorrige(); }
    return;
  }
  // The make-up formative (formative5r) is not published for the class: the teacher authorizes students one by one.
  classe = (pubs || []).find(r => r.activity_id === EXAM)?.class_id || (EXAM === 'formative5r' ? (miennes || [])[0]?.class_id : null);
  if (!classe) return;
  const {data: d, error} = await db.rpc('tej2o_exam_start', {p_class: classe, p_exam: EXAM});
  if (error || !d) return;
  deblocages = d.unlocks || 0;
  if (d.status === 'soumise') { oublierBloc(); versEtat('soumise'); return; }
  // A block noted in this browser that the server did not get: it is sent now (the student stays blocked).
  const n = noteBloc();
  if (n && d.status === 'en_cours' && (d.unlocks || 0) <= n.u && d.open) { const st = await confirmerBloc(n.raison + ' (confirmé)'); if (st) d.status = st; }
  else if (n && (d.unlocks || 0) > n.u) oublierBloc();
  if (!d.open) return;                       // locked mode closed: the page stays free
  document.body.classList.add('verrouille');
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') bloquer('onglet ou fenêtre'); });
  window.addEventListener('blur', () => { if (etat === 'actif') setTimeout(() => { if (!document.hasFocus()) bloquer('autre fenêtre'); }, 150); });
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) bloquer('sortie du plein écran'); });
  window.addEventListener('pagehide', () => bloquer('page fermée ou rechargée'));
  document.addEventListener('contextmenu', e => { if (etat === 'actif') e.preventDefault(); });
  window.addEventListener('keydown', e => { if (etat !== 'actif') return; const t = toucheDeSortie(e); if (t) { e.preventDefault(); bloquer(t); } }, true);
  // Answers saved during the exam come back on another computer (or after an unlock).
  if (d.answers && d.answers.page && window.FORMATIVE_RESTAURER) window.FORMATIVE_RESTAURER(d.answers.page);
  // While working in exam mode, the answers are also saved in the exam row 3 s after each change.
  let minuteurExam = null;
  const sauverExam = async () => { if (etat !== 'actif') return; await db.rpc('tej2o_exam_save', {p_class: classe, p_exam: EXAM, p_answers: reponses()}); };
  ['input', 'change'].forEach(t => document.addEventListener(t, () => { if (etat === 'actif') { clearTimeout(minuteurExam); minuteurExam = setTimeout(sauverExam, 3000); } }, true));
  if (d.status === 'en_cours') { etat = 'accueil'; accueil(false); } else versEtat(d.status);
  // The teacher can also block a student (e.g. cheating): checked every few seconds while the student works.
  setInterval(async () => {
    if (etat !== 'actif' || fini) return;
    const {data} = await db.from('tej2o_exams').select('status').eq('class_id', classe).eq('exam_id', EXAM).maybeSingle();
    if (!data || data.status !== 'bloquee' || etat !== 'actif') return;
    etat = 'bloque';
    try { localStorage.setItem(NOTE_BLOC, JSON.stringify({u: deblocages, raison: 'bloqué par l’enseignante'})); } catch (e) {}
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    afficherBloque(true);
  }, 6000);
}
demarrer().catch(e => console.error('Mode examen', e));
