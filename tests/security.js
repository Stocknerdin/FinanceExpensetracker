// Hostile or damaged input, a dropped connection, and a large ledger.
const { open, fixture } = require('./harness');
module.exports = async ok => {
  const a = await open(), { page, state } = a;
  const X = "<img src=x onerror='window.__x=1'>";
  const fmt = await page.evaluate(X => { openStatementModal(); document.getElementById('stmtPasteBox').value = `Date ${X},Description ${X},Amount\n2026-12-01,Shop ${X},100.00`; previewStatementImport(); return document.getElementById('stmtPreview').innerText; }, X);
  await page.waitForTimeout(300);
  ok(/onerror/.test(fmt) && await page.evaluate(() => !window.__x && !document.querySelector('#stmtPreview img')), 'SEC-01: code in a statement file is shown as text, never run');
  await page.evaluate(() => { closeModal('statementModal'); switchTab('banks'); openEditBankOrCardModal('BANK', 'B1'); });
  await page.fill('#acDisplayNameInput', X); await page.locator('#acDisplayNameInput').blur(); await page.evaluate(() => saveAccountOrCardFromModal()); await page.waitForTimeout(200);
  ok(await page.evaluate(() => !window.__x && !document.querySelector('img[src=x]')), 'SEC-02: code typed as an account name is not run');
  const mail = await page.evaluate(() => { let worst = 0; for (const s of ['Rs 100 debited ' + 'x'.repeat(400000), '<style '.repeat(60000) + 'Rs 100 debited']) for (const mimeType of ['text/plain', 'text/html']) { const t = performance.now(), text = gmBodyText({ mimeType, body: { data: btoa(s) } }); gmParse({ subject: 'debited', text, ts: Date.now() }); worst = Math.max(worst, performance.now() - t); } return worst; });
  ok(mail < 6000, 'SEC-03: a hostile email cannot freeze the page', Math.round(mail) + ' ms');
  const emi = await page.evaluate(() => { const i = recurringItems[0], log = () => { openLogEmiModal(i.id); confirmLogEmiPayment(); return i.clearedMonths; }; const r = [i.clearedMonths, log(), log()]; skipDuplicateTransaction(); r.push(i.clearedMonths); log(); document.getElementById('dupExistingRemarkInput').value = 'a'; document.getElementById('dupIncomingRemarkInput').value = 'b'; confirmAddDuplicateWithRemarks(); return r.concat(i.clearedMonths).join(); });
  ok(emi === '7,8,8,8,9', 'a skipped duplicate EMI payment is not counted as paid', emi);
  const bad = await page.evaluate(() => { const n = transactions.length, b = JSON.parse(JSON.stringify(collectAppData())); ['transactions', 'bankAccounts', 'creditCards', 'recurringItems', 'baselineSnapshot'].forEach(k => b[k].splice(1, 0, null, 'x', 5)); applyAppData(b, { merge: true }); pftAfterDataApplied(); return [n, transactions.length, bankAccounts.length, creditCards.length]; });
  ok(bad[0] === bad[1] && bad[2] === 3 && bad[3] === 2 && !state.errors.length, 'damaged entries in a backup are left out, the rest is kept', JSON.stringify(bad) + state.errors.join());
  await a.close();

  // the connection drops while reconnecting: later edits must still be kept on the device, then reach Drive
  const b = await open(); let down = true;
  await b.page.evaluate(() => sessionStorage.removeItem('pft_token')); await b.page.reload();
  await b.page.waitForFunction(() => pftDrive.ready && pftDrive.fromDevice && pftAuth.tokenClient);
  await b.page.context().route(/drive\/v3\/files\?/, r => down ? r.abort() : r.fallback());
  await b.page.evaluate(() => pftRefreshTokenIfNeeded(true)); await b.page.waitForFunction(() => !pftAuth.refreshing);
  await b.page.evaluate(() => { transactions[0].remarks = 'AFTER-DROP'; scheduleSave(); });
  ok(await b.page.waitForFunction(() => (localStorage.getItem(pftCacheKey()) || '').includes('AFTER-DROP'), null, { timeout: 5000 }).then(() => true, () => false), 'an edit after a failed reconnect is kept on the device');
  down = false; await b.page.evaluate(() => pftSyncNowFromUi());
  for (let i = 0; i < 80 && !JSON.stringify(b.state.data).includes('AFTER-DROP'); i++) await b.page.waitForTimeout(100);
  ok(JSON.stringify(b.state.data).includes('AFTER-DROP'), 'and reaches Drive once the connection is back'); await b.close();

  // a large ledger
  const d = fixture(), base = d.transactions.length; for (let id = 10000; d.transactions.length < 25000; id++) d.transactions.push({ ...d.transactions[id % base], id });
  const c = await open({ data: d });
  const ms = await c.page.evaluate(() => { const t = performance.now(); ['overview', 'subs', 'banks', 'ledger', 'category', 'balancesheet'].forEach(switchTab); return performance.now() - t; });
  ok(ms < 8000 && !c.state.errors.length, '25,000 entries: every screen opens', Math.round(ms) + ' ms ' + c.state.errors.join()); await c.close();
};
