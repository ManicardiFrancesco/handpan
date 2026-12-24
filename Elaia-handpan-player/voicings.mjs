/* Chord shapes on the physical fields of a layout.
 *
 * A handpan has each pitch once or twice, so a chord is a choice of fields. A
 * shape stands on one of the instrument's big low notes and opens from there:
 * its other notes are spread evenly towards the top of the range, repeating a
 * chord note higher up when the shape has room for it. How many notes it has
 * and how many are on the bottom shell make it easy, medium, or hard.
 */
import { pc } from '../src/model/notes.js';
import { bigBottomFields } from './chord-choice.mjs';

const HIGHEST_LOW = 52; // E3
const MOST_NOTES = 5, SHORTLIST = 12;

// How much harder a shape gets with each note past three and each note on the bottom shell.
const EXTRA_NOTE = 2.5, BIG_BOTTOM = 1, SMALL_BOTTOM = 2;
const MEDIUM_FROM = 2, HARD_FROM = 5;
// How many notes a level aims for, and how much of the range they open across.
const AIM = { easy: { notes: 3, opening: 0.8 }, medium: { notes: 4, opening: 0.9 }, hard: { notes: 5, opening: 1 } };

// Standing on the root is the most solid, then the fifth, then the third.
const BASS_COST = { 0: 0, 7: 4, 5: 4, 3: 4.5, 4: 4.5 }, OTHER_BASS_COST = 6, HIGH_BASS_COST = 8;
const SPREAD_COST = 0.35, MISSING_COST = 4, SMALL_BOTTOM_COST = 1.5, ONE_HANDED_COST = 1;
const MUDDY_BELOW = 54, MUDDY_GAP = 5, MUDDY_COST = 4, RUB_COST = 4, OMITTED_COST = 2;
const DOUBLED_COST = { 0: 0, 7: 0.5, 5: 0.5, 3: 1.5, 4: 1.5 }, OTHER_DOUBLED_COST = 2.5;
const MOVEMENT_COST = 0.25, SAME_BASS_COST = 1, SAME_TOP_COST = 0.6;

const sum = (list, value) => list.reduce((total, item, i) => total + value(item, i), 0);
const mean = notes => sum(notes, n => n.midi) / notes.length;

/** Playable fields per pitch; a pitch on both shells keeps its top field. */
export function distinctFields(notes) {
  const byPitch = new Map();
  for (const note of notes) {
    if (note.midi === null) continue;
    if (!byPitch.has(note.midi) || note.side === 'top') byPitch.set(note.midi, note);
  }
  return [...byPitch.values()];
}

/** The instrument's big low notes: its ding, its deepest note, and everything up to E3. */
export function lowFields(notes) {
  const fields = distinctFields(notes), deepest = Math.min(...fields.map(n => n.midi));
  return fields.filter(n => n.midi <= HIGHEST_LOW || n.midi === deepest || n === fields[0])
    .sort((a, b) => a.midi - b.midi);
}

/** How well the low notes carry a chord: 2 for its root, 1 for its third or fifth, 0 otherwise. */
export function lowSupport(chord, notes) {
  const pitches = lowFields(notes).map(n => pc(n.midi));
  return pitches.includes(chord.root) ? 2 : chord.pcs.slice(0, 3).some(p => pitches.includes(p)) ? 1 : 0;
}

/** How hard a shape is to play: 'easy', 'medium', or 'hard'. */
export function levelOf(shape, notes) {
  const big = bigBottomFields(notes);
  const effort = (shape.length - 3) * EXTRA_NOTE
    + sum(shape, n => (n.side !== 'bottom' ? 0 : big.includes(n) ? BIG_BOTTOM : SMALL_BOTTOM));
  return effort < MEDIUM_FROM ? 'easy' : effort < HARD_FROM ? 'medium' : 'hard';
}

/** The fifth adds little to a seventh or ninth chord, so a small shape may leave it out. */
function omissible(chord) {
  const { iv } = chord.type;
  return iv.length > 3 && iv.includes(7) && !iv.includes(9) && (iv.includes(3) || iv.includes(4)) ? pc(chord.root + 7) : null;
}

// On any other note these are heard as a different chord: Csus4 over F is Fsus2.
const NEEDS_ROOT = ['sus2', 'sus4', '6', 'm6'];
const keepsName = (shape, chord) => !NEEDS_ROOT.includes(chord.type.sym) || pc(shape[0].midi) === chord.root;

/** Every set of three to five fields that spells the chord. */
function spellings(chord, fields) {
  const optional = omissible(chord), needed = chord.pcs.filter(p => p !== optional);
  const usable = fields.filter(n => chord.pcs.includes(pc(n.midi))).sort((a, b) => a.midi - b.midi), shapes = [];
  const grow = (shape, from, missing) => {
    if (shape.length >= 3 && !missing.length) shapes.push(shape);
    if (shape.length + Math.max(1, missing.length) > MOST_NOTES) return;
    for (let i = from; i < usable.length; i++) {
      const tone = pc(usable[i].midi);
      grow([...shape, usable[i]], i + 1, missing.filter(p => p !== tone));
    }
  };
  grow([], 0, needed);
  return shapes;
}

/** Distance from an even spread between the lowest note and the top of the range in use. */
function unevenness(shape, ceiling) {
  const bottom = shape[0].midi, step = Math.max(0, ceiling - bottom) / (shape.length - 1);
  return sum(shape, (n, i) => Math.abs(n.midi - bottom - i * step));
}

function clashes(shape) {
  return sum(shape.slice(1), (n, i) => {
    const below = shape[i].midi, gap = n.midi - below;
    return (below < MUDDY_BELOW && gap < MUDDY_GAP ? MUDDY_COST : 0) + (gap < 3 ? RUB_COST / gap : 0);
  });
}

function doubling(shape, root) {
  const seen = new Set();
  return sum(shape, n => {
    const tone = pc(n.midi - root), again = seen.has(tone); seen.add(tone);
    return again ? DOUBLED_COST[tone] ?? OTHER_DOUBLED_COST : 0;
  });
}

/** The ding sits between the hands; every other field belongs to the hand on its side. */
function handBalance(shape) {
  const side = n => (Math.hypot(n.x ?? 0, n.z ?? 0) < 0.2 ? 0 : Math.sign(n.x));
  return Math.max(0, Math.abs(sum(shape, side)) - 1);
}

function cost(shape, chord, { low, big, level, ceiling }) {
  const { notes } = AIM[level], tones = new Set(shape.map(n => pc(n.midi)));
  return (BASS_COST[pc(shape[0].midi - chord.root)] ?? OTHER_BASS_COST)
    + (low.includes(shape[0]) ? 0 : HIGH_BASS_COST)
    + unevenness(shape, ceiling) * SPREAD_COST
    + Math.max(0, notes - shape.length) * MISSING_COST
    + (chord.pcs.length - tones.size) * OMITTED_COST
    + shape.filter(n => n.side === 'bottom' && !big.includes(n)).length * SMALL_BOTTOM_COST
    + clashes(shape) + doubling(shape, chord.root) + handBalance(shape) * ONE_HANDED_COST;
}

const known = new WeakMap();

/** Remember the shapes found for one list of fields; a changed instrument brings a new list. */
function remembered(notes, key, find) {
  if (!known.has(notes)) known.set(notes, new Map());
  const shapes = known.get(notes);
  if (!shapes.has(key)) shapes.set(key, find());
  return shapes.get(key);
}

/**
 * Every shape of a chord at one level, best first, each low to high.
 * @param {Array} notes the fields it may use
 * @param {'easy'|'medium'|'hard'} level
 * @returns {Array<{notes: Array, cost: number}>} empty when the chord has no shape at this level
 */
export function chordShapes(chord, notes, level = 'medium') {
  return remembered(notes, `${chord.root}:${chord.type.sym}:${level}`, () => findShapes(chord, notes, level));
}

function findShapes(chord, notes, level) {
  const fields = distinctFields(notes), low = lowFields(notes), big = bigBottomFields(notes);
  const pitches = fields.map(n => n.midi), lowest = Math.min(...pitches), highest = Math.max(...pitches);
  const context = { low, big, level, ceiling: lowest + (highest - lowest) * AIM[level].opening };
  return spellings(chord, fields).filter(shape => levelOf(shape, notes) === level && keepsName(shape, chord))
    .map(shape => ({ notes: shape, cost: cost(shape, chord, context) }))
    .sort((a, b) => a.cost - b.cost);
}

/** The best single shape of a chord at a level, or null. */
export const chordShape = (chord, notes, level) => chordShapes(chord, notes, level)[0]?.notes ?? null;

/**
 * Shapes for consecutive chords that also keep the hands from jumping and the outer notes moving.
 * @param {Array<number|null>} wanted a chosen lowest note for some chords
 */
export function voiceSequence(chords, notes, level = 'medium', wanted = []) {
  const step = (from, to) => Math.abs(mean(from.slice(1)) - mean(to.slice(1))) * MOVEMENT_COST
    + (from[0].midi === to[0].midi ? SAME_BASS_COST : 0) + (from.at(-1).midi === to.at(-1).midi ? SAME_TOP_COST : 0);
  let paths = [{ cost: 0, shapes: [] }];
  chords.forEach((chord, i) => {
    const all = chordShapes(chord, notes, level), chosen = all.filter(option => option.notes[0].midi === wanted[i]);
    paths = (chosen.length ? chosen : all).slice(0, SHORTLIST).map(option => {
      const reach = path => path.cost + (path.shapes.length ? step(path.shapes.at(-1), option.notes) : 0);
      const from = paths.reduce((best, path) => (reach(path) < reach(best) ? path : best));
      return { cost: reach(from) + option.cost, shapes: [...from.shapes, option.notes] };
    });
  });
  return paths.reduce((best, path) => (path.cost < best.cost ? path : best)).shapes;
}
