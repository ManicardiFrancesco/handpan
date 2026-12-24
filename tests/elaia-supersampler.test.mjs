// Choosing the antialiasing: device speed, memory limits, sample placement, and slow spells.
import assert from 'node:assert/strict';
import { Supersampler } from '../Elaia-handpan-player/supersampler.mjs';

let count = 0;
function check(value, message) { assert.ok(value, message); count++; }

/** A stand-in GPU whose frame time grows with the pixels drawn. */
function device({ width = 1000, height = 800, msPerMegapixel: speed, limit = 16384, refuses = false, halfFloat = true, renderer = 'NVIDIA GeForce' }) {
  let clock = 0;
  const shifts = [];
  const gl = new Proxy({ canvas: { width, height }, MAX_TEXTURE_SIZE: 'size', MAX_RENDERBUFFER_SIZE: 'size', FRAMEBUFFER_COMPLETE: 'complete' }, {
    get: (target, key) => target[key] ?? (/^[A-Z_0-9]+$/.test(String(key)) ? key
      : key === 'getParameter' ? name => (name === 'renderer' ? renderer : limit)
        : key === 'getExtension' ? name => (name === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 'renderer' } : halfFloat ? { HALF_FLOAT_OES: 'half' } : null)
          : key === 'checkFramebufferStatus' ? () => (refuses ? 'unsupported' : 'complete')
            : key === 'getProgramParameter' ? () => true : () => ({})),
  });
  const sampler = new Supersampler(gl, { now: () => clock });
  const draw = () => {
    shifts.length = 0;
    sampler.render(shift => {
      shifts.push(shift);
      clock += sampler.width * sampler.height * sampler.plan.scale ** 2 / 1e6 * speed;
    });
  };
  return { sampler, gl, draw, shifts, wait: ms => { clock += ms; }, run: at => { speed = at; } };
}
const measured = options => { const d = device(options); d.sampler.calibrate(d.draw); d.draw(); return d; };
const samplesOf = options => measured(options).sampler.samples;

check(samplesOf({ msPerMegapixel: 0.05 }) === 64, 'A fast desktop GPU draws 64 samples per pixel');
check(samplesOf({ msPerMegapixel: 0.5 }) === 9, 'A middling GPU stops at the last step inside the budget');
check(samplesOf({ msPerMegapixel: 3 }) === 1, 'A phone that manages only normal drawing keeps it');
check(samplesOf({ msPerMegapixel: 200 }) === 1, 'Software rendering is left alone');
check(samplesOf({ msPerMegapixel: 0.05, refuses: true }) === 1, 'A device that refuses the buffer draws directly');
check(samplesOf({ msPerMegapixel: 0.05, halfFloat: false }) === 16, 'Without a finer buffer to add up in, one large drawing is the most');
assert.deepEqual(measured({ msPerMegapixel: 0.05, limit: 2500 }).sampler.plan, { scale: 2, passes: 16 }); count++;
assert.deepEqual(measured({ msPerMegapixel: 0.005, width: 3840, height: 2100 }).sampler.plan, { scale: 2, passes: 16 }); count++;

// 64 samples must fall on 16 different heights inside a pixel, or level edges show steps.
const spread = measured({ msPerMegapixel: 0.05 });
for (const axis of [0, 1]) {
  const size = [1000, 800][axis], offsets = spread.shifts.map(shift => shift[axis] * size / 2);
  check(offsets.length === 4 && new Set(offsets.map(v => v.toFixed(4))).size === 4 && offsets.every(v => Math.abs(v) <= 0.125), 'Every drawing is shifted differently, within one sample');
}
assert.deepEqual(measured({ msPerMegapixel: 1 }).shifts, [[0, 0]]); count++;

const slow = device({ msPerMegapixel: 200 });
let frames = 0;
slow.sampler.calibrate(() => { frames++; slow.draw(); });
check(frames === 1, 'A slow device is measured with a single frame');

const software = device({ msPerMegapixel: 0.01, renderer: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device), SwiftShader driver)' });
software.sampler.calibrate(() => { frames++; software.draw(); });
check(frames === 1 && software.sampler.samples === 1 && software.sampler.measuredPixels > 0, 'Software rendering is recognised by name and never waited for');

// Loading the page can hold up the first frame or two of a fast device.
const loading = device({ msPerMegapixel: 0.05 });
let late = 2;
loading.sampler.calibrate(() => { loading.draw(); if (late-- > 0) loading.wait(40); });
check(loading.sampler.samples === 64, 'A late first frame does not switch the antialiasing off');
check(!loading.sampler.improvable && !slow.sampler.improvable && !software.sampler.improvable, 'The best result, and a device that never had time to spare, need no second look');
check(measured({ msPerMegapixel: 0.5 }).sampler.improvable, 'A result in between is worth measuring again');

// Between movements a desktop GPU idles at a tenth of its speed.
const idle = measured({ msPerMegapixel: 0.05 });
idle.run(0.5); idle.sampler.calibrate(idle.draw);
check(idle.sampler.samples === 64, 'Measuring an idle GPU does not undo what it managed before');
idle.gl.canvas.width = 2000; idle.sampler.calibrate(idle.draw);
check(idle.sampler.samples === 4 && idle.sampler.improvable, 'A much larger window is measured afresh, and once more later');
idle.run(0.02); idle.sampler.calibrate(idle.draw);
check(idle.sampler.samples === 64, 'At full speed the next measurement finds the rest');

const grown = measured({ msPerMegapixel: 0.05 });
check(!grown.sampler.outdated, 'A measured canvas needs no new measurement');
grown.gl.canvas.width = 3000; grown.gl.canvas.height = 1700; grown.draw();
check(grown.sampler.outdated && grown.sampler.plan.scale === 2 && grown.sampler.samples === 64, 'A much larger window uses a buffer that fits and asks to be measured again');
grown.gl.canvas.width = 1000; grown.gl.canvas.height = 800; grown.draw();
check(grown.sampler.plan.scale === 4, 'Returning to the measured size restores its buffer');

const warm = measured({ msPerMegapixel: 0.05 });
const steady = warm.sampler.observe(16);
for (let i = 0; i < 19; i++) warm.sampler.observe(60);
warm.sampler.observe(16);
for (let i = 0; i < 19; i++) warm.sampler.observe(60);
check(warm.sampler.samples === 64, 'Short hiccups do not lower the quality');
const dropped = warm.sampler.observe(60);
check(warm.sampler.samples === 32, 'A steady run of slow frames lowers it by one step');
check(steady === false && dropped === true && warm.sampler.improvable, 'The drop is reported, so that it can be made up for later');
for (let i = 0; i < 100; i++) warm.sampler.observe(5000);
check(warm.sampler.samples === 32, 'Pauses between strikes are not slow frames');
for (let i = 0; i < 200; i++) warm.sampler.observe(60);
check(warm.sampler.samples === 1, 'It never drops below direct drawing');
check(warm.sampler.improvable, 'Even then a device that did better before gets another chance');
warm.sampler.calibrate(warm.draw);
check(warm.sampler.samples === 64, 'Measuring again brings the full quality back');

console.log(`Elaia supersampler: ${count} checks passed.`);
