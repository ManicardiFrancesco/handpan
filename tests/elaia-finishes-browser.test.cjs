// Finishes in real WebGL: the panel, every decoration, editing, undo, sharing, and phones.
const { chromium } = require(process.env.PW || 'playwright');
const assert = require('node:assert/strict');
const BASE = (process.argv[2] || 'http://127.0.0.1:8080').replace(/\/$/, '') + '/Elaia-handpan-player/?preset=f2-low-pygmy-17';
let count = 0;
function check(value, message) { assert.ok(value, message); count++; }

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-webgl'] });
  try {
    const context = await browser.newContext({ viewport: { width: 1100, height: 760 }, reducedMotion: 'reduce' }), errors = [];
    const open = async (page, url = BASE) => {
      page.setDefaultTimeout(60_000);
      page.on('pageerror', e => errors.push(e.message));
      page.on('console', m => { if (m.type() === 'error' || /GL_INVALID|WebGL:/.test(m.text())) errors.push(m.text()); });
      await page.goto(url); await page.waitForFunction(() => window.__elaia?.renderer?.positions.length === 17);
      return page;
    };
    const page = await open(await context.newPage()), layout = () => page.evaluate(() => __elaia.layout);
    const pressed = part => page.locator(`[data-${part}][aria-pressed="true"]`).evaluateAll((all, key) => all.map(b => b.dataset[key]), part);

    check(await page.locator('#finish-panel').isHidden(), 'The instrument starts without the panel');
    await page.click('#finish-btn');
    check(await page.locator('#finish-panel').isVisible() && await page.getAttribute('#finish-btn', 'aria-expanded') === 'true', 'Finish opens its panel');
    const boxes = await page.evaluate(() => ['finish-panel', 'instrument'].map(id => { const { left, right } = document.getElementById(id).getBoundingClientRect(); return { left, right }; }));
    check(boxes[0].left >= boxes[1].right, 'The panel leaves the instrument in view');
    assert.deepEqual([await pressed('finish'), await pressed('surface'), await pressed('pattern')], [['ember'], ['polished'], ['plain']]); count++;

    // One picture per look, compared inside the page.
    await page.evaluate(() => {
      const r = __elaia.renderer, { gl, canvas } = r;
      window.picture = () => {
        r.dirty = true; r.draw(performance.now() / 1000 + 100);
        const data = new Uint8Array(canvas.width * canvas.height * 4);
        gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, data);
        return data;
      };
      /** Average change per colour value well inside the notes, and on the steel between them. */
      window.compare = (a, b) => {
        const sums = { notes: [0, 0], between: [0, 0] }, side = r.view === 'bottom' ? 'bottom' : 'top', scale = canvas.width / r.width;
        const spots = r.positions.filter(p => p.field.side === side);
        for (let y = 0; y < canvas.height; y += 2) for (let x = 0; x < canvas.width; x += 2) {
          const i = ((canvas.height - 1 - y) * canvas.width + x) * 4;
          if (a[i + 3] < 255 || b[i + 3] < 255) continue;
          const near = Math.min(...spots.map(p => Math.hypot(p.x * scale - x, p.y * scale - y) / (p.radius * scale)));
          if (near > 0.45 && near < 1.2) continue; // Shoulders and frames belong to neither; some notes are narrow or seen at a slant.
          const sum = sums[near <= 0.45 ? 'notes' : 'between'];
          sum[0] += (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])) / 3; sum[1]++;
        }
        return Object.fromEntries(Object.entries(sums).map(([k, [sum, n]]) => [k, sum / n]));
      };
      window.original = picture();
    });
    for (const view of ['top', 'bottom']) {
      await page.evaluate(v => { __elaia.setView(v); window.shell = picture(); }, view);
      for (const pattern of ['spiral', 'rings', 'mandala', 'dots', 'flower', 'rays', 'hammered', 'notes']) {
        await page.click(`[data-pattern="${pattern}"]`);
        const { notes, between } = await page.evaluate(() => compare(shell, picture()));
        check(pattern === 'notes' ? notes > 4 : between > 0.6, `${pattern} shows on the ${view}: ${notes.toFixed(2)} on notes, ${between.toFixed(2)} between them`);
        check(pattern === 'spiral' || Math.min(notes, between) < 0.25, `${pattern} leaves the rest of the ${view} alone: ${Math.min(notes, between).toFixed(2)}`);
      }
      await page.click('[data-pattern="plain"]');
    }
    await page.evaluate(() => __elaia.setView('top'));
    check(await page.evaluate(() => { const now = picture(); return now.every((v, i) => v === original[i]) && __elaia.renderer.decoration.size === 1; }), 'Plain steel comes back exactly, and the drawing leaves the graphics memory');

    // Matte steel spreads its light: the brightest and darkest parts move together.
    const contrast = async surface => {
      await page.click(`[data-surface="${surface}"]`);
      return page.evaluate(() => {
        const data = picture(), values = [];
        for (let i = 0; i < data.length; i += 4) if (data[i + 3] === 255) values.push(data[i + 1]);
        values.sort((a, b) => a - b);
        return values[Math.floor(values.length * 0.97)] - values[Math.floor(values.length * 0.03)];
      });
    };
    const [polished, satin, matte] = [await contrast('polished'), await contrast('satin'), await contrast('matte')];
    check(polished > satin && satin > matte && matte < polished * 0.75, `Reflections soften from polished to satin to matte: ${polished}, ${satin}, ${matte}`);
    const hues = await page.evaluate(() => [...document.querySelectorAll('[data-finish]')].map(button => {
      button.click();
      const data = picture(), sum = [0, 0, 0];
      let n = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i + 3] === 255) { for (let k = 0; k < 3; k++) sum[k] += data[i + k]; n++; }
      return sum.map(v => Math.round(v / n));
    }));
    check(hues.length === 12 && hues.every((a, i) => hues.every((b, j) => i === j || Math.max(...a.map((v, k) => Math.abs(v - b[k]))) >= 6)), `Twelve colours look different: ${hues.join(' | ')}`);

    // Undo, storage and links.
    await page.click('[data-finish="black"]'); await page.click('[data-pattern="mandala"]');
    await page.evaluate(() => __elaia.travel(true));
    check((await layout()).pattern === undefined && (await layout()).finish === 'black' && (await pressed('pattern'))[0] === 'plain', 'Undo takes back one choice');
    await page.evaluate(() => __elaia.travel(false));
    const before = (await layout());
    check(before.pattern === 'mandala' && before.surface === 'matte', 'Redo returns it');
    const depth = await page.evaluate(() => __elaia.history.length);
    await page.click('[data-pattern="mandala"]');
    check(await page.evaluate(() => __elaia.history.length) === depth, 'Choosing the current look again changes nothing');
    await page.click('#finish-close');
    check(await page.locator('#finish-panel').isHidden() && await page.evaluate(() => document.activeElement.id === 'finish-btn'), 'Closing returns to the button');
    await page.click('#finish-btn'); await page.keyboard.press('Escape');
    check(await page.locator('#finish-panel').isHidden(), 'Escape closes the panel');
    await page.click('#share-btn');
    const link = await page.inputValue('#share-url');
    await page.click('#share-dialog .close-dialog');
    const visitor = await open(await (await browser.newContext({ viewport: { width: 700, height: 600 } })).newPage(), link);
    check(await visitor.evaluate(() => { const { finish, surface, pattern } = __elaia.layout; return `${finish} ${surface} ${pattern} ${__elaia.renderer.decoration.key.split('/')[0]}`; }) === 'black matte mandala mandala', 'A shared link opens with the same look');
    await visitor.close();
    await page.goto('about:blank'); await page.goto(BASE.split('?')[0]);
    await page.waitForFunction(() => window.__elaia?.renderer?.positions.length === 17);
    check((await layout()).pattern === 'mandala' && (await page.textContent('#finish-name')) === 'Black', 'The look is remembered on this device');

    // While customizing, the same controls sit among the settings and follow a moved note.
    await page.click('#advanced-btn'); await page.click('#tuning-tab');
    check(await page.locator('#tuning-finish [data-pattern="dots"]').isVisible() && await page.locator('#finish-btn').isHidden(), 'Customize shows the finishes among its settings');
    await page.click('#tuning-finish [data-pattern="dots"]');
    const moved = await page.evaluate(async () => {
      const app = __elaia, r = app.renderer, key = r.decoration.key, next = JSON.parse(JSON.stringify(app.layout));
      const note = next.fields.find(f => f.side === 'bottom'); note.x *= 0.97; note.z *= 0.97;
      r.interactive = true; r.build(next);
      const during = r.decoration.key; r.interactive = false;
      await new Promise(resolve => setTimeout(resolve, 500));
      r.build(app.layout);
      return { follows: during !== key && during.startsWith('dots/'), back: r.decoration.key === key };
    });
    check(moved.follows && moved.back, 'The decoration follows a note that is dragged, and returns with it');
    await page.click('#advanced-btn');
    check(await page.locator('#finish-btn').isVisible() && await page.locator('#finish-panel').isHidden(), 'Leaving Customize brings the button back');

    // Phones: a sheet at the bottom, large enough targets, and the instrument above it.
    const phone = await open(await (await browser.newContext({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' })).newPage());
    await phone.tap('#finish-btn'); await phone.waitForFunction(() => scrollY < 2);
    const sheet = await phone.evaluate(() => {
      const box = id => document.getElementById(id).getBoundingClientRect(), panel = box('finish-panel');
      const targets = [...document.querySelectorAll('#finish-picker button')].map(b => b.getBoundingClientRect());
      const { positions } = __elaia.renderer, top = box('instrument').top;
      return { fits: panel.left >= 0 && panel.right <= innerWidth && panel.bottom <= innerHeight + 1, wide: document.documentElement.scrollWidth <= innerWidth,
        small: targets.filter(t => t.width < 32 || t.height < 32).length, clear: Math.max(...positions.map(p => p.y)) + top < panel.top };
    });
    check(sheet.fits && sheet.wide && sheet.small === 0 && sheet.clear, `On a phone the sheet fits below the instrument: ${JSON.stringify(sheet)}`);
    await phone.locator('[data-pattern="notes"]').scrollIntoViewIfNeeded(); await phone.tap('[data-pattern="notes"]');
    check(await phone.evaluate(() => __elaia.layout.pattern === 'notes'), 'Every decoration can be reached on a phone');

    assert.deepEqual(errors, []); count++;
    console.log(`Elaia finishes: ${count} browser checks passed.`);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
