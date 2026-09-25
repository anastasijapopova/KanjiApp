/* ── Discover view — app.js ── */
const STORAGE = { families:'kfb_families', queue:'kfb_queue', levels:'kfb_levels' };
// Full 20-colour palette, matching grid.js/mindmap.js (style.css defines
// fc0-fc19). This used to stop at fc9, so any family created here past the
// 10th one would silently repeat colours instead of using the fc10-fc19
// range families created on the other pages already use.
const FAMILY_COLORS = ['fc0','fc1','fc2','fc3','fc4','fc5','fc6','fc7','fc8','fc9','fc10','fc11','fc12','fc13','fc14','fc15','fc16','fc17','fc18','fc19'];

let queue=[], currentKanji=null, currentFamily=[], families=[], assignedSet=new Set();
let dragSrcChar=null;

function init() {
  loadFromStorage();
  restoreLevelCheckboxes();
  document.querySelectorAll('.level-filters input').forEach(cb =>
    cb.addEventListener('change', applyLevels)
  );
  buildQueue(false);
  renderFamiliesPanel();
  renderExistingFamiliesList();
  advance();
  updateHeaderStats();
}

function loadFromStorage() {
  try {
    families = JSON.parse(localStorage.getItem(STORAGE.families)||'[]');
    families.forEach((f,i) => { if (!f.color) f.color = FAMILY_COLORS[i%FAMILY_COLORS.length]; });
    assignedSet = new Set();
    families.forEach(f => f.members.forEach(k => assignedSet.add(k)));
  } catch(e) { families=[]; assignedSet=new Set(); }
}
function persist() { localStorage.setItem(STORAGE.families, JSON.stringify(families)); }

function selectedLevels() {
  return [...document.querySelectorAll('.level-filters input:checked')].map(x=>parseInt(x.value));
}
function restoreLevelCheckboxes() {
  try {
    const s = JSON.parse(localStorage.getItem(STORAGE.levels)||'null');
    if (!s) return;
    document.querySelectorAll('.level-filters input').forEach(cb => {
      cb.checked = s.includes(parseInt(cb.value));
    });
  } catch(e) {}
}
function applyLevels() {
  localStorage.setItem(STORAGE.levels, JSON.stringify(selectedLevels()));
  buildQueue(true); advance(); updateHeaderStats();
}

function buildQueue(rebuild) {
  const lvls = selectedLevels();
  if (!rebuild) {
    try {
      const sq = JSON.parse(localStorage.getItem(STORAGE.queue)||'null');
      if (sq && sq.length) {
        queue = sq.filter(k => lvls.includes(k.l) && !assignedSet.has(k.k));
        if (queue.length) return;
      }
    } catch(e) {}
  }
  queue = shuffle(KANJI_DATA.filter(k => lvls.includes(k.l) && !assignedSet.has(k.k)));
  saveQueue();
}
function saveQueue() { localStorage.setItem(STORAGE.queue, JSON.stringify(queue)); }
function shuffle(a) {
  for (let i=a.length-1;i>0;i--) { const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]; }
  return a;
}

function advance() {
  while (queue.length && assignedSet.has(queue[0].k)) queue.shift();
  saveQueue();
  if (!queue.length) { showComplete(); return; }
  currentKanji = queue[0];
  currentFamily = [currentKanji.k];
  renderKanjiStage(); renderCurrentFamily(); renderSuggestions();
  renderExistingFamiliesList(); renderFamiliesPanel(); updateHeaderStats();
}
function skipKanji() {
  if (!currentKanji) return;
  queue.shift(); queue.push(currentKanji); saveQueue();
  transitionTo(advance);
}

function renderKanjiStage() {
  const el = document.getElementById('kanjiChar');
  el.classList.add('fade');
  setTimeout(() => {
    el.textContent = currentKanji.k; el.classList.remove('fade');
    document.getElementById('kanjiMeaning').textContent = (currentKanji.m||[]).join(' · ')||'—';
    renderReadings(); renderMeta();
    if (typeof explorerOpen === 'function') explorerOpen(currentKanji.k);
  }, 220);
}
function renderReadings() {
  const el = document.getElementById('kanjiReadings'); el.innerHTML='';
  const on=(currentKanji.on||[]).join('、'), kun=(currentKanji.kun||[]).join('、');
  if (on)  el.appendChild(rdgGroup('音',on));
  if (kun) el.appendChild(rdgGroup('訓',kun));
}
function rdgGroup(l,v) {
  const g=document.createElement('div'); g.className='reading-group';
  g.innerHTML=`<span class="reading-label">${l}</span><span class="reading-value">${v}</span>`;
  return g;
}
function renderMeta() {
  document.getElementById('kanjiMeta').innerHTML =
    `<span class="meta-pill level">N${currentKanji.l}</span>`+
    (currentKanji.s ? `<span class="meta-pill">${currentKanji.s} strokes</span>` : '')+
    `<span class="meta-pill">${(currentKanji.r||[]).join(', ')||'—'}</span>`;
}

function renderSuggestions() {
  const c = document.getElementById('suggestions'); c.innerHTML='';
  if (!currentKanji || !(currentKanji.r||[]).length) {
    c.innerHTML='<div class="no-suggestions">No radical data</div>'; return;
  }
  const rs=new Set(currentKanji.r), lvls=selectedLevels();
  const scored = KANJI_DATA
    .filter(k => k.k!==currentKanji.k && !assignedSet.has(k.k) &&
      !currentFamily.includes(k.k) && lvls.includes(k.l) &&
      (k.r||[]).some(r=>rs.has(r)))
    .map(k => ({k, shared:(k.r||[]).filter(r=>rs.has(r))}))
    .sort((a,b) => b.shared.length-a.shared.length).slice(0,20);
  if (!scored.length) { c.innerHTML='<div class="no-suggestions">No matches in selected levels</div>'; return; }
  scored.forEach(({k,shared}) => {
    const inf = currentFamily.includes(k.k);
    const card = document.createElement('div');
    card.className = 'suggestion-card'+(inf?' in-family':'');
    card.innerHTML = `<span class="sug-kanji">${k.k}</span><span class="sug-meaning">${(k.m||['?'])[0]}</span><span class="sug-radical">${shared.join('·')}</span>`;
    if (!inf) {
      card.onclick = () => addToFamily(k.k);
      makeDraggable(card, k.k);
    }
    c.appendChild(card);
  });
}

function renderExistingFamiliesList() {
  const el = document.getElementById('existingFamiliesList'); if (!el) return;
  el.innerHTML='';
  if (!currentKanji || !families.length) {
    el.innerHTML='<div class="no-families-hint">No saved families yet</div>'; return;
  }
  families.forEach((f,i) => {
    const row = document.createElement('div'); row.className='existing-family-row';
    const name = f.name||(f.unique?'Unique':`Family ${i+1}`);
    row.innerHTML=`<span class="efr-color-dot" style="background:var(--${f.color||'fc0'}b)"></span><span class="efr-members">${f.members.slice(0,10).join(' ')}</span><span class="efr-label">${name}</span>`;
    row.onclick = () => addCurrentToExistingFamily(i);
    el.appendChild(row);
  });
}
function addCurrentToExistingFamily(idx) {
  if (!currentKanji) return;
  const f = families[idx]; if (!f) return;
  if (f.members.includes(currentKanji.k)) { showToast('Already in this family'); return; }
  f.members.push(currentKanji.k); assignedSet.add(currentKanji.k); persist();
  queue = queue.filter(k => k.k!==currentKanji.k); saveQueue();
  showToast(`Added ${currentKanji.k} to ${f.name||'family'}`);
  renderFamiliesPanel(); transitionTo(advance);
}

function addToFamily(kanji) {
  if (currentFamily.includes(kanji)) return;
  currentFamily.push(kanji); renderCurrentFamily(); renderSuggestions(); searchKanji();
}
function removeFromFamily(kanji) {
  if (kanji===currentKanji.k) { showToast('Cannot remove the anchor'); return; }
  currentFamily = currentFamily.filter(k=>k!==kanji);
  renderCurrentFamily(); renderSuggestions(); searchKanji();
}
function renderCurrentFamily() {
  const el = document.getElementById('currentFamily'); el.innerHTML='';
  if (!currentFamily.length) { el.innerHTML='<div class="empty-family">Empty</div>'; }
  else currentFamily.forEach(char => {
    const data=KANJI_DATA.find(k=>k.k===char), meaning=data?(data.m||[])[0]||'':'';
    const div=document.createElement('div'); div.className='family-member';
    div.innerHTML=`<span class="mem-kanji">${char}</span><span class="mem-meaning">${meaning}</span><span class="mem-remove">✕</span>`;
    div.querySelector('.mem-remove').onclick = e => { e.stopPropagation(); removeFromFamily(char); };
    makeDraggable(div, char);
    el.appendChild(div);
  });
  document.getElementById('familyCount').textContent = `${currentFamily.length} kanji`;
}

/* ── Drag helpers — use mousedown+mousemove to avoid text-select issues ── */
function makeDraggable(el, char) {
  el.setAttribute('draggable','true');
  el.addEventListener('dragstart', e => {
    dragSrcChar = char;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', char);
    el.style.opacity = '0.4';
  });
  el.addEventListener('dragend', () => {
    el.style.opacity = '';
    dragSrcChar = null;
  });
}

function saveFamily()  { commitFamily(currentFamily, false); }
function saveUnique()  { commitFamily([currentKanji.k], true); }
function commitFamily(members, unique) {
  const ms=new Set(members); let merged=[...members]; const rm=[];
  families.forEach((f,i) => { if (f.members.some(k=>ms.has(k))) { merged=[...new Set([...merged,...f.members])]; rm.push(i); } });
  for (let i=rm.length-1;i>=0;i--) families.splice(rm[i],1);
  families.push({ members:merged, unique, color:FAMILY_COLORS[families.length%FAMILY_COLORS.length] });
  merged.forEach(k => assignedSet.add(k)); persist();
  queue = queue.filter(k => !assignedSet.has(k.k)); saveQueue();
  showToast(unique ? 'Marked as unique' : `Family of ${merged.length} saved`);
  transitionTo(advance);
}
function deleteFamily(idx) {
  const f=families[idx]; if (!confirm(`Delete family of ${f.members.length} kanji?`)) return;
  f.members.forEach(k=>assignedSet.delete(k)); families.splice(idx,1); persist();
  const lvls=selectedLevels();
  queue.push(...KANJI_DATA.filter(k=>f.members.includes(k.k)&&lvls.includes(k.l)));
  saveQueue(); renderFamiliesPanel(); renderExistingFamiliesList(); showToast('Family deleted');
}
function renameFamily(idx,name) { if(families[idx]){ families[idx].name=name.trim()||undefined; persist(); } }

let highlightedFamily=-1;
let fdpDismissed = new Set();

function highlightFamily(idx) {
  document.querySelectorAll('.saved-member.highlighted').forEach(el=>el.classList.remove('highlighted'));
  if (highlightedFamily===idx) {
    highlightedFamily=-1;
    closeFamilyDetail();
    return;
  }
  highlightedFamily=idx;
  (families[idx]||{members:[]}).members.forEach(char => {
    const el=document.getElementById(`sm-${char}`); if(el) el.classList.add('highlighted');
  });
  showFamilyDetail(idx);
}

function showFamilyDetail(idx) {
  const f = families[idx]; if (!f) return;
  const panel = document.getElementById('familyDetailPanel');
  const title = document.getElementById('fdpTitle');
  const members = document.getElementById('fdpMembers');
  if (!panel) return;
  fdpDismissed = new Set();
  panel.style.display = 'flex';
  panel.style.flexDirection = 'column';
  const name = f.name||(f.unique?'Unique':`Family ${idx+1}`);
  title.textContent = name;
  renderFdpMembers(f);
}

function renderFdpMembers(f) {
  const members = document.getElementById('fdpMembers'); if (!members) return;
  members.innerHTML = '';
  f.members.forEach(char => {
    const d = KANJI_DATA.find(k=>k.k===char);
    const meaning = d ? (d.m||[]).join(' · ')||'—' : '—';
    const on  = d ? (d.on||[]).slice(0,2).join('、')||'—' : '—';
    const kun = d ? (d.kun||[]).slice(0,2).join('、')||'—' : '—';
    const off = fdpDismissed.has(char);
    const block = document.createElement('div');
    block.className = 'fdp-kanji-block' + (off?' off':'');
    block.title = off ? 'Click to show' : 'Click to hide';
    block.innerHTML = `
      <div class="fdp-kanji-big">${char}</div>
      <div class="fdp-kanji-meaning">${meaning}</div>
      <div class="fdp-kanji-reading">音 ${on}</div>
      <div class="fdp-kanji-reading">訓 ${kun}</div>`;
    block.onclick = () => {
      if (fdpDismissed.has(char)) fdpDismissed.delete(char);
      else fdpDismissed.add(char);
      renderFdpMembers(f);
    };
    members.appendChild(block);
  });
}

function closeFamilyDetail() {
  const panel = document.getElementById('familyDetailPanel');
  if (panel) panel.style.display = 'none';
  document.querySelectorAll('.saved-member.highlighted').forEach(el=>el.classList.remove('highlighted'));
  highlightedFamily = -1;
}

function renderFamiliesPanel() {
  const c=document.getElementById('families'); c.innerHTML='';
  const lvls=selectedLevels(), total=KANJI_DATA.filter(k=>lvls.includes(k.l)).length;
  document.getElementById('progressPill').textContent=`${assignedSet.size} / ${total}`;
  if (!families.length) { c.innerHTML='<div class="empty-state">Saved families appear here</div>'; return; }
  [...families].reverse().forEach((f,ri) => {
    const realIdx=families.length-1-ri;
    const card=document.createElement('div'); card.className=`family-card ${f.color||'fc0'}`;
    const name=f.name||(f.unique?'Unique':`Family ${realIdx+1}`);
    const mHtml=f.members.map(char => {
      const d=KANJI_DATA.find(k=>k.k===char), m=d?(d.m||[])[0]||'':'';
      return `<div class="saved-member" id="sm-${char}" title="${m}" onclick="highlightFamily(${realIdx})"><span class="sm-kanji">${char}</span><span class="sm-meaning">${m}</span></div>`;
    }).join('');
    card.innerHTML=`<div class="family-card-header"><input class="family-label-input" value="${name}" onchange="renameFamily(${realIdx},this.value)"/><button class="family-delete" onclick="deleteFamily(${realIdx})">✕</button></div><div class="family-members-row">${mHtml}</div>`;
    /* drop target */
    card.addEventListener('dragover', e => { e.preventDefault(); card.classList.add('drop-hover'); });
    card.addEventListener('dragleave', () => card.classList.remove('drop-hover'));
    card.addEventListener('drop', e => {
      e.preventDefault(); card.classList.remove('drop-hover');
      const char = e.dataTransfer.getData('text/plain') || dragSrcChar;
      if (char) dropIntoFamily(realIdx, char);
    });
    c.appendChild(card);
  });
}

function dropIntoFamily(idx, char) {
  const f=families[idx]; if (!f) return;
  if (f.members.includes(char)) { showToast(`${char} already in this family`); return; }
  f.members.push(char); assignedSet.add(char); persist();
  currentFamily = currentFamily.filter(k=>k!==char);
  queue = queue.filter(k=>k.k!==char); saveQueue();
  renderCurrentFamily(); renderFamiliesPanel(); renderSuggestions();
  showToast(`${char} → ${f.name||'family'}`);
}

function searchKanji() {
  const term=document.getElementById('searchBox').value.trim().toLowerCase();
  const c=document.getElementById('searchResults'); c.innerHTML='';
  if (!term||term.length<2) return;
  KANJI_DATA.filter(k => k.k!==(currentKanji?currentKanji.k:'') && (k.m||[]).some(m=>m.toLowerCase().includes(term))).slice(0,16).forEach(k => {
    const inF=currentFamily.includes(k.k), isA=assignedSet.has(k.k);
    const row=document.createElement('div'); row.className='search-result-row'+(inF||isA?' in-family':'');
    const on=(k.on||[]).slice(0,2).join('、'), kun=(k.kun||[]).slice(0,2).join('、');
    row.innerHTML=`<span class="sr-kanji">${k.k}</span><div class="sr-info"><div class="sr-meaning">${(k.m||[]).join(' · ')}</div>${on||kun?`<div class="sr-reading">${[on,kun].filter(Boolean).join(' · ')}</div>`:''}</div><span class="sr-level">N${k.l}</span>`;
    if (!inF&&!isA) { row.onclick=()=>{ addToFamily(k.k); showToast(`Added ${k.k}`); }; makeDraggable(row, k.k); }
    c.appendChild(row);
  });
}

function updateHeaderStats() {
  const el=document.getElementById('headerStats'); if(!el) return;
  const lvls=selectedLevels(), total=KANJI_DATA.filter(k=>lvls.includes(k.l)).length;
  el.textContent=`${assignedSet.size} saved · ${total-assignedSet.size} remaining`;
}
function showComplete() {
  document.getElementById('kanjiStage').innerHTML=`<div style="padding:20px;text-align:center"><div style="font-size:56px;margin-bottom:10px">🎉</div><div style="font-size:17px;font-weight:600">All done!</div><div style="font-size:12px;color:var(--ink-soft);margin-top:5px">All selected kanji categorised.</div></div>`;
  currentKanji=null;
  document.getElementById('suggestions').innerHTML='';
  document.getElementById('currentFamily').innerHTML='';
}
function exportFamilies() {
  const data=families.map((f,i)=>({id:i+1,name:f.name,unique:f.unique,members:f.members.map(char=>{ const d=KANJI_DATA.find(k=>k.k===char); return {kanji:char,meanings:d?d.m:[],on:d?d.on:[],kun:d?d.kun:[],radicals:d?d.r:[],jlpt:d?`N${d.l}`:''}; })}));
  const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'})); a.download='kanji-families.json'; a.click();
  showToast(`Exported ${families.length} families`);
}
function resetAll() {
  if (!confirm('Reset ALL progress?')) return;
  localStorage.removeItem(STORAGE.families); localStorage.removeItem(STORAGE.queue);
  families=[]; assignedSet=new Set(); buildQueue(true); renderFamiliesPanel(); renderExistingFamiliesList(); advance();
  showToast('All progress reset');
}
function transitionTo(fn) { const el=document.getElementById('kanjiChar'); if(el) el.classList.add('fade'); setTimeout(fn,220); }

init();
