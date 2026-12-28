/* Special crafts: ready-made designs for items that sell, each with market notes for the Forge.
   Targets name a mod family by its text template (data.json fams[].t) and a tier label (T1, T2, Alloy, Essence,
   Otherworldly, Bloodforged...); the app resolves them on the base at its item level. The notes come from Maxroll's 1.0
   build guides (the gear in their planners) and poe.ninja's class shares, read in December 2026 (patch 1.0.1); play
   shares move, so they say where they come from and when.
   prio: what makes the item good, best first: { m: label, f: [family templates that count], min: tier to aim for
   (2 = T2 or better), tip, alt: a good alternative when the top ones don't land }. avoid: mods to skip. */
(function (root) {
  var CHECKED = 'December 28, 2026';
  var NINJA = ['poe.ninja: Conquerors of Wraeclast builds', 'https://poe.ninja/poe2/builds/conquerorsofwraeclast'];
  var TREE = ['poe2db: the Genesis Tree', 'https://poe2db.tw/us/The_Genesis_Tree'];
  var BREACH = ['Maxroll: Breach and the Genesis Tree (1.0)', 'https://maxroll.gg/poe2/resources/breach'];
  function guide(name, slug) { return ['Maxroll: ' + name + ' (1.0)', 'https://maxroll.gg/poe2/build-guides/' + slug]; }
  var COMET = guide('Frostbolt Comet Oracle', 'frostbolt-cast-on-crit-comet-oracle');
  var EVISC = guide('Eviscerate Master at Arms', 'eviscerate-master-at-arms-build-guide');
  var ARROWS = guide('Rain of Arrows Master at Arms', 'rain-of-arrows-master-at-arms');
  var TRAPS = guide('Freezing Trap Infiltrator', 'freezing-trap-infiltrator');
  var FALLING = guide('Falling Thunder Martial Artist', 'falling-thunder-martial-artist-build-guide');
  var ARMY = guide('Minion Army Acolyte of Chayula', 'minion-army-acolyte-of-chayula-build-guide');
  var SPARK = guide('Lightning Minion Acolyte of Chayula', 'lightning-minion-acolyte-of-chayula-build-guide');
  var INFERNAL = guide('Minion Army Infernalist', 'minion-army-infernalist-build-guide');
  var LICH = guide('Lightning Minion Lich', 'storm-mage-lich-build-guide');

  var RES = ['+#% to Fire Resistance', '+#% to Cold Resistance', '+#% to Lightning Resistance', '+#% to Chaos Resistance',
    '+#% to Fire and Chaos Resistances', '+#% to Cold and Chaos Resistances', '+#% to Lightning and Chaos Resistances'];
  var ALL_RES = '+#% to all Elemental Resistances', LIFE = '+# to maximum Life';
  var EV_ES = ['#% increased Evasion and Energy Shield', '#% increased Evasion and Energy Shield / +# to maximum Life',
    '#% increased Evasion and Energy Shield / +# to Stun Threshold', '+# to Evasion Rating / +# to maximum Energy Shield'];
  var PHYS = '#% increased Physical Damage', PHYS_ACC = '#% increased Physical Damage / +# to Accuracy Rating', FLAT = 'Adds # to # Physical Damage';
  var SPELL_LV = '+# to Level of all Spell Skills', CAST = '#% increased Cast Speed';
  var SPLASH = 'Minions\' Strikes have Melee Splash', MORE_PROJ = 'Minions have +#% Surpassing chance to fire an additional Projectile';

  var SPECIALS = [
    {
      id: 'caster-ring', name: 'Genesis Tree caster ring', tag: 'New mods',
      base: 'Prismatic Ring', ilvl: 82,
      pitch: 'The caster mods only the Genesis Tree puts on rings: +1 to Level of all Spell Skills, Spell Damage, Mana Cost Efficiency.',
      targets: [
        [['#% increased Spell Damage', 'T3']],
        [[SPELL_LV, 'T1'], [CAST, 'T3'], ['+#% to Fire Resistance', 'T3']]
      ],
      prio: [
        { m: '+1 to Level of all Spell Skills', f: [SPELL_LV], tip: 'from the tree only, on rings of item level 45 and up' },
        { m: 'Increased Spell Damage', f: ['#% increased Spell Damage'], min: 3, tip: 'from the tree only: up to 35–39%' },
        { m: 'Mana Cost Efficiency of Spells', f: ['#% increased Mana Cost Efficiency of Spells'], min: 3, tip: 'from the tree only: up to 23–26%. Maxroll’s dearest Comet Oracle setups wear a ring with it' },
        { m: 'Cast Speed', f: [CAST], min: 3 },
        { m: 'Any resistance, or all Elemental Resistances', f: RES.concat([ALL_RES]), min: 3 },
        { m: 'Critical Hit Chance or Critical Damage for spells', f: ['#% increased Critical Hit Chance for Spells', '#% increased Critical Spell Damage Bonus'], alt: true, tip: 'from the tree only too' },
        { m: 'Extra damage with Spells (Otherworldly)', f: ['Gain #% of Damage as Extra Cold Damage with Spells', 'Gain #% of Damage as Extra Fire Damage with Spells', 'Gain #% of Damage as Extra Lightning Damage with Spells'], alt: true, tip: 'an Altered Collarbone can add it to a finished ring' },
        { m: 'Maximum Life or Rarity of Items found', f: [LIFE, '#% increased Rarity of Items found'], alt: true }
      ],
      notes: [
        { h: 'Why it’s special', p: 'No currency adds these mods to a ring: they come with the ring when the Genesis Tree (Breach) makes it. On the tree, Natural Weaving always gives a ring one Caster mod and Overtaken by Power always gives two.' },
        { h: 'How to get one', p: 'Grow a Signet Wombgift with Hiveblood at the Monastery of the Keepers, or buy a ring that already has the two tree mods and finish it here. Which two you get is luck, so buying can be quicker.' },
        { h: 'Who buys it', p: 'Spell builds. Maxroll’s Comet Oracle guide says to use a ring with Mana Cost Efficiency once + levels of spell skills make spells dear, and its two dearest setups wear one with Cast Speed.' },
        { h: 'Before you craft', p: 'On trade, search rings with +1 to Level of all Spell Skills, then add Spell Damage or Mana Cost Efficiency, to see what each one is worth. Don’t risk a random Annulment on a good pair: a lost tree mod can’t come back.' }
      ],
      sources: [TREE, BREACH, COMET]
    },
    {
      id: 'minion-ring', name: 'Genesis Tree minion ring', tag: 'Popular build',
      base: 'Topaz Ring', ilvl: 82,
      pitch: 'Minion Damage with Minion Attack and Cast Speed, then life and resistances: what the minion guides wear on both hands.',
      targets: [
        [['Minions deal #% increased Damage', 'T3'], [LIFE, 'T3']],
        [['Minions have #% increased Attack and Cast Speed', 'T2'], ['+#% to Fire Resistance', 'T3'], ['+#% to Cold Resistance', 'T3']]
      ],
      prio: [
        { m: 'Minion Damage', f: ['Minions deal #% increased Damage'], min: 3, tip: 'from the tree only: up to 28–31%; the guides wear 22–27%' },
        { m: 'Minion Attack and Cast Speed', f: ['Minions have #% increased Attack and Cast Speed'], min: 2, tip: 'from the tree only: up to 9–10%' },
        { m: 'Maximum Life', f: [LIFE], min: 3 },
        { m: 'Any resistance', f: RES, min: 3 },
        { m: 'A second resistance', f: RES, min: 3 },
        { m: 'Minion resistances or critical hits', f: ['Minions have +#% to all Elemental Resistances', 'Minions have #% increased Critical Hit Chance', 'Minions have #% increased Critical Damage Bonus'], alt: true, tip: 'from the tree only too' },
        { m: '+20% to Maximum Quality (Essence of the Breach)', f: ['+#% to Maximum Quality'], alt: true, tip: 'more room for catalysts; the best rings in the guides have it' },
        { m: 'Reservation Efficiency (Bloodforged)', f: ['#% increased Reservation Efficiency of Skills'], alt: true, tip: 'from a Bloodvial of Rithva: 5–10%' }
      ],
      notes: [
        { h: 'Who buys it', p: 'Minion builds. Acolyte of Chayula is the second most played ascendancy (about 11% of softcore characters on poe.ninja, December 28, 2026) and Infernalist the fifth (about 6%), and Maxroll has minion guides for both.' },
        { h: 'Why it sells', p: 'With Pale Sovereign’s Demand, those guides need a minion mod on seven items, both rings and the belt included. On rings only the Genesis Tree makes them, so nobody can simply roll one.' },
        { h: 'How to get one', p: 'Grow a Signet Wombgift with Buried Alive on the tree (always two Minion mods), or buy a ring that has both and finish the rest here.' },
        { h: 'Before you craft', p: 'On trade, compare rings with both minion mods and one resistance to rings that also have life and two resistances: the gap is what your steps can earn.' }
      ],
      sources: [NINJA, TREE, BREACH, ARMY, INFERNAL]
    },
    {
      id: 'minion-belt', name: 'Minion belt', tag: 'Popular build',
      base: 'Heavy Belt', ilvl: 82,
      pitch: 'The belt every minion guide calls important: an Otherworldly minion mod, then + levels of minion skills.',
      targets: [
        [[LIFE, 'T4']],
        [['+# to Level of all Minion Skills', 'T1'], [SPLASH, 'Otherworldly'], ['+#% to Fire Resistance', 'T3']]
      ],
      prio: [
        { m: 'Minions’ Strikes have Melee Splash', f: [SPLASH], tip: 'for wasps, wolves and other melee minions: it frees a support gem' },
        { m: '+2 to Level of all Minion Skills', f: ['+# to Level of all Minion Skills'], min: 1, tip: 'from the tree only' },
        { m: 'Minions may fire an additional Projectile', f: [MORE_PROJ], tip: 'what lightning minions want instead of Melee Splash' },
        { m: 'Maximum Life', f: [LIFE], min: 4 },
        { m: 'Any resistance', f: RES, min: 3 },
        { m: 'Minion Life or faster Minion Revive', f: ['Minions have #% increased maximum Life', 'Minions Revive #% faster'], alt: true, tip: 'from the tree only' },
        { m: 'A second resistance, or Strength', f: RES.concat(['+# to Strength']), alt: true }
      ],
      notes: [
        { h: 'Who buys it', p: 'The same minion builds as the ring. The guides say “you need to have a belt” with one of the two Otherworldly minion mods, and their best setups add +2 to Level of all Minion Skills.' },
        { h: 'Two ways to the Otherworldly mod', p: 'The Genesis Tree can make a belt with it, or an Altered Collarbone can offer it at the Well of Souls. The bone only says it has “a chance” at Otherworldly mods, so the odds shown here are a rough guess.' },
        { h: 'Competition', p: 'Mageblood is the alternative the guides name for the end of the build, so these belts sell to players who don’t have one yet.' },
        { h: 'Before you craft', p: 'On trade, look at belts with only the Otherworldly mod first: with life and one resistance they may already pay for the bone.' }
      ],
      sources: [NINJA, TREE, ARMY, SPARK, LICH]
    },
    {
      id: 'moa-sword', name: 'Master at Arms greatsword', tag: 'Popular build',
      base: 'Greatsword', ilvl: 82,
      pitch: 'The two-hand sword of the most played build: big physical damage and + levels of melee skills.',
      targets: [
        [[FLAT, 'T3'], [PHYS, 'T3'], [PHYS_ACC, 'T4']],
        [['+# to Level of all Melee Skills', 'T2'], ['#% increased Attack Speed', 'T4']]
      ],
      prio: [
        { m: 'Increased Physical Damage', f: [PHYS], min: 3, tip: 'the guide: raw damage matters a lot more than speed' },
        { m: 'Adds Physical Damage', f: [FLAT], min: 3 },
        { m: '+Level of all Melee Skills', f: ['+# to Level of all Melee Skills'], min: 2, tip: '+4 is T2, +5 is T1' },
        { m: 'Physical Damage with Accuracy', f: [PHYS_ACC], min: 4, tip: 'the third physical prefix' },
        { m: 'Attack Speed', f: ['#% increased Attack Speed'], min: 4 },
        { m: 'Vampiric Sand Disks (Bloodforged)', f: ['Your Sand Disks are Vampiric / Trigger Blood Pool when your Sand Disks expire'], alt: true, tip: 'from a Bloodvial of Komaki; the guide’s end setups have it on one sword' },
        { m: '+3 to Level of all Attack Skills (essence)', f: ['+# to Level of all Attack Skills'], alt: true, tip: 'from a Perfect Essence of Battle' },
        { m: 'Critical Hit Chance', f: ['#% increased Critical Hit Chance'], alt: true }
      ],
      notes: [
        { h: 'Who buys it', p: 'Master at Arms, the most played ascendancy: about 23% of softcore characters on poe.ninja (December 28, 2026) and 13% in hardcore. Swords arrived with it in 1.0.' },
        { h: 'What they want', p: 'Maxroll’s Eviscerate guide asks for two-hand swords with high Physical Damage and + levels of melee skills, and says raw damage matters a lot more than speed. With Giant’s Blood they hold two, so the same buyer may need a pair.' },
        { h: 'Competition', p: 'Weapons draw the most crafters, and so does the most played build. Strong partial hits, such as two physical prefixes with + melee levels, are worth listing too.' },
        { h: 'Before you craft', p: 'On trade, sort greatswords by physical damage per second and see what each step up costs. The base matters: the guide’s end setups are all on Greatsword.' }
      ],
      sources: [NINJA, EVISC]
    },
    {
      id: 'moa-gloves', name: 'Master at Arms gloves', tag: 'Popular build',
      base: 'Massive Mitts', ilvl: 82,
      pitch: 'Armour gloves for melee: + levels of melee skills, life and resistances.',
      targets: [
        [[LIFE, 'T2'], ['#% increased Armour', 'T3']],
        [['+# to Level of all Melee Skills', 'T1'], ['+#% to Lightning Resistance', 'T3'], ['+#% to Fire Resistance', 'T3']]
      ],
      prio: [
        { m: '+2 to Level of all Melee Skills', f: ['+# to Level of all Melee Skills'], min: 1 },
        { m: 'Maximum Life', f: [LIFE], min: 2, tip: 'gloves go up to 140–159 now' },
        { m: 'Any resistance', f: RES, min: 3 },
        { m: 'A second resistance', f: RES, min: 3 },
        { m: 'Increased Armour', f: ['#% increased Armour', '#% increased Armour / +# to maximum Life'], min: 3 },
        { m: 'Adds damage to Attacks', f: ['Adds # to # Lightning damage to Attacks', 'Adds # to # Cold damage to Attacks', 'Adds # to # Fire damage to Attacks', 'Adds # to # Physical Damage to Attacks'], alt: true, tip: 'the guide’s pair adds Lightning' },
        { m: 'Armour applies to Elemental Damage, or Strength', f: ['+#% of Armour also applies to Elemental Damage', '+# to Strength'], alt: true },
        { m: 'Mana Leech', f: ['Leech #% of Physical Attack Damage as Mana'], alt: true, tip: 'the guide’s fix for running out of mana, on gloves or a ring' }
      ],
      notes: [
        { h: 'Who buys it', p: 'Master at Arms (about 23% of softcore characters on poe.ninja, December 28, 2026) and other armour melee builds, such as Knight (about 7.5%).' },
        { h: 'What they want', p: 'Maxroll’s Eviscerate guide wears Massive Mitts with +2 to Level of all Melee Skills, life, increased armour and a resistance, and says to get as much life as you can.' },
        { h: 'Watch out', p: 'Critical Damage Bonus no longer rolls on gloves in 1.0; Critical Hit Chance does. Older guides still show the first one.' },
        { h: 'Before you craft', p: 'On trade, search Massive Mitts with +2 to Level of all Melee Skills and life, then add one resistance at a time.' }
      ],
      sources: [NINJA, EVISC]
    },
    {
      id: 'kolr-gloves', name: 'Projectile gloves', tag: 'High end',
      base: 'Massive Mitts', ilvl: 82,
      pitch: 'Kolr’s Hunt lets gloves roll + levels of projectile skills. Dear to make, and hard to copy.',
      targets: [
        [[LIFE, 'T3'], ['#% increased Projectile Damage', 'T2']],
        [['+# to Level of all Projectile Skills', 'T1'], ['+#% to Lightning Resistance', 'T3']]
      ],
      prio: [
        { m: '+2 to Level of all Projectile Skills', f: ['+# to Level of all Projectile Skills'], min: 1, tip: 'only with Kolr’s Hunt socketed' },
        { m: 'Maximum Life', f: [LIFE], min: 3 },
        { m: 'Projectile Damage or Projectile Speed', f: ['#% increased Projectile Damage', '#% increased Projectile Speed'], min: 2, tip: 'only with Kolr’s Hunt socketed' },
        { m: 'Any resistance', f: RES, min: 3 },
        { m: 'Life Leech', f: ['Leech #% of Physical Attack Damage as Life'], alt: true, tip: 'the guide starts from a pair that has it Fractured' },
        { m: 'Additional Projectile, or Chain from terrain', f: ['+#% Surpassing chance to fire an additional Projectile', 'Projectiles have #% chance to Chain an additional time from terrain'], alt: true, tip: 'only with Kolr’s Hunt socketed' }
      ],
      notes: [
        { h: 'How it works', p: 'With Kolr’s Hunt in a socket, gloves can roll its Marksman mods with ordinary currency. The rune can’t be taken out again, so it goes in just before the rolls it helps.' },
        { h: 'Who buys it', p: 'Projectile builds with money to spend: Maxroll’s Rain of Arrows Master at Arms makes this kind of pair for its last setup, and its Freezing Trap Infiltrator wants +2 to Level of all Projectile Skills on Vaal Wraps.' },
        { h: 'Watch out', p: 'The rune is cheap; the misses aren’t. Both of its mods are long shots, so before you start, tick Show prices in the Shopping list for today’s average, and see what finished pairs sell for.' }
      ],
      sources: [NINJA, ARROWS, TRAPS]
    },
    {
      id: 'ms-boots', name: 'Movement speed boots', tag: 'Every build',
      base: 'Daggerfoot Shoes', ilvl: 82,
      pitch: 'The boots every build buys: movement speed, life and resistances.',
      targets: [
        [['#% increased Movement Speed', 'T2'], [LIFE, 'T3']],
        [['+#% to Fire Resistance', 'T3'], ['+#% to Cold Resistance', 'T3'], ['+#% to Lightning Resistance', 'T3']]
      ],
      prio: [
        { m: 'Movement Speed', f: ['#% increased Movement Speed'], min: 2, tip: '30% is T2, 35% is T1: the number buyers filter on' },
        { m: 'Maximum Life', f: [LIFE], min: 3 },
        { m: 'Any resistance', f: RES, min: 3 },
        { m: 'A second resistance', f: RES, min: 3 },
        { m: 'A third resistance', f: RES, min: 3 },
        { m: 'Increased Evasion and Energy Shield', f: EV_ES },
        { m: 'Rarity of Items found', f: ['#% increased Rarity of Items found'], alt: true, tip: 'mappers pay for it' },
        { m: 'Dexterity or Intelligence', f: ['+# to Dexterity', '+# to Intelligence', '+# to Dexterity and Intelligence'], alt: true }
      ],
      notes: [
        { h: 'Who buys it', p: 'Everyone. Maxroll’s Rain of Arrows guide says to aim for 35% movement speed and that 30% is fine; its Martial Artist guide lists 35% boots as an upgrade.' },
        { h: 'Pick the base for the buyer', p: 'Daggerfoot Shoes (evasion and energy shield) suit Monks. Master at Arms, the most played ascendancy (about 23% on poe.ninja, December 28, 2026), wants armour: for them, design the same mods on Tasalian Greaves.' },
        { h: 'Competition', p: 'The most crafted item there is, so prices are lower and sales depend on the rolls: 30% movement speed or more with life and two or three resistances sells fastest.' },
        { h: 'Before you craft', p: 'On trade, search boots with 30% movement speed, life and two or more resistances, sorted by price, to see what your rolls are worth.' }
      ],
      sources: [NINJA, ARROWS, FALLING]
    },
    {
      id: 'trap', name: 'Infiltrator trap', tag: 'New weapon',
      base: 'Mechanised Trap', ilvl: 82,
      pitch: 'Traps are a new weapon type: big physical damage and + levels of trap skills.',
      targets: [
        [[FLAT, 'T3'], [PHYS, 'T3'], [PHYS_ACC, 'T4']],
        [['+# to Level of all Trap Skills', 'T2'], ['#% increased Attack Speed', 'T2']]
      ],
      prio: [
        { m: 'Increased Physical Damage', f: [PHYS], min: 3, tip: 'the guide asks for 650 physical damage per second in the endgame' },
        { m: '+Level of all Trap Skills', f: ['+# to Level of all Trap Skills'], min: 2, tip: '+4 is T2, +5 is T1' },
        { m: 'Adds Physical Damage', f: [FLAT], min: 3 },
        { m: 'Physical Damage with Accuracy', f: [PHYS_ACC], min: 4 },
        { m: 'Attack Speed', f: ['#% increased Attack Speed'], min: 2 },
        { m: 'Cooldown Recovery for throwing Traps', f: ['#% increased Cooldown Recovery Rate for throwing Traps'], alt: true, tip: 'on the guide’s dearest trap' },
        { m: 'Critical Hit Chance or Critical Damage', f: ['#% increased Critical Hit Chance', '+#% to Critical Damage Bonus'], alt: true }
      ],
      notes: [
        { h: 'Who buys it', p: 'Infiltrator, one of the Shadow’s two ascendancies: about 7% of softcore characters on poe.ninja (December 28, 2026), the fourth most played.' },
        { h: 'What they want', p: 'Maxroll’s Freezing Trap guide asks for 500 physical damage per second and +3 trap levels for the first maps, then a Mechanised Trap or Lethal Trap with 650 and +4 for the endgame. The build turns physical damage into cold.' },
        { h: 'Why it could pay', p: 'It’s a new weapon type, so fewer crafters know what’s good on one than on a sword or a bow.' },
        { h: 'Before you craft', p: 'On trade, search traps with +4 to Level of all Trap Skills and sort by physical damage per second.' }
      ],
      sources: [NINJA, TRAPS]
    },
    {
      id: 'cold-wand', name: 'Cold caster wand', tag: 'Niche',
      base: 'Attuned Wand', ilvl: 82,
      pitch: 'For Comet and other cold casters: + levels of cold spells, more Spell Damage and critical hits.',
      targets: [
        [['+# to Level of all Cold Spell Skills', 'T2'], ['#% more Spell Damage', 'T3'], ['Gain #% of Damage as Extra Cold Damage', 'T3']],
        [[CAST, 'T3'], ['#% increased Critical Hit Chance for Spells', 'T3']]
      ],
      prio: [
        { m: '+Level of all Cold Spell Skills (or all Spell Skills)', f: ['+# to Level of all Cold Spell Skills', SPELL_LV, '+# to maximum Mana / +# to Level of all Spell Skills'], min: 2, tip: 'a prefix since 1.0: +4 for cold spells is T1' },
        { m: 'More Spell Damage', f: ['#% more Spell Damage', '#% more Spell Damage / +# to maximum Mana'], min: 3, tip: '“increased” before 1.0; now it multiplies your damage' },
        { m: 'Critical Hit Chance for Spells', f: ['#% increased Critical Hit Chance for Spells'], min: 3 },
        { m: 'Gain % of Damage as Extra Cold Damage', f: ['Gain #% of Damage as Extra Cold Damage'], min: 3 },
        { m: 'Cast Speed', f: [CAST], min: 3 },
        { m: 'Extra Cold with Cast Speed (alloy)', f: ['Gain #% of Elemental Damage as Extra Cold Damage / #% increased Cast Speed'], alt: true, tip: 'the guide’s high budget wand has this alloy mod' },
        { m: 'Critical Spell Damage Bonus', f: ['#% increased Critical Spell Damage Bonus'], alt: true },
        { m: 'Gain % of Damage as Extra Fire or Lightning Damage', f: ['Gain #% of Damage as Extra Fire Damage', 'Gain #% of Damage as Extra Lightning Damage'], alt: true, tip: 'the guide’s wand also has extra Fire' }
      ],
      notes: [
        { h: 'Who buys it', p: 'Cold casters, a smaller market: the guide’s ascendancy, Oracle, isn’t among poe.ninja’s ten most played (December 28, 2026), so price-check first.' },
        { h: 'What they want', p: 'Maxroll’s Comet Oracle guide says to scale cold spell levels and critical hit chance on the wand and the focus. For its Temporalis version, it asks for + levels of all Spell Skills instead of cold ones.' },
        { h: 'What changed in 1.0', p: '+ levels of spells are prefixes on wands and staves now, with a lower cap, so they share the prefix slots with the damage mods.' },
        { h: 'Tip', p: 'A wand with +3 or +4 cold levels, more Spell Damage and critical hit chance is worth listing even without the last mods.' }
      ],
      sources: [NINJA, COMET]
    },
    {
      id: 'ma-gloves', name: 'Stonefist gloves', tag: 'Niche',
      base: 'Secured Wraps', ilvl: 82,
      pitch: 'For Martial Artists: Way of the Stonefist turns each glove mod into a related, stronger one, so pick mods for what they become.',
      targets: [
        [['Adds # to # Lightning damage to Attacks', 'T2'], ['Adds # to # Cold damage to Attacks', 'T2']],
        [['+# to Level of all Melee Skills', 'T1'], ['#% increased Critical Damage Bonus', 'Essence']]
      ],
      prio: [
        { m: '+Level of all Melee Skills', f: ['+# to Level of all Melee Skills'], tip: 'Stonefist: +1 to Level of all Melee Skills and +10–12% to Quality of all Skills (from +2)' },
        { m: 'Adds Lightning damage to Attacks', f: ['Adds # to # Lightning damage to Attacks'], min: 2, tip: 'Stonefist: Attacks gain 21–23% of Damage as Extra Lightning (T1)' },
        { m: 'A second flat damage: Cold, Fire or Physical to Attacks', f: ['Adds # to # Cold damage to Attacks', 'Adds # to # Fire damage to Attacks', 'Adds # to # Physical Damage to Attacks'], min: 2, tip: 'Stonefist: extra damage of that type, 21–23% at T1' },
        { m: 'Critical Damage Bonus (Essence of Hysteria)', f: ['#% increased Critical Damage Bonus'], tip: 'Stonefist: +1.4–1.7% to Critical Hit Chance. It no longer rolls on gloves, so the essence is the only way' },
        { m: 'Increased Evasion and Energy Shield', f: EV_ES, min: 3, tip: 'Stonefist: 19–20% more global Evasion and Energy Shield (T1)' },
        { m: 'Any resistance', f: RES, alt: true, tip: 'Stonefist: +3% to its maximum resistance, plus 36–40% (T1)' },
        { m: 'Attack Speed', f: ['#% increased Attack Speed'], alt: true, tip: 'Stonefist: 26–30% chance to gain Onslaught on Hit (T1), not attack speed' },
        { m: 'Arcane Surge on Critical Hit (desecrated)', f: ['#% chance to Gain Arcane Surge when you deal a Critical Hit'], alt: true, tip: 'Stonefist: 5–10% chance to gain a Power Charge on Critical Hit' }
      ],
      avoid: 'Maximum Life and Maximum Mana: on Fists of Stone they become “less damage taken while on Low Life” and “more Attack damage while on Low Mana”.',
      notes: [
        { h: 'Who buys it', p: 'Martial Artist (Monk). It was one of the most played ascendancies before 1.0; on December 28, 2026 it isn’t among poe.ninja’s ten most played, so expect fewer buyers.' },
        { h: 'Why it’s special', p: 'Way of the Stonefist turns the gloves into Fists of Stone and swaps each explicit mod for a related one, tier for tier (poe2db lists them all). The base is replaced too, so any base with a high item level works.' },
        { h: 'What changed in 1.0', p: 'Critical Damage Bonus, the mod that becomes critical hit chance, no longer rolls on gloves; the Essence of Hysteria still adds it (25–29%). Critical Hit Chance rolls instead, and poe2db lists nothing it turns into.' },
        { h: 'Before you craft', p: 'On trade, look at what gloves with two flat damage mods and + melee levels sell for, and how many are listed.' }
      ],
      sources: [NINJA, FALLING,
        ['poe2db: Fists of Stone', 'https://poe2db.tw/us/Fists_of_Stone'],
        ['Path of Building PoE2 data (Fists of Stone mods)', 'https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2']]
    },
    {
      id: 'father', name: 'Runefather’s Grasping Mail', tag: 'To test',
      base: "Runefather's Grasping Mail", ilvl: 82,
      pitch: 'The only body armour that rolls ring and Genesis Tree caster mods: cast speed and +1 to all spell skills, on pure Runic Ward.',
      targets: [
        [[LIFE, 'T4'], ['#% increased Runic Ward', 'Alloy']],
        [[SPELL_LV, 'T1'], [CAST, 'T3']]
      ],
      prio: [
        { m: '+1 to Level of all Spell Skills', f: [SPELL_LV], tip: 'no other body armour rolls it: the reason to buy this one' },
        { m: 'Cast Speed', f: [CAST], min: 3, tip: 'no other body armour rolls it either' },
        { m: 'Maximum Life', f: [LIFE], min: 4 },
        { m: 'Spell Damage or Mana Cost Efficiency of Spells', f: ['#% increased Spell Damage', '#% increased Mana Cost Efficiency of Spells'], min: 3 },
        { m: 'Increased Runic Ward (Sovereign Alloy)', f: ['#% increased Runic Ward'] },
        { m: 'Any resistance, or all Elemental Resistances', f: RES.concat([ALL_RES]), min: 3 },
        { m: 'Spirit', f: ['+# to Spirit'], alt: true },
        { m: 'Increased Cold, Fire or Lightning Damage', f: ['#% increased Cold Damage', '#% increased Fire Damage', '#% increased Lightning Damage'], alt: true }
      ],
      avoid: 'Increased Armour, Evasion and Energy Shield: the Runefather’s has none of them to increase.',
      notes: [
        { h: 'Why it’s special', p: 'Grasping Mail rolls ring mods, and the Genesis Tree’s caster and minion mods too, all with ordinary currency. The Runefather’s version is pure Runic Ward (550 base), made from a Grasping Mail in three changes at the Verisium Anvil.' },
        { h: 'To test first', p: 'This one is an idea, not a proven market: none of the 1.0 guides read for these notes wears one. Look for any on trade before spending.' },
        { h: 'Watch out', p: 'Few items have as many mods in their pool, so every roll is a long shot. The app doesn’t know what the last two Anvil changes cost yet, and the Grasping Orchid gives Grasping Mails rare and unidentified (60 Breach Rings).' }
      ],
      sources: [NINJA, ['poe2db: Grasping Mail', 'https://poe2db.tw/us/Grasping_Mail'], TREE]
    }
  ];
  /* Last season's, taken off the list: a craft saved from one keeps its name. */
  var RETIRED = { 'rf-boots': 'Premium Runeforged boots', 'sw-spear': 'Spirit Walker fast spear', 'gemling-xbow': 'Gemling crossbow', 'cold-staff': 'Cold caster staff' };
  root.SPECIALS = { checked: CHECKED, list: SPECIALS, retired: RETIRED };
  if (typeof module !== 'undefined') module.exports = root.SPECIALS;
})(typeof window !== 'undefined' ? window : globalThis);
