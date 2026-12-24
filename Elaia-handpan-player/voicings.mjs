/* Three- and four-note chord shapes on the physical fields of a layout.
 *
 * A handpan has each pitch once or twice, so a chord is a choice of fields.
 * Its few big low notes give it depth, so a shape stands on one of them, or
 * two in a four-note chord, and keeps the rest compact on the top shell. A
 * player can leave any low note out; without them the shape is simply the most
 * compact one.
 */
import { pc } from '../src/model/notes.js';

const SPAN_COST = 0.5, BOTTOM_COST = 4, INVERSION_COST = 3, REGISTER_COST = 0.1;
const MOVEMENT_COST = 0.25, SHORTLIST = 10;
const LOW_COST = 8, CROWDED_COST = 1.5, SAME_BASS_COST = 1;
// Standing on the root is the most solid, then the fifth, then the third.
const BASS_COST = { 0: 0, 7: 4, 5: 4, 3: 4.5, 4: 4.5 }, OTHER_BASS_COST = 6;
const HIGHEST_LOW = 52; // E3

const mean = notes => notes.reduce((sum, n) => sum + n.midi, 0) / notes.length;
const span = notes => (notes.length ? notes.at(-1).midi - notes[0].midi : 0);

/** Playable fields per pitch; a pitch on both shells keeps its top field. */
function distinctFields(notes) {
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
export function lowSupport(chord, low) {
  const pitches = low.map(pc);
  return pitches.includes(chord.root) ? 2 : chord.pcs.slice(0, 3).some(p => pitches.includes(p)) ? 1 : 0;
}

function cost(shape, chord, centre, low) {
  const lows = shape.filter(n => low.includes(n.midi)), highs = shape.filter(n => !low.includes(n.midi));
  const body = highs.length ? highs : shape;
  const bass = !low.length ? (pc(shape[0].midi) === chord.root ? 0 : INVERSION_COST)
    : BASS_COST[pc(shape[0].midi - chord.root)] ?? OTHER_BASS_COST;
  return span(body) * SPAN_COST + bass
    + highs.filter(n => n.side === 'bottom').length * BOTTOM_COST
    + Math.abs(mean(body) - centre) * REGISTER_COST
    + (low.length ? Math.abs(lows.length - (shape.length - 2)) * LOW_COST : 0)
    + (lows.length > 1 && lows[1].midi - lows[0].midi < 5 ? CROWDED_COST : 0);
}

/** Every one-field-per-chord-tone shape, best first, each low to high. */
function voicingsFor(chord, notes, low) {
  const fields = distinctFields(notes), highs = fields.filter(n => !low.includes(n.midi));
  const centre = mean(highs.length ? highs : fields);
  const shapes = chord.pcs.reduce((partial, tone) => {
    const options = fields.filter(n => pc(n.midi) === tone);
    return partial.flatMap(shape => options.map(note => [...shape, note]));
  }, [[]]);
  return shapes.map(shape => shape.sort((a, b) => a.midi - b.midi))
    .map(shape => ({ notes: shape, cost: cost(shape, chord, centre, low) }))
    .sort((a, b) => a.cost - b.cost);
}

/**
 * The best single shape of a chord: exactly one field per chord tone.
 * @param {number[]} low midi of the low notes to stand chords on
 */
export function compactVoicing(chord, notes, low = []) {
  return voicingsFor(chord, notes, low)[0].notes;
}

/**
 * Shapes for consecutive chords that also keep the hands from jumping and the low notes moving.
 * @param {number[]} low midi of the low notes to stand chords on
 * @param {Array<number|null>} wanted a chosen lowest note for some chords
 */
export function voiceSequence(chords, notes, low = [], wanted = []) {
  const highs = shape => shape.filter(n => !low.includes(n.midi));
  const hands = shape => mean(highs(shape).length ? highs(shape) : shape);
  const step = (from, to) => Math.abs(hands(from) - hands(to)) * MOVEMENT_COST
    + (low.length && from[0].midi === to[0].midi ? SAME_BASS_COST : 0);
  let paths = [{ cost: 0, shapes: [] }];
  chords.forEach((chord, i) => {
    const all = voicingsFor(chord, notes, low), chosen = all.filter(option => option.notes[0].midi === wanted[i]);
    paths = (chosen.length ? chosen : all).slice(0, SHORTLIST).map(option => {
      const reach = path => path.cost + (path.shapes.length ? step(path.shapes.at(-1), option.notes) : 0);
      const from = paths.reduce((best, path) => (reach(path) < reach(best) ? path : best));
      return { cost: reach(from) + option.cost, shapes: [...from.shapes, option.notes] };
    });
  });
  return paths.reduce((best, path) => (path.cost < best.cost ? path : best)).shapes;
}
