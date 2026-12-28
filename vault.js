// =====================================================================================================
// VAULT — keeps the copy of your data on this device encrypted, and locks the app with a PIN or fingerprint.
//
// • The copy is encrypted with AES-256-GCM and kept in the browser's own database (IndexedDB).
// • With an app lock, the key is itself encrypted with your PIN (PBKDF2, 600,000 rounds) and, if you allow it, with a
//   secret that only your fingerprint / face / screen lock releases (a passkey with the "prf" extension).
// • Every wrapped key is wrapped once more with a key the browser does not hand to any page. Without an app lock that is the
//   only protection, and someone who copies the whole browser profile could get past it: the lock is what makes it strong.
// • The PIN is never stored. Forget it, and this device's copy is erased; your data stays in your Google Drive.
// • Full card numbers and CVVs are never kept: see cardSafeText() at the end.
// =====================================================================================================
const PftVault = (() => {
  const DB = 'pft-vault', STORE = 'kv', PIN_ROUNDS = 600000, FREE_TRIES = 5;
  const te = new TextEncoder(), td = new TextDecoder();
  let dbp = null, dek = null, rec = null, uid = null;
  let writing = null, waiting = null;

  function usable() { return !window.PFT_LOCAL && !!(window.crypto && crypto.subtle && window.indexedDB); }
  const rnd = n => crypto.getRandomValues(new Uint8Array(n)), kid = () => Array.from(rnd(8), b => b.toString(16).padStart(2, '0')).join('');
  let told = false;

  // ---------- the browser database ----------
  function db() {
    return dbp || (dbp = new Promise((res, rej) => {
      const q = indexedDB.open(DB, 1);
      q.onupgradeneeded = () => q.result.createObjectStore(STORE);
      q.onsuccess = () => { q.result.onversionchange = () => { q.result.close(); dbp = null; }; res(q.result); };
      q.onerror = () => { dbp = null; rej(q.error); };
    }));
  }
  async function kvGet(k) { const d = await db(); return new Promise((res, rej) => { const q = d.transaction(STORE).objectStore(STORE).get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); }
  async function kvPut(pairs) {                                        // all or nothing: [[key, value or undefined = delete], …]
    const d = await db();
    return new Promise((res, rej) => {
      const t = d.transaction(STORE, 'readwrite'), s = t.objectStore(STORE);
      pairs.forEach(([k, v]) => v === undefined ? s.delete(k) : s.put(v, k));
      t.oncomplete = () => res(); t.onerror = t.onabort = () => rej(t.error || new Error('The browser could not store this device’s copy.'));
    });
  }

  // ---------- encryption ----------
  async function seal(key, bytes, about) { const iv = rnd(12); return { iv, ct: await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(about) }, key, bytes) }; }
  async function unseal(key, box, about) { return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: box.iv, additionalData: te.encode(about) }, key, box.ct)); }
  const aesKey = raw => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  async function pinKey(pin, salt, rounds) {
    const base = await crypto.subtle.importKey('raw', te.encode(pin), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function prfKey(secret, salt) {
    const base = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: te.encode('pft fingerprint') }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  // raw data key → your PIN (or fingerprint) key → this browser's key
  async function wrap(raw, key, what) { const inner = await seal(key, raw, what), packed = new Uint8Array(12 + inner.ct.byteLength); packed.set(inner.iv); packed.set(new Uint8Array(inner.ct), 12); return seal(rec.dev, packed, what + ':' + uid); }
  async function unwrap(box, key, what) { const p = await unseal(rec.dev, box, what + ':' + uid); return unseal(key, { iv: p.slice(0, 12), ct: p.slice(12) }, what); }

  // ---------- open / lock ----------
  async function open(userId) {                                        // 'open' | 'locked' | 'off' (this browser cannot encrypt: nothing is kept on the device)
    if (!usable()) return 'off';
    if (uid === userId && dek) return 'open';
    uid = userId; dek = null;
    try { rec = await kvGet('k:' + uid); } catch (e) { console.warn('vault', e); rec = null; return 'off'; }
    if (rec && rec.mode === 'lock') return 'locked';
    try {
      if (rec && rec.d) { dek = await aesKey(await unseal(rec.dev, rec.d, 'dev:' + uid)); return 'open'; }
      const raw = rnd(32);
      rec = { v: 1, kid: kid(), mode: 'device', dev: await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']), auto: 5, fails: 0, until: 0 };
      rec.d = await seal(rec.dev, raw, 'dev:' + uid);
      await kvPut([['k:' + uid, rec]]); dek = await aesKey(raw); return 'open';
    } catch (e) { console.warn('vault', e); dek = null; return 'off'; }
  }
  function waitMs() { return rec ? Math.max(0, (rec.until || 0) - Date.now()) : 0; }
  async function noteTry(good) {
    if (good) { if (rec.fails) { rec.fails = 0; rec.until = 0; await kvPut([['k:' + uid, rec]]); } return; }
    rec.fails = (rec.fails || 0) + 1;
    if (rec.fails >= FREE_TRIES) rec.until = Date.now() + Math.min(900, 30 * 2 ** (rec.fails - FREE_TRIES)) * 1000;      // 30 s, 1 min, 2 min … 15 min
    await kvPut([['k:' + uid, rec]]);
  }
  async function rawWithPin(pin) {
    if (waitMs()) throw Object.assign(new Error('wait'), { wait: waitMs() });
    let raw = null; const key = await pinKey(String(pin), rec.pin.salt, rec.pin.rounds);
    try { raw = await unwrap(rec.pin.box, key, 'pin'); } catch (e) { await noteTry(false); throw Object.assign(new Error('wrong'), { wait: waitMs(), left: Math.max(0, FREE_TRIES - rec.fails) }); }
    await noteTry(true); return raw;
  }
  async function unlockWithPin(pin) { dek = await aesKey(await rawWithPin(pin)); }

  function pinProblem(pin) {
    const p = String(pin || '');
    if (p.length < 6) return 'Use at least 6 digits.';
    if (p.length > 64) return 'Use at most 64 characters.';
    if (/^(.)\1+$/.test(p) || '01234567890123456789'.includes(p) || '98765432109876543210'.includes(p) || /^(\d{2,3})\1+$/.test(p)) return 'That PIN is too easy to guess. Choose another.';
    return '';
  }
  // A new PIN means a new data key, so anything encrypted before is of no use any more. `copy` = what the encrypted copy should hold.
  async function setPin(pin, copy) {
    const bad = pinProblem(pin); if (bad) throw new Error(bad);
    if (!rec || !dek) throw new Error('This browser cannot keep an encrypted copy, so the app lock is not available here.');
    if (copy) copy = frozen(copy);
    await settled();
    const raw = rnd(32), salt = rnd(16), key = await aesKey(raw), next = { ...rec, kid: kid(), mode: 'lock', fails: 0, until: 0 };
    delete next.d; delete next.bio;
    next.pin = { salt, rounds: PIN_ROUNDS, box: await wrap(raw, await pinKey(pin, salt, PIN_ROUNDS), 'pin') };
    const pairs = [['k:' + uid, next]];
    if (copy) pairs.push(['c:' + uid, await packCopy(key, copy)]);
    await kvPut(pairs); rec = next; dek = key;
  }
  async function removeLock(pin, copy) {
    await rawWithPin(pin); await settled();
    const raw = rnd(32), key = await aesKey(raw), next = { ...rec, kid: kid(), mode: 'device', d: await seal(rec.dev, raw, 'dev:' + uid) };
    delete next.pin; delete next.bio;
    const pairs = [['k:' + uid, next]]; if (copy) pairs.push(['c:' + uid, await packCopy(key, copy)]);
    await kvPut(pairs); rec = next; dek = key;
  }

  // ---------- fingerprint / face (a passkey on this device that releases a secret) ----------
  async function bioAvailable() { try { return usable() && !!window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); } catch (e) { return false; } }
  async function bioSecret(id, salt) {
    const got = await navigator.credentials.get({ publicKey: { challenge: rnd(32), rpId: location.hostname, allowCredentials: [{ type: 'public-key', id }], userVerification: 'required', timeout: 60000, extensions: { prf: { eval: { first: salt } } } } });
    const r = got && got.getClientExtensionResults().prf; return r && r.results && r.results.first ? new Uint8Array(r.results.first) : null;
  }
  async function addBio(pin) {
    const raw = await rawWithPin(pin), salt = rnd(32);
    const made = await navigator.credentials.create({ publicKey: {
      challenge: rnd(32), rp: { id: location.hostname, name: 'Personal Finance Tracker' }, user: { id: rnd(16), name: 'App lock on this device', displayName: 'App lock' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], timeout: 60000,
      authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'preferred', userVerification: 'required' }, extensions: { prf: { eval: { first: salt } } } } });
    const x = made.getClientExtensionResults().prf || {}, id = new Uint8Array(made.rawId);
    const secret = x.results && x.results.first ? new Uint8Array(x.results.first) : x.enabled === false ? null : await bioSecret(id, salt);
    if (!secret) throw new Error('This phone’s fingerprint sensor cannot protect a key in this browser. Your PIN still works.');
    const next = { ...rec, bio: { id, salt, box: await wrap(raw, await prfKey(secret, salt), 'bio') } };
    await kvPut([['k:' + uid, next]]); rec = next;
  }
  async function removeBio() { const next = { ...rec }; delete next.bio; await kvPut([['k:' + uid, next]]); rec = next; }
  async function unlockWithBio() {
    const secret = await bioSecret(rec.bio.id, rec.bio.salt); if (!secret) throw new Error('No answer from the fingerprint sensor. Use your PIN.');
    dek = await aesKey(await unwrap(rec.bio.box, await prfKey(secret, rec.bio.salt), 'bio')); await noteTry(true);
  }

  // ---------- the encrypted copy ----------
  const frozen = obj => ({ json: JSON.stringify(obj), dirty: !!obj.dirty });          // taken at once: a change made while encrypting belongs to the next copy
  async function packCopy(key, obj) { const f = obj.json ? obj : frozen(obj), b = await seal(key, te.encode(f.json), 'copy:' + uid); return { iv: b.iv, ct: b.ct, dirty: f.dirty, at: Date.now() }; }
  async function read(userId) {
    if (!dek || uid !== userId) return null;
    const oldKey = 'pft_cache_' + userId; let old = null;
    try { old = JSON.parse(localStorage.getItem(oldKey) || 'null'); } catch (e) {}
    if (old && old.data) {                                             // a copy from before encryption: encrypt it, check it, then erase the readable one
      try { await kvPut([['c:' + uid, await packCopy(dek, old)]]); const back = await readBox(); if (back && back.data) localStorage.removeItem(oldKey); return back || old; } catch (e) { console.warn('vault', e); return old; }
    }
    return readBox();
  }
  async function readBox() {
    try { const box = await kvGet('c:' + uid); return box ? JSON.parse(td.decode(await unseal(dek, box, 'copy:' + uid))) : null; } catch (e) { console.warn('This device’s copy could not be opened', e); return null; }
  }
  // Writes happen one after another and only the newest waiting one is kept
  function write(obj) {
    if (!dek) return Promise.resolve(false);
    waiting = frozen(obj); if (writing) return writing;
    writing = (async () => { try { while (waiting) { const o = waiting; waiting = null; if (!await sameKey()) return false; await kvPut([['c:' + uid, await packCopy(dek, o)]]); } return true; } catch (e) { console.warn('vault', e); return false; } finally { writing = null; } })();
    return writing;
  }
  async function sameKey() {
    const now = await kvGet('k:' + uid); if (now && now.kid === rec.kid) return true;
    if (!told) { told = true; notify('The app lock was changed in another tab. Reload this tab to go on.', 'info', { actionLabel: 'Reload', onAction: () => location.reload(), duration: 20000 }); }
    return false;                                                      // Drive still gets this tab’s changes
  }
  async function settled() { while (writing) await writing; }
  async function hasUnsaved(userId) { try { const b = await kvGet('c:' + userId); return !!(b && b.dirty); } catch (e) { return false; } }
  async function eraseCopy(userId) { waiting = null; await settled(); try { localStorage.removeItem('pft_cache_' + userId); } catch (e) {} if (usable()) try { await kvPut([['c:' + userId, undefined]]); } catch (e) {} }
  async function eraseAll(userId) { await eraseCopy(userId); if (usable()) try { await kvPut([['k:' + userId, undefined]]); } catch (e) {} if (uid === userId) { dek = null; rec = null; uid = null; } }

  // small secrets kept for this tab only (the Google access token): encrypted too
  const b64 = u => btoa(String.fromCharCode(...u)), unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  async function sealText(obj) { const b = await seal(dek, te.encode(JSON.stringify(obj)), 'tab:' + uid); return b64(b.iv) + '.' + b64(new Uint8Array(b.ct)); }
  async function openText(s) { try { const [iv, ct] = String(s).split('.'); return JSON.parse(td.decode(await unseal(dek, { iv: unb64(iv), ct: unb64(ct) }, 'tab:' + uid))); } catch (e) { return null; } }

  async function setAuto(min) { rec = { ...rec, auto: min }; await kvPut([['k:' + uid, rec]]); }
  return {
    usable, open, read, write, settled, hasUnsaved, eraseCopy, eraseAll, sealText, openText, kvGet, kvPut, setPin, removeLock, pinProblem, unlockWithPin, rawWithPin, addBio, removeBio, unlockWithBio, bioAvailable, waitMs, setAuto,
    isOpen: () => !!dek, hasLock: () => !!(rec && rec.mode === 'lock'), hasBio: () => !!(rec && rec.bio), autoMin: () => (rec && rec.auto) || 5
  };
})();

// =====================================================================================================
// FULL CARD NUMBERS AND CVVs ARE NEVER KEPT
// =====================================================================================================
function luhnOk(d) { let s = 0; for (let i = d.length - 1, x = 0; i >= 0; i--, x ^= 1) { let n = +d[i]; if (x) { n *= 2; if (n > 9) n -= 9; } s += n; } return s % 10 === 0; }
// Only real card numbers are touched: right first digits, right length and a correct check digit (bank reference numbers stay as they are)
function cardSafeText(text) {
  let hit = false;
  const out = String(text).replace(/(^|\D)(\d(?:[ -]?\d){12,18})(?!\d|\.\d)/g, (all, lead, m) => {
    const d = m.replace(/\D/g, '');
    const kind = (/^3[47]/.test(d) && d.length === 15) || (/^3(?:0[0-5]|[689])/.test(d) && d.length === 14) || (/^(?:4|5[1-5]|2[2-7]|6[05]|8[12]|35)/.test(d) && d.length === 16);
    if (!kind || !luhnOk(d)) return all; hit = true; return lead + 'XX' + d.slice(-4);
  }).replace(/\b(cvv2?|cvc2?|cid)\b(\s*(?:no\.?|number|code|is)?\s*[:=#-]?\s*)\d{3,4}\b/gi, (m, w) => { hit = true; return w + ' (not kept)'; });
  return { text: out, hit };
}
// "4321 8765 1234 5678", "XX5678", "5678" → XX5678
function last4Mask(v, fallback) { const d = String(v || '').replace(/\D/g, ''); return d ? 'XX' + d.slice(-4).padStart(4, '0') : (fallback || 'XX0000'); }

// =====================================================================================================
// LOCK SCREEN AND SECURITY SETTINGS
// =====================================================================================================
const PftLock = (() => {
  let after = null, soft = false, hiddenAt = 0, lastTouch = Date.now(), tick = null;
  const $ = id => document.getElementById(id);
  const waitText = ms => ms >= 60000 ? `${Math.ceil(ms / 60000)} min` : `${Math.ceil(ms / 1000)} s`;

  function say(t) { const e = $('lockError'); if (e) { e.textContent = t || ''; e.classList.toggle('hidden', !t); } }
  function showWait() {
    clearInterval(tick); const b = $('lockBtn'), f = () => { const ms = PftVault.waitMs(); b.disabled = ms > 0; if (ms > 0) say(`Too many wrong tries. Wait ${waitText(ms)}.`); else { clearInterval(tick); if (/Too many/.test($('lockError').textContent)) say(''); } };
    f(); if (PftVault.waitMs()) tick = setInterval(f, 1000);
  }
  // Resolves 'open' once unlocked, or 'forgot' when you choose to start again with Google
  function ask() {
    return new Promise(res => {
      after = res; pftGate('lock'); say(''); $('lockPin').value = ''; $('lockBioBtn').classList.toggle('hidden', !PftVault.hasBio()); showWait();
      setTimeout(() => { try { $('lockPin').focus(); } catch (e) {} }, 60);
      if (PftVault.hasBio()) bio(true);
    });
  }
  function done(how) { const f = after; after = null; clearInterval(tick); $('lockPin').value = ''; if (f) f(how); }
  async function pin(e) {
    if (e) e.preventDefault(); const b = $('lockBtn'), v = $('lockPin').value; if (!v || b.disabled) return;
    b.disabled = true; b.textContent = 'Checking…'; say('');
    try { await PftVault.unlockWithPin(v); b.disabled = false; done('open'); }
    catch (x) { $('lockPin').value = ''; b.disabled = false; if (x.wait) showWait(); else say(x.message === 'wrong' ? `That PIN is not right.${x.left <= 2 ? ` ${x.left} ${x.left === 1 ? 'try' : 'tries'} left before a pause.` : ''}` : 'Could not unlock. Try again.'); $('lockPin').focus(); }
    finally { b.textContent = 'Unlock'; }
  }
  async function bio(quiet) { try { await PftVault.unlockWithBio(); done('open'); } catch (e) { if (!quiet) say('Fingerprint was not recognised. Use your PIN.'); } }
  async function forgot() {
    const unsaved = await PftVault.hasUnsaved(pftAuth.user ? pftAuth.user.permissionId : lockUser());
    if (!confirm(`This removes the PIN and erases the copy on this device. Your data stays in your Google Drive and opens again when you sign in.${unsaved ? '\n\nWARNING: this device has changes that never reached Google Drive. They will be lost.' : ''}\n\nContinue?`)) return;
    if (soft) { await PftVault.eraseAll(pftAuth.user.permissionId); pftDrive.dirty = false; pftForgetSession(); location.reload(); return; }
    done('forgot');
  }
  function lockUser() { try { return JSON.parse(localStorage.getItem('pft_session')).user.permissionId; } catch (e) { return ''; } }

  // Lock now: a fresh start clears everything from memory. With a form open or changes not yet in Drive, the screen is covered instead, so nothing you typed is lost.
  async function lock() {
    if (!PftVault.hasLock() || document.body.classList.contains('is-locked')) return;
    saveAppDataNow(); await PftVault.settled();
    document.body.classList.add('is-locked'); $('authGate').classList.remove('hidden'); $('toastStack').replaceChildren();
    if (!pftDrive.dirty && !pftDrive.syncing && !getOpenModals().length) { location.reload(); return; }
    soft = true; if (document.activeElement) document.activeElement.blur();
    await ask(); soft = false; lastTouch = Date.now();
    document.body.classList.remove('is-locked'); $('authGate').classList.add('hidden');
  }
  const limit = () => PftVault.autoMin() * 60000;
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') hiddenAt = Date.now(); else { if (hiddenAt && Date.now() - hiddenAt >= limit()) lock(); hiddenAt = 0; } });
  ['pointerdown', 'keydown', 'scroll'].forEach(n => window.addEventListener(n, () => { lastTouch = Date.now(); }, { passive: true, capture: true }));
  setInterval(() => { if (Date.now() - lastTouch >= limit()) lock(); }, 15000);

  // while the screen is covered, no shortcut reaches the app behind it
  window.addEventListener('keydown', e => { if (soft && document.body.classList.contains('is-locked') && (e.key === 'Escape' || e.ctrlKey || e.metaKey || !$('authGate').contains(e.target))) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);

  // ---------- settings ----------
  async function openSettings() { closeModal('userSyncModal'); await render(); openModal('securityModal'); }
  async function render() {
    const box = $('securityBody'); if (!box) return;
    const on = PftVault.hasLock(), can = PftVault.isOpen(), bioCan = on && await PftVault.bioAvailable();
    const row = (ok, t, s) => `<li class="${ok ? 'ok' : 'no'}"><i>${ok ? '✓' : '!'}</i><div><b>${t}</b><span>${s}</span></div></li>`;
    box.innerHTML = `
      <ul class="sec-list">
        ${row(can, can ? 'The copy on this device is encrypted' : 'No copy is kept on this device', can ? (on ? 'AES-256, and only your PIN' + (PftVault.hasBio() ? ' or fingerprint' : '') + ' opens it.' : 'AES-256. Turn on the app lock below, so that only your PIN opens it.') : 'This browser cannot encrypt it, so your data is read from Google Drive each time.')}
        ${row(on, on ? 'App lock is on' : 'App lock is off', on ? `Asks for your PIN${PftVault.hasBio() ? ' or fingerprint' : ''} each time the app opens and after ${PftVault.autoMin()} minute${PftVault.autoMin() === 1 ? '' : 's'} away.` : 'Anyone holding your unlocked phone can open the app.')}
        ${row(true, 'No card numbers or CVVs are kept', 'Only the last 4 digits. A full number or CVV typed anywhere is removed.')}
      </ul>
      ${!can ? '' : !on ? `
      <form class="sec-form" onsubmit="PftLock.save(event)" autocomplete="off">
        <label for="secPin1">Choose a PIN (6 or more digits)</label><input id="secPin1" type="password" inputmode="numeric" autocomplete="new-password" />
        <label for="secPin2">Type it again</label><input id="secPin2" type="password" inputmode="numeric" autocomplete="new-password" />
        <p id="secError" class="sec-err hidden" role="alert"></p>
        <button id="secSave" class="btn-blue">Turn on the app lock</button>
        <p class="sec-note">There is no way to recover a forgotten PIN. You would sign in with Google again and set a new one; your data is safe in Google Drive.</p>
      </form>` : `
      <div class="sec-form">
        <label for="secAuto">Lock after this long away</label>
        <select id="secAuto" onchange="PftLock.auto(this.value)">${[1, 2, 5, 10, 15, 30].map(m => `<option value="${m}" ${m === PftVault.autoMin() ? 'selected' : ''}>${m} minute${m === 1 ? '' : 's'}</option>`).join('')}</select>
        <label for="secPinNow">Your PIN (needed for the changes below)</label><input id="secPinNow" type="password" inputmode="numeric" autocomplete="off" />
        <p id="secError" class="sec-err hidden" role="alert"></p>
        <div class="sec-btns">
          ${PftVault.hasBio() ? '<button type="button" class="btn-ghost" onclick="PftLock.bioOff()">Stop using fingerprint</button>' : bioCan ? '<button type="button" class="btn-blue" onclick="PftLock.bioOn()">Use fingerprint too</button>' : ''}
          <button type="button" class="btn-ghost" onclick="PftLock.off()">Turn off the lock</button>
          <button type="button" class="btn-ghost" onclick="closeModal('securityModal'); PftLock.lock()">Lock now</button>
        </div>
      </div>`}
      <p class="sec-note"><b>What this cannot do:</b> no app is 100% safe. Someone who can use your unlocked phone and your Google account can still open your Drive. Keep a screen lock on the phone and 2-Step Verification on your Google account.</p>`;
  }
  function err(t) { const e = $('secError'); if (e) { e.textContent = t || ''; e.classList.toggle('hidden', !t); } }
  const copyNow = () => ({ data: collectAppData(), headRev: pftDrive.headRev, dirty: pftDrive.dirty });
  async function save(e) {
    e.preventDefault(); const a = $('secPin1').value, b = $('secPin2').value; err('');
    const bad = PftVault.pinProblem(a) || (a !== b ? 'The two PINs are not the same.' : ''); if (bad) { err(bad); return; }
    const btn = $('secSave'); btn.disabled = true; btn.textContent = 'Encrypting…';
    try { await PftVault.setPin(a, copyNow()); pftRememberSession(); notify('App lock is on'); await render(); try { renderWallet(); } catch (x) {} } catch (x) { err(x.message || 'Could not turn on the lock.'); btn.disabled = false; btn.textContent = 'Turn on the app lock'; }
  }
  async function withPin(fn, okText) {
    err(''); const v = $('secPinNow').value; if (!v) { err('Type your PIN first.'); $('secPinNow').focus(); return; }
    try { await fn(v); notify(okText); await render(); } catch (x) { err(x.message === 'wrong' ? 'That PIN is not right.' : x.message === 'wait' ? `Too many wrong tries. Wait ${waitText(x.wait)}.` : x.name === 'NotAllowedError' ? 'Fingerprint was cancelled.' : (x.message || 'That did not work.')); }
  }
  return {
    ask, lock, pin, bio, forgot, openSettings, render, save,
    auto: async v => { await PftVault.setAuto(Number(v) || 5); render(); },
    bioOn: () => withPin(p => PftVault.addBio(p), 'Fingerprint unlock is on'), bioOff: () => withPin(async p => { await PftVault.rawWithPin(p); await PftVault.removeBio(); }, 'Fingerprint unlock is off'),
    off: () => withPin(async p => { await PftVault.removeLock(p, copyNow()); pftRememberSession(); }, 'App lock is off')
  };
})();
function last4Of(v) { const d = String(v || '').replace(/\D/g, '').slice(-4); return d === '0000' ? '' : d; }
