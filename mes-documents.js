/* "My documents": PDF files the student downloads (lessons, homework with answer key, formative, review)
   are also kept in the student's account, one file per document, in folders course / unit.
   Shared helpers: load jsPDF, read the text of a page, build a text PDF, merge PDF files, save in the account. */
(function () {
'use strict';
const JSPDF = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
const PDFLIB = 'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js';
const SEAU = 'documents-eleves';
const BLOCK = /^(DIV|P|H1|H2|H3|H4|LI|SECTION|SMALL|BUTTON|UL|OL|TABLE|TR|HEADER|ASIDE|PRE|LABEL|FIELDSET)$/;

const scripts = {};
function charger(src) {
  return scripts[src] ||= new Promise((ok, ko) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => { delete scripts[src]; ko(new Error('load')); }; document.head.append(s); });
}

// Keep only characters the built-in PDF fonts can draw (French accents are kept, emojis are removed).
const clean = t => t.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/ | /g, ' ')
  .replace(/[^\x09\x0A\x20-\x7E -ÿ–—•…€Œœ]/g, '').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim();

// Text blocks of a rendered part of the page, with a style.
function blocs(root) {
  const out = [];
  (function walk(el) {
    if (el.nodeType !== 1) return;
    if (el.hidden || el.classList.contains('hidden') || el.classList.contains('nav') || el.classList.contains('no-print') || el.id === 'feedback' || getComputedStyle(el).display === 'none') return;
    if (el.matches('input[type=text],input:not([type]),textarea')) { const v = clean(el.value || ''); out.push({k: 'rep', t: v ? 'Réponse : ' + v : 'Réponse : (vide)'}); return; }
    if (el.tagName === 'SELECT') { const o = el.selectedOptions[0]; if (o && o.value) out.push({k: 'rep', t: 'Réponse : ' + clean(o.textContent)}); return; }
    const kids = [...el.children].filter(c => BLOCK.test(c.tagName) || c.matches('input,textarea,select'));
    if (el.tagName === 'PRE') {
      // Code keeps its indentation; line numbers are separated from the code.
      const c = el.cloneNode(true); c.querySelectorAll('br').forEach(b => b.replaceWith('\n'));
      c.querySelectorAll('.ln').forEach(n => { n.textContent = n.textContent.trim().padStart(2, '\u00A0') + '\u00A0\u00A0'; });
      const t = c.textContent.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\t/g, '    ').replace(/[^\x0A\x20-\x7E\u00A0-\u00FF–—•…€Œœ]/g, '')
        .split('\n').map(l => l.replace(/\s+$/, '').replace(/^([\u00A0\d]*)( +)/, (m, a, b) => a + '\u00A0'.repeat(b.length)).replace(/ {2,}/g, m => '\u00A0'.repeat(m.length))).join('\n').replace(/^\n+|\n+$/g, '');
      if (t) out.push({k: 'code', t});
      return;
    }
    if (el.tagName === 'TR') {
      const t = [...el.children].map(td => { const c = td.cloneNode(true); c.querySelectorAll('.ln').forEach(n => n.remove()); return clean(c.textContent); }).filter(Boolean).join('   |   ');
      if (t) out.push({k: 'p', t});
      return;
    }
    if (el.tagName === 'BUTTON' || el.tagName === 'PRE' || !kids.length) {
      const c = el.cloneNode(true); c.querySelectorAll('br').forEach(b => b.replaceWith('\n')); c.querySelectorAll('.ln').forEach(n => n.textContent = n.textContent + '  ');
      let t = clean(c.textContent); if (!t) return;
      if (el.tagName === 'BUTTON' && el.closest('.choices,.options,.choix,.qcm,[data-choix]') && /\b(on|choisi|selected|ok|bonne|correct)\b/.test(el.className)) t = '[x] ' + t;
      let k = 'p';
      if (/^H[12]$/.test(el.tagName)) k = 'h2'; else if (/^H[34]$/.test(el.tagName)) k = 'h3';
      else if (el.tagName === 'PRE') k = 'code';
      else if (el.tagName === 'BUTTON') k = 'choice';
      else if (el.closest('.callout,.corr-box,.corrige,.explication,.why')) k = 'box';
      else if (el.closest('.case,.sample,.mail,.from,.phone,.message,.device,.paper')) k = 'case';
      out.push({k, t}); return;
    }
    for (const c of el.children) walk(c);
  })(root);
  return out;
}

// Builds a text PDF: header, title, then parts [{label, b: blocks}].
async function construire({etiquette, sousTitre, titre, parties}) {
  await charger(JSPDF);
  const {jsPDF} = window.jspdf, doc = new jsPDF({unit: 'mm', format: 'letter'});
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 18, TW = W - 2 * M; let y = M;
  const space = h => { if (y + h > H - M) { doc.addPage(); y = M; } };
  const write = (t, {size = 11, bold = false, color = [30, 30, 30], indent = 0, gap = 2.2, box = null, mono = false} = {}) => {
    doc.setFont(mono ? 'courier' : 'helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(...color);
    const lines = doc.splitTextToSize(t, TW - indent - (box ? 6 : 0)), lh = size * 0.43;
    if (box) { for (let i = 0; i < lines.length; i += 40) { const part = lines.slice(i, i + 40), h = part.length * lh + 5; space(h); doc.setFillColor(...box); doc.rect(M + indent, y - 1, TW - indent, h, 'F'); y += 3; doc.text(part, M + indent + 3, y + lh * 0.7); y += part.length * lh + 2; } y += gap; return; }
    for (const l of lines) { space(lh); doc.text(l, M + indent, y + lh * 0.7); y += lh; } y += gap;
  };
  write(clean(etiquette), {size: 10, color: [120, 100, 40], bold: true, gap: 1});
  if (sousTitre) write(clean(sousTitre), {size: 12, bold: true, gap: 1});
  write(clean(titre), {size: 18, bold: true, gap: 5});
  for (const p of parties) {
    space(16); doc.setDrawColor(200, 170, 90); doc.setLineWidth(0.6); doc.line(M, y, W - M, y); y += 4;
    if (p.label) write(clean(p.label), {size: 13, bold: true, color: [20, 80, 60], gap: 3});
    for (const b of p.b) {
      if (b.k === 'h2') write(b.t, {size: 13, bold: true, gap: 2});
      else if (b.k === 'h3') write(b.t, {size: 11.5, bold: true, gap: 1.5});
      else if (b.k === 'choice') write('-  ' + b.t, {indent: 4, gap: 1.2});
      else if (b.k === 'box') write(b.t, {box: [228, 243, 233], gap: 2});
      else if (b.k === 'case') write(b.t, {size: 10, box: [238, 242, 240], color: [50, 50, 50], gap: 2});
      else if (b.k === 'code') write(b.t, {size: 9.5, box: [240, 240, 240], mono: true, gap: 2});
      else if (b.k === 'rep') write(b.t, {size: 10.5, color: [20, 60, 140], indent: 4, gap: 1.5});
      else write(b.t, {gap: 2});
    }
    y += 3;
  }
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(130, 130, 130); doc.text(clean(etiquette + ' — ' + titre) + ' — page ' + i + ' / ' + n, W - M, H - 8, {align: 'right'}); }
  return doc;
}

// Merges PDF files (URLs or Blobs) into one.
async function fusionner(sources) {
  await charger(PDFLIB);
  const {PDFDocument} = window.PDFLib, final = await PDFDocument.create();
  for (const s of sources) {
    const octets = s instanceof Blob ? await s.arrayBuffer() : await (await fetch(s)).arrayBuffer();
    const d = await PDFDocument.load(octets);
    (await final.copyPages(d, d.getPageIndices())).forEach(p => final.addPage(p));
  }
  return new Blob([await final.save()], {type: 'application/pdf'});
}

// Saves the PDF on the computer and, for a student, in the account (the same document replaces the previous copy).
function telechargerFichier(nom, blob) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nom;
  document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
async function garder(cours, unite, fichier, blob) {
  const T = window.TEJ2O;
  if (!T || T.teacher || !T.db || !T.user?.id) return false;
  const {error} = await T.db.storage.from(SEAU).upload(`${T.user.id}/${cours}/${unite}/${fichier}`, blob, {upsert: true, contentType: 'application/pdf'});
  if (error) throw error;
  return true;
}
// Download + keep, with the state shown on the button.
async function telechargerEtGarder(btn, {nom, cours, unite, fichier, fabriquer}) {
  const label = btn.textContent; btn.disabled = true; btn.textContent = '⏳ Préparation…';
  try {
    const blob = await fabriquer();
    telechargerFichier(nom, blob);
    let garde = false;
    try { garde = await garder(cours, unite, fichier, blob); } catch (e) { console.error('Account copy', e); }
    btn.textContent = garde ? '✓ Téléchargé et gardé dans ton compte' : '✓ Téléchargé';
    setTimeout(() => { btn.textContent = label; btn.disabled = false; }, 3000);
  } catch (e) {
    console.error('Download', e); btn.textContent = label; btn.disabled = false;
    alert('Le téléchargement n’a pas pu se faire. Vérifie Internet et réessaie.');
  }
}

window.MesDocuments = {charger, clean, blocs, construire, fusionner, garder, telechargerFichier, telechargerEtGarder, SEAU};
})();
