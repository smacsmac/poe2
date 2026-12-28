/* Craft files: My crafts saved to a .json file, to keep or to give to a friend, and read back.
   { app, v, saved: ISO date, crafts: [craft] }, each craft in the shape packCraft (app.js) stores. A file can come from
   anywhere, so parse() keeps only the fields the app knows, with the right type and a sane size; unpackCraft then
   checks the mods and the base against the game data. No DOM here, so node tests can use it. */
(function (root) {
  'use strict';
  var APP = 'poe2-crafting-playbook', LIMITS = { bytes: 4 << 20, crafts: 300, hist: 60, mods: 12, text: 300 };

  function str(v, n) { return typeof v === 'string' ? v.slice(0, n || LIMITS.text) : undefined; }
  function num(v, lo, hi) { return typeof v === 'number' && isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined; }
  function int(v, lo, hi) { v = num(v, lo, hi); return v === undefined ? undefined : Math.round(v); }
  function flag(v) { return v ? 1 : undefined; }
  function list(v, n) { return Array.isArray(v) ? v.slice(0, n) : []; }
  function obj(v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : null; }
  function key(k) { return typeof k === 'string' && k.length <= 80 && !/^(__proto__|constructor|prototype)$/.test(k); }

  function mod(m, i, all) {
    m = obj(m);
    if (!m) return null;
    var own = typeof m.id === 'string' && /^[\w-]{1,40}$/.test(m.id) && all.findIndex(function (x) { return x && x.id === m.id; }) === i;
    return { id: own ? m.id : 'f' + i + '-' + (Math.random() * 1e6 | 0), s: m.s === 1 ? 1 : 0, mk: m.mk === 'keep' || m.mk === 'junk' ? m.mk : 'auto',
      k: str(m.k, 120), ps: m.ps === 'junk' ? 'junk' : flag(m.ps), c: flag(m.c), d: flag(m.d), f: flag(m.f), e: flag(m.e), fo: str(m.fo, 120) };
  }
  function state(st) {
    st = obj(st);
    if (!st) return null;
    var done = {};
    Object.keys(obj(st.d) || {}).slice(0, 30).forEach(function (k) { if (key(k) && st.d[k]) done[k] = true; });
    return { r: st.r === 'magic' || st.r === 'rare' ? st.r : 'none', m: list(st.m, LIMITS.mods).map(mod).filter(Boolean), d: done, sk: list(st.sk, 12).filter(key) };
  }
  function spend(sp) {
    return Array.isArray(sp) ? sp.slice(0, 20).filter(function (q) { return Array.isArray(q) && key(q[0]) && num(q[1], 0, 1e4) !== undefined; }).map(function (q) { return [q[0], num(q[1], 0, 1e4)]; }) : undefined;
  }
  function folded(hs) {
    hs = obj(hs);
    if (!hs || !obj(hs.sp)) return undefined;
    var sp = {};
    Object.keys(hs.sp).slice(0, 200).forEach(function (k) { var n = num(hs.sp[k], 0, 1e5); if (key(k) && n !== undefined) sp[k] = n; });
    return { sp: sp, b: int(hs.b, 0, 1e5) || 0, x: int(hs.x, 0, 1e5) || 0 };
  }
  function entry(h) {
    h = obj(h);
    if (!h || !obj(h.st)) return null;
    return { t: str(h.t) || '', o: str(h.o) || '', e: h.e ? 1 : 0, st: state(h.st), ps: state(h.ps), sl: false, a: h.a === undefined ? undefined : h.a ? 1 : 0, z: h.z === undefined ? undefined : h.z ? 1 : 0,
      u: int(h.u, 0, 3), sp: spend(h.sp), b: flag(h.b), y: flag(h.y), buy: flag(h.buy) };
  }
  function clean(o) {
    o = obj(o);
    if (!o || !key(o.cls) || !key(o.base)) return null;
    return JSON.parse(JSON.stringify({
      v: 2, id: /^[\w-]{4,40}$/.test(o.id) && key(o.id) ? o.id : undefined, cls: o.cls, base: o.base, ilvl: int(o.ilvl, 1, 100) || 82, rf: !!o.rf, as: flag(o.as), se: flag(o.se),
      t: [0, 1].map(function (s) { return list((Array.isArray(o.t) ? o.t : [])[s], 8).map(function (x) { return obj(x) && key(x.k) ? { k: x.k } : null; }); }),
      st: state(o.st), ps: state(o.ps), sl: false, h: list(o.h, LIMITS.hist).map(entry).filter(Boolean),
      su: int(o.su, 0, 3), bu: flag(o.bu), sx: str(o.sx, 60), nm: str(o.nm, 60), na: flag(o.na), g: Array.isArray(o.g) ? o.g.filter(key).slice(0, 60) : undefined,
      hd: int(o.hd, 0, 1e5) || undefined, h0: o.hd ? state(o.h0) : undefined, hs: folded(o.hs), at: num(o.at, 0, 8.64e15) || 0, dev: ''
    }));
  }

  /* The file's text for these packed crafts. */
  function pack(crafts, when) { return JSON.stringify({ app: APP, v: 1, saved: (when || new Date()).toISOString(), crafts: crafts }, null, 1); }
  /* -> { crafts: [packed craft], bad: how many entries weren't one } or { error: 'json' | 'other' | 'empty' | 'toobig' } */
  function parse(text) {
    if (typeof text !== 'string') return { error: 'json' };
    if (text.length > LIMITS.bytes) return { error: 'toobig' };
    var o;
    try { o = JSON.parse(text.replace(/^\uFEFF/, '')); } catch (e) { return { error: 'json' }; }
    if (!obj(o) || o.app !== APP || !Array.isArray(o.crafts)) return { error: 'other' };
    var all = o.crafts.slice(0, LIMITS.crafts), out = all.map(clean).filter(Boolean);
    return out.length ? { crafts: out, bad: o.crafts.length - out.length } : { error: 'empty' };
  }
  /* Whether two packed crafts are the same: everything but the ids, who saved it and when. */
  function same(a, b) {
    var f = function (c) { return JSON.stringify(Object.assign({}, c, { at: 0, dev: 0 }), function (k, v) { return k === 'id' ? undefined : v; }); };
    return f(a) === f(b);
  }

  var api = { pack: pack, parse: parse, same: same, LIMITS: LIMITS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.CraftFile = api;
})(typeof window !== 'undefined' ? window : globalThis);
