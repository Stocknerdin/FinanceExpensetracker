// The owner's standing rule (see CLAUDE.md): nothing personal in this public repository. Looks at every file git would publish.
const { execFileSync } = require('child_process'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' });
const MADE_UP = /@(?:[\w-]+\.)*(?:example(?:\.\w+)?|mybank\.com|hdfcbank(?:\.net)?|okhdfcbank|okaxis|anthropic\.com|users\.noreply\.github\.com)$/i;      // invented senders used in tests and hints
const RULES = [
  ['an email address', /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, m => !MADE_UP.test(m) && !/@\d+\.\d+/.test(m)],
  ['a PAN number', /\b[A-Z]{3}[ABCFGHJLPT][A-Z]\d{4}[A-Z]\b/g], ['a phone number', /(?<![\d.])(?:\+91[ -]?)?[6-9]\d{9}(?![\d.])/g],
  ['a secret key', /AIza[\w-]{30,}|GOCSPX[\w-]+|ya29\.[\w-]+|gh[pousr]_\w{30,}|-----BEGIN [A-Z ]*PRIVATE KEY/g], ['a correction made for one person', /\bpftFix\w+/g]
];
function findings(name, text) {
  const out = []; text.split('\n').forEach((l, i) => { if (l.length > 100000) return;                       // the PDF reader, on two very long lines
    RULES.forEach(([what, re, bad]) => { for (const m of l.matchAll(re)) if (!bad || bad(m[0])) out.push(`${name}:${i + 1} ${what}`); }); });
  return out;
}
module.exports = async ok => {
  const files = git('ls-files', '--cached', '--others', '--exclude-standard').split('\n').filter(f => f && fs.existsSync(path.join(ROOT, f)));
  const data = files.filter(f => /backup|finance-tracker-data|\.(?:bundle|csv|xlsx?|pdf|env)$/i.test(f)); ok(!data.length, 'no data files or backups', data.join());
  const bad = files.filter(f => !/\.(?:png|jpe?g|webp|ico)$/i.test(f) && f !== 'tests/private.js').flatMap(f => findings(f, fs.readFileSync(path.join(ROOT, f), 'utf8'))); ok(!bad.length, 'no personal details in any file', bad.join('\n'));      // says where, never repeats the value
  const who = [...new Set(git('log', '--format=%ae%n%ce').trim().split('\n'))].filter(e => !/^noreply@|@users\.noreply\.github\.com$/i.test(e)); ok(!who.length, 'commits use a no-reply address', `${who.length} do not`);
  ok(findings('x', 'me.name@' + 'gmail.com\n98765' + '43210\nABCPE' + '1234F').length === 3 && !findings('x', 'alerts@mybank.com').length, 'the check itself works');
};
