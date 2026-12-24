/* How an instrument looks: a colour, how smooth its steel is, and a decoration.
 *
 * A layout stores the three choices as `finish`, `surface` and `pattern`.
 * Everyday values of the last two are left out, so older links stay valid. */

/**
 * Colours. `tones` are reflected colours in linear light, from the centre of
 * the shell to its rim; a plain colour has one.
 */
export const COLOURS = [
  { id: 'ember', name: 'Ember bronze', tones: [[0.62, 0.34, 0.105]] },
  { id: 'gold', name: 'Straw gold', tones: [[0.8, 0.49, 0.19]] },
  { id: 'rose', name: 'Rose copper', tones: [[0.64, 0.31, 0.22]] },
  { id: 'silver', name: 'Stainless steel', tones: [[0.57, 0.66, 0.69]], roughness: 0.05 },
  { id: 'graphite', name: 'Nitrided graphite', tones: [[0.17, 0.2, 0.235]] },
  { id: 'black', name: 'Black', tones: [[0.045, 0.046, 0.05]] },
  { id: 'cobalt', name: 'Cobalt blue', tones: [[0.035, 0.115, 0.36]] },
  { id: 'violet', name: 'Violet', tones: [[0.17, 0.065, 0.29]] },
  { id: 'burgundy', name: 'Burgundy', tones: [[0.18, 0.016, 0.028]] },
  { id: 'turquoise', name: 'Turquoise', tones: [[0.03, 0.225, 0.235]] },
  { id: 'flame', name: 'Flame blued', tones: [[0.76, 0.42, 0.11], [0.31, 0.085, 0.21], [0.035, 0.13, 0.4]] },
  { id: 'sunset', name: 'Sunset', tones: [[0.78, 0.48, 0.15], [0.56, 0.18, 0.065], [0.2, 0.026, 0.05]] },
];

/**
 * Surfaces. `roughness` softens the edges of reflections; `matte` turns them
 * into an even sheen that hardly follows the viewer.
 */
export const SURFACES = [
  { id: 'polished', name: 'Polished', roughness: 0.26, matte: 0 },
  { id: 'satin', name: 'Satin', roughness: 0.44, matte: 0.4 },
  { id: 'matte', name: 'Matte', roughness: 0.72, matte: 0.88 },
];

/** Decorations. `mode` tells the shader what the drawn area does to the steel. */
export const PATTERNS = [
  { id: 'plain', name: 'Plain', mode: 0 },
  { id: 'spiral', name: 'Spiral', mode: 2 },
  { id: 'rings', name: 'Rings', mode: 1 },
  { id: 'mandala', name: 'Mandala', mode: 1 },
  { id: 'dots', name: 'Dots', mode: 1 },
  { id: 'flower', name: 'Flower of life', mode: 1 },
  { id: 'rays', name: 'Sun rays', mode: 1 },
  { id: 'hammered', name: 'Hammered', mode: 3 },
  { id: 'notes', name: 'Two-tone', mode: 4 },
];

const find = (list, id) => list.find(entry => entry.id === id) || list[0];
const brightness = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const PALE = [0.74, 0.68, 0.56]; // Bare steel showing through a dark finish.
const STRAW = [0.8, 0.49, 0.19], BRONZE = [0.62, 0.34, 0.105];
const DARK_SHELL = 0.2, LIGHT_SHELL = 0.6;

/** The valid look of a layout; anything unknown becomes the everyday choice. */
export function lookOf({ finish, surface, pattern } = {}) {
  return { colour: find(COLOURS, finish), surface: find(SURFACES, surface), pattern: find(PATTERNS, pattern) };
}

/** The part of a layout that describes its look, without everyday values. */
export function lookFields(layout) {
  const { colour, surface, pattern } = lookOf(layout);
  return { finish: colour.id, ...(surface !== SURFACES[0] ? { surface: surface.id } : {}),
    ...(pattern !== PATTERNS[0] ? { pattern: pattern.id } : {}) };
}

/** Give a layout the look of another one. */
export function keepLook(layout, from) {
  delete layout.surface; delete layout.pattern;
  return Object.assign(layout, lookFields(from));
}

/** Colours the shader needs: three tones, and the one of drawn lines or notes. */
export function lookColours({ colour, pattern }) {
  const { tones } = colour, [inner, middle, outer] = tones.length === 3 ? tones : [tones[0], tones[0], tones[0]];
  const dark = brightness(middle) < DARK_SHELL, bare = brightness(middle) > LIGHT_SHELL;
  // Engraving bares pale steel on a dark shell, and darkens a light one.
  // Two-tone notes are straw gold on a dark shell and bronze on bare steel.
  const drawn = pattern.mode === 4 ? (dark ? STRAW : bare ? BRONZE : middle.map(v => v * 0.5 + 0.5))
    : dark ? PALE : middle.map(v => v * 0.2);
  return { inner, middle, outer, drawn };
}

const display = v => Math.round(255 * Math.min(1, Math.max(0, v)) ** (1 / 2.2));
const css = tone => `rgb(${tone.map(display).join(' ')})`;

/** A round colour sample as a CSS background. */
export function swatchOf(colour) {
  const { tones } = colour;
  if (tones.length === 3) return `radial-gradient(circle, ${css(tones[0])} 12%, ${css(tones[1])} 52%, ${css(tones[2])} 88%)`;
  const [tone] = tones;
  return `linear-gradient(130deg, ${css(tone.map(v => v * 0.75 + 0.22))}, ${css(tone)} 52%, ${css(tone.map(v => v * 0.3))})`;
}
