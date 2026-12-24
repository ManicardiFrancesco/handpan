// Real WebGL supersampling and fine detail: smoother pixels, same picture, same strike feedback.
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
    check(await page.evaluate(() => __elaia.renderer.sampler.samples === 1 && !__elaia.renderer.fineReady), 'Software rendering measures itself and keeps direct drawing');

    const waited = await page.evaluate(async () => {
      const app = __elaia, calls = [], calibrate = app.renderer.calibrate;
      app.renderer.calibrate = () => calls.push(performance.now() / 1000);
      app.renderer.strike('n0'); app.scheduleCalibration();
      const until = app.renderer.activeUntil;
      while (!calls.length) await new Promise(resolve => setTimeout(resolve, 50));
      app.renderer.calibrate = calibrate;
      return calls[0] - until;
    });
    check(waited >= 0, 'A glowing note finishes before the device is measured again');

    // Only the timing matters here, so nothing is really drawn.
    const pace = await page.evaluate(async () => {
      const app = __elaia, r = app.renderer, { sampler } = r, { calibrate } = r, { best } = sampler;
      let clock = performance.now() / 1000 + 100;
      const tick = (seconds, moved) => { clock += seconds; r.dirty = moved; r.draw(clock); };
      sampler.render = () => {}; sampler.samples = 64;
      for (let i = 0; i < 150; i++) { tick(0.016, true); tick(0.016, false); tick(0.016, false); tick(0.016, false); }
      const careful = sampler.samples;
      let measured = 0; r.calibrate = () => { measured++; sampler.samples = 64; };
      app.recoveryWait = 50;
      for (let i = 0; i < 21; i++) tick(0.06, true);
      const slow = sampler.samples;
      while (!measured) await new Promise(resolve => setTimeout(resolve, 20));
      const recovered = sampler.samples;
      delete sampler.render; r.calibrate = calibrate; sampler.samples = 1; sampler.best = best;
      r.lastTick = 0; r.drew = false; r.dirty = true;
      return { careful, slow, recovered, next: app.recoveryWait };
    });
    check(pace.careful === 64, `A slow, careful drag keeps the full quality: ${pace.careful}`);
    check(pace.slow === 32, `Frames that really come late lower it: ${pace.slow}`);
    check(pace.recovered === 64 && pace.next === 100, 'The device is measured again afterwards, then less often');

    const result = await page.evaluate(() => {
      const r = __elaia.renderer, gl = r.gl, { width, height } = r.canvas;
      const time = performance.now() / 1000;
      const image = (samples, at = time) => {
        r.sampler.samples = samples; r.dirty = true; r.draw(at);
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
      const direct = image(1), smooth = image(32), size = r.sampler.scene.size.slice(), passes = r.sampler.plan.passes;
      const large = image(9), again = image(1);
      const bottom = r.layout.fields.find(f => f.side === 'bottom');
      const quiet = image(4, time + 1);
      r.strike(bottom.id, time + 1);
      const struck = image(4, time + 1.1);
      let blue = 0;
      for (let i = 0; i < struck.length; i += 4) if (struck[i + 2] - quiet[i + 2] > 4 && struck[i] < quiet[i]) blue++;
      return { change: difference(direct, smooth), repeat: difference(direct, again), agree: difference(large, smooth), passes, before: roughness(direct), after: roughness(smooth),
        size, expected: [width * 4, height * 4], blue, error: gl.getError(),
        corner: [...smooth.slice(0, 4)] };
    });
    assert.deepEqual(result.size, result.expected); count++;
    check(result.passes === 2 && result.agree < 1, `Adding up shifted drawings gives the picture of one large drawing: ${result.agree}`);
    check(result.change > 0 && result.change < 6, `Supersampling keeps the same picture: ${result.change}`);
    check(result.after < result.before * 0.8, `Supersampling removes isolated pixels: ${result.before} to ${result.after}`);
    check(result.repeat === 0, 'Returning to direct drawing gives the original pixels');
    assert.deepEqual(result.corner, [0, 0, 0, 0]); count++;
    check(result.blue > 100, 'A hidden note still glows through the shell when supersampled');

    const fine = await page.evaluate(async () => {
      const r = __elaia.renderer, { fine } = r;
      if (!fine.supported) return null;
      const shot = () => {
        r.dirty = true; r.draw(performance.now() / 1000 + 100);
        const data = new Uint8Array(r.canvas.width * r.canvas.height * 4);
        r.gl.readPixels(0, 0, r.canvas.width, r.canvas.height, r.gl.RGBA, r.gl.UNSIGNED_BYTE, data);
        return data;
      };
      // Behave as a capable device does after measuring itself.
      r.onDetail = null; r.sampler.samples = 1;
      const direct = shot(); r.sampler.samples = 16;
      const usual = shot(); r.refine();
      while (!r.fineReady && fine.supported) await new Promise(resolve => setTimeout(resolve, 50));
      const ready = r.fineReady, detailed = shot();
      r.sampler.samples = 1;
      const coarse = shot().every((v, i) => v === direct[i]);
      let sum = 0; for (let i = 0; i < usual.length; i++) sum += Math.abs(usual[i] - detailed[i]);
      const moved = JSON.parse(JSON.stringify(__elaia.layout)); moved.fields[2].x += 0.01;
      r.build(moved);
      return { ready, coarse, change: sum / usual.length, triangles: fine.indexCount > r.indexCount, stale: r.fineReady,
        workers: fine.workers.length, error: r.gl.getError() };
    });
    if (fine) {
      check(fine.ready && fine.triangles && fine.workers === 0, 'Finer edges are prepared in the background, and the workers leave');
      check(fine.change > 0 && fine.change < 3 && fine.error === 0, `They sharpen the same picture: ${fine.change}`);
      check(fine.coarse, 'With few samples the usual edges stay: finer ones would scatter into dots');
      check(!fine.stale, 'An edited instrument never shows the detail of the old one');
    } else console.log('Fine detail skipped: this browser or machine does not support it.');
    check(result.error === 0 && errors.length === 0, 'No GL or page errors');
    console.log(`Elaia antialiasing: ${count} checks passed — ${result.before.toFixed(2)} to ${result.after.toFixed(2)} roughness.`);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
