import {createClient} from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.0/+esm';
/* Unsent work kept in the student's account (table tej2o_drafts), even when incomplete.
   Usage: <script type="module" src="../algo/brouillon.js?activite=revision5&cle=tej2o-revision5"></script>
   The page keeps its answers in localStorage (key "cle") and defines window.BROUILLON_RESTAURER(answers),
   which replaces them by the answers saved online. This script saves the answers online 3 s after each change
   and with the "Sauvegarder" button, and restores them when the online copy is more recent than this browser's. */
const params = new URL(import.meta.url).searchParams;
const ACTIVITE = params.get('activite'), CLE = params.get('cle'), CLE_MAJ = CLE + '-maj';
const db = createClient('https://dcnfxwtszqeqfaxlbfbl.supabase.co', 'sb_publishable_UTy7pKbk6xnw6mjRoy08GQ_5OuU1ymE');
let classe = null, eleve = null, minuteur = null;

const lireLocal = () => { try { return JSON.parse(localStorage.getItem(CLE) || '{}'); } catch (e) { return {}; } };
const ecrireMaj = () => { try { localStorage.setItem(CLE_MAJ, new Date().toISOString()); } catch (e) { /* storage unavailable */ } };
const heure = d => d.toLocaleTimeString('fr-CA', {hour: '2-digit', minute: '2-digit'});

// Small bar at the bottom left: status + save button.
const barre = document.createElement('div');
barre.className = 'barre-brouillon';
barre.style.cssText = 'position:fixed;left:14px;bottom:14px;z-index:8000;display:flex;gap:8px;align-items:center;background:#0d2b23;border:1px solid #376456;border-radius:12px;padding:7px 10px;box-shadow:0 4px 14px #0008;font:13px system-ui,sans-serif;color:#bdd1c8';
barre.innerHTML = '<span class="etat-brouillon">Tes réponses sont gardées.</span><button type="button" style="padding:7px 12px;font-size:13px;background:transparent;color:#e9c77c;border:1px solid #e9c77c;border-radius:9px;cursor:pointer;font-weight:700">💾 Sauvegarder</button>';
const etat = t => { barre.querySelector('.etat-brouillon').textContent = t; };
document.body.append(barre);
const style = document.createElement('style');
style.textContent = '@media print{.barre-brouillon{display:none!important}}';
document.head.append(style);

async function sauver() {
  clearTimeout(minuteur);
  if (!classe) { etat('💾 Gardé dans ce navigateur'); return; }
  const {error} = await db.from('tej2o_drafts').upsert({class_id: classe, student_id: eleve, activity_id: ACTIVITE, answers: lireLocal(), updated_at: new Date().toISOString()},
    {onConflict: 'class_id,student_id,activity_id'});
  etat(error ? '⚠ Pas sauvegardé en ligne (gardé dans ce navigateur)' : '💾 Sauvegardé à ' + heure(new Date()));
}
barre.querySelector('button').onclick = () => { ecrireMaj(); sauver(); };
// Any change in the page (the page itself writes the answers to localStorage on input / change).
const changement = e => {
  if (e.target.closest && e.target.closest('.barre-brouillon')) return;
  if (e.target.readOnly || e.target.disabled) return;
  ecrireMaj(); etat('Modifications en cours…');
  clearTimeout(minuteur); minuteur = setTimeout(sauver, 3000);
};
document.addEventListener('input', changement, true);
document.addEventListener('change', changement, true);

async function demarrer() {
  if (window.tej2oAccessReady) { try { await window.tej2oAccessReady; } catch (e) { /* access errors are shown by access.js */ } }
  const {data: {session}} = await db.auth.getSession();
  if (!session) { etat('Tes réponses sont gardées dans ce navigateur.'); return; }
  const {data: me} = await db.rpc('tej2o_me');
  if (!me || me.role !== 'student' || !(me.classes || []).length) { barre.remove(); return; }
  eleve = session.user.id; classe = window.TEJ2O?.classId || me.classes[0].id;
  const {data} = await db.from('tej2o_drafts').select('answers,updated_at').eq('class_id', classe).eq('activity_id', ACTIVITE).maybeSingle();
  if (data && data.answers && Object.keys(data.answers).length) {
    let local = null; try { local = localStorage.getItem(CLE_MAJ); } catch (e) { /* storage unavailable */ }
    if (!local || new Date(local) < new Date(data.updated_at)) {
      // Wait until the page has built its questions.
      for (let i = 0; i < 50 && !window.BROUILLON_RESTAURER; i++) await new Promise(r => setTimeout(r, 100));
      if (window.BROUILLON_RESTAURER) { window.BROUILLON_RESTAURER(data.answers); try { localStorage.setItem(CLE_MAJ, data.updated_at); } catch (e) { /* storage unavailable */ } }
      etat('Tes réponses sauvegardées ont été reprises.');
      return;
    }
  }
  etat('Tes réponses sont sauvegardées dans ton compte.');
}
demarrer().catch(e => console.error('Brouillon', e));
