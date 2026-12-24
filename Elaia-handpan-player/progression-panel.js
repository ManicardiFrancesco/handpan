/* The Progressions tab: pick a feeling, get a loop, hear it, change it. */
import {
  MOODS, chordPalette, findHome, findProgressions, pickProgression, replacementsFor, resolveChord,
  describeProgression, familiarSong, signatureOf,
} from './progressions.mjs';
import { chordShapes, voiceSequence } from './voicings.mjs';
import { RHYTHMS, DEFAULT_RHYTHM, SPEEDS, rhythmSteps } from './rhythms.mjs';
import { chordName, chordFullName } from './spelling.mjs';
import { loadStorage } from './model.mjs';

const STORAGE_KEY = 'elaia.progression.v1';
const QUALITIES = { '': 'Any', minor: 'Minor', major: 'Major', open: 'Open' };
const LENGTHS = [2, 3, 4], REMEMBERED = 40, SWAPS = 4;
const LATE_MS = 400; // Later than this, pick the beat up again instead of rushing after it.
const $ = id => document.getElementById(id);

export class ProgressionPanel {
  /** @param {object} app the player: layout, audio boot, scheduling and note labels */
  constructor(app) {
    this.app = app;
    this.wish = { mood: 'melancholic', length: 4, speed: 'medium', rhythm: DEFAULT_RHYTHM, qualities: ['', '', '', ''] };
    this.ids = []; this.basses = []; this.past = []; this.recent = [];
    this.looping = false; this.active = null; this.selected = null;
    this.restore(); this.bind();
  }

  restore() {
    try {
      const { wish = {}, ids = [], basses = [] } = loadStorage(localStorage, STORAGE_KEY, {}) || {};
      if (wish.mood in MOODS) this.wish.mood = wish.mood;
      if (LENGTHS.includes(wish.length)) this.wish.length = wish.length;
      if (Object.hasOwn(SPEEDS, wish.speed)) this.wish.speed = wish.speed;
      if (Object.hasOwn(RHYTHMS, wish.rhythm)) this.wish.rhythm = wish.rhythm;
      if (Array.isArray(wish.qualities)) this.wish.qualities = this.wish.qualities.map((_, i) => (wish.qualities[i] in QUALITIES ? wish.qualities[i] : ''));
      if (Array.isArray(ids)) this.ids = ids.filter(id => typeof id === 'string');
      if (Array.isArray(basses)) this.basses = basses;
    } catch { /* A blocked or damaged store only loses the last idea. */ }
  }

  remember() { this.app.writeStorage(STORAGE_KEY, { wish: this.wish, ids: this.ids, basses: this.basses }); }

  bind() {
    const choose = (attr, apply) => document.querySelectorAll(`[data-${attr}]`).forEach(button => {
      button.onclick = () => { apply(button.dataset[attr]); };
    });
    choose('mood', mood => { this.wish.mood = mood; this.newIdea(); });
    choose('chords', length => { this.wish.length = +length; this.newIdea(); });
    choose('speed', speed => { this.wish.speed = speed; this.keepTime(); });
    choose('rhythm', rhythm => { this.wish.rhythm = rhythm; this.keepTime(); });
    $('progression-new').onclick = () => this.newIdea();
    $('progression-back').onclick = () => this.back();
    $('progression-play').onclick = () => (this.looping ? this.app.damp() : this.start());
  }

  get notes() { return this.app.harmony.fields; }
  name(chord) { return chordName(chord, this.app.flats); }
  /** What a search needs to know: the wishes for this loop and the kind of chords. */
  get request() { return { ...this.wish, ...this.app.harmony.choice }; }
  lowsIn(notes) { const { lowNotes } = this.app.harmony; return notes.filter(n => lowNotes.includes(n.midi)); }

  /** A new rhythm or speed starts with the chord that is sounding. */
  keepTime() {
    this.remember(); this.render();
    if (!this.looping) return;
    const from = this.active ?? 0;
    this.app.cancelStrum(); this.start(from);
  }

  /** Rebuild the chords for the current instrument; a loop it cannot play is replaced. */
  sync() {
    const { choice } = this.app.harmony;
    this.palette = this.notes.length ? chordPalette(this.notes, choice) : [];
    this.home = this.palette.length ? findHome(this.palette, this.notes, this.wish.mood) : null;
    this.chords = this.ids.map(id => resolveChord(id, this.palette));
    if (this.chords.length !== this.wish.length || this.chords.includes(undefined)) {
      let idea = pickProgression(this.ideas(), this.recent);
      if (!idea) { this.wish.qualities.fill(''); idea = pickProgression(this.ideas(), this.recent); }
      this.chords = idea?.chords || []; this.past = []; this.selected = null; this.basses = [];
    }
    if (this.chords.length) this.ids = this.chords.map(c => c.id);
    this.shapes = this.chords.length ? voiceSequence(this.chords, this.notes, choice.level, this.basses) : [];
    this.shown = { ids: this.ids, basses: this.basses, choice, wish: { ...this.wish, qualities: [...this.wish.qualities] } };
    this.render();
  }

  ideas() { return findProgressions(this.notes, this.request); }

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
  change(ids, { undoable = true, basses = [] } = {}) {
    if (undoable && this.ids.length) this.past = [...this.past, this.shown].slice(-REMEMBERED);
    this.ids = ids; this.basses = basses; this.refresh();
  }

  refresh() {
    const wasLooping = this.looping;
    if (wasLooping) this.app.cancelStrum();
    this.sync(); this.remember();
    if (wasLooping) this.start();
  }

  /** Keep the loop when the kind of chords changes; one that no longer fits can be brought back. */
  follow() {
    const { shown, past, ids } = this;
    this.refresh();
    const kept = this.ids.length === ids.length && ids.every((id, i) => resolveChord(id, this.palette)?.id === this.ids[i]);
    this.past = kept || !ids.length ? past : [...past, shown].slice(-REMEMBERED);
    this.render();
  }

  back() {
    const previous = this.past.pop();
    if (!previous) return;
    this.wish = { ...previous.wish, qualities: [...previous.wish.qualities], speed: this.wish.speed, rhythm: this.wish.rhythm };
    this.app.harmony.adopt(previous.choice);
    this.selected = null; this.change(previous.ids, { undoable: false, basses: previous.basses });
  }

  setQuality(index, quality) {
    this.wish.qualities[index] = quality;
    if (!quality || this.chords[index].quality === quality) { this.remember(); this.render(); return; }
    const { others: [best] } = replacementsFor(this.chords, index, this.notes, this.request, quality);
    if (best) this.swap(index, best.id);
    else if (!this.newIdea()) { this.wish.qualities[index] = ''; this.remember(); this.render(); }
  }

  swap(index, id) {
    this.change(this.ids.with(index, id), { basses: this.ids.map((_, i) => (i === index ? null : this.basses[i] ?? null)) });
    if (!this.looping) this.audition(index);
  }

  /** Stand one chord on another of its low notes. */
  setBass(index, midi) {
    this.change(this.ids, { basses: this.ids.map((_, i) => (i === index ? midi : this.basses[i] ?? null)) });
    if (!this.looping) this.audition(index);
  }

  /** Hear one chord and keep its notes marked on the instrument. */
  async audition(index) {
    this.selected = index; this.render();
    if (!this.looping) await this.app.playNotes(this.shapes[index]);
  }

  async start(from = 0) {
    const app = this.app;
    if (!this.chords.length) return;
    if (app.demo) app.audio.damp();
    app.cancelStrum();
    const generation = app.playGeneration;
    this.looping = true; this.render();
    if (!await app.boot()) { if (generation === app.playGeneration) this.stopped(); return; }
    await Promise.all(this.shapes.flat().map(note => app.audio.prepare(note.id)));
    if (generation === app.playGeneration) this.bar(from, generation);
  }

  /** Play one chord in the chosen rhythm, then the next, on a clock that does not drift. */
  bar(index, generation, at = performance.now()) {
    const { app } = this, now = performance.now();
    if (now - at > LATE_MS) at = now;
    const notes = this.shapes[index], stepMs = RHYTHMS[this.wish.rhythm].stepMs * SPEEDS[this.wish.speed];
    const steps = rhythmSteps(this.wish.rhythm, notes, { lows: this.lowsIn(notes).length, last: index === this.chords.length - 1 });
    this.active = index; app.focus(notes.map(n => n.id)); this.render();
    steps.forEach(({ hits }, i) => app.schedule(() => {
      this.markStep(i);
      for (const { note, velocity } of hits) {
        const touch = velocity * (0.94 + Math.random() * 0.12); // Hands are never perfectly even.
        if (note) app.play(note.id, touch, 0.14, { automatic: true });
        else app.audio.tak(touch, i % 2 ? 0.4 : -0.4);
      }
    }, at + i * stepMs - now, generation));
    const next = at + steps.length * stepMs;
    app.schedule(() => this.bar((index + 1) % this.chords.length, generation, next), next - now, generation);
  }

  /** Called by the player whenever its scheduled notes are cancelled. */
  stopped() {
    if (!this.looping && this.active === null) return;
    this.looping = false; this.active = null; this.render();
  }

  render() {
    const { mood, length, speed, rhythm } = this.wish;
    for (const [attr, value] of Object.entries({ mood, chords: length, speed, rhythm })) {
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
    if (!playable) { this.explainEmpty(); return; }
    this.renderSlots(); this.renderDetail(); this.renderRhythm();
    const song = familiarSong(this.chords, this.home);
    $('progression-story').textContent = describeProgression(this.chords, this.home, c => this.name(c))
      + (song ? ` Same shape as ${song}.` : '');
    $('progression-legend').hidden = !this.shapes.flat().some(n => n.side === 'bottom');
  }

  explainEmpty() {
    const { harmony } = this.app, wish = { ...this.wish, qualities: [] };
    const works = choice => findProgressions(harmony.within(choice), { ...wish, ...choice }).length > 0;
    $('progression-empty').replaceChildren(...harmony.explainEmpty(works, 'progressions'));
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
    const [button, select] = slot.children, chord = this.chords[index], notes = this.shapes[index], lows = this.lowsIn(notes);
    const label = `${chordFullName(chord, this.app.flats)}: ${notes.map(n => this.app.note(n.midi)).join(', ')}`;
    if (button.getAttribute('aria-label') !== `Play ${label}`) {
      button.setAttribute('aria-label', `Play ${label}`); button.title = label;
      const line = (tag, className, text) => Object.assign(document.createElement(tag), { className, textContent: text });
      button.replaceChildren(line('b', '', this.name(chord)), line('span', 'progression-quality', chord.quality),
        ...[...notes].reverse().map(n => line('span', `progression-note ${n.side}${lows.includes(n) ? ' low' : ''}`, this.app.note(n.midi))));
    }
    button.classList.toggle('long', this.name(chord).length > 4);
    button.classList.toggle('sounding', this.active === index);
    button.classList.toggle('selected', this.selected === index);
    for (const option of select.options) option.disabled = !!option.value && !this.palette.some(c => c.quality === option.value);
    if (select.value !== this.wish.qualities[index]) select.value = this.wish.qualities[index];
  }

  /** The rhythm as a row of dots: low notes, higher notes, slaps, and touches. */
  renderRhythm() {
    const { rhythm } = this.wish, index = this.active ?? 0, notes = this.shapes[index], container = $('rhythm-steps');
    const lows = this.lowsIn(notes).length, last = this.active === this.chords.length - 1;
    $('rhythm-hint').textContent = RHYTHMS[rhythm].hint;
    const key = `${rhythm} ${notes.length} ${lows} ${last}`;
    if (container.dataset.key !== key) {
      container.dataset.key = key;
      const steps = rhythmSteps(rhythm, notes, { lows, last });
      container.replaceChildren(...steps.map(({ group, hits }, i) => {
        const dot = document.createElement('i');
        dot.className = `${hits[0]?.kind || 'rest'}${i && steps[i - 1].group !== group ? ' group' : ''}`;
        return dot;
      }));
    }
    if (this.active === null) this.markStep(-1);
  }

  markStep(index) { [...$('rhythm-steps').children].forEach((dot, i) => dot.classList.toggle('now', i === index)); }

  renderDetail() {
    const index = this.selected, detail = $('progression-swaps'), options = index === null ? [] : this.swapsFor(index);
    const name = index === null ? '' : chordFullName(this.chords[index], this.app.flats);
    $('progression-hint').textContent = index === null ? 'Tap a chord to hear or swap it, or pick minor or major under it.'
      : options.length ? `Instead of ${name}, try:` : `${name} is the only chord of this kind that fits here.`;
    this.renderBasses(index);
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

  /** A few other chords, and one more form of the same chord when there is one. */
  swapsFor(index) {
    const { others, same } = replacementsFor(this.chords, index, this.notes, this.request), form = same.slice(0, 1);
    return [...others.slice(0, SWAPS - form.length), ...form];
  }

  /** The low notes the selected chord can stand on, when there is a choice. */
  renderBasses(index) {
    const { lowNotes, choice } = this.app.harmony, chord = this.chords[index], deepest = this.shapes[index]?.[0].midi;
    const basses = chord ? chordShapes(chord, this.notes, choice.level).map(shape => shape.notes[0].midi) : [];
    const fitting = lowNotes.filter(midi => basses.includes(midi));
    const options = fitting.length > 1 ? fitting : [];
    $('progression-basses').hidden = !options.length;
    $('progression-bass-notes').replaceChildren(...options.map(midi => {
      const button = document.createElement('button'), name = this.app.note(midi);
      button.className = `low-chip ${this.notes.find(n => n.midi === midi).side}`; button.textContent = name;
      button.classList.toggle('active', midi === deepest); button.setAttribute('aria-pressed', String(midi === deepest));
      button.setAttribute('aria-label', `Stand ${this.name(chord)} on ${name}`);
      button.onclick = () => this.setBass(index, midi);
      return button;
    }));
  }
}
