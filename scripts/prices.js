#!/usr/bin/env node
/* Refresh src/prices.js from poe.ninja's public price API.
 *   npm run prices                 fetch every league (one request every 2 seconds, about 90 seconds)
 *   npm run prices -- --from DIR   use files saved earlier: DIR/<code>/<Type>.json (sc, hc, ea, std)
 *   node scripts/prices.js --force write them even if they look wrong (see trouble() below)
 *   node scripts/prices.js --daily for the daily job (.github/workflows/prices.yml): when poe.ninja doesn't answer or its
 *                                  prices look wrong, keep the ones there are; that's an error once those are 4 days old
 * When a new league starts, change the first two of LEAGUES here and LG_NAME in src/ui/app.js. The last two are the
 * permanent leagues: Early Access (characters from before 1.0 stay there) and Standard.
 */
const fs = require('fs');
const path = require('path');

const LEAGUES = [['sc', 'Conquerors of Wraeclast'], ['hc', 'HC Conquerors of Wraeclast'], ['ea', 'Early Access'], ['std', 'Standard']];
const PERMANENT = ['ea', 'std'];   // quieter: a day without a trade in some of the lists is normal there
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

/* An item name the page may carry. The daily job puts names in the page with nobody reading them first. */
const SAFE = /^[\p{L}\d][\p{L}\d ,:'’()-]{0,79}$/u;
/* What a league's players always trade: without these the answer isn't a price list. The permanent leagues are quieter. */
const CORE = { league: ['trans', 'aug', 'regal', 'exalt', 'chaos', 'alch', 'annul'], permanent: ['exalt'] };

/* What looks wrong with new prices next to the ones we have ('' when nothing does): a league that's gone or has lost a
   good part of its prices, the basic orbs missing, or a divine worth 6 times more or less than it was in exalts. */
function trouble(now, before) {
  const out = [], count = (P, i) => Object.values(P.p).filter((v) => v[i] !== null).length;
  now.leagues.forEach((code, i) => {
    const ex = now.exPerDiv[code], j = before ? before.leagues.indexOf(code) : -1, n = count(now, i);
    if (!(ex > 0)) return out.push(code + ': no exchange rate');
    const perm = PERMANENT.includes(code), lost = CORE[perm ? 'permanent' : 'league'].filter((k) => !now.p[k] || !(now.p[k][i] > 0));
    if (lost.length) out.push(code + ': no price for ' + lost.join(', '));
    if (Object.values(now.p).some((v) => v[i] !== null && !(v[i] > 0 && v[i] < 1e6))) out.push(code + ': a price that isn’t one');
    if (j < 0) return null;
    if (n < count(before, j) * (perm ? 0.4 : 0.75)) out.push(code + ': ' + n + ' prices, there were ' + count(before, j));
    const was = before.exPerDiv[code];
    if (was > 0 && (ex > was * 6 || ex < was / 6)) out.push(code + ': ' + ex + ' exalts to a divine, it was ' + was);
    return null;
  });
  return out.join('; ');
}

const FILE = path.join(__dirname, '..', 'src/prices.js');
const wait = (s) => new Promise((ok) => setTimeout(ok, s * 1000));
/* One request, tried again after 20 seconds and a minute when the site is busy or the connection drops. */
async function get(url, what) {
  for (const pause of [20, 60, 0]) {
    let why;
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (r.ok) return await r.json();
      why = 'HTTP ' + r.status;
      if (r.status !== 429 && r.status < 500) throw Object.assign(new Error(what + ': ' + why), { final: true });
    } catch (e) {
      if (e.final) throw e;
      why = why || (e.cause && e.cause.code) || e.message;
    }
    if (!pause) throw new Error(what + ': ' + why);
    console.warn(what + ': ' + why + ', trying again in ' + pause + ' seconds');
    await wait(pause);
  }
  return null;
}

const taken = [];   // when each file was fetched
async function load(code, league, type, from) {
  if (from) {
    const f = path.join(from, code, type + '.json');
    if (!fs.existsSync(f)) return null;
    taken.push(fs.statSync(f).mtime);
    return JSON.parse(fs.readFileSync(f, 'utf8'));
  }
  taken.push(new Date());
  const j = await get(API + '?' + new URLSearchParams({ league, type }), league + ' ' + type);
  await wait(2);
  return j;
}

async function main() {
  const at = process.argv.indexOf('--from'), from = at > -1 ? process.argv[at + 1] : null;
  const table = LEAGUES.map(() => new Map()), ex = {}, empty = [];
  for (let i = 0; i < LEAGUES.length; i++) {
    const [code, league] = LEAGUES[i];
    for (const type of TYPES) {
      const j = await load(code, league, type, from);
      if (!j || !j.lines.length) { console.warn('no ' + type + ' prices for ' + league); if (!PERMANENT.includes(code)) empty.push(code + ': no ' + type + ' prices'); continue; }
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
  const q = (k) => (/^[a-z_]+$/.test(k) ? k : k.indexOf('\'') < 0 ? '\'' + k + '\'' : JSON.stringify(k));
  const show = (v) => '[' + v.map((x) => (x === null ? 'null' : x < 1e-6 ? x.toFixed(10) : String(x))).join(', ') + ']';
  const lines = Object.keys(KEYS).map((k) => [k, row(KEYS[k])]);
  const missing = lines.filter((l) => !l[1]).map((l) => KEYS[l[0]]);
  const all = new Set([].concat(...table.map((t) => [...t.keys()])));
  [...all].filter((n) => NAMED.some((r) => r.test(n)) && SAFE.test(n)).sort().forEach((n) => lines.push([n, row(n)]));
  taken.sort((a, b) => a - b);
  const day = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }), last = taken[taken.length - 1];
  // a run that passes midnight is still one day's prices
  const date = from ? day.formatRange(taken[0], last).replace(/\s*–\s*/, '–') : day.format(last);
  const got = lines.filter((l) => l[1]);
  const wrong = empty.concat(trouble({ leagues: LEAGUES.map((l) => l[0]), exPerDiv: ex, p: Object.fromEntries(got) }, fs.existsSync(FILE) ? require(FILE) : null) || []).join('; ');
  if (wrong && !process.argv.includes('--force')) throw new Error('these prices look wrong, so src/prices.js stays as it is (' + wrong + ')');
  const out = `/* poe.ninja averages in divines: [${LEAGUES.map((l) => l[1]).join(', ')}]. Written by scripts/prices.js (npm run prices). */
(function (root) {
  var PRICES = {
    date: '${date}',
    leagues: [${LEAGUES.map((l) => '\'' + l[0] + '\'').join(', ')}],   // the columns
    exPerDiv: { ${LEAGUES.map((l) => l[0] + ': ' + ex[l[0]]).join(', ')} },
    p: {
${got.map((l) => '      ' + q(l[0]) + ': ' + show(l[1])).join(',\n')}
    }
  };
  root.PRICES = PRICES;
  if (typeof module !== 'undefined') module.exports = PRICES;
})(typeof window !== 'undefined' ? window : globalThis);
`;
  fs.writeFileSync(FILE, out);
  console.log('src/prices.js: ' + got.length + ' prices, ' + date + (missing.length ? '; no price for ' + missing.join(', ') : ''));
}

/* The daily job: one bad day is a warning, and the prices there are stay. */
function failed(e) {
  e.message = String(e.message).replace(/\s+/g, ' ');
  const age = process.argv.includes('--daily') ? (Date.now() - Date.parse(require(FILE).date)) / 864e5 : Infinity;
  if (age < 4) { console.log('::warning title=No new prices today::' + e.message); return; }
  console.error((isFinite(age) ? '::error title=No new prices for ' + Math.floor(age) + ' days::' : '') + e.message);
  process.exitCode = 1;
}
if (require.main === module) main().catch(failed);
else module.exports = { trouble, SAFE, NAMED, LEAGUES };
