// The ten problems fixed in version 2.4, one by one. Every figure is invented.
const { open } = require('./harness');
const loan = (over = {}) => ({ id: 'E1', name: 'Loan A', type: 'EMI & Loan', cycle: 'Monthly', amount: 9000, baseEmi: 9000, monthlyEquiv: 9000, status: 'Active', paidVia: 'B1', dueWindow: '5th of every month', startEnd: 'Jun 2026 → May 2027 (12m)', clearedMonths: 6, totalMonths: 12, interestRate: '', interestType: '', ...over });
const bill = (id, name, day, amount, over = {}) => ({ id, name, type: 'Fixed Expense', cycle: 'Monthly', amount, monthlyEquiv: amount, status: 'Active', paidVia: 'B1', dueWindow: day, startEnd: 'Ongoing', ...over });
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const save = p => p.evaluate(() => { saveAppDataNow(); return pftSyncNow(); });
const eqOf = ok => (x, y, m) => ok(JSON.stringify(x) === JSON.stringify(y), m, JSON.stringify(x));

async function sync(ok) {                                    // 1, 2, 3
  const eq = eqOf(ok), a = await open(), p = a.page, D = () => a.state.data; await p.waitForTimeout(300);
  // without a common copy (data last saved by an older version) the app asks; Esc changes nothing anywhere
  D().transactions.push({ id: 99001, date: '2026-12-18', sub: 'Rent', cat: 'Home & Rent', accountId: 'B1', flow: 'Expense', amount: 777, emiId: '', remarks: 'OTHER DEVICE' }); a.state.rev += 3; const saves = a.state.saves;
  await p.evaluate(() => { pftDrive.base = null; transactions[0].remarks = 'HERE'; saveAppDataNow(); pftSyncNow(); });
  await p.waitForFunction(() => getOpenModals().some(m => m.id === 'syncChoiceModal')); await p.keyboard.press('Escape'); await p.waitForTimeout(400);
  eq([a.state.saves - saves, D().transactions.some(t => t.remarks === 'OTHER DEVICE'), await p.evaluate(() => [pftDrive.paused, pftDrive.dirty, transactions[0].remarks])], [0, true, [true, true, 'HERE']], '1: Esc on the two-copies question sends nothing and loses nothing');
  await p.evaluate(() => { transactions[0].remarks = 'HERE 2'; saveAppDataNow(); return pftSyncNow(); }); eq([a.state.saves - saves, await p.evaluate(() => getOpenModals().length)], [0, 0], '1: nothing is sent until you choose, and it does not keep asking');
  await p.evaluate(() => { pftSyncNowFromUi(); }); await p.waitForFunction(() => getOpenModals().length); await p.click('#syncChoiceModal button:has-text("Use the copy in Google Drive")'); await p.waitForFunction(() => pftSaveState === 'saved');
  eq(await p.evaluate(() => [transactions.some(t => t.remarks === 'OTHER DEVICE'), transactions.some(t => t.remarks === 'HERE 2')]), [true, false], '1: “Sync now” asks again and the choice is followed');

  // 2: the app was opened without internet, Google's sign-in never loaded
  const off = r => r.abort(); await p.route('**/gsi/client**', off); await p.evaluate(() => sessionStorage.removeItem('pft_token')); await p.reload(); await p.waitForFunction(() => !document.body.classList.contains('is-locked'));
  eq(await p.evaluate(() => { transactions[0].remarks = 'TYPED OFFLINE'; saveAppDataNow(); return [!!pftAuth.tokenClient, pftDrive.fromDevice]; }), [false, true], '2: started offline from this device’s copy');
  await p.evaluate(() => pftSyncNowFromUi()); await p.waitForTimeout(300); ok(/Could not reach Google/.test(await p.innerText('#toastStack')), '2: still offline: Reconnect says why');
  await p.unroute('**/gsi/client**', off); await p.evaluate(() => pftSyncNowFromUi()); await p.waitForFunction(() => pftSaveState === 'saved' && !pftDrive.dirty, null, { timeout: 15000 });
  ok(D().transactions.some(t => t.remarks === 'TYPED OFFLINE'), '2: back online, Reconnect works without a reload and the change reaches Drive');

  // 3: a monthly copy that fails is not ticked off
  let broken = true, copies = 0; await p.route('**/files/f1/copy**', r => { copies++; return r.fulfill({ status: r.request().method() === 'OPTIONS' ? 204 : broken ? 500 : 200, headers: CORS, contentType: 'application/json', body: broken ? '{"error":{"message":"x"}}' : '{"id":"c1"}' }); });
  await p.evaluate(() => { appSettings.lastBackupYm = '2026-11'; transactions[0].remarks = 'b1'; }); await save(p);
  ok(await p.evaluate(() => appSettings.lastBackupYm === '2026-11' && !pftDrive.dirty && /backup copy could not be made/.test(document.getElementById('toastStack').innerText)), '3: a failed monthly copy is reported, stays due, and the data itself is saved');
  broken = false; await p.evaluate(() => { pftBackupTry -= 2 * 3600000; transactions[0].remarks = 'b2'; }); await save(p); eq([await p.evaluate(() => appSettings.lastBackupYm), copies >= 2], ['2026-12', true], '3: and made with a later save');
  ok(!a.state.errors.length, 'sync: no script errors', a.state.errors.join(' | ')); await a.close();
}

async function bills(ok) {                                   // 4, 6, 7, 8
  const eq = eqOf(ok), list = p => p.evaluate(() => getUpcomingBills(30).filter(b => b.itemId).map(b => `${b.itemId} ${dateToStr(b.due)}`));
  const a = await open({ edit: d => { d.recurringItems = [loan(), bill('F1', 'Garden Help', '5th of every month', 1500), bill('F2', 'Gym Y', '25th of every month', 1000), bill('F3', 'Never Recorded', '4th of every month', 640), bill('F4', 'Water Tank', '5th–20th of every month', 700)];
    const t = (id, date, amount, billId) => d.transactions.push({ id, date, month: '', sub: 'Household Items', cat: 'Household', accountId: 'B1', flow: 'Expense', amount, emiId: '', remarks: 'x', billId }); t(90001, '2026-11-05', 1500, 'F1'); t(90002, '2026-11-24', 1000, 'F2'); t(90003, '2026-11-06', 700, 'F4'); } }), p = a.page;
  eq(await list(p), ['E1 2026-12-05', 'F1 2026-12-05', 'F4 2026-12-20', 'F2 2026-12-25', 'F3 2027-01-04', 'E1 2027-01-05', 'F1 2027-01-05', 'F4 2027-01-05'], '4: an unpaid EMI and bill are overdue; inside its due window it is not late; one never recorded is not called late');
  ok(/2 overdue|3 overdue/.test(await p.innerText('#auroraWeekList')) && await p.locator('#auroraWeekList .late:text-is("Overdue")').count() === 3, '4: the overview says Overdue (EMI, bill and card)');
  await p.evaluate(() => { openLogEmiModal('F2'); confirmLogEmiPayment(); openLogEmiModal('E1'); confirmLogEmiPayment(); openLogEmiModal('F1'); billAlreadyPaid(); });
  eq(await list(p), ['F4 2026-12-20', 'F3 2027-01-04', 'E1 2027-01-05', 'F1 2027-01-05', 'F4 2027-01-05'], '4: paid early, paid late and “already in the ledger” all leave the list');
  eq(await p.evaluate(() => { const m = billMatcher(recurringItems.find(i => i.id === 'F1')), t = o => m(Object.assign({ sub: 'Others', amount: 1500, remarks: '' }, o)); return [t({ remarks: 'UPI GARDEN HELP DEC · imported' }), t({ remarks: 'UPI GARDEN CAFE', amount: 90 }), t({ remarks: 'UPI SHOP' }), t({ remarks: 'garden', billId: 'F2' })]; }), [true, false, false, false], '4: an imported line counts as the payment by its name and amount');

  // 7 + 8
  eq(await p.evaluate(() => {
    const e = recurringItems[0], out = [[e.clearedMonths, getEmiOutstanding(e)]], set = (k, v) => { document.getElementById(k).value = v; };
    const form = (date, id) => { openTransactionModal(id); if (!id) { set('txnSubCatSelect', 'EMI Instalments'); syncModalCategoryFromSub(); set('txnAccountSelect', 'B1'); set('txnAmountInput', 9000); set('txnEmiLinkSelect', 'E1'); } set('txnDateInput', date); saveTransactionFromModal(); out.push([e.clearedMonths, getEmiOutstanding(e)]); return transactions[0].id; };
    e.clearedMonths = 6; transactions = transactions.filter(t => t.emiId !== 'E1'); out[0] = [e.clearedMonths, getEmiOutstanding(e)];
    const id = form('2026-12-05'); form('2026-08-05');                                                   // the new month counts; linking an August payment that was counted long ago does not
    updateTxnEmiLinkInline(id, ''); out.push(e.clearedMonths); updateTxnEmiLinkInline(id, 'E1'); out.push(e.clearedMonths);
    openTransactionModal(id); set('txnSubCatSelect', 'Books'); syncModalCategoryFromSub(); saveTransactionFromModal(); out.push(e.clearedMonths); deleteTransaction(id); out.push(e.clearedMonths); return out;
  }), [[6, 54000], [7, 45000], [7, 45000], 6, 7, 6, 6], '7 + 8: linking an EMI moves the months cleared and the amount owed; unlinking, another category or deleting takes it back once');
  eq(await p.evaluate(() => { const e = recurringItems[0], t = { id: nextTxnId(), date: '2026-12-06', sub: 'EMI Instalments', cat: 'Loans & EMIs', accountId: 'B1', flow: 'Expense', amount: 9000, emiId: '' }; transactions.unshift(t); emiAutoLink(t); const one = [t.emiId, e.clearedMonths]; deleteTransaction(t.id); recurringItems.push(Object.assign({}, e, { id: 'E2' })); const u = Object.assign({}, t, { id: nextTxnId(), emiId: '' }); delete u.emiCounted; emiAutoLink(u); recurringItems.pop(); return one.concat(e.clearedMonths, u.emiId); }), ['E1', 7, 6, ''], '7: an imported instalment is linked when only one loan fits');

  // 6
  eq(await p.evaluate(() => { const f = ym => Math.round(netWorthAt(ym).totNw), was = [f('2026-06'), f('2026-11')]; toggleRecurringStatus('E1'); const out = [f('2026-06') - was[0], f('2026-11') - was[1], recurringItems[0].closedYm]; toggleRecurringStatus('E1'); return out.concat(recurringItems[0].closedYm === undefined, f('2026-06') - was[0]); }), [0, 0, '2026-12', true, 0], '6: closing a loan leaves the net worth of earlier months as it was');
  ok(!a.state.errors.length, 'bills: no script errors', a.state.errors.join(' | ')); await a.close();
}

async function entries(ok) {                                 // 5, 9, 10
  const eq = eqOf(ok), a = await open({ edit: d => { const t = (id, date, amount, o = {}) => d.transactions.push({ id, date, month: '', sub: 'Books', cat: 'Education', accountId: 'B1', flow: 'Expense', amount, emiId: '', remarks: 'mail', ...o }); t(90001, '2026-12-10', 432.1, { gmailId: 'g1' }); t(90002, '2026-12-08', 50); t(90003, '2026-12-09', 50); t(90004, '2026-12-08', 600, { splitId: 's1' }); t(90005, '2026-12-08', 400, { splitId: 's1', sub: 'Movies' });
    d.transactions.push({ id: 90006, date: '2026-10-02', month: '', sub: 'Credit Card Bill', cat: 'Card Repayment', accountId: 'B1', flow: 'Transfer', amount: 11, emiId: '', remarks: 'UPI AUTOPAY NETFLIX · imported' }); } }), p = a.page;
  const plan = (csv, acc = 'B1') => p.evaluate(([c, x]) => { const P = buildStatementPlan(c, x); stmtNearDupes(P.rows, x, P.stat); return P.rows.map(r => [r.sub, r.flow, r.dup ? 'dup' : 'new'].join(' ')); }, [csv, acc]);
  eq(await plan('Date,Narration,Debit,Credit\n12/12/2026,UPI AUTOPAY NETFLIX,649,\n12/12/2026,NACH AUTOPAY SIP GROWW,2000,\n13/12/2026,UPI SLICE OF PIZZA,300,\n13/12/2026,SIMPLY SALAD CAFE,120,\n14/12/2026,AUTOPAY CREDIT CARD BILL,5000,\n14/12/2026,AUTOPAY XX1001,5001,\n14/12/2026,CRED CLUB,700,'), ['Streaming & Apps Expense new', 'Mutual Funds Expense new', 'Eat Out & Restaurants Expense new', 'Eat Out & Restaurants Expense new', 'Credit Card Bill Transfer new', 'Credit Card Bill Transfer new', 'Credit Card Bill Transfer new'], '5: autopay and “slice” are card bills only when they pay a card');
  eq(await plan('Date,Narration,Debit,Credit\n14/12/2026,AUTOPAY RECEIVED,,5000\n14/12/2026,BOOKSHOP,80,', 'C1'), ['Others Expense new'], '5: an autopay received on a card is still its bill payment');
  eq(await plan('Date,Narration,Debit,Credit\n08/12/2026,TEA,50,\n09/12/2026,TEA,50,\n10/12/2026,TEA,50,\n11/12/2026,BOOKSHOP,432.10,\n11/12/2026,REFUND,,432.10\n09/12/2026,SUPERMARKET,1000,\n15/12/2026,BOOKSHOP,432.10,'), ['Others Expense dup', 'Others Expense dup', 'Others Expense new', 'Others Expense dup', 'Refunds Income new', 'Supermarket & Online Expense dup', 'Others Expense new'].map(x => x), '10: one or two days apart is a duplicate; small daily payments, the other direction and later dates are not');
  eq(await p.evaluate(() => [gmLedgerMatch('g9', '2026-12-09', 1000, 'B1', 'Expense'), gmLedgerMatch('g9', '2026-12-11', 432.1, 'B1', 'Expense'), gmLedgerMatch('g9', '2026-12-09', 1000, 'C1', 'Expense')].map(m => m ? m.why : null)), ['same amount, dated 8 Dec', null, null], '10: a Gmail alert finds the entry too, but not one made from another email or on another account');
  await p.evaluate(() => { openStatementModal(); document.getElementById('stmtTargetAccount').value = 'B1'; document.getElementById('stmtPasteBox').value = 'Date,Narration,Debit,Credit\n11/12/2026,BOOKSHOP,432.10,'; previewStatementImport(); });
  ok(/dated 10 Dec/.test(await p.innerText('#stmtPreview')) && await p.evaluate(() => stmtState.rows[0].include === false), '10: the review shows the other date and leaves the line un-ticked'); await p.evaluate(() => closeModal('statementModal'));

  // 9
  const set = (d, amt) => p.evaluate(([x, y]) => { if (!getOpenModals().length) openTransactionModal(); document.getElementById('txnAccountSelect').value = 'B1'; document.getElementById('txnAmountInput').value = y; document.getElementById('txnDateInput').value = x; const n = transactions.length; saveTransactionFromModal(); const e = document.getElementById('err-txnDateInput'); return [transactions.length - n, e ? e.textContent.slice(0, 20) : '']; }, [d, amt]);
  eq([await set('2062-12-18', 61), await set('2062-12-18', 61)], [[0, 'Check the year of th'], [0, 'Check the year of th']], '9: a year far ahead is refused'); eq([await set('2026-12-28', 62), await set('2026-12-28', 62)], [[0, 'This day is still to'], [1, '']], '9: a day to come needs a second press'); eq(await set('2026-12-18', 63), [1, ''], '9: today needs none');
  ok(!a.state.errors.length, 'entries: no script errors', a.state.errors.join(' | ')); await a.close();
}
module.exports = ok => Promise.all([sync(ok), bills(ok), entries(ok)]);
