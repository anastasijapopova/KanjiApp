/* ── mindmap.js — infinite kanji mindmap board ──
   Single persistent board: kanji "nodes" (and multi-kanji "word" nodes —
   see the Words tab of the add panel) placed freely on a pan/zoom canvas,
   connected with plain lines. Clicking a node (without dragging it) opens
   the same inspect popup used on the Kanji/Radicals pages (kanji nodes),
   or a quick reading/meaning toast (word nodes — see openWordInspect()).

   Coordinate model:
   - Node x/y are stored in "world" units — plain, untransformed CSS px
     local to #mmWorld. #mmWorld itself carries
     `transform: translate(camX,camY) scale(camZoom)`, so panning/zooming
     the board is just changing that one transform; node/edge positions
     never need to be rewritten for pan or zoom, only re-read after a
     drag.
   - Converting a real mouse/pointer client position into that world space
     needs TWO corrections, not one: divide by camZoom (this board's own
     zoom) AND by getZoomFactor() (the app's page-zoom, Settings > Page
     zoom). clientX/clientY and getBoundingClientRect() are always real,
     post-page-zoom screen px — but camX/camY/node x-y live one level
     "inside" that, in the unscaled CSS px space of the transformed <html>
     subtree (the same transform that makes <html> the containing block
     for position:fixed popups elsewhere in the app). Skipping the
     getZoomFactor() division here was a real bug (fixed Aug 2026): at any
     page zoom other than 100% the marquee, node drag, panning, and the
     connector line would all progressively drift away from the cursor.
     clientToWorld(), setupViewportPanZoom(), and setupNodeDrag() all
     apply both corrections now.
*/

const MM_STORAGE_KEY = 'kfb_mindmap';
const MM_VIEW_KEY    = 'kfb_mindmap_view';
const FAMILY_STORAGE_KEY = 'kfb_families'; // same key grid.js/radicals.js use
const FAMILY_COLORS = ['fc0','fc1','fc2','fc3','fc4','fc5','fc6','fc7','fc8','fc9','fc10','fc11','fc12','fc13','fc14','fc15','fc16','fc17','fc18','fc19'];

// Word dictionary for the "Words" tab of the add panel: every example word
// already bundled in KANJI_EXAMPLES (keyed by kanji) plus the curated list
// in word_data.js (WORD_DATA_EXTRA), deduped by the word itself (examples
// win on a collision — same tuple shape, so it doesn't matter which) and
// filtered to 2+ characters — a 1-character "word" is just that kanji,
// which already has its own place on the Kanji tab. This is what lets
// someone drop a single node like 今日 or 昨日 onto the board instead of
// only ever placing lone kanji.
const WORD_DATA = (function () {
  const map = new Map();
  const addAll = list => list.forEach(([reading, word, meaning]) => {
    if (word && word.length >= 2 && !map.has(word)) map.set(word, { word, reading, meaning });
  });
  if (typeof KANJI_EXAMPLES !== 'undefined') {
    Object.keys(KANJI_EXAMPLES).forEach(k => addAll(KANJI_EXAMPLES[k]));
  }
  if (typeof WORD_DATA_EXTRA !== 'undefined') addAll(WORD_DATA_EXTRA);
  return Array.from(map.values()).sort((a, b) => a.word.length - b.word.length || a.word.localeCompare(b.word));
})();

let mmNodes = [];      // {id, char, x, y} for a kanji node, plus {type:'word', reading, meaning} for a word node
let mmEdges = [];      // {id, a, b}  a/b = node ids
let mmNextId = 1;
let mmAddMode = 'kanji'; // 'kanji' | 'word' — which tab of the add panel is active

let savedFamilies = []; // shared across pages via localStorage
let inspectedChar = null;

let camX = 0, camY = 0, camZoom = 1;

// Multi-select: shift-click a node to toggle it in/out, or shift-drag on
// empty canvas to marquee-select. Dragging any selected node then moves
// the whole group together. A plain click/drag (no shift) always acts on
// just the one node it started on and clears any standing selection.
let selectedNodeIds = new Set();

/* ── Persistence ── */
function loadBoard() {
  try {
    const raw = JSON.parse(localStorage.getItem(MM_STORAGE_KEY) || 'null');
    if (raw) { mmNodes = raw.nodes || []; mmEdges = raw.edges || []; }
  } catch (e) {}
  const maxId = Math.max(0, ...mmNodes.map(n => n.id || 0), ...mmEdges.map(e => e.id || 0));
  mmNextId = maxId + 1;
}
function saveBoard() {
  localStorage.setItem(MM_STORAGE_KEY, JSON.stringify({ nodes: mmNodes, edges: mmEdges }));
}
function loadView() {
  try {
    const v = JSON.parse(localStorage.getItem(MM_VIEW_KEY) || 'null');
    if (v) { camX = v.x || 0; camY = v.y || 0; camZoom = v.zoom || 1; }
  } catch (e) {}
}
function saveView() {
  localStorage.setItem(MM_VIEW_KEY, JSON.stringify({ x: camX, y: camY, zoom: camZoom }));
}
function loadFamilies() {
  try { savedFamilies = JSON.parse(localStorage.getItem(FAMILY_STORAGE_KEY) || '[]'); }
  catch (e) { savedFamilies = []; }
}
function persistSaved() { localStorage.setItem(FAMILY_STORAGE_KEY, JSON.stringify(savedFamilies)); }
function autoSave() { persistSaved(); }

function clearBoard() {
  mmNodes = []; mmEdges = [];
  saveBoard();
  renderBoard();
  updateStats();
  showToast('Board cleared');
}

/* ── Camera ── */
function applyCamera() {
  document.getElementById('mmWorld').style.transform = `translate(${camX}px, ${camY}px) scale(${camZoom})`;
  const readout = document.getElementById('mmZoomReadout');
  if (readout) readout.textContent = Math.round(camZoom * 100) + '%';
}
function resetView() {
  camX = 0; camY = 0; camZoom = 1;
  applyCamera();
  saveView();
}
function clientToWorld(clientX, clientY) {
  const rect = document.getElementById('mmViewport').getBoundingClientRect();
  // getBoundingClientRect()/clientX/clientY are all in real, post-page-zoom
  // screen px. camX/camY/node x-y live one level "inside" that — in the
  // unscaled CSS px space of the transformed <html> subtree — so a screen
  // delta must be divided by the page-zoom factor before it can be mixed
  // with camX/camY, on top of dividing by the board's own camZoom.
  const z = getZoomFactor();
  const lx = (clientX - rect.left) / z, ly = (clientY - rect.top) / z;
  return { x: (lx - camX) / camZoom, y: (ly - camY) / camZoom };
}

function setupViewportPanZoom() {
  const vp = document.getElementById('mmViewport');
  // Plain drag on empty canvas pans, as before. Shift-drag on empty canvas
  // draws a marquee to select every node whose centre falls inside it. A
  // plain click (no drag) on empty canvas clears the current selection.
  let mode = null; // 'pan' | 'marquee'
  let startClientX = 0, startClientY = 0, startCamX = 0, startCamY = 0, moved = false;
  let marqueeEl = null, marqueeStartLocal = null;

  vp.addEventListener('pointerdown', e => {
    if (e.target.closest('.mm-node')) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    vp.setPointerCapture(e.pointerId);
    startClientX = e.clientX; startClientY = e.clientY;
    moved = false;
    if (e.shiftKey) {
      mode = 'marquee';
      const rect = vp.getBoundingClientRect();
      // Divide by the page-zoom factor: rect/clientX are real screen px,
      // but the marquee div is positioned with plain CSS left/top *inside*
      // the transformed <html> subtree, so its values need to be in that
      // subtree's unscaled px space (same space camX/camY/node x-y use) —
      // otherwise the browser's own zoom scaling gets applied a second time.
      const z = getZoomFactor();
      marqueeStartLocal = { x: (e.clientX - rect.left) / z, y: (e.clientY - rect.top) / z };
      marqueeEl = document.createElement('div');
      marqueeEl.className = 'mm-marquee';
      marqueeEl.style.left = marqueeStartLocal.x + 'px';
      marqueeEl.style.top = marqueeStartLocal.y + 'px';
      marqueeEl.style.width = '0px';
      marqueeEl.style.height = '0px';
      vp.appendChild(marqueeEl);
    } else {
      mode = 'pan';
      startCamX = camX; startCamY = camY;
      vp.classList.add('panning');
    }
  });
  vp.addEventListener('pointermove', e => {
    if (!mode) return;
    const z = getZoomFactor();
    const dx = (e.clientX - startClientX) / z, dy = (e.clientY - startClientY) / z;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) moved = true;
    if (mode === 'pan') {
      camX = startCamX + dx;
      camY = startCamY + dy;
      applyCamera();
    } else if (mode === 'marquee' && marqueeEl) {
      const rect = vp.getBoundingClientRect();
      const curX = (e.clientX - rect.left) / z, curY = (e.clientY - rect.top) / z;
      const left = Math.min(marqueeStartLocal.x, curX), top = Math.min(marqueeStartLocal.y, curY);
      marqueeEl.style.left = left + 'px';
      marqueeEl.style.top = top + 'px';
      marqueeEl.style.width = Math.abs(curX - marqueeStartLocal.x) + 'px';
      marqueeEl.style.height = Math.abs(curY - marqueeStartLocal.y) + 'px';
    }
  });
  function endInteraction(e) {
    if (!mode) return;
    if (mode === 'pan') {
      vp.classList.remove('panning');
      if (!moved) clearSelection(); // plain click on empty canvas deselects
      saveView();
    } else if (mode === 'marquee' && marqueeEl) {
      if (moved) {
        // marqueeEl's own left/top/width/height were already computed in
        // the unscaled subtree's px space above, so they can be combined
        // with camX/camY/camZoom directly — no further page-zoom division.
        const left = parseFloat(marqueeEl.style.left), top = parseFloat(marqueeEl.style.top);
        const width = parseFloat(marqueeEl.style.width), height = parseFloat(marqueeEl.style.height);
        const p1 = { x: (left - camX) / camZoom, y: (top - camY) / camZoom };
        const p2 = { x: (left + width - camX) / camZoom, y: (top + height - camY) / camZoom };
        const minX = Math.min(p1.x, p2.x), maxX = Math.max(p1.x, p2.x);
        const minY = Math.min(p1.y, p2.y), maxY = Math.max(p1.y, p2.y);
        const picked = mmNodes.filter(n => n.x >= minX && n.x <= maxX && n.y >= minY && n.y <= maxY);
        selectNodes(picked.map(n => n.id));
      } else {
        clearSelection();
      }
      marqueeEl.remove();
      marqueeEl = null;
    }
    mode = null;
    try { vp.releasePointerCapture(e.pointerId); } catch (err) {}
  }
  vp.addEventListener('pointerup', endInteraction);
  vp.addEventListener('pointercancel', endInteraction);

  vp.addEventListener('wheel', e => {
    e.preventDefault();
    const rect = vp.getBoundingClientRect();
    const z = getZoomFactor();
    const lx = (e.clientX - rect.left) / z, ly = (e.clientY - rect.top) / z;
    const worldX = (lx - camX) / camZoom, worldY = (ly - camY) / camZoom;
    const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
    const newZoom = Math.max(0.25, Math.min(2.5, camZoom * factor));
    camX = lx - worldX * newZoom;
    camY = ly - worldY * newZoom;
    camZoom = newZoom;
    applyCamera();
    saveView();
  }, { passive: false });

  // Drop target for kanji/words dragged in from the add-panel. Drag payloads
  // are JSON so a single drop handler can tell a kanji card from a word card
  // apart (see buildResultCard / buildWordResultCard).
  vp.addEventListener('dragover', e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
  vp.addEventListener('drop', e => {
    e.preventDefault();
    const raw = e.dataTransfer.getData('text/plain');
    if (!raw) return;
    let payload;
    try { payload = JSON.parse(raw); } catch (err) { payload = { type: 'kanji', char: raw }; }
    const p = clientToWorld(e.clientX, e.clientY);
    if (payload.type === 'word') addWordNode(payload.word, payload.reading, payload.meaning, p.x, p.y);
    else if (payload.char) addNode(payload.char, p.x, p.y);
  });
}

/* ── Board rendering ── */
function renderBoard() {
  const layer = document.getElementById('mmNodesLayer');
  layer.innerHTML = '';
  mmNodes.forEach(n => layer.appendChild(buildNodeEl(n)));
  renderEdges();
  document.getElementById('mmEmptyHint').style.display = mmNodes.length ? 'none' : '';
}

function familyFor(char) {
  return savedFamilies.find(f => f.members.includes(char));
}

function buildNodeEl(n) {
  const isWord = n.type === 'word';
  // Family membership only applies to single kanji (families are built from
  // KANJI_DATA characters) — a word node like 今日 has no family of its own,
  // so it never gets the colour dot a kanji node gets.
  const fam = isWord ? null : familyFor(n.char);
  const meaning = isWord
    ? (n.meaning || '?')
    : (((KANJI_DATA.find(k => k.k === n.char) || {}).m || [])[0] || '?');
  const el = document.createElement('div');
  el.className = 'mm-node' + (isWord ? ' mm-node-word' : '') + (fam ? ' ' + fam.color : '') + (selectedNodeIds.has(n.id) ? ' selected' : '');
  el.dataset.id = n.id;
  el.style.left = n.x + 'px';
  el.style.top = n.y + 'px';
  el.innerHTML =
    '<button class="mn-del" title="Remove from board">✕</button>' +
    (fam ? '<span class="mn-fam-dot" title="' + (fam.name || 'In a family') + '"></span>' : '') +
    '<span class="mn-kanji' + (isWord ? ' mn-word' : '') + '">' + n.char + '</span>' +
    (isWord && n.reading ? '<span class="mn-reading">' + n.reading + '</span>' : '') +
    '<span class="mn-meaning">' + meaning + '</span>' +
    '<div class="mn-handle" title="Drag to connect to another kanji or word"></div>';
  el.querySelector('.mn-del').addEventListener('click', e => { e.stopPropagation(); removeNode(n.id); });
  setupNodeDrag(el, n);
  setupHandleDrag(el, n);
  return el;
}

function setupNodeDrag(el, node) {
  let startClientX = 0, startClientY = 0, startX = 0, startY = 0;
  let dragging = false, moved = false, isShiftDown = false, groupStart = null;

  el.addEventListener('pointerdown', e => {
    if (e.target.closest('.mn-del') || e.target.closest('.mn-handle')) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();
    el.setPointerCapture(e.pointerId);
    isShiftDown = e.shiftKey;
    startClientX = e.clientX; startClientY = e.clientY;
    startX = node.x; startY = node.y;
    dragging = !isShiftDown; // shift-click is a pure selection toggle, never a reposition
    moved = false;
    groupStart = null;
  });
  el.addEventListener('pointermove', e => {
    if (!dragging) return;
    // e.clientX/Y deltas are real, post-page-zoom screen px; dividing by
    // camZoom alone converts board-zoom but not page-zoom, so a node would
    // drift away from the cursor whenever Settings > Page zoom isn't 100%.
    const z = getZoomFactor();
    const dx = (e.clientX - startClientX) / (camZoom * z);
    const dy = (e.clientY - startClientY) / (camZoom * z);
    if (!moved && (Math.abs(dx) > 3 || Math.abs(dy) > 3)) {
      moved = true;
      el.classList.add('dragging');
      // Dragging a node that's part of an active multi-selection moves the
      // whole group together, preserving each node's offset from this one.
      if (selectedNodeIds.has(node.id) && selectedNodeIds.size > 1) {
        groupStart = new Map();
        selectedNodeIds.forEach(id => {
          const n = mmNodes.find(x => x.id === id);
          const nEl = getNodeEl(id);
          if (n && nEl) groupStart.set(id, { x: n.x, y: n.y, el: nEl });
        });
      }
    }
    if (!moved) return;
    if (groupStart) {
      groupStart.forEach((start, id) => {
        const n = mmNodes.find(x => x.id === id);
        if (!n) return;
        n.x = start.x + dx; n.y = start.y + dy;
        start.el.style.left = n.x + 'px'; start.el.style.top = n.y + 'px';
        updateEdgesForNode(id);
      });
    } else {
      node.x = startX + dx; node.y = startY + dy;
      el.style.left = node.x + 'px'; el.style.top = node.y + 'px';
      updateEdgesForNode(node.id);
    }
  });
  function finish(e) {
    try { el.releasePointerCapture(e.pointerId); } catch (err) {}
    if (isShiftDown) {
      isShiftDown = false;
      dragging = false;
      toggleNodeSelected(node.id);
      return;
    }
    if (!dragging) return;
    dragging = false;
    el.classList.remove('dragging');
    if (moved) {
      saveBoard();
    } else {
      if (selectedNodeIds.size) clearSelection();
      if (node.type === 'word') openWordInspect(node); else openInspect(node.char);
    }
    groupStart = null;
  }
  el.addEventListener('pointerup', finish);
  el.addEventListener('pointercancel', e => {
    try { el.releasePointerCapture(e.pointerId); } catch (err) {}
    dragging = false; isShiftDown = false; groupStart = null;
    el.classList.remove('dragging');
  });
}

/* ── Multi-select ── */
function getNodeEl(id) {
  return document.querySelector('.mm-node[data-id="' + id + '"]');
}
function toggleNodeSelected(id) {
  if (selectedNodeIds.has(id)) selectedNodeIds.delete(id);
  else selectedNodeIds.add(id);
  const el = getNodeEl(id);
  if (el) el.classList.toggle('selected', selectedNodeIds.has(id));
}
function selectNodes(ids) {
  clearSelection();
  ids.forEach(id => {
    selectedNodeIds.add(id);
    const el = getNodeEl(id);
    if (el) el.classList.add('selected');
  });
  if (ids.length) showToast(ids.length + ' kanji selected');
}
function clearSelection() {
  if (!selectedNodeIds.size) return;
  selectedNodeIds.forEach(id => { const el = getNodeEl(id); if (el) el.classList.remove('selected'); });
  selectedNodeIds.clear();
}
function deleteSelectedNodes() {
  if (!selectedNodeIds.size) return;
  const ids = new Set(selectedNodeIds);
  mmNodes = mmNodes.filter(n => !ids.has(n.id));
  mmEdges = mmEdges.filter(e => !ids.has(e.a) && !ids.has(e.b));
  selectedNodeIds.clear();
  saveBoard();
  renderBoard();
  updateStats();
  renderAddResults(document.getElementById('mmSearchInput')?.value || '');
  showToast(ids.size + ' kanji removed');
}

function setupHandleDrag(el, node) {
  const handle = el.querySelector('.mn-handle');
  handle.addEventListener('pointerdown', e => {
    e.stopPropagation();
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    handle.setPointerCapture(e.pointerId);
    const viewport = document.getElementById('mmViewport');
    viewport.classList.add('connecting');
    const svg = document.getElementById('mmEdgesSvg');
    const temp = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    temp.setAttribute('class', 'mm-temp-edge');
    temp.setAttribute('x1', node.x); temp.setAttribute('y1', node.y);
    temp.setAttribute('x2', node.x); temp.setAttribute('y2', node.y);
    svg.appendChild(temp);
    let targetEl = null;

    function onMove(ev) {
      const p = clientToWorld(ev.clientX, ev.clientY);
      temp.setAttribute('x2', p.x); temp.setAttribute('y2', p.y);
      const under = document.elementFromPoint(ev.clientX, ev.clientY);
      const overEl = under ? under.closest('.mm-node') : null;
      if (targetEl && targetEl !== overEl) targetEl.classList.remove('connect-target');
      if (overEl && overEl !== el) { overEl.classList.add('connect-target'); targetEl = overEl; }
      else targetEl = null;
    }
    function onUp(ev) {
      try { handle.releasePointerCapture(ev.pointerId); } catch (err) {}
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onUp);
      viewport.classList.remove('connecting');
      temp.remove();
      if (targetEl) {
        targetEl.classList.remove('connect-target');
        addEdge(node.id, Number(targetEl.dataset.id));
      }
    }
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
  });
}

function removeNode(id) {
  mmNodes = mmNodes.filter(n => n.id !== id);
  mmEdges = mmEdges.filter(e => e.a !== id && e.b !== id);
  selectedNodeIds.delete(id);
  saveBoard();
  renderBoard();
  updateStats();
  renderAddResults(document.getElementById('mmSearchInput')?.value || '');
}

/* ── Edges ──
   Edges are cubic-bezier paths, not straight lines, so that a node with
   several connections (e.g. one kanji linked to 7 words) reads as a single
   shared stem that splits apart near each destination, instead of N
   straight lines all radiating from the same point. See edgeTrunkPoint()
   for how the bundling point is chosen and why it degrades gracefully
   (never looks worse than a plain straight line) when a node's neighbours
   don't share a common direction. */

// The point a specific edge (nodeId -> towardId) is pulled toward before
// diverging. Bundling is scoped to a DIRECTIONAL CLUSTER, not "all of this
// node's neighbours" — only neighbours whose direction from `node` is
// within EDGE_BUNDLE_ANGLE of this particular edge's own direction count
// toward the shared point; the trunk is their average direction, projected
// out by a fraction of their average distance. Without this restriction, a
// node with several differently-directioned connections would drag EVERY
// edge toward one compromise direction — most visibly wrong for a case
// like two nodes placed exactly opposite each other through a shared hub
// (a straight three-in-a-row line): with no other connections its own
// direction and the group direction are the same, so it stays straight,
// but the moment that hub also connects to something in a third, unrelated
// direction, the old whole-node average would bend BOTH sides of that
// straight line toward the newcomer even though neither is actually
// related to it. Scoping to same-direction neighbours only means an edge
// with no nearby-direction sibling (the lone "own" match doesn't count as
// a cluster of its own) has nothing to bundle with and renders straight,
// while edges that share a general direction with 2+ others still curve
// together the way the fan-of-many-words case is meant to look.
const EDGE_BUNDLE_COS = Math.cos(35 * Math.PI / 180); // ~35° window either side
function edgeTrunkPoint(nodeId, node, towardId) {
  const neighbors = mmEdges
    .filter(e => e.a === nodeId || e.b === nodeId)
    .map(e => (e.a === nodeId ? e.b : e.a))
    .map(id => {
      const nb = mmNodes.find(n => n.id === id);
      if (!nb) return null;
      const dx = nb.x - node.x, dy = nb.y - node.y;
      const dist = Math.hypot(dx, dy) || 1;
      return { id, ux: dx / dist, uy: dy / dist, dist };
    })
    .filter(Boolean);
  if (neighbors.length < 2) return null;
  const own = neighbors.find(n => n.id === towardId);
  if (!own) return null;

  const cluster = neighbors.filter(n => (n.ux * own.ux + n.uy * own.uy) >= EDGE_BUNDLE_COS);
  if (cluster.length < 2) return null; // own alone — nothing nearby to bundle with

  let sx = 0, sy = 0, totalDist = 0;
  cluster.forEach(n => { sx += n.ux; sy += n.uy; totalDist += n.dist; });
  const alen = Math.hypot(sx, sy);
  if (alen < 0.15) return null; // cluster members still roughly cancel out — no shared direction after all
  const ux = sx / alen, uy = sy / alen;
  const trunkLen = Math.min((totalDist / cluster.length) * 0.35, 90);
  return { x: node.x + ux * trunkLen, y: node.y + uy * trunkLen };
}

function edgeControlPoints(a, b) {
  const c1 = edgeTrunkPoint(a.id, a, b.id) || { x: a.x + (b.x - a.x) * 0.35, y: a.y + (b.y - a.y) * 0.35 };
  const c2 = edgeTrunkPoint(b.id, b, a.id) || { x: a.x + (b.x - a.x) * 0.65, y: a.y + (b.y - a.y) * 0.65 };
  return { c1, c2 };
}

function edgePathD(a, b) {
  const { c1, c2 } = edgeControlPoints(a, b);
  return 'M' + a.x + ',' + a.y + ' C' + c1.x + ',' + c1.y + ' ' + c2.x + ',' + c2.y + ' ' + b.x + ',' + b.y;
}

// Point on the cubic bezier at t=0.5 (binomial coefficients 1/8, 3/8, 3/8,
// 1/8) — used to anchor the delete (✕) button on the curve itself rather
// than the straight-line midpoint, which can sit visibly off a curved path.
function edgeMidpoint(a, b) {
  const { c1, c2 } = edgeControlPoints(a, b);
  return {
    x: 0.125 * a.x + 0.375 * c1.x + 0.375 * c2.x + 0.125 * b.x,
    y: 0.125 * a.y + 0.375 * c1.y + 0.375 * c2.y + 0.125 * b.y
  };
}

function renderEdges() {
  const svg = document.getElementById('mmEdgesSvg');
  svg.innerHTML = '';
  mmEdges.forEach(e => {
    const a = mmNodes.find(n => n.id === e.a), b = mmNodes.find(n => n.id === e.b);
    if (!a || !b) return;
    svg.appendChild(buildEdgeEl(e, a, b));
  });
}

function buildEdgeEl(e, a, b) {
  const ns = 'http://www.w3.org/2000/svg';
  const g = document.createElementNS(ns, 'g');
  g.setAttribute('class', 'mm-edge-group');
  g.dataset.id = e.id;

  const d = edgePathD(a, b);
  const hit = document.createElementNS(ns, 'path');
  hit.setAttribute('class', 'mm-edge-hit');
  hit.setAttribute('d', d);
  const line = document.createElementNS(ns, 'path');
  line.setAttribute('class', 'mm-edge-line');
  line.setAttribute('d', d);

  const mid = edgeMidpoint(a, b);
  const delBg = document.createElementNS(ns, 'circle');
  delBg.setAttribute('class', 'mm-edge-del-bg');
  delBg.setAttribute('cx', mid.x); delBg.setAttribute('cy', mid.y); delBg.setAttribute('r', 9);
  delBg.addEventListener('click', ev => { ev.stopPropagation(); removeEdge(e.id); });

  const delX1 = document.createElementNS(ns, 'line');
  delX1.setAttribute('class', 'mm-edge-del-x');
  const delX2 = document.createElementNS(ns, 'line');
  delX2.setAttribute('class', 'mm-edge-del-x');
  setDelXCoords(delX1, delX2, mid.x, mid.y);

  g.appendChild(hit); g.appendChild(line); g.appendChild(delBg); g.appendChild(delX1); g.appendChild(delX2);
  return g;
}

function setDelXCoords(delX1, delX2, mx, my) {
  delX1.setAttribute('x1', mx - 3.5); delX1.setAttribute('y1', my - 3.5);
  delX1.setAttribute('x2', mx + 3.5); delX1.setAttribute('y2', my + 3.5);
  delX2.setAttribute('x1', mx - 3.5); delX2.setAttribute('y1', my + 3.5);
  delX2.setAttribute('x2', mx + 3.5); delX2.setAttribute('y2', my - 3.5);
}

// Bundled curves mean moving ANY node can subtly reshape edges it isn't
// even an endpoint of — e.g. dragging one of a kanji's 7 word-nodes shifts
// that kanji's average neighbour direction (edgeTrunkPoint), which is the
// shared control point for the OTHER 6 edges too. So on every drag frame
// this refreshes every edge's path, not just ones touching the node that
// moved; at this app's board sizes (a personal study tool, not hundreds of
// nodes) that's cheap enough to not need to track which edges are
// "actually" affected. The nodeId param is unused now but kept so call
// sites (drag handlers) don't need to change.
function updateEdgesForNode(nodeId) {
  const svg = document.getElementById('mmEdgesSvg');
  mmEdges.forEach(e => {
    const g = svg.querySelector('.mm-edge-group[data-id="' + e.id + '"]');
    if (!g) return;
    const a = mmNodes.find(n => n.id === e.a), b = mmNodes.find(n => n.id === e.b);
    if (!a || !b) return;
    const d = edgePathD(a, b);
    g.querySelector('.mm-edge-hit').setAttribute('d', d);
    g.querySelector('.mm-edge-line').setAttribute('d', d);
    const mid = edgeMidpoint(a, b);
    const delBg = g.querySelector('.mm-edge-del-bg');
    delBg.setAttribute('cx', mid.x); delBg.setAttribute('cy', mid.y);
    const xs = g.querySelectorAll('.mm-edge-del-x');
    setDelXCoords(xs[0], xs[1], mid.x, mid.y);
  });
}

function addEdge(aId, bId) {
  if (aId === bId) return;
  const exists = mmEdges.some(e => (e.a === aId && e.b === bId) || (e.a === bId && e.b === aId));
  if (exists) { showToast('Already connected'); return; }
  mmEdges.push({ id: mmNextId++, a: aId, b: bId });
  saveBoard();
  renderEdges();
  updateStats();
}
function removeEdge(id) {
  mmEdges = mmEdges.filter(e => e.id !== id);
  saveBoard();
  renderEdges();
  updateStats();
}

/* ── Adding kanji / words to the board ── */
function addNode(char, x, y, extra) {
  const n = Object.assign({ id: mmNextId++, char, x, y }, extra || {});
  mmNodes.push(n);
  saveBoard();
  document.getElementById('mmNodesLayer').appendChild(buildNodeEl(n));
  document.getElementById('mmEmptyHint').style.display = 'none';
  updateStats();
  renderAddResults(document.getElementById('mmSearchInput')?.value || '');
  return n;
}
function addNodeAtCenter(char) {
  const rect = document.getElementById('mmViewport').getBoundingClientRect();
  const center = clientToWorld(rect.left + rect.width / 2, rect.top + rect.height / 2);
  const jitter = () => (Math.random() - 0.5) * 90;
  addNode(char, center.x + jitter(), center.y + jitter());
}

// A "word" node holds several kanji together as one piece — e.g. 今日 or
// 昨日 — so they can be placed, dragged, and connected as a single unit
// instead of as separate kanji that keep drifting apart.
function addWordNode(word, reading, meaning, x, y) {
  return addNode(word, x, y, { type: 'word', reading: reading || '', meaning: meaning || '' });
}
function addWordNodeAtCenter(word, reading, meaning) {
  const rect = document.getElementById('mmViewport').getBoundingClientRect();
  const center = clientToWorld(rect.left + rect.width / 2, rect.top + rect.height / 2);
  const jitter = () => (Math.random() - 0.5) * 90;
  return addWordNode(word, reading, meaning, center.x + jitter(), center.y + jitter());
}

/* ── Add-kanji side panel ── */
function toggleAddPanel(force) {
  const panel = document.getElementById('mmAddPanel');
  const open = force !== undefined ? force : !panel.classList.contains('open');
  panel.classList.toggle('open', open);
  if (open) {
    renderAddResults(document.getElementById('mmSearchInput').value);
    // preventScroll matters here: the panel is still mid CSS-transition
    // (sliding in from translateX(-100%)) when this fires, and a plain
    // .focus() would ask the browser to scroll the focused element into
    // view. The scrollable ancestor it finds is <html> (overflow:hidden,
    // but still programmatically scrollable) — and since the page-zoom
    // transform on <html> makes it the containing block for every
    // position:fixed element (inspect popup, settings panel, toast...),
    // scrolling <html> visibly drags all of those off their intended
    // spot. preventScroll avoids triggering that scroll at all.
    setTimeout(() => document.getElementById('mmSearchInput').focus({ preventScroll: true }), 60);
  }
}

function setAddMode(mode) {
  mmAddMode = mode;
  document.getElementById('mmTabKanji').classList.toggle('active', mode === 'kanji');
  document.getElementById('mmTabWord').classList.toggle('active', mode === 'word');
  document.getElementById('mmTabFamily').classList.toggle('active', mode === 'family');
  document.getElementById('mmSearchInput').placeholder =
    mode === 'word' ? 'Search words, meaning, or reading…' :
    mode === 'family' ? 'Search family names or kanji…' :
    'Search kanji, meaning, or reading…';
  document.getElementById('mmAddHint').textContent =
    mode === 'word' ? 'Click a word to drop it on the board as one piece, or drag it onto the board.' :
    mode === 'family' ? 'Pick a family built on the Kanji or Radicals page and drop every one of its kanji onto the board at once.' :
    'Click a kanji to drop it on the board, or drag it onto the board.';
  document.getElementById('mmAddCustom').style.display = mode === 'word' ? '' : 'none';
  document.getElementById('mmAddResults').classList.toggle('mm-family-list', mode === 'family');
  renderAddResults(document.getElementById('mmSearchInput').value);
}

function renderAddResults(query) {
  if (mmAddMode === 'word') { renderWordResults(query); return; }
  if (mmAddMode === 'family') { renderFamilyResults(query); return; }
  const results = document.getElementById('mmAddResults');
  results.innerHTML = '';
  const q = (query || '').trim().toLowerCase();
  const onBoard = new Set(mmNodes.filter(n => n.type !== 'word').map(n => n.char));
  let list;
  if (!q) {
    list = KANJI_DATA.slice(0, 120);
  } else {
    list = KANJI_DATA.filter(k => {
      if (k.k === query.trim()) return true;
      const meanings = k.m || [];
      if (meanings.some(m => m.toLowerCase().includes(q))) return true;
      if ((k.on || []).some(r => r.includes(query.trim()))) return true;
      if ((k.kun || []).some(r => r.includes(query.trim()))) return true;
      return false;
    }).slice(0, 150);
  }
  if (!list.length) {
    results.innerHTML = '<div class="mm-add-no-results">No matches.</div>';
    return;
  }
  list.forEach(k => results.appendChild(buildResultCard(k, onBoard.has(k.k))));
}

function buildResultCard(k, onBoardAlready) {
  const card = document.createElement('div');
  card.className = 'mm-result-card' + (onBoardAlready ? ' on-board' : '');
  card.draggable = true;
  card.title = onBoardAlready ? 'Already on the board — click to add another copy' : 'Click to add, or drag onto the board';
  card.innerHTML =
    '<span class="mrc-kanji">' + k.k + '</span>' +
    '<span class="mrc-meaning">' + ((k.m || ['?'])[0]) + '</span>' +
    (onBoardAlready ? '<span class="mrc-badge"></span>' : '');
  card.addEventListener('dragstart', e => {
    e.dataTransfer.setData('text/plain', JSON.stringify({ type: 'kanji', char: k.k }));
    e.dataTransfer.effectAllowed = 'copy';
    card.classList.add('dragging');
  });
  card.addEventListener('dragend', () => card.classList.remove('dragging'));
  card.addEventListener('click', () => addNodeAtCenter(k.k));
  return card;
}

/* ── Add-word side panel (Words tab) ── */
function renderWordResults(query) {
  const results = document.getElementById('mmAddResults');
  results.innerHTML = '';
  const q = (query || '').trim().toLowerCase();
  const qRaw = (query || '').trim();
  const onBoard = new Set(mmNodes.filter(n => n.type === 'word').map(n => n.char));
  let list;
  if (!q) {
    list = WORD_DATA.slice(0, 120);
  } else {
    list = WORD_DATA.filter(w =>
      w.word === qRaw ||
      (w.reading || '').includes(qRaw) ||
      (w.meaning || '').toLowerCase().includes(q)
    ).slice(0, 150);
  }
  if (!list.length) {
    results.innerHTML = '<div class="mm-add-no-results">No matching words in the dictionary. Use the custom word form below to combine your own.</div>';
    return;
  }
  list.forEach(w => results.appendChild(buildWordResultCard(w, onBoard.has(w.word))));
}

function buildWordResultCard(w, onBoardAlready) {
  const card = document.createElement('div');
  card.className = 'mm-result-card mm-result-word' + (onBoardAlready ? ' on-board' : '');
  card.draggable = true;
  card.title = onBoardAlready ? 'Already on the board — click to add another copy' : 'Click to add, or drag onto the board';
  card.innerHTML =
    '<span class="mrc-kanji">' + w.word + '</span>' +
    (w.reading ? '<span class="mrc-reading">' + w.reading + '</span>' : '') +
    '<span class="mrc-meaning">' + (w.meaning || '?') + '</span>' +
    (onBoardAlready ? '<span class="mrc-badge"></span>' : '');
  card.addEventListener('dragstart', e => {
    e.dataTransfer.setData('text/plain', JSON.stringify({ type: 'word', word: w.word, reading: w.reading, meaning: w.meaning }));
    e.dataTransfer.effectAllowed = 'copy';
    card.classList.add('dragging');
  });
  card.addEventListener('dragend', () => card.classList.remove('dragging'));
  card.addEventListener('click', () => addWordNodeAtCenter(w.word, w.reading, w.meaning));
  return card;
}

function addCustomWord() {
  const wordEl = document.getElementById('mmCustomWord');
  const readEl = document.getElementById('mmCustomReading');
  const meanEl = document.getElementById('mmCustomMeaning');
  const word = wordEl.value.trim();
  if (!word) { showToast('Type a word first'); wordEl.focus(); return; }
  if (word.length < 2) { showToast('That’s a single kanji — use the Kanji tab for it'); wordEl.focus(); return; }
  addWordNodeAtCenter(word, readEl.value.trim(), meanEl.value.trim());
  showToast(word + ' added to board');
  wordEl.value = ''; readEl.value = ''; meanEl.value = '';
  wordEl.focus();
}

/* ── Add-family side panel (Families tab) — families are built on the Kanji
   or Radicals page and shared across every page via kfb_families, so this
   just lets someone drop a whole family's kanji onto the board at once
   instead of adding each one by hand. Placed only, never auto-connected —
   the user chose to arrange/connect them manually. ── */
function renderFamilyResults(query) {
  loadFamilies(); // re-read localStorage in case a family was built on another page/tab since this page loaded
  const results = document.getElementById('mmAddResults');
  results.innerHTML = '';
  const q = (query || '').trim().toLowerCase();
  let list = savedFamilies.filter(f => f.members && f.members.length);
  if (q) {
    list = list.filter(f =>
      (f.name || '').toLowerCase().includes(q) ||
      f.members.some(c => c === query.trim())
    );
  }
  list = [...list].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  if (!list.length) {
    results.innerHTML = '<div class="mm-add-no-results">' +
      (savedFamilies.length ? 'No matching families.' : 'No families yet — build one on the Kanji or Radicals page first, then come back here.') +
      '</div>';
    return;
  }
  list.forEach(f => results.appendChild(buildFamilyResultCard(f)));
}

function buildFamilyResultCard(f) {
  const onBoard = new Set(mmNodes.filter(n => n.type !== 'word').map(n => n.char));
  const missing = f.members.filter(c => !onBoard.has(c));
  const allOnBoard = missing.length === 0;
  const card = document.createElement('div');
  card.className = 'family-card mm-family-card ' + (f.color || 'fc0') + (allOnBoard ? ' on-board' : '');
  const preview = f.members.slice(0, 12).join('') + (f.members.length > 12 ? '…' : '');
  card.innerHTML =
    '<div class="mm-family-card-top">' +
      '<span class="mm-family-name">' + (f.name || 'Unnamed family') + '</span>' +
      '<span class="mm-family-count">' + f.members.length + '</span>' +
    '</div>' +
    '<div class="mm-family-members">' + preview + '</div>' +
    '<button class="mm-family-add-btn"' + (allOnBoard ? ' disabled' : '') + '>' +
      (allOnBoard ? 'All on board' : missing.length < f.members.length ? '+ Add remaining ' + missing.length : '+ Add all ' + f.members.length + ' to board') +
    '</button>';
  if (!allOnBoard) {
    card.querySelector('.mm-family-add-btn').addEventListener('click', () => addFamilyToBoard(f.id));
  }
  return card;
}

function addFamilyToBoard(familyId) {
  const fam = savedFamilies.find(f => f.id === familyId);
  if (!fam || !fam.members.length) return;
  const onBoard = new Set(mmNodes.filter(n => n.type !== 'word').map(n => n.char));
  const toAdd = fam.members.filter(c => !onBoard.has(c));
  if (!toAdd.length) { showToast('All of this family is already on the board'); return; }

  const rect = document.getElementById('mmViewport').getBoundingClientRect();
  const center = clientToWorld(rect.left + rect.width / 2, rect.top + rect.height / 2);
  // Arrange the new kanji in a ring around the view centre so a family of
  // several kanji doesn't land in one overlapping stack — same spirit as
  // addNodeAtCenter's small jitter, just spread over a wider circle sized
  // to the family so bigger families don't overlap each other either.
  const n = toAdd.length;
  const radius = n <= 1 ? 0 : Math.max(90, n * 26);
  toAdd.forEach((char, i) => {
    const angle = (i / n) * Math.PI * 2 - Math.PI / 2;
    const x = center.x + Math.cos(angle) * radius + (Math.random() - 0.5) * 16;
    const y = center.y + Math.sin(angle) * radius + (Math.random() - 0.5) * 16;
    addNode(char, x, y);
  });
  const skipped = fam.members.length - toAdd.length;
  showToast(toAdd.length + ' kanji added' + (skipped ? ' (' + skipped + ' already on board)' : ''));
}

/* ── Stats ── */
function updateStats() {
  const el = document.getElementById('headerStats');
  if (!el) return;
  const wordCount = mmNodes.filter(n => n.type === 'word').length;
  const kanjiCount = mmNodes.length - wordCount;
  const parts = [];
  if (kanjiCount || !wordCount) parts.push(kanjiCount + ' kanji');
  if (wordCount) parts.push(wordCount + ' word' + (wordCount === 1 ? '' : 's'));
  el.textContent = parts.join(', ') + ' · ' + mmEdges.length + ' connection' + (mmEdges.length === 1 ? '' : 's');
}

/* ── Inspect popup (mirrors grid.js / radicals.js, without the JLPT
   level-filter dependency those pages have) ── */
function openInspect(char) {
  inspectedChar = char;
  const data = KANJI_DATA.find(k => k.k === char);
  if (!data) return;

  const enriched = (typeof KANJI_MEANINGS !== 'undefined' && KANJI_MEANINGS[char]) || data.m || [];
  document.getElementById('inspectKanji').textContent = char;
  document.getElementById('inspectMeaning').textContent = enriched[0] || '—';
  document.getElementById('inspectReadings').innerHTML = '';
  document.getElementById('inspectMeta').innerHTML =
    '<span class="meta-pill level">N' + data.l + '</span>' +
    (data.s ? '<span class="meta-pill">' + data.s + ' strokes</span>' : '');

  const allMEl = document.getElementById('inspectAllMeanings');
  if (enriched.length > 1) {
    allMEl.innerHTML = enriched.map(m => '<span class="inspect-meaning-tag">' + m + '</span>').join('');
    document.getElementById('inspectAllMeaningsSection').style.display = '';
  } else {
    document.getElementById('inspectAllMeaningsSection').style.display = 'none';
  }

  const allOn = (data.on || []).join('、') || '—';
  const allKun = (data.kun || []).join('、') || '—';
  document.getElementById('inspectAllReadings').innerHTML =
    '<div class="inspect-reading-row"><span class="irr-label">音読み</span><span class="irr-value">' + allOn + '</span></div>' +
    '<div class="inspect-reading-row"><span class="irr-label">訓読み</span><span class="irr-value">' + allKun + '</span></div>';

  const primaryRadicals = data.r || [];
  const allComponentChars = data.comp || [];
  const primarySet = new Set(primaryRadicals);
  const extraComponents = allComponentChars.map(c => RADICAL_DATA.find(rd => rd.c === c)).filter(rd => rd && !primarySet.has(rd.n));

  const radEl = document.getElementById('inspectRadicals');
  let radHTML = '';
  primaryRadicals.forEach(r => {
    const ch = (RADICAL_DATA.find(rd => rd.n === r) || {}).c || '';
    const sibCount = KANJI_DATA.filter(k => k.k !== char && (k.r || []).includes(r)).length;
    radHTML += '<div class="inspect-radical-chip primary" title="Dictionary radical">' +
      (ch ? '<span class="irad-char">' + ch + '</span>' : '') +
      '<span class="irad-name">' + r + '</span>' +
      '<span class="irad-count">' + sibCount + '</span></div>';
  });
  extraComponents.forEach(rd => {
    const sibCount = KANJI_DATA.filter(k => k.k !== char && (k.comp || []).includes(rd.c)).length;
    radHTML += '<div class="inspect-radical-chip" title="Visual component">' +
      '<span class="irad-char">' + rd.c + '</span>' +
      '<span class="irad-name">' + rd.n + '</span>' +
      '<span class="irad-count">' + sibCount + '</span></div>';
  });
  if (radHTML) { radEl.innerHTML = radHTML; document.getElementById('inspectRadicalsSection').style.display = ''; }
  else { document.getElementById('inspectRadicalsSection').style.display = 'none'; }

  const examplesData = (typeof KANJI_EXAMPLES !== 'undefined' && KANJI_EXAMPLES[char]) || [];
  const exEl = document.getElementById('inspectExamples');
  if (examplesData.length) {
    exEl.innerHTML = examplesData.map(([reading, word, meaning]) =>
      '<div class="inspect-example"><span class="iex-word">' + word + '</span><span class="iex-reading">' + reading + '</span><span class="iex-meaning">' + meaning + '</span></div>'
    ).join('');
    document.getElementById('inspectExamplesSection').style.display = '';
  } else {
    document.getElementById('inspectExamplesSection').style.display = 'none';
  }

  const rs = new Set(primaryRadicals);
  const related = KANJI_DATA.filter(k => k.k !== char && (k.r || []).some(r => rs.has(r)))
    .map(k => ({ k, shared: (k.r || []).filter(r => rs.has(r)) }))
    .sort((a, b) => b.shared.length - a.shared.length)
    .slice(0, 18);
  const relEl = document.getElementById('inspectRelated');
  relEl.innerHTML = '';
  const ownFamily = familyFor(char);
  related.forEach(({ k }) => {
    const chip = document.createElement('div');
    const sameFamily = ownFamily && ownFamily.members.includes(k.k);
    chip.className = 'inspect-rel-chip' + (sameFamily ? ' same-family ' + ownFamily.color : '');
    chip.innerHTML = '<span class="irc-k">' + k.k + '</span><span class="irc-m">' + ((k.m || ['?'])[0]) + '</span>';
    if (sameFamily) chip.title = (ownFamily.name || 'Family') + ' — already together';
    chip.onclick = () => openInspect(k.k);
    relEl.appendChild(chip);
  });

  const famRow = document.getElementById('inspectFamilyRow');
  if (famRow) {
    famRow.innerHTML = '';
    if (savedFamilies.length) {
      const orderedFamilies = [...savedFamilies].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
      const indexOf = f => savedFamilies.indexOf(f);
      const current = orderedFamilies.filter(f => f.members.includes(inspectedChar)).map(f => ({ f, i: indexOf(f) }));
      const others = orderedFamilies.filter(f => !f.members.includes(inspectedChar)).map(f => ({ f, i: indexOf(f) }));

      function makeBtn({ f, i }, alreadyIn) {
        const btn = document.createElement('button');
        btn.className = 'inspect-family-btn ' + (f.color || 'fc0') + (alreadyIn ? ' already-member' : '');
        const preview = f.members.slice(0, 5).join(' ');
        const name = f.name || ('Family ' + (i + 1));
        const tick = alreadyIn ? '✓ ' : '';
        btn.innerHTML = '<span class="ifb-name">' + tick + name + '</span><span class="ifb-preview">' + preview + '</span>';
        btn.title = alreadyIn ? (inspectedChar + ' is already in this family') : ('Add ' + inspectedChar + ' to ' + name);
        if (!alreadyIn) btn.onclick = () => mmAddToFamily(i);
        else btn.style.cursor = 'default';
        return btn;
      }

      if (current.length) {
        const lbl = document.createElement('div');
        lbl.style.cssText = 'font-size:11px;font-weight:700;letter-spacing:.02em;color:var(--accent);margin-bottom:6px';
        lbl.textContent = 'Current family';
        famRow.appendChild(lbl);
        current.forEach(item => famRow.appendChild(makeBtn(item, true)));
      }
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

// Clicking a real <button> (like .inspect-close) that then
// makes its own ancestor display:none, as a direct result of a genuine
// mouse click, makes Chromium silently scroll <html> to compensate for
// the vanishing focus target — even though <html> is overflow:hidden and
// a script-driven window.scrollTo() is normally ignored there. Because
// the page-zoom transform makes <html> the containing block for every
// position:fixed popup (settings panel, toast, this very overlay), that
// stray scroll visibly drags all of them off their intended spot the
// next time one is opened. window.scrollTo(0,0) can't undo it (also
// ignored, same overflow:hidden rule) — only setting scrollLeft/scrollTop
// directly does, matching the workaround shared.js's own setZoom()
// already uses for the same reason. Confirmed via a scripted browser
// test that this also reproduces, identically, on the unmodified
// grid.html — it's a pre-existing quirk of the app's zoom architecture,
// not something specific to this page.
function resetStrayScroll() {
  document.documentElement.scrollLeft = 0;
  document.documentElement.scrollTop = 0;
}
// Word nodes aren't single KANJI_DATA entries, so they don't have a
// per-kanji inspect popup to open. A plain click instead shows the word's
// own reading/meaning plus a breakdown of the kanji it's built from — each
// one a clickable chip (reusing the same .inspect-rel-chip look as the
// "Related kanji" section of the regular inspect popup) that opens that
// kanji's own inspect popup. Characters that aren't in KANJI_DATA (mostly
// okurigana — the hiragana tail of a verb/adjective like the る in 食べる)
// are shown as plain, non-clickable text instead of a chip.
function openWordInspect(node) {
  document.getElementById('wordInspectWord').textContent = node.char;
  const readingEl = document.getElementById('wordInspectReading');
  readingEl.textContent = node.reading || '';
  readingEl.style.display = node.reading ? '' : 'none';
  document.getElementById('wordInspectMeaning').textContent = node.meaning || '—';

  const listEl = document.getElementById('wordInspectKanjiList');
  listEl.innerHTML = '';
  let anyKanji = false;
  Array.from(node.char).forEach(ch => {
    const data = KANJI_DATA.find(k => k.k === ch);
    if (data) {
      anyKanji = true;
      const chip = document.createElement('div');
      chip.className = 'inspect-rel-chip';
      chip.innerHTML = '<span class="irc-k">' + ch + '</span><span class="irc-m">' + ((data.m || ['?'])[0]) + '</span>';
      chip.title = 'Open ' + ch;
      chip.onclick = () => { closeWordInspectBtn(); openInspect(ch); };
      listEl.appendChild(chip);
    } else {
      const span = document.createElement('span');
      span.className = 'mm-word-kana';
      span.textContent = ch;
      listEl.appendChild(span);
    }
  });
  if (!anyKanji) {
    listEl.innerHTML = '<div class="mm-word-no-kanji">No individual kanji in this word.</div>';
  }
  document.getElementById('wordInspectOverlay').classList.add('open');
}
function closeWordInspect(e) { if (e.target.id === 'wordInspectOverlay') closeWordInspectBtn(); }
function closeWordInspectBtn() {
  document.getElementById('wordInspectOverlay').classList.remove('open');
  resetStrayScroll();
}
function closeInspect(e) { if (e.target.id === 'inspectOverlay') closeInspectBtn(); }
function closeInspectBtn() {
  document.getElementById('inspectOverlay').classList.remove('open');
  resetStrayScroll();
}

function mmAddToFamily(familyIdx) {
  if (!inspectedChar) return;
  const f = savedFamilies[familyIdx];
  if (!f) return;
  if (f.members.includes(inspectedChar)) { showToast(inspectedChar + ' already in this family'); return; }
  savedFamilies.forEach(sf => { if (sf.id !== f.id) sf.members = sf.members.filter(c => c !== inspectedChar); });
  f.members.push(inspectedChar);
  persistSaved();
  renderBoard(); // refresh family-colour dots on nodes
  openInspect(inspectedChar);
  showToast(inspectedChar + ' added to ' + (f.name || 'family'));
}
function addInspectedToNewFamily() {
  if (!inspectedChar) return;
  if (savedFamilies.some(f => f.members.includes(inspectedChar))) { showToast('Already in a family'); return; }
  const nf = { id: Date.now(), members: [inspectedChar], unique: false, color: nextUnusedColor(), createdAt: Date.now() };
  savedFamilies.push(nf);
  persistSaved();
  renderBoard();
  openInspect(inspectedChar);
  showToast(inspectedChar + ' added to a new family');
}
function addInspectedToBoard() {
  if (!inspectedChar) return;
  addNodeAtCenter(inspectedChar);
  showToast(inspectedChar + ' added to board');
}
function nextUnusedColor() {
  const used = new Set(savedFamilies.map(f => f.color));
  for (const c of FAMILY_COLORS) if (!used.has(c)) return c;
  return FAMILY_COLORS[savedFamilies.length % FAMILY_COLORS.length];
}

// Delete/Backspace removes the current multi-selection, as long as focus
// isn't in a text field (so it doesn't fight with editing the search box).
document.addEventListener('keydown', e => {
  if (e.key !== 'Delete' && e.key !== 'Backspace') return;
  const tag = document.activeElement && document.activeElement.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  if (!selectedNodeIds.size) return;
  e.preventDefault();
  deleteSelectedNodes();
});

/* ── Init ── */
document.addEventListener('DOMContentLoaded', () => {
  loadFamilies();
  loadBoard();
  loadView();
  applyCamera();
  renderBoard();
  updateStats();
  setupViewportPanZoom();
  renderAddResults('');
});
