/* ── Radicals page — radicals.js ── */


let radSort = 'freq';
let radGroup = 'none';
let radKanjiMode = 'strict';

const POSITION_LABELS = {
  hen:     { name: 'Hen 偏',     sub: 'Left-side radical' },
  tsukuri: { name: 'Tsukuri 旁', sub: 'Right-side radical' },
  kanmuri: { name: 'Kanmuri 冠', sub: 'Top radical' },
  ashi:    { name: 'Ashi 脚',    sub: 'Bottom radical' },
  tare:    { name: 'Tare 垂',    sub: 'Top-left draping radical' },
  nyou:    { name: 'Nyō 繞',     sub: 'Wraps bottom-left to right' },
  kamae:   { name: 'Kamae 構',   sub: 'Encloses the kanji' },
  hitori:  { name: 'Hitori 単独', sub: 'Stands alone / no fixed position' },
};
const POSITION_ORDER = ['hen','tsukuri','kanmuri','ashi','tare','nyou','kamae','hitori'];
let radSearchQuery = '';
let activeRadical = null;
let savedFamilies = [];
let assignedMap = {};

function init() {
  loadFamilies();
  restoreLevels();
  // Restore group-by preference
  const savedGroup = localStorage.getItem('kfb_rad_group');
  if (savedGroup === 'position') {
    radGroup = 'position';
    const lbl = document.getElementById('radGroupLabel');
    if (lbl) lbl.textContent = 'Group by: Position';
    document.querySelectorAll('#radGroupDrop .dd-item').forEach(i => {
      i.classList.toggle('active', i.dataset.group === 'position');
    });
  }
  // Restore kanji-panel mode preference (strict dictionary radical vs + related)
  const savedMode = localStorage.getItem('kfb_rad_kanji_mode');
  if (savedMode === 'both') {
    radKanjiMode = 'both';
    const mlbl = document.getElementById('radKanjiModeLabel');
    if (mlbl) mlbl.textContent = 'Show: Dictionary + related';
    document.querySelectorAll('#radKanjiModeDrop .dd-item').forEach(i => {
      i.classList.toggle('active', i.dataset.mode === 'both');
    });
  }
  // Handle jump from grid page popup
  const jump = localStorage.getItem('kfb_rad_jump');
  if (jump) {
    localStorage.removeItem('kfb_rad_jump');
    setTimeout(() => {
      openRadical(jump);
      // Scroll radical cell into view — scope to the known container so the
      // scroll never escapes to <html>/<body>, which are locked to
      // overflow:hidden for the page-zoom feature.
      const cell = document.querySelector(`.rad-cell[data-radical="${jump}"]`);
      const container = document.getElementById('radGrid');
      if (cell && container) {
        container.scrollTo({
          top: cell.offsetTop - (container.clientHeight - cell.clientHeight) / 2,
          behavior: 'smooth'
        });
      }
    }, 200);
  }
  document.querySelectorAll('.level-filters input').forEach(cb =>
    cb.addEventListener('change', () => {
      saveLevels();
      renderRadGrid();
      updateStats();
      // Refresh right panel if a radical is already open
      if (activeRadical) renderKanjiPanel(activeRadical);
    })
  );
  renderRadGrid();
  updateStats();
}

function loadFamilies() {
  try {
    savedFamilies = JSON.parse(localStorage.getItem('kfb_families') || '[]');
    assignedMap = {};
    savedFamilies.forEach(f => f.members.forEach(k => { assignedMap[k] = f.color || 'fc0'; }));
  } catch(e) { savedFamilies = []; assignedMap = {}; }
}

function selectedLevels() {
  return [...document.querySelectorAll('.level-filters input:checked')].map(x => parseInt(x.value));
}

/* Mirrors getSortedFamilies() from grid.js so the inspect popup's family
   list matches the Order chosen on the Kanji page. Read from localStorage
   since this page doesn't load grid.js and has no access to its in-memory
   state. Manual order isn't persisted cross-page (lives only in grid.js's
   memory), so it falls back to creation order here. */
function getSortedFamiliesForRadicals(list) {
  const order = localStorage.getItem('kfb_family_order') || 'created';
  const dir   = parseInt(localStorage.getItem('kfb_family_order_dir') || '1');
  const lvls  = selectedLevels();
  const levelCount = fam => fam.members.filter(k => {
    const d = KANJI_DATA.find(x => x.k === k);
    return d && lvls.includes(d.l);
  }).length;

  if (order === 'name') {
    return [...list].sort((a,b) => dir * (a.name||'').localeCompare(b.name||''));
  }
  if (order === 'count') {
    return [...list].sort((a,b) => dir * (levelCount(b) - levelCount(a)));
  }
  if (order === 'manual') {
    try {
      const manual = JSON.parse(localStorage.getItem('kfb_family_manual_order') || 'null');
      if (manual && manual.length) {
        const orderIdx = id => { const i = manual.indexOf(id); return i < 0 ? 999 : i; };
        return [...list].sort((a,b) => orderIdx(a.id) - orderIdx(b.id));
      }
    } catch(e) {}
    // No persisted manual order yet — fall back to creation order
  }
  // 'created' (default)
  return [...list].sort((a,b) => dir * ((a.createdAt||0) - (b.createdAt||0)));
}
function restoreLevels() {
  try {
    const s = JSON.parse(localStorage.getItem('kfb_levels') || 'null');
    if (s) document.querySelectorAll('.level-filters input').forEach(cb => {
      cb.checked = s.includes(parseInt(cb.value));
    });
  } catch(e) {}
}
function saveLevels() {
  localStorage.setItem('kfb_levels', JSON.stringify(selectedLevels()));
}

function updateStats() {
  const list = getFilteredSortedRadicals();
  // Count kanji in selected levels
  const lvls = selectedLevels();
  const kanjiCount = KANJI_DATA.filter(k => lvls.includes(k.l)).length;
  const el = document.getElementById('headerStats');
  if (el) el.textContent = `${list.length} radicals · ${kanjiCount} kanji`;
}

/* ── Sort ── */
function setRadSort(s, label, itemEl) {
  radSort = s;
  document.querySelectorAll('#radSortDrop .dd-item').forEach(i => i.classList.remove('active'));
  if (itemEl) itemEl.classList.add('active');
  const lbl = document.getElementById('radSortLabel');
  if (lbl) lbl.textContent = 'Sort: ' + label;
  document.getElementById('radSortDrop')?.classList.remove('open');
  renderRadGrid();
}

/* ── Kanji panel mode (strict dictionary radical vs + visually related) ── */
function setRadKanjiMode(mode, label, itemEl) {
  radKanjiMode = mode;
  document.querySelectorAll('#radKanjiModeDrop .dd-item').forEach(i => i.classList.remove('active'));
  if (itemEl) itemEl.classList.add('active');
  const lbl = document.getElementById('radKanjiModeLabel');
  if (lbl) lbl.textContent = 'Show: ' + label;
  document.getElementById('radKanjiModeDrop')?.classList.remove('open');
  localStorage.setItem('kfb_rad_kanji_mode', mode);
  // Refresh grid cell counts to reflect the new mode
  renderRadGrid();
  // Re-render the currently open kanji panel, if any
  if (activeRadical) renderKanjiPanel(activeRadical);
}

/* ── Group ── */
function setRadGroup(g, label, itemEl) {
  radGroup = g;
  document.querySelectorAll('#radGroupDrop .dd-item').forEach(i => i.classList.remove('active'));
  if (itemEl) itemEl.classList.add('active');
  const lbl = document.getElementById('radGroupLabel');
  if (lbl) lbl.textContent = 'Group by: ' + label;
  document.getElementById('radGroupDrop')?.classList.remove('open');
  localStorage.setItem('kfb_rad_group', g);
  renderRadGrid();
}

/* ── Search ── */
function runRadSearch(val) {
  radSearchQuery = val.trim().toLowerCase();
  const clearBtn = document.getElementById('radSearchClear');
  if (clearBtn) clearBtn.style.display = radSearchQuery ? '' : 'none';
  const input = document.getElementById('radSearch');
  if (input) input.parentElement.classList.toggle('has-query', !!radSearchQuery);
  renderRadGrid();
  updateStats();
}
function clearRadSearch() {
  radSearchQuery = '';
  const input   = document.getElementById('radSearch');
  const clearBtn = document.getElementById('radSearchClear');
  const hint     = document.getElementById('radSearchHint');
  if (input)    { input.value = ''; input.parentElement.classList.remove('has-query'); }
  if (clearBtn) clearBtn.style.display = 'none';
  if (hint)     hint.textContent = '';
  renderRadGrid();
  updateStats();
}

/* ── Filter + sort ── */
function getFilteredSortedRadicals() {
  const lvls = selectedLevels();

  let list = RADICAL_DATA.filter(r => {
    // Must have at least 1 kanji in selected levels
    const levelCount = lvls.reduce((s, l) => s + (r.l[l] || 0), 0);
    if (levelCount === 0) return false;
    // Search filter
    if (radSearchQuery && !r.n.toLowerCase().includes(radSearchQuery)) return false;
    return true;
  });

  // Sort
  if (radSort === 'count') {
    // Kanji count in SELECTED levels — re-sorts when levels change
    list = [...list].sort((a, b) => {
      const aC = lvls.reduce((s, l) => s + (a.l[l] || 0), 0);
      const bC = lvls.reduce((s, l) => s + (b.l[l] || 0), 0);
      return bC - aC;
    });
  } else if (radSort === 'strokes') {
    // Sort by the stroke count of the radical's own CJK character.
    // Uses a supplementary table for radical components not in the main kanji set.
    const STROKE_SUPPLEMENT = {"氵": 3, "亻": 2, "扌": 3, "艹": 3, "辶": 4, "夂": 3, "宀": 3, "刂": 2, "阝": 3, "儿": 2, "忄": 3, "灬": 4, "冫": 2, "几": 2, "亠": 2, "廾": 3, "冖": 2, "囗": 3, "彳": 3, "廿": 3, "丨": 1, "亅": 1, "乙": 1, "丶": 1, "爿": 4, "攴": 4, "臣": 6, "示": 5, "衤": 6, "罒": 5, "爫": 4, "肀": 6, "釆": 7, "飠": 8, "隹": 8, "鬼": 10, "頁": 9, "饣": 3, "骨": 10, "髟": 10, "魚": 11, "鳥": 11, "車": 7, "金": 8, "食": 9, "音": 9, "田": 5, "貝": 7, "言": 7, "見": 7, "角": 7};
    const radCharStrokes = r => {
      const ch = r.c;
      if (!ch) return 999;
      // Check supplement first (radical components)
      if (STROKE_SUPPLEMENT[ch]) return STROKE_SUPPLEMENT[ch];
      // Fall back to KANJI_DATA stroke count for the char
      const d = KANJI_DATA.find(k => k.k === ch);
      return d?.s || 999;
    };
    list = [...list].sort((a, b) => radCharStrokes(a) - radCharStrokes(b));
  } else if (radSort === 'alpha') {
    list = [...list].sort((a, b) => a.n.localeCompare(b.n));
  }

  return list;
}

/* ── Render radical grid ── */
function buildRadCell(r, lvls) {
  const ch = r.c || '';
  let levelCount = lvls.reduce((s, l) => s + (r.l[l] || 0), 0);

  // In "Dictionary + related" mode, add visually-related kanji (component match,
  // not already counted as the primary dictionary radical) to the badge count.
  if (radKanjiMode === 'both' && ch) {
    const strictChars = new Set(KANJI_DATA.filter(k => (k.r||[]).includes(r.n)).map(k => k.k));
    const relatedCount = KANJI_DATA.filter(k =>
      lvls.includes(k.l) && !strictChars.has(k.k) && (k.comp||[]).includes(ch)
    ).length;
    levelCount += relatedCount;
  }

  const cell = document.createElement('div');
  cell.className = 'rad-cell' + (!ch ? ' no-char' : '') + (activeRadical === r.n ? ' active' : '');
  if (radSearchQuery && r.n.toLowerCase().includes(radSearchQuery)) cell.classList.add('search-match');
  cell.dataset.radical = r.n;

  if (ch) {
    cell.innerHTML = `
      <span class="rad-cell-char">${ch}</span>
      <span class="rad-cell-name">${r.n}</span>
      <span class="rad-cell-count">${levelCount}</span>`;
  } else {
    cell.innerHTML = `
      <span class="rad-cell-nochar">${r.n}</span>
      <span class="rad-cell-count">${levelCount}</span>`;
  }

  cell.addEventListener('click', () => openRadical(r.n));
  cell.addEventListener('touchend', e => { e.preventDefault(); openRadical(r.n); }, {passive: false});
  return cell;
}

function renderRadGrid() {
  const grid = document.getElementById('radGrid');
  grid.innerHTML = '';
  grid.classList.toggle('grouped', radGroup === 'position');
  const lvls = selectedLevels();
  const list = getFilteredSortedRadicals();

  if (radGroup === 'position') {
    POSITION_ORDER.forEach(posKey => {
      const group = list.filter(r => (r.pos || 'hitori') === posKey);
      if (!group.length) return;
      const info = POSITION_LABELS[posKey];
      const sep = document.createElement('div');
      sep.className = 'rad-group-sep';
      sep.innerHTML = `
        <span class="rad-group-name">${info.name}</span>
        <span class="rad-group-sub">${info.sub}</span>
        <span class="rad-group-count">${group.length}</span>`;
      grid.appendChild(sep);
      const wrap = document.createElement('div');
      wrap.className = 'rad-group-cells';
      group.forEach(r => wrap.appendChild(buildRadCell(r, lvls)));
      grid.appendChild(wrap);
    });
  } else {
    list.forEach(r => grid.appendChild(buildRadCell(r, lvls)));
  }

  // Update search hint
  const hint = document.getElementById('radSearchHint');
  if (hint) hint.textContent = radSearchQuery ? `${list.length} result${list.length === 1 ? '' : 's'}` : '';

  updateStats();
}

/* ── Open radical panel ── */
function openRadical(radicalName) {
  if (activeRadical === radicalName) {
    activeRadical = null;
    document.querySelectorAll('.rad-cell').forEach(c => c.classList.remove('active'));
    resetPanel();
    return;
  }
  activeRadical = radicalName;
  document.querySelectorAll('.rad-cell').forEach(c => {
    c.classList.toggle('active', c.dataset.radical === radicalName);
  });
  renderKanjiPanel(radicalName);
}

function resetPanel() {
  document.getElementById('radKanjiPanel').innerHTML = `
    <div class="rkp-placeholder">
      <div class="rkp-placeholder-icon">部</div>
      <div class="rkp-placeholder-text">Click a radical to see its kanji</div>
    </div>`;
}

function buildKanjiCardsHTML(kanjiList) {
  let html = '';
  [5, 4, 3, 2, 1].forEach(lvl => {
    const group = kanjiList.filter(k => k.l === lvl);
    if (!group.length) return;
    html += `<div class="rkp-level-group">
      <div class="rkp-level-label">N${lvl}</div>
      <div class="rkp-kanji-grid">`;
    group.forEach(k => {
      const meaning  = (k.m || []).slice(0, 2).join(' · ') || '—';
      const inFamily = assignedMap[k.k];
      const dot = inFamily
        ? `<span class="rkp-family-dot" style="background:var(--${inFamily}b)"></span>`
        : '';
      html += `<div class="rkp-kanji-card${inFamily ? ' in-family' : ''}"
        onclick="openKanjiPopup('${k.k}')"
        title="${k.k} — ${meaning}">
        ${dot}
        <span class="rkp-kanji-char">${k.k}</span>
        <span class="rkp-kanji-meaning">${meaning}</span>
      </div>`;
    });
    html += `</div></div>`;
  });
  return html;
}

function renderKanjiPanel(radicalName) {
  const panel = document.getElementById('radKanjiPanel');
  const radEntry = RADICAL_DATA.find(r => r.n === radicalName);
  const ch    = (radEntry && radEntry.c) || '';
  const lvls  = selectedLevels();

  // Strict: this radical is the kanji's single dictionary-assigned radical
  const allKanji   = KANJI_DATA.filter(k => (k.r || []).includes(radicalName));
  const levelKanji = allKanji.filter(k => lvls.includes(k.l));
  const totalCount = allKanji.length;
  const levelCount = levelKanji.length;

  // Visually related: this radical's character appears as a component,
  // but it is NOT the kanji's primary dictionary radical
  // (only computed when the user has opted into "Dictionary + related" mode)
  let relatedLevelKanji = [];
  if (radKanjiMode === 'both' && ch) {
    const strictChars = new Set(allKanji.map(k => k.k));
    const relatedKanji = KANJI_DATA.filter(k => !strictChars.has(k.k) && (k.comp || []).includes(ch));
    relatedLevelKanji = relatedKanji.filter(k => lvls.includes(k.l));
  }

  let html = `<div class="rkp-header">`;
  if (ch) html += `<div class="rkp-char">${ch}</div>`;
  html += `<div class="rkp-info">
    <div class="rkp-name">${radicalName}</div>
    <div class="rkp-sub">${levelCount} kanji in selected levels · ${totalCount} total across all levels</div>
    ${!ch ? '<span class="rkp-nochar-badge">No CJK character — WaniKani mnemonic radical</span>' : ''}
  </div></div>`;

  html += `<div class="rkp-body">`;

  if (levelKanji.length === 0) {
    html += `<div style="padding:20px;color:var(--ink-soft);font-style:italic">No kanji with this radical in the selected JLPT levels.</div>`;
  } else {
    html += buildKanjiCardsHTML(levelKanji);
  }

  if (radKanjiMode === 'both' && relatedLevelKanji.length) {
    html += `<div class="rkp-related-toggle" onclick="this.classList.toggle('open');this.nextElementSibling.classList.toggle('open')">
      <span class="rkp-related-arrow">▸</span>
      Visually related kanji (${relatedLevelKanji.length}) — contain ${ch} but filed under a different dictionary radical
    </div>
    <div class="rkp-related-body">${buildKanjiCardsHTML(relatedLevelKanji)}</div>`;
  }

  html += `</div>`;
  panel.innerHTML = html;
}

/* ── Kanji inspect popup (same as grid page, minus family actions) ── */
let inspectedChar = null;

function openKanjiPopup(char) {
  openInspect(char);
}

function openInspect(char) {
  inspectedChar = char;
  const data = KANJI_DATA.find(k => k.k === char);
  if (!data) return;

  const enriched = (typeof KANJI_MEANINGS !== 'undefined' && KANJI_MEANINGS[char]) || data.m || [];
  document.getElementById('inspectKanji').textContent = char;
  document.getElementById('inspectMeaning').textContent = enriched[0] || '—';
  document.getElementById('inspectReadings').innerHTML = '';
  document.getElementById('inspectMeta').innerHTML =
    `<span class="meta-pill level">N${data.l}</span>` +
    (data.s ? `<span class="meta-pill">${data.s} strokes</span>` : '');

  // All meanings
  const allMEl = document.getElementById('inspectAllMeanings');
  if (enriched.length > 1) {
    allMEl.innerHTML = enriched.map(m => `<span class="inspect-meaning-tag">${m}</span>`).join('');
    document.getElementById('inspectAllMeaningsSection').style.display = '';
  } else {
    document.getElementById('inspectAllMeaningsSection').style.display = 'none';
  }

  // Full readings
  const allOn  = (data.on||[]).join('、') || '—';
  const allKun = (data.kun||[]).join('、') || '—';
  document.getElementById('inspectAllReadings').innerHTML =
    `<div class="inspect-reading-row"><span class="irr-label">音読み</span><span class="irr-value">${allOn}</span></div>` +
    `<div class="inspect-reading-row"><span class="irr-label">訓読み</span><span class="irr-value">${allKun}</span></div>`;

  // Radicals: primary dictionary radical, plus any other visual components
  // that are themselves recognized radicals (data.comp).
  const primaryRadicals = data.r || [];
  const allComponentChars = data.comp || [];
  // Map component characters -> their radical name(s), excluding the primary one
  const primarySet = new Set(primaryRadicals);
  const extraComponents = allComponentChars
    .map(c => RADICAL_DATA.find(rd => rd.c === c))
    .filter(rd => rd && !primarySet.has(rd.n));

  const radEl = document.getElementById('inspectRadicals');
  let radHTML = '';

  primaryRadicals.forEach(r => {
    const ch = (RADICAL_DATA.find(rd => rd.n === r) || {}).c || '';
    const sibCount = KANJI_DATA.filter(k => k.k !== char && (k.r||[]).includes(r)).length;
    radHTML += `<div class="inspect-radical-chip primary" onclick="openRadical('${r}');closeInspectBtn()" title="Dictionary radical">` +
      (ch ? `<span class="irad-char">${ch}</span>` : '') +
      `<span class="irad-name">${r}</span>` +
      `<span class="irad-count">${sibCount}</span>` +
      `</div>`;
  });

  extraComponents.forEach(rd => {
    const sibCount = KANJI_DATA.filter(k => k.k !== char && (k.comp||[]).includes(rd.c)).length;
    radHTML += `<div class="inspect-radical-chip" onclick="openRadical('${rd.n}');closeInspectBtn()" title="Visual component">` +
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

  // Examples
  const examples = (typeof KANJI_EXAMPLES !== 'undefined' && KANJI_EXAMPLES[char]) || [];
  const exEl = document.getElementById('inspectExamples');
  if (examples.length) {
    exEl.innerHTML = examples.map(([reading, word, meaning]) =>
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

  // Related kanji
  const rs = new Set(primaryRadicals);
  const related = KANJI_DATA
    .filter(k => k.k !== char && (k.r||[]).some(r => rs.has(r)))
    .map(k => ({ k, shared: (k.r||[]).filter(r => rs.has(r)) }))
    .sort((a,b) => b.shared.length - a.shared.length)
    .slice(0, 18);
  const relEl = document.getElementById('inspectRelated');
  relEl.innerHTML = '';
  related.forEach(({k, shared}) => {
    const chip = document.createElement('div');
    chip.className = 'inspect-rel-chip';
    chip.innerHTML = `<span class="irc-k">${k.k}</span><span class="irc-m">${(k.m||['?'])[0]}</span><span class="irc-shared">${shared.join('·')}</span>`;
    chip.onclick = () => openInspect(k.k);
    relEl.appendChild(chip);
  });

  // Family buttons — apply the same Order preference set on the Kanji page
  // (persisted to localStorage, since this page doesn't load grid.js)
  const famRow = document.getElementById('inspectFamilyRow');
  if (famRow) {
    famRow.innerHTML = '';
    if (savedFamilies.length) {
      const orderedFamilies = getSortedFamiliesForRadicals(savedFamilies);
      const indexOf = f => savedFamilies.indexOf(f);
      const current = orderedFamilies.filter(f=>f.members.includes(char)).map(f=>({f,i:indexOf(f)}));
      const others  = orderedFamilies.filter(f=>!f.members.includes(char)).map(f=>({f,i:indexOf(f)}));

      function makeBtn({f,i}, alreadyIn) {
        const btn = document.createElement('button');
        btn.className = 'inspect-family-btn ' + (f.color||'fc0') + (alreadyIn?' already-member':'');
        const preview = f.members.slice(0,5).join(' ');
        const name = f.name || ('Family '+(i+1));
        const tick = alreadyIn ? '\u2713 ' : '';
        btn.innerHTML = '<span class="ifb-name">'+tick+name+'</span><span class="ifb-preview">'+preview+'</span>';
        btn.title = alreadyIn ? (char+' is already in this family') : ('Add '+char+' to '+name);
        if (!alreadyIn) btn.onclick = () => addToFamilyFromRadicals(i, char);
        else btn.style.cursor = 'default';
        return btn;
      }

      if (current.length) {
        const lbl = document.createElement('div');
        lbl.style.cssText = 'font-size:9px;font-weight:700;letter-spacing:.02em;color:var(--accent);margin-bottom:5px;margin-top:10px';
        lbl.textContent = 'Current family';
        famRow.appendChild(lbl);
        current.forEach(item => famRow.appendChild(makeBtn(item, true)));
      }
      if (others.length) {
        const sep = document.createElement('div');
        sep.style.cssText = 'height:1px;background:var(--border);margin:'+(current.length?'10px':'0')+' 0 8px';
        famRow.appendChild(sep);
        const lbl = document.createElement('div');
        lbl.style.cssText = 'font-size:9px;font-weight:700;letter-spacing:.02em;color:var(--ink-soft);margin-bottom:5px';
        lbl.textContent = 'Add to family';
        famRow.appendChild(lbl);
        others.forEach(item => famRow.appendChild(makeBtn(item, false)));
      }
    }
  }

  document.getElementById('inspectOverlay').classList.add('open');
}

function addToFamilyFromRadicals(familyIdx, char) {
  const f = savedFamilies[familyIdx];
  if (!f) return;
  if (f.members.includes(char)) { showToast(char+' already in this family'); return; }
  savedFamilies.forEach(sf => { if (sf.id !== f.id) sf.members = sf.members.filter(c => c !== char); });
  f.members.push(char);
  assignedMap[char] = f.color || 'fc0';
  localStorage.setItem('kfb_families', JSON.stringify(savedFamilies));
  showToast(char+' added to '+(f.name||'family'));
  // Re-open to refresh ✓ state
  openInspect(char);
  // Refresh kanji panel dots
  if (activeRadical) renderKanjiPanel(activeRadical);
}

function closeInspect(e) {
  if (e.target.id === 'inspectOverlay') closeInspectBtn();
}
function closeInspectBtn() {
  document.getElementById('inspectOverlay').classList.remove('open');
}

init();
