// Progressions tab: loops, the kind of chords, minor/major wishes, swaps, playing along, and persistence.
const { chromium } = require(process.env.PW || 'playwright');
const assert = require('node:assert/strict');
const BASE = (process.argv[2] || 'http://127.0.0.1:8080').replace(/\/$/, '');
let count = 0;
function check(value, message) { assert.ok(value, message); count++; }

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-webgl'] });
  const errors = [];
  const open = async options => {
    const context = await browser.newContext({ reducedMotion: 'reduce', ...options });
    context.setDefaultTimeout(60_000);
    // Synthesized notes start at once, so timing does not depend on downloads.
    await context.route('**/smp-*.mp3*', route => route.fulfill({ status: 200, contentType: 'audio/mpeg', body: '' }));
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(BASE + '/Elaia-handpan-player/?preset=f2-low-pygmy-17');
    await page.waitForFunction(() => window.__elaia?.renderer?.positions.length === 17);
    return { context, page };
  };
  const state = page => page.evaluate(() => {
    const p = __elaia.progressions;
    return { ids: p.ids, qualities: p.chords.map(c => c.quality), looping: p.looping, size: p.shapes.map(s => s.length) };
  });
  try {
    const { context, page } = await open({ viewport: { width: 1000, height: 760 } });
    await page.click('#play-progressions-tab');
    check(await page.locator('#progression-card').isVisible() && await page.locator('#top-notes').isHidden() && await page.locator('.progression-chord').count() === 4, 'The tab opens on a ready four-chord loop');
    await page.click('[data-mood="hopeful"]');
    const first = await state(page);
    await page.click('#progression-new');
    const second = await state(page);
    check(first.ids.join() !== second.ids.join(), 'New idea offers a different loop');
    await page.click('#progression-back');
    assert.deepEqual((await state(page)).ids, first.ids); count++;

    for (const [index, quality] of [[2, 'minor'], [2, 'major']]) {
      await page.locator('.progression-slot select').nth(index).selectOption(quality);
      const next = await state(page);
      check(next.qualities[index] === quality && next.ids.length === 4, `The third chord becomes ${quality}`);
    }
    // The kind of chords: the loop stays and its chords change form, level, or part of the instrument.
    const pick = (key, value) => page.click(`#progression-card [data-${key}="${value}"]`);
    const loop = () => page.evaluate(() => {
      const p = __elaia.progressions;
      return { roots: p.chords.map(c => `${c.root} ${c.quality}`).join(), names: p.chords.map(c => c.plainSymbol),
        sides: p.shapes.flat().filter(n => n.side === 'bottom').map(n => n.midi), highest: Math.max(...p.shapes.flat().map(n => n.midi)), size: p.shapes.map(s => s.length) };
    });
    const ordinary = await loop();
    await pick('sound', 'rich');
    const richLoop = await loop();
    check(richLoop.roots === ordinary.roots && richLoop.names.every(name => /7|9|6/.test(name)), 'Rich keeps the loop and enriches its chords');
    await pick('sound', 'plain');
    assert.deepEqual((await loop()).names, ordinary.names); count++;
    await pick('level', 'hard');
    const hard = await loop();
    check(hard.roots === ordinary.roots && hard.size.every((n, i) => n >= ordinary.size[i]) && hard.size.includes(5) && hard.highest >= 72, 'Hard plays the same loop with more notes, up to the top of the range');
    await pick('level', 'easy');
    check((await loop()).size.every(n => n === 3), 'Easy chords have three notes');
    await pick('level', 'medium');
    await page.evaluate(() => { const p = __elaia.progressions; p.wish.qualities.fill(''); p.change(['5:m', '1:', '8:', '3:']); });
    await pick('reach', 'low');
    check((await loop()).sides.every(midi => [48, 51].includes(midi)), 'The top shell with C3 and E♭3 uses no other bottom note');
    await page.click('#progression-back');
    check((await loop()).names.join() === 'Fm,Db,Ab,Eb' && await page.locator('#progression-card [data-reach="all"]').getAttribute('aria-pressed') === 'true', 'Previous idea brings back a loop that no longer fitted, with its choices');
    await pick('reach', 'top');
    check(!(await loop()).sides.length, 'Top shell stays on the top shell');
    await pick('level', 'hard');
    check(await page.locator('#progression-result').isHidden() && (await page.textContent('#progression-empty')).includes('Try Medium'), 'A choice without loops says so and offers the nearest one that works');
    await page.click('.choice-way-out');
    check((await state(page)).ids.length === 4 && await page.locator('#progression-card [data-level="medium"]').getAttribute('aria-pressed') === 'true', 'Taking the offer gives a loop again');
    await pick('reach', 'all');
    await page.locator('.progression-chord').nth(1).click();
    const swap = page.locator('#progression-swaps .chord-chip').first(), name = await swap.textContent();
    await swap.click();
    check(await page.locator('.progression-chord b').nth(1).textContent() === name, 'A suggested replacement takes the chosen place');
    await pick('level', 'easy');
    await page.evaluate(() => { const p = __elaia.progressions; p.change(['5:m', '8:', '0:m', '8:']); p.audition(1); });
    check(await page.locator('#progression-swaps .chord-chip').count() === 0 && (await page.textContent('#progression-hint')).includes('only chord'), 'A chord without alternatives says so');

    await page.evaluate(() => {
      window.struck = []; const strike = __elaia.audio.strike.bind(__elaia.audio);
      __elaia.audio.strike = (id, ...rest) => { struck.push(id); strike(id, ...rest); };
    });
    await page.click('[data-speed="fast"]');
    await page.click('[data-rhythm="even"]');
    // The audition of the swapped chord must not count as part of the loop.
    await page.evaluate(() => { __elaia.damp(); struck.length = 0; });
    await page.click('#progression-play');
    await page.waitForFunction(() => struck.length >= 4, null, { polling: 50 });
    check(await page.evaluate(() => {
      const [low, middle, high] = __elaia.progressions.shapes[0].map(n => n.id);
      return struck.slice(0, 4).join() === [low, middle, high, middle].join();
    }), 'A loop starts with its first chord, low to high and back');
    await page.evaluate(() => { __elaia.play('n0'); });
    await page.waitForFunction(() => __elaia.progressions.active === 2, null, { polling: 50 });
    check((await state(page)).looping && await page.evaluate(() => struck.includes('n0')), 'Playing a note over the loop keeps it going');
    check(await page.evaluate(() => [...__elaia.focusNotes].join() === __elaia.progressions.shapes[2].map(n => n.id).join()), 'The sounding chord is marked on the instrument');
    await page.waitForFunction(() => __elaia.progressions.active === 0, null, { polling: 50 });
    check(true, 'The loop restarts after its last chord');
    await page.click('[data-view="bottom"]');
    check(await page.locator('#progression-card').isVisible() && (await state(page)).looping, 'Turning the instrument over keeps the tab and the loop');
    await page.click('#progression-play');
    check(await page.evaluate(() => !__elaia.progressions.looping && !__elaia.playTimers.size && !__elaia.focusNotes), 'Stop ends the loop and clears its marks');
    await page.click('[data-rhythm="five-seven"]');
    check(await page.locator('#rhythm-steps i').count() === 12 && await page.locator('#rhythm-steps .group').count() === 1, '5 + 7 shows its twelve steps in two groups');
    await page.evaluate(() => {
      window.taps = 0; const tak = __elaia.audio.tak.bind(__elaia.audio);
      __elaia.audio.tak = (...args) => { taps++; tak(...args); };
      struck.length = 0;
    });
    await page.click('#progression-play');
    await page.waitForFunction(() => __elaia.progressions.active === 1, null, { polling: 20 });
    check(await page.evaluate(() => {
      const [first] = __elaia.progressions.shapes, low = first[0].id;
      return struck.filter(id => id === low).length >= 2 && taps >= 1 && first.every(n => struck.includes(n.id));
    }), 'A rhythm repeats the low note, plays the whole chord, and adds slaps');
    await page.click('[data-rhythm="six-eight"]');
    check(await page.evaluate(() => __elaia.progressions.looping && document.querySelectorAll('#rhythm-steps .slap').length === 2), 'Another rhythm takes over without stopping the loop');
    await page.waitForFunction(() => __elaia.progressions.active === 0 && document.querySelector('#rhythm-steps .now'), null, { polling: 20 });
    check(true, 'The loop goes on, marking each step');
    await page.click('#play-notes-tab');
    check(!(await state(page)).looping && await page.locator('#chords').isVisible(), 'Leaving the tab stops the loop');

    // Low notes: every chord stands on one, and one chord can choose another.
    const basses = () => page.evaluate(() => __elaia.progressions.shapes.map(s => s[0].midi));
    await page.click('#play-progressions-tab');
    await pick('level', 'medium');
    check((await basses()).every(midi => [41, 48, 51].includes(midi)), 'Every chord stands on the ding or a big bottom note');
    await page.evaluate(() => { const p = __elaia.progressions; p.wish.qualities.fill(''); p.change(['5:m', '1:', '8:', '3:']); });
    await page.locator('.progression-chord').nth(2).click();
    const other = page.locator('#progression-bass-notes [aria-pressed=false]'), wanted = await other.textContent();
    await other.click();
    check(await page.locator('.progression-chord').nth(2).locator('.low').textContent() === wanted, 'A chord can stand on another of its low notes');
    await page.click('#play-notes-tab');
    // The chord list answers the same three questions.
    const list = () => page.evaluate(() => __elaia.chords.map(c => ({ name: c.plainSymbol, notes: c.notes.map(n => n.midi), bottoms: c.notes.filter(n => n.side === 'bottom').map(n => n.midi) })));
    const ask = (key, value) => page.click(`#chord-card [data-${key}="${value}"]`);
    check((await list()).map(c => c.name).sort().join() === 'Ab,Bbm,Cm,Db,Eb,Fm' && (await list()).every(c => c.notes[0] <= 58), 'The chord list opens on the plain chords, standing on low notes');
    check(await page.locator('.chord-chip').first().locator('.chord-range i').count() === (await list())[0].notes.length, 'A chord button shows where its notes lie');
    await ask('level', 'easy'); await ask('reach', 'top');
    const simple = await list();
    check(simple.length === 3 && simple.every(c => c.notes.length === 3 && !c.bottoms.length), 'Easy chords on the top shell need three top notes');
    check(await page.locator('#progression-card [data-reach="top"]').getAttribute('aria-pressed') === 'true', 'Both tabs share one choice');
    await ask('sound', 'both');
    check(await page.locator('#chords .chord-group').allTextContents().then(names => names.join() === 'Major and minor,Rich'), 'Plain and rich chords are listed apart');
    await page.click('#chord-sweep');
    check((await list()).some(c => c.notes.length > 5 && !c.bottoms.length) && !await page.locator('#chord-card [data-level].active').count(), 'A full sweep plays every matching note of the chosen part');
    await ask('level', 'medium');
    check((await list()).every(c => c.notes.length <= 5) && await page.locator('#chord-sweep').getAttribute('aria-pressed') === 'false', 'Choosing a level leaves the sweep');
    await ask('sound', 'plain'); await ask('reach', 'all');
    await page.evaluate(() => { const p = __elaia.progressions; p.change(['5:m', '1:', '8:', '3:']); p.setBass(2, 51); });

    const kept = await state(page), keptBasses = await basses();
    await page.reload();
    await page.waitForFunction(() => window.__elaia?.renderer?.positions.length === 17);
    assert.deepEqual((await state(page)).ids, kept.ids); count++;
    assert.deepEqual(await basses(), keptBasses); count++;
    check(await page.evaluate(() => __elaia.progressions.wish.rhythm === 'six-eight'), 'The rhythm is remembered');
    await page.click('#chord-card [data-level="hard"]'); await page.reload();
    await page.waitForFunction(() => window.__elaia?.renderer?.positions.length === 17);
    check(await page.locator('#chord-card [data-level="hard"]').getAttribute('aria-pressed') === 'true', 'The kind of chords is remembered');
    await page.click('#chord-card [data-level="medium"]');
    await page.evaluate(async () => {
      const { createLayout, PRESETS } = await import(new URL('model.mjs', location.href).href);
      __elaia.commit(createLayout(PRESETS.find(p => p.id === 'f2-low-pygmy-16')), { custom: false });
    });
    check(await page.evaluate(() => __elaia.progressions.chords.length === 4 && __elaia.progressions.shapes.flat().every(n => __elaia.layout.fields.includes(n))), 'Another instrument gets a loop it can play');
    await page.evaluate(() => {
      const next = JSON.parse(JSON.stringify(__elaia.layout)); next.fields = next.fields.slice(0, 1);
      __elaia.commit(next);
    });
    await page.click('#play-progressions-tab');
    check(await page.locator('#progression-empty').isVisible() && await page.locator('#progression-result').isHidden(), 'An instrument without chords explains what is missing');
    await context.close();

    for (const viewport of [{ width: 390, height: 844 }, { width: 320, height: 568 }, { width: 720, height: 800 }]) {
      const phone = viewport.width < 700;
      const opened = await open({ viewport, hasTouch: phone, isMobile: phone });
      await opened.page.evaluate(() => __elaia.setPlayTab('progressions'));
      await opened.page.evaluate(() => { const p = __elaia.progressions; __elaia.harmony.adopt({ sound: 'rich', level: 'hard', reach: 'all' }); p.refresh(); p.audition(1); });
      const overflow = await opened.page.evaluate(() => {
        const card = document.getElementById('progression-card').getBoundingClientRect();
        return [...document.querySelectorAll('#progression-card *')].filter(el => el.getBoundingClientRect().right > card.right + 1).map(el => el.id || el.className || el.tagName)
          .concat([...document.querySelectorAll('.progression-chord,.progression-swaps .chord-chip,.play-tabs button,.choice-row button')].filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.textContent));
      });
      assert.deepEqual(overflow, [], `Everything fits at ${viewport.width}px`); count++;
      if (phone) check(await opened.page.evaluate(() => [...document.querySelectorAll('#progression-card button:not([disabled]),#progression-card select')].every(el => el.getBoundingClientRect().height >= 40)), `${viewport.width}px controls are finger-sized`);
      await opened.context.close();
    }
    assert.deepEqual(errors, []); count++;
    console.log(`Elaia progressions: ${count} checks passed — ideas, kinds of chords, minor/major wishes, swaps, low notes, rhythms, loops, playing along, persistence, and small screens.`);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
