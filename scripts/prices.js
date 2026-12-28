#!/usr/bin/env node
/* Refresh src/prices.js from poe.ninja's public price API.
 *   npm run prices                 fetch every league (one request every 2 seconds, about 90 seconds)
 *   npm run prices -- --from DIR   use files saved earlier: DIR/<code>/<Type>.json (sc, hc, ea, std)
 * When a new league starts, change the first two of LEAGUES here and LG_NAME in src/ui/app.js. The last two are the
 * permanent leagues: Early Access (characters from before 1.0 stay there) and Standard.
 */
const fs = require('fs');
const path = require('path');

const LEAGUES = [['sc', 'Conquerors of Wraeclast'], ['hc', 'HC Conquerors of Wraeclast'], ['ea', 'Early Access'], ['std', 'Standard']];
const TYPES = ['Currency', 'Ritual', 'Abyss', 'Essences', 'Verisium', 'Runes', 'Forgemarks', 'Breach', 'Delirium'];
const API = 'https://poe.ninja/poe2/api/economy/exchange/current/overview';

/* Short keys the planner uses -> the item's name on poe.ninja. */
const KEYS = {
  trans: 'Orb of Transmutation', gtrans: 'Greater Orb of Transmutation', ptrans: 'Perfect Orb of Transmutation',
  aug: 'Orb of Augmentation', gaug: 'Greater Orb of Augmentation', paug: 'Perfect Orb of Augmentation',
  regal: 'Regal Orb', gregal: 'Greater Regal Orb', pregal: 'Perfect Regal Orb',
  exalt: 'Exalted Orb', gexalt: 'Greater Exalted Orb', pexalt: 'Perfect Exalted Orb',
  chaos: 'Chaos Orb', gchaos: 'Greater Chaos Orb', pchaos: 'Perfect Chaos Orb',
  alch: 'Orb of Alchemy', annul: 'Orb of Annulment', divine: 'Divine Orb', fracture: 'Fracturing Orb', vaal: 'Vaal Orb',
  artificer: 'Artificer\'s Orb', extract: 'Orb of Extraction', scrap: 'Armourer\'s Scrap', whetstone: 'Blacksmith\'s Whetstone', etcher: 'Arcanist\'s Etcher', bauble: 'Glassblower\'s Bauble',
  o_sin_ex: 'Omen of Sinistral Exaltation', o_dex_ex: 'Omen of Dextral Exaltation', o_gr_ex: 'Omen of Greater Exaltation', o_cat_ex: 'Omen of Catalysing Exaltation',
  o_sin_an: 'Omen of Sinistral Annulment', o_dex_an: 'Omen of Dextral Annulment', o_sin_er: 'Omen of Sinistral Erasure', o_dex_er: 'Omen of Dextral Erasure',
  o_whit: 'Omen of Whittling', o_sin_cr: 'Omen of Sinistral Crystallisation', o_dex_cr: 'Omen of Dextral Crystallisation',
  o_sanct: 'Omen of Sanctification', o_blessed: 'Omen of the Blessed', o_sin_nec: 'Omen of Sinistral Necromancy', o_dex_nec: 'Omen of Dextral Necromancy',
  o_echo: 'Omen of Abyssal Echoes', o_light: 'Omen of Light', o_sov: 'Omen of the Sovereign', o_liege: 'Omen of the Liege', o_black: 'Omen of the Blackblooded',
  verisium: 'Verisium', xverisium: 'Exceptional Verisium'
};
/* Kept under their own names: everything the planner or the ledger can ask for. */
const NAMED = [
  /^(Gnawed|Preserved|Ancient|Altered) (Rib|Jawbone|Collarbone|Cranium)$/, /Essence\b/, /Alloy$/, /^Bloodvial of /, / (Iron|Hide|Gold)$/,
  /^Raw Bloodstone$/, /^Sanguar (Resin|Thread|Oil)$/, /Catalyst$/, /Liquid /,
  /^(Astrid's Creativity|Kolr's Hunt|Katla's Gloom|Medved's Tending|Vorana's Carnage|Uhtred's Sidereus|Thrud's Might|Serle's Triumph)$/, /^Hinekora's Lock$/
];

const taken = [];   // when each file was fetched
async function load(code, league, type, from) {
  if (from) {
    const f = path.join(from, code, type + '.json');
    if (!fs.existsSync(f)) return null;
    taken.push(fs.statSync(f).mtime);
    return JSON.parse(fs.readFileSync(f, 'utf8'));
  }
  taken.push(new Date());
  const r = await fetch(API + '?' + new URLSearchParams({ league, type }));
  if (!r.ok) throw new Error(league + ' ' + type + ': HTTP ' + r.status);
  await new Promise((ok) => setTimeout(ok, 2000));
  return r.json();
}

(async () => {
  const at = process.argv.indexOf('--from'), from = at > -1 ? process.argv[at + 1] : null;
  const table = LEAGUES.map(() => new Map()), ex = {};
  for (let i = 0; i < LEAGUES.length; i++) {
    const [code, league] = LEAGUES[i];
    for (const type of TYPES) {
      const j = await load(code, league, type, from);
      if (!j || !j.lines.length) { console.warn('no ' + type + ' prices for ' + league); continue; }
      // a rich league is priced in divines, a poor one (Standard) in exalts: rates are what one of its unit is worth
      const inDiv = j.core.primary === 'divine' ? 1 : j.core.primary === 'exalted' ? j.core.rates.divine : NaN;
      const perDiv = j.core.primary === 'divine' ? j.core.rates.exalted : 1 / inDiv;
      if (!(inDiv > 0) || !(perDiv > 0)) throw new Error('unexpected price units for ' + league);
      ex[code] = Number(perDiv.toPrecision(4));
      const name = new Map(j.items.map((x) => [x.id, x.name]));
      j.lines.forEach((l) => { if (name.get(l.id) && l.primaryValue > 0) table[i].set(name.get(l.id), name.get(l.id) === 'Divine Orb' ? 1 : l.primaryValue * inDiv); });
    }
  }
  const row = (n) => { const v = table.map((t) => (t.has(n) ? Number(t.get(n).toPrecision(4)) : null)); return v.every((x) => x === null) ? null : v; };
  const q = (k) => (/^[a-z_]+$/.test(k) ? k : k.indexOf('\'') < 0 ? '\'' + k + '\'' : '"' + k + '"');
  const show = (v) => '[' + v.map((x) => (x === null ? 'null' : x < 1e-6 ? x.toFixed(10) : String(x))).join(', ') + ']';
  const lines = Object.keys(KEYS).map((k) => [k, row(KEYS[k])]);
  const missing = lines.filter((l) => !l[1]).map((l) => KEYS[l[0]]);
  const all = new Set([].concat(...table.map((t) => [...t.keys()])));
  [...all].filter((n) => NAMED.some((r) => r.test(n))).sort().forEach((n) => lines.push([n, row(n)]));
  taken.sort((a, b) => a - b);
  const date = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
    .formatRange(taken[0], taken[taken.length - 1]).replace(/\s*–\s*/, '–');
  const out = `/* poe.ninja averages in divines: [${LEAGUES.map((l) => l[1]).join(', ')}]. Written by scripts/prices.js (npm run prices). */
(function (root) {
  var PRICES = {
    date: '${date}',
    leagues: [${LEAGUES.map((l) => '\'' + l[0] + '\'').join(', ')}],   // the columns
    exPerDiv: { ${LEAGUES.map((l) => l[0] + ': ' + ex[l[0]]).join(', ')} },
    p: {
${lines.filter((l) => l[1]).map((l) => '      ' + q(l[0]) + ': ' + show(l[1])).join(',\n')}
    }
  };
  root.PRICES = PRICES;
  if (typeof module !== 'undefined') module.exports = PRICES;
})(typeof window !== 'undefined' ? window : globalThis);
`;
  fs.writeFileSync(path.join(__dirname, '..', 'src/prices.js'), out);
  console.log('src/prices.js: ' + lines.filter((l) => l[1]).length + ' prices, ' + date + (missing.length ? '; no price for ' + missing.join(', ') : ''));
})().catch((e) => { console.error(e.message); process.exit(1); });
