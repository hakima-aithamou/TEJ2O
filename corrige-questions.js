/* "See the answer" button under each question of a lesson.
   - Teacher: on every activity and every homework question, at any time.
   - Student: on the lesson activities, right away (the homework answers stay locked:
     they are shown only in the published answer-key view, after the homework is sent).
   Works with both lesson engines (lessons 1 to 6 inline, lessons 7 to 18 with algo/lecon.js):
   it reads their globals (step, stages, questions, answers, corrected) and adds the buttons after each render. */
(function () {
  'use strict';
  const prof = () => !!(window.TEJ2O && window.TEJ2O.teacher);
  const e = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const f = s => (typeof fmt === 'function' ? fmt(s) : e(s));
  const algo = s => (typeof listing === 'function' ? listing(s) : '<pre>' + e(s) + '</pre>');

  function style() {
    if (document.getElementById('cq-style')) return;
    const st = document.createElement('style'); st.id = 'cq-style';
    st.textContent = '.cq{margin-top:10px}.cq-btn{font:inherit;font-size:.92rem;font-weight:700;cursor:pointer;border:1px dashed #d5a83b;background:transparent;color:#f2d28b;border-radius:999px;padding:6px 14px}' +
      '.cq-btn:hover{background:#d5a83b22}.cq-box{margin-top:8px}@media print{.cq{display:none}}';
    document.head.appendChild(st);
  }
  /* One button + hidden box; the content is built only when opened */
  function bouton(contenu, texte) {
    const d = document.createElement('div'); d.className = 'cq';
    const b = document.createElement('button'); b.type = 'button'; b.className = 'cq-btn';
    const t = texte || '👁 Voir le corrigé';
    b.textContent = t; b.setAttribute('aria-expanded', 'false');
    const box = document.createElement('div'); box.className = 'cq-box'; box.hidden = true;
    b.onclick = () => {
      if (box.hidden && !box.innerHTML) box.innerHTML = contenu();
      box.hidden = !box.hidden;
      b.textContent = box.hidden ? t : '🙈 Cacher le corrigé';
      b.setAttribute('aria-expanded', String(!box.hidden));
    };
    d.append(b, box);
    return d;
  }
  const bonneReponse = (txt, why) => `<div class="feedback good"><b>✓ Bonne réponse : ${f(txt)}</b>${why ? `<p>${f(why)}</p>` : ''}</div>`;

  function ajouter() {
    const zone = document.getElementById('content');
    if (!zone || typeof step === 'undefined') return;
    style();
    if (step < stages.length) {
      const s = stages[step];
      if (s.type === 'code') return; // the code editor already has its "see a solution" button
      if (s.type === 'ecrire') return; // each exercise already has its own "compare" button
      // Multiple-choice activity: show the expected choice, unless the student already answered
      if (answers[step] !== undefined || s.correct === undefined) return;
      const ch = zone.querySelector('.choices');
      if (ch) ch.after(bouton(() => bonneReponse(String.fromCharCode(65 + s.correct) + '. ' + s.opts[s.correct], s.why)));
      return;
    }
    // Homework: teacher only, and not when the full answer key is already shown
    if (!prof() || corrected) return;
    zone.querySelectorAll('.mini').forEach(m => {
      const titre = m.querySelector('b'); if (!titre) return;
      const q = /^Question (\d+)/.exec(titre.textContent);
      if (q) {
        const i = +q[1] - 1, Q = questions[i]; if (!Q) return;
        const pos = typeof order !== 'undefined' && order[i] ? order[i].indexOf(Q[2]) : Q[2];
        m.append(bouton(() => bonneReponse(String.fromCharCode(65 + pos) + '. ' + Q[1][Q[2]], Q[3])));
        return;
      }
      const ta = m.querySelector('textarea[id^="dev-ecr-"]');
      if (ta && typeof ECR !== 'undefined') {
        const x = ECR[+ta.dataset.j]; if (!x) return;
        m.append(bouton(() => `<div class="feedback good"><b>Vérifie que ${x.py ? 'le programme' : 'l’algorithme'} :</b><ul class="verif">${(x.verif || []).map(v => `<li>${f(v)}</li>`).join('')}</ul><p><b>${x.py ? 'Un programme possible' : 'Un corrigé possible'}</b> (il y en a souvent d’autres) :</p>${algo(x.modele)}</div>`));
      }
    });
  }

  if (typeof render !== 'function') return;
  const original = render;
  // eslint-disable-next-line no-global-assign
  render = function () { original.apply(this, arguments); try { ajouter(); } catch (err) { console.error('corrige-questions', err); } };
  // The page has already drawn its first step: add the buttons to it now.
  try { ajouter(); } catch (err) { console.error('corrige-questions', err); }
  // The account check finishes after the first render: draw again once it is known.
  window.addEventListener('load', () => {
    Promise.resolve(window.tej2oAccessReady).then(() => { if (prof()) render(); }).catch(() => {});
  });
})();
