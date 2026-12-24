/* Sharp or flat names, following the key the instrument's notes belong to. */
import { pc, pcName } from '../src/model/notes.js';

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
// Major keys from the fewest accidentals up. C♯/D♭ and F♯/G♭ stay sharp, as
// makers name those instruments.
const KEYS_BY_SIGNATURE = [0, 7, 5, 2, 10, 9, 3, 4, 8, 11, 1, 6];
const FLAT_KEYS = new Set([5, 10, 3, 8]);

/** Whether these pitches read naturally with flats (F minor) or sharps (B minor). */
export function usesFlats(midis) {
  const pitches = [...new Set(midis.filter(m => m !== null).map(pc))];
  const outside = key => pitches.filter(p => !MAJOR.includes(pc(p - key))).length;
  return FLAT_KEYS.has(KEYS_BY_SIGNATURE.reduce((best, key) => (outside(key) < outside(best) ? key : best)));
}

const pretty = name => name.replaceAll('b', '♭').replaceAll('#', '♯');

/** Short chord name, such as A♭ or F♯m7. */
export const chordName = (chord, flats) => pretty(pcName(chord.root, flats) + chord.type.sym);

/** Spoken chord name, such as A♭ major. */
export const chordFullName = (chord, flats) => `${pretty(pcName(chord.root, flats))} ${chord.type.name}`;
