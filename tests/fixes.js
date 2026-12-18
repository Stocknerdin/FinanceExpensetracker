// Forms, deletes, undo, editing in tables, shortcuts, the Gmail review and wording.
const { open } = require('./harness');
module.exports = async ok => {
  const a = await open(), { page, state } = a, ev = (f, x) => page.evaluate(f, x);
  const body = () => ev(() => document.activeElement === document.body);
  // ---- BUG-02
  await ev(() => openTransactionModal());
  const pick = async (id, v) => { await page.selectOption('#' + id, v); return page.inputValue('#txnFlowSelect'); };
  ok(await ev(() => { const c = document.getElementById('txnCatSelect').value; return categoryKind(c) === 'spend' && document.getElementById('txnFlowSelect').value === 'Expense'; }), 'BUG-02: the form opens with a matching sub-category and flow');
  ok(await pick('txnSubCatSelect', 'Cashback & Rewards') === 'Income', 'BUG-02: income → Money in'); ok(await pick('txnSubCatSelect', 'Rent') === 'Expense', 'BUG-02: spending → Money out');
  ok(await pick('txnSubCatSelect', 'Investment Redemption') === 'Income' && await pick('txnSubCatSelect', 'Mutual Funds') === 'Expense', 'BUG-02: investment back → Money in, investment → Money out');
  ok(await pick('txnCatSelect', 'Income & Inflows') === 'Income', 'BUG-02: choosing a category sets it too');
  await page.selectOption('#txnSubCatSelect', 'Rent'); await page.selectOption('#txnFlowSelect', 'Income'); await page.fill('#txnRemarksInput', 'x');
  ok(await page.inputValue('#txnFlowSelect') === 'Income', 'BUG-02: your own choice of flow stays'); await page.selectOption('#txnFlowSelect', 'Expense');
  // ---- UI-05 / UI-08 in that form
  const n0 = await ev(() => transactions.length); await page.fill('#txnAmountInput', ''); await page.click('#transactionModal button:has-text("Save Transaction")');
  ok(await ev(() => document.getElementById('txnAmountInput').getAttribute('aria-invalid') === 'true' && /greater than 0/.test(document.getElementById('err-txnAmountInput').textContent) && getOpenModals().length === 1), 'UI-05: the message is inside the form, at the field');
  await page.fill('#txnAmountInput', '5'); ok(await ev(() => !document.getElementById('err-txnAmountInput') && !document.getElementById('txnAmountInput').hasAttribute('aria-invalid')), 'UI-05: it goes away when you type');
  ok(await ev(() => { const m = document.getElementById('transactionModal'); return m.getAttribute('role') === 'dialog' && m.getAttribute('aria-modal') === 'true' && !!document.getElementById(m.getAttribute('aria-labelledby')); }), 'UI-08: it is a named dialog');
  let inside = true; for (let i = 0; i < 24; i++) { await page.keyboard.press('Tab'); inside = inside && await ev(() => document.getElementById('transactionModal').contains(document.activeElement)); } ok(inside, 'UI-08: Tab stays inside'); await page.keyboard.press('Escape'); ok(await ev(() => !getOpenModals().length), 'UI-08: Esc closes it');
  await ev(() => { switchTab('overview'); document.getElementById('budgetBtn').focus(); }); await page.keyboard.press('Enter'); await page.waitForTimeout(120);
  ok(await ev(() => { const m = document.getElementById('budgetModal'); return m.getAttribute('role') === 'dialog' && m.contains(document.activeElement); }), 'UI-08: Budgets is a dialog with the focus inside'); await page.keyboard.press('Escape'); ok(await ev(() => document.activeElement.id === 'budgetBtn'), 'UI-08: the focus goes back to its button');
  // ---- reversible cycle in the ledger
  const name = 'E2E_TEST_ITEM_DELETE_ME', base = await ev(() => JSON.stringify([transactions.length, bankAccounts.map(b => b.balance), otherAssets.length, recurringItems.length, ALL_CATEGORIES.length, categoryRules.length]));
  await ev(() => openTransactionModal()); await page.selectOption('#txnSubCatSelect', 'Rent'); await page.selectOption('#txnAccountSelect', 'B1'); await page.fill('#txnAmountInput', '123.45'); await page.fill('#txnRemarksInput', name); await page.click('#transactionModal button:has-text("Save Transaction")');
  await page.waitForFunction(() => pftSaveState === 'saved' && !pftDrive.dirty, null, { timeout: 15000 }); await a.enter();
  ok(await ev(n => transactions.some(t => t.remarks === n && t.amount === 123.45), name), 'a new entry survives a reload');
  await ev(n => { const t = transactions.find(x => x.remarks === n); window.deleteTransaction(t.id); }, name); await page.click('.toast-action:has-text("Undo")'); ok(await ev(n => transactions.some(t => t.remarks === n), name), 'Undo brings a deleted entry back');
  await ev(n => window.deleteTransaction(transactions.find(x => x.remarks === n).id), name);
  // ---- BUG-03
  await ev(() => switchTab('banks'));
  const del = await ev(() => ['B1', 'B2', 'B3', 'C1', 'C2'].map(id => [id, entityUse(id)]));
  ok(del[0][1] && !del[1][1] && /recurring item/.test(del[2][1]) && del[3][1] && !del[4][1], 'BUG-03: accounts in use are locked, a loan counts as use', JSON.stringify(del));
  ok(await ev(() => { window.deleteEntity('B1'); window.deleteEntity('B3'); return bankAccounts.length; }) === 3, 'BUG-03: a locked account is not deleted'); await a.shot('banks');
  await page.locator('#tab-banks button:text-is("Delete")').first().click(); ok(await ev(() => !bankAccounts.some(b => b.id === 'B2')), 'BUG-03: an unused account can be deleted'); await page.locator('.toast-action').last().click(); ok(await ev(() => bankAccounts.some(b => b.id === 'B2')), 'BUG-03: and brought back with Undo');
  // ---- categories
  await ev(() => switchTab('category')); await page.click('button[onclick="addCategory()"]'); ok(await ev(() => document.getElementById('newCatName').getAttribute('aria-invalid') === 'true'), 'UI-05: an empty category name is marked');
  await page.click('button[onclick="addNewCategoryMappingRule()"]'); ok(await ev(() => document.getElementById('newRuleSubCat').getAttribute('aria-invalid') === 'true'), 'UI-05: an empty sub-category name is marked');
  await page.fill('#newCatName', name); await page.click('button[onclick="addCategory()"]'); ok(await ev(n => ALL_CATEGORIES.includes(n), name), 'a category can be added');
  await ev(n => window.deleteCategory(n), name); ok(await ev(n => !ALL_CATEGORIES.includes(n), name), 'and deleted while empty'); await page.locator('.toast-action').last().click(); ok(await ev(n => ALL_CATEGORIES.includes(n) && !!appSettings.categoryKinds[n], name), 'UI-05: Undo brings the category and its type back'); await ev(n => window.deleteCategory(n), name);
  ok(await ev(() => { window.deleteCategory('Groceries'); return ALL_CATEGORIES.includes('Groceries') && [...document.querySelectorAll('#catListBody .cat-del-locked')].length > 5; }), 'BUG-03: categories in use show a locked Delete');
  const total = await ev(() => categoryRules.length); await ev(n => { categoryRules.unshift({ sub: n, cat: 'Shopping' }); renderCategoryTab(); }, name); await page.fill('#catRuleSearch', name); ok(await page.locator('#categoryRulesTableBody tr').count() === 1, 'the search finds the one row');
  await page.locator('#categoryRulesTableBody button:text-is("Delete")').click(); await page.fill('#catRuleSearch', ''); ok(await page.locator('#categoryRulesTableBody tr').count() === total, 'UI-09.7: clearing the search shows every row again');
  // ---- BUG-05
  const row = page.locator('#categoryRulesTableBody tr').nth(3), inp = row.locator('input').first(); await inp.fill('My New Name'); await inp.press('Enter'); await page.waitForTimeout(80);
  ok(!(await body()) && await ev(() => document.activeElement.value === 'My New Name'), 'BUG-05: after Enter the field keeps the focus'); ok(/My New Name/.test(await page.locator('#toastStack').innerText()), 'BUG-05: the message shows the new name', await page.locator('#toastStack').innerText());
  await inp.fill('Second Name'); await inp.press('Tab'); await page.waitForTimeout(80); ok(await ev(() => document.activeElement.tagName === 'SELECT' && !!document.activeElement.closest('#categoryRulesTableBody')), 'BUG-05: Tab lands on the next field');
  await ev(() => document.activeElement.blur()); await page.keyboard.press('4'); await page.keyboard.press('n'); ok(await ev(() => activeTab === 'category' && !getOpenModals().length), 'BUG-05: keys typed right after an edit are not shortcuts'); await page.waitForTimeout(1300); await page.keyboard.press('4'); ok(await ev(() => activeTab) === 'ledger', 'shortcuts work again a moment later');
  await ev(() => { switchTab('balancesheet'); document.getElementById('otherAssetsCard').scrollIntoView({ behavior: 'instant' }); }); const oa = page.locator('#otherAssetsTableBody tr'); await oa.nth(0).locator('input[type=text]').first().fill('Deposit X'); await oa.nth(1).locator('input[type=text]').first().click(); await page.waitForTimeout(80);
  ok(await ev(() => otherAssets[0].name === 'Deposit X' && document.activeElement.value === 'Car'), 'BUG-05: clicking another field after an edit lands there'); await oa.nth(1).locator('input[type=text]').first().fill('Car 2'); await oa.nth(0).locator('button:text-is("Del")').click(); ok(await ev(() => otherAssets.length === 1 && otherAssets[0].name === 'Car 2'), 'BUG-05: a click straight from an edit still counts');
  await page.locator('.toast-action').last().click(); ok(await ev(() => otherAssets.length === 2), 'UI-05: Undo brings the asset back');
  for (const [b, f] of [['addManualInvestmentEntry()', 'newInvName'], ['addOtherAsset()', 'newAssetName']]) { await page.click(`button[onclick="${b}"]`); ok(await ev(i => document.getElementById(i).getAttribute('aria-invalid') === 'true', f), `UI-05: ${f} is marked when empty`); }
  ok(await ev(() => JSON.stringify([transactions.length, bankAccounts.map(b => b.balance), otherAssets.length, recurringItems.length, ALL_CATEGORIES.length, categoryRules.length])) === base, 'counts and balances are back where they started');
  // ---- UI-06
  await ev(() => { setPeriod('ALLTIME'); switchTab('ledger'); setLedgerRows(50); }); const opts = await ev(() => document.querySelectorAll('#ledgerTableBody option').length); ok(opts === 0 && await page.locator('#ledgerTableBody tr').count() === 50, 'UI-06: 50 rows hold no drop-down options', String(opts));
  const chip = page.locator('#ledgerTableBody .led-cat').first(); await chip.click(); ok(await page.locator('#ledgerTableBody select').count() === 1, 'UI-06: a click opens one drop-down'); await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.waitForTimeout(50);
  const id = await ev(() => Number(document.querySelector('#ledgerTableBody tr').id.replace('ledger-row-', ''))), was = await ev(i => { const t = transactions.find(x => x.id === i); return [t.sub, t.cat]; }, id);
  await ev(() => document.activeElement.blur()); await page.locator(`#ledger-row-${id} .led-chip`).first().click(); await page.locator(`#ledger-row-${id} select`).selectOption('Books'); await page.waitForTimeout(80); ok(await ev(i => { const t = transactions.find(x => x.id === i); return t.sub === 'Books' && t.cat === 'Education'; }, id), 'UI-06: choosing changes the entry'); await ev(([i, w]) => { const t = transactions.find(x => x.id === i); [t.sub, t.cat] = w; }, [id, was]); await a.shot('ledger');
  // ---- Gmail review (from v84)
  const gm = await ev(() => { gmState = { rows: [['Zeta', 5, 'Others'], ['Alpha', 900, 'Books'], ['Mid', 70, 'Movies']].map(([desc, amount, sub], i) => ({ gid: 'g' + i, date: '2026-12-0' + (i + 1), accId: 'B1', desc, amount, sub, flow: 'Expense', include: sub !== 'Others', subject: 's' })), skipped: [], stmts: [] }; gmRenderReview(); const names = () => [...document.querySelectorAll('#gmailBody .gm-desc')].map(x => x.textContent).join(); const o = [names()]; gmSortBy('amount'); o.push(names()); gmSortBy('amount'); o.push(names()); gmSortBy('amount'); o.push(names()); gmSortBy('desc'); o.push(names()); gmSetAcc(0, 'C1'); o.push(gmState.rows[0].include); gmSetSub(0, 'Books'); o.push(gmState.rows[0].include); return o; });
  ok(JSON.stringify(gm) === JSON.stringify(['Zeta,Alpha,Mid', 'Alpha,Mid,Zeta', 'Zeta,Mid,Alpha', 'Zeta,Alpha,Mid', 'Alpha,Mid,Zeta', false, true]), 'Gmail review: sorting, and Others un-ticked until you choose a sub-category', JSON.stringify(gm));
  // ---- wording
  await ev(() => switchTab('subs')); const sub = await page.locator('#recurringTableBody').innerText(); ok(/Actual: ₹9,000/.test(sub) && !/·\s*·|·\s*Actual/.test(sub), 'UI-09.1: no stray dots without a loan rate'); await ev(() => switchTab('balancesheet')); ok(!/·\s+·|—\s*·/.test(await page.locator('#tab-balancesheet').innerText()), 'UI-09.1: none on the balance sheet');
  await ev(() => openAddBankAccountModal()); ok(/Savings/.test(await page.getAttribute('#acDisplayNameInput', 'placeholder')), 'UI-09.2: a bank example for a bank'); await ev(() => closeModal('accountCardEditModal'));
  const mv = await ev(() => ['Y:2025', 'M:2026-11', 'Y:2026'].map(p => { setPeriod(p); return auroraInsights().find(i => /mover/.test(i.k))?.k || ''; })); ok(/Dec 25 vs Nov 25/.test(mv[0]) || mv[0] === '', 'UI-09.5: the mover follows the chosen year', mv.join(' | ')); ok(/Nov 26 vs Oct 26/.test(mv[1]) && /Nov 26 vs Oct 26/.test(mv[2]), 'UI-09.5: and the chosen month', mv.join(' | '));
  // ---- field names everywhere
  const bare = []; for (const t of ['overview', 'subs', 'banks', 'ledger', 'category', 'balancesheet']) { await ev(x => switchTab(x), t); await page.waitForTimeout(200); bare.push(...await ev(() => [...document.querySelectorAll('input:not([type=hidden]),select,textarea')].filter(c => (!c.id && !c.name) || !(c.getAttribute('aria-label') || c.getAttribute('aria-labelledby') || (c.labels && c.labels.length))).map(c => c.id || c.outerHTML.slice(0, 80)))); } ok(!bare.length, 'UI-08: every field has a name and a label', [...new Set(bare)].join(' ; '));
  ok(!state.errors.length, 'no script errors', state.errors.join(' | ')); await a.close();
};
