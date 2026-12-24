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
import { lowSupport } from './voicings.mjs';

const QUALITY = { '': 'major', m: 'minor', sus4: 'open', sus2: 'open' };
const RICHER = { '': ['maj7', '7', 'add9', '6'], m: ['m7', 'madd9', 'm6'], sus4: ['7sus4'], sus2: [] };
const LETTER = { major: 'M', minor: 'm', open: 's' };

// Degree = semitones above home + quality. Higher values appear more often.
const DEGREES = {
  minor: { '0m': 3, '8M': 2.5, '3M': 2, '10M': 2, '5m': 2, '7m': 1.5, '7M': 2, '1M': 1, '5M': 1, '10m': 0.5, '2m': 0.3 },
  major: { '0M': 3, '5M': 2.5, '7M': 2.5, '9m': 2.5, '2m': 2, '4m': 1.5, '10M': 1, '2M': 1, '5m': 0.5, '7m': 0.5, '11m': 0.3 },
};
DEGREES.open = { ...DEGREES.major, ...DEGREES.minor };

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

/** Major, minor and open (suspended) chords, optionally in four-note form. */
export function chordPalette(notes, size = 3) {
  const all = findChords(notes);
  const find = (root, sym) => all.find(c => c.root === root && c.type.sym === sym);
  return all.filter(c => c.type.sym in QUALITY).map(triad => {
    const { root, type: { sym } } = triad;
    const richer = size === 4 && RICHER[sym].map(s => find(root, s)).find(Boolean);
    return { ...(richer || triad), id: `${root}:${sym}`, quality: QUALITY[sym] };
  });
}

const degreeOf = (chord, home) => pc(chord.root - home.root) + LETTER[chord.quality];

/** The chord a loop rests on: the ding's when it suits the mood, else its closest relative. */
export function findHome(palette, notes, mood, low = []) {
  const candidates = [MOODS[mood].home, 'minor', 'major', 'open']
    .map(quality => palette.filter(c => c.quality === quality)).find(list => list.length) || [];
  const score = home => palette.reduce((sum, c) => sum + (DEGREES[home.quality][degreeOf(c, home)] ?? 0), 0)
    + (home.root === pc(notes[0].midi) ? 4 : 0) + (low.length ? LOW_VALUE[lowSupport(home, low)] * 2 : 0);
  return candidates.reduce((best, c) => (!best || score(c) > score(best) ? c : best), null);
}

function scoreProgression(chords, home, mood, low) {
  const { home: suited, prefers } = MOODS[mood];
  // Open chords blur the minor/major contrast, so they come up on request or when little else fits.
  const weigh = degree => (degree.endsWith(LETTER.open) ? -2 : DEGREES[home.quality][degree] ?? 0)
    + (suited === home.quality ? prefers[degree] ?? 0 : 0);
  const step = (from, to) => pc(to.root - from.root);
  const colour = chords.reduce((sum, c) => sum + weigh(degreeOf(c, home)), 0);
  const motion = chords.slice(1).reduce((sum, c, i) => sum + MOTION[step(chords[i], c)], 0);
  const variety = (new Set(chords.map(c => c.id)).size - chords.length) * 3;
  const depth = low.length ? chords.reduce((sum, c) => sum + LOW_VALUE[lowSupport(c, low)], 0) : 0;
  return colour + motion + variety + depth + RETURN[step(chords.at(-1), chords[0])]
    + (chords[0].id === home.id ? 3 : 0) + (familiarSong(chords, home) ? 2 : 0);
}

/** A well-known song with the same sequence of degrees, if any. */
export function familiarSong(chords, home) {
  return FAMILIAR[chords.map(c => degreeOf(c, home)).join(' ')] || null;
}

const usualChords = palette => {
  const tonal = palette.filter(c => c.quality !== 'open');
  return tonal.length >= 3 ? tonal : palette;
};

/**
 * Every playable loop, best first.
 * @param {Array} notes layout fields with a pitch, ding first
 * @param {{mood:string, length:number, size:number, qualities:string[], low:number[]}} wish
 *   qualities holds 'minor', 'major', 'open' or '' (any) for each chord; low the midi of the low notes in use
 */
export function findProgressions(notes, { mood, length, size = 3, qualities = [], low = [] }) {
  const palette = chordPalette(notes, size), home = palette.length ? findHome(palette, notes, mood, low) : null;
  if (!home) return [];
  const slots = Array.from({ length }, (_, i) => {
    const pool = qualities[i] ? palette.filter(c => c.quality === qualities[i]) : usualChords(palette);
    return i === 0 && pool.includes(home) ? [home] : pool;
  });
  // A loop never repeats a chord back to back, including across its restart.
  const sequences = slots.reduce((partial, pool, i) => partial.flatMap(chords => pool
    .filter(c => c.id !== chords.at(-1)?.id && (i < length - 1 || c.id !== chords[0]?.id))
    .map(c => [...chords, c])), [[]]);
  return sequences.map(chords => ({ chords, home, score: scoreProgression(chords, home, mood, low) }))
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

/** Chords that can take one place in a loop, best fit first. */
export function replacementsFor(chords, index, notes, { mood, size = 3, low = [] }, quality = '') {
  const palette = chordPalette(notes, size), home = findHome(palette, notes, mood, low), n = chords.length;
  const taken = [chords[index], chords[(index + 1) % n], chords[(index + n - 1) % n]].map(c => c.id);
  return palette.filter(c => !taken.includes(c.id) && (!quality || c.quality === quality))
    .map(chord => ({ chord, score: scoreProgression(chords.with(index, chord), home, mood, low) }))
    .sort((a, b) => b.score - a.score).map(option => option.chord);
}

/** One plain sentence on what each chord does. */
export function describeProgression(chords, home, nameOf) {
  const feel = chord => (chord.id === home.id ? 'comes home'
    : chord.quality === 'open' ? 'stays open' : FEEL[home.quality]?.[degreeOf(chord, home)] || 'adds colour');
  const [first, ...rest] = chords, name = nameOf(first);
  const opening = first.id === home.id ? `${name} is home.` : `Starts away from home, on ${name}.`;
  return `${opening} ${rest.map(c => `${nameOf(c)} ${feel(c)}`).join(', ')}, then back to ${name}.`;
}
