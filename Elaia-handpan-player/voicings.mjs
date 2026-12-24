/* Three- and four-note chord shapes on the physical fields of a layout.
 *
 * A handpan has each pitch once or twice, so a chord is a choice of fields.
 * The best shape is compact, starts from its root, and stays on the top
 * shell, where both hands already are.
 */
import { pc } from '../src/model/notes.js';

const SPAN_COST = 0.5, BOTTOM_COST = 4, INVERSION_COST = 3, REGISTER_COST = 0.1;
const MOVEMENT_COST = 0.25, SHORTLIST = 10;

const mean = notes => notes.reduce((sum, n) => sum + n.midi, 0) / notes.length;

/** Playable fields per pitch; a pitch on both shells keeps its top field. */
function distinctFields(notes) {
  const byPitch = new Map();
  for (const note of notes) {
    if (note.midi === null) continue;
    if (!byPitch.has(note.midi) || note.side === 'top') byPitch.set(note.midi, note);
  }
  return [...byPitch.values()];
}

function cost(voicing, chord, centre) {
  return (voicing.at(-1).midi - voicing[0].midi) * SPAN_COST
    + voicing.filter(n => n.side === 'bottom').length * BOTTOM_COST
    + (pc(voicing[0].midi) === chord.root ? 0 : INVERSION_COST)
    + Math.abs(mean(voicing) - centre) * REGISTER_COST;
}

/** Every one-field-per-chord-tone shape, easiest first, each low to high. */
function voicingsFor(chord, notes) {
  const fields = distinctFields(notes), centre = mean(fields);
  const shapes = chord.pcs.reduce((partial, tone) => {
    const options = fields.filter(n => pc(n.midi) === tone);
    return partial.flatMap(shape => options.map(note => [...shape, note]));
  }, [[]]);
  return shapes.map(shape => shape.sort((a, b) => a.midi - b.midi))
    .map(shape => ({ notes: shape, cost: cost(shape, chord, centre) }))
    .sort((a, b) => a.cost - b.cost);
}

/** The easiest single shape of a chord: exactly one field per chord tone. */
export function compactVoicing(chord, notes) {
  return voicingsFor(chord, notes)[0].notes;
}

/** Shapes for consecutive chords that also keep the hands from jumping. */
export function voiceSequence(chords, notes) {
  let paths = [{ cost: 0, shapes: [] }];
  for (const chord of chords) {
    paths = voicingsFor(chord, notes).slice(0, SHORTLIST).map(option => {
      const reach = path => path.cost + (path.shapes.length
        ? Math.abs(mean(path.shapes.at(-1)) - mean(option.notes)) * MOVEMENT_COST : 0);
      const from = paths.reduce((best, path) => (reach(path) < reach(best) ? path : best));
      return { cost: reach(from) + option.cost, shapes: [...from.shapes, option.notes] };
    });
  }
  return paths.reduce((best, path) => (path.cost < best.cost ? path : best)).shapes;
}
