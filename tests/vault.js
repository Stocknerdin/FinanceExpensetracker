// The encrypted copy on the device, the app lock, and full card numbers never being kept.
const { open } = require('./harness');
const KEEP = async p => { await p.evaluate(async () => { saveAppDataNow(); await PftVault.settled(); }); await p.waitForFunction(() => !pftDrive.dirty && !pftDrive.syncing, null, { timeout: 15000 }); };
const raw = p => p.evaluate(async () => {                                      // everything this browser holds, as text
  const out = []; for (let i = 0; i < localStorage.length; i++) out.push(localStorage.key(i) + '=' + localStorage.getItem(localStorage.key(i))); for (let i = 0; i < sessionStorage.length; i++) out.push(sessionStorage.key(i) + '=' + sessionStorage.getItem(sessionStorage.key(i)));
  const box = await PftVault.kvGet('c:1001'); return { text: out.join('\n'), copy: box ? new TextDecoder('latin1').decode(new Uint8Array(box.ct)) : '', size: box ? box.ct.byteLength : 0 }; });
const pin = async (p, v) => { await p.fill('#lockPin', v); await p.click('#lockBtn'); };
// (a page in the middle of a reload is never looked at: readyState)
const locked = p => p.waitForFunction(() => document.readyState === 'complete' && typeof PftVault !== 'undefined' && !document.getElementById('gate-lock').classList.contains('hidden'), null, { timeout: 15000 });
const opened = p => p.waitForFunction(() => document.readyState === 'complete' && typeof PftVault !== 'undefined' && !document.body.classList.contains('is-locked') && pftDrive.ready, null, { timeout: 15000 });
module.exports = async ok => {
  const a = await open({ edit: d => { d.creditCards[0].mask = '4111 1111 1111 1111'; d.creditCards[0].notes = 'CVV: 123, card 4111-1111-1111-1111'; } }), { page: p, state } = a, ev = (f, x) => p.evaluate(f, x);
  // ---- full numbers
  ok(await ev(() => creditCards[0].mask === 'XX1111' && !/123|4111/.test(creditCards[0].notes)), 'a full number and CVV from an older version are cut on opening', await ev(() => creditCards[0].mask + ' ' + creditCards[0].notes));
  await KEEP(p); await ev(() => { creditCards[1].notes = 'x'; }); await KEEP(p); ok(!/4111 ?1111|CVV: 123/.test(JSON.stringify(state.data)), 'and are gone from the file in Google Drive after the next save');
  const T = await ev(() => ['card 4111 1111 1111 1111.', '378282246310005', 'NEFT ref 4111111111111112', 'UPI 412345678901', 'cvv 987', 'CVC: 1234', 'room 123', '₹4,11,111.11 on 12-12-2026', 'IMPS 5105105105105100 ok'].map(x => cardSafeText(x).text));
  ok(JSON.stringify(T) === JSON.stringify(['card XX1111.', 'XX0005', 'NEFT ref 4111111111111112', 'UPI 412345678901', 'cvv (not kept)', 'CVC (not kept)', 'room 123', '₹4,11,111.11 on 12-12-2026', 'IMPS XX5100 ok']), 'only real card numbers and CVVs are removed; bank references and amounts stay', JSON.stringify(T));
  await ev(() => openTransactionModal()); await p.fill('#txnRemarksInput', 'paid with 5105 1051 0510 5100'); await p.press('#txnRemarksInput', 'Tab'); ok(await p.inputValue('#txnRemarksInput') === 'paid with XX5100', 'a number typed in a note is cut at once', await p.inputValue('#txnRemarksInput')); await ev(() => closeModal('transactionModal'));
  await ev(() => openEditBankOrCardModal('CARD', 'C1')); ok(await p.inputValue('#acMaskInput') === '1111' && await p.getAttribute('#acMaskInput', 'maxlength') === '4', 'the card form holds 4 digits only'); await ev(() => closeModal('accountCardEditModal'));
  // ---- encrypted copy
  await KEEP(p); let r = await raw(p); ok(r.size > 50000 && !/Test Bank|transactions|Salary/.test(r.copy), 'the copy on the device is encrypted', String(r.size)); ok(!/pft_cache_|Test Bank|"token"|"tok"/.test(r.text), 'nothing readable is left in the browser’s storage, not even the Google access');
  ok(await ev(async () => { const rec = await PftVault.kvGet('k:1001'); return rec.dev.extractable === false && rec.dev.algorithm.length === 256; }), 'the browser never lets its key out');
  const before = await ev(() => JSON.stringify([transactions.length, bankAccounts, creditCards]));
  await p.reload(); await opened(p); ok(await ev(() => JSON.stringify([transactions.length, bankAccounts, creditCards])) === before, 'the same data opens again after a reload');
  // an older version's readable copy, with a change that never reached Drive, is taken over and erased
  await ev(async () => { const d = collectAppData(); d.bankAccounts = JSON.parse(JSON.stringify(d.bankAccounts)); d.bankAccounts[1].name = 'Changed Offline'; const rev = pftDrive.headRev; await PftVault.eraseAll('1001'); localStorage.setItem('pft_cache_1001', JSON.stringify({ data: d, headRev: rev, dirty: true })); });
  await p.reload(); await opened(p); ok(await ev(() => bankAccounts[1].name === 'Changed Offline' && !localStorage.getItem('pft_cache_1001')), 'the readable copy of version 87 is encrypted, its unsaved change is kept, and the old copy is erased'); await ev(() => pftRefreshTokenIfNeeded(true)); await p.waitForFunction(() => !pftDrive.fromDevice && pftDrive.ready, null, { timeout: 15000 }); await KEEP(p);
  ok(state.data.bankAccounts[1].name === 'Changed Offline', 'and that change reaches Google Drive');
  // ---- the lock
  ok(await ev(() => ['123456', '111111', '121212', '12345', '987654'].every(x => PftVault.pinProblem(x)) && !PftVault.pinProblem('739154')), 'easy PINs are refused');
  await ev(() => PftLock.openSettings()); await p.fill('#secPin1', '739154'); await p.fill('#secPin2', '739155'); await p.click('#secSave'); ok(/not the same/.test(await p.innerText('#secError')), 'two different PINs are refused');
  await p.fill('#secPin2', '739154'); await p.click('#secSave'); await p.waitForFunction(() => PftVault.hasLock(), null, { timeout: 15000 }); await p.waitForSelector('#secPinNow'); await a.shot('security');
  ok(await ev(async () => { const rec = await PftVault.kvGet('k:1001'); return !rec.d && rec.pin.rounds >= 600000 && !JSON.stringify(rec).includes('739154'); }), 'with a lock, the key exists only behind the PIN'); await ev(() => closeModal('securityModal')); await KEEP(p);
  await p.reload(); await locked(p); ok(await ev(() => transactions.length === 0 && bankAccounts.length === 0 && getComputedStyle(document.getElementById('tab-overview').closest('main') || document.querySelector('header')).display === 'none'), 'locked: no data is loaded and nothing shows behind the lock'); await a.shot('locked');
  await pin(p, '000001'); await p.waitForFunction(() => /not right/.test(document.getElementById('lockError').textContent), null, { timeout: 15000 }); ok(await ev(() => !PftVault.isOpen() && document.body.classList.contains('is-locked')), 'a wrong PIN opens nothing');
  await pin(p, '739154'); await opened(p); ok(await ev(() => transactions.length > 500 && !!pftAuth.token), 'the right PIN opens the app and Google Drive stays connected');
  // five wrong tries → a pause that also survives a reload
  await p.reload(); await locked(p); for (let i = 0; i < 5; i++) { await p.waitForFunction(() => !document.getElementById('lockBtn').disabled); await pin(p, '00000' + i); await p.waitForFunction(() => document.getElementById('lockBtn').textContent === 'Unlock', null, { timeout: 15000 }); await p.waitForTimeout(30); }
  ok(/Too many wrong tries/.test(await p.innerText('#lockError')) && await p.isDisabled('#lockBtn'), 'five wrong tries bring a pause', await p.innerText('#lockError'));
  await p.reload(); await locked(p); await p.waitForTimeout(100); ok(await p.isDisabled('#lockBtn'), 'a reload does not skip the pause'); await p.clock.fastForward(35000); await p.waitForFunction(() => !document.getElementById('lockBtn').disabled); await pin(p, '739154'); await opened(p);
  ok(!state.errors.length, 'no script errors', state.errors.join(' | ')); await a.close();
};
