/* Checks on the prices of the day (src/prices.js), which a daily job refreshes and puts on the site by itself
   (.github/workflows/prices.yml): nothing else reads them before players do. The planner's own tests use fixed prices. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const PRICES = require('../src/prices.js');
const { trouble, SAFE } = require('../scripts/prices.js');
const { createEngine } = require('../src/engine.js');
const DATA = require('../data/data.json');
global.window = global.window || {};
require('../src/specials.js');
const SPECIALS = global.window.SPECIALS;
const LEAGUES = ['sc', 'hc', 'ea', 'std'];

test('the prices of the day are a full table, and the page is built from it', () => {
  assert.deepEqual(PRICES.leagues, LEAGUES);
  assert.equal(trouble(PRICES, null), '');
  Object.entries(PRICES.p).forEach(([k, row]) => {
    assert.ok(SAFE.test(k) || /^[a-z_]+$/.test(k), k);
    assert.equal(row.length, 4, k);
    row.forEach((v) => assert.ok(v === null || (typeof v === 'number' && v > 0), k));
  });
  assert.deepEqual(PRICES.p.divine, [1, 1, 1, 1]);
  assert.match(PRICES.date, /^[A-Z][a-z]+ \d{1,2}(–[A-Za-z\d ,]+)?, 20\d\d$/);
  const src = fs.readFileSync(path.join(__dirname, '../src/prices.js'), 'utf8');
  assert.ok(fs.readFileSync(path.join(__dirname, '../docs/index.html'), 'utf8').includes(src), 'run npm run build');
});

test('with the prices of the day, every special craft has steps, a cost and advice in every league', () => {
  const E = createEngine(DATA, PRICES);
  SPECIALS.list.forEach((sp) => {
    const T = E.specialTargets(sp).targets.map((l) => l.map((mi) => ({ f: E.MODS[mi].f, mi, lv: E.MODS[mi].l }))), b = E.BASE[sp.base];
    assert.ok(b && T.flat().length > 2, sp.base);
    LEAGUES.forEach((league) => {
      E.setLeague(league);
      const at = sp.base + ' in ' + league;
      const d = { cls: b.c, base: b.n, ilvl: 82, league, runeforge: !!sp.runeforge, targets: T };
      let st = { rarity: 'none', mods: [], done: {}, skip: {} };
      const steps = E.plan(d, st);
      assert.ok(steps.length > 2, at);
      assert.ok(E.planCost(d, steps).div >= 0, at);
      const cp = E.costPlan(d, st, { steps });
      assert.ok(cp && (cp.capped || cp.avg.div >= 0), at);
      // the item each step expects, and that item with a junk mod in the way: the advice when a roll misses
      for (let i = 0; i < 14; i++) {
        const s = E.nextStep(d, st);
        [s, st.rarity === 'rare' ? E.nextStep(d, Object.assign({}, st, { mods: st.mods.concat([0, 1].filter((x) => st.mods.filter((m) => m.s === x).length < E.slotsFor(d, st)[x]).map((x) => ({ id: E.newId(), s: x, mi: null, pseudo: 'junk', mark: 'junk' }))) })) : s].forEach((q) => {
          assert.doesNotMatch([q.title, q.how, q.note].concat((q.options || []).flatMap((o) => [o.label, o.text])).join(' '), /NaN|undefined|Infinity/, at + ': ' + q.title);
          (q.options || []).forEach((o) => assert.ok(!(o.exp < 0) && !Number.isNaN(o.exp), at + ': ' + o.label));
        });
        if (s.kind === 'done' || !s.project) break;
        st = E.apply(st, s.project);
        if (st.rarity === 'none') break;
      }
    });
  });
});

test('prices that look wrong are refused, and so is a name that isn’t one', () => {
  const copy = () => JSON.parse(JSON.stringify(PRICES)), with_ = (f) => { const p = copy(); f(p); return trouble(p, PRICES); };
  assert.equal(with_(() => {}), '');
  assert.equal(with_((p) => { p.exPerDiv.sc *= 2; p.p.annul[0] *= 3; }), '', 'prices may move');
  assert.match(with_((p) => { p.exPerDiv.sc *= 10; }), /^sc: \d+ exalts to a divine, it was /);
  assert.match(with_((p) => { delete p.exPerDiv.hc; }), /^hc: no exchange rate/);
  assert.match(with_((p) => { p.p.chaos[0] = null; }), /^sc: no price for chaos/);
  assert.match(with_((p) => { p.p.chaos[1] = Infinity; }), /^hc: a price that isn’t one/);
  assert.match(with_((p) => { Object.keys(p.p).forEach((k, i) => { if (i % 2 && !/^[a-z]+$/.test(k)) p.p[k][0] = null; }); }), /^sc: \d+ prices, there were/);
  ['Astrid\'s Creativity', 'Potent Liquid Contempt', 'Ancient Jawbone', 'Bloodvial of Komaki'].forEach((n) => assert.ok(SAFE.test(n), n));
  ['Alloy\'); alert(1); (\'Alloy', '</script><script>x()</script> Alloy', 'Liquid \\', 'Liquid "x"', 'Liquid \n', ''].forEach((n) => assert.ok(!SAFE.test(n), n));
});
