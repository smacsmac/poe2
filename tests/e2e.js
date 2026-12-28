/* Browser walk-through of the built page (docs/index.html) at desktop and phone sizes.
 * Run: npm run build && npm run e2e
 * Needs Playwright: npm i -D playwright && npx playwright install chromium
 * (or set CHROMIUM_PATH to an existing Chromium binary). Screenshots go to tests/shots/.
 */
const path = require('path');
const fs = require('fs');
const http = require('http');
const assert = require('node:assert');
let chromium;
try { ({ chromium } = require('playwright')); } catch (e) {
  console.error('Playwright is not installed. Run: npm i -D playwright && npx playwright install chromium');
  process.exit(1);
}
global.window = global.window || {};   // the page's own lists, for counts
const SPECIALS = (require('../src/specials.js'), global.window.SPECIALS);
const CHANGES = (require('../src/changes.js'), global.window.CHANGES);
const PAGE = path.join(__dirname, '..', 'docs', 'index.html');
/* The built page with one day's prices (tests/prices-fixed.js), dated today: src/prices.js moves every day, and with it
   the advice these walks read. */
const TODAY = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(new Date());
function page() {
  const html = fs.readFileSync(PAGE, 'utf8'), live = fs.readFileSync(path.join(__dirname, '../src/prices.js'), 'utf8');
  assert.ok(html.includes(live), 'docs/index.html is built from src/prices.js: run npm run build');
  const fixed = fs.readFileSync(path.join(__dirname, 'prices-fixed.js'), 'utf8').replace(/date: '[^']*'/, () => `date: '${TODAY}'`);
  return html.replace(live, () => fixed);
}
let URL = '';   // served from here while the walks run, so storage behaves as on the real page
const OUT = path.join(__dirname, 'shots');
fs.mkdirSync(OUT, { recursive: true });

const GAME_ITEM = `Item Class: Gloves
Rarity: Rare
Blight Caress
Runeforged Blacksteel Gauntlets
--------
Armour: 36
Evasion Rating: 33
Runic Ward: 183 (augmented)
--------
Requires: Level 80, 55 Str, 55 Dex
--------
Sockets: S 
--------
Item Level: 80
--------
{ Prefix Modifier "Athlete's" (Tier: 1) — Life }
+147(140-159) to maximum Life
{ Prefix Modifier "Chalybeous" (Tier: 1) — Mana }
+113(105-124) to maximum Mana
{ Crafted Prefix Modifier "Verisium" }
30(24-30)% increased Runic Ward
{ Suffix Modifier "of the Ice" (Tier: 2) — Elemental, Cold, Resistance }
+37(36-40)% to Cold Resistance
{ Suffix Modifier "of the Volcano" (Tier: 3) — Elemental, Fire, Resistance }
+33(31-35)% to Fire Resistance
{ Desecrated Suffix Modifier "of the Phantom" (Tier: 2) — Attribute }
+32(31-33) to Dexterity`;

async function addTarget(page, side, i, query, famText) {
  await page.click(`[data-act="d-pick"][data-s="${side}"][data-i="${i}"]`);
  await page.fill('#pk-q', query);
  await page.locator('.fam-main', { hasText: famText }).first().click();
  await page.waitForSelector('#picker', { state: 'hidden' });
}

(async () => {
  const html = page();
  const server = http.createServer((req, res) => { res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end(html); });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  URL = 'http://127.0.0.1:' + server.address().port + '/';
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const errors = [], jobs = [];
  // Each walk has its own browser context, so a few of them run at once. E2E_ONLY="phone,move" runs just those.
  const only = (process.env.E2E_ONLY || '').split(',').filter(Boolean);
  const job = (name, fn) => { if (!only.length || only.includes(name)) jobs.push([name, fn]); };
  for (const scheme of ['dark', 'light']) job(scheme, async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: scheme });
    // Catch what "Copy for a chat" puts on the clipboard
    await ctx.addInitScript(() => {
      window.__copied = null;
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (t) => { window.__copied = t; return Promise.resolve(); } } });
    });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(scheme + ': ' + e.message));
    await page.goto(URL);

    // Design the user's gloves
    await addTarget(page, 0, 0, 'maximum life', 'to maximum Life');
    await addTarget(page, 0, 1, 'maximum mana', 'to maximum Mana');
    await addTarget(page, 0, 2, 'runic ward', 'Runic Ward');
    await addTarget(page, 1, 0, 'lightning resistance', 'Lightning Resistance');
    await addTarget(page, 1, 1, 'cold resistance', 'to Cold Resistance');
    await addTarget(page, 1, 2, 'critical hit chance', 'Critical Hit Chance');
    assert.equal(await page.locator('#d-item .box:not(.empty)').count(), 6);
    // Element and attribute words carry the game's colours, the word only
    assert.deepEqual(await page.locator('#d-item .box-text .kw').allTextContents(), ['Lightning', 'Cold']);
    assert.deepEqual(await page.locator('#d-item .box-text .kw').evaluateAll((els) => els.map((e) => e.className)), ['kw kw-light', 'kw kw-cold']);
    // Life can roll, so the picker doesn't tag it Essence (that read as the only way); essence-only mods keep the tag
    await page.click('[data-act="d-pick"][data-s="0"][data-i="0"]');
    await page.fill('#pk-q', 'life');
    assert.equal(await page.locator('.fam-main', { hasText: 'to maximum Life' }).first().locator('.tag').count(), 0);
    assert.equal(await page.locator('.fam-main:has(.tag.ess) .fam-m', { hasText: /^\d+ tiers?/ }).count(), 0, 'no Essence tag on a mod that rolls');
    await page.keyboard.press('Escape');
    await page.screenshot({ path: `${OUT}/${scheme}-design.png`, fullPage: true });

    // The header: full league names, and a Saved button that says where the craft is kept
    assert.deepEqual(await page.locator('.bar [data-lg]').allInnerTexts(), ['EA', 'Std', 'Conquerors of Wraeclast', 'Hardcore']);
    assert.equal(await page.locator('.bar .brand-v').innerText(), 'V' + require('../package.json').appVersion, 'the app version shows in the header');
    await page.waitForSelector('#saved[data-state="local"]');
    await page.click('#saved');
    assert.match(await page.locator('#toast').innerText(), /The Blacksteel Gauntlets craft is saved in this browser/);

    // Copy for a chat: the craft as text, from the Design page
    await page.click('#d-route [data-act="copy-craft"]');
    assert.match(await page.locator('#toast').innerText(), /Copied this craft as text/);
    const designText = await page.evaluate(() => window.__copied);
    assert.match(designText, /^Path of Exile 2 crafting, patch 1\.0\.1\./);
    assert.match(designText, /THE ITEM\nBlacksteel Gauntlets \(Gloves, Armour\/Evasion\), item level 82\./);
    assert.match(designText, /- Runic Ward: \(24–30\)% increased Runic Ward\. How: Crafted slot · Sovereign Alloy\./);
    assert.match(designText, /WHERE I AM NOW\nNot started/);
    assert.match(designText, /NEXT STEP \(step 3\)\nGet a magic base/);

    // Astrid's Creativity opens a second crafted slot; untick it again for the rest of the walk-through
    await page.check('#d-astrid');
    assert.match(await page.locator('.slot2').first().innerText(), /crafted slots[\s\S]*1 free/i);
    await page.uncheck('#d-astrid');
    assert.doesNotMatch(await page.locator('.slot2').first().innerText(), /crafted slots/i);

    // The Forge opens on two setup steps (what you have, what's on it), then the live plan from step 3.
    // The current-step box starts on step 1.
    await page.click('[data-act="to-plan"]');
    assert.match(await page.locator('.st.now .card-k').textContent(), /Now · step 1 · Setup/);
    assert.equal((await page.locator('.st.now .card h3').innerText()).replace(/\s+/g, ' '), 'Step 1: What kind of item would you like to start with?', 'numbered for screen readers too');
    assert.match(await page.locator('.st.setup.todo h4').innerText(), /What’s on it\?/);
    assert.match(await page.locator('.st.next h4').first().textContent(), /Get a magic base/, 'the plan follows, waiting its turn');
    assert.equal(await page.locator('[data-act="forge"]').count(), 0, 'no Forge ahead button: the plan is live');
    await page.screenshot({ path: `${OUT}/${scheme}-setup.png`, fullPage: true });

    // An item in progress, set up from the steps: Rare, Copy targets in, then remove what it doesn't have
    await page.click('#p-steps [data-act="rarity"][data-v="rare"]');
    assert.equal(await page.getAttribute('#p-item .seg [data-v="rare"]', 'aria-pressed'), 'true', 'the item card follows step 1');
    await page.click('#p-steps [data-act="start-copy"]');
    for (const name of ['Runic Ward', 'Lightning Resistance', 'Cold Resistance', 'Critical Hit Chance']) {
      await page.locator('.srow', { hasText: name }).first().locator('[data-act="have-del"]').click();
    }
    for (let k = 0; k < 2; k++) {
      await page.locator('.have.empty [data-act="have-add"][data-s="1"]').first().click();
      await page.click('.pk-junk');
    }
    assert.match(await page.locator('.now-on').innerText(), /On it now: Maximum Life T1, Maximum Mana T1, a junk suffix and a junk suffix\./);
    assert.match(await page.locator('.st.now .card-k').textContent(), /Now · step 2 · Setup/, 'step 2 stays current until Done');
    assert.match(await page.locator('.st.next h4').first().textContent(), /Sovereign Alloy/, 'the steps follow each change');
    await page.click('#p-steps [data-act="setup-done"]');
    assert.match(await page.locator('.st.now .card-k').textContent(), /Now · step 3/);
    assert.match(await page.locator('.card h3').textContent(), /Sovereign Alloy/);
    await page.click('.card [data-act="out"][data-i="0"]');
    assert.match(await page.locator('.card h3').textContent(), /Make room/);
    assert.match(await page.locator('.st.now .card-k').textContent(), /Now · step 4/);
    assert.equal(await page.locator('.st.setup-done').count(), 2, 'once a step is recorded, the setup shows as done');
    assert.equal(await page.locator('#tab-step').textContent(), '4');
    await page.screenshot({ path: `${OUT}/${scheme}-plan.png`, fullPage: true });

    // From the Forge, the copy has the item, the steps so far and the next one; Design copies the same text
    await page.click('.steps-tools [data-act="copy-craft"]');
    const forgeText = await page.evaluate(() => window.__copied);
    assert.match(forgeText, /WHERE I AM NOW\nRare item\.\nPrefixes \(3 of 3\):\n- \+\(\d+–\d+\) to maximum Life: on target, T1/);
    assert.match(forgeText, /\(24–30\)% increased Runic Ward: on target, crafted \(alloy\)/);
    assert.match(forgeText, /STEPS DONE\n1–2\. Started from a rare Blacksteel Gauntlets with Maximum Life, Maximum Mana, a junk suffix and a junk suffix\.\n3\. Add Runic Ward with the Sovereign Alloy: /);
    assert.match(forgeText, /NEXT STEP \(step 4\)\nMake room on the suffix side/);
    assert.match(forgeText, /Ways to do it:\n- .+\(suggested\)/);
    await page.click('.tabs [data-go="design"]');
    await page.click('#d-route [data-act="copy-craft"]');
    assert.equal(await page.evaluate(() => window.__copied), forgeText, 'both pages copy the same text');
    assert.match(forgeText, /\nCOST \(rough: /);
    assert.match(forgeText, /Spent so far: about [\d.]+ (div|ex) \(the steps I recorded in the app/);
    assert.match(forgeText, /\(suggested\): .+ About [\d.]+ (div|ex) a try; about [\d,.]+ (div|ex) to finish\./);
    await page.click('.tabs [data-go="plan"]');

    // Cost: each choice says what it still costs to finish; the cost box itself stays closed until asked for
    const choicesReady = () => page.waitForFunction(() => [...document.querySelectorAll('.oc .ofin')].every((e) => !/…/.test(e.textContent)));
    assert.equal(await page.locator('#p-cost').count(), 0, 'the steps start without the cost box');
    await choicesReady();
    for (const t of await page.locator('.opt .ofin').allInnerTexts()) assert.match(t, /to finish|until it stops again|Very high/);
    // a new base usually ends without Maximum Mana, and says so next to its lower figure
    assert.match(await page.locator('.opt[data-k="restart"] .otry').innerText(), /^\+ (a magic base|about \d+ magic bases) · (\d+ in 10|nearly always) without Maximum Mana$/);
    const spentCard = await page.locator('.card .spent').innerText();
    assert.match(spentCard, /^Spent so far: about [\d.]+ (div|ex), plus the item you started with\. That’s gone whichever you choose, so compare what each choice still costs\.$/);
    // "Shopping list", left of Copy for a chat, opens the box as a checklist; prices stay hidden until asked for
    assert.deepEqual((await page.locator('.steps-tools .btn').allInnerTexts()).slice(0, 2), ['Shopping list', 'Copy for a chat']);
    await page.click('.steps-tools [data-act="shop"]');
    assert.equal(await page.getAttribute('.steps-tools [data-act="shop"]', 'aria-expanded'), 'true');
    await page.waitForSelector('#shop');
    assert.equal(await page.locator('#p-cost-body').count(), 0, 'no figures until Show prices is ticked');
    assert.equal(await page.locator('#shop .sp').count(), 0, 'no prices on the items either');
    assert.equal(await page.isChecked('[data-act="shop-prices"]'), false);
    const shopH = await page.locator('#shop h4').allInnerTexts();
    assert.ok(shopH.some((t) => /^Essentials\s+Common/i.test(t)), 'the items the steps use');
    assert.ok(shopH.some((t) => /^Repair kit\s+Advanced/i.test(t)), 'what a miss calls for');
    assert.ok(!shopH.some((t) => /^The base/.test(t)), 'the item started rare: no base to buy');
    assert.match(await page.locator('#shop .shop-grp').nth(0).innerText(), /\d+ × /, 'suggested counts stay');
    // tick an item: it's kept with the craft, and Untick all clears them
    const firstChk = page.locator('#shop [data-chk]').first();
    const chkKey = await firstChk.getAttribute('data-chk');
    await firstChk.check();
    assert.equal(await page.locator('[data-act="shop-untick"]').count(), 1);
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('data-chk')), chkKey, 'focus stays on the box');
    await page.locator('#p-cost').screenshot({ path: `${OUT}/${scheme}-shop.png` });
    await page.waitForTimeout(400);
    await page.reload();
    await page.click('.steps-tools [data-act="shop"]');
    assert.equal(await page.isChecked(`#shop [data-chk="${chkKey}"]`), true, 'the tick survives a reload');
    await page.click('[data-act="shop-copy"]');
    assert.match(await page.evaluate(() => window.__copied), /\n- \[x\] \d+ × /);
    assert.doesNotMatch(await page.evaluate(() => window.__copied), / prices, /, 'no prices in the list while they are hidden');
    await page.click('[data-act="shop-untick"]');
    assert.equal(await page.locator('#shop [data-chk]:checked').count(), 0);
    assert.equal(await page.locator('[data-act="shop-untick"]').count(), 0);
    // Show prices: if every roll lands, the average, spent so far, and a price on each item
    await page.check('[data-act="shop-prices"]');
    await page.waitForSelector('#p-cost-body[aria-busy="false"]');
    const costText = await page.locator('#p-cost-body').innerText();
    assert.match(costText, /if every roll lands/);
    assert.match(costText, /~[\d,.]+ (div|ex) on average, following the steps/);
    assert.match(costText, /Spent so far: about [\d.]+ (div|ex), plus the item you started with\./);
    assert.ok(await page.locator('#shop .sp').count() > 0, 'each item has its price');
    await page.locator('#p-cost').screenshot({ path: `${OUT}/${scheme}-shop-prices.png` });
    await page.screenshot({ path: `${OUT}/${scheme}-cost.png`, fullPage: true });
    await page.click('[data-act="shop-copy"]');
    assert.match(await page.locator('#toast').innerText(), /Copied the shopping list\./);
    assert.match(await page.evaluate(() => window.__copied), /^Shopping list: Blacksteel Gauntlets, item level 82 \(.+ prices, /);
    await page.uncheck('[data-act="shop-prices"]');
    await page.click('[data-act="shop-close"]');
    assert.equal(await page.locator('#p-cost').count(), 0);
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('data-act')), 'shop', 'focus goes back to the button');
    // A save from before spend was recorded is priced from the steps' titles, the same way
    await page.waitForTimeout(400);
    await page.evaluate(() => {
      const k = 'poe2-crafting-playbook-app-v2', raw = JSON.parse(localStorage.getItem(k));
      Object.values(raw.crafts).forEach((c) => (c.h || []).forEach((h) => { delete h.sp; delete h.b; }));
      localStorage.setItem(k, JSON.stringify(raw));
    });
    await page.reload();
    await choicesReady();
    assert.equal(await page.locator('.card .spent').innerText(), spentCard, 'old entries are priced from their titles');

    // A hand edit re-plans at once and shows as one "Edited the item" line; Undo next to Clear item takes it back
    await page.locator('.have:not(.empty) [data-act="have-del"]').last().click();
    assert.doesNotMatch(await page.locator('.card h3').textContent(), /Make room/);
    assert.match(await page.locator('.st.done.edit').innerText(), /Edited the item[\s\S]*Removed a junk suffix/);
    assert.equal(await page.getAttribute('#p-item [data-act="undo"]', 'title'), 'Undo: Removed a junk suffix');
    await page.click('#p-item [data-act="undo"]');
    assert.match(await page.locator('#toast').innerText(), /Undid “Removed a junk suffix”/);
    assert.match(await page.locator('.card h3').textContent(), /Make room/);
    assert.equal(await page.locator('.st.done.edit').count(), 0);
    // A change that changes nothing adds no undo step
    await page.click('#p-item [data-act="rarity"][data-v="rare"]');
    assert.equal(await page.getAttribute('#p-item [data-act="undo"]', 'title'), 'Undo: Add Runic Ward with the Sovereign Alloy');

    // The Plan screen is called Forge. Suggest fills in the magic base the plan starts from: a hard target on each side.
    assert.match(await page.locator('.tabs [data-go="plan"]').innerText(), /^Forge/);
    await page.click('#p-item [data-act="rarity"][data-v="magic"]');
    await page.click('#p-item [data-act="suggest"]');
    assert.match(await page.locator('#toast').innerText(), /Suggested a magic base with Maximum Life and Cold Resistance\. The rarest targets go on the base/);
    // "Add what's here" lists your design's targets first, the one for that row on top
    await page.locator('.srow', { hasText: 'Maximum Mana' }).locator('[data-act="have-add"]').click();
    assert.match(await page.locator('.fam.pin .fam-t').first().innerText(), /maximum Mana/);
    await page.screenshot({ path: `${OUT}/${scheme}-pins.png` });
    await page.locator('.fam.pin .fam-main').first().click();
    assert.equal(await page.locator('.srow', { hasText: 'Maximum Mana' }).locator('.have.st-hit').count(), 1);
    await page.screenshot({ path: `${OUT}/${scheme}-forge.png`, fullPage: true });

    await page.click('.tabs [data-go="ref"]');
    await page.screenshot({ path: `${OUT}/${scheme}-reference.png` });

    // Find a base in any slot. The gloves craft has progress, so picking boots starts a new craft.
    await page.click('.tabs [data-go="design"]');
    await page.fill('#find-q', 'cryptic');
    assert.deepEqual(await page.locator('.fo .fo-n').allTextContents(), ['Cryptic Crown', 'Cryptic Leggings', 'Cryptic Helm']);
    await page.screenshot({ path: `${OUT}/${scheme}-find.png` });
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('.bp-name').textContent(), 'Cryptic Leggings');
    assert.equal(await page.locator('.slot[aria-pressed="true"]').getAttribute('data-cls'), 'boots');
    assert.match(await page.locator('#toast').textContent(), /new craft for Cryptic Leggings/);
    // The new boots craft is empty, so a ring switches it in place. Clicking a result works too.
    await page.fill('#find-q', 'prismatic');
    await page.locator('.fo', { hasText: 'Prismatic Ring' }).click();
    assert.equal(await page.locator('.bp-name').textContent(), 'Prismatic Ring');
    assert.equal(await page.inputValue('#find-q'), '');
    await page.fill('#find-q', 'zzz');
    assert.match(await page.locator('#find-foot').textContent(), /No base matches/);
    await page.keyboard.press('Escape');
    assert.ok(await page.locator('#find-pop').isHidden());
    // Runefather's Grasping Mail: ring mods, Runic Ward only, made at the Verisium Anvil
    await page.fill('#find-q', 'runefather');
    await page.locator('.fo', { hasText: "Runefather's Grasping Mail" }).click();
    assert.equal(await page.locator('.bp-name').textContent(), "Runefather's Grasping Mail");
    const notes = await page.locator('.rf-info').allInnerTexts();
    assert.equal(notes.length, 2);
    assert.match(notes[0], /^Rolls ring mods too/);
    assert.match(notes[1], /^Made at the Verisium Anvil[\s\S]*Runic Ward \(550 base\)/);
    await page.click('[data-act="d-pick"][data-s="1"][data-i="0"]');
    await page.fill('#pk-q', 'cast speed');
    assert.equal(await page.locator('.fam', { hasText: 'Cast Speed' }).first().locator('.tag.ring').textContent(), 'Ring mod');
    await page.keyboard.press('Escape');
    await page.click('[data-act="d-pick"][data-s="0"][data-i="0"]');
    await page.fill('#pk-q', 'armour, evasion and energy');
    assert.equal(await page.locator('.fam .tag.dead').first().textContent(), 'No effect here');
    await page.keyboard.press('Escape');
    await addTarget(page, 0, 0, 'armour, evasion and energy', 'Armour, Evasion and Energy Shield');
    assert.match(await page.locator('.box.warn .box-route').first().textContent(), /^Does nothing here: this base has no Armour, Evasion or Energy Shield/);
    await addTarget(page, 1, 0, 'cast speed', 'Cast Speed');
    await page.screenshot({ path: `${OUT}/${scheme}-father.png`, fullPage: true });
    // Special crafts: the list under the slots, a pick fills the design, and the Forge has its market notes
    await page.click('#rail [data-act="sp-open"]');
    await page.waitForSelector('#spbox:not([hidden])');
    assert.equal(await page.locator('.sp-item').count(), SPECIALS.list.length);
    await page.locator('[data-act="sp-pick"][data-k="father"]').click();
    assert.ok(await page.locator('#spbox').isHidden());
    assert.match(await page.locator('#toast').innerText(), /^Runefather’s Grasping Mail: the mods are in your design\./);
    assert.equal(await page.locator('.bp-name').textContent(), "Runefather's Grasping Mail");
    assert.match(await page.locator('.sp-info').innerText(), /^Special craft: Runefather’s Grasping Mail/);
    const father = SPECIALS.list.find((x) => x.id === 'father');
    assert.equal(await page.locator('.box:not(.empty)').count(), father.targets[0].length + father.targets[1].length);
    await page.click('[data-act="sp-notes"]');
    await page.waitForSelector('#p-intel[open]');
    assert.match(await page.locator('#p-intel').innerText(), /Market notes · Runefather’s Grasping Mail[\s\S]*To test first\./);
    assert.ok(await page.locator('#p-intel .intel-src a').count() >= 2, 'sources');
    // Mods by priority: six top lines and two alternatives, ticked against the item
    assert.equal(await page.locator('#p-intel .prio li').count(), 8);
    assert.match(await page.locator('#p-intel .prio li').first().innerText(), /^1\s*\+1 to Level of all Spell Skills/);
    assert.equal(await page.locator('#p-intel .prio-sum').count(), 0, 'nothing on the item yet');
    await page.click('#p-item [data-act="start-copy"]');
    await page.waitForSelector('#p-intel .prio-sum');
    assert.match(await page.locator('#p-intel .prio-sum').innerText(), /^Your item: 4 of the top 6\.$/);
    assert.equal(await page.locator('#p-intel .prio li.hit').count(), 4);
    assert.ok(await page.locator('#p-intel').evaluate((el) => el.open), 'hand edits leave the notes open');
    await page.screenshot({ path: `${OUT}/${scheme}-special.png` });
    await page.waitForTimeout(400);
    await page.reload();
    await page.waitForSelector('#p-intel');
    assert.match(await page.locator('#p-intel summary').innerText(), /Runefather’s Grasping Mail/, 'the craft remembers it’s a special');
    await page.click('.tabs [data-go="design"]');
    // Import an item copied in game: the preview shows what was recognised, Import makes it the design
    await page.click('.imp-btn[data-act="imp-open"]');
    await page.waitForFunction(() => document.activeElement.id === 'imp-text');
    assert.ok(await page.locator('[data-act="imp-go"]').isDisabled(), 'nothing to import yet');
    await page.fill('#imp-text', GAME_ITEM);
    assert.match(await page.locator('#imp-prev .imp-base').innerText(), /^Blacksteel Gauntlets · runeforged · item level 80 · Rare$/);
    assert.deepEqual(await page.locator('#imp-prev .imp-tier').allInnerTexts(), ['T1', 'T1', 'Crafted', 'T2', 'T3', 'T2 · desecrated']);
    await page.screenshot({ path: `${OUT}/${scheme}-import.png` });
    await page.click('[data-act="imp-go"]');
    assert.ok(await page.locator('#impbox').isHidden());
    assert.match(await page.locator('#toast').innerText(), /^Imported Blacksteel Gauntlets, item level 80: 3 prefixes and 3 suffixes\. The Runefather’s Grasping Mail craft is in My crafts\.$/, 'a special craft goes by its name');
    assert.equal(await page.locator('.bp-name').textContent(), 'Blacksteel Gauntlets');
    assert.equal(await page.inputValue('#d-ilvl'), '80');
    assert.ok(await page.isChecked('#d-rf'), 'runeforged');
    assert.deepEqual((await page.locator('.box:not(.empty) .box-text').allInnerTexts()), ['+(140–159) to maximum Life', '+(105–124) to maximum Mana', '(24–30)% increased Runic Ward', '+(36–40)% to Cold Resistance', '+(31–35)% to Fire Resistance', '+(31–33) to Dexterity']);
    assert.deepEqual(await page.locator('.box-tier select').evaluateAll((els) => els.map((e) => e.selectedOptions[0].textContent)), ['T1+ · lvl 60', 'T1+ · lvl 60', 'Alloy', 'T2+ · lvl 71', 'T3+ · lvl 60', 'T2+ · lvl 74'], 'the tiers it has, numbered as in game');
    // My crafts: special crafts by name and in purple, rename in place, tick crafts to delete them together
    await page.click('#crafts-open');
    await page.waitForSelector('#drawer .craft');
    assert.match(await page.locator('#drawer .craft.special .cn').first().innerText(), /^Runefather’s Grasping Mail/);
    assert.equal(await page.locator('#drawer [data-act="dr-del"]').isVisible(), false, 'no delete until something is ticked');
    await page.evaluate(() => { document.querySelector('#drawer .drawer-card').dataset.keep = '1'; });
    await page.click('#drawer .craft.cur [data-act="dr-ren"]');
    await page.fill('#dr-name', 'Blight Caress copy');
    await page.keyboard.press('Enter');
    assert.match(await page.locator('#drawer .craft.cur .cn').innerText(), /^Blight Caress copy/);
    assert.match(await page.locator('#drawer .craft.cur .cm').innerText(), /^Blacksteel Gauntlets · /, 'the base shows under a name');
    const before = await page.locator('#drawer .craft').count();
    const boxes = page.locator('#drawer .craft:not(.cur) [data-sel]');
    await boxes.nth(0).check();
    await boxes.nth(1).check();
    assert.match(await page.locator('#drawer .dr-sel').innerText(), /^2 selected/);
    assert.equal(await page.evaluate(() => document.querySelector('#drawer .drawer-card').dataset.keep), '1', 'renaming and ticking keep the drawer as it is: only the list changes');
    assert.equal(await page.evaluate(() => document.querySelector('#drawer .drawer-card').getAnimations().length), 0, 'no slide-in replay');
    await page.screenshot({ path: `${OUT}/${scheme}-crafts.png` });
    await page.click('#drawer [data-act="dr-del"]');
    assert.match(await page.locator('#drawer .dr-sel').innerText(), /^Delete 2 crafts\? This can’t be undone\./);
    await page.click('#drawer [data-act="dr-del-yes"]');
    assert.equal(await page.locator('#drawer .craft').count(), before - 2);
    assert.match(await page.locator('#toast').innerText(), /^Deleted 2 crafts\.$/);
    await page.waitForTimeout(400);
    await page.reload();
    await page.click('#crafts-open');
    assert.match(await page.locator('#drawer .craft.cur .cn').innerText(), /^Blight Caress copy/, 'the name is saved');
    await page.keyboard.press('Escape');
    await ctx.close();
  });

  // A last target that needs a second crafted slot: the plan offers Astrid's Creativity, then shows the way.
  // At 1280px wide the league switch sits in a row under the header.
  job('astrid', async () => {
    const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark' });
    // This browser won't let the app copy, so "Copy for a chat" shows the text to copy by hand
    await ctx2.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('blocked')) } });
      document.execCommand = () => false;
    });
    const q = await ctx2.newPage();
    q.on('pageerror', (e) => errors.push('astrid: ' + e.message));
    await q.goto(URL);
    assert.ok(await q.locator('.league-row').isVisible(), 'league row under the header');
    assert.ok(await q.locator('.bar .league-wrap').isHidden(), 'no league switch in the header');
    await q.fill('#find-q', 'cryptic leggings');
    await q.keyboard.press('Enter');
    await addTarget(q, 0, 0, 'movement speed', 'Movement Speed');
    await addTarget(q, 0, 1, 'runic ward', 'Runic Ward');
    await addTarget(q, 1, 0, 'rarity', 'Rarity of Items');
    await addTarget(q, 1, 1, 'socketed augment', 'Socketed Augment');
    await q.click('[data-act="to-plan"]');
    await q.click('#p-item [data-act="start-copy"]');
    await q.locator('.srow', { hasText: 'Socketed Augment' }).locator('[data-act="have-del"]').click();
    await q.click('#p-steps [data-act="setup-done"]');
    assert.match(await q.locator('.card h3').textContent(), /Use Astrid’s Creativity for Effect of Socketed Augment Items/);
    // The rune offer compares what each way on still costs
    await q.waitForFunction(() => [...document.querySelectorAll('.oc .ofin')].every((e) => !/…/.test(e.textContent)));
    assert.match(await q.locator('.cmp .oc[data-ck="astrid"] .otry').innerText(), /^the rune: /);
    assert.match(await q.locator('.cmp .oc[data-ck="astrid"] .ofin').innerText(), /to finish|Very high/);
    await q.screenshot({ path: `${OUT}/dark-astrid.png`, fullPage: true });
    await q.click('.card [data-act="out"][data-i="0"]');
    assert.match(await q.locator('#toast').innerText(), /Astrid’s Creativity is on/);
    assert.equal(await q.locator('.st', { hasText: 'Socket Astrid’s Creativity' }).count(), 1, 'the plan sockets the rune');
    await q.click('.steps-tools [data-act="copy-craft"]');
    await q.waitForSelector('#copybox:not([hidden])');
    assert.match(await q.inputValue('#cb-text'), /I plan to use Astrid’s Creativity so it can hold two crafted mods\./);
    assert.match(await q.inputValue('#cb-text'), /\nNEXT STEP \(step 3\)\n.+\n[\s\S]*\d+\. Socket Astrid’s Creativity: Artificer’s Orb, Astrid’s Creativity/);
    await q.screenshot({ path: `${OUT}/dark-copybox.png` });
    await q.keyboard.press('Escape');
    assert.ok(await q.locator('#copybox').isHidden());
    await q.click('.tabs [data-go="design"]');
    assert.ok(await q.isChecked('#d-astrid'));
    // The gold + starts a new craft in the same slot and says the old one is saved
    await q.click('.new-btn');
    assert.match(await q.locator('#toast').innerText(), /New craft started\. The Cryptic Leggings craft is saved in My crafts/);
    assert.equal(await q.locator('#d-item .box:not(.empty)').count(), 0);
    assert.equal(await q.locator('.slot[aria-pressed="true"]').getAttribute('data-cls'), 'boots');
    await ctx2.close();
  });

  // Phone
  job('phone', async () => {
    const ph = await browser.newContext({ viewport: { width: 400, height: 860 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    const p = await ph.newPage();
    p.on('pageerror', (e) => errors.push('phone: ' + e.message));
    await p.goto(URL);
    await addTarget(p, 0, 0, 'maximum life', 'to maximum Life');
    await p.click('[data-act="to-plan"]');
    // On a phone the steps come first, with the setup steps' buttons at the top
    assert.ok(await p.locator('#p-steps .pick3').isVisible());
    await p.locator('#p-steps [data-act="rarity"][data-v="magic"]').tap();
    await p.locator('#p-steps [data-act="suggest"]').tap();
    assert.match(await p.locator('.now-on').innerText(), /On it now: Maximum Life/);
    assert.match(await p.locator('.st.now .card-k').textContent(), /Now · step 3/, 'Suggest fills in the item, so step 3 is next');
    // Step 3 says what to buy; the tier you got can be set, then Bought it records the base and the plan goes on
    assert.match(await p.locator('.st.now .card h3').innerText(), /^Buy a magic /);
    assert.match(await p.locator('.buy-mods').innerText(), /Maximum Life/);
    assert.match(await p.locator('.st.next h4').first().innerText(), /Step 4:/, 'the plan follows the purchase');
    await p.locator('.buy-mods select').first().selectOption({ label: 'T2' });
    assert.match(await p.locator('#p-card .have:not(.empty) .h-text').first().innerText(), /maximum Life/);
    await p.locator('[data-act="buy-done"]').tap();
    assert.match(await p.locator('.st.now .card-k').textContent(), /Now · step 4/);
    assert.match(await p.locator('.st.done:not(.setup-done)').first().innerText(), /Buy a magic [\s\S]*Bought it: Maximum Life T2/);
    await p.locator('.steps-tools [data-act="undo"]').tap();
    assert.match(await p.locator('.st.now .card h3').innerText(), /^Buy a magic /, 'Undo brings the purchase back');
    assert.ok(await p.locator('#p-steps .to-item').isVisible(), 'a jump to the item card on a phone');
    const [sw, w] = await p.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    assert.ok(sw <= w, 'no sideways scroll on a phone');
    assert.ok(await p.locator('.league-row').isVisible(), 'league switch under the header on a phone');
    assert.deepEqual(await p.locator('.league-row [data-lg]').allInnerTexts(), ['EA', 'Std', 'SC', 'HC'], 'short league names on a phone');
    assert.equal(await p.locator('#saved').innerText(), 'Saved');
    await p.screenshot({ path: `${OUT}/phone-plan.png`, fullPage: true });
    // The shopping list fits a phone too
    await p.locator('.steps-tools [data-act="shop"]').tap();
    await p.waitForSelector('#shop');
    const [sw3, w3] = await p.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    assert.ok(sw3 <= w3, 'no sideways scroll with the shopping list open');
    await p.screenshot({ path: `${OUT}/phone-cost.png`, fullPage: true });
    await p.locator('#p-cost').screenshot({ path: `${OUT}/phone-shop.png` });
    await p.locator('[data-act="shop-close"]').tap();
    // The Story screen: the story at five lengths, and a fact at a time
    await p.locator('.tabbar [data-go="story"]').tap();
    const lens = await p.locator('#s-len button').allInnerTexts();
    assert.deepEqual(lens, ['50 words', '100 words', '250 words', '500 words', '1,000 words']);
    for (const [i, target] of [[0, 50], [2, 250], [4, 1000]]) {
      await p.locator('#s-len button').nth(i).tap();
      const words = (await p.locator('#s-text').innerText()).trim().split(/\s+/).length;
      assert.ok(Math.abs(words - target) <= target * 0.2, target + ' words: got ' + words);
    }
    const fact = await p.locator('#s-fact').innerText();
    assert.ok(fact.length > 20, 'a fact');
    await p.locator('[data-act="story-fact"]').tap();
    assert.notEqual(await p.locator('#s-fact').innerText(), fact, 'another fact');
    const [sw4, w4] = await p.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    assert.ok(sw4 <= w4, 'no sideways scroll on the Story screen');
    await p.screenshot({ path: `${OUT}/phone-story.png`, fullPage: true });
    await p.click('.tabbar [data-go="design"]');
    await p.fill('#find-q', 'cryptic leg');
    await p.screenshot({ path: `${OUT}/phone-find.png` });
    await p.locator('.fo').first().tap();
    assert.equal(await p.locator('.bp-name').textContent(), 'Cryptic Leggings');
    const [sw2, w2] = await p.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    assert.ok(sw2 <= w2, 'no sideways scroll on a phone after a search');
    // On a phone the slot list is a drawer from the left instead of the side rail
    assert.ok(await p.locator('#rail').isHidden(), 'no slot rail on a phone');
    await p.tap('#slot-pick');
    await p.waitForSelector('#slots:not([hidden])');
    assert.equal(await p.locator('#slots .slot[data-act="cls"]').count(), await p.evaluate(() => window.DATA.classes.length));
    assert.equal(await p.locator('#slots [data-act="sp-open"]').count(), 1, 'Special under the slots');
    await p.locator('#slots .drawer-card').evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    await p.screenshot({ path: `${OUT}/phone-slots.png` });
    await p.locator('#slots [data-cls="ring"]').tap();
    await p.waitForSelector('#slots', { state: 'hidden' });
    assert.equal(await p.locator('.bp-name').textContent(), 'Prismatic Ring');
    assert.match(await p.locator('#slot-pick').textContent(), /Ring/);
    // Special crafts on a phone: from the slot drawer
    await p.tap('#slot-pick');
    await p.waitForSelector('#slots:not([hidden])');
    await p.locator('#slots [data-act="sp-open"]').tap();
    await p.waitForSelector('#spbox:not([hidden])');
    const [sw6, w6] = await p.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    assert.ok(sw6 <= w6, 'no sideways scroll with the special list open');
    await p.waitForTimeout(250);   // the dialog fades in
    await p.screenshot({ path: `${OUT}/phone-special.png` });
    await p.locator('[data-act="sp-pick"][data-k="ma-gloves"]').tap();
    assert.equal(await p.locator('.bp-name').textContent(), 'Secured Wraps');
    // Import on a phone, as my item in progress: the Forge starts from it
    await p.locator('.imp-btn[data-act="imp-open"]').tap();
    await p.fill('#imp-text', GAME_ITEM);
    await p.locator('#imp-mine').check();
    const [sw5, w5] = await p.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    assert.ok(sw5 <= w5, 'no sideways scroll with the import box open');
    await p.screenshot({ path: `${OUT}/phone-import.png` });
    await p.locator('[data-act="imp-go"]').tap();
    assert.match(await p.locator('#toast').innerText(), /on your item in the Forge too\./);
    await p.locator('.tabbar [data-go="plan"]').tap();
    const have = await p.locator('#p-item').innerText();
    for (const t of ['maximum Life', 'maximum Mana', 'Runic Ward', 'Cold Resistance', 'Fire Resistance', 'Dexterity']) assert.ok(have.includes(t), 'on the item: ' + t);
    assert.doesNotMatch(await p.locator('.st.now .card h3').innerText(), /What kind of item|What’s on it/, 'the setup is done: the plan goes on from the item');
  });

  // The Forge's two imports: next to Want (the design, as on Design) and next to Have (your item in progress, also at step 2)
  job('forge import', async () => {
    const fctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme: 'dark' });
    const f = await fctx.newPage();
    f.on('pageerror', (e) => errors.push('forge import: ' + e.message));
    await f.goto(URL);
    await f.click('.tabs [data-go="plan"]');
    await f.click('#p-item [data-act="imp-open"]');
    await f.fill('#imp-text', GAME_ITEM);
    await f.click('[data-act="imp-go"]');
    assert.ok(await f.locator('#v-plan').isVisible(), 'the Want import stays in the Forge');
    assert.equal(await f.locator('#p-item .want .wn').count(), 6, 'six targets on the Want side');
    await f.locator('.st.now button', { hasText: 'Rare' }).first().click();
    await f.locator('.st.now [data-act="imp-have"]').click();
    assert.equal(await f.locator('#imp-mine').count(), 0, 'no "it\'s my item" box: it is your item');
    await f.fill('#imp-text', GAME_ITEM.replace('+113(105-124) to maximum Mana', '+95(90-104) to maximum Mana'));
    assert.equal(await f.locator('[data-act="imp-go"]').innerText(), 'Put it on my item');
    await f.click('[data-act="imp-go"]');
    assert.match(await f.locator('#toast').innerText(), /^Your item now has its 6 mods from the game\. The steps follow it\.$/);
    assert.doesNotMatch(await f.locator('.st.now .card h3').innerText(), /What kind of item|What’s on it/, 'the setup is done');
    assert.match(await f.locator('#p-item').innerText(), /T2/, 'the mana it has, at T2');
    assert.match(await f.getAttribute('.steps-tools [data-act="undo"]', 'title'), /Imported from the game/, 'one undoable edit');
    await f.click('#p-item [data-act="imp-have"]');
    await f.fill('#imp-text', 'Item Class: Body Armours\nRarity: Rare\nX\nGrasping Mail\n--------\nItem Level: 81\n--------\n+100 to maximum Life');
    assert.match(await f.locator('#imp-prev .imp-err').innerText(), /this craft is for Gloves/);
    assert.ok(await f.locator('[data-act="imp-go"]').isDisabled(), 'another slot can’t go on this item');
    await f.keyboard.press('Escape');
    await f.screenshot({ path: `${OUT}/dark-forge-import.png` });
    await fctx.close();
  });

  // Moving a mod to another row of its box: Cold Resistance kept in place of Fire Resistance (drag, keyboard, Keep)
  const MOVE_STATE = (() => {
    const DATA = require('../data/data.json');
    const E = require('../src/engine.js').createEngine(DATA, require('./prices-fixed.js'));
    const cat = E.catalog('Secured Wraps', 82);
    const mi = (s, t, tl) => E.tierOptions(cat, cat.sides[s].find((x) => x.t === t).f).find((o) => o.label === tl).mi;
    const k = (s, t, tl) => ({ k: DATA.ids[mi(s, t, tl)] });
    const craft = { v: 2, id: 'mv1', cls: 'gloves', base: 'Secured Wraps', ilvl: 82, su: 3, at: 1, h: [],
      t: [[k(0, 'Adds # to # Lightning damage to Attacks', 'T1'), k(0, 'Adds # to # Cold damage to Attacks', 'T1'), k(0, '#% increased Evasion and Energy Shield', 'T1')],
        [k(1, '+# to Level of all Melee Skills', 'T1'), k(1, '#% increased Critical Hit Chance', 'T1'), k(1, '+#% to Fire Resistance', 'T2')]],
      st: { r: 'rare', d: {}, sk: [], m: [
        Object.assign({ id: 'ev', s: 0, mk: 'auto' }, k(0, '#% increased Evasion and Energy Shield', 'T1')),
        Object.assign({ id: 'cold', s: 1, mk: 'auto' }, k(1, '+#% to Cold Resistance', 'T4')),
        Object.assign({ id: 'crit', s: 1, mk: 'auto' }, k(1, '#% increased Critical Hit Chance', 'T1'))] } };
    return JSON.stringify({ crafts: { mv1: craft }, cur: 'mv1', league: 'sc', view: 'plan' });
  })();
  job('move', async () => {
    const mctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme: 'dark' });
    await mctx.addInitScript((st) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('poe2-crafting-playbook-app-v2', st); sessionStorage.setItem('seeded', '1'); } }, MOVE_STATE);
    const mv = await mctx.newPage();
    mv.on('pageerror', (e) => errors.push('move: ' + e.message));
    await mv.goto(URL + '#forge');
    const nowTitle = () => mv.locator('.st.now .card h3').innerText();
    assert.equal(await nowTitle(), 'Make room on the suffix side');
    const skips = await mv.locator('.st.now .opt .ol').allInnerTexts();
    assert.ok(skips.some((t) => /^Skip Level of all Melee Skills/.test(t)) && skips.some((t) => /^Skip Fire Resistance/.test(t)), 'a skip for each target that needs the slot');
    assert.equal(await mv.locator('#p-item .h-grip').count(), 1, 'only the mod that isn’t a target can move');
    // Drag it by its grip onto the Fire Resistance row
    const gb = await mv.locator('#p-item .h-grip[data-id="cold"]').boundingBox();
    const tb = await mv.locator('#p-item .srow[data-s="1"][data-r="2"]').boundingBox();
    await mv.mouse.move(gb.x + gb.width / 2, gb.y + gb.height / 2);
    await mv.mouse.down();
    await mv.mouse.move(gb.x + 20, gb.y + 30, { steps: 4 });
    await mv.mouse.move(tb.x + tb.width * 0.7, tb.y + tb.height / 2, { steps: 8 });
    assert.equal(await mv.locator('#p-item .srow.drop-over').getAttribute('data-r'), '2', 'the row under the pointer lights up');
    await mv.mouse.up();
    assert.match(await mv.locator('#toast').innerText(), /^Cold Resistance now counts in place of Fire Resistance\./);
    const fireRow = mv.locator('#p-item .srow[data-s="1"][data-r="2"]');
    assert.match(await fireRow.innerText(), /Cold Resistance[\s\S]*In place of Fire Resistance · T4/);
    assert.equal(await fireRow.locator('[data-act="mark"][data-v="keep"]').getAttribute('aria-pressed'), 'true', 'kept');
    assert.notEqual(await nowTitle(), 'Make room on the suffix side', 'no room to make: the steps go on');
    await mv.waitForTimeout(400);
    await mv.reload();
    assert.match(await mv.locator('#p-item .srow[data-s="1"][data-r="2"]').innerText(), /In place of Fire Resistance/, 'saved with the craft');
    await mv.screenshot({ path: `${OUT}/dark-forge-move.png` });
    await mv.click('#p-item [data-act="undo"]');
    assert.equal(await nowTitle(), 'Make room on the suffix side', 'Undo takes it back');
    // Keyboard: the grip picks it up, the rows it can go to become buttons, Escape puts it down
    await mv.focus('#p-item .h-grip[data-id="cold"]');
    await mv.keyboard.press('Enter');
    assert.equal(await mv.locator('#p-item .have.drop').count(), 1);
    assert.equal(await mv.evaluate(() => document.activeElement.getAttribute('data-act')), 'move-to', 'focus on the first row it can go to');
    await mv.keyboard.press('Escape');
    assert.equal(await mv.locator('#p-item .have.drop').count(), 0);
    assert.equal(await mv.evaluate(() => document.activeElement.getAttribute('data-act')), 'move', 'focus back on the grip');
    await mv.keyboard.press('Enter');
    await mv.keyboard.press('Enter');
    assert.match(await mv.locator('#p-item .srow[data-s="1"][data-r="2"]').innerText(), /In place of Fire Resistance/);
    // Ditch puts it back as junk; Keep in a target's row keeps it in place of that target
    await mv.click('#p-item .srow[data-s="1"][data-r="2"] [data-act="mark"][data-v="junk"]');
    const firstRow = mv.locator('#p-item .srow[data-s="1"][data-r="0"]');
    assert.match(await firstRow.innerText(), /Cold Resistance[\s\S]*Not wanted/);
    await firstRow.locator('[data-act="mark"][data-v="keep"]').click();
    assert.match(await firstRow.innerText(), /In place of Level of all Melee Skills/);
    await mctx.close();
  });

  // Import a build: a zip of .build files (the game's Build Planner), pick a step, then an item
  const { makeZip } = require('./zip.js');
  const step = (n, label, gloves) => JSON.stringify({ author: 'Ky', link: 'https://mobalytics.gg/poe-2/builds/example', name: label + ' {' + n + '} - [1.0.1] Example Build',
    inventory_slots: [
      { inventory_id: 'Gloves1', slot_x: 0, slot_y: 0, additional_text: gloves },
      { inventory_id: 'Helm1', slot_x: 0, slot_y: 0, unique_name: "Alpha's Howl" },
      { inventory_id: 'Flask1', slot_x: 0, slot_y: 0, additional_text: 'Ultimate Mana Flask' }] });
  const BUILD_ZIP = makeZip([
    { name: 'Act 1 {1}.build', data: step(1, 'Act 1', 'Rope Cuffs\n1. +40 to maximum Life') },
    { name: 'Endgame Step 1 {2}.build', data: step(2, 'Endgame Step 1', 'Runeforged Blacksteel Gauntlets\n1. +190 to maximum Life\n2. +105 to maximum Mana\n3. +41% to Fire Resistance\n4. 31% increased Critical Hit Chance\n\nA note from the author') }]);
  for (const vp of [{ width: 1440, height: 1000, name: 'dark' }, { width: 400, height: 860, name: 'phone', touch: true }]) job('build ' + vp.name, async () => {
    const bctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, colorScheme: 'dark', hasTouch: !!vp.touch, isMobile: !!vp.touch });
    const bp = await bctx.newPage();
    bp.on('pageerror', (e) => errors.push('build ' + vp.name + ': ' + e.message));
    await bp.goto(URL + '#design');
    await bp.click('[data-act="bld-open"]');
    assert.equal(await bp.locator('#bld-file').count(), 1, 'a file picker');
    await bp.setInputFiles('#bld-file', { name: '1.0.1_Example_Build.zip', mimeType: 'application/zip', buffer: BUILD_ZIP });
    await bp.waitForSelector('.bld-steps');
    await bp.waitForFunction(() => /^Added 1\.0\.1 Example Build: 2 steps\./.test(document.getElementById('bld-msg').textContent));
    assert.deepEqual(await bp.locator('.bld-steps button').allInnerTexts(), ['Act 1', 'Endgame Step 1']);
    assert.equal(await bp.locator('.bld-steps [aria-pressed="true"]').innerText(), 'Endgame Step 1', 'the last step first');
    const gloves = bp.locator('.bld-it', { hasText: 'Gloves' });
    assert.match(await gloves.innerText(), /Runeforged Blacksteel Gauntlets/);
    assert.match(await gloves.innerText(), /asks 190, above the best roll/);
    assert.match(await gloves.innerText(), /Left out: A note from the author/);
    assert.match(await bp.locator('.bld-it', { hasText: 'Helmet' }).innerText(), /Uniques can’t be crafted/);
    assert.match(await bp.locator('.bld-it', { hasText: 'Flask' }).innerText(), /Ultimate Mana Flask\s+Craft this/);
    const [sw, w] = await bp.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    assert.ok(sw <= w, 'no sideways scroll with the build open');
    await bp.screenshot({ path: `${OUT}/${vp.name}-build.png` });
    await gloves.locator('[data-act="bld-use"]').click();
    assert.ok(await bp.locator('#bldbox').isHidden(), 'the dialog closes');
    assert.equal(await bp.evaluate(() => document.activeElement.getAttribute('data-act')), 'bld-open', 'focus back on Import a build');
    assert.equal(await bp.evaluate(() => { const a = window.App.get(); return a.crafts[a.curId].name; }), 'Ky: Endgame Step 1 · Gloves', 'named after the step and the slot');
    assert.match(await bp.locator('#toast').innerText(), /^From Endgame Step 1: Runeforged Blacksteel Gauntlets, 2 prefixes and 2 suffixes\. 1 mod left out\./);
    assert.equal(await bp.locator('.bp-name').innerText(), 'Blacksteel Gauntlets');
    assert.ok(await bp.locator('#d-rf').isChecked(), 'runeforged, as the build says');
    // kept in this browser, on the step last used
    await bp.reload();
    await bp.click('[data-act="bld-open"]');
    assert.equal(await bp.locator('.bld-steps [aria-pressed="true"]').innerText(), 'Endgame Step 1');
    await bp.click('.bld-steps [data-i="0"]');
    assert.match(await bp.locator('.bld-items').innerText(), /Rope Cuffs/);
    // another step file of the same guide joins this build; another guide is a second build
    await bp.setInputFiles('#bld-file', { name: 'Endgame Step 2 {3}.build', mimeType: 'application/octet-stream', buffer: Buffer.from(step(3, 'Endgame Step 2', 'Sirenscale Gloves\n+100 to maximum Life')) });
    await bp.waitForFunction(() => /^Added Endgame Step 2 to 1\.0\.1 Example Build \(3 steps in all\)\.$/.test(document.getElementById('bld-msg').textContent));
    assert.deepEqual(await bp.locator('.bld-steps button').allInnerTexts(), ['Act 1', 'Endgame Step 1', 'Endgame Step 2']);
    assert.equal(await bp.locator('.bld-steps [aria-pressed="true"]').innerText(), 'Endgame Step 2', 'the step just opened is shown');
    await bp.setInputFiles('#bld-file', { name: 'other.build', mimeType: 'application/octet-stream', buffer: Buffer.from(JSON.stringify({ author: 'Someone Else With A Long Name', name: 'A much longer guide title for the select {1} - Another guide with a long title',
      inventory_slots: [{ inventory_id: 'Ring1', additional_text: 'Prismatic Ring\n+100 to maximum Life' }] })) });
    await bp.waitForSelector('#bld-pick');
    assert.ok(await bp.locator('#bldbox').evaluate((el) => el.contains(document.activeElement)), 'focus stays in the dialog after a one-step file');
    const [bsw, bcw] = await bp.locator('.bld-body').evaluate((el) => [el.scrollWidth, el.clientWidth]);
    assert.ok(bsw <= bcw, 'nothing sticks out of the dialog with two builds (' + bsw + ' > ' + bcw + ')');
    await bp.waitForFunction(() => /^Added Another guide with a long title: 1 step\./.test(document.getElementById('bld-msg').textContent));
    const msgBox = await bp.locator('#bld-msg').boundingBox();
    assert.ok(msgBox && msgBox.y + msgBox.height <= vp.height, 'the message is in view');
    await bp.selectOption('#bld-pick', { label: '1.0.1 Example Build' });
    await bp.click('[data-act="bld-del"]');
    await bp.click('[data-act="bld-del-yes"]');
    assert.equal(await bp.locator('.bld-steps').count(), 0, 'removed');
    await bp.waitForFunction(() => /^Removed /.test(document.getElementById('bld-msg').textContent));
    await bp.keyboard.press('Escape');
    assert.ok(await bp.locator('#bldbox').isHidden());
    if (!vp.touch) {
      await bp.click('[data-act="bld-open"]');
      await bp.setInputFiles('#bld-file', { name: 'notes.build', mimeType: 'application/octet-stream', buffer: Buffer.from('{"hello":1}') });
      await bp.waitForFunction(() => /No build in that file/.test(document.getElementById('bld-msg').textContent));
      assert.ok(await bp.locator('#bld-msg').isVisible(), 'a failed file says so in view');
      // a zip bomb (a 64 MB entry that claims 500 bytes) is stopped while it inflates, in the browser too
      const bomb = makeZip([{ name: 'a.build', data: ' '.repeat(64 << 20) }]);
      const cdAt = bomb.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
      bomb.writeUInt32LE(500, cdAt + 24);
      const res = await bp.evaluate(async (b64) => {
        const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0)), t0 = performance.now();
        const r = await window.BuildFile.readFiles([new File([bytes], 'bomb.zip')]);
        return { error: r.error, ms: performance.now() - t0 };
      }, bomb.toString('base64'));
      assert.equal(res.error, 'toobig');
      assert.ok(res.ms < 3000, 'stopped early (' + Math.round(res.ms) + ' ms)');
    }
    await bctx.close();
  });

  // What's new: the version in the header opens what each version added, newest first; a dot says there's something unread
  for (const vp of [{ width: 1440, height: 1000, name: 'dark' }, { width: 400, height: 860, name: 'phone', touch: true }]) job('news ' + vp.name, async () => {
    const nctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, colorScheme: 'dark', hasTouch: !!vp.touch, isMobile: !!vp.touch });
    await nctx.addInitScript(() => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('poe2-crafting-playbook-seen', '12'); sessionStorage.setItem('seeded', '1'); } });
    const np = await nctx.newPage();
    np.on('pageerror', (e) => errors.push('news ' + vp.name + ': ' + e.message));
    await np.goto(URL + '#design');
    assert.ok(await np.locator('.brand-v .bv-dot').isVisible(), 'a dot: changes since V12');
    assert.match(await np.getAttribute('.brand-v', 'aria-label'), /changes since your last look/);
    await np.click('.brand-v');
    const rows = await np.locator('.news li').allInnerTexts();
    const ver = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')).appVersion;
    assert.match(rows[0], new RegExp('^V' + ver + '\\b'), 'the newest first');
    assert.ok(rows.some((r) => /^V7–V9/.test(r)), 'a feature built over several versions is one line');
    assert.equal(await np.locator('.news .news-new').count(), CHANGES.filter((x) => x.v[1] > 12).length, 'New on what came after V12');
    const [sw, w] = await np.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    assert.ok(sw <= w, 'no sideways scroll with What’s new open');
    await np.screenshot({ path: `${OUT}/${vp.name}-news.png` });
    await np.keyboard.press('Escape');
    assert.ok(await np.locator('#newsbox').isHidden());
    assert.equal(await np.evaluate(() => document.activeElement.classList.contains('brand-v')), true, 'focus back on the version');
    assert.ok(await np.locator('.brand-v .bv-dot').isHidden(), 'read: no dot');
    await np.reload();
    assert.ok(await np.locator('.brand-v .bv-dot').isHidden(), 'still read after a reload');
    await nctx.close();
  });

  // 1.0's ring mods: the Genesis Tree's caster mods in the picker, and a plan that starts from a ring that has them
  job('ring', async () => {
    const rctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme: 'dark' });
    const r = await rctx.newPage();
    r.on('pageerror', (e) => errors.push('ring: ' + e.message));
    await r.goto(URL + '#design');
    await r.locator('#rail .slot', { hasText: /^Ring/ }).click();
    const pick = async (s, i, q, t) => {
      await r.click(`[data-act="d-pick"][data-s="${s}"][data-i="${i}"]`);
      await r.fill('#pk-q', q);
      const fam = r.locator('.fam', { hasText: t }).first();
      assert.equal(await fam.locator('.tag.tree').innerText(), 'Genesis Tree', t + ' says where it comes from');
      if (i === 0 && s === 0) await r.screenshot({ path: `${OUT}/dark-ring-picker.png` });
      await fam.locator('.fam-main').click();
      await r.waitForSelector('#picker', { state: 'hidden' });
    };
    await pick(0, 0, 'spell damage', '% increased Spell Damage');
    await pick(0, 1, 'mana cost', 'Mana Cost Efficiency of Spells');
    await pick(1, 0, 'level of all spell', '+1 to Level of all Spell Skills');
    assert.deepEqual(await r.locator('.box:not(.empty) .box-text').allInnerTexts(), ['(35–39)% increased Spell Damage', '(23–26)% increased Mana Cost Efficiency of Spells', '+1 to Level of all Spell Skills']);
    await addTarget(r, 1, 1, 'fire resistance', 'to Fire Resistance');
    assert.match(await r.locator('#d-route').innerText(), /Genesis Tree · on the ring you start from/);
    await r.screenshot({ path: `${OUT}/dark-ring.png`, fullPage: true });
    await r.click('[data-act="to-plan"]');
    assert.match(await r.locator('.st.next h4').first().innerText(), /Get a ring from the Genesis Tree/);
    await r.click('#p-item [data-act="rarity"][data-v="rare"]');
    await r.click('#p-item [data-act="suggest"]');
    assert.match(await r.locator('.st.now .card h3').innerText(), /^Buy a rare Prismatic Ring/);
    await r.click('[data-act="buy-done"]');
    assert.doesNotMatch(await r.locator('.st.now .card').innerText(), /new base costs less/, 'a ring from the tree isn’t a cheap base');
    await r.click('.steps-tools [data-act="shop"]');
    await r.check('[data-act="shop-prices"]');
    await r.waitForSelector('#p-cost-body[aria-busy="false"]');
    await r.screenshot({ path: `${OUT}/dark-ring-forge.png`, fullPage: true });
    // the four new weapon slots are there, each with a base
    await r.click('.tabs [data-go="design"]');
    for (const name of ['One Hand Sword', 'Two Hand Sword', 'Dagger', 'Trap']) {
      await r.locator('#rail .slot', { hasText: name }).click();
      assert.ok((await r.locator('.bp-name').innerText()).length > 2, name);
      assert.ok(await r.locator('#d-item [data-act="d-pick"]').count() >= 4, name + ' has its boxes');
    }
    await rctx.close();
  });

  // The permanent leagues: their prices, their notes, what has no price there, and an older item's mods
  for (const vp of [{ width: 1440, height: 1000, name: 'dark' }, { width: 400, height: 860, name: 'phone' }]) job('leagues ' + vp.name, async () => {
    const lctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, colorScheme: vp.name === 'dark' ? 'dark' : 'light' });
    const l = await lctx.newPage();
    l.on('pageerror', (e) => errors.push('leagues: ' + e.message));
    await l.goto(URL);
    const lg = (k) => l.locator(`[data-lg="${k}"]:visible`);
    await addTarget(l, 0, 0, 'life', 'to maximum Life');
    await addTarget(l, 0, 1, 'mana', 'to maximum Mana');
    await addTarget(l, 1, 0, 'fire resistance', 'to Fire Resistance');
    await l.locator('[data-act="to-plan"]').first().click();
    await l.click('#p-item [data-act="rarity"][data-v="rare"]');
    await l.click('.steps-tools [data-act="shop"]');
    await l.check('[data-act="shop-prices"]');
    await l.waitForSelector('#p-cost-body[aria-busy="false"]');
    const now = await l.locator('#p-cost-body').innerText();
    await lg('ea').click();
    assert.match(await l.locator('#toast').innerText(), /characters from before 1\.0/);
    assert.equal(await lg('ea').getAttribute('aria-pressed'), 'true');
    assert.equal(await l.locator('[data-lg][aria-pressed="true"]:visible').count(), 1, 'one league at a time');
    await l.waitForSelector('#p-cost-body[aria-busy="false"]');
    assert.notEqual(await l.locator('#p-cost-body').innerText(), now, 'other prices');
    await l.screenshot({ path: `${OUT}/${vp.name}-early-access.png`, fullPage: true });
    await lg('std').click();
    assert.match(await l.locator('#toast').innerText(), /^Standard prices/);
    await l.waitForSelector('#p-cost-body[aria-busy="false"]');
    assert.match(await l.locator('#p-cost').innerText(), /Not priced|not known|no price/i);
    assert.doesNotMatch(await l.locator('#p-cost').innerText(), /\bfree\b|\bnothing\b|NaN|undefined/);
    await l.screenshot({ path: `${OUT}/${vp.name}-standard.png`, fullPage: true });
    await l.locator('[data-go="ref"]:visible').first().click();
    await l.screenshot({ path: `${OUT}/${vp.name}-standard-ref.png` });
    assert.doesNotMatch(await l.locator('#v-ref').innerText(), /NaN|undefined/);
    await l.reload();
    assert.equal(await l.evaluate(() => window.App.get().league), 'std', 'kept for the next visit');
    assert.ok(await l.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll');
    // an item from before 1.0: what a mod was, and what the patch took out
    await l.locator('[data-go="design"]:visible').first().click();
    await l.locator('#v-design [data-act="imp-open"]').first().click();
    await l.fill('#impbox textarea', 'Item Class: Staves\nRarity: Rare\nGale Song\nChiming Staff\n--------\nItem Level: 82\n--------\nGain 58% of Damage as Extra Cold Damage\n149% increased Cold Damage\n149% increased Critical Hit Chance for Spells');
    await l.waitForSelector('.imp-mods li');
    const prev = await l.locator('.imp-prev').innerText();
    assert.match(prev, /since patch 1\.0, left out/i);
    assert.match(prev, /149% increased Cold Damage/);
    await l.fill('#impbox textarea', 'Item Class: Wands\nRarity: Rare\nGale Song\nAttuned Wand\n--------\nItem Level: 82\n--------\n98% increased Spell Damage\n+90 to maximum Mana\n39% increased Fire Damage');
    await l.waitForSelector('.imp-was');
    assert.match(await l.locator('.imp-prev').innerText(), /was \d+% increased/);
    await l.screenshot({ path: `${OUT}/${vp.name}-old-import.png` });
    await lctx.close();
  });

  // A save made by V15 (patch 0.5.5) in a real browser: every craft comes along, and each says what the patch changed on it
  job('old save', async () => {
    const SAVE = fs.readFileSync(path.join(__dirname, 'v15-save.json'), 'utf8');
    const octx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme: 'dark' });
    await octx.addInitScript((st) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('poe2-crafting-playbook-app-v2', st); localStorage.setItem('poe2-crafting-playbook-seen', '15'); sessionStorage.setItem('seeded', '1'); } }, SAVE);
    const o = await octx.newPage();
    o.on('pageerror', (e) => errors.push('old save: ' + e.message));
    await o.goto(URL);
    assert.equal(await o.evaluate(() => window.App.get().league), 'sc', 'a league that ended reads as the current one');
    assert.ok(await o.locator('.brand-v .bv-dot').isVisible(), 'something new to read');
    const open = async (id) => {
      await o.click('#crafts-open');
      await o.locator(`#drawer [data-act="dr-open"][data-id="${id}"]`).first().click();
      await o.click('.tabs [data-go="design"]');
    };
    await o.click('#crafts-open');
    assert.equal(await o.locator('#drawer .craft').count(), 9, 'all nine');
    await o.screenshot({ path: `${OUT}/dark-old-save.png` });
    const names = (await o.locator('#drawer .craft .cn').allInnerTexts()).join('\n');
    for (const n of ['Premium Runeforged boots', 'Spirit Walker fast spear', 'Gemling crossbow', 'Cold caster staff']) assert.ok(names.includes(n), n + ' keeps its name');
    await o.keyboard.press('Escape');
    // the craft under way keeps its item and its steps
    assert.match(await o.locator('.old-info').innerText(), /Updated for patch 1\.0[\s\S]*Now at the nearest tier: .*Critical Damage Bonus/);
    await o.click('.tabs [data-go="plan"]');
    assert.equal(await o.locator('#p-item .have:not(.empty)').count(), 5);
    assert.ok(await o.locator('.st.done:not(.setup-done)').count() >= 1, 'its recorded steps');
    // a renamed base, a reworked mod, and one that is gone
    await open('body');
    assert.equal(await o.locator('.bp-name').textContent(), 'Umbral Garb');
    assert.match(await o.locator('.old-info').innerText(), /Its base, Devout Garb, is Umbral Garb now\./);
    await open('xbow');
    assert.ok((await o.locator('.box:not(.empty) .box-text').allInnerTexts()).includes('(57–66)% increased Critical Hit Chance'), 'its critical hit chance, as weapons have it now');
    assert.equal(await o.locator('.box:not(.empty)').count(), 6);
    await open('staff');
    assert.match(await o.locator('.old-info').innerText(), /Taken off, since it doesn’t roll here any more: Cold Damage\./);
    // saved again, it doesn't say so twice
    await o.waitForTimeout(400);
    await o.click('.tabs [data-go="plan"]');
    await o.click('.tabs [data-go="design"]');
    await octx.close();
  });

  // V18: the fourth suffix, jewels, flasks and charms, trade links, and crafts in a file
  for (const vp of [{ width: 1440, height: 1000, name: 'dark' }, { width: 400, height: 860, name: 'phone' }]) job('v18 ' + vp.name, async () => {
    const xctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, colorScheme: vp.name === 'dark' ? 'dark' : 'light', acceptDownloads: true });
    const x = await xctx.newPage();
    x.on('pageerror', (e) => errors.push('v18: ' + e.message));
    x.setDefaultTimeout(8000);
    await x.goto(URL);
    const fits = async (what) => assert.ok(await x.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll: ' + what);
    const slot = async (name) => {
      if (vp.name === 'phone') await x.click('#slot-pick');
      await x.locator(vp.name === 'phone' ? '#slots .slot' : '#rail .slot', { hasText: name }).first().click();
    };
    const tab = (v) => x.locator(`[data-go="${v}"]:visible`).first().click();
    const link = async (l) => { const u = new (require('url').URL)(await l.getAttribute('href')); return { u, q: JSON.parse(u.searchParams.get('q')).query }; };
    // Serle's Triumph: a fourth suffix box, and its step
    await addTarget(x, 0, 0, 'life', 'to maximum Life');
    for (const [i, q, t] of [[0, 'fire resistance', 'to Fire Resistance'], [1, 'cold resistance', 'to Cold Resistance'], [2, 'lightning resistance', 'to Lightning Resistance']]) await addTarget(x, 1, i, q, t);
    assert.equal(await x.locator('[data-act="d-pick"][data-s="1"]').count(), 3);
    await x.locator('.rf-toggle', { hasText: 'Serle’s Triumph' }).click();
    assert.equal(await x.locator('[data-act="d-pick"][data-s="1"]').count(), 4, 'a fourth suffix box');
    await addTarget(x, 1, 3, 'attack speed', 'increased Attack Speed');
    const made = await link(x.locator('#v-design a.trade'));
    assert.equal(made.u.hostname, 'www.pathofexile.com');
    assert.equal(made.q.type, 'Blacksteel Gauntlets');
    await fits('Serle design');
    await x.screenshot({ path: `${OUT}/${vp.name}-serle.png`, fullPage: true });
    await tab('plan');
    assert.ok(/Serle’s Triumph/.test(await x.locator('#v-plan').innerText()), 'the rune has its step');
    await x.locator('.setup-card [data-act="rarity"][data-v="none"], .setup-card button', { hasText: 'Normal' }).first().click();
    const base = await link(x.locator('#v-plan a.trade').first());
    assert.equal(base.q.filters.type_filters.filters.rarity.option, 'magic');
    await tab('design');
    // turned off again: the fourth target goes, and it says so
    await x.locator('.rf-toggle', { hasText: 'Serle’s Triumph' }).click();
    assert.equal(await x.locator('[data-act="d-pick"][data-s="1"]').count(), 3);
    assert.match(await x.locator('#toast').innerText(), /Attack Speed/);
    // jewels, flasks, charms
    for (const [name, base2, boxes] of [['Jewel', 'Ruby', 4], ['Flask', 'Ultimate Life Flask', 2], ['Charm', '', 2]]) {
      await slot(name);
      if (base2) assert.equal(await x.locator('.bp-name').innerText().then((t) => t.toLowerCase()), base2.toLowerCase());
      assert.equal(await x.locator('#d-item [data-act="d-pick"]').count(), boxes, name + ' boxes');
      for (const s of [0, 1]) {
        await x.click(`[data-act="d-pick"][data-s="${s}"][data-i="0"]`);
        await x.locator('.fam-main').first().click();
        await x.waitForSelector('#picker', { state: 'hidden' });
      }
      await fits(name + ' design');
      await tab('plan');
      assert.equal(await x.locator('#p-item [data-act="rarity"][data-v="rare"]').count(), name === 'Jewel' ? 1 : 0, name + ': rare or not');
      await fits(name + ' forge');
      await x.screenshot({ path: `${OUT}/${vp.name}-${name.toLowerCase()}.png`, fullPage: true });
      assert.doesNotMatch(await x.locator('#v-plan').innerText(), /NaN|undefined|null/);
      await tab('design');
    }
    // crafts in a file: saved, loaded into another browser, and never doubled
    await x.click('#crafts-open');
    const count = await x.locator('#dr-list .craft').count();
    assert.ok(count >= 4, 'each slot left its craft behind');
    const [dl] = await Promise.all([x.waitForEvent('download', { timeout: 10000 }), x.click('[data-act="dr-save-all"]')]);
    assert.match(dl.suggestedFilename(), /^poe2-crafts-\d{4}-\d\d-\d\d\.json$/);
    const file = `${OUT}/${vp.name}-crafts.json`;
    await dl.saveAs(file);
    await x.setInputFiles('#dr-file', file);
    await x.waitForFunction(() => /already here/.test(document.getElementById('toast').textContent));
    assert.equal(await x.locator('#dr-list .craft').count(), count, 'nothing doubled');
    await x.screenshot({ path: `${OUT}/${vp.name}-crafts-file.png` });
    const yctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    const y = await yctx.newPage();
    y.on('pageerror', (e) => errors.push('v18 file: ' + e.message));
    await y.goto(URL);
    await y.click('#crafts-open');
    await y.setInputFiles('#dr-file', file);
    await y.waitForFunction((n) => document.getElementById('toast').textContent.includes('Loaded ' + n + ' crafts'), count);
    await y.setInputFiles('#dr-file', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('not json') });
    await y.waitForFunction(() => /isn’t one of the app/.test(document.getElementById('toast').textContent));
    await y.waitForTimeout(400);
    await y.reload();
    await y.click('#crafts-open');
    assert.equal(await y.locator('#dr-list .craft').count(), count, 'kept for the next visit');
    await yctx.close();
    await xctx.close();
  });

  const failed = [];
  await Promise.all([0, 1, 2, 3].map(async () => {
    while (jobs.length) { const [name, fn] = jobs.shift(); try { await fn(); } catch (e) { failed.push(name + ': ' + (e.stack || e)); } }
  }));
  await browser.close();
  server.close();
  if (failed.length) { console.error(failed.join('\n\n')); process.exit(1); }
  if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
  console.log('e2e passed. Screenshots in tests/shots/');
})().catch((e) => { console.error(e); process.exit(1); });
