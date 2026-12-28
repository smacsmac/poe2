# PoE2 Crafting Playbook

Plan a Path of Exile 2 craft from an empty base to a finished item: armour, weapons, jewellery, jewels, flasks and charms. Up to date with patch 1.0.1 and its league, Conquerors of Wraeclast.

![The Forge screen: what you want next to what you have, the two setup steps and the next step](docs/screenshot-plan.png)

- **Design** the item: pick a slot and base (or type a base name like Cryptic Leggings to jump straight to it), then choose the prefixes and suffixes you want from the mods that can actually roll on that base, with a minimum tier for each. Every box shows how that mod gets there: on the base, an Exalt slam with rough odds, an alloy or essence in your crafted slot (two with Astrid's Creativity socketed), a desecration pick, or one of the ways 1.0 added: a ring or belt from the Genesis Tree (Spell Damage, Mana Cost Efficiency of Spells, +1 to Level of all Spell Skills, minion mods...), an Altered Collarbone for Otherworldly mods, a rune that opens up its own mods, or a Bloodmark. Or pick one of the Special crafts under the slots (items that sell right now, like Genesis Tree caster rings or a Master at Arms greatsword): its mods go straight into your design, and the Forge shows market notes on who buys it, what to check, and its mods by priority, ticked against your item, so you know a piece is good even when not every mod lands. Or paste an item copied in game (Ctrl+Alt+C) with "Import an item from the game": its base, item level and mods become your design, at the tiers it has (numbered as in game). Or open a build guide's .build file (what the game's Build Planner reads; Mobalytics and other guide sites offer one per step), or a .zip of them, with "Import a build": pick a step, then the item to craft, and its base and mods become your design, each at the tier its value falls in. Builds stay in your browser, so another step or item is a click away later. Grasping Mail rolls ring mods too (marked in the picker), and a Runefather's Grasping Mail is planned on a Grasping Mail, then taken through its three changes at the Verisium Anvil at the end.
- **Forge** it step by step: steps 1 and 2 ask what kind of item you start with (one you have or one you'll buy) and what's on it (start from nothing, from an item in progress, or let Suggest fill in what a magic or rare base should already have, then step 3 says what to buy and lets you set the tiers you got), and the plan updates as soon as you change your item or your targets. Already crafting? Import next to Have (or Import from game in step 2) reads your item from what the game copies and puts its mods on it; Import next to Want makes a pasted item your design, like the one in Design. Undo takes back changes to your item and recorded steps, one at a time. Each step lists what to use, what it costs and the odds, and the Shopping list button shows what to buy as a checklist: the essentials the steps use, and a repair kit for when a roll misses. Tick items as you buy them; "Show prices" adds what the rest costs if every roll lands, the average with misses and what you have spent so far. Tell it what happened ("Got Cold Resistance", "Something else…") and it re-plans. Mark unwanted mods Keep or Ditch, and drag one to another row of its box (or click its grip and pick the row): in a target's row it is kept in place of that target, so a T4 Cold Resistance can stand in for the Fire Resistance you wanted and the steps stop trying to make room for it. When junk blocks a slot it compares fixing (Forgemarks included), skipping each target and starting over, each with what it still costs to finish. When the last mod needs a second crafted slot (like Effect of Socketed Augment Items, which only the Essence of Horror adds), it explains Astrid's Creativity and walks you through socketing it. Serle's Triumph works the same way for a fourth suffix.
- **Search on trade**: the step that buys a base, and the Design screen for a finished item, open the game's trade site with the search filled in (base, item level, mods). The price is yours to compare with what the rest of the plan costs.
- **My crafts** keeps every craft you start. Save them all to a file, as a backup or to give to a friend, and load a file back: nothing you have is overwritten.
- **Copy for a chat** on both screens copies your craft as text (the base, what you want, where the item is now and the steps) to paste into Claude or ChatGPT when you want to talk it through.
- **Reference**: the general crafting order, rules, quick fixes and every main material with where it drops and its price (Conquerors of Wraeclast, softcore or hardcore, or the permanent leagues Early Access and Standard).
- **Story**: new to Path of Exile 2's story? Read it at 50, 100, 250, 500 or 1,000 words, plus a fact at a time.
- **What's new**: click the version number in the header (V19...) to see what each version added, one line each, newest first. A dot on it means something new since you last looked.

Data comes from [Path of Building PoE2](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2)'s game files. A few mods it doesn't have yet come from [poe2db](https://poe2db.tw/us/). Prices are poe.ninja averages; on the site they refresh every day by themselves. Odds are rough: the game data has no spawn weights, so every tier counts the same.

## Use it

- Online: https://smacsmac.github.io/poe2/, with prices refreshed every day.
- Or open `docs/index.html` in a browser, or `npm run serve` and go to http://localhost:8080.
- In claude.ai it runs as an artifact, where crafts sync to your account between devices. As a plain page they're kept in the browser. The Saved button in the header shows which, and the gold + next to it starts a new craft.

## Develop

```bash
npm run build   # assemble docs/index.html and dist/artifact.html
npm test        # planner tests, and checks on the prices of the day
npm run e2e     # browser walk-through (needs Playwright)
npm run data    # refresh game data from Path of Building
npm run prices  # refresh prices from poe.ninja
```

See [CLAUDE.md](CLAUDE.md) for how the planner and the app are put together.
