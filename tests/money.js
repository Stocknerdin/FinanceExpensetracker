// Investment money, realised P&L, the Sankey's arithmetic, month-ends from Portfolio Ledger and the net worth chart.
const { open, fixture, ledgerAnswer, KEY } = require('./harness');
module.exports = async ok => {
  const near = (a, b) => Math.abs(a - b) < 0.006;
  const F = fixture(), sumF = (from, to, f) => F.transactions.filter(t => t.date >= from && t.date <= to + '-31').reduce((s, t) => s + f(t), 0);
  const spent = (a, b) => sumF(a, b, t => ['Investments', 'Card Repayment', 'Income & Inflows'].includes(t.cat) ? 0 : t.flow === 'Expense' ? t.amount : -t.amount);
  const salary = (a, b) => sumF(a, b, t => t.sub === 'Salary & Bonus' ? t.amount : 0);
  const a = await open();
  const { page, state } = a;
  // ---- before any link: refunds above spending
  const bank0 = await page.evaluate(() => bankAccounts.map(b => b.balance));
  const sk = per => page.evaluate(p => { setPeriod(p); const s = duneSankey('auroraSankey'); return { s, kpiInc: getMonthRows(true).filter(r => periodMatchesYm(r.ym)).reduce((x, r) => x + r.inc, 0), exp: document.getElementById('kpiExpenseValue').textContent, expN: formatINR(s.spent), stats: document.getElementById('auroraSankeyStats').innerText }; }, per);
  for (const [per, from, to, refund] of [['M:2026-11', '2026-11', '2026-11', true], ['M:2026-12', '2026-12', '2026-12', true], ['Y:2025', '2025-01', '2025-12', false], ['Y:2026', '2026-01', '2026-12', false]]) {
    const { s, exp, expN } = await sk(per), L = s.left.reduce((x, n) => x + n.amt, 0), R = s.items.reduce((x, n) => x + n.amt, 0);
    ok(near(L, R), `BUG-01 ${per}: both sides of the flow are equal`, `${L} / ${R}`);
    ok(near(s.spent, spent(from, to)) && exp === expN, `BUG-01 ${per}: Spent = Total Expense = the ledger's own sum`, `${s.spent} / ${spent(from, to)} / ${exp}`);
    ok(near(s.kept, salary(from, to) - spent(from, to) - 15000 * (per[0] === 'M' ? 1 : 12)), `BUG-01 ${per}: Income − Expense − Invested = Kept`, String(s.kept));
    ok(s.left.some(n => n.name === 'Category Refunds') === refund, `BUG-01 ${per}: Category Refunds ${refund ? 'is shown' : 'is not needed'}`);
  }
  // ---- investment money in: bank goes up, income does not
  const inv = await page.evaluate(() => { setPeriod('M:2026-11'); const r = getMonthRows(true).find(x => x.ym === '2026-11'); switchTab('balancesheet'); return { r, txt: document.getElementById('invFlowBar').innerText, label: txnFlowLabel({ flow: 'Income', cat: 'Investments' }) }; });
  ok(inv.r.inv === 15000 && inv.r.invIn === 40000 && near(inv.r.inc, salary('2026-11', '2026-11')), 'REQ-01: Investment In is kept out of income', JSON.stringify([inv.r.inv, inv.r.invIn, inv.r.inc]));
  ok(/15,000/.test(inv.txt) && /40,000/.test(inv.txt) && /25,000/.test(inv.txt) && inv.label === 'Investment In', 'REQ-01: Out, In and Net Cash Invested are shown', inv.txt.replace(/\n/g, ' '));
  ok(await page.evaluate(() => { const b = bankAccounts[0].balance; transactions.push({ id: nextTxnId(), date: '2026-12-18', month: 'Dec', sub: 'Investment Redemption', cat: 'Investments', accountId: 'B1', flow: 'Income', amount: 1000, emiId: '', remarks: '' }); reconcileBalancesWithLedger(); const up = bankAccounts[0].balance - b; transactions.pop(); reconcileBalancesWithLedger(); return Math.abs(up - 1000) < .01 && Math.abs(bankAccounts[0].balance - b) < .01; }), 'REQ-01: a redemption raises the bank balance by its amount');
  // ---- connect Portfolio Ledger, sync twice
  const before = await page.evaluate(() => { setPeriod('Y:2026'); return { inc: getMonthRows(true).filter(r => periodMatchesYm(r.ym)).reduce((s, r) => s + r.inc, 0), n: transactions.length, tx: JSON.stringify(transactions), oth: JSON.stringify(otherAssets), epf: JSON.stringify(manualInvestments.find(i => i.id === 'I2')) }; });
  await page.evaluate(k => { plOpen(); document.getElementById('plKey').value = k; return plCheck(); }, KEY);
  await page.evaluate(() => { plNew.map['m1:Stocks'] = 'I1'; plRenderPlan(); plConnect(); });
  await page.evaluate(() => plSync(true)); await page.evaluate(() => plSync(true));
  const after = await page.evaluate(() => ({ inc: getMonthRows(true).filter(r => periodMatchesYm(r.ym)).reduce((s, r) => s + r.inc, 0), n: transactions.length, tx: JSON.stringify(transactions), oth: JSON.stringify(otherAssets), epf: JSON.stringify(manualInvestments.find(i => i.id === 'I2')), bank: bankAccounts.map(b => b.balance), months: realisedPnl(), sub: document.getElementById('kpiIncomeSub').textContent }));
  ok(near(after.inc - before.inc, 12000.5 - 7000 + 2500.25), 'REQ-01: 2026 income grows by the realised P&L, once, after two more syncs', String(after.inc - before.inc));
  ok(after.tx === before.tx && JSON.stringify(after.bank) === JSON.stringify(bank0), 'REQ-01: no transaction and no bank balance changes');
  ok(after.oth === before.oth && after.epf === before.epf, 'manual Other Assets and unlinked investments are untouched');
  ok(/realised investment profit/.test(after.sub), 'the income card says what it includes', after.sub);
  { const { s } = await sk('M:2026-11'), L = s.left.reduce((x, n) => x + n.amt, 0), R = s.items.reduce((x, n) => x + n.amt, 0);
    ok(near(L, R) && s.items.some(i => i.name === 'Realised loss' && i.amt === 7000) && near(s.inc, salary('2026-11', '2026-11') - 7000), 'REQ-01: a loss month still balances, with the loss on the right', `${L} / ${R}`); }
  { const { s } = await sk('M:2026-10'); ok(s.left.some(n => n.name === 'Realised P&L' && near(n.amt, 12000.5)), 'REQ-01: a profit month has its own node on the left'); }
  { const led = await page.evaluate(() => { setPeriod('M:2026-11'); switchTab('ledger'); const r = document.querySelector('#ledgerTableBody .led-synced'); return { t: r && r.innerText, btn: r && r.querySelectorAll('button,input,select').length, sum: document.getElementById('ledgerSumInflow').textContent }; });
    ok(led.t && /Realised Investment P&L \(Non-Bank\)/.test(led.t) && /Synced from Portfolio Ledger/.test(led.t) && led.btn === 0, 'REQ-01: the ledger shows it read-only with its badge', (led.t || '').replace(/\s+/g, ' ')); }
  // ---- month-ends from 2020
  const hist = await page.evaluate(() => ({ a: assetHistory['2020-01'].inv.I1, first: getMonthRows()[0].ym, months: getCategoryTotalsForPeriod.call(null).months }));
  ok(hist.a.value === 12000 && hist.a.cost === 10000, 'BUG-04: month-ends are filled from Jan 2020', JSON.stringify(hist.a));
  ok(hist.first === '2021-02', 'months known only from the ledger do not get made-up bank balances', hist.first);
  const chart = async (mode, range) => page.evaluate(([m, r]) => { switchTab('balancesheet'); nwSetRange(r); setNetWorthChartMode(m); return { n: nwPoints().length, first: nwPoints()[0], paths: [...document.querySelectorAll('#netWorthSvgChartContainer path.nwc')].map(p => [p.dataset.series, p.getAttribute('d').split(/[ML]/).length - 1]), dead: document.getElementById('netWorthSvgChartContainer').innerHTML.includes('NaN') }; }, [mode, range]);
  const m24 = await chart('MONTH', '24'), mAll = await chart('MONTH', 'ALL'), yr = await chart('YEAR', 'ALL');
  ok(m24.paths.length === 3 && m24.paths.every(p => p[1] === 24) && !m24.dead, 'BUG-04: month-wise draws three lines', JSON.stringify(m24.paths));
  ok(mAll.first.label.includes('2020') || /Jan/.test(mAll.first.label), 'BUG-04: all months start in Jan 2020', JSON.stringify(mAll.first)); ok(mAll.n === 84 && mAll.first.finNw === null && mAll.first.port === 12000, 'BUG-04: 84 months, only the portfolio before Feb 2021', String(mAll.n));
  ok(yr.paths.length === 3 && !yr.dead, 'BUG-04: year-wise draws three lines', JSON.stringify(yr.paths));
  await page.evaluate(() => { setNetWorthChartMode('MONTH'); nwSetRange('24'); document.getElementById('netWorthSvgChartContainer').scrollIntoView({ block: 'center', behavior: 'instant' }); });
  const bx = await page.locator('#netWorthSvgChartContainer svg').boundingBox(); await page.mouse.move(bx.x + bx.width * .6, bx.y + bx.height * .5);
  const tip = await page.evaluate(() => document.getElementById('nwTip').innerText); await a.shot('chart');
  { const n = [...tip.matchAll(/(-?)₹([\d,]+)/g)].map(x => (x[1] ? -1 : 1) * Number(x[2].replace(/,/g, ''))); ok(n.length === 4 && Math.abs(n[0] + n[1] + n[2] - n[3]) <= 2 && /Investments[\s\S]*Assets[\s\S]*Liabilities[\s\S]*Net Worth/.test(tip) && !/Financial/.test(tip), 'the tooltip has four lines that add up', tip.replace(/\n/g, ' ')); }
  ok(await page.evaluate(() => { nwToggle('finNw'); const n = document.querySelectorAll('#netWorthSvgChartContainer path.nwc').length; nwToggle('finNw'); return n === 2 && document.querySelectorAll('#netWorthSvgChartContainer path.nwc').length === 3; }), 'BUG-04: a legend click hides and shows a line');
  // ---- the ledger asleep: saved figures stay on screen
  await page.waitForFunction(() => pftSaveState === 'saved' && !pftDrive.dirty, null, { timeout: 15000 }); ok(Object.keys(state.data.settings.realisedPnl.months).length === 5, 'the P&L is saved to Drive with the rest');
  state.ledgerDelay = 4000; state.ledger = () => null; await a.enter();
  const cold = await page.evaluate(() => ({ v: manualInvestments.find(i => i.id === 'I1').value, p: realisedPnl()['2026-10'], h: assetHistory['2020-01'].inv.I1.value }));
  ok(cold.v === 480000 && cold.p === 12000.5 && cold.h === 12000, 'UI-07: saved figures are there at once while the ledger wakes up', JSON.stringify(cold));
  await page.waitForFunction(() => document.getElementById('plPill')?.classList.contains('on')); ok(/Syncing portfolio link/.test(await page.evaluate(() => document.getElementById('plPill').textContent)), 'UI-07: the syncing line is shown');
  await page.waitForFunction(() => /did not answer/.test(document.getElementById('plPill').textContent), null, { timeout: 15000 }); ok(await page.evaluate(() => manualInvestments.find(i => i.id === 'I1').value) === 480000, 'UI-07: a failed sync changes nothing');
  // ---- disconnect with "put my figures back"
  await page.evaluate(() => { plOpen(); document.getElementById('plBackChk').checked = true; plOff(); });
  ok(await page.evaluate(() => manualInvestments.find(i => i.id === 'I1').value === 420000 && !assetHistory['2020-01']?.inv?.I1 && !appSettings.realisedPnl), 'disconnecting puts the earlier figures back and removes the P&L');
  ok(!state.errors.length, 'no script errors', state.errors.join(' | ')); await a.close();
  // ---- an older ledger that sends no P&L, and an imported month with one portfolio total
  const b = await open({ ledger: () => { const x = ledgerAnswer(); delete x.pnl; return x; }, edit: d => { d.monthlyHistory.push({ ym: '2025-03', archived: true, inc: 0, exp: 0, port: 360000, nw: 700000, totNw: 900000 }); } });
  const arch = await b.page.evaluate(async k => { plOpen(); document.getElementById('plKey').value = k; await plCheck(); plNew.map['m1:Stocks'] = 'I1'; plConnect(); const r = getMonthRows().find(x => x.ym === '2025-03'); return { r, led: assetHistory['2025-03'].inv.I1.value, pnl: realisedPnl() }; }, KEY);
  ok(arch.r.port === 360000 - 260000 + arch.led && arch.r.nw === 700000 - 260000 + arch.led, 'an imported month swaps in the ledger value for the linked row only', JSON.stringify([arch.r.port, arch.led]));
  ok(!Object.keys(arch.pnl).length && !b.state.errors.length, 'a ledger without the P&L update still works', b.state.errors.join(' | ')); await b.close();
  // ---- a portfolio made again in the ledger (new key), and one that is gone
  const two = k => ({ v: 1, at: '2026-12-18T05:00:00Z', pnl: {}, lines: k.map(([key, cat, value]) => ({ key, cat, pf: 'Me', cost: value - 10, value, hist: { '2026-10': [value - 10, value - 5] } })) });
  const seen = { now: two([['m1:Stocks', 'Stocks', 1000], ['m1:MF', 'MF', 500]]) }, c = await open({ ledger: () => seen.now, edit: d => { d.manualInvestments = []; d.assetHistory = {}; } });
  const rows = () => c.page.evaluate(() => manualInvestments.map(i => `${i.cat} ${i.value}`).sort().join()), sync = () => c.page.evaluate(() => plSync(true));
  await c.page.evaluate(async k => { plOpen(); document.getElementById('plKey').value = k; await plCheck(); plConnect(); }, KEY); ok(await rows() === 'MF 500,Stocks 1000', 'the link adds one row per line', await rows());
  seen.now = two([['m2:Stocks', 'Stocks', 1100], ['m2:MF', 'MF', 550]]); await sync(); ok(await rows() === 'MF 550,Stocks 1100', 'a portfolio made again replaces the old one, nothing counts twice', await rows());
  await c.page.evaluate(() => { manualInvestments.push({ id: 'OLD', cat: 'Stocks', name: 'Me – Stocks & ETFs', cost: 1, value: 900 }, { id: 'MINE', cat: 'Gold', name: 'Ring', cost: 1, value: 70 }); appSettings.ledger.map['m1:Stocks'] = 'OLD'; assetHistory['2026-10'].inv.OLD = { cost: 1, value: 900 }; });
  await sync(); ok(await rows() === 'Gold 70,MF 550,Stocks 1100' && await c.page.evaluate(() => !assetHistory['2026-10'].inv.OLD && Object.keys(appSettings.ledger.map).length === 2), 'a doubled row left from before is removed, typed rows stay', await rows());
  seen.now = two([]); await sync(); ok(await rows() === 'Gold 70,MF 550,Stocks 1100', 'an empty answer removes nothing', await rows()); ok(!c.state.errors.length, 'no script errors', c.state.errors.join(' | ')); await c.close();
};
if (require.main === module) require('./run').one(module.exports);
