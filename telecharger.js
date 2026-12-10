/* "Download the lesson" tab for TEJ2O lesson pages (and "homework + answer key" in the answer key view).
   The PDF is built with mes-documents.js and also kept in the student's account.
   Each lesson step is rendered by the page itself, its text is read from the DOM,
   and a text-based PDF is built with jsPDF. Homework questions are never included. */
(function(){
 const JSPDF='https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
 const isL6=typeof renderStep==='function'&&document.getElementById('lesson');
 const BLOCK=/^(DIV|P|H1|H2|H3|H4|LI|SECTION|SMALL|BUTTON|UL|OL|TABLE|TR|HEADER|ASIDE)$/;

 // Keep only characters the built-in PDF fonts can draw (French accents are kept, emojis are removed).
 const clean=t=>t.replace(/[‘’]/g,"'").replace(/[“”]/g,'"').replace(/ | /g,' ')
  .replace(/[^\x09\x0A\x20-\x7E -ÿ–—•…€Œœ]/g,'').replace(/[ \t]+/g,' ').replace(/ *\n */g,'\n').trim();

 // Code keeps its indentation: line numbers are separated from the code and leading spaces become non-breaking spaces.
 const cleanCode=t=>t.replace(/[‘’]/g,"'").replace(/[“”]/g,'"').replace(/\t/g,'    ')
  .replace(/[^\x0A\x20-\x7E\u00A0-\u00FF–—•…€Œœ]/g,'').split('\n').map(l=>l.replace(/\s+$/,'').replace(/^([\u00A0\d]*)( +)/,(m,a,b)=>a+'\u00A0'.repeat(b.length)).replace(/ {2,}/g,m=>'\u00A0'.repeat(m.length))).join('\n').replace(/^\n+|\n+$/g,'');
 function texteCode(pre){
  const c=pre.cloneNode(true);c.querySelectorAll('br').forEach(b=>b.replaceWith('\n'));
  c.querySelectorAll('.ln').forEach(n=>{n.textContent=n.textContent.trim().padStart(2,'\u00A0')+'\u00A0\u00A0'});
  return cleanCode(c.textContent);
 }
 // Turn a rendered step into a list of text blocks with a style.
 function blocks(root){
  const out=[];
  (function walk(el){
   if(el.nodeType!==1)return;
   if(el.hidden||el.classList.contains('hidden')||el.classList.contains('nav')||el.classList.contains('feedback')||el.classList.contains('cq')||el.id==='feedback')return;
   if(el.tagName==='PRE'){const t=texteCode(el);if(t)out.push({k:'code',t});return}
   // Table row: cells separated, so "True or True" and "True" do not stick together.
   if(el.tagName==='TR'){const t=[...el.children].map(td=>{const c=td.cloneNode(true);c.querySelectorAll('.ln').forEach(n=>n.remove());return clean(c.textContent)}).filter(Boolean).join('   |   ');if(t)out.push({k:el.querySelector('th')?'h3':'p',t});return}
   const kids=[...el.children].filter(c=>BLOCK.test(c.tagName));
   if(el.tagName==='BUTTON'||!kids.length){
    const c=el.cloneNode(true);c.querySelectorAll('br').forEach(b=>b.replaceWith('\n'));
    const t=clean(c.textContent);if(!t)return;
    let k='p';
    if(/^H[12]$/.test(el.tagName))k='h2';else if(/^H[34]$/.test(el.tagName))k='h3';
    else if(el.tagName==='BUTTON')k='choice';
    else if(el.closest('.callout'))k='box';
    else if(el.closest('.case,.sample,.mail,.from,.phone,.message,.device,.paper'))k='case';
    out.push({k,t});return;
   }
   for(const c of el.children)walk(c);
  })(root);
  return out;
 }

 // Render every lesson step once (without answers) and read its text.
 function readSteps(){
  const res=[];
  if(isL6){
   const keep=step;
   for(let i=0;i<steps.length;i++){step=i;renderStep();res.push({label:'Enquête '+(i+1)+' sur '+steps.length,b:blocks(document.getElementById('lesson'))})}
   step=keep;renderStep();
  }else{
   const keep=step,keepAnswers=typeof answers==='object'?{...answers}:null;
   if(keepAnswers)for(const k in answers)delete answers[k];
   const names=typeof labels!=='undefined'?labels:(typeof steps!=='undefined'&&Array.isArray(steps)&&typeof steps[0]==='string'?steps:null);
   // Lesson tabs only (the homework tab is never printed); video lessons print their summary and the video's text.
   const nb=typeof stages!=='undefined'?stages.length:4;window.MODE_IMPRESSION=true;
   for(let i=0;i<nb;i++){step=i;render();res.push({label:names?names[i]:'Étape '+(i+1),b:blocks(document.getElementById('content'))})}
   window.MODE_IMPRESSION=false;
   if(keepAnswers)Object.assign(answers,keepAnswers);
   step=keep;render();
  }
  return res;
 }

 // Unit folder and display label of this page (lessons 7-18 are unit 5, lessons 1-6 unit 4).
 const numAct=+((document.body.dataset.activity||'').match(/\d+/)||[0])[0];
 const unite=numAct>6?'Unite-5':'Unite-4';
 const etiquette=numAct>6?'TEJ2O · Algorithmes et Python':'TEJ2O · Cyberdétectives';
 const pad=String(numAct).padStart(2,'0');
 const titrePage=()=>MesDocuments.clean((document.querySelector('h1')||{}).textContent||document.title);
 const sousTitre=()=>MesDocuments.clean(((document.querySelector('.top .small')||{}).textContent)||'');

 // The lesson (without the homework), downloaded and kept in the student's account.
 function download(btn){
  return MesDocuments.telechargerEtGarder(btn,{nom:'TEJ2O_Lecon_'+numAct+'.pdf',cours:'TEJ2O',unite,fichier:'Lecon-'+pad+'.pdf',
   fabriquer:async()=>(await MesDocuments.construire({etiquette,sousTitre:sousTitre(),titre:titrePage(),parties:readSteps()})).output('blob')});
 }
 // The homework with its answer key (page opened with ?corrige=1), in one document.
 function downloadDevoir(btn){
  return MesDocuments.telechargerEtGarder(btn,{nom:'TEJ2O_Devoir_'+numAct+'_et_corrige.pdf',cours:'TEJ2O',unite,fichier:'Devoir-'+pad+'-et-corrige.pdf',
   fabriquer:async()=>{
    const dev=typeof DEV!=='undefined'?DEV:(typeof stages!=='undefined'?stages.length:4);
    if(typeof step!=='undefined'&&step!==dev&&typeof go==='function')await go(dev);
    await new Promise(r=>setTimeout(r,300));
    const zone=document.getElementById('content')||document.getElementById('lesson')||document.querySelector('main');
    const sous=sousTitre();
    return (await MesDocuments.construire({etiquette,sousTitre:sous,titre:'Devoir et corrigé — '+titrePage(),parties:[{label:'Mon devoir et le corrigé',b:MesDocuments.blocs(zone)}]})).output('blob');
   }});
 }
 // Add the tab after the lesson tabs (lessons 1-5) or after the step counter (lesson 6).
 function addTab(){
  const tabs0=document.getElementById('tabs');
  // In the answer key of the homework: one more button for the homework and its answer key.
  if(tabs0&&window.TEJ2O?.corrige&&!document.getElementById('dlDevoir')){const d=document.createElement('button');d.id='dlDevoir';d.type='button';d.className='tab dl-tab';d.textContent='⬇️ Devoir et corrigé';d.title='Télécharger ton devoir et son corrigé dans un seul document (gardé aussi dans ton compte)';d.onclick=()=>downloadDevoir(d);tabs0.append(d)}
  if(document.getElementById('dlLesson'))return;
  const b=document.createElement('button');b.id='dlLesson';b.type='button';b.className='tab dl-tab';b.textContent='⬇️ Télécharger la leçon';
  b.title='Télécharger la leçon en PDF (sans le devoir). Elle est aussi gardée dans ton compte.';b.onclick=()=>download(b);
  const tabs=document.getElementById('tabs');
  if(tabs)tabs.append(b);else{const c=document.getElementById('counter');if(!c)return;b.className='tag dl-tab';b.style.marginLeft='8px';c.after(b)}
 }
 const st=document.createElement('style');
 st.textContent='.dl-tab{cursor:pointer;background:transparent!important;color:#e8c77c!important;border:1px dashed #e8c77c!important;font-weight:700}.dl-tab:hover{background:#e8c77c!important;color:#1b2b22!important}.dl-tab:disabled{opacity:.7;cursor:wait}';
 document.head.append(st);
 const tabs=document.getElementById('tabs');
 if(tabs)new MutationObserver(addTab).observe(tabs,{childList:true});
 addTab();
 // Opened from the Downloads menu of the account (?telecharger=lecon or ?corrige=1&telecharger=devoir):
 // once the page and its access check are ready, the PDF is prepared once.
 const auto=new URLSearchParams(location.search).get('telecharger');
 if(auto){let essais=0;const t=setInterval(()=>{
  const b=document.getElementById(auto==='devoir'?'dlDevoir':'dlLesson');
  if(b&&window.TEJ2O&&!b.disabled){clearInterval(t);setTimeout(()=>b.click(),500)}else if(++essais>80)clearInterval(t);
 },300)}
})();
