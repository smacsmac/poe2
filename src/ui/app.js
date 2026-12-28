/* Crafting Playbook app: Design -> Forge (the plan, internally "plan") -> Reference. Vanilla JS over the planner engine. */
(function () {
  'use strict';
  var DATA = window.DATA, PRICES = window.PRICES;
  var SPECIALS = (window.SPECIALS && window.SPECIALS.list) || [], SPECIAL = {};
  SPECIALS.forEach(function (x) { SPECIAL[x.id] = x; });
  var E = window.createEngine(DATA, PRICES);
  var MODS = E.MODS, FAMS = E.FAMS, SIDE = E.SIDE;
  var IDX = {};
  DATA.ids.forEach(function (k, i) { IDX[k] = i; });
  var FAMKEY = {};
  FAMS.forEach(function (f, i) { FAMKEY[f.s + ':' + f.g] = i; });
  var CLS = {};
  DATA.classes.forEach(function (c) { CLS[c.id] = c; });
  var BASES = {};
  DATA.bases.forEach(function (b) { (BASES[b.c] = BASES[b.c] || []).push(b); });
  var GROUPS = [
    ['Armour', ['helmet', 'body', 'gloves', 'boots']],
    ['Off-hand', ['shield', 'buckler', 'focus', 'quiver']],
    ['Jewellery', ['ring', 'amulet', 'belt']],
    ['Caster weapons', ['wand', 'staff', 'sceptre']],
    ['Martial weapons', ['bow', 'crossbow', 'spear', 'mace1', 'mace2', 'qstaff', 'talisman', 'sword1', 'sword2', 'dagger', 'trap']]
  ];
  // Added in V18, listed under the Special button so everything above it keeps its place
  var GROUPS_MORE = [['Jewels, flasks and charms', ['jewel', 'flask', 'charm']]];
  var DEFAULT_BASE = { gloves: 'Blacksteel Gauntlets', helmet: 'Gladiatorial Helm', body: 'Thane Mail', boots: 'Blacksteel Sabatons', shield: 'Golden Targe', amulet: 'Stellar Amulet', ring: 'Prismatic Ring', belt: 'Heavy Belt', jewel: 'Ruby', flask: 'Ultimate Life Flask' };
  var KIND = { base: 'Base', aug: 'Augment', regal: 'Regal', essence: 'Essence', slam: 'Exalt', sacrifice: 'Exalt', craft: 'Crafted mod', rune: 'Rune', desec: 'Desecration', blood: 'Bloodmark', remove: 'Fix', fixMagic: 'Fix', lost: 'Stuck', finish: 'Finish', stop: 'Stuck', done: 'Done' };
  var DEV = Math.random().toString(36).slice(2, 9);
  var LS = 'poe2-crafting-playbook-app-v2';

  /* ---------- helpers ---------- */
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function clone(x) { return x === undefined ? undefined : JSON.parse(JSON.stringify(x)); }
  function ico(id, cls) { return '<svg class="ico ' + (cls || '') + '" aria-hidden="true"><use href="#' + id + '"/></svg>'; }
  function dash(t) { return String(t).replace(/(\d)-(\d)/g, '$1–$2'); }
  function trimNum(s) { return s.indexOf('.') > -1 ? s.replace(/0+$/, '').replace(/\.$/, '') : s; }
  function fmt(v) {
    if (v === null || v === undefined || isNaN(v)) return '—';
    if (v >= 0.1) {
      if (v < 1) return trimNum(v.toFixed(2)) + ' div';
      if (v < 10) return trimNum(v.toFixed(1)) + ' div';
      return Math.round(v) + ' div';
    }
    var ex = v * PRICES.exPerDiv[app.league];
    if (ex < 0.95) return '<1 ex';
    return Math.max(1, Math.round(ex)) + ' ex';
  }
  /* A price that isn't known never reads as cheap or free. */
  function aboutTry(v, known) { var t = tryTxt(v, known); return t === 'price unknown' ? 'Price unknown' : 'About ' + t; }
  function tryTxt(v, known) { return v <= 1e-9 && !known ? 'price unknown' : fmt(v) + ' a try' + (known ? '' : ' (some prices unknown)'); }
  /* A rough figure: two significant figures from 100 div up ("2,600 div"), else as fmt. */
  function est(v) {
    if (!isFinite(v)) return 'very high';
    if (v <= 1e-9) return 'nothing';
    if (v * PRICES.exPerDiv[app.league] < 0.95) return 'under 1 ex';
    if (v >= 100000) return 'over 100,000 div';
    if (v >= 100) { var p = Math.pow(10, Math.floor(Math.log10(v)) - 1); return (Math.round(v / p) * p).toLocaleString('en-US') + ' div'; }
    return fmt(v);
  }
  /* An average: "~" in front of a number. */
  function avgTxt(v) { var t = est(v); return /^\d/.test(t) ? '~' + t : t; }
  /* What a craft starts from: a magic base, or a ring or belt the Genesis Tree grew when the design needs its mods. */
  function baseWord() {
    var c = cur();
    if (!c || !E.limits(designOf(c)).tree.length) return ['magic base', 'magic bases'];
    var n = 'Genesis Tree ' + CLS[c.cls].n.toLowerCase();
    return [n, n + 's'];
  }
  function basesTxt(n) { var w = baseWord(); return !isFinite(n) ? 'more than 200 ' + w[1] : n < 1.5 ? 'a ' + w[0] : 'about ' + Math.round(n) + ' ' + w[1]; }
  /* "about 12 div" in running text; "nothing", "under 1 ex" and "very high" stand on their own. */
  function aboutTxt(v) { var t = est(v); return /^\d/.test(t) ? 'about ' + t : t; }
  function cap1(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function plural(n, w, ws) { return n + ' ' + (n === 1 ? w : (ws || w + 's')); }
  /* How old the prices are, once it matters: "", ", 5 days ago". */
  function priceDays() {
    var d = PRICES.date.split('–'), from = d[0].split(' ')[0], to = d.length > 1 ? (/^\d/.test(d[1]) ? from + ' ' : '') + d[1] : d[0];   // "December 27–28, 2026" is the 28th
    var t = Date.parse(to);
    return t ? Math.floor((Date.now() - t) / 864e5) : 0;
  }
  function priceAge() { var d = priceDays(); return d > 2 ? ', ' + d + ' days ago' : ''; }
  function ago(t) {
    var s = Math.max(0, (Date.now() - t) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return Math.round(s / 60) + ' min ago';
    if (s < 86400) return Math.round(s / 3600) + ' h ago';
    return Math.round(s / 86400) + ' d ago';
  }
  function newId() { return 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function modText(mi) { return dash(MODS[mi].x); }
  /* Mod text as HTML, with the attribute and element words in the game's colours: Strength red, Dexterity green,
     Intelligence blue, Fire, Cold (an icier blue), Lightning yellow, Chaos dark red. Only the word, not the line.
     "Fire an additional Projectile" is a verb, so a Fire followed by "an" or a number stays plain. */
  var KW = { Strength: 'str', Dexterity: 'dex', Intelligence: 'int', Fire: 'fire', Cold: 'cold', Lightning: 'light', Chaos: 'chaos', Str: 'str', Dex: 'dex', Int: 'int' };
  function kwWords(h) {
    return h.replace(/\b(Strength|Dexterity|Intelligence|Fire|Cold|Lightning|Chaos)\b(?! an\b| \d)/g, function (w) { return '<span class="kw kw-' + KW[w] + '">' + w + '</span>'; });
  }
  function modHTML(text) { return kwWords(esc(text)); }
  function kwAttr(a) { return '<span class="kw kw-' + KW[a] + '">' + a + '</span>'; }
  function tierLab(cat, mi) {
    var l = E.labelTier(cat, { f: famOf(mi), mi: mi });
    return l.charAt(0) === 'T' ? l : l.charAt(0).toUpperCase() + l.slice(1);
  }
  function famOf(mi) { return MODS[mi].f; }

  /* ---------- state ---------- */
  /* The price leagues (the columns of prices.js): the current one, softcore and hardcore, then the permanent ones.
     LG_NOTE is said when you switch to one of those. */
  var LG_NAME = { sc: 'Conquerors of Wraeclast', hc: 'HC Conquerors of Wraeclast', ea: 'Early Access', std: 'Standard' };
  var LG_NOTE = {
    ea: 'Early Access prices: the league your characters from before 1.0 are in. Fewer people trade there, so check before a big buy. Items nobody trades show no price.',
    std: 'Standard prices: the permanent league that started with 1.0. Hardly anyone trades there yet, so most items have no price. Characters from before 1.0 are in Early Access.'
  };
  var app = { view: 'design', league: 'sc', curId: null, crafts: {}, pk: null, ui: { opt: null, optFor: null, doneAll: false, open: {}, confirmDel: null, confirmReset: false, costTok: 0, costTimer: null, shop: false, costMore: false } };

  function defaultBase(cls) {
    var name = DEFAULT_BASE[cls];
    var list = BASES[cls] || [];
    if (name && list.some(function (b) { return b.n === name; })) return name;
    return list.slice().sort(function (a, b) { return b.lv - a.lv; })[0].n;
  }
  function blankCraft(cls, base) {
    cls = cls || 'gloves';
    var c = { id: newId(), cls: cls, base: base || defaultBase(cls), ilvl: 82, runeforge: cls === 'gloves', astrid: false, serle: false, targets: [[], []], st: null, planSt: null, hist: [], stale: false, su: 0, at: Date.now(), dev: DEV };
    fitTargets(c);
    return c;
  }
  function cur() { return app.crafts[app.curId]; }
  function catOf(c) { return E.catalog(c.base, c.ilvl); }
  function socketed(c) { return E.socketable(E.BASE[c.base]); }
  /* How many boxes each side has: what the base holds, and one more suffix with Serle's Triumph. */
  function capsOf(c) { return E.capsOf({ base: c.base, ilvl: c.ilvl, serle: !!c.serle, targets: c.targets }); }
  function magicOnly(c) { return !!CLS[c.cls].mg; }
  function rarities(c) { return magicOnly(c) ? ['none', 'magic'] : ['none', 'magic', 'rare']; }
  /* As many boxes as the design has room for: empty ones are added at the end and taken away first. Returns the names
     of the targets that lost their box (the rune turned off, or a jewel's "+1 Suffix Modifier" taken out). */
  function refit(c) {
    var off = [];
    for (var again = true; again;) {
      again = false;
      var caps = capsOf(c);
      [0, 1].forEach(function (s) {
        var t = c.targets[s];
        while (t.length < caps[s]) t.push(null);
        while (t.length > caps[s]) {
          var i = t.map(function (x) { return !x; }).lastIndexOf(true);
          if (i < 0) { i = t.length - 1; off.push(E.famName(famOf(t[i].mi))); again = true; }
          t.splice(i, 1);
        }
      });
    }
    return off;
  }
  function fitTargets(c) {
    [0, 1].forEach(function (s) { c.targets[s] = (c.targets[s] || []).filter(Boolean); });
    return refit(c);
  }
  function designOf(c) {
    return {
      cls: c.cls, base: c.base, ilvl: c.ilvl, runeforge: !!c.runeforge, astrid: !!c.astrid, serle: !!c.serle, league: app.league,
      targets: c.targets.map(function (side) {
        return side.map(function (t) { return t ? { f: famOf(t.mi), mi: t.mi, lv: MODS[t.mi].l } : null; });
      })
    };
  }
  function touch(c) { c.at = Date.now(); c.dev = DEV; queueSave(c.id); refreshBadges(); }
  function refreshBadges() {
    var c = cur();
    if (!c) return;
    renderCraftsBadge();
    renderSaved();
    if (!c.planSt || !targetCount(c)) { updateTabStep(null); return; }
    var steps = E.plan(designOf(c), c.planSt);
    var outs = doneCount(c);
    updateTabStep(steps[0].kind === 'done' ? '✓' : outs ? String(SETUP + outs + 1) : null);
  }
  function slotNoun(cls) {
    var n = CLS[cls].n.toLowerCase();
    return 'Your ' + n + (/s$/.test(n) ? ' are' : ' is');
  }
  /* "a helmet", "gloves" */
  function slotNoun2(cls) { var n = CLS[cls].n.toLowerCase(); return /s$/.test(n) ? n : (/^[aeiou]/.test(n) ? 'an ' : 'a ') + n; }
  function targetCount(c) { return c.targets[0].filter(Boolean).length + c.targets[1].filter(Boolean).length; }

  /* ---------- packing for storage (stable mod ids, not array positions) ---------- */
  function packMod(m) {
    var o = { id: m.id, s: m.s, mk: m.mark || 'auto' };
    if (m.mi !== null && m.mi !== undefined) o.k = DATA.ids[m.mi];
    if (m.pseudo) o.ps = m.pseudo === 'junk' ? 'junk' : 1;
    if (m.crafted) o.c = 1;
    if (m.desec) o.d = 1;
    if (m.fract) o.f = 1;
    if (m.est) o.e = 1;
    if (m.for !== undefined && m.for !== null) o.fo = FAMS[m.for].s + ':' + FAMS[m.for].g;
    return o;
  }
  function unpackMod(o, cat) {
    var mi = o.k !== undefined ? IDX[o.k] : null;
    if (mi === undefined && cat) { var now = E.successor(cat, o.k); if (now && now.s === o.s) mi = now.mi; }   // renamed or reworked by a patch
    var m = { id: o.id, s: o.s, mi: mi === undefined ? null : mi, mark: o.mk || 'auto' };
    if (o.ps || m.mi === null) { m.pseudo = o.ps === 'junk' ? 'junk' : 'any'; m.mi = null; }
    if (o.c) m.crafted = true;
    if (o.d) m.desec = true;
    if (o.f) m.fract = true;
    if (o.e) m.est = true;
    if (o.fo && FAMKEY[o.fo] !== undefined) m.for = FAMKEY[o.fo];
    return m;
  }
  function packSt(st) {
    if (!st) return null;
    return { r: st.rarity, m: st.mods.map(packMod), d: st.done || {}, sk: Object.keys(st.skip || {}).filter(function (f) { return st.skip[f]; }).map(function (f) { return FAMS[f].s + ':' + FAMS[f].g; }) };
  }
  function unpackSt(o, cat) {
    if (!o) return null;
    var skip = {};
    (o.sk || []).forEach(function (k) { if (FAMKEY[k] !== undefined) skip[FAMKEY[k]] = true; });
    return { rarity: o.r || 'none', mods: (o.m || []).map(function (m) { return unpackMod(m, cat); }), done: o.d || {}, skip: skip };
  }
  function packCraft(c) {
    var meta = { hdrop: c.hdrop || 0, h0: c.h0 || null, hs: c.hs ? clone(c.hs) : null, c: c };
    var hist = trimHist(c.hist.map(function (h) { return Object.assign({}, h); }), 40, meta);
    return JSON.parse(JSON.stringify({
      v: 2, id: c.id, cls: c.cls, base: c.base, ilvl: c.ilvl, rf: !!c.runeforge, as: c.astrid ? 1 : undefined, se: c.serle ? 1 : undefined,
      t: c.targets.map(function (side) { return side.map(function (t) { return t ? { k: DATA.ids[t.mi] } : null; }); }),
      st: packSt(c.st), ps: packSt(c.planSt), sl: !!c.stale,
      h: hist.map(function (h) {
        return { t: h.t, o: h.o, e: h.e ? 1 : 0, st: packSt(h.st), ps: packSt(h.ps), sl: false, a: h.as === undefined ? undefined : (h.as ? 1 : 0), z: h.se === undefined ? undefined : (h.se ? 1 : 0), u: h.su,
          sp: Array.isArray(h.sp) ? h.sp : undefined, b: h.b ? 1 : undefined, y: h.bu ? 1 : undefined, buy: h.buy ? 1 : undefined };
      }),
      su: c.su | 0, bu: c.bu ? 1 : undefined, sx: c.spc || undefined, nm: c.name || undefined, na: c.name && c.nameAuto ? 1 : undefined, g: c.got && Object.keys(c.got).length ? Object.keys(c.got) : undefined,
      hd: meta.hdrop || undefined, h0: meta.hdrop ? packSt(meta.h0) : undefined, hs: meta.hs || undefined,
      at: c.at, dev: c.dev
    }));
  }
  function okCount(v) { return typeof v === 'number' && isFinite(v) && v >= 0; }
  function spendOk(sp) { return Array.isArray(sp) && sp.every(function (q) { return Array.isArray(q) && typeof q[0] === 'string' && okCount(q[1]); }); }
  function foldedOk(hs) {
    return !!hs && typeof hs === 'object' && !!hs.sp && typeof hs.sp === 'object' && okCount(hs.b) && okCount(hs.x) &&
      Object.keys(hs.sp).every(function (k) { return okCount(hs.sp[k]); });
  }
  /* A saved design's targets on this base now. A mod a patch took out becomes the one that replaced it, one that lost its
     tier the nearest tier, and one that can't be on the base any more goes; `old` collects the names. */
  function savedTargets(t, cat, old, o) {
    var out = [[], []];
    [0, 1].forEach(function (s) {
      (t[s] || []).forEach(function (x) {
        if (!x || typeof x.k !== 'string') { out[s].push(null); return; }
        var mi = IDX[x.k], side = s, opts = mi === undefined ? [] : E.tierOptions(cat, famOf(mi));
        if (!opts.length) {
          var now = E.successor(cat, x.k);
          if (!now) { out[s].push(null); old.off.push(mi !== undefined ? E.famName(famOf(mi)) : E.goneName(x.k) || 'a mod the app doesn’t know any more'); return; }
          mi = now.mi; side = now.s;
          old.now.push(E.famName(famOf(mi)));
        } else {
          if (!opts.some(function (o) { return o.mi === mi; })) {
            var had = MODS[mi].l;
            mi = opts.slice().sort(function (a, b) { return Math.abs(a.l - had) - Math.abs(b.l - had); })[0].mi;
            old.now.push(E.famName(famOf(mi)));
          }
        }
        if (side !== s) out[s].push(null);
        out[side].push({ mi: mi });
      });
    });
    // no more than the base holds: what doesn't fit is said, not lost in silence
    var caps = E.capsOf({ base: o.base, ilvl: o.ilvl, serle: o.serle, targets: out });
    return out.map(function (list, s) {
      var real = list.filter(Boolean), over = real.slice(caps[s]);
      over.forEach(function (x) { old.off.push(E.famName(famOf(x.mi))); });
      return over.length ? real.slice(0, caps[s]) : list;
    });
  }
  function unpackCraft(o) {
    if (!o || !o.cls || !CLS[o.cls] || !BASES[o.cls]) return null;
    // a base a patch renamed keeps its craft; one that's gone falls back to the slot's usual base
    var bn = E.baseName(o.base), base = bn && E.BASE[bn].c === o.cls ? bn : defaultBase(o.cls);
    var ilvl = Math.max(1, Math.min(100, o.ilvl || 82)), cat = E.catalog(base, ilvl), old = { base: bn ? null : o.base || null, was: base === bn && bn !== o.base ? o.base : null, off: [], now: [] };
    var c = {
      id: o.id, cls: o.cls, base: base, ilvl: ilvl, runeforge: !!o.rf, astrid: !!o.as, serle: !!o.se,
      targets: savedTargets(o.t || [], cat, old, { base: base, ilvl: ilvl, serle: !!o.se }),
      st: unpackSt(o.st, cat), planSt: unpackSt(o.ps, cat), stale: !!o.sl,
      hist: (o.h || []).map(function (h) {
        var x = { t: h.t, o: h.o, e: !!h.e, st: unpackSt(h.st, cat), ps: unpackSt(h.ps, cat), sl: false };
        if (h.a !== undefined) x.as = !!h.a;
        if (h.z !== undefined) x.se = !!h.z;
        if (h.u !== undefined) x.su = h.u;
        if (h.y) x.bu = true;
        if (h.buy) x.buy = 1;
        if (spendOk(h.sp)) x.sp = h.sp;
        if (h.b) x.b = 1;
        return x;
      }),
      hdrop: o.hd || 0, h0: unpackSt(o.h0, cat), hs: foldedOk(o.hs) ? o.hs : null,
      at: o.at || 0, dev: o.dev || ''
    };
    fitTargets(c);
    if (old.base || old.was || old.off.length || old.now.length) c.old = old;   // what a patch changed in it, said on the Design (not saved)
    // The plan always follows the item now: an old save made before that may still hold a plan from an older item
    if (c.st) c.planSt = clone(c.st);
    c.stale = false;
    // Saves from before the setup steps: a craft already under way has its setup done
    c.su = o.su !== undefined ? o.su : underWay(c) ? 3 : 0;
    c.bu = !!o.bu;
    c.spc = typeof o.sx === 'string' && SPECIAL[o.sx] ? o.sx : null;
    c.name = typeof o.nm === 'string' && o.nm.trim() ? o.nm.trim().slice(0, 60) : null;
    c.nameAuto = !!(c.name && o.na);
    // a special craft from an earlier season keeps its name, without the notes
    var gone = typeof o.sx === 'string' && !c.spc && ((window.SPECIALS && window.SPECIALS.retired) || {})[o.sx];
    if (gone && !c.name) { c.name = gone; c.nameAuto = true; }
    c.got = {};
    (Array.isArray(o.g) ? o.g : []).forEach(function (k) { if (typeof k === 'string') c.got[k] = 1; });
    return c;
  }

  /* ---------- storage: your account (db) when available, this browser otherwise ---------- */
  var store = { mode: 'local', col: null, inflight: {}, dirty: {}, timers: {}, last: {}, remoteIds: null, readOnly: false };
  /* A craft counts as under way once its item is set up or a step is recorded. The blank item the Forge creates
     just by being opened doesn't count, so looking at the Forge doesn't change what the base search or saving do. */
  function blankItem(st) { return !st || (st.rarity === 'none' && !st.mods.length); }
  function underWay(c) { return !!c && (c.hist.length > 0 || (c.hdrop || 0) > 0 || !blankItem(c.st)); }
  function worth(c) { return !!c && (targetCount(c) > 0 || underWay(c)); }
  var saveOk = null, localDirty = false;
  var unread = {};   // saved crafts this version can't read (made in a newer one): kept as they are, never dropped
  function saveLocal() {
    clearTimeout(localTimer); localTimer = null; localDirty = false;
    try {
      var all = Object.assign({}, unread);
      Object.keys(app.crafts).forEach(function (id) { if (worth(app.crafts[id]) || id === app.curId) all[id] = packCraft(app.crafts[id]); });
      localStorage.setItem(LS, JSON.stringify({ cur: app.curId, league: app.league, view: app.view, crafts: all }));
      saveOk = true;
    } catch (e) { saveOk = false; /* storage blocked: the page still works for this visit */ }
    renderSaved();
  }
  function loadLocal() {
    var txt;
    try { txt = localStorage.getItem(LS); } catch (e) { saveOk = false; return; }
    try {
      var raw = JSON.parse(txt || 'null');
      if (!raw || typeof raw !== 'object') return;
      app.league = E.leagueOf(raw.league);   // a league of an earlier season is over: the current one
      if (raw.view === 'design' || raw.view === 'plan' || raw.view === 'ref' || raw.view === 'story') app.view = raw.view;
      Object.keys(raw.crafts || {}).forEach(function (id) {
        var c = null;
        try { c = unpackCraft(raw.crafts[id]); } catch (e) { /* a damaged one doesn't take the others with it */ }
        if (c) app.crafts[id] = c; else if (raw.crafts[id]) unread[id] = raw.crafts[id];
      });
      if (raw.cur && app.crafts[raw.cur]) app.curId = raw.cur;
    } catch (e) { /* ignore a bad cache */ }
  }
  function queueSave(id) {
    localDirty = true;
    saveLocalSoon();
    if (store.mode === 'db' && !store.readOnly) {
      clearTimeout(store.timers[id]);
      store.timers[id] = setTimeout(function () { pushRemote(id); }, 900);
    }
    renderSaved();
  }
  var localTimer = null;
  function saveLocalSoon() { clearTimeout(localTimer); localTimer = setTimeout(saveLocal, 250); }
  // A change made just before the page closes or reloads is still saved
  window.addEventListener('pagehide', function () { if (localDirty || localTimer) saveLocal(); });
  function pushRemote(id) {
    clearTimeout(store.timers[id]); store.timers[id] = null;
    var c = app.crafts[id];
    if (!c || !store.col || !worth(c)) { renderSaved(); return; }
    var body = packCraft(c), json = JSON.stringify(body);
    if (store.last[id] === json) { renderSaved(); return; }
    if (store.inflight[id]) { store.dirty[id] = true; return; }
    store.inflight[id] = true;
    renderSaved();
    store.col.doc(id).set(body).then(function () { store.last[id] = json; }).catch(function (e) {
      if (e && e.code === 'unavailable') { store.timers[id] = setTimeout(function () { pushRemote(id); }, 1500 + Math.random() * 1500); return; }
      store.readOnly = true; renderStore();
    }).then(function () {
      store.inflight[id] = false;
      if (store.dirty[id]) { store.dirty[id] = false; pushRemote(id); }
      renderSaved();
    });
  }
  /* The Saved button next to the + says whether the open craft is safe, and where. */
  function toAccount() { return store.mode === 'db' && !!store.col && !store.readOnly; }
  function canSave() { return toAccount() || saveOk !== false; }
  function savedState() {
    var id = app.curId;
    if (!canSave()) return 'fail';
    if (localDirty || store.timers[id] || store.inflight[id]) return 'saving';
    return toAccount() && worth(cur()) ? 'account' : 'local';
  }
  function savedText(state) {
    var c = cur();
    var where = toAccount() ? 'to your account' : 'in this browser';
    if (state === 'saving') return 'Saving your latest change…';
    if (state === 'fail') return 'Not saved: this browser blocks storage here (a private window can do that), so your crafts only last while this page is open.';
    if (!worth(c)) return 'Crafts save automatically ' + where + '. This one is empty so far.';
    if (state === 'account') return 'The ' + craftName(c) + ' craft is saved to your account, so it follows you to other devices. Every change saves as you go. Find it again in My crafts.';
    return 'The ' + craftName(c) + ' craft is saved in this browser. Every change saves as you go. Find it again in My crafts.';
  }
  var savedKey = '';
  function renderSaved() {
    var b = $('saved');
    if (!b || !cur()) return;
    var st = savedState(), text = savedText(st);
    if (savedKey === st + text) return;
    savedKey = st + text;
    b.setAttribute('data-state', st);
    b.title = text;
    b.innerHTML = ico(st === 'fail' ? 'u-x' : 'u-check') + '<span class="lbl"><span class="sv-ed">' + (st === 'fail' ? 'Not saved' : 'Saved') + '</span><span class="sv-ing">Saving</span></span>';
  }
  function deleteRemote(id) {
    if (store.mode !== 'db' || store.readOnly || !store.col) return;
    store.col.doc(id).delete().catch(function () { /* already gone or not allowed */ });
  }
  function onRemote(snap) {
    var first = store.remoteIds === null;
    var ids = new Set();
    var curChanged = false;
    snap.docs.forEach(function (d) {
      var body = d.data();
      if (!body || body.v !== 2) return;
      ids.add(d.id);
      var json = JSON.stringify(body);
      if (store.last[d.id] === json) return;
      var mine = app.crafts[d.id];
      if (!mine || ((body.at || 0) > mine.at && body.dev !== DEV)) {
        var c = null;
        try { c = unpackCraft(body); } catch (e) { /* leave a damaged one where it is */ }
        if (c) { app.crafts[d.id] = c; store.last[d.id] = json; if (d.id === app.curId) curChanged = true; }
      } else if (body.at === mine.at) store.last[d.id] = json;
    });
    if (first) {
      Object.keys(app.crafts).forEach(function (id) { if (!ids.has(id) && worth(app.crafts[id])) pushRemote(id); else if (ids.has(id)) pushRemote(id); });
      var curC = cur();
      if (curC && !worth(curC)) {
        var newest = Array.from(ids).map(function (id) { return app.crafts[id]; }).filter(Boolean).sort(function (a, b) { return b.at - a.at; })[0];
        if (newest) { delete app.crafts[app.curId]; app.curId = newest.id; curChanged = true; }
      }
    } else {
      store.remoteIds.forEach(function (id) {
        if (!ids.has(id) && app.crafts[id] && !store.inflight[id]) {
          delete app.crafts[id];
          if (id === app.curId) { var c = blankCraft(); app.crafts[c.id] = c; app.curId = c.id; curChanged = true; }
        }
      });
    }
    store.remoteIds = ids;
    store.mode = 'db';
    saveLocal();
    renderStore();
    if (curChanged) renderAll(); else renderCraftsBadge();
  }
  var downloads = null;   // claude.ai's way to save a file, where the page may use it
  function inClaude() { return !!window.claude && typeof window.claude.use === 'function'; }
  function initDb() {
    if (!inClaude()) return;
    window.claude.use('downloads').then(function (d) { downloads = d; }).catch(function () { /* no saving files here */ });
    Promise.all([window.claude.use('user'), window.claude.use('db')]).then(function (r) {
      var user = r[0], db = r[1];
      if (!user || !db) return null;
      return user.id().then(function (uid) {
        if (!uid) return;
        try { store.col = db.collection('data/users/' + uid); } catch (e) { return; }
        store.col.onSnapshot(onRemote, function () { store.mode = 'local'; store.col = null; renderStore(); });
      });
    }).catch(function () { /* stay on this browser's storage */ });
  }

  /* ---------- navigation ---------- */
  function go(view, opts) {
    app.view = view;
    if (view !== 'design') closeFind(false);
    ['design', 'plan', 'ref', 'story'].forEach(function (v) { $('v-' + v).hidden = v !== view; });
    document.querySelectorAll('[data-go]').forEach(function (b) {
      if (b.classList.contains('brand')) return;
      if (b.getAttribute('data-go') === view) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    if (view === 'plan') { app.ui.nowKey = null; renderPlan(); }
    if (view === 'design') renderDesign();
    if (view === 'story') renderStory();
    if (!opts || !opts.keepScroll) {
      window.scrollTo(0, 0);
      var h1 = document.querySelector('#v-' + view + ' h1');
      if (h1) { h1.setAttribute('tabindex', '-1'); try { h1.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    }
    saveLocalSoon();
  }

  /* ---------- hero art ---------- */
  var HERO_GLOVES = '<svg viewBox="0 0 120 140" role="img" aria-label="Gauntlet">' +
    '<g stroke="var(--art-brass-lo)" stroke-width="1.2" stroke-linejoin="round">' +
    '<g transform="rotate(-38 32 92)"><rect x="25" y="73" width="13" height="16" rx="4" fill="url(#g-steel)"/><path d="M25.5 73V63q6.5-9 12 0v10z" fill="url(#g-steel)"/><path d="M26 81h11" stroke="var(--art-brass)"/></g>' +
    '<rect x="34" y="41" width="11" height="14" rx="3" fill="url(#g-steel)"/><rect x="34" y="29" width="11" height="12.5" rx="3" fill="url(#g-steel)"/><path d="M34 29.5V22q5.5-9 11 0v7.5z" fill="url(#g-steel)"/>' +
    '<rect x="47.5" y="39" width="12" height="16" rx="3" fill="url(#g-steel)"/><rect x="47.5" y="25" width="12" height="14.5" rx="3" fill="url(#g-steel)"/><path d="M47.5 25.5V15q6-10 12 0v10.5z" fill="url(#g-steel)"/>' +
    '<rect x="61.5" y="41" width="11" height="14" rx="3" fill="url(#g-steel)"/><rect x="61.5" y="28" width="11" height="13.5" rx="3" fill="url(#g-steel)"/><path d="M61.5 28.5V20q5.5-9 11 0v8.5z" fill="url(#g-steel)"/>' +
    '<rect x="74.5" y="45" width="9.5" height="11" rx="3" fill="url(#g-steel)"/><rect x="74.5" y="35" width="9.5" height="10.5" rx="3" fill="url(#g-steel)"/><path d="M74.5 35.5V29q4.75-8 9.5 0v6.5z" fill="url(#g-steel)"/>' +
    '<path d="M31 64q0-9 9-9.5h42q9 .5 9 9.5v34q0 8-8 8H39q-8 0-8-8z" fill="url(#g-steel)"/>' +
    '<path d="M31.5 60.5Q61 50 90.5 60.5V67Q61 57 31.5 67z" fill="url(#g-brass)"/>' +
    '<path d="M61 69l8 15-8 17-8-17z" fill="url(#g-steel-side)" stroke="var(--art-brass)"/>' +
    '<path d="M38 72v26M84 72v26" stroke="var(--art-steel-hi)" stroke-opacity=".5"/>' +
    '<path d="M30 105h62l6.5 28q-37.5 7-75 0z" fill="url(#g-steel)"/>' +
    '<path d="M28.5 113h65M26.5 122h69" stroke="var(--art-brass)" stroke-width="2.2"/>' +
    '</g>' +
    '<g fill="url(#g-brass)"><circle cx="37" cy="69.5" r="2.2"/><circle cx="85" cy="69.5" r="2.2"/><circle cx="37" cy="99" r="2.2"/><circle cx="85" cy="99" r="2.2"/><circle cx="61" cy="84" r="2.6"/><circle cx="34" cy="129" r="1.8"/><circle cx="88" cy="129" r="1.8"/><circle cx="61" cy="130.5" r="1.8"/></g>' +
    '</svg>';
  function heroArt(cls) {
    if (cls === 'gloves') return HERO_GLOVES;
    return '<svg class="line" aria-hidden="true"><use href="#i-' + cls + '"/></svg>';
  }

  /* ---------- design ---------- */
  function railHTML(c) {
    var h = '';
    function group(g) {
      h += '<p class="rail-h">' + g[0] + '</p>';
      g[1].forEach(function (id) {
        h += '<button type="button" class="slot" data-act="cls" data-cls="' + id + '" aria-pressed="' + (c.cls === id) + '">' +
          '<svg aria-hidden="true"><use href="#i-' + id + '"/></svg><span>' + esc(CLS[id].n) + '</span></button>';
      });
    }
    GROUPS.forEach(group);
    // Ready-made designs for items that sell, under the slots
    if (SPECIALS.length) {
      h += '<p class="rail-h">Ideas</p><button type="button" class="slot special" data-act="sp-open" aria-haspopup="dialog">' +
        '<svg aria-hidden="true"><use href="#u-spark"/></svg><span>Special</span></button>';
    }
    GROUPS_MORE.forEach(group);
    return h;
  }
  function renderRail() {
    var c = cur();
    $('rail').innerHTML = railHTML(c);
    $('slot-pick').innerHTML = '<svg aria-hidden="true"><use href="#i-' + c.cls + '"/></svg><span class="sp-n"><span class="vh">Item slot: </span>' + esc(CLS[c.cls].n) + '</span>' +
      '<span class="sp-all">All slots' + ico('u-chev') + '</span>';
    if (slotsOpen()) $('sl-list').innerHTML = railHTML(c);
  }
  /* Phones: the slot list opens as a drawer from the left instead of the side rail. */
  function slotsOpen() { return !$('slots').hidden; }
  function openSlots() {
    hideToast();
    var el = $('slots');
    el.innerHTML = '<div class="drawer-card" role="dialog" aria-modal="true" aria-labelledby="sl-t"><div class="dr-head"><h2 id="sl-t">Choose a slot</h2>' +
      '<button type="button" class="btn small quiet x" data-act="slots-close" aria-label="Close">' + ico('u-x') + '</button></div>' +
      '<div class="sl-list" id="sl-list">' + railHTML(cur()) + '</div></div>';
    el.hidden = false;
    $('slot-pick').setAttribute('aria-expanded', 'true');
    var on = el.querySelector('.slot[aria-pressed="true"]');
    if (on) on.focus();
  }
  function closeSlots() {
    var el = $('slots');
    if (el.hidden) return;
    el.hidden = true; el.innerHTML = '';
    var b = $('slot-pick');
    b.setAttribute('aria-expanded', 'false');
    b.focus({ preventScroll: true });
  }
  /* A weapon's damage, by type. */
  function dmgParts(w) {
    return ['Physical', 'Fire', 'Cold', 'Lightning', 'Chaos'].filter(function (k) { return w[k + 'Max']; }).map(function (k) {
      return (KW[k] ? kwWords(k) : k) + ' <b>' + w[k + 'Min'] + '–' + w[k + 'Max'] + '</b>';
    });
  }
  function baseProps(b) {
    var parts = [];
    var a = b.ar || {};
    if (a.Armour) parts.push('Armour <b>' + a.Armour + '</b>');
    if (a.Evasion) parts.push('Evasion <b>' + a.Evasion + '</b>');
    if (a.EnergyShield) parts.push('Energy Shield <b>' + a.EnergyShield + '</b>');
    if (b.ar && b.ar.BlockChance) parts.push('Block <b>' + b.ar.BlockChance + '%</b>');
    var w = b.wp;
    if (w) {
      parts = parts.concat(dmgParts(w));
      if (w.AttackRateBase) parts.push('Attacks/s <b>' + w.AttackRateBase + '</b>');
      if (w.CritChanceBase) parts.push('Crit <b>' + w.CritChanceBase + '%</b>');
    }
    var fl = b.fl || b.ch;
    if (fl) {
      if (fl.life) parts.push('Recovers <b>' + fl.life + '</b> Life');
      if (fl.mana) parts.push('Recovers <b>' + fl.mana + '</b> Mana');
      if (fl.duration) parts.push((fl.life || fl.mana ? 'over' : 'Lasts') + ' <b>' + fl.duration + '</b> s');
      parts.push('Uses <b>' + fl.chargesUsed + '</b> of <b>' + fl.chargesMax + '</b> charges');
    }
    var lines = [];
    if (parts.length) lines.push('<p class="props">' + parts.join(' · ') + '</p>');
    if (fl && fl.buff) lines.push('<p class="props">' + modHTML(fl.buff) + '</p>');
    if (b.rf) {
      var rf = [];
      if (b.rf.Ward) rf.push('Runic Ward <b>' + b.rf.Ward + '</b>');
      if (b.rf.Armour) rf.push('Armour <b>' + b.rf.Armour + '</b>');
      if (b.rf.Evasion) rf.push('Evasion <b>' + b.rf.Evasion + '</b>');
      if (b.rf.EnergyShield) rf.push('Energy Shield <b>' + b.rf.EnergyShield + '</b>');
      lines.push('<p class="props"><span class="rf">Runeforged:</span> ' + rf.join(' · ') + '</p>');
    }
    if (b.rfw) {
      var rw = dmgParts(b.rfw);
      if (w && b.rfw.AttackRateBase !== w.AttackRateBase) rw.push('Attacks/s <b>' + b.rfw.AttackRateBase + '</b>');
      if (w && b.rfw.CritChanceBase !== w.CritChanceBase) rw.push('Crit <b>' + b.rfw.CritChanceBase + '%</b>');
      if (rw.length) lines.push('<p class="props"><span class="rf">Runeforged:</span> ' + rw.join(' · ') + '</p>');
    }
    var vers = E.anvilVersions(b);
    if (vers.length > 1) lines.push('<p class="props" title="' + esc(vers.join(' / ')) + '">The Anvil offers ' + vers.length + ' Runeforged versions of it to choose from</p>');
    var rq = [];
    if (b.lv) rq.push('Level <b>' + b.lv + '</b>');
    if (b.rq[0]) rq.push('<b>' + b.rq[0] + '</b> ' + kwAttr('Str'));
    if (b.rq[1]) rq.push('<b>' + b.rq[1] + '</b> ' + kwAttr('Dex'));
    if (b.rq[2]) rq.push('<b>' + b.rq[2] + '</b> ' + kwAttr('Int'));
    if (rq.length) lines.push('<p class="props">Requires ' + rq.join(', ') + '</p>');
    return lines.join('');
  }
  function implicitLines(b) {
    if (!b.im) return [];
    var lines = b.im.split('\n');
    var out = lines.filter(function (l) { return l.indexOf('{variant') !== 0; }).map(dash);
    if (lines.some(function (l) { return l.indexOf('{variant') === 0; })) out.push('Grants one of several skills');
    return out;
  }
  function baseOptions(c) {
    var list = (BASES[c.cls] || []).slice().sort(function (a, b) { return b.lv - a.lv || a.n.localeCompare(b.n); });
    var subs = {};
    list.forEach(function (b) { (subs[b.sub || ''] = subs[b.sub || ''] || []).push(b); });
    var keys = Object.keys(subs).sort();
    function opts(arr) { return arr.map(function (b) { return '<option value="' + esc(b.n) + '"' + (b.n === c.base ? ' selected' : '') + '>' + esc(b.n) + ' · ' + b.lv + '</option>'; }).join(''); }
    if (keys.length === 1) return opts(subs[keys[0]]);
    return keys.map(function (k) { return '<optgroup label="' + esc(k || 'Other') + '">' + opts(subs[k]) + '</optgroup>'; }).join('');
  }
  function quote(n) { return String(n).replace(/'/g, '’'); }
  /* Which planned step puts each target on the item, from a fresh base. Keeps Design and Plan in agreement. */
  function routeMap(c) {
    var map = {};
    if (!targetCount(c)) return map;
    var steps = E.plan(designOf(c), { rarity: 'none', mods: [], done: {}, skip: {} });
    steps.forEach(function (st) {
      var p = st.project;
      if (!p) return;
      (p.mods || []).forEach(function (m) {
        if (m.mi === null || m.mi === undefined) return;
        var f = famOf(m.mi);
        if (!map[f]) map[f] = st;
      });
    });
    return map;
  }
  function routeFor(c, cat, rmap, t) {
    var design = designOf(c);
    var tt = { f: famOf(t.mi), mi: t.mi, lv: MODS[t.mi].l };
    var m = E.methods(cat, tt);
    var st = rmap[tt.f];
    var r = { line: '', odds: '', warn: false, kind: st ? st.kind : 'none' };
    var so = E.slamOddsFor(design, tt), slamOdds = m.slam || m.rune ? E.oddsLabel(so.greater) : '';
    if (st) {
      switch (st.kind) {
        case 'base': r.line = st.key === 'tree' ? '<b>Genesis Tree</b> · on the ' + esc(CLS[cat.cls].n.toLowerCase()) + ' you start from' : 'On the magic base you buy or roll'; r.odds = 'base'; return r;
        case 'aug': r.line = 'Augment it onto the magic base'; r.odds = slamOdds; return r;
        case 'essence': r.line = 'Crafted slot · <b>' + esc(st.mats[0].n) + '</b> when the item goes rare'; r.odds = 'certain'; return r;
        case 'craft': r.line = 'Crafted slot · <b>' + esc(st.mats[st.mats.length - 1].n) + '</b>'; r.odds = 'certain'; return r;
        case 'desec': r.line = (m.desecOnly && m.other.length ? '<b>Altered Collarbone</b>' : 'Desecration') + ' · pick it from 3 at the Well of Souls (' + esc(E.oddsLabel(st.odds.p)) + ' it’s offered)'; r.odds = 'pick'; return r;
        case 'blood': r.line = 'Bloodmark · <b>' + esc(st.mats[0].n) + '</b>, then Varric’s Reforging Bench'; r.odds = E.oddsLabel(st.odds.p); return r;
        case 'regal': r.line = esc(so.regal) + ' might land it; otherwise an Exalt slam, ' + esc(slamOdds) + ' per ' + so.orb; r.odds = slamOdds; return r;
        default: r.line = (m.rune ? 'Socket <b>' + esc(quote(m.rune)) + '</b> first, then an Exalt slam · ' : 'Exalt slam · ') + esc(slamOdds) + ' per ' + so.orb + (m.essEarly.length ? ' · or <b>' + esc(m.essEarly[0].name) + '</b>' : ''); r.odds = slamOdds; return r;
      }
    }
    r.warn = true;
    var sock = E.socketable(cat.base), cap = c.astrid && sock ? 2 : 1;
    var craftOnly = c.targets[0].concat(c.targets[1]).filter(function (x) {
      return x && E.methods(cat, { f: famOf(x.mi), mi: x.mi, lv: MODS[x.mi].l }).craftOnly;
    }).length;
    if (m.craftOnly && craftOnly > cap) {
      r.line = 'Only from ' + esc((m.alloy[0] || m.essLate[0] || m.essEarly[0]).name) +
        (cap > 1 ? ', and both crafted slots are already taken' : ', and the one crafted slot is already taken' + (sock ? '. Astrid’s Creativity below allows a second' : ''));
    } else if (m.desecOnly) r.line = 'Only from desecration' + (m.lich.length ? '' : ' (an Altered Collarbone)') + ', and the one desecrated slot is already taken';
    else if (m.bloodOnly) r.line = 'Only from a Bloodmark, and an item takes one';
    else if (m.treeOnly) r.line = 'Only on ' + esc(slotNoun2(cat.cls)) + ' the Genesis Tree grew';
    else if (m.impossible) r.line = 'Not available at item level ' + c.ilvl;
    else r.line = 'No room left for it with the other targets';
    return r;
  }
  /* Kinds of mod with numbered tiers; the others have one version. */
  var TIERED = { roll: 1, tree: 1, rune: 1 };
  /* What a patch changed in a craft saved before it (c.old, for this visit). */
  function oldHTML(c) {
    var o = c.old, li = [];
    if (!o) return '';
    if (o.base) li.push('The base ' + o.base + ' no longer exists, so this is the slot’s usual one.');
    if (o.was) li.push('Its base, ' + o.was + ', is ' + c.base + ' now.');
    if (o.off.length) li.push('Taken off, since ' + (o.off.length > 1 ? 'they don’t' : 'it doesn’t') + ' roll here any more: ' + listAnd(o.off) + '.');
    if (o.now.length) li.push('Now at the nearest tier: ' + listAnd(o.now) + '.');
    return '<div class="rf-toggle rf-info old-info" role="note">' + ico('u-list') + '<span>Updated for patch 1.0<small>' + esc(li.join(' ')) + '</small></span></div>';
  }
  function renderDesign() {
    var c = cur();
    renderRail();
    var cat = catOf(c);
    var b = cat.base;
    var rmap = routeMap(c);
    var h = '<article class="item" aria-label="Item design">';
    h += '<div class="item-head"><div class="art">' + heroArt(c.cls) + '</div>' +
      '<label class="base-pick"><span class="bp-name">' + esc(c.base) + '</span><select id="d-base" aria-label="Base type">' + baseOptions(c) + '</select></label>' +
      '<p class="item-sub">' + esc(CLS[c.cls].n) + (b.sub ? ' · ' + esc(b.sub) : '') + '</p></div>';
    h += '<div class="item-body">' + baseProps(b);
    h += '<label class="ilvl">Item level <input id="d-ilvl" type="number" inputmode="numeric" min="1" max="100" value="' + c.ilvl + '">' + (cat.flat ? '<small>makes no difference on a jewel</small>' : '') + '</label>';
    var imp = implicitLines(b);
    if (imp.length) h += '<p class="implicit"><small>Implicit · comes with the base</small>' + imp.map(modHTML).join('<br>') + '</p>';
    h += '<div class="tip-rule" aria-hidden="true"><i></i></div>';
    h += '<div class="imp-row"><button type="button" class="imp-btn" data-act="bld-open">' + ico('u-file') + 'Import a build</button><button type="button" class="imp-btn" data-act="imp-open">' + ico('u-import') + 'Import an item from the game</button></div>';
    var caps = capsOf(c);
    [0, 1].forEach(function (s) {
      var n = caps[s], plus = n - (cat.magic ? n : cat.caps[s]);
      h += '<p class="grp">' + (s ? 'Suffixes' : 'Prefixes') + '<span>' + plural(n, 'slot') + (plus > 0 ? (s && c.serle && socketed(c) ? ' with Serle’s Triumph' : ' with the +1 mod') : n !== 3 ? ' on this base' : '') + '</span></p>';
      if (!n) { h += '<p class="props">This base allows no ' + SIDE[s] + 'es.</p>'; return; }
      h += '<ol class="boxes">';
      c.targets[s].forEach(function (t, i) {
        if (!t) {
          h += '<li class="box empty"><button type="button" class="box-main" data-act="d-pick" data-s="' + s + '" data-i="' + i + '">' + ico('u-plus') + 'Add a ' + SIDE[s] + '</button></li>';
          return;
        }
        var r = routeFor(c, cat, rmap, t);
        var Fd = cat.byFam.get(famOf(t.mi));
        if (Fd && Fd.dead) r = { warn: true, line: esc(deadText(Fd)) + ' · ' + r.line };
        var opts = E.tierOptions(cat, famOf(t.mi));
        var sel = '<label class="box-tier"><span class="vh">Lowest tier you’ll accept</span><select data-act="d-tier" data-s="' + s + '" data-i="' + i + '">' +
          opts.map(function (o) {
            var lab = TIERED[o.kind] ? o.label + '+ · lvl ' + o.l : o.label;
            return '<option value="' + o.mi + '"' + (o.mi === t.mi ? ' selected' : '') + '>' + esc(lab) + '</option>';
          }).join('') + '</select></label>';
        h += '<li class="box' + (r.warn ? ' warn' : '') + '"><button type="button" class="box-main" data-act="d-pick" data-s="' + s + '" data-i="' + i + '" aria-label="Change ' + esc(E.famName(famOf(t.mi))) + '">' +
          '<span class="box-text">' + modHTML(modText(t.mi)) + '</span><span class="box-route">' + r.line + '</span></button>' + sel +
          '<button type="button" class="box-x" data-act="d-clear" data-s="' + s + '" data-i="' + i + '" aria-label="Remove ' + esc(E.famName(famOf(t.mi))) + '">' + ico('u-x') + '</button></li>';
      });
      h += '</ol>';
    });
    h += '<p class="tier-hint">T1 is the top tier, numbered as in game. A box set to <b>T2+</b> takes T2 or T1, and lower tiers are cheaper to hit.</p>';
    h += oldHTML(c);
    var spx = c.spc && SPECIAL[c.spc];
    if (spx) {
      h += '<div class="rf-toggle rf-info sp-info">' + ico('u-spark') + '<span>Special craft: ' + esc(spx.name) +
        '<small>' + esc(spx.pitch) + ' <button type="button" class="linkish" data-act="sp-notes">Market notes in the Forge</button></small></span></div>';
    }
    var sp = E.special(c.base);
    if (sp.ring) {
      h += '<div class="rf-toggle rf-info">' + ico('u-list') + '<span>Rolls ring mods too' +
        '<small>Cast speed, attack damage, elemental damage, and the Genesis Tree’s caster and minion mods too (Spell Damage, +Level of all Spell Skills, Minion Damage…), all with ordinary currency and marked “Ring mod” in the picker. It takes catalysts like a ring as well. Grasping Mails come from the Grasping Orchid on the Genesis Tree: 60 Breach Rings make one.</small></span></div>';
    }
    if (sp.father) {
      h += '<div class="rf-toggle rf-info">' + ico('u-list') + '<span>Made at the Verisium Anvil' +
        '<small>A Runefather’s Grasping Mail is a Grasping Mail changed three times at the Anvil: Runeforged, Runemastered, then Runefather’s. The mods stay, so the plan crafts them on a Grasping Mail and does the Anvil steps at the end. Its only defence is Runic Ward (550 base), so mods that increase Armour, Evasion or Energy Shield do nothing on it; Sovereign Alloy’s increased Runic Ward does.</small></span></div>';
    }
    if (b.rf || b.rfw) {
      h += '<label class="rf-toggle"><input type="checkbox" id="d-rf"' + (c.runeforge ? ' checked' : '') + '><span>Runeforge it at the end' +
        '<small>' + (b.rf ? 'Adds Runic Ward' + (b.rf.Ward ? ' (' + b.rf.Ward + ' base)' : '') + ' at the Verisium Anvil and trades some base defences for it. Needed for increased Runic Ward to do much.' : 'Changes the weapon’s base damage at the Verisium Anvil.') + '</small></span></label>';
    }
    if (E.socketable(b)) {
      h += '<label class="rf-toggle"><input type="checkbox" id="d-astrid"' + (c.astrid ? ' checked' : '') + '><span>Use Astrid’s Creativity' +
        '<small>A rune that lets the item hold a second crafted modifier, like two alloys or an essence and an alloy. The plan sockets it, with an Artificer’s Orb if there’s no free socket, right before the second one goes on. About ' +
        esc(fmt(E.price('Astrid\'s Creativity', app.league))) + '.</small></span></label>';
      h += '<label class="rf-toggle"><input type="checkbox" id="d-serle"' + (c.serle ? ' checked' : '') + '><span>Use Serle’s Triumph' +
        '<small>A rune that makes room for one more suffix: ' + (cat.caps[1] + 1) + ' instead of ' + cat.caps[1] + '. The plan sockets it, with an Artificer’s Orb if there’s no free socket, right before the last suffix goes on. It can’t be taken out again, and the item then requires level 65. About ' +
        esc(fmt(E.price('Serle\'s Triumph', app.league))) + '.</small></span></label>';
    }
    h += '</div></article>';
    $('d-item').innerHTML = h;
    renderRoute(c, cat, rmap);
  }
  function renderRoute(c, cat, rmap) {
    var all = [];
    [0, 1].forEach(function (s) { c.targets[s].forEach(function (t) { if (t) all.push(t); }); });
    var h = '<div class="panel"><h2>How it gets made</h2><p class="lede">Every mod has a route. The odds are per orb and rough.</p>';
    if (!all.length) h += '<ul class="rlist"><li><span class="empty">Add mods to the boxes and their routes show up here.</span></li></ul>';
    else {
      h += '<ul class="rlist">';
      var warns = [], crafted = [], desec = null, blood = null;
      all.forEach(function (t) {
        var r = routeFor(c, cat, rmap, t);
        var name = E.famName(famOf(t.mi));
        var odds = r.odds === 'certain' ? 'certain' : r.odds === 'pick' ? 'your pick' : r.odds === 'base' ? 'on base' : r.odds;
        if (r.kind === 'craft' || r.kind === 'essence') crafted.push(name);
        if (r.kind === 'desec') desec = name;
        if (r.kind === 'blood') blood = name;
        h += '<li><span class="r-n">' + modHTML(name) + '</span><span class="r-o">' + esc(odds || '—') + '</span><span class="r-h">' + r.line + '</span></li>';
        if (r.warn) warns.push(esc(name) + ': ' + r.line.replace(/<[^>]+>/g, ''));
      });
      h += '</ul>';
      var cap = c.astrid && E.socketable(cat.base) ? 2 : 1;
      var craftTxt = crafted.length ? crafted.map(modHTML).join('<br>') + (cap > crafted.length ? '<small>1 free</small>' : '') : (cap > 1 ? 'Both free' : 'Free');
      if (!cat.magic) h += '<div class="slots2"><div class="slot2' + (crafted.length ? '' : ' free') + '"><span>Crafted slot' + (cap > 1 ? 's' : '') + '</span><b>' + craftTxt + '</b></div>' +
        '<div class="slot2' + (desec ? '' : ' free') + '"><span>Desecration</span><b>' + (desec ? modHTML(desec) : 'Free') + '</b></div>' +
        (blood ? '<div class="slot2 wide"><span>Bloodmark</span><b>' + modHTML(blood) + '<small>comes out Fractured, so the item can’t be marked again</small></b></div>' : '') + '</div>';
      var lim = E.limits(designOf(c));
      if (lim.sockets) warns.push('These targets need ' + plural(lim.sockets.need, 'rune') + ' in the item (' + esc(listAnd(lim.sockets.runes.map(quote))) + '), and ' + esc(slotNoun2(c.cls)) + ' normally ' + (/s$/.test(CLS[c.cls].n) ? 'have' : 'has') + ' ' + plural(lim.sockets.have, 'augment socket') + '. An item with an extra socket can take them.');
      var grown = {};
      lim.tree.forEach(function (x) { var o = E.tierOptions(cat, x.f).find(function (y) { return y.mi === x.mi; }); if (o) grown[o.src] = (grown[o.src] || 0) + 1; });
      Object.keys(grown).forEach(function (k) {
        if (grown[k] > 2) warns.push('The Genesis Tree guarantees two ' + k.toLowerCase() + ' mods at most, so ' + esc(slotNoun2(c.cls)) + ' with ' + grown[k] + ' takes luck. Expect to look for a while.');
      });
      if (warns.length) h += '<div class="warns">' + warns.map(function (w) { return '<p class="warnline">' + w + '</p>'; }).join('') + '</div>';
    }
    var started = c.hist.length > 0 || !!(c.st && c.st.mods.length);
    h += '<button type="button" class="btn primary cta" data-act="to-plan"' + (all.length ? '' : ' disabled') + '>' + ico('u-hammer') + (started ? 'Back to the forge' : 'Craft it') + ico('u-arrow') + '</button>';
    h += copyBtn('copy-chat');
    if (all.length) h += '<p class="trade-row wide">' + tradeDone(c, 'Look for one already made', 'quiet copy-chat') + '</p>';
    h += '</div>';
    h += '<p class="fine">Odds count every eligible tier the same, because the game data doesn’t publish spawn weights. Treat them as a guide, not a promise.</p>';
    $('d-route').innerHTML = h;
  }

  function startCraftFor(cls, base) {
    var prevCls = cur().cls;
    var n = blankCraft(cls, base);
    app.crafts[n.id] = n; app.curId = n.id;
    toast('Started a new craft for ' + (base || CLS[cls].n) + '. ' + slotNoun(prevCls) + ' saved in My crafts.');
    touch(n);
  }
  function changeClass(cls, base) {
    var c = cur();
    if (c.cls === cls) return;
    if (targetCount(c) || underWay(c)) startCraftFor(cls, base);
    else { c.cls = cls; c.base = base || defaultBase(cls); c.runeforge = cls === 'gloves'; c.astrid = false; c.serle = false; c.name = null; c.nameAuto = false; c.spc = null; c.targets = [[], []]; fitTargets(c); touch(c); }
    renderDesign(); refreshBadges();
  }
  /* A base picked from the search. Another slot works like clicking that slot. The same slot changes this design's
     base, unless the item is already under way, which starts a new craft so the one in progress stays as it is. */
  function useBase(name) {
    var c = cur(), b = E.BASE[name];
    if (!b || name === c.base) return;
    if (b.c !== c.cls) changeClass(b.c, name);
    else if (underWay(c)) { startCraftFor(b.c, name); renderDesign(); refreshBadges(); }
    else { c.base = name; revalidate(c, name); touch(c); renderDesign(); }
    revealSlot();
  }
  /* Scroll the slot list (a sideways strip on narrow screens) so the chosen slot is in view on screen. */
  function revealSlot() {
    var rail = $('rail'), el = rail.querySelector('[aria-pressed="true"]');
    if (!el) return;
    var r = rail.getBoundingClientRect(), s = el.getBoundingClientRect();
    var top = Math.max(r.top, 0), bottom = Math.min(r.bottom, window.innerHeight);
    if (s.left < r.left) rail.scrollLeft -= r.left - s.left + 8; else if (s.right > r.right) rail.scrollLeft += s.right - r.right + 8;
    if (s.top < top) rail.scrollTop -= top - s.top + 8; else if (s.bottom > bottom) rail.scrollTop += s.bottom - bottom + 8;
  }

  /* ---------- design: find a base in any slot ---------- */
  var find = { res: [], act: 0 };
  /* Marks the query words in text, normalised like E.findBases (case, apostrophes, punctuation). Word starts
     only, unless mid is set and the word has no word-start match. */
  function hiText(text, words, mid) {
    text = String(text);
    var low = '', at = [], on = [];
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i).toLowerCase();
      if (ch === '\'' || ch === '’') continue;
      if (/[a-z0-9]/.test(ch)) { low += ch; at.push(i); } else if (low && low.charAt(low.length - 1) !== ' ') { low += ' '; at.push(i); }
    }
    words.forEach(function (w) {
      var hit = -1;
      for (var j = low.indexOf(w); j > -1; j = low.indexOf(w, j + 1)) {
        if (j === 0 || low.charAt(j - 1) === ' ') { hit = j; break; }
        if (mid && hit < 0) hit = j;
      }
      if (hit > -1) for (var k = at[hit]; k <= at[hit + w.length - 1]; k++) on[k] = true;
    });
    var h = '', open = false;
    for (var m = 0; m < text.length; m++) {
      if (!!on[m] !== open) { h += open ? '</mark>' : '<mark>'; open = !open; }
      h += esc(text.charAt(m));
    }
    return h + (open ? '</mark>' : '');
  }
  function findOpen() { return !$('find-pop').hidden; }
  function renderFind() {
    var inp = $('find-q');
    var q = inp.value.trim();
    if (!q) { closeFind(false); return; }
    var c = cur();
    var r = E.findBases(q, { cls: c.cls, limit: 50 });
    find.res = r.list; find.act = 0;
    var h = '';
    r.list.forEach(function (x, i) {
      var b = x.b;
      var w = function (kinds) { return r.words.filter(function (_, j) { return kinds.indexOf(x.on[j]) > -1; }); };
      var meta = [hiText(CLS[b.c].n, w('k'))];
      if (b.sub) meta.push(hiText(b.sub, w('t')));
      meta.push('Level ' + b.lv);
      h += '<li class="fo' + (i === 0 ? ' on' : '') + '" id="fo-' + i + '" role="option" aria-selected="' + (i === 0) + '" data-act="find-pick" data-i="' + i + '">' +
        '<svg aria-hidden="true"><use href="#i-' + b.c + '"/></svg><span class="fo-n">' + hiText(b.n, w('nm'), true) + '</span>' +
        (b.n === c.base ? '<span class="rec">Current</span>' : '') +
        '<span class="fo-m">' + meta.join(' · ') + '</span>' +
        (x.imp ? '<span class="fo-i">' + hiText(dash(x.imp), w('i')) + '</span>' : '') + '</li>';
    });
    var list = $('find-list');
    list.innerHTML = h;
    list.scrollTop = 0;
    var foot = '';
    if (!r.total) foot = 'No base matches “' + esc(q) + '”. Try part of a name, a slot or a defence, like <b>cryptic</b> or <b>evasion boots</b>.';
    else if (r.total > r.list.length) foot = 'Showing ' + r.list.length + ' of ' + r.total + '. Keep typing to narrow it down.';
    $('find-foot').innerHTML = foot;
    $('find-pop').hidden = false;
    inp.setAttribute('aria-expanded', String(r.list.length > 0));
    inp.removeAttribute('aria-activedescendant');
    $('find-status').textContent = r.total ? plural(r.total, 'base') + ' found' : 'No base found';
  }
  function setFindAct(i, kb) {
    var list = $('find-list');
    find.act = i;
    list.querySelectorAll('.fo').forEach(function (el, j) { el.classList.toggle('on', j === i); el.setAttribute('aria-selected', String(j === i)); });
    var o = list.children[i];
    if (!o || !kb) return;
    $('find-q').setAttribute('aria-activedescendant', o.id);
    if (o.offsetTop < list.scrollTop) list.scrollTop = o.offsetTop - 4;
    else if (o.offsetTop + o.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = o.offsetTop + o.offsetHeight - list.clientHeight + 4;
  }
  function closeFind(clear) {
    var inp = $('find-q');
    if (clear) inp.value = '';
    $('find-pop').hidden = true;
    find.res = [];
    inp.setAttribute('aria-expanded', 'false');
    inp.removeAttribute('aria-activedescendant');
  }
  function pickFound(i) {
    var x = find.res[i];
    if (!x) return;
    closeFind(true);
    $('find-status').textContent = '';
    if (window.matchMedia('(pointer: coarse)').matches) $('find-q').blur();
    useBase(x.b.n);
  }
  function initFind() {
    var inp = $('find-q'), list = $('find-list');
    inp.addEventListener('input', renderFind);
    inp.addEventListener('focus', function () { if (inp.value.trim()) renderFind(); });
    inp.addEventListener('click', function () { if (!findOpen() && inp.value.trim()) renderFind(); });
    inp.addEventListener('blur', function () { closeFind(false); });
    inp.addEventListener('keydown', function (e) {
      var n = find.res.length;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!findOpen()) { renderFind(); return; }
        if (n) setFindAct((find.act + (e.key === 'ArrowDown' ? 1 : -1) + n) % n, true);
      } else if (e.key === 'Enter') {
        if (findOpen() && n) { e.preventDefault(); pickFound(find.act); }
      } else if (e.key === 'Escape') {
        if (findOpen()) { e.preventDefault(); e.stopPropagation(); closeFind(false); } else if (inp.value) { e.preventDefault(); inp.value = ''; }
      }
    });
    /* Keep focus in the box while the list is used with a mouse or finger. */
    $('find-pop').addEventListener('mousedown', function (e) { e.preventDefault(); });
    list.addEventListener('mousemove', function (e) {
      var o = e.target.closest('.fo');
      if (o && +o.getAttribute('data-i') !== find.act) setFindAct(+o.getAttribute('data-i'), false);
    });
  }
  /* Keep targets valid after a base or item level change: same family, best tier still at or under the old level. */
  function revalidate(c, why) {
    var cat = catOf(c);
    var dropped = [], lowered = [];
    [0, 1].forEach(function (s) {
      c.targets[s] = c.targets[s].map(function (t) {
        if (!t) return null;
        var f = famOf(t.mi);
        var opts = E.tierOptions(cat, f);
        if (!opts.length) { dropped.push(E.famName(f)); return null; }
        if (opts.some(function (o) { return o.mi === t.mi; })) return t;
        var want = MODS[t.mi].l;
        var same = opts.filter(function (o) { return o.kind === 'roll' && o.l <= want; })[0] || opts.filter(function (o) { return o.kind === 'roll'; }).slice(-1)[0] || opts[0];
        lowered.push(E.famName(f));
        return { mi: same.mi };
      });
    });
    fitTargets(c);
    replan(c);
    var msg = [];
    if (dropped.length) msg.push('Removed ' + dropped.join(', ') + ' (not on ' + why + ')');
    if (lowered.length) msg.push('Adjusted the tier of ' + lowered.join(', '));
    if (msg.length) toast(msg.join('. ') + '.');
  }

  /* ---------- plan: the item (want vs have) ---------- */
  function statusInfo(m, t) {
    if (m.pseudo) return { cls: 'st-junk', text: m.pseudo === 'junk' ? 'Not wanted' : 'Junk to sacrifice' };
    var tier = tierLab(catOf(cur()), m.mi);
    var tl = m.est ? tier + ' or better' : tier;
    switch (m.status) {
      case 'hit': return m.counts ? { cls: 'st-keep', text: 'In place of ' + E.famName(m.for) + ' · ' + tier }
        : m.accepted ? { cls: 'st-keep', text: 'Kept at ' + tier + ' (lower than wanted)' } : { cls: 'st-hit', text: 'On target · ' + tl };
      case 'low': return { cls: 'st-low', text: 'Lower tier than wanted · ' + tier + (t ? ' vs ' + tierLab(catOf(cur()), t.mi) : '') };
      case 'keep': return { cls: 'st-keep', text: 'Not a target, keeping it · ' + tier };
      default: return { cls: 'st-junk', text: 'Not wanted · ' + tier };
    }
  }
  function rowsFor(c, s, cat) {
    var mods = (c.st ? c.st.mods : []).filter(function (m) { return m.s === s; });
    var used = new Set();
    var rows = c.targets[s].map(function (t) {
      var have = null;
      if (t) {
        have = mods.find(function (m) { return !used.has(m) && m.mi !== null && m.mi !== undefined && famOf(m.mi) === famOf(t.mi); }) || null;
        if (have) used.add(have);
      }
      return { t: t, m: have };
    });
    // A kept mod standing in for a target (E.analyze sets m.counts) sits in that target's row
    rows.forEach(function (r) {
      if (!r.t || r.m) return;
      var f = famOf(r.t.mi);
      var sub = mods.find(function (m) { return !used.has(m) && m.counts && m.for === f; });
      if (sub) { r.m = sub; used.add(sub); }
    });
    mods.filter(function (m) { return !used.has(m); }).forEach(function (m) {
      var r = rows.find(function (x) { return !x.m && !x.t; }) || rows.find(function (x) { return !x.m; });
      if (r) r.m = m; else rows.push({ t: null, m: m });
    });
    for (var n = E.slotsFor(designOf(c), c.st)[s]; rows.length < n;) rows.push({ t: null, m: null });
    return rows;
  }
  /* Moving a mod to another row of its box: only a mod that isn't one of the side's targets can move (a target's own
     mod belongs in its row). In a target's row it is kept in place of that target; in an Any row it stands in for
     nothing. A stand-in already in the row swaps into the mod's old row. */
  function movable(c, m) {
    if (!m || m.pseudo || m.mi === null || m.mi === undefined) return false;
    var f = famOf(m.mi);
    return !c.targets[m.s].some(function (t) { return t && famOf(t.mi) === f; });
  }
  function hasFor(m) { return m.for !== undefined && m.for !== null; }
  function moveDrops(c, rows, m) {
    var out = {}, from = rows.findIndex(function (r) { return r.m === m; });
    rows.forEach(function (r, i) {
      if (i === from) return;
      if (r.m && !r.m.pseudo && !movable(c, r.m)) return;
      if (r.t) out[i] = { f: famOf(r.t.mi), other: r.m };
      else if (hasFor(m)) out[i] = { f: null, other: r.m };
    });
    return out;
  }
  function dropText(m, d) {
    var o = d.other && !d.other.pseudo ? modName(d.other) : null;
    return (d.f !== null ? 'Keep it in place of ' + E.famName(d.f) : 'Keep it, not in place of a target') + (o ? ' · swaps with ' + o : '');
  }
  function moveMod(c, id, ri) {
    var cat = catOf(c), m = findMod(c, id);
    app.ui.move = null;
    if (!m) { renderPlanItem(); return; }
    E.analyze(cat, designOf(c), c.st);
    var rows = rowsFor(c, m.s, cat), d = moveDrops(c, rows, m)[ri];
    if (!d) { renderPlanItem(); return; }
    var from = rows.find(function (r) { return r.m === m; });
    var oldF = from && from.t ? famOf(from.t.mi) : null;
    var n = d.other && !d.other.pseudo && d.other !== m && hasFor(d.other) ? d.other : null;
    var label = n ? 'Swapped ' + modName(m) + ' and ' + modName(n) : d.f !== null ? modName(m) + ' in place of ' + E.famName(d.f) : 'Moved ' + modName(m);
    var done = manualEdit(c, function () {
      if (d.f !== null) { m.for = d.f; m.mark = 'keep'; if (c.st.skip) delete c.st.skip[d.f]; } else delete m.for;
      if (n) { if (oldF !== null) n.for = oldF; else delete n.for; }
    }, label);
    if (done) toast(d.f !== null ? modName(m) + ' now counts in place of ' + E.famName(d.f) + '. The steps follow it, and Undo takes it back.' : modName(m) + ' no longer stands in for a target.', 6000);
    var g = document.querySelector('#p-item [data-act="move"][data-id="' + id + '"]');
    if (g) { try { g.focus({ preventScroll: true }); } catch (err) { /* ignore */ } }
  }
  function startMove(c, id) {
    var m = findMod(c, id);
    if (!m) return;
    if (app.ui.move === id) { cancelMove(); return; }
    var cat = catOf(c);
    E.analyze(cat, designOf(c), c.st);
    if (!Object.keys(moveDrops(c, rowsFor(c, m.s, cat), m)).length) { toast('There’s no other row ' + modName(m) + ' can go to.'); return; }
    app.ui.move = id;
    renderPlanItem();
    var b = document.querySelector('#p-item .have.drop');
    if (b) { try { b.focus({ preventScroll: true }); } catch (err) { /* ignore */ } }
  }
  function cancelMove() {
    var id = app.ui.move;
    app.ui.move = null;
    renderPlanItem();
    var g = id && document.querySelector('#p-item [data-act="move"][data-id="' + id + '"]');
    if (g) { try { g.focus({ preventScroll: true }); } catch (err) { /* ignore */ } }
  }
  function renderPlanItem() {
    var c = cur();
    var cat = catOf(c);
    var design = designOf(c);
    if (c.st) E.analyze(cat, design, c.st);
    var skip = (c.st && c.st.skip) || {};
    var rar = c.st ? c.st.rarity : null;
    var nameCls = rar === 'rare' ? '' : rar === 'magic' ? ' magic' : ' normal';
    var h = '<article class="item" id="p-card" tabindex="-1" aria-label="Your item">';
    h += '<div class="item-head slim"><svg aria-hidden="true"><use href="#i-' + c.cls + '"/></svg>' +
      '<p class="nm' + nameCls + '">' + esc(c.base) + '</p><p class="sb">' + (flat(c) ? '' : 'Item level ' + c.ilvl + ' · ') + '<a href="#design" data-go="design" style="color:inherit">' + (flat(c) ? 'Edit' : 'edit') + ' design</a></p></div>';
    h += '<div class="item-body">';
    var canUndo = c.hist.length > 0;
    h += '<div class="rarity"><span class="vh">Rarity</span><div class="seg" role="group" aria-label="Rarity">' +
      rarities(c).map(function (v) { return '<button type="button" data-act="rarity" data-v="' + v + '" aria-pressed="' + (rar === v) + '">' + RAR[v] + '</button>'; }).join('') +
      '</div><button type="button" class="tbtn sm" data-act="suggest"' + (rar === 'none' ? ' aria-disabled="true"' : '') + '>Suggest</button>' +
      '<button type="button" class="tbtn sm" data-act="start-copy">Copy targets in</button>' +
      '<button type="button" class="tbtn sm" data-act="start-blank">Clear item</button>' +
      '<button type="button" class="tbtn sm tb-undo" data-act="undo"' + (canUndo ? ' title="Undo: ' + esc(undoLabel(c)) + '"' : ' aria-disabled="true" title="Nothing to undo yet"') + '>' + ico('u-undo') + 'Undo</button></div>';
    h += '<div class="cols-h"><span class="chl"><span aria-hidden="true">Want</span><button type="button" class="imp-mini" data-act="imp-open" aria-label="Import a design from the game" title="Import an item from the game as your design">' + ico('u-import') + 'Import</button></span>' +
      '<span class="chl"><span aria-hidden="true">Have</span><button type="button" class="imp-mini" data-act="imp-have" aria-label="Import your item from the game" title="Import your item in progress from the game">' + ico('u-import') + 'Import</button></span></div>';
    var mvm = app.ui.move ? findMod(c, app.ui.move) : null;
    if (app.ui.move && !mvm) app.ui.move = null;
    [0, 1].forEach(function (s) {
      if (!cat.caps[s]) return;
      var rows = rowsFor(c, s, cat);
      var drops = mvm && mvm.s === s ? moveDrops(c, rows, mvm) : null;
      h += '<section class="sbox ' + (s ? 'suf' : 'pre') + (drops ? ' moving' : '') + '" aria-label="' + (s ? 'Suffixes' : 'Prefixes') + '"><p class="grp">' + (s ? 'Suffixes' : 'Prefixes') + '</p>';
      if (drops) h += '<p class="mv-hint">Pick a row for ' + modHTML(modName(mvm)) + '. In a target’s row it counts in place of that target. <button type="button" class="mv-cancel" data-act="move-cancel">Cancel</button></p>';
      h += '<div class="srows">';
      rows.forEach(function (r, ri) {
        var w;
        if (r.t) {
          var f = famOf(r.t.mi);
          var sk = !!skip[f];
          var tl = tierLab(cat, r.t.mi);
          w = '<div class="want' + (sk ? ' skipped' : '') + '"><span class="wn">' + modHTML(E.famName(f)) + '</span><span class="wt">' + esc(tl) + (tl.charAt(0) === 'T' ? ' or better' : '') + (sk ? ' · skipped' : '') + '</span>' +
            (sk ? '<button type="button" class="unskip" data-act="unskip" data-f="' + f + '">Want it again</button>' : '') + '</div>';
        } else w = '<div class="want none"><span class="wt">Any</span></div>';
        var hv;
        if (drops && drops[ri]) {
          hv = '<button type="button" class="have drop" data-act="move-to" data-id="' + esc(mvm.id) + '" data-r="' + ri + '"><span class="h-main"><span class="h-text">Put ' + modHTML(modName(mvm)) + ' here</span>' +
            '<span class="h-st"><span>' + modHTML(dropText(mvm, drops[ri])) + '</span></span></span></button>';
        } else if (!r.m) {
          hv = '<div class="have empty"><button type="button" class="h-main" data-act="have-add" data-s="' + s + '"' + (r.t ? ' data-f="' + famOf(r.t.mi) + '"' : '') + (rar === 'none' ? ' aria-disabled="true"' : '') + '><span class="h-text">' + (rar === 'none' ? 'Empty' : '+ Add what’s here') + '</span></button></div>';
        } else {
          var m = r.m, info = statusInfo(m, r.t);
          var flags = [];
          if (m.crafted) flags.push('Crafted');
          if (m.desec) flags.push('Desecrated');
          if (m.fract) flags.push('Fractured');
          var showKd = !m.pseudo && (m.status === 'junk' || m.status === 'keep' || m.status === 'low' || m.accepted || m.counts);
          var keepOn = m.mark === 'keep';
          var mv = rar !== 'none' && movable(c, m);
          // Keep on a mod sitting in a target's row keeps it in place of that target
          var kf = mv && r.t && !m.counts ? famOf(r.t.mi) : null;
          hv = '<div class="have ' + info.cls + (mv ? ' mv' : '') + (mvm === m ? ' moving' : '') + '">' +
            (mv ? '<button type="button" class="h-grip" data-act="move" data-id="' + esc(m.id) + '" aria-pressed="' + (mvm === m) + '" aria-label="Move ' + esc(modName(m)) + ' to another row" title="Drag it to another row, or click and pick the row">' + ico('u-grip') + '</button>' : '') +
            '<button type="button" class="h-main" data-act="have-edit" data-id="' + esc(m.id) + '">' +
            '<span class="h-text">' + (m.pseudo ? (m.pseudo === 'junk' ? 'A ' + SIDE[s] + ' you don’t want' : 'Any ' + SIDE[s] + ' (junk to sacrifice)') : modHTML(modText(m.mi))) + '</span>' +
            '<span class="h-st"><span>' + esc(info.text) + '</span>' + flags.map(function (f) { return '<span class="fl">' + f + '</span>'; }).join('') + '</span></button>' +
            '<div class="h-tools">' + (showKd ? '<div class="kd" role="group" aria-label="Keep or ditch"><button type="button" data-act="mark" data-id="' + esc(m.id) + '" data-v="keep" aria-pressed="' + keepOn + '"' + (kf !== null ? ' data-f="' + kf + '" title="Keep it in place of ' + esc(E.famName(kf)) + '"' : '') + '>Keep</button><button type="button" data-act="mark" data-id="' + esc(m.id) + '" data-v="junk" aria-pressed="' + (!keepOn) + '">Ditch</button></div>' : '') +
            '<button type="button" class="h-x" data-act="have-del" data-id="' + esc(m.id) + '" aria-label="Remove ' + esc(modName(m)) + ': not on my item">' + ico('u-x') + '</button></div></div>';
        }
        h += '<div class="srow' + (drops && drops[ri] ? ' drop-ok' : '') + '" data-s="' + s + '" data-r="' + ri + '">' + w + hv + '</div>';
      });
      h += '</div></section>';
    });
    h += '<p class="live-hint">The steps update as soon as you change your item.</p>';
    h += '</div></article>';
    h += '<div class="legend" aria-label="Colour key"><span><i style="--c:var(--tip-hit)"></i>On target</span><span><i style="--c:var(--tip-low)"></i>Lower tier</span><span><i style="--c:var(--tip-junk)"></i>Not wanted</span><span><i style="--c:var(--tip-keep)"></i>Keeping</span></div>';
    $('p-item').innerHTML = h;
  }

  /* ---------- plan: the steps ---------- */
  function matLine(m) {
    var v = E.price(m.k, app.league);
    var q = m.q || 1;
    var total = v === null ? null : v * q;
    var qty = m.q ? ' <span class="q">×' + m.q + (m.approx ? ' (price per ' + m.q + ')' : '') + '</span>' : '';
    return '<li class="' + (m.opt ? 'mopt' : '') + '"><span>' + esc(m.n) + qty + (m.opt ? ' <span class="q">optional</span>' : '') + '</span><span class="p' + (total !== null && total >= 5 ? ' hi' : '') + '">' + esc(fmt(total)) + '</span></li>';
  }
  function perTry(mats) {
    var need = mats.filter(function (m) { return !m.opt; });
    if (!need.length) return '';
    var r = E.matsCost(need, app.league);
    return '<p class="pertry"><span>Per try' + (r.known || r.sum <= 1e-9 ? '' : ' (some prices unknown)') + '</span><b>' + esc(r.known || r.sum > 1e-9 ? fmt(r.sum) : 'not priced') + '</b></p>';
  }
  function stepKey(c, step) { return c.id + ':' + c.hist.length + ':' + step.kind + ':' + (step.side === undefined ? '' : step.side); }
  function curOption(c, step) {
    if (!step.options) return null;
    var key = stepKey(c, step);
    var k = app.ui.optFor === key ? app.ui.opt : step.recommended;
    return step.options.find(function (o) { return o.key === k; }) || step.options[0];
  }
  function renderNow(c, step, n, K) {
    var chs = K && K.choices;
    var opt = curOption(c, step);
    var mats = opt ? opt.mats : step.mats;
    var outs = opt ? opt.outcomes : step.outcomes;
    var odds = opt ? (opt.mats.length ? { p: opt.swap ? opt.pAdd : opt.p, what: opt.swap ? 'to reroll it into a target' : 'to remove junk' } : null) : step.odds;
    var h = '<div class="card">';
    h += '<div class="card-k"><span class="eyebrow">Now · step ' + n + ' · ' + esc(KIND[step.kind] || step.kind) + '</span></div>';
    h += '<h3 tabindex="-1">' + esc(step.title) + '</h3>';
    h += '<p class="how">' + esc(dash(step.how)) + '</p>';
    if (step.spec) h += '<dl class="spec">' + step.spec.map(function (r) { return '<dt>' + esc(r.k) + '</dt><dd>' + esc(r.v) + '</dd>'; }).join('') + '</dl>';
    (step.warn || []).forEach(function (w) { h += '<p class="warn2">' + esc(w) + '</p>'; });
    if (step.kind === 'base' && step.project && step.spec) {
      h += '<p class="trade-row">' + tradeLink({ base: c.base, rarity: step.project.rarity || 'magic', ilvl: parseInt(specOf(step.spec, 'Item level'), 10) || 0, mis: realMis(step.project.mods) }, 'Search on trade') + '</p>';
    }
    if (step.options) {
      if (chs) h += choicesSpent(K);
      h += '<p class="q">Choose how</p><div class="opts" role="radiogroup" aria-label="Ways to make room">';
      step.options.forEach(function (o, i) {
        var on = o === opt, ch = chs ? chs[i] : null;
        var cell = ch ? choiceCell(ch, K.cc ? K.cc[i] : null) : esc(o.mats.length ? tryTxt(o.cost, o.known) : 'free');
        h += '<button type="button" class="opt" role="radio" aria-checked="' + on + '" data-act="opt" data-k="' + o.key + '"><span class="dot"></span>' +
          '<span class="ol">' + esc(o.label) + (o.key === step.recommended ? '<span class="rec">Suggested</span>' : '') + '</span><span class="oc"' + (ch ? ' data-ck="' + ch.key + '"' : '') + '>' + cell + '</span>' +
          '<span class="ot">' + esc(o.text) + '</span></button>';
      });
      h += '</div>';
      if (chs) h += choicesFoot(K, step);
    }
    if (odds) {
      h += '<div class="odds"><span class="big">' + esc(E.oddsLabel(odds.p)) + '</span><span class="what">' + esc(odds.what) + '</span>' +
        (odds.alt ? '<span class="alt">With a ' + esc(odds.alt.label) + ': ' + esc(E.oddsLabel(odds.alt.p)) + ', at a much higher price per try.</span>' : '') + '</div>';
    }
    // A base that missed, or a stop or rune offer: what each way on still costs
    if (chs && !step.options) {
      h += choicesSpent(K) + '<p class="q">What each choice still costs</p><ul class="cmp">' + chs.map(function (ch, i) {
        return '<li><span class="cl">' + esc(ch.label) + '</span><span class="oc" data-ck="' + ch.key + '">' + choiceCell(ch, K.cc ? K.cc[i] : null) + '</span></li>';
      }).join('') + '</ul>' + choicesFoot(K, step);
    }
    if (mats && mats.length) h += '<div><p class="q" style="margin-bottom:.35rem">Use</p><ul class="mats">' + mats.map(matLine).join('') + '</ul>' + perTry(mats) + '</div>';
    if (step.note) h += '<p class="note"' + (step.options ? ' id="p-note"' + (chs && cheaperThanSuggested(K.cc, recOf(step)) ? ' hidden' : '') : '') + '>' + esc(dash(step.note)) + '</p>';
    if (step.kind === 'done') {
      var ask = tradeDone(c, 'See what others ask for one');
      if (ask) h += '<p class="trade-row">' + ask + '</p>';
      h += '<div class="outs"><button type="button" class="out first" data-act="new-craft">' + ico('u-plus') + ' Start another craft</button><button type="button" class="out" data-act="go-design">Back to the design</button></div>';
    } else if (outs && outs.length) {
      h += '<p class="q">' + (step.kind === 'finish' ? 'When you’re done' : 'What happened?') + '</p><div class="outs">';
      var seen = {};
      outs.forEach(function (o, i) {
        if (seen[o.label]) return;
        seen[o.label] = true;
        var cls = 'out' + (i === 0 && !o.pick && !o.bad ? ' first' : '') + (o.pick || o.edit ? ' other' : '') + (o.bad ? ' bad' : '');
        h += '<button type="button" class="' + cls + '" data-act="out" data-i="' + i + '">' + esc(o.label) + (o.pick ? '…' : '') + '</button>';
      });
      h += '</div>';
    }
    h += '</div>';
    return h;
  }
  /* The Forge's steps start with two setup steps: what the item is, then what's on it. The plan follows from step 3,
     and it updates live as the item changes. */
  var SETUP = 2;
  var RAR = { none: 'Normal', magic: 'Magic', rare: 'Rare' };
  /* A rarity word in the game's colour: magic blue, rare yellow (normal stays plain). */
  function rarHTML(v) { return v === 'none' ? RAR[v] : '<span class="rar-' + v + '">' + RAR[v] + '</span>'; }
  var RAR_SUB = { none: 'Nothing yet, or a plain base', magic: 'One prefix and one suffix', rare: 'A craft in progress' };
  function firstOutcome(c) { for (var i = 0; i < c.hist.length; i++) if (!c.hist[i].e) return i; return -1; }
  /* What the item was when the first step was recorded (the end of the setup), or the item now before that. */
  function startState(c) {
    if (c.hdrop) return c.h0 || blankSt();
    var i = firstOutcome(c);
    return (i < 0 ? c.st : c.hist[i].st) || blankSt();
  }
  function modName(m) { return m.pseudo ? (m.pseudo === 'junk' ? 'a junk ' + SIDE[m.s] : 'any ' + SIDE[m.s]) : E.famName(famOf(m.mi)); }
  function modsLine(st) { return st && st.mods.length ? listAnd(st.mods.map(modName)) : 'no mods'; }
  /* The mods with their tiers ("Maximum Life T1+"), for what to look for when buying. */
  function modsTiers(st, cat) {
    if (!st || !st.mods.length) return 'no mods';
    return listAnd(st.mods.map(function (m) {
      if (m.pseudo) return modName(m);
      var tl = tierLab(cat, m.mi);
      return E.famName(famOf(m.mi)) + (tl.charAt(0) === 'T' ? ' ' + tl + (m.est ? '+' : '') : '');
    }));
  }
  function startText(c, st) {
    if (st.rarity === 'none') return 'Started from scratch, with no base yet';
    return 'Started from a ' + st.rarity + ' ' + c.base + (st.mods.length ? ' with ' + modsLine(st) : ' with no mods entered');
  }
  /* Done steps, oldest first: each recorded outcome numbered after the setup steps, and each run of hand edits as one
     line. Edits made before the first outcome are the setup itself, so they don't show here. */
  function histRows(c) {
    var rows = [], k = c.hdrop || 0, i0 = k ? 0 : firstOutcome(c);
    if (k) rows.push({ gap: k });
    if (i0 < 0) return rows;
    c.hist.slice(i0).forEach(function (x) {
      if (x.e) {
        var last = rows[rows.length - 1];
        if (last && last.e) { if (x.o) last.labels.push(x.o); return; }
        rows.push({ e: true, labels: x.o ? [x.o] : [] });
        return;
      }
      k += 1;
      rows.push({ n: SETUP + k, t: x.t, o: x.o });
    });
    return rows;
  }
  function doneCount(c) { return (c.hdrop || 0) + c.hist.filter(function (x) { return !x.e; }).length; }
  function editLabels(labels) {
    if (!labels.length) return '';
    var shown = labels.slice(-3);
    return (labels.length > 3 ? '… ' : '') + shown.join(', ');
  }
  /* After Suggest on a magic item: the item level to look for, from the plan's own base step. */
  function buyHint(c) {
    if (c.st.rarity !== 'magic' || !c.st.mods.length) return '';
    var b = E.nextStep(designOf(c), blankSt(c.st.skip));
    var lv = b.kind === 'base' && b.spec ? b.spec.filter(function (r) { return r.k === 'Item level'; })[0] : null;
    return lv ? ' Buying one? Look for item level ' + esc(lv.v) + '.' : '';
  }
  /* Which setup step is current: 1 until "What kind of item would you like to start with?" is answered, 2 until the
     item is filled in (Suggest or Done; a Normal item has nothing to fill), else 0 and the plan's step is current. */
  function setupStage(c) {
    if (doneCount(c)) return 0;
    var su = c.su | 0;
    if (!(su & 1)) return 1;
    if (c.st.rarity !== 'none' && !(su & 2)) return 2;
    return 0;
  }
  function setupLi(num, title, body, state) {
    var vt = '<span class="vh">Step ' + num + ': </span>' + title;
    if (state === 'now') {
      return '<li class="st now setup-now"><div class="st-n" aria-hidden="true"><span>' + num + '</span></div><div class="st-b"><div class="card setup-card">' +
        '<div class="card-k"><span class="eyebrow">Now · step ' + num + ' · Setup</span></div><h3 tabindex="-1">' + vt + '</h3>' + body + '</div></div></li>';
    }
    return '<li class="st setup ' + state + '"><div class="st-n" aria-hidden="true"><span>' + num + '</span></div><div class="st-b"><h4>' + vt + '</h4>' + body + '</div></li>';
  }
  function setupSteps(c, stage) {
    var h = '';
    if (doneCount(c)) {
      var s0 = startState(c);
      h += '<li class="st done setup-done"><div class="st-n" aria-hidden="true"><span>1</span></div><div class="st-b"><b><span class="vh">Step 1: </span>Started with</b><span>' + (s0.rarity === 'none' ? 'Nothing yet' : rarHTML(s0.rarity) + ' ' + esc(c.base)) + '</span></div></li>';
      h += '<li class="st done setup-done"><div class="st-n" aria-hidden="true"><span>2</span></div><div class="st-b"><b><span class="vh">Step 2: </span>What was on it</b><span>' + esc(s0.rarity === 'none' ? 'Nothing yet: step 3 got the base' : modsLine(s0)) + '</span></div></li>';
      return h;
    }
    var rar = c.st.rarity, tree = E.limits(designOf(c)).tree.length > 0;
    var b1 = '<p class="sm">Pick the item you have, or the one you’ll buy (step 2 can suggest it). The steps below follow your choice.</p>' +
      '<div class="pick3" role="group" aria-label="Item to start with">' + rarities(c).map(function (v) {
        return '<button type="button" data-act="rarity" data-v="' + v + '" aria-pressed="' + (!!(c.su & 1) && rar === v) + '"><b>' + rarHTML(v) + '</b><small>' + (tree && v === 'rare' ? 'One from the Genesis Tree, or a craft in progress' : RAR_SUB[v]) + '</small></button>';
      }).join('') + '</div>';
    h += setupLi(1, 'What kind of item would you like to start with?', b1, stage === 1 ? 'now' : 'ok');
    var b2, s2;
    if (stage === 1) {
      b2 = '<p class="sm">Once you’ve answered step 1: fill in what’s on your item, or let Suggest do it.</p>';
      s2 = 'todo';
    } else if (rar === 'none') {
      b2 = '<p class="sm">Nothing to fill in. Step 3 starts by getting ' + (tree ? slotNoun2(c.cls) + ' from the Genesis Tree. Already have one? Choose Rare above.' : 'a magic ' + (magicOnly(c) ? 'one. Already have one? Choose Magic above.' : 'base. Already have one? Choose Magic or Rare above.')) + '</p>';
      s2 = 'ok';
    } else {
      b2 = '<p class="sm">' + (tree ? '<b>Suggest</b> fills in the ' + esc(CLS[c.cls].n.toLowerCase()) + ' to look for: the mods only the Genesis Tree gives.' : rar === 'magic' ? '<b>Suggest</b> fills in the magic base worth buying: your hardest targets.' : '<b>Suggest</b> fills in the item as the plan has it right after it turns rare.') +
        ' Or <b>Copy targets in</b>, then press ✕ on your item for any it doesn’t have. Already have the item? <b>Import from game</b> reads it from what the game copies. You can also add mods one at a time on your item.' +
        (stage === 2 ? ' Press <b>Done</b> when it matches your item.' : '') + '</p>' +
        '<div class="setup-row"><button type="button" class="btn small" data-act="suggest">Suggest</button><button type="button" class="btn small" data-act="start-copy">Copy targets in</button>' +
        '<button type="button" class="btn small" data-act="imp-have">' + ico('u-import') + 'Import from game</button>' +
        (stage === 2 ? '<button type="button" class="btn small primary" data-act="setup-done">' + ico('u-check') + 'Done</button>' : '') +
        '<button type="button" class="btn small quiet to-item" data-act="to-item">Your item' + ico('u-chev') + '</button></div>' +
        '<p class="now-on">On it now: ' + esc(modsTiers(c.st, catOf(c))) + '.' + buyHint(c) + '</p>';
      s2 = stage === 2 ? 'now' : 'ok';
    }
    h += setupLi(2, 'What’s on it?', b2, s2);
    return h;
  }
  /* ---------- cost: the Forge's cost block, what each choice still costs, spent so far, the shopping list ----------
     "If every roll lands" prices the steps once; "on average" follows the steps after every miss (E.costPlan). Both
     are rough: every tier counts as equally likely, and magic bases are counted, never priced. The average can take a
     few frames on a new design, so the page renders at once and the figures are patched in when ready. */
  var deriveCache = new WeakMap();
  /* An entry saved before spend was recorded: priced from its step's title, cached per entry and design. */
  function derivedSpend(c, h) {
    var d = designOf(c), sig = JSON.stringify(d);
    var hit = deriveCache.get(h);
    if (hit && hit.sig === sig) return hit.v;
    var v = E.deriveSpend(d, h);
    deriveCache.set(h, { sig: sig, v: v });
    return v;
  }
  /* What the recorded steps used, priced at the league shown: { div, bases, known, unpriced, started, steps }. */
  function spentSoFar(c) {
    var list = [], unpriced = 0;
    if (c.hs) { list.push({ sp: Object.keys(c.hs.sp).map(function (k) { return [k, c.hs.sp[k]]; }), b: c.hs.b }); unpriced += c.hs.x || 0; }
    else if (c.hdrop) unpriced += c.hdrop;   // a save trimmed before spend was kept
    c.hist.forEach(function (h) {
      if (h.e) return;
      if (Array.isArray(h.sp)) { list.push(h); return; }
      var d = derivedSpend(c, h);
      if (d) list.push(d); else unpriced += 1;
    });
    var r = E.spentOn(list, app.league);
    var first = c.hdrop ? null : c.hist[firstOutcome(c)];
    var boughtIt = !!(first && first.buy && first.b);   // a bought magic base is the item you started with, counted once
    return { div: r.div, bases: r.bases, known: r.known, unpriced: unpriced, started: startState(c).rarity !== 'none' && !boughtIt, steps: doneCount(c) };
  }
  function spentCore(sp) {
    var b = sp.bases ? sp.bases + ' ' + baseWord()[sp.bases === 1 ? 0 : 1] : '';
    var d = sp.div > 1e-9 ? aboutTxt(sp.div) : '';
    return d && b ? d + ' and ' + b : d || b || (sp.known ? 'nothing yet' : 'nothing we could price');
  }
  /* A total that may hold unknown prices: "not priced" when nothing in it has a price. */
  function sumTxt(v, known) { return v <= 1e-9 && !known ? 'not priced' : aboutTxt(v); }
  function spentLine(sp) { return 'Spent so far: ' + spentCore(sp) + spentTail(sp); }
  function inTenEnd(p, first) {
    var n = Math.round(p * 10);
    if (first) return n >= 10 ? 'nearly every craft ends' : 'about ' + Math.max(1, n) + ' in 10 crafts end';
    return n >= 10 ? 'nearly every one' : Math.max(1, n) + ' in 10';
  }
  function inTenWithout(p) { var n = Math.round(p * 10); return (n >= 10 ? 'nearly always' : Math.max(1, n) + ' in 10') + ' without'; }
  function missText(m) {
    if (!m) return '';
    if (m.type === 'fix') return 'each one is fixed with ' + m.label + ' (' + tryTxt(m.each, m.known) + ').';
    if (m.type === 'restart') return 'each one means a new ' + baseWord()[0] + '.';
    if (m.type === 'skip') return 'a miss there means skipping ' + m.what + '.';
    return 'they make later steps dearer.';
  }
  /* The step whose misses add the most on the way to the end, and what a miss there leads to. */
  function riskText(risk, n0) {
    return 'The dearest misses are at step ' + (n0 + risk.i) + ', ' + risk.title + ' (' + E.oddsLabel(risk.p) + '): when you get there, they add ' + aboutTxt(risk.extra) + ' on average, and ' + missText(risk.miss);
  }
  /* The average is worth a line of its own when misses make it dearer than every roll landing. */
  function avgShown(happy, cp) {
    return !!cp && !cp.capped && !!cp.avg && happy.stopsAt !== 0 && (happy.restart || cp.avg.div > Math.max(1.1 * happy.div, happy.div + 0.5));
  }
  function cappedText(cp) {
    return cp.loop ? 'after some misses the steps can’t finish this item' : 'it would take more than 200 ' + baseWord()[1];
  }
  function spentTail(sp, me) {
    return (sp.started ? ', plus the item ' + (me ? 'I' : 'you') + ' started with' : '') + (sp.unpriced ? ', not counting ' + plural(sp.unpriced, 'earlier step') : '') + (sp.known ? '' : ' (some prices unknown)');
  }
  /* The cost block's lines. K: { happy, cp, n0, done, spent, st }. */
  function costBody(K) {
    var h = '', happy = K.happy, cp = K.cp, sp = K.spent;
    if (K.done) {
      var cost = sp.div > 1e-9 || sp.bases ? spentCore(sp) : sp.known ? 'nothing' : 'nothing we could price';
      return '<p class="cost-line">' + (sp.steps ? 'This craft cost <b>' + esc(cost) + '</b>' + esc(spentTail(sp)) + '.' : 'No steps recorded here, so nothing to add up.') + '</p>';
    }
    if (happy.stopsAt === 0) {
      // the plan's next step is the call: the choices on it carry the figures
      h += '<p class="cost-line">' + (K.choices ? 'This step is your call: each choice below says what it still costs to finish.'
        : 'Step ' + K.n0 + ' is your call: once it’s the current step, each choice on it says what it still costs to finish.') + '</p>';
      if (sp.steps) h += '<p class="cost-spent">' + esc(spentLine(sp)) + '.</p>';
      return h;
    }
    if (!happy.restart) {
      h += '<p class="cost-line"><b>' + esc(happy.div > 1e-9 ? est(happy.div) : happy.known ? 'Nothing to buy' : 'Not priced') + '</b> if every roll lands' + (happy.base ? ', plus the ' + baseWord()[0] : '') +
        (happy.stopsAt !== null ? ', up to step ' + (K.n0 + happy.stopsAt) + ', where the plan needs your call' : '') + (happy.known ? '' : ' (some prices unknown)') + '</p>';
    }
    var more = false;
    if (!cp) h += '<p class="cost-line cost-avg">Working out the average with misses…</p>';
    else if (cp.capped) { h += '<p class="cost-line cost-avg"><b>Very high</b> on average: ' + cappedText(cp) + '</p>'; more = true; }
    else if (happy.restart) {
      h += '<p class="cost-line cost-avg"><b>' + esc(cp.avg.unknown && cp.avg.div <= 1e-9 ? 'Not priced' : avgTxt(cp.avg.div)) + '</b> on average from a new base, following the steps, plus ' + basesTxt(cp.avg.bases) + (cp.avg.unknown ? ' (some prices unknown)' : '') + '</p>';
      more = true;
    } else if (avgShown(happy, cp)) {
      var stop = Math.round(cp.avg.stop * 10);
      h += '<p class="cost-line cost-avg"><b>' + esc(avgTxt(cp.avg.div)) + '</b> on average, following the steps' + (cp.avg.bases >= 1.5 ? ', and ' + basesTxt(cp.avg.bases) : '') +
        (happy.stopsAt !== null ? ', up to there' : cp.avg.stop >= 0.05 ? '; ' + (stop >= 10 ? 'nearly every craft stops early and needs your call' : 'about ' + Math.max(1, stop) + ' in 10 crafts stop early and need your call') : '') +
        (cp.avg.unknown ? ' (some prices unknown)' : '') + '</p>';
      more = true;
    }
    if (cp && cp.avg) {
      var sk = cp.avg.skipped.filter(function (x) { return x.p >= 0.2 && !(K.st.skip && K.st.skip[x.f]); }).slice(0, 2);
      if (sk.length) {
        h += '<p class="cost-skip">Following the steps, ' + inTenEnd(sk[0].p, true) + ' without ' + modHTML(sk[0].name) +
          (sk[1] ? ', and ' + inTenEnd(sk[1].p, false) + ' without ' + modHTML(sk[1].name) : '') + ': when every fix is dear, the steps skip a target instead.</p>';
      }
    }
    if (sp.steps) h += '<p class="cost-spent">' + esc(spentLine(sp)) + '.</p>';
    if (more) {
      h += '<details class="cost-more"' + (app.ui.costMore ? ' open' : '') + '><summary>What drives the average</summary>' +
        (cp.risk ? '<p>' + esc(riskText(cp.risk, K.n0)) + '</p>' : '') +
        '<p>Every tier counts as equally likely, and the average assumes you follow the steps after a miss. ' + cap1(baseWord()[1]) + ' are bought on trade and aren’t priced.' +
        (cp.cut ? ' This item has so many possible outcomes that the average is rougher than usual.' : '') + '</p></details>';
    }
    return h;
  }
  /* One choice's figures: what it still costs to finish, and its price now. x is its E.choiceCosts entry, or null while
     the average is worked out. */
  function runeTxt() { var v = E.price('Astrid\'s Creativity', app.league); return 'the rune: ' + (v === null ? 'price unknown' : fmt(v)); }
  function choiceCell(ch, x) {
    var fin, sub;
    if (!x) {
      fin = '… to finish';
      var mc = ch.op && ch.op.mats.length ? E.matsCost(ch.op.mats.filter(function (m) { return !m.opt; }), app.league) : null;
      sub = ch.kind === 'restart' ? '+ a ' + baseWord()[0] : ch.kind === 'skip' ? 'free' : ch.kind === 'astrid' ? runeTxt()
        : mc ? tryTxt(mc.sum, mc.known) : 'free';
    } else if (!isFinite(x.finish)) { fin = x.loop ? '<b>Can’t finish</b>' : '<b>Very high</b>'; sub = x.loop ? 'the steps loop from there' : '200+ ' + baseWord()[1]; }
    else {
      fin = x.sure || x.finish > 1e-9 ? '<b>' + esc(avgTxt(x.finish)) + '</b> ' + (x.stop >= 0.5 ? 'until it stops again' : 'to finish') : '<b>Not priced</b>';
      sub = x.kind === 'restart' ? '+ ' + basesTxt(x.bases) : x.kind === 'astrid' ? runeTxt()
        : x.now > 0 || !x.known ? tryTxt(x.now, x.known) : 'free';
      if (!x.sure && x.finish > 1e-9 && sub.indexOf('unknown') < 0) sub += ' (some prices unknown)';
      // a cheaper figure that often drops a target says so
      if (x.kind !== 'skip' && x.lose >= 0.2 && x.loseName) sub += ' · ' + inTenWithout(x.lose) + ' ' + x.loseName;
    }
    return '<span class="ofin">' + fin + '</span><span class="otry">' + esc(sub) + '</span>';
  }
  /* At most one line under the choices: a cheaper way to keep every target than the suggested one, or what keeping
     the target costs over skipping it. */
  /* Choices that end with every target (rarely without one: a new base often ends up skipping one), finite, no stop. */
  function keepAll(cc) {
    return cc.filter(function (x) { return x.keeps && (x.lose || 0) < 0.05 && isFinite(x.finish) && x.stop < 0.5; }).sort(function (a, b) { return a.finish - b.finish; });
  }
  function cheaperThanSuggested(cc, rec) {
    if (!cc || cc.some(function (x) { return !x.sure; })) return null;   // with prices missing the figures don't compare
    var keep = keepAll(cc);
    var sug = rec ? cc.find(function (x) { return x.key === rec; }) : null;
    if (!sug || keep.indexOf(sug) < 0 || !keep[0] || keep[0] === sug) return null;
    // a choice that needs more magic bases (never priced) has to be clearly cheaper
    var margin = keep[0].bases > sug.bases + 0.5 ? 0.8 : 0.95;
    return keep[0].finish < margin * sug.finish ? { best: keep[0], sug: sug } : null;
  }
  function costHint(cc, rec) {
    if (!cc || cc.some(function (x) { return !x.sure; })) return '';
    var keep = keepAll(cc);
    var ch = cheaperThanSuggested(cc, rec);
    if (ch) {
      return esc(ch.best.label) + ' averages less from here: ' + esc(avgTxt(ch.best.finish)) + ' to finish, against ' + esc(avgTxt(ch.sug.finish)) + ' for the suggested choice.';
    }
    var skip = cc.find(function (x) { return x.kind === 'skip'; });
    if (skip && keep[0] && keep[0].finish - skip.finish >= Math.max(5, skip.finish)) {
      return 'Keeping ' + modHTML(skip.label.replace(/^Skip /, '')) + ' costs about ' + esc(est(keep[0].finish - skip.finish)) + ' more than skipping it, on average.';
    }
    return '';
  }
  function recOf(step) { return step.kind === 'fixMagic' ? 'restart' : step.recommended || null; }
  /* The cost figures for the open craft, from the plan already drawn: cheap parts now, the average if it's ready. */
  function costState(c, design, steps, stage, buy) {
    var now = steps[0];
    // with a purchase pending, the plan's steps are numbered after it, and the shopping list starts with it
    var K = { design: design, steps: steps, st: c.planSt, n0: SETUP + doneCount(c) + 1 + (buy ? 1 : 0), done: now.kind === 'done', open: !!app.ui.shop, px: !!app.ui.shopPx, spent: spentSoFar(c), happy: E.planCost(design, steps), cp: null, cc: null, choices: null, buy: buy ? buyInfo(c) : null };
    if (K.done) return K;
    if (K.open && K.px) K.cp = E.costPlan(design, c.planSt, { steps: steps, quick: true });   // the average only shows in the open box, with prices
    K.choices = !stage && !buy ? E.choicesOf(now) : null;
    if (K.choices) K.cc = E.choiceCosts(design, c.planSt, now, { quick: true });
    return K;
  }
  function costReady(K) { return K.done || ((!(K.open && K.px) || !!K.cp) && (!K.choices || !!K.cc)); }
  /* Work the average out a slice at a time (the page stays responsive), then patch the figures in. */
  function scheduleCost(c, K) {
    var tok = app.ui.costTok, st = clone(K.st);
    function run() {
      if (tok !== app.ui.costTok || cur() !== c || app.view !== 'plan') return;
      if (K.open && K.px && !K.cp) K.cp = E.costPlan(K.design, st, { steps: K.steps, budget: 12 });
      if ((K.cp || !(K.open && K.px)) && K.choices && !K.cc) K.cc = E.choiceCosts(K.design, st, K.steps[0], { budget: 12 });
      if (!costReady(K)) { app.ui.costTimer = setTimeout(run, 0); return; }
      patchCost(K);
    }
    app.ui.costTimer = setTimeout(run, 0);
  }
  /* Text only: never replaces a button, so focus, scroll and a click in progress are safe. */
  function patchCost(K) {
    var body = $('p-cost-body');
    if (body) { if (!K.drawnCp) body.innerHTML = costBody(K); body.setAttribute('aria-busy', 'false'); }
    if (K.choices && K.cc) {
      K.choices.forEach(function (ch, i) {
        var el = document.querySelector('#p-steps .oc[data-ck="' + ch.key + '"]');
        if (el) el.innerHTML = choiceCell(ch, K.cc[i]);
      });
      var hint = $('p-hint');
      if (hint) { var t = costHint(K.cc, recOf(K.steps[0])); hint.innerHTML = t; hint.hidden = !t; }
      var note = $('p-note');
      if (note && cheaperThanSuggested(K.cc, recOf(K.steps[0]))) note.hidden = true;
    }
    var sa = $('shop-avg');
    if (sa) sa.innerHTML = shopTotal(shopData(K));
  }
  /* ---------- buying the item Suggest filled in ----------
     After Suggest the item card shows what to look for, but nothing is bought yet: step 3 says what to buy, lets you set
     the tiers you actually got, and "Bought it" records it (a magic base counts in spent so far). */
  function buying(c) { return !!c.bu && !!c.st && (c.st.rarity === 'magic' || c.st.rarity === 'rare'); }
  function buyIlvl(c) {
    var b = E.nextStep(designOf(c), blankSt(c.st && c.st.skip));
    return b.kind === 'base' && b.spec ? specOf(b.spec, 'Item level') : flat(c) ? '' : c.ilvl + '+';
  }
  /* A jewel's mods roll at any item level, so none is named to buy one. */
  function flat(c) { return !!catOf(c).flat; }
  function lvTxt(il, before) { return il ? before + 'item level ' + il : ''; }
  /* The official trade site, searching for what's described. It opens in a new tab. */
  function tradeLink(o, label, cls) {
    var r = E.tradeSearch(Object.assign({ league: app.league }, o));
    return '<a class="btn ' + (cls || 'small') + ' trade" href="' + esc(r.url) + '" target="_blank" rel="noopener noreferrer" title="Opens a search on pathofexile.com, prices from the league you picked at the top">' + ico('u-search') + esc(label) + '<span class="vh"> (opens the trade site in a new tab)</span></a>' +
      (r.left.length ? '<small class="trade-left">The site has no filter for ' + esc(listAnd(r.left)) + ', so check that one yourself.</small>' : '');
  }
  function realMis(mods) { return mods.filter(function (m) { return m.mi !== null && m.mi !== undefined; }).map(function (m) { return m.mi; }); }
  /* A finished item with every target, for its price: from the Design, and when the craft is done. */
  function tradeDone(c, label, cls) {
    var skip = (c.st && c.st.skip) || {};
    var mis = c.targets[0].concat(c.targets[1]).filter(function (t) { return t && !skip[famOf(t.mi)]; }).map(function (t) { return t.mi; });
    return mis.length ? tradeLink({ base: c.base, rarity: 'nonunique', mis: mis, listed: true }, label, cls) : '';
  }
  function buyModName(m, cat) {
    if (m.pseudo) return 'Any ' + SIDE[m.s] + (m.pseudo === 'any' ? ' (junk for the crafted mod to delete)' : '');
    var tl = tierLab(cat, m.mi);
    return E.famName(famOf(m.mi)) + (tl.charAt(0) === 'T' ? ' ' + tl + (m.est ? ' or better' : '') : m.crafted ? ' (from an essence)' : '');
  }
  function buyInfo(c) {
    var cat = catOf(c), side = function (s) { var ms = c.st.mods.filter(function (m) { return m.s === s; }); return ms.length ? listAnd(ms.map(function (m) { return buyModName(m, cat); })) : 'anything'; };
    return { rar: c.st.rarity, ilvl: buyIlvl(c), pre: side(0), suf: side(1) };
  }
  function buyTitle(c) { return 'Buy a ' + c.st.rarity + ' ' + E.buyName(c.base); }
  function buyCard(c, n) {
    var cat = catOf(c), rar = c.st.rarity;
    var h = '<div class="card buy-card"><div class="card-k"><span class="eyebrow">Now · step ' + n + ' · Base</span></div>';
    h += '<h3 tabindex="-1">Buy a <span class="rar-' + rar + '">' + rar + '</span> ' + esc(E.buyName(c.base)) + '</h3>';
    h += '<p class="how">Look for one on trade' + esc(lvTxt(buyIlvl(c), ' at ')) + ' with these mods. They’re what Suggest put on your item, and a higher tier is just as good.' + (E.limits(designOf(c)).tree.length ? ' Only the Genesis Tree puts them on ' + esc(slotNoun2(c.cls)) + ', so it can also be one you grew.' : '') + '</p>';
    h += '<ul class="buy-mods">' + c.st.mods.map(function (m) {
      if (m.pseudo || m.mi === null || m.mi === undefined) return '<li><span>' + esc(buyModName(m, cat)) + '</span></li>';
      var opts = E.tierOptions(cat, famOf(m.mi)).filter(function (o) { return o.kind === 'roll' || o.kind === 'tree'; });
      var name = modHTML(E.famName(famOf(m.mi)));
      if (!opts.length || !opts.some(function (o) { return o.mi === m.mi; })) return '<li><span>' + name + (m.crafted ? ' <span class="muted">(from an essence)</span>' : '') + '</span></li>';
      return '<li><span>' + name + '</span><label class="buy-tier"><span class="vh">Tier of ' + esc(E.famName(famOf(m.mi))) + ' you bought</span><select data-act="buy-tier" data-id="' + esc(m.id) + '">' +
        opts.map(function (o) { return '<option value="' + o.mi + '"' + (o.mi === m.mi ? ' selected' : '') + '>' + esc(o.label + (o.mi === m.mi && m.est ? ' or better' : '')) + '</option>'; }).join('') + '</select></label></li>';
    }).join('') + '</ul>';
    h += '<p class="trade-row">' + tradeLink({ base: c.base, rarity: rar, ilvl: parseInt(buyIlvl(c), 10) || 0, mis: realMis(c.st.mods) }, 'Search on trade') + '</p>';
    h += '<p class="note">Bought one with different tiers? Set them above before you press Bought it, and the steps follow. Different mods? Change them on your item.</p>';
    if (E.special(c.base).ring) h += '<p class="note">A magic Grasping Mail can be hard to find: guides say the Grasping Orchid gives them rare and unidentified. If you end up with a rare, start again from step 1 and pick Rare.</p>';
    h += '<p class="q">When you have it</p><div class="outs"><button type="button" class="out first" data-act="buy-done">Bought it</button>' +
      '<button type="button" class="out other" data-act="buy-roll">I’ll make it myself instead</button></div>';
    return h + '</div>';
  }
  function buyDone() {
    var c = cur();
    if (!buying(c)) return;
    var cat = catOf(c), st = clone(c.st);
    st.mods.forEach(function (m) { delete m.est; });   // what you bought is what's on it now
    var got = st.mods.map(function (m) { return buyModName(m, cat); });
    pushHist(c, withSpend({ t: buyTitle(c), o: 'Bought it' + (got.length ? ': ' + got.join(', ') : ''), buy: 1 }, { sp: [], b: st.rarity === 'magic' ? 1 : 0 }));
    c.bu = false; c.st = st; c.planSt = clone(st); c.su = 3; c.stale = false;
    app.ui.optFor = null; app.ui.open = {}; app.ui.confirmReset = false;
    touch(c); renderPlan();
  }
  function buyRoll() {
    var c = cur();
    if (manualEdit(c, function () { c.st = { rarity: 'none', mods: [], done: {}, skip: (c.st && c.st.skip) || {} }; c.bu = false; }, 'Making it myself')) {
      toast('The steps now start from a normal base and roll the magic one.');
    }
  }
  function buyTier(id, mi) {
    var c = cur(), m = c.st && c.st.mods.find(function (x) { return x.id === id; });
    if (!m || isNaN(mi)) return;
    manualEdit(c, function () { m.mi = mi; delete m.est; }, E.famName(famOf(mi)) + ' ' + tierLab(catOf(c), mi));
  }
  /* The button in the steps toolbar that opens the cost box (cost, spent so far and the shopping list). */
  function costBtn(K) {
    return '<button type="button" class="btn small quiet" data-act="shop" aria-expanded="' + !!app.ui.shop + '" aria-controls="p-cost">' + ico('u-list') + (K.done ? 'Cost' : 'Shopping list') + '</button>';
  }
  /* The cost box, drawn only while it's open, so the steps start with step 1 and no figures. */
  /* The box opens as a clean checklist; "Show prices" adds the cost lines (if every roll lands, the average, spent so
     far) and a price on each item. */
  function costSection(K) {
    if (!K.open) return '';
    var h = '<section class="cost" id="p-cost" aria-labelledby="p-cost-h"><div class="cost-head"><h3 id="p-cost-h" class="eyebrow">' + (K.done ? 'Cost' : 'Shopping list') + '</h3>' +
      (K.done ? '' : '<label class="shop-px"><input type="checkbox" data-act="shop-prices"' + (K.px ? ' checked' : '') + '>Show prices</label>') + '</div>';
    if (K.done || K.px) h += '<div class="cost-body" id="p-cost-body" aria-busy="' + !costReady(K) + '">' + costBody(K) + '</div>';
    K.drawnCp = !!K.cp || K.done;   // patchCost leaves a body that already has its average alone
    h += K.done ? '<div class="shop-foot"><button type="button" class="btn small quiet" data-act="shop-close">Close</button></div>' : shopPanel(shopData(K));
    return h + '</section>';
  }
  /* The spent line and, on a step with choices, what each one still costs. */
  function choicesSpent(K) {
    var sp = K.spent;
    return '<p class="spent">' + (sp.steps ? esc(spentLine(sp)) + '. That’s gone whichever you choose, so compare what each choice still costs.' : 'Compare what each choice still costs to finish.') + '</p>';
  }
  function choicesFoot(K, step) {
    var t = costHint(K.cc, recOf(step));
    return '<p class="cmp-note" id="p-hint"' + (t ? '' : ' hidden') + '>' + t + '</p>' +
      '<p class="fine">To finish: what’s left to spend from here on average, following the steps after this choice.</p>';
  }

  /* ---------- the shopping list ---------- */
  function shopData(K) {
    var restart = K.happy.restart;
    var st0 = restart ? blankSt() : K.st, steps0 = restart ? E.plan(K.design, st0) : K.steps;
    return { K: K, restart: restart, sl: E.shoppingList(K.design, st0, steps0), happy: restart ? E.planCost(K.design, steps0) : K.happy, n0: K.n0 + (restart ? 1 : 0),
      buy: restart ? null : K.buy };
  }
  function specOf(base, k) { var r = (base || []).find(function (x) { return x.k === k; }); return r ? r.v : ''; }
  function shopTotal(D) {
    var cp = D.K.cp;
    if (D.happy.stopsAt === 0) return 'The next step is your call: each choice on it says what it still costs to finish.';
    var sum = sumTxt(D.happy.div, D.happy.known);
    return (sum === 'not priced' ? 'Not priced' : 'About <b>' + esc(est(D.happy.div)) + '</b>') + ' if every roll lands' + (D.sl.base || D.buy ? ', plus the base' : '') + (D.happy.stopsAt !== null ? ', up to your call' : '') +
      (D.happy.known ? '' : ' (some prices unknown)') +
      (!cp ? ' · working out the average with misses…' : cp.capped ? ' · very high on average (' + cappedText(cp) + ').'
        : avgShown(D.K.happy, cp) ? ' · <b>' + esc(avgTxt(cp.avg.div)) + '</b> on average with misses' + (cp.avg.bases >= 1.5 ? ', and ' + basesTxt(cp.avg.bases) : '') + (cp.avg.unknown ? ' (some prices unknown)' : '') + '.' : '.');
  }
  function shopRowName(r) { return r.n + (r.approx ? ' (the Anvil shows the exact amount)' : ''); }
  /* What optional items are for, in the repair kit. */
  var OPT_NOTE = { trans: 'to roll the base yourself', gtrans: 'to roll the base yourself', ptrans: 'to roll the base yourself', aug: 'to roll the base yourself', gaug: 'to roll the base yourself', divine: 'rerolls low values at the end', artificer: 'adds sockets for runes', o_gr_ex: 'two slams at once', o_cat_ex: 'favours one type of mod, with catalyst quality on the item', bauble: 'quality at the end, priced for one' };
  function listOr(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' or ' + a[a.length - 1]; }
  /* The list in two groups: essentials the steps use every time, and the repair kit (what a miss calls for, and the
     optional extras), plus misses that aren't items. Each item has a key for its tick box. */
  function shopGroups(D) {
    var sl = D.sl, ess = [], repair = [], notes = [], seen = {}, byK = {};
    sl.rows.forEach(function (r) {
      seen[r.k] = 1;
      ess.push({ key: 'e:' + r.k, n: shopRowName(r), q: r.q, total: r.total, note: r.chance ? 'Step ' + (D.n0 + r.chance.i) + ' is ' + E.oddsLabel(r.chance.p) + ' a try: bring spares' : '' });
    });
    sl.misses.forEach(function (m) {
      var step = D.n0 + m.i;
      if (m.type !== 'fix') { notes.push('If step ' + step + ' misses, ' + (m.type === 'restart' ? 'the steps start again from a new ' + baseWord()[0] + '.' : 'the steps skip ' + m.what + '.')); return; }
      (m.mats || []).forEach(function (x) {
        if (seen[x.k]) return;
        var it = byK[x.k];
        if (!it) { it = byK[x.k] = { key: 'r:' + x.k, k: x.k, n: x.n, q: x.q || 1, steps: [] }; repair.push(it); }
        if (it.steps.indexOf(step) < 0) it.steps.push(step);
      });
    });
    repair.forEach(function (it) { var v = E.price(it.k, app.league); it.total = v === null ? null : v * it.q; it.note = 'If step ' + listOr(it.steps.map(String)) + ' misses'; });
    sl.optional.forEach(function (o) {
      if (seen[o.k] || byK[o.k]) return;
      byK[o.k] = 1;
      repair.push({ key: 'r:' + o.k, n: o.n, q: 1, total: o.each, note: 'Optional' + (OPT_NOTE[o.k] ? ': ' + OPT_NOTE[o.k] : / Catalyst$/.test(o.k) ? ': quality that raises mods of its type, priced for one' : '') });
    });
    var base = null;
    if (sl.base && specOf(sl.base, 'From the tree')) base = { key: 'base', n: specOf(sl.base, 'Base') + ' from the Genesis Tree' + lvTxt(specOf(sl.base, 'Item level'), ', '), note: 'With ' + specOf(sl.base, 'From the tree') };
    else if (sl.base) base = { key: 'base', n: 'Magic ' + specOf(sl.base, 'Base') + lvTxt(specOf(sl.base, 'Item level'), ', '), note: 'Prefix: ' + specOf(sl.base, 'Prefix') + ' · Suffix: ' + specOf(sl.base, 'Suffix') };
    else if (D.buy) base = { key: 'base', n: RAR[D.buy.rar] + ' ' + E.buyName(D.K.design.base) + lvTxt(D.buy.ilvl, ', '), note: 'Prefix: ' + D.buy.pre + ' · Suffix: ' + D.buy.suf };
    return { base: base, ess: ess, repair: repair, notes: notes };
  }
  function shopRow(it, px, got) {
    return '<li class="shop-row"><label><input type="checkbox" data-act="shop-chk" data-chk="' + esc(it.key) + '"' + (got[it.key] ? ' checked' : '') + '>' +
      '<span class="sn">' + (it.q ? it.q + ' × ' : '') + esc(it.n) + (it.note ? '<small>' + esc(it.note) + '</small>' : '') + '</span>' +
      (px && it.key !== 'base' ? '<span class="sp">' + esc(it.total === null || it.total === undefined ? 'price unknown' : fmt(it.total)) + '</span>' : '') + '</label></li>';
  }
  function shopPanel(D) {
    var px = !!D.K.px, got = cur().got || {}, G = shopGroups(D);
    var h = '<div class="shop" id="shop">';
    if (D.restart) h += '<p class="sm">The steps start again from a new base, so this list is for a fresh start.</p>';
    if (G.base) {
      h += '<div class="shop-grp"><h4>The base <span class="tag">Trade</span></h4><ul class="shop-list">' + shopRow(G.base, px, got) + '</ul>' +
        (px ? '<p class="sm">Bases aren’t priced here.</p>' : '') + '</div>';
    }
    if (G.ess.length) {
      h += '<div class="shop-grp"><h4>Essentials <span class="tag tag-common">Common</span>' + (px ? '<span class="gsum">' + esc(sumTxt(D.happy.div, D.happy.known)) + (D.happy.stopsAt !== null ? ', up to your call' : '') + '</span>' : '') + '</h4>' +
        '<p class="sm">What the steps use, start to finish.</p><ul class="shop-list">' + G.ess.map(function (it) { return shopRow(it, px, got); }).join('') + '</ul></div>';
    }
    if (G.repair.length || G.notes.length) {
      h += '<div class="shop-grp"><h4>Repair kit <span class="tag tag-adv">Advanced</span></h4>' +
        '<p class="sm">Only if a roll misses, or to polish the result. Buy them as you need them.</p>' +
        (G.repair.length ? '<ul class="shop-list">' + G.repair.map(function (it) { return shopRow(it, px, got); }).join('') + '</ul>' : '') +
        G.notes.map(function (t) { return '<p class="sm">' + esc(t) + '</p>'; }).join('') + '</div>';
    }
    if (!G.base && !G.ess.length && !G.repair.length) h += '<p class="sm">Nothing to buy until you choose how to go on: each choice on the current step says what it needs.</p>';
    if (px) h += '<p class="sm">' + LG_NAME[app.league] + ' prices, ' + esc(PRICES.date + priceAge()) + '. ' + (priceDays() > 13 ? '<b>They may have moved since: check before a big buy.</b> ' : '') + 'Rough' + (app.league === 'std' ? ', and most items have no price there' : '') + '.</p><p class="shop-tot" id="shop-avg">' + shopTotal(D) + '</p>';
    var ticked = Object.keys(got).length;
    h += '<div class="shop-foot"><button type="button" class="btn small" data-act="shop-copy">' + ico('u-copy') + 'Copy list</button>' +
      (ticked ? '<button type="button" class="btn small quiet" data-act="shop-untick">Untick all</button>' : '') +
      '<button type="button" class="btn small quiet" data-act="shop-close">Close</button></div>';
    return h + '</div>';
  }
  /* The shopping list as plain text, worked out in full (it runs on a click). */
  function shopText(c) {
    var design = designOf(c), steps = E.plan(design, c.planSt), px = !!app.ui.shopPx;
    var buy = steps[0].kind !== 'done' && !setupStage(c) && buying(c);
    var K = { design: design, steps: steps, st: c.planSt, n0: SETUP + doneCount(c) + 1 + (buy ? 1 : 0), px: px, happy: E.planCost(design, steps), cp: px ? E.costPlan(design, c.planSt, { steps: steps }) : null, buy: buy ? buyInfo(c) : null };
    var D = shopData(K), G = shopGroups(D), got = c.got || {}, L = [];
    var line = function (it) {
      return '- [' + (got[it.key] ? 'x' : ' ') + '] ' + (it.q ? it.q + ' × ' : '') + it.n + (px && it.key !== 'base' ? ': ' + (it.total === null || it.total === undefined ? 'price unknown' : fmt(it.total)) : '') + (it.note ? ' (' + it.note + ')' : '');
    };
    L.push('Shopping list: ' + c.base + lvTxt(flat(c) ? '' : c.ilvl, ', ') + (px ? ' (' + LG_NAME[app.league] + ' prices, ' + PRICES.date + priceAge() + ', poe.ninja; rough)' : ''));
    if (D.restart) L.push('The steps start again from a new base, so this list is for a fresh start.');
    if (G.base) L.push('', 'The base (buy it on trade' + (px ? ', not priced here' : '') + '):', line(G.base));
    if (G.ess.length) {
      L.push('', 'Essentials, what the steps use' + (px ? ' (' + sumTxt(D.happy.div, D.happy.known) + ' if every roll lands' + (D.happy.stopsAt !== null ? ', up to the step where I choose how to go on' : '') + ')' : '') + ':');
      G.ess.forEach(function (it) { L.push(line(it)); });
    }
    if (G.repair.length || G.notes.length) {
      L.push('', 'Repair kit, only when a roll misses or to polish it (buy as needed):');
      G.repair.forEach(function (it) { L.push(line(it)); });
      G.notes.forEach(function (t) { L.push('- ' + t); });
    }
    var cp = K.cp;
    if (px && cp) {
      if (D.happy.stopsAt === 0) L.push('', 'The next step is my call: the app prices each choice on it.');
      else if (cp.capped) L.push('', 'On average, following the steps: very high (' + cappedText(cp) + ').');
      else if (avgShown(K.happy, cp)) {
        L.push('', 'On average, following the steps' + (D.happy.stopsAt !== null ? ' up to that choice' : '') + ': ' + aboutTxt(cp.avg.div) +
          (G.base || D.restart || cp.avg.bases >= 1.5 ? ', plus ' + basesTxt(cp.avg.bases) : '') + (cp.avg.unknown ? ' (some prices unknown)' : '') + '.');
      }
    }
    return L.join('\n');
  }

  function renderPlanSteps() {
    var c = cur();
    var el = $('p-steps');
    app.ui.costTok += 1; clearTimeout(app.ui.costTimer);   // a newer render: any average still being worked out is for an old one
    if (!targetCount(c)) {
      $('p-grid').classList.remove('started');
      el.innerHTML = '<div class="steps-head"><h2>Steps</h2></div><div class="empty-steps"><h3>Choose your targets first</h3><p>Add the mods you want on the Design screen, and the steps show up here.</p>' +
        '<button type="button" class="btn small" data-act="go-design">Go to Design</button></div>';
      updateTabStep(null);
      return;
    }
    $('p-grid').classList.add('started');
    var design = designOf(c);
    var steps = E.plan(design, c.planSt);
    app.steps = steps;
    var rows = histRows(c);
    var outs = doneCount(c);
    var n = SETUP + outs + 1;
    var now = steps[0];
    var left = steps.filter(function (s) { return s.kind !== 'done'; }).length;
    var stage = setupStage(c);
    // Suggest filled in an item to buy: buying it is the current step, and the plan follows it
    var buy = !stage && now.kind !== 'done' && buying(c);
    if (buy) left += 1;
    app.ui.nowKey2 = c.id + '|' + stage + '|' + n + (buy ? 'b' : '');
    var K = costState(c, design, steps, stage, buy);
    var meta = now.kind === 'done' ? 'All done' : stage === 1 ? 'Start with step 1: choose your starting item' : stage === 2 ? 'Step 2: fill in what’s on your item' : 'Step ' + n + ' · about ' + plural(left, 'step') + ' to go';
    var h = '<div class="steps-head"><div><h2>Steps</h2><p class="meta">' + meta + '</p></div><div class="steps-tools">' + costBtn(K) + copyBtn('small') +
      // On narrow screens the steps come first: a jump to the item card (step 2 has its own until the craft starts)
      (outs ? '<button type="button" class="btn small quiet to-item" data-act="to-item">Your item' + ico('u-chev') + '</button>' : '') +
      (c.hist.length ? '<button type="button" class="btn small" data-act="undo" title="Undo: ' + esc(undoLabel(c)) + '">' + ico('u-undo') + 'Undo</button>' : '') +
      (!c.hist.length ? '' : app.ui.confirmReset ? '<span class="muted" style="font-size:.9rem">Clear progress?</span><button type="button" class="btn small danger" data-act="reset-yes">Start over</button><button type="button" class="btn small quiet" data-act="reset-no">Keep</button>'
        : '<button type="button" class="btn small quiet" data-act="reset">Start over</button>') + '</div></div>';
    h += intelHTML(c);
    h += costSection(K);
    h += '<ol class="timeline">' + setupSteps(c, stage);
    var showFrom = app.ui.doneAll ? 0 : Math.max(0, rows.length - 3);
    if (showFrom > 0) h += '<li class="st"><span></span><button type="button" class="done-toggle" data-act="done-all">' + ico('u-chev') + 'Show ' + plural(showFrom, 'earlier step') + '</button></li>';
    rows.slice(showFrom).forEach(function (r) {
      if (r.gap) h += '<li class="st done edit"><div class="st-n" aria-hidden="true"><span>…</span></div><div class="st-b"><b>Earlier steps</b><span>' + plural(r.gap, 'step') + ' no longer kept in the history</span></div></li>';
      else if (r.e) h += '<li class="st done edit"><div class="st-n" aria-hidden="true"><span>✎</span></div><div class="st-b"><b>Edited the item</b><span>' + esc(editLabels(r.labels)) + '</span></div></li>';
      else h += '<li class="st done"><div class="st-n" aria-hidden="true"><span>' + r.n + '</span></div><div class="st-b"><b><span class="vh">Step ' + r.n + ': </span>' + esc(r.t) + '</b><span>' + esc(r.o || '') + '</span></div></li>';
    });
    // While a setup step is current, the plan's first step waits its turn like the others
    if (buy) h += '<li class="st now"><div class="st-n" aria-hidden="true"><span>' + n + '</span></div><div class="st-b">' + buyCard(c, n) + '</div></li>';
    else if (!stage) h += '<li class="st now"><div class="st-n" aria-hidden="true"><span>' + n + '</span></div><div class="st-b">' + renderNow(c, now, n, K) + '</div></li>';
    (stage || buy ? steps : steps.slice(1)).forEach(function (s, i) {
      var num = n + i + (stage ? 0 : 1);
      var open = !!app.ui.open[num];
      h += '<li class="st next"><div class="st-n" aria-hidden="true"><span>' + num + '</span></div><div class="st-b"><h4><span class="vh">Step ' + num + ': </span>' + esc(s.title) + '</h4>' +
        (s.how ? '<p class="sm' + (open ? ' open' : '') + '">' + esc(dash(s.how)) + '</p>' : '') +
        ((s.mats && s.mats.length) ? '<p class="ml">' + esc(s.mats.map(function (m) { return m.n; }).join(' · ')) + (s.odds && s.odds.p < 0.995 ? ' · ' + esc(E.oddsLabel(s.odds.p)) : '') + '</p>' : '') +
        (s.how && s.how.length > 100 ? '<button type="button" class="more" data-act="more" data-n="' + num + '">' + (open ? 'Less' : 'More') + '</button>' : '') + '</div></li>';
    });
    h += '</ol>';
    var lastS = steps[steps.length - 1];
    if (lastS && lastS.endsHere) h += '<p class="fine">If you start over, the plan begins again from a fresh base.</p>';
    h += '<p class="fine">Later steps assume each roll lands. When one doesn’t, tell the current step what happened and the rest re-plans.</p>';
    el.innerHTML = h;
    if (!costReady(K)) scheduleCost(c, K);
    updateTabStep(now.kind === 'done' ? '✓' : outs ? String(n) : null);
  }
  function copyBtn(cls) {
    return '<button type="button" class="btn quiet ' + cls + '" data-act="copy-craft" title="Copies this craft as text, to paste into a chat and ask about it">' + ico('u-copy') + 'Copy for a chat</button>';
  }
  function updateTabStep(t) {
    var b = $('tab-step');
    if (!t) { b.hidden = true; return; }
    b.hidden = false; b.textContent = t;
  }
  function renderPlan() {
    var k = focusKey(), c = cur();
    liveSt(c); renderPlanItem(); renderPlanSteps();
    restoreFocus(k);
    var prev = app.ui.nowKey;
    app.ui.nowKey = app.ui.nowKey2;
    if (prev && app.ui.nowKey && prev.split('|')[0] === c.id && prev !== app.ui.nowKey) revealNow();
  }
  /* Re-rendering replaces the buttons, so remember which one had focus and give it back afterwards. After a step's
     outcome, focus goes to the new current step instead, so a second Enter can't record the next one by mistake. */
  var FOCUS_ATTRS = ['data-v', 'data-s', 'data-id', 'data-k', 'data-f', 'data-n', 'data-chk'];
  var FOCUS_ALT = { reset: 'reset-yes', 'reset-no': 'reset', 'reset-yes': null, 'done-all': null, 'shop-close': 'shop', 'shop-untick': 'shop-copy' };
  function focusKey() {
    var a = document.activeElement;
    if (!a || !a.closest || !a.getAttribute) return null;
    var cont = a.closest('#p-item, #p-steps'), act = a.getAttribute('data-act');
    if (!cont || !act) return null;
    if (act === 'out') return { now: true };
    var k = { cont: cont.id, act: act, attrs: {} };
    FOCUS_ATTRS.forEach(function (n) { if (a.hasAttribute(n)) k.attrs[n] = a.getAttribute(n); });
    return k;
  }
  function restoreFocus(k) {
    if (!k) return;
    var el = null;
    var find = function (act) {
      return document.querySelector('#' + k.cont + ' [data-act="' + act + '"]' + Object.keys(k.attrs).map(function (n) { return '[' + n + '="' + k.attrs[n] + '"]'; }).join(''));
    };
    if (!k.now) {
      el = find(k.act);
      if (!el && FOCUS_ALT[k.act]) el = document.querySelector('#' + k.cont + ' [data-act="' + FOCUS_ALT[k.act] + '"]');
    }
    if (!el) el = document.querySelector('.st.now .card h3');
    if (el) { try { el.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  }
  /* After a recorded step, bring the new current step into view if it moved off screen (the setup steps fold up). */
  function revealNow() {
    var now = document.querySelector('.st.now');
    if (!now) return;
    var r = now.getBoundingClientRect();
    var bar = document.querySelector('.bar'), top = bar ? bar.getBoundingClientRect().bottom : 0;
    if (r.top < top + 4 || r.top > window.innerHeight * 0.7) now.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' });
  }

  /* ---------- plan actions ---------- */
  function blankSt(skip) { return { rarity: 'none', mods: [], done: {}, skip: skip || {} }; }
  /* The steps always follow the item: every change re-plans at once, so there's no out-of-date plan to reforge.
     planSt stays in the data (saves and undo snapshots use it) but always matches st. */
  function replan(c) {
    if (c.st) c.planSt = clone(c.st);
    c.stale = false;
  }
  function liveSt(c) {
    if (!c.st) c.st = blankSt();
    replan(c);
  }
  function entryLabel(x) { return x.e ? (x.o || 'your last change') : x.t; }
  function undoLabel(c) { var x = c.hist[c.hist.length - 1]; return x ? entryLabel(x) : ''; }
  /* Keep the history bounded: fold the oldest runs of hand edits first (a run's first entry keeps the item from
     before the run, so undo still lands on a real state), then drop the oldest entries. meta (the craft, or a copy
     of its counters when saving) counts the recorded steps dropped and keeps the item they started from, so step
     numbers and "Started from" don't change when old history goes. */
  function trimHist(h, max, meta) {
    while (h.length > max) {
      var i = -1;
      for (var k = 1; k < h.length - 10; k++) if (h[k].e && h[k - 1].e && h[k].as === undefined) { i = k; break; }
      if (i > 0) {
        if (h[i].o) h[i - 1] = Object.assign({}, h[i - 1], { o: (h[i - 1].o ? h[i - 1].o + ', ' : '') + h[i].o });
        h.splice(i, 1);
      } else {
        var x = h.shift();
        if (!x.e && meta) {
          // what the dropped step used stays counted in spent so far (hs), or as a step that can't be priced (x)
          if (!meta.hs) meta.hs = { sp: {}, b: 0, x: meta.hdrop || 0 };
          var src = meta.hist ? meta : meta.c, d = Array.isArray(x.sp) ? x : src ? derivedSpend(src, x) : null;   // an older entry: priced from its title
          if (d) { (d.sp || []).forEach(function (q) { meta.hs.sp[q[0]] = (meta.hs.sp[q[0]] || 0) + q[1]; }); meta.hs.b += d.b ? 1 : 0; } else meta.hs.x += 1;
          if (!meta.hdrop) meta.h0 = x.st || blankSt();
          meta.hdrop = (meta.hdrop || 0) + 1;
        }
      }
    }
    return h;
  }
  function pushHist(c, entry) {
    entry.st = clone(c.st); entry.ps = clone(c.planSt); entry.sl = false; entry.su = c.su | 0; entry.bu = !!c.bu;
    c.hist.push(entry);
    trimHist(c.hist, 60, c);
  }
  /* A change made by hand on the item: its own undo step, labelled for the Undo button and the timeline. */
  /* What an item change is judged by: the mods themselves, not their ids or the analysis fields renders add. */
  function stSig(st) {
    if (!st) return '';
    return JSON.stringify([st.rarity, st.mods.map(function (m) {
      return [m.s, m.mi === undefined ? null : m.mi, m.pseudo || '', m.mark || 'auto', !!m.crafted, !!m.desec, !!m.fract, m.for === undefined || m.for === null ? '' : m.for].join('|');
    }).sort(), Object.keys(st.skip || {}).filter(function (k) { return st.skip[k]; }).sort(), st.done || {}]);
  }
  function manualEdit(c, fn, label) {
    if (!c.st) c.st = blankSt();
    var before = { st: clone(c.st), ps: clone(c.planSt), su: c.su | 0, bu: !!c.bu }, sig = stSig(c.st) + '#' + before.su + '#' + before.bu;
    hideToast();
    fn();
    c.su = (c.su | 0) | 1;   // any change to the item answers step 1
    if (stSig(c.st) + '#' + c.su + '#' + !!c.bu === sig) { c.st = before.st; replan(c); renderPlan(); return false; }
    c.hist.push({ t: 'Edited the item', o: label || '', e: true, st: before.st, ps: before.ps, sl: false, su: before.su, bu: before.bu });
    trimHist(c.hist, 60, c);
    app.ui.confirmReset = false;
    replan(c);
    touch(c);
    renderPlan();
    return true;
  }
  /* A recorded outcome keeps what it used (price keys and counts, so it reprices with the league) and whether it was a
     magic base. [] means nothing was used; entries saved before this have no sp and are priced from their title. */
  function withSpend(e, sp) { e.sp = sp ? sp.sp : []; if (sp && sp.b) e.b = 1; return e; }
  function commit(c, stepTitle, label, newSt, sp) {
    pushHist(c, withSpend({ t: stepTitle, o: label }, sp));
    c.st = newSt; c.planSt = clone(newSt); c.stale = false; c.su = 3;
    app.ui.optFor = null; app.ui.open = {}; app.ui.confirmReset = false;
    touch(c);
    renderPlan();
  }
  function reduceMotion() { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; }
  function flashItem(msg) {
    var card = $('p-card');
    if (card) {
      card.classList.remove('flash'); void card.offsetWidth; card.classList.add('flash');
      card.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' });
    }
    if (msg) toast(msg);
  }
  function applyOutcome(i) {
    var c = cur();
    var step = app.steps && app.steps[0];
    if (!step) return;
    var opt = curOption(c, step);
    var outs = opt ? opt.outcomes : step.outcomes;
    var o = outs[i];
    if (!o) return;
    var title = step.title + (opt && !opt.skip && opt.key !== 'restart' ? ' · ' + opt.label : '');
    var sp = E.spendOf(step, opt, o);
    if (o.astrid) {
      pushHist(c, { t: 'Edited the item', o: 'Turned on Astrid’s Creativity', e: true, as: !!c.astrid });
      c.astrid = true; app.ui.confirmReset = false;
      replan(c); touch(c); renderPlan();
      toast('Astrid’s Creativity is on for this craft, so it can take a second crafted modifier. The steps now show how.', 6000);
      return;
    }
    if (o.edit) {
      pushHist(c, withSpend({ t: step.title, o: o.label }, sp));
      // "My base has other mods": a magic base starts blank, a ring or belt from the Genesis Tree has its tree mods already
      if (step.kind === 'base') c.st = { rarity: step.project.rarity || 'magic', mods: step.key === 'tree' ? clone(step.project.mods) : [], done: {}, skip: (c.st && c.st.skip) || {} };
      c.su = 3;
      replan(c);
      touch(c); renderPlan();
      flashItem(step.key === 'tree' ? 'Add the other mods it has. The steps update as you go.' : step.kind === 'base' ? 'Add the mods your base has. The steps update as you go.' : 'Fix your item to match. The steps update as you go.');
      return;
    }
    if (o.pick) {
      openPicker({
        mode: 'have', side: o.pick.s, flags: { desec: !!o.pick.desec, fract: !!o.pick.fract }, only: o.pick.only || null,
        title: 'What landed?', sub: 'Pick the ' + SIDE[o.pick.s] + ' that’s on the item now.',
        onPick: function (mod) {
          var st = c.planSt;
          if (o.pick.remove) st = E.apply(st, { type: 'remove', id: o.pick.remove });
          st = E.apply(st, { type: o.pick.rare ? 'rare' : 'add', mods: [mod] });
          commit(c, title, (o.label.replace(/…$/, '')) + ': ' + (mod.pseudo ? 'junk' : E.famName(famOf(mod.mi))), st, sp);
        }
      });
      return;
    }
    commit(c, title, o.label, E.apply(c.planSt, o.o), sp);
  }
  function undo() {
    var c = cur();
    var x = c.hist.pop();
    if (!x) return;
    c.st = x.st; c.planSt = x.ps;
    if (x.as !== undefined) c.astrid = x.as;
    if (x.se !== undefined) { c.serle = x.se; refit(c); }
    if (x.su !== undefined) c.su = x.su;
    c.bu = !!x.bu;
    replan(c);
    app.ui.optFor = null; app.ui.confirmReset = false;
    touch(c); renderPlan();
    toast('Undid “' + entryLabel(x) + '”.');
  }
  /* What a mod is because of how it got there: from an alloy or essence it's crafted, from a desecration (an Altered
     Collarbone too) desecrated, from a Bloodmark Fractured. */
  function flagKind(m, kind) {
    if (kind === 'alloy' || kind === 'essence') m.crafted = true;
    if ((kind === 'lich' || kind === 'other') && !m.crafted) m.desec = true;
    if (kind === 'blood') m.fract = true;
    return m;
  }
  function startCopy() {
    var c = cur(), cat = catOf(c);
    var mods = [];
    [0, 1].forEach(function (s) {
      c.targets[s].forEach(function (t) {
        if (!t) return;
        var m = { id: E.newId(), s: s, mi: t.mi, mark: 'auto' };
        flagKind(m, (E.tierOptions(cat, famOf(t.mi)).filter(function (x) { return x.mi === t.mi; })[0] || {}).kind);
        mods.push(m);
      });
    });
    var perSide = [0, 1].map(function (s) { return mods.filter(function (m) { return m.s === s; }).length; });
    var doIt = function () {
      c.st = { rarity: (perSide[0] > 1 || perSide[1] > 1) ? 'rare' : mods.length ? 'magic' : 'none', mods: mods, done: {}, skip: (c.st && c.st.skip) || {} };
      c.bu = false;   // an item you already have: nothing to buy
    };
    manualEdit(c, doIt, 'Copy targets in');
    toast('Copied your targets in. Press ✕ on any you don’t have, and add what else is on it.');
  }
  function startBlank() {
    var c = cur();
    if (manualEdit(c, function () { c.st = { rarity: 'none', mods: [], done: {}, skip: (c.st && c.st.skip) || {} }; c.bu = false; }, 'Clear item')) toast('Cleared the item. Undo brings it back.');
  }
  function listAnd(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
  /* Fill the item with what's worth having on a bought base of the chosen rarity, as the plan sees it. */
  function suggestItem() {
    var c = cur();
    var rar = c.st && c.st.rarity;
    if (rar !== 'magic' && rar !== 'rare') { toast('Choose Magic' + (magicOnly(c) ? '' : ' or Rare') + ' first, then Suggest fills in what to look for.'); return; }
    var design = designOf(c);
    var mods = E.suggest(design, rar, c.st.skip);
    if (!mods && rar === 'magic' && E.limits(design).tree.length) { toast('The Genesis Tree’s mods come on a finished ' + CLS[c.cls].n.toLowerCase() + ', not a magic one. Choose Rare, then Suggest.', 6000); return; }
    if (!mods && !targetCount(c)) { toast('Nothing to suggest yet. Add your targets on the Design screen first.'); return; }
    if (!mods || !mods.length) { toast('Nothing to look for on a ' + rar + ' one: the steps add these targets themselves.'); return; }
    manualEdit(c, function () { c.st.mods = mods; c.su = (c.su | 0) | 3; c.bu = true; }, 'Suggest');
    var parts = mods.map(function (m) {
      return m.pseudo ? 'any ' + SIDE[m.s] + ' (junk for the crafted mod to delete)' : E.famName(famOf(m.mi)) + (m.crafted ? ' (from an essence)' : '');
    });
    var msg = E.limits(design).tree.length ? 'Suggested ' + slotNoun2(c.cls) + ' from the Genesis Tree with ' + listAnd(parts) + '.'
      : rar === 'magic' ? 'Suggested a magic base with ' + (parts.length ? listAnd(parts) : 'no mods') + '.'
      : 'Suggested the item as the plan has it right after it turns rare: ' + listAnd(parts) + '.';
    if (rar === 'magic') {
      var next = E.nextStep(design, { rarity: 'magic', mods: clone(mods), done: {}, skip: c.st.skip || {} });
      [0, 1].forEach(function (s) {
        if (!capsOf(c)[s] || mods.some(function (m) { return m.s === s; })) return;
        if (next.kind === 'essence' && next.project.mods[0].s === s) {
          var en = next.mats[0].n;
          msg += ' No ' + SIDE[s] + ' needed: ' + (/^[aeiou]/i.test(en) ? 'an ' : 'a ') + en + ' adds ' + E.famName(famOf(next.project.mods[0].mi)) + ' when it turns rare.';
        }
      });
      if (mods.some(function (m) { return !m.pseudo; })) msg += ' The rarest targets go on the base, since they’re the hardest to add later.';
    }
    toast(msg, 8000);
  }
  function setRarity(v) {
    var c = cur();
    if (!RAR[v] || rarities(c).indexOf(v) < 0) return;
    var had = c.st ? c.st.mods.slice() : [];
    var changed = manualEdit(c, function () {
      if (c.st.rarity !== v) c.bu = false;   // a different kind of item than the one Suggest filled in
      c.st.rarity = v;
      if (v === 'none') c.st.mods = [];
      if (v === 'magic') {
        [0, 1].forEach(function (s) {
          var side = c.st.mods.filter(function (m) { return m.s === s; });
          if (side.length > 1) {
            var keep = side[0];
            c.st.mods = c.st.mods.filter(function (m) { return m.s !== s || m === keep; });
          }
        });
      }
    }, RAR[v]);
    var gone = changed ? had.filter(function (m) { return c.st.mods.indexOf(m) < 0 && !c.st.mods.some(function (x) { return x.id === m.id; }); }) : [];
    if (gone.length) toast((v === 'none' ? 'A normal item has no mods, so ' : 'A magic item holds one prefix and one suffix, so ') + listAnd(gone.map(modName)) +
      (gone.length > 1 ? ' were' : ' was') + ' taken off. Undo puts ' + (gone.length > 1 ? 'them' : 'it') + ' back.', 6000);
  }
  function findMod(c, id) { return c.st && c.st.mods.find(function (m) { return m.id === id; }); }
  function addHave(s, f) {
    var c = cur();
    if (!c.st) c.st = blankSt();
    openPicker({
      mode: 'have', side: s, prefer: f, flags: {}, title: 'What’s on your item?', sub: 'Pick the ' + SIDE[s] + ' your item has.',
      onPick: function (mod) {
        manualEdit(c, function () {
          c.st.mods.push(mod);
          var per = [0, 1].map(function (x) { return c.st.mods.filter(function (m) { return m.s === x; }).length; });
          if (c.st.rarity === 'none') c.st.rarity = 'magic';
          if (c.st.rarity === 'magic' && (per[0] > 1 || per[1] > 1)) { c.st.rarity = 'rare'; toast('Marked as rare: magic items hold one prefix and one suffix.'); }
        }, 'Added ' + modName(mod));
      }
    });
  }
  function editHave(id) {
    var c = cur();
    var m = findMod(c, id);
    if (!m) return;
    openPicker({
      mode: 'have', side: m.s, current: m.mi, flags: { desec: !!m.desec, crafted: !!m.crafted, fract: !!m.fract },
      title: 'Change this ' + SIDE[m.s], sub: 'Pick what the item really has.', editing: m.id,
      onPick: function (mod) {
        manualEdit(c, function () {
          var i = c.st.mods.findIndex(function (x) { return x.id === id; });
          if (i > -1) { mod.id = id; c.st.mods[i] = mod; }
        }, 'Changed ' + modName(m) + ' to ' + modName(mod));
      }
    });
  }

  /* ---------- picker ---------- */
  function openPicker(p) {
    var c = cur();
    hideToast();
    p.q = ''; p.cat = 'All'; p.open = null; p.ret = document.activeElement;
    p.flags = p.flags || {};
    app.pk = p;
    var el = $('picker');
    el.hidden = false;
    var cat = catOf(c);
    var side = p.side;
    var cats = ['All'];
    cat.sides[side].forEach(function (F) { if (cats.indexOf(F.c) < 0) cats.push(F.c); });
    var title = p.title || 'Choose a ' + SIDE[side];
    var sub = p.sub || (esc(c.base) + ' · item level ' + c.ilvl);
    el.innerHTML = '<div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="pk-t">' +
      '<div class="pk-head"><div><h2 id="pk-t">' + esc(title) + '</h2><p>' + sub + ' · ' + plural(cat.sides[side].length, SIDE[side], SIDE[side] + 'es') + ' on this base</p></div>' +
      '<button type="button" class="x" data-act="pk-close" aria-label="Close">' + ico('u-x') + '</button></div>' +
      '<div class="pk-tools"><input id="pk-q" type="search" placeholder="Search ' + SIDE[side] + 'es, e.g. life, cold" autocomplete="off" spellcheck="false" aria-label="Search mods">' +
      '<div class="pk-cats" role="group" aria-label="Category">' + cats.map(function (k) { return '<button type="button" class="chip" data-act="pk-cat" data-c="' + esc(k) + '" aria-pressed="' + (k === 'All') + '">' + esc(k) + '</button>'; }).join('') + '</div></div>' +
      '<div class="pk-list" id="pk-list"></div>' +
      (p.mode === 'have' ? '<div class="pk-foot"><label><input type="checkbox" id="pk-fr"' + (p.flags.fract ? ' checked' : '') + '> Fractured</label><label><input type="checkbox" id="pk-de"' + (p.flags.desec ? ' checked' : '') + '> Desecrated</label><label><input type="checkbox" id="pk-cr"' + (p.flags.crafted ? ' checked' : '') + '> Crafted (essence or alloy)</label><button type="button" class="btn small quiet sp" data-act="pk-close">Cancel</button></div>'
        : '<div class="pk-foot"><span class="fine">Picks the best tier. Lower it in the box if a lesser roll will do.</span><button type="button" class="btn small quiet sp" data-act="pk-close">Cancel</button></div>') +
      '</div>';
    renderPickList();
    var q = $('pk-q');
    q.addEventListener('input', function () { app.pk.q = q.value; renderPickList(); });
    setTimeout(function () { if (!window.matchMedia('(pointer: coarse)').matches) q.focus(); else el.querySelector('.x').focus(); }, 0);
  }
  function closePicker() {
    var p = app.pk;
    app.pk = null;
    var el = $('picker');
    el.hidden = true; el.innerHTML = '';
    if (p && p.ret && document.body.contains(p.ret)) { try { p.ret.focus(); } catch (e) { /* ignore */ } }
  }
  function pickUsed(F) {
    var c = cur(), p = app.pk;
    if (p.mode === 'design') {
      return c.targets[p.side].some(function (t, i) { return t && i !== p.i && famOf(t.mi) === F.f; });
    }
    return !!(c.st && c.st.mods.some(function (m) { return m.id !== p.editing && m.mi !== null && m.mi !== undefined && famOf(m.mi) === F.f; }));
  }
  var TIER_LAB = { essence: 'Essence', alloy: 'Alloy', lich: 'Desecr.', other: 'Otherw.', blood: 'Bloodf.' };
  function tiersHTML(cat, f, current) {
    var only = app.pk && app.pk.only;
    return '<div class="tiers">' + E.tierOptions(cat, f).filter(function (o) { return !only || o.kind === only; }).map(function (o) {
      var lab = TIERED[o.kind] || o.label === 'Emotion' ? o.label : TIER_LAB[o.kind];
      var subl = TIERED[o.kind] ? 'lvl ' + o.l : '';
      var src = o.kind === 'roll' ? (o.ess && o.ess.length ? 'Also from ' + o.ess.join(', ') : '') : o.kind === 'essence' ? o.ess.join(', ') : o.kind === 'alloy' ? o.src
        : o.kind === 'tree' ? 'Genesis Tree · ' + o.src.toLowerCase() + ' mod' : o.kind === 'other' ? 'From an Altered Collarbone (desecration), or grown on the Genesis Tree' : o.kind === 'rune' ? 'With ' + o.src + ' socketed'
          : o.kind === 'blood' ? 'From a ' + o.src + ', at the Reforging Bench' : 'From ' + o.src + ' (desecration)';
      return '<button type="button" class="tier" data-act="pk-tier" data-mi="' + o.mi + '" data-kind="' + o.kind + '" aria-pressed="' + (current === o.mi) + '"><span class="tl">' + esc(lab) + (subl ? '<small>' + subl + '</small>' : '') + '</span>' +
        '<span class="tt">' + modHTML(modText(o.mi)) + (src ? '<small>' + esc(src) + '</small>' : '') + '</span></button>';
    }).join('') + '</div>';
  }
  /* When telling the planner what's on the item, your design's targets for that side come first, one tap each
     (the one for the row you came from on top), since that's usually what landed. */
  function pickPins(c, p) {
    if (p.mode !== 'have') return [];
    var onItem = new Set();
    (c.st ? c.st.mods : []).forEach(function (m) { if (m.id !== p.editing && m.mi !== null && m.mi !== undefined) onItem.add(famOf(m.mi)); });
    var pins = c.targets[p.side].filter(function (t) { return t && !onItem.has(famOf(t.mi)); });
    if (p.prefer !== null && p.prefer !== undefined) pins.sort(function (a, b) { return (famOf(b.mi) === p.prefer) - (famOf(a.mi) === p.prefer); });
    return pins;
  }
  /* What the picker's search finds a way of getting a mod by, besides its text. */
  var KIND_WORDS = { tree: 'genesis tree breach', other: 'otherworldly altered collarbone', blood: 'bloodforged bloodmark', rune: 'rune', lich: 'desecrated', alloy: 'alloy', essence: 'essence' };
  function renderPickList() {
    var c = cur(), p = app.pk, cat = catOf(c);
    var q = p.q.trim().toLowerCase();
    function shown(F) {
      if (p.only && !F[p.only].length) return false;   // a Bloodmark only becomes a Bloodforged mod
      if (p.cat !== 'All' && F.c !== p.cat) return false;
      if (!q) return true;
      var hay = (F.name + ' ' + F.t + (F.ring ? ' ring mod' : '') + ' ' + E.tierOptions(cat, F.f).map(function (o) { return MODS[o.mi].x + ' ' + (o.ess || []).join(' ') + ' ' + (o.src || '') + ' ' + (KIND_WORDS[o.kind] || ''); }).join(' ')).toLowerCase();
      return q.split(/\s+/).every(function (w) { return hay.indexOf(w) > -1; });
    }
    var pins = pickPins(c, p).filter(function (t) { var F = cat.byFam.get(famOf(t.mi)); return F && shown(F); });
    var pinned = new Set(pins.map(function (t) { return famOf(t.mi); }));
    var list = cat.sides[p.side].filter(function (F) { return !pinned.has(F.f) && shown(F); });
    var h = '';
    if (pins.length) {
      h += '<p class="pk-cat">From your design</p>';
      pins.forEach(function (t) {
        var f = famOf(t.mi), open = p.open === f, tl = tierLab(cat, t.mi);
        var o = E.tierOptions(cat, f).find(function (x) { return x.mi === t.mi; }) || { kind: 'roll' };
        h += '<div class="fam pin' + (open ? ' open' : '') + '"><div class="pin-row"><button type="button" class="fam-main" data-act="pk-tier" data-mi="' + t.mi + '" data-kind="' + o.kind + '">' +
          '<span class="fam-t">' + modHTML(modText(t.mi)) + '</span><span class="fam-m">Your target · ' + esc(tl) + (tl.charAt(0) === 'T' ? ' or better' : '') + '</span></button>' +
          '<button type="button" class="pin-more" data-act="pk-fam" data-f="' + f + '" aria-expanded="' + open + '">Other tier</button></div>' +
          (open ? tiersHTML(cat, f, p.current) : '') + '</div>';
      });
    }
    if (p.mode === 'have') h += '<button type="button" class="pk-junk" data-act="pk-junk">' + ico('u-x') + '<span>Something I don’t want<small class="muted" style="display:block;font-size:.82rem">Any ' + SIDE[p.side] + ' you plan to replace. Fine to leave vague.</small></span></button>';
    if (!list.length && !pins.length) h += '<p class="pk-none">Nothing matches. Clear the search or pick another category.</p>';
    var lastCat = null;
    list.forEach(function (F) {
      if (p.cat === 'All' && F.c !== lastCat) { h += '<p class="pk-cat">' + esc(F.c) + '</p>'; lastCat = F.c; }
      var opts = E.tierOptions(cat, F.f);
      var top = opts[0];
      var used = pickUsed(F);
      // Tags only for mods that can't be rolled, so each one means "only this way": Life also comes from an essence,
      // but an Essence tag on it read as if that were the only route (the tiers still say "Also from ...")
      var tags = [];
      if (!F.rollable) {
        if (F.essence.length) tags.push('<span class="tag ess">Essence</span>');
        if (F.alloy.length) tags.push('<span class="tag alloy">' + esc(F.alloy[0].name.replace(/^The /, '')) + '</span>');
        if (F.lich.length) tags.push('<span class="tag lich">Desecrated</span>');
        if (F.gen.length) tags.push('<span class="tag tree">Genesis Tree</span>');
        if (F.other.length) tags.push('<span class="tag other">Otherworldly</span>');
        if (F.rune.length) runesFor(F).forEach(function (r) { tags.push('<span class="tag rune">' + esc(quote(r)) + '</span>'); });
        if (F.blood.length) tags.push('<span class="tag blood">Bloodforged</span>');
      }
      // Grasping Mail: the mods it only gets from the ring pool, and (Runefather's) the ones with nothing to increase
      if (F.ring) tags.push('<span class="tag ring">Ring mod</span>');
      if (F.dead) tags.push('<span class="tag dead">' + (F.dead === 'part' ? 'Half works here' : 'No effect here') + '</span>');
      var meta = F.dead ? deadText(F) : F.rollable ? plural(F.tiers.length, 'tier') + ' · top needs item level ' + F.tiers[0].l : onlyText(F);
      var open = p.open === F.f;
      h += '<div class="fam' + (used ? ' used' : '') + (open ? ' open' : '') + '"><button type="button" class="fam-main" data-act="pk-fam" data-f="' + F.f + '"' + (used ? ' aria-disabled="true"' : '') + ' aria-expanded="' + open + '">' +
        '<span class="fam-t">' + modHTML(modText(top.mi)) + '</span><span class="fam-m">' + (used ? (p.mode === 'design' ? 'Already in another box' : 'Already on the item') : meta) + '</span>' +
        '<span class="fam-b">' + tags.join('') + '</span></button>';
      if (open) h += tiersHTML(cat, F.f, p.current);
      h += '</div>';
    });
    $('pk-list').innerHTML = h;
  }
  function runesFor(F) { return F.rune.map(function (r) { return r.rune; }).filter(function (r, i, a) { return a.indexOf(r) === i; }); }
  /* The line under a mod that can't be rolled: the one way it gets on the item. */
  function onlyText(F) {
    switch (F.only) {
      case 'alloy': return 'Alloy only';
      case 'lich': return 'Desecration only (' + esc(F.lich[0].lich) + ')';
      case 'tree': return plural(F.gen.length, 'tier') + ' · top needs item level ' + F.gen[0].l + ' · only on ' + esc(slotNoun2(cur().cls)) + ' from the Genesis Tree';
      case 'other': return 'Only from an Altered Collarbone, or on ' + esc(slotNoun2(cur().cls)) + ' from the Genesis Tree';
      case 'rune': return plural(F.rune.length, 'tier') + ' · rolls once ' + esc(quote(runesFor(F).join(' or '))) + ' is in a socket';
      case 'blood': return 'Only from a ' + esc(F.blood[0].vials.join(' or ')) + ' (a Bloodmark)';
      default: return 'Essence only';
    }
  }
  /* Why a defence mod does little on a Runic Ward-only base (Runefather's Grasping Mail). */
  function deadText(F) {
    return F.dead === 'part' ? 'Only its second line works here: this base has no Armour, Evasion or Energy Shield' : 'Does nothing here: this base has no Armour, Evasion or Energy Shield to increase';
  }
  /* After a target or a rune changed: the boxes may be more or fewer now. */
  function boxesChanged(c, why) {
    var off = refit(c);
    replan(c); touch(c); renderDesign();
    if (off.length) toast('There’s one slot less now' + (why || '') + ', so ' + listAnd(off) + (off.length > 1 ? ' were' : ' was') + ' taken off the design.', 6500);
  }
  function pickFlags() {
    return { fract: !!($('pk-fr') && $('pk-fr').checked), desec: !!($('pk-de') && $('pk-de').checked), crafted: !!($('pk-cr') && $('pk-cr').checked) };
  }
  function finishPick(mi, kind) {
    var p = app.pk;
    if (!p) return;
    if (p.mode === 'design') {
      var c = cur();
      c.targets[p.side][p.i] = { mi: mi };
      closePicker();
      boxesChanged(c);
      return;
    }
    var fl = pickFlags();
    var mod = { id: E.newId(), s: p.side, mi: mi, mark: 'auto' };
    if (mi === null) { mod.pseudo = 'junk'; mod.mark = 'junk'; }
    if (fl.fract) mod.fract = true;
    if (fl.desec) mod.desec = true;
    if (fl.crafted) mod.crafted = true;
    flagKind(mod, kind);
    var fn = p.onPick;
    closePicker();
    fn(mod);
  }

  /* ---------- the craft as text, to paste into a chat (Claude, ChatGPT, a friend) ---------- */
  function untag(h) {
    return String(h).replace(/<[^>]+>/g, '').replace(/&(amp|lt|gt|quot|#39);/g, function (x, k) { return { amp: '&', lt: '<', gt: '>', quot: '"', '#39': '\'' }[k]; });
  }
  function chanceLine(odds) {
    var what = odds.what && odds.what !== 'guaranteed' ? ' ' + odds.what : '';
    return 'Chance' + what + ': ' + E.oddsLabel(odds.p) + (odds.alt ? '. With a ' + odds.alt.label + ': ' + E.oddsLabel(odds.alt.p) + ', at a much higher price per try' : '');
  }
  function pricedMat(m) {
    var v = E.price(m.k, app.league);
    var bits = [v === null ? '' : fmt(v * (m.q || 1)), m.opt ? 'optional' : ''].filter(Boolean);
    return m.n + (m.q ? ' ×' + m.q : '') + (bits.length ? ' (' + bits.join(', ') + ')' : '');
  }
  function stepOutline(s) {
    var bits = [];
    if (s.mats && s.mats.length) bits.push(s.mats.map(function (m) { return m.n; }).join(', '));
    if (s.odds && s.odds.p < 0.995) bits.push(E.oddsLabel(s.odds.p));
    return s.title + (bits.length ? ': ' + bits.join(' · ') : '');
  }
  function finishText(x) {
    if (!isFinite(x.finish)) return x.loop ? 'can’t finish (after it the steps can loop)' : 'very high to finish (it would take more than 200 ' + baseWord()[1] + ')';
    if (!x.sure && x.finish <= 1e-9) return 'what it costs to finish isn’t known';
    return aboutTxt(x.finish) + (x.stop >= 0.5 ? ' until it stops again' : ' to finish') + (x.sure ? '' : ' (some prices unknown)');
  }
  function stepDetail(c, step, cc) {
    var L = [step.title];
    if (step.how) L.push(dash(step.how));
    (step.spec || []).forEach(function (r) { L.push(r.k + ': ' + r.v); });
    (step.warn || []).forEach(function (w) { L.push('Warning: ' + dash(w)); });
    var opt = curOption(c, step);
    if (step.options) {
      L.push('Ways to do it:');
      step.options.forEach(function (o, i) {
        var x = cc && cc[i];
        var lost = x && x.kind !== 'skip' && x.lose >= 0.2 && x.loseName ? ' (' + inTenWithout(x.lose) + ' ' + x.loseName + ')' : '';
        var cost = !x ? (o.mats.length ? ' ' + aboutTry(o.cost, o.known) + '.' : ' Free.')
          : x.kind === 'fix' ? ' ' + aboutTry(x.now, x.known) + '; ' + finishText(x) + '.'
            : x.kind === 'skip' ? ' Free now; ' + finishText(x) + ' without ' + o.label.replace(/^Skip /, '') + '.'
              : ' Free now; ' + finishText(x) + (isFinite(x.finish) ? ' from a new base, plus ' + basesTxt(x.bases) : '') + '.';
        L.push('- ' + o.label + (o.key === step.recommended ? ' (suggested)' : o === opt ? ' (my choice)' : '') + ': ' + dash(o.text) + (lost ? cost.replace(/\.$/, lost + '.') : cost));
      });
    }
    var odds = opt ? (opt.mats.length ? { p: opt.swap ? opt.pAdd : opt.p, what: opt.swap ? 'to reroll it into a target' : 'to remove junk' } : null) : step.odds;
    if (odds) L.push(chanceLine(odds));
    var mats = opt ? opt.mats : step.mats;
    if (mats && mats.length) {
      var need = mats.filter(function (m) { return !m.opt; });
      L.push('Uses: ' + mats.map(pricedMat).join(', ') + (need.length > 1 ? '. Per try: ' + fmt(E.matsCost(need, app.league).sum) : ''));
    }
    if (step.note) L.push(dash(step.note));
    var outs = (opt ? opt.outcomes : step.outcomes) || [];
    var labels = outs.map(function (o) { return o.label.replace(/…$/, ''); }).filter(function (x, i, a) { return a.indexOf(x) === i; });
    if (labels.length && step.kind !== 'done') L.push('The app then asks what happened: ' + labels.join(' / '));
    if (cc && !step.options) {
      L.push('What each choice still costs: ' + cc.map(function (x) {
        return x.label + ', ' + finishText(x) + (x.kind === 'restart' && isFinite(x.finish) ? ' plus ' + basesTxt(x.bases) : x.kind === 'astrid' ? ' (the rune: ' + fmt(x.now) + ')' : '') +
          (x.kind !== 'skip' && x.lose >= 0.2 && x.loseName ? ' (' + inTenWithout(x.lose) + ' ' + x.loseName + ')' : '');
      }).join('; ') + '.');
    }
    return L;
  }
  function haveText(m, t, cat) {
    if (m.pseudo) return m.pseudo === 'junk' ? 'a ' + SIDE[m.s] + ' I don’t want' : 'any ' + SIDE[m.s] + ', there as junk to sacrifice';
    var tl = tierLab(cat, m.mi), roll = tl.charAt(0) === 'T';
    var tier = roll ? (m.est ? tl + ' or better' : tl) : '';
    var st = m.status === 'hit' ? (m.counts ? 'not a target, kept in place of ' + E.famName(m.for) : m.accepted ? 'kept at ' + tl + ' (lower than wanted)' : 'on target')
      : m.status === 'low' ? 'lower tier than wanted' + (t ? ' (want ' + tierLab(cat, t.mi) + ')' : '')
        : m.status === 'keep' ? 'not a target, keeping it' : 'not wanted';
    var bits = [st];
    if (tier && !(m.status === 'hit' && m.accepted)) bits.push(tier);
    if (m.crafted) bits.push(roll ? 'crafted' : 'crafted (' + tl.toLowerCase() + ')');
    if (m.desec) bits.push('desecrated');
    if (m.fract) bits.push('fractured');
    return modText(m.mi) + ': ' + bits.join(', ');
  }
  /* The COST section of the chat text: spent so far, if every roll lands, on average, and what drives it. */
  function costText(c, design, st, steps, n0) {
    var L = ['', 'COST (rough: the app counts every eligible tier as equally likely; ' + LG_NAME[app.league] + ' prices from poe.ninja, ' + PRICES.date + priceAge() + ')'];
    var sp = spentSoFar(c), now = steps[0];
    if (sp.steps) {
      L.push((now.kind === 'done' ? 'This craft cost me ' : 'Spent so far: ') + (sp.div > 1e-9 || sp.bases || now.kind !== 'done' ? spentCore(sp) : sp.known ? 'nothing' : 'nothing the app could price') +
        ' (the steps I recorded in the app, at these prices; hand edits not counted)' + spentTail(sp, true) + '.');
    }
    if (now.kind === 'done') return L;
    var happy = E.planCost(design, steps), cp = E.costPlan(design, st, { steps: steps });
    if (happy.stopsAt === 0) { L.push('The next step is my call: the app prices each choice on it (below).'); return L; }
    if (!happy.restart) {
      L.push('To finish if every roll lands: ' + sumTxt(happy.div, happy.known) + (happy.base ? ', plus a ' + baseWord()[0] : '') +
        (happy.stopsAt !== null ? ', up to step ' + (n0 + happy.stopsAt) + ', where the app needs my call' : '') + (happy.known ? '' : ' (some prices unknown)') + '.');
    }
    if (cp.capped) L.push('To finish on average: very high (' + cappedText(cp) + ').');
    else {
      if (avgShown(happy, cp)) {
        L.push('To finish on average, following the app’s steps after each miss: ' + aboutTxt(cp.avg.div) + (happy.restart ? ' from a new base' : '') +
          (happy.stopsAt !== null ? ', up to step ' + (n0 + happy.stopsAt) + ', where the app needs my call' : '') +
          (happy.restart || cp.avg.bases >= 1.5 ? ', plus ' + basesTxt(cp.avg.bases) : '') + (cp.avg.unknown ? ' (some prices unknown)' : '') + '.' +
          (cp.risk ? ' ' + riskText(cp.risk, n0) : ''));
      }
      var sk = cp.avg.skipped.filter(function (x) { return x.p >= 0.2 && !(st.skip && st.skip[x.f]); }).slice(0, 2);
      if (sk.length) {
        L.push('Following the steps, ' + inTenEnd(sk[0].p, true) + ' without ' + sk[0].name + (sk[1] ? ', and ' + inTenEnd(sk[1].p, false) + ' without ' + sk[1].name : '') +
          ' (the app skips a target when every fix averages over about 50 div by its own rough estimate).');
      }
    }
    return L;
  }
  /* One craft (never the others) as plain text: the base, what's wanted and how, the item now, the steps so far and next. */
  function craftText(c) {
    var cat = catOf(c), b = cat.base, design = designOf(c);
    var skip = (c.st && c.st.skip) || {};
    var L = [];
    L.push('Path of Exile 2 crafting, patch 1.0.1. This is a craft I’m working on, copied from the crafting planner app I use (PoE2 Crafting Playbook {{APP_VERSION}}). Prices are from the ' + LG_NAME[app.league] + ' league, in divines (div) and exalts (ex).');
    L.push('How to read it: T1 is a mod’s best tier. Crafted mods come from an essence or an alloy, one per item (two with the rune Astrid’s Creativity socketed). Desecrated mods come from a desecration at the Well of Souls, one per item. Fractured mods (from a Fracturing Orb, a Forgemark or a Bloodmark at the Reforging Bench) can’t be removed or changed. The app’s odds count every eligible tier as equally likely, so they’re rough.');
    L.push('', 'THE ITEM');
    L.push(c.base + ' (' + CLS[c.cls].n + (b.sub ? ', ' + b.sub : '') + ')' + lvTxt(flat(c) ? '' : c.ilvl, ', ') + '.');
    var imp = implicitLines(b);
    if (imp.length) L.push('Implicit: ' + imp.join('; ') + '.');
    if (cat.magic) L.push((/s$/.test(CLS[c.cls].n) ? 'These' : 'A ' + CLS[c.cls].n.toLowerCase()) + ' can only be magic: one prefix and one suffix.');
    else if (cat.caps[0] !== 3 || cat.caps[1] !== 3) L.push('As a rare it can have ' + plural(cat.caps[0], 'prefix', 'prefixes') + ' and ' + plural(cat.caps[1], 'suffix', 'suffixes') + '.');
    var sp = E.special(c.base);
    var lim = E.limits(design);
    if (lim.tree.length) L.push('Some mods I want (' + listAnd(lim.tree.map(function (x) { return E.famName(x.f); })) + ') only come on ' + slotNoun2(c.cls) + ' grown on Breach’s Genesis Tree, so I start from one that has them.');
    if (sp.ring) L.push('Grasping Mail can also roll ring modifiers and the Genesis Tree’s caster and minion modifiers (the app includes them) and takes catalysts. It comes from the Grasping Orchid on the Genesis Tree (60 Breach Rings).');
    var spx = c.spc && SPECIAL[c.spc];
    if (spx) {
      L.push('It’s the app’s “' + spx.name + '” special craft idea: ' + spx.pitch + ' I mean to sell it.');
      if (spx.prio) L.push('Mods by priority for it: ' + spx.prio.map(function (p, i) { return (i + 1) + '. ' + p.m + (p.min ? ' (T' + p.min + '+)' : '') + (p.alt ? ' (a good alternative)' : ''); }).join('; ') + '.' + (spx.avoid ? ' Skip: ' + spx.avoid : ''));
    }
    if (sp.father) L.push('A Runefather’s Grasping Mail is made from a Grasping Mail at the Verisium Anvil in three changes (Runeforged, Runemastered, Runefather’s), keeping its mods, so I craft the mods on a Grasping Mail first. Its only defence is Runic Ward (550 base): increased Armour, Evasion or Energy Shield does nothing on it.');
    if ((b.rf || b.rfw) && c.runeforge && !sp.father) L.push('I plan to runeforge it at the Verisium Anvil at the end.');
    if (c.astrid && E.socketable(b)) L.push('I plan to use Astrid’s Creativity so it can hold two crafted mods.');
    if (c.serle && E.socketable(b)) L.push('I plan to use the rune Serle’s Triumph (+1 Suffix Modifier allowed), so it can hold ' + (cat.caps[1] + 1) + ' suffixes.');

    L.push('', 'WHAT I WANT');
    if (!targetCount(c)) L.push('No target mods chosen yet.');
    var rmap = routeMap(c);
    [0, 1].forEach(function (s) {
      var ts = c.targets[s].filter(Boolean);
      if (!ts.length) return;
      L.push((s ? 'Suffixes' : 'Prefixes') + ':');
      ts.forEach(function (t) {
        var f = famOf(t.mi), tl = tierLab(cat, t.mi);
        var how = untag(routeFor(c, cat, rmap, t).line).replace(' below allows', ' allows');
        L.push('- ' + E.famName(f) + (tl.charAt(0) === 'T' ? ' (' + tl + ' or better)' : '') + ': ' + modText(t.mi) + '. How: ' + how + '.' + (skip[f] ? ' Skipped for now.' : ''));
      });
    });

    L.push('', 'WHERE I AM NOW');
    if (!underWay(c)) L.push('Not started: no base yet, or I haven’t entered my item.');
    else {
      E.analyze(cat, design, c.st);
      var rar = c.st.rarity, missing = [];
      L.push(rar === 'rare' ? 'Rare item.' : rar === 'magic' ? 'Magic item.' : 'Normal item, no mods yet.');
      [0, 1].forEach(function (s) {
        if (!cat.caps[s]) return;
        var rows = rowsFor(c, s, cat);
        rows.forEach(function (r) { if (r.t && !r.m && !skip[famOf(r.t.mi)]) missing.push(E.famName(famOf(r.t.mi))); });
        if (rar === 'none') return;
        var have = rows.filter(function (r) { return r.m; });
        L.push((s ? 'Suffixes' : 'Prefixes') + ' (' + have.length + ' of ' + (rar === 'magic' ? 1 : E.slotsFor(design, c.st)[s]) + '):');
        if (!have.length) L.push('- none');
        have.forEach(function (r) { L.push('- ' + haveText(r.m, r.t, cat)); });
      });
      if (missing.length) L.push('Still missing: ' + listAnd(missing) + '.');
      var skipped = Object.keys(skip).filter(function (f) { return skip[f]; }).map(function (f) { return E.famName(+f); });
      if (skipped.length) L.push('Skipped for now: ' + listAnd(skipped) + '.');
    }

    var rows = histRows(c), outs = doneCount(c);
    if (outs) {
      L.push('', 'STEPS DONE');
      L.push('1–2. ' + startText(c, startState(c)) + '.');
      rows.forEach(function (r) {
        L.push(r.gap ? '- (' + plural(r.gap, 'earlier step') + ' not kept in the history)' : r.e ? '- I edited the item by hand' + (r.labels.length ? ' (' + r.labels.join(', ') + ')' : '') : r.n + '. ' + r.t + (r.o ? ': ' + r.o : ''));
      });
    }
    if (targetCount(c)) {
      var st0 = clone(c.st || blankSt());
      var steps = E.plan(design, st0);
      var n = SETUP + outs + 1;
      var now = steps[0];
      var buy = now.kind !== 'done' && !setupStage(c) && buying(c);
      L = L.concat(costText(c, design, st0, steps, n + (buy ? 1 : 0)));
      if (buy) {
        // Suggest filled in an item to buy: buying it is the next step, then the plan
        var bi = buyInfo(c);
        L.push('', 'NEXT STEP (step ' + n + ')', buyTitle(c), 'Look for one on trade' + lvTxt(bi.ilvl, ' at ') + '. Prefix: ' + bi.pre + '. Suffix: ' + bi.suf + '. A higher tier is just as good.',
          'The app then asks: Bought it (with the tiers I got) / I’ll make it myself instead');
        L.push('', 'AFTER THAT (the plan assumes each roll lands)');
        steps.forEach(function (st, i) { L.push((n + i + 1) + '. ' + stepOutline(st)); });
      } else {
        var cc = now.kind !== 'done' && E.choicesOf(now) ? E.choiceCosts(design, st0, now) : null;
        L.push('', now.kind === 'done' ? 'DONE' : 'NEXT STEP (step ' + n + ')');
        L = L.concat(stepDetail(c, now, cc));
        if (steps.length > 1) {
          L.push('', 'AFTER THAT (the plan assumes each roll lands)');
          steps.slice(1).forEach(function (st, i) { L.push((n + i + 1) + '. ' + stepOutline(st)); });
        }
      }
    }
    return L.join('\n');
  }
  var copyRet = null;
  function copyByCommand(text) {
    var ret = document.activeElement, ok = false;
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    try { ta.setSelectionRange(0, text.length); } catch (e) { /* older browsers */ }
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    if (ret && ret.focus) { try { ret.focus(); } catch (e) { /* ignore */ } }
    return ok;
  }
  /* Copy text: the Clipboard API, then execCommand, then a box to copy it from by hand. */
  function copyText(text, okMsg, box) {
    var done = function () { toast(okMsg, 5500); };
    var fallback = function () { if (copyByCommand(text)) done(); else openCopyBox(text, box); };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(done, fallback); return; }
    } catch (e) { /* the clipboard API threw: try the other ways */ }
    fallback();
  }
  function copyCraft() { copyText(craftText(cur()), 'Copied this craft as text. Paste it into a chat (Claude, ChatGPT…) and ask your question.'); }
  /* When the browser won't let the app copy (some embedded pages do that), show the text to copy by hand. */
  function openCopyBox(text, box) {
    box = box || {};
    hideToast();
    copyRet = document.activeElement;
    var el = $('copybox');
    el.hidden = false;
    el.innerHTML = '<div class="modal-card copy-card" role="dialog" aria-modal="true" aria-labelledby="cb-t">' +
      '<div class="pk-head"><div><h2 id="cb-t">' + esc(box.title || 'Copy this craft') + '</h2><p>' + esc(box.lead || 'Your browser didn’t let the app copy it. Select the text and copy it, then ' + (box.then || 'paste it into your chat') + '.') + '</p></div>' +
      '<button type="button" class="x" data-act="cb-close" aria-label="Close">' + ico('u-x') + '</button></div>' +
      '<div class="cb-body"><textarea id="cb-text" readonly spellcheck="false" aria-label="' + esc(box.label || 'This craft as text') + '">' + esc(text) + '</textarea></div>' +
      '<div class="pk-foot"><button type="button" class="btn small" data-act="cb-select">Select all</button><button type="button" class="btn small quiet sp" data-act="cb-close">Close</button></div></div>';
    setTimeout(selectCopyText, 0);
  }
  function selectCopyText() {
    var ta = $('cb-text');
    if (!ta) return;
    ta.focus(); ta.select();
    try { ta.setSelectionRange(0, ta.value.length); } catch (e) { /* older browsers */ }
  }
  function closeCopyBox() {
    var el = $('copybox');
    el.hidden = true; el.innerHTML = '';
    if (copyRet && document.body.contains(copyRet)) { try { copyRet.focus(); } catch (e) { /* ignore */ } }
    copyRet = null;
  }
  function copyBoxOpen() { return !$('copybox').hidden; }

  /* ---------- importing an item copied in game ----------
     Paste the item's text (Ctrl+Alt+C in game); the preview shows what was recognised as you paste, and Import
     makes it the design: base, item level, runeforged, and each mod as a target at the tier it has. */
  /* Two modes: 'design' makes the pasted item the design (Design screen, and Want in the Forge); 'have' puts its mods
     on the craft's item in the Forge (Have, and step 2), leaving the design as it is. */
  var impRet = null, impRetSel = null, impMode = 'design';
  function openImport(mode) {
    impMode = mode === 'have' ? 'have' : 'design';
    impRet = document.activeElement;
    impRetSel = impRet && impRet.getAttribute && impRet.getAttribute('data-act') ? '[data-act="' + impRet.getAttribute('data-act') + '"]' : null;
    var have = impMode === 'have';
    var el = $('impbox');
    el.hidden = false;
    el.innerHTML = '<div class="modal-card imp-card" role="dialog" aria-modal="true" aria-labelledby="imp-t">' +
      '<div class="pk-head"><div><h2 id="imp-t">' + (have ? 'Import your item from the game' : 'Import an item from the game') + '</h2><p>In game, hover over the item and press <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>C</kbd>, then paste it here. ' +
      (have ? 'Its mods go on your item in the Forge, each at the tier it has, and the steps follow. Your design stays as it is.' : 'Its mods become your targets, each at the tier it has.') +
      ' (<kbd>Ctrl</kbd>+<kbd>C</kbd> works too, but without the tiers’ ranges.)</p></div>' +
      '<button type="button" class="x" data-act="imp-close" aria-label="Close">' + ico('u-x') + '</button></div>' +
      '<div class="imp-body"><textarea id="imp-text" spellcheck="false" aria-label="The item’s text" placeholder="Item Class: Gloves&#10;Rarity: Rare&#10;Blight Caress&#10;Runeforged Blacksteel Gauntlets&#10;--------&#10;…"></textarea>' +
      '<div id="imp-prev" class="imp-prev" role="status" aria-live="polite"></div></div>' +
      '<div class="pk-foot">' + (have ? '' : '<label><input type="checkbox" id="imp-mine">It’s my item: put these mods on my item in the Forge too</label>') +
      '<button type="button" class="btn small sp" data-act="imp-go" disabled>' + (have ? 'Put it on my item' : 'Import') + '</button><button type="button" class="btn small quiet" data-act="imp-close">Cancel</button></div></div>';
    setTimeout(function () { var t = $('imp-text'); if (t) t.focus(); }, 0);
  }
  function closeImport() {
    var el = $('impbox');
    el.hidden = true; el.innerHTML = '';
    // the button that opened it, or the same button after a redraw
    var back = impRet && document.body.contains(impRet) ? impRet : impRetSel ? document.querySelector('#v-' + app.view + ' ' + impRetSel) : null;
    if (back) { try { back.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    impRet = null; impRetSel = null;
  }
  function importOpen() { return !$('impbox').hidden; }
  function readImport() { var t = $('imp-text'); return t && t.value.trim() ? E.importItem(t.value) : null; }
  /* What the pasted text will import, shown as it's pasted. */
  function renderImportPreview() {
    var r = readImport(), el = $('imp-prev'), go = document.querySelector('[data-act="imp-go"]');
    if (!el) return;
    if (go) go.disabled = !r || !r.base;
    if (!r) { el.innerHTML = ''; return; }
    if (!r.base) { el.innerHTML = '<p class="imp-err">No base found in this text. Copy the item in game and paste all of it, starting with “Item Class”.</p>'; return; }
    var cat = E.catalog(r.base, r.ilvl || 82), have = impMode === 'have', c = cur();
    var h = '<p class="imp-base"><b>' + esc(r.base) + '</b>' + (r.runeforged ? ' · runeforged' : '') + ' · item level ' + (r.ilvl || '82 (not in the text)') + (r.rarity ? ' · ' + (r.rarity === 'unique' ? 'Unique' : rarHTML(r.rarity)) : '') + '</p>';
    if (have) {
      var why = r.cls !== c.cls ? 'This item’s slot is ' + CLS[r.cls].n + ', and this craft is for ' + CLS[c.cls].n + '. To craft it, use Import next to Want: it starts a craft for it.'
        : r.rarity === 'unique' ? 'Unique items can’t be crafted this way.' : '';
      if (why) { if (go) go.disabled = true; el.innerHTML = h + '<p class="imp-err">' + esc(why) + '</p>'; return; }
      if (r.base !== c.base) h += '<p class="imp-note">Your design is for ' + esc(c.base) + '. The mods still go on your item.</p>';
      if (r.ilvl && r.ilvl !== c.ilvl) h += '<p class="imp-note">Your design uses item level ' + c.ilvl + '; this item is ' + r.ilvl + '.</p>';
    }
    var asT = sideMis(r), serle = E.needsSerle(r.base, asT);
    var room = E.capsOf({ base: r.base, ilvl: r.ilvl || 82, serle: serle, targets: asT.map(function (l) { return l.map(function (mi) { return { mi: mi }; }); }) });
    [0, 1].forEach(function (s) {
      var list = r.mods.filter(function (m) { return m.s === s; });
      if (!list.length) return;
      h += '<p class="imp-side">' + (s ? 'Suffixes' : 'Prefixes') + '</p><ul class="imp-mods">' + list.map(function (m, i) {
        var f = E.MODS[m.mi].f, tl = E.labelTier(cat, { f: f, mi: m.mi });
        var extra = !have && i >= room[s] ? ' <span class="imp-x">no box left</span>' : '';
        if (m.was) extra += ' <span class="imp-was">was ' + modHTML(m.was) + '</span>';
        return '<li><span>' + modHTML(E.famName(f)) + extra + '</span><span class="imp-tier">' + esc(tl.charAt(0) !== 'T' ? tierWord(tl) : tl + (m.desec ? ' · desecrated' : m.crafted ? ' · crafted' : m.fract ? ' · fractured' : '')) + '</span></li>';
      }).join('') + '</ul>';
    });
    if (serle) h += '<p class="imp-note">' + plural(r.mods.filter(function (m) { return m.s === 1; }).length, 'suffix', 'suffixes') + ': it holds the rune Serle’s Triumph' + (have ? '' : ', so the design plans for it') + '.</p>';
    if (!r.mods.length) h += '<p class="imp-err">' + (r.unidentified ? 'The item is unidentified: identify it first to import its mods.' : 'No mods recognised yet: only the base will be imported.') + '</p>';
    if (r.rarity === 'unique') h += '<p class="imp-note">Unique mods can’t be crafted, so only the base comes across.</p>';
    // an older item: what a patch took out or changed is said apart from what wasn't recognised
    function skipList(l) { return l.map(function (t) { return '<span class="imp-skip">' + esc(t) + '</span>'; }).join(', '); }
    var lost = r.skipped.filter(function (t) { return r.retired.indexOf(t) < 0; });
    if (r.mods.some(function (m) { return m.was; })) h += '<p class="imp-note">Patch 1.0 changed some of these mods. The list shows what each one is on new items now.</p>';
    if (r.retired.length) h += '<p class="imp-note">Can’t roll on this base since patch 1.0, left out: ' + skipList(r.retired) + '</p>';
    if (lost.length) h += '<p class="imp-note">Not recognised for this base, left out: ' + skipList(lost) + '</p>';
    el.innerHTML = h;
  }
  /* A whole design at once (an import or a special craft): the open craft if it's still empty, else a new one, so a
     craft with targets or progress stays in My crafts. o = { cls, base, ilvl, runeforge, astrid, spc, targets: [[mi], [mi]] } */
  function startDesign(o) {
    var prev = cur(), keep = worth(prev), c, prevCls = prev.cls;
    if (keep) { c = blankCraft(o.cls, o.base); app.crafts[c.id] = c; app.curId = c.id; }
    else { c = prev; c.cls = o.cls; c.base = o.base; }
    c.ilvl = o.ilvl || 82;
    c.runeforge = !!o.runeforge;
    c.astrid = !!o.astrid;
    c.spc = o.spc || null;
    // four suffixes on a base for three: the item holds Serle's Triumph, so the design plans for it
    c.serle = !!o.serle || E.needsSerle(o.base, o.targets);
    // a build gives the craft a name; a name typed in My crafts stays, unless the craft changes slot
    if (o.name) { c.name = String(o.name).slice(0, 60); c.nameAuto = true; }
    else if (c.nameAuto || o.cls !== prevCls) { c.name = null; c.nameAuto = false; }
    c.targets = [0, 1].map(function (s) { return (o.targets[s] || []).map(function (mi) { return { mi: mi }; }); });
    var extra = fitTargets(c).length;
    return { c: c, prev: keep ? prev : null, extra: extra };
  }
  /* An imported item's mods as targets, by side. */
  function sideMis(r) { return [0, 1].map(function (s) { return r.mods.filter(function (m) { return m.s === s; }).map(function (m) { return m.mi; }); }); }
  function itemMods(r) {
    return r.mods.map(function (m) {
      var x = { id: E.newId(), s: m.s, mi: m.mi, mark: 'auto' };
      if (m.crafted) x.crafted = true;
      if (m.desec) x.desec = true;
      if (m.fract) x.fract = true;
      return x;
    });
  }
  function rarOf(r) { return r.rarity === 'magic' ? 'magic' : r.rarity === 'none' ? 'none' : 'rare'; }
  function doImportHave(r) {
    var c = cur();
    if (r.cls !== c.cls || r.rarity === 'unique') return;
    closeImport();
    manualEdit(c, function () {
      var done = clone((c.st && c.st.done) || {});
      if (r.runeforged) done.runeforge = true;
      c.st = { rarity: rarOf(r), mods: itemMods(r), done: done, skip: (c.st && c.st.skip) || {} };
      c.su = 3; c.bu = false;
    }, 'Imported from the game');
    toast('Your item now has its ' + plural(r.mods.length, 'mod') + ' from the game' + (r.skipped.length ? ', ' + r.skipped.length + ' left out' : '') + '. The steps follow it.', 6500);
  }
  function doImport() {
    var r = readImport();
    if (!r || !r.base) return;
    if (impMode === 'have') { doImportHave(r); return; }
    var mine = !!($('imp-mine') && $('imp-mine').checked) && r.rarity !== 'unique';
    var d = startDesign({ cls: r.cls, base: r.base, ilvl: r.ilvl, runeforge: r.runeforged || r.cls === 'gloves',
      targets: sideMis(r) });
    var c = d.c, prev = d.prev, keep = !!prev, extra = d.extra;
    if (mine) {
      c.st = { rarity: rarOf(r), done: r.runeforged ? { runeforge: true } : {}, skip: {}, mods: itemMods(r) };
      c.hist = []; c.su = 3; c.bu = false;
    }
    replan(c);
    touch(c);
    renderAll(); revealSlot();
    closeImport();   // after the redraw, so focus lands on the new Import pill
    var n = [0, 1].map(function (s) { return c.targets[s].filter(Boolean).length; });
    toast('Imported ' + r.base + ', item level ' + c.ilvl + ': ' + plural(n[0], 'prefix', 'prefixes') + ' and ' + plural(n[1], 'suffix', 'suffixes') + (mine ? ', on your item in the Forge too' : '') + '.' +
      (r.skipped.length + extra ? ' ' + plural(r.skipped.length + extra, 'mod') + ' left out.' : '') +
      (keep ? ' The ' + craftName(prev) + ' craft is in My crafts.' : ''), 6500);
  }

  /* ---------- build files: a build guide's steps, each with its gear (src/buildfile.js) ----------
     Open a .build file (the game's Build Planner) or a .zip of them, pick a step, then an item: its base and mods
     become the design, like an imported item. Builds are kept in this browser (LS_B) so another step or slot is a
     click away later; only their items are kept, not the passives or gems. */
  var LS_B = 'poe2-crafting-playbook-builds', BUILDS_MAX = 6;
  /* bldDirty: the last save failed, so the list in memory is newer than storage and reopening mustn't reread it.
     bldNote: the last message, kept across redraws. */
  var builds = [], bldRet = null, bldBusy = false, bldDirty = false, bldNote = null;
  function itemOk(it) {
    return !!it && typeof it === 'object' && typeof it.slot === 'string' && typeof it.label === 'string' && (typeof it.text === 'string' || typeof it.unique === 'string');
  }
  /* A stored build, cleaned: bad steps and items dropped; a build left with no step is dropped. */
  function buildOk(b) {
    if (!b || typeof b !== 'object' || typeof b.id !== 'string' || typeof b.title !== 'string' || !Array.isArray(b.steps)) return false;
    b.steps = b.steps.filter(function (s) { return s && typeof s.name === 'string' && Array.isArray(s.items); });
    b.steps.forEach(function (s) { s.items = s.items.filter(itemOk); });
    return b.steps.length > 0;
  }
  function loadBuilds() {
    if (bldDirty) return;
    try {
      var raw = JSON.parse(localStorage.getItem(LS_B) || '[]');
      builds = Array.isArray(raw) ? raw.filter(buildOk).slice(0, BUILDS_MAX) : [];
    } catch (e) { /* storage blocked or unreadable: keep what this visit has */ }
  }
  function saveBuilds() {
    try { localStorage.setItem(LS_B, JSON.stringify(builds)); bldDirty = false; return true; } catch (e) { bldDirty = true; return false; }
  }
  function curBuild() {
    var id = app.ui.bld && app.ui.bld.id;
    return builds.find(function (b) { return b.id === id; }) || builds[0] || null;
  }
  function buildStep(b) {
    var i = app.ui.bld && app.ui.bld.id === b.id && typeof app.ui.bld.step === 'number' ? app.ui.bld.step : typeof b.last === 'number' ? b.last : b.steps.length - 1;
    return Math.max(0, Math.min(b.steps.length - 1, i));
  }
  function buildsOpen() { return !$('bldbox').hidden; }
  function openBuilds() {
    bldRet = document.activeElement;
    loadBuilds();
    var b = curBuild();
    app.ui.bld = b ? { id: b.id, step: buildStep(b) } : null;
    app.ui.bldDel = false;
    bldNote = null;
    $('bldbox').hidden = false;
    // a stored build this version can't draw is dropped rather than leaving an empty box
    for (var tries = 0; tries < BUILDS_MAX + 1; tries++) {
      try { renderBuilds(); break; } catch (e) {
        var bad = curBuild();
        builds = builds.filter(function (x) { return x !== bad; });
        saveBuilds();
        b = curBuild();
        app.ui.bld = b ? { id: b.id, step: buildStep(b) } : null;
      }
    }
    setTimeout(function () {
      var f = document.querySelector('#bldbox .bld-steps [aria-pressed="true"]') || document.querySelector('#bldbox [data-act="bld-use"]') || $('bld-file');
      if (f) { try { f.focus(); } catch (e) { /* ignore */ } }
    }, 0);
  }
  function closeBuilds() {
    var el = $('bldbox');
    el.hidden = true; el.innerHTML = '';
    if (bldRet && document.body.contains(bldRet)) { try { bldRet.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    else { var p = document.querySelector('#v-' + app.view + ' [data-act="bld-open"]'); if (p) { try { p.focus({ preventScroll: true }); } catch (e) { /* ignore */ } } }
    bldRet = null;
  }
  /* What one item of the step will import, or why it can't. */
  function buildItemInfo(it) {
    if (it.unique) return { why: 'Unique: ' + it.unique + '. Uniques can’t be crafted.' };
    var r;
    try { r = E.buildItem(it.text); } catch (e) { return { why: 'This item couldn’t be read.' }; }
    if (!r.base) {
      var what = r.baseText || 'no base';
      return { r: r, why: 'Not a base the planner knows: ' + what + '.' };
    }
    return { r: r };
  }
  function tierWord(tl) { return tl.charAt(0) === 'T' || /^[OB]/.test(tl) ? tl : tl === 'desecrated' ? 'Desecrated' : 'Crafted'; }
  function buildItemHTML(it, i) {
    try { return buildItemRow(it, i); } catch (e) {
      return '<li class="bld-it off"><div class="bi-head"><span class="bi-dot" aria-hidden="true"></span><div class="bi-t"><span class="bi-slot">' + esc(it.label) + '</span></div></div><p class="bi-why">This item couldn’t be read.</p></li>';
    }
  }
  function buildItemRow(it, i) {
    var x = buildItemInfo(it), r = x.r;
    var name = r && r.base ? (r.runeforged ? 'Runeforged ' : '') + r.base : it.unique || (r && r.baseText) || '';
    var h = '<li class="bld-it' + (x.why ? ' off' : '') + '"><div class="bi-head">' +
      (r && r.cls ? '<svg aria-hidden="true"><use href="#i-' + r.cls + '"/></svg>' : '<span class="bi-dot" aria-hidden="true"></span>') +
      '<div class="bi-t"><span class="bi-slot">' + esc(it.label) + '</span><span class="bi-base">' + esc(name) + '</span></div>' +
      (x.why ? '' : '<button type="button" class="btn small" data-act="bld-use" data-i="' + i + '" aria-label="Craft the ' + esc(it.label.toLowerCase()) + ': ' + esc(name) + '">Craft this</button>') + '</div>';
    if (x.why) return h + '<p class="bi-why">' + esc(x.why) + '</p></li>';
    var cat = E.catalog(r.base, 82), asT = sideMis(r), serle = E.needsSerle(r.base, asT);
    var caps = E.capsOf({ base: r.base, ilvl: 82, serle: serle, targets: asT.map(function (l) { return l.map(function (mi) { return { mi: mi }; }); }) });
    if (r.mods.length) {
      h += '<ul class="bi-mods">' + r.mods.map(function (m, k) {
        var f = E.MODS[m.mi].f, tier = tierWord(E.labelTier(cat, { f: f, mi: m.mi }));
        var room = r.mods.filter(function (y, j) { return j < k && y.s === m.s; }).length >= caps[m.s];
        var v = listAnd((m.text.match(/-?\d+(?:\.\d+)?/g) || []).slice(0, 4));
        var off = m.off === 'over' ? 'asks ' + v + ', above the best roll' : m.off === 'under' ? 'asks ' + v + ', below this tier' : '';
        return '<li' + (room ? ' class="no-room"' : '') + '><span class="bi-side">' + (m.s ? 'S' : 'P') + '</span><span class="bi-m"><span class="bi-n">' + modHTML(E.famName(f)) + '</span>' +
          (room ? ' <span class="imp-x">no ' + SIDE[m.s] + ' slot left</span>' : '') + (off ? '<small>' + esc(off) + '</small>' : '') + '</span><span class="imp-tier">' + esc(tier) + '</span></li>';
      }).join('') + '</ul>';
      if (serle) h += '<p class="bi-skip">More suffixes than the base holds: one needs the rune Serle’s Triumph.</p>';
    } else h += '<p class="bi-why">No mods listed: only the base comes across.</p>';
    if (r.skipped.length) h += '<p class="bi-skip">Left out: ' + r.skipped.map(function (t) { return '<span>' + esc(t) + '</span>'; }).join(' · ') + '</p>';
    return h + '</li>';
  }
  function renderBuilds(focusSel) {
    var el = $('bldbox');
    if (el.hidden) return;
    var b = curBuild();
    var h = '<div class="modal-card bld-card" role="dialog" aria-modal="true" aria-labelledby="bld-t">' +
      '<div class="pk-head"><div><h2 id="bld-t">Import a build</h2><p>Open a <b>.build</b> file, the kind the game’s Build Planner reads (build guides such as Mobalytics offer one to download), or a <b>.zip</b> of them. Pick a step, then the item to craft: its base and mods become your design.</p></div>' +
      '<button type="button" class="x" data-act="bld-close" aria-label="Close">' + ico('u-x') + '</button></div><div class="bld-body">';
    if (b) {
      var si = buildStep(b), st = b.steps[si];
      h += '<div class="bld-top">' + (builds.length > 1
        ? '<label class="bld-sel"><span class="vh">Build</span><select id="bld-pick">' + builds.map(function (x) { return '<option value="' + esc(x.id) + '"' + (x === b ? ' selected' : '') + '>' + esc(x.title) + '</option>'; }).join('') + '</select></label>'
        : '<p class="bld-title">' + esc(b.title) + '</p>') +
        '<p class="bld-by">' + (b.author ? 'By ' + esc(b.author) : '') + (b.link ? (b.author ? ' · ' : '') + '<a href="' + esc(b.link) + '" target="_blank" rel="noopener noreferrer">the guide</a>' : '') + '</p>' +
        (app.ui.bldDel ? '<span class="bld-del">Remove this build? <button type="button" class="btn small" data-act="bld-del-yes">Remove</button><button type="button" class="btn small quiet" data-act="bld-del-no">Keep</button></span>'
          : '<button type="button" class="btn small quiet bld-rm" data-act="bld-del">Remove</button>') + '</div>';
      if (b.steps.length > 1) {
        h += '<p class="bld-q" id="bld-sq">Step</p><div class="bld-steps" role="group" aria-labelledby="bld-sq">' + b.steps.map(function (s, i) {
          return '<button type="button" data-act="bld-step" data-i="' + i + '" aria-pressed="' + (i === si) + '">' + esc(s.name) + '</button>';
        }).join('') + '</div>';
      } else h += '<p class="bld-q">' + esc(st.name) + '</p>';
      h += '<ul class="bld-items" aria-label="Items in ' + esc(st.name) + '">' + st.items.map(buildItemHTML).join('') + '</ul>';
    }
    h += '<div class="bld-drop" id="bld-drop"><label class="btn small primary bld-file">' + ico('u-file') + (b ? 'Open another build' : 'Open a .build or .zip file') +
      '<input type="file" id="bld-file" multiple></label><span class="bld-or">or drop it here</span></div>' +
      (b ? '<p class="bld-keep">Builds stay in this browser (up to ' + BUILDS_MAX + '), so you can come back for another step or item.</p>' : '');
    // the message stays in view under the list (an empty footer takes no room but stays in place for screen readers)
    var note = bldBusy ? 'Reading…' : bldNote ? bldNote.t : '';
    h += '</div><div class="bld-foot' + (note ? '' : ' quiet') + '"><p id="bld-msg" class="bld-msg' + (bldNote && bldNote.bad ? ' bad' : '') + '" role="status" aria-live="polite">' + esc(note) + '</p></div></div>';
    el.innerHTML = h;
    if (focusSel) {
      var f = el.querySelector(focusSel) || el.querySelector('.bld-steps [aria-pressed="true"]') || el.querySelector('[data-act="bld-use"]') || el.querySelector('#bld-file');
      if (f) { try { f.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    }
  }
  /* The message under the list. The text lands a moment after the region is drawn, so screen readers announce it. */
  function buildMsg(t, bad) {
    bldNote = t ? { t: t, bad: !!bad } : null;
    var m = $('bld-msg');
    if (!m) return;
    m.classList.toggle('bad', !!bad);
    if (m.parentNode) m.parentNode.classList.toggle('quiet', !t);
    m.textContent = '';
    setTimeout(function () { if (m.isConnected) m.textContent = t; }, 60);
  }
  function addBuildFiles(files) {
    if (!files || !files.length || bldBusy) return;
    if (!window.BuildFile) { buildMsg('Build files can’t be read here.', true); return; }
    bldBusy = true; buildMsg('Reading…');
    window.BuildFile.readFiles(files).then(function (res) {
      bldBusy = false;
      if (!res.builds.length) {
        buildMsg(res.error === 'nozip' ? 'This browser can’t open .zip files. Unzip it, then pick the .build files inside (several at once is fine).'
          : res.error === 'toobig' ? 'That file is too big to be a build.'
            : res.error === 'badzip' ? 'That .zip couldn’t be read.'
              : 'No build in that file. A .build file is the one the game’s Build Planner reads.', true);
        return;
      }
      var before = builds, notes = [], last = null, at = 0;
      function names(list) { return list.length <= 2 ? listAnd(list) : plural(list.length, 'step'); }
      res.builds.forEach(function (nb) {
        nb.at = Date.now();
        var m = window.BuildFile.mergeInto(builds, nb, BUILDS_MAX);
        builds = m.list; last = m.build; at = m.merged ? m.at : m.build.steps.length - 1;
        var t = m.build.title;
        notes.push({ id: m.build.id, t: !m.merged ? 'Added ' + t + ': ' + plural(m.build.steps.length, 'step') + '.'
          : (m.added.length ? 'Added ' + names(m.added) + (m.updated.length ? ' and updated ' + names(m.updated) : '') + ' to ' + t
            : 'Updated ' + names(m.updated) + ' in ' + t) + ' (' + plural(m.build.steps.length, 'step') + ' in all).' });
      });
      // a build the cap of BUILDS_MAX already pushed out isn't announced as added
      var kept = notes.filter(function (n) { return builds.some(function (b) { return b.id === n.id; }); });
      var lost = notes.length - kept.length;
      notes = kept.map(function (n) { return n.t; });
      if (lost) notes.push('Only the last ' + BUILDS_MAX + ' builds are kept.');
      // a merged build shows the step just opened; a new one its last step
      app.ui.bld = { id: last.id, step: at };
      app.ui.bldDel = false;
      // draw it before keeping it: a build that can't be drawn isn't stored
      try { renderBuilds('.bld-steps [aria-pressed="true"]'); } catch (e) {
        builds = before; app.ui.bld = null; renderBuilds('#bld-file');
        buildMsg('That build couldn’t be read.', true);
        return;
      }
      var saved = saveBuilds();
      buildMsg(notes.join(' ') + (res.skipped.length ? ' Left out: ' + res.skipped.join(', ') + '.' : '') +
        (saved ? '' : ' This browser won’t keep it after you close the page.'));
    }).catch(function () { bldBusy = false; buildMsg('That file couldn’t be read.', true); });
  }
  function useBuildItem(i) {
    var b = curBuild();
    if (!b) return;
    var si = buildStep(b), st = b.steps[si], it = st.items[i];
    var x = it && buildItemInfo(it);
    if (!x || x.why) return;
    var r = x.r;
    b.last = si; saveBuilds();
    // named after the build's step and the slot, so the crafts of one step tell apart in My crafts
    var tail = ' · ' + it.label;
    var d = startDesign({ cls: r.cls, base: r.base, ilvl: 82, runeforge: r.runeforged,
      name: ((b.author ? b.author + ': ' : '') + st.name).slice(0, 60 - tail.length).trim() + tail,
      targets: [0, 1].map(function (s) { return r.mods.filter(function (m) { return m.s === s; }).map(function (m) { return m.mi; }); }) });
    var c = d.c, prev = d.prev;
    replan(c);
    touch(c);
    if (app.view !== 'design') go('design');
    renderAll(); revealSlot();
    closeBuilds();   // after the redraw, so focus lands on the new Import a build pill
    var n = [0, 1].map(function (s) { return c.targets[s].filter(Boolean).length; });
    toast('From ' + st.name + ': ' + (r.runeforged ? 'Runeforged ' : '') + r.base + ', ' + plural(n[0], 'prefix', 'prefixes') + ' and ' + plural(n[1], 'suffix', 'suffixes') + '.' +
      (r.skipped.length + d.extra ? ' ' + plural(r.skipped.length + d.extra, 'mod') + ' left out.' : '') +
      (prev ? ' The ' + craftName(prev) + ' craft is in My crafts.' : ''), 6500);
  }

  /* ---------- what's new: what each version added, from src/changes.js (click the version in the header) ----------
     The version a viewer last read is kept (LS_SEEN); a dot on the version says there's something newer, and the box
     tags those lines New. */
  var LS_SEEN = 'poe2-crafting-playbook-seen';
  var APP_V = parseInt('{{APP_VERSION}}'.slice(1), 10) || 0;
  var CHANGES = (window.CHANGES || []).filter(function (x) { return x && Array.isArray(x.v) && typeof x.t === 'string'; })
    .sort(function (a, b) { return (b.v[1] - a.v[1]) || (b.v[0] - a.v[0]); });
  var newsRet = null;
  function seenV() { try { return parseInt(localStorage.getItem(LS_SEEN), 10) || 0; } catch (e) { return APP_V; } }
  function renderNewsDot() {
    var unseen = seenV() < APP_V, b = document.querySelector('.brand-v');
    if (!b) return;
    b.querySelector('.bv-dot').hidden = !unseen;
    b.setAttribute('aria-label', 'Version ' + APP_V + ': what’s new' + (unseen ? ', with changes since your last look' : ''));
  }
  function verLabel(v) { return v[0] === v[1] ? 'V' + v[0] : 'V' + v[0] + '–V' + v[1]; }
  function newsOpen() { return !$('newsbox').hidden; }
  function openNews() {
    newsRet = document.activeElement;
    var seen = seenV(), el = $('newsbox');
    el.hidden = false;
    el.innerHTML = '<div class="modal-card news-card" role="dialog" aria-modal="true" aria-labelledby="news-t">' +
      '<div class="pk-head"><div><h2 id="news-t">What’s new</h2><p>What each version of the app added, newest first. You’re on V' + APP_V + '.</p></div>' +
      '<button type="button" class="x" data-act="news-close" aria-label="Close">' + ico('u-x') + '</button></div>' +
      '<ol class="news">' + CHANGES.map(function (x) {
        var fresh = seen > 0 && x.v[1] > seen;
        return '<li><span class="nv">' + verLabel(x.v) + '</span><p>' + esc(x.t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>') + (fresh ? '<span class="news-new">New</span>' : '') + '</p></li>';
      }).join('') + '</ol></div>';
    try { localStorage.setItem(LS_SEEN, String(APP_V)); } catch (e) { /* blocked: the dot just stays */ }
    renderNewsDot();
    setTimeout(function () { var x = el.querySelector('[data-act="news-close"]'); if (x) { try { x.focus(); } catch (e) { /* ignore */ } } }, 0);
  }
  function closeNews() {
    var el = $('newsbox');
    el.hidden = true; el.innerHTML = '';
    var back = newsRet && document.body.contains(newsRet) ? newsRet : document.querySelector('.brand-v');
    if (back) { try { back.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    newsRet = null;
  }

  /* ---------- special crafts: ready-made designs with market notes (src/specials.js) ---------- */
  var spRet = null;
  function openSpecials() {
    spRet = document.activeElement && document.activeElement.closest && document.activeElement.closest('#slots') ? $('slot-pick') : document.activeElement;
    closeSlots();
    var c = cur(), el = $('spbox');
    el.hidden = false;
    el.innerHTML = '<div class="modal-card sp-card" role="dialog" aria-modal="true" aria-labelledby="spx-t">' +
      '<div class="pk-head"><div><h2 id="spx-t">Special crafts</h2><p>Ideas that sell, with the mods already in your design. Each one has market notes in the Forge: who buys it, the competition and what to check first.</p></div>' +
      '<button type="button" class="x" data-act="sp-close" aria-label="Close">' + ico('u-x') + '</button></div>' +
      '<ul class="sp-list">' + SPECIALS.map(function (x) {
        var b = E.BASE[x.base];
        return '<li><button type="button" class="sp-item" data-act="sp-pick" data-k="' + esc(x.id) + '"' + (c.spc === x.id ? ' aria-current="true"' : '') + '>' +
          '<svg aria-hidden="true"><use href="#i-' + (b ? b.c : 'body') + '"/></svg>' +
          '<span class="sp-main"><span class="sp-n">' + esc(x.name) + '<span class="tag sp-tag">' + esc(x.tag) + '</span></span>' +
          '<span class="sp-b">' + esc((b ? CLS[b.c].n : '') + ' · ' + x.base) + '</span><span class="sp-p">' + esc(x.pitch) + '</span></span>' + ico('u-chev') + '</button></li>';
      }).join('') + '</ul>' +
      '<p class="sp-foot">From build guides and poe.ninja, checked ' + esc(window.SPECIALS.checked) + '. Play shares change: price-check on trade before you craft.</p></div>';
    setTimeout(function () { var f = el.querySelector('.sp-item[aria-current="true"]') || el.querySelector('.sp-item'); if (f) f.focus(); }, 0);
  }
  function closeSpecials() {
    var el = $('spbox');
    el.hidden = true; el.innerHTML = '';
    if (spRet && document.body.contains(spRet)) { try { spRet.focus(); } catch (e) { /* ignore */ } }
    spRet = null;
  }
  function specialsOpen() { return !$('spbox').hidden; }
  function pickSpecial(id) {
    var x = SPECIAL[id];
    if (!x) return;
    var b = E.BASE[x.base];
    if (!b) return;
    var r = E.specialTargets(x);
    var d = startDesign({ cls: b.c, base: x.base, ilvl: x.ilvl, runeforge: !!x.runeforge, astrid: !!x.astrid, spc: x.id, targets: r.targets });
    replan(d.c);
    touch(d.c);
    spRet = null;
    closeSpecials();
    if (app.view !== 'design') go('design'); else { renderDesign(); refreshBadges(); }
    revealSlot();
    toast(x.name + ': the mods are in your design. Market notes are in the Forge.' + (d.prev ? ' The ' + craftName(d.prev) + ' craft is in My crafts.' : ''), 6500);
  }
  /* A special craft's mods by priority, matched against the item in the Forge: each mod on the item counts once, for
     the best-ranked line it fits, best tier first ("Any resistance" takes the better resistance, "Another resistance" the next). */
  function prioMatch(c, x) {
    var cat = catOf(c), used = {};
    var mods = ((c.st && c.st.mods) || []).filter(function (m) { return m.mi !== null && m.mi !== undefined && E.MODS[m.mi]; });
    var tierOf = function (m) { var tl = E.labelTier(cat, { f: famOf(m.mi), mi: m.mi }), n = /^T(\d+)$/.exec(tl); return { tl: tl, n: n ? +n[1] : 0 }; };
    return (x.prio || []).map(function (p) {
      // the best tier that fits takes the line, so "Any resistance" gets the better of two
      var best = null;
      mods.forEach(function (q) {
        if (used[q.id] || p.f.indexOf(E.FAMS[famOf(q.mi)].t) < 0) return;
        var t = tierOf(q);
        if (!best || t.n < best.t.n) best = { m: q, t: t };
      });
      if (!best) return null;
      used[best.m.id] = 1;
      return { tier: best.t.tl, low: !!(p.min && best.t.n && best.t.n > p.min) };
    });
  }
  function prioHTML(c, x) {
    if (!x.prio || !x.prio.length) return '';
    var got = prioMatch(c, x), any = got.some(Boolean);
    var core = [], alts = [];
    x.prio.forEach(function (p, i) { (p.alt ? alts : core).push(i); });
    var row = function (i) {
      var p = x.prio[i], g = got[i];
      var aim = p.min ? 'T' + p.min + '+' : '';
      return '<li class="' + (g ? (g.low ? 'low' : 'hit') : '') + '"><span class="pn">' + (i + 1) + '</span><span class="pm">' + modHTML(p.m) +
        (aim || p.tip ? '<small>' + esc([aim ? 'Aim for ' + aim : '', p.tip || ''].filter(Boolean).join(' · ')) + '</small>' : '') + '</span>' +
        (g ? '<span class="pk">' + (g.low ? esc(g.tier) + ' · low' : ico('u-check') + esc(g.tier)) + '</span>' : '') + '</li>';
    };
    var nCore = core.filter(function (i) { return got[i] && !got[i].low; }).length, nAlt = alts.filter(function (i) { return got[i]; }).length;
    return '<div class="prio-wrap"><p class="prio-h"><b>Mods by priority.</b> What makes this item good, best first, so you can judge it even when the design doesn’t all land.' +
      (any ? ' <span class="prio-sum">Your item: ' + nCore + ' of the top ' + core.length + (nAlt ? ', plus ' + plural(nAlt, 'alternative') : '') + '.</span>' : '') + '</p>' +
      '<ol class="prio">' + core.map(row).join('') + '</ol>' +
      (alts.length ? '<p class="prio-alt">Good alternatives if the top ones don’t land</p><ol class="prio" start="' + (alts[0] + 1) + '">' + alts.map(row).join('') + '</ol>' : '') +
      (x.avoid ? '<p class="prio-avoid"><b>Skip:</b> ' + esc(x.avoid) + '</p>' : '') + '</div>';
  }
  /* The Forge's market notes for a special craft: open until the first step is recorded, folded after (a toggle sticks
     for the visit). */
  function intelHTML(c) {
    var x = c.spc && SPECIAL[c.spc];
    if (!x) return '';
    var open = app.ui.intel && app.ui.intel[c.id] !== undefined ? app.ui.intel[c.id] : !doneCount(c);   // hand edits don't fold it
    return '<details class="intel" id="p-intel"' + (open ? ' open' : '') + '><summary data-act="intel">' + ico('u-spark') + '<span><b>Market notes</b> · ' + esc(x.name) + '</span><span class="tag sp-tag">' + esc(x.tag) + '</span>' + ico('u-chev') + '</summary>' +
      '<div class="intel-body">' + x.notes.map(function (n) { return '<p><b>' + esc(n.h) + '.</b> ' + esc(n.p) + '</p>'; }).join('') + prioHTML(c, x) +
      '<p class="intel-src">Sources: ' + x.sources.map(function (sr) { return '<a href="' + esc(sr[1]) + '" target="_blank" rel="noopener">' + esc(sr[0]) + '</a>'; }).join(' · ') + '</p>' +
      '<p class="intel-src">From guides and poe.ninja snapshots, checked ' + esc(window.SPECIALS.checked) + '. Price-check on trade before you craft.</p></div></details>';
  }

  /* ---------- crafts drawer ---------- */
  /* What a craft is called: the name you gave it, else its special craft's name, else its base. */
  function craftName(c) {
    if (c.name) return c.name;
    var x = c.spc && SPECIAL[c.spc];
    return x ? x.name : c.base;
  }
  function craftMeta(c) {
    var t = targetCount(c);
    if (!underWay(c)) return t ? plural(t, 'target') + ' · not started' : 'Empty design';
    var A = E.analyze(catOf(c), designOf(c), clone(c.st || blankSt()));
    var outs = doneCount(c);
    return A.hits + '/' + t + ' on the item · ' + (outs ? 'at step ' + (SETUP + outs + 1) : 'item set up');
  }
  function renderCraftsBadge() {
    var n = Object.keys(app.crafts).filter(function (id) { return worth(app.crafts[id]); }).length;
    $('crafts-n').textContent = n ? String(n) : '';
  }
  function storeLine() {
    if (store.mode === 'db' && !store.readOnly) return '<p class="store synced"><i></i>Saved to your account, so it follows you between devices.</p>';
    return '<p class="store"><i></i>Saved in this browser only.</p>';
  }
  function renderStore() { var el = $('dr-store'); if (el) el.innerHTML = storeLine(); renderSaved(); }
  function openDrawer() {
    hideToast();
    app.ui.confirmDel = null; app.ui.drSel = {}; app.ui.drRen = null;
    $('drawer').hidden = false;
    renderDrawer();
    var x = $('drawer').querySelector('.x'); if (x) x.focus();
  }
  function closeDrawer() { $('drawer').hidden = true; $('drawer').innerHTML = ''; var b = $('crafts-open'); if (b) b.focus(); }
  /* My crafts: tick crafts to delete them together (Delete asks once), and rename any craft in place. The card is
     drawn once when the drawer opens; after that only the list is drawn again, so a tick or a rename doesn't replay
     the drawer sliding in. focusSel puts focus back where it was. */
  function renderDrawer(focusSel) {
    var list = Object.keys(app.crafts).map(function (id) { return app.crafts[id]; }).filter(function (c) { return worth(c) || c.id === app.curId; }).sort(function (a, b) { return b.at - a.at; });
    var sel = app.ui.drSel || (app.ui.drSel = {});
    Object.keys(sel).forEach(function (id) { if (!app.crafts[id]) delete sel[id]; });
    var nSel = Object.keys(sel).length;
    var h = '<div class="dr-sel" role="region" aria-label="Selected crafts"' + (nSel ? '' : ' hidden') + '>' + (app.ui.confirmDel
      ? '<span>Delete ' + plural(nSel, 'craft') + '? This can’t be undone.</span><button type="button" class="btn small danger" data-act="dr-del-yes">Delete</button><button type="button" class="btn small quiet" data-act="dr-del-no">Keep</button>'
      : '<span>' + nSel + ' selected</span><button type="button" class="btn small danger" data-act="dr-del">' + ico('u-trash') + 'Delete</button><button type="button" class="btn small quiet" data-act="dr-sel-none">Cancel</button><button type="button" class="btn small quiet" data-act="dr-save-sel">Save to a file</button>') + '</div>';
    // the bar sits at the top of the list and stays in view
    list.forEach(function (c) {
      var isCur = c.id === app.curId, x = c.spc && SPECIAL[c.spc], nm = craftName(c), ren = app.ui.drRen === c.id;
      h += '<div class="craft' + (isCur ? ' cur' : '') + (x ? ' special' : '') + (sel[c.id] ? ' picked' : '') + '">' +
        '<label class="csel"><input type="checkbox" data-sel="' + esc(c.id) + '"' + (sel[c.id] ? ' checked' : '') + '><span class="vh">Select ' + esc(nm) + '</span></label>' +
        '<svg aria-hidden="true"><use href="#i-' + c.cls + '"/></svg>' +
        (ren ? '<input class="cn-in" id="dr-name" value="' + esc(c.name || '') + '" placeholder="' + esc(x ? x.name : c.base) + '" maxlength="60" aria-label="Name for this craft" autocomplete="off">'
          : '<button type="button" class="cn" data-act="dr-open" data-id="' + esc(c.id) + '">' + esc(nm) + (isCur ? ' <span class="rec">Open</span>' : '') + '</button>') +
        '<span class="cm">' + esc((nm.replace(/’/g, "'") !== c.base ? c.base + ' · ' : '') + craftMeta(c) + ' · ' + ago(c.at)) + '</span><span class="ca">' +
        (ren ? '<button type="button" class="btn small" data-act="dr-ren-ok" data-id="' + esc(c.id) + '" aria-label="Save the name">' + ico('u-check') + '</button><button type="button" class="btn small quiet" data-act="dr-ren-no" data-id="' + esc(c.id) + '" aria-label="Keep the old name">' + ico('u-x') + '</button>'
          : '<button type="button" class="btn small quiet" data-act="dr-ren" data-id="' + esc(c.id) + '" aria-label="Rename ' + esc(nm) + '" title="Rename">' + ico('u-edit') + '</button>') + '</span></div>';
    });
    h += '<div class="dr-files"><button type="button" class="btn small quiet" data-act="dr-save-all"' + (list.some(worth) ? '' : ' disabled') + '>' + ico('u-file') + 'Save all to a file</button>' +
      '<label class="btn small quiet bld-file">' + ico('u-import') + 'Load a file<input type="file" id="dr-file"></label><p class="fine">A file is a backup, or a way to give your crafts to a friend.</p></div>';
    var listEl = $('dr-list');
    if (listEl) listEl.innerHTML = h;
    else {
      $('drawer').innerHTML = '<div class="drawer-card" role="dialog" aria-modal="true" aria-labelledby="dr-t"><div class="dr-head"><h2 id="dr-t">My crafts</h2><button type="button" class="btn small quiet x" data-act="dr-close" aria-label="Close">' + ico('u-x') + '</button></div>' +
        '<div class="dr-list" id="dr-list">' + h + '</div>' +
        '<div class="dr-foot"><button type="button" class="btn primary" data-act="new-craft">' + ico('u-plus') + 'New craft</button><div id="dr-store">' + storeLine() + '</div></div></div>';
    }
    var f = focusSel && $('drawer').querySelector(focusSel);
    if (f) { try { f.focus(); if (f.id === 'dr-name') f.select(); } catch (e) { /* ignore */ } }
  }
  function renameDone(id, save) {
    var c = app.crafts[id], inp = $('dr-name');
    if (c && save && inp) {
      var v = inp.value.replace(/\s+/g, ' ').trim().slice(0, 60), x = c.spc && SPECIAL[c.spc];
      c.name = v && v !== (x ? x.name : c.base) ? v : null;   // empty, or the default name, goes back to the default
      c.nameAuto = false;
      touch(c);
    }
    app.ui.drRen = null;
    renderDrawer('[data-act="dr-ren"][data-id="' + id + '"]');
  }
  function deleteSelected() {
    var ids = Object.keys(app.ui.drSel || {}), curGone = false;
    ids.forEach(function (id) { if (id === app.curId) curGone = true; delete app.crafts[id]; deleteRemote(id); });
    if (curGone) { var n = blankCraft(); app.crafts[n.id] = n; app.curId = n.id; renderAll(); }
    app.ui.drSel = {}; app.ui.confirmDel = null;
    saveLocal(); renderDrawer('.x'); renderCraftsBadge();
    toast('Deleted ' + plural(ids.length, 'craft') + '.');
  }
  /* ---------- crafts in a file ---------- */
  function saveCrafts(ids) {
    var list = ids.map(function (id) { return app.crafts[id]; }).filter(worth);
    if (!list.length) { toast('Nothing to save yet: these crafts are empty.'); return; }
    var text = window.CraftFile.pack(list.map(packCraft)), n = plural(list.length, 'craft');
    var name = 'poe2-crafts-' + new Date().toISOString().slice(0, 10) + '.json';
    var byHand = function () { openCopyBox(text, { title: 'Save your crafts', lead: 'This page can’t save files itself. Copy this text into a new text file, and you can load that file in My crafts later.', label: 'Your crafts as text' }); };
    if (inClaude()) {
      if (!downloads) { byHand(); return; }
      downloads.save({ filename: name, data: text }).then(function () { toast('Saved ' + n + ' to ' + name + '.'); }, function (e) {
        var code = e && e.code;
        if (code === 'declined') return;
        if (code === 'rate_limited') toast('Wait a moment, then try again.'); else byHand();
      });
      return;
    }
    try {
      var url = URL.createObjectURL(new Blob([text], { type: 'application/json' })), a = document.createElement('a');
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
      toast('Saved ' + n + ' to ' + name + ', in your downloads.');
    } catch (e) { byHand(); }
  }
  var LOAD_ERR = { json: 'That file isn’t one of the app’s craft files.', other: 'That file isn’t one of the app’s craft files.', empty: 'There are no crafts in that file.', toobig: 'That file is too big to be a craft file.' };
  /* Adds a file's crafts to the ones here. One that's already here is left alone; one that differs from the craft it
     was saved from comes in as a second craft, so loading a file never overwrites anything. */
  function loadCrafts(file) {
    if (!file) return;
    if (file.size > window.CraftFile.LIMITS.bytes) { toast(LOAD_ERR.toobig); return; }
    file.text().then(function (text) {
      var r = window.CraftFile.parse(text), added = 0, had = 0, twice = 0, lost = r.bad || 0;
      if (r.error) { toast(LOAD_ERR[r.error]); return; }
      r.crafts.forEach(function (o) {
        var c = null;
        try { if (!o.id) o.id = newId(); c = unpackCraft(o); } catch (e) { /* not one the app can read */ }
        if (!c || !worth(c)) { lost++; return; }
        var mine = app.crafts[c.id];
        if (mine && window.CraftFile.same(packCraft(mine), packCraft(c))) { had++; return; }
        if (mine) { c.id = newId() + added; twice++; }
        c.dev = DEV; c.at = c.at || Date.now();
        app.crafts[c.id] = c; added++; queueSave(c.id);
      });
      if (added && !worth(cur())) {   // nothing in the open craft: show the newest one loaded
        var newest = Object.keys(app.crafts).map(function (id) { return app.crafts[id]; }).filter(worth).sort(function (a, b) { return b.at - a.at; })[0];
        delete app.crafts[app.curId]; app.curId = newest.id; renderAll();
      }
      renderDrawer('#dr-file'); renderCraftsBadge();
      toast((added ? 'Loaded ' + plural(added, 'craft') + '.' : 'Nothing new in that file.') + (had ? ' ' + (had === 1 ? 'One was' : had + ' were') + ' already here.' : '') +
        (twice ? ' ' + (twice === 1 ? 'One differs from the craft you have, so you now have both.' : twice + ' differ from the crafts you have, so you now have both.') : '') + (lost ? ' ' + plural(lost, 'entry', 'entries') + ' couldn’t be read.' : ''), 6500);
    }, function () { toast('That file couldn’t be read.'); });
  }
  function newCraft() {
    var prev = cur();
    var c = blankCraft(prev ? prev.cls : 'gloves');
    app.crafts[c.id] = c; app.curId = c.id;
    touch(c);
    if (!$('drawer').hidden) closeDrawer();
    go('design');
    renderCraftsBadge();
    toast(!worth(prev) ? 'New craft started.' : 'New craft started. The ' + craftName(prev) + ' craft is ' + (canSave() ? 'saved in My crafts.' : 'still in My crafts until you close this page.'));
  }

  /* ---------- toast ---------- */
  var toastTimer = null;
  function toast(msg, ms) {
    var el = $('toast');
    // The visible toast comes and goes; screen readers hear it from a live region that's always there
    var sr = $('sr-live');
    if (sr) { sr.textContent = ''; setTimeout(function () { sr.textContent = msg; }, 60); }
    el.innerHTML = '<span>' + esc(msg) + '</span>';
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, ms || 4200);
  }
  function hideToast() { clearTimeout(toastTimer); $('toast').hidden = true; }

  /* ---------- events ---------- */
  /* Drag a mod by its grip to another row of its box, with a mouse or a finger. A press that doesn't move is a click:
     the grip then picks the mod up and the rows it can go to become buttons (keyboard and screen readers too). */
  var drag = null, dragJust = false;
  function dragOff(d) {
    if (d.ghost && d.ghost.parentNode) d.ghost.parentNode.removeChild(d.ghost);
    document.querySelectorAll('#p-item .drop-ok, #p-item .drop-over, #p-item .dragging').forEach(function (el) { el.classList.remove('drop-ok', 'drop-over', 'dragging'); });
    document.documentElement.classList.remove('dragging-mod');
  }
  function dragStart(d) {
    var c = cur(), m = findMod(c, d.id);
    if (!m) return false;
    var cat = catOf(c);
    E.analyze(cat, designOf(c), c.st);
    var drops = moveDrops(c, rowsFor(c, m.s, cat), m);
    if (!Object.keys(drops).length) return false;
    var cell = d.g.closest('.have');
    if (!cell) return false;
    document.querySelectorAll('#p-item .srow[data-s="' + m.s + '"]').forEach(function (row) { if (drops[+row.getAttribute('data-r')]) row.classList.add('drop-ok'); });
    var r = cell.getBoundingClientRect();
    d.dx = d.x - r.left; d.dy = d.y - r.top;
    d.ghost = cell.cloneNode(true);
    d.ghost.classList.add('drag-ghost');
    d.ghost.setAttribute('aria-hidden', 'true');
    d.ghost.style.width = r.width + 'px';
    cell.parentNode.appendChild(d.ghost);
    cell.classList.add('dragging');
    document.documentElement.classList.add('dragging-mod');
    d.on = true;
    return true;
  }
  document.addEventListener('pointerdown', function (e) {
    var g = e.target.closest && e.target.closest('#p-item .h-grip');
    if (!g || e.button > 0) return;
    drag = { g: g, id: g.getAttribute('data-id'), x: e.clientX, y: e.clientY, pid: e.pointerId, on: false, ghost: null, over: null };
    try { g.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  });
  document.addEventListener('pointermove', function (e) {
    var d = drag;
    if (!d || e.pointerId !== d.pid) return;
    if (!d.on) {
      if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) < 6) return;
      if (!dragStart(d)) { drag = null; return; }
    }
    e.preventDefault();
    d.ghost.style.transform = 'translate(' + (e.clientX - d.dx) + 'px,' + (e.clientY - d.dy) + 'px)';
    var el = document.elementFromPoint(e.clientX, e.clientY);
    var row = el && el.closest ? el.closest('#p-item .srow.drop-ok') : null;
    if (row !== d.over) {
      if (d.over) d.over.classList.remove('drop-over');
      d.over = row;
      if (row) row.classList.add('drop-over');
    }
  });
  function dragEnd(e, keep) {
    var d = drag;
    if (!d || e.pointerId !== d.pid) return;
    drag = null;
    if (!d.on) return;
    dragJust = true;
    setTimeout(function () { dragJust = false; }, 0);
    var to = keep && d.over ? +d.over.getAttribute('data-r') : null;
    dragOff(d);
    if (to !== null) moveMod(cur(), d.id, to);
  }
  document.addEventListener('pointerup', function (e) { dragEnd(e, true); });
  document.addEventListener('pointercancel', function (e) { dragEnd(e, false); });

  document.addEventListener('click', function (e) {
    if (findOpen() && !e.target.closest('#find')) closeFind(false);
    var g = e.target.closest('[data-go]');
    if (g) { e.preventDefault(); go(g.getAttribute('data-go')); return; }
    var lg = e.target.closest('[data-lg]');
    if (lg) { setLeague(lg.getAttribute('data-lg')); return; }
    if (e.target.closest('#crafts-open')) { openDrawer(); return; }
    if (e.target.closest('#saved')) { savedKey = ''; renderSaved(); toast(savedText(savedState()), 6500); return; }
    if (e.target.closest('#slot-pick')) { openSlots(); return; }
    if (e.target === $('picker')) { closePicker(); return; }
    if (e.target === $('drawer')) { closeDrawer(); return; }
    if (e.target === $('copybox')) { closeCopyBox(); return; }
    if (e.target === $('impbox')) { closeImport(); return; }
    if (e.target === $('bldbox')) { closeBuilds(); return; }
    if (e.target === $('newsbox')) { closeNews(); return; }
    if (e.target === $('spbox')) { closeSpecials(); return; }
    if (e.target === $('slots')) { closeSlots(); return; }
    var a = e.target.closest('[data-act]');
    if (!a) return;
    var act = a.getAttribute('data-act');
    if (app.ui.move && act !== 'move' && act !== 'move-to' && act !== 'move-cancel') app.ui.move = null;
    var c = cur();
    var s = +a.getAttribute('data-s'), i = +a.getAttribute('data-i');
    switch (act) {
      case 'cls': changeClass(a.getAttribute('data-cls')); closeSlots(); break;
      case 'slots-close': closeSlots(); break;
      case 'find-pick': pickFound(i); break;
      case 'd-pick': openPicker({ mode: 'design', side: s, i: i, current: c.targets[s][i] ? c.targets[s][i].mi : null }); break;
      case 'd-clear': c.targets[s][i] = null; boxesChanged(c); break;
      case 'to-plan': go('plan'); break;
      case 'go-design': go('design'); break;
      case 'start-blank': startBlank(); break;
      case 'start-copy': startCopy(); break;
      case 'suggest': suggestItem(); break;
      case 'rarity': setRarity(a.getAttribute('data-v')); break;
      case 'have-add': if (a.getAttribute('aria-disabled') === 'true') { toast('Set the rarity to Magic or Rare first.'); break; } addHave(s, a.hasAttribute('data-f') ? +a.getAttribute('data-f') : null); break;
      case 'have-edit': editHave(a.getAttribute('data-id')); break;
      case 'have-del': (function (id) { var m = findMod(c, id); if (m) manualEdit(c, function () { c.st.mods = c.st.mods.filter(function (x) { return x.id !== id; }); }, 'Removed ' + modName(m)); })(a.getAttribute('data-id')); break;
      case 'mark': (function (id, v, f) {
        var m = findMod(c, id);
        if (!m || (a.getAttribute('aria-pressed') === 'true' && !(f !== null && m.for !== +f))) return;
        var inPlace = v === 'keep' && f !== null;
        manualEdit(c, function () {
          m.mark = v;
          if (inPlace) { m.for = +f; if (c.st.skip) delete c.st.skip[+f]; }
          if (v === 'junk') delete m.for;
        }, inPlace ? modName(m) + ' in place of ' + E.famName(+f) : (v === 'keep' ? 'Kept ' : 'Ditched ') + modName(m));
        if (inPlace) toast(modName(m) + ' now counts in place of ' + E.famName(+f) + '. Drag it to another row to change that.', 6000);
      })(a.getAttribute('data-id'), a.getAttribute('data-v'), a.getAttribute('data-f')); break;
      case 'move': if (dragJust) break; startMove(c, a.getAttribute('data-id')); break;
      case 'move-to': moveMod(c, a.getAttribute('data-id'), +a.getAttribute('data-r')); break;
      case 'move-cancel': cancelMove(); break;
      case 'unskip': (function (f) { manualEdit(c, function () { if (c.st && c.st.skip) delete c.st.skip[f]; }, 'Wanted ' + E.famName(+f) + ' again'); })(a.getAttribute('data-f')); break;
      case 'setup-done': manualEdit(c, function () { c.su = (c.su | 0) | 3; }, 'Step 2 done'); break;
      case 'to-item': (function () { var card = $('p-card'); if (card) { card.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' }); try { card.focus({ preventScroll: true }); } catch (err) { /* ignore */ } } })(); break;
      case 'out': applyOutcome(i); break;
      case 'opt': app.ui.opt = a.getAttribute('data-k'); app.ui.optFor = stepKey(c, app.steps[0]); renderPlan(); break;
      case 'undo': undo(); break;
      case 'reset': app.ui.confirmReset = true; renderPlan(); break;
      case 'reset-no': app.ui.confirmReset = false; renderPlan(); break;
      case 'reset-yes': app.ui.confirmReset = false; c.st = blankSt(); c.planSt = clone(c.st); c.hist = []; c.hdrop = 0; c.h0 = null; c.hs = null; c.su = 0; c.bu = false; c.got = {}; c.stale = false; app.ui.doneAll = false; touch(c); renderPlan(); break;
      case 'done-all': app.ui.doneAll = true; renderPlan(); break;
      case 'more': (function (n) { app.ui.open[n] = !app.ui.open[n]; renderPlan(); })(+a.getAttribute('data-n')); break;
      case 'new-craft': newCraft(); break;
      case 'copy-craft': copyCraft(); break;
      case 'shop': app.ui.shop = !app.ui.shop; renderPlan(); break;
      case 'buy-done': buyDone(); break;
      case 'story-len': story.n = +a.getAttribute('data-n'); saveStory(); renderStory(); a = document.querySelector('#s-len [data-n="' + story.n + '"]'); if (a) a.focus(); break;
      case 'story-fact': nextFact(); break;
      case 'buy-roll': buyRoll(); break;
      case 'shop-close': app.ui.shop = false; renderPlan(); break;
      case 'shop-untick': c.got = {}; touch(c); renderPlan(); break;
      case 'shop-copy': copyText(shopText(c), 'Copied the shopping list.', { title: 'Copy the shopping list', label: 'The shopping list as text', then: 'paste it where you need it' }); break;
      case 'cb-close': closeCopyBox(); break;
      case 'imp-open': openImport('design'); break;
      case 'bld-open': openBuilds(); break;
      case 'news-open': openNews(); break;
      case 'news-close': closeNews(); break;
      case 'bld-close': closeBuilds(); break;
      case 'bld-step': (function (i) { var b = curBuild(); if (!b) return; app.ui.bld = { id: b.id, step: i }; app.ui.bldDel = false; bldNote = null; renderBuilds('.bld-steps [data-i="' + i + '"]'); })(i); break;
      case 'bld-use': useBuildItem(i); break;
      case 'bld-del': app.ui.bldDel = true; bldNote = null; renderBuilds('[data-act="bld-del-no"]'); break;
      case 'bld-del-no': app.ui.bldDel = false; bldNote = null; renderBuilds('[data-act="bld-del"]'); break;
      case 'bld-del-yes': (function () {
        var b = curBuild(); if (!b) return;
        builds = builds.filter(function (x) { return x !== b; }); saveBuilds();
        app.ui.bld = builds[0] ? { id: builds[0].id, step: buildStep(builds[0]) } : null; app.ui.bldDel = false;
        renderBuilds(builds.length ? '.bld-steps [aria-pressed="true"]' : '#bld-file');
        buildMsg('Removed ' + b.title + '.');
      })(); break;
      case 'imp-have': openImport('have'); break;
      case 'sp-open': openSpecials(); break;
      case 'sp-close': closeSpecials(); break;
      case 'sp-pick': pickSpecial(a.getAttribute('data-k')); break;
      case 'sp-notes': app.ui.intel = app.ui.intel || {}; app.ui.intel[c.id] = true; go('plan'); setTimeout(function () { var n = $('p-intel'); if (n) n.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 0); break;
      case 'imp-close': closeImport(); break;
      case 'imp-go': doImport(); break;
      case 'cb-select': selectCopyText(); break;
      case 'pk-close': closePicker(); break;
      case 'pk-cat': app.pk.cat = a.getAttribute('data-c'); a.parentNode.querySelectorAll('.chip').forEach(function (b) { b.setAttribute('aria-pressed', String(b === a)); }); renderPickList(); break;
      case 'pk-fam':
        if (a.getAttribute('aria-disabled') === 'true') break;
        (function (f) {
          var top = E.tierOptions(catOf(c), f)[0];
          if (!top) { renderPickList(); return; }   // the item level changed behind the picker
          if (app.pk.mode === 'design' && !e.target.closest('.fam-b')) {
            finishPick(top.mi, top.kind);
          } else { app.pk.open = app.pk.open === f ? null : f; renderPickList(); }
        })(+a.getAttribute('data-f'));
        break;
      case 'pk-tier': finishPick(+a.getAttribute('data-mi'), a.getAttribute('data-kind')); break;
      case 'pk-junk': finishPick(null, 'junk'); break;
      case 'dr-close': closeDrawer(); break;
      case 'dr-open': app.curId = a.getAttribute('data-id'); app.ui.optFor = null; app.ui.confirmReset = false; closeDrawer(); renderAll(); saveLocalSoon(); break;
      case 'dr-del': app.ui.confirmDel = true; renderDrawer('[data-act="dr-del-yes"]'); break;
      case 'dr-del-no': app.ui.confirmDel = null; renderDrawer('[data-act="dr-del"]'); break;
      case 'dr-del-yes': deleteSelected(); break;
      case 'dr-save-all': saveCrafts(Object.keys(app.crafts)); break;
      case 'dr-save-sel': saveCrafts(Object.keys(app.ui.drSel || {})); break;
      case 'dr-sel-none': app.ui.drSel = {}; app.ui.confirmDel = null; renderDrawer('.x'); break;
      case 'dr-ren': app.ui.drRen = a.getAttribute('data-id'); renderDrawer('#dr-name'); break;
      case 'dr-ren-ok': renameDone(a.getAttribute('data-id'), true); break;
      case 'dr-ren-no': renameDone(a.getAttribute('data-id'), false); break;
    }
  });
  // "What drives the average" keeps its open state across re-renders
  document.addEventListener('toggle', function (e) { if (e.target && e.target.classList && e.target.classList.contains('cost-more')) app.ui.costMore = e.target.open; }, true);
  document.addEventListener('input', function (e) { if (e.target && e.target.id === 'imp-text') renderImportPreview(); });
  // build files: the picker, the build list, and files dropped on the dialog
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t && t.id === 'dr-file') { loadCrafts(t.files[0]); t.value = ''; return; }
    if (t && t.id === 'bld-file') { addBuildFiles(t.files); t.value = ''; return; }
    if (t && t.id === 'bld-pick') { var b = builds.find(function (x) { return x.id === t.value; }); if (b) { app.ui.bld = { id: b.id, step: buildStep(b) }; app.ui.bldDel = false; bldNote = null; renderBuilds('#bld-pick'); } }
  });
  ['dragenter', 'dragover'].forEach(function (ev) {
    document.addEventListener(ev, function (e) {
      if (!buildsOpen() || !e.target.closest || !e.target.closest('#bldbox')) return;
      e.preventDefault();
      var d = $('bld-drop'); if (d) d.classList.add('over');
    });
  });
  document.addEventListener('dragleave', function (e) { var d = $('bld-drop'), box = $('bldbox'); if (d && (!e.relatedTarget || !box.contains(e.relatedTarget))) d.classList.remove('over'); });
  document.addEventListener('drop', function (e) {
    if (!buildsOpen() || !e.target.closest || !e.target.closest('#bldbox')) return;
    e.preventDefault();
    var d = $('bld-drop'); if (d) d.classList.remove('over');
    addBuildFiles(e.dataTransfer && e.dataTransfer.files);
  });
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (!t || !t.hasAttribute || !t.hasAttribute('data-sel')) return;
    var id = t.getAttribute('data-sel');
    app.ui.drSel = app.ui.drSel || {};
    if (t.checked) app.ui.drSel[id] = 1; else delete app.ui.drSel[id];
    app.ui.confirmDel = null;
    renderDrawer('[data-sel="' + id + '"]');
  });
  // the Forge's market notes remember being opened or folded for the visit
  document.addEventListener('toggle', function (e) {
    if (!e.target || e.target.id !== 'p-intel') return;
    app.ui.intel = app.ui.intel || {};
    app.ui.intel[cur().id] = e.target.open;
  }, true);
  document.addEventListener('change', function (e) {
    var c = cur();
    var t = e.target;
    if (t.getAttribute && t.getAttribute('data-act') === 'buy-tier') { buyTier(t.getAttribute('data-id'), parseInt(t.value, 10)); return; }
    // the shopping list: tick what you've bought (kept with the craft), and show or hide prices
    if (t.hasAttribute && t.hasAttribute('data-chk')) {
      var gk = t.getAttribute('data-chk'), had = Object.keys(c.got || {}).length;
      c.got = c.got || {};
      if (t.checked) c.got[gk] = 1; else delete c.got[gk];
      touch(c);
      if (!had !== !Object.keys(c.got).length) renderPlan();   // the Untick all button comes or goes
      return;
    }
    if (t.getAttribute && t.getAttribute('data-act') === 'shop-prices') { app.ui.shopPx = t.checked; renderPlan(); return; }
    if (t.id === 'd-base') { c.base = t.value; revalidate(c, c.base); touch(c); renderDesign(); return; }
    if (t.id === 'd-ilvl') {
      var v = Math.max(1, Math.min(100, parseInt(t.value, 10) || 82));
      c.ilvl = v; revalidate(c, 'item level ' + v); touch(c); renderDesign(); return;
    }
    if (t.id === 'd-rf') { c.runeforge = t.checked; replan(c); touch(c); return; }
    if (t.id === 'd-astrid') {
      c.astrid = t.checked; replan(c); touch(c); renderDesign();
      var cb = $('d-astrid'); if (cb) cb.focus({ preventScroll: true });
      return;
    }
    if (t.id === 'd-serle') {
      c.serle = t.checked; boxesChanged(c, ' without Serle’s Triumph');
      var sb = $('d-serle'); if (sb) sb.focus({ preventScroll: true });
      return;
    }
    if (t.getAttribute('data-act') === 'd-tier') {
      var s = +t.getAttribute('data-s'), i = +t.getAttribute('data-i');
      c.targets[s][i] = { mi: +t.value };
      boxesChanged(c);
    }
  });
  document.addEventListener('keydown', function (e) {
    if (e.target && e.target.id === 'dr-name' && app.ui.drRen && (e.key === 'Enter' || e.key === 'Escape')) {
      e.preventDefault(); e.stopPropagation();
      renameDone(app.ui.drRen, e.key === 'Enter');
      return;
    }
    if (e.key !== 'Escape') return;
    if (copyBoxOpen()) { closeCopyBox(); e.preventDefault(); return; }
    if (importOpen()) { closeImport(); e.preventDefault(); return; }
    if (buildsOpen()) { closeBuilds(); e.preventDefault(); return; }
    if (newsOpen()) { closeNews(); e.preventDefault(); return; }
    if (specialsOpen()) { closeSpecials(); e.preventDefault(); return; }
    if (app.pk) { closePicker(); e.preventDefault(); return; }
    if (app.ui.move) { cancelMove(); e.preventDefault(); return; }
    if (slotsOpen()) { closeSlots(); e.preventDefault(); return; }
    if (!$('drawer').hidden) { closeDrawer(); e.preventDefault(); }
  });
  function setLeague(lg) {
    lg = E.leagueOf(lg);
    if (lg !== app.league && LG_NOTE[lg]) toast(LG_NOTE[lg], 7000);
    app.league = lg;
    E.setLeague(app.league);
    document.querySelectorAll('[data-lg]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-lg') === app.league)); });
    if (app.view === 'plan') renderPlanSteps();
    if (app.view === 'design') renderDesign();
    if (window.RefLedger) window.RefLedger.render();
    saveLocalSoon();
  }

  if ($('px-age')) $('px-age').textContent = priceAge();

  function renderAll() {
    if (app.view === 'design') renderDesign();
    if (app.view === 'plan') renderPlan();
    refreshBadges();
  }

  /* ---------- the Story screen: the Path of Exile 2 story at five lengths, and a fact at a time ---------- */
  var LORE_KEY = 'poe2-crafting-playbook-lore';   // { n: length picked, f: last fact shown } (an older value is just the fact)
  /* Written from poe2wiki.net, poewiki.net and pathofexile.com and fact-checked (October 2026); Acts 5 and 6 and the
     endgame from the game's quest texts on poe2db.tw and the 1.0 patch notes (December 2026). */
  var STORY = [
    { words: 50, title: "In 50 words", paragraphs: [
      "Wraeclast is a land of exiles and fallen empires, scarred by the Beast, an ancient corrupting power.",
      "Twenty years after an exile killed it, a new Beast grows. Escaping the gallows, you hunt it with a hooded stranger through forest, desert, jungle and islands to Oriath, and into the Beast’s own nightmare."
    ] },
    { words: 100, title: "In 100 words", paragraphs: [
      "Wraeclast is a ruined continent where the island of Oriath exiled its criminals. Power from the Beast, an ancient being under a mountain, destroyed the Eternal Empire, and probably the Vaal before it. In the first game, an exile killed the Beast, then fought the gods its death set free.",
      "Twenty years later, the Count of Ogham steals a Seed of Corruption, and a new Beast grows. You escape his gallows and chase it alongside a hooded stranger with secrets of his own: through a desert war, back in time to the Vaal, and to the Karui islands.",
      "The hunt leads to Oriath, and ends inside the Beast’s own nightmare."
    ] },
    { words: 250, title: "In 250 words", paragraphs: [
      "Wraeclast is a ruined continent where the island of Oriath used to send its criminals. The first game’s hero was one of these exiles.",
      "Under a mountain slept the Beast, the source of nearly all magic in Wraeclast. The Vaal, once the pinnacle of civilisation there, fell in a mysterious disaster linked to experiments by their queen Atziri and her thaumaturgist Doryani. The Eternal Empire that followed ended in the Cataclysm, when another thaumaturgist, Malachai, tried to seize the Beast’s power. In the first game, an exile killed the Beast, then fought the gods its death set free.",
      "Path of Exile 2 is set twenty years later. Count Geonor of Ogham steals a Seed of Corruption from a hooded stranger, and a new Beast grows. You are sentenced to hang, but your rope snaps. In Act 1 the stranger, the Hooded One, joins you, and you kill Geonor, but Oriana, who secretly controlled him, escapes with the Beast.",
      "In Act 2 you join a desert caravan against Jamanra, a long-dead leader Oriana has raised, and the Hooded One admits he is Sin, the god who created the Beast. In Act 3 you travel back in time to the Vaal and bring Doryani to the present. In Act 4 you sail to the Karui islands for the pieces of a weapon against the Beast.",
      "In Act 5 you fight through Oriath, where Oriana’s cult keeps the Beast, and kill its Saviour, Lumerius. But the Beast tears Wraeclast apart again, so in Act 6 you free your friends from its dreams, defeat Oriana and slay it. In the endgame, guided by Doryani, you cross the Atlas of Worlds to cleanse what’s left."
    ] },
    { words: 500, title: "In 500 words", paragraphs: [
      "Wraeclast, the setting of both Path of Exile games, is a ruined continent; its name is roughly Old English for “path of exile”. In the first game, the island of Oriath shipped its convicts there; its hero was one of them.",
      "Under a mountain slept the Beast, the source of nearly all magic in Wraeclast. The Vaal, once the pinnacle of civilisation there, drew on its powers for corruption and sacrifice. Their last queen, Atziri, wanted to live forever and sent huge numbers of sacrifices to her thaumaturgist, Doryani. Then the Vaal fell, for reasons still unclear.",
      "Later, the Eternal Empire rose on the Vaal ruins. When another thaumaturgist, Malachai, tried to seize the Beast’s power, the Cataclysm followed, destroying the Empire and leaving Wraeclast in ruins.",
      "In the first game, an exile defeated Malachai inside the Beast, and the Beast died. Its death woke the gods it had held down, and the exile went on to fight them.",
      "Path of Exile 2 begins twenty years later. Count Geonor of Ogham takes a Seed of Corruption from a hooded stranger. It grows into a new Beast, and a madness takes the Count, who hangs people for any crime.",
      "In Act 1 your rope snaps on the gallows. At Clearfell, a refugee camp, a woman named Una sends you into the forest, where you find that stranger, the Hooded One, bound to a tree. Una heals him and he joins you. You kill Geonor, part wolf by now, but Oriana, who secretly controlled him, escapes with the Beast.",
      "In Act 2 you travel with Sekhema Asala’s desert caravan. Oriana has raised Jamanra, long-dead leader of the outcast Faridun, whose army carries the Beast across the sands. You beat Jamanra twice and Asala beheads him, but Oriana slips away again. Then the Hooded One confesses: he is the god Sin, and he created the Beast.",
      "In Act 3, hoping the ancient Vaal knew how to stop it, you head into the jungle. A time portal takes you back to the city of Utzaal at the height of Atziri’s reign. From there you fight your way to Doryani, who battles you from a giant mechanical crab. Beaten, he joins you in the present.",
      "In Act 4 you sail to the Karui islands, gathering the pieces of an ancient weapon, the Instrument of the Third Edict. Oriana’s cult, the Twilight Order, is digging there, and a traitor reveals where they keep the Beast: Oriath. The rebuilt weapon gives off corruption, and the Karui chieftain Tavakai steals it, so you fight him.",
      "In Act 5 you land in Oriath and free Cedrus, a man the Order crucified, who leads you to a hideaway. You fight your way up from the slums and kill the cult’s Saviour, Lumerius, but Oriana and the Beast remain, and Wraeclast is torn apart again.",
      "In Act 6 you enter the dreams where the Beast holds Asala, Doryani and Tavakai, and free them. You defeat Oriana in her own dream, then slay the Beast. The Hooded One returns it to its Seed and destroys it, at the cost of his life.",
      "In the endgame you travel the Atlas of Worlds from Doryani’s Ziggurat Refuge, cleansing the corruption that’s left and following the trail of the Precursors, who made the Third Edict."
    ] },
    { words: 1000, title: "In 1,000 words", paragraphs: [
      "Wraeclast is the continent where both Path of Exile games are set. Its name is roughly Old English for “path of exile”. Off its coast lies Oriath, a small island whose Templar rulers used to send people convicted of crimes, big or small, across the sea. The first game’s hero was one of these exiles.",
      "Under a mountain slept the Beast, the source of nearly all magic in Wraeclast. The Vaal were once the pinnacle of civilisation there, and their magic drew on the Beast’s powers: corruption, gems and sacrifice. Their last queen, Atziri, wanted eternal youth and sent huge numbers of sacrifices to her thaumaturgist (a scholar of magic), Doryani. None survived his experiments. Then came the Fall, whose cause is unclear, though it is linked to those experiments and probably to the Beast.",
      "Later, the Eternal Empire built its capital, Sarn, on the Vaal ruins. The Purity Rebellion, led by Voll, overthrew the emperor. Voll spared the thaumaturgist Malachai, who promised an end to thaumaturgy. Instead, Malachai went into the Beast after its power, and the Cataclysm that followed destroyed the Empire and left Wraeclast in ruins. Sarn fell within an hour.",
      "In the first game, an exile faced Malachai inside the Beast, and the Beast’s death let the gods it had held down rise again. The exile went on to fight the awakened gods, and the campaign ended in Oriath: with the gods Innocence and Sin working together, the exile killed Kitava, the Insatiable, a cannibal god of the Karui.",
      "Path of Exile 2 is set about twenty years later. Oriath is thought abandoned, and Wraeclast has been free of corruption. But Count Geonor of Ogham, tempted by promises of power, plans to harness it again. Behind him stands Countess Oriana, leader of the Twilight Order, a secret cult in Oriath. It wants a “Utopia” free of Wraeclast’s gods, but it is really plotting to create a new Beast and another Cataclysm.",
      "It begins in Ogham. Geonor leads soldiers into the Grelwood, stabs a hooded stranger with a magic sword and takes a metal sphere from him. The sphere opens, and out comes the Seed of Corruption, which devours one of his men and grows. Geonor leaves the stranger magically bound to a tree and carries the creature off. A madness takes hold of him, and every crime becomes punishable by hanging.",
      "In Act 1 you are one of the condemned, but your rope snaps and you escape into the river. At Clearfell, a crowded refugee camp, a woman named Una asks you to search the forest. There you find the stranger, the Hooded One, bound to the Tree of Souls. You bring Una a ring from an ancient count’s grave, she heals him, and he joins you. In Geonor’s manor, his journal names Oriana. You kill Geonor, who fights partly as a wolf, but Oriana escapes with the Beast.",
      "In Act 2 the trail leads east to the Vastiri desert. You earn passage on the Ardura Caravan, a Maraketh tribe led by Sekhema Asala. The Maraketh leave flawed newborns in the dunes, and those outcasts, the Faridun, long to come back. Oriana has won them over by raising their long-dead leader Jamanra with corruption, and his army carries the Beast across the sands on the Dreadnought, a war caravan.",
      "Jamanra locks the Halani Gates; you and Asala open them and beat him. Aboard the Dreadnought, Jamanra cuts loose the part holding the Beast, and Oriana escapes again. You beat him a second time, and Asala beheads him. Then the Hooded One confesses: he is Sin, one of Wraeclast’s gods. “It was I who created the Beast,” he says.",
      "At the end of Act 2, the Hooded One says the ancient Vaal knew a way to stop corruption and the Beast, so in Act 3 you head into the jungle. With Alva Valai, an explorer of Vaal descent, you climb the Temple of Kopec, and a time portal sends you back to Utzaal at the height of Atziri’s reign.",
      "You fight through Utzaal and Aggorat to Doryani’s Black Chambers, where he climbs into a giant mechanical crab mid-fight. Beaten, he accepts that his empire will end that very day and comes with you to the present.",
      "In Act 4, Doryani helps you look for an ancient weapon against corruption, the Instrument of the Third Edict, whose pieces lie across the Karui islands. From Kingsmarch you sail to the islands on Captain Makoru’s ship and visit them in any order. On Arastas the Twilight Order is digging, and a traitor named Kanu gives away where they keep the Beast: Oriath. The Hooded One reforges the weapon, but it gives off corruption that maddens anyone nearby. The Karui chieftain Tavakai seizes it, and you fight him in three forms before the Hooded One cures him.",
      "In Act 5 you land at Oriath’s harbour, where the island’s fleet lies broken. The Twilight Order has crucified a man named Cedrus. You free him, and he leads you to the Hideaway, your base. From there you fight through slums, cisterns and an arena, speak to the god Innocence, and reach the estate of Dominus, once High Templar. Beneath it lies the Cradle of the Nine, where the Order raised its chosen “to usher in the new tomorrow”.",
      "In the Square of the Saviour you defeat Lumerius, the Saviour the Order was waiting for. But Oriana and the Beast remain, and Wraeclast is torn asunder once more.",
      "Act 6 begins in what’s left. Corruption covers everything, and the Beast holds the minds of Asala, Doryani and Tavakai. You enter each one’s dream, fight the version of them you find there, and free them. Then you follow Oriana into her own dream and defeat her. Last comes the Beast, in the Nexus of Nightmare. You slay it, and the Hooded One returns it to its Seed and destroys it, at the cost of his life. Wraeclast is safe from the Beast, once and for all.",
      "The endgame, played after the campaign, deals with what the Cataclysm left. From Doryani’s Ziggurat Refuge you travel the Atlas of Worlds, cleansing corruption. Doryani also sends you after the Precursors, the ancient makers of the Third Edict. You defeat the Arbiter of Ash in the Burning Monolith, then climb the Origin Tower, where the hardest fight waits: the Arbiter of Divinity.",
      "Other stories run alongside. After your first Ritual (an endgame side activity), a lost spirit named Aoife appears; the King in the Mists has claimed her body. And in the Conquerors of Wraeclast league you join the mercenary Varric, build a stronghold and an army, and try to stop an ancient Blood Lord from awakening."
    ] }
  ];
  /* Basic story facts, checked against poe2wiki.net, poewiki.net and pathofexile.com (October 2026), and for Acts 5 and 6
     against the quest texts on poe2db.tw (December 2026). */
  var LORE = [
    "Wraeclast is the continent where both Path of Exile games are set. It’s a cursed, hostile land: few people remain alive there, and fewer still remain sane.",
    "In the first game, the island nation of Oriath banished people it accused of crimes across the sea to Wraeclast. The heroes were those exiles, hence the name.",
    "Path of Exile 2 is set about 20 years after the first game, whose hero ended the story by defeating Kitava, the Insatiable, a cannibal god of the Karui.",
    "Path of Exile 2 opens in Ogham, where the cruel Count Geonor has sentenced your exile to hang. You escape by leaping into the water and wash up on a riverbank near the Clearfell Encampment.",
    "The trouble starts when Count Geonor ambushes a mysterious hooded figure and takes a metal sphere. It opens, releasing the Seed of Corruption, which your exile chases across Wraeclast.",
    "The Vaal were an ancient, advanced civilisation that mastered corruption, until their own ambition destroyed them. Path of Exile 2’s third act takes you through their jungle ruins.",
    "Queen Atziri ruled the Vaal. Her obsessive pursuit of eternal youth is blamed for the cataclysm that ended the Vaal civilisation overnight and cost millions of lives.",
    "After the Vaal fell, Azmeri migrants came down from the mountains and founded the Eternal Empire, building its capital, Sarn, on the bones of a Vaal city.",
    "The Eternal Empire was wiped out by the Cataclysm, a disaster linked to the thaumaturgist Malachai, before the first exiles ever reached Wraeclast’s corrupted shores.",
    "Why is Wraeclast so grim? Its very soil is steeped in dark, ancient power: the wildlife grows twisted and savage, and the dead are refused peace, rising to wander in hunger.",
    "You’ll meet many peoples: the Ezomyte clans of Ogham, the Maraketh of the Vastiri desert, the Karui of their island homeland, and Kalguuran settlers in the port town of Kingsmarch.",
    "Act 1 takes place in Ogham, a region of Wraeclast ruled by the cruel Count Geonor, who sentenced to death anyone who dared to question him.",
    "Clearfell, Act 1’s town, is a walled camp of survivors fleeing Count Geonor’s cruelty and the monsters in the woods. Renly the blacksmith and Una the mystic live there.",
    "Una fled to Clearfell after Count Geonor’s soldiers arrested her father for bringing in the harvest one day late.",
    "In Act 1 you free the Hooded One, left bound to the Tree of Souls in the Grelwood. Once he recovers, he follows you from town to town, identifying items for free and refunding passive points.",
    "Count Geonor is the “Mad Wolf of Ogham”: an ancient corrupting power has driven him mad, and he can turn into a wolf. You face him in his manor at the end of Act 1.",
    "Act 2 follows the Beast’s trail east into the Vastiri desert, where you travel with the Ardura Caravan of the Maraketh, a desert people, led by Sekhema Asala.",
    "The Faridun are outcasts of the Maraketh who still long to rejoin them. Countess Oriana won them over by promising to bring their long-dead leader Jamanra back to life.",
    "The Faridun built the Dreadnought, a huge war caravan that carries the Beast across the desert hunting corpses with divine power. Being so near the Beast has corrupted most of their army.",
    "Jamanra was a Faridun leader who long ago tried to unite the Faridun tribes and bring them back to the Maraketh. Raised by corruption, he is the final boss of Act 2.",
    "In Act 2 a huge sandstorm blocks the caravan’s way across the desert. You clear it by sounding the Horn of the Vastiri from the front of the caravan.",
    "Act 3 takes you into wild jungles that have swallowed the ruins of the ancient Vaal civilisation. Your base there is the Ziggurat Encampment, on top of a half-sunken ziggurat.",
    "In Act 3 you drain the waterways to reveal the drowned Vaal city of Utzaal, then step through a time portal to see the city as it was long ago.",
    "Doryani was Royal Thaumaturge to the Vaal queen Atziri, leading research into corruption, immortality and even time. Act 3 sends you back in time to find him.",
    "In Act 4 you sail from Kingsmarch to Ngamakanui, the Karui islands, to find the scattered pieces of an ancient weapon that could stand against the Beast.",
    "Act 4 is non-linear: you can sail to its islands in any order, from the serene sands of Whakapanu Island to the smouldering hellscape of the Isle of Kin.",
    "Acts 5 and 6 arrived with version 1.0 in December 2026. The three Interludes that stood in for them in early access are gone.",
    "Act 5 takes you to Oriath, the island that once shipped its convicts to Wraeclast. Its fleet now lies broken in the harbour, and the Twilight Order rules the streets.",
    "In Act 5 you free Cedrus, a man the Twilight Order crucified at Oriath’s harbour. He leads you to the Hideaway, the act’s town.",
    "In Act 5 you search the estate of Dominus, Oriath’s High Templar in the first game. The game says of him: “Dominus’ cruelty was only matched by his brilliance.”",
    "In Act 6 the Beast holds Asala, Doryani and Tavakai in dreams. You enter each dream and fight the version of them you find there to set them free.",
    "Act 6’s town is called All That Remains, and its line on the map reads “Wraeclast is torn asunder once more”.",
    "The endgame is set after a devastating cataclysm has left Wraeclast in ruin, consumed by creeping corruption. From the Ziggurat Refuge, where Doryani opens the Map Device, you set out to fight it.",
    "In the endgame Doryani sends you after the Precursors, the ancient makers of the Third Edict. The trail runs through the Burning Monolith, home of the Arbiter of Ash, to the Origin Tower and the Arbiter of Divinity.",
    "Ascendancy classes are earned in two trials: the Maraketh desert’s Trial of the Sekhemas, ending with Zarokh, the Temporal, and the Trial of Chaos, whose final foe is the Trialmaster.",
    "In the endgame’s Ritual story, the spirit Aoife asks for help: the King in the Mists holds her body, binding her to the Wildwood, so freeing her means facing him.",
    "The Genesis Tree, where Breach’s rings and belts with caster and minion mods grow, stands in the Monastery of the Keepers. Its line on the map reads “The Dreamer guides all who listen”.",
    "Version 1.0 added two classes: the Duelist (Knight, Master at Arms) and the Shadow (Assassin, Infiltrator)."
  ];
  var story = { n: 100, f: -1 };
  function loadStory() {
    try {
      var raw = localStorage.getItem(LORE_KEY);
      var o = raw && raw.charAt(0) === '{' ? JSON.parse(raw) : { f: parseInt(raw, 10) };
      if (o && STORY.some(function (x) { return x.words === o.n; })) story.n = o.n;
      if (o && o.f >= 0 && o.f < LORE.length) story.f = o.f;
    } catch (e) { /* storage blocked or a bad value: the defaults will do */ }
    if (!STORY.some(function (x) { return x.words === story.n; })) story.n = STORY[0].words;
  }
  function saveStory() { try { localStorage.setItem(LORE_KEY, JSON.stringify(story)); } catch (e) { /* storage blocked */ } }
  /* A different fact from the last one shown, this visit or the one before. */
  function nextFact() {
    if (!LORE.length) return;
    var i = Math.floor(Math.random() * LORE.length);
    if (LORE.length > 1 && i === story.f) i = (i + 1) % LORE.length;
    story.f = i; saveStory();
    $('s-fact').textContent = LORE[i];
  }
  function renderStory() {
    var v = STORY.find(function (x) { return x.words === story.n; }) || STORY[0];
    $('s-len').innerHTML = STORY.map(function (x) {
      return '<button type="button" data-act="story-len" data-n="' + x.words + '" aria-pressed="' + (x === v) + '">' + x.words.toLocaleString('en-US') + ' words</button>';
    }).join('');
    $('s-text').innerHTML = '<h2 class="vh">' + esc(v.title) + '</h2>' + v.paragraphs.map(function (p) { return '<p>' + esc(p) + '</p>'; }).join('');
    if (!$('s-fact').textContent) nextFact();
  }

  /* ---------- boot ---------- */
  loadLocal();
  if (!app.curId || !app.crafts[app.curId]) {
    var c0 = blankCraft('gloves');
    app.crafts[c0.id] = c0; app.curId = c0.id;
  }
  E.setLeague(app.league);
  document.querySelectorAll('[data-lg]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-lg') === app.league)); });
  var h0 = (location.hash || '').replace('#', '');
  if (h0 === 'forge') h0 = 'plan';
  if (h0 === 'plan' || h0 === 'design' || h0 === 'ref' || h0 === 'reference' || h0 === 'story') app.view = h0 === 'reference' ? 'ref' : h0;
  window.App = { get: function () { return app; }, league: function () { return app.league; }, leagueName: function () { return LG_NAME[app.league]; }, toast: toast, go: go, craftText: function () { return craftText(cur()); } };
  initFind();
  renderNewsDot();
  loadStory();
  go(app.view, { keepScroll: true });
  renderAll();
  initDb();
})();
