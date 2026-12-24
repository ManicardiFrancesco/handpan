// Choosing the antialiasing level: device speed, memory limits, and slow spells.
import assert from 'node:assert/strict';
import { Supersampler } from '../Elaia-handpan-player/supersampler.mjs';

let count = 0;
function check(value, message) { assert.ok(value, message); count++; }

/** A stand-in GPU whose frame time grows with the pixels drawn. */
function device({ width = 1000, height = 800, msPerMegapixel, limit = 16384, refuses = false }) {
  let clock = 0;
  const gl = new Proxy({ canvas: { width, height }, MAX_TEXTURE_SIZE: 'size', MAX_RENDERBUFFER_SIZE: 'size', FRAMEBUFFER_COMPLETE: 'complete' }, {
    get: (target, key) => target[key] ?? (/^[A-Z_0-9]+$/.test(String(key)) ? key
      : key === 'getParameter' ? () => limit
        : key === 'checkFramebufferStatus' ? () => (refuses ? 'unsupported' : 'complete')
          : key === 'getProgramParameter' ? () => true : () => ({})),
  });
  const sampler = new Supersampler(gl, () => clock);
  const draw = () => {
    sampler.begin(); sampler.end();
    clock += sampler.width * sampler.height * sampler.active ** 2 / 1e6 * msPerMegapixel;
  };
  return { sampler, gl, draw };
}
const levelOf = options => { const d = device(options); d.sampler.calibrate(d.draw); return d.sampler.level; };

check(levelOf({ msPerMegapixel: 0.05 }) === 4, 'A fast desktop GPU draws four samples per side');
check(levelOf({ msPerMegapixel: 1 }) === 2, 'A middling GPU stops at the last level inside the budget');
check(levelOf({ msPerMegapixel: 3 }) === 1, 'A phone that manages only normal drawing keeps it');
check(levelOf({ msPerMegapixel: 200 }) === 1, 'Software rendering is left alone');
check(levelOf({ msPerMegapixel: 0.05, limit: 2500 }) === 2, 'The largest texture the device supports caps the level');
check(levelOf({ msPerMegapixel: 0.01, width: 3000, height: 1700 }) === 2, 'A 4K canvas stays inside the memory cap');
check(levelOf({ msPerMegapixel: 0.05, refuses: true }) === 1, 'A device that refuses the buffer draws directly');

const slow = device({ msPerMegapixel: 200 });
let frames = 0;
slow.sampler.calibrate(() => { frames++; slow.draw(); });
check(frames === 1, 'A slow device is measured with a single frame');

const grown = device({ msPerMegapixel: 0.05 });
grown.sampler.calibrate(grown.draw);
check(!grown.sampler.outdated, 'A measured canvas needs no new measurement');
grown.gl.canvas.width = 3000; grown.gl.canvas.height = 1700; grown.draw();
check(grown.sampler.outdated && grown.sampler.active === 2 && grown.sampler.level === 4, 'A much larger window draws at a level that fits and asks to be measured again');
grown.gl.canvas.width = 1000; grown.gl.canvas.height = 800; grown.draw();
check(grown.sampler.active === 4, 'Returning to the measured size restores its level');

const warm = device({ msPerMegapixel: 0.05 });
warm.sampler.calibrate(warm.draw);
for (let i = 0; i < 19; i++) warm.sampler.observe(60);
warm.sampler.observe(16);
for (let i = 0; i < 19; i++) warm.sampler.observe(60);
check(warm.sampler.level === 4, 'Short hiccups do not lower the level');
warm.sampler.observe(60);
check(warm.sampler.level === 3, 'A steady run of slow frames lowers it by one');
for (let i = 0; i < 100; i++) warm.sampler.observe(5000);
check(warm.sampler.level === 3, 'Pauses between strikes are not slow frames');
for (let i = 0; i < 100; i++) warm.sampler.observe(60);
check(warm.sampler.level === 1, 'The level never drops below direct drawing');

console.log(`Elaia supersampler: ${count} checks passed.`);
