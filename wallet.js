// =====================================================================================================
// WALLET — pick a card by name and its fee, waiver, reward rates, lounge visits and bank changes fill themselves in.
//
// Card facts: CardAdvisor (cardadvisor.in/data), free to use with credit under CC BY 4.0. The app always reads the WHOLE
// list, never one card, so nobody can tell which cards you have. Which spending counts towards a fee waiver is not in that
// list: it comes from the banks' own documents (WAIVER_RULES), and a bank without a published rule is shown as "not confirmed".
// =====================================================================================================

// ---------- the card list: checked and packed small (also used by tests/build_catalog.js) ----------
function packCatalog(raw, sinceDate) {
  const text = (v, n = 160) => v == null ? '' : String(v).replace(/</g, '‹').replace(/>/g, '›').replace(/"/g, '”').replace(/['`]/g, '’').replace(/\\/g, '/').replace(/&(?=#|[a-zA-Z0-9]+;)/g, '＆').slice(0, n);
  const num = (v, max = 1e8) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? v : null;
  const key = v => typeof v === 'string' && /^[a-z0-9-]{2,80}$/.test(v) ? v : '';
  const date = v => typeof v === 'string' && /^\d{4}(-\d{2}(-\d{2})?)?$/.test(v) ? v : '';
  const link = v => typeof v === 'string' && /^https:\/\/[a-z0-9.-]+\/[^\s"'<>`\\]*$/i.test(v) ? v.slice(0, 400) : '';
  const list = v => Array.isArray(v) ? v : [];
  const lounge = {}; list(raw.lounges && raw.lounges.cards).forEach(l => { if (key(l.cardKey)) lounge[l.cardKey] = l; });
  const program = {}; list(raw.valuations && raw.valuations.cards).forEach(v => { if (key(v.cardKey)) program[v.cardKey] = text(v.programName, 60); });
  const cards = list(raw.cards && raw.cards.cards).filter(c => c && key(c.cardKey) && c.name && /^[A-Z]{2,12}$/.test(c.issuer)).map(c => {
    const out = { k: c.cardKey, n: text(c.name, 90), i: c.issuer, nw: text(c.network, 12), t: text(c.tier, 14), af: num(c.annualFeeRs), jf: num(c.joiningFeeRs), ltf: c.lifetimeFree === true ? 1 : 0, fw: num(c.feeWaiverSpendRs) || 0,
      fx: num(c.forexMarkupPct, 20), apr: num(c.aprMonthlyPct, 20), av: text(c.availability, 12), lv: date(c.lastVerified),
      r: list(c.rewards).filter(r => num(r.ratePct, 100) !== null).map(r => [text(r.category, 24), text(r.rewardType, 20), r.ratePct, num(r.monthlyCapRs) || 0, num(r.pointValuePaisa, 1e4) || 0, text(r.merchants, 260)]),
      p: list(c.perks).map(p => text(p && p.perkType, 24)).filter(Boolean) };
    if (program[c.cardKey]) out.pg = program[c.cardKey];
    const l = lounge[c.cardKey];
    if (l) out.lg = { d: l.domesticUnlimited === true ? -1 : num(l.domesticVisitsPerYear, 999), dq: num(l.domesticPerQuarter, 99), i: l.internationalUnlimited === true ? -1 : num(l.internationalVisitsPerYear, 999), r: num(l.railwayVisitsPerYear, 999), g: l.spendGate === 'gated' ? 1 : 0, ga: num(l.spendGateAmountRs), gw: text(l.spendGateWindow, 30), m: l.membershipOnly === true ? 1 : 0 };
    return out;
  });
  const seen = new Map();
  list(raw.changes && (raw.changes.changes || Object.values(raw.changes).find(v => Array.isArray(v) && v.length > 20))).forEach(m => {
    if (!m || !key(m.cardKey) || !date(m.date) || m.date.length < 7 || m.date < sinceDate || m.status === 'superseded' || m.status === 'reversed' || m.type === 'launch') return;
    const id = [m.date, m.title, m.before, m.after].join('|');
    if (seen.has(id)) { seen.get(id).ks.push(m.cardKey); return; }
    seen.set(id, { ks: [m.cardKey], d: m.date, t: text(m.type, 14), g: m.direction === 'devaluation' ? -1 : m.direction === 'revaluation' ? 1 : 0, big: m.magnitude === 'major' ? 1 : 0, ti: text(m.title, 170), b: text(m.before, 240), a: text(m.after, 320), u: m.verificationTier === 'official' ? link(m.verificationUrl) : '' });
  });
  return { v: 1, asOf: date(raw.cards && raw.cards.asOf), chAsOf: date(raw.changes && raw.changes.asOf), cards, changes: [...seen.values()].sort((a, b) => a.d < b.d ? 1 : -1) };
}
function catalogOk(c, atLeast) { return !!c && c.v === 1 && /^\d{4}-\d{2}-\d{2}$/.test(c.asOf) && Array.isArray(c.cards) && c.cards.length >= (atLeast || 150) && Array.isArray(c.changes) && c.cards.every(x => /^[a-z0-9-]{2,80}$/.test(x.k) && Array.isArray(x.r)); }
if (typeof module !== 'undefined' && module.exports) module.exports = { packCatalog, catalogOk };

const CARD_SRC = 'https://cardadvisor.in/data/';
const ISSUER = {                                                       // name shown, two colours for the drawn card, the bank's own email domains
  HDFC: ['HDFC Bank', '#1E3A8A', '#0B1437', 'hdfcbank.net hdfcbank.com hdfc.bank.in'], ICICI: ['ICICI Bank', '#C2571A', '#4A1410', 'icicibank.com icici.bank.in'], SBI: ['SBI Card', '#1673B9', '#0A2547', 'sbicard.com'], AXIS: ['Axis Bank', '#A3195B', '#3B0A26', 'axisbank.com axis.bank.in'],
  HSBC: ['HSBC', '#B3202A', '#2B0D12', 'hsbc.co.in'], KOTAK: ['Kotak', '#C8202F', '#14235A', 'kotak.com kotak.bank.in'], IDFC: ['IDFC FIRST', '#96203A', '#34101C', 'idfcfirstbank.com idfcfirst.bank.in'], AMEX: ['American Express', '#2F7F9E', '#0C2E45', 'americanexpress.com aexp.com'],
  AU: ['AU Bank', '#7A3E9D', '#2B1240', 'aubank.in au.bank.in'], RBL: ['RBL Bank', '#2A55A5', '#3A1238', 'rblbank.com rbl.bank.in'], INDUSIND: ['IndusInd Bank', '#8C2B34', '#30131A', 'indusind.com indusind.bank.in'], YES: ['YES Bank', '#1C5FB4', '#0C1F48', 'yesbank.in yes.bank.in'], BOB: ['BOBCARD', '#D9601A', '#4B1C10', 'bobcard.in bobfinancial.com'],
  SC: ['Standard Chartered', '#1B8A6B', '#0B2F4A', 'sc.com'], FEDERAL: ['Federal Bank', '#1D4F91', '#4A2A08', 'federalbank.co.in federal.bank.in'], UNITY: ['Unity Bank', '#5B4BC4', '#1C1648', ''], CUB: ['City Union Bank', '#26739C', '#0F2C3E', ''], CSB: ['CSB Bank', '#A33A2C', '#331210', ''], SBM: ['SBM Bank', '#22767C', '#0C2C31', ''], SLICE: ['slice', '#7B3FE4', '#26104F', ''], UTKARSH: ['Utkarsh Bank', '#B4472A', '#38160F', '']
};
const RCAT = { DEFAULT: 'Everything else', UTILITY_BILLS: 'Bills & utilities', TRAVEL: 'Travel', ONLINE_SHOPPING: 'Online shopping', GROCERY: 'Groceries', DINING: 'Food & dining', INSURANCE: 'Insurance', INTERNATIONAL: 'Spending abroad', GOVERNMENT: 'Taxes & government', EDUCATION: 'Education', FUEL: 'Fuel', RENT: 'Rent', TOLLS: 'FASTag & tolls', OTT_SUBSCRIPTIONS: 'Streaming', WALLET: 'Wallet loads', EMI: 'EMI', GIFT_CARDS: 'Gift cards' };
const RICON = { DEFAULT: '💳', UTILITY_BILLS: '💡', TRAVEL: '✈️', ONLINE_SHOPPING: '🛍️', GROCERY: '🥦', DINING: '🍽️', INSURANCE: '🛡️', INTERNATIONAL: '🌍', GOVERNMENT: '🏛️', EDUCATION: '🎓', FUEL: '⛽', RENT: '🏠', TOLLS: '🛣️', OTT_SUBSCRIPTIONS: '📺', WALLET: '👛', EMI: '🔁', GIFT_CARDS: '🎁' };
const PERK = { MILESTONE_BONUS: 'Milestone bonus', FUEL_WAIVER: 'Fuel surcharge waiver', LOUNGE_ACCESS: 'Lounge visits', MOVIE_TICKET: 'Movie ticket offer', INSURANCE: 'Insurance cover', CONCIERGE: 'Concierge', GOLF: 'Golf', HOTEL_MEMBERSHIP: 'Hotel membership', COBRANDED_OTT: 'Streaming membership' };
// kinds of spending banks treat differently
const SPEND = { rent: 'Rent', wallet: 'Wallet loads', fuel: 'Fuel', util: 'Bills & utilities', ins: 'Insurance', gov: 'Taxes & government', edu: 'Education', gold: 'Gold & jewellery', gift: 'Gift cards', toll: 'FASTag & tolls', rail: 'Trains & metro', emi: 'EMI', fee: 'Fees & interest', cash: 'Cash withdrawals', shop: 'Everything else' };
const SPEND_RISKY = ['rent', 'wallet', 'fuel', 'util', 'ins', 'gov', 'edu', 'gold', 'gift', 'toll', 'emi'];      // some banks leave these out of the waiver
// What does NOT count towards the fee waiver, read in the banks' own documents on the date in `on`. `from`: starts on that date.
const WAIVER_RULES = [
  { match: k => k.i === 'ICICI', ex: ['rent', 'gov', 'edu', 'emi'], on: '2026-12-25', src: 'https://www.icici.bank.in/managed-assets/docs/personal/cards/mitc_cc.pdf', by: 'ICICI Bank’s card terms' },
  { match: k => /^kotak-(811|air|air-plus|air-plus-prime|cashback-plus|cashback-plus-prime|indianoil|league.*|white|zen.*|mojo.*|urbane.*|royale.*|zepto.*)$/.test(k.k), ex: ['rent', 'wallet', 'util', 'edu', 'rail', 'toll'], from: '2027-01-10', on: '2026-12-25', src: 'https://www.kotak.bank.in/content/dam/Kotak/files/english-rcas.pdf', by: 'Kotak’s schedule of charges' },
  { match: k => k.k === 'axis-airtel', ex: ['rent', 'wallet', 'gift'], on: '2026-12-25', src: 'https://www.axis.bank.in/cards/credit-card/airtel-axis-bank-credit-card', by: 'Axis Bank’s page for this card' },
  { match: k => k.k === 'axis-flipkart', ex: ['rent', 'wallet'], on: '2026-12-25', src: 'https://www.axis.bank.in/cards/credit-card/flipkart-axisbank-credit-card', by: 'Axis Bank’s page for this card' }
];

// Yearly fee before GST and the spending that waives it, compared by hand with the banks' own documents. The card list agreed on every one.
// If the list later says something else, the card simply shows as "not checked" until someone compares it again.
const FEES_CHECKED = [
  { on: '2026-12-25', by: 'HDFC Bank’s fee page', src: 'https://www.hdfcbank.com/personal/pay/cards/credit-cards/credit-card-fee-waiver-condition', c: { 'hdfc-regalia-gold': [2500, 4e5], 'hdfc-diners-privilege': [1000, 3e5], 'hdfc-millennia': [1000, 1e5], 'hdfc-indianoil': [500, 5e4], 'hdfc-irctc': [500, 1.5e5], 'hdfc-swiggy-orange': [500, 1.5e5], 'hdfc-swiggy-blck': [1000, 2e5], 'hdfc-tata-neu-plus': [499, 1e5], 'hdfc-tata-neu-infinity': [1499, 3e5], 'hdfc-shoppers-stop': [299, 0], 'hdfc-shoppers-stop-black': [4500, 0], 'hdfc-marriott-bonvoy': [3000, 0], 'hdfc-diners-black': [10000, 8e5], 'hdfc-infinia': [12500, 1e6], 'hdfc-freedom': [500, 5e4], 'hdfc-moneyback-plus': [500, 5e4] } },
  { on: '2026-12-25', by: 'ICICI Bank’s card terms', src: 'https://www.icici.bank.in/managed-assets/docs/personal/cards/mitc_cc.pdf', c: { 'icici-coral': [500, 1.5e5], 'icici-rubyx': [2000, 3e5], 'icici-sapphiro': [3500, 6e5], 'icici-emeralde': [12000, 1e6], 'icici-platinum': [0, 0], 'icici-amazon-pay': [0, 0], 'icici-expressions': [499, 1.5e5], 'icici-hpcl-coral': [199, 5e4], 'icici-hpcl-super-saver': [500, 1.5e5], 'icici-mmt': [999, 3e5], 'icici-adani-signature': [5000, 6e5], 'icici-adani-platinum': [750, 3e5], 'icici-emirates-emeralde': [10000, 0], 'icici-emirates-sapphiro': [5000, 0], 'icici-emirates-rubyx': [1000, 0], 'icici-emeralde-private': [12499, 1e6], 'icici-times-black': [20000, 2.5e6] } },
  { on: '2026-12-25', by: 'Kotak’s schedule of charges', src: 'https://www.kotak.bank.in/content/dam/Kotak/files/english-rcas.pdf', c: { 'kotak-811': [0, 0], 'kotak-air': [999, 2.5e5], 'kotak-air-plus-prime': [3000, 4e5], 'kotak-cashback-plus-prime': [750, 2e5], 'kotak-indianoil': [449, 1.5e5], 'kotak-indigo': [1500, 0], 'kotak-indigo-premium': [3000, 0], 'kotak-league-platinum': [499, 5e4], 'kotak-pvr-inox': [499, 0], 'kotak-upi-rupay': [0, 0], 'kotak-white': [3000, 5e5], 'kotak-white-reserve': [12500, 1e6], 'kotak-zen-signature': [1500, 1.5e5] } },
  { on: '2026-12-25', by: 'Axis Bank’s page for this card', src: 'https://www.axis.bank.in/cards/credit-card/flipkart-axisbank-credit-card', c: { 'axis-flipkart': [500, 3.5e5] } },
  { on: '2026-12-25', by: 'Axis Bank’s page for this card', src: 'https://www.axis.bank.in/cards/credit-card/airtel-axis-bank-credit-card', c: { 'axis-airtel': [500, 2e5] } },
  { on: '2026-12-25', by: 'HSBC’s page for this card', src: 'https://www.hsbc.co.in/credit-cards/products/live-plus/', c: { 'hsbc-live-plus': [999, 2e5] } },
  { on: '2026-12-25', by: 'HSBC’s card terms', src: 'https://www.hsbc.co.in/content/dam/hsbc/in/documents/most-important-terms-and-conditions.pdf', c: { 'hsbc-travelone': [4999, 8e5] } }
];
const feeChecked = k => FEES_CHECKED.find(b => b.c[k.k] && b.c[k.k][0] === k.af && b.c[k.k][1] === k.fw) || null;
// Announced by the bank, not yet in force when the list was made: [from, fee, waiver]
const FEE_FROM = { 'kotak-indianoil': ['2027-01-01', 449, 1.5e5] };

// ---------- the list on this device ----------
const CardCat = (() => {
  let data = null, map = new Map(), loading = null, meta = { at: 0, chAt: 0 };
  function use(d) { data = d; map = new Map(d.cards.map(c => [c.k, c])); Object.entries(FEE_FROM).forEach(([k, [from, af, fw]]) => { const c = map.get(k); if (c && todayStr() >= from && (c.lv || '') < from) { c.af = af; c.fw = fw; } }); }
  async function load() {
    if (data) return data;
    return loading || (loading = (async () => {
      try { const own = window.PFT_CATALOG || await (await fetch('cards-catalog.json?v=88')).json(); if (catalogOk(own)) use(own); } catch (e) { console.warn('card list', e); }
      if (PftVault.usable()) try { const kept = await PftVault.kvGet('cat'); if (kept && catalogOk(kept.data) && (!data || kept.data.asOf >= data.asOf)) { use(kept.data); meta = { at: kept.at || 0, chAt: kept.chAt || 0 }; } } catch (e) {}
      loading = null; return data;
    })());
  }
  // Once a day: a newer list, if there is one. A broken or suddenly shorter list is refused and the old one stays.
  async function refresh(force) {
    if (window.PFT_LOCAL || !navigator.onLine) return false; await load();
    if (!force && Date.now() - meta.at < 86400000) return false;
    const get = async f => { const s = new AbortController(), t = setTimeout(() => s.abort(), 20000); try { const r = await fetch(CARD_SRC + f + '.json', { credentials: 'omit', referrerPolicy: 'no-referrer', signal: s.signal }); if (!r.ok) throw new Error(f + ' ' + r.status); return await r.json(); } finally { clearTimeout(t); } };
    try {
      const wantCh = force || Date.now() - meta.chAt > 6 * 86400000;
      const [cards, lounges, valuations, changes] = await Promise.all([get('cards'), get('lounges'), get('valuations'), wantCh ? get('changes').catch(() => null) : null]);
      const next = packCatalog({ cards, lounges, valuations, changes }, addDaysStr(todayStr(), -400));
      if (!changes && data) { next.changes = data.changes; next.chAsOf = data.chAsOf; }
      if (!catalogOk(next, data ? Math.floor(data.cards.length * .85) : 150) || (data && next.asOf < data.asOf)) throw new Error('the new list did not pass the checks');
      const has = new Set(next.cards.map(c => c.k)); creditCards.forEach(c => { if (!c.catKey) return; if (has.has(c.catKey)) delete c.catCopy; else if (map.get(c.catKey)) c.catCopy = { ...map.get(c.catKey), gone: 1 }; });      // the list drops cards a bank no longer issues; yours keeps its last known facts
      use(next); meta = { at: Date.now(), chAt: changes ? Date.now() : meta.chAt };
      if (PftVault.usable()) await PftVault.kvPut([['cat', { ...meta, data: next }]]);
      walletSyncFees(true); if (activeTab === 'banks') renderBanksTab(); return true;
    } catch (e) { console.warn('card list not refreshed:', e.message); return false; }
  }
  return { load, refresh, get: k => map.get(k) || null, all: () => data ? data.cards : [], changesFor: k => data ? data.changes.filter(c => c.ks.includes(k)) : [], asOf: () => data ? data.asOf : '', ready: () => !!data };
})();
const catOf = c => (c && c.catKey && (CardCat.get(c.catKey) || c.catCopy)) || null;
const catWait = c => !!c.catKey && !catOf(c);                          // chosen already, but the card list is not open yet
const bankOf = k => (ISSUER[k.i] || [k.i, '#4650B8', '#15183C', ''])[0];
function shortCardName(k) { const b = bankOf(k); let n = k.n.replace(/\b(credit card|bobcard)\b/gi, ' '); b.split(' ').concat(['Bank', 'Card']).forEach(w => { if (w.length > 2) n = n.replace(new RegExp('\\b' + w + '\\b', 'i'), ' '); }); n = n.replace(/\s+/g, ' ').trim(); return n.length > 1 ? n : k.n; }

// Words you type → cards, best match first
function findCards(q, limit = 30) {
  const norm = s => s.toLowerCase().replace(/first/g, ' first').replace(/[^a-z0-9+]+/g, ' ').trim(), words = norm(q).split(' ').filter(w => w && !/^(credit|card|bank|the)$/.test(w));
  if (!words.length) return [];
  return CardCat.all().map(k => { const hay = ' ' + norm(k.n + ' ' + bankOf(k) + ' ' + k.i + ' ' + k.nw), hits = words.filter(w => hay.includes(w)).length, starts = words.filter(w => hay.includes(' ' + w)).length; return { k, s: hits === words.length ? 100 + starts * 5 - k.n.length / 20 : 0 }; })
    .filter(x => x.s > 0).sort((a, b) => b.s - a.s).slice(0, limit).map(x => x.k);
}
function guessCard(c) { const a = findCards(c.name, 3); return a.length ? a : findCards(String(c.name).split(/\s+/)[0], 8); }

// =====================================================================================================
// WHICH KIND OF SPENDING IS IT
// =====================================================================================================
function spendKind(t) {
  const s = ((t.sub || '') + ' ').toLowerCase(), c = (t.cat || '').toLowerCase(), r = (t.remarks || '').toLowerCase();
  if (/cash & atm|cash withdrawal/.test(s)) return 'cash';
  if (/interest & fees|card charges|late fee|finance charge/.test(s) || /\b(annual|renewal|joining|membership|late payment|finance|processing) (fee|charge)/.test(r)) return 'fee';
  if (/\bemi\b/.test(s) || t.emiId) return 'emi';
  if (/insurance/.test(s) || /\binsurance premium\b/.test(r)) return 'ins';
  if (/^rent |advance & deposit/.test(s) || /\b(rent pay|house rent|nobroker|redgirraffe|cred rent)/.test(r)) return 'rent';
  if (/\b(wallet (load|top)|add(ed)? money|load money|wallet recharge)/.test(r) || /\bwallet\b/.test(s)) return 'wallet';
  if (/fuel|petrol|diesel/.test(s)) return 'fuel';
  if (/fastag|toll/.test(s)) return 'toll';
  if (/income tax|^gst |rto|registration|government|property tax/.test(s)) return 'gov';
  if (/jewel|gold/.test(s)) return 'gold';
  if (/voucher|gift card/.test(s)) return 'gift';
  if (/train|metro|railway/.test(s)) return 'rail';
  if (/exams|course|school|college|tuition/.test(s) || (/^education/.test(c) && !/book|subscription|streaming/.test(s))) return 'edu';
  if (/utilities/.test(c) || /electric|gas cylinder|mobile & internet|broadband|water /.test(s)) return 'util';
  return 'shop';
}
const isRefund = t => t.flow === 'Income' && /refund|reversal/i.test((t.sub || '') + ' ' + (t.cat || ''));
const spendSign = t => t.flow === 'Expense' ? 1 : isRefund(t) ? -1 : 0;
const txnDay = t => /^\d{4}-\d{2}-\d{2}$/.test(t.date || '') ? t.date : (txnYm(t) || '0000-00') + '-15';
// One pass over the ledger per drawing, not one per card
let byCard = null;
function cardLines(c, from, to) {
  if (!byCard || byCard.src !== transactions || byCard.n !== transactions.length) {
    byCard = { src: transactions, n: transactions.length, m: new Map() }; setTimeout(() => { byCard = null; }, 0);
    transactions.forEach(t => { if (spendSign(t)) { const l = byCard.m.get(t.accountId); l ? l.push(t) : byCard.m.set(t.accountId, [t]); } });
  }
  return (byCard.m.get(c.id) || []).filter(t => { const d = txnDay(t); return d >= from && d <= to; });
}

// =====================================================================================================
// ANNUAL FEE: what counts towards the waiver
// =====================================================================================================
function waiverRule(c) {
  if (Array.isArray(c.waiverEx)) return { ex: c.waiverEx, by: 'your own choice', you: true };
  const k = catOf(c); return (k && WAIVER_RULES.find(r => r.match(k))) || null;
}
// sure: counts for certain · maybe: the bank has not published whether it counts · out: does not count
function cardWaiverSpend(c, from, to) {
  const rule = waiverRule(c), sum = { sure: {}, maybe: {}, out: {} };
  cardLines(c, from, to).forEach(t => {
    const kind = spendKind(t), a = (Number(t.amount) || 0) * spendSign(t);
    const b = kind === 'fee' || kind === 'cash' ? 'out'
      : rule ? (rule.ex.includes(kind) && (!rule.from || txnDay(t) >= rule.from) ? 'out' : kind === 'emi' && !rule.you ? 'maybe' : 'sure')
      : SPEND_RISKY.includes(kind) ? 'maybe' : 'sure';
    sum[b][kind] = (sum[b][kind] || 0) + a;
  });
  const total = o => Math.max(0, Math.round(Object.values(o).reduce((s, v) => s + v, 0) * 100) / 100);
  return { rule, sure: total(sum.sure), maybe: total(sum.maybe), out: total(sum.out), kinds: sum };
}
// The card year: from the day you got the card, or the 12 months before the renewal month
function cardYear(c, month, asOf) {
  const today = asOf || todayStr(), y = +today.slice(0, 4), on = /^\d{4}-(\d{2})-(\d{2})$/.exec(c.openedOn || '');
  if (on) {
    const day = yy => { const last = new Date(yy, +on[1], 0).getDate(); return `${yy}-${on[1]}-${pad2(Math.min(+on[2], last))}`; };
    const next = day(y) > today ? day(y) : day(y + 1), start = day(+next.slice(0, 4) - 1);
    return { start: start < c.openedOn ? c.openedOn : start, end: addDaysStr(next, -1), renewYm: next.slice(0, 7), exact: true, lastEnd: addDaysStr(start, -1), lastStart: day(+start.slice(0, 4) - 1), since: Math.round((new Date(today) - new Date(start)) / 86400000), first: start <= c.openedOn };
  }
  const m = Math.min(12, Math.max(1, Number(month) || 1)), tm = +today.slice(5, 7), renewYm = `${tm <= m ? y : y + 1}-${pad2(m)}`;
  return { start: addMonths(renewYm, -12) + '-01', end: lastDayOfYm(addMonths(renewYm, -1)), renewYm, exact: false };
}
// An annual-fee line in the ledger tells the renewal month without asking you
function feeMonthFromLedger(c) {
  const f = transactions.filter(t => t.accountId === c.id && t.flow === 'Expense' && /\b(annual|renewal|joining|membership)\b.{0,20}\b(fee|charge)/i.test((t.remarks || '') + ' ' + (t.sub || ''))).map(txnDay).sort();
  return f.length ? Number(f[f.length - 1].slice(5, 7)) : 0;
}
// The fee comes from the card list, unless you typed it yourself
function walletFee(c) {
  const k = catOf(c); if (!k || (c.fee && c.fee.type && c.fee.src !== 'cat')) return false;
  const month = c.openedOn ? Number(c.openedOn.slice(5, 7)) : ((c.fee && c.fee.month) || feeMonthFromLedger(c));
  let f = null;
  if (c.ltfYou || k.ltf) f = { type: 'ltf', src: 'cat' };
  else if (k.af != null) f = { type: k.fw && k.af > 0 ? 'waivable' : 'fixed', amount: k.af, gst: true, month, waiveAt: k.af > 0 ? k.fw : 0, src: 'cat' };
  const before = JSON.stringify(c.fee || null); if (f) c.fee = f; else delete c.fee;
  return JSON.stringify(c.fee || null) !== before;
}
function walletSyncFees(tell) {
  let n = 0; creditCards.forEach(c => { const old = c.fee && c.fee.src === 'cat' ? { ...c.fee } : null; if (walletFee(c)) { n++; if (tell && old && (old.amount !== c.fee.amount || old.waiveAt !== c.fee.waiveAt)) notify(`${c.name}: the bank’s annual fee terms changed. Open the card to see them.`, 'info', { duration: 8000 }); } });
  if (n) scheduleSave(); return n;
}

// =====================================================================================================
// REWARDS: an estimate from your own entries
// =====================================================================================================
const BRANDS = { amazon: /\bamazon|amzn/, flipkart: /flipkart/, myntra: /myntra/, ajio: /\bajio/, nykaa: /nykaa/, swiggy: /swiggy|instamart/, zomato: /zomato/, uber: /\buber/, ola: /\bola\b|olacabs/, rapido: /rapido/, bookmyshow: /bookmyshow|book my show/, bigbasket: /big ?basket/, blinkit: /blinkit/, zepto: /zepto/, jiomart: /jiomart/, 'tata cliq': /tata ?cliq/, croma: /\bcroma/, '1mg': /1mg/, 'tata neu': /tata ?neu/, 'reliance digital': /reliance digital/, 'reliance smart': /reliance (smart|retail|fresh)/, cleartrip: /cleartrip/, makemytrip: /makemytrip|\bmmt\b/, easemytrip: /easemytrip/, yatra: /\byatra/, ixigo: /ixigo/, irctc: /irctc/, indigo: /indigo\b|goindigo/, spicejet: /spicejet/, 'air india': /air india/, netflix: /netflix/, sonyliv: /sonyliv/, 'cult.fit': /cult\.?fit/, dominos: /domino/, oyo: /\boyo\b/, pvr: /\bpvr\b/, apollo: /apollo/, netmeds: /netmeds/, 'urban company': /urban ?company/, 'shoppers stop': /shoppers ?stop/, samsung: /samsung/, tanishq: /tanishq/, airtel: /airtel/, lic: /\blic\b/, hpcl: /hpcl|hindustan petroleum|\bhp pay/, bpcl: /bpcl|bharat petroleum/, 'indian oil': /indian ?oil|iocl/, 'jio-bp': /jio-?bp/, eazydiner: /eazydiner|payeazy/, snapdeal: /snapdeal/, igp: /\bigp\b/ };
const brandCache = new Map();
function brandsIn(s) { s = String(s || '').toLowerCase(); if (!s) return []; let r = brandCache.get(s); if (!r) { r = Object.keys(BRANDS).filter(b => BRANDS[b].test(s)); if (brandCache.size > 20000) brandCache.clear(); brandCache.set(s, r); } return r; }
// A rate that needs a special route (the bank's portal, a paid pack, one app) is never assumed for an ordinary purchase
const NEEDS_ROUTE = /smartbuy|portal|gallery|ishop|unbox|travel with points|travel edge|bank mobile app|first app|paid benefit|subscription tier|chosen|shopwise|billpay|0101 app|cred app|cheq|google pay|phonepe|freecharge app|upi|via the|paytm|scapia|jupiter|nova|benefit pack|weekend|saturday/i;
function rowScope(row) {
  const m = row[5]; if (!m) return { any: true };
  const cut = m.split(/excludes?|except|explicitly not|not on/i), inc = brandsIn(cut[0]), exc = cut.length > 1 ? brandsIn(cut.slice(1).join(' ')) : [];
  return { brands: inc, not: exc, route: NEEDS_ROUTE.test(m), apparel: /apparel|clothing/i.test(cut[0]), electronics: /electronics/i.test(cut[0]), grocery: /all grocery|grocery stores|grocery, supermarket/i.test(cut[0]) };
}
const KIND_RCAT = { rent: 'RENT', wallet: 'WALLET', fuel: 'FUEL', util: 'UTILITY_BILLS', ins: 'INSURANCE', gov: 'GOVERNMENT', edu: 'EDUCATION', gift: 'GIFT_CARDS', toll: 'TOLLS', emi: 'EMI', rail: 'TRAVEL' };
const NO_POINTS = ['RENT', 'FUEL', 'WALLET', 'EMI', 'GIFT_CARDS'];      // most banks give nothing here, so nothing is assumed unless the card list says so
function rewardCat(t) {
  const kind = spendKind(t); if (KIND_RCAT[kind]) return KIND_RCAT[kind];
  const s = (t.sub || '').toLowerCase(), c = (t.cat || '').toLowerCase();
  if (/groceries/.test(c)) return 'GROCERY'; if (/food|dining/.test(c)) return 'DINING'; if (/travel/.test(c)) return 'TRAVEL'; if (/streaming/.test(s)) return 'OTT_SUBSCRIPTIONS';
  if (/online/.test(s) || brandsIn(t.remarks).some(b => /^(amazon|flipkart|myntra|ajio|nykaa|tata cliq|snapdeal|tata neu)$/.test(b))) return 'ONLINE_SHOPPING';
  return 'DEFAULT';
}
// Which reward row of a card applies. what = { cat, sub, brands }. route: also look at rates that need the bank's portal or app
function rewardRow(k, what, route) {
  const fit = k.r.filter(r => r[0] !== 'DEFAULT').map(r => ({ r, s: rowScope(r) })).filter(x => {
    if (x.s.any) return x.r[0] === what.cat;
    if (x.s.route && !route) return false; if (what.brands.some(b => x.s.not && x.s.not.includes(b))) return false;
    if (x.s.brands.length) return what.brands.some(b => x.s.brands.includes(b));
    if (x.s.route) return x.r[0] === what.cat;
    return (x.s.apparel && /cloth|footwear|apparel/i.test(what.sub || '')) || (x.s.electronics && /electronic/i.test(what.sub || '')) || (x.s.grocery && what.cat === 'GROCERY');
  });
  const named = fit.filter(x => !x.s.any), pool = named.length ? named : fit;
  if (pool.length) return pool.sort((a, b) => b.r[2] - a.r[2])[0].r;
  if (NO_POINTS.includes(what.cat)) return null;
  return k.r.find(r => r[0] === 'DEFAULT' && !r[5]) || null;
}
// Two rates with the same percentage and the same cap share one cap (that is how the banks write it), so the estimate stays on the low side
const capKey = r => r[0] === 'DEFAULT' ? 'base' : r[2] + '|' + r[3];
function cardRewards(c, from, to) {
  const k = catOf(c); if (!k) return null; const months = {}, rows = {}; let spend = 0, none = 0;
  cardLines(c, from, to).forEach(t => {
    const kind = spendKind(t); if (kind === 'fee' || kind === 'cash') return;
    const a = (Number(t.amount) || 0) * spendSign(t), cat = rewardCat(t), row = rewardRow(k, { cat, sub: t.sub, brands: brandsIn(t.remarks) }); spend += a;
    const rk = row ? (row[0] === 'DEFAULT' ? 'DEFAULT' : row[0] + '|' + row[5]) : 'none|' + cat;
    const o = rows[rk] || (rows[rk] = { row, cat: row ? row[0] : cat, spend: 0, val: 0 }); o.spend += a; if (!row) { none += a; return; }
    const m = txnDay(t).slice(0, 7) + '~' + capKey(row), g = months[m] || (months[m] = { cap: row[3], parts: {} }); g.parts[rk] = (g.parts[rk] || 0) + a * row[2] / 100;
  });
  let lost = 0;
  Object.values(months).forEach(g => { const sum = Object.values(g.parts).reduce((s, v) => s + v, 0), f = g.cap && sum > g.cap ? g.cap / sum : 1; lost += sum * (1 - f); Object.keys(g.parts).forEach(rk => { rows[rk].val += g.parts[rk] * f; }); });
  const val = Math.max(0, Object.values(rows).reduce((s, r) => s + r.val, 0)), pv = pointPaisa(k);
  return { val, pts: pv ? val * 100 / pv : 0, spend, none, lost, rows: Object.values(rows).filter(r => Math.abs(r.spend) > .5).sort((a, b) => b.val - a.val), unit: rewardUnit(k) };
}
const pointPaisa = k => { const r = k.r.find(x => x[0] === 'DEFAULT') || k.r[0]; return r && r[1] !== 'CASHBACK' ? r[4] : 0; };
const rewardUnit = k => { const r = k.r.find(x => x[0] === 'DEFAULT') || k.r[0]; return !r ? '' : r[1] === 'CASHBACK' ? 'cashback' : r[1] === 'AIRLINE_MILES' ? 'miles' : 'points'; };
const num0 = n => Math.round(n).toLocaleString('en-IN');
const rewardText = (k, r) => rewardUnit(k) === 'cashback' || !r.pts ? `${formatINR(r.val)} cashback` : `${num0(r.pts)} ${rewardUnit(k)} (about ${formatINR(r.val)})`;
// The balance you copied from a statement, plus what was earned since
function pointsNow(c) { const k = catOf(c), p = c.points; if (!k || !p || !(p.bal >= 0) || !p.date) return null; const r = cardRewards(c, addDaysStr(p.date, 1), todayStr()), cash = rewardUnit(k) === 'cashback'; const n = p.bal + (cash ? r.val : r.pts); return { n, val: cash ? n : n * pointPaisa(k) / 100, since: cash ? r.val : r.pts }; }
function creditedRewards(c, from, to) { return transactions.filter(t => t.accountId === c.id && t.flow === 'Income' && /cashback|reward/i.test(t.sub || '') && txnDay(t) >= from && txnDay(t) <= to).reduce((s, t) => s + (Number(t.amount) || 0), 0); }

// Which of your cards to use
function bestCards(what, amount) {
  const ym = todayStr().slice(0, 7);
  return creditCards.filter(c => !c.hidden && catOf(c)).map(c => {
    const k = catOf(c), row = rewardRow(k, what), up = rewardRow(k, what, true), rate = row ? row[2] : 0; let val = amount * rate / 100, full = false;
    if (row && row[3]) { const used = cardLines(c, ym + '-01', lastDayOfYm(ym)).reduce((s, t) => { const r = rewardRow(k, { cat: rewardCat(t), sub: t.sub, brands: brandsIn(t.remarks) }); return r && capKey(r) === capKey(row) ? s + (Number(t.amount) || 0) * spendSign(t) * r[2] / 100 : s; }, 0), room = Math.max(0, row[3] - used); if (val > room) { val = room; full = room < 1; } }
    const s = cardFeeStatus(c), kind = Object.keys(KIND_RCAT).find(x => KIND_RCAT[x] === what.cat) || 'shop', w = waiverRule(c);
    const helps = s && s.kind === 'waivable' && !s.waived && !(w && w.ex.includes(kind)) && (w || !SPEND_RISKY.includes(kind));
    const offers = liveOffers(c).filter(o => o.shop && what.brands.includes(o.shop));
    return { c, k, rate, val, full, cap: row ? row[3] : 0, tip: up && up !== row && up[2] > rate ? up : null, left: helps ? s.left : 0, offers };
  }).sort((a, b) => b.val - a.val || b.left - a.left);
}

// =====================================================================================================
// LIMITED-TIME OFFERS: paste the bank's message, the app reads the rest
// =====================================================================================================
const liveOffers = c => (Array.isArray(c.offers) ? c.offers : []).filter(o => !o.till || o.till >= todayStr());
function offerDate(text, base) {
  const M = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' '), b = base || todayStr(), y0 = +b.slice(0, 4), found = [];
  const add = (d, m, y, at) => { d = +d; m = +m; if (!(m >= 1 && m <= 12)) return; let yy = y ? (String(y).length === 2 ? 2000 + +y : +y) : y0; if (d < 1 || d > new Date(yy, m, 0).getDate()) return; let s = `${yy}-${pad2(m)}-${pad2(d)}`; if (!y && s < b) s = `${yy + 1}-${pad2(m)}-${pad2(d)}`; found.push({ s, at }); };
  let x; const t = text.toLowerCase();
  const a = /\b(\d{1,2})(?:st|nd|rd|th)?[\s-]*(?:of\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?[\s,’'-]*(20\d\d|\d\d(?!\d|:|%))?/g; while ((x = a.exec(t))) add(x[1], M.indexOf(x[2]) + 1, x[3], x.index);
  const c = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b(?:,?\s*(20\d\d))?/g; while ((x = c.exec(t))) if (!found.some(f => Math.abs(f.at - x.index) < 8)) add(x[2], M.indexOf(x[1]) + 1, x[3], x.index);
  const n = /\b(\d{1,2})[/.-](\d{1,2})[/.-](20\d\d|\d\d)\b/g; while ((x = n.exec(t))) add(x[1], x[2], x[3], x.index);
  if (!found.length) return '';
  const cue = /(valid|till|until|upto|up to|ends?|expir\w*|last date|before|by)\b[^.\n]{0,30}$/, near = found.filter(f => cue.test(t.slice(Math.max(0, f.at - 40), f.at)));
  return (near.length ? near : found).map(f => f.s).sort().pop();
}
function parseOffer(text, base) {
  const t = String(text).replace(/\s+/g, ' ').trim(), n = s => Number(String(s).replace(/,/g, '')) || 0, money = '(?:₹|rs\\.?|inr)\\s?([\\d,]+)';
  const g = (re) => { const m = new RegExp(re, 'i').exec(t); return m ? m[1] : ''; };
  const pct = n(g('(\\d{1,2}(?:\\.\\d+)?)\\s?%\\s*(?:instant|off|discount|cash ?back|savings?|extra|flat|additional)') || g('(?:save|get|enjoy|extra|flat|upto|up to)\\s+(\\d{1,2})\\s?%'));
  const max = n(g(`(?:up ?to|max(?:imum)?(?: discount| cash ?back)?(?: of)?|capped at)\\s*${money}`)), min = n(g(`(?:min(?:imum)?\\.?(?: (?:spends?|purchase|order|transaction|cart|value|txn))*(?: of)?|(?:spends?|orders?|purchases?|transactions?|shop(?:ping)?) (?:of|above|over|worth)|above|on a spend of)\\s*:?\\s*${money}`));
  let flat = pct ? 0 : n(g(`(?:flat|get|save|extra|instant)\\s+${money}\\s*(?:off|cash ?back|discount|instant|back)`) || g(`${money}\\s*(?:off|cash ?back|discount|instant discount)`)); if (flat && flat === max && !pct) flat = max;
  const code = (/\b(?:[Cc]ode|CODE|[Cc]oupon|COUPON|[Pp]romo|PROMO)\s*[:\-–]?\s*(?:is\s+)?([A-Z][A-Z0-9]{3,14})\b/.exec(t) || /\b[Uu]se\s+([A-Z]{2,}[0-9A-Z]{2,12})\b/.exec(t) || [])[1] || '';
  const shop = brandsIn(t)[0] || '', till = offerDate(t, base);
  const bank = Object.keys(ISSUER).filter(i => new RegExp('\\b' + ISSUER[i][0].replace(/ (Bank|Card)$/i, '').replace(/ /g, '\\s?') + '\\b', 'i').test(t));
  const what = pct ? `${pct}% off${max ? ` up to ${formatINR(max)}` : ''}` : flat ? `${formatINR(flat)} off` : '';
  return { pct, flat, max: pct ? max : 0, min, code, shop, till, bank, title: what ? what + (shop ? ` at ${shop.replace(/\b\w/g, m => m.toUpperCase())}` : '') : '', ok: !!what };
}

// =====================================================================================================
// THE WALLET ON THE BANKS PAGE
// =====================================================================================================
const wEsc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const wDay = d => { if (!d) return ''; const [y, m, x] = d.split('-'); return `${x ? Number(x) + ' ' : ''}${m ? PFT_MONTHS[Number(m) - 1] + ' ' : ''}${y}`; };
const wLink = (u, t) => u ? `<a href="${wEsc(u)}" target="_blank" rel="noopener noreferrer">${wEsc(t)} ↗</a>` : wEsc(t);
const WL = { cat: 'DINING', shop: '', amount: 1000, card: '', tab: 'fee', q: '', pick: null, forCard: '' };
const daysTo = d => Math.round((new Date(d + 'T00:00:00') - new Date(todayStr() + 'T00:00:00')) / 86400000);

// A drawn card in the bank's colours (no logos or copied card art)
function cardArt(c, k, extra = '') {
  const is = k ? ISSUER[k.i] || [k.i, '#4650B8', '#15183C'] : ['', '#4B5270', '#1A1D30'], s = c && c.id ? cardFeeStatus(c) : null, l4 = c ? last4Of(c.mask) : '';
  const ltf = s ? s.kind === 'ltf' : !!(k && k.ltf);
  return `<span class="wl-art ${k && /SUPER/.test(k.t) ? 'is-metal' : ''}" style="--c1:${is[1]};--c2:${is[2]}">
    <span class="wl-top"><b>${wEsc(k ? is[0] : c.name)}</b>${ltf ? '<em class="wl-ltf">Lifetime free</em>' : ''}</span>
    <span class="wl-chip" aria-hidden="true"></span>
    <span class="wl-name">${wEsc(k ? shortCardName(k) : c.id && catWait(c) ? ' ' : 'Which card is this?')}</span>
    <span class="wl-bot"><span>${l4 ? '•••• ' + l4 : '&nbsp;'}</span><i>${wEsc(k ? ({ MASTERCARD: 'Mastercard', VISA: 'VISA', RUPAY: 'RuPay', AMEX: 'AMEX', DINERS: 'Diners' }[k.nw] || k.nw) : '')}</i></span>${extra}</span>`;
}
// One line under each card: the most useful thing to know about it now
function cardHint(c) {
  const k = catOf(c); if (!k) return catWait(c) ? ['', 'Opening the card list…'] : ['ask', 'Tap to choose your card'];
  const s = cardFeeStatus(c), o = liveOffers(c).filter(x => x.till && daysTo(x.till) <= 3)[0];
  if (o) return ['due', `Offer ends ${daysTo(o.till) <= 0 ? 'today' : daysTo(o.till) === 1 ? 'tomorrow' : 'in ' + daysTo(o.till) + ' days'}`];
  if (!s) return ['', 'Fee not published'];
  if (s.kind === 'ltf') return ['ok', 'No annual fee'];
  if (s.kind === 'nomonth') return ['ask', 'Add the date you got it'];
  if (!(s.fee > 0)) return ['ok', 'No annual fee listed'];
  if (s.kind === 'fixed') return ['', `${formatINR(s.fee)} fee every ${PFT_MONTHS[Number(s.renewYm.slice(5)) - 1]}`];
  if (s.waived) return ['ok', 'Annual fee waived'];
  if (s.maybeWaived) return ['due', 'Fee waiver not certain'];
  return [s.onTrack ? 'due' : 'bad', `${formatINR(s.left)} more to waive the fee`];
}
// Front page: only changes that cost or earn you something (all of them are inside the card)
const newsMatters = x => !!x.big || ['reward', 'redemption', 'lounge', 'milestone', 'benefit', 'transfer'].includes(x.t) || (x.t === 'fee' && /annual|waiver|waived|renewal|foreign|forex|markup|surcharge|rent|wallet|utilit/i.test(x.ti));
function renderWallet() {
  byCard = null; const box = document.getElementById('walletBody'); if (!box) return;
  const cards = creditCards.filter(c => !c.hidden), known = cards.filter(c => catOf(c)), from = addDaysStr(todayStr(), -364);
  let ltf = 0, risk = 0, val = 0; known.forEach(c => { const s = cardFeeStatus(c), r = cardRewards(c, from, todayStr()); if (s && s.kind === 'ltf') ltf++; else if (s && s.fee > 0 && !s.waived) risk += s.fee; if (r) val += r.val; });
  document.getElementById('walletHeading').textContent = `My cards${cards.length ? ` (${cards.length})` : ''}`;
  if (!cards.length) { box.innerHTML = `<div class="wl-empty">${cardArt({ name: '' }, { i: 'HDFC', n: 'Your first card', nw: 'VISA', t: '', k: '', ltf: 0, r: [] })}<div><h3>Add your cards by name</h3><p>The fee, the spending that waives it, reward rates and lounge visits fill themselves in. No card number needed.</p><button class="btn-blue" onclick="openAddCard()">Add a card</button></div></div>`; return; }
  const lock = PftVault.isOpen() && !PftVault.hasLock() ? `<div class="wl-note"><span>🔒 <b>Protect this app with a PIN or fingerprint.</b> It takes a few seconds.</span><button onclick="PftLock.openSettings()">Set it up</button></div>` : '';
  const soon = known.flatMap(c => CardCat.changesFor(c.catKey).filter(newsMatters).filter(x => (x.d.length === 7 ? x.d + '-28' : x.d) >= addDaysStr(todayStr(), -30)).map(x => ({ c, x }))).sort((a, b) => a.x.d < b.x.d ? -1 : 1);
  const news = soon.slice(0, 3).map(({ c, x }) => `<button class="wl-news ${x.g < 0 ? 'bad' : x.g > 0 ? 'ok' : ''}" onclick="openCardSheet('${c.id}','news')"><b>${wEsc(shortCardName(catOf(c)))}</b><span>${wEsc(x.ti)}</span><i>${x.d > todayStr() ? 'from ' : ''}${wDay(x.d)}</i></button>`).join('');
  box.innerHTML = `${lock}
    <div class="wl-rail" role="list" aria-label="Your cards">${cards.map(c => { const [cls, t] = cardHint(c); return `<div role="listitem"><button class="wl-card" ${catWait(c) ? 'disabled' : `onclick="${catOf(c) ? `openCardSheet('${c.id}')` : `openAddCard('${c.id}')`}"`}>${cardArt(c, catOf(c))}<span class="wl-hint ${cls}">${wEsc(t)}</span></button></div>`; }).join('')}
      <div role="listitem"><button class="wl-card wl-plus" onclick="openAddCard()"><span class="wl-art"><span>+</span>Add a card</span><span class="wl-hint">Pick it by name</span></button></div></div>
    ${known.length ? `<dl class="wl-sum"><div><dt>Lifetime free</dt><dd>${ltf} of ${cards.length}</dd></div><div><dt>Annual fees not yet waived</dt><dd class="${risk ? 'bad' : 'ok'}">${formatINR(risk)}</dd></div><div><dt>Rewards earned, last 12 months <small>(estimate)</small></dt><dd class="ok">${formatINR(val)}</dd></div></dl>
    ${news ? `<div class="wl-newsbox"><h3>Changes to your cards</h3>${news}${soon.length > 3 ? `<p>${soon.length - 3} more inside the cards.</p>` : ''}</div>` : ''}
    <div class="wl-best"><h3>Which card should I use?</h3>
      <div class="wl-chips" role="group" aria-label="What are you paying for">${['DINING', 'GROCERY', 'ONLINE_SHOPPING', 'TRAVEL', 'FUEL', 'UTILITY_BILLS', 'INSURANCE', 'RENT', 'DEFAULT'].map(x => `<button aria-pressed="${WL.cat === x}" onclick="wBest('cat','${x}')">${RICON[x]} ${RCAT[x]}</button>`).join('')}</div>
      <div class="wl-ask"><label for="wlShop">Shop or app <small>(optional)</small></label><input id="wlShop" type="text" value="${wEsc(WL.shop)}" placeholder="e.g. Swiggy, Amazon, Myntra" onchange="wBest('shop',this.value)" /><label for="wlAmt">Amount (₹)</label><input id="wlAmt" type="number" min="1" step="100" inputmode="numeric" value="${WL.amount}" onchange="wBest('amount',this.value)" /></div>
      <div id="wlBestList">${bestHtml()}</div></div>` : ''}
    <p class="wl-src">Card facts: ${wLink('https://cardadvisor.in/data', 'CardAdvisor')} (CC BY 4.0), list of ${wDay(CardCat.asOf())}. CardAdvisor is not a bank, so check a big decision with your bank.</p>`;
}
function wBest(what, v) {
  if (what === 'cat') { WL.cat = v; document.querySelectorAll('.wl-best .wl-chips button').forEach(b => b.setAttribute('aria-pressed', String(b.getAttribute('onclick').includes(`'${v}'`)))); }
  else if (what === 'shop') WL.shop = String(v).trim(); else WL.amount = Math.max(1, Number(v) || 1000);
  document.getElementById('wlBestList').innerHTML = bestHtml();
}
function bestHtml() {
  const L = bestCards({ cat: WL.cat, sub: '', brands: brandsIn(WL.shop) }, WL.amount); if (!L.length) return '';
  return `<ol class="wl-rank">${L.slice(0, 4).map((x, i) => `<li class="${i === 0 && x.val > 0 ? 'top' : ''}"><button onclick="openCardSheet('${x.c.id}','rates')"><span class="wl-dot" style="--c1:${(ISSUER[x.k.i] || [0, '#4650B8'])[1]}"></span><span class="wl-r1"><b>${wEsc(shortCardName(x.k))}</b><small>${wEsc(bankOf(x.k))}</small></span><span class="wl-r2"><b>${x.val > 0 ? 'about ' + formatINR(x.val, x.val < 10 && x.val % 1 > .05 ? 1 : 0) : 'nothing'}</b><small>${x.full ? 'this month’s limit is used up' : x.rate ? `${+x.rate.toFixed(2)}% back${x.cap ? `, up to ${formatINR(x.cap)} a month` : ''}` : 'no rewards on this'}</small></span></button>
    ${x.offers.map(o => `<p class="ok">🎟️ ${wEsc(o.title)}${o.code ? ` · code ${wEsc(o.code)}` : ''}${o.till ? ` · till ${wDay(o.till)}` : ''}</p>`).join('')}${x.left > 0 ? `<p>Also counts towards waiving its fee (${formatINR(x.left)} to go).</p>` : ''}${x.tip ? `<p>${+x.tip[2].toFixed(1)}% instead through: ${wEsc(x.tip[5])}</p>` : ''}</li>`).join('')}</ol>`;
}

// =====================================================================================================
// ADD A CARD: type its name, tap it, done
// =====================================================================================================
async function openAddCard(forId) {
  await CardCat.load(); WL.forCard = forId || ''; WL.pick = null;
  const c = forId && creditCards.find(x => x.id === forId); WL.q = '';
  document.getElementById('addCardTitle').textContent = c ? `Which card is “${c.name}”?` : 'Add a card'; addCardView(); openModal('addCardModal'); setTimeout(() => { const i = document.getElementById('acq'); if (i) i.focus(); }, 80);
}
function addCardView() {
  const box = document.getElementById('addCardBody'), c = WL.forCard && creditCards.find(x => x.id === WL.forCard);
  if (!CardCat.ready()) { box.innerHTML = `<p class="wl-p">The card list could not be opened. Check your internet connection and try again, or <button class="wl-a" onclick="addCardByHand()">add the card by hand</button>.</p>`; return; }
  if (!WL.pick) {
    box.innerHTML = `<label for="acq" class="wl-lab">Bank and card name</label><input id="acq" class="wl-in" type="search" autocomplete="off" placeholder="e.g. HDFC Millennia" oninput="WL.q=this.value;addCardList()" value="${wEsc(WL.q)}" />
      <div id="acList" class="wl-found" aria-live="polite"></div><button class="wl-a" onclick="addCardByHand()">My card is not in the list</button>`; addCardList(); return;
  }
  const k = WL.pick, own = k.ltf;
  box.innerHTML = `<div class="wl-pick">${cardArt(c || { name: '', mask: '' }, k)}</div>
    <ul class="wl-got"><li>✓ ${feeText(k)}</li><li>✓ ${wEsc(topRates(k))}</li>${k.lg ? `<li>✓ ${wEsc(loungeText(k.lg))}</li>` : ''}</ul>
    <form onsubmit="addCardSave(event)" autocomplete="off">
      ${own || !k.af ? '' : `<label class="wl-check"><input type="checkbox" id="acLtf" onchange="document.getElementById('acOpenBox').classList.toggle('hidden',this.checked)" ${c && c.ltfYou ? 'checked' : ''} /> The bank gave me this card lifetime free</label>`}
      <div id="acOpenBox" class="${own || !k.af ? 'hidden' : ''}"><label for="acOpen" class="wl-lab">When did you get it? <small>${k.fw ? 'Needed to track the fee waiver' : 'Shows when the fee is due'}</small></label><input id="acOpen" class="wl-in" type="date" max="${todayStr()}" value="${wEsc((c && c.openedOn) || '')}" /></div>
      <label for="acLast4" class="wl-lab">Last 4 digits <small>Optional. Matches your bank’s emails to this card</small></label><input id="acLast4" class="wl-in" type="text" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="1234" value="${c ? last4Of(c.mask) : ''}" />
      <p class="wl-safe">🔒 Never enter the full number, expiry date or CVV. This app does not need them and does not keep them.</p>
      <div class="wl-two"><button type="button" class="btn-ghost" onclick="WL.pick=null;addCardView()">Back</button><button class="btn-blue">${c ? 'Save' : 'Add to my wallet'}</button></div></form>`;
}
function addCardList() {
  const c = WL.forCard && creditCards.find(x => x.id === WL.forCard), q = WL.q.trim(), L = q ? findCards(q) : c ? guessCard(c) : [];
  document.getElementById('acList').innerHTML = L.length ? (q ? '' : '<p class="wl-p">Is it one of these?</p>') + L.map(k => `<button onclick="WL.pick=CardCat.get('${k.k}');addCardView()"><span class="wl-dot" style="--c1:${(ISSUER[k.i] || [0, '#4650B8'])[1]}"></span><span><b>${wEsc(k.n)}</b><small>${feeText(k)}</small></span></button>`).join('')
    : q ? '<p class="wl-p">No card with that name. Try fewer words, such as only the bank.</p>' : `<div class="wl-chips">${['HDFC', 'ICICI', 'SBI', 'AXIS', 'HSBC', 'KOTAK', 'IDFC', 'AMEX', 'AU', 'RBL', 'INDUSIND', 'YES'].map(i => `<button onclick="document.getElementById('acq').value=WL.q='${ISSUER[i][0]}';addCardList()">${ISSUER[i][0]}</button>`).join('')}</div>`;
}
function addCardByHand() { closeModal('addCardModal'); if (WL.forCard) openEditBankOrCardModal('CARD', WL.forCard); else openAddCreditCardModal(true); }
function addCardSave(e) {
  e.preventDefault(); const k = WL.pick, get = id => { const x = document.getElementById(id); return x ? x : { value: '', checked: false }; };
  let c = WL.forCard && creditCards.find(x => x.id === WL.forCard); const isNew = !c, d4 = last4Mask(get('acLast4').value, isNew ? 'XX0000' : c.mask);
  if (isNew) { c = { id: 'CARD_' + Date.now(), name: k.n.replace(/ Credit Card$/i, ''), shortTag: shortCardName(k).split(' ')[0], mask: d4, dueDay: '15th of month', prevBill: 0, totalTxns: 0, baseTotalTxns: 0, remainingDue: 0, baseRemainingDue: 0, entries: 0, notes: '', hidden: false, cycleFrom: 0, cycleTo: 0 }; creditCards.push(c); setCardAnchor(c, 0, 0); }
  else c.mask = d4;
  if (c.catKey !== k.k) { delete c.waiverEx; delete c.points; delete c.catCopy; } c.catKey = k.k;
  if (get('acLtf').checked) c.ltfYou = true; else delete c.ltfYou;
  const on = get('acOpen').value; if (/^\d{4}-\d{2}-\d{2}$/.test(on) && on <= todayStr()) c.openedOn = on;
  walletFee(c); const s = document.getElementById('ledgerAccFilter'); if (s) delete s.dataset.init;
  closeModal('addCardModal'); reconcileBalancesWithLedger(); renderGlobalTopKpis(); renderBanksTab(); scheduleSave();
  notify(isNew ? `${c.name} added` : `${c.name} matched`); openCardSheet(c.id);
}
const feeText = k => k.ltf ? 'Lifetime free' : k.af == null ? 'Annual fee not published' : !k.af ? 'No annual fee listed' : `Annual fee ${formatINR(k.af)} + GST${k.fw ? `, waived at ${formatINR(k.fw)} spent in a year` : ', no spending waiver'}`;
function topRates(k) { const d = k.r.find(r => r[0] === 'DEFAULT' && !r[5]), best = k.r.filter(r => r[0] !== 'DEFAULT').sort((a, b) => b[2] - a[2])[0]; return [best && (!d || best[2] > d[2]) ? `${+best[2].toFixed(2)}% on ${best[5] && best[5].length < 40 ? best[5] : RCAT[best[0]].toLowerCase()}` : '', d ? `${+d[2].toFixed(2)}% on everything else` : ''].filter(Boolean).join(', ') || 'Reward rates not published'; }
function loungeText(l) { if (l.m) return 'Lounge membership only: each visit is charged'; const v = (n, w) => n === -1 ? `unlimited ${w}` : n ? `${n} ${w}` : ''; const s = [v(l.d, 'in India'), v(l.i, 'abroad'), v(l.r, 'railway')].filter(Boolean).join(', '); return s ? `Lounge visits a year: ${s}` : 'Lounge access (number of visits not published)'; }

// =====================================================================================================
// ONE CARD: fee, rewards, offers, changes
// =====================================================================================================
function openCardSheet(id, tab) { WL.card = id; WL.tab = tab || 'fee'; cardSheetView(); openModal('cardSheetModal'); const b = document.getElementById('cardSheetScroll'); if (b) b.scrollTop = 0; }
function cardSheetView() {
  const c = creditCards.find(x => x.id === WL.card), k = c && catOf(c); if (!c || !k) return;
  document.getElementById('cardSheetTitle').textContent = c.name;
  const tabs = [['fee', 'Fee'], ['rates', 'Rewards'], ['offers', 'Offers'], ['news', 'Changes']], n = CardCat.changesFor(k.k).filter(newsMatters).filter(x => x.d >= addDaysStr(todayStr(), -30)).length;
  document.getElementById('cardSheetBody').innerHTML = `<div class="wl-pick">${cardArt(c, k)}</div>
    <div class="wl-tabs" role="tablist">${tabs.map(([t, l]) => `<button role="tab" aria-selected="${WL.tab === t}" onclick="WL.tab='${t}';cardSheetView()">${l}${t === 'news' && n ? ` <i>${n}</i>` : ''}</button>`).join('')}</div>
    <div role="tabpanel" class="wl-panel">${{ fee: sheetFee, rates: sheetRates, offers: sheetOffers, news: sheetNews }[WL.tab](c, k)}</div>`;
}
const wRow = (a, b, cls = '') => `<div class="wl-row ${cls}"><span>${a}</span><b>${b}</b></div>`;
function sheetFee(c, k) {
  const s = cardFeeStatus(c); let h = '';
  if (!s) h = '<p class="wl-p">The annual fee of this card is not published.</p>';
  else if (s.kind === 'ltf') h = `<div class="wl-big ok"><b>Lifetime free</b><span>${c.ltfYou ? 'Because you said the bank gave it to you free. The normal terms: ' + feeText(k) + '.' : 'No annual fee, whatever you spend.'}</span></div>`;
  else if (s.kind === 'nomonth') h = `<div class="wl-big"><b>${formatINR(s.fee)}</b><span>a year with GST${s.need ? `, waived when you spend ${formatINR(s.need)} in a card year` : ''}. Add the date you got the card to track it.</span></div>`;
  else if (!(s.fee > 0)) h = '<div class="wl-big ok"><b>No annual fee listed</b><span>Your bank may still charge one, so check your first statement.</span></div>';
  else if (s.kind === 'fixed') h = `<div class="wl-big"><b>${formatINR(s.fee)}</b><span>with GST, charged every ${PFT_MONTHS[Number(s.renewYm.slice(5)) - 1]}. No amount of spending waives it.</span></div>`;
  else {
    const w = s.w, pct = Math.min(100, w.sure / s.need * 100), pm = Math.min(100 - pct, w.maybe / s.need * 100), names = o => Object.entries(o).filter(([, v]) => v > .5).sort((a, b) => b[1] - a[1]).map(([x, v]) => `${SPEND[x]} ${formatINR(v)}`).join(' · ');
    h = `<div class="wl-big ${s.waived ? 'ok' : s.maybeWaived || s.onTrack ? 'due' : 'bad'}"><b>${s.waived ? 'Fee waived' : s.maybeWaived ? 'Probably waived' : formatINR(s.left) + ' to go'}</b><span>${s.waived ? `You passed ${formatINR(s.need)}, so the ${formatINR(s.fee)} fee of ${ymLabel(s.renewYm)} should not be charged.` : s.maybeWaived ? `You are past ${formatINR(s.need)} only if your bank counts the spending marked “not sure” below. Spend ${formatINR(s.left)} more to be certain.` : `Spend it by ${wDay(s.endDate)} to avoid the ${formatINR(s.fee)} fee. Finish a week early, because banks go by the date a payment is posted.`}</span>
      <span class="wl-bar" role="img" aria-label="${Math.round(pct)}% of the spending needed"><i style="width:${pct}%"></i><i class="maybe" style="width:${pm}%"></i></span></div>
      ${wRow('Counts for certain', `${formatINR(w.sure)} of ${formatINR(s.need)}`)}${w.maybe ? wRow(`Not sure it counts<small>${names(w.kinds.maybe)}</small>`, formatINR(w.maybe), 'due') : ''}${w.out ? wRow(`Does not count<small>${names(w.kinds.out)}</small>`, formatINR(w.out), 'bad') : ''}
      ${wRow('Card year', `${wDay(s.startDate)} to ${wDay(s.endDate)}`)}
      <h4>What your bank leaves out</h4><p class="wl-p">${w.rule ? (w.rule.you ? 'Set by you.' : `From ${wLink(w.rule.src, w.rule.by)}, read on ${wDay(w.rule.on)}.${w.rule.from > todayStr() ? ` It starts on ${wDay(w.rule.from)}; until then these still count.` : ''}`) : 'No published list was found for this card, so spending that banks often leave out is marked “not sure”. If your bank tells you, tap what it leaves out.'}</p>
      <div class="wl-chips" role="group" aria-label="Spending the bank leaves out">${SPEND_RISKY.concat('rail').map(x => `<button aria-pressed="${!!(w.rule && w.rule.ex.includes(x))}" onclick="wRule('${x}')">${SPEND[x]}</button>`).join('')}</div>${w.rule && w.rule.you ? `<button class="wl-a" onclick="wRule('')">Go back to the bank’s published rule</button>` : ''}`;
  }
  const mine = c.fee && c.fee.type && c.fee.src !== 'cat', differs = mine && c.fee.type !== 'ltf' && k.af != null && (Number(c.fee.amount) !== k.af || (Number(c.fee.waiveAt) || 0) !== k.fw);
  if (mine) h += `<p class="wl-p">${differs ? `You entered this fee yourself. The card list says: ${feeText(k)}.` : 'You entered this fee yourself.'} <button class="wl-a" onclick="wUseList()">Use the card list instead</button></p>`;
  if (!k.ltf && k.af) h += `<h4>About your card</h4><label for="wsOpen" class="wl-lab">Date you got it</label><input id="wsOpen" class="wl-in" type="date" max="${todayStr()}" value="${wEsc(c.openedOn || '')}" onchange="wSet('openedOn',this.value)" /><label class="wl-check"><input type="checkbox" ${c.ltfYou ? 'checked' : ''} onchange="wSet('ltfYou',this.checked)" /> The bank gave me this card lifetime free</label>`;
  if (s && s.last && !s.last.waived) h += `<p class="wl-p">The card year that ended on ${wDay(s.last.end)} fell short, so its fee may be on your next bill.</p>`;
  const ck = feeChecked(k); h += `<p class="wl-src">${ck ? `✓ Fee and waiver agree with ${wLink(ck.src, ck.by)}, checked on ${wDay(ck.on)}.` : 'This fee has not been compared with the bank’s own document.'}</p>`;
  return h + `<h4>Other charges</h4>${k.jf ? wRow('Joining fee', formatINR(k.jf) + ' + GST') : ''}${k.fx != null ? wRow('Spending in another currency', `${k.fx}% + GST`) : ''}${k.apr != null ? wRow('Interest if you pay late', `${k.apr}% a month`) : ''}<p class="wl-src">Card facts from ${wLink('https://cardadvisor.in/cards/' + k.k, 'CardAdvisor')}, last changed ${wDay(k.lv)}.${k.gone ? ' It is no longer in the list, so these are the last known facts: check them with your bank.' : ''} <button class="wl-a" onclick="closeModal('cardSheetModal');openAddCard('${c.id}')">This is not my card</button></p>`;
}
function wRule(x) {
  const c = creditCards.find(y => y.id === WL.card); if (!x) delete c.waiverEx;
  else { const now = new Set((waiverRule(c) || { ex: [] }).ex); now.has(x) ? now.delete(x) : now.add(x); c.waiverEx = [...now]; }
  scheduleSave(); cardSheetView(); renderBanksTab();
}
function wUseList() { const c = creditCards.find(y => y.id === WL.card); delete c.fee; walletFee(c); scheduleSave(); cardSheetView(); renderBanksTab(); }
function wSet(f, v) {
  const c = creditCards.find(y => y.id === WL.card);
  if (f === 'openedOn') { if (/^\d{4}-\d{2}-\d{2}$/.test(v) && v <= todayStr()) c.openedOn = v; else if (!v) delete c.openedOn; else { notify('Choose a date up to today.', 'error'); return; } } else if (v) c[f] = v; else delete c[f];
  if (c.fee && c.fee.src !== 'cat' && f === 'ltfYou') delete c.fee;
  walletFee(c); scheduleSave(); cardSheetView(); renderBanksTab();
}
function sheetRates(c, k) {
  const from = addDaysStr(todayStr(), -364), r = cardRewards(c, from, todayStr()), p = pointsNow(c), u = rewardUnit(k), pv = pointPaisa(k), paid = creditedRewards(c, from, todayStr()), cash = u === 'cashback';
  const rows = r.rows.map(x => `<tr><td>${RICON[x.cat] || '💳'} ${RCAT[x.cat] || x.cat}${x.row && x.row[5] ? `<small>${wEsc(x.row[5].slice(0, 70))}</small>` : ''}</td><td>${formatINR(x.spend)}</td><td>${x.row ? formatINR(x.val) : 'none'}</td></tr>`).join('');
  const all = k.r.slice().sort((a, b) => b[2] - a[2]).map(x => `<tr><td>${RICON[x[0]] || '💳'} ${RCAT[x[0]] || wEsc(x[0])}${x[5] ? `<small>${wEsc(x[5])}</small>` : ''}</td><td>${+x[2].toFixed(2)}%</td><td>${x[3] ? formatINR(x[3]) : 'no limit listed'}</td></tr>`).join('');
  return `<div class="wl-big ok"><b>${r.spend > 0 ? rewardText(k, r) : 'Nothing yet'}</b><span>${r.spend > 0 ? `Estimated from ${formatINR(r.spend)} spent on this card in the last 12 months.` : 'Rewards show here once this card has spending in your ledger.'}${r.lost > 1 ? ` Another ${formatINR(r.lost)} was lost to monthly limits.` : ''}${paid > 0 ? ` Your ledger shows ${formatINR(paid)} actually credited.` : ''}</span></div>
    ${rows ? `<table class="wl-table"><thead><tr><th>Spent on</th><th>Spent</th><th>Earned</th></tr></thead><tbody>${rows}</tbody></table>` : ''}
    <h4>${cash ? 'Cashback' : k.pg && k.pg.length < 34 ? wEsc(k.pg) : u === 'miles' ? 'Miles' : 'Points'} balance</h4>
    ${p ? `<p class="wl-p"><b>${cash ? formatINR(p.n) : num0(p.n) + ' ' + u}</b>${cash ? '' : `, worth about ${formatINR(p.val)}`}. That is ${cash ? formatINR(c.points.bal) : num0(c.points.bal)} on ${wDay(c.points.date)} plus an estimated ${cash ? formatINR(p.since) : num0(p.since)} since.</p>` : `<p class="wl-p">Banks do not share your balance with apps. Copy it once from a statement and the app keeps counting from there.</p>`}
    <div class="wl-ask"><label for="wsBal">Balance on your statement</label><input id="wsBal" type="number" min="0" inputmode="numeric" value="${c.points ? c.points.bal : ''}" /><label for="wsBalOn">Statement date</label><input id="wsBalOn" type="date" max="${todayStr()}" value="${wEsc(c.points ? c.points.date : todayStr())}" /><button class="btn-ghost" onclick="wPoints()">Save balance</button></div>
    <h4>What this card pays</h4><table class="wl-table"><thead><tr><th>Spending</th><th>Back</th><th>Monthly limit</th></tr></thead><tbody>${all || '<tr><td colspan="3">Not published</td></tr>'}</tbody></table>
    <p class="wl-src">${pv ? `One ${u === 'miles' ? 'mile' : 'point'} is taken as ${pv >= 100 ? formatINR(pv / 100, 2) : pv + ' paise'}; it depends on how you use it. ` : ''}The estimate stays on the low side: nothing is assumed for rent, fuel, wallet loads, EMI or gift cards unless the card list gives a rate.</p>`;
}
function wPoints() { const c = creditCards.find(y => y.id === WL.card), b = document.getElementById('wsBal').value, d = document.getElementById('wsBalOn').value; if (b === '' || !(Number(b) >= 0) || !d || d > todayStr()) { notify('Enter the balance and a statement date up to today.', 'error'); return; } c.points = { bal: Number(b), date: d }; scheduleSave(); cardSheetView(); notify('Balance saved'); }
function sheetOffers(c, k) {
  const L = liveOffers(c).sort((a, b) => (a.till || '9') < (b.till || '9') ? -1 : 1), old = (c.offers || []).length - L.length;
  const always = k.r.filter(r => r[0] !== 'DEFAULT' && r[2] > ((k.r.find(x => x[0] === 'DEFAULT') || [0, 0, 0])[2])).sort((a, b) => b[2] - a[2]).map(r => `<li>${RICON[r[0]] || '💳'} <span><b>${+r[2].toFixed(2)}% back</b> on ${wEsc(r[5] || RCAT[r[0]].toLowerCase())}${r[3] ? `, up to ${formatINR(r[3])} a month` : ''}</span></li>`)
    .concat(k.lg ? [`<li>🛋️ <span><b>${wEsc(loungeText(k.lg))}</b>${k.lg.g ? `. Needs ${k.lg.ga ? formatINR(k.lg.ga) + ' of ' : ''}spending first${k.lg.gw ? ` (${wEsc(k.lg.gw.replace(/-/g, ' '))})` : ''}` : ''}${k.lg.dq ? `. At most ${k.lg.dq} in India per quarter` : ''}</span></li>`] : [])
    .concat(k.p.filter(p => p !== 'LOUNGE_ACCESS').map(p => `<li>⭐ <span>${wEsc(PERK[p] || p.toLowerCase().replace(/_/g, ' '))}</span></li>`));
  return `<h4>Limited-time offers</h4>${L.length ? `<ul class="wl-offers">${L.map(o => `<li><div><b>${wEsc(o.title)}</b><span>${[o.min ? `on ${formatINR(o.min)} or more` : '', o.code ? `code ${wEsc(o.code)}` : ''].filter(Boolean).join(' · ')}</span></div><i class="${o.till && daysTo(o.till) <= 3 ? 'bad' : ''}">${o.till ? (daysTo(o.till) === 0 ? 'ends today' : 'till ' + wDay(o.till)) : 'no end date'}</i><button aria-label="Remove ${wEsc(o.title)}" onclick="wDelOffer('${wEsc(o.id)}')">✕</button></li>`).join('')}</ul>` : '<p class="wl-p">None saved for this card.</p>'}${old > 0 ? `<p class="wl-src">${old} ended and ${old === 1 ? 'is' : 'are'} hidden.</p>` : ''}
    <label for="wsOffer" class="wl-lab">Add one: paste the bank’s SMS, email or WhatsApp text</label><textarea id="wsOffer" class="wl-in" rows="3" placeholder="10% instant discount up to ₹1,500 on Myntra, min spend ₹5,000. Valid till 31 Dec. Code HDFC10" oninput="wOfferSee()"></textarea><div id="wsOfferSee" aria-live="polite"></div>
    ${gmAvailable() && (ISSUER[k.i] || [])[3] ? `<button class="btn-ghost wl-wide" id="wsGm" onclick="wOfferMail()">Look for ${wEsc(bankOf(k))} offers in my Gmail</button><div id="wsGmList"></div>` : ''}
    <h4>Always on with this card</h4><ul class="wl-always">${always.join('') || '<li>Nothing beyond the normal reward rate.</li>'}</ul>`;
}
function wOfferSee() {
  const o = parseOffer(document.getElementById('wsOffer').value), b = document.getElementById('wsOfferSee'), c = creditCards.find(y => y.id === WL.card), k = catOf(c); if (!document.getElementById('wsOffer').value.trim()) { b.innerHTML = ''; return; }
  b.innerHTML = !o.ok ? '<p class="wl-p">No discount found in this text yet. It needs something like “10% off” or “₹500 cashback”.</p>'
    : `<div class="wl-read"><b>${wEsc(o.title)}</b><span>${[o.min ? 'on ' + formatINR(o.min) + ' or more' : 'no minimum found', o.till ? 'till ' + wDay(o.till) : 'no end date found', o.code ? 'code ' + wEsc(o.code) : ''].filter(Boolean).join(' · ')}</span>${o.till && o.till < todayStr() ? '<span class="bad">This offer has ended.</span>' : ''}${o.bank.length && !o.bank.includes(k.i) ? `<span class="bad">The text names ${wEsc(ISSUER[o.bank[0]][0])}, not ${wEsc(bankOf(k))}.</span>` : ''}<label for="wsTill">End date</label><input id="wsTill" type="date" min="${todayStr()}" value="${o.till}" /><button class="btn-blue" onclick="wAddOffer()">Save this offer</button></div>`;
}
function saveOffer(c, o, src) { const L = Array.isArray(c.offers) ? c.offers : (c.offers = []); if (L.some(x => x.title === o.title && x.till === o.till && x.code === o.code)) return false; L.push({ id: 'O' + Date.now() + Math.floor(Math.random() * 1000), title: pftCleanText(o.title), shop: o.shop, pct: o.pct, flat: o.flat, max: o.max, min: o.min, code: o.code, till: o.till, src, added: todayStr() }); return true; }
function wAddOffer() { const c = creditCards.find(y => y.id === WL.card), o = parseOffer(document.getElementById('wsOffer').value), t = document.getElementById('wsTill').value; if (t && t < todayStr()) { notify('This offer has already ended.', 'error'); return; } o.till = t; notify(saveOffer(c, o, 'you') ? 'Offer saved' : 'You already have this offer', 'info'); scheduleSave(); cardSheetView(); renderBanksTab(); }
function wDelOffer(id) { const c = creditCards.find(y => y.id === WL.card), i = c.offers.findIndex(o => o.id === id); if (i < 0) return; const [o] = c.offers.splice(i, 1); scheduleSave(); cardSheetView(); renderBanksTab(); notify('Offer removed', 'info', { actionLabel: 'Undo', onAction: () => { c.offers.splice(i, 0, o); scheduleSave(); cardSheetView(); renderBanksTab(); } }); }

// Offer emails from the bank itself: the sender's address must be the bank's and Gmail must have verified it. You choose what to keep.
let wMail = [];
async function wOfferMail() {
  const c = creditCards.find(y => y.id === WL.card), k = catOf(c), btn = document.getElementById('wsGm'), out = document.getElementById('wsGmList'), doms = ISSUER[k.i][3].split(' ');
  if (!pftAuth.gmailOk || !pftTokenValid()) { gmConnect(); return; }
  btn.disabled = true; btn.textContent = 'Reading offer emails…';
  try {
    const q = `newer_than:45d from:(${doms.join(' OR ')}) (offer OR discount OR cashback OR off) -subject:(OTP OR statement OR debited OR credited)`, r = await gmApi(`/messages?maxResults=40&q=${encodeURIComponent(q)}`), ids = (r.messages || []).map(x => x.id), msgs = []; let i = 0;
    await Promise.all(Array.from({ length: 5 }, async () => { while (i < ids.length) { const id = ids[i++]; try { msgs.push(await gmApi(`/messages/${id}?format=full`)); } catch (e) { if (e.auth) throw e; } } }));
    wMail = []; msgs.forEach(m => {
      const H = n => ((m.payload && m.payload.headers) || []).filter(x => x.name.toLowerCase() === n).map(x => x.value).join(' '), from = ((/<([^>]+)>/.exec(H('from')) || [0, H('from')])[1] || '').trim().toLowerCase(), dom = from.split('@')[1] || '';
      if (!doms.some(d => dom === d || dom.endsWith('.' + d)) || !/\b(dmarc|dkim)=pass/i.test(H('authentication-results'))) return;
      const base = new Date(Number(m.internalDate)).toISOString().slice(0, 10), o = parseOffer(H('subject') + '. ' + gmBodyText(m.payload).slice(0, 6000), base); if (!o.ok || !o.till || o.till < todayStr()) return;
      if (!wMail.some(x => x.o.title === o.title && x.o.till === o.till)) wMail.push({ o, s: H('subject') });
    });
    out.innerHTML = wMail.length ? `<ul class="wl-offers">${wMail.map((x, n) => `<li><div><b>${wEsc(x.o.title)}</b><span>${[x.o.min ? 'on ' + formatINR(x.o.min) + ' or more' : '', 'till ' + wDay(x.o.till), x.o.code ? 'code ' + wEsc(x.o.code) : ''].filter(Boolean).join(' · ')}</span><small>Email: ${wEsc(x.s.slice(0, 90))}</small></div><button class="wl-keep" onclick="wKeepMail(${n},this)">Keep</button></li>`).join('')}</ul><p class="wl-src">Read by the app from the email text, so check the email before you rely on one.</p>` : '<p class="wl-p">No current offers found in the last 45 days of emails.</p>';
  } catch (e) { if (e.message === 'GMAIL_SCOPE') gmConnect(); else out.innerHTML = '<p class="wl-p">Gmail could not be read. Try again.</p>'; }
  finally { btn.disabled = false; btn.textContent = `Look for ${bankOf(k)} offers in my Gmail`; }
}
function wKeepMail(n, b) { const c = creditCards.find(y => y.id === WL.card); saveOffer(c, wMail[n].o, 'gmail'); scheduleSave(); b.disabled = true; b.textContent = 'Kept'; renderBanksTab(); }
function sheetNews(c, k) {
  const L = CardCat.changesFor(k.k), t = todayStr(); if (!L.length) return `<p class="wl-p">No change to this card is recorded in the last few months.</p>`;
  return `<ol class="wl-time">${L.map(x => `<li class="${x.g < 0 ? 'bad' : x.g > 0 ? 'ok' : ''}"><i>${x.d > t ? 'From ' : ''}${wDay(x.d)}${x.d > t ? ' · coming' : ''}</i><b>${wEsc(x.ti)}</b>${x.b || x.a ? `<span>${x.b ? `Before: ${wEsc(x.b)}<br>` : ''}${x.a ? `Now: ${wEsc(x.a)}` : ''}</span>` : ''}${x.u ? wLink(x.u, 'Bank’s document') : '<small>No bank document published</small>'}</li>`).join('')}</ol><p class="wl-src">Recorded by ${wLink('https://cardadvisor.in/cards/' + k.k, 'CardAdvisor')}${CardCat.asOf() ? ', list of ' + wDay(CardCat.asOf()) : ''}.</p>`;
}

// ---------- start ----------
async function walletStart() { await CardCat.load(); walletSyncFees(false); if (activeTab === 'banks') renderBanksTab(); setTimeout(() => CardCat.refresh(false), 4000); }
