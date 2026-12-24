/* Chord progressions that a handpan layout can actually play.
 *
 * Every chord is named by its distance from "home", the chord a loop rests
 * on. Moods prefer some distances over others, the steps between chords
 * favour the movements most songs use, and the last chord is chosen to lead
 * back to the first. All playable sequences are scored, so the same rules
 * serve any instrument and any minor/major request.
 */
import { pc } from '../src/model/notes.js';
import { findChords } from '../src/theory/chords.js';
import { chordShape, lowSupport } from './voicings.mjs';
import { DEFAULT_CHOICE, fitsSound, isPlain } from './chord-choice.mjs';

// The chords loops are made of, plain ones first and each richer form after the more usual ones.
const FORMS = {
  major: ['', 'maj7', '7', 'add9', 'maj9', '9', '6'],
  minor: ['m', 'm7', 'm9', 'madd9', 'm6'],
  open: ['sus4', 'sus2', '7sus4'],
};
const LETTER = { major: 'M', minor: 'm', open: 's' };

// Degree = semitones above home + quality. Higher values appear more often.
const DEGREES = {
  minor: { '0m': 3, '8M': 2.5, '3M': 2, '10M': 2, '5m': 2, '7m': 1.5, '7M': 2, '1M': 1, '5M': 1, '10m': 0.5, '2m': 0.3 },
  major: { '0M': 3, '5M': 2.5, '7M': 2.5, '9m': 2.5, '2m': 2, '4m': 1.5, '10M': 1, '2M': 1, '5m': 0.5, '7m': 0.5, '11m': 0.3 },
};
DEGREES.open = { ...DEGREES.major, ...DEGREES.minor };
// Suspended chords lean on to the next chord; on the fifth above home that is their usual job.
const OPEN_DEGREES = { '7s': 2, '0s': 1.5, '5s': 1.5 }, OTHER_OPEN = 0.5;

export const MOODS = {
  melancholic: { label: 'Melancholic', home: 'minor', prefers: { '8M': 0.5, '5m': 1.5, '7m': 1, '10M': -0.5 } },
  hopeful: { label: 'Hopeful', home: 'minor', prefers: { '3M': 1.5, '10M': 1.5, '5m': -1, '7m': -1 } },
  mysterious: { label: 'Mysterious', home: 'minor', prefers: { '1M': 3, '7m': 1.5, '5m': 1, '3M': -1, '10M': -0.5 } },
  bright: { label: 'Bright', home: 'major', prefers: { '5M': 0.5, '7M': 0.5 } },
};

// Semitones up from one root to the next: fourths and fifths, then thirds and steps.
const MOTION = [-2, 0.6, 1.2, 1, 1, 2, -3, 1.5, 1.5, 1.5, 1.2, 0.6];
const RETURN = [0, 1, 2.2, 0.5, 1, 2.5, -1, 1.8, 0.5, 0.5, 1, 1.5];

// A loop leans on the instrument's big low notes: chords built on one come
// first, and chords without any only when little else fits.
const LOW_VALUE = [-3, 0, 1.5];

// Well-known songs built on the same shape.
const FAMILIAR = {
  '0m 8M 3M 10M': '“Zombie” by The Cranberries',
  '0m 10M 8M 10M': '“All Along the Watchtower”',
  '0m 10M 8M 7M': '“Hit the Road Jack”',
  '0m 5M': '“Oye Como Va”',
  '0M 7M 9m 5M': '“Let It Be”',
  '0M 9m 5M 7M': '“Stand by Me”',
  '0M 5M 7M': '“La Bamba”',
  '0M 5M': '“Imagine”',
};

const FEEL = {
  minor: { '8M': 'warms it', '3M': 'opens it up', '10M': 'lifts it', '5m': 'goes deeper', '7m': 'leans gently back',
    '7M': 'pulls hard towards home', '1M': 'darkens it', '5M': 'lets some light in', '10m': 'drifts away', '2m': 'wanders' },
  major: { '5M': 'opens it up', '7M': 'pulls towards home', '9m': 'turns wistful', '2m': 'moves gently on', '4m': 'turns tender',
    '10M': 'loosens it', '2M': 'brightens it', '5m': 'casts a shadow', '7m': 'clouds over', '11m': 'hangs in the air' },
};

/**
 * Major, minor and open (suspended) chords with a shape at the chosen level.
 * @param {Array} notes the fields chords may use
 * @param {{sound: string, level: string}} choice
 */
export function chordPalette(notes, { sound, level } = DEFAULT_CHOICE) {
  const all = findChords(notes);
  return Object.entries(FORMS).flatMap(([quality, forms]) => forms.flatMap((sym, form) => all
    .filter(c => c.type.sym === sym && fitsSound(c, sound) && chordShape(c, notes, level))
    .map(c => ({ ...c, id: `${c.root}:${sym}`, quality, form }))));
}

const familyOf = chord => `${chord.root}:${chord.quality}`;
const isHome = (chord, home) => familyOf(chord) === familyOf(home);
const formsOf = (palette, chord) => palette.filter(c => familyOf(c) === familyOf(chord));

/** The most usual form of each chord; next to plain chords, every second one is a richer form. */
function usualForms(palette, place = 0) {
  const families = [...new Set(palette.map(familyOf))].map(family => palette.filter(c => familyOf(c) === family));
  return families.map(forms => (place % 2 && isPlain(forms[0]) && forms[1]) || forms[0]);
}

/** The chord with this id, or the closest form of it on offer. */
export function resolveChord(id, palette) {
  const [root, sym] = String(id).split(':'), quality = Object.keys(FORMS).find(q => FORMS[q].includes(sym));
  return palette.find(c => c.id === id) || palette.find(c => c.root === +root && c.quality === quality);
}

const degreeOf = (chord, home) => pc(chord.root - home.root) + LETTER[chord.quality];

/** The chord a loop rests on: the ding's when it suits the mood, else its closest relative. */
export function findHome(palette, notes, mood) {
  const candidates = [MOODS[mood].home, 'minor', 'major', 'open']
    .map(quality => usualForms(palette).filter(c => c.quality === quality)).find(list => list.length) || [];
  const score = home => usualForms(palette).reduce((sum, c) => sum + (DEGREES[home.quality][degreeOf(c, home)] ?? 0), 0)
    + (home.root === pc(notes[0].midi) ? 4 : 0) + LOW_VALUE[lowSupport(home, notes)] * 2;
  return candidates.reduce((best, c) => (!best || score(c) > score(best) ? c : best), null);
}

function scoreProgression(chords, home, mood, notes) {
  const { home: suited, prefers } = MOODS[mood];
  const weigh = degree => (degree.endsWith(LETTER.open) ? OPEN_DEGREES[degree] ?? OTHER_OPEN : DEGREES[home.quality][degree] ?? 0)
    + (suited === home.quality ? prefers[degree] ?? 0 : 0);
  const step = (from, to) => pc(to.root - from.root);
  const colour = chords.reduce((sum, c) => sum + weigh(degreeOf(c, home)), 0);
  const motion = chords.slice(1).reduce((sum, c, i) => sum + MOTION[step(chords[i], c)], 0);
  const variety = (new Set(chords.map(familyOf)).size - chords.length) * 3;
  const depth = chords.reduce((sum, c) => sum + LOW_VALUE[lowSupport(c, notes)], 0);
  return colour + motion + variety + depth + RETURN[step(chords.at(-1), chords[0])]
    + (isHome(chords[0], home) ? 3 : 0) + (familiarSong(chords, home) ? 2 : 0);
}

/** A well-known song with the same sequence of degrees, if any. */
export function familiarSong(chords, home) {
  return FAMILIAR[chords.map(c => degreeOf(c, home)).join(' ')] || null;
}

/** Open chords blur the minor/major contrast, so between plain ones they only help when little else fits. */
const contrasting = chords => {
  const tonal = chords.filter(c => c.quality !== 'open');
  return tonal.length >= 3 ? tonal : chords;
};

/**
 * Every playable loop, best first.
 * @param {Array} notes the fields chords may use, ding first
 * @param {{mood:string, length:number, sound:string, level:string, qualities:string[]}} wish
 *   qualities holds 'minor', 'major', 'open' or '' (any) for each chord
 */
export function findProgressions(notes, { mood, length, qualities = [], ...choice }) {
  const palette = chordPalette(notes, { ...DEFAULT_CHOICE, ...choice }), home = palette.length ? findHome(palette, notes, mood) : null;
  if (!home) return [];
  const slots = Array.from({ length }, (_, i) => {
    const forms = usualForms(palette, i), usual = forms.some(isPlain) ? contrasting(forms) : forms;
    const pool = qualities[i] ? forms.filter(c => c.quality === qualities[i]) : usual;
    return i === 0 && pool.includes(home) ? [home] : pool;
  });
  // A loop never repeats a chord back to back, including across its restart.
  const differ = (a, b) => !a || !b || familyOf(a) !== familyOf(b);
  const sequences = slots.reduce((partial, pool, i) => partial.flatMap(chords => pool
    .filter(c => differ(c, chords.at(-1)) && (i < length - 1 || differ(c, chords[0])))
    .map(c => [...chords, c])), [[]]);
  return sequences.map(chords => ({ chords, home, score: scoreProgression(chords, home, mood, notes) }))
    .sort((a, b) => b.score - a.score);
}

export const signatureOf = chords => chords.map(c => c.id).join(' ');

/** A good idea that was not offered recently; stronger ideas come up more often. */
export function pickProgression(ideas, recent = [], random = Math.random) {
  const fresh = ideas.filter(idea => !recent.includes(signatureOf(idea.chords)));
  const pool = (fresh.length ? fresh : ideas).slice(0, 8);
  let ticket = random() * pool.length * (pool.length + 1) / 2;
  return pool.find((_, i) => (ticket -= pool.length - i) < 0) || pool[0] || null;
}

/**
 * Chords that can take one place in a loop: the best others, then further forms of the same chord.
 * @param {string} quality only 'minor', 'major', or 'open' chords, or '' for any
 */
export function replacementsFor(chords, index, notes, { mood, sound, level }, quality = '') {
  const palette = chordPalette(notes, { sound, level }), home = findHome(palette, notes, mood), n = chords.length;
  const taken = [chords[index], chords[(index + 1) % n], chords[(index + n - 1) % n]].map(familyOf);
  const others = usualForms(palette, index).filter(c => !taken.includes(familyOf(c)) && (!quality || c.quality === quality))
    .map(chord => ({ chord, score: scoreProgression(chords.with(index, chord), home, mood, notes) }))
    .sort((a, b) => b.score - a.score).map(option => option.chord);
  const same = formsOf(palette, chords[index]).filter(c => c.id !== chords[index].id && (!quality || c.quality === quality));
  return { others, same };
}

/** One plain sentence on what each chord does. */
export function describeProgression(chords, home, nameOf) {
  const feel = chord => (isHome(chord, home) ? 'comes home'
    : chord.quality === 'open' ? 'stays open' : FEEL[home.quality]?.[degreeOf(chord, home)] || 'adds colour');
  const [first, ...rest] = chords, name = nameOf(first);
  const opening = isHome(first, home) ? `${name} is home.` : `Starts away from home, on ${name}.`;
  return `${opening} ${rest.map(c => `${nameOf(c)} ${feel(c)}`).join(', ')}, then back to ${name}.`;
}
