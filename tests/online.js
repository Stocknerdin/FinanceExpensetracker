// What the wallet reads from outside: the daily card list, offer emails; signing out and two tabs.
const { open } = require('./harness');
const mail = (id, from, subject, text, auth = 'mx.google.com; dkim=pass header.i=@x; dmarc=pass') => ({ id, internalDate: String(Date.parse('2026-12-15T10:00:00Z')), payload: { mimeType: 'text/plain', headers: [{ name: 'From', value: from }, { name: 'Subject', value: subject }, { name: 'Authentication-Results', value: auth }], body: { data: Buffer.from(text).toString('base64url') } } });
const list = (n, asOf, fee) => ({ asOf, cards: Array.from({ length: n }, (_, i) => ({ cardKey: i ? 'card-' + i : 'hdfc-millennia', name: i ? 'Card ' + i : 'HDFC Millennia Credit Card', issuer: 'HDFC', network: 'VISA', tier: 'MID', annualFeeRs: fee, joiningFeeRs: 0, lifetimeFree: false, feeWaiverSpendRs: 200000, rewards: [{ category: 'DEFAULT', rewardType: 'CASHBACK', ratePct: 1, monthlyCapRs: null, pointValuePaisa: 100, merchants: null }], perks: [] })) });
module.exports = async ok => {
  let serve = () => null;
  const a = await open({ cardSite: x => serve(x), edit: d => { Object.assign(d.creditCards[0], { catKey: 'hdfc-millennia', openedOn: '2025-04-01' }); }, mails: [
    mail('m1', 'HDFC Bank <offers@mailers.hdfcbank.net>', '15% off at Myntra', 'Get 15% instant discount up to Rs. 1,200 on Myntra. Min spend Rs. 4,000. Valid till 31 December 2026. Code HDFCM15'),
    mail('m2', 'HDFC Bank <offers@hdfcbank.net.evil.example>', '50% off at Amazon', 'Get 50% instant discount up to Rs. 9,000 on Amazon. Valid till 31 December 2026.'),
    mail('m3', 'HDFC Bank <offers@hdfcbank.net>', '60% off at Flipkart', 'Get 60% instant discount on Flipkart. Valid till 31 December 2026.', 'mx.google.com; dkim=fail; dmarc=fail'),
    mail('m4', 'HDFC Bank <offers@hdfcbank.net>', '20% off at Croma', 'Get 20% instant discount at Croma. Valid till 10 December 2026.')] });
  const { page: p, state } = a, ev = (f, x) => p.evaluate(f, x); await ev(() => switchTab('banks')); await p.waitForFunction(() => CardCat.ready() && creditCards[0].fee);
  // ---- the daily list
  ok(await ev(() => creditCards[0].fee.amount === 1000), 'the bundled list works without the internet');
  serve = x => /cards\.json/.test(x) ? list(20, '2026-12-24', 5) : { asOf: '2026-12-24', cards: [], changes: [] }; ok(await ev(() => CardCat.refresh(true)) === false && await ev(() => creditCards[0].fee.amount === 1000 && CardCat.all().length > 250), 'a suddenly short list is refused, the old one stays');
  serve = x => /cards\.json/.test(x) ? list(280, '2026-01-01', 5) : { cards: [] }; ok(await ev(() => CardCat.refresh(true)) === false, 'an older list is refused');
  serve = x => /cards\.json/.test(x) ? list(280, '2026-12-24', 2500) : { asOf: '2026-12-24', cards: [], changes: [] }; ok(await ev(() => CardCat.refresh(true)) === true && await ev(() => creditCards[0].fee.amount === 2500 && creditCards[0].fee.waiveAt === 200000), 'a newer list updates your card’s fee by itself'); ok(/annual fee terms changed/.test(await p.innerText('#toastStack')), 'and tells you');
  const n = state.cardCalls.length; await ev(() => CardCat.refresh(false)); ok(state.cardCalls.length === n, 'it asks once a day only'); ok(state.cardCalls.every(u => /^https:\/\/cardadvisor\.in\/data\/(cards|lounges|valuations|changes)\.json$/.test(u)), 'it asks for the whole list, never for your cards', state.cardCalls.join());
  ok(await ev(() => fetch('https://cardadvisor.in/api/v1/cards/hdfc-millennia').then(() => false, () => true)) && await ev(() => fetch('https://example.com/').then(() => false, () => true)), 'the page may not contact any other address');
  await ev(() => { creditCards[1].catKey = 'card-7'; walletFee(creditCards[1]); }); serve = x => { if (!/cards\.json/.test(x)) return { asOf: '2026-12-25', cards: [], changes: [] }; const l = list(280, '2026-12-25', 2500); l.cards = l.cards.filter(c => c.cardKey !== 'card-7'); return l; };
  ok(await ev(() => CardCat.refresh(true)) === true && await ev(() => !CardCat.get('card-7') && catOf(creditCards[1]).n === 'Card 7' && creditCards[1].fee.amount === 2500), 'a card the bank stopped issuing keeps its last known facts');
  // ---- offers in Gmail
  await ev(() => openCardSheet('C1', 'offers')); await p.click('#wsGm'); await p.waitForFunction(() => document.querySelector('#wsGmList ul,#wsGmList p')); const t = await p.innerText('#wsGmList');
  ok(/15% off up to ₹1,200 at Myntra/.test(t) && /HDFCM15/.test(t), 'a real offer email is found', t); ok(!/50%|60%/.test(t), 'a look-alike sender and an unverified email are left out', t); ok(!/20%/.test(t), 'an ended offer is left out'); ok(/hdfcbank\.net/.test(state.gmailQuery), 'only the bank’s own emails are looked at');
  await p.click('#wsGmList button'); ok(await ev(() => creditCards[0].offers.length === 1 && creditCards[0].offers[0].till === '2026-12-31'), 'nothing is saved until you choose it'); await ev(() => closeModal('cardSheetModal'));
  // ---- a change made while the copy is being written is never marked as saved in Drive
  ok(await ev(async () => { const d = { data: { n: 1 }, dirty: false }; const w = PftVault.write(d); d.data.n = 2; await w; const box = await PftVault.read('1001'); return box.data.n === 1 && box.dirty === false; }), 'the copy holds the data as it was when saving began'); await ev(async () => { await pftWriteCache(collectAppData()); });
  // ---- two tabs
  await p.waitForFunction(() => !pftDrive.dirty && !pftDrive.syncing, null, { timeout: 15000 });
  await ev(async () => { const k = await PftVault.kvGet('k:1001'); await PftVault.kvPut([['k:1001', { ...k, kid: 'other' }]]); const c = await PftVault.kvGet('c:1001'); window.wasAt = c.at; await PftVault.write({ data: {}, dirty: false }); }); ok(await ev(async () => (await PftVault.kvGet('c:1001')).at === window.wasAt), 'a tab with an old key does not spoil the copy'); ok(/another tab/.test(await p.innerText('#toastStack')), 'and says so');
  // ---- signing out
  await p.reload(); await p.waitForFunction(() => document.getElementById('gate-signin') && (!document.getElementById('gate-signin').classList.contains('hidden') || !document.body.classList.contains('is-locked')), null, { timeout: 15000 }); if (await ev(() => document.body.classList.contains('is-locked'))) await a.enter(); await p.waitForFunction(() => pftDrive.ready && !pftDrive.dirty); await ev(() => { pftSignOut(); }); await p.waitForFunction(() => { const g = document.getElementById('gate-signin'); return !!g && !g.classList.contains('hidden') && typeof PftVault !== 'undefined'; }, null, { timeout: 15000 });
  ok(await ev(async () => !(await PftVault.kvGet('c:1001')) && !sessionStorage.getItem('pft_token') && !localStorage.getItem('pft_session')), 'signing out erases the copy, the session and the Google access');
  ok(!state.errors.filter(e => !/Content Security Policy|Refused to connect|violates/.test(e)).length, 'no script errors', state.errors.join(' | ')); await a.close();
};
