// Colours, surfaces and decorations: valid layouts, legible contrast, and drawings that respect the notes.
import assert from 'node:assert/strict';
import { COLOURS, SURFACES, PATTERNS, keepLook, lookColours, lookFields, lookOf } from '../Elaia-handpan-player/finishes.mjs';
import { drawDecoration, drawSample, hammerMarks, outlineRadius } from '../Elaia-handpan-player/decorations.mjs';
import { HandpanSurface } from '../Elaia-handpan-player/surface.mjs';
import { PRESETS, clone, createLayout, decodeLayout, encodeLayout, restoreCurrent, transposeLayout, nextTranspose, validateLayout } from '../Elaia-handpan-player/model.mjs';
import { originalLayout } from '../Elaia-handpan-player/arrangement.mjs';

let count = 0;
function check(value, message) { assert.ok(value, message); count++; }
const same = (a, b, message) => { assert.deepEqual(a, b, message); count++; };

for (const list of [COLOURS, SURFACES, PATTERNS]) {
  check(new Set(list.map(e => e.id)).size === list.length && list.every(e => e.name), 'Every choice has its own id and a name');
}

// Layouts: what is stored, and what happens to links from before or after this version.
const plain = createLayout(), dressed = validateLayout({ ...clone(plain), finish: 'cobalt', surface: 'matte', pattern: 'mandala' });
check(!('surface' in validateLayout(plain)) && !('pattern' in validateLayout(plain)), 'Everyday choices are left out, so older links stay as they were');
same(decodeLayout(encodeLayout(dressed)), dressed, 'A shared link carries colour, surface and decoration');
same(lookFields({ finish: 'rose' }), { finish: 'rose' }, 'The first three colours keep their names');
for (const odd of [undefined, null, 7, 'toString', '__proto__', '<img src=x>', ['matte'], {}]) {
  same(lookFields(validateLayout({ ...clone(plain), finish: odd, surface: odd, pattern: odd })), { finish: 'ember' }, `An unknown look falls back to the everyday one: ${String(odd)}`);
}
same(lookFields(keepLook(clone(dressed), plain)), { finish: 'ember' }, 'Taking over a plain look removes surface and decoration');
const look = lookFields(dressed);
same(lookFields(originalLayout(dressed)), look, 'Resetting the notes keeps the look');
same(lookFields(restoreCurrent(dressed)), look, 'Reopening the page keeps the look');
same(lookFields(transposeLayout(dressed, nextTranspose(dressed, 1))), look, 'Transposing keeps the look');

// Engraving must stand out on every colour, light or dark.
const light = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
for (const colour of COLOURS) {
  check(colour.tones.length === 1 || colour.tones.length === 3, `${colour.id} is plain or runs over three tones`);
  check(colour.tones.flat().every(v => v > 0 && v <= 1), `${colour.id} reflects no more light than it gets`);
  for (const id of ['mandala', 'notes']) {
    const { middle, drawn } = lookColours({ colour, pattern: lookOf({ pattern: id }).pattern });
    const [low, high] = [light(middle), light(drawn)].sort((a, b) => a - b);
    check(high / low > 1.35, `${id} is visible on ${colour.id}: ${(high / low).toFixed(2)}`);
  }
}

/** A drawing surface that remembers every point and dot. */
function recorder() {
  const points = [], dots = [];
  let arcs = [], marks = 0;
  const own = {
    beginPath() { arcs = []; }, moveTo: (x, z) => points.push(x, z), lineTo: (x, z) => points.push(x, z),
    quadraticCurveTo: (...p) => points.push(...p), arc: (x, z, r) => { points.push(x, z, r); arcs.push([x, z, r]); },
    fill() { dots.push(...arcs); marks++; }, stroke() { marks++; },
  };
  const ctx = new Proxy(own, { get: (t, key) => t[key] ?? (() => {}), set: (t, key, value) => { t[key] = value; return true; } });
  return { ctx, points, dots, drew: () => marks };
}
for (const preset of PRESETS) {
  const surface = new HandpanSurface(createLayout(preset));
  for (const side of ['top', 'bottom']) {
    const fields = surface.fields.filter(f => f.side === side), port = side === 'bottom' ? surface.port : 0;
    for (const { id } of PATTERNS) {
      const { ctx, points, dots } = recorder();
      drawDecoration(ctx, id, { fields, port });
      check(points.every(Number.isFinite), `${id} on the ${side} of ${preset.id} has real coordinates`);
      if (id !== 'dots') continue;
      check(dots.length > 100, `${preset.id} gets rows of dots on its ${side}`);
      check(dots.every(([x, z, r]) => Math.hypot(x, z) + r < 1 && Math.hypot(x, z) - r > port), 'Dots stay on the shell');
      check(fields.every(f => dots.every(([x, z, r]) => Math.hypot(x - f.x, z - f.z) - r > outlineRadius(f, Math.atan2(z - f.z, x - f.x)))), 'Dots never cover a note');
      check(dots.every(([x, z, r], i) => dots.every(([a, b, s], j) => i === j || Math.hypot(x - a, z - b) > r + s)), 'Dots never touch each other');
    }
  }
}
for (const { id } of PATTERNS) {
  const { ctx, points, drew } = recorder();
  drawSample(ctx, id, { ink: '#fff', clear: '#000' });
  check(points.every(Number.isFinite) && (drew() > 0) === (id !== 'plain'), `The button shows ${id}`);
}
const bare = recorder();
for (const { id } of PATTERNS) drawDecoration(bare.ctx, id, { fields: [] });
check(bare.points.every(Number.isFinite), 'A shell without notes can be decorated');

const size = 128, marks = hammerMarks(size), at = (x, z, k) => marks[((z + size) % size * size + (x + size) % size) * 4 + k];
const step = (x, z) => Math.max(Math.abs(at(x, z, 0) - at(x + 1, z, 0)), Math.abs(at(z, x, 1) - at(z, x + 1, 1)));
const steps = x => Math.max(...Array.from({ length: size }, (_, z) => step(x, z)));
check(steps(size - 1) <= Math.max(...Array.from({ length: size - 1 }, (_, x) => steps(x))), 'Hammer marks repeat without a seam');
const mean = k => marks.reduce((sum, v, i) => (i % 4 === k ? sum + v : sum), 0) / (size * size);
check(Math.abs(mean(0) - 128) < 3 && Math.abs(mean(1) - 128) < 3, 'Hammer marks do not tilt the shell');

console.log(`Elaia finishes: ${count} checks passed across ${COLOURS.length} colours, ${SURFACES.length} surfaces and ${PATTERNS.length} decorations.`);
