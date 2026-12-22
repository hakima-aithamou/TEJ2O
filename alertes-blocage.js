import {createClient} from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.0/+esm';
/* Teacher alert for locked evaluations (formative in exam mode, summative, make-up summative).
   Loaded on the teacher space (index.html) and on the follow-up page (sommative-5/suivi.html).
   Every 6 s it looks for students whose evaluation is blocked (they left full screen, changed tab or window,
   or closed the page) and shows a panel at the top right with a "Débloquer" button for each one.
   A new block also plays a short sound, puts the count in the tab title and, once allowed,
   shows a system notification (useful when the teacher is in another tab or window). */
const URL_SB = 'https://dcnfxwtszqeqfaxlbfbl.supabase.co', KEY = 'sb_publishable_UTy7pKbk6xnw6mjRoy08GQ_5OuU1ymE';
const FN_A = URL_SB + '/functions/v1/assiduite';
const db = createClient(URL_SB, KEY);
const NOMS_EXAM = {formative5: 'Formative (mode examen)', formative5r: 'Formative de reprise', sommative5: 'Sommative', sommative5r: 'Sommative de reprise'};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
let noms = new Map(), classes = new Map(), connus = new Set(), audio = null, titre = document.title, demarre = false, ferme = false;

const css = document.createElement('style');
css.textContent = `.blk-pan{position:fixed;top:12px;right:12px;z-index:10000;width:min(380px,calc(100vw - 24px));max-height:70vh;overflow:auto;background:#3a2018;color:#ffe7da;border:2px solid #e8ac88;border-radius:14px;box-shadow:0 10px 30px #000a;font:15px system-ui,sans-serif;padding:12px 14px}
.blk-pan h3{margin:0 0 8px;color:#ffc6a5;font-size:17px;display:flex;justify-content:space-between;align-items:center;gap:8px}
.blk-pan .blk-l{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:7px 0;border-top:1px solid #e8ac8855}
.blk-pan .blk-s{font-size:12px;color:#f3c3a8}.blk-pan button{border:0;border-radius:8px;padding:7px 11px;font-weight:800;cursor:pointer;background:#e8c77c;color:#2a120a}
.blk-pan button.blk-x{background:transparent;color:#ffc6a5;font-size:18px;padding:0 4px}.blk-pan .blk-son{background:transparent;border:1px solid #e8c77c;color:#e8c77c;font-weight:700;margin-top:8px;width:100%}
@keyframes blkPulse{0%,100%{box-shadow:0 10px 30px #000a}50%{box-shadow:0 0 0 6px #e8ac8899}}.blk-pan.nouveau{animation:blkPulse 1s 3}`;
document.head.append(css);

async function api(body) {
  const {data: {session}} = await db.auth.getSession();
  const r = await fetch(FN_A, {method: 'POST', headers: {'content-type': 'application/json', apikey: KEY, authorization: 'Bearer ' + session.access_token}, body: JSON.stringify(body)});
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw new Error(d.error || 'Action impossible.');
  return d;
}

// A short double beep (the browser allows sound once the teacher has clicked somewhere on the page).
function bip() {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.25].forEach(t => {
      const o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = 880; o.connect(g); g.connect(audio.destination);
      g.gain.setValueAtTime(0.25, audio.currentTime + t); g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + t + 0.2);
      o.start(audio.currentTime + t); o.stop(audio.currentTime + t + 0.22);
    });
  } catch (e) { /* no sound available */ }
}
document.addEventListener('click', () => { try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch (e) {} }, {once: true});

function notifier(lignes) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const n = new Notification('🔒 Évaluation bloquée', {body: lignes.map(b => `${noms.get(b.student_id) || 'Un élève'} — ${NOMS_EXAM[b.exam_id] || b.exam_id}`).join('\n'), tag: 'tej2o-blocage', requireInteraction: true});
    n.onclick = () => { window.focus(); n.close(); };
  } catch (e) { /* notifications not supported here */ }
}

function panneau(bloques, nouveaux) {
  let p = document.querySelector('.blk-pan');
  document.title = bloques.length ? `(${bloques.length}) 🔒 ${titre}` : titre;
  if (!bloques.length) { p?.remove(); ferme = false; return; }
  if (ferme && !nouveaux) return;
  ferme = false;
  if (!p) { p = document.createElement('div'); p.className = 'blk-pan'; p.setAttribute('role', 'alert'); document.body.append(p); }
  const permis = 'Notification' in window && Notification.permission === 'granted';
  p.innerHTML = `<h3><span>🔒 ${bloques.length} évaluation${bloques.length > 1 ? 's' : ''} bloquée${bloques.length > 1 ? 's' : ''}</span><button class="blk-x" title="Masquer (réapparaît au prochain blocage)" aria-label="Masquer">✕</button></h3>
    ${bloques.map(b => {
      const der = (b.exit_log || []).slice(-1)[0];
      const h = der ? new Date(der.t).toLocaleTimeString('fr-CA', {hour: '2-digit', minute: '2-digit'}) : '';
      return `<div class="blk-l"><div><b>${esc(noms.get(b.student_id) || 'Élève')}</b><div class="blk-s">${esc(NOMS_EXAM[b.exam_id] || b.exam_id)} · ${esc(classes.get(b.class_id) || '')}${der ? ` · ${h}, ${esc(der.raison)}` : ''}</div></div>
        <button data-blk="${b.class_id}|${b.student_id}|${b.exam_id}">Débloquer</button></div>`;
    }).join('')}
    ${permis ? '' : '<button class="blk-son" data-blk-notif>🔔 Recevoir aussi une notification sur l’ordinateur</button>'}`;
  if (nouveaux) { p.classList.remove('nouveau'); void p.offsetWidth; p.classList.add('nouveau'); }
  p.querySelector('.blk-x').onclick = () => { ferme = true; p.remove(); };
  p.querySelectorAll('[data-blk]').forEach(b => b.onclick = async () => {
    const [c, s, e] = b.dataset.blk.split('|'); b.disabled = true; b.textContent = '…';
    const {error} = await db.rpc('tej2o_exam_unlock', {p_class: c, p_student: s, p_exam: e});
    if (error) { b.disabled = false; b.textContent = 'Réessayer'; alert('Déblocage impossible : ' + error.message); return; }
    verifier();
  });
  const nb = p.querySelector('[data-blk-notif]');
  if (nb) nb.onclick = async () => { try { await Notification.requestPermission(); } catch (e) {} verifier(); };
}

async function verifier() {
  const ids = [...classes.keys()];
  if (!ids.length) return;
  // Only evaluations that are open for the class, plus the make-up summative (authorized student by student).
  const [{data: ex}, {data: rel}] = await Promise.all([
    db.from('tej2o_exams').select('class_id,student_id,exam_id,exit_log,updated_at').in('class_id', ids).eq('status', 'bloquee'),
    db.from('tej2o_releases').select('class_id,activity_id,enabled').in('class_id', ids).in('activity_id', Object.keys(NOMS_EXAM))]);
  const ouverts = new Set((rel || []).filter(r => r.enabled).map(r => r.class_id + '|' + r.activity_id));
  const bloques = (ex || []).filter(b => b.exam_id === 'sommative5r' || b.exam_id === 'formative5r' || ouverts.has(b.class_id + '|' + b.exam_id))
    .sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
  const cle = b => b.class_id + '|' + b.student_id + '|' + b.exam_id + '|' + b.updated_at;
  // A block made by the teacher herself makes no sound and no notification.
  const nouveaux = demarre ? bloques.filter(b => !connus.has(cle(b)) && !(((b.exit_log || []).slice(-1)[0]) || {}).prof) : [];
  connus = new Set(bloques.map(cle));
  if (nouveaux.length) { bip(); notifier(nouveaux); }
  panneau(bloques, nouveaux.length > 0 || !demarre);
  demarre = true;
}

async function lancer() {
  const {data: {session}} = await db.auth.getSession();
  if (!session) { setTimeout(lancer, 5000); return; }        // the teacher may log in a bit later on index.html
  const {data: me} = await db.rpc('tej2o_me');
  if (me?.role !== 'teacher') return;
  const T = await api({action: 'participation_teacher'});
  noms = new Map((T.students || []).map(s => [s.id, s.first_name + ' ' + s.last_name]));
  classes = new Map((T.classes || []).map(c => [c.id, c.name]));
  await verifier();
  setInterval(() => verifier().catch(() => {}), 6000);
}
lancer().catch(e => console.error('Alertes de blocage', e));
