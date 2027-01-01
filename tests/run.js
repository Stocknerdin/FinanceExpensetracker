// node tests/run.js            every test, three files at a time        node tests/run.js money     one file (or several)
const one = async (fn, name = '') => { let bad = 0, n = 0; const ok = (c, m, x) => { n++; if (!c) { bad++; console.log(`FAIL ${m}${x ? '  → ' + x : ''}`); } else if (process.env.V) console.log(`ok   ${m}`); }; try { await fn(ok); } catch (e) { bad++; console.log('FAIL ' + (e.stack || e)); } console.log(`${name ? name + ': ' : ''}${n - Math.min(bad, n)} passed, ${bad} failed`); if (bad) process.exitCode = 1; };
module.exports = { one };
const ALL = ['features24', 'fixes24', 'screens', 'fixes', 'money', 'mailrules', 'bugs90', 'phone', 'gmail', 'security', 'balance', 'private'];      // the longest first
const child = f => new Promise(r => { let out = ''; const c = require('child_process').spawn(process.execPath, [__filename, f]); [c.stdout, c.stderr].forEach(s => s.on('data', d => { out += d; })); c.on('close', code => { process.stdout.write(out); if (code) process.exitCode = 1; r(); }); });
if (require.main === module) (async () => {
  const names = process.argv.slice(2); if (names.length) { for (const f of names) await one(require('./' + f), f); process.exit(process.exitCode || 0); }
  const queue = ALL.slice(); await Promise.all([1, 2, 3].map(async () => { while (queue.length) await child(queue.shift()); }));
})();
