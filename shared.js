/* ── shared.js — settings, font, theme, dropdown, toast ── */

const FONT_KEYS = ['zen-kurenaido','zen-antique','shippori-mincho','kaisei-decol','system'];

/* ── Font ── */
const FONT_PREVIEW_MAP = {
  'zen-kurenaido':   '"Zen Kurenaido", cursive',
  'zen-antique':     '"Zen Antique", serif',
  'shippori-mincho': '"Shippori Mincho", serif',
  'kaisei-decol':    '"Kaisei Decol", serif',
  'system':          '"Hiragino Mincho ProN","Yu Mincho",serif',
};

function setFont(key) {
  FONT_KEYS.forEach(k => document.body.classList.remove('font-'+k));
  document.body.classList.add('font-'+key);
  localStorage.setItem('kfb_font', key);
  // Sync dropdown selection
  const select = document.getElementById('settingsFontSelect');
  if (select) select.value = key;
  // Update live preview character's font
  const preview = document.getElementById('settingsFontPreview');
  if (preview) preview.style.fontFamily = FONT_PREVIEW_MAP[key] || '';
}

function restoreFont() {
  const saved = localStorage.getItem('kfb_font') || 'zen-kurenaido';
  setFont(saved);
}

/* ── Page zoom (applies across all pages) ──
   Uses transform:scale on <body>, with compensating width/height
   so scaled content still fills the viewport and fixed-position
   overlays (popups, panels) scale together with everything else. */
function setZoom(pct) {
  pct = Math.max(60, Math.min(200, pct));
  const factor = pct / 100;
  // Scale the <html> root itself. Its child <body> has height:100vh and
  // overflow:hidden, which would clip a transform applied to body — so we
  // scale the root and compensate root's own size, leaving body untouched.
  document.documentElement.style.transformOrigin = 'top left';
  document.documentElement.style.transform = `scale(${factor})`;
  document.documentElement.style.width  = (100 / factor) + 'vw';
  document.documentElement.style.height = (100 / factor) + 'vh';
  // Defensive: <html> must never carry its own scroll offset — if it does,
  // part of the page becomes permanently unreachable since both <html> and
  // <body> are otherwise locked to overflow:hidden.
  document.documentElement.scrollTop = 0;
  window.scrollTo(0, 0);
  localStorage.setItem('kfb_zoom', pct);
  const lbl = document.getElementById('zoomValue');
  if (lbl) lbl.textContent = pct + '%';
}

function adjustZoom(delta) {
  const current = parseInt(localStorage.getItem('kfb_zoom') || '100');
  setZoom(current + delta);
}

/* Current zoom factor (1 = 100%). Used to compensate getBoundingClientRect()-based
   positioning of fixed/absolute elements, since <html> carries the zoom transform
   and becomes the containing block for position:fixed descendants. */
function getZoomFactor() {
  return (parseInt(localStorage.getItem('kfb_zoom') || '100')) / 100;
}

function restoreZoom() {
  const saved = parseInt(localStorage.getItem('kfb_zoom') || '100');
  setZoom(saved);
}

/* ── Theme ── */
function setTheme(mode) {
  localStorage.setItem('kfb_theme', mode);
  applyTheme(mode);
  document.querySelectorAll('.theme-btn').forEach(b => b.classList.remove('active'));
  const btn = document.getElementById('theme' + mode.charAt(0).toUpperCase() + mode.slice(1));
  if (btn) btn.classList.add('active');
}

function applyTheme(mode) {
  const root = document.documentElement;
  if (mode === 'dark') {
    root.setAttribute('data-theme','dark');
  } else if (mode === 'light') {
    root.setAttribute('data-theme','light');
  } else {
    root.removeAttribute('data-theme');
  }
}

function restoreTheme() {
  const saved = localStorage.getItem('kfb_theme') || 'auto';
  applyTheme(saved);
  // Update button state after DOM is ready
  requestAnimationFrame(() => {
    document.querySelectorAll('.theme-btn').forEach(b => b.classList.remove('active'));
    const btnId = 'theme' + saved.charAt(0).toUpperCase() + saved.slice(1);
    const btn = document.getElementById(btnId);
    if (btn) btn.classList.add('active');
  });
}

/* ── Settings panel ── */
function toggleSettings() {
  const panel   = document.getElementById('settingsPanel');
  const overlay = document.getElementById('settingsOverlay');
  if (!panel) return;
  const open = panel.classList.toggle('open');
  if (overlay) overlay.classList.toggle('open', open);
}

/* ── Dropdown ── */
function toggleDropdown(id) {
  const m = document.getElementById(id);
  if (!m) return;
  const wasOpen = m.classList.contains('open');
  document.querySelectorAll('.dropdown-menu.open').forEach(x => x.classList.remove('open'));
  if (!wasOpen) {
    const btn = m.previousElementSibling;
    if (btn) {
      const rect = btn.getBoundingClientRect();
      const z = getZoomFactor();
      m.style.top  = ((rect.bottom + 4) / z) + 'px';
      m.style.left = (rect.left / z) + 'px';
    }
    m.classList.add('open');
  }
}

document.addEventListener('click', e => {
  if (!e.target.closest('.dropdown-wrap'))
    document.querySelectorAll('.dropdown-menu.open').forEach(m => m.classList.remove('open'));
});

/* ── Toast ── */
let _toastTimer;
function showToast(msg) {
  const t = document.getElementById('toast');
  if (!t) return;
  t.textContent = msg; t.classList.add('show');
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => t.classList.remove('show'), 2400);
}

/* ── Init ── */
document.addEventListener('DOMContentLoaded', () => {
  restoreZoom();
  restoreFont();
  restoreTheme();
  // Apply font to all settings-font-item previews
  document.querySelectorAll('.settings-font-item .sfi-preview').forEach(el => {
    const fontMap = {
      'zen-kurenaido':   '"Zen Kurenaido", cursive',
      'zen-antique':     '"Zen Antique", serif',
      'shippori-mincho': '"Shippori Mincho", serif',
      'kaisei-decol':    '"Kaisei Decol", serif',
      'system':          '"Hiragino Mincho ProN","Yu Mincho",serif',
    };
    const key = el.closest('.settings-font-item')?.dataset.font;
    if (key) el.style.fontFamily = fontMap[key] || '';
  });
});

/* ── Panel resize ── */
function initResize(handleId, getPanelEl, side, storageKey, minPx, maxPx, onResize) {
  const handle = document.getElementById(handleId);
  if (!handle) return;
  // Restore saved width
  const saved = localStorage.getItem(storageKey);
  if (saved) { const el = getPanelEl(); if (el) el.style.width = saved + 'px'; }

  let startX, startW;
  handle.addEventListener('mousedown', e => {
    e.preventDefault();
    startX = e.clientX;
    const el = getPanelEl();
    startW = el ? el.offsetWidth : 300;
    handle.classList.add('dragging');
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    function onMove(e) {
      const el = getPanelEl();
      if (!el) return;
      const dx = side === 'right' ? startX - e.clientX : e.clientX - startX;
      const newW = Math.min(maxPx, Math.max(minPx, startW + dx));
      el.style.width = newW + 'px';
      el.style.flex = 'none';
      if (onResize) onResize(newW);
    }
    function onUp() {
      handle.classList.remove('dragging');
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      const el = getPanelEl();
      if (el) localStorage.setItem(storageKey, el.offsetWidth);
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    }
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  });
}

document.addEventListener('DOMContentLoaded', () => {
  // Grid page: families sidebar (right panel, drag handle is to its left)
  initResize('familiesResizeHandle',
    () => document.getElementById('familiesSidebar'),
    'right', 'kfb_families_width', 200, 600,
    w => scaleFamiliesSidebar(w)
  );
  // Radicals page: kanji panel (right panel, drag handle is to its left)
  initResize('radResizeHandle',
    () => document.getElementById('radKanjiPanel'),
    'right', 'kfb_rad_panel_width', 280, 700,
    w => scaleRadPanel(w)
  );
  // Apply saved scale on load
  const fw = localStorage.getItem('kfb_families_width');
  if (fw) scaleFamiliesSidebar(parseInt(fw));
  const rw = localStorage.getItem('kfb_rad_panel_width');
  if (rw) scaleRadPanel(parseInt(rw));
});

function scaleFamiliesSidebar(w) {
  // Base width = 300px. Scale kanji size proportionally.
  const ratio = Math.max(0.75, Math.min(1.8, w / 300));
  const sidebar = document.getElementById('familiesSidebar');
  if (!sidebar) return;
  // Scale the kanji characters in bubbles
  sidebar.style.setProperty('--bubble-kanji-size', (34 * ratio) + 'px');
  sidebar.style.setProperty('--bubble-meaning-size', (9 * ratio) + 'px');
  sidebar.style.setProperty('--bubble-name-size', Math.max(9, 10 * ratio) + 'px');
}

function scaleRadPanel(w) {
  const ratio = Math.max(0.75, Math.min(1.8, w / 420));
  const panel = document.getElementById('radKanjiPanel');
  if (!panel) return;
  panel.style.setProperty('--rkp-kanji-size', (42 * ratio) + 'px');
  panel.style.setProperty('--rkp-meaning-size', (11 * ratio) + 'px');
}
