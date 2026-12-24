/* Chords: what the player asks for, and the chords of this instrument that
 * answer it. The Chords and Progressions tabs share the same three questions. */
import { findChords } from '../src/theory/chords.js';
import { chordArpeggio } from './playback.mjs';
import { chordShape, lowFields, lowSupport } from './voicings.mjs';
import { SOUNDS, LEVELS, bigBottomFields, fieldsWithin, fitsSound, isPlain, reachesOf, validChoice, wayOut } from './chord-choice.mjs';
import { chordName, chordFullName } from './spelling.mjs';
import { loadStorage } from './model.mjs';

const STORAGE_KEY = 'elaia.chord-choice.v1';
const PREVIEW = 9, LOW_RANK = 12;
const QUESTIONS = { sound: 'Sound', level: 'Level', reach: 'Play on' };
const $ = id => document.getElementById(id);
const make = (tag, className, text) => Object.assign(document.createElement(tag), { className, textContent: text ?? '' });

export class ChordPanel {
  /** @param {object} app the player: layout, note labels, storage, and playing */
  constructor(app) {
    this.app = app;
    this.chords = []; this.fields = []; this.expanded = false;
    const stored = loadStorage(localStorage, STORAGE_KEY, {});
    this.wanted = validChoice(stored); this.sweep = stored?.sweep === true;
    this.build();
  }

  build() {
    this.rows = [...document.querySelectorAll('[data-chord-choice]')].flatMap(container => Object.entries(QUESTIONS).map(([key, label]) => {
      const row = make('div', 'choice-row'), group = make('div', 'segmented');
      group.setAttribute('role', 'group'); group.setAttribute('aria-label', label);
      row.append(make('span', '', label), group); container.append(row);
      return { key, row, group, listed: container.dataset.chordChoice === 'chords' };
    }));
    $('chords-toggle').onclick = () => { this.expanded = !this.expanded; this.render(); };
    $('chord-sweep').onclick = () => { this.sweep = !this.sweep; this.expanded = false; this.store(); this.app.cancelStrum(); this.render(); };
  }

  /** The player's choice as far as this instrument has it. */
  get choice() {
    const reaches = reachesOf(this.app.layout.fields);
    return { ...this.wanted, reach: reaches.includes(this.wanted.reach) ? this.wanted.reach : reaches.at(-1) };
  }

  store() { this.app.writeStorage(STORAGE_KEY, { ...this.wanted, sweep: this.sweep }); }

  /** Take over a whole choice, such as the one an earlier progression was made with. */
  adopt(choice) { this.wanted = validChoice(choice); this.expanded = false; this.store(); this.render(); }

  choose(key, value, listed) {
    if (listed && key === 'level') this.sweep = false;
    this.adopt({ ...this.wanted, [key]: value });
    if (!this.app.progressions.looping) this.app.cancelStrum();
    this.app.progressions.follow();
  }

  /** Midi of the low notes chords stand on, within the part of the instrument in use. */
  get lowNotes() { return lowFields(this.fields).map(n => n.midi); }

  within({ reach }) { return fieldsWithin(this.app.layout.fields, reach); }

  /** Chords matching a choice, each with the notes to play. */
  find(choice, fields = this.within(choice), sweep = false) {
    return findChords(fields).filter(chord => fitsSound(chord, choice.sound))
      .map(chord => ({ ...chord, notes: sweep ? chordArpeggio(chord, fields).notes : chordShape(chord, fields, choice.level) }))
      .filter(chord => chord.notes)
      .map(chord => ({ chord, rank: chord.score + lowSupport(chord, fields) * LOW_RANK }))
      .sort((a, b) => isPlain(b.chord) - isPlain(a.chord) || b.rank - a.rank).map(({ chord }) => chord);
  }

  render() {
    const { choice, sweep } = this;
    this.fields = this.within(choice);
    const found = this.find(choice, this.fields, sweep);
    this.chords = this.expanded ? found : found.slice(0, PREVIEW);
    this.rows.forEach(row => this.renderRow(row));
    $('chord-sweep').classList.toggle('active', sweep); $('chord-sweep').setAttribute('aria-pressed', String(sweep));
    $('chords-toggle').hidden = found.length <= PREVIEW;
    $('chords-toggle').textContent = this.expanded ? 'Show fewer' : `Show all ${found.length} chords`;
    $('chords-toggle').setAttribute('aria-expanded', String(this.expanded));
    this.renderList();
    const { hint } = LEVELS[choice.level];
    document.querySelectorAll('[data-choice-hint]').forEach(line => {
      const every = sweep && line.dataset.choiceHint === 'chords';
      line.textContent = `${SOUNDS[choice.sound].hint} ${every ? 'Every matching note, low to high.' : hint}`;
    });
    $('chord-detail').textContent = this.chords.length ? 'Tap a chord to hear it and see where its notes are.' : '';
  }

  renderRow({ key, row, group, listed }) {
    const options = this.optionsFor(key), current = listed && key === 'level' && this.sweep ? null : this.choice[key];
    row.hidden = options.length < 2;
    const focused = [...group.children].indexOf(document.activeElement);
    group.replaceChildren(...options.map(({ value, label, title }) => {
      const button = make('button', '', label), active = value === current;
      button.dataset[key] = value; button.title = title;
      if (title !== label) button.setAttribute('aria-label', title);
      button.classList.toggle('active', active); button.setAttribute('aria-pressed', String(active));
      button.onclick = () => this.choose(key, value, listed);
      return button;
    }));
    group.children[focused]?.focus();
  }

  optionsFor(key) {
    if (key !== 'reach') return Object.entries(key === 'sound' ? SOUNDS : LEVELS).map(([value, { label }]) => ({ value, label, title: label }));
    const { fields } = this.app.layout, big = bigBottomFields(fields).map(n => this.app.note(n.midi));
    const labels = {
      top: { label: 'Top shell', title: 'Top shell' }, all: { label: 'All notes', title: 'All notes' },
      low: { label: `+ ${big.join(' ')}`, title: `Top shell with ${big.join(' and ')}` },
    };
    return reachesOf(fields).map(value => ({ value, ...labels[value] }));
  }

  renderList() {
    const list = $('chords'), mixed = this.chords.some(isPlain) && !this.chords.every(isPlain);
    list.replaceChildren();
    this.chords.forEach((chord, i) => {
      if (mixed && (!i || isPlain(chord) !== isPlain(this.chords[i - 1]))) list.append(make('h3', 'chord-group', isPlain(chord) ? 'Major and minor' : 'Rich'));
      list.append(this.chip(chord));
    });
    if (!this.chords.length) list.append(...this.explainEmpty(choice => this.find(choice).length > 0, 'chords'));
  }

  chip(chord) {
    const { app } = this, names = chord.notes.map(n => app.note(n.midi)), full = chordFullName(chord, app.flats);
    const button = make('button', 'chord-chip', chordName(chord, app.flats));
    button.dataset.chord = chord.plainSymbol; button.title = `${full} · ${names.join(' · ')}`;
    button.setAttribute('aria-label', `Arpeggiate ${full}: ${names.join(', ')}`);
    button.append(this.rangeOf(chord.notes)); button.onclick = () => this.strum(chord, button);
    return button;
  }

  /** Where the notes of a chord lie between the instrument's lowest and highest note. */
  rangeOf(notes) {
    const midis = this.app.layout.fields.filter(n => n.midi !== null).map(n => n.midi), lowest = Math.min(...midis);
    const range = make('span', 'chord-range'), width = Math.max(1, Math.max(...midis) - lowest);
    range.setAttribute('aria-hidden', 'true');
    range.append(...notes.map(n => {
      const dot = make('i', n.side); dot.style.left = `${(n.midi - lowest) / width * 100}%`; return dot;
    }));
    return range;
  }

  /**
   * Say that nothing fits, and offer the nearest choice that does.
   * @param {(choice: object) => boolean} works
   * @param {string} what 'chords' or 'progressions'
   */
  explainEmpty(works, what) {
    const { choice } = this, change = wayOut(choice, this.app.layout.fields, works);
    if (!change) return [make('p', 'editor-hint', `Add a few more notes to discover ${what}.`)];
    const { label } = this.optionsFor(change.key).find(option => option.value === change.value);
    const button = make('button', 'subtle-button choice-way-out', `Try ${label}`);
    button.onclick = () => this.choose(change.key, change.value);
    return [make('p', 'editor-hint', `This instrument has too few ${what} like that.`), button];
  }

  async strum(chord, button) {
    const { app } = this, generation = await app.playNotes(chord.notes);
    if (generation === null) return;
    button.classList.add('sounding');
    $('chord-detail').textContent = `${chordFullName(chord, app.flats)} · ${chord.notes.map(n => app.note(n.midi)).join(' · ')}`;
    app.schedule(() => button.classList.remove('sounding'), chord.notes.length * 180 + 500, generation);
  }
}
