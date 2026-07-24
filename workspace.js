/* ── Workspace — workspace.js ──
   Tabs: Side-by-side compare | Stroke annotator (side by side)
   Flashcard removed for now.
── */

const STORAGE_KEY    = 'kfb_families';
const STROKE_STORAGE = 'kfb_stroke_data';

const PALETTE = ['#E53935','#F4511E','#F9A825','#388E3C','#1E88E5','#8E24AA','#00ACC1','#6D4C41','#546E7A','#1A1A18'];
const PALETTE_NAMES = ['Red','Orange','Yellow','Green','Blue','Purple','Teal','Brown','Gray','Black'];

let families        = [];
let selFamilyIdx    = -1;
let curFamily       = [];   // array of kanji data objects for selected family
let dismissedChars  = new Set(); // compare cards dismissed

let selectedColor   = '#1E88E5';
let strokeData      = {};   // {char: {colors:{idx:hex}, labels:{hex:label}}}
let activeTab       = 'compare';

/* ── Init ── */
function init() {
  loadFamilies();
  loadStrokeData();
  renderFamilyPicker();
  updateHeaderStats();
}

function loadFamilies() {
  try { families = JSON.parse(localStorage.getItem(STORAGE_KEY)||'[]'); }
  catch(e) { families = []; }
}
function loadStrokeData() {
  try { strokeData = JSON.parse(localStorage.getItem(STROKE_STORAGE)||'{}'); }
  catch(e) { strokeData = {}; }
}
function saveStrokeData() { localStorage.setItem(STROKE_STORAGE, JSON.stringify(strokeData)); }
function saveFamilies() { localStorage.setItem(STORAGE_KEY, JSON.stringify(families)); }
function updateHeaderStats() {
  const el = document.getElementById('headerStats');
  if (el) el.textContent = `${families.length} famil${families.length===1?'y':'ies'}`;
}

/* ── Family picker ── */
function renderFamilyPicker() {
  const c = document.getElementById('familyPicker');
  c.innerHTML = '';
  if (!families.length) {
    c.innerHTML = '<div class="no-families-msg">No saved families yet.<br>Go to Discover to create some.</div>';
    return;
  }
  families.forEach((f, i) => {
    const card = document.createElement('div');
    card.className = `family-pick-card ${f.color||'fc0'}${selFamilyIdx===i?' selected':''}`;
    const name = f.name||(f.unique?'Unique':`Family ${i+1}`);
    card.innerHTML = `
      <div class="fpc-name">${name} <span style="font-weight:400;opacity:.6">(${f.members.length})</span></div>
      <div class="fpc-chars">${f.members.slice(0,12).join(' ')}</div>`;
    card.onclick = () => selectFamily(i);
    c.appendChild(card);
  });
}

function selectFamily(idx) {
  selFamilyIdx = idx;
  dismissedChars = new Set();
  curFamily = (families[idx]||{members:[]}).members.map(char => {
    const d = KANJI_DATA.find(k => k.k === char);
    return d || {k:char, m:[], on:[], kun:[], r:[], l:0, s:0};
  });
  renderFamilyPicker();
  renderWorkspace();
}

/* ── Workspace ── */
function renderWorkspace() {
  const main = document.getElementById('wsMain');
  main.innerHTML = `
    <div class="ws-tabs">
      <div class="ws-tab ${activeTab==='compare'?'active':''}"   onclick="switchTab('compare',this)">Side-by-side</div>
      <div class="ws-tab ${activeTab==='annotator'?'active':''}" onclick="switchTab('annotator',this)">Stroke colouring</div>
    </div>
    <div class="ws-tab-content ${activeTab==='compare'?'active':''}"   id="tab-compare"></div>
    <div class="ws-tab-content ${activeTab==='annotator'?'active':''}" id="tab-annotator"></div>`;

  renderCompare();
  renderAnnotator();
}

function switchTab(name, btn) {
  activeTab = name;
  document.querySelectorAll('.ws-tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.ws-tab-content').forEach(t => t.classList.remove('active'));
  btn.classList.add('active');
  const tc = document.getElementById('tab-'+name);
  if (tc) tc.classList.add('active');
}

/* ══════════════════════════
   TAB 1: Side-by-side compare   (#6)
══════════════════════════ */
function renderCompare() {
  const tab = document.getElementById('tab-compare');
  if (!tab) return;
  tab.innerHTML = buildCompareHTML();
  setupCompareDrag();
}

function buildCompareHTML() {
  if (!curFamily.length) return '<div style="padding:24px;color:var(--ink-soft);font-style:italic">No kanji in this family</div>';

  const visible = curFamily.filter(d => !dismissedChars.has(d.k));
  const allR    = curFamily.map(d => d.r||[]);
  let sharedSet = new Set(allR[0]||[]);
  for (let i = 1; i < allR.length; i++)
    sharedSet = new Set([...sharedSet].filter(r => allR[i].includes(r)));

  const note = sharedSet.size
    ? `<div class="compare-note">Shared by all: <strong>${[...sharedSet].join(', ')}</strong></div>`
    : `<div class="compare-note" style="background:var(--surface2);color:var(--ink-soft)">No radicals shared by every member</div>`;

  const cards = curFamily.map(d => {
    const dimmed  = dismissedChars.has(d.k);
    const on      = (d.on||[]).slice(0,3).join('、') || '—';
    const kun     = (d.kun||[]).slice(0,3).join('、') || '—';
    return `
      <div class="compare-card${dimmed?' dimmed':''}" draggable="true" data-char="${d.k}">
        <div class="cc-drag-handle" title="Drag to reorder">⠿</div>
        <button class="cc-dismiss" onclick="toggleDismiss('${d.k}')" title="${dimmed?'Show':'Hide'}">${dimmed?'👁':'✕'}</button>
        <div class="cc-kanji">${d.k}</div>
        <div class="cc-meaning">${(d.m||[]).join(' · ')||'—'}</div>
        <div class="cc-readings">音 ${on}<br>訓 ${kun}</div>
        <button class="cc-annotate-btn" onclick="jumpToAnnotator('${d.k}')">✏ Annotate strokes</button>
      </div>`;
  }).join('');

  return `<div class="compare-area">${note}<div class="compare-grid">${cards}</div></div>`;
}

/* ── Drag-to-reorder compare cards ── */
let _ccDragChar = null;

function setupCompareDrag() {
  const grid = document.querySelector('.compare-grid');
  if (!grid) return;
  grid.querySelectorAll('.compare-card[data-char]').forEach(card => {
    card.addEventListener('dragstart', e => {
      _ccDragChar = card.dataset.char;
      card.classList.add('cc-dragging');
      e.dataTransfer.effectAllowed = 'move';
    });
    card.addEventListener('dragend', () => {
      card.classList.remove('cc-dragging');
      document.querySelectorAll('.compare-card').forEach(c => c.classList.remove('cc-drag-over'));
    });
    card.addEventListener('dragover', e => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      if (card.dataset.char !== _ccDragChar) {
        document.querySelectorAll('.compare-card').forEach(c => c.classList.remove('cc-drag-over'));
        card.classList.add('cc-drag-over');
      }
    });
    card.addEventListener('dragleave', () => card.classList.remove('cc-drag-over'));
    card.addEventListener('drop', e => {
      e.preventDefault();
      card.classList.remove('cc-drag-over');
      const toChar = card.dataset.char;
      if (!_ccDragChar || _ccDragChar === toChar) return;
      // Reorder curFamily in memory
      const fromIdx = curFamily.findIndex(d => d.k === _ccDragChar);
      const toIdx   = curFamily.findIndex(d => d.k === toChar);
      if (fromIdx < 0 || toIdx < 0) return;
      const [moved] = curFamily.splice(fromIdx, 1);
      curFamily.splice(toIdx, 0, moved);
      _ccDragChar = null;
      // Persist new order back to the saved family
      const fam = families[selFamilyIdx];
      if (fam) { fam.members = curFamily.map(d => d.k); saveFamilies(); }
      renderCompare();
    });
  });
}

function toggleDismiss(char) {
  if (dismissedChars.has(char)) dismissedChars.delete(char);
  else dismissedChars.add(char);
  renderCompare();
}

function jumpToAnnotator(char) {
  const tabs = document.querySelectorAll('.ws-tab');
  const tcs  = document.querySelectorAll('.ws-tab-content');
  tabs.forEach(t => t.classList.remove('active'));
  tcs.forEach(t => t.classList.remove('active'));
  if (tabs[1]) tabs[1].classList.add('active');
  activeTab = 'annotator';
  const tab = document.getElementById('tab-annotator');
  if (tab) tab.classList.add('active');
  // Scroll the known annotator container directly — never let the browser's
  // automatic ancestor-walk for scrollIntoView() reach <html>/<body>, since
  // those are intentionally locked to overflow:hidden for the page-zoom
  // feature and have no way to recover if scrolled programmatically.
  setTimeout(() => {
    const el  = document.getElementById(`ann-card-${char}`);
    const container = document.querySelector('.annotator-scroll');
    if (el && container) {
      const elLeft   = el.offsetLeft;
      const elTop    = el.offsetTop;
      container.scrollTo({
        left: elLeft - (container.clientWidth - el.clientWidth) / 2,
        top:  elTop  - (container.clientHeight - el.clientHeight) / 2,
        behavior: 'smooth'
      });
    }
  }, 100);
}

/* ══════════════════════════
   TAB 2: Stroke annotator — side by side  (#7)
══════════════════════════ */
function renderAnnotator() {
  const tab = document.getElementById('tab-annotator');
  if (!tab) return;
  tab.innerHTML = buildAnnotatorHTML();
  // Load all SVGs
  curFamily.forEach(d => loadAnnotatorSVG(d.k));
}

function buildAnnotatorHTML() {
  if (!curFamily.length) return '<div style="padding:24px;color:var(--ink-soft);font-style:italic">No kanji in this family</div>';

  const swatches = PALETTE.map((c, i) => {
    const sel = c === selectedColor ? ' selected' : '';
    return `<div class="color-swatch${sel}" style="background:${c}" title="${PALETTE_NAMES[i]}" onclick="selectColor('${c}',this)"></div>`;
  }).join('');

  // Legend inputs — use labels from first kanji's strokeData as template
  const anyLabels = (Object.values(strokeData)[0]||{}).labels || {};
  const legendItems = PALETTE.map((c, i) => {
    const val = anyLabels[c] || '';
    return `<div class="ann-legend-item">
      <div class="ann-legend-dot" style="background:${c}"></div>
      <input class="ann-legend-input" placeholder="${PALETTE_NAMES[i]}" value="${val}"
        oninput="updateAllLabels('${c}',this.value)" />
    </div>`;
  }).join('');

  // One card per kanji
  const cards = curFamily.map(d => {
    const meaning = (d.m||[]).join(' · ') || '—';
    const on  = (d.on||[]).slice(0,2).join('、') || '—';
    return `<div class="ann-kanji-card" id="ann-card-${d.k}">
      <div class="cc-kanji" style="font-size:64px;margin-bottom:8px">${d.k}</div>
      <div class="ann-kanji-label">${meaning}</div>
      <div class="ann-kanji-sub">音 ${on}</div>
      <svg class="annotator-svg" id="ann-svg-${d.k}" width="320" height="320" viewBox="0 0 109 109">
        <text x="54" y="64" text-anchor="middle" font-size="12" fill="var(--ink-soft)">…</text>
      </svg>
      <button class="ann-clear-btn" style="margin-top:4px;font-size:11px" onclick="clearKanjiAnnotation('${d.k}')">Clear colours</button>
    </div>`;
  }).join('');

  return `
    <div class="annotator-area">
      <div class="annotator-toolbar">
        <span class="ann-tool-label">Colour</span>
        <div class="color-palette">${swatches}</div>
        <div class="ann-legend-wrap">${legendItems}</div>
        <button class="ann-clear-btn" onclick="clearAllAnnotations()">Clear all</button>
      </div>
      <div class="annotator-scroll">
        <div class="annotator-kanji-row">${cards}</div>
      </div>
    </div>`;
}

function loadAnnotatorSVG(char) {
  const svg  = document.getElementById(`ann-svg-${char}`);
  if (!svg) return;
  const code = char.codePointAt(0).toString(16).padStart(5,'0');
  const url  = `https://raw.githubusercontent.com/KanjiVG/kanjivg/master/kanji/${code}.svg`;

  fetch(url)
    .then(r => { if (!r.ok) throw new Error(); return r.text(); })
    .then(text => {
      const doc   = new DOMParser().parseFromString(text, 'image/svg+xml');
      const paths = [...doc.querySelectorAll('path')];
      svg.innerHTML = '';
      const charColors = (strokeData[char]||{}).colors || {};
      paths.forEach((p, i) => {
        const path = document.createElementNS('http://www.w3.org/2000/svg','path');
        path.setAttribute('d', p.getAttribute('d'));
        const col = charColors[i];
        path.style.stroke      = col || 'var(--ink)';
        path.style.strokeWidth = col ? '4' : '3';
        path.style.fill        = 'none';
        path.style.strokeLinecap  = 'round';
        path.style.strokeLinejoin = 'round';
        path.style.cursor = 'pointer';
        path.addEventListener('click',       () => colorStroke(char, i, path));
        path.addEventListener('mouseenter',  () => { if (!charColors[i]) path.style.strokeWidth='5'; });
        path.addEventListener('mouseleave',  () => { path.style.strokeWidth = (strokeData[char]||{colors:{}}).colors[i] ? '4' : '3'; });
        svg.appendChild(path);
      });
    })
    .catch(() => {
      if (svg) svg.innerHTML = `
        <text x="54" y="58" text-anchor="middle" font-family="serif" font-size="52" fill="var(--ink)">${char}</text>
        <text x="54" y="80" text-anchor="middle" font-size="10" fill="var(--ink-soft)">No stroke data</text>`;
    });
}

function colorStroke(char, idx, pathEl) {
  if (!strokeData[char]) strokeData[char] = {colors:{}, labels:{}};
  const colors = strokeData[char].colors;
  if (colors[idx] === selectedColor) {
    delete colors[idx];
    pathEl.style.stroke      = 'var(--ink)';
    pathEl.style.strokeWidth = '3';
  } else {
    colors[idx] = selectedColor;
    pathEl.style.stroke      = selectedColor;
    pathEl.style.strokeWidth = '4';
  }
  saveStrokeData();
}

function selectColor(color, el) {
  selectedColor = color;
  document.querySelectorAll('.color-swatch').forEach(s => s.classList.remove('selected'));
  if (el) el.classList.add('selected');
}

function updateAllLabels(color, val) {
  // Apply label to ALL kanji in family
  curFamily.forEach(d => {
    if (!strokeData[d.k]) strokeData[d.k] = {colors:{}, labels:{}};
    if (!strokeData[d.k].labels) strokeData[d.k].labels = {};
    strokeData[d.k].labels[color] = val;
  });
  saveStrokeData();
}

function clearKanjiAnnotation(char) {
  if (strokeData[char]) strokeData[char].colors = {};
  saveStrokeData();
  loadAnnotatorSVG(char);
  showToast(`Cleared colours for ${char}`);
}

function clearAllAnnotations() {
  curFamily.forEach(d => {
    if (strokeData[d.k]) strokeData[d.k].colors = {};
  });
  saveStrokeData();
  curFamily.forEach(d => loadAnnotatorSVG(d.k));
  showToast('All stroke colours cleared');
}

/* ── #6: Family highlight in Discover panel — handled there via sm-* ids ── */

init();
