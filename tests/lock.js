// Locking while the app is in use, and a forgotten PIN.
const { open } = require('./harness');
const KEEP = async p => { await p.evaluate(async () => { saveAppDataNow(); await PftVault.settled(); }); await p.waitForFunction(() => !pftDrive.dirty && !pftDrive.syncing, null, { timeout: 15000 }); };
const pin = async (p, v) => { await p.fill('#lockPin', v); await p.click('#lockBtn'); };
// (a page in the middle of a reload is never looked at: readyState)
const locked = p => p.waitForFunction(() => document.readyState === 'complete' && typeof PftVault !== 'undefined' && !document.getElementById('gate-lock').classList.contains('hidden'), null, { timeout: 15000 });
const opened = p => p.waitForFunction(() => document.readyState === 'complete' && typeof PftVault !== 'undefined' && !document.body.classList.contains('is-locked') && pftDrive.ready, null, { timeout: 15000 });
module.exports = async ok => {
  const b = await open(), q = b.page; await q.evaluate(async () => { await PftVault.setPin('739154', { data: collectAppData(), headRev: pftDrive.headRev, dirty: false }); }); await KEEP(q);
  await q.evaluate(() => { openTransactionModal(); document.getElementById('txnRemarksInput').value = 'half typed'; PftLock.lock(); }); await locked(q); await q.keyboard.press('Escape'); await q.keyboard.press('Control+k');
  ok(await q.evaluate(() => getOpenModals().length === 1 && !document.getElementById('cmdk').classList.contains('on') && getComputedStyle(document.getElementById('transactionModal')).display === 'none'), 'locked with a form open: it is covered, and shortcuts do not reach it');
  await pin(q, '739154'); await opened(q); ok(await q.inputValue('#txnRemarksInput') === 'half typed', 'and what you typed is still there'); await q.evaluate(() => closeModal('transactionModal'));
  await q.clock.fastForward(6 * 60000); await locked(q); ok(true, 'the app locks itself after 5 minutes without use');
  // forgot the PIN: this device's copy goes, Drive stays
  await q.click('.lock-forgot'); await q.waitForFunction(() => document.readyState === 'complete' && typeof PftVault !== 'undefined' && !document.getElementById('gate-signin').classList.contains('hidden') && !document.getElementById('gateSignInBtn').disabled, null, { timeout: 15000 }); ok(await q.evaluate(async () => !(await PftVault.kvGet('c:1001')) && !(await PftVault.kvGet('k:1001')) && transactions.length === 0), 'forgotten PIN: the copy and its key are erased');
  await q.evaluate(() => pftSignIn()); await opened(q); ok(await q.evaluate(() => transactions.length > 500 && !PftVault.hasLock()), 'and everything opens again from Google Drive');
  ok(!b.state.errors.length, 'no script errors', b.state.errors.join(' | ')); await b.close();
};
