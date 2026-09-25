/* ── sync.js — cross-device cloud save ───────────────────────────────────
   Backs up every kfb_* localStorage key (families, mindmap boards, stroke
   colouring, saved settings — everything the app writes) to a Firebase
   account, and pulls it back down when you sign into that same account on
   another computer. See firebase_config.js for the one-time setup.

   Design:
   - localStorage.setItem/removeItem are wrapped so ANY kfb_* write, from
     any page's JS, automatically schedules a debounced push to the cloud.
     No other file has to know sync exists.
   - On sign-in, the local copy and the cloud copy are reconciled: if one
     side is empty it just adopts the other side; if both sides have real
     content and they differ, the user is asked which one to keep (see
     the conflict modal built at the bottom of this file).
   - If firebase_config.js still has placeholder values, this file no-ops
     safely and the Settings panel says sync isn't set up yet.
*/
(function () {
  'use strict';

  const CONFIG = window.KFB_FIREBASE_CONFIG || null;
  const CONFIGURED = !!(CONFIG && CONFIG.apiKey && CONFIG.apiKey.indexOf('PASTE_') !== 0);
  const SDK = 'https://www.gstatic.com/firebasejs/10.14.1/';

  let fb = null;            // loaded SDK exports, merged into one object
  let app, auth, db;
  let currentUser = null;
  let pushTimer = null;
  let pushing = false;
  let pushAgain = false;

  /* ── localStorage hook — every kfb_* write anywhere in the app schedules a push ── */
  const nativeSetItem = localStorage.setItem.bind(localStorage);
  const nativeRemoveItem = localStorage.removeItem.bind(localStorage);
  let suppressWrites = false; // true while we're the ones writing (pulling from cloud)

  localStorage.setItem = function (key, value) {
    nativeSetItem(key, value);
    if (!suppressWrites && typeof key === 'string' && key.indexOf('kfb_') === 0) scheduleSyncPush();
  };
  localStorage.removeItem = function (key) {
    nativeRemoveItem(key);
    if (!suppressWrites && typeof key === 'string' && key.indexOf('kfb_') === 0) scheduleSyncPush();
  };

  function scheduleSyncPush(delay) {
    if (!currentUser) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(pushNow, delay || 1800);
  }

  function snapshotLocal() {
    const out = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.indexOf('kfb_') === 0) out[k] = localStorage.getItem(k);
    }
    return out;
  }

  function applyRemote(data) {
    suppressWrites = true;
    try {
      Object.keys(data || {}).forEach(k => {
        if (k.indexOf('kfb_') === 0 && typeof data[k] === 'string') nativeSetItem(k, data[k]);
      });
    } finally {
      suppressWrites = false;
    }
  }

  function hasRealContent(data) {
    if (!data) return false;
    try {
      const fam = JSON.parse(data.kfb_families || '[]');
      if (Array.isArray(fam) && fam.length) return true;
    } catch (e) {}
    try {
      const mm = JSON.parse(data.kfb_mindmap || 'null');
      if (mm && Array.isArray(mm.nodes) && mm.nodes.length) return true;
    } catch (e) {}
    return false;
  }

  function sameContent(a, b) {
    return (a.kfb_families || '') === (b.kfb_families || '') &&
           (a.kfb_mindmap  || '') === (b.kfb_mindmap  || '') &&
           (a.kfb_stroke_data || '') === (b.kfb_stroke_data || '');
  }

  /* ── Firebase bootstrap ── */
  async function loadSdk() {
    if (fb) return fb;
    const [appMod, authMod, fsMod] = await Promise.all([
      import(SDK + 'firebase-app.js'),
      import(SDK + 'firebase-auth.js'),
      import(SDK + 'firebase-firestore.js'),
    ]);
    fb = Object.assign({}, appMod, authMod, fsMod);
    return fb;
  }

  let initPromise = null;
  function ensureInit() {
    if (initPromise) return initPromise;
    initPromise = (async () => {
      try {
        await loadSdk();
        app = fb.initializeApp(CONFIG);
        auth = fb.getAuth(app);
        db = fb.getFirestore(app);
        try { await fb.enableIndexedDbPersistence(db); } catch (e) { /* multiple tabs open, or unsupported browser — sync still works online */ }
        fb.onAuthStateChanged(auth, onAuthChange);
      } catch (e) {
        // Don't cache a permanently-broken init — a transient network blip
        // (or the CDN being briefly unreachable) shouldn't disable sync for
        // the rest of the page's life. Next call to ensureInit() retries.
        initPromise = null;
        throw e;
      }
    })();
    return initPromise;
  }

  async function onAuthChange(user) {
    currentUser = user;
    renderAuthUI();
    if (user) await reconcileOnSignIn(user);
  }

  /* ── Push / pull ── */
  async function pushNow() {
    if (!currentUser) return;
    if (pushing) { pushAgain = true; return; }
    pushing = true;
    pushAgain = false;
    setStatus('Syncing…', '');
    const ref = fb.doc(db, 'users', currentUser.uid);
    const writePromise = fb.setDoc(ref, { data: snapshotLocal(), updatedAt: fb.serverTimestamp() });
    const timedOut = await Promise.race([
      writePromise.then(() => false),
      new Promise(res => setTimeout(() => res(true), 8000)),
    ]).catch(err => { console.error('[sync] push failed', err); return 'error'; });

    if (timedOut === true) {
      setStatus('Offline — will finish syncing once you’re back online', '');
      writePromise
        .then(() => setStatus('Synced just now', 'ok'))
        .catch(err => { console.error('[sync] push failed', err); setStatus('Sync failed — will retry', 'err'); });
    } else if (timedOut === 'error') {
      setStatus('Sync failed — will retry', 'err');
      pushAgain = true;
    } else {
      setStatus('Synced just now', 'ok');
    }
    pushing = false;
    if (pushAgain) { pushAgain = false; scheduleSyncPush(500); }
  }

  async function pullDoc() {
    const ref = fb.doc(db, 'users', currentUser.uid);
    const snap = await fb.getDoc(ref);
    return snap.exists() ? snap.data() : null;
  }

  async function reconcileOnSignIn() {
    setStatus('Checking cloud data…', '');
    let cloud;
    try {
      cloud = await pullDoc();
    } catch (e) {
      console.error('[sync] pull failed', e);
      setStatus('Could not reach the cloud — will retry automatically', 'err');
      return;
    }
    const local = snapshotLocal();

    if (!cloud || !cloud.data) {
      // Nothing in the cloud yet for this account — this device becomes the seed.
      await pushNow();
      return;
    }

    const localHasContent = hasRealContent(local);
    const cloudHasContent = hasRealContent(cloud.data);

    if (!localHasContent) {
      applyRemote(cloud.data);
      setStatus('Pulled your saved data from the cloud', 'ok');
      reloadSoon();
      return;
    }
    if (!cloudHasContent) {
      await pushNow();
      return;
    }
    if (sameContent(local, cloud.data)) {
      setStatus('Already up to date', 'ok');
      return;
    }
    showConflictModal(cloud.data);
  }

  function reloadSoon() { setTimeout(() => location.reload(), 700); }

  /* ── UI: settings panel ── */
  function setStatus(text, cls) {
    document.querySelectorAll('.sync-status').forEach(el => {
      el.textContent = text;
      el.className = 'sync-status' + (cls ? ' ' + cls : '');
    });
  }

  function renderAuthUI() {
    document.querySelectorAll('#syncSignedOut').forEach(el => el.style.display = currentUser ? 'none' : '');
    document.querySelectorAll('#syncSignedIn').forEach(el => el.style.display = currentUser ? '' : 'none');
    document.querySelectorAll('#syncUserEmail').forEach(el => el.textContent = currentUser ? currentUser.email : '');
    if (!CONFIGURED) {
      setStatus('Cloud sync isn’t set up yet — see firebase_config.js', '');
      document.querySelectorAll('#syncSignedOut button, #syncSignedOut input').forEach(el => el.disabled = true);
    }
  }

  const ERROR_MESSAGES = {
    'auth/invalid-email': 'That email address doesn’t look right.',
    'auth/email-already-in-use': 'An account already exists for that email — try signing in instead.',
    'auth/weak-password': 'Password should be at least 6 characters.',
    'auth/wrong-password': 'Wrong password.',
    'auth/invalid-credential': 'Wrong email or password.',
    'auth/user-not-found': 'No account with that email — try Create account instead.',
    'auth/too-many-requests': 'Too many attempts — wait a bit and try again.',
    'auth/network-request-failed': 'No network connection.',
    'auth/missing-email': 'Enter your email first.',
  };
  function friendlyError(e) {
    return ERROR_MESSAGES[e && e.code] || (e && e.message) || 'Something went wrong.';
  }

  function getField(id) {
    // Same ids are reused per page — grab whichever settings panel is in this page's DOM.
    const el = document.getElementById(id);
    return el ? el.value.trim() : '';
  }

  window.syncSignUp = async function () {
    if (!CONFIGURED) return;
    const email = getField('syncEmail'), password = getField('syncPassword');
    if (!email || !password) { setStatus('Enter an email and password first', 'err'); return; }
    setStatus('Creating account…', '');
    try {
      await ensureInit();
      await fb.createUserWithEmailAndPassword(auth, email, password);
    } catch (e) {
      setStatus(friendlyError(e), 'err');
    }
  };

  window.syncSignIn = async function () {
    if (!CONFIGURED) return;
    const email = getField('syncEmail'), password = getField('syncPassword');
    if (!email || !password) { setStatus('Enter your email and password', 'err'); return; }
    setStatus('Signing in…', '');
    try {
      await ensureInit();
      await fb.signInWithEmailAndPassword(auth, email, password);
    } catch (e) {
      setStatus(friendlyError(e), 'err');
    }
  };

  window.syncSignOut = async function () {
    try {
      await ensureInit();
      await fb.signOut(auth);
      setStatus('Signed out — this device now saves locally only', '');
    } catch (e) {
      setStatus(friendlyError(e), 'err');
    }
  };

  window.syncForgotPassword = async function () {
    if (!CONFIGURED) return;
    const email = getField('syncEmail');
    if (!email) { setStatus('Enter your email above first, then tap this again', 'err'); return; }
    try {
      await ensureInit();
      await fb.sendPasswordResetEmail(auth, email);
      setStatus('Password reset email sent — check your inbox', 'ok');
    } catch (e) {
      setStatus(friendlyError(e), 'err');
    }
  };

  window.syncPushNow = function () {
    if (!currentUser) return;
    clearTimeout(pushTimer);
    pushNow();
  };

  /* ── Conflict modal (built once, reused on every page) ── */
  let modalEl = null;
  function buildModal() {
    if (modalEl) return modalEl;
    modalEl = document.createElement('div');
    modalEl.className = 'sync-modal-overlay';
    modalEl.innerHTML =
      '<div class="sync-modal-card">' +
        '<div class="sync-modal-title">Data found on both this device and in the cloud</div>' +
        '<div class="sync-modal-desc">Pick which version to keep. The one you don’t pick will be overwritten.</div>' +
        '<button class="settings-action-btn" id="syncUseCloudBtn">Use the cloud version</button>' +
        '<button class="settings-action-btn" id="syncUseLocalBtn">Keep this device’s version</button>' +
        '<button class="sync-modal-cancel" id="syncCancelBtn">Not now — sign back out</button>' +
      '</div>';
    document.body.appendChild(modalEl);
    return modalEl;
  }

  function showConflictModal(cloudData) {
    const el = buildModal();
    el.classList.add('open');
    document.getElementById('syncUseCloudBtn').onclick = () => {
      el.classList.remove('open');
      applyRemote(cloudData);
      setStatus('Using the cloud version', 'ok');
      reloadSoon();
    };
    document.getElementById('syncUseLocalBtn').onclick = () => {
      el.classList.remove('open');
      setStatus('Keeping this device’s version', 'ok');
      pushNow();
    };
    document.getElementById('syncCancelBtn').onclick = async () => {
      el.classList.remove('open');
      await fb.signOut(auth);
      setStatus('Signed out — sign in again when you’re ready to choose', '');
    };
  }

  /* ── Flush a pending save if the tab is about to go away ── */
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && currentUser && pushTimer) {
      clearTimeout(pushTimer);
      pushNow();
    }
  });

  /* ── Init ── */
  document.addEventListener('DOMContentLoaded', () => {
    renderAuthUI();
    if (CONFIGURED) {
      // Fire-and-forget: restores an existing sign-in on this device, if any.
      // Failures here (e.g. briefly offline) are quietly retried the next
      // time the user actually interacts with a sync button.
      ensureInit().catch(e => console.warn('[sync] startup init failed, will retry on demand', e));
    }
  });
})();
