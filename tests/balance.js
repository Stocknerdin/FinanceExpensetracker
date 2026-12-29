// The running bank balance in the ledger.
const { open } = require('./harness');
module.exports = async ok => {
  const a = await open({ edit: d => { d.statementHistory = { '2026-10': { banks: { B1: { opening: 1000, closing: 5000 } } } }; } }), p = a.page;
  const res = await p.evaluate(() => {
    const near = (x, y) => Math.abs(x - y) < 0.006, bad = [], d = x => (x.flow === 'Income' ? 1 : -1) * x.amount;
    const add = (date, flow, amount, extra) => { const x = { id: nextTxnId(), date, month: '', sub: 'Interest', cat: 'Income & Inflows', accountId: 'B1', flow, amount, emiId: '', remarks: '', ...extra }; transactions.unshift(x); return x; };
    const s1 = add('2026-12-16', 'Expense', 100.10), s2 = add('2026-12-16', 'Income', 40.05), late = add('2026-11-28', 'Expense', 7, { ym: '2026-12' }); reconcileBalancesWithLedger();
    const B = ledgerBalances(transactions), b = bankAccounts[0], mine = transactions.filter(x => x.accountId === 'B1');
    if (B.size !== transactions.filter(x => bankAccounts.some(z => z.id === x.accountId)).length) bad.push('size');
    [...new Set(mine.map(txnYm))].forEach(ym => {                                          // last entry of every month = the Banks page's closing balance; each step = the amount
      const L = mine.filter(x => txnYm(x) === ym).sort((x, y) => x.date.localeCompare(y.date) || x.id - y.id);
      if (!near(B.get(L[L.length - 1].id), bankMonthStats(b, ym).closing)) bad.push('close ' + ym);
      L.slice(1).forEach((x, i) => { if (!near(B.get(x.id) - B.get(L[i].id), d(x))) bad.push('step ' + x.id); });
    });
    const newest = mine.slice().sort((x, y) => txnYm(y).localeCompare(txnYm(x)) || y.date.localeCompare(x.date) || y.id - x.id)[0];
    if (!near(B.get(newest.id), b.balance)) bad.push('now');
    if (!near(B.get(s2.id) - B.get(s1.id), 40.05)) bad.push('same day');
    setPeriod('ALLTIME'); switchTab('ledger'); const cell = id => { const r = document.getElementById('ledger-row-' + id); return r ? r.cells[9].textContent.trim() : 'none'; };
    const one = cell(s1.id); if (one !== formatINR(B.get(s1.id), 2)) bad.push('cell ' + one);
    document.getElementById('ledgerSearch').value = '100.1'; renderLedgerTab(); if (cell(s1.id) !== one) bad.push('changes with the search'); document.getElementById('ledgerSearch').value = '';
    renderLedgerTab(); if ([...document.querySelectorAll('#ledgerTableBody tr')].some(r => r.cells.length !== 11) || document.querySelectorAll('#tab-ledger thead th').length !== 11) bad.push('columns');
    if (![...document.querySelectorAll('#ledgerTableBody tr')].some(r => r.cells[9].textContent.trim() === '—')) bad.push('cards');
    document.getElementById('ledgerSortOrder').value = 'OLDEST'; document.getElementById('ledgerFromDate').value = document.getElementById('ledgerToDate').value = '2026-12-16'; renderLedgerTab();
    const ids = [...document.querySelectorAll('#ledgerTableBody tr')].map(r => +r.id.slice(11)); if (ids.indexOf(s1.id) > ids.indexOf(s2.id)) bad.push('oldest first within a day'); resetLedgerFilters(); document.getElementById('ledgerSortOrder').value = 'NEWEST';
    setLedgerBal(false); const off = [document.querySelector('#ledgerTableBody tr').cells.length, document.querySelector('.led-balc').style.display, document.getElementById('ledgerBalChk').checked].join(); setLedgerBal(true); if (off !== '10,none,false') bad.push('off ' + off);
    return bad;
  });
  ok(!res.length && !a.state.errors.length, 'balance after each entry agrees with the Banks page, month by month; can be switched off', res.join(' | ') + a.state.errors.join());
  await p.evaluate(() => { const s = document.getElementById('ledgerAccFilter'); s.value = 'B1'; renderLedgerTab(); window.scrollTo(0, 0); }); await p.waitForTimeout(400); await a.shot('balance');
  ok(await p.evaluate(() => { const t = document.getElementById('ledgerTableBody').closest('table'); return t.scrollWidth <= t.parentElement.clientWidth + 1; }), 'the table still fits a 1440 px screen');
  await a.close();
};
