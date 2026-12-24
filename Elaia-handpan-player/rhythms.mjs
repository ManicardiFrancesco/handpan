/* Rhythms for a chord loop, in the way a handpan is usually played: a deep
 * note carries the pulse, higher notes roll in between, and finger slaps and
 * barely audible touches fill the gaps.
 *
 * A pattern lasts one chord. Steps are separated by spaces and grouped with |:
 *   B  the deepest note of the chord      b  its other low note, or B again
 *   u v w  the higher notes, from below (w is u again when there are two; with
 *          four, v takes the two middle ones in turn)
 *   0-3  any note, counted from the lowest
 *   x  slap on the shell                  -  ghost touch                .  rest
 * + joins notes struck together and ! adds an accent.
 */
export const RHYTHMS = {
  even: { label: 'Even', hint: 'One note at a time, up and back.', stepMs: 480,
    steps: { 3: '0 1 2 1', 4: '0 1 2 3', 5: '0 1 2 3 4 3' } },
  'five-seven': { label: '5 + 7', hint: 'Twelve quick steps, leaning on 1 and 6.', stepMs: 210,
    steps: 'B u v u - | b! u v - v w x', turn: 'B u v u - | b! v u x b v x' },
  'seven-eight': { label: '7/8', hint: 'Count 1-2, 1-2, 1-2-3.', stepMs: 210,
    steps: 'B - | u v | b! u x | B w | - v | b! v u', turn: 'B - | u v | b! u x | B v | x w | b! x x' },
  'five-eight': { label: '5/8', hint: 'Count 1-2-3, 1-2.', stepMs: 230,
    steps: 'B - u | b! v | B v w | b! x', turn: 'B - u | b! v | B w x | b! x' },
  tresillo: { label: '3-3-2', hint: 'Two long steps and a short one, as in much Latin music.', stepMs: 165,
    steps: 'B - u | b! - v | u x | B w - | b! v - | u x', turn: 'B - u | b! - v | u x | B w v | b! v x | u x' },
  'six-eight': { label: '6/8', hint: 'A rolling sway, with a slap on 4.', stepMs: 210,
    steps: 'B u v | x! v w | b u v | x! v u', turn: 'B u v | x! v w | b v u | x! b x' },
  'four-four': { label: '4/4', hint: 'A steady beat, with slaps on 2 and 4.', stepMs: 165,
    steps: 'B - u - | x! - v w | - b u - | x! - v -', turn: 'B - u - | x! - v w | - b u - | x! b x x' },
  sparse: { label: 'Spacious', hint: 'Few notes, left to ring.', stepMs: 420,
    steps: 'B+v . . u | b . w+v .' },
};
export const DEFAULT_RHYTHM = 'five-seven';
export const SPEEDS = { slow: 1.45, medium: 1, fast: 0.68 };

const MOST_LOWS = 2; // A third low note rolls along with the higher ones.
const TOUCH = { B: 0.66, b: 0.56, x: 0.4, '-': 0.16 }, NOTE = 0.45, ACCENT = 0.12;

/** Which note of the chord a letter stands for, or null for a slap or touch. */
function voiceFor(letter, notes, lows, middle) {
  if (letter === 'x' || letter === '-') return null;
  // Without low notes the lowest one carries the pulse.
  const base = Math.max(1, Math.min(lows, MOST_LOWS, notes.length - 1)), highs = notes.slice(base);
  if (letter === 'B') return notes[0];
  if (letter === 'b') return notes[base - 1];
  if (/\d/.test(letter)) return notes[letter % notes.length];
  if (highs.length > 3) return letter === 'v' ? highs[1 + middle % 2] : letter === 'w' ? highs.at(-1) : highs[0];
  return highs['uvw'.indexOf(letter) % highs.length];
}

/**
 * One chord's worth of a rhythm.
 * @param {string} id a key of RHYTHMS
 * @param {Array} notes the chord, low to high
 * @param {{lows?: number, last?: boolean}} options
 *   lows: how many of the notes are the instrument's big low ones; last: play the turn back to the first chord
 * @returns {Array<{group: number, hits: Array<{note: object|null, velocity: number, kind: string}>}>}
 */
export function rhythmSteps(id, notes, { lows = 1, last = false } = {}) {
  let middles = 0;
  const { steps, turn } = RHYTHMS[id], text = (last && turn) || (typeof steps === 'string' ? steps : steps[notes.length]);
  return text.split('|').flatMap((part, group) => part.trim().split(/\s+/).map(step => ({
    group,
    hits: step === '.' ? [] : step.split('+').map(hit => {
      const letter = hit[0], note = voiceFor(letter, notes, lows, letter === 'v' ? middles++ : 0);
      return { note, velocity: (TOUCH[letter] ?? NOTE) + (hit.endsWith('!') ? ACCENT : 0),
        kind: letter === '-' ? 'ghost' : !note ? 'slap' : notes.indexOf(note) < Math.max(1, Math.min(lows, MOST_LOWS)) ? 'low' : 'high' };
    }),
  })));
}
