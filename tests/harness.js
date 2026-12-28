// Opens the tracker in a real browser with a made-up Google sign-in, Drive file and Portfolio Ledger. No real data, no network.
// Run all tests:  node tests/run.js      (Playwright is looked up in NODE_PATH or node_modules)
const fs = require('fs'), path = require('path'), http = require('http');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..');
const pad = n => String(n).padStart(2, '0');
const TODAY = '2026-12-18';

function fixture() {                                             // every figure is invented
  let id = 2000; const tx = [], T = (date, sub, cat, accountId, flow, amount, extra = {}) => tx.push({ id: ++id, date, month: '', sub, cat, accountId, flow, amount, emiId: '', remarks: '', ...extra });
  const spends = [['Vegetables & Fruits', 'Groceries', 6200], ['Eat Out & Restaurants', 'Food & Dining', 5400], ['Rent', 'Home & Rent', 22000], ['Electricity', 'Utilities & Bills', 2300], ['Auto & Cab', 'Transport', 3100], ['Medicine', 'Health', 1500], ['Clothing & Footwear', 'Shopping', 4200], ['Movies', 'Entertainment & Leisure', 900], ['Books', 'Education', 700]];
  for (let ym = '2021-02', y = 2021, m = 2; ym <= '2026-12'; m === 12 ? (y++, m = 1) : m++, ym = `${y}-${pad(m)}`) {
    const f = 1 + (y - 2021) * .12;
    T(`${ym}-01`, 'Salary & Bonus', 'Income & Inflows', 'B1', 'Income', Math.round(90000 * f));
    spends.forEach(([s, c, a], i) => T(`${ym}-${pad(3 + i)}`, s, c, i % 2 ? 'C1' : 'B1', 'Expense', Math.round(a * f + (m * 37 + i * 11) % 400)));
    T(`${ym}-12`, 'Mutual Funds', 'Investments', 'B1', 'Expense', 15000);
    T(`${ym}-15`, 'Credit Card Bill', 'Card Repayment', 'B1', 'Transfer', 9000, { cardId: 'C1' });
  }
  T('2026-11-20', 'Refunds', 'Health', 'B1', 'Income', 4500);                 // refunds above the month's spend in that category
  T('2026-12-10', 'Refunds', 'Food & Dining', 'B1', 'Income', 15000);
  T('2026-11-25', 'Mutual Funds', 'Investments', 'B1', 'Income', 40000);       // money back from an investment
  return {
    app: 'PFT', version: 1, savedAt: '2026-12-17T10:00:00Z', transactions: tx,
    bankAccounts: [{ id: 'B1', name: 'Test Bank Savings', shortTag: 'Test', mask: 'XX0001', opening: 50000, balance: 250000, baseBalance: 250000, txnsCount: 0, notes: '', hidden: false }, { id: 'B2', name: 'Spare Bank With A Very Long Account Name Indeed', shortTag: 'Spare', mask: 'XX0002', opening: 0, balance: 1000, baseBalance: 1000, txnsCount: 0, notes: '', hidden: false }, { id: 'B3', name: 'Billing Bank', shortTag: 'Bill', mask: 'XX0003', opening: 0, balance: 0, baseBalance: 0, txnsCount: 0, notes: '', hidden: false }],
    creditCards: [{ id: 'C1', name: 'Test Card', shortTag: 'TCard', mask: 'XX1001', dueDay: '15th of month', prevBill: 5000, totalTxns: 8000, baseTotalTxns: 8000, remainingDue: 5000, baseRemainingDue: 5000, entries: 0, notes: '', hidden: false }, { id: 'C2', name: 'Spare Card', shortTag: 'SCard', mask: 'XX1002', dueDay: '15th of month', prevBill: 0, totalTxns: 0, baseTotalTxns: 0, remainingDue: 0, baseRemainingDue: 0, entries: 0, notes: '', hidden: false }],
    recurringItems: [{ id: 'R1', name: 'Test Car Loan', type: 'EMI & Loan', cycle: 'Monthly', amount: 9000, baseEmi: 9000, monthlyEquiv: 9000, status: 'Active', paidVia: 'B3', dueDate: '5th', startEnd: 'Jun 2026 - May 2027', clearedMonths: 7, totalMonths: 12, interestRate: '', interestType: '', outstanding: 45000 }],
    manualInvestments: [{ id: 'I1', cat: 'Stocks', name: 'Broker', notes: '', cost: 300000, value: 420000 }, { id: 'I2', cat: 'PF', name: 'EPF', notes: '', cost: 200000, value: 240000 }],
    otherAssets: [{ id: 'A1', kind: 'deposit', name: 'Rent deposit', sub: '', value: 100000, purchaseDate: '', cost: 100000 }, { id: 'A2', kind: 'vehicle', name: 'Car', sub: '', value: 500000, purchaseDate: '', cost: 500000 }],
    assetHistory: { '2025-03': { inv: { I1: { cost: 200000, value: 260000 } }, other: {} } },
    monthlyHistory: [{ ym: '2021-02', archived: false }], categoryHistory: [], yearlyHistory: [], statementHistory: {} 
  };
}
// Portfolio Ledger's answer: month-ends from Jan 2020, realised P&L with a loss month
function ledgerAnswer(over = {}) {
  const hist = {}; let v = 10000;
  for (let y = 2020, m = 1; `${y}-${pad(m)}` <= '2026-11'; m === 12 ? (y++, m = 1) : m++) hist[`${y}-${pad(m)}`] = [v, Math.round(v * 1.2)], v += 4000;
  return { v: 1, at: '2026-12-18T04:00:00Z', lines: [{ key: 'm1:Stocks', cat: 'Stocks', pf: 'Me', cost: 350000, value: 480000, hist }], pnl: { '2020-01': 1500, '2025-06': 8000, '2026-10': 12000.5, '2026-11': -7000, '2026-12': 2500.25 }, ...over };
}
const KEY = 'K'.repeat(43);

async function open(opts = {}) {
  const state = { data: opts.data || fixture(), rev: 1, saves: 0, ledger: opts.ledger || (() => ledgerAnswer()), ledgerDelay: opts.ledgerDelay || 0, ledgerCalls: 0, errors: [], failed: [] };
  if (opts.edit) opts.edit(state.data);
  const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
  const srv = http.createServer((q, r) => { const f = path.join(ROOT, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0]); fs.readFile(f, (e, b) => { r.writeHead(e ? 404 : 200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); r.end(b); }); });
  await new Promise(r => srv.listen(0, r));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 900 }, colorScheme: opts.light ? 'light' : 'dark', reducedMotion: opts.reduced ? 'reduce' : 'no-preference', serviceWorkers: 'block', timezoneId: 'Asia/Kolkata' });
  await ctx.clock.install({ time: new Date(`${TODAY}T10:00:00+05:30`) }); await ctx.clock.resume();
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  await ctx.route(u => !/^http:\/\/localhost/.test(u.href), async route => {
    const req = route.request(), u = new URL(req.url()), json = (o, s = 200) => route.fulfill({ status: s, contentType: 'application/json', headers: cors, body: JSON.stringify(o) });
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (u.href.includes('accounts.google.com/gsi/client')) return route.fulfill({ contentType: 'text/javascript', body: `window.google={accounts:{oauth2:{initTokenClient(c){return{requestAccessToken(o){setTimeout(()=>c.callback({access_token:'tok',expires_in:3600,scope:(o&&o.scope)||c.scope}),5)}}},hasGrantedAllScopes(){return true},hasGrantedAnyScope(){return true},revoke(){}}}};` });
    if (u.hostname === 'portfolio-ledger-ag2p.onrender.com') { state.ledgerCalls++; if (state.ledgerDelay) await new Promise(r => setTimeout(r, state.ledgerDelay)); const a = state.ledger(); return a ? json(a) : json({ error: 'down' }, 503); }
    if (u.hostname === 'cardadvisor.in' && opts.cardSite) { state.cardCalls = (state.cardCalls || []).concat(u.href); const x = opts.cardSite(u.pathname); return x ? json(x) : json({}, 500); }
    if (u.hostname === 'www.googleapis.com' && u.pathname.startsWith('/gmail/')) { const L = opts.mails || [], id = u.pathname.split('/messages/')[1]; if (!id) state.gmailQuery = u.searchParams.get('q'); return json(id ? L.find(m => m.id === id) : { messages: L.map(m => ({ id: m.id })) }); }
    if (u.hostname === 'www.googleapis.com') {
      const file = () => ({ id: 'f1', name: 'finance-tracker-data.json', parents: ['p1'], headRevisionId: 'r' + state.rev, modifiedTime: '2026-12-17T10:00:00Z', trashed: false });
      if (u.pathname.endsWith('/about')) return json({ user: { displayName: 'Test User', emailAddress: 'test.user@example.com', permissionId: '1001' } });
      if (u.pathname.startsWith('/upload/')) { const b = req.postData() || ''; try { state.data = JSON.parse(b); } catch { const m = /\{"app"[\s\S]*\}/.exec(b); if (m) state.data = JSON.parse(m[0]); } state.rev++; state.saves++; return json(file()); }
      if (u.pathname.endsWith('/files')) return json({ files: /folder/.test(u.searchParams.get('q') || '') ? [{ id: 'p1' }] : /backup/i.test(u.searchParams.get('q') || '') ? [] : [file()] });
      if (u.searchParams.get('alt') === 'media') return json(state.data);
      return json(file());
    }
    if (/fonts\.g/.test(u.hostname)) return route.fulfill({ contentType: 'text/css', body: '' });
    return route.abort();
  });
  const page = await ctx.newPage();
  page.on('pageerror', e => state.errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) state.errors.push(m.text()); });
  page.on('dialog', d => d.accept());
  const url = `http://localhost:${srv.address().port}/`;
  const enter = async () => { await page.goto(url); await page.evaluate(() => new Promise(r => { const t = setInterval(() => { if (window.google && pftAuth.tokenClient) { clearInterval(t); r(); } }, 20); })); if (await page.evaluate(() => document.body.classList.contains('is-locked'))) await page.evaluate(() => pftSignIn()); await page.waitForFunction(() => !document.body.classList.contains('is-locked') && pftDrive.ready, null, { timeout: 15000 }); };
  await enter();
  return { page, state, enter, close: async () => { await browser.close(); srv.close(); }, shot: n => { fs.mkdirSync(process.env.SHOTS || path.join(__dirname, 'out'), { recursive: true }); return page.screenshot({ path: path.join(process.env.SHOTS || path.join(__dirname, 'out'), n + '.png') }); } };
}
module.exports = { open, fixture, ledgerAnswer, KEY, TODAY };
