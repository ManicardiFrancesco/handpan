/* Choosing how the instrument looks: colour, surface and decoration. The same
 * controls live in a panel beside the instrument and among the sound settings. */
import { COLOURS, SURFACES, PATTERNS, keepLook, lookOf, swatchOf } from './finishes.mjs';
import { drawSample } from './decorations.mjs';
import { clone } from './model.mjs';

const PREVIEW = 112; // Pixels per side of a decoration's picture.
const $ = id => document.getElementById(id);

export class FinishPicker {
  constructor(app) {
    this.app = app;
    this.fill($('finish-colours'), COLOURS, 'finish', (button, colour) => {
      button.className = 'finish-swatch'; button.style.background = swatchOf(colour);
      button.title = colour.name; button.setAttribute('aria-label', colour.name);
    });
    this.fill($('finish-surfaces'), SURFACES, 'surface', (button, surface) => { button.textContent = surface.name; });
    this.fill($('finish-patterns'), PATTERNS, 'pattern', (button, pattern) => {
      const picture = document.createElement('canvas'), name = document.createElement('span');
      picture.setAttribute('aria-hidden', 'true'); this.preview(picture, pattern.id);
      name.textContent = pattern.name; button.append(picture, name);
    });
    $('finish-btn').onclick = () => this.show($('finish-panel').hidden);
    $('finish-close').onclick = () => { this.show(false); $('finish-btn').focus(); };
    $('finish-panel').onkeydown = event => { if (event.key === 'Escape') $('finish-close').click(); };
  }

  fill(group, entries, part, decorate) {
    for (const entry of entries) {
      const button = document.createElement('button');
      button.dataset[part] = entry.id; decorate(button, entry);
      button.onclick = () => this.choose(part, entry.id);
      group.append(button);
    }
  }

  choose(part, id) {
    const { app } = this, next = clone(app.layout);
    if (lookOf(next)[part === 'finish' ? 'colour' : part].id === id) return;
    app.commit(keepLook(next, { ...next, [part]: id }), { custom: false, audio: false, geometry: false });
    app.scheduleCalibration(); // Decorations take longer to draw.
  }

  show(open) {
    $('finish-panel').hidden = !open; $('finish-btn').setAttribute('aria-expanded', String(open));
    if (!open) return;
    $('finish-close').focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'smooth' }); // On a phone the button is far below the instrument.
  }

  /** Use the settings tab while customizing, and the panel otherwise. */
  dock(advanced) {
    this.show(false);
    $(advanced ? 'tuning-finish' : 'finish-panel').append($('finish-picker'));
    this.sync();
  }

  sync() {
    const { layout } = this.app, look = lookOf(layout);
    for (const [part, { id }] of [['finish', look.colour], ['surface', look.surface], ['pattern', look.pattern]]) {
      document.querySelectorAll(`[data-${part}]`).forEach(button => {
        const active = button.dataset[part] === id;
        button.classList.toggle('active', active); button.setAttribute('aria-pressed', String(active));
      });
    }
    $('finish-sample').style.background = swatchOf(look.colour);
    $('finish-name').textContent = look.colour.name;
    $('finish-colour-name').textContent = look.colour.name;
  }

  preview(canvas, pattern) {
    canvas.width = canvas.height = PREVIEW;
    const ctx = canvas.getContext('2d'), scale = PREVIEW / 2 * 0.97, steel = '#4b4d53';
    ctx.setTransform(scale, 0, 0, scale, PREVIEW / 2, PREVIEW / 2);
    ctx.fillStyle = steel; ctx.beginPath(); ctx.arc(0, 0, 1, 0, Math.PI * 2); ctx.fill(); ctx.clip();
    drawSample(ctx, pattern, { ink: '#e8c28c', clear: steel });
  }
}
