"""Read Path of Building's PoE2 Lua data files into data/raw.json.

Usage:  python3 data/load.py [path/to/PathOfBuilding-PoE2/src/Data]
Needs:  pip install lupa
The default path is vendor/pob/src/Data (see scripts/fetch-pob.sh).
"""
import collections
import glob
import json
import os
import subprocess
import sys

import lupa

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
D = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'vendor', 'pob', 'src', 'Data')
lua = lupa.LuaRuntime(unpack_returned_tuples=True)


def conv(o):
    """Lua table -> list (array tables) or dict (keyed tables; numeric keys go to '_lines')."""
    if lupa.lua_type(o) != 'table':
        return o
    keys = list(o.keys())
    if keys and all(isinstance(k, int) for k in keys) and sorted(keys) == list(range(1, len(keys) + 1)):
        return [conv(o[k]) for k in sorted(keys)]
    d, arr = {}, []
    for k in keys:
        v = conv(o[k])
        if isinstance(k, int) and k <= 1000:   # bigger ones are ids (a stat's trade hash), not positions
            arr.append((k, v))
        else:
            d[str(k)] = v
    if arr:
        d['_lines'] = [v for _, v in sorted(arr)]
    return d


def load_return(path):
    """Files like ModItem.lua are `return { ... }`."""
    with open(path, encoding='utf-8') as f:
        return conv(lua.execute(f.read()))


def load_optional(path):
    """The same, for a file older PoB versions don't have."""
    return load_return(path) if os.path.exists(path) else {}


def load_bases():
    """Bases/*.lua are `return function(itemBases) ... end`: call each with one shared table. Since 1.0 the table is
    keyed by metadata id, with the base's name in `name` (several bases can share one)."""
    tbl = lua.table()
    for p in sorted(glob.glob(os.path.join(D, 'Bases', '*.lua'))):
        with open(p, encoding='utf-8') as f:
            lua.execute(f.read())(tbl)
    return conv(tbl)


def pob_version():
    """'cce19dd (Dec 24, 2026)': the commit the data comes from, or None outside a git checkout."""
    r = subprocess.run(['git', '-C', D, 'log', '-1', '--date=format:%b %-d, %Y', '--format=%h (%cd)'], capture_output=True, text=True)
    return r.stdout.strip() or None


if __name__ == '__main__':
    if not os.path.isdir(D):
        sys.exit('PoB data folder not found: %s\nRun scripts/fetch-pob.sh first, or pass the path.' % D)
    mods = load_return(os.path.join(D, 'ModItem.lua'))
    veiled = load_return(os.path.join(D, 'ModVeiled.lua'))
    ess = load_return(os.path.join(D, 'Essence.lua'))
    bases = load_bases()
    blood = load_optional(os.path.join(D, 'ModBloodmarked.lua'))      # Bloodforged mods (Bloodmarks)
    anvil = load_optional(os.path.join(D, 'VerisiumCrafts.lua'))      # what each base becomes at the Verisium Anvil
    renamed = load_optional(os.path.join(D, 'RenamedBases_1_0.lua'))  # pre-1.0 base names -> their 1.0 names
    more = {k: load_return(os.path.join(D, f)) for k, f in [('jewel', 'ModJewel.lua'), ('flask', 'ModFlask.lua'), ('charm', 'ModCharm.lua'), ('emotions', 'LiquidEmotions.lua')]}
    stats = load_return(os.path.join(D, 'TradeSiteStats.lua'))        # every stat the trade site can search for
    trade = {}   # stat hash -> [text, how else it can be listed: c crafted, d desecrated]
    for kind, letter in (('explicit', ''), ('crafted', 'c'), ('desecrated', 'd')):
        for e in (e for g in stats for e in g['entries'] if e['id'].startswith(kind + '.stat_')):
            h = e['id'][len(kind) + 6:]
            if letter and h not in trade: continue
            trade.setdefault(h, [e['text'], ''])
            if letter not in trade[h][1]: trade[h][1] += letter
    out = os.path.join(HERE, 'raw.json')
    with open(out, 'w') as f:
        json.dump({'mods': mods, 'veiled': veiled, 'ess': ess, 'bases': bases, 'blood': blood, 'anvil': anvil, 'renamed': renamed, **more, 'trade': trade, 'pob': pob_version()}, f)
    print('wrote', out, '| mods', len(mods), 'veiled', len(veiled), 'bloodforged', len(blood), 'essences', len(ess), 'bases', len(bases),
          'jewel mods', len(more['jewel']), 'emotions', len(more['emotions']), 'flask mods', len(more['flask']), 'charm mods', len(more['charm']), 'trade stats', len(trade))
    c, h = collections.Counter(), collections.Counter()
    for b in bases.values():
        c[b.get('type')] += 1
        if b.get('hidden'):
            h[b.get('type')] += 1
    for t in sorted(c, key=str):
        print(f"  {str(t):20s} total {c[t]:4d} hidden {h[t]:3d}")
