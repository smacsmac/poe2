/* Crafting planner engine. Pure functions over the game data; no DOM. */
(function (root) {
  'use strict';

  var SIDE = ['prefix', 'suffix'];
  var SIDE_CAP = ['Prefix', 'Suffix'];
  var HAND = ['Sinistral', 'Dextral'];
  var ESS_EARLY = { lesser: 1, normal: 1, greater: 1 };
  var ESS_LATE = { perfect: 1, corrupted: 1 };

  function createEngine(DATA, PRICES) {
    var MODS = DATA.mods.map(function (r, i) {
      return { i: i, s: r[0], f: r[1], l: r[2], x: DATA.texts[r[3]], src: r[4], lich: r[5] || null };
    });
    var FAMS = DATA.fams.map(function (f, i) { return { i: i, s: f.s, g: f.g, t: f.t, c: f.c, q: f.q || 0 }; });
    var CLASS = {};
    DATA.classes.forEach(function (c) { CLASS[c.id] = c; });
    var BASE = Object.create(null);   // no prototype: a base named "constructor" or "toString" finds nothing
    DATA.bases.forEach(function (b) { BASE[b.n] = b; });
    /* Names from older saves and guides (patch 1.0 renamed some bases) -> the name now. */
    var ALIAS = Object.create(null);
    Object.keys(DATA.alias || {}).forEach(function (n) { if (!BASE[n]) ALIAS[n] = DATA.alias[n]; });
    function baseName(n) { return BASE[n] ? n : ALIAS[n] || null; }
    /* Price leagues, the columns of prices.js: softcore and hardcore of the current league, then the permanent ones
       (Early Access, Standard). A code of a league that ended reads as softcore. */
    var COLS = PRICES.leagues || ['sc', 'hc'];
    function lgOf(lg) { return COLS.indexOf(lg) >= 0 ? lg : 'sc'; }
    var LEAGUE = 'sc';
    function setLeague(lg) { LEAGUE = lgOf(lg); }
    /* Cheapest first (unknown prices last), then the higher mod level. */
    function byPrice(list) {
      return list.slice().sort(function (a, b) {
        var pa = guess(a.name, LEAGUE), pb = guess(b.name, LEAGUE);
        if (pa === null && pb !== null) return 1;
        if (pb === null && pa !== null) return -1;
        if (pa !== null && pb !== null && pa !== pb) return pa - pb;
        return b.l - a.l;
      });
    }

    /* ---------- naming ---------- */
    var FLAT = new Set(DATA.fams.map(function (f) { var m = /^\+# to (.+)$/.exec(f.t); return m ? m[1].toLowerCase() : ''; }));
    function cleanLine(t) {
      // Time-Lost jewels: what they change is the mod, whose passives they change comes first
      var r = /^(Small|Notable) Passive Skills in Radius also grant (.+)$/.exec(t);
      if (r) return (r[1] === 'Small' ? 'Small passives' : 'Notables') + ' in radius: ' + cleanLine(r[2]);
      // "% Armour" next to "Armour", where an item can have both the flat and the increased one
      var inc = /^#% increased (.+)$/.exec(t);
      if (inc && FLAT.has(inc[1].toLowerCase())) return '% ' + inc[1];
      t = t.replace(/([a-z]) \+?#%? of /gi, '$1 ')         // "Gain #% of Damage as Extra Fire Damage"
        .replace(/^(.+?) have \+#%? (?:to )?/, '$1: ')     // "Minions have +#% to Chaos Resistance"
        .replace(/ \+# times? /, ' extra times ').replace(/ \+#%? /g, ' ').replace(/ \([^()]*#[^()]*\)/g, '');
      return t.replace(/^\+?#%? ?/, '').replace(/^(to |increased |reduced |of )/i, '')
        .replace(/#%?/g, '').replace(/\s+/g, ' ').replace(/^\s*(to |increased )/i, '').replace(/ (by|of)\s*$/, '').trim();
    }
    function famName(f) {
      var fam = FAMS[f];
      if (/^\+# (Prefix|Suffix) Modifier allowed$/.test(fam.t)) return fam.t.replace('#', '1');
      // one sentence the game breaks over two lines stays one ("... Corrupted Blood on / Hit equal to ...")
      var parts = fam.t.replace(/ (can|on|an) \/ /g, ' $1 ').split(' / ').map(cleanLine);
      var s = parts.join(' + ');
      return s.replace(/^(% )?(.)/, function (_, pc, ch) { return (pc || '') + ch.toUpperCase(); });
    }
    function modText(mi) { return MODS[mi].x; }

    /* ---------- catalog: what can roll on a base at an item level ---------- */
    var catCache = {};
    function catalog(baseName, ilvl) {
      var key = baseName + '|' + ilvl;
      if (catCache[key]) return catCache[key];
      var b = BASE[baseName] || BASE[ALIAS[baseName]];
      if (!b) return null;
      var cls = b.c;
      var byFam = new Map();
      function fam(f) {
        if (!byFam.has(f)) {
          byFam.set(f, { f: f, s: FAMS[f].s, t: FAMS[f].t, c: FAMS[f].c, name: famName(f), tiers: [], essence: [], alloy: [], lich: [], gen: [], other: [], blood: [], rune: [] });
        }
        return byFam.get(f);
      }
      // How each mod gets onto this base (the first way listed counts): roll, essence, alloy, lich, tree, other, blood, rune
      var kind = new Map();
      function is(mi, k) { if (!kind.has(mi)) kind.set(mi, k); }
      /* Numbers a family's tiers over every level (T1 is its best on this base) and keeps the ones the item level allows. */
      function tiered(rows, put) {
        var by = new Map();
        rows.forEach(function (r) { var f = MODS[r.mi].f, k = f + '|' + (r.rune || ''); if (!by.has(k)) by.set(k, []); by.get(k).push(r); });
        by.forEach(function (list) {
          list.sort(function (a, b) { return b.l - a.l; });
          list.forEach(function (r, i) { r.tier = i + 1; if (r.l <= ilvl) put(fam(MODS[r.mi].f), r); });
        });
      }
      // Tiers are numbered like the game does: T1 is the family's best tier on this base, even when the item level
      // is too low for it (an item level 80 base's best cold resistance is then T2)
      tiered(DATA.pools[b.p].map(function (mi) { return { mi: mi, l: MODS[mi].l }; }), function (F, r) { F.tiers.push(r); is(r.mi, 'roll'); });
      DATA.ess.forEach(function (e) {
        var mi = e.m[cls];
        if (mi === undefined) return;
        if (mi === 'DEF3') mi = DATA.def68[String(b.p)];
        if (mi === undefined || mi === null) return;
        var row = { name: e.n, tier: e.tier, mi: mi, l: MODS[mi].l };
        if (e.of) row.of = e.of;   // it adds this mod one time in `of`
        if (e.n === 'Essence of the Breach') row.fract = true;   // its mod comes out Fractured
        fam(MODS[mi].f).essence.push(row);
        is(mi, 'essence');
      });
      DATA.alloys.forEach(function (a) {
        var list = a.m[cls];
        if (!list || !list.length) return;
        var pick = null;
        list.forEach(function (mi) { if (MODS[mi].l <= ilvl && (!pick || MODS[mi].l > MODS[pick].l)) pick = mi; });
        if (pick === null) pick = list[0];
        fam(MODS[pick].f).alloy.push({ name: a.n, mi: pick, l: MODS[pick].l });
        is(pick, 'alloy');
      });
      // Liquid Emotions do on a rare jewel what an alloy does, with a mod that depends on the jewel. Two of them add a
      // prefix or a suffix, and the game doesn't say how it picks: miss is the other one
      DATA.alloys.forEach(function (a) {
        var list = a.b && a.b[b.n];
        (list || []).forEach(function (mi, i) {
          var row = { name: a.n, mi: mi, l: MODS[mi].l, emo: true };
          if (list.length > 1) { row.of = list.length; row.miss = list[1 - i]; }
          if (a.fract) row.fract = true;   // its mod comes out Fractured
          fam(MODS[mi].f).alloy.push(row);
          is(mi, 'alloy');
        });
      });
      DATA.desec[b.p].forEach(function (mi) {
        var m = MODS[mi];
        if (!m.lich || m.l > Math.max(ilvl, 65)) return;
        fam(m.f).lich.push({ mi: mi, l: m.l, lich: m.lich });
        is(mi, 'lich');
      });
      // Since 1.0: the Genesis Tree's caster and minion mods (only on rings and belts it grows), Otherworldly mods (an
      // Altered Collarbone), Bloodforged mods (a Bloodvial and the Reforging Bench) and the sets a rune unlocks
      tiered((DATA.gen[b.p] || []).map(function (x) { return { mi: x[0], l: MODS[x[0]].l, minion: x[1] === 1 }; }), function (F, r) { F.gen.push(r); is(r.mi, 'tree'); });
      (DATA.other[b.p] || []).forEach(function (mi) { fam(MODS[mi].f).other.push({ mi: mi, l: MODS[mi].l }); is(mi, 'other'); });
      (DATA.blood[b.p] || []).forEach(function (x) {
        if (MODS[x[0]].l > ilvl) return;
        fam(MODS[x[0]].f).blood.push({ mi: x[0], l: MODS[x[0]].l, vials: x[1].split(' or ').map(function (v) { return 'Bloodvial of ' + v; }) });
        is(x[0], 'blood');
      });
      var runeRows = [], sets = DATA.rune[b.p] || {};
      Object.keys(sets).forEach(function (r) { sets[r].forEach(function (mi) { runeRows.push({ mi: mi, l: MODS[mi].l, rune: r }); }); });
      tiered(runeRows, function (F, r) { F.rune.push(r); is(r.mi, 'rune'); });
      var sides = [[], []];
      byFam.forEach(function (F) {
        F.tiers.sort(function (a, b) { return b.l - a.l; });
        F.rollable = F.tiers.length > 0;
        F.top = F.rollable ? F.tiers[0].mi : (F.alloy[0] || F.lich[0] || F.essence[0] || F.gen[0] || F.other[0] || F.rune[0] || F.blood[0] || {}).mi;
        // the one way it gets on the item when it doesn't roll there, for the picker's tag
        F.only = F.rollable ? null : F.alloy.length ? 'alloy' : F.essence.length ? 'essence' : F.lich.length ? 'lich' : F.gen.length ? 'tree' : F.other.length ? 'other' : F.rune.length ? 'rune' : F.blood.length ? 'blood' : null;
        sides[F.s].push(F);
      });
      var order = ['Life', 'Mana & spirit', 'Defences', 'Resistances', 'Attributes', 'Damage', 'Critical', 'Speed', 'Spells', 'Skill levels', 'Minions & allies', 'Other'];
      sides.forEach(function (list) {
        list.sort(function (a, b) {
          var oa = order.indexOf(a.c), ob = order.indexOf(b.c);
          if (oa !== ob) return oa - ob;
          var ha = a.t.indexOf(' / ') > -1 ? 1 : 0, hb = b.t.indexOf(' / ') > -1 ? 1 : 0;
          return (b.rollable - a.rollable) || (ha - hb) || a.name.localeCompare(b.name);
        });
      });
      // Grasping Mail and its Verisium Anvil versions roll ring mods too: mark the ones that come from the ring pool
      if (b.rp !== undefined) {
        var plain = new Set(DATA.pools[b.rp].map(function (mi) { return MODS[mi].f; }));
        byFam.forEach(function (F) { if (F.rollable && !plain.has(F.f)) F.ring = true; });
      }
      // On a base whose only defence is Runic Ward (Runefather's Grasping Mail), increased Armour, Evasion or
      // Energy Shield has nothing to increase
      if (wardOnly(b)) byFam.forEach(function (F) { if (LOCAL_DEF.test(F.t.split(' / ')[0])) F.dead = F.t.indexOf(' / ') > -1 ? 'part' : true; });
      var caps = (CLASS[cls].cap || [3, 3]).slice();
      String(b.im || '').split('\n').forEach(function (line) {
        var mm = /^([+-]\d+) (Prefix|Suffix) Modifiers? allowed/.exec(line);
        if (mm) caps[mm[2] === 'Prefix' ? 0 : 1] += parseInt(mm[1], 10);
      });
      caps = caps.map(function (c) { return Math.max(0, c); });
      // jewel mods all have mod level 1, so a Greater or Perfect orb does nothing a plain one doesn't
      var flat = DATA.pools[b.p].every(function (mi) { return MODS[mi].l <= 1; });   // jewels
      var cat = { base: b, cls: cls, ilvl: ilvl, orbLv: flat ? 0 : ilvl, flat: flat, magic: !!CLASS[cls].mg, sides: sides, byFam: byFam, caps: caps, kind: kind, routes: new Map() };
      catCache[key] = cat;
      return cat;
    }
    /* A mod's best values, added up: compares mods whose levels don't (an Otherworldly mod is level 1). */
    function strength(mi) { return strengthOf(MODS[mi].x); }
    function strengthOf(text) {
      return (text.replace(/\((-?[\d.]+)-(-?[\d.]+)\)/g, function (x, a, b) { return String(Math.max(Math.abs(parseFloat(a)), Math.abs(parseFloat(b)))); })
        .match(/\d+(?:\.\d+)?/g) || []).reduce(function (n, v) { return n + parseFloat(v); }, 0);
    }
    var BY_LEVEL = { roll: 1, essence: 1, alloy: 1, lich: 1 };
    /* Is this mod the target or better? By level within one way of getting it (a better tier asks a higher level), by
       value between the ones 1.0 added and the rest. */
    function meets(cat, mi, t) {
      if (mi === t.mi) return true;
      if (MODS[mi].f !== t.f) return false;
      var a = cat.kind.get(mi) || 'roll', b = cat.kind.get(t.mi) || 'roll';
      if (a === b || (BY_LEVEL[a] && BY_LEVEL[b])) return MODS[mi].l >= t.lv;
      return strength(mi) >= strength(t.mi);
    }

    /* ---------- special bases: Grasping Mail and the Runefather's ---------- */
    var FATHER = "Runefather's Grasping Mail";
    var LOCAL_DEF = /^#% increased (Armour|Evasion Rating|Evasion|Energy Shield)((, | and )(Armour|Evasion Rating|Evasion|Energy Shield))*$/;
    function rollsRing(b) { return !!b && b.rp !== undefined; }
    function wardOnly(b) { return !!(b && b.ar && b.ar.Ward && !b.ar.Armour && !b.ar.Evasion && !b.ar.EnergyShield); }
    function isFather(b) { return !!b && b.n === FATHER; }
    /* What to buy or start from: the Runefather's is made from a Grasping Mail at the Verisium Anvil. */
    function buyName(baseName) { return baseName === FATHER ? 'Grasping Mail' : baseName; }
    function special(baseName) {
      var b = BASE[baseName];
      return { ring: rollsRing(b), father: isFather(b), wardOnly: wardOnly(b), from: isFather(b) ? 'Grasping Mail' : null };
    }
    /* The Runefather's Grasping Mail is a Grasping Mail changed three times at the Verisium Anvil; the mods stay. */
    var ANVIL = [
      { key: 'runeforge', title: 'Runeforge it', from: 'Grasping Mail', to: 'Runeforged Grasping Mail', mats: [{ k: 'xverisium', n: 'Exceptional Verisium', q: 5 }],
        how: 'The first of three changes at the Anvil that make a Runefather’s Grasping Mail. The Anvil offers four versions: take the Str/Dex/Int one (215 base Runic Ward), the one with all three attributes, like the Runefather’s.' },
      { key: 'runemaster', title: 'Runemaster it', from: 'Runeforged Grasping Mail', to: 'Runemastered Grasping Mail', mats: [],
        how: 'The second change. Again take the Str/Dex/Int version (322 base Runic Ward).' },
      { key: 'runefather', title: 'Make it the Runefather’s', from: 'Runemastered Grasping Mail', to: FATHER, mats: [],
        how: 'The last change: 550 base Runic Ward, and no Armour, Evasion or Energy Shield left.' }
    ];
    function anvilStep(done) {
      var i = ANVIL.findIndex(function (a) { return !done[a.key]; });
      if (i < 0) return null;
      var a = ANVIL[i], rest = ANVIL.slice(i).map(function (x) { return x.key; });
      return { kind: 'finish', key: a.key, title: a.title,
        how: 'At the Verisium Anvil, turn your ' + a.from + ' into ' + an(a.to) + '. ' + a.how + ' Check the preview before you commit. Your mods stay.',
        mats: a.mats.slice(),
        note: a.mats.length ? null : 'The app doesn’t know what this change takes yet, so the costs leave it out: the Anvil shows it.',
        outcomes: [{ label: 'Done', o: { type: 'finish', key: a.key } },
          { label: 'It’s already a Runefather’s', free: true, o: { type: 'finish', keys: rest } },
          { label: 'Skip', o: { type: 'finish', keys: rest } }],
        project: { type: 'finish', key: a.key } };
    }

    /* Options a target picker can offer for one family: rollable tiers plus special sources. Only one Genesis Tree or
       rune tier shares a family with rolled ones on gloves (Critical Hit Chance), hence the longer labels there. */
    function tierOptions(cat, f) {
      var F = cat.byFam.get(f);
      if (!F) return [];
      var out = [];
      F.tiers.forEach(function (t) {
        var ess = F.essence.filter(function (e) { return e.mi === t.mi; }).map(function (e) { return e.name; });
        out.push({ mi: t.mi, l: t.l, label: 'T' + t.tier, kind: 'roll', ess: ess });
      });
      F.essence.forEach(function (e) {
        if (F.tiers.some(function (t) { return t.mi === e.mi; })) return;
        if (out.some(function (o) { return o.mi === e.mi; })) return;
        out.push({ mi: e.mi, l: e.l, label: 'Essence', kind: 'essence', ess: [e.name] });
      });
      F.alloy.forEach(function (a) { out.push({ mi: a.mi, l: a.l, label: a.emo ? 'Emotion' : 'Alloy', kind: 'alloy', src: a.name }); });
      F.lich.forEach(function (d) { out.push({ mi: d.mi, l: d.l, label: 'Desecrated', kind: 'lich', src: d.lich }); });
      F.gen.forEach(function (g) { out.push({ mi: g.mi, l: g.l, label: 'T' + g.tier, kind: 'tree', src: g.minion ? 'Minion' : 'Caster' }); });
      F.other.forEach(function (x) { out.push({ mi: x.mi, l: x.l, label: 'Otherworldly', kind: 'other' }); });
      F.rune.forEach(function (r) { out.push({ mi: r.mi, l: r.l, label: (F.rollable ? 'Rune T' : 'T') + r.tier, kind: 'rune', src: r.rune }); });
      F.blood.forEach(function (x) { out.push({ mi: x.mi, l: x.l, label: 'Bloodforged', kind: 'blood', src: x.vials.join(' or ') }); });
      return out;
    }
    /* Kinds with numbered tiers: the ones to search when only a value is known. */
    function tierKind(o) { return o.kind === 'roll' || o.kind === 'tree' || o.kind === 'rune'; }

    /* How a target can be obtained on this base. */
    function methods(cat, t) {
      var key = LEAGUE + '|' + t.mi + '|' + t.lv, had = cat.routes.get(key);
      if (!had) { had = routes(cat, t); cat.routes.set(key, had); }
      return had;
    }
    function routes(cat, t) {
      var F = cat.byFam.get(t.f);
      var m = { slam: false, essEarly: [], essLate: [], alloy: [], lich: [], tree: [], other: [], blood: [], rune: null, impossible: true };
      if (!F) return m;
      function ok(x) { return meets(cat, x.mi, t); }
      m.slam = F.tiers.some(ok);
      F.essence.filter(ok).forEach(function (e) {
        if (ESS_EARLY[e.tier]) m.essEarly.push(e); else if (ESS_LATE[e.tier]) m.essLate.push(e);
      });
      m.alloy = F.alloy.filter(ok); m.lich = F.lich.filter(ok);
      m.tree = F.gen.filter(ok); m.other = F.other.filter(ok); m.blood = F.blood.filter(ok);
      m.essEarly = byPrice(m.essEarly); m.essLate = byPrice(m.essLate); m.alloy = byPrice(m.alloy);
      var craft = m.essEarly.length + m.essLate.length + m.alloy.length > 0, reveal = m.lich.length + m.other.length > 0;
      m.craftOnly = !m.slam && !m.lich.length && craft;
      m.desecOnly = !m.slam && reveal && !m.craftOnly;
      var none = !m.slam && !craft && !reveal;
      // the rune to socket before it can roll, when nothing else gives it
      m.rune = none ? (byPrice(F.rune.filter(ok).map(function (r) { return { name: r.rune, l: r.l }; }))[0] || {}).name || null : null;
      m.bloodOnly = none && !m.rune && m.blood.length > 0;
      m.treeOnly = none && !m.rune && !m.bloodOnly && m.tree.length > 0;
      m.desec = m.slam || reveal;
      m.impossible = none && !m.rune && !m.bloodOnly && !m.treeOnly;
      return m;
    }
    /* Runes on the item that let it roll another set of mods: kept in st.done as 'rune:<name>', and a mod from such a
       set on the item means its rune is in too (these runes are Socket-bound). */
    function runeKey(name) { return 'rune:' + name; }
    function runesOn(st, cat) {
      var on = {};
      Object.keys((st && st.done) || {}).forEach(function (k) { if (k.indexOf('rune:') === 0 && st.done[k]) on[k.slice(5)] = true; });
      if (cat) ((st && st.mods) || []).forEach(function (m) {
        if (m.mi === null || m.mi === undefined || cat.kind.get(m.mi) !== 'rune') return;
        var r = cat.byFam.get(MODS[m.mi].f).rune.find(function (x) { return x.mi === m.mi; });
        if (r) on[r.rune] = true;
      });
      return on;
    }

    /* ---------- odds (every tier weighted equally: real spawn weights are not in the game data) ---------- */
    /* What can come up on these sides: { total, per: family -> tiers }. `on` is the runes that add their sets, and
       extra.lich / extra.other adds what a desecration can offer on top. */
    function weights(cat, sides, floor, exclude, on, extra) {
      var total = 0, per = new Map();
      sides.forEach(function (s) {
        cat.sides[s].forEach(function (F) {
          if (exclude.has(F.f)) return;
          var elig = [], tiers = F.tiers;
          var sets = on ? F.rune.filter(function (r) { return on[r.rune]; }) : [];
          if (sets.length) tiers = tiers.concat(sets).sort(function (a, b) { return b.l - a.l; });
          if (tiers.length) {
            elig = tiers.filter(function (t) { return t.l >= floor; });
            if (!elig.length) elig = [tiers[0]];
          }
          if (extra && extra.lich) elig = elig.concat(F.lich);
          if (extra && extra.other) elig = elig.concat(F.other);
          if (!elig.length) return;
          per.set(F.f, elig);
          total += elig.length;
        });
      });
      return { cat: cat, total: total, per: per };
    }
    function hitShare(W, targets) {
      if (!W.total) return 0;
      var h = 0;
      targets.forEach(function (t) {
        var e = W.per.get(t.f) || [];
        h += e.filter(function (x) { return meets(W.cat, x.mi, t); }).length;
      });
      return h / W.total;
    }
    function oddsLabel(p) {
      if (p <= 0) return 'not possible here';
      if (p >= 0.995) return 'certain';
      if (p >= 0.5) return Math.round(p * 100) + '%';
      return '≈1 in ' + Math.max(2, Math.round(1 / p));
    }

    /* ---------- prices ---------- */
    function price(key, league) {
      var row = PRICES.p[key];
      if (!row) return null;
      var v = row[COLS.indexOf(lgOf(league))];
      return v === null || v === undefined ? null : v;
    }
    /* A price to choose with, never shown: where nobody trades an item in this league, what it costs in the current
       one, so an unknown price doesn't read as free. */
    function guess(key, league) {
      var v = price(key, league);
      if (v === null) v = price(key, 'sc');
      return v === null ? price(key, 'hc') : v;
    }
    /* sum: what's priced; guess: the same with a stand-in for each unknown price (to compare choices, never shown). */
    function matsCost(mats, league) {
      var sum = 0, known = true, g = 0;
      mats.forEach(function (m) {
        var v = price(m.k, league), n = m.q || 1;
        if (v === null) { known = false; g += (guess(m.k, league) || 0) * n; } else { sum += v * n; g += v * n; }
      });
      return { sum: sum, known: known, guess: g };
    }

    function aboutDiv(v) { return v < 1 ? 'under 1 div' : 'about ' + (v < 10 ? Math.round(v * 10) / 10 : Math.round(v)) + ' div'; }

    function isArmour(cls) { return /^(helmet|body|gloves|boots|shield|buckler|focus)$/.test(cls); }
    function isMartial(cls) { return CLASS[cls].g === 'Martial weapon'; }
    function isCaster(cls) { return CLASS[cls].g === 'Caster weapon'; }
    function isWeapon(cls) { return isMartial(cls) || isCaster(cls); }
    /* What the game calls jewellery: amulets and rings ("Armour, Belt or Jewellery" in its own texts). */
    function isJewel(cls) { return cls === 'amulet' || cls === 'ring'; }
    /* Augment sockets: armour, weapons and off-hands except quivers, plus the few jewellery bases made for socketed
       items. Bejewelled bases (ns) have jewel sockets and can't get any. */
    function socketable(b) { return !!b && !b.ns && (isArmour(b.c) || isWeapon(b.c) || /Socketed Items/.test(b.im || '')); }
    /* How many Artificer's Orbs can normally add: two on body armour and two-handed weapons, one on the rest. */
    function normalSockets(b) { return !socketable(b) ? 0 : /^(body|staff|bow|crossbow|mace2|qstaff|talisman|sword2|trap)$/.test(b.c) ? 2 : 1; }

    /* What can raise the number of mods an item takes: Serle's Triumph, a rune ("+1 Suffix Modifier allowed"), and the
       jewel mods "+1 Prefix/Suffix Modifier allowed" from a Potent Liquid Contempt. The side a mod adds to, or -1. */
    function capSide(mi) {
      var m = mi === null || mi === undefined ? null : /^\+1 (Prefix|Suffix) Modifier allowed$/.exec(MODS[mi].x);
      return !m ? -1 : m[1] === 'Prefix' ? 0 : 1;
    }
    /* Mods each side of the item takes as it is now. A magic item holds one of each whatever it carries here: nobody
       has shown the rune working on one. */
    function capsNow(cat, st) {
      if (st.rarity === 'magic' || cat.magic) return cat.caps.map(function (c) { return Math.min(1, c); });
      var c = rawCaps(cat, st);
      if (serleIn(cat, st)) c[1] += 1;
      return c;
    }
    function rawCaps(cat, st) {
      var c = cat.caps.slice();
      st.mods.forEach(function (m) { var x = capSide(m.mi); if (x >= 0) c[x] += 1; });
      return c;
    }
    /* Serle's Triumph is in: recorded, or the item has a suffix more than it could hold without it. */
    function serleIn(cat, st) {
      if (st.done && st.done.serle) return true;
      return st.rarity === 'rare' && socketable(cat.base) && st.mods.filter(function (m) { return m.s === 1; }).length > rawCaps(cat, st)[1];
    }
    /* The same once the design is on it, for the Design's boxes and what the plan counts on. */
    function capsOf(design) {
      var cat = catalog(design.base, design.ilvl), c = cat.caps.slice();
      if (cat.magic) return c.map(function (x) { return Math.min(1, x); });
      if (design.serle && socketable(cat.base)) c[1] += 1;
      (design.targets || []).forEach(function (side) { (side || []).forEach(function (t) { var x = t ? capSide(t.mi) : -1; if (x >= 0) c[x] += 1; }); });
      return c;
    }

    /* How many rows the Forge shows per side: what the design wants, or what the item already takes. */
    function slotsFor(design, st) {
      var a = capsOf(design), cat = catalog(design.base, design.ilvl), b = st && st.rarity === 'rare' && !cat.magic ? capsNow(cat, st) : a;
      return a.map(function (x, i) { return Math.max(x, b[i]); });
    }
    /* Targets ([[mi], [mi]]) with more suffixes than the base holds: only Serle's Triumph makes room for them. */
    function needsSerle(base, targets) {
      return !!BASE[base] && socketable(BASE[base]) && (targets[1] || []).filter(function (x) { return x !== null && x !== undefined; }).length > catalog(base, 82).caps[1];
    }

    /* Catalysts: quality that raises the mods of one type, on rings, amulets and Grasping Mail; the Refined ones do
       the same for jewels. A family's `q` has a bit for each, from the game's own mod tags. */
    var CATALYST = [['Reaver', 'Attack'], ['Adaptive', 'Attribute'], ['Sibilant', 'Caster'], ['Chayula\'s', 'Chaos'], ['Tul\'s', 'Cold'], ['Carapace', 'Armour, Evasion and Energy Shield'], ['Xoph\'s', 'Fire'],
      ['Flesh', 'Life'], ['Esh\'s', 'Lightning'], ['Neural', 'Mana'], ['Necrotic', 'Minion'], ['Uul-Netol\'s', 'Physical'], ['Skittering', 'Speed']].map(function (c) { return { n: c[0] + ' Catalyst', type: c[1] }; });
    function takesCatalyst(b) { return isJewel(b.c) || b.c === 'jewel' || rollsRing(b); }
    function catalystName(b, i) { return (b.c === 'jewel' ? 'Refined ' : '') + CATALYST[i].n; }
    /* Whether 20% more does anything to a mod: "+1 to Level" stays +1, since the game rounds down. */
    function qualityHelps(mi) {
      return (MODS[mi].x.match(/\d+(?:\.\d+)?/g) || []).some(function (n) { return n.indexOf('.') > -1 || Math.floor(+n * 1.2 + 1e-9) > +n; });
    }
    /* The catalysts that raise mods on this base, the one that raises the most first: [{k, n, type, mis}]. */
    function catalystsFor(b, mis) {
      if (!takesCatalyst(b)) return [];
      return CATALYST.map(function (c, i) {
        var k = catalystName(b, i);
        return { i: i, k: k, n: k.replace(/'/g, '’'), type: c.type, mis: mis.filter(function (mi) { return (FAMS[MODS[mi].f].q >> i) & 1 && qualityHelps(mi); }) };
      }).filter(function (c) { return c.mis.length; }).sort(function (a, c) { return c.mis.length - a.mis.length || a.i - c.i; });
    }

    /* ---------- state analysis ---------- */
    function targetsOf(design, st) {
      var skip = (st && st.skip) || {};
      return [0, 1].map(function (s) { return (design.targets[s] || []).filter(function (t) { return t && !skip[t.f]; }); });
    }
    function analyze(cat, design, st) {
      var T = targetsOf(design, st);
      var sides = [0, 1].map(function (s) {
        return { s: s, mods: [], hits: [], keeps: [], junk: [], low: [], unfilled: [], open: 0, removable: [], junkRem: [] };
      });
      st.mods.forEach(function (m) { sides[m.s].mods.push(m); });
      var present = new Set();
      st.mods.forEach(function (m) { if (m.mi !== null && m.mi !== undefined) present.add(MODS[m.mi].f); });
      sides.forEach(function (S) {
        var filled = new Set();
        S.mods.forEach(function (m) {
          var mod = (m.mi !== null && m.mi !== undefined) ? MODS[m.mi] : null;
          var t = mod ? T[S.s].find(function (x) { return x.f === mod.f; }) : null;
          var status;
          m.accepted = false;
          m.counts = false;
          if (m.mark === 'junk') status = 'junk';
          else if (t && meets(cat, m.mi, t)) { status = 'hit'; filled.add(t); }
          else if (t && m.mark === 'keep') { status = 'hit'; filled.add(t); m.accepted = true; }
          else if (m.mark === 'keep') status = 'keep';
          else if (t) status = 'low';
          else status = 'junk';
          m.status = status;
        });
        /* A kept mod that isn't a target can stand in for one the player names (m.for, a family on this side): it fills
           that target, unless the real mod is on the item too. */
        S.mods.forEach(function (m) {
          if (m.status !== 'keep' || m.for === undefined || m.for === null) return;
          var t = T[S.s].find(function (x) { return x.f === m.for && !filled.has(x); });
          if (t) { m.status = 'hit'; m.counts = true; filled.add(t); }
        });
        S.mods.forEach(function (m) {
          var status = m.status;
          if (status === 'hit') S.hits.push(m);
          else if (status === 'keep') S.keeps.push(m);
          else { S.junk.push(m); if (status === 'low') S.low.push(m); }
        });
        S.unfilled = T[S.s].filter(function (t) { return !filled.has(t); });
        S.removable = S.mods.filter(function (m) { return !m.fract; });
        S.junkRem = S.junk.filter(function (m) { return !m.fract; });
      });
      /* Room: openNow is what the item takes as it is, open what it takes once the plan has made more room (the rune
         goes in right before the mod that needs it, a jewel's +1 mod before the slams). */
      var now = capsNow(cat, st), more = [0, 0];
      if (st.rarity !== 'magic' && !cat.magic) {
        if (design.serle && !serleIn(cat, st) && socketable(cat.base)) more[1] += 1;
        sides.forEach(function (S) { S.unfilled.forEach(function (t) { var x = capSide(t.mi); if (x >= 0) more[x] += 1; }); });
      }
      sides.forEach(function (S) {
        S.openNow = Math.max(0, now[S.s] - S.mods.length);
        S.open = Math.max(0, now[S.s] + more[S.s] - S.mods.length);
      });
      /* One crafted modifier per item; Astrid's Creativity in a socket allows a second. */
      var crafted = st.mods.filter(function (m) { return m.crafted; }).length;
      var craftCap = design.astrid && socketable(cat.base) ? 2 : 1;
      return {
        T: T, sides: sides, present: present,
        craftedCount: crafted, craftCap: craftCap, craftedUsed: crafted >= craftCap,
        desecUsed: st.mods.some(function (m) { return m.desec; }),
        desecKept: st.mods.some(function (m) { return m.desec && (m.fract || m.status === 'hit' || m.status === 'keep'); }),
        on: runesOn(st, cat), fract: st.mods.some(function (m) { return m.fract; }),
        hits: sides[0].hits.length + sides[1].hits.length
      };
    }

    /* ---------- step builders ---------- */
    var uid = 0;
    function newId() { uid += 1; return 'm' + Date.now().toString(36) + uid; }
    function targetMod(t) { return { id: newId(), s: FAMS[t.f].s, mi: t.mi, mark: 'auto', est: true }; }

    function omenEx(s) { return { k: s ? 'o_dex_ex' : 'o_sin_ex', n: 'Omen of ' + HAND[s] + ' Exaltation' }; }
    function omenCr(s) { return { k: s ? 'o_dex_cr' : 'o_sin_cr', n: 'Omen of ' + HAND[s] + ' Crystallisation' }; }
    function omenNec(s) { return { k: s ? 'o_dex_nec' : 'o_sin_nec', n: 'Omen of ' + HAND[s] + ' Necromancy' }; }
    function omenAn(s) { return { k: s ? 'o_dex_an' : 'o_sin_an', n: 'Omen of ' + HAND[s] + ' Annulment' }; }
    function omenEr(s) { return { k: s ? 'o_dex_er' : 'o_sin_er', n: 'Omen of ' + HAND[s] + ' Erasure' }; }
    function an(w) { return (/^[aeiou]/i.test(w) ? 'an ' : 'a ') + w; }
    function list(names) {
      if (names.length <= 1) return names.join('');
      return names.slice(0, -1).join(', ') + ' or ' + names[names.length - 1];
    }
    function tName(t) { return famName(t.f); }

    /* An orb's best grade for this item level, at most `most` (1 Greater, 2 Perfect): the game refuses a Greater or
       Perfect orb on an item below its minimum modifier level. `floor` is that minimum, so odds and orb agree. */
    var ORBS = { trans: ['Orb of Transmutation', 44, 70], aug: ['Orb of Augmentation', 44, 70], regal: ['Regal Orb', 35, 50], exalt: ['Exalted Orb', 35, 50] };
    function orb(kind, most, ilvl) {
      var o = ORBS[kind], i = most;
      while (i > 0 && ilvl < o[i]) i -= 1;
      return { k: ['', 'g', 'p'][i] + kind, n: ['', 'Greater ', 'Perfect '][i] + o[0], floor: i ? o[i] : 0, grade: i };
    }
    function hardness(cat, A, t) {
      var rune = methods(cat, t).rune, on = A.on;
      if (rune && !on[rune]) { on = Object.assign({}, on); on[rune] = true; }
      return hitShare(weights(cat, [FAMS[t.f].s], orb('exalt', 1, cat.orbLv).floor, A.present, on), [t]);
    }
    /* The families on the item once these mods have left it: a rerolled mod can come back as a better tier of itself. */
    function without(A, mods) {
      var left = new Set(A.present);
      mods.forEach(function (m) { if (m.mi !== null && m.mi !== undefined) left.delete(MODS[m.mi].f); });
      return left;
    }
    /* Can an Exalted, Regal or Chaos Orb land it now? A rune's mods roll once the rune is socketed. */
    function rolls(cat, A, t) { var m = methods(cat, t); return m.slam || !!(m.rune && A.on[m.rune]); }
    /* Hardest target first. Ties go to the higher mod level, then the family, so the order of the design's boxes
       never decides what the plan does. */
    function byHardness(cat, A) {
      return function (a, b) { return (hardness(cat, A, a) - hardness(cat, A, b)) || (b.lv - a.lv) || (a.f - b.f); };
    }
    /* Likeliest target first (what a slam is projected to land), with the same box-free tie-break. */
    function byLikely(W) {
      return function (a, b) { return (hitShare(W, [b]) - hitShare(W, [a])) || (a.f - b.f); };
    }
    /* A deleting crafted mod (an alloy, or a Perfect or corrupted essence) needs junk to delete. The magic base only
       spends a side on that junk when the side has no target worth buying, already holds junk, or will face two
       deletions (two deleting crafts with Astrid's Creativity: a bought target would survive only one time in
       four). Otherwise the base carries its hardest targets, which cost far less to buy than to slam or desecrate
       later, and the junk is added once the item is rare (the sacrifice in rareStep), where the deletion is a coin
       flip with the bought target. -1 when the base keeps no side as junk. */
    function deletes(r) { return !!r && (r.via === 'alloy' || r.via === 'essLate'); }
    function junkSide(cat, A, cp, eb) {
      if (!deletes(cp)) return -1;
      // no omen aims a Liquid Emotion: with its own side full of junk, it can only delete junk
      var x = cp.src.emo ? FAMS[cp.t.f].s : 1 - FAMS[cp.t.f].s;
      if (!cat.caps[x]) return -1;
      var S = A.sides[x];
      if (S.junk.length) return x;
      if (S.hits.length) return -1;
      if ([cp].concat(cp.next || []).filter(deletes).length > 1) return x;
      var buy = S.unfilled.some(function (t) { return t !== cp.t && !(eb && eb.t === t) && rolls(cat, A, t); });
      return buy ? -1 : x;
    }

    /* What a deleting crafted mod is, for the steps that use one: Perfect and corrupted essences are less familiar than alloys. */
    function craftIntro(cp) {
      if (cp.src.emo) return '';
      if (cp.via !== 'essLate') return '';
      var n = cp.src.name, base = ' removes a random mod from a rare and adds its own, which counts as a crafted modifier. ';
      if (/Sanguar|Bloodbound/.test(n)) return 'The ' + n + ', new in patch 1.0.1,' + base + 'The plan assumes Crystallisation omens work on it, as they do on corrupted essences: check the omen before you spend. ';
      if (cp.src.fract) return 'The ' + n + base + 'It comes out Fractured, so it stays for good. The Genesis Tree can make one (Crystallised Form, 2% of the currency it grows), or buy it on the Currency Exchange. ';
      if (cp.src.tier === 'corrupted') return 'The ' + n + ' is a corrupted essence. On a rare it removes a random mod and adds its own, which counts as a crafted modifier. Buy it on the Currency Exchange, or make one by using a Remnant of Corruption on an essence monolith. ';
      return 'A Perfect Essence on a rare removes a random mod and adds its own, which counts as a crafted modifier. ' +
        (cp.src.of ? 'This one adds one of ' + cp.src.of + ' attributes at random. ' : '');
    }
    function craftRoute(cat, t, st) {
      var m = methods(cat, t);
      if (st.rarity !== 'rare' && m.essEarly.length) return { t: t, via: 'essEarly', src: m.essEarly[0] };
      if (m.alloy.length) return { t: t, via: 'alloy', src: m.alloy[0] };
      if (m.essLate.length) return { t: t, via: 'essLate', src: m.essLate[0] };
      if (m.essEarly.length) return { t: t, via: 'essEarlyLost', src: m.essEarly[0] };
      return null;
    }
    /* The crafted-slot plan: the unfilled craft-only target to work on now, `next` for the one after it when the item
       has room for two crafted modifiers, and `extra` for the ones that can't fit. */
    function craftedPlan(cat, A, st) {
      if (A.craftedUsed) return null;
      var unfilled = A.sides[0].unfilled.concat(A.sides[1].unfilled);
      var only = unfilled.filter(function (t) { return methods(cat, t).craftOnly; });
      if (!only.length) return null;
      var room = A.craftCap - A.craftedCount;
      /* With room for two, an early essence goes first: it needs the item still magic. */
      if (room > 1 && st.rarity !== 'rare') {
        var early = only.filter(function (t) { return methods(cat, t).essEarly.length; })[0];
        if (early) only = [early].concat(only.filter(function (t) { return t !== early; }));
      }
      var cp = craftRoute(cat, only[0], st);
      if (!cp) return null;
      cp.next = only.slice(1, room).map(function (t) { return craftRoute(cat, t, { rarity: 'rare' }); });
      cp.extra = only.slice(room);
      return cp;
    }
    /* A target worth taking from a Greater (or lower) essence at the magic-to-rare step. Craft-only targets come
       first, so it only gets a crafted slot that's still free after them. */
    function essenceBonus(cat, A, st, cp) {
      if (A.craftedUsed || st.rarity !== 'magic') return null;
      var queued = cp ? [cp.t].concat(cp.next.map(function (r) { return r.t; })) : [];
      if (A.craftCap - A.craftedCount - queued.length < 1) return null;
      var best = null;
      [0, 1].forEach(function (s) {
        A.sides[s].unfilled.forEach(function (t) {
          if (queued.indexOf(t) > -1) return;
          var m = methods(cat, t);
          if (!m.essEarly.length) return;
          var h = hardness(cat, A, t);
          if (!best || h < best.h || (h === best.h && (t.lv > best.t.lv || (t.lv === best.t.lv && t.f < best.t.f)))) best = { t: t, src: m.essEarly[0], h: h };
        });
      });
      return best;
    }
    function desecPlan(cat, A, cp) {
      if (A.desecUsed) return null;
      var cand = [];
      [0, 1].forEach(function (s) {
        A.sides[s].unfilled.forEach(function (t) {
          if (cp && cp.t === t) return;
          var m = methods(cat, t);
          if (m.desecOnly) cand.push({ t: t, only: true, h: 0 });
          else if (m.desec) cand.push({ t: t, only: false, h: hardness(cat, A, t) });
        });
      });
      if (!cand.length) return null;
      cand.sort(function (a, b) { return (b.only - a.only) || (a.h - b.h) || (a.only ? 0 : (b.t.lv - a.t.lv) || (a.t.f - b.t.f)); });
      return cand[0];
    }

    function boneFor(cls) { return CLASS[cls].bone; }

    /* The targets a random orb could leave on the item: not the crafted-only ones, nor one already there at a lower tier. */
    function landable(cat, A, list, removed) {
      var on = removed ? without(A, removed) : A.present;
      return list.filter(function (t) { return rolls(cat, A, t) && !on.has(t.f); });
    }
    function makeOutcomesAdd(s, aims, others, removeId) {
      var all = aims.concat((others || []).filter(function (t) { return aims.indexOf(t) < 0; }));
      var outs = all.map(function (t) {
        var o = removeId ? { type: 'craft', remove: removeId, mods: [targetMod(t)] } : { type: 'add', mods: [targetMod(t)] };
        return { label: 'Got ' + tName(t), o: o, aim: aims.indexOf(t) >= 0 };
      });
      outs.push({ label: 'Something else', pick: { s: s, mark: 'auto', remove: removeId || null } });
      return outs;
    }

    /* ---------- the policy ---------- */
    function nextStep(design, st) {
      var cat = catalog(design.base, design.ilvl);
      var A = analyze(cat, design, st);
      var allUnfilled = A.sides[0].unfilled.concat(A.sides[1].unfilled);
      if (st.corrupted) {
        return { kind: 'stop', title: 'This item is corrupted', how: 'Corrupted items can’t be changed by crafting currency. Start a new base to keep crafting.', mats: [], outcomes: [{ label: 'Start a new base', o: { type: 'restart' } }] };
      }
      if (!allUnfilled.length) return finishStep(design, st, A, cat);
      var grown = allUnfilled.filter(function (t) { return methods(cat, t).treeOnly; });
      if (st.rarity === 'none') return grown.length ? treeStep(design, A, cat, grown) : baseStep(design, st, A, cat);
      if (grown.length) {
        var it = CLASS[cat.cls].n.toLowerCase();
        return lostStep(A, grown, 'This ' + it + ' can’t get ' + listAnd(grown.map(tName)),
          'Only the Genesis Tree puts ' + (grown.length > 1 ? 'them' : 'it') + ' on ' + an(it) + ', while it grows it. No currency adds ' + (grown.length > 1 ? 'them' : 'it') + ' afterwards.',
          'Start from ' + an(it) + ' that has ' + (grown.length > 1 ? 'them' : 'it'));
      }
      var step = st.rarity === 'magic' ? magicStep(design, st, A, cat) : rareStep(design, st, A, cat);
      /* The mod a step adds needs the slot Serle's Triumph makes, so the rune goes in right before it. */
      if (design.serle && st.rarity === 'rare' && !serleIn(cat, st) && step.project && step.project.mods && step.project.type !== 'setBase') {
        var then = apply(st, step.project);
        if (then.mods.filter(function (m) { return m.s === 1; }).length > rawCaps(cat, then)[1]) return serleStep(step);
      }
      /* A second crafted modifier needs Astrid's Creativity socketed first, so it goes in right before that step. */
      if ((step.kind === 'craft' || step.kind === 'essence') && A.craftCap > 1 && A.craftedCount >= 1 && !(st.done && st.done.astrid)) return runeStep(step);
      return step;
    }

    /* Targets nothing can add to this item any more: start over, or go on without them. */
    function lostStep(A, lost, title, how, fresh, warn) {
      var options = [{ key: 'restart', label: fresh || 'Start a new base', mats: [], p: 1, cost: 0, exp: 0, text: 'Throws this item away and starts over.',
        outcomes: [{ label: fresh || 'Start a new base', o: { type: 'restart' } }], project: { type: 'restart' } }];
      lost.forEach(function (t, i) {
        options.push({ key: i ? 'settle-' + t.f : 'settle', skip: true, label: 'Skip ' + tName(t), mats: [], p: 1, cost: 0, exp: 0,
          text: 'Finish without ' + tName(t) + '. Costs nothing, and you can bring it back later.',
          outcomes: [{ label: 'Skip ' + tName(t), o: { type: 'skip', f: t.f } }], project: { type: 'skip', f: t.f } });
      });
      var flat = !!fresh && /jewel/.test(fresh);   // a new jewel is cheap to start: suggested whatever is on this one
      if (A.hits > 1 && !flat) options.push(options.shift());   // the suggested one first
      var rec = options[0];
      return { kind: 'lost', title: title, how: how, mats: [], options: options, recommended: rec.key, warn: warn || [], outcomes: rec.outcomes, project: rec.project,
        note: flat ? 'A new magic jewel costs little next to finishing without what you wanted.' : A.hits > 1 ? 'You have ' + A.hits + ' of your mods on it, so going on without ' + (lost.length > 1 ? 'one' : 'it') + ' is usually the better deal.' : null };
    }

    /* The Genesis Tree's passives that put its caster and minion mods on what it grows: they can roll, always one, always two. */
    var TREE = {
      ring: { gift: 'Signet Wombgift', Caster: ['First Working', 'Natural Weaving', 'Overtaken by Power'], Minion: ['Hand in the Grave', 'Corpse’s Clutch', 'Buried Alive'] },
      belt: { gift: 'Banded Wombgift', Caster: ['Imperfect Sacrifice', 'Sorcerer’s Scar', 'Branded With Hexes'], Minion: ['Stench of Carrion', 'Necrosis', 'Wrapped in Dread'] }
    };
    function treeKind(cat, t) { return methods(cat, t).tree[0].minion ? 'Minion' : 'Caster'; }
    /* A ring or belt with mods only the Genesis Tree makes: it has to start from one that already has them. */
    function treeStep(design, A, cat, grown) {
      var it = CLASS[cat.cls].n.toLowerCase(), T = TREE[cat.cls], ilvl = needIlvl(design, cat), many = grown.length > 1;
      var kinds = ['Caster', 'Minion'].map(function (k) { return { k: k, n: grown.filter(function (t) { return treeKind(cat, t) === k; }).length }; }).filter(function (x) { return x.n; });
      var nodes = kinds.map(function (x) { return x.n > 1 ? T[x.k][2] + ' (always two ' + x.k.toLowerCase() + ' mods)' : T[x.k][1] + ' (always ' + an(x.k.toLowerCase()) + ' mod)'; });
      var names = grown.map(function (t) { return tName(t) + ' (' + labelTier(cat, t) + '+)'; });
      var mods = grown.map(targetMod);
      var luck = kinds.filter(function (x) { return x.n > 2; }).map(function (x) { return 'The tree guarantees two ' + x.k.toLowerCase() + ' mods at most, so a third is luck: expect to look for a while, or drop one.'; });
      return {
        kind: 'base', key: 'tree', title: 'Get ' + an(it) + ' from the Genesis Tree',
        how: 'Only the Genesis Tree (Breach) puts ' + listAnd(grown.map(tName)) + ' on ' + an(it) + ', and no currency adds ' + (many ? 'them' : 'it') + ' later, so start from one that already has ' + (many ? 'them' : 'it') +
          '. Buy it on trade, or grow it from ' + an(T.gift) + ' at the Monastery of the Keepers with ' + listAnd(nodes) + ' on the tree. Guides say the Wombgift’s level sets the item level.',
        spec: [{ k: 'Base', v: buyName(cat.base.n) }, { k: 'Item level', v: ilvl + '+' }, { k: 'From the tree', v: names.join(' and ') }],
        mats: [], odds: null, warn: luck,
        note: 'Its other mods count too. Paste it with Import on the item card, or fill them in, and the plan works from there.',
        outcomes: [{ label: 'Got it', o: { type: 'setBase', rarity: 'rare', mods: mods } }, { label: 'It has other mods too', edit: true }],
        project: { type: 'setBase', rarity: 'rare', mods: mods }
      };
    }

    /* A Bloodforged target (1.0): the vial that gives it, and the odds. An item takes one Bloodmark, and none once
       something on it is Fractured. `extra`: other Bloodforged targets, which can't fit too. */
    function bloodPlan(cat, A) {
      var want = A.sides[0].unfilled.concat(A.sides[1].unfilled).filter(function (t) { return methods(cat, t).bloodOnly; });
      if (!want.length) return null;
      var t = want[0], side = FAMS[t.f].s, best = null, seen = {};
      methods(cat, t).blood.forEach(function (b) { b.vials.forEach(function (v) { seen[v] = 1; }); });
      Object.keys(seen).forEach(function (v) {
        var n = 0, hit = 0;
        cat.sides[side].forEach(function (F) {
          if (A.present.has(F.f)) return;
          F.blood.forEach(function (x) { if (x.vials.indexOf(v) < 0) return; n += 1; if (meets(cat, x.mi, t)) hit += 1; });
        });
        var c = guess(v, LEAGUE), row = { t: t, s: side, vial: v, n: n, p: n ? hit / n : 0, c: c === null ? Infinity : c };
        if (!best || row.p > best.p || (row.p === best.p && row.c < best.c)) best = row;
      });
      best.extra = want.slice(1);
      return best;
    }
    function bloodStep(cat, A, bp, warn) {
      var m = A.sides[bp.s].junkRem[0], n = tName(bp.t);
      var got = Object.assign(targetMod(bp.t), { fract: true }); delete got.est;
      return {
        kind: 'blood', side: bp.s, title: 'Bloodforge ' + n,
        how: 'Use a ' + bp.vial + ' on the item and choose ' + modLabel(m) + ': a Bloodmark takes its place. Then reforge the item at Varric’s Reforging Bench, and the mark becomes a random Bloodforged modifier, one of ' + bp.n + ' here.',
        mats: [{ k: bp.vial, n: bp.vial }],
        odds: { p: bp.p, what: 'that it becomes ' + n },
        note: 'It comes out Fractured: a hit can’t be lost later, and a miss can’t be removed, which is why this comes before the dear steps. Nothing can be marked again after that, so Forgemark any other junk you want gone before you reforge.',
        warn: warn,
        outcomes: [{ label: 'Got ' + n, o: { type: 'craft', remove: m.id, mods: [got] }, aim: true },
          { label: 'Something else', pick: { s: bp.s, mark: 'auto', remove: m.id, fract: true, only: 'blood' } }],
        project: { type: 'craft', remove: m.id, mods: [got] }
      };
    }

    /* A rune that lets the item roll another set of mods (Kolr's Hunt: Marksman mods on gloves). */
    function unlockStep(cat, rune, wants) {
      return {
        kind: 'rune', key: runeKey(rune), title: 'Socket ' + rune.replace(/'/g, '’'),
        how: listAnd(wants.map(tName)) + (wants.length > 1 ? ' only roll' : ' only rolls') + ' on an item with ' + rune.replace(/'/g, '’') + ' in it: the rune adds its own set of mods to what the item can roll. If it has no empty augment socket, add one with an Artificer’s Orb, then socket the rune. It can’t be taken out again.',
        mats: [{ k: 'artificer', n: 'Artificer’s Orb', opt: true }, { k: rune, n: rune.replace(/'/g, '’') }],
        note: 'It goes in now, so the next rolls can land ' + (wants.length > 1 ? 'them' : 'it') + '. The odds below count the bigger pool from then on.',
        outcomes: [{ label: 'Done', o: { type: 'finish', key: runeKey(rune) } }],
        project: { type: 'finish', key: runeKey(rune) }
      };
    }

    function runeStep(then) {
      return {
        kind: 'rune', key: 'astrid', title: 'Socket Astrid’s Creativity',
        how: 'The next step adds a second crafted modifier, and the item only takes one unless Astrid’s Creativity is socketed. If it has no empty augment socket, add one with an Artificer’s Orb, then socket the rune. It can’t be taken out again, which is why it waits until now.',
        mats: [{ k: 'artificer', n: 'Artificer’s Orb', opt: true }, { k: 'Astrid\'s Creativity', n: 'Astrid’s Creativity' }],
        note: 'Next: ' + then.title.charAt(0).toLowerCase() + then.title.slice(1) + '.',
        outcomes: [{ label: 'Done', o: { type: 'finish', key: 'astrid' } }],
        project: { type: 'finish', key: 'astrid' }
      };
    }

    function serleStep(then) {
      return {
        kind: 'rune', key: 'serle', title: 'Socket Serle’s Triumph',
        how: 'Your suffix slots are full, and Serle’s Triumph lets the item hold one more. If it has no empty augment socket, add one with an Artificer’s Orb, then socket the rune. It can’t be taken out again, which is why it waits until now.',
        mats: [{ k: 'artificer', n: 'Artificer’s Orb', opt: true }, { k: 'Serle\'s Triumph', n: 'Serle’s Triumph' }],
        note: 'Next: ' + then.title.charAt(0).toLowerCase() + then.title.slice(1) + '.',
        outcomes: [{ label: 'Done', o: { type: 'finish', key: 'serle' } }],
        project: { type: 'finish', key: 'serle' }
      };
    }

    /* Runes that already sit in one of the item's sockets, and whether a normal item has room for one more. */
    function runesIn(st, cat) {
      var done = st.done || {};
      return Object.keys(runesOn(st, cat)).map(function (r) { return r.replace(/'/g, '’'); })
        .concat(done.astrid ? ['Astrid’s Creativity'] : []).concat(serleIn(cat, st) ? ['Serle’s Triumph'] : []);
    }

    function needIlvl(design, cat) {
      var lv = cat.base.lv;
      targetsOf(design, null).forEach(function (side) {
        side.forEach(function (t) {
          var m = methods(cat, t);
          if (m.slam || m.rune || m.treeOnly || m.bloodOnly) lv = Math.max(lv, t.lv);
        });
      });
      return lv;
    }

    function baseStep(design, st, A, cat) {
      var cp = craftedPlan(cat, A, st);
      var picks = [null, null], alts = [null, null], sacrifice = null;
      var needsSacrifice = cp && (cp.via === 'alloy' || cp.via === 'essLate');
      /* The target an essence will add at the magic-to-rare step stays off the base. */
      var essB = cp && cp.via === 'essEarly' ? null : essenceBonus(cat, A, { rarity: 'magic' }, cp);
      var xSide = junkSide(cat, A, cp, essB), bp = bloodPlan(cat, A), mark = false;
      [0, 1].forEach(function (s) {
        if (s === xSide) { sacrifice = s; mark = !!(bp && bp.s === s); return; }
        var cands = A.sides[s].unfilled.filter(function (t) {
          if (cp && cp.t === t) return false;
          if (essB && essB.t === t) return false;
          return methods(cat, t).slam;
        });
        cands.sort(byHardness(cat, A));
        if (cands.length) picks[s] = cands[0];
        else if (bp && bp.s === s) { sacrifice = s; mark = true; }   // any mod there: the Bloodmark takes its place
        if (cands.length > 1 && hardness(cat, A, cands[1]) === hardness(cat, A, cands[0])) alts[s] = cands[1];
      });
      var ilvl = needIlvl(design, cat);
      var parts = [];
      if (picks[0]) parts.push(tName(picks[0]) + ' (' + labelTier(cat, picks[0]) + '+)');
      if (picks[1]) parts.push(tName(picks[1]) + ' (' + labelTier(cat, picks[1]) + '+)');
      var emo = cp && cp.src.emo;
      var sacText = emo ? (sacrifice !== null ? ' Any ' + SIDE[sacrifice] + ' is fine: it becomes junk for the ' + cp.src.name + ' to delete.'
          : needsSacrifice && parts.length ? ' Buying ' + (parts.length > 1 ? 'them' : 'it') + ' costs far less than adding ' + (parts.length > 1 ? 'them' : 'it') + ' later. The ' + cp.src.name + ' still has to delete a mod once the jewel is rare.' : '') : mark ? ' Any ' + SIDE[sacrifice] + ' is fine: a Bloodmark takes its place later.'
        : sacrifice !== null ? ' Any ' + SIDE[sacrifice] + ' is fine on the other side: it becomes the junk the ' + cp.src.name + ' deletes later.'
        : needsSacrifice && parts.length ? ' Buying ' + (parts.length > 1 ? 'them' : 'it') + ' costs far less than adding ' + (parts.length > 1 ? 'them' : 'it') + ' later. The ' + cp.src.name + ' still needs a mod to delete: the plan adds junk for it once the item is rare.' : '';
      var swaps = [0, 1].filter(function (s) { return alts[s]; }).map(function (s) { return tName(alts[s]) + ' (' + labelTier(cat, alts[s]) + '+) instead of ' + tName(picks[s]); });
      if (swaps.length) sacText += ' ' + (swaps.length > 1 ? swaps.join(', or ') + ', works just as well: each pair is' : swaps[0] + ' works just as well: they’re') + ' equally hard to add later.';
      var mods = [];
      if (picks[0]) mods.push(targetMod(picks[0]));
      if (picks[1]) mods.push(targetMod(picks[1]));
      if (sacrifice !== null) mods.push({ id: newId(), s: sacrifice, mi: null, pseudo: 'any', mark: 'junk' });
      var tr = orb('trans', 2, cat.orbLv), au = orb('aug', 1, cat.orbLv);
      var rollW = weights(cat, [0, 1], tr.floor, new Set());
      var pRoll = 0;
      var aimList = picks.filter(Boolean);
      if (aimList.length) pRoll = hitShare(rollW, [aimList[0]]);
      var grasp = rollsRing(cat.base), buyN = buyName(cat.base.n);
      var how = 'Buy a magic ' + buyN + (cat.flat ? '' : ' at item level ' + ilvl + ' or higher') + (parts.length ? ' with ' + parts.join(' and ') : '') + '.' + sacText +
        (grasp ? ' Grasping Mails don’t drop: the Grasping Orchid on the Genesis Tree (Breach) turns 60 Breach Rings into one, and guides say it comes out rare and unidentified, so a magic one can be hard to find. If yours is rare, choose Rare in step 1 and fill in its mods.' +
            (isFather(cat.base) ? ' A Runefather’s Grasping Mail works too: its mods roll the same, and the Anvil steps at the end are then already done.' : '')
          : ' Magic bases are cheap on trade. To roll one yourself, use ' + an(tr.n) + (tr.grade === 2 ? ' (it only rolls top tiers)' : '') + ' and ' + an(au.n) + ' on normal bases until one hits.');
      var spec = [{ k: 'Base', v: buyN }].concat(cat.flat ? [] : [{ k: 'Item level', v: ilvl + '+' }]).concat([
        { k: 'Prefix', v: picks[0] ? tName(picks[0]) + ' ' + labelTier(cat, picks[0]) + '+' : (sacrifice === 0 ? 'anything (sacrifice)' : 'empty or anything') },
        { k: 'Suffix', v: picks[1] ? tName(picks[1]) + ' ' + labelTier(cat, picks[1]) + '+' : (sacrifice === 1 ? 'anything (sacrifice)' : 'empty or anything') }]);
      return {
        kind: 'base', title: 'Get a magic base', how: how, spec: spec,
        mats: [{ k: tr.k, n: tr.n, opt: true }, { k: au.k, n: au.n, opt: true }],
        odds: aimList.length ? { p: pRoll, what: 'per ' + ['', 'Greater ', 'Perfect '][tr.grade] + 'Transmute, for ' + tName(aimList[0]) } : null,
        note: cat.flat ? 'Every jewel mod can roll at any item level, so the item level doesn’t matter.' : ilvl > cat.base.lv ? 'Item level ' + ilvl + ' is what your highest target tier needs.' : null,
        outcomes: [{ label: 'Got the base', o: { type: 'setBase', mods: mods } }, { label: 'My base has other mods', edit: true }],
        project: { type: 'setBase', mods: mods },
        /* Roughly what rolling it takes: transmute until one of them lands, then augment for the other, and start over
           when that misses. */
        roll: function (lg) {
          var T = matsCost([{ k: tr.k }], lg).guess, U = matsCost([{ k: au.k }], lg).guess;
          if (!aimList.length) return T;
          var one = T / Math.max(hitShare(rollW, aimList), 0.0001);
          if (aimList.length < 2) return one;
          var p2 = aimList.reduce(function (sum, t) { return sum + hitShare(weights(cat, [FAMS[t.f].s], au.floor, new Set()), [t]); }, 0) / aimList.length;
          return (one + U) / Math.max(p2, 0.0001);
        }
      };
    }

    function labelTier(cat, t) {
      var F = cat.byFam.get(t.f);
      if (!F) return '';
      var tt = F.tiers.find(function (x) { return x.mi === t.mi; });
      if (tt) return 'T' + tt.tier;
      var has = function (list) { return list.find(function (a) { return a.mi === t.mi; }); };
      if (has(F.alloy)) return 'alloy';
      if (has(F.lich)) return 'desecrated';
      var g = has(F.gen) || has(F.rune);
      if (g) return 'T' + g.tier;
      if (has(F.other)) return 'Otherworldly';
      if (has(F.blood)) return 'Bloodforged';
      return 'essence';
    }

    function magicStep(design, st, A, cat) {
      var cp = craftedPlan(cat, A, st);
      /* The essence that will make it rare, if any: its target is guaranteed, so augments don't aim at it. */
      var eb = cp && cp.via === 'essEarly' ? { t: cp.t, src: cp.src } : essenceBonus(cat, A, st, cp);
      var xSide = junkSide(cat, A, cp, eb);
      var needsSacrifice = xSide >= 0;
      // junk on a side that should hold a target: the base missed
      for (var s = 0; s < 2; s++) {
        var S = A.sides[s];
        if (S.junk.length && s !== xSide && S.unfilled.some(function (t) { return t !== (cp && cp.t) && !(eb && eb.t === t) && methods(cat, t).slam; })) {
          var bad = S.junk[0];
          return {
            kind: 'fixMagic', title: 'This base missed on the ' + SIDE[s],
            how: 'A magic item holds one prefix and one suffix, so this ' + SIDE[s] + ' blocks a target. A new base is usually the cheapest fix. An Orb of Annulment removes one of the two mods at random (50%).',
            mats: [{ k: 'annul', n: 'Orb of Annulment', opt: true }],
            odds: { p: 1 / Math.max(1, A.sides[0].mods.length + A.sides[1].mods.length), what: 'for the Annulment to hit it' },
            outcomes: [{ label: 'Start a new base', o: { type: 'restart' } }, { label: 'Annul removed it', o: { type: 'remove', id: bad.id }, uses: [{ k: 'annul', n: 'Orb of Annulment' }] },
              { label: 'Annul removed the other mod', edit: true, uses: [{ k: 'annul', n: 'Orb of Annulment' }] }],
            project: { type: 'restart' }
          };
        }
      }
      // empty side on a magic item: augment
      for (var s2 = 0; s2 < 2; s2++) {
        var S2 = A.sides[s2];
        if (S2.mods.length === 0) {
          if (s2 === xSide) {
            var mod = { id: newId(), s: s2, mi: null, pseudo: 'any', mark: 'junk' };
            return {
              kind: 'aug', side: s2, title: 'Add a ' + SIDE[s2] + ' to sacrifice',
              how: 'Use an Orb of Augmentation. Any ' + SIDE[s2] + ' works: the ' + cp.src.name + ' will delete it later.',
              mats: [{ k: 'aug', n: 'Orb of Augmentation' }],
              outcomes: [{ label: 'Done', o: { type: 'add', mods: [mod] } }],
              project: { type: 'add', mods: [mod] }
            };
          }
          var aims = S2.unfilled.filter(function (t) { return rolls(cat, A, t) && !(cp && cp.t === t) && !(eb && eb.t === t); });
          if (!aims.length && S2.unfilled.some(function (t) { return methods(cat, t).bloodOnly; })) {
            var any = { id: newId(), s: s2, mi: null, pseudo: 'any', mark: 'junk' };
            return {
              kind: 'aug', side: s2, title: 'Add a ' + SIDE[s2] + ' to mark',
              how: 'Use an Orb of Augmentation. Any ' + SIDE[s2] + ' works: a Bloodmark takes its place once the item is rare.',
              mats: [{ k: 'aug', n: 'Orb of Augmentation' }],
              outcomes: [{ label: 'Done', o: { type: 'add', mods: [any] } }],
              project: { type: 'add', mods: [any] }
            };
          }
          if (aims.length) {
            var ga = orb('aug', 1, cat.orbLv), pa = orb('aug', 2, cat.orbLv);
            var Wg = weights(cat, [s2], ga.floor, A.present, A.on), Wp = weights(cat, [s2], pa.floor, A.present, A.on);
            var pg = hitShare(Wg, aims), pp = hitShare(Wp, aims);
            var best = aims.slice().sort(byLikely(Wg))[0];
            return {
              kind: 'aug', side: s2, title: 'Add the ' + SIDE[s2],
              floor: ga.floor, how: 'Use ' + an(ga.n) + (pa.grade === 2 && pp > pg * 1.4 ? ' (a Perfect one only rolls top tiers: ' + oddsLabel(pp) + ')' : '') + '. Aim: ' + list(aims.map(tName)) + '.',
              mats: [{ k: ga.k, n: ga.n }],
              odds: { p: pg, what: 'to hit ' + (aims.length > 1 ? 'one of them' : tName(aims[0])) },
              note: 'If it misses, a new base is cheaper than fixing this one.',
              outcomes: makeOutcomesAdd(s2, aims, landable(cat, A, S2.unfilled)),
              project: { type: 'add', mods: [targetMod(best)] }
            };
          }
        }
      }
      if (cat.magic) {   // a flask or charm is done here: it can't be made rare
        var rest = A.sides[0].unfilled.concat(A.sides[1].unfilled);
        return { kind: 'stop', title: 'No route left for ' + list(rest.map(tName)), how: 'A ' + CLASS[cat.cls].n.toLowerCase() + ' holds one prefix and one suffix, and both are taken by mods you keep. Skip the target, mark a mod as junk, or start a new base.', mats: [],
          outcomes: [{ label: 'Start a new base', o: { type: 'restart' } }].concat(rest.map(function (t) { return { label: 'Skip ' + tName(t), o: { type: 'skip', f: t.f } }; })) };
      }
      // upgrade to rare
      if (eb) {
        var em = { id: newId(), s: FAMS[eb.t.f].s, mi: eb.src.mi, mark: 'auto', crafted: true };
        return {
          kind: 'essence', title: 'Make it rare with an essence',
          how: 'Use ' + an(eb.src.name) + ' on the magic item. It turns rare and adds ' + MODS[eb.src.mi].x + ' for certain. ' +
            (A.craftCap > 1 ? 'This is the first of your two crafted modifiers.' : 'This uses your one crafted modifier.'),
          mats: [{ k: eb.src.name, n: eb.src.name }],
          odds: { p: 1, what: 'guaranteed' },
          outcomes: [{ label: 'Done', o: { type: 'rare', mods: [em] } }],
          project: { type: 'rare', mods: [em] }
        };
      }
      // the sides a third mod can go on: a base with one suffix (or prefix) in all already has it
      var rareCaps = capsNow(cat, Object.assign({}, st, { rarity: 'rare' }));
      var roomR = [0, 1].filter(function (s) { return st.mods.filter(function (m) { return m.s === s; }).length < rareCaps[s]; });
      var aimsR = [];
      roomR.forEach(function (s) { A.sides[s].unfilled.forEach(function (t) { if (rolls(cat, A, t) && !(cp && cp.t === t)) aimsR.push(t); }); });
      var rg = orb('regal', aimsR.length ? 2 : 0, cat.orbLv);
      var Wr = weights(cat, roomR, rg.floor, A.present, A.on);
      var pr = hitShare(Wr, aimsR);
      var outs = aimsR.map(function (t) { return { label: 'Got ' + tName(t), o: { type: 'rare', mods: [targetMod(t)] } }; });
      roomR.forEach(function (s) { outs.push({ label: 'Something else (' + SIDE[s] + ')', pick: { s: s, mark: 'auto', rare: true } }); });
      /* Happy path: the Regal lands the likeliest target, kept off the side that holds the sacrifice. */
      var projAims = needsSacrifice ? aimsR.filter(function (t) { return FAMS[t.f].s !== xSide; }) : aimsR;
      var bestR = projAims.slice().sort(byLikely(Wr))[0];
      var proj = { type: 'rare', mods: bestR ? [targetMod(bestR)] : [] };
      return {
        kind: 'regal', title: 'Make it rare', floor: rg.floor,
        how: aimsR.length ? 'Use ' + an(rg.n) + '. It makes the item rare and adds one random mod' + (rg.floor ? ' at mod level ' + rg.floor + ' or higher' : '') + '. Hoping for ' + list(aimsR.map(tName)) + '.'
          : 'Use a plain Regal Orb. It makes the item rare and adds one random mod.',
        mats: [{ k: rg.k, n: rg.n }],
        odds: aimsR.length ? { p: pr, what: 'to add a target' } : null,
        note: needsSacrifice ? 'Whatever it adds is fine. Junk on the ' + SIDE[xSide] + ' side is the sacrifice for the ' + cp.src.name + '.'
          : aimsR.length ? 'A miss isn’t fatal: tell the planner what landed and it will route around it.' : 'None of your targets can land here, so a better orb would be wasted.',
        outcomes: outs,
        project: proj
      };
    }

    function rareStep(design, st, A, cat) {
      var cp = craftedPlan(cat, A, st);
      var dp = desecPlan(cat, A, cp);
      var warn = [];
      if (cp && cp.extra && cp.extra.length) {
        warn.push((A.craftCap > 1 ? 'Two crafted modifiers fit with Astrid’s Creativity' : 'Only one crafted modifier fits on an item') + ', so ' + list(cp.extra.map(tName)) + ' can’t also be added.' +
          (A.craftCap < 2 && socketable(cat.base) ? ' Astrid’s Creativity, a rune, allows a second one.' : ''));
      }
      if (cp && cp.via === 'essEarlyLost') warn.push(tName(cp.t) + ' at this tier only comes from a ' + cp.src.name + ', which needs a magic item. Start a new base to get it.');

      /* Craft-only targets with no crafted slot left can't be helped by making room; craftCapStep explains them. Nor can
         desecrated-only ones while a desecrated mod you want holds the one slot for them: the last stop explains those. */
      var stuck = A.craftedUsed ? A.sides[0].unfilled.concat(A.sides[1].unfilled).filter(function (t) { return methods(cat, t).craftOnly; }) : [];
      var live = function (S) { return S.unfilled.filter(function (t) { return stuck.indexOf(t) < 0 && !noDesec(cat, A, t); }); };
      var bp = bloodPlan(cat, A);

      // 0) a removal will be needed later anyway: if starting over is the cheaper fix, say so before spending more
      {
        var deficit = [0, 1].map(function (x) { return live(A.sides[x]).length - A.sides[x].open; });
        if (cp && (cp.via === 'alloy' || cp.via === 'essLate')) {
          var Xd = [0, 1].filter(function (x) { return A.sides[x].junkRem.length; }).sort(function (a, b) { return deficit[b] - deficit[a]; })[0];
          if (Xd !== undefined) deficit[Xd] -= 1;
        }
        if (bp && !A.fract && A.sides[bp.s].junkRem.length) deficit[bp.s] -= 1;   // the Bloodmark takes the junk's place
        var doomed = [0, 1].find(function (x) { return deficit[x] > 0 && A.sides[x].junkRem.length; });
        if (doomed !== undefined) {
          var early = removalStep(design, st, A, cat, doomed, warn);
          if (early.recommended === 'restart') return early;
        }
      }

      // 0b) a Bloodforged target: a gamble that can cost the item, so it comes before anything dear
      if (bp) {
        var B = A.sides[bp.s], bn = tName(bp.t);
        if (bp.extra.length) warn.push('An item takes one Bloodmark, so ' + list(bp.extra.map(tName)) + ' can’t also be added.');
        if (A.fract) return lostStep(A, [bp.t], bn + ' can’t be added any more',
          'It comes from a Bloodmark, and an item with a Fractured modifier can’t be marked. ' + (B.junk.some(function (m) { return m.fract; }) ? 'The one try this item had missed.' : 'This one already has a Fractured modifier.'), null, warn);
        if (B.junkRem.length) return bloodStep(cat, A, bp, warn);
        if (B.open > 0) return junkStep(cat, A, bp.s, dp, warn, { title: 'Add a ' + SIDE[bp.s] + ' to mark',
          how: 'A Bloodmark takes the place of a ' + SIDE[bp.s] + ', so the item needs one you don’t want', again: 'keep it and add another.' });
        return lostStep(A, [bp.t], 'No ' + SIDE[bp.s] + ' left to mark for ' + bn, 'A Bloodmark takes the place of a ' + SIDE[bp.s] + ', and you want every one on the item. Mark one as junk, skip a target, or start a new base.', null, warn);
      }

      // 1) crafted step that deletes a mod
      if (cp && cp.src.emo) return emotionStep(cat, A, cp, dp, warn);
      if (cp && (cp.via === 'alloy' || cp.via === 'essLate')) {
        var yc = FAMS[cp.t.f].s, of = cp.src.of || 1;
        var made = function () { var m = { id: newId(), s: yc, mi: cp.src.mi, mark: 'auto', crafted: true }; if (cp.src.fract) m.fract = true; return m; };
        /* An item never holds two of one mod: with a lower tier of this one on it, that's the mod the deletion has to
           take. Certain when it's alone on its side; otherwise it goes first. */
        var lower = A.sides[yc].low.filter(function (m) { return MODS[m.mi].f === cp.t.f && !m.fract; });
        if (lower.length && A.sides[yc].removable.length > 1) return removalStep(design, st, A, cat, yc, warn);
        var cands = [];
        [0, 1].forEach(function (X) {
          var S = A.sides[X];
          if (!S.junkRem.length || (lower.length && X !== yc)) return;
          var roomAfter = A.sides[yc].open + (X === yc ? 1 : 0);
          if (roomAfter < 1) return;
          cands.push({ X: X, p: S.junkRem.length / S.removable.length });
        });
        cands.sort(function (a, b) { return b.p - a.p || (a.X === yc) - (b.X === yc); });
        if (cands.length) {
          var c = cands[0];
          var S = A.sides[c.X];
          var newMod = made();
          var outs = S.removable.map(function (m) {
            return { label: (of > 1 ? 'Got it, and it deleted ' : 'It deleted ') + modLabel(m), o: { type: 'craft', remove: m.id, mods: [newMod] }, bad: m.status === 'hit' || m.status === 'keep' };
          });
          outs.sort(function (a, b) { return a.bad - b.bad; });
          if (of > 1) outs.push({ label: 'It added another one', edit: true });
          var how = craftIntro(cp) + 'Activate ' + omenCr(c.X).n + ', then use the ' + cp.src.name + '. It deletes a random ' + SIDE[c.X] + ' and adds ' + (of > 1 ? 'the attribute you want one time in ' + of : MODS[cp.src.mi].x) + ' as a ' + SIDE[yc] + '.';
          var note = c.p >= 0.995 ? 'Every ' + SIDE[c.X] + ' on the item is junk, so the deletion can only hit junk.' :
            'The ' + SIDE[c.X] + ' side also holds ' + listAnd(S.removable.filter(function (m) { return m.status !== 'junk' && m.status !== 'low'; }).map(modLabel)) + ', so this can delete a good mod. If it does, tell the planner and it will re-route.';
          return {
            kind: 'craft', side: c.X, title: 'Add ' + tName(cp.t) + ' with the ' + cp.src.name, how: how,
            mats: [omenCr(c.X), { k: cp.src.name, n: cp.src.name }],
            odds: { p: c.p / of, what: of > 1 ? 'to add ' + tName(cp.t) + ' and delete junk' : 'that the deletion hits junk' }, note: note, warn: warn, of: of,
            outcomes: outs,
            project: { type: 'craft', remove: S.junkRem[0].id, mods: [newMod] }
          };
        }
        // no junk yet: make a sacrifice for it to delete, on a side that holds nothing worth keeping when there is one
        var X2 = 1 - yc;
        var clean = function (x) { return !A.sides[x].mods.some(function (m) { return (m.status === 'hit' || m.status === 'keep') && !m.fract; }); };
        var bothOpen = A.sides[X2].openNow > 0 && A.sides[yc].open > 0;
        var sx = bothOpen && clean(X2) ? X2 : (A.sides[yc].openNow > 0 && clean(yc)) ? yc : null;
        if (sx === null) {
          /* Every side holds mods worth keeping: put the junk where the deletion is likeliest to take it. */
          var pX2 = bothOpen ? 1 / (A.sides[X2].removable.length + 1) : -1;
          var pY = A.sides[yc].openNow > 0 ? 1 / (A.sides[yc].removable.length + 1) : -1;
          if (pX2 > 0 || pY > 0) sx = pX2 >= pY ? X2 : yc;
        }
        if (sx !== null) {
          var same = sx === yc;
          return junkStep(cat, A, sx, dp, warn, { title: 'Add a ' + SIDE[sx] + ' to sacrifice',
            how: 'The ' + cp.src.name + ' always deletes a random mod, so give it junk to delete first' +
              (same ? ': a junk ' + SIDE[yc] + ', because the ' + SIDE[X2] + ' side ' + (A.sides[X2].open > 0 ? 'holds mods you want to keep' : 'is full') + '. The ' + cp.src.name + ' then takes its place' : ''),
            again: same ? 'instead, keep it and tell the planner: it will find another way to fit the ' + cp.src.name + '.' : 'keep it and add another sacrifice.' });
        }
        if (A.sides[yc].open < 1) {
          // crafted side full: the in-place craft must delete something on that side
          var Sy = A.sides[yc];
          var newMod2 = made();
          return {
            kind: 'craft', side: yc, title: 'Add ' + tName(cp.t) + ' with the ' + cp.src.name,
            how: craftIntro(cp) + 'The ' + SIDE[yc] + ' side is full and holds no junk, so the ' + cp.src.name + ' (with ' + omenCr(yc).n + ') will delete one of your ' + SIDE[yc] + 'es to make room.',
            mats: [omenCr(yc), { k: cp.src.name, n: cp.src.name }],
            odds: { p: 0, what: 'to keep every ' + SIDE[yc] }, warn: warn, of: of,
            note: 'You’ll re-slam whichever mod it deletes.',
            outcomes: Sy.removable.map(function (m) { return { label: 'It deleted ' + modLabel(m), o: { type: 'craft', remove: m.id, mods: [newMod2] } }; }),
            project: Sy.removable.length ? { type: 'craft', remove: Sy.removable[Sy.removable.length - 1].id, mods: [newMod2] } : null
          };
        }
      }

      // 2) blocked: more targets than open slots on a side
      var blocked = null;
      [0, 1].forEach(function (s) {
        var S = A.sides[s];
        var need = live(S).filter(function (t) { return !(cp && cp.t === t && FAMS[t.f].s === s && cp.inPlace); }).length;
        var lowBlock = S.low.length > 0 && live(S).some(function (t) { return S.low.some(function (m) { return MODS[m.mi].f === t.f; }); });
        if ((need > S.open || lowBlock) && S.junkRem.length && !blocked) blocked = { s: s, need: need };
      });
      if (blocked) return removalStep(design, st, A, cat, blocked.s, warn);
      // ... and junk that can't be removed: a Forgemark, a Bloodmark or an essence that missed
      var twin = [0, 1].map(function (s) { return live(A.sides[s]).filter(function (t) { return A.sides[s].low.some(function (m) { return m.fract && MODS[m.mi].f === t.f; }); }); });
      twin = twin[0].concat(twin[1]);
      if (twin.length) return lostStep(A, twin, tName(twin[0]) + ' is locked at a lower tier', 'The ' + tName(twin[0]) + ' on the item is Fractured, so it can’t be removed or changed, and an item never holds two of one modifier. Press Keep on it if that tier will do.', cat.flat ? 'Start a new jewel' : null, warn);
      var locked = [0, 1].find(function (s) { return live(A.sides[s]).length > A.sides[s].open && A.sides[s].junk.some(function (m) { return m.fract; }); });
      if (locked !== undefined) return lostStep(A, live(A.sides[locked]).slice().sort(byHardness(cat, A)), 'No room left on the ' + SIDE[locked] + ' side',
        listAnd(live(A.sides[locked]).map(tName)) + (live(A.sides[locked]).length > 1 ? ' still need' : ' still needs') + ' a slot, and a Fractured ' + SIDE[locked] + ' you don’t want takes one. Fractured modifiers can’t be removed or changed.', cat.flat ? 'Start a new jewel' : null, warn);

      // 3) slams
      var ex = orb('exalt', 1, cat.orbLv), exP = orb('exalt', 2, cat.orbLv);
      var slamSides = [0, 1].map(function (s) {
        var S = A.sides[s];
        var reserve = 0;
        if (dp && FAMS[dp.t.f].s === s) reserve += 1;
        if (cp) [cp].concat(cp.next).forEach(function (r) { if (r && FAMS[r.t.f].s === s && (r.via === 'alloy' || r.via === 'essLate')) reserve += 1; });
        var needs = S.unfilled.map(function (t) { return methods(cat, t).rune; }).filter(function (r) { return r && !A.on[r]; });
        var on = needs.length ? Object.assign({}, A.on) : A.on;
        needs.forEach(function (r) { on[r] = true; });
        var aims = S.unfilled.filter(function (t) { var m = methods(cat, t); return (m.slam || m.rune) && !(cp && cp.t === t) && !(dp && dp.t === t); });
        var slots = S.open - reserve;
        var W = weights(cat, [s], ex.floor, A.present, on);
        return { s: s, aims: aims, slots: slots, p: hitShare(W, aims), W: W, on: on, needs: needs };
      }).filter(function (x) { return x.aims.length && x.slots > 0; });
      if (slamSides.length) {
        slamSides.sort(function (a, b) { return a.p - b.p; });
        var Z = slamSides[0];
        // the next slam aims at a mod only a rune lets it roll: socket that rune first
        if (Z.needs.length) return unlockStep(cat, Z.needs[0], Z.aims.filter(function (t) { return methods(cat, t).rune === Z.needs[0]; }));
        var pp = hitShare(weights(cat, [Z.s], exP.floor, A.present, Z.on), Z.aims);
        var best = Z.aims.slice().sort(byLikely(Z.W))[0];
        var two = Z.slots >= 2 && Z.aims.length >= 2 && A.sides[Z.s].openNow >= 2;
        var how = 'Activate ' + omenEx(Z.s).n + ', then use ' + an(ex.n) + '. Aim: ' + list(Z.aims.map(tName)) + '.';
        if (two) how += ' Add an Omen of Greater Exaltation to put two ' + SIDE[Z.s] + 'es on at once.';
        var missNote;
        var cleanup = A.desecUsed ? null : 'the desecration';
        if (A.hits <= 2 && !grownOn(cat, A).length && !special(design.base).ring) missNote = 'A miss this early is cheap to walk away from: a new base costs less than fixing junk.';
        else missNote = 'If it misses, tell the planner what landed. It will weigh fixing it against carrying on.';
        // a long shot on something that takes catalysts: the omen that uses their quality up to favour one type
        var fav = Z.p < 1 / 12 ? catalystsFor(cat.base, Z.aims.map(function (t) { return t.mi; })).map(function (c) {
          var n = 0;
          Z.W.per.forEach(function (l, f) { if ((FAMS[f].q >> c.i) & 1) n += l.length; });
          return { c: c, share: n / Z.W.total };
        }).filter(function (x) { return x.share < 0.5; }).sort(function (a, b) { return a.share - b.share; })[0] : null;
        if (fav) missNote += ' To help the odds: with quality from ' + fav.c.n + 's on it, Omen of Catalysing Exaltation makes ' + fav.c.type + ' mods more likely, and uses the quality up. By how much isn’t known, so the odds here leave it out.';
        return {
          kind: 'slam', side: Z.s, title: 'Add a ' + SIDE[Z.s], how: how,
          mats: [omenEx(Z.s), { k: ex.k, n: ex.n }].concat(two ? [{ k: 'o_gr_ex', n: 'Omen of Greater Exaltation', opt: true }] : []).concat(fav ? [{ k: 'o_cat_ex', n: 'Omen of Catalysing Exaltation', opt: true }, { k: fav.c.k, n: fav.c.n, opt: true }] : []),
          odds: { p: Z.p, what: 'to hit ' + (Z.aims.length > 1 ? 'one of them' : tName(Z.aims[0])), alt: exP.grade === 2 && pp > Z.p * 1.15 ? { label: exP.n, p: pp } : null },
          floor: ex.floor, note: missNote, warn: warn,
          outcomes: makeOutcomesAdd(Z.s, Z.aims, landable(cat, A, A.sides[Z.s].unfilled)),
          project: { type: 'add', mods: [targetMod(best)] }
        };
      }

      // 4) desecration for the last open target
      if (dp && A.sides[FAMS[dp.t.f].s].open > 0) {
        return desecStep(design, st, A, cat, dp, warn);
      }

      // 5) still unfilled but no open route: removal, a crafted slot that's full, or acceptance
      var sideWithJunk = [0, 1].find(function (s) { return live(A.sides[s]).length && A.sides[s].junkRem.length; });
      if (sideWithJunk !== undefined) return removalStep(design, st, A, cat, sideWithJunk, warn);
      if (stuck.length) return craftCapStep(design, st, A, cat, stuck, warn);
      var left = A.sides[0].unfilled.concat(A.sides[1].unfilled);
      var dMod = st.mods.find(function (m) { return m.desec; });
      return {
        kind: 'stop', title: 'No route left for ' + list(left.map(tName)),
        how: dMod && left.every(function (t) { return methods(cat, t).desecOnly; })
          ? 'An item holds one desecrated modifier, and this one has ' + modLabel(dMod) + '. ' + listAnd(left.map(tName)) + ' only ' + (left.length > 1 ? 'come' : 'comes') + ' from desecration too, so change a target, skip one, or start a new base.'
          : 'The slots are taken by mods you want to keep, and the crafted and desecrated slots are used. Change a target, mark a mod as junk, or start a new base.',
        mats: [], warn: warn,
        outcomes: [{ label: 'Start a new base', o: { type: 'restart' } }].concat(left.map(function (t) { return { label: 'Skip ' + tName(t), o: { type: 'skip', f: t.f } }; }))
      };
    }

    /* A Liquid Emotion on a rare jewel: it deletes a mod and adds its own, like an alloy, but the Crystallisation omens
       don't work on it. Its mod needs a slot, so with that side full the one it deletes has to come from there: a side
       full of junk makes the deletion safe. The game doesn't spell that out, so the step says what it counts on. */
    function emotionStep(cat, A, cp, dp, warn) {
      var yc = FAMS[cp.t.f].s, of = cp.src.of || 1, n = tName(cp.t), Y = A.sides[yc], what = CLASS[cat.cls].n.toLowerCase();
      function pool(x) {   // what it can delete, with one more junk mod on side x (-1: as it is)
        var full = Y.openNow - (x === yc ? 1 : 0) < 1, l = [], j = 0;
        (full ? [yc] : [0, 1]).forEach(function (s) {
          l = l.concat(A.sides[s].removable); j += A.sides[s].junkRem.length + (x === s ? 1 : 0);
        });
        var all = l.length + (x >= 0 && (!full || x === yc) ? 1 : 0);
        return { full: full, l: l, p: all ? Math.min(1, j / all) : 0 };
      }
      var P = pool(-1), best = null;
      [yc, 1 - yc].forEach(function (x) { if (A.sides[x].openNow > 0) { var q = pool(x).p; if (!best || q > best.p) best = { x: x, p: q }; } });
      if (!P.l.length && P.full) return lostStep(A, [cp.t], n + ' can’t be added any more', 'It takes a ' + SIDE[yc] + ' slot, and every ' + SIDE[yc] + ' on the ' + what + ' is Fractured, so none can make room.', null, warn);
      if (P.p < 0.99 && best && best.p > P.p + 0.1) {
        return junkStep(cat, A, best.x, dp, warn, { title: 'Add a ' + SIDE[best.x] + ' to sacrifice',
          how: 'The ' + cp.src.name + ' deletes a random mod, and no omen aims it' + (best.x === yc ? '. Once the ' + SIDE[yc] + 'es are full it has to delete one of those, so fill them with junk first' : ', so give it more junk to hit first'),
          again: 'keep it and add another sacrifice.' });
      }
      var made = function () { var m = { id: newId(), s: yc, mi: cp.src.mi, mark: 'auto', crafted: true }; if (cp.src.fract) m.fract = true; return m; };
      var good = P.l.filter(function (m) { return m.status === 'hit' || m.status === 'keep'; }), junk = P.l.filter(function (m) { return good.indexOf(m) < 0; });
      var outs = junk.concat(good).map(function (m) {
        return { label: (of > 1 ? 'Got it, and it deleted ' : 'It deleted ') + modLabel(m), o: { type: 'craft', remove: m.id, mods: [made()] }, bad: good.indexOf(m) >= 0 };
      });
      if (of > 1) outs.push({ label: 'It added the other one', edit: true });
      return {
        kind: 'craft', side: yc, title: 'Add ' + n + ' with the ' + cp.src.name,
        how: 'Use the ' + cp.src.name + ' on the rare ' + what + '. It deletes a random mod and adds ' + MODS[cp.src.mi].x + ' as a ' + SIDE[yc] + ', which counts as its one crafted modifier. ' +
          (P.full ? 'The ' + SIDE[yc] + 'es are full, so the plan counts on it deleting one of those: its mod has nowhere else to go.' : 'Crystallisation omens don’t work on Liquid Emotions, so it can delete any mod.') +
          (of > 1 ? ' It can also add ' + MODS[cp.src.miss].x + ' instead. The game doesn’t say how it picks, so the odds count one in two.' : '') +
          (cp.src.fract ? ' It comes out Fractured: it stays for good, and the ' + what + ' can’t take a Forgemark after that.' : ''),
        mats: [{ k: cp.src.name, n: cp.src.name }],
        odds: { p: P.p / of, what: of > 1 ? 'to add ' + n + ' and delete junk' : 'that the deletion hits junk' },
        note: P.p >= 0.995 ? 'Every mod it can delete is junk.' : good.length ? 'It can also delete ' + listAnd(good.map(modLabel)) + '. If it does, tell the planner and it will re-route.' : null,
        warn: warn, of: of, miss: of > 1 ? { s: 1 - yc, mi: cp.src.miss, fract: !!cp.src.fract } : null,
        outcomes: outs, project: P.l.length ? { type: 'craft', remove: junk.concat(good)[0].id, mods: [made()] } : { type: 'add', mods: [made()] }
      };
    }

    function junkStep(cat, A, sx, dp, warn, txt) {
      var aims = A.sides[sx].unfilled.filter(function (t) { return rolls(cat, A, t) && !(dp && dp.t === t); });
      var junkMod = { id: newId(), s: sx, mi: null, pseudo: 'any', mark: 'junk' };
      var outs = aims.map(function (t) { return { label: 'Got ' + tName(t) + ' (keep it)', o: { type: 'add', mods: [targetMod(t)] } }; });
      outs.unshift({ label: 'Got junk (good)', o: { type: 'add', mods: [junkMod] } });
      outs.push({ label: 'Pick what landed', pick: { s: sx, mark: 'auto' } });
      return {
        kind: 'sacrifice', side: sx, title: txt.title,
        how: txt.how + '. Activate ' + omenEx(sx).n + ' and use a plain Exalted Orb. Junk is the result you want here.',
        mats: [omenEx(sx), { k: 'exalt', n: 'Exalted Orb' }],
        odds: { p: 1 - hitShare(weights(cat, [sx], 0, A.present, A.on), aims), what: 'to land junk' },
        note: aims.length ? 'If it lands ' + list(aims.map(tName)) + (/^instead/.test(txt.again) ? ' ' : ', ') + txt.again : null,
        warn: warn, outcomes: outs,
        project: { type: 'add', mods: [junkMod] }
      };
    }

    function listAnd(names) { return names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1]; }
    /* A craft-only target is left, but the item already has all the crafted modifiers it can hold. Say why, and offer
       Astrid's Creativity when the base can take it. */
    function craftCapStep(design, st, A, cat, stuck, warn) {
      // Alloys and Perfect or corrupted essences work on a rare; the other essences only on a magic item
      var onRare = function (x) { var mx = methods(cat, x); return mx.alloy.length > 0 || mx.essLate.length > 0; };
      var t = stuck.filter(onRare)[0] || stuck[0], m = methods(cat, t), late = onRare(t);
      var src = (m.alloy[0] || m.essLate[0] || m.essEarly[0]).name;
      var have = listAnd(st.mods.filter(function (x) { return x.crafted; }).map(modLabel));
      var canRune = late && A.craftCap < 2 && socketable(cat.base);
      if (cat.flat) return lostStep(A, stuck, 'No crafted slot left for ' + listAnd(stuck.map(tName)), tName(t) + ' only comes from ' + an(src) + ', and that adds a crafted modifier. Your jewel already has its one: ' + have + '.', 'Start a new jewel', warn);
      var outs = [];
      if (canRune) outs.push({ label: 'Plan it with Astrid’s Creativity', astrid: true });
      stuck.forEach(function (x) { outs.push({ label: 'Skip ' + tName(x), o: { type: 'skip', f: x.f } }); });
      outs.push({ label: 'Start a new base', o: { type: 'restart' } });
      return {
        kind: canRune ? 'rune' : 'stop',
        title: canRune ? 'Use Astrid’s Creativity for ' + tName(t) : late ? 'No crafted slot left for ' + listAnd(stuck.map(tName)) : 'No route left for ' + listAnd(stuck.map(tName)),
        how: !late ? tName(t) + ' at this tier only comes from ' + an(src) + ', which needs a magic item, and this one is rare. Start a new base to get it, or skip it.' :
          tName(t) + ' only comes from ' + an(src) + ', and that adds a crafted modifier. ' +
          (A.craftCap > 1 ? 'Both crafted slots are already used (' + have + ').' : 'Your item already has its one crafted modifier: ' + have + '.') +
          (canRune ? ' Astrid’s Creativity, a rune, lets it hold a second. Plan it with the rune and the next steps show the way: socket the rune (with an Artificer’s Orb if there’s no free socket), then use the ' + src + ' with a Crystallisation omen.'
            : socketable(cat.base) ? ' Two is the most an item can hold, even with Astrid’s Creativity.' : ' This base can’t take augment sockets, so Astrid’s Creativity isn’t an option.'),
        mats: canRune ? [{ k: 'Astrid\'s Creativity', n: 'Astrid’s Creativity' }, { k: src, n: src }] : [],
        note: canRune ? 'The prices are for the rune and the ' + src + '. The omens and any sacrifice show up in the next steps.' : null,
        warn: warn, outcomes: outs
      };
    }

    function modLabel(m) {
      if (m.pseudo) return 'the junk ' + SIDE[m.s];
      return famName(MODS[m.mi].f);
    }

    function desecStep(design, st, A, cat, dp, warn) {
      var ds = FAMS[dp.t.f].s;
      var bone = boneFor(cat.cls);
      var lg = design.league || LEAGUE;
      var F = cat.byFam.get(dp.t.f), dm0 = methods(cat, dp.t);
      if (!dm0.slam && !dm0.lich.length) return otherStep(cat, A, dp, warn);
      var lm = F && F.lich.find(function (d) { return d.mi === dp.t.mi; });
      var lichName = lm ? lm.lich : null;
      // the lich omens say "Weapon or Jewellery": not belts, and not quivers
      var lichOmen = lichName && (isWeapon(cat.cls) || isJewel(cat.cls))
        ? { k: lichName === 'Ulaman' ? 'o_sov' : lichName === 'Amanamu' ? 'o_liege' : 'o_black', n: 'Omen of the ' + (lichName === 'Ulaman' ? 'Sovereign' : lichName === 'Amanamu' ? 'Liege' : 'Blackblooded') } : null;
      var retry = (guess('o_light', lg) || 7) + (guess('annul', lg) || 0.5);
      function option(kind) {
        var boneName = kind + ' ' + bone;
        var floor = kind === 'Ancient' ? 40 : 0;
        var W = lichOmen ? null : weights(cat, [ds], floor, A.present, null, { lich: true });
        if (lichOmen) {
          // a lich omen limits the reveal to that lich's mods
          var n = 0, per = new Map();
          cat.sides[ds].forEach(function (Fm) {
            var l = Fm.lich.filter(function (d) { return d.lich === lichName; });
            if (l.length && !A.present.has(Fm.f)) { per.set(Fm.f, l); n += l.length; }
          });
          W = { cat: cat, total: n, per: per };
        }
        var q = hitShare(W, [dp.t]);
        var p3 = 1 - Math.pow(1 - q, 3), p6 = 1 - Math.pow(1 - q, 6);
        var mats = [omenNec(ds), { k: boneName, n: boneName }, { k: 'o_echo', n: 'Omen of Abyssal Echoes' }];
        if (lichOmen) mats.splice(1, 0, lichOmen);
        var a = matsCost(mats, lg).guess;
        var exp = p6 > 0 ? a + (1 / p6 - 1) * (a + retry) : Infinity;
        return { kind: kind, boneName: boneName, mats: mats, p3: p3, p6: p6, cost: a, exp: exp };
      }
      var jewel = bone === 'Cranium';   // jewels take one bone, the Preserved Cranium
      var pres = option('Preserved'), anc = jewel ? pres : option('Ancient');
      var pick = cat.ilvl >= 40 && anc.exp < pres.exp * 0.9 ? anc : pres;   // an Ancient bone's mods start at level 40
      var dm = { id: newId(), s: ds, mi: dp.t.mi, mark: 'auto', desec: true };
      var how = 'Activate ' + omenNec(ds).n + (lichOmen ? ', ' + lichOmen.n : '') + ' and Omen of Abyssal Echoes, then use ' + an(pick.boneName) + '. At the Well of Souls, choose ' + tName(dp.t) + ' if it’s offered. Echoes lets you reroll the three options once.';
      var note = (jewel ? 'The Preserved Cranium is the one bone for jewels.' : pick === anc ? 'An Ancient bone only offers mod level 40+, so the right tier shows up more often (' + oddsLabel(anc.p6) + ' vs ' + oddsLabel(pres.p6) + ' with a Preserved one).'
        : 'A Preserved bone is the better deal here' + (anc.p6 > pres.p6 && cat.ilvl >= 40 ? ' (an Ancient one: ' + oddsLabel(anc.p6) + ', but it costs far more)' : '') + '.') +
        ' If nothing fits, pick the least bad option. Omen of Light with an Orb of Annulment removes only the desecrated mod so you can try again.';
      var others = A.sides[ds].unfilled.filter(function (t) { return t !== dp.t && methods(cat, t).desec && !A.present.has(t.f); });
      var outs = [{ label: 'Picked ' + tName(dp.t), o: { type: 'add', mods: [dm] }, aim: true }];
      others.forEach(function (t) { outs.push({ label: 'Picked ' + tName(t), o: { type: 'add', mods: [{ id: newId(), s: ds, mi: t.mi, mark: 'auto', desec: true }] } }); });
      outs.push({ label: 'Picked something else', pick: { s: ds, mark: 'auto', desec: true } });
      return {
        kind: 'desec', side: ds, title: 'Pick the last ' + SIDE[ds] + ' at the Well of Souls', how: how,
        mats: pick.mats, odds: { p: pick.p6, what: 'to be offered ' + tName(dp.t) + ' (' + oddsLabel(pick.p3) + ' without the reroll)' },
        note: note, warn: warn, outcomes: outs, project: { type: 'add', mods: [dm] }
      };
    }

    /* An Otherworldly target: the one bone that can offer it. The game gives no odds for it, so they count every mod
       the Well could offer equally, like the rest, and say so. */
    function otherStep(cat, A, dp, warn) {
      var ds = FAMS[dp.t.f].s, n = tName(dp.t);
      var q = hitShare(weights(cat, [ds], 0, A.present, null, { lich: true, other: true }), [dp.t]);
      var p3 = 1 - Math.pow(1 - q, 3), p6 = 1 - Math.pow(1 - q, 6);
      var dm = { id: newId(), s: ds, mi: dp.t.mi, mark: 'auto', desec: true };
      return {
        kind: 'desec', side: ds, title: 'Look for ' + n + ' with an Altered Collarbone',
        how: 'Activate ' + omenNec(ds).n + ' and Omen of Abyssal Echoes, then use an Altered Collarbone: it can offer Otherworldly modifiers, which nothing else adds to a finished item. At the Well of Souls, choose ' + n + ' if it’s offered. Echoes lets you reroll the three options once. Leave the lich omens out: they only offer their own mods.',
        mats: [omenNec(ds), { k: 'Altered Collarbone', n: 'Altered Collarbone' }, { k: 'o_echo', n: 'Omen of Abyssal Echoes' }],
        odds: { p: p6, what: 'to be offered ' + n + ' (' + oddsLabel(p3) + ' without the reroll), as a rough guess' },
        note: 'The game only says the bone has “a chance” at Otherworldly modifiers. These odds count every mod equally, so they may be well off. If nothing fits, pick the least bad option: Omen of Light with an Orb of Annulment removes only the desecrated mod, so you can try again.',
        warn: warn,
        outcomes: [{ label: 'Picked ' + n, o: { type: 'add', mods: [dm] }, aim: true }, { label: 'Picked something else', pick: { s: ds, mark: 'auto', desec: true } }],
        project: { type: 'add', mods: [dm] }
      };
    }

    /* Forgemarks (1.0) by item type: [name, lowest mod level of what they turn into]. Crimson Iron and its like only work
       up to item level 64. */
    function forgemarks(cat) {
      if (cat.cls === 'jewel') return [{ n: 'Raw Bloodstone', floor: 0 }];
      var l = cat.cls === 'quiver' || isWeapon(cat.cls) ? ['Crimson Iron', 'Sanguine Iron', 'Sovereign Iron']
        : isArmour(cat.cls) || cat.cls === 'belt' ? ['Scarlet Hide', 'Incurable Hide', 'Undying Hide'] : ['Vermilion Gold', 'Auric Gold', 'Eternal Gold'];
      return [{ n: l[0], floor: 0, max: 64 }, { n: l[1], floor: 35 }, { n: l[2], floor: 50 }].filter(function (x) { return !x.max || cat.ilvl <= x.max; });
    }

    /* Roughly what it costs to have the mods on this item again from a new base: the plan's own steps for just those,
       each paid for until it lands and starting over on every miss, so it errs on the dear side. Rolling the magic base counts here
       (nothing else prices it). Infinity where a base has no price: one from the Genesis Tree or the Grasping Orchid. */
    var REBUILT = {}, rebuilding = false;
    function rebuildCost(design, st, A) {
      if (rebuilding || A.hits < 1) return A.hits < 1 ? 0 : Infinity;
      // only what the item has: its mods are the whole design here, so the plan gets them the cheapest way it knows
      var has = {};
      [0, 1].forEach(function (s) { A.T[s].forEach(function (t) { if (A.sides[s].unfilled.indexOf(t) < 0) has[t.f] = 1; }); });
      var d = Object.assign({}, design, { targets: design.targets.map(function (l) { return l.map(function (t) { return t && has[t.f] ? t : null; }); }) });
      var lg = design.league || LEAGUE;
      var key = [d.base, d.ilvl, d.astrid ? 1 : 0, d.serle ? 1 : 0, lg, d.targets.map(function (l) { return l.filter(Boolean).map(function (x) { return x.mi; }).join(','); }).join('|')].join(';');
      if (REBUILT[key] === undefined) {
        var cat = catalog(d.base, d.ilvl), s = { rarity: 'none', mods: [], done: {}, skip: {} }, sum = 0, ok = false;
        rebuilding = true;
        try {
          for (var i = 0; i < 16 && !ok; i++) {
            var step = nextStep(d, s);
            if (!step.project || step.key === 'tree' || special(d.base).ring || /^(done|stop|finish|remove|lost)$/.test(step.kind) || step.project.type === 'restart') break;
            sum = step.roll ? step.roll(lg) : (sum + matsCost(step.mats, lg).guess) / Math.max(step.odds ? step.odds.p : 1, 0.001);
            s = apply(s, step.project);
            var B = analyze(cat, d, s);
            ok = !B.sides[0].unfilled.length && !B.sides[1].unfilled.length;
          }
        } finally { rebuilding = false; }
        if (Object.keys(REBUILT).length > 300) REBUILT = {};
        REBUILT[key] = ok ? sum : Infinity;
      }
      return REBUILT[key];
    }

    /* Your mods on the item that only the Genesis Tree makes: no currency puts them back, so another base is no cheap way out. */
    function grownOn(cat, A) {
      return A.sides[0].mods.concat(A.sides[1].mods).filter(function (m) {
        return m.status === 'hit' && m.mi !== null && m.mi !== undefined && methods(cat, { f: MODS[m.mi].f, mi: m.mi, lv: MODS[m.mi].l }).treeOnly;
      });
    }

    /* A target only desecration adds, on an item whose one desecrated mod is there to stay. */
    function noDesec(cat, A, t) { return A.desecKept && methods(cat, t).desecOnly; }

    function removalStep(design, st, A, cat, s, warn) {
      var S0 = A.sides[s];
      var S = Object.assign({}, S0, { unfilled: S0.unfilled.filter(function (t) { return !(A.craftedUsed && methods(cat, t).craftOnly) && !noDesec(cat, A, t); }) });
      var lg = design.league || LEAGUE;
      var options = [], grown = grownOn(cat, A);
      function lvl(m) { return m.pseudo ? 999 : MODS[m.mi].l; }
      function isJunk(m) { return (m.status === 'junk' || m.status === 'low') && !m.fract; }
      var aims = S.unfilled.filter(function (t) { return rolls(cat, A, t); });
      var best = aims.slice().sort(function (a, b) { return (hardness(cat, A, b) - hardness(cat, A, a)) || (a.f - b.f); })[0];
      var dj = S.junkRem.find(function (m) { return m.desec; });
      if (dj) {
        options.push({ key: 'light', label: 'Omen of Light + Orb of Annulment', mats: [{ k: 'o_light', n: 'Omen of Light' }, { k: 'annul', n: 'Orb of Annulment' }], p: 1,
          text: 'Removes only the desecrated mod (' + modLabel(dj) + '), and you can desecrate again.',
          outcomes: [{ label: 'Removed it', o: { type: 'remove', id: dj.id } }], project: { type: 'remove', id: dj.id } });
      }
      if (S.junkRem.length) {
        var pa = S.junkRem.length / S.removable.length;
        // mods only the Genesis Tree makes: losing one means looking for another item
        var dear = grown.filter(function (m) { return S.removable.indexOf(m) >= 0; });
        options.push({ key: 'annul', label: omenAn(s).n + ' + Orb of Annulment', mats: [omenAn(s), { k: 'annul', n: 'Orb of Annulment' }], p: pa,
          text: pa >= 0.995 ? 'Every ' + SIDE[s] + ' you could lose is junk, so this can only remove junk and frees the slot.' : 'Removes a random ' + SIDE[s] + ' and frees the slot: ' + oddsLabel(pa) + ' that it’s junk.' +
            (dear.length ? ' It could take ' + listAnd(dear.map(modLabel)) + ', which no currency puts back.' : ''), risk: dear.length ? 100 : 20,
          outcomes: S.removable.map(function (m) { return { label: 'Removed ' + modLabel(m), o: { type: 'remove', id: m.id }, bad: !isJunk(m) }; }).sort(function (a, b) { return a.bad - b.bad; }),
          project: { type: 'remove', id: S.junkRem[0].id } });
      }
      var real = st.mods.filter(function (m) { return !m.pseudo && !m.fract; });
      if (real.length) {
        var lowAll = real.slice().sort(function (a, b) { return lvl(a) - lvl(b); })[0];
        var lowSide = real.filter(function (m) { return m.s === s; }).sort(function (a, b) { return lvl(a) - lvl(b); })[0];
        var other = A.sides[1 - s];
        var addSides = other.openNow > 0 ? [0, 1] : [s];
        var oddsWithout = function (m) { return hitShare(weights(cat, addSides, 0, m ? without(A, [m]) : A.present, A.on), aims); };
        var where = addSides.length > 1 ? 'a random mod (prefix or suffix)' : 'a random ' + SIDE[s];
        var proj = function (id) { return best ? { type: 'craft', remove: id, mods: [targetMod(best)] } : { type: 'remove', id: id }; };
        var tie = function (m) { return real.filter(function (x) { return x !== m && lvl(x) === lvl(m); }).length > 0; };
        var pc = 0;
        if (lowAll && lowAll.s === s && isJunk(lowAll) && !tie(lowAll)) {
          pc = oddsWithout(lowAll);
          options.push({ key: 'whittle', label: 'Omen of Whittling + Chaos Orb', mats: [{ k: 'o_whit', n: 'Omen of Whittling' }, { k: 'chaos', n: 'Chaos Orb' }], p: 1, swap: true, pAdd: pc,
            text: modLabel(lowAll) + ' has the lowest item level on the item, so Whittling removes it for certain. The Chaos Orb then adds ' + where + ' in its place (' + oddsLabel(pc) + ' to hit a target), so the slot is rerolled rather than freed.',
            outcomes: makeOutcomesAdd(s, aims, landable(cat, A, S.unfilled, [lowAll]), lowAll.id), project: proj(lowAll.id) });
        } else if (lowSide && isJunk(lowSide) && !tie(lowSide)) {
          pc = oddsWithout(lowSide);
          options.push({ key: 'whittleE', label: 'Whittling + ' + omenEr(s).n + ' + Chaos Orb', mats: [{ k: 'o_whit', n: 'Omen of Whittling' }, omenEr(s), { k: 'chaos', n: 'Chaos Orb' }], p: 1, swap: true, pAdd: pc,
            text: modLabel(lowSide) + ' is the lowest-level ' + SIDE[s] + '. Erasure keeps the Chaos Orb on the ' + SIDE[s] + ' side and Whittling takes the lowest level there, so it goes for certain. The Chaos Orb adds ' + where + ' in its place (' + oddsLabel(pc) + ' to hit a target).',
            outcomes: makeOutcomesAdd(s, aims, landable(cat, A, S.unfilled, [lowSide]), lowSide.id), project: proj(lowSide.id) });
        }
      }
      /* A Forgemark in place of each junk mod here, then one reforge: the player picks what goes, but what lands is
         Fractured, so an item gets one go at it. */
      if (!A.fract && S.junkRem.length && aims.length) {
        var marks = S.junkRem.slice(), fms = forgemarks(cat), fm = fms[0], hi = fms[fms.length - 1];
        var left = without(A, marks);
        var hitAny = function (floor) { return 1 - Math.pow(1 - hitShare(weights(cat, [s], floor, left, A.on), aims), marks.length); };
        var pf = hitAny(fm.floor), ph = hitAny(hi.floor), one = marks.length === 1;
        var ids = marks.map(function (m) { return m.id; });
        var dud = function () { return { id: newId(), s: s, mi: null, pseudo: 'junk', mark: 'junk', fract: true }; };
        var hit = function (t) { return [Object.assign(targetMod(t), { fract: true })].concat(marks.slice(1).map(dud)); };
        var fo = aims.map(function (t) { return { label: 'Got ' + tName(t), o: { type: 'reforge', remove: ids, mods: hit(t) }, aim: true }; });
        if (one) fo.push({ label: 'Something else', pick: { s: s, mark: 'auto', remove: ids[0], fract: true } });
        else fo.push({ label: 'None of them hit', o: { type: 'reforge', remove: ids, mods: marks.map(dud) } }, { label: 'More than one hit', edit: true });
        options.push({ key: 'forge', once: true, swap: true, label: 'Forgemark it (' + fm.n + ')', mats: [{ k: fm.n, n: fm.n, q: marks.length }], p: 1, pAdd: pf, floor: fm.floor, marks: marks.length,
          text: 'Use ' + (one ? an(fm.n) + ' on the junk' : marks.length + ' ' + fm.n + ', one on each junk ' + SIDE[s]) + ' (you choose, so nothing else is at risk), then reforge the item at Varric’s Reforging Bench. ' +
            (one ? 'It turns' : 'Each turns') + ' into a random ' + SIDE[s] + (fm.floor ? ' of mod level ' + fm.floor + ' or higher' : '') + ': ' + oddsLabel(pf) + ' that you get a target' +
            (hi !== fm && ph > pf * 1.1 ? ' (' + oddsLabel(ph) + ' with ' + hi.n + ')' : '') + '. That counts on the new mod staying a ' + SIDE[s] + ', which the game doesn’t say. What lands is Fractured, so it stays for good and the item can’t be marked again. Mark junk on the other side too before you reforge.',
          outcomes: fo, project: { type: 'reforge', remove: ids, mods: hit(best) } });
      }
      /* One more suffix slot instead: the junk stays, and the item can be complete all the same. */
      if (s === 1 && socketable(cat.base) && !design.serle && !serleIn(cat, st) && runesIn(st, cat).length < normalSockets(cat.base)) {
        options.push({ key: 'serle', label: 'Socket Serle’s Triumph', mats: [{ k: 'artificer', n: 'Artificer’s Orb', opt: true }, { k: 'Serle\'s Triumph', n: 'Serle’s Triumph' }], p: 1,
          text: 'The rune lets the item hold one more suffix, so the junk can stay and nothing is at risk. It takes an augment socket for good (add one with an Artificer’s Orb if there’s none free), so that socket can’t hold another rune.',
          outcomes: [{ label: 'Socketed it', o: { type: 'finish', key: 'serle' } }], project: { type: 'finish', key: 'serle' } });
      }
      /* Skipping: the hardest target first (the one the advice settles on), then each other one, so the player picks
         which to give up. */
      S.unfilled.slice().sort(byHardness(cat, A)).forEach(function (t, i) {
        options.push({ key: i ? 'settle-' + t.f : 'settle', skip: true, label: 'Skip ' + tName(t), mats: [], p: 1,
          text: 'Keep the junk and finish without ' + tName(t) + '. Costs nothing, and you can bring it back later.',
          outcomes: [{ label: 'Skip ' + tName(t), o: { type: 'skip', f: t.f } }], project: { type: 'skip', f: t.f } });
      });
      options.push({ key: 'restart', label: 'Start a new base', mats: [], p: 1, text: 'Throws this item away. ' + (grown.length ? 'You’d have to find another ' + CLASS[cat.cls].n.toLowerCase() + ' from the Genesis Tree with ' + listAnd(grown.map(modLabel)) + '.' : 'Often the cheapest fix while only one or two of your mods are on it.'),
        outcomes: [{ label: 'Start a new base', o: { type: 'restart' } }], project: { type: 'restart' } });
      /* Rough average spend to make progress: certain fixes cost their price; a random removal pays again on misses
         plus about 20 div to re-add a good mod it takes (100 for one only the Genesis Tree makes); a Chaos reroll pays
         until it lands a target. */
      options.forEach(function (op) {
        var mc = matsCost(required(op.mats), lg), g = mc.guess;
        op.cost = mc.sum; op.known = mc.known;
        if (!op.mats.length) op.exp = 0;
        else if (op.swap) op.exp = g / Math.max(op.pAdd, 0.001);
        else op.exp = g / Math.max(op.p, 0.01) + (1 - op.p) / Math.max(op.p, 0.01) * (op.risk || 20);
      });
      function find(k) { return options.find(function (op) { return op.key === k; }); }
      var few = A.hits <= 1 && !grown.length;
      // Serle's Triumph is listed but not suggested with next to nothing on the item (a new base is the cheap fix), nor
      // over Omen of Light, which gives back the desecration too
      var paid = options.filter(function (op) { return op.mats.length && !op.once && !(op.key === 'serle' && (few || find('light'))); }).sort(function (a, b) { return a.exp - b.exp; });
      var best0 = paid[0];
      var rec, why;
      /* One mod on the item: a new base is cheaper than any removal, unless only the Genesis Tree makes that mod. Two or
         more: fix it, unless having exactly those mods again costs less, or every fix is very dear. The limits were
         picked by following the advice to the end on random designs (E.costPlan) and keeping the cheapest. */
      var again = A.hits >= 2 ? rebuildCost(design, st, A) : Infinity;
      if (best0 && A.hits >= 2 && best0.exp >= 5 && again <= 50 && again <= best0.exp) { rec = find('restart'); why = 'again'; }
      else if (best0 && (!few || best0.exp <= 2) && best0.exp <= 50) { rec = best0; why = 'fix'; }
      else if (few) { rec = find('restart'); why = 'restart'; }
      else if (find('forge') && matsCost(find('forge').mats, lg).guess <= 2) { rec = find('forge'); why = 'forge'; }   // before giving up on one, a cheap last try
      else { rec = find('settle') || find('restart'); why = 'settle'; }
      options.sort(function (a, b) {
        if (a === rec) return -1;
        if (b === rec) return 1;
        return (a.mats.length ? a.exp : 1e9) - (b.mats.length ? b.exp : 1e9);
      });
      var named = [], seenN = {}, anon = 0;
      S.junkRem.forEach(function (m) { if (m.pseudo) anon += 1; else { var n = modLabel(m); if (!seenN[n]) { seenN[n] = 1; named.push(n); } } });
      if (anon) named.push(anon === 1 ? (named.length ? 'a junk ' + SIDE[s] : 'a junk ' + SIDE[s]) : anon + ' junk ' + SIDE[s] + 'es');
      var junkNames = named;
      return {
        kind: 'remove', side: s, title: 'Make room on the ' + SIDE[s] + ' side',
        how: list(S.unfilled.map(tName)) + (S.unfilled.length > 1 ? ' still need' : ' still needs') + ' a slot, but the ' + SIDE[s] + ' slots are taken' + (junkNames.length ? ' by junk: ' + list(junkNames) + '.' : '.'),
        mats: rec.mats, odds: rec.mats.length ? { p: rec.swap ? rec.pAdd : rec.p, what: rec.swap ? 'to reroll it into a target' : 'to remove junk' } : null,
        options: options, recommended: rec.key, warn: warn,
        note: (why === 'restart' ? 'With ' + (A.hits ? 'only one' : 'none') + ' of your mods on the item, a new base costs less than any fix here. Every option is still open.'
          : why === 'again' ? 'A new base gets back to ' + A.hits + ' of your mods for ' + aboutDiv(again) + ' (rolling it included), and the cheapest fix here averages ' + aboutDiv(best0.exp) + '. Every option is still open.'
          : why === 'settle' ? 'Every fix here is dear, so skipping one target is the practical call. The other options are still listed.'
          : why === 'forge' ? 'Every other fix here is dear. A Forgemark is a long shot at a target, but it costs little, and whatever lands usually beats junk. If it misses, skip that target.'
          : rec.key === 'serle' ? 'The rune costs less than any removal here, and every mod you have stays. If you’d rather keep the socket for another rune, the other options are still listed.'
          : few ? 'The cheapest fix here averages ' + aboutDiv(best0.exp) + ', so try it before starting over.'
          : grown.length ? 'Starting over would mean finding another ' + CLASS[cat.cls].n.toLowerCase() + ' with ' + listAnd(grown.map(modLabel)) + ', so fixing this one is usually the better bet.'
          : 'Starting over would mean rolling the ' + A.hits + ' mods you have again, with the same chance of junk, so fixing it is usually the better bet.') +
          (paid.some(function (op) { return !op.known; }) ? ' Some of this has no price in this league, so the advice goes by another league’s price for it.' : ''),
        outcomes: rec.outcomes, project: rec.project
      };
    }

    /* The versions the Verisium Anvil offers for the few bases with more than one, by what sets them apart. */
    function anvilVersions(b) {
      return (b.rfo || []).map(function (v) {
        var t = v.PhysicalMax ? [v.PhysicalMin + '–' + v.PhysicalMax + ' Physical', v.AttackRateBase + ' attacks a second', v.CritChanceBase + '% crit']
          : [['Armour', 'Armour'], ['Evasion', 'Evasion'], ['EnergyShield', 'Energy Shield'], ['Ward', 'Runic Ward']].filter(function (x) { return v[x[0]]; }).map(function (x) { return v[x[0]] + ' ' + x[1]; });
        return t.concat(v.im || []).join(', ');
      });
    }
    function finishStep(design, st, A, cat) {
      var done = st.done || {};
      var cls = cat.cls;
      var armour = isArmour(cls), martial = isMartial(cls), caster = isCaster(cls);
      if (!done.quality && (armour || martial || caster)) {
        var q = armour ? { k: 'scrap', n: 'Armourer’s Scrap' } : martial ? { k: 'whetstone', n: 'Blacksmith’s Whetstone' } : { k: 'etcher', n: 'Arcanist’s Etcher' };
        return { kind: 'finish', key: 'quality', title: 'Raise quality to 20%', how: 'Use ' + q.n + ' (Greater ones add more per use) until it reaches 20%.' + (armour ? ' On armour, quality also raises Runic Ward.' : ''),
          mats: [{ k: q.k, n: q.n, q: 4 }], outcomes: [{ label: 'Done', o: { type: 'finish', key: 'quality' } }, { label: 'Skip', o: { type: 'finish', key: 'quality' } }], project: { type: 'finish', key: 'quality' } };
      }
      if (!done.quality && cls === 'flask') {
        return { kind: 'finish', key: 'quality', title: 'Raise quality to 20%', how: 'Use Glassblower’s Baubles until it reaches 20%. Each 1% of quality gives 1% more ' + (cat.base.sub === 'Mana' ? 'mana' : 'life') + ' recovery.',
          mats: [{ k: 'bauble', n: 'Glassblower’s Bauble', opt: true }], note: 'The price shown is for one.', outcomes: [{ label: 'Done', o: { type: 'finish', key: 'quality' } }, { label: 'Skip', o: { type: 'finish', key: 'quality' } }], project: { type: 'finish', key: 'quality' } };
      }
      if (isFather(cat.base)) {
        var anvil = anvilStep(done);
        if (anvil) return anvil;
      } else if (!done.runeforge && design.runeforge && (cat.base.rf || cat.base.rfw)) {
        var rfText = cat.base.rf
          ? 'It trades some base defences for Runic Ward' + (cat.base.rf.Ward ? ' (' + cat.base.rf.Ward + ' base Runic Ward)' : '') + '.'
          : 'It changes the weapon’s base damage, so compare the preview with what you have.';
        // Grasping Mail takes Exceptional Verisium, and the Anvil offers four versions of it
        var grasp = rollsRing(cat.base);
        var vq = cat.base.n === 'Blacksteel Gauntlets' ? 355 : null, vers = grasp ? [] : anvilVersions(cat.base);
        return { kind: 'finish', key: 'runeforge', title: 'Runeforge it', how: 'At the Verisium Anvil, turn it into Runeforged ' + cat.base.n + '. Check the preview first. ' + rfText +
            (grasp ? ' The Anvil offers four versions (Str/Dex, Dex/Int, Str/Int and Str/Dex/Int, which has the most Runic Ward).' : '') +
            (vers.length ? ' The Anvil offers ' + vers.length + ' versions: ' + vers.join('; or ') + '.' : '') + ' Your mods stay.',
          mats: grasp ? [{ k: 'xverisium', n: 'Exceptional Verisium', q: 5 }] : [{ k: 'verisium', n: 'Verisium', q: vq || 100, approx: !vq }],
          note: vq || grasp ? null : 'The Anvil shows how much Verisium this base needs. Blacksteel Gauntlets take 355; the price shown is per 100.',
          outcomes: [{ label: 'Done', o: { type: 'finish', key: 'runeforge' } }, { label: 'Skip', o: { type: 'finish', key: 'runeforge' } }], project: { type: 'finish', key: 'runeforge' } };
      }
      if (!done.catalyst && takesCatalyst(cat.base)) {
        var good = st.mods.filter(function (m) { return m.mi !== null && m.mi !== undefined && m.status !== 'junk'; }).map(function (m) { return m.mi; });
        // ties go to the design's first box
        var order = design.targets[0].concat(design.targets[1]).filter(Boolean).map(function (t) { return t.f; });
        function rank(c) { return Math.min.apply(null, c.mis.map(function (mi) { var i = order.indexOf(MODS[mi].f); return i < 0 ? 99 : i; })); }
        var cl = catalystsFor(cat.base, good).sort(function (a, c) { return c.mis.length - a.mis.length || rank(a) - rank(c); }), top = cl[0], nm = function (c) { return listAnd(c.mis.map(function (mi) { return famName(MODS[mi].f); })); };
        if (top) {
          var also = cl.filter(function (c) { return c.mis.some(function (mi) { return top.mis.indexOf(mi) < 0; }); });
          return { kind: 'finish', key: 'catalyst', title: 'Raise quality with catalysts',
            how: 'Use ' + top.n + 's until the quality is at its maximum (20% unless a mod raises it). They raise the ' + top.type + ' mods, so ' + nm(top) + (top.mis.length > 1 ? ' get' : ' gets') + ' up to 20% better values.' +
              (also.length ? ' An item holds one kind of quality at a time, so pick the mods you care about most. The other choices: ' + also.map(function (c) { return c.n + ' (' + nm(c) + ')'; }).join('; ') + '.' : ''),
            mats: [{ k: top.k, n: top.n, opt: true }], note: 'The price shown is for one. How much quality each one adds isn’t in the game’s texts, so buy a few and see.',
            outcomes: [{ label: 'Done', o: { type: 'finish', key: 'catalyst' } }, { label: 'Skip', o: { type: 'finish', key: 'catalyst' } }], project: { type: 'finish', key: 'catalyst' } };
        }
      }
      if (!done.divine) {
        return { kind: 'finish', key: 'divine', title: 'Divine low rolls (optional)', how: 'A Divine Orb rerolls every value within its tier. Only worth it if several rolls are near the bottom of their range. Omen of Sanctification turns it into a one-time 78–122% gamble that locks the item.',
          mats: [{ k: 'divine', n: 'Divine Orb', opt: true }], outcomes: [{ label: 'Done', o: { type: 'finish', key: 'divine' } }, { label: 'Skip', o: { type: 'finish', key: 'divine' } }], project: { type: 'finish', key: 'divine' } };
      }
      var inIt = runesIn(st, cat);
      if (!done.sockets && socketable(cat.base) && inIt.length < normalSockets(cat.base)) {
        return { kind: 'finish', key: 'sockets', title: 'Sockets and runes', how: (inIt.length ? listAnd(inIt) + (inIt.length > 1 ? ' already fill ' + inIt.length + ' sockets, so leave those alone. ' : ' already fills one socket, so leave that one alone. ') : '') + 'Add sockets with Artificer’s Orbs and fill them with runes or soul cores. Socketing is permanent; a new rune destroys the old one.',
          mats: [{ k: 'artificer', n: 'Artificer’s Orb', opt: true }], outcomes: [{ label: 'Done', o: { type: 'finish', key: 'sockets' } }, { label: 'Skip', o: { type: 'finish', key: 'sockets' } }], project: { type: 'finish', key: 'sockets' } };
      }
      if (cat.magic) return { kind: 'done', title: 'Finished', how: 'Every target is on it, and one prefix and one suffix is all ' + an(CLASS[cls].n.toLowerCase()) + ' can hold.', mats: [], outcomes: [] };
      return { kind: 'done', title: 'Finished', how: 'Every target is on the item. A Vaal Orb is the only thing left, and it can brick the item, so only use one on a copy you can afford to lose. On a very dear item, Hinekora’s Lock shows what the orb would do before you use it.', mats: [], outcomes: [] };
    }

    /* ---------- applying outcomes ---------- */
    function clone(st) { return JSON.parse(JSON.stringify(st)); }
    function apply(st, o) {
      var n = clone(st);
      n.done = n.done || {};
      switch (o.type) {
        case 'setBase': n.rarity = o.rarity || 'magic'; n.mods = clone(o.mods); n.done = {}; break;
        case 'add': n.mods = n.mods.concat(clone(o.mods)); break;
        case 'rare': n.rarity = 'rare'; n.mods = n.mods.concat(clone(o.mods || [])); break;
        case 'remove':
          n.mods = n.mods.filter(function (m) { return m.id !== o.id; });
          break;
        case 'craft':
          n.mods = n.mods.filter(function (m) { return m.id !== o.remove; }).concat(clone(o.mods));
          break;
        case 'reforge':   // every mark at once
          n.mods = n.mods.filter(function (m) { return o.remove.indexOf(m.id) < 0; }).concat(clone(o.mods));
          break;
        case 'restart': n.rarity = 'none'; n.mods = []; n.done = {}; n.corrupted = false; n.skip = {}; break;
        case 'skip': n.skip = n.skip || {}; n.skip[o.f] = true; break;
        case 'finish': (o.keys || [o.key]).forEach(function (k) { n.done[k] = true; }); break;
      }
      return n;
    }

    /* ---------- plan: current step plus the projected happy path ---------- */
    function plan(design, st) {
      var steps = [];
      var s = clone(st);
      for (var i = 0; i < 16; i++) {
        var step = nextStep(design, s);
        steps.push(step);
        if (!step.project || step.kind === 'done' || step.kind === 'stop') break;
        if (step.project.type === 'restart') { step.endsHere = true; break; }
        s = apply(s, step.project);
      }
      return steps;
    }

    /* What to look for on a bought item of this rarity: the first state the plan reaches at that rarity from a fresh
       base. For magic that's the base it starts from (the rarest targets, or any mod on the side an alloy will clear);
       for rare, the item right after it turns rare. */
    function suggest(design, rarity, skip) {
      var s = { rarity: 'none', mods: [], done: {}, skip: clone(skip || {}) };
      for (var i = 0; i < 8; i++) {
        var step = nextStep(design, s);
        if (!step.project || step.kind === 'done' || step.kind === 'stop' || step.project.type === 'restart') return null;
        s = apply(s, step.project);
        if (s.rarity === rarity) return s.mods;
      }
      return null;
    }

    function summary(design, st) {
      var cat = catalog(design.base, design.ilvl);
      var A = analyze(cat, design, st);
      return { A: A, cat: cat, cp: craftedPlan(cat, A, st), dp: desecPlan(cat, A, craftedPlan(cat, A, st)) };
    }

    function slamOddsFor(design, t) {
      var cat = catalog(design.base, design.ilvl);
      var m = methods(cat, t), on = {};
      if (m.rune) on[m.rune] = true;
      var ex = orb('exalt', 1, cat.orbLv);
      return { greater: hitShare(weights(cat, [FAMS[t.f].s], ex.floor, new Set(), on), [t]), orb: ex.grade ? 'Greater Exalt' : 'Exalt', regal: orb('regal', 2, cat.orbLv).n.replace(' Orb', ''), m: m };
    }
    /* Odds of a Bloodforged target and of an Otherworldly one on an empty item, for the route list. */
    function specialOdds(design, t) {
      var cat = catalog(design.base, design.ilvl), A = { sides: [{ unfilled: [] }, { unfilled: [] }], present: new Set() }, m = methods(cat, t), s = FAMS[t.f].s;
      A.sides[s].unfilled = [t];
      if (m.bloodOnly) return bloodPlan(cat, A);
      if (m.other.length) { var q = hitShare(weights(cat, [s], 0, A.present, null, { lich: true, other: true }), [t]); return { p: 1 - Math.pow(1 - q, 6) }; }
      return null;
    }

    /* What a design can't have all at once: { desec, craft, blood: targets past what an item holds, sockets: {need, have, runes} | null }. */
    function limits(design) {
      var cat = catalog(design.base, design.ilvl), T = targetsOf(design, null), all = T[0].concat(T[1]);
      var by = function (k) { return all.filter(function (t) { return methods(cat, t)[k]; }); };
      var runes = [];
      all.forEach(function (t) { var r = methods(cat, t).rune; if (r && runes.indexOf(r) < 0) runes.push(r); });
      var craft = by('craftOnly'), cap = design.astrid && socketable(cat.base) ? 2 : 1;
      // every rune the design counts on takes a socket: the ones above, Astrid's for a second crafted mod, Serle's for
      // a suffix past the usual number
      var need = runes.concat(design.astrid && craft.length > 1 ? ['Astrid\'s Creativity'] : [])
        .concat(design.serle && socketable(cat.base) && T[1].length > cat.caps[1] ? ['Serle\'s Triumph'] : []), have = normalSockets(cat.base);
      return { desec: by('desecOnly'), craft: craft, craftCap: cap, blood: by('bloodOnly'), tree: by('treeOnly'), runes: runes,
        sockets: need.length > have ? { need: need.length, have: have, runes: need } : null };
    }

    /* ---------- finding a base: by name, slot, defence type or implicit ---------- */
    var SLOT_ALIAS = { body: 'chest', mace1: '1h', mace2: '2h', sword1: '1h', sword2: '2h', staff: 'staves', qstaff: 'quarterstaves', sceptre: 'scepter', focus: 'foci' };
    function norm(s) { return String(s || '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim(); }
    function atWordStart(hay, w) {
      for (var i = hay.indexOf(w); i > -1; i = hay.indexOf(w, i + 1)) if (i === 0 || hay.charAt(i - 1) === ' ') return true;
      return false;
    }
    var findIdx = null;
    function findIndex() {
      if (findIdx) return findIdx;
      findIdx = DATA.bases.map(function (b) {
        var slot = CLASS[b.c].n, sub = b.sub || '', rq = b.rq || [];
        var im = (b.im || '').split('\n').filter(function (l) { return l && l.indexOf('{variant') !== 0; });
        return {
          b: b, n: norm(b.n), im: im, imn: im.map(norm),
          k: norm(slot + ' ' + slot + 's ' + (SLOT_ALIAS[b.c] || '')),
          t: norm([sub, /Armour/.test(sub) ? 'armor' : '', /Energy Shield/.test(sub) ? 'es' : '', rq[0] ? 'str' : '', rq[1] ? 'dex' : '', rq[2] ? 'int' : ''].join(' '))
        };
      });
      return findIdx;
    }
    /* Every word has to match somewhere. Best is the start of a word in the name, then the slot, defence type or
       attribute, then anywhere in the name, then an implicit. Ties go to opts.cls, then the higher level base.
       Each hit says where each word matched (on[i]: n name, k slot, t defence/attribute, m mid-name, i implicit). */
    function findBases(q, opts) {
      opts = opts || {};
      var words = norm(q).split(' ').filter(Boolean);
      var out = { words: words, total: 0, list: [] };
      if (!words.length) return out;
      var phrase = words.join(' ');
      var hits = [];
      findIndex().forEach(function (x) {
        var score = 0, imp = null, on = [];
        for (var i = 0; i < words.length; i++) {
          var w = words[i];
          if (atWordStart(x.n, w)) { on.push('n'); continue; }
          if (atWordStart(x.k, w)) { score += 1; on.push('k'); continue; }
          if (atWordStart(x.t, w)) { score += 1; on.push('t'); continue; }
          if (w.length > 2 && x.n.indexOf(w) > -1) { score += 2; on.push('m'); continue; }   // "es" isn't Destroyer
          var j = x.imn.findIndex(function (l) { return atWordStart(l, w); });
          if (j < 0) return;
          score += 3; on.push('i');
          if (imp === null) imp = x.im[j];
        }
        if (x.n === phrase) score -= 2; else if (x.n.indexOf(phrase) === 0) score -= 1;
        hits.push({ b: x.b, score: score, imp: imp, on: on });
      });
      hits.sort(function (a, b) {
        return a.score - b.score || (b.b.c === opts.cls) - (a.b.c === opts.cls) || b.b.lv - a.b.lv || a.b.n.localeCompare(b.b.n);
      });
      out.total = hits.length;
      out.list = hits.slice(0, opts.limit || 50);
      return out;
    }

    /* A special craft's targets (family template + tier label) on its base: mod indices per side, and what didn't
       resolve (a data refresh can rename a template; the tests check every special resolves). */
    function specialTargets(sp) {
      var cat = catalog(sp.base, sp.ilvl || 82), out = { targets: [[], []], missing: [] };
      if (!cat) { out.missing.push(sp.base); return out; }
      [0, 1].forEach(function (s) {
        (sp.targets[s] || []).forEach(function (t) {
          var F = cat.sides[s].find(function (x) { return x.t === t[0]; });
          if (!F) { out.missing.push(t[0]); return; }
          var opts = tierOptions(cat, F.f);
          var o = opts.find(function (x) { return x.label === t[1]; }) || (t[1] === 'Alloy' || t[1] === 'Emotion' ? null : opts.find(function (x) { return x.kind === 'roll'; }));
          if (!o) { out.missing.push(t[0] + ' ' + t[1]); return; }
          out.targets[s].push(o.mi);
        });
      });
      return out;
    }

    /* ---------- importing an item copied from the game ----------
       In game, Ctrl+Alt+C copies an item with a header line per mod ({ Prefix Modifier "Athlete's" (Tier: 1) — Life })
       and each value with its tier's range: +147(120-149) to maximum Life. Ctrl+C gives the same without headers or
       ranges. The value lines are matched to the base's mod families by their text, and the range picks the tier. */
    var ITEM_TAGS = /(?:\s*\((?:implicit|rune|enchant|enchanted|augmented|crafted|fractured|desecrated)\))+\s*$/i;   // a mod can carry two: crafted and fractured
    function rangeText(line) {   // "+147(120-149) to maximum Life" -> "+(120-149) to maximum Life"
      return line.replace(/[−–]/g, '-').replace(/(-?\d+(?:\.\d+)?)\((-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)\)/g, '($2-$3)').trim();
    }
    function tmplCase(line) {
      return line.replace(/\(-?\d+(?:\.\d+)?--?\d+(?:\.\d+)?\)|-?\d+(?:\.\d+)?/g, '#').replace(/\s+/g, ' ').trim();
    }
    /* For matching. A line's wording follows the number rolled ("Empower an additional Attack", "Empower 2 additional
       Attacks"), so "an additional" counts as a number and these words lose their plural. A minus sign belongs to its number. */
    function tmplText(line) {
      return tmplCase(line).toLowerCase().replace(/\ban additional\b/g, '# additional').replace(/\b(time|use|attack|projectile|bolt)s\b/g, '$1').replace(/-#/g, '#');
    }
    /* The game's base names -> the app's. Three Two-Stone Rings share one name in the game, for instance: the app adds
       what tells them apart, so a pasted item picks by its implicit, then by the level its item level allows. Names from
       before patch 1.0 work too. */
    var GAME = null;
    function gameNames() {
      if (GAME) return GAME;
      GAME = Object.create(null);
      Object.keys(ALIAS).forEach(function (n) { GAME[n] = [ALIAS[n]]; });
      DATA.bases.forEach(function (b) { if (!b.g) GAME[b.n] = []; });
      DATA.bases.forEach(function (b) { var g = b.g || b.n; if (b.g && ALIAS[g]) GAME[g] = []; });
      DATA.bases.forEach(function (b) { var g = b.g || b.n; (GAME[g] = GAME[g] || []).push(b.n); });
      return GAME;
    }
    function whichBase(names, lines, ilvl) {
      if (names.length < 2) return names[0];
      var has = new Set(lines.map(function (l) { return tmplText(rangeText(l.replace(ITEM_TAGS, ''))); }));
      return names.map(function (n) {
        var b = BASE[n], im = String(b.im || '').split('\n').filter(Boolean);
        var hit = im.filter(function (l) { return has.has(tmplText(l)); }).length;
        return { n: n, miss: im.length - hit, hit: hit, low: ilvl !== null && b.lv > ilvl ? 1 : 0, lv: b.lv };
      }).sort(function (a, b) { return a.miss - b.miss || b.hit - a.hit || a.low - b.low || b.lv - a.lv; })[0].n;
    }
    function itemBase(line, lines, ilvl) {
      var names = gameNames();
      var n = line.replace(/^(Superior|Runeforged|Runemastered)\s+/, '');
      if (names[n]) return { base: whichBase(names[n], lines, ilvl), runeforged: /^Runeforged|^Runemastered/.test(line) };
      // a magic item's name holds its base: the longest base name inside it
      var best = null;
      Object.keys(names).forEach(function (b) { if (line.indexOf(b) > -1 && (!best || b.length > best.length)) best = b; });
      return best ? { base: whichBase(names[best], lines, ilvl), runeforged: /\bRuneforged\b|\bRunemastered\b/.test(line) } : null;
    }
    /* Family by mod text, per side: every tier's own wording counts ("fire an additional" and "fire 2 additional"). */
    /* A mod an older save holds that isn't on this base any more, as [side, text]: one patch 1.0 took out (DATA.gone), or
       one that still exists on other slots. */
    var IDS = null;
    function oldMod(id) {
      if ((DATA.gone || {}).hasOwnProperty(id)) return DATA.gone[id];
      if (!IDS) { IDS = Object.create(null); DATA.ids.forEach(function (x, n) { IDS[x] = n; }); }
      var i = IDS[id];
      return i === undefined ? null : [FAMS[MODS[i].f].s, MODS[i].x];
    }
    /* Lines 1.0 reworded: "more" for "increased" (caster weapons), "% increased" for "+% to" (a weapon's critical hit chance). */
    function looseText(k) { return k.replace(/% more\b/g, '% increased').replace(/^\+#% to /, '#% increased '); }
    /* That mod as it is on this base now: the same line, or its reworded one, on either side (+levels of spell skills moved
       to the prefixes). The tier nearest in value; a reworded line's values don't compare, so there the tier that stands
       as high among the new ones as it did among the old. */
    function successor(cat, id) {
      var g = cat ? oldMod(id) : null;
      if (!g) return null;
      var by = byText(cat), k = tmplText(g[1]), F = (by[g[0]].get(k) || by[1 - g[0]].get(k) || [])[0], same = !!F;
      if (!F) {
        var lk = looseText(k);
        [g[0], 1 - g[0]].forEach(function (s) { if (!F) by[s].forEach(function (x, t) { if (!F && looseText(t) === lk) F = x[0]; }); });
      }
      if (!F) return null;
      var opts = tierOptions(cat, F.f).filter(function (o) { return o.kind === 'roll'; });
      if (!opts.length) opts = tierOptions(cat, F.f);
      if (!opts.length) return null;
      var old = strengthOf(g[1]), o;
      if (same) o = opts.slice().sort(function (a, b) { return Math.abs(strength(a.mi) - old) - Math.abs(strength(b.mi) - old); })[0];
      else {
        var stem = function (x) { return x.replace(/\d+_*$/, ''); }, was = Object.keys(DATA.gone || {}).filter(function (x) { return stem(x) === stem(id); })
          .sort(function (a, b) { return strengthOf(DATA.gone[b][1]) - strengthOf(DATA.gone[a][1]); }), at = Math.max(0, was.indexOf(id));
        o = opts[Math.round(at / Math.max(1, was.length - 1) * (opts.length - 1))];
      }
      return { mi: o.mi, s: F.s };
    }
    /* Lines of mods that aren't on the base: does any mod in the game (or one a patch took out) read like this, and
       which of those that are gone is it (by its range, else by the value). */
    var LINES = null;
    function anyLine(k) {
      if (!LINES) {
        LINES = { any: new Set(), gone: new Map() };
        MODS.forEach(function (m) { LINES.any.add(tmplText(m.x)); });
        Object.keys(DATA.gone || {}).forEach(function (id) { var t = tmplText(DATA.gone[id][1]), l = LINES.gone.get(t); if (l) l.push(id); else LINES.gone.set(t, [id]); });
      }
      return LINES.any.has(k) || LINES.gone.has(k);
    }
    function oldLine(cat, sides, k, low, v) {
      anyLine(k);
      var ids = (LINES.gone.get(k) || []).filter(function (id) { return sides.indexOf(DATA.gone[id][0]) >= 0; });
      // a line can be a one-handed weapon's and, with other tiers, a two-handed one's: this base's own come first
      var two = isWeapon(cat.cls) && normalSockets(cat.base) === 2, other = function (id) { return /TwoHand|2H|Staff/.test(id) !== two ? 1 : 0; };
      ids = ids.map(function (id, i) { return [other(id), i, id]; }).sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; }).map(function (x) { return x[2]; });
      return ids.find(function (id) { return DATA.gone[id][1].toLowerCase() === low; }) ||
        ids.find(function (id) { var r = /\((-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)\)/.exec(DATA.gone[id][1]); return r ? v >= +r[1] && v <= +r[2] : strengthOf(DATA.gone[id][1]) === v; }) || ids[0] || null;
    }
    /* Its name, for saying what a save lost. */
    function goneName(id) {
      var g = (DATA.gone || {})[id];
      if (!g) return null;
      var s = tmplCase(g[1]).split(' / ').map(cleanLine).join(' + ');
      return s.charAt(0).toUpperCase() + s.slice(1);
    }
    /* Per side, line -> the families that read like it (a rolled mod and a desecrated or crafted one can share a line). */
    function byText(cat) {
      if (!cat.lines) cat.lines = [0, 1].map(function (s) {
        var m = new Map();
        function put(k, F) { var l = m.get(k); if (!l) m.set(k, [F]); else if (l.indexOf(F) < 0) l.push(F); }
        cat.sides[s].forEach(function (F) { put(tmplText(F.t), F); });
        cat.sides[s].forEach(function (F) { tierOptions(cat, F.f).forEach(function (o) { put(tmplText(MODS[o.mi].x), F); }); });
        return m;
      });
      return cat.lines;
    }
    function importItem(text) {
      var lines = String(text || '').replace(/\r/g, '').split('\n').map(function (l) { return l.replace(/\s+—\s+Unscalable Value\s*$/, '').trim(); });
      var out = { base: null, cls: null, runeforged: false, ilvl: null, rarity: null, name: null, mods: [], skipped: [], retired: [], unidentified: false };
      var sections = [[]];
      lines.forEach(function (l) { if (/^-{4,}$/.test(l)) sections.push([]); else if (l) sections[sections.length - 1].push(l); });
      // the first section: item class, rarity, then the name and/or the base
      var head = sections[0], names = [];
      head.forEach(function (l) {
        var m;
        if ((m = /^Rarity:\s*(\w+)/i.exec(l))) out.rarity = { normal: 'none', magic: 'magic', rare: 'rare', unique: 'unique' }[m[1].toLowerCase()] || null;
        else if (!/^Item Class:/i.test(l)) names.push(l);
      });
      lines.forEach(function (l) {
        var m = /^Item Level:\s*(\d+)/i.exec(l);
        if (m) out.ilvl = Math.max(1, Math.min(100, parseInt(m[1], 10)));
        if (/^Unidentified$/i.test(l)) out.unidentified = true;
      });
      for (var i = names.length - 1; i >= 0 && !out.base; i--) {
        var hit = itemBase(names[i], lines, out.ilvl);
        if (hit) { out.base = hit.base; out.runeforged = hit.runeforged; if (i > 0) out.name = names[0]; }
      }
      if (!out.base) return out;
      out.cls = BASE[out.base].c;
      var cat = catalog(out.base, out.ilvl || 82);
      var byT = byText(cat), own = (BASE[out.base].im || '').split(' / ').map(tmplText);   // its implicits
      var used = new Set();
      function add(sides, vals, info) {
        if (vals.length > 1 && / to$/.test(vals[0])) vals = [vals.join(' ')];   // one sentence on two lines
        var joined = vals.map(rangeText).join(' / '), key = tmplText(joined);
        var low = joined.toLowerCase(), all = [];
        sides.forEach(function (s) { all = all.concat(byT[s].get(key) || []); });
        if (!all.length) {
          // a mod from before a patch took it out or reworded it: the one it is on this base now, if there is one
          var line = vals.join(' / '), id = oldLine(cat, sides, key, low, parseFloat((vals[0].match(/-?\d+(?:\.\d+)?/) || [])[0])), now = id ? successor(cat, id) : null;
          if (now && !used.has(MODS[now.mi].f)) {
            used.add(MODS[now.mi].f);
            out.mods.push({ s: now.s, mi: now.mi, kind: 'roll', crafted: !!info.crafted, desec: !!info.desec, fract: !!info.fract, text: line, was: line });
          } else { out.skipped.push(line); if (id) out.retired.push(line); }
          return;
        }
        all = all.filter(function (x) { return !used.has(x.f); });
        if (!all.length) return;
        var v = parseFloat((vals[0].match(/-?\d+(?:\.\d+)?/) || [])[0]);
        function exact(x) { return MODS[x.mi].x.toLowerCase() === low; }
        function holds(x) {   // Ctrl+C has no ranges: the tier whose range holds the first value
          var r = /(-?)\((-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)\)/.exec(MODS[x.mi].x);
          if (!r) return false;
          var a = parseFloat(r[2]) * (r[1] ? -1 : 1), b = parseFloat(r[3]) * (r[1] ? -1 : 1);
          return v >= Math.min(a, b) && v <= Math.max(a, b);
        }
        // several mods can read the same: the one that gets onto an item the way the line says, then the one this value fits
        var kinds = info.crafted ? /^(alloy|essence)$/ : info.desec ? /^(lich|other)$/ : info.blood ? /^blood$/ : /^(roll|tree|rune)$/;
        function fit(F) {
          var l = tierOptions(cat, F.f), same = l.filter(exact), near = same.length ? same : l.filter(holds);
          return (near.length ? 1 : 0) + ((near.length ? near : l).some(function (x) { return kinds.test(x.kind); }) ? 2 : 0) + (same.length ? 1 : 0);
        }
        var F = all.length < 2 ? all[0] : all.map(function (x, i) { return { F: x, n: fit(x), i: i }; }).sort(function (a, b) { return b.n - a.n || a.i - b.i; })[0].F;
        used.add(F.f);
        var opts = tierOptions(cat, F.f), ex = opts.filter(exact);
        var o = ex.find(function (x) { return kinds.test(x.kind); }) || ex[0];
        if (!o && info.crafted) o = opts.find(function (x) { return x.kind === 'alloy' || x.kind === 'essence'; });
        if (!o && info.desec) o = opts.find(function (x) { return x.kind === 'lich' || x.kind === 'other'; });
        var rolls = opts.filter(tierKind);
        if (!o && info.tier) o = rolls.find(function (x) { return x.label === 'T' + info.tier; });
        if (!o) o = rolls.find(holds);
        o = o || opts[0];
        // an Otherworldly mod is desecrated from an Altered Collarbone, or crafted on what the Genesis Tree grew
        out.mods.push({ s: F.s, mi: o.mi, kind: o.kind, crafted: !!info.crafted || o.kind === 'alloy' || o.kind === 'essence', desec: !!info.desec || o.kind === 'lich' || (o.kind === 'other' && !info.crafted), fract: !!info.fract || o.kind === 'blood', text: vals.join(' / ') });
      }
      // Ctrl+Alt+C: a header line, then the mod's value lines
      var cur = null;
      function flush() { if (cur && cur.vals.length && cur.sides) add(cur.sides, cur.vals, cur); cur = null; }
      var advanced = lines.some(function (l) { return /^\{.*Modifier.*\}$/.test(l); });
      sections.slice(1).forEach(function (sec) {
        sec.forEach(function (l) {
          if (advanced) {
            if (/^\{.*\}$/.test(l)) {
              flush();
              var side = /\bPrefix\b/.test(l) ? [0] : /\bSuffix\b/.test(l) ? [1] : /\b(Implicit|Enchant\w*|Rune|Unique|Corrupted)\b/.test(l) ? null : [0, 1];
              var t = /\(Tier:\s*(\d+)\)/.exec(l);
              cur = { sides: side, vals: [], crafted: /\bCrafted\b/.test(l), desec: /\bDesecrated\b/.test(l), fract: /\b(Fractured|Bloodforged)\b/.test(l), blood: /\bBloodforged\b/.test(l), tier: t ? parseInt(t[1], 10) : null };
              return;
            }
            if (cur) { if (!ITEM_TAGS.test(l)) cur.vals.push(l); else if (cur.sides) cur.vals.push(l.replace(ITEM_TAGS, '')); return; }
            return;
          }
          // Ctrl+C: any line that reads like one of the base's mods
          var tag = ITEM_TAGS.exec(l);
          if (tag && /\((implicit|rune|enchant|enchanted|augmented)\)/i.test(tag[0])) return;
          var plain = l.replace(ITEM_TAGS, ''), k = tmplText(plain);
          if (!byT[0].has(k) && !byT[1].has(k) && (!anyLine(k) || own.indexOf(k) >= 0)) return;   // properties: Armour: 36, Requires: ...
          add([0, 1], [plain], { crafted: tag && /crafted/i.test(tag[0]), desec: tag && /desecrated/i.test(tag[0]), fract: tag && /fractured/i.test(tag[0]) });
        });
        if (advanced) flush();
      });
      flush();
      return out;
    }

    /* An item from a build file (the game's Build Planner, .build): its base on the first line ("Runeforged ..." too,
       any case), then one mod per line, often numbered ("3. +41% to Fire Resistance") or bulleted. The values are the
       build's goal, not a roll, and sometimes a sum (a rune, two sources). Each mod takes the tier whose ranges hold
       every value; else, judged on the values' sum, the best tier it reaches, or the best one ('over') above every roll,
       or the lowest ('under') below them. A hybrid mod comes as one line per stat, not always next to each other, so
       its lines are joined first when a stat only the hybrid gives is there or the values fit one of its tiers. A mod
       both sides can roll goes where its value fits, then where there is room. Lines that aren't a mod the base can roll
       (notes, rune lines, a family twice) are skipped. Same shape as importItem. */
    var BASE_LC = null;
    function buildItem(text) {
      var lines = String(text || '').replace(/\r/g, '').split('\n').map(function (l) { return l.trim(); });
      var first = lines.findIndex(function (l) { return !!l; });
      var out = { base: null, cls: null, runeforged: false, ilvl: null, rarity: 'rare', name: null, mods: [], skipped: [], unidentified: false, baseText: first > -1 ? lines[first].slice(0, 120) : '' };
      if (first < 0) return out;
      var head = lines[first].replace(/[‘’]/g, "'").replace(/\s+/g, ' ');
      var pre = /^(?:(?:Superior|Runeforged|Runemastered)\s+)+/i.exec(head);
      if (!BASE_LC) {
        BASE_LC = new Map();
        var gn = gameNames();
        Object.keys(gn).forEach(function (n) { BASE_LC.set(n.toLowerCase(), gn[n]); });
        Object.keys(BASE).forEach(function (n) { if (!BASE_LC.has(n.toLowerCase())) BASE_LC.set(n.toLowerCase(), [n]); });
      }
      var name = BASE_LC.get(head.slice(pre ? pre[0].length : 0).toLowerCase());
      if (name) name = whichBase(name, lines.slice(first + 1), 82);
      if (!name) return out;
      out.base = name; out.runeforged = !!pre && /rune(forged|mastered)/i.test(pre[0]); out.cls = BASE[name].c;
      var cat = catalog(name, 82);
      var byT = byText(cat), single = new Set(), hybrids = [];
      [0, 1].forEach(function (s) {
        cat.sides[s].forEach(function (F) {
          var k = tmplText(F.t);
          if (k.indexOf(' / ') > -1) hybrids.push(F); else single.add(k);
        });
      });
      // a line's values; a range written as the goal ("+(60-69) to maximum Life") counts as its low end
      function nums(t) { return (t.replace(/\((-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)\)/g, '$1').match(/-?\d+(?:\.\d+)?/g) || []).map(parseFloat); }
      // each value slot of a tier's text: "(120-149)" or a fixed number
      function slotsOf(x) {
        var r = [], re = /(-?)\((-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)\)|(-?\d+(?:\.\d+)?)/g, m;
        while ((m = re.exec(x))) r.push(m[4] !== undefined ? [parseFloat(m[4]), parseFloat(m[4])] : m[1] ? [-parseFloat(m[2]), -parseFloat(m[3])] : [parseFloat(m[2]), parseFloat(m[3])]);
        return r.map(function (y) { return y[0] <= y[1] ? y : [y[1], y[0]]; });
      }
      function slots(mi) { return slotsOf(MODS[mi].x); }
      function holds(mi, vs) {
        var sl = slots(mi);
        return vs.length > 0 && sl.length === vs.length && sl.every(function (r, i) { return vs[i] >= r[0] && vs[i] <= r[1]; });
      }
      function sumOf(a) { return a.reduce(function (x, y) { return x + y; }, 0); }
      function lo(mi) { return sumOf(slots(mi).map(function (r) { return r[0]; })); }
      function hi(mi) { return sumOf(slots(mi).map(function (r) { return r[1]; })); }
      function famHolds(F, vs) { return tierOptions(cat, F.f).some(function (x) { return holds(x.mi, vs); }); }
      function tiered(F) { return tierOptions(cat, F.f).some(tierKind); }
      // the family a line means on a side when several read like it: one its value fits, one that rolls, the first
      function readsAs(s, r) {
        var l = byT[s].get(r.k) || [], vs = nums(r.t);
        return l.length < 2 ? l[0] : l.slice().sort(function (a, b) { return (famHolds(b, vs) - famHolds(a, vs)) || (tiered(b) - tiered(a)); })[0];
      }
      // the tier a line asks for, and whether its value is above or below what the tiers give
      function tierFor(F, vs) {
        var opts = tierOptions(cat, F.f), rolls = opts.filter(tierKind);
        var pool = rolls.length ? rolls : opts;
        if (!vs.length) return { o: pool[0], off: null };
        var hold = pool.find(function (x) { return holds(x.mi, vs); });
        if (hold) return { o: hold, off: null };
        var known = pool.filter(function (x) { return slots(x.mi).length === vs.length; });
        if (!known.length) {
          // values that don't line up with the tier's text: judge the first value on the first slot
          known = pool.filter(function (x) { return slots(x.mi).length; });
          if (!known.length) return { o: pool[0], off: null };
          var v1 = vs[0], first = function (mi) { return slots(mi)[0]; };
          var in1 = known.find(function (x) { return v1 >= first(x.mi)[0] && v1 <= first(x.mi)[1]; });
          if (in1) return { o: in1, off: null };
          var best1 = known.reduce(function (a, b) { return first(b.mi)[1] > first(a.mi)[1] ? b : a; });
          if (v1 > first(best1.mi)[1]) return { o: best1, off: 'over' };
          var reach1 = known.filter(function (x) { return first(x.mi)[0] <= v1; });
          if (reach1.length) return { o: reach1.reduce(function (a, b) { return first(b.mi)[0] > first(a.mi)[0] ? b : a; }), off: null };
          return { o: known.reduce(function (a, b) { return first(b.mi)[0] < first(a.mi)[0] ? b : a; }), off: 'under' };
        }
        var v = sumOf(vs);
        var top = known.reduce(function (a, b) { return hi(b.mi) > hi(a.mi) ? b : a; });
        if (v > hi(top.mi)) return { o: top, off: 'over' };
        if (rolls.length) {
          var reach = known.filter(function (x) { return lo(x.mi) <= v; });
          if (reach.length) return { o: reach.reduce(function (a, b) { return lo(b.mi) > lo(a.mi) ? b : a; }), off: null };
          return { o: known.reduce(function (a, b) { return lo(b.mi) < lo(a.mi) ? b : a; }), off: 'under' };
        }
        // crafted only: the option whose summed range holds the values (flagged by the slot a value misses), else the
        // one the values fall short of by the least, else the biggest one
        var span = known.find(function (x) { return v >= lo(x.mi) && v <= hi(x.mi); });
        if (span) {
          var sl = slots(span.mi);
          var low = vs.some(function (x, i) { return x < sl[i][0]; }), high = vs.some(function (x, i) { return x > sl[i][1]; });
          return { o: span, off: low ? 'under' : high ? 'over' : null };
        }
        var above = known.filter(function (x) { return lo(x.mi) > v; });
        if (above.length) return { o: above.reduce(function (a, b) { return lo(b.mi) < lo(a.mi) ? b : a; }), off: 'under' };
        return { o: top, off: 'over' };
      }
      var rows = lines.slice(first + 1).map(function (l) {
        var t = l.replace(/[‘’]/g, "'").replace(/[−–]/g, '-').replace(/^(?:\d{1,2}\s*(?:\.(?!\d)|\))\s*)?(?:[-—•*·]\s+)?/, '').replace(/\s+/g, ' ').trim();
        return t ? { t: t, k: tmplText(t) } : null;
      }).filter(Boolean);
      var used = new Set(), per = [0, 0];
      /* Hybrids first: their stat lines, wherever they are, become one mod (text in the template's order). They're
         joined when a stat only the hybrid gives is there, or when the values fit one of its tiers and a line fits no
         tier of its own single-stat family; lines that each roll on their own stay two mods. For each stat, the line
         whose value fits the hybrid's slot is taken first. */
      function singleFits(r) {
        var vs = nums(r.t);
        return [0, 1].some(function (s) { return (byT[s].get(r.k) || []).some(function (G) { return G.t.indexOf(' / ') < 0 && famHolds(G, vs); }); });
      }
      hybrids.forEach(function (F) {
        if (used.has(F.f)) return;
        var parts = tmplText(F.t).split(' / '), pick = [];
        var partSlots = tierOptions(cat, F.f).map(function (o) { return MODS[o.mi].x.split(' / ').map(slotsOf); });
        for (var p = 0; p < parts.length; p++) {
          var cand = rows.map(function (r, i) { return i; }).filter(function (i) { return !rows[i].claimed && !rows[i].gone && pick.indexOf(i) < 0 && rows[i].k === parts[p]; });
          if (!cand.length) return;
          var fit = cand.find(function (i) {
            var vs = nums(rows[i].t);
            return partSlots.some(function (ps) { var sl = ps[p] || []; return sl.length === vs.length && sl.every(function (r, z) { return vs[z] >= r[0] && vs[z] <= r[1]; }); });
          });
          pick.push(fit !== undefined ? fit : cand[0]);
        }
        var joined = pick.map(function (j) { return rows[j].t; }).join(' / ');
        var only = parts.some(function (p) { return !single.has(p); });
        if (!only && !(famHolds(F, nums(joined)) && pick.some(function (j) { return !singleFits(rows[j]); }))) return;
        pick.forEach(function (j) { rows[j].claimed = true; });
        rows[pick[0]].claimed = false;
        rows[pick[0]].t = joined; rows[pick[0]].k = tmplText(joined); rows[pick[0]].c = [F];
        pick.slice(1).forEach(function (j) { rows[j].gone = true; });
      });
      rows.forEach(function (r) { if (!r.c) r.c = [readsAs(0, r), readsAs(1, r)].filter(Boolean); });
      // one-sided mods take their family; then a mod both sides roll goes where its value fits, then where there's room
      [1, 2].forEach(function (pass) {
        rows.forEach(function (r) {
          if (r.gone || r.F || (pass === 1) !== (r.c.length === 1)) return;
          var vs = nums(r.t);
          var c = r.c.filter(function (F) { return !used.has(F.f); }).sort(function (a, b) {
            return (famHolds(b, vs) - famHolds(a, vs)) || ((per[a.s] < cat.caps[a.s] ? 0 : 1) - (per[b.s] < cat.caps[b.s] ? 0 : 1)) || (tiered(b) - tiered(a)) || (a.s - b.s);
          });
          if (c[0]) { r.F = c[0]; used.add(c[0].f); per[c[0].s] += 1; }
        });
      });
      rows.forEach(function (r) {
        if (r.gone) return;
        if (!r.F) { out.skipped.push(r.t.slice(0, 200)); return; }
        var pick = tierFor(r.F, nums(r.t)), o = pick.o;
        out.mods.push({ s: r.F.s, mi: o.mi, kind: o.kind, crafted: o.kind === 'alloy' || o.kind === 'essence', desec: o.kind === 'lich' || o.kind === 'other', fract: o.kind === 'blood', text: r.t.slice(0, 200), off: pick.off });
      });
      return out;
    }

    /* ---------- the official trade site ----------
       A search for a base to buy, or for a finished item to compare with. A family's `tr` says what the site calls each
       of its lines (`trm` for families whose tiers differ); see trade_of in build_data.py. */
    var TRADE_LEAGUE = { sc: 'Conquerors of Wraeclast', hc: 'HC Conquerors of Wraeclast', ea: 'Early Access', std: 'Standard' };
    /* The least a line of a mod gives: the low end of its range, the middle of "Adds 12 to 22". null when it has no
       number to compare, or several that aren't a damage range. */
    function lineLow(line) {
      var n = (line.replace(/\((\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)\)/g, '$1').match(/\d+(?:\.\d+)?/g) || []).map(parseFloat);
      return n.length === 1 ? n[0] : n.length === 2 && /\d\)? to \(?\d/.test(line) ? (n[0] + n[1]) / 2 : null;
    }
    function tradeStats(mi) {
      var t = DATA.tr[MODS[mi].f], lines = MODS[mi].x.split(' / ');
      if (t === null) t = DATA.trm[mi];
      return String(t || '').split(' ').filter(Boolean).map(function (x) {
        var m = /^(-?)(\d+)([a-z]*)(?:@(\d+))?$/.exec(x), low = lineLow(lines[+(m[4] || 0)] || '');
        // the site only knows "increased": 20% reduced is -20 there, and less is better
        return { h: m[2], also: m[3], value: low === null ? undefined : m[1] ? { max: -low } : { min: low } };
      });
    }
    /* o = { base, rarity: magic | rare | nonunique, ilvl, mis: [mod], league, listed: true when a mod may be crafted or
       desecrated on it } -> { url, left: [names the site has no filter for] } */
    function tradeSearch(o) {
      var and = [], any = [], left = [], b = BASE[buyName(o.base)] || BASE[o.base];
      o.mis.forEach(function (mi) {
        var l = tradeStats(mi);
        if (!l.length) left.push(famName(MODS[mi].f));
        l.forEach(function (x) {
          var f = function (kind) { var y = { id: kind + '.stat_' + x.h }; if (x.value) y.value = x.value; return y; };
          if (!o.listed || !x.also) and.push(f('explicit'));
          else any.push({ type: 'count', value: { min: 1 }, filters: [f('explicit')].concat(x.also.indexOf('c') > -1 ? [f('crafted')] : [], x.also.indexOf('d') > -1 ? [f('desecrated')] : []) });
        });
      });
      var type = { rarity: { option: o.rarity } };
      if (o.ilvl > 1) type.ilvl = { min: o.ilvl };
      var q = { query: { status: { option: 'securable' }, type: b.g || b.n, stats: [{ type: 'and', filters: and }].concat(any), filters: { type_filters: { filters: type } } }, sort: { price: 'asc' } };
      return { url: 'https://www.pathofexile.com/trade2/search/poe2/' + encodeURIComponent(TRADE_LEAGUE[lgOf(o.league)]) + '?q=' + encodeURIComponent(JSON.stringify(q)), left: left };
    }

    /* ---------- cost estimates ----------
       "If every roll lands" is the plan's required mats, priced once (planCost). "On average" is what the steps cost
       from an item to the end if you follow the planner's own advice after every miss, solved exactly as a Markov
       chain over item states (costPlan):
       - a node is an item state (mods sorted, ids renumbered); its step is nextStep(design, state)
       - rolls (aimed augment, Regal, slam, sacrifice, the Chaos Orb after Whittling) draw from the same pool the step's
         odds come from, every tier counting equally. A drawn tier of a wanted family at or above the target tier is
         that target (progress, even when the step aimed at another one); anything else is junk on its side
       - an alloy or a Perfect/corrupted essence deletes each of the side's removable mods equally often
       - a desecration lands the target with the step's own odds (six reveals with Echoes), else desecrated junk
       - a Bloodmark lands the target with the step's own odds, else junk that's Fractured; Forgemarks draw one mod each
         from the pool of their mod level, Fractured too
       - a removal does the suggested option: Annulment removes each removable mod equally often, Omen of Light is
         certain, Whittling removes the lowest mod and its Chaos Orb draws from the pool, Skip skips, a new base restarts
       - a base that missed restarts; base, essence, rune and finish steps are certain
       Each visit pays the required (not optional) mats of the step or of its suggested option. Magic bases are counted,
       never priced. Restarts stay out of the solve: every value is a + r·X, with X the value of a fresh base. */
    var COST_MAXN = 800;   // states per chain; past it a chain is rebuilt, or (within one query) cut and flagged
    var FRESH = { rarity: 'none', mods: [], done: {}, skip: {} };
    var chains = new Map();
    function nowMs() { return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now(); }
    /* The cost functions price at design.league and plan with it too (byPrice reads LEAGUE). */
    function inLeague(design, fn) {
      var saved = LEAGUE;
      LEAGUE = lgOf(design.league);
      try { return fn(); } finally { LEAGUE = saved; }
    }
    function mkey(m) {
      return [m.s, m.mi === null || m.mi === undefined ? -1 : m.mi, m.pseudo ? 1 : 0, m.mark || 'auto', m.crafted ? 1 : 0, m.desec ? 1 : 0, m.fract ? 1 : 0, m.for === undefined || m.for === null ? '' : m.for].join('|');
    }
    /* Same item, same node: mods sorted by what they are, ids renumbered, analysis fields dropped. */
    function canon(st) {
      var mods = st.mods.map(function (m) { return { k: mkey(m), m: m }; }).sort(function (a, b) { return a.k < b.k ? -1 : a.k > b.k ? 1 : 0; }).map(function (x, i) {
        var m = x.m, o = { id: 'k' + i, s: m.s, mi: m.mi === undefined ? null : m.mi, mark: m.mark || 'auto' };
        if (m.pseudo) o.pseudo = m.pseudo;
        if (m.crafted) o.crafted = true;
        if (m.desec) o.desec = true;
        if (m.fract) o.fract = true;
        if (m.for !== undefined && m.for !== null) o.for = m.for;
        return o;
      });
      var out = { rarity: st.rarity, mods: mods, done: {}, skip: {} };
      Object.keys(st.done || {}).forEach(function (k) { if (st.done[k]) out.done[k] = true; });
      Object.keys(st.skip || {}).forEach(function (f) { if (st.skip[f]) out.skip[f] = true; });
      if (st.corrupted) out.corrupted = true;
      return out;
    }
    function skey(c) {
      return c.rarity + '#' + c.mods.map(mkey).join(',') + '#' + Object.keys(c.skip).sort().join('.') + '#' + Object.keys(c.done).sort().join('.') + (c.corrupted ? '#x' : '');
    }
    function dsig(d) {
      return JSON.stringify([d.base, d.ilvl, lgOf(d.league), !!d.runeforge, !!d.astrid, !!d.serle, d.targets.map(function (side) { return side.map(function (t) { return t ? t.mi : null; }); })]);
    }
    function junkOf(s, flag) { var m = { id: 'j', s: s, mi: null, pseudo: 'junk', mark: 'junk' }; if (flag) m[flag] = true; return m; }
    function suggestedOpt(step) { return step.options ? step.options.find(function (o) { return o.key === step.recommended; }) || step.options[0] : null; }
    function required(mats) { return (mats || []).filter(function (m) { return !m.opt; }); }

    /* One chain per design (and league), grown as states are asked for. */
    function buildChain(design) {
      var lg = lgOf(design.league);
      var cat = catalog(design.base, design.ilvl);
      var tfam = [];
      design.targets.forEach(function (side) { side.forEach(function (t) { if (t && tfam.indexOf(t.f) < 0) tfam.push(t.f); }); });
      var C = { design: design, lg: lg, cat: cat, tfam: tfam, nodes: [], index: new Map(), queue: [], cut: false, solved: null, memo: new Map() };
      C.node = function (st) {
        var c = canon(st), k = skey(c);
        var id = C.index.get(k);
        if (id !== undefined) return id;
        id = C.nodes.length;
        C.index.set(k, id);
        C.nodes.push({ st: c, out: null, cost: 0, unknown: 0, base: 0, restart: 0, end: null });
        C.queue.push(id);
        return id;
      };
      C.priced = function (mats) { return matsCost(required(mats), lg); };
      function rolled(st, f, s, mi) {
        var t = (design.targets[s] || []).find(function (y) { return y && y.f === f && !(st.skip && st.skip[y.f]); });
        return t && meets(cat, mi, t) ? { id: 'r', s: s, mi: t.mi, mark: 'auto' } : junkOf(s);
      }
      function openSides(st) {
        var n = [0, 0];
        st.mods.forEach(function (m) { n[m.s] += 1; });
        var now = capsNow(cat, st);
        return [0, 1].filter(function (s) { return now[s] - n[s] > 0; });
      }
      /* Every outcome of doing `step` (or its option `op`) from st, with its chance: [[p, state | 'restart']]. */
      C.outcomes = function (st, step, op) {
        var res = [];
        function pool(from, sides, floor) {   // what can land there, alike results together: [[p, mod]]
          var present = new Set();
          from.mods.forEach(function (m) { if (m.mi !== null && m.mi !== undefined) present.add(MODS[m.mi].f); });
          var W = weights(cat, sides, floor, present, runesOn(from, cat));
          var g = new Map(), l = [];
          W.per.forEach(function (tiers, f) {
            tiers.forEach(function (t) {
              var m = rolled(from, f, FAMS[f].s, t.mi), k = mkey(m);
              if (!g.has(k)) g.set(k, { m: m, n: 0 });
              g.get(k).n += 1;
            });
          });
          g.forEach(function (v) { l.push([v.n / W.total, v.m]); });
          return l;
        }
        function draw(from, sides, floor, type) {
          var l = pool(from, sides, floor);
          l.forEach(function (x) { res.push([x[0], apply(from, { type: type, mods: [x[1]] })]); });
          return l.length > 0;
        }
        /* One reforge turns every marked mod into a Fractured one, drawn one after the other. */
        function reforge(from, left, p) {
          if (!left) { res.push([p, from]); return; }
          var l = pool(from, [step.side], op.floor);
          if (!l.length) l = [[1, junkOf(step.side)]];
          l.forEach(function (x) { reforge(apply(from, { type: 'add', mods: [Object.assign({}, x[1], { fract: true })] }), left - 1, p * x[0]); });
        }
        function uniform(list) { list.forEach(function (o) { res.push([1 / list.length, apply(st, o)]); }); }
        if (op) {
          if (op.key === 'restart') return [[1, 'restart']];
          if (op.key === 'annul') { uniform(op.outcomes.filter(function (o) { return o.o; }).map(function (o) { return o.o; })); return res; }
          if (op.key === 'annul1') { uniform(st.mods.map(function (m) { return { type: 'remove', id: m.id }; })); return res; }
          if (op.key === 'whittle' || op.key === 'whittleE') {
            var after = apply(st, { type: 'remove', id: op.project.type === 'craft' ? op.project.remove : op.project.id });
            var open = openSides(after);
            if (!draw(after, open.indexOf(1 - step.side) > -1 ? open : [step.side], 0, 'add')) res.push([1, after]);
            return res;
          }
          if (op.key === 'forge') { reforge(apply(st, { type: 'reforge', remove: op.project.remove, mods: [] }), op.marks, 1); return res; }
          return [[1, apply(st, op.project)]];   // Omen of Light, Skip
        }
        switch (step.kind) {
          case 'fixMagic': return [[1, 'restart']];
          case 'aug': if (step.odds && draw(st, [step.side], step.floor, 'add')) return res; break;
          case 'slam': case 'sacrifice': if (draw(st, [step.side], step.floor || 0, 'add')) return res; break;
          case 'regal': if (draw(st, openSides(Object.assign({}, st, { rarity: 'rare' })), step.floor, 'rare')) return res; break;
          case 'craft':
            var list = (step.outcomes || []).filter(function (o) { return o.o && o.o.type === 'craft'; }).map(function (o) { return o.o; });
            if (list.length && step.of > 1) {   // an essence that adds one of several at random: a miss is a crafted mod you don't want
              list.forEach(function (o) {
                res.push([1 / (list.length * step.of), apply(st, o)]);
                var miss = step.miss ? Object.assign({ id: 'j', s: step.miss.s, mi: step.miss.mi, mark: 'junk', crafted: true }, step.miss.fract ? { fract: true } : {}) : junkOf(o.mods[0].s, 'crafted');
                res.push([(1 - 1 / step.of) / list.length, apply(st, { type: 'craft', remove: o.remove, mods: [miss] })]);
              });
              return res;
            }
            if (list.length) { uniform(list); return res; }
            break;
          case 'desec':
            var p = step.odds ? step.odds.p : 1;
            if (p > 0) res.push([p, apply(st, step.project)]);
            if (p < 1) res.push([1 - p, apply(st, { type: 'add', mods: [junkOf(step.side, 'desec')] })]);
            return res;
          case 'blood':
            var pb = step.odds.p;
            if (pb > 0) res.push([pb, apply(st, step.project)]);
            if (pb < 1) res.push([1 - pb, apply(st, { type: 'craft', remove: step.project.remove, mods: [junkOf(step.side, 'fract')] })]);
            return res;
          default: break;
        }
        return [[1, apply(st, step.project)]];
      };
      function expand(id) {
        var N = C.nodes[id];
        if (N.out) return;
        N.out = [];
        if (C.nodes.length > COST_MAXN) { N.end = 'cut'; C.cut = true; return; }
        var step = nextStep(design, clone(N.st));
        if (step.kind === 'done') { N.end = 'done'; return; }
        var op = suggestedOpt(step);
        if (step.kind === 'fixMagic' || (op && op.key === 'restart')) { N.restart = 1; return; }
        if (!op && !step.project) { N.end = 'stop'; return; }   // a stop, or the rune offer that waits for your call
        if (step.kind === 'base') N.base = 1;
        var pr = C.priced(op ? op.mats : step.mats);
        N.cost = pr.sum; N.unknown = pr.known ? 0 : 1;
        var agg = new Map();
        C.outcomes(N.st, step, op).forEach(function (x) {
          if (x[0] <= 1e-12) return;
          var to = C.node(x[1]);
          agg.set(to, (agg.get(to) || 0) + x[0]);
        });
        agg.forEach(function (p, to) { if (!(to === id && p >= 0.999)) N.out.push([p, to]); });
        if (!N.out.length) { N.end = 'stop'; N.cost = 0; }   // nothing it does changes the item: stuck here
      }
      /* Expand queued nodes until none are left (true) or the deadline passes (false). Resumable. */
      C.pump = function (deadline) {
        while (C.queue.length) {
          if (deadline && nowMs() > deadline) return false;
          expand(C.queue.shift());   // nearest states first, so a cut chain is cut far from the item
        }
        return true;
      };
      /* Columns: 0 spend, 1 chance of ending in a restart, 2 magic bases, 3 visits to a step with an unknown price,
         4 chance of ending at a stop, 5 chance of ending in a loop the steps never leave, 6.. chance of ending with each
         target family skipped. One dense solve. */
      C.solve = function () {
        if (C.solved && C.solved.n === C.nodes.length) return C.solved;
        var n = C.nodes.length, K = 6 + tfam.length, W = n + K;
        // States that can't reach an end (done, stop, restart, cut) are stuck in a loop: they end there, in column 5
        var rev = C.nodes.map(function () { return []; }), reach = new Uint8Array(n), todo = [];
        C.nodes.forEach(function (N, i) {
          (N.out || []).forEach(function (x) { rev[x[1]].push(i); });
          if (N.end || N.restart || !N.out) { reach[i] = 1; todo.push(i); }
        });
        while (todo.length) rev[todo.pop()].forEach(function (j) { if (!reach[j]) { reach[j] = 1; todo.push(j); } });
        var M = new Array(n);
        for (var i = 0; i < n; i++) {
          var N = C.nodes[i], row = new Float64Array(W);
          row[i] = 1;
          if (!reach[i]) { row[n + 5] = 1; M[i] = row; continue; }
          (N.out || []).forEach(function (x) { row[x[1]] -= x[0]; });
          var a = N.cost;
          if (N.end === 'cut') {
            a = 0;
            plan(design, N.st).forEach(function (x) { var o = suggestedOpt(x); a += C.priced(o ? o.mats : x.mats).sum; });
          }
          row[n] = a; row[n + 1] = N.restart; row[n + 2] = N.base; row[n + 3] = N.unknown;
          if (N.end === 'stop') row[n + 4] = 1;
          if (N.end) tfam.forEach(function (f, j) { if (N.st.skip[f]) row[n + 6 + j] = 1; });
          M[i] = row;
        }
        for (var c = 0; c < n; c++) {
          var piv = c;
          for (var r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
          if (piv !== c) { var tmp = M[c]; M[c] = M[piv]; M[piv] = tmp; }
          var d = M[c][c];
          if (Math.abs(d) < 1e-12) continue;   // a loop with no way out: its states come out Infinity
          var rc = M[c];
          for (var r2 = 0; r2 < n; r2++) {
            if (r2 === c) continue;
            var fct = M[r2][c] / d;
            if (!fct) continue;
            var rr = M[r2];
            for (var k = c; k < W; k++) rr[k] -= fct * rc[k];
          }
        }
        var V = [];
        for (var k2 = 0; k2 < K; k2++) {
          var v = new Float64Array(n);
          for (var i2 = 0; i2 < n; i2++) v[i2] = Math.abs(M[i2][i2]) < 1e-12 ? Infinity : M[i2][n + k2] / M[i2][i2];
          V.push(v);
        }
        C.solved = { n: n, V: V };
        C.memo.clear();
        return C.solved;
      };
      return C;
    }
    function chainFor(design, peek) {
      var k = dsig(design);
      var C = chains.get(k);
      if (C) { chains.delete(k); chains.set(k, C); return C; }
      if (peek) return null;
      C = buildChain(design);
      chains.set(k, C);
      while (chains.size > 3) chains.delete(chains.keys().next().value);
      return C;
    }
    /* A chain that grew past half the limit over a session (every item edit adds states) starts again before it
       explores states it hasn't seen, so new states aren't cut short. It starts again once per item state (its anchor):
       the average and the choices for the same item then share one chain instead of throwing each other's away. */
    function fitChain(C, design, st, states) {
      var anchor = skey(canon(st));
      if (C.nodes.length <= COST_MAXN / 2 || C.anchor === anchor || states.every(function (s) { return C.index.has(skey(canon(s))); })) return C;
      chains.delete(dsig(design));
      C = chainFor(design, false);
      C.anchor = anchor;
      return C;
    }
    /* A node's value with restarts folded in: here + r · fresh / (1 − r(fresh)). */
    function valuer(C) {
      var S = C.solve();
      var f0 = C.index.get(skey(canon(FRESH)));
      var r0 = S.V[1][f0];
      // 200+ magic bases per finish, or a fresh base can end in a loop: "very high", and no fresh value
      var capped = !(r0 < 0.9995) || S.V[5][f0] > 1e-9;
      var fresh = capped ? null : S.V.map(function (v) { return v[f0] / (1 - r0); });
      return {
        capped: capped, fresh: fresh, r: function (id) { return S.V[1][id]; },
        col: function (id, k) {
          var r = S.V[1][id], v = S.V[k][id];
          if (r <= 1e-12) return v;
          if (!fresh) return k === 0 || k === 2 ? Infinity : v;
          return v + r * fresh[k];
        },
        stuck: function (id) { var r = S.V[1][id]; return S.V[5][id] > 1e-9 || (!fresh && r > 1e-9); },
        // why a state is stuck: a loop the steps never leave (here, or after a restart), not just too many restarts
        loop: function (id) { var r = S.V[1][id]; return S.V[5][id] > 1e-9 || (r > 1e-9 && S.V[5][f0] > 1e-9); }
      };
    }
    /* These states are already explored and solved: answering takes no exploring and no solve. */
    function ready(C, states) {
      if (C.queue.length || !C.solved || C.solved.n !== C.nodes.length) return false;
      return [FRESH].concat(states).every(function (x) { var id = C.index.get(skey(canon(x))); return id !== undefined && C.nodes[id].out; });
    }
    /* Get the chain ready for these states within the time budget (ms); false when it needs another slice. */
    function prepare(C, states, opts) {
      C.node(FRESH);
      states.forEach(function (s) { C.node(s); });
      return C.pump(opts.budget ? nowMs() + opts.budget : 0);
    }

    /* If every roll lands: the steps' required mats priced once (the suggested option's on a removal). */
    function planCost(design, steps) {
      var lg = lgOf(design.league);
      var div = 0, known = true, base = false, stopsAt = null;
      steps.forEach(function (x, i) {
        if (stopsAt !== null) return;
        // a step that waits for your call: its items belong to one of its choices, priced on the choices
        if (x.kind !== 'done' && !x.project && !x.options) { stopsAt = i; return; }
        var op = suggestedOpt(x);
        var r = matsCost(required(op ? op.mats : x.mats), lg);
        div += r.sum; if (!r.known) known = false;
        if (x.kind === 'base') base = true;
      });
      return { div: div, known: known, base: base, stopsAt: stopsAt, restart: !!(steps[steps.length - 1] || {}).endsHere };
    }
    /* What it costs to finish from st: { happy, avg, risk, capped, fresh, states, cut }, or null when `quick` can't
       answer without exploring, or a `budget` slice ran out (call again to carry on). */
    function costPlan(design, st, opts) {
      opts = opts || {};
      return inLeague(design, function () {
        var C = chainFor(design, opts.quick);
        if (!C) return null;
        var k0 = skey(canon(st));
        if (C.solved && C.solved.n === C.nodes.length && C.memo.has(k0)) return C.memo.get(k0);
        var steps = opts.steps || plan(design, st);
        var path = [st], s = st;
        steps.forEach(function (x) { if (x.project && x.project.type !== 'restart') { s = apply(s, x.project); path.push(s); } });
        if (opts.quick && !ready(C, path)) return null;
        if (!opts.quick) C = fitChain(C, design, st, path);
        if (!prepare(C, path, opts)) return null;
        var val = valuer(C);
        var id0 = C.node(st);
        var happy = planCost(design, steps);
        var loop = val.col(id0, 5) > 1e-9;
        var capped = val.stuck(id0) || !isFinite(val.col(id0, 0));
        var avg = capped ? null : {
          div: val.col(id0, 0), bases: val.col(id0, 2), unknown: val.col(id0, 3) > 1e-9, stop: val.col(id0, 4),
          skipped: C.tfam.map(function (f, j) { return { f: f, name: famName(f), p: val.col(id0, 6 + j) }; })
            .filter(function (x) { return x.p >= 0.005; }).sort(function (a, b) { return b.p - a.p; })
        };
        /* The step that adds the most to the average beyond its own price: what its misses cost. */
        var risk = null;
        if (avg) {
          var i = 0;
          steps.forEach(function (x, si) {
            if (!x.project || x.project.type === 'restart') return;
            var before = C.node(path[i]), after = C.node(path[i + 1]);
            i += 1;
            var p = x.odds ? x.odds.p : 1;
            if (p >= 0.995 || x.kind === 'base') return;
            var op = suggestedOpt(x);
            var extra = val.col(before, 0) - C.priced(op ? op.mats : x.mats).sum - val.col(after, 0);
            if (!risk || extra > risk.extra) risk = { i: si, kind: x.kind, title: x.title, p: p, extra: extra, st: path[i - 1], step: x };
          });
          if (risk && risk.extra >= 5 && risk.extra >= 0.25 * avg.div) {
            risk.miss = missOf(design, risk.st, risk.step);
            delete risk.st; delete risk.step;
          } else risk = null;
        }
        var res = { happy: happy, avg: avg, risk: risk, capped: capped, loop: capped && loop, fresh: val.fresh ? { div: val.fresh[0], bases: val.fresh[2] } : null, states: C.nodes.length, cut: C.cut };
        C.memo.set(k0, res);
        return res;
      });
    }
    /* What the planner does after a typical miss on a slam, augment or desecration: junk where the roll was. */
    function missOf(design, st, step) {
      if (['slam', 'aug', 'desec', 'blood'].indexOf(step.kind) < 0 || step.side === undefined) return { type: 'route' };
      var nx = nextStep(design, apply(st, step.kind === 'blood' ? { type: 'craft', remove: step.project.remove, mods: [junkOf(step.side, 'fract')] }
        : { type: 'add', mods: [junkOf(step.side, step.kind === 'desec' ? 'desec' : null)] }));
      if (nx.kind === 'fixMagic') return { type: 'restart' };
      if (!nx.options) return { type: 'route' };
      var op = suggestedOpt(nx);
      if (op.key === 'restart') return { type: 'restart' };
      if (op.skip) return { type: 'skip', what: op.label.replace(/^Skip /, '') };
      var need = required(op.mats);
      return { type: 'fix', key: op.key, label: op.label, mats: need, each: matsCost(need, lgOf(design.league)).sum, known: matsCost(need, lgOf(design.league)).known };
    }
    /* The choices a step offers that are worth pricing side by side, or null. */
    function choicesOf(step) {
      if (step.options) return step.options.map(function (o) { return { key: o.key, label: o.label, op: o, kind: o.key === 'restart' ? 'restart' : o.skip ? 'skip' : 'fix' }; });
      if (step.kind === 'fixMagic') {
        return [{ key: 'restart', label: 'Start a new base', kind: 'restart', op: { key: 'restart', mats: [] } },
          { key: 'annul1', label: 'Orb of Annulment', kind: 'fix', op: { key: 'annul1', mats: [{ k: 'annul', n: 'Orb of Annulment' }] } }];
      }
      if ((step.kind === 'stop' || step.kind === 'rune') && !step.project && step.outcomes && step.outcomes.length > 1) {
        return step.outcomes.filter(function (o) { return o.astrid || o.o; }).map(function (o) {
          var kind = o.astrid ? 'astrid' : o.o.type === 'restart' ? 'restart' : 'skip';
          return { key: kind === 'skip' ? 'skip:' + o.o.f : kind, label: o.label, out: o, kind: kind };
        });
      }
      return null;
    }
    /* What each choice still costs to finish: [{ key, label, kind, now, known, sure, keeps, finish, bases, stop }]
       (known: its price now; sure: everything on the way to the end has a price). */
    function choiceCosts(design, st, step, opts) {
      var list = choicesOf(step);
      if (!list) return null;
      opts = opts || {};
      return inLeague(design, function () {
        var C = chainFor(design, opts.quick);
        if (!C) return null;
        var ck = 'c|' + skey(canon(st)) + '|' + list.map(function (x) { return x.key; }).join(',');
        if (C.solved && C.solved.n === C.nodes.length && C.memo.has(ck)) return C.memo.get(ck);
        var branches = list.map(function (x) {
          if (x.kind === 'restart' || x.kind === 'astrid') return [];
          if (x.out) return [[1, apply(st, x.out.o)]];
          return C.outcomes(st, step, x.op);
        });
        var states = [];
        branches.forEach(function (b) { b.forEach(function (y) { if (y[1] !== 'restart') states.push(y[1]); }); });
        if (opts.quick && !ready(C, states)) return null;
        if (!opts.quick) C = fitChain(C, design, st, states);
        if (!prepare(C, states, opts)) return null;
        var astrid = null;
        if (list.some(function (x) { return x.kind === 'astrid'; })) {
          astrid = costPlan(Object.assign({}, design, { astrid: true }), st, { budget: opts.budget, quick: opts.quick });
          if (!astrid) return null;
        }
        var val = valuer(C);
        var out = list.map(function (x, i) {
          var nowp = x.kind === 'astrid' ? C.priced([{ k: 'Astrid\'s Creativity' }]) : x.op && x.op.mats.length ? C.priced(x.op.mats) : { sum: 0, known: true };
          // lose: the chance it ends without a target that isn't skipped yet (the likeliest one, named in loseName)
          var r = { key: x.key, label: x.label, kind: x.kind, now: nowp.sum, known: nowp.known, sure: nowp.known, keeps: x.kind !== 'skip', loop: false, lose: 0, loseName: null };
          var live = C.tfam.map(function (f, j) { return st.skip && st.skip[f] ? -1 : j; }).filter(function (j) { return j >= 0; });
          var lose = live.map(function () { return 0; });
          function worst() {
            lose.forEach(function (p, q) { if (p > r.lose) { r.lose = p; r.loseName = famName(C.tfam[live[q]]); } });
          }
          if (x.kind === 'restart') {
            r.finish = val.fresh ? val.fresh[0] : Infinity; r.bases = val.fresh ? val.fresh[2] : Infinity; r.stop = val.fresh ? val.fresh[4] : 0;
            if (val.fresh && val.fresh[3] > 1e-9) r.sure = false;
            r.loop = !val.fresh && val.loop(C.node(FRESH));
            if (val.fresh) { lose = live.map(function (j) { return val.fresh[6 + j]; }); worst(); }
            return r;
          }
          if (x.kind === 'astrid') {
            var a = astrid.avg;
            r.finish = a ? a.div : Infinity; r.bases = a ? a.bases : Infinity; r.stop = a ? a.stop : 0; r.loop = !!astrid.loop; if (a && a.unknown) r.sure = false;
            if (a) a.skipped.forEach(function (y) { if (!(st.skip && st.skip[y.f]) && y.p > r.lose) { r.lose = y.p; r.loseName = y.name; } });
            return r;
          }
          var fin = nowp.sum, b = 0, stop = 0;
          branches[i].forEach(function (y) {
            var p = y[0];
            if (y[1] === 'restart') {
              if (!val.fresh) { fin = Infinity; b = Infinity; r.loop = r.loop || val.loop(C.node(FRESH)); return; }
              fin += p * val.fresh[0]; b += p * val.fresh[2]; stop += p * val.fresh[4];
              if (val.fresh[3] > 1e-9) r.sure = false;
              live.forEach(function (j, q) { lose[q] += p * val.fresh[6 + j]; });
              return;
            }
            var id = C.node(y[1]);
            if (val.stuck(id)) { fin = Infinity; b = Infinity; r.loop = r.loop || val.loop(id); return; }   // a loop, or restarts that never finish
            fin += p * val.col(id, 0); b += p * val.col(id, 2); stop += p * val.col(id, 4);
            if (val.col(id, 3) > 1e-9) r.sure = false;
            live.forEach(function (j, q) { lose[q] += p * val.col(id, 6 + j); });
          });
          r.finish = isFinite(fin) ? fin : Infinity; r.bases = isFinite(b) ? b : Infinity; r.stop = stop;
          worst();
          return r;
        });
        C.memo.set(ck, out);
        return out;
      });
    }
    /* The shopping list for the steps: the base to buy, the items if every roll lands (merged, in order of first use),
       what a likely miss calls for, and the optional items. */
    function shoppingList(design, st, steps) {
      return inLeague(design, function () {
        steps = steps || plan(design, st);
        var lg = lgOf(design.league);
        var rows = [], byK = {}, optional = [], optK = {}, misses = [];
        var s = st, base = null;
        steps.forEach(function (x, i) {
          if (x.kind === 'base') base = x.spec;
          if (!x.project && !x.options) return;   // done, or a step that waits for your call: its items belong to a choice
          var op = suggestedOpt(x);
          var mats = (op ? op.mats : x.mats) || [];
          var retried = ['slam', 'aug', 'desec', 'blood'].indexOf(x.kind) > -1 && x.odds && x.odds.p < 0.995;
          mats.forEach(function (m) {
            if (m.opt) { if (!optK[m.k]) { optK[m.k] = 1; optional.push({ k: m.k, n: m.n, each: price(m.k, lg) }); } return; }
            var r = byK[m.k];
            if (!r) { r = byK[m.k] = { k: m.k, n: m.n, q: 0, each: price(m.k, lg), approx: !!m.approx, chance: null }; rows.push(r); }
            r.q += m.q || 1;
            if (retried && !r.chance) r.chance = { i: i, p: x.odds.p };
          });
          if (retried) {
            var mo = missOf(design, s, x);
            if (mo.type !== 'route') misses.push(Object.assign({ i: i }, mo));
          }
          if (x.project && x.project.type !== 'restart') s = apply(s, x.project);
        });
        rows.forEach(function (r) { r.total = r.each === null ? null : r.each * r.q; });
        return { base: base, rows: rows, misses: misses, optional: optional };
      });
    }
    /* What a recorded outcome used, as price keys and counts ({ sp: [[key, qty]], b: magic bases }), or null. */
    function spendOf(step, opt, outcome) {
      if (!outcome || outcome.astrid) return null;
      if (step.kind === 'base') return { sp: [], b: 1 };
      if (outcome.o && (outcome.o.type === 'restart' || outcome.o.type === 'skip')) return { sp: [], b: 0 };
      if (step.kind === 'finish') {
        // a finishing step that was done used its items, the optional ones too (the Divine Orb); Skip used nothing
        return outcome.label === 'Skip' || outcome.free ? { sp: [], b: 0 } : { sp: (step.mats || []).map(function (x) { return [x.k, x.q || 1]; }), b: 0 };
      }
      var mats = outcome.uses || (opt ? opt.mats : step.mats) || [];
      return { sp: required(mats).map(function (x) { return [x.k, x.q || 1]; }), b: 0 };
    }
    /* An entry saved before spend was recorded: what its step used, if the step still matches its title. */
    function deriveSpend(design, h) {
      if (h.e || typeof h.t !== 'string') return null;
      var from = h.ps || h.st;
      if (!from) return null;
      return inLeague(design, function () {
        var step = nextStep(design, clone(from));
        var cut = h.t.indexOf(' · ');
        var title = cut > -1 ? h.t.slice(0, cut) : h.t, optLabel = cut > -1 ? h.t.slice(cut + 3) : null;
        if (step.title !== title) return null;
        var opt = null;
        if (step.options) {
          if (optLabel === null) return { sp: [], b: 0 };   // Skip or Start a new base: the app leaves those out of the title
          opt = step.options.find(function (o) { return o.label === optLabel; });
          if (!opt) return null;
        }
        var outs = (opt ? opt.outcomes : step.outcomes) || [];
        var o = outs.find(function (x) { var l = x.label.replace(/…$/, ''); return h.o === l || String(h.o || '').indexOf(l + ':') === 0; });
        return o ? spendOf(step, opt, o) : null;
      });
    }
    /* Spend lists summed and priced at a league: { div, bases, known, unknown: [keys] }. */
    function spentOn(list, league) {
      var q = {}, bases = 0;
      list.forEach(function (x) { if (!x) return; bases += x.b || 0; (x.sp || []).forEach(function (p) { q[p[0]] = (q[p[0]] || 0) + p[1]; }); });
      var div = 0, unknown = [];
      Object.keys(q).forEach(function (k) { var v = price(k, league); if (v === null) unknown.push(k); else div += v * q[k]; });
      return { div: div, bases: bases, known: !unknown.length, unknown: unknown };
    }
    function costReset() { chains.clear(); }

    return {
      MODS: MODS, FAMS: FAMS, CLASS: CLASS, BASE: BASE,
      catalog: catalog, tierOptions: tierOptions, methods: methods, meets: meets, famName: famName, modText: modText, baseName: baseName, limits: limits, specialOdds: specialOdds,
      successor: successor, goneName: goneName, anvilVersions: anvilVersions,
      analyze: analyze, plan: plan, apply: apply, nextStep: nextStep, summary: summary, slamOddsFor: slamOddsFor,
      oddsLabel: oddsLabel, price: price, matsCost: matsCost, labelTier: labelTier, newId: newId, SIDE: SIDE, SIDE_CAP: SIDE_CAP, findBases: findBases, socketable: socketable, suggest: suggest, special: special, buyName: buyName, capsOf: capsOf, slotsFor: slotsFor, needsSerle: needsSerle, tradeSearch: tradeSearch, catalystsFor: catalystsFor, capSide: capSide, normalSockets: normalSockets, importItem: importItem, buildItem: buildItem, specialTargets: specialTargets,
      planCost: planCost, costPlan: costPlan, choicesOf: choicesOf, choiceCosts: choiceCosts, shoppingList: shoppingList,
      spendOf: spendOf, deriveSpend: deriveSpend, spentOn: spentOn, costReset: costReset,
      setLeague: setLeague, leagueOf: lgOf, hardness: function (design, st, t) { var c = catalog(design.base, design.ilvl); return hardness(c, analyze(c, design, st), t); }
    };
  }

  root.createEngine = createEngine;
  if (typeof module !== 'undefined') module.exports = { createEngine: createEngine };
})(typeof window !== 'undefined' ? window : globalThis);
