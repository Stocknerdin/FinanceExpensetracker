// The simple phone view: the same figures as the full app, one quick expense, nothing else changed.
const { open } = require('./harness');
module.exports = async ok => {
  const eq = (x, y, m) => ok(JSON.stringify(x) === JSON.stringify(y), m, JSON.stringify(x));
  const edit = d => { d.recurringItems[0].dueWindow = '5th of every month'; d.recurringItems.push({ id: 'S1', name: 'Card paid app', type: 'Subscription', cycle: 'Monthly', amount: 500, monthlyEquiv: 500, status: 'Active', paidVia: 'C1', startEnd: 'Jan 2026 → Ongoing', dueWindow: '20th of every month' }, { id: 'P1', name: 'Power', type: 'Fixed Expense', cycle: 'Monthly', amount: 1800, monthlyEquiv: 1800, status: 'Active', paidVia: 'B1', startEnd: 'Jan 2026 → Ongoing', dueWindow: '28th of every month' }); };
  const a = await open({ viewport: { width: 390, height: 800 }, phone: true, edit }), p = a.page; await p.waitForTimeout(600); await p.evaluate(() => { budgetStore().cur = { 'Home & Rent': 30000 }; });
  eq(await p.evaluate(() => [phOn(), !!document.querySelector('main').offsetParent, !!document.querySelector('.bottom-nav').offsetParent]), [true, false, false], 'a phone opens the simple view');
  const res = await p.evaluate(() => {
    const bad = [], txt = () => document.querySelector('.ph-body').innerText, has = (n, m) => { if (!txt().includes(formatINR(n))) bad.push(m + ' ' + formatINR(n)); }, cur = currentYm(), rows = getMonthRows(true);
    phGo('home'); const bank = bankAccounts.filter(b => !b.hidden).reduce((s, b) => s + b.balance, 0), due = creditCards.reduce((s, c) => s + cardRemainingNow(c), 0);
    has(bank, 'bank total'); has(due, 'cards to pay'); has(bank - due - 9000 - 1800, 'left after bills'); has(rows.find(r => r.ym === cur).exp, 'spent this month');
    const spentBy = transactions.filter(t => txnYm(t) === '2026-11' && t.date <= '2026-11-18' && isSpendCategory(t.cat)).reduce((s, t) => s + (t.flow === 'Expense' ? t.amount : -t.amount), 0); has(Math.abs(rows.find(r => r.ym === cur).exp - spentBy), 'against the same days of last month');
    phGo('spend'); for (const [per, key] of [['M', '2026-12'], ['M', '2026-11'], ['M', '2025-03'], ['Y', '2025'], ['Y', '2026'], ['Y', '2021']]) {
      phBy(per); phPick(key); selectedPeriod = per + ':' + key; const full = getMonthRows(true).filter(r => periodMatchesYm(r.ym)).reduce((s, r) => s + r.exp, 0); has(full, 'spending ' + key);
      const c = phCats(per + ':' + key, full).reduce((s, x) => s + x.amt, 0); if (Math.abs(c - full) > 1) bad.push(`${key} lines add to ${c}, not ${full}`);
    }
    selectedPeriod = 'Y:2026'; phBy('M'); phPick(cur); if (!/over your ₹30,000 budget/.test(txt())) bad.push('budget'); if (selectedPeriod !== 'Y:2026') bad.push('period moved');
    phGo('banks'); bankAccounts.forEach(b => has(b.balance, b.name)); has(due, 'card due'); has(getEmiOutstanding(recurringItems[0]), 'loan');
    phGo('worth'); const b = computeBalanceSheet(true); has(b.totalNetWorth, 'net worth'); has(b.totalAssets, 'own'); has(b.totalLiabilities, 'owe'); return bad;
  });
  eq(res, [], 'every figure is the same as in the full version');

  eq(await p.evaluate(() => { phGo('home'); phCal(0); const t = document.querySelector('.ph-sheet').innerText, dots = s => document.querySelectorAll('.ph-cal i' + s).length, out = [dots('.late'), dots('.due'), dots('.paid'), /1 late/.test(t)]; phCal(1); out.push(dots('.due') >= 1); phClose(); return out; }), [1, 2, 1, true, true], 'the bills calendar shows what is to pay, late and paid');

  eq(await p.evaluate(() => {
    phGo('home'); const bad = [], lab = () => document.querySelector('.ph-arr').parentElement.innerText.split('\n')[0], box = () => document.querySelector('.ph-tags').parentElement.innerText, arr = i => document.querySelectorAll('.ph-arr button')[i], top = () => document.querySelector('.ph-big').innerText, t0 = top(), rows = getMonthRows(true);
    if (lab() !== 'December so far' || !arr(1).disabled) bad.push('start ' + lab());
    for (const [ym, name] of [['2026-11', 'November 2026'], ['2026-10', 'October 2026']]) { arr(0).click(); const r = rows.find(x => x.ym === ym); if (lab() !== name) bad.push(lab()); [r.exp, r.inc, r.inv].forEach(v => { if (!box().includes(formatINR(v))) bad.push(ym + ' ' + formatINR(v)); }); }
    if (!/Sep 2026/.test(box())) bad.push('compared with the month before'); if (top() !== t0) bad.push('balance moved');
    document.querySelector('.ph-tags').parentElement.click(); if (Ph.tab !== 'spend' || Ph.ym !== '2026-10') bad.push('opens that month'); phPick('2026-12'); phGo('home');
    phHomeMonth(rows[0].ym); if (!arr(0).disabled) bad.push('before the first month'); phHomeMonth('2026-12'); if (lab() !== 'December so far') bad.push('back'); return bad;
  }), [], 'Home: the month box can go back and forward, the rest stays today’s');

  // one quick expense, by hand
  const n0 = await p.evaluate(() => [transactions.length, bankAccounts[0].balance]);
  await p.click('.ph-plus'); await p.click('.ph-save'); ok(/Enter an amount/.test(await p.innerText('#phErr')), 'an empty amount is refused');
  await p.fill('#phAmt', '1,250.50'); await p.click('.ph-save'); ok(/Choose what/.test(await p.innerText('#phErr')), 'the kind of expense is asked for');
  await p.click('#phShade button[data-k=sub]'); await p.click('#phShade button[data-v=B1]'); await p.fill('#phRem', 'tea <b>x</b>'); await p.click('.ph-save'); await p.waitForTimeout(250);
  eq(await p.evaluate(n => { const t = transactions[0]; return [transactions.length - n[0], t.amount, t.flow, t.accountId, t.date, t.remarks, Math.round((n[1] - bankAccounts[0].balance) * 100) / 100, document.getElementById('phShade').hidden]; }, n0), [1, 1250.5, 'Expense', 'B1', '2026-12-18', 'tea ‹b›x‹/b›', 1250.5, true], 'a quick expense is saved and the balance follows');
  await p.waitForFunction(() => !pftDrive.dirty && pftSaveState === 'saved', null, { timeout: 15000 }); ok(a.state.data.transactions.some(t => t.amount === 1250.5), 'and it reaches Drive');
  await p.click('.toast-action'); await p.waitForTimeout(200); eq(await p.evaluate(() => [transactions.length, bankAccounts[0].balance]), n0, 'Undo takes it back');

  // search, hide, full version and back
  await p.click('[aria-label=Search]'); await p.fill('#phFind', 'rent 2025'); await p.waitForTimeout(100); eq(await p.evaluate(() => [document.querySelectorAll('#phFound .ph-row').length, document.querySelectorAll('#phFound button, #phFound input').length]), [12, 0], 'search finds entries, view only'); await p.keyboard.press('Escape');
  await p.click('[aria-label="Hide amounts"]'); eq(await p.evaluate(() => ['home', 'spend', 'banks', 'worth'].map(t => { phGo(t); return /₹\s?\d/.test(document.getElementById('phone').innerText + document.getElementById('phone').innerHTML); })), [false, false, false, false], 'hidden amounts are nowhere on the page'); await p.click('[aria-label="Show amounts"]');
  await p.click('[aria-label=Menu]'); await p.click('text=Open full version'); await p.waitForTimeout(300); ok(await p.evaluate(() => !phOn() && !!document.querySelector('main').offsetParent && !!document.getElementById('phBack').offsetParent), 'the full version opens'); await p.click('#phBack'); ok(await p.evaluate(() => phOn()), 'and back');
  await p.setViewportSize({ width: 1200, height: 800 }); await p.waitForTimeout(200); ok(await p.evaluate(() => !phOn() && getComputedStyle(document.getElementById('dock')).display !== 'none'), 'a computer keeps the full version');
  // small phones: nothing runs off the side
  await p.setViewportSize({ width: 320, height: 640 }); await p.waitForTimeout(200);
  eq(await p.evaluate(() => { const out = []; bankAccounts[0].balance = 123456789; for (const t of ['home', 'spend', 'banks', 'worth']) { phGo(t); const b = document.querySelector('.ph-body'); if (b.scrollWidth > b.clientWidth) out.push(t); document.querySelectorAll('#phone .ph-body *').forEach(e => { if (!e.closest('.ph-caro') && e.getBoundingClientRect().right > innerWidth + 1) out.push(t + ' ' + e.className); }); } phQuick(); if (document.querySelector('.ph-sheet').scrollWidth > 321) out.push('sheet'); phClose(); return out; }), [], 'it fits a 320 px phone');
  // Gmail: only counted, and the computer still opens the list afterwards
  eq(await p.evaluate(async () => {
    pftAuth.gmailOk = true; appSettings.gmail = { on: true, seen: [] }; const M = [['a', 501], ['b', 502]];
    gmApi = async q => q.startsWith('/messages?') ? { messages: M.map(m => ({ id: m[0] })) } : (m => ({ id: m[0], internalDate: String(Date.now()), payload: { mimeType: 'text/plain', headers: [{ name: 'From', value: 'HDFC Bank <alerts@hdfcbank.net>' }, { name: 'Subject', value: 'Card alert' }], body: { data: btoa(`Rs.${m[1]}.00 spent on your card ending 1001 at SHOP on 17-12-26.`) } } }))(M.find(m => m[0] === q.split('/')[2].split('?')[0]));
    gmState = null; await gmCheck(true); phGo('home'); const out = [getOpenModals().length, /2 emails to review on your computer/.test(document.querySelector('.ph-body').innerText)];
    phFull(true); await gmCheck(true); out.push(getOpenModals().some(m => m.id === 'gmailModal')); closeModal('gmailModal'); phFull(false); return out;
  }), [0, true, true], 'new emails are counted on the phone and reviewed on the computer');
  eq(await p.evaluate(async () => {
    const id = n => { const u = bankLogo({ name: n }); return u ? Object.keys(BANK_LOGO).find(k => BANK_LOGO[k] === u) : ''; };
    const broken = (await Promise.all(Object.entries(BANK_LOGO).map(async ([k, u]) => { const i = new Image(); i.src = u; try { await i.decode(); return ''; } catch (e) { return k; } }))).filter(Boolean);
    return [['HDFC Bank Savings', 'State Bank of India', 'Bank of India', 'Indian Bank', 'Indian Overseas Bank', 'RBL Indian Summer Credit Card', 'Festival Gold SBI Card', 'My Federal Card', 'Punjab ＆ Sind Bank', 'Bank of Baroda', 'Cash', 'Test Bank', 'Sbiz Store'].map(id), BANK_NAMES.filter(b => !BANK_LOGO[b[0]]).length, broken];
  }), [['hdfc', 'sbin', 'bkid', 'idib', 'ioba', 'ratn', 'sbin', 'fdrl', 'psib', 'barb', '', '', ''], 0, []], 'the right bank symbol for each name, a letter when the bank is not known');
  eq(await p.evaluate(() => { const X = '"><img src=x onerror=window.__x=1>'; bankAccounts[0].name = X; transactions[0].remarks = X; recurringItems[0].name = X; ['home', 'spend', 'banks', 'worth'].forEach(phGo); phShowAcc('B1'); phSearch(); phFindNow('onerror'); phQuick(); setSaveStatus('reauth'); return [document.querySelectorAll('#phone img').length, !!window.__x]; }), [0, false], 'code in a name is shown as text');
  ok(!a.state.errors.length, 'no errors', a.state.errors.join()); await a.close();
};
