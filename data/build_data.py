"""Turn data/raw.json (from load.py) into data/data.json, the compact game data the app embeds.

Usage: python3 data/build_data.py
"""
import json, os, re, collections
HERE = os.path.dirname(os.path.abspath(__file__))
R = json.load(open(os.path.join(HERE, 'raw.json')))
M, V, E, B = R['mods'], R['veiled'], R['ess'], R['bases']
BLOOD, ANVIL, RENAMED = R.get('blood') or {}, R.get('anvil') or {}, R.get('renamed') or {}

CLASSES = [
  # id, name, group, PoB base types, essence class, bone
  ('helmet','Helmet','Armour', ['Helmet'], 'Helmet','Rib'),
  ('body','Body Armour','Armour', ['Body Armour'], 'Body Armour','Rib'),
  ('gloves','Gloves','Armour', ['Gloves'], 'Gloves','Rib'),
  ('boots','Boots','Armour', ['Boots'], 'Boots','Rib'),
  # 1.0 split shields into three item classes. They take the same essences, alloys and bones, so they stay one slot here
  ('shield','Shield','Off-hand', ['Tower Shield','Crest Shield','Targe'], 'TowerShield','Rib'),
  ('buckler','Buckler','Off-hand', ['Buckler'], 'Buckler','Rib'),
  ('focus','Focus','Off-hand', ['Focus'], 'Focus','Rib'),
  ('quiver','Quiver','Off-hand', ['Quiver'], 'Quiver','Jawbone'),
  ('ring','Ring','Jewellery', ['Ring'], 'Ring','Collarbone'),
  ('amulet','Amulet','Jewellery', ['Amulet'], 'Amulet','Collarbone'),
  ('belt','Belt','Jewellery', ['Belt'], 'Belt','Collarbone'),
  ('wand','Wand','Caster weapon', ['Wand'], 'Wand','Jawbone'),
  ('staff','Staff','Caster weapon', ['Staff'], 'Staff','Jawbone'),
  ('sceptre','Sceptre','Caster weapon', ['Sceptre'], 'Sceptre','Jawbone'),
  ('bow','Bow','Martial weapon', ['Bow'], 'Bow','Jawbone'),
  ('crossbow','Crossbow','Martial weapon', ['Crossbow'], 'Crossbow','Jawbone'),
  ('spear','Spear','Martial weapon', ['Spear'], 'Spear','Jawbone'),
  ('mace1','One Hand Mace','Martial weapon', ['One Hand Mace'], 'One Hand Mace','Jawbone'),
  ('mace2','Two Hand Mace','Martial weapon', ['Two Hand Mace'], 'Two Hand Mace','Jawbone'),
  ('qstaff','Quarterstaff','Martial weapon', ['Quarterstaff'], 'Warstaff','Jawbone'),
  ('talisman','Talisman','Martial weapon', ['Talisman'], 'Talisman','Jawbone'),
  # New in 1.0. Axes, claws and flails are in the game files too, but nothing drops them yet
  ('sword1','One Hand Sword','Martial weapon', ['One Hand Sword'], 'One Hand Sword','Jawbone'),
  ('sword2','Two Hand Sword','Martial weapon', ['Two Hand Sword'], 'Two Hand Sword','Jawbone'),
  ('dagger','Dagger','Martial weapon', ['Dagger'], 'Dagger','Jawbone'),
  ('trap','Trap','Martial weapon', ['Trap'], 'TrapTool','Jawbone'),
  # Their mods are in files of their own (OWN below). Jewels take two prefixes and two suffixes; flasks and charms are
  # never rare
  ('jewel','Jewel','Jewel', ['Jewel'], None,'Cranium'),
  ('flask','Flask','Flask or charm', ['Flask'], None, None),
  ('charm','Charm','Flask or charm', ['Charm'], None, None),
]
OWN = {'jewel': R['jewel'], 'flask': R['flask'], 'charm': R['charm']}
CAPS = {'jewel': [2, 2]}
MAGIC = {'flask', 'charm'}
# Liquid Emotions whose mod comes out Fractured (poe2db; PoB's file doesn't say)
EMOTION_FRACT = {'Potent Liquid Contempt', 'Ancient Potent Liquid Contempt'}
ARMOUR = ['helmet','body','gloves','boots','shield','buckler','focus']
JEWEL = ['ring','amulet','belt']
MARTIAL = ['bow','crossbow','spear','mace1','mace2','qstaff','talisman','sword1','sword2','dagger','trap']
CASTER = ['wand','staff','sceptre']
WEAPONS = MARTIAL + CASTER
def each(cs, ids): return {c: list(ids) for c in cs}
# Which alloy adds what where (the list on poe2db.tw/us/Stackable_Currency, patch 1.0.1)
ALLOYS = [
 ('Runic Alloy', {'ring':['AlloyMaximumRunicWard1'], 'amulet':['AlloyMaximumRunicWardPercent1'], 'belt':['AlloyRunicWardRechargeRate1']}),
 ('Adaptive Alloy', {'staff':['AlloyDamageAsExtraFireTwoHandWhileMissingRunicWard1'], 'wand':['AlloyDamageAsExtraFireWhileMissingRunicWard1'], 'sceptre':['X:AlloyPuppetMasterOnCommand1'], 'gloves':['AlloyAttackSpeedIfMissingWardRecently1']}),
 ('Protective Alloy', {**each(WEAPONS,['AlloyMaximumRunicWardWeapon1']), 'belt':['AlloyRecoverRunicWardOnCharmUse1'], 'shield':['AlloyRunicWardOnBlock1'], 'buckler':['AlloyRunicWardOnBlock1']}),
 ('Expansive Alloy', {'gloves':['AlloyRemnantPickupRange1'], 'body':['AlloyPresenceAreaOfEffect1'], 'helmet':['AlloyManaCostEfficiency1'], 'boots':['AlloyTemporaryMinionSkillLimit1']}),
 ('Swift Alloy', {'gloves':['AlloyCastSpeedGloves1'], 'ring':['AlloyAttackSpeedRing1'], **each(['shield','buckler','focus'],['AlloyTotemPlacementSpeed1'])}),
 ('Cyclonic Alloy', {'body':['AlloyReducedSlowPotency1'], 'boots':['AlloySkillEffectDuration1'], 'gloves':['AlloyDamagingAilmentDuration1'], 'helmet':['AlloyArchonDuration1']}),
 ('Prismatic Alloy', {'gloves':['AlloyElementalPenetration1'], **each(MARTIAL,['AlloyAilmentMagnitude1']), **each(['focus','staff','wand'],['AlloyExposureEffect1']), 'sceptre':['AlloyMinionDamagingAilmentMagnitude1']}),
 ('Mystic Alloy', {'helmet':['AlloySpellAreaOfEffect1'], 'gloves':['AlloyAttackAreaOfEffect1'], 'boots':['AlloySpiritOnBoots1'], 'quiver':['AlloyChanceToChain1'], **each(CASTER,['AlloyMaximumElementalInfusions1'])}),
 ('Sovereign Alloy', {**each(WEAPONS,['AlloyEffectOfSocketedAugments1']), **each(ARMOUR,['AlloyLocalWardIncreasePercent1']), **each(JEWEL,['AlloyEffectOfResistanceMods1'])}),
 ('Celestial Alloy', {**each(['staff','wand'],['AlloySpellLevelManaHybrid1']), **each(MARTIAL,['AlloyAccuracyCritChanceHybrid1'])}),
 ('Transcendent Alloy', {'staff':['AlloyCastSpeedDamageAsExtraColdHybrid1'], **each(['focus','wand'],['AlloyCastSpeedDamageAsExtraColdHybridOneHand1']), **each(MARTIAL,['AlloyAttributeIncreasedLocalPhysicalDamageHybrid1'])}),
 ("The Runebinder's Alloy", {'staff':['AlloyNaturesArchon1'], 'wand':['AlloyElementalSkillLimit1'], 'sceptre':['AlloyPuppeteerStacks1'], 'crossbow':['AlloyBallistaLimit1'], 'bow':['AlloyMarkEffect']}),
 ("The Runefather's Alloy", {**each(['mace1','mace2'],['AlloyRetainGlory1']), 'qstaff':['AlloyBellLimit1'], 'spear':['AlloyMeleeStrikeRange1'], 'talisman':['AlloyLightningDamageIgnites1']}),
]
# Mods the game has and PoB's files don't yet (side, level, text and range from poe2db.tw)
def extra(side, level, group, tags, text): return {'type':side,'level':level,'group':group,'modTags':tags,'_lines':[text]}
PUPPET = '%s%% Surpassing Chance to gain a Puppet Master stack whenever you use a Command Skill'
EXTRA = {
 'X:AlloyPuppetMasterOnCommand1': extra('Prefix', 25, 'MinionGainPuppetMasterOnCommand', ['minion'], PUPPET % '(30-50)'),
 'X:EssenceGrantedPassive': extra('Prefix', 1, 'EssenceGrantedPassive', [], 'Allocates a random Notable Passive Skill'),
 'X:MinionPuppetMasterOnCommand1': extra('Suffix', 55, 'MinionGainPuppetMasterOnCommand', ['minion'], PUPPET % '(20-35)'),
 'X:MinionPuppetMasterOnCommand2': extra('Suffix', 75, 'MinionGainPuppetMasterOnCommand', ['minion'], PUPPET % '(36-50)'),
}
# The ones among them that roll like any other mod: weight key -> ids (patch 1.0.1 added two to sceptres)
EXTRA_ROLL = {'sceptre': ['X:MinionPuppetMasterOnCommand1', 'X:MinionPuppetMasterOnCommand2']}
# Mods whose text the files leave as code, or get wrong
FIX_TEXT = {
 'AbyssModShieldUlamanSuffixLightningTakenAsPhysAndGlancingWhileActiveBlocking':
   ['(30-40)% of Physical damage taken as Lightning damage while Blocking', 'You take +(8-15)% of damage from Blocked Hits while Blocking'],
 'ConquerorsBeltMagebloodLegacy1': ["Grants a random Mage's Legacy (one of 14)"],
 # written for a roll of 1, but they roll 1 or 2 (poe2db)
 'ConquerorsMaceSlamsInflictImpales1': ['Impales (1-2) times on Hit with Slam Skills'],
 'AbyssModTalismanKurgalPrefixWarcriesEmpowerXAdditionalAttacks': ['Warcries Empower (1-2) additional Attacks'],
}
for t in (M, V, BLOOD):
    for k, l in FIX_TEXT.items():
        if k in t: t[k]['_lines'] = l
    for m in t.values():   # the game's wording, so a pasted item matches
        m['_lines'] = [re.sub(r'Spirit Reservation Efficiency$', 'Spirit Reservation Efficiency of Skills', l) for l in m.get('_lines') or []]
# The two essences patch 1.0.1 added (removes a random mod, adds its own)
SANGUAR = [
 ('Essence of the Sanguar', each(['staff','wand'], ['EssenceVampireCorruptedBloodWithEmpoweredSpells1'])),
 ('Bloodbound Essence', each(MARTIAL, ['EssenceVampireCorruptedBloodWithCriticalHits1'])),
]
# Runes that let an item roll an extra set of mods once socketed ("Can roll Marksman modifiers")
UNLOCK = [
 # rune, set name, weight key, classes
 ("Vorana's Carnage", 'Berserking', 'berserking', ['helmet']),
 ("Medved's Tending", 'Soul', 'soul', ['body']),
 ("Kolr's Hunt", 'Marksman', 'marksman', ['gloves']),
 ("Katla's Gloom", 'Decay', 'decay', ['gloves']),
 ("Uhtred's Sidereus", 'Chronomancy', 'chronomancy', ['boots']),
 ("Thrud's Might", 'Destruction', 'destruction', WEAPONS),
]
# Which Bloodvial puts which Bloodforged mods on an item (PoB's modTags)
VIAL = {'conquerors_karui_mod':'Komaki','conquerors_ezomyte_mod':'Eldra','conquerors_maraketh_mod':'Rithva','conquerors_vampire_mod':'Sevira'}
# The Genesis Tree's caster and minion mods hang on two tags every ring and belt carries. They don't roll like the
# others (only the tree crafts them), so the tags stay out of the pools and the mods get their own list (gen).
GENESIS = {'genesis_tree_caster':'Caster', 'genesis_tree_minion':'Minion'}
DROP = set(GENESIS) | {'not_for_sale','demigods','runeforged'}
KEYS = set()
for m in [m for t in (M, V, BLOOD, *OWN.values()) for m in t.values()]:
    for k in m.get('weightKey') or []: KEYS.add(k)
LICH = {'amanamu_mod':'Amanamu','ulaman_mod':'Ulaman','kurgal_mod':'Kurgal'}

def first_weight(m, tags):
    for k, w in zip(m.get('weightKey') or [], m.get('weightVal') or []):
        if k in LICH: continue
        if k in tags: return w
    return 0

# ---- bases
# Since 1.0 the files key bases by metadata id, and some names are shared by several bases (three Two-Stone Rings, two
# Studded Boots). The app needs one name per base, so those get their implicit or level after the name. g keeps the name
# the game shows, to import items; alias maps names from older saves.
def words_of(b):
    im = b.get('implicit') or ''
    m = re.search(r'% to (\w+(?: and \w+)?) Resistances?', im)
    if m: return m.group(1)
    m = re.search(r'Purity of \w+', im)
    if m: return m.group(0)
    if 'Bejewelled' in im: return 'jewel sockets'
    return None
bases = []   # (class id, app name, metadata id, base)
taken = {}
for cid, cname, grp, types, ecls, bone in CLASSES:
    named = collections.defaultdict(list)
    for mid, b in sorted(B.items()):
        n = b['name']
        if b.get('hidden') or b['type'] not in types or n.startswith('Runemastered') or n.startswith('Runeforged'): continue
        if (set(b['tags']) & {'not_for_sale','demigods'} and cid != 'jewel') or 'Demigod' in mid: continue   # Diamonds are "not for sale" too
        named[n].append((mid, b))
    for n, l in sorted(named.items()):
        if len(l) == 1:
            bases.append((cid, n) + l[0]); continue
        labels = [words_of(b) for _, b in l]
        if all(labels) and len(set(labels)) == len(l):
            for (mid, b), w in zip(l, labels): bases.append((cid, n + ' (' + w + ')', mid, b))
            continue
        # the same base at two levels, or one plain and one marked: the higher (or plain) one keeps the name
        l.sort(key=lambda x: (words_of(x[1]) is not None, -x[1]['req'].get('level', 0), x[0]))
        for i, (mid, b) in enumerate(l):
            bases.append((cid, n if i == 0 else n + ' (' + (words_of(b) or 'level %d' % b['req'].get('level', 0)) + ')', mid, b))
names = [x[1] for x in bases]
assert len(names) == len(set(names)), [n for n, c in collections.Counter(names).items() if c > 1]
# Names from before 1.0 (or a shared name that used to mean one of them) -> the app's name now
alias = {}
for old, new in RENAMED.items():
    if not old.startswith('Rune') and old not in names and new in names: alias[old] = new
for n, w in [('Two-Stone Ring','Cold and Lightning'), ('Shrouded Mail','Lightning'), ('Tournament Mail','Lightning'), ('Shrine Sceptre','Purity of Fire')]:
    assert n + ' (' + w + ')' in names, n
    alias[n] = n + ' (' + w + ')'
for old, new in [('Purity of Cold','Purity of Ice'), ('Purity of Lighting','Purity of Lightning')]:
    alias['Shrine Sceptre (' + old + ')'] = 'Shrine Sceptre (' + new + ')'
# Two bases now share the name Studded Boots; the level 28 one was called Steeltoe Boots
assert 'Studded Boots (level 28)' in names
alias['Steeltoe Boots'] = 'Studded Boots (level 28)'

# "Can roll Ring Modifiers" (Grasping Mail and its Verisium Anvil versions) gives the item the ring tag and the Genesis
# Tree's caster and minion tags (ItemCanAlsoRollRingMods in PoB's ModItemExclusive, and poe2db's pool for it), so ring
# mods roll on it too, the ones only the Genesis Tree puts on rings included.
RING_IMPLICIT = 'Can roll Ring Modifiers'
RING_TAGS = {'ring'} | set(GENESIS)
def rolls_ring(b):
    return RING_IMPLICIT in (b.get('implicit') or '')
def poolkey(b, ring=True):
    t = set(b['tags']) - DROP
    if rolls_ring(b): t = t | RING_TAGS if ring else t - RING_TAGS   # PoB's bases may carry the tags already
    return frozenset(t & KEYS)

pools = {}   # key -> index
pool_tags = []
pool_cls = []
genesis_pools = {}   # pool -> whether its bases carry the Genesis Tree's tags (every base of a pool must agree)
for cid, n, mid, b in bases:
    for k in [poolkey(b)] + ([poolkey(b, False)] if rolls_ring(b) else []):
        if k not in pools:
            pools[k] = len(pools); pool_tags.append(k); pool_cls.append(cid)
        g = bool(set(b['tags']) & set(GENESIS)) and not rolls_ring(b)   # Grasping Mail rolls them outright
        assert genesis_pools.setdefault(pools[k], g) == g, n

# ---- mods
mod_index = {}   # mod id -> idx
mod_rows = []
fam_index = {}   # (side, group) -> idx
fam_rows = []
texts = []
text_index = {}
siblings = collections.defaultdict(set)   # jewel mods that share a group
def tmpl(lines):
    return ' / '.join(re.sub(r'\(-?\d+(?:\.\d+)?--?\d+(?:\.\d+)?\)|-?\d+(?:\.\d+)?', '#', l) for l in lines)
def category(tags, txt):
    t = set(tags or [])
    low = txt.lower()
    if 'gem' in t or 'level of all' in low: return 'Skill levels'
    if 'minion' in t or 'allies' in low or 'minion' in low: return 'Minions & allies'
    if 'resistance' in t or 'resistance' in low: return 'Resistances'
    if 'attribute' in t or re.search(r'to (strength|dexterity|intelligence|all attributes)', low): return 'Attributes'
    if 'life' in t or 'life' in low: return 'Life'
    if 'mana' in t or 'mana' in low or 'spirit' in low: return 'Mana & spirit'
    if 'defences' in t or 'armour' in t or 'evasion' in t or 'energy_shield' in t or 'runic ward' in low or 'block' in low: return 'Defences'
    if 'critical' in t or 'critical' in low: return 'Critical'
    if 'speed' in t or 'speed' in low: return 'Speed'
    if 'caster' in t or 'spell' in low: return 'Spells'
    if 'attack' in t or 'damage' in t or 'physical' in t or 'damage' in low: return 'Damage'
    return 'Other'
def text_id(s):
    if s not in text_index:
        text_index[s] = len(texts); texts.append(s)
    return text_index[s]
# What the trade site calls each line of a mod: "<hash>", then c or d when it lists that stat apart as crafted or
# desecrated too, "@n" for the nth line, "-" in front when the site words it the
# other way round (it only knows "increased", so "20% reduced" is -20). Only stats the site can search for.
TRADE = R['trade']
def trade_of(m):
    lines, out = m.get('_lines') or [], []
    for h, tx in sorted((m.get('tradeHashes') or {}).items()):
        if h not in TRADE or not tx or not tx[0]: continue
        at = next((i for i, l in enumerate(lines) if tx[0].endswith(l)), None)
        if at is None: continue
        neg = any(a in tx[0] and b in TRADE[h][0] and a not in TRADE[h][0] for a, b in (('reduced', 'increased'), ('less', 'more')))
        out.append(('-' if neg else '') + h + TRADE[h][1] + ('@%d' % at if at else ''))
    return sorted(out, key=lambda x: int(x.split('@')[1]) if '@' in x else 0)
# Families are a side and a group, plus where the mods live: jewels, flasks and charms have their own mods under the same
# groups. A radius jewel's mods say who gets them ("Small Passive Skills in Radius also grant")
NODE = {1: 'Small Passive Skills in Radius also grant ', 2: 'Notable Passive Skills in Radius also grant '}
# What a catalyst's quality raises, in the order of the engine's CATALYST list: a family's `q` has a bit for each
QUALITY = ['attack', 'attribute', 'caster', 'chaos', 'cold', 'defences', 'fire', 'life', 'lightning', 'mana', 'minion', 'physical', 'speed']
def add_mod(mid, m, src, lich=None, own=''):
    if mid in mod_index:
        r = mod_rows[mod_index[mid]]
        r['src'] |= src
        return mod_index[mid]
    side = 0 if m['type'] == 'Prefix' else 1
    lines = m.get('_lines') or []
    cat = category(m.get('modTags'), ' '.join(lines))
    lines = [NODE.get(m.get('nodeType'), '') + l.strip() for l in lines]
    if own == 'jewel' and len(lines) > 1 and lines[0].endswith(' to'):   # one sentence on two lines
        lines = [' '.join(lines)]
    fk = (side, m['group'], own)
    if own == 'jewel':   # one tier each: two mods of a group are two mods, and an item takes one of them
        fk += (mid,); siblings[(side, m['group'], re.sub(r'^\w:', '', mid).startswith('JewelRadius'))].add(fk)
    if fk not in fam_index:
        fam_index[fk] = len(fam_rows)
        fam_rows.append({'s': side, 'g': ':'.join(fk[2:]) if own == 'jewel' else own + ':' + m['group'] if own else m['group'], 't': tmpl(lines), 'c': cat, 'lv': -1})   # saves name a family by side and g
    f = fam_index[fk]
    # family template from highest level tier seen
    if m['level'] > fam_rows[f]['lv']:
        fam_rows[f]['lv'] = m['level']; fam_rows[f]['t'] = tmpl(lines)
    row = {'id': mid, 's': side, 'f': f, 'l': m['level'], 'x': text_id(' / '.join(lines)), 'src': src}
    if lich: row['lich'] = lich
    q = sum(1 << i for i, t in enumerate(QUALITY) if t in (m.get('modTags') or []))
    if q: fam_rows[f]['q'] = fam_rows[f].get('q', 0) | q
    row['tr'] = trade_of({**m, '_lines': lines})
    mod_index[mid] = len(mod_rows); mod_rows.append(row)
    return mod_index[mid]

# srcBits of a mod: how it can get onto an item
ROLL, ESS, ALLOY, LICHM, GEN, OTHER, BLOODM, RUNE = 1, 2, 4, 8, 16, 32, 64, 128
def affix(m): return m.get('type') in ('Prefix','Suffix')
pool_mods = [[] for _ in pool_tags]
desec_mods = [[] for _ in pool_tags]
gen_mods = [[] for _ in pool_tags]     # [mod, 0 caster | 1 minion]: only the Genesis Tree crafts them
other_mods = [[] for _ in pool_tags]   # Otherworldly: an Altered Collarbone (or the Genesis Tree) can offer them
blood_mods = [[] for _ in pool_tags]   # [mod, vial]: Bloodforged, from a Bloodvial and the Reforging Bench
rune_mods = [{} for _ in pool_tags]    # rune -> mods it lets the item roll
for pi, tags in enumerate(pool_tags):
    cid = pool_cls[pi]
    own = cid if cid in OWN else ''
    if own:
        for mid, m in sorted(OWN[own].items()):
            if affix(m) and first_weight(m, tags) > 0: pool_mods[pi].append(add_mod(own[0].upper() + ':' + mid, m, ROLL, own=own))
        for mid, m in sorted(V.items()):
            if affix(m) and mid.startswith('AbyssMod') and first_weight(m, tags) > 0:
                desec_mods[pi].append(add_mod('V:'+mid, m, LICHM, 'Abyss', own))
        continue
    for mid, m in sorted(M.items()):
        if affix(m) and first_weight(m, tags) > 0:
            pool_mods[pi].append(add_mod(mid, m, ROLL))
    for key, ids in EXTRA_ROLL.items():
        if key in tags: pool_mods[pi] += [add_mod(i, EXTRA[i], ROLL) for i in ids]
    rolls = set(pool_mods[pi])
    for mid, m in sorted(V.items()):
        if not affix(m): continue
        if mid.startswith('AbyssMod') and first_weight(m, tags) > 0:
            lich = next((LICH[t] for t in m.get('modTags', []) if t in LICH), None)
            desec_mods[pi].append(add_mod('V:'+mid, m, LICHM, lich))
        elif mid.startswith('GenesisTree') and cid in JEWEL and first_weight(m, tags | {'breach_desecration'}) > 0:
            other_mods[pi].append(add_mod('V:'+mid, m, OTHER))
    if genesis_pools[pi]:
        for i, tag in enumerate(GENESIS):
            for mid, m in sorted(M.items()):
                if affix(m) and tag in (m.get('weightKey') or []) and first_weight(m, tags) == 0 and first_weight(m, tags | {tag}) > 0:
                    gen_mods[pi].append([add_mod(mid, m, GEN), i])
    for mid, m in sorted(BLOOD.items()):
        if affix(m) and first_weight(m, tags) > 0:
            vials = [VIAL[t] for t in m.get('modTags', []) if t in VIAL]
            blood_mods[pi].append([add_mod('B:'+mid, m, BLOODM), ' or '.join(vials)])
    for rune, setname, tag, cs in UNLOCK:
        if cid not in cs: continue
        l = [add_mod(mid, m, RUNE) for mid, m in sorted(M.items())
             if affix(m) and tag in (m.get('weightKey') or []) and first_weight(m, tags) == 0 and first_weight(m, tags | {tag}) > 0]
        if l: rune_mods[pi][rune] = [x for x in l if x not in rolls]

# ---- essences
ESS_CLASS = {c[4]: c[0] for c in CLASSES}
def ess_tier(name):
    if name.startswith('Lesser '): return 'lesser'
    if name.startswith('Greater '): return 'greater'
    if name.startswith('Perfect '): return 'perfect'
    if name in ('Essence of Hysteria','Essence of Delirium','Essence of Horror','Essence of Insanity','Essence of the Breach'): return 'corrupted'
    if name == 'Essence of the Abyss': return None   # adds a Mark the next desecration replaces, not a mod
    return 'normal'
essences = []
for k, e in sorted(E.items()):
    tier = ess_tier(e['name'])
    if not tier: continue
    cmap = {}
    for ec, mid in sorted((e.get('mods') or {}).items()):
        cid = ESS_CLASS.get(ec)
        if not cid: continue
        if mid == 'EssenceDisplayDefences3':
            cmap[cid] = 'DEF3'
            continue
        m = M.get(mid) or EXTRA.get('X:' + mid)
        if not m: continue
        cmap[cid] = add_mod(mid if mid in M else 'X:' + mid, m, ESS)
    if cmap:
        essences.append({'n': e['name'], 'tier': tier, 'lvl': e.get('tierLevel'), 'm': cmap})
# The Perfect Essence of the Infinite adds one of three at random, so it's listed once per attribute with its odds (of)
for a in ('Strength', 'Dexterity', 'Intelligence'):
    mid = 'EssencePercent' + a + '1'
    essences.append({'n': 'Perfect Essence of the Infinite', 'tier': 'perfect', 'lvl': M[mid]['level'], 'of': 3, 'm': {'amulet': add_mod(mid, M[mid], ESS)}})
for name, cmap in SANGUAR:
    essences.append({'n': name, 'tier': 'corrupted', 'lvl': max(M[i[0]]['level'] for i in cmap.values()), 'm': {c: add_mod(i[0], M[i[0]], ESS) for c, i in cmap.items()}})
# Greater Essence of Enhancement -> per pool, the (68-79)% local defence tier
def68 = {}
for pi in range(len(pool_tags)):
    for mi in pool_mods[pi]:
        txt = texts[mod_rows[mi]['x']]
        if re.match(r'^\(68-79\)% increased (Armour|Evasion|Energy Shield)', txt) and '/' not in txt:
            def68[pi] = mi
for e in essences:
    for c, v in list(e['m'].items()):
        if v == 'DEF3': e['m'][c] = 'DEF3'
# ---- alloys
alloys = []
for name, cmap in ALLOYS:
    out = {}
    for c, ids in cmap.items():
        out[c] = [add_mod(i, {**M, **EXTRA}[i], ALLOY) for i in ids]
    alloys.append({'n': name, 'm': out})
# ---- liquid emotions: on a rare jewel they work like an alloy, and what they add depends on the base. Two of them can
# add a prefix or a suffix (of: 2)
for k, e in sorted(R['emotions'].items(), key=lambda x: int(re.search(r'\d+', x[0]).group())):
    out = {}
    for base, sides in e['mods'].items():
        l = [add_mod('J:' + sides[s], R['jewel'][sides[s]], ALLOY, own='jewel') for s in ('Prefix', 'Suffix') if s in sides]
        if l: out[('Time-Lost ' if e['radiusJewel'] else '') + base] = l
    row = {'n': e['name'], 'm': {}, 'b': out}
    if e['name'] in EMOTION_FRACT: row['fract'] = 1
    alloys.append(row)

# ---- base rows
def anvil_versions(mid, b):
    """What the Verisium Anvil can make of a base: its own Runeforged versions (a name shared by several bases lists
    them all, so keep the ones whose id starts with this base's), the one with the most Runic Ward first."""
    l = []
    for x in ANVIL.get(b['name']) or []:
        v = B.get(x['baseTypeId'])
        if v and not v.get('hidden') and v['name'].startswith('Runeforged') and v not in l: l.append((x['baseTypeId'], v))
    own = [v for i, v in l if i.startswith(mid + 'Verisium')] or [v for i, v in l]
    out = []
    for v in own:
        if v not in out: out.append(v)
    out.sort(key=lambda v: -(v.get('armour') or {}).get('Ward', 0))
    return out
def extra_implicit(v, b):
    """Implicit lines the Runeforged version has and the base doesn't."""
    had = set((b.get('implicit') or '').split('\n'))
    return [l for l in (v.get('implicit') or '').split('\n') if l and l not in had]
GENESIS_BASE = re.compile(r'Four(Ring|Amulet|Belt)B\d')   # bases only the Genesis Tree makes
base_rows = []
for cid, n, mid, b in sorted(bases, key=lambda t: (t[0], t[3].get('subType') or '', t[3]['req'].get('level', 0), t[1])):
    sub = b.get('subType') or ''
    if cid == 'shield': sub = b['type'] + ' · ' + sub
    row = {'n': n, 'c': cid, 'sub': sub, 'lv': b['req'].get('level', 0),
           'rq': [b['req'].get('str',0), b['req'].get('dex',0), b['req'].get('int',0)],
           'p': pools[poolkey(b)]}
    if b['name'] != n: row['g'] = b['name']
    if b.get('armour'): row['ar'] = b['armour']
    if b.get('weapon'): row['wp'] = b['weapon']
    if b.get('implicit'): row['im'] = b['implicit']
    if cid == 'jewel': row['sub'] = 'Time-Lost' if 'radius_jewel' in b['tags'] else ''
    if b.get('flask'): row['fl'] = b['flask']
    if b.get('charm'): row['ch'] = {k: (', '.join(v) if isinstance(v, list) else v) for k, v in b['charm'].items()}
    if rolls_ring(b): row['rp'] = pools[poolkey(b, False)]   # its pool without the ring mods, to tell them apart
    if GENESIS_BASE.search(mid) or n.endswith('Breach Ring'): row['tree'] = 1
    if words_of(b) == 'jewel sockets' or 'cannot gain augment' in (b.get('implicit') or '').lower(): row['ns'] = 1   # no augment sockets
    av = anvil_versions(mid, b)
    if av:
        key = 'rf' if av[0].get('armour') else 'rfw'
        row[key] = av[0].get('armour') or av[0].get('weapon')
        if len(av) > 1:   # several versions to choose from at the Anvil
            row['rfo'] = [{**(v.get('armour') or v.get('weapon')), **({'im': extra_implicit(v, b)} if extra_implicit(v, b) else {})} for v in av]
    base_rows.append(row)

out = {
  'src': os.environ.get('POB_SRC') or 'Path of Building PoE2 data, dev branch ' + (R.get('pob') or 'unknown'),
  'classes': [{'id': c[0], 'n': c[1], 'g': c[2], 'bone': c[5], **({'cap': CAPS[c[0]]} if c[0] in CAPS else {}), **({'mg': 1} if c[0] in MAGIC else {})} for c in CLASSES],
  'bases': base_rows,
  'fams': [{k: v for k, v in f.items() if k != 'lv'} for f in fam_rows],
  'mods': [[r['s'], r['f'], r['l'], r['x'], r['src']] + ([r['lich']] if r.get('lich') else []) for r in mod_rows],
  'ids': [r['id'] for r in mod_rows],
  'texts': texts,
  'pools': pool_mods,
  'desec': desec_mods,
  'gen': gen_mods,
  'other': other_mods,
  'blood': blood_mods,
  'rune': rune_mods,
  'alias': alias,
  'def68': def68,
  'ess': essences,
  'alloys': alloys,
}
assert not [v for v in siblings.values() if len(v) > 1], 'two jewel mods share a group: the app would let an item have both'
# Trade ids: per family when every tier has the same ones, else per mod
fam_tr = collections.defaultdict(set)
for r in mod_rows: fam_tr[r['f']].add(' '.join(r['tr']))
out['tr'] = [next(iter(fam_tr[f])) if len(fam_tr[f]) == 1 else None for f in range(len(fam_rows))]
out['trm'] = {i: ' '.join(r['tr']) for i, r in enumerate(mod_rows) if len(fam_tr[r['f']]) > 1 and r['tr']}
# Mods that were in the app once and that nothing puts on an item any more: id -> [side, text]. Saved crafts can still hold
# them, and the app says what they were. Refreshing the data moves a mod here (or back) by itself.
RETIRED = os.path.join(HERE, 'retired.json')
DATA = os.path.join(HERE, 'data.json')
retired = json.load(open(RETIRED)) if os.path.exists(RETIRED) else {}
if os.path.exists(DATA):
    last = json.load(open(DATA))
    for mid, m in zip(last['ids'], last['mods']): retired.setdefault(mid, [m[0], last['texts'][m[3]]])
retired = {k: v for k, v in sorted(retired.items()) if k not in mod_index}
out['gone'] = retired
open(RETIRED, 'w').write('{\n' + ',\n'.join(json.dumps(k) + ': ' + json.dumps(v) for k, v in retired.items()) + '\n}\n')
s = json.dumps(out, separators=(',', ':'), sort_keys=True)
open(DATA, 'w').write(s)
print('bytes', len(s), 'retired', len(retired), 'bases', len(base_rows), 'pools', len(pool_tags), 'mods', len(mod_rows), 'fams', len(fam_rows), 'texts', len(texts), 'ess', len(essences))
print(collections.Counter(r['c'] for r in base_rows))
