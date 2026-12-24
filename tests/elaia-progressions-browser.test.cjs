// Progressions tab: loops, minor/major wishes, swaps, playing along, and persistence.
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
    await page.click('[data-voices="4"]');
    check((await state(page)).size.every(n => n === 4), 'Four-note loops use exactly four fields per chord here');
    await page.click('[data-voices="3"]');
    await page.locator('.progression-chord').nth(1).click();
    const swap = page.locator('#progression-swaps .chord-chip').first(), name = await swap.textContent();
    await swap.click();
    check(await page.locator('.progression-chord b').nth(1).textContent() === name, 'A suggested replacement takes the chosen place');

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

    // Low notes: every chord stands on one, any can be left out, and one chord can choose.
    const basses = () => page.evaluate(() => __elaia.progressions.shapes.map(s => s[0].midi));
    const lowNotes = page.locator('#progression-card [data-low-notes] button');
    await page.click('#play-progressions-tab');
    assert.deepEqual(await lowNotes.allTextContents(), ['F2', 'C3', 'E♭3']); count++;
    check((await basses()).every(midi => [41, 48, 51].includes(midi)), 'Every chord stands on the ding or a big bottom note');
    await lowNotes.nth(0).click();
    check(!(await basses()).includes(41) && await lowNotes.nth(0).getAttribute('aria-pressed') === 'false', 'A low note left out disappears from the loop');
    await lowNotes.nth(0).click();
    await page.evaluate(() => { const p = __elaia.progressions; p.wish.qualities.fill(''); p.change(['5:m', '1:', '8:', '3:']); });
    await page.locator('.progression-chord').nth(2).click();
    const other = page.locator('#progression-bass-notes [aria-pressed=false]'), wanted = await other.textContent();
    await other.click();
    check(await page.locator('.progression-chord').nth(2).locator('.low').textContent() === wanted, 'A chord can stand on another of its low notes');
    await page.click('#play-notes-tab');
    check(await page.evaluate(() => __elaia.chords.slice(0, 6).every(c => c.notes[0].midi <= 51)), 'The chord list leads with chords that use the low notes');

    const kept = await state(page), keptBasses = await basses();
    await page.reload();
    await page.waitForFunction(() => window.__elaia?.renderer?.positions.length === 17);
    assert.deepEqual((await state(page)).ids, kept.ids); count++;
    assert.deepEqual(await basses(), keptBasses); count++;
    check(await page.evaluate(() => __elaia.progressions.wish.rhythm === 'six-eight'), 'The rhythm is remembered');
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
      await opened.page.evaluate(() => { const p = __elaia.progressions; p.wish.size = 4; p.refresh(); p.audition(1); });
      const overflow = await opened.page.evaluate(() => {
        const card = document.getElementById('progression-card').getBoundingClientRect();
        return [...document.querySelectorAll('#progression-card *')].filter(el => el.getBoundingClientRect().right > card.right + 1).map(el => el.id || el.className || el.tagName)
          .concat([...document.querySelectorAll('.progression-chord,.progression-swaps .chord-chip,.play-tabs button')].filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.textContent));
      });
      assert.deepEqual(overflow, [], `Everything fits at ${viewport.width}px`); count++;
      if (phone) check(await opened.page.evaluate(() => [...document.querySelectorAll('#progression-card button:not([disabled]),#progression-card select')].every(el => el.getBoundingClientRect().height >= 40)), `${viewport.width}px controls are finger-sized`);
      await opened.context.close();
    }
    assert.deepEqual(errors, []); count++;
    console.log(`Elaia progressions: ${count} checks passed — ideas, minor/major wishes, swaps, low notes, rhythms, loops, playing along, persistence, and small screens.`);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
