/* Radical name → CJK character for cluster headers */

const STORAGE_KEY='kfb_families';
const GRID_PREFS_KEY='kfb_grid_prefs';  // persists levels, filter, sort
const FAMILY_COLORS=['fc0','fc1','fc2','fc3','fc4','fc5','fc6','fc7','fc8','fc9','fc10','fc11','fc12','fc13','fc14','fc15','fc16','fc17','fc18','fc19'];

let levelKanji=[], savedFamilies=[], assignedSet=new Set(), wsFamilies=[], wsNextId=1;
let dragChar=null, ghostEl=null, inspectedChar=null, selectedBubbleId=null;
let touchDragChar=null, touchDragTimer=null, touchGhostEl=null, touchDragActive=false, touchStartX=0, touchStartY=0, touchDropEl=null;
let currentFilter='all', currentSort='default', currentGroup='none', manualOrder=[], searchQuery='', globalMemberSort='default', familyOrder='created', familyManualOrder=[], familyOrderDir=1;

function saveGridPrefs(){
  const levels = selectedLevels();
  // Share levels with Discover page via the same key
  localStorage.setItem('kfb_levels', JSON.stringify(levels));
  // Save filter+sort in grid-specific prefs
  localStorage.setItem(GRID_PREFS_KEY, JSON.stringify({
    filter: currentFilter, sort: currentSort, group: currentGroup
  }));
}

function restoreGridPrefs(){
  // Restore shared level selection (same key as Discover page)
  try {
    const savedLevels = JSON.parse(localStorage.getItem('kfb_levels')||'null');
    if (savedLevels && savedLevels.length) {
      document.querySelectorAll('.level-filters input').forEach(cb => {
        cb.checked = savedLevels.includes(parseInt(cb.value));
      });
    }
  } catch(e) {}

  // Restore grid-specific filter + sort
  try {
    const p = JSON.parse(localStorage.getItem(GRID_PREFS_KEY)||'null');
    if (!p) return;

    // Restore filter
    if (p.filter && p.filter !== 'all') {
      const labels = {ungrouped:'Ungrouped', infamily:'In family'};
      currentFilter = p.filter;
      const item = document.querySelector(`#filterDrop [data-value="${p.filter}"]`);
      if (item) {
        document.querySelectorAll('#filterDrop .dd-item').forEach(i=>i.classList.remove('active'));
        item.classList.add('active');
      }
      const lbl = document.getElementById('filterLabel');
      if (lbl) lbl.textContent = 'Filter: ' + (labels[p.filter]||p.filter);
    }

    // Restore sort
    if (p.sort && p.sort !== 'default') {
      const labels = {family:'By family', manual:'Manual ✎'};
      currentSort = p.sort;
      const item = document.querySelector(`#sortDrop [data-value="${p.sort}"]`);
      if (item) {
        document.querySelectorAll('#sortDrop .dd-item').forEach(i=>i.classList.remove('active'));
        item.classList.add('active');
      }
      const lbl = document.getElementById('sortLabel');
      if (lbl) lbl.textContent = 'Sort: ' + (labels[p.sort]||p.sort);
    }
    // Restore group
    if (p.group && p.group !== 'none') {
      currentGroup = p.group;
      const item = document.querySelector(`#groupDrop [data-value="${p.group}"]`);
      if (item) {
        document.querySelectorAll('#groupDrop .dd-item').forEach(i=>i.classList.remove('active'));
        item.classList.add('active');
      }
      const lbl = document.getElementById('groupLabel');
      const gLabels = {family:'Family', radical:'Radical', strokes:'Stroke count'};
      if (lbl) lbl.textContent = 'Group by: ' + (gLabels[p.group] || p.group);
    }
  } catch(e) {}
}


/* ── Undo (Ctrl+Z) ── */
const undoStack = [];
const redoStack = [];
function pushUndo() {
  undoStack.push(JSON.stringify(savedFamilies));
  if (undoStack.length > 30) undoStack.shift();
  redoStack.length = 0; // any new action clears redo
}
function undoAction() {
  if (!undoStack.length) { showToast('Nothing to undo'); return; }
  redoStack.push(JSON.stringify(savedFamilies));
  savedFamilies = JSON.parse(undoStack.pop());
  wsNextId = savedFamilies.reduce((m,f)=>Math.max(m,f.id||0),0)+1;
  rebuildAssigned(); buildLevelData(); persistSaved();
  renderGrid(); renderBubbles(); updateStats();
  showToast('Undone');
}
function redoAction() {
  if (!redoStack.length) { showToast('Nothing to redo'); return; }
  undoStack.push(JSON.stringify(savedFamilies));
  savedFamilies = JSON.parse(redoStack.pop());
  wsNextId = savedFamilies.reduce((m,f)=>Math.max(m,f.id||0),0)+1;
  rebuildAssigned(); buildLevelData(); persistSaved();
  renderGrid(); renderBubbles(); updateStats();
  showToast('Redone');
}
document.addEventListener('keydown', e => {
  if ((e.ctrlKey||e.metaKey) && e.key==='z' && !e.shiftKey) {
    e.preventDefault(); undoAction();
  }
  if ((e.ctrlKey||e.metaKey) && (e.key==='y' || (e.key==='z' && e.shiftKey))) {
    e.preventDefault(); redoAction();
  }
});


function init(){
  loadSaved(); restoreGridPrefs(); buildLevelData(); setupLevelTabs();
  // Restore family order preference
  const savedOrder = localStorage.getItem('kfb_family_order');
  const savedDir   = localStorage.getItem('kfb_family_order_dir');
  if (savedOrder) {
    familyOrder = savedOrder;
    familyOrderDir = savedDir ? parseInt(savedDir) : 1;
    updateFamilyOrderUI();
    if (savedOrder === 'manual') {
      try {
        const savedManual = JSON.parse(localStorage.getItem('kfb_family_manual_order') || 'null');
        familyManualOrder = (savedManual && savedManual.length) ? savedManual : wsFamilies.map(f => f.id);
      } catch(e) {
        familyManualOrder = wsFamilies.map(f => f.id);
      }
    }
  }
  renderGrid(); renderBubbles(); updateStats();
  // Handle jump from radicals page
  const jump = localStorage.getItem('kfb_grid_jump');
  if (jump) {
    localStorage.removeItem('kfb_grid_jump');
    const input = document.getElementById('headerSearch');
    if (input) { input.value = jump; runSearch(jump); }
    setTimeout(() => {
      const cell = document.querySelector(`.kanji-cell[data-char="${jump}"]`);
      const container = document.getElementById('kanjiGrid');
      if (cell && container) {
        container.scrollTo({
          top: cell.offsetTop - (container.clientHeight - cell.clientHeight) / 2,
          behavior: 'smooth'
        });
      }
      if (cell) openInspect(jump);
    }, 300);
  }
  document.addEventListener('click',e=>{ if(!e.target.closest('.dropdown-wrap')) document.querySelectorAll('.dropdown-menu.open').forEach(m=>m.classList.remove('open')); });
}
function loadSaved(){
  try { savedFamilies=JSON.parse(localStorage.getItem(STORAGE_KEY)||'[]'); } catch(e){ savedFamilies=[]; }
  savedFamilies.forEach((f,i)=>{ if(!f.id) f.id=wsNextId++; if(!f.color) f.color=FAMILY_COLORS[i%20]; if(!f.createdAt) f.createdAt=Date.now()+i; });
  // FIX 1: ensure wsNextId is above all existing ids to prevent collisions
  const maxId = savedFamilies.reduce((m,f)=>Math.max(m, f.id||0), 0);
  if(maxId >= wsNextId) wsNextId = maxId + 1;
  rebuildAssigned();
}
function rebuildAssigned(){ assignedSet=new Set(); savedFamilies.forEach(f=>f.members.forEach(k=>assignedSet.add(k))); }
function persistSaved(){ localStorage.setItem(STORAGE_KEY,JSON.stringify(savedFamilies)); }

function selectedLevels(){ return [...document.querySelectorAll('.level-filters input:checked')].map(x=>parseInt(x.value)); }

function buildLevelData(){
  const lvls=selectedLevels();
  levelKanji=KANJI_DATA.filter(k=>lvls.includes(k.l));
  manualOrder=levelKanji.map(k=>k.k);
  wsFamilies=savedFamilies.filter(f=>f.members.some(k=>{ const d=KANJI_DATA.find(x=>x.k===k); return d&&lvls.includes(d.l); }));
}
function updateStats(){
  const lvls=selectedLevels(), total=KANJI_DATA.filter(k=>lvls.includes(k.l)).length;
  const inWS=new Set(wsFamilies.flatMap(f=>f.members.filter(k=>{ const d=KANJI_DATA.find(x=>x.k===k); return d&&lvls.includes(d.l); })));
  const el=document.getElementById('headerStats'); if(el) el.textContent=`${total} kanji · ${inWS.size} grouped`;
}

function setupLevelTabs(){
  document.querySelectorAll('.level-filters input').forEach(cb=>{
    cb.addEventListener('change',()=>{ saveGridPrefs(); buildLevelData(); renderGrid(); renderBubbles(); updateStats(); });
  });
}


function setFilter(f,label){
  currentFilter=f;
  document.querySelectorAll('#filterDrop .dd-item').forEach(i=>i.classList.remove('active'));
  document.querySelector(`#filterDrop [data-value="${f}"]`).classList.add('active');
  document.getElementById('filterLabel').textContent='Filter: '+label;
  document.getElementById('filterDrop').classList.remove('open');
  saveGridPrefs();
  renderGrid();
}
function setSort(s,label){
  currentSort=s;
  document.querySelectorAll('#sortDrop .dd-item').forEach(i=>i.classList.remove('active'));
  document.querySelector(`#sortDrop [data-value="${s}"]`).classList.add('active');
  document.getElementById('sortLabel').textContent='Sort: '+label;
  document.getElementById('sortDrop').classList.remove('open');
  saveGridPrefs();
  renderGrid();
}

function setGroup(g, label) {
  currentGroup = g;
  document.querySelectorAll('#groupDrop .dd-item').forEach(i => i.classList.remove('active'));
  const item = document.querySelector(`#groupDrop [data-value="${g}"]`);
  if (item) item.classList.add('active');
  const lbl = document.getElementById('groupLabel');
  if (lbl) lbl.textContent = 'Group by: ' + label;
  document.getElementById('groupDrop')?.classList.remove('open');
  saveGridPrefs();
  renderGrid();
}

function buildColorMap(){
  const m=new Map();
  const levelSet=new Set(levelKanji.map(k=>k.k)); // only chars visible in the current grid
  wsFamilies.forEach(f=>f.members.forEach(k=>{
    if(levelSet.has(k)) m.set(k,{familyId:f.id,colorClass:f.color});
  }));
  return m;
}


/* ── Visual similarity sort ──
   Groups kanji by their most-shared radical (primary cluster),
   then within each cluster sorts by total radical overlap with cluster siblings. */
function buildVisualSimilarityOrder(kanji) {
  // Count how often each radical appears across this set of kanji
  const radFreq = {};
  kanji.forEach(k => (k.r||[]).forEach(r => { radFreq[r] = (radFreq[r]||0) + 1; }));

  // Radicals sorted by frequency descending — most visually common first
  const radByFreq = Object.keys(radFreq).sort((a,b) => radFreq[b] - radFreq[a]);

  const assigned = new Set();
  const result   = [];

  radByFreq.forEach(rad => {
    // Collect unassigned kanji that contain this radical
    const members = kanji.filter(k => !assigned.has(k.k) && (k.r||[]).includes(rad));
    if (!members.length) return;

    // Secondary sort: most "connected" to the cluster first
    // Score = total shared radicals with every other cluster member
    members.sort((a, b) => {
      const aSet = new Set(a.r||[]);
      const bSet = new Set(b.r||[]);
      let aScore = 0, bScore = 0;
      members.forEach(m => {
        (m.r||[]).forEach(r => {
          if (aSet.has(r)) aScore++;
          if (bSet.has(r)) bScore++;
        });
      });
      return bScore - aScore;
    });

    members.forEach(k => { assigned.add(k.k); result.push(k); });
  });

  // Kanji with no radical data go at the end
  kanji.filter(k => !assigned.has(k.k)).forEach(k => result.push(k));
  return result;
}

function getSortedFiltered(){
  const colorMap=buildColorMap();
  const lvls=selectedLevels();
  let list=levelKanji.filter(k=>{
    const inWS=colorMap.has(k.k), isSaved=assignedSet.has(k.k)&&!inWS;
    if(currentFilter==='ungrouped') return !inWS&&!isSaved;
    if(currentFilter==='infamily')  return inWS;
    return true;
  });
  if(currentSort==='family') list=[...list].sort((a,b)=>{ const fa=wsFamilies.findIndex(f=>f.members.includes(a.k)),fb=wsFamilies.findIndex(f=>f.members.includes(b.k)); return(fa<0?999:fa)-(fb<0?999:fb); });
  else if(currentSort==='manual') list=[...list].sort((a,b)=>manualOrder.indexOf(a.k)-manualOrder.indexOf(b.k));
  // Apply search filter last (works on top of any sort/group)
  if (searchQuery) list = applySearch(list, searchQuery);
  return list;
}

/* Fast colour refresh — only updates CSS classes on existing cells.
   Used after popup edits so the grid doesn't need full rebuild. */
function refreshCellColors() {
  const colorMap = buildColorMap();
  const grid = document.getElementById('kanjiGrid');
  if (!grid) return;
  grid.querySelectorAll('.kanji-cell').forEach(cell => {
    const char = cell.dataset.char;
    if (!char) return;
    const info = colorMap.get(char);
    // Recompute isSaved: in an assigned family but NOT in colorMap (different level)
    const isSaved = assignedSet.has(char) && !info;
    // Reset to base class only
    cell.className = 'kanji-cell';
    if (isSaved) {
      cell.classList.add('already-saved');
    } else if (info) {
      cell.classList.add(info.colorClass);
      if (selectedBubbleId && info.familyId === selectedBubbleId)
        cell.classList.add('selected-family');
      // Ensure family dot is present
      if (!cell.querySelector('.cell-family-dot')) {
        const dot = document.createElement('span');
        dot.className = 'cell-family-dot';
        cell.appendChild(dot);
      }
    } else {
      // Ungrouped — remove dot if present
      const dot = cell.querySelector('.cell-family-dot');
      if (dot) dot.remove();
    }
  });
}


/* Returns [{radical, members}] for use in renderGrid separators */
function buildVisualClusters(kanji) {
  const radFreq = {};
  kanji.forEach(k => (k.r||[]).forEach(r => { radFreq[r] = (radFreq[r]||0) + 1; }));
  const radByFreq = Object.keys(radFreq).sort((a,b) => radFreq[b] - radFreq[a]);
  const assigned = new Set();
  const clusters = [];
  radByFreq.forEach(rad => {
    const members = kanji.filter(k => !assigned.has(k.k) && (k.r||[]).includes(rad));
    if (!members.length) return;
    members.sort((a,b)=>{
      const aSet=new Set(a.r||[]), bSet=new Set(b.r||[]);
      let aScore=0, bScore=0;
      members.forEach(m=>{ (m.r||[]).forEach(r=>{ if(aSet.has(r))aScore++; if(bSet.has(r))bScore++; }); });
      return bScore-aScore;
    });
    members.forEach(k=>assigned.add(k.k));
    clusters.push({radical:rad, members});
  });
  const noRad = kanji.filter(k=>!assigned.has(k.k));
  if (noRad.length) clusters.push({radical:null, members:noRad});
  return clusters;
}


/* ── Search ──
   Matches on: kanji character, any meaning, any on/kun reading, any radical name.
   Returns matched kanji sorted by match quality (exact char first, then meaning, then reading). */
function applySearch(list, q) {
  const term = q.trim().toLowerCase();
  if (!term) return list;

  const isJapanese = /[぀-ゟ゠-ヿ一-鿿]/.test(term);

  return list.filter(k => {
    // Exact kanji character match
    if (k.k === term) return true;
    if (isJapanese) {
      // Match readings (strip okurigana markers like . and -)
      const cleanTerm = term.replace(/[.\u002Dー]/g,'');
      const allReadings = [...(k.on||[]), ...(k.kun||[])].map(r => r.replace(/[.\u002Dー]/g,''));
      if (allReadings.some(r => r.includes(cleanTerm))) return true;
    } else {
      // Match English meanings
      if ((k.m||[]).some(m => m.toLowerCase().includes(term))) return true;
      // Match radical names
      if ((k.r||[]).some(r => r.toLowerCase().includes(term))) return true;
    }
    return false;
  }).sort((a, b) => {
    // Sort: exact char match first, then meaning starts-with, then contains
    const score = k => {
      if (k.k === term) return 0;
      if ((k.m||[]).some(m => m.toLowerCase().startsWith(term))) return 1;
      if ((k.r||[]).some(r => r.toLowerCase().startsWith(term))) return 2;
      return 3;
    };
    return score(a) - score(b);
  });
}

function runSearch(value) {
  searchQuery = value.trim();
  const clearBtn = document.getElementById('headerSearchClear');
  const input    = document.getElementById('headerSearch');
  if (clearBtn) clearBtn.style.display = searchQuery ? '' : 'none';
  if (input)    input.parentElement.classList.toggle('has-query', !!searchQuery);
  renderGrid();
  if (searchQuery) {
    highlightSearchMatches();
    // Show result count
    const count = document.querySelectorAll('.kanji-cell').length;
    const hint = document.getElementById('gridSearchHint');
    if (hint) hint.textContent = count === 0 ? 'No results' : `${count} result${count===1?'':'s'}`;
  } else {
    const hint = document.getElementById('gridSearchHint');
    if (hint) hint.textContent = '';
  }
}

function clearSearch() {
  searchQuery = '';
  const input    = document.getElementById('headerSearch');
  const clearBtn = document.getElementById('headerSearchClear');
  const hint     = document.getElementById('gridSearchHint');
  if (input)    { input.value = ''; input.parentElement.classList.remove('has-query'); }
  if (clearBtn) clearBtn.style.display = 'none';
  if (hint)     hint.textContent = '';
  renderGrid();
}

function highlightSearchMatches() {
  if (!searchQuery) return;
  const term = searchQuery.trim().toLowerCase();
  document.querySelectorAll('.kanji-cell').forEach(cell => {
    const char = cell.dataset.char;
    const data = KANJI_DATA.find(k => k.k === char);
    if (!data) return;
    const isExact = data.k === term ||
      (data.m||[]).some(m => m.toLowerCase() === term) ||
      [...(data.on||[]),...(data.kun||[])].some(r => r.replace(/[.]/g,'') === term.replace(/[.\-]/g,''));
    cell.classList.toggle('search-exact', isExact);
  });
}


const FAMILY_ORDER_LABELS = {
  created: ['Time created (oldest first)', 'Time created (newest first)'],
  name:    ['Name (A–Z)', 'Name (Z–A)'],
  count:   ['Kanji count (most first)', 'Kanji count (fewest first)'],
  manual:  ['Manual (drag to reorder)', 'Manual (drag to reorder)'],
};

function setFamilyOrder(mode, label) {
  // Clicking the same mode again flips direction (manual mode has no direction)
  if (familyOrder === mode && mode !== 'manual') {
    familyOrderDir *= -1;
  } else {
    familyOrderDir = 1;
  }
  familyOrder = mode;
  updateFamilyOrderUI();
  if (mode === 'manual' && !familyManualOrder.length) {
    familyManualOrder = wsFamilies.map(f => f.id);
  }
  localStorage.setItem('kfb_family_order', mode);
  localStorage.setItem('kfb_family_order_dir', familyOrderDir);
  renderBubbles();
}

function updateFamilyOrderUI() {
  const shortLabels = {created:'Created', name:'Name', count:'Kanji count', manual:'Manual'};
  const lbl = document.getElementById('familyOrderLabel');
  if (lbl) {
    const arrow = familyOrder === 'manual' ? '' : (familyOrderDir === 1 ? ' ↑' : ' ↓');
    lbl.textContent = 'Order: ' + (shortLabels[familyOrder] || 'Created') + arrow;
  }
  document.querySelectorAll('#familyOrderDrop .dd-item').forEach(i => {
    const mode = i.dataset.value;
    i.classList.toggle('active', mode === familyOrder);
    // Update the item's own text to reflect direction (e.g. "Name (A–Z)" <-> "Name (Z–A)")
    const dirIdx = (mode === familyOrder && familyOrderDir === -1) ? 1 : 0;
    if (FAMILY_ORDER_LABELS[mode]) i.textContent = FAMILY_ORDER_LABELS[mode][dirIdx];
  });
  document.getElementById('familyOrderDrop')?.classList.remove('open');
}

function getSortedFamilies(lf) {
  const dir = familyOrderDir;
  const lvls = selectedLevels();
  // Count only kanji within the currently selected JLPT levels —
  // matches the count badge shown on each bubble.
  const levelCount = fam => fam.members.filter(k => {
    const d = KANJI_DATA.find(x => x.k === k);
    return d && lvls.includes(d.l);
  }).length;

  if (familyOrder === 'name') {
    return [...lf].sort((a,b) => dir * (a.name||'').localeCompare(b.name||''));
  }
  if (familyOrder === 'count') {
    return [...lf].sort((a,b) => dir * (levelCount(b) - levelCount(a)));
  }
  if (familyOrder === 'manual') {
    const orderIdx = id => { const i = familyManualOrder.indexOf(id); return i < 0 ? 999 : i; };
    return [...lf].sort((a,b) => orderIdx(a.id) - orderIdx(b.id));
  }
  // 'created' (default) — oldest first by createdAt
  return [...lf].sort((a,b) => dir * ((a.createdAt||0) - (b.createdAt||0)));
}

function setGlobalMemberSort(sortMode, label) {
  globalMemberSort = sortMode;
  // Update dropdown label and active item
  const lbl = document.getElementById('memberSortLabel');
  if (lbl && label) lbl.textContent = 'Sort: ' + label;
  document.querySelectorAll('#memberSortDrop .dd-item').forEach(i => {
    i.classList.toggle('active', i.dataset.value === sortMode);
  });
  document.getElementById('memberSortDrop')?.classList.remove('open');
  renderBubbles();
  if (currentGroup === 'family') renderGrid();
}


function renderGroupByFamily(grid, filteredList, colorMap) {
  // Group kanji by their family, with ungrouped at end
  const ungrouped = [];
  const familyGroups = [];

  wsFamilies.forEach((fam, i) => {
    const members = filteredList.filter(k => fam.members.includes(k.k));
    if (!members.length) return;
    // Sort within family by family member order
    if (globalMemberSort === 'alpha') members.sort((a,b)=>a.k.localeCompare(b.k));
    else if (globalMemberSort === 'strokes') members.sort((a,b)=>(a.s||99)-(b.s||99));
    else members.sort((a,b) => fam.members.indexOf(a.k) - fam.members.indexOf(b.k));
    familyGroups.push({ fam, members });
  });

  filteredList.forEach(k => {
    if (!wsFamilies.some(f => f.members.includes(k.k))) ungrouped.push(k);
  });

  familyGroups.forEach(({ fam, members }, i) => {
    const sep = document.createElement('div');
    sep.className = 'cluster-sep';
    const colorDot = document.createElement('span');
    colorDot.style.cssText = `display:inline-block;width:10px;height:10px;border-radius:50%;background:var(--${fam.color}b);flex-shrink:0`;
    const name = document.createElement('span');
    name.className = 'cluster-rad-name';
    name.textContent = fam.name || `Family ${savedFamilies.indexOf(fam)+1}`;
    const count = document.createElement('span');
    count.className = 'cluster-count';
    count.textContent = members.length;
    sep.appendChild(colorDot);
    sep.appendChild(name);
    sep.appendChild(count);
    grid.appendChild(sep);
    members.forEach(k => grid.appendChild(buildKanjiCell(k, colorMap)));
  });

  if (ungrouped.length) {
    const sep = document.createElement('div');
    sep.className = 'cluster-sep';
    sep.innerHTML = '<span class="cluster-rad-name">Ungrouped</span><span class="cluster-count">' + ungrouped.length + '</span>';
    grid.appendChild(sep);
    ungrouped.forEach(k => grid.appendChild(buildKanjiCell(k, colorMap)));
  }
}


function renderGroupByRadical(grid, filteredList, colorMap) {
  // Count radical frequency within the filtered set
  const radFreq = {};
  filteredList.forEach(k => (k.r||[]).forEach(r => { radFreq[r] = (radFreq[r]||0)+1; }));
  const radByFreq = Object.keys(radFreq).sort((a,b) => radFreq[b]-radFreq[a]);

  // For each radical (most common first), render a group header + all kanji containing it
  radByFreq.forEach(rad => {
    const members = filteredList.filter(k => (k.r||[]).includes(rad));
    if (!members.length) return;

    // Sort within group by total shared radicals with siblings (most connected first)
    const sorted = [...members].sort((a,b) => {
      const aSet=new Set(a.r||[]), bSet=new Set(b.r||[]);
      let aScore=0, bScore=0;
      members.forEach(m=>{(m.r||[]).forEach(r=>{if(aSet.has(r))aScore++;if(bSet.has(r))bScore++;});});
      return bScore-aScore;
    });

    // Group header
    const sep = document.createElement('div');
    sep.className = 'cluster-sep';
    const ch = (RADICAL_DATA.find(rd => rd.n === rad) || {}).c || '';
    sep.innerHTML = (ch ? `<span class="cluster-rad-char">${ch}</span>` : '') +
      `<span class="cluster-rad-name">${rad}</span>` +
      `<span class="cluster-count">${members.length}</span>`;
    grid.appendChild(sep);

    // Kanji cells
    sorted.forEach(k => {
      const cell = buildKanjiCell(k, colorMap);
      grid.appendChild(cell);
    });
  });

  // Kanji with no radicals at the end
  const noRad = filteredList.filter(k => !(k.r||[]).length);
  if (noRad.length) {
    const sep = document.createElement('div');
    sep.className = 'cluster-sep';
    sep.innerHTML = '<span class="cluster-rad-name">No radical data</span>' +
      `<span class="cluster-count">${noRad.length}</span>`;
    grid.appendChild(sep);
    noRad.forEach(k => grid.appendChild(buildKanjiCell(k, colorMap)));
  }
}

/* Build a single kanji cell element (extracted so renderGrid and renderGroupByRadical share it) */
function renderGroupByStrokes(grid, filteredList, colorMap) {
  // Group by stroke count — each unique count gets a header
  const groups = {};
  filteredList.forEach(k => {
    const s = k.s || 0;
    if (!groups[s]) groups[s] = [];
    groups[s].push(k);
  });
  const counts = Object.keys(groups).map(Number).sort((a,b)=>a-b);
  counts.forEach(count => {
    const sep = document.createElement('div');
    sep.className = 'cluster-sep';
    sep.innerHTML = `<span class="cluster-rad-char" style="font-family:var(--font-ui);font-size:20px;color:var(--accent)">${count}</span>` +
      `<span class="cluster-rad-name">${count === 1 ? 'stroke' : 'strokes'}</span>` +
      `<span class="cluster-count">${groups[count].length}</span>`;
    grid.appendChild(sep);
    groups[count].forEach(k => grid.appendChild(buildKanjiCell(k, colorMap)));
  });
}


function buildKanjiCell(k, colorMap) {
  const cell = document.createElement('div');
  cell.className = 'kanji-cell';
  cell.dataset.char = k.k;
  const info = colorMap.get(k.k), isSaved = assignedSet.has(k.k)&&!info;
  if (isSaved) cell.classList.add('already-saved');
  else if (info) {
    cell.classList.add(info.colorClass);
    if (selectedBubbleId && info.familyId === selectedBubbleId) cell.classList.add('selected-family');
  }
  cell.innerHTML = `<span class="cell-kanji">${k.k}</span><span class="cell-meaning">${(k.m||['?'])[0]}</span>${info?'<span class="cell-family-dot"></span>':''}`;
  if (!isSaved) {
    if (currentSort==='manual'){
      cell.draggable=true;
      cell.addEventListener('dragstart',onManualDragStart);
      cell.addEventListener('dragover',onManualDragOver);
      cell.addEventListener('dragleave',onManualDragLeave);
      cell.addEventListener('drop',onManualDrop);
      cell.addEventListener('dragend',e=>e.currentTarget.classList.remove('dragging'));
    } else {
      cell.draggable=true;
      cell.addEventListener('dragstart',onCellDragStart);
      cell.addEventListener('dragend',onCellDragEnd);
      cell.addEventListener('dragover',onCellDragOver);
      cell.addEventListener('dragleave',onCellDragLeave);
      cell.addEventListener('drop',onCellDrop);
    }
    cell.addEventListener('click',()=>{
      try { openInspect(k.k); }
      catch(e) { console.error('openInspect failed:', e); showToast('Error opening kanji — see console (F12)'); }
    });
    setupTouchDrag(cell, k.k);
  }
  return cell;
}


function renderGrid(){
  const grid=document.getElementById('kanjiGrid'); grid.innerHTML='';
  const colorMap=buildColorMap();
  const filteredList = getSortedFiltered();

  // ── Group by radical: kanji appear under EVERY radical they contain ──
  if (currentGroup === 'family')  { renderGroupByFamily(grid, filteredList, colorMap);  return; }
  if (currentGroup === 'radical') { renderGroupByRadical(grid, filteredList, colorMap); return; }
  if (currentGroup === 'strokes') { renderGroupByStrokes(grid, filteredList, colorMap); return; }

  filteredList.forEach(k => grid.appendChild(buildKanjiCell(k, colorMap)));
}

function onCellDragStart(e){ dragChar=e.currentTarget.dataset.char; e.currentTarget.classList.add('dragging'); ghostEl=document.createElement('div'); ghostEl.className='drag-ghost'; ghostEl.textContent=dragChar; document.body.appendChild(ghostEl); e.dataTransfer.setDragImage(ghostEl,26,26); e.dataTransfer.effectAllowed='move'; }
function onCellDragEnd(e){ e.currentTarget.classList.remove('dragging'); if(ghostEl){ghostEl.remove();ghostEl=null;} clearDrag(); }
function onCellDragOver(e){ e.preventDefault(); if(e.currentTarget.dataset.char===dragChar) return; e.currentTarget.classList.add('drag-over'); }
function onCellDragLeave(e){ e.currentTarget.classList.remove('drag-over'); }
function onCellDrop(e){ e.preventDefault(); const t=e.currentTarget.dataset.char; e.currentTarget.classList.remove('drag-over'); const char=dragChar||e.dataTransfer.getData('text/plain'); if(!char||t===char) return; mergeChars(char,t); dragChar=null; autoSave(); renderGrid(); renderBubbles(); updateStats(); }

let manualDragChar=null;
function onManualDragStart(e){ manualDragChar=e.currentTarget.dataset.char; e.currentTarget.classList.add('dragging'); e.dataTransfer.effectAllowed='move'; }
function onManualDragOver(e){ e.preventDefault(); e.currentTarget.classList.add('drag-over'); }
function onManualDragLeave(e){ e.currentTarget.classList.remove('drag-over'); }
function onManualDrop(e){ e.preventDefault(); const t=e.currentTarget.dataset.char; e.currentTarget.classList.remove('drag-over'); if(!manualDragChar||manualDragChar===t) return; const fi=manualOrder.indexOf(manualDragChar),ti=manualOrder.indexOf(t); if(fi<0||ti<0) return; manualOrder.splice(fi,1); manualOrder.splice(ti,0,manualDragChar); manualDragChar=null; renderGrid(); }

function mergeChars(charA,charB){
  pushUndo();
  const colorMap=buildColorMap();
  const infoA=colorMap.get(charA), infoB=colorMap.get(charB);
  const famA=infoA?savedFamilies.find(f=>f.id===infoA.familyId):null;
  const famB=infoB?savedFamilies.find(f=>f.id===infoB.familyId):null;
  if(famA&&famB&&famA.id===famB.id) return;
  if(!famA&&!famB){ const nf={id:wsNextId++,members:[charA,charB],unique:false,color:nextUnusedColor(),createdAt:Date.now()}; savedFamilies.push(nf); wsFamilies.push(nf); }
  else if(famA&&!famB){ if(!famA.members.includes(charB)) famA.members.push(charB); }
  else if(!famA&&famB){ if(!famB.members.includes(charA)) famB.members.push(charA); }
  else{ famA.members=[...new Set([...famA.members,...famB.members])]; savedFamilies=savedFamilies.filter(x=>x.id!==famB.id); wsFamilies=wsFamilies.filter(x=>x.id!==famB.id); }
  rebuildAssigned();
}

function setupBubbleDrop(el,family){
  el.addEventListener('dragover',e=>{ e.preventDefault(); el.classList.add('drop-target'); });
  el.addEventListener('dragleave',()=>el.classList.remove('drop-target'));
  el.addEventListener('drop',e=>{ e.preventDefault(); el.classList.remove('drop-target'); const char=dragChar||e.dataTransfer.getData('text/plain'); if(!char) return; if(!family.members.includes(char)){ pushUndo(); wsFamilies.forEach(f=>{ if(f.id!==family.id) f.members=f.members.filter(c=>c!==char); }); family.members.push(char); rebuildAssigned(); autoSave(); } dragChar=null; renderGrid(); renderBubbles(); updateStats(); });
}

/* ── Touch drag (mobile): long-press ~300ms on a kanji cell, then drag
   finger onto another kanji (merge into a family) or onto a family
   bubble (add to that family). Mirrors the HTML5 DnD paths above
   (onCellDrop / setupBubbleDrop) since touch input doesn't fire native
   drag events on most mobile browsers. Ghost element is position:fixed,
   so per the page-zoom note at the top of this file its coordinates
   must be divided by getZoomFactor(). */
function setupTouchDrag(cell, char) {
  const LONG_PRESS_MS = 300, MOVE_CANCEL_PX = 10;

  function clearHighlight() {
    if (touchDropEl) { touchDropEl.classList.remove('drag-over','drop-target'); touchDropEl = null; }
  }

  function endDrag() {
    clearTimeout(touchDragTimer);
    cell.classList.remove('dragging');
    if (touchGhostEl) { touchGhostEl.remove(); touchGhostEl = null; }
    clearHighlight();
    touchDragChar = null;
    touchDragActive = false;
  }

  cell.addEventListener('touchstart', e => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    touchStartX = t.clientX; touchStartY = t.clientY;
    touchDragActive = false;
    clearTimeout(touchDragTimer);
    touchDragTimer = setTimeout(() => {
      touchDragActive = true;
      touchDragChar = char;
      cell.classList.add('dragging');
      const z = getZoomFactor();
      touchGhostEl = document.createElement('div');
      touchGhostEl.className = 'drag-ghost';
      touchGhostEl.textContent = char;
      touchGhostEl.style.left = (touchStartX / z) + 'px';
      touchGhostEl.style.top = (touchStartY / z) + 'px';
      document.body.appendChild(touchGhostEl);
      if (navigator.vibrate) navigator.vibrate(15);
    }, LONG_PRESS_MS);
  }, {passive: true});

  cell.addEventListener('touchmove', e => {
    const t = e.touches[0];
    if (!touchDragActive) {
      if (Math.abs(t.clientX - touchStartX) > MOVE_CANCEL_PX || Math.abs(t.clientY - touchStartY) > MOVE_CANCEL_PX) {
        clearTimeout(touchDragTimer);
      }
      return;
    }
    e.preventDefault();
    const z = getZoomFactor();
    if (touchGhostEl) {
      touchGhostEl.style.left = (t.clientX / z) + 'px';
      touchGhostEl.style.top = (t.clientY / z) + 'px';
    }
    const under = document.elementFromPoint(t.clientX, t.clientY);
    const overCell = under ? under.closest('.kanji-cell') : null;
    const overBubble = under ? under.closest('.family-bubble') : null;
    const validCell = overCell && !overCell.classList.contains('already-saved') && overCell.dataset.char !== touchDragChar ? overCell : null;
    const next = validCell || overBubble || null;
    if (touchDropEl && touchDropEl !== next) clearHighlight();
    if (next && next !== touchDropEl) {
      next.classList.add(validCell ? 'drag-over' : 'drop-target');
      touchDropEl = next;
    }
  }, {passive: false});

  cell.addEventListener('touchend', () => {
    clearTimeout(touchDragTimer);
    if (!touchDragActive) return;
    const drop = touchDropEl, char0 = touchDragChar;
    endDrag();
    if (!drop) return;
    if (drop.classList.contains('kanji-cell')) {
      const t = drop.dataset.char;
      if (t && t !== char0) { mergeChars(char0, t); autoSave(); renderGrid(); renderBubbles(); updateStats(); }
    } else if (drop.classList.contains('family-bubble')) {
      const famId = Number(drop.dataset.famId);
      const family = wsFamilies.find(f => f.id === famId);
      if (family && !family.members.includes(char0)) {
        pushUndo();
        wsFamilies.forEach(f => { if (f.id !== family.id) f.members = f.members.filter(c => c !== char0); });
        family.members.push(char0);
        rebuildAssigned(); autoSave();
        renderGrid(); renderBubbles(); updateStats();
      }
    }
  });

  cell.addEventListener('touchcancel', endDrag);
}

/* ── Family colour picker ── */
let colorPickerFamId = null;
let colorPickerEl    = null;

function openColorPicker(famId, btnEl) {
  // Close if already open for this family
  const existing = document.getElementById('colorPickerPopup');
  if (existing) {
    const wasOpen = colorPickerFamId === famId;
    existing.remove();
    colorPickerFamId = null;
    if (wasOpen) return;
  }

  colorPickerFamId = famId;
  colorPickerEl    = btnEl;
  const usedColors = new Set(savedFamilies.filter(f => f.id !== famId).map(f => f.color));
  const thisFam    = savedFamilies.find(f => f.id === famId);
  const current    = thisFam?.color || 'fc0';

  const popup = document.createElement('div');
  popup.id = 'colorPickerPopup';
  popup.className = 'color-picker-popup';
  popup.innerHTML = '<div class="cpp-label">Choose colour</div><div class="cpp-swatches" id="cppSwatches"></div>';
  popup.addEventListener('click', e => e.stopPropagation());

  const swatchGrid = popup.querySelector('#cppSwatches');
  FAMILY_COLORS.forEach(fc => {
    const sw = document.createElement('div');
    const isUsed    = usedColors.has(fc);
    const isCurrent = fc === current;
    sw.className = 'cpp-swatch ' + fc + (isCurrent ? ' current' : '') + (isUsed ? ' used' : '');
    sw.title = isCurrent ? 'Current colour' : isUsed ? 'Used by another family' : fc;
    sw.onclick = () => { setFamilyColor(famId, fc); };
    if (isCurrent) sw.innerHTML = '<span class="cpp-tick">✓</span>';
    else if (isUsed) sw.innerHTML = '<span class="cpp-dot"></span>';
    swatchGrid.appendChild(sw);
  });

  // Position the popup — flip upward if near bottom of screen.
  // All comparisons use real viewport pixels (rect.*, window.inner*);
  // only the final assigned style values need /z to compensate for the
  // page-zoom transform on <html>, which is the containing block for
  // this position:fixed popup.
  document.body.appendChild(popup);
  const rect = btnEl.getBoundingClientRect();
  const z = getZoomFactor();
  const popupH = 160; // approx height of swatch grid
  const spaceBelow = window.innerHeight - rect.bottom;
  if (spaceBelow < popupH + 10) {
    popup.style.bottom = ((window.innerHeight - rect.top + 6) / z) + 'px';
    popup.style.top    = 'auto';
  } else {
    popup.style.top    = ((rect.bottom + 6) / z) + 'px';
    popup.style.bottom = 'auto';
  }
  popup.style.left = (Math.max(4, Math.min(rect.left - 10, window.innerWidth - 220)) / z) + 'px';

  // Close on outside click
  setTimeout(() => {
    document.addEventListener('click', closeCppOnClick);
  }, 0);
}

function closeCppOnClick(e) {
  if (!e.target.closest('#colorPickerPopup') && !e.target.closest('.bubble-color-btn')) {
    const existing = document.getElementById('colorPickerPopup');
    if (existing) existing.remove();
    colorPickerFamId = null;
    document.removeEventListener('click', closeCppOnClick);
  }
}

function setFamilyColor(famId, color) {
  pushUndo();
  const f = savedFamilies.find(x => x.id === famId);
  if (!f) return;
  f.color = color;
  autoSave();
  const existing = document.getElementById('colorPickerPopup');
  if (existing) existing.remove();
  document.removeEventListener('click', closeCppOnClick);
  colorPickerFamId = null;
  renderGrid();
  renderBubbles();
}


function renderBubbles(){
  const c=document.getElementById('familyBubbles'); c.innerHTML='';
  const lvls=selectedLevels();
  let lf=wsFamilies.filter(f=>f.members.some(k=>{ const d=KANJI_DATA.find(x=>x.k===k); return d&&lvls.includes(d.l); }));
  if(!lf.length){ c.innerHTML='<div class="new-family-hint">Drag kanji onto each other to create families</div>'; return; }
  lf = getSortedFamilies(lf);
  lf.forEach(fam=>{
    const bubble=document.createElement('div'); bubble.className=`family-bubble ${fam.color}`; bubble.dataset.famId=fam.id;
    if(selectedBubbleId===fam.id) bubble.classList.add('selected');
    if(familyOrder==='manual'){
      bubble.draggable=true;
      bubble.addEventListener('dragstart',e=>{ e.stopPropagation(); e.dataTransfer.setData('application/x-family-id', String(fam.id)); bubble.classList.add('family-dragging'); });
      bubble.addEventListener('dragend',()=>bubble.classList.remove('family-dragging'));
      bubble.addEventListener('dragover',e=>{ if(e.dataTransfer.types.includes('application/x-family-id')){ e.preventDefault(); e.stopPropagation(); bubble.classList.add('family-drop-target'); } });
      bubble.addEventListener('dragleave',()=>bubble.classList.remove('family-drop-target'));
      bubble.addEventListener('drop',e=>{
        const draggedId=e.dataTransfer.getData('application/x-family-id');
        if(!draggedId) return;
        e.preventDefault(); e.stopPropagation();
        bubble.classList.remove('family-drop-target');
        const fromId=parseInt(draggedId), toId=fam.id;
        if(fromId===toId) return;
        if(!familyManualOrder.length) familyManualOrder=wsFamilies.map(f=>f.id);
        const fromIdx=familyManualOrder.indexOf(fromId), toIdx=familyManualOrder.indexOf(toId);
        if(fromIdx<0||toIdx<0) return;
        familyManualOrder.splice(fromIdx,1);
        familyManualOrder.splice(toIdx,0,fromId);
        localStorage.setItem('kfb_family_manual_order', JSON.stringify(familyManualOrder));
        renderBubbles();
      });
    }
    // Show every member of the family here, not just the ones matching the
    // currently selected JLPT level(s) — a family is a family regardless of
    // which level tab you're browsing. (Which *families* appear in this list
    // at all is still gated by selectedLevels() below, via `lf`; this only
    // affects the roster shown once a family qualifies.)
    const allMembers=fam.members;
    const name=fam.name||(savedFamilies.indexOf(fam)>=0?`Family ${savedFamilies.indexOf(fam)+1}`:'Family');
    const sortedMembers = globalMemberSort === 'alpha'
      ? [...allMembers].sort()
      : globalMemberSort === 'strokes'
      ? [...allMembers].sort((a,b)=>{ const da=KANJI_DATA.find(k=>k.k===a),db=KANJI_DATA.find(k=>k.k===b); return (da?.s||99)-(db?.s||99); })
      : allMembers;
    const mHtml=sortedMembers.map(char=>{ const d=KANJI_DATA.find(k=>k.k===char); return `<div class="bubble-member" title="View ${char}" onclick="event.stopPropagation();openInspect('${char}')"><button class="bm-remove" title="Remove from family" onclick="event.stopPropagation();removeMember(${fam.id},'${char}')">✕</button><span class="bm-k">${char}</span><span class="bm-m">${(d?.m||['?'])[0]}</span></div>`; }).join('');
    bubble.innerHTML=`<div class="bubble-header"><button class="bubble-color-btn" onclick="event.stopPropagation();openColorPicker(${fam.id},this)" title="Change colour"></button><input class="bubble-name-input" value="${name}" onchange="renameWsFamily(${fam.id},this.value)" onkeydown="if(event.key==='Enter'){renameWsFamily(${fam.id},this.value);this.blur()}" onclick="event.stopPropagation()"/><span class="bubble-count">${allMembers.length}</span><button class="bubble-del" onclick="event.stopPropagation();deleteWsFamily(${fam.id})">✕</button></div><div class="bubble-members">${mHtml}</div>`;
    bubble.addEventListener('click',()=>selectBubble(fam.id));
    setupBubbleDrop(bubble,fam);
    c.appendChild(bubble);
  });
}

function selectBubble(id){ selectedBubbleId=selectedBubbleId===id?null:id; renderBubbles(); renderGrid(); }
function renameWsFamily(id,name){ const f=savedFamilies.find(x=>x.id===id); if(f){ f.name=name.trim()||undefined; autoSave(); } }
function removeMember(famId,char){ pushUndo(); const f=savedFamilies.find(x=>x.id===famId); if(!f) return; f.members=f.members.filter(c=>c!==char); if(!f.members.length){ savedFamilies=savedFamilies.filter(x=>x.id!==famId); wsFamilies=wsFamilies.filter(x=>x.id!==famId); if(selectedBubbleId===famId) selectedBubbleId=null; } rebuildAssigned(); autoSave(); renderGrid(); renderBubbles(); updateStats(); }
function deleteWsFamily(id){ pushUndo(); const f=savedFamilies.find(x=>x.id===id); if(!f||!confirm(`Delete family of ${f.members.length}?`)) return; savedFamilies=savedFamilies.filter(x=>x.id!==id); wsFamilies=wsFamilies.filter(x=>x.id!==id); if(selectedBubbleId===id) selectedBubbleId=null; rebuildAssigned(); autoSave(); renderGrid(); renderBubbles(); updateStats(); }
function autoSave(){ persistSaved(); }
function clearWorkspace(){ if(!confirm('Clear all workspace families for this view?')) return; const lc=new Set(levelKanji.map(k=>k.k)); savedFamilies=savedFamilies.filter(f=>!f.members.every(k=>lc.has(k))); wsFamilies=[]; rebuildAssigned(); persistSaved(); renderGrid(); renderBubbles(); updateStats(); showToast('Cleared'); }

function openInspect(char){
  inspectedChar=char; const data=KANJI_DATA.find(k=>k.k===char); if(!data) return;

  /* ── Hero ── */
  // Enrich meanings from KANJI_MEANINGS dataset if available
  const enriched = (typeof KANJI_MEANINGS !== 'undefined' && KANJI_MEANINGS[char]) || data.m || [];
  document.getElementById('inspectKanji').textContent = char;
  document.getElementById('inspectMeaning').textContent = enriched[0] || '—';
  document.getElementById('inspectReadings').innerHTML = '';
  document.getElementById('inspectMeta').innerHTML =
    `<span class="meta-pill level">N${data.l}</span>` +
    (data.s ? `<span class="meta-pill">${data.s} strokes</span>` : '');

  /* ── All meanings ── */
  const allMEl = document.getElementById('inspectAllMeanings');
  if (enriched.length > 1) {
    allMEl.innerHTML = enriched.map(m =>
      `<span class="inspect-meaning-tag">${m}</span>`
    ).join('');
    document.getElementById('inspectAllMeaningsSection').style.display = '';
  } else {
    document.getElementById('inspectAllMeaningsSection').style.display = 'none';
  }

  /* ── All readings (full) ── */
  const allOn  = (data.on||[]).join('、') || '—';
  const allKun = (data.kun||[]).join('、') || '—';
  document.getElementById('inspectAllReadings').innerHTML =
    `<div class="inspect-reading-row"><span class="irr-label">音読み</span><span class="irr-value">${allOn}</span></div>` +
    `<div class="inspect-reading-row"><span class="irr-label">訓読み</span><span class="irr-value">${allKun}</span></div>`;

  /* ── Radicals: primary dictionary radical + other visual components ── */
  const primaryRadicals = data.r || [];
  const allComponentChars = data.comp || [];
  const primarySet = new Set(primaryRadicals);
  const extraComponents = allComponentChars
    .map(c => RADICAL_DATA.find(rd => rd.c === c))
    .filter(rd => rd && !primarySet.has(rd.n));

  const radEl = document.getElementById('inspectRadicals');
  let radHTML = '';

  primaryRadicals.forEach(r => {
    const ch = (RADICAL_DATA.find(rd => rd.n === r) || {}).c || '';
    const sibCount = KANJI_DATA.filter(k => k.k !== char && (k.r||[]).includes(r)).length;
    radHTML += `<div class="inspect-radical-chip primary" onclick="openInspectRadical('${r}')" title="Dictionary radical">` +
      (ch ? `<span class="irad-char">${ch}</span>` : '') +
      `<span class="irad-name">${r}</span>` +
      `<span class="irad-count">${sibCount}</span>` +
      `</div>`;
  });

  extraComponents.forEach(rd => {
    const sibCount = KANJI_DATA.filter(k => k.k !== char && (k.comp||[]).includes(rd.c)).length;
    radHTML += `<div class="inspect-radical-chip" onclick="openInspectRadical('${rd.n}')" title="Visual component">` +
      `<span class="irad-char">${rd.c}</span>` +
      `<span class="irad-name">${rd.n}</span>` +
      `<span class="irad-count">${sibCount}</span>` +
      `</div>`;
  });

  if (radHTML) {
    radEl.innerHTML = radHTML;
    document.getElementById('inspectRadicalsSection').style.display = '';
  } else {
    document.getElementById('inspectRadicalsSection').style.display = 'none';
  }

  /* ── Example words ── */
  const examplesData = (typeof KANJI_EXAMPLES !== 'undefined' && KANJI_EXAMPLES[char]) || [];
  const exEl = document.getElementById('inspectExamples');
  if (examplesData.length) {
    exEl.innerHTML = examplesData.map(([reading, word, meaning]) =>
      `<div class="inspect-example">` +
        `<span class="iex-word">${word}</span>` +
        `<span class="iex-reading">${reading}</span>` +
        `<span class="iex-meaning">${meaning}</span>` +
      `</div>`
    ).join('');
    document.getElementById('inspectExamplesSection').style.display = '';
  } else {
    document.getElementById('inspectExamplesSection').style.display = 'none';
  }

  /* ── Related kanji ── */
  const rs = new Set(primaryRadicals);
  const related = KANJI_DATA.filter(k => k.k !== char && (k.r||[]).some(r => rs.has(r)))
    .map(k => ({ k, shared: (k.r||[]).filter(r => rs.has(r)) }))
    .sort((a,b) => b.shared.length - a.shared.length)
    .slice(0, 18);
  const relEl = document.getElementById('inspectRelated');
  relEl.innerHTML = '';
  // Find the family this kanji currently belongs to, so we can highlight
  // related-kanji chips that are already family-mates.
  const ownFamily = savedFamilies.find(f => f.members.includes(char));
  related.forEach(({k, shared}) => {
    const chip = document.createElement('div');
    const sameFamily = ownFamily && ownFamily.members.includes(k.k);
    chip.className = 'inspect-rel-chip' + (sameFamily ? ' same-family ' + ownFamily.color : '');
    chip.innerHTML = `<span class="irc-k">${k.k}</span><span class="irc-m">${(k.m||['?'])[0]}</span>`;
    if (sameFamily) chip.title = (ownFamily.name || 'Family') + ' — already together';
    chip.onclick = () => openInspect(k.k);
    relEl.appendChild(chip);
  });
  // Render 'add to family' buttons for each existing family
  const famRow = document.getElementById('inspectFamilyRow');
  if (famRow) {
    famRow.innerHTML = '';
    if (savedFamilies.length) {
      famRow.innerHTML = '';

      // Split into current family (already contains char) and the rest,
      // applying the same order the sidebar uses (Order: dropdown)
      const orderedFamilies = getSortedFamilies(savedFamilies);
      const indexOf = f => savedFamilies.indexOf(f);
      const current = orderedFamilies.filter(f => f.members.includes(inspectedChar)).map(f => ({f, i: indexOf(f)}));
      const others  = orderedFamilies.filter(f => !f.members.includes(inspectedChar)).map(f => ({f, i: indexOf(f)}));

      function makeBtn({f, i}, alreadyIn) {
        const btn = document.createElement('button');
        btn.className = 'inspect-family-btn ' + (f.color || 'fc0') + (alreadyIn ? ' already-member' : '');
        const preview = f.members.slice(0,5).join(' ');
        const name = f.name || ('Family ' + (i+1));
        const tick = alreadyIn ? '\u2713 ' : '';
        btn.innerHTML = '<span class="ifb-name">' + tick + name + '</span><span class="ifb-preview">' + preview + '</span>';
        btn.title = alreadyIn ? (inspectedChar + ' is already in this family') : ('Add ' + inspectedChar + ' to ' + name);
        if (!alreadyIn) btn.onclick = () => addInspectedToFamily(i);
        else btn.style.cursor = 'default';
        return btn;
      }

      // Current family first, with its own label
      if (current.length) {
        const lbl = document.createElement('div');
        lbl.style.cssText = 'font-size:11px;font-weight:700;letter-spacing:.02em;color:var(--accent);margin-bottom:6px';
        lbl.textContent = 'Current family';
        famRow.appendChild(lbl);
        current.forEach(item => famRow.appendChild(makeBtn(item, true)));
      }

      // Separator + other families label
      if (others.length) {
        const sep = document.createElement('div');
        sep.style.cssText = 'height:1px;background:var(--border);margin:' + (current.length ? '10px' : '0') + ' 0 8px';
        famRow.appendChild(sep);
        const lbl = document.createElement('div');
        lbl.style.cssText = 'font-size:11px;font-weight:700;letter-spacing:.02em;color:var(--ink-soft);margin-bottom:6px';
        lbl.textContent = 'Add to family';
        famRow.appendChild(lbl);
        others.forEach(item => famRow.appendChild(makeBtn(item, false)));
      }
    }
  }
  document.getElementById('inspectOverlay').classList.add('open');
}

function openInspectRadical(radical) {
  const panel  = document.getElementById('radicalSidePanel');
  const charEl = document.getElementById('rspChar');
  const nameEl = document.getElementById('rspName');
  const subEl  = document.getElementById('rspSub');
  const body   = document.getElementById('rspBody');
  if (!panel) return;

  // Toggle — clicking same radical closes panel
  if (panel.dataset.radical === radical && panel.style.display !== 'none') {
    closeRadicalPanel(); return;
  }
  panel.dataset.radical = radical;

  const _radEntry = RADICAL_DATA.find(r => r.n === radical);
  const ch = (_radEntry && _radEntry.c) || '';
  // Show char if available, else show the name large in radical colour
  charEl.textContent = ch;
  charEl.style.display = ch ? '' : 'none';
  nameEl.textContent = radical;
  // When no char, make the name act as the large hero element
  nameEl.style.fontSize = ch ? '' : '42px';

  const lvls = selectedLevels();
  const all  = KANJI_DATA.filter(k => (k.r||[]).includes(radical));
  const inLevel = all.filter(k => lvls.includes(k.l));
  subEl.textContent = `${inLevel.length} kanji in selected levels · ${all.length} total`;

  // Build kanji cards grouped by level
  body.innerHTML = '';
  [5,4,3,2,1].forEach(lvl => {
    if (!lvls.includes(lvl)) return;
    const group = inLevel.filter(k => k.l === lvl);
    if (!group.length) return;
    const lbl = document.createElement('div');
    lbl.className = 'rsp-level-label';
    lbl.textContent = 'N' + lvl;
    body.appendChild(lbl);
    const grid = document.createElement('div');
    grid.className = 'rsp-kanji-grid';
    group.forEach(k => {
      const card = document.createElement('div');
      card.className = 'rsp-kanji-card';
      card.innerHTML = `<span class="rsp-kanji-char">${k.k}</span><span class="rsp-kanji-meaning">${(k.m||['?'])[0]}</span>`;
      card.onclick = () => { closeRadicalPanel(); openInspect(k.k); };
      grid.appendChild(card);
    });
    body.appendChild(grid);
  });

  if (!inLevel.length) {
    body.innerHTML = '<div style="padding:16px;color:var(--ink-soft);font-style:italic">No kanji in selected levels.</div>';
  }

  // Reset animation by removing/re-adding the element's class
  panel.style.display = 'flex';
  panel.style.animation = 'none';
  panel.offsetHeight; // force reflow
  panel.style.animation = '';

  // Position to the right of the inspect-card using its screen coordinates.
  // Compensate for the page-zoom transform on <html>, the containing block
  // for this position:fixed panel.
  const card = document.querySelector('.inspect-card');
  if (card) {
    const rect = card.getBoundingClientRect();
    const z = getZoomFactor();
    panel.style.top  = (rect.top / z) + 'px';
    panel.style.left = ((rect.right + 14) / z) + 'px';
  }
}

function closeRadicalPanel() {
  const panel = document.getElementById('radicalSidePanel');
  if (panel) { panel.style.display = 'none'; panel.dataset.radical = ''; }
}

function closeInspect(e){ if(e.target.id==='inspectOverlay') closeInspectBtn(); }
function closeInspectBtn(){ document.getElementById('inspectOverlay').classList.remove('open'); closeRadicalPanel(); }
function addInspectedToGrid(){ if(!inspectedChar) return; if(wsFamilies.some(f=>f.members.includes(inspectedChar))){ showToast('Already in a family'); closeInspectBtn(); return; } const nf={id:wsNextId++,members:[inspectedChar],unique:false,color:nextUnusedColor(),createdAt:Date.now()}; pushUndo(); savedFamilies.push(nf); rebuildAssigned(); autoSave(); buildLevelData(); refreshCellColors(); renderBubbles(); updateStats(); closeInspectBtn(); showToast(`${inspectedChar} added`); }

function addInspectedToFamily(familyIdx) {
  if (!inspectedChar) return;
  const f = savedFamilies[familyIdx];
  if (!f) return;
  if (f.members.includes(inspectedChar)) { showToast(`${inspectedChar} already in this family`); return; }

  pushUndo();
  // Remove inspectedChar from any OTHER family (both saved and ws)
  savedFamilies.forEach(sf => { if (sf.id !== f.id) sf.members = sf.members.filter(c => c !== inspectedChar); });

  // Add to this family
  f.members.push(inspectedChar);

  // Ensure this family is in wsFamilies (it may not be if all its
  // previous members were from other levels)
  if (!wsFamilies.find(wf => wf.id === f.id)) {
    wsFamilies.push(f);
  }

  rebuildAssigned();
  autoSave();
  // If sorted by family, do a full re-render so the cell moves to the right position.
  // Otherwise just refresh colours in-place (avoids full DOM rebuild).
  if (currentSort === 'family') {
    renderGrid();
  } else {
    refreshCellColors();
  }
  renderBubbles();
  updateStats();
  openInspect(inspectedChar);
  showToast(`${inspectedChar} added to ${f.name||'family'}`);
}

function exportFamilies(){ const blob=new Blob([JSON.stringify(savedFamilies,null,2)],{type:'application/json'}); const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='kanji-families.json'; a.click(); showToast(`Exported ${savedFamilies.length} families`); }

function clearDrag(){ document.querySelectorAll('.drag-over').forEach(el=>el.classList.remove('drag-over')); document.querySelectorAll('.drop-target').forEach(el=>el.classList.remove('drop-target')); }

/* Return the first FAMILY_COLORS entry not already used by any saved family */
function nextUnusedColor(){
  const used = new Set(savedFamilies.map(f => f.color));
  for(const c of FAMILY_COLORS){
    if(!used.has(c)) return c;
  }
  // All 10 used — fall back to least-used color
  const counts = {};
  FAMILY_COLORS.forEach(c => counts[c]=0);
  savedFamilies.forEach(f => { if(counts[f.color]!==undefined) counts[f.color]++; });
  return FAMILY_COLORS.reduce((a,b) => counts[a]<=counts[b]?a:b);
}


init();


/* ── Grid View — grid.js ── */