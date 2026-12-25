// node tests/run.js            every test        node tests/run.js money     one file
const one = async (fn, name = '') => { let bad = 0, n = 0; const ok = (c, m, x) => { n++; if (!c) { bad++; console.log(`FAIL ${m}${x ? '  → ' + x : ''}`); } else if (process.env.V) console.log(`ok   ${m}`); }; try { await fn(ok); } catch (e) { bad++; console.log('FAIL ' + (e.stack || e)); } console.log(`${name ? name + ': ' : ''}${n - Math.min(bad, n)} passed, ${bad} failed`); if (bad) process.exitCode = 1; };
module.exports = { one };
if (require.main === module) (async () => { const all = ['money', 'fixes', 'screens', 'wallet', 'vault', 'lock', 'bio', 'online']; for (const f of process.argv[2] ? process.argv.slice(2) : all) await one(require('./' + f), f); process.exit(process.exitCode || 0); })();
