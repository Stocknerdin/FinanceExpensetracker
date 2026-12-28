// Builds cards-catalog.json, the card list that ships with the app (the app itself looks for a newer one once a day).
//   node tests/build_catalog.js                 reads CardAdvisor's public files
//   node tests/build_catalog.js <folder>        uses cards.json, lounges.json, valuations.json, changes.json already in that folder
// Card facts: CardAdvisor, https://cardadvisor.in/data, CC BY 4.0. No personal data goes in or out.
const fs = require('fs'), path = require('path'), { packCatalog, catalogOk } = require('../wallet.js');
(async () => {
  const dir = process.argv[2], raw = {};
  await Promise.all(['cards', 'lounges', 'valuations', 'changes'].map(async f => {
    if (dir) raw[f] = JSON.parse(fs.readFileSync(path.join(dir, f + '.json'), 'utf8'));
    else { const r = await fetch(`https://cardadvisor.in/data/${f}.json`); if (!r.ok) throw new Error(`${f}: ${r.status}`); raw[f] = await r.json(); }
  }));
  const since = new Date(new Date(raw.cards.asOf) - 270 * 86400000).toISOString().slice(0, 10), out = packCatalog(raw, since);
  if (!catalogOk(out, 200)) throw new Error('The list did not pass the checks; nothing written.');
  const file = path.join(__dirname, '..', 'cards-catalog.json'); fs.writeFileSync(file, JSON.stringify({ ...out, credit: 'CardAdvisor — India Credit Card Facts, https://cardadvisor.in/data, CC BY 4.0. Shortened for this app.' }));
  console.log(`${out.cards.length} cards, ${out.changes.length} changes since ${since}, list of ${out.asOf}, ${Math.round(fs.statSync(file).size / 1024)} KB`);
})().catch(e => { console.error(e.message); process.exit(1); });
