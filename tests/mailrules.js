// "Emails to always read": your own senders / subjects, against a made-up Gmail.
const { open } = require('./harness');
module.exports = async ok => {
  const a = await open(), p = a.page, eq = (x, y, m) => ok(JSON.stringify(x) === JSON.stringify(y), m, JSON.stringify(x));
  await p.evaluate(() => {
    const M = window.MAIL = [
      { id: 'bank', from: 'HDFC Bank <alerts@hdfcbank.net>', subject: 'Credit Card Transaction Alert', text: 'Rs.120.00 spent on your card ending 1001 at CITY STORES on 17-12-26.', bank: 1 },
      { id: 'shop', from: 'Corner Shop <bills@cornershop.example>', subject: 'Your order bill', text: 'Thanks for your order.\nItems Rs. 300.00\nDelivery Rs. 40.00\nGrand total Rs. 340.00\nUse your OTP at the door' },
      { id: 'coop', from: 'Village Co-op <no-reply@coop.example>', subject: 'Money debited from your savings', text: 'Rs 75.00 debited from A/c XX0001 on 16-12-26 to MILK BOOTH. If the payment failed call us.' },
      { id: 'noamt', from: 'Corner Shop <bills@cornershop.example>', subject: 'We miss you', text: 'Come back soon' }];
    window.Q = []; window.BROKEN = 0;
    pftAuth.gmailOk = true; appSettings.gmail = { on: true, seen: ['shop', 'coop', 'noamt'], lookback: 30, lastTs: Date.now() };
    gmApi = async path => {
      if (path.startsWith('/messages?')) {
        const q = decodeURIComponent(/&q=([^&]+)/.exec(path)[1]); window.Q.push(q);
        const f = /from:\("([^"]+)"\)/.exec(q), s = /subject:\("([^"]+)"\)/.exec(q), own = f || s;
        return { messages: M.filter(m => own ? (!f || m.from.toLowerCase().includes(f[1].toLowerCase())) && (!s || m.subject.toLowerCase().includes(s[1].toLowerCase())) : m.bank).map(m => ({ id: m.id })) };
      }
      const id = path.split('/')[2].split('?')[0], m = M.find(x => x.id === id); if (window.BROKEN && id === 'bank') { window.BROKEN--; throw new Error('busy'); }
      return { id, internalDate: String(Date.now() - 3600e3), payload: { mimeType: 'text/plain', headers: [{ name: 'From', value: m.from }, { name: 'Subject', value: m.subject }], body: { data: btoa(m.text) } } };
    };
  });
  const view = () => p.evaluate(() => gmState ? { rows: gmState.rows.map(r => `${r.gid} ${r.amount} ${r.flow} ${r.desc}`).sort(), out: gmState.skipped.map(x => x.gid + ': ' + x.why) } : null);
  await p.waitForTimeout(1600); await p.waitForFunction(() => !gmBusy); await p.evaluate(() => gmCheck(false));
  eq(await view(), { rows: ['bank 120 Expense CITY STORES'], out: [] }, 'before: only the bank email is read');

  // typed in the window, with Enter, the way a person does it
  await p.locator('#gmailBody .gm-rules summary').click();
  await p.locator('#gmailBody .gm-rules input').first().fill('cornershop.example'); await p.locator('#gmailBody .gm-rules input').first().press('Enter');
  await p.locator('#gmailBody .gm-rules input').nth(1).fill('debited from your savings'); await p.locator('#gmailBody .gm-rules .gm-primary').click();
  eq(await p.evaluate(() => [gmRules().length, document.querySelectorAll('#gmailBody .gm-rules li').length, document.querySelector('#gmailBody .gm-rules').open]), [2, 2, true], 'a sender and a subject are added and listed');
  eq(await p.evaluate(() => [gmRuleSave('', ''), gmRuleSave('ab', ''), gmRuleSave('CORNERSHOP.example', '')].map(Boolean)), [true, true, true], 'empty, very short and repeated ones are refused');
  await p.evaluate(() => gmRecheck());
  eq(await view(), { rows: ['bank 120 Expense CITY STORES', 'coop 75 Expense MILK BOOTH', 'shop 340 Expense Corner Shop'], out: ['noamt: no amount found'] }, 'emails on the list are read, also ones left out before; the total is taken from a bill');
  await a.shot('mail-rules');
  await p.evaluate(() => { gmState.rows.forEach(r => { r.accId = 'B1'; r.include = true; }); gmAdd(); });
  await p.evaluate(() => { window.Q.length = 0; gmState = null; return gmCheck(false); });
  eq([await p.evaluate(() => [gmState.rows.length + gmState.skipped.length, gmRules().every(u => u.done), window.Q.length])], [[0, true, 3]], 'nothing comes twice once it is handled');
  await p.waitForFunction(() => !pftDrive.dirty && pftSaveState === 'saved', null, { timeout: 15000 });
  ok(a.state.data.settings.gmail.rules.length === 2, 'the list is saved to Drive');

  eq(await p.evaluate(() => { openUserSyncModal(); gmRuleRemove(0); return [gmRules().map(u => u.subject), document.querySelectorAll('#gmAccountBox .gm-rules li').length]; }), [['debited from your savings'], 1], 'one can be removed');
  await p.evaluate(async () => { appSettings.gmail.seen = []; gmPause = 10; gmGot.clear(); window.BROKEN = 4; await gmReadRange('2026-12-01', '2026-12-18'); }); ok(await p.evaluate(() => gmState.failed === 0 && gmState.rows.some(r => r.gid === 'bank')), 'an email that fails to open is tried again');
  await p.evaluate(async () => { gmGot.clear(); window.BROKEN = 9; await gmReadRange('2026-12-01', '2026-12-18'); }); ok(await p.evaluate(() => /1 email\(s\) could not be opened/.test(document.getElementById('gmailBody').innerText)), 'and you are told if it still fails');
  eq(await p.evaluate(() => { gmState.skipped = [{ gid: 'z', from: 'New Bank <x@newbank.example>', subject: 'Hi', why: 'w', ts: 1 }]; gmRuleFromMail(0); gmRuleSave('<img src=x onerror=window.__x=1>', '" OR from:me'); gmRulesDraw(); return [gmRules()[1].from, document.querySelectorAll('img[src=x]').length, gmRuleQuery(gmRules()[2])]; }), ['x@newbank.example', 0, 'from:("img src x onerror window.__x 1") subject:("OR from me")'], 'a left-out email’s sender can be added; code or search commands typed in do nothing');

  // not added yet / ignored
  const w = await p.evaluate(async () => {
    const add = (id, subject, text) => MAIL.push({ id, from: 'HDFC Bank <alerts@hdfcbank.net>', subject, text, bank: 1 }), badge = () => { gmRenderAccountBox(); return (document.querySelector('#gmAccountBox .gm-wait') || {}).innerText || ''; }, out = [];
    window.BROKEN = 0; MAIL.length = 0; closeModal('gmailModal'); gmState = null; appSettings.gmail = { on: true, seen: [], lookback: 30 };
    add('w1', 'Card alert', 'Rs.501.00 spent on your card ending 1001 at SHOP ONE on 17-12-26.'); add('w2', 'Card alert', 'Rs.502.00 spent on your card ending 1001 at SHOP TWO on 17-12-26.'); add('w3', 'Card alert', 'Rs.503.00 spent on your card ending 1001 at SHOP THREE on 17-12-26.');
    add('offer', 'Card treat for you', 'Get Rs. 200 off on your next purchase. Use coupon SAVE.');
    await gmCheck(false); out.push(gmState.rows.length + ' ' + gmState.skipped.map(x => x.why).join() + ' ' + badge());
    gmState.rows.forEach(r => { r.include = r.gid === 'w1'; }); gmAdd(); out.push(badge());                                         // two left un-ticked
    gmState = null; await gmCheck(true); out.push(gmState ? 'has ' + gmState.rows.length + (getOpenModals().some(m => m.id === 'gmailModal') ? ' open' : ' quiet') : 'none');
    await gmCheck(false); out.push(gmState.rows.map(r => r.gid).join()); document.querySelector('.gm-ign').click(); out.push(gmState.rows.length + ' ' + badge());
    gmState = null; await gmCheck(false); out.push(gmState.rows.map(r => r.gid).join());                                            // the ignored one stays away
    await gmReadRange('2026-12-01', '2026-12-18'); const k = gmState.skipped.findIndex(x => x.row); out.push(gmState.skipped[k].why); gmUnignore(k); out.push(badge());
    transactions.unshift({ id: nextTxnId(), date: '2026-12-17', sub: 'Others', cat: 'Uncategorised', accountId: 'C1', flow: 'Expense', amount: 502, remarks: 'typed by hand' }); out.push(badge());
    gmSkipAll(); out.push('[' + badge() + ']'); return out;
  });
  eq(w, ['3 an offer or discount, not a payment ⚠ 3 not added', '⚠ 2 not added', 'has 2 quiet', 'w2,w3', '1 ⚠ 1 not added', 'w3', 'you ignored this line', '⚠ 2 not added', '⚠ 1 not added', '[]'], 'lines not added wait and are counted; ignored ones stay away and can be put back; offers are left out');
  await p.evaluate(async () => { MAIL.push({ id: 'w9', from: 'HDFC Bank <alerts@hdfcbank.net>', subject: 'Card alert', text: 'Rs.509.00 spent on your card ending 1001 at SHOP NINE on 17-12-26.', bank: 1 }); await gmCheck(false); }); await p.waitForTimeout(500); await a.shot('mail-ignore');
  await p.evaluate(() => { closeModal('gmailModal'); openUserSyncModal(); }); await p.waitForTimeout(500); await a.shot('mail-badge');

  // two cards from one bank
  const c = await p.evaluate(() => {
    const card = (id, name, mask) => ({ id, name, mask, hidden: false }), S = 'HDFC Bank <alerts@hdfcbank.net>';
    const go = (cards, text, subject = 'Alert') => { creditCards = cards; appSettings.gmail.cardMap = {}; const m = gmParse({ subject, text, ts: Date.now() }); return gmAccountFor(m, S) || '?'; };
    const both = [card('MIL', 'HDFC Millennia', 'XX1111'), card('REG', 'HDFC Regalia', 'XX2222')], half = [card('MIL', 'HDFC Millennia', 'XX1111'), card('REG', 'HDFC Regalia', '')], none = [card('SWI', 'HDFC Swiggy Card', ''), card('REG', 'HDFC Regalia', '')];
    const T = d => `Rs.50.00 spent on your HDFC Bank Credit Card ending ${d} at SHOP on 17-12-26.`;
    return [go(both, T('2222')), go(both, T('1111')), go(both, T('9999')), go(half, T('2222')), go(half, T('1111')),
      go(both, 'Rs.50.00 spent on your HDFC Bank Credit Card at SHOP on 17-12-26.'), go(both, 'Rs.50.00 spent on your HDFC Bank Regalia Credit Card at SHOP on 17-12-26.'),
      go(none, 'Rs.50.00 spent at SWIGGY on your HDFC Bank Credit Card on 17-12-26.'), go(none, 'Rs.50.00 spent on your Swiggy HDFC Bank Credit Card at BIG MART on 17-12-26.'),
      go([card('ONE', 'HDFC Millennia', '')], T('4444')), go([card('A', 'HDFC Millennia', 'XX222'), card('B', 'HDFC Regalia', 'XX333')], T('4333'))];
  });
  eq(c, ['REG', 'MIL', '?', 'REG', 'MIL', '?', 'REG', '?', 'SWI', 'ONE', 'B'], 'two cards from one bank: the digits decide, then the card’s name; never a guess');
  eq(await p.evaluate(() => { creditCards = [{ id: 'F', name: 'Sample', mask: '' }, { id: 'R', name: 'RBL Other', mask: '' }]; const s = gmStatementFrom('Your Sample Federal credit card statement for Dec', 'Total amount due Rs. 100.00 Payment due date 12-01-2027', 'Federal <x@federalbank.example>', Date.now()); return [s.cardId, s.amount]; }), ['F', 100], 'a statement finds the card by its name');

  // card statements: confirmed once, never shown again; the card is remembered; nothing is loaded twice
  const st = await p.evaluate(async () => {
    const out = [], shown = () => [...document.querySelectorAll('.gm-stmts tbody tr')].map(r => r.querySelector('.gm-sub').textContent.slice(0, 14) + '=' + r.querySelector('select').value).join();
    creditCards = [{ id: 'T', name: 'Mine', mask: '' }, { id: 'S', name: 'Other', mask: '' }]; creditCards.forEach(c => setCardAnchor(c, 0, 0)); creditCards.forEach(c => { c.stmt.date = '2026-10-01'; });
    window.BROKEN = 0; appSettings.gmail = { on: true, seen: [], lookback: 30 }; gmGot.clear(); MAIL.length = 0;
    const mk = (id, subject, amt, due) => MAIL.push({ id, from: 'SBI Card <st@sbicard.example>', subject, text: `Total amount due Rs. ${amt} on your credit card. Payment due date ${due}`, bank: 1 });
    mk('s1', 'Your Festival Gold SBI Card Monthly Statement - Dec 2026', '4321.00', '01-01-2027'); mk('s2', 'Your Sample credit card statement for December', '90.00', '05-01-2027');
    let loads = 0; const api = gmApi; gmApi = p => { if (!p.startsWith('/messages?')) loads++; return api(p); };
    await gmReadRange('2026-12-01', '2026-12-18'); out.push(shown());
    document.getElementById('gmStC0').value = 'T'; gmConfirmStmt(0); out.push(shown());
    await gmReadRange('2026-12-01', '2026-12-18'); out.push(shown() + ' loads ' + loads);
    appSettings.gmail.stmtDone = []; appSettings.gmail.stmtCards = {}; await gmReadRange('2026-12-01', '2026-12-18'); out.push(shown());      // confirmed with an older version: known by its amount and dates
    gmStmtIgnore(gmState.stmts.findIndex(x => x.gid === 's2')); out.push(shown() + document.querySelectorAll('.gm-stmts').length);
    appSettings.gmail.stmtCards = { [gmStmtKey(gmState.stmts[0])]: 'T' }; mk('s3', 'Your Festival Gold SBI Card Monthly Statement - Jan 2027', '10.00', '02-02-2027'); await gmReadRange('2026-12-01', '2026-12-18'); out.push(gmState.stmts.find(x => x.gid === 's3').cardId);
    gmApi = api; return out;
  });
  eq(st, ['Your Festival =,Your Sample cr=', 'Your Sample cr=', 'Your Sample cr= loads 2', 'Your Sample cr=', '0', 'T'], 'a confirmed statement is not shown again and its card is remembered');
  await p.setViewportSize({ width: 956, height: 700 }); await p.evaluate(() => { closeModal('gmailModal'); openUserSyncModal(); }); await p.waitForTimeout(500);
  eq(await p.evaluate(() => { const c = document.querySelector('#userSyncModal > div'), r = c.getBoundingClientRect(); return [r.top >= 0, r.bottom <= innerHeight, c.scrollHeight > c.clientHeight]; }), [true, true, true], 'a window taller than the screen scrolls inside itself');
  ok(!a.state.errors.length, 'no errors', a.state.errors.join()); await a.close();
};
