// Real WebGL supersampling: smoother pixels, same picture, same strike feedback.
const { chromium } = require(process.env.PW || 'playwright');
const assert = require('node:assert/strict');
const BASE = (process.argv[2] || 'http://127.0.0.1:8080').replace(/\/$/, '');
let count = 0;
function check(value, message) { assert.ok(value, message); count++; }

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-webgl'] });
  try {
    const page = await (await browser.newContext({ viewport: { width: 760, height: 700 } })).newPage();
    page.setDefaultTimeout(60_000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(BASE + '/Elaia-handpan-player/');
    await page.waitForFunction(() => window.__elaia?.renderer?.positions.length === 18);
    await page.waitForFunction(() => __elaia.renderer.sampler.measuredPixels > 0);
    check(await page.evaluate(() => __elaia.renderer.sampler.level === 1), 'Software rendering measures itself and keeps direct drawing');

    const result = await page.evaluate(() => {
      const r = __elaia.renderer, gl = r.gl, { width, height } = r.canvas;
      const time = performance.now() / 1000;
      const image = (level, at = time) => {
        r.sampler.level = level; r.dirty = true; r.draw(at);
        const data = new Uint8Array(width * height * 4);
        gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data);
        return data;
      };
      const difference = (a, b) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length;
      // Isolated bright or dark pixels are what steps and shimmer are made of.
      const roughness = data => {
        let sum = 0;
        for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
          const i = (y * width + x) * 4;
          sum += Math.abs(4 * data[i] - data[i - 4] - data[i + 4] - data[i - width * 4] - data[i + width * 4]);
        }
        return sum / (width * height);
      };
      const direct = image(1), smooth = image(3), again = image(1);
      const size = r.sampler.size?.slice();
      const bottom = r.layout.fields.find(f => f.side === 'bottom');
      const quiet = image(2, time + 1);
      r.strike(bottom.id, time + 1);
      const struck = image(2, time + 1.1);
      let blue = 0;
      for (let i = 0; i < struck.length; i += 4) if (struck[i + 2] - quiet[i + 2] > 4 && struck[i] < quiet[i]) blue++;
      return { change: difference(direct, smooth), repeat: difference(direct, again), before: roughness(direct), after: roughness(smooth),
        size, expected: [width * 3, height * 3], blue, error: gl.getError(),
        corner: [...smooth.slice(0, 4)] };
    });
    assert.deepEqual(result.size, result.expected); count++;
    check(result.change > 0 && result.change < 6, `Supersampling keeps the same picture: ${result.change}`);
    check(result.after < result.before * 0.8, `Supersampling removes isolated pixels: ${result.before} to ${result.after}`);
    check(result.repeat === 0, 'Returning to direct drawing gives the original pixels');
    assert.deepEqual(result.corner, [0, 0, 0, 0]); count++;
    check(result.blue > 100, 'A hidden note still glows through the shell when supersampled');
    check(result.error === 0 && errors.length === 0, 'No GL or page errors');
    console.log(`Elaia antialiasing: ${count} checks passed — ${result.before.toFixed(2)} to ${result.after.toFixed(2)} roughness.`);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
