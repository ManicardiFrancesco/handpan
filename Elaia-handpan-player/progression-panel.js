/* The Progressions tab: pick a feeling, get a loop, hear it, change it. */
import {
  MOODS, chordPalette, findHome, findProgressions, pickProgression, replacementsFor,
  describeProgression, familiarSong, signatureOf,
} from './progressions.mjs';
import { voiceSequence } from './voicings.mjs';
import { chordName, chordFullName } from './spelling.mjs';
import { loadStorage } from './model.mjs';

const STORAGE_KEY = 'elaia.progression.v1';
const STEP_MS = { slow: 700, medium: 480, fast: 320 };
const STEPS = { 3: [0, 1, 2, 1], 4: [0, 1, 2, 3] };
const QUALITIES = { '': 'Any', minor: 'Minor', major: 'Major', open: 'Open' };
const LENGTHS = [2, 3, 4], SIZES = [3, 4], REMEMBERED = 40, SWAPS = 4;
const $ = id => document.getElementById(id);

export class ProgressionPanel {
  /** @param {object} app the player: layout, audio boot, scheduling and note labels */
  constructor(app) {
    this.app = app;
    this.wish = { mood: 'melancholic', length: 4, size: 3, speed: 'medium', qualities: ['', '', '', ''] };
    this.ids = []; this.past = []; this.recent = [];
    this.looping = false; this.active = null; this.selected = null;
    this.restore(); this.bind();
  }

  restore() {
    try {
      const { wish = {}, ids = [] } = loadStorage(localStorage, STORAGE_KEY, {}) || {};
      if (wish.mood in MOODS) this.wish.mood = wish.mood;
      if (LENGTHS.includes(wish.length)) this.wish.length = wish.length;
      if (SIZES.includes(wish.size)) this.wish.size = wish.size;
      if (wish.speed in STEP_MS) this.wish.speed = wish.speed;
      if (Array.isArray(wish.qualities)) this.wish.qualities = this.wish.qualities.map((_, i) => (wish.qualities[i] in QUALITIES ? wish.qualities[i] : ''));
      if (Array.isArray(ids)) this.ids = ids.filter(id => typeof id === 'string');
    } catch { /* A blocked or damaged store only loses the last idea. */ }
  }

  remember() { this.app.writeStorage(STORAGE_KEY, { wish: this.wish, ids: this.ids }); }

  bind() {
    const choose = (attr, apply) => document.querySelectorAll(`[data-${attr}]`).forEach(button => {
      button.onclick = () => { apply(button.dataset[attr]); };
    });
    choose('mood', mood => { this.wish.mood = mood; this.newIdea(); });
    choose('chords', length => { this.wish.length = +length; this.newIdea(); });
    choose('voices', size => { this.wish.size = +size; this.refresh(); });
    choose('speed', speed => { this.wish.speed = speed; this.remember(); this.render(); });
    $('progression-new').onclick = () => this.newIdea();
    $('progression-back').onclick = () => this.back();
    $('progression-play').onclick = () => (this.looping ? this.app.damp() : this.start());
  }

  get notes() { return this.app.layout.fields.filter(f => f.midi !== null); }
  name(chord) { return chordName(chord, this.app.flats); }

  /** Rebuild the chords for the current instrument; a loop it cannot play is replaced. */
  sync() {
    this.palette = this.notes.length ? chordPalette(this.notes, this.wish.size) : [];
    this.home = this.palette.length ? findHome(this.palette, this.notes, this.wish.mood) : null;
    this.chords = this.ids.map(id => this.palette.find(c => c.id === id));
    if (this.chords.length !== this.wish.length || this.chords.includes(undefined)) {
      let idea = pickProgression(this.ideas(), this.recent);
      if (!idea) { this.wish.qualities.fill(''); idea = pickProgression(this.ideas(), this.recent); }
      this.chords = idea?.chords || []; this.past = []; this.selected = null;
      this.ids = this.chords.map(c => c.id);
    }
    this.shapes = this.chords.length ? voiceSequence(this.chords, this.notes) : [];
    this.shown = { ids: this.ids, wish: { ...this.wish, qualities: [...this.wish.qualities] } };
    this.render();
  }

  ideas() { return findProgressions(this.notes, this.wish); }

  /** Offer another loop; false when the minor and major choices rule out every one. */
  newIdea() {
    const idea = pickProgression(this.ideas(), [...this.recent, signatureOf(this.chords)]);
    if (!idea) {
      this.app.toast('No loop fits those minor and major choices on this instrument. Set one back to Any.');
      this.remember(); this.render(); return false;
    }
    this.recent = [...this.recent, signatureOf(idea.chords)].slice(-REMEMBERED);
    this.selected = null;
    this.change(idea.chords.map(c => c.id));
    return true;
  }

  /** Put a new sequence in place, keeping the music going if it was playing. */
  change(ids, { undoable = true } = {}) {
    if (undoable && this.ids.length) this.past = [...this.past, this.shown].slice(-REMEMBERED);
    this.ids = ids; this.refresh();
  }

  refresh() {
    const wasLooping = this.looping;
    if (wasLooping) this.app.cancelStrum();
    this.sync(); this.remember();
    if (wasLooping) this.start();
  }

  back() {
    const previous = this.past.pop();
    if (!previous) return;
    this.wish = { ...previous.wish, qualities: [...previous.wish.qualities], speed: this.wish.speed };
    this.selected = null; this.change(previous.ids, { undoable: false });
  }

  setQuality(index, quality) {
    this.wish.qualities[index] = quality;
    if (!quality || this.chords[index].quality === quality) { this.remember(); this.render(); return; }
    const [best] = replacementsFor(this.chords, index, this.notes, this.wish, quality);
    if (best) this.swap(index, best.id);
    else if (!this.newIdea()) { this.wish.qualities[index] = ''; this.remember(); this.render(); }
  }

  swap(index, id) {
    const ids = [...this.ids]; ids[index] = id;
    this.change(ids);
    if (!this.looping) this.audition(index);
  }

  /** Hear one chord and keep its notes marked on the instrument. */
  async audition(index) {
    this.selected = index; this.render();
    if (!this.looping) await this.app.playNotes(this.shapes[index]);
  }

  async start() {
    const app = this.app;
    if (!this.chords.length) return;
    if (app.demo) app.audio.damp();
    app.cancelStrum();
    const generation = app.playGeneration;
    this.looping = true; this.render();
    if (!await app.boot()) { if (generation === app.playGeneration) this.stopped(); return; }
    await Promise.all(this.shapes.flat().map(note => app.audio.prepare(note.id)));
    if (generation === app.playGeneration) this.bar(0, generation);
  }

  bar(index, generation) {
    const notes = this.shapes[index], step = STEP_MS[this.wish.speed], order = STEPS[notes.length];
    this.active = index; this.app.focus(notes.map(n => n.id)); this.render();
    order.forEach((voice, beat) => this.app.schedule(
      () => this.app.play(notes[voice].id, beat ? 0.46 : 0.6, 0.14, { automatic: true }), beat * step, generation));
    this.app.schedule(() => this.bar((index + 1) % this.chords.length, generation), order.length * step, generation);
  }

  /** Called by the player whenever its scheduled notes are cancelled. */
  stopped() {
    if (!this.looping && this.active === null) return;
    this.looping = false; this.active = null; this.render();
  }

  render() {
    const { mood, length, size, speed } = this.wish;
    for (const [attr, value] of Object.entries({ mood, chords: length, voices: size, speed })) {
      document.querySelectorAll(`[data-${attr}]`).forEach(button => {
        const active = button.dataset[attr] === String(value);
        button.classList.toggle('active', active); button.setAttribute('aria-pressed', String(active));
      });
    }
    const playable = this.chords.length > 0;
    $('progression-empty').hidden = playable; $('progression-result').hidden = !playable;
    $('progression-back').disabled = !this.past.length;
    $('progression-play').classList.toggle('active', this.looping);
    $('progression-play-label').textContent = this.looping ? 'Stop' : 'Play loop';
    if (!playable) return;
    this.renderSlots(); this.renderDetail();
    const song = familiarSong(this.chords, this.home);
    $('progression-story').textContent = describeProgression(this.chords, this.home, c => this.name(c))
      + (song ? ` Same shape as ${song}.` : '');
    $('progression-legend').hidden = !this.shapes.flat().some(n => n.side === 'bottom');
  }

  renderSlots() {
    const container = $('progression-slots');
    container.style.setProperty('--chords', this.chords.length);
    // Reuse the cards so focus and an open menu survive every beat.
    while (container.children.length > this.chords.length) container.lastChild.remove();
    while (container.children.length < this.chords.length) container.append(this.createSlot(container.children.length));
    [...container.children].forEach((slot, i) => this.renderSlot(slot, i));
  }

  createSlot(index) {
    const slot = document.createElement('div'); slot.className = 'progression-slot';
    const button = document.createElement('button'); button.className = 'progression-chord';
    button.onclick = () => this.audition(index);
    const select = document.createElement('select');
    select.setAttribute('aria-label', `Chord ${index + 1}: minor or major`);
    for (const [value, label] of Object.entries(QUALITIES)) select.append(new Option(label, value));
    select.onchange = () => this.setQuality(index, select.value);
    slot.append(button, select);
    return slot;
  }

  renderSlot(slot, index) {
    const [button, select] = slot.children, chord = this.chords[index], notes = this.shapes[index];
    const label = `${chordFullName(chord, this.app.flats)}: ${notes.map(n => this.app.note(n.midi)).join(', ')}`;
    if (button.getAttribute('aria-label') !== `Play ${label}`) {
      button.setAttribute('aria-label', `Play ${label}`); button.title = label;
      const line = (tag, className, text) => Object.assign(document.createElement(tag), { className, textContent: text });
      button.replaceChildren(line('b', '', this.name(chord)), line('span', 'progression-quality', chord.quality),
        ...notes.map(n => line('span', `progression-note ${n.side}`, this.app.note(n.midi))));
    }
    button.classList.toggle('long', this.name(chord).length > 4);
    button.classList.toggle('sounding', this.active === index);
    button.classList.toggle('selected', this.selected === index);
    for (const option of select.options) option.disabled = !!option.value && !this.palette.some(c => c.quality === option.value);
    if (select.value !== this.wish.qualities[index]) select.value = this.wish.qualities[index];
  }

  renderDetail() {
    const index = this.selected, detail = $('progression-swaps');
    $('progression-hint').textContent = index === null
      ? 'Tap a chord to hear or swap it, or pick minor or major under it.'
      : `Instead of ${chordFullName(this.chords[index], this.app.flats)}, try:`;
    const options = index === null ? [] : replacementsFor(this.chords, index, this.notes, this.wish).slice(0, SWAPS);
    const key = `${index} ${this.app.flats} ${options.map(c => c.id + c.type.sym).join(' ')}`;
    if (detail.dataset.key === key) return;
    detail.dataset.key = key;
    detail.replaceChildren(...options.map(chord => {
      const button = document.createElement('button'); button.className = 'chord-chip';
      button.textContent = this.name(chord);
      button.setAttribute('aria-label', `Use ${chordFullName(chord, this.app.flats)} instead`);
      button.onclick = () => this.swap(index, chord.id);
      return button;
    }));
  }
}
