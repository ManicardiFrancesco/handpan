/* What the player wants from a chord: how it sounds, how hard it is to play,
 * and which part of the instrument it may use.
 */

export const SOUNDS = {
  plain: { label: 'Major/minor', hint: 'The plain chords most songs are built on.' },
  rich: { label: 'Rich', hint: 'Suspended chords, sevenths, and other added notes.' },
  both: { label: 'Both', hint: 'Plain chords next to richer ones.' },
};
export const LEVELS = {
  easy: { label: 'Easy', hint: 'Three notes within easy reach.' },
  medium: { label: 'Medium', hint: 'Three or four notes, from low to high.' },
  hard: { label: 'Hard', hint: 'Up to five notes, across everything in reach.' },
};
export const REACHES = ['top', 'low', 'all'];
export const DEFAULT_CHOICE = { sound: 'plain', level: 'medium', reach: 'all' };

const BIG_BOTTOMS = 2;

/** The deep, easily reached notes of the bottom shell, lowest first. */
export function bigBottomFields(notes) {
  return notes.filter(n => n.side === 'bottom' && n.midi !== null).sort((a, b) => a.midi - b.midi).slice(0, BIG_BOTTOMS);
}

/** The parts of this instrument that differ: a middle step needs bottom notes beyond the big ones. */
export function reachesOf(notes) {
  const bottoms = notes.filter(n => n.side === 'bottom' && n.midi !== null).length;
  return REACHES.filter(reach => reach === 'top' || (reach === 'all' ? bottoms > 0 : bottoms > BIG_BOTTOMS));
}

/** The pitched fields inside one part of the instrument, in layout order. */
export function fieldsWithin(notes, reach) {
  const pitched = notes.filter(n => n.midi !== null);
  if (reach === 'all' || !reachesOf(notes).includes(reach)) return pitched;
  const big = reach === 'low' ? bigBottomFields(notes) : [];
  return pitched.filter(n => n.side !== 'bottom' || big.includes(n));
}

/** Major and minor triads are plain; every other chord is rich. */
export const isPlain = chord => chord.type.sym === '' || chord.type.sym === 'm';
export const fitsSound = (chord, sound) => sound === 'both' || isPlain(chord) === (sound === 'plain');

/**
 * The smallest change of choice that gives a result, or null.
 * @param {(choice: object) => boolean} works whether a choice gives anything
 * @returns {{key: string, value: string}|null}
 */
export function wayOut(choice, notes, works) {
  const order = { level: ['medium', 'easy', 'hard'], reach: reachesOf(notes).toReversed(), sound: ['both', 'plain', 'rich'] };
  const changes = Object.entries(order).flatMap(([key, values]) => values.map(value => ({ key, value })));
  return changes.find(({ key, value }) => choice[key] !== value && works({ ...choice, [key]: value })) || null;
}

/** A choice read from storage, with anything unknown set back to its default. */
export function validChoice(stored) {
  const known = { sound: Object.keys(SOUNDS), level: Object.keys(LEVELS), reach: REACHES };
  return Object.fromEntries(Object.entries(DEFAULT_CHOICE)
    .map(([key, value]) => [key, known[key].includes(stored?.[key]) ? stored[key] : value]));
}
