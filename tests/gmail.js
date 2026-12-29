const { open } = require('./harness');
module.exports = async ok => {
  // Gmail review: showing / hiding an email moves only what is below it
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 800 }]) for (const count of [3, 30]) {
    const g = await open({ viewport }), q = g.page;
    await q.evaluate(n => { const mk = i => ({ gid: 'g' + i, ts: 1, subject: 'Credit Card Transaction Alert', from: 'x', date: '2026-12-10', desc: 'SHOP ' + i, amount: 100 + i, flow: 'Expense', sub: 'Others', cat: 'Uncategorised', accId: 'C1', include: false, sentence: 's', last4: '', mail: ('Dear customer, a long line of email text https://example.com/' + 'unbroken'.repeat(20) + '\n').repeat(12) }); gmState = { rows: Array.from({ length: n }, (_, i) => mk(i)), skipped: Array.from({ length: 8 }, (_, i) => ({ ...mk(i + 50), why: 'x' })), stmts: [], found: n }; gmOpenReview(); }, count);
    await q.evaluate(() => Promise.all(document.getElementById('gmailModal').getAnimations({ subtree: true }).filter(x => x.effect.getTiming().iterations !== Infinity).map(x => x.finished.catch(() => 0))));      // the window has finished opening
    const res = await q.evaluate(async () => {
      const bad = [], frame = () => new Promise(f => requestAnimationFrame(() => requestAnimationFrame(f)));
      document.querySelector('.gm-skipped').open = true;
      const all = [...document.querySelectorAll('#gmailBody .gm-mail summary')];
      for (const s of [all[0], all[1], document.querySelectorAll('.gm-table .gm-mail summary')[document.querySelectorAll('.gm-table .gm-mail').length - 1], all[all.length - 1]]) {
        s.scrollIntoView({ block: 'end' }); await frame();
        const at = () => { const a = s.getBoundingClientRect(), c = (s.closest('tr') || s).getBoundingClientRect(), h = document.querySelector('#gmailModal h3, #gmailModal h2, #gmailModal .flex').getBoundingClientRect(); return [a.x, a.y, a.width, c.x, c.y, c.width, h.y].map(Math.round).join(); };
        const was = at(); s.click(); await frame(); const opened = at(), isOpen = s.parentElement.open && s.nextElementSibling.offsetHeight > 50 && s.nextElementSibling.offsetWidth > 200;
        s.parentElement.parentElement.scrollIntoView({ block: 'end' }); await frame(); const w2 = at(); s.click(); await frame(); const shut = at();
        if (was !== opened || w2 !== shut || !isOpen || s.parentElement.open) bad.push([all.indexOf(s), was, opened, w2, shut, isOpen].join(' | '));
      }
      return bad;
    });
    ok(!res.length && !g.state.errors.length, `Gmail review ${viewport.width}px, ${count} rows: show / hide email keeps the screen still`, res.join('\n')); await g.close();
  }

  // the new / duplicates filter
  const f = await open(), p = f.page;
  const res = await p.evaluate(async () => {
    const mk = (i, dup, accId = 'C1') => ({ gid: 'g' + i, ts: 1, subject: 's', from: 'x', date: '2026-12-10', desc: 'SHOP ' + i, amount: 70000 + i, flow: 'Expense', sub: 'Movies', cat: 'Entertainment & Leisure', accId, include: !dup, dup, mail: 'm' });
    const load = rows => { gmState = { rows, skipped: [], stmts: [{ stmt: true, gid: 's', cardId: 'C1', date: '2026-12-14', due: '2027-01-03', amount: 10, subject: 'x' }], found: 5 }; gmOpenReview(); };
    const n = () => document.querySelectorAll('.gm-table tbody tr').length, pick = v => { const s = document.getElementById('gmDupFilter'); s.value = v; s.onchange(); return n(); };
    load([mk(1), mk(2), mk(3, true), mk(4, true), mk(5, true)]);
    const out = [[n(), pick('new'), pick('dup'), document.getElementById('gmAddBtn').disabled, pick('new')].join()];
    out.push(getComputedStyle(document.querySelector('.gm-stmts .gm-primary')).backgroundColor);
    gmState.rows[4].include = true; const had = transactions.length; gmAdd(); out.push([transactions.length - had, !!gmState, n()].join());      // a ticked duplicate that is hidden is not added silently
    gmState = null; load([mk(11), mk(12, true)]); pick('new'); gmAdd(); out.push(String(gmState));
    load([mk(21, true)]); pick('new'); out.push(document.getElementById('gmailBody').innerText.includes('Nothing new here')); gmState = null;
    out.push(gmParse({ subject: 'You have done a UPI txn. Check details!', text: 'Dear Customer, Rs.1234.00 has been debited from account 0001 to VPA ***********11-1@okhdfcbank (RAMESH KUMAR SUBRAMANIAM IYER) on 03-12-26.', ts: Date.parse('2026-12-03') }).merchant);
    out.push(gmParse({ subject: 'x', text: 'Dear Customer, Rs.1234.00 is debited from your account ending 0001 towards VPA ***********11-1@okhdfcbank (RAMESH KUMAR SUBRAMANIAM IYER) on 03-12-26.', ts: Date.parse('2026-12-03') }).merchant);
    return out;
  });
  const want = ['5,2,3,true,2', 'rgb(2, 84, 236)', '2,true,3', 'null', true, 'RAMESH KUMAR SUBRAMANIAM IYER', 'RAMESH KUMAR SUBRAMANIAM IYER'];
  ok(JSON.stringify(res) === JSON.stringify(want) && !f.state.errors.length, 'Gmail review: new / duplicates filter, Confirm button, names in UPI emails', JSON.stringify(res) + f.state.errors.join());
  await p.evaluate(() => { const mk = (i, dup) => ({ gid: 'g' + i, ts: 1, subject: 'UPI', from: 'x', date: '2026-12-10', desc: 'SHOP ' + i, amount: 90000 + i, flow: 'Expense', sub: 'Movies', cat: 'Entertainment & Leisure', accId: 'C1', include: !dup, dup, mail: 'm' }); gmState = { rows: [mk(1), mk(2), mk(3, true)], skipped: [], stmts: [{ gid: 's', cardId: 'C1', date: '2026-12-14', due: '2027-01-03', amount: 10, subject: 'Card e-statement' }], found: 3, dupFilter: 'new' }; gmOpenReview(); }); await p.waitForTimeout(500); await f.shot('gmail-filter');
  await f.close();
};
