/* Decorations as drawings on the flat shell: a circle of radius 1 around the
 * centre, seen from above. The renderer turns the drawn area into engraved
 * lines, hammer marks or two-tone notes; the picker shows the same drawings. */
const TAU = Math.PI * 2;
const RIM = 0.965;          // Decorations end just inside the rolled edge.
const GAP = 0.013;          // Untouched steel left around every note.
// A few simple notes and a broad pen, for pictures the size of a button.
const SMALL = { pen: 6, fields: [{ x: 0, z: 0, size: 0.3, aspect: 1, angle: 0 }] };
const SMALL_NOTES = Array.from({ length: 6 }, (_, i) => ({ x: Math.cos(i / 6 * TAU) * 0.66, z: Math.sin(i / 6 * TAU) * 0.66, size: 0.17, aspect: 1, angle: 0 }));
const polar = (r, a) => [Math.cos(a) * r, Math.sin(a) * r];

/** Radius of a note's outline in this direction, on the flat shell. */
export function outlineRadius(field, angle) {
  const { contour, size, aspect = 0.82 } = field, at = angle - field.angle;
  if (!contour) return size / Math.hypot(Math.cos(at) / aspect, Math.sin(at));
  const place = ((at / TAU) % 1 + 1) % 1 * contour.length, i = Math.floor(place), t = place - i;
  return size * (contour[i % contour.length] * (1 - t) + contour[(i + 1) % contour.length] * t);
}

/** Whether a point lies on a note, or closer to it than `margin`. */
const touches = (field, x, z, margin) => Math.hypot(x - field.x, z - field.z)
  < outlineRadius(field, Math.atan2(z - field.z, x - field.x)) + margin;

function outline(ctx, field, grow = 0) {
  ctx.beginPath();
  for (let i = 0; i < 120; i++) {
    const angle = i / 120 * TAU, r = outlineRadius(field, angle) + grow;
    ctx.lineTo(field.x + Math.cos(angle) * r, field.z + Math.sin(angle) * r);
  }
  ctx.closePath();
}

function circle(ctx, x, z, r) { ctx.beginPath(); ctx.arc(x, z, r, 0, TAU); }
function ring(ctx, r, width) { ctx.lineWidth = width; circle(ctx, 0, 0, r); ctx.stroke(); }
function dot(ctx, x, z, r) { circle(ctx, x, z, r); ctx.fill(); }

/** Leave the notes as clean steel, framed by a fine line. */
function clearNotes(ctx, { fields, ink, clear, pen }, frame = 0.0032 * pen) {
  ctx.fillStyle = clear;
  for (const field of fields) { outline(ctx, field, GAP); ctx.fill(); }
  ctx.fillStyle = ink; ctx.lineWidth = frame;
  for (const field of fields) { outline(ctx, field, GAP); ctx.stroke(); }
}

/** Where a round design can begin: outside the ding, or outside the gu. */
function coreOf({ fields, port }) {
  const ding = fields.find(f => Math.hypot(f.x, f.z) < 0.06);
  return Math.max(port ? port + 0.03 : 0.05, ding ? ding.size * 1.02 + GAP : 0);
}

function petal(ctx, from, to, angle, half) {
  const middle = from + (to - from) * 0.55;
  ctx.beginPath(); ctx.moveTo(...polar(from, angle));
  ctx.quadraticCurveTo(...polar(middle, angle - half), ...polar(to, angle));
  ctx.quadraticCurveTo(...polar(middle, angle + half), ...polar(from, angle));
}

const DRAW = {
  plain() {},

  /** One groove from the middle to the edge, as left by a lathe. */
  spiral(ctx, { port, pen }) {
    const turns = pen > 1 ? 7 : 84, start = port ? port + 0.01 : 0, steps = 96;
    ctx.lineWidth = 0.5 * (RIM + 0.015 - start) / turns; ctx.beginPath();
    for (let i = 0; i <= turns * steps; i++) ctx.lineTo(...polar(start + (RIM + 0.015 - start) * i / (turns * steps), i / steps * TAU));
    ctx.stroke();
  },

  /** Turned lines around every note, and along the rim. */
  rings(ctx, { fields, port, clear, pen }) {
    ring(ctx, RIM, 0.0052 * pen); ring(ctx, RIM - 0.015, 0.0024 * pen);
    if (port) { ring(ctx, port + 0.018, 0.0052); ring(ctx, port + 0.033, 0.0024); }
    ctx.fillStyle = clear;
    const lines = pen > 1 ? [[0.1, 0.02], [0.03, 0.03]] : [[0.052, 0.0024], [0.039, 0.0024], [0.024, 0.0052]];
    for (const [grow, width] of lines) {
      // Clearing the inside of all notes at once joins neighbouring rings.
      ctx.lineWidth = width;
      for (const field of fields) { outline(ctx, field, grow); ctx.stroke(); }
      for (const field of fields) { outline(ctx, field, grow - width / 2); ctx.fill(); }
    }
  },

  mandala(ctx, scene) {
    const { pen, fields, ink, clear } = scene, core = coreOf(scene), room = RIM - core, at = share => core + room * share;
    if (pen === 1) ring(ctx, at(0.02), 0.0034);
    // Overlapping petals: the outer layers first, each one hiding what is behind.
    const layers = pen > 1 ? [[0.3, 1, 12, 0.5], [0, 0.62, 12, 0]]
      : [[0.5, 0.97, 32, 0.5], [0.3, 0.73, 32, 0], [0.13, 0.5, 16, 0.5], [0.02, 0.3, 16, 0]];
    for (const [from, to, count, shift] of layers) {
      for (let i = 0; i < count; i++) {
        const angle = (i + shift) / count * TAU, half = TAU / count * 0.92;
        ctx.fillStyle = clear; ctx.lineWidth = 0.0036 * pen;
        petal(ctx, at(from), at(to), angle, half); ctx.fill(); ctx.stroke();
        if (pen > 1) continue;
        ctx.lineWidth = 0.0022;
        petal(ctx, at(from + (to - from) * 0.16), at(from + (to - from) * 0.8), angle, half * 0.6); ctx.stroke();
        ctx.fillStyle = ink;
        dot(ctx, ...polar(at(from + (to - from) * 0.5), angle), 0.0052);
      }
    }
    ctx.fillStyle = ink;
    for (let i = 0; i < 96 && pen === 1; i++) {
      const [x, z] = polar(RIM - 0.008, i / 96 * TAU);
      if (fields.every(field => !touches(field, x, z, GAP + 0.01))) dot(ctx, x, z, 0.0046);
    }
    clearNotes(ctx, scene);
  },

  /** Dot painting: rows of dots follow the notes and the rim. */
  dots(ctx, { fields, port, ink, pen }) {
    ctx.fillStyle = ink;
    if (pen > 1) {
      for (const [r, size, count] of [[0.4, 0.05, 20], [0.55, 0.042, 28], [0.69, 0.034, 36], [0.81, 0.028, 44], [0.92, 0.024, 52]]) {
        for (let i = 0; i < count; i++) dot(ctx, ...polar(r, i / count * TAU), size);
      }
      return;
    }
    const placed = [], free = (x, z, r) => Math.hypot(x, z) < RIM + 0.004 && Math.hypot(x, z) > port + 0.012
      && placed.every(p => Math.hypot(p[0] - x, p[1] - z) > (p[2] + r) * 1.12);
    const put = (x, z, r) => { if (free(x, z, r)) { placed.push([x, z, r]); dot(ctx, x, z, r); } };
    for (const [grow, r, spacing] of [[0.024, 0.0088, 0.0235], [0.046, 0.0062, 0.0205], [0.063, 0.0042, 0.018], [0.077, 0.003, 0.0165]]) {
      for (const field of fields) {
        const length = Array.from({ length: 60 }, (_, i) => outlineRadius(field, i / 60 * TAU) + grow).reduce((a, b) => a + b) / 60 * TAU;
        const count = Math.round(length / spacing);
        for (let i = 0; i < count; i++) {
          const angle = i / count * TAU, distance = outlineRadius(field, angle) + grow;
          const x = field.x + Math.cos(angle) * distance, z = field.z + Math.sin(angle) * distance;
          if (fields.every(other => other === field || !touches(other, x, z, r + 0.012))) put(x, z, r);
        }
      }
    }
    for (const [distance, r, count] of [[RIM - 0.006, 0.007, 168], [RIM - 0.026, 0.0042, 168], ...(port ? [[port + 0.028, 0.007, 42], [port + 0.048, 0.0042, 42]] : [])]) {
      for (let i = 0; i < count; i++) {
        const [x, z] = polar(distance, i / count * TAU);
        if (fields.every(field => !touches(field, x, z, r + 0.012))) put(x, z, r);
      }
    }
  },

  /** Equal circles through each other's centres. */
  flower(ctx, scene) {
    const r = scene.pen > 1 ? 0.32 : 0.155, steps = Math.ceil(1.2 / r);
    ctx.save(); circle(ctx, 0, 0, RIM); ctx.clip(); ctx.lineWidth = 0.0036 * scene.pen;
    for (let i = -steps; i <= steps; i++) for (let j = -steps; j <= steps; j++) {
      const x = (i + j / 2) * r, z = j * r * Math.sqrt(3) / 2;
      if (Math.hypot(x, z) < RIM + r) { circle(ctx, x, z, r); ctx.stroke(); }
    }
    ctx.restore();
    ring(ctx, RIM, 0.0046 * scene.pen); clearNotes(ctx, scene);
  },

  /** Rays that narrow towards the rim, alternately long and short. */
  rays(ctx, scene) {
    const core = coreOf(scene) + 0.012, count = scene.pen > 1 ? 24 : 72;
    for (let i = 0; i < count; i++) {
      const angle = i / count * TAU, end = i % 2 ? core + (RIM - core) * 0.66 : RIM - 0.012, half = 0.76 / count;
      ctx.beginPath(); ctx.moveTo(...polar(core, angle - half)); ctx.lineTo(...polar(end, angle));
      ctx.lineTo(...polar(core, angle + half)); ctx.closePath(); ctx.fill();
    }
    ring(ctx, core - 0.01, 0.0034); ring(ctx, RIM, 0.0046 * scene.pen); clearNotes(ctx, scene);
  },

  /** The area that carries hammer marks, fading out towards notes and edges. */
  hammered(ctx, scene) {
    const { fields, port, ink, clear, pen } = scene;
    if (pen > 1) { // The marks themselves, since a button shows no relief.
      ctx.lineWidth = 0.02;
      for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) {
        const x = (i + (j & 1) / 2) * 0.2, z = j * 0.175;
        if (Math.hypot(x, z) < 0.9) { circle(ctx, x, z, 0.075); ctx.stroke(); }
      }
      clearNotes(ctx, scene); return;
    }
    const steps = 10, fade = 0.036;
    ctx.fillStyle = ink; circle(ctx, 0, 0, RIM); ctx.fill();
    ctx.strokeStyle = ctx.fillStyle = clear;
    // Every narrower layer covers more of what is left.
    for (let i = 1; i <= steps; i++) {
      const left = fade * (1 - i / steps);
      ctx.globalAlpha = i === steps ? 1 : 0.3;
      ctx.lineWidth = left * 2 + 0.002; circle(ctx, 0, 0, RIM); ctx.stroke();
      if (port) { circle(ctx, 0, 0, port + 0.01 + left); ctx.fill(); }
      for (const field of fields) { outline(ctx, field, 0.004 + left); ctx.fill(); }
    }
  },

  notes(ctx, { fields }) { for (const field of fields) { outline(ctx, field, 0.002); ctx.fill(); } },
};

/**
 * Draw one shell's decoration.
 * @param {CanvasRenderingContext2D} ctx scaled so that the shell has radius 1 around the origin
 * @param {string} pattern an id from PATTERNS
 * @param {{fields: object[], port?: number, ink?: string, clear?: string}} scene
 *   fields: notes of this shell, as prepared by HandpanSurface; port: radius of
 *   the sound hole, 0 without one; ink and clear: colours of drawn and untouched steel
 */
export function drawDecoration(ctx, pattern, { fields, port = 0, ink = '#fff', clear = '#000', pen = 1 }) {
  ctx.strokeStyle = ctx.fillStyle = ink; ctx.lineJoin = 'round';
  DRAW[pattern]?.(ctx, { fields, port, ink, clear, pen });
}

/** Draw a simplified example of a decoration, legible at the size of a button. */
export function drawSample(ctx, pattern, { ink, clear }) {
  const fields = pattern === 'rings' || pattern === 'notes' ? [...SMALL.fields, ...SMALL_NOTES] : SMALL.fields;
  drawDecoration(ctx, pattern, { ...SMALL, fields, ink, clear });
}

/**
 * Hammer marks as a repeating picture of slopes: round dents that meet in soft ridges.
 * @param {number} size pixels per side
 * @param {number} cells dents per side; an even number, so that the rows repeat
 * @returns {Uint8Array} RGBA; red and green are the slope along x and z, 128 is flat
 */
export function hammerMarks(size, cells = 8) {
  // A fixed recipe instead of chance: the same instrument always looks the same.
  const scatter = (i, j, k) => { const v = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return v - Math.floor(v) - 0.5; };
  const bytes = new Uint8Array(size * size * 4), wrap = v => (v % cells + cells) % cells;
  for (let row = 0; row < size; row++) for (let col = 0; col < size; col++) {
    const x = col / size * cells, z = row / size * cells, i = Math.floor(x), j = Math.floor(z);
    let total = 0, dx = 0, dz = 0;
    for (let b = j - 1; b <= j + 1; b++) for (let a = i - 2; a <= i + 1; a++) {
      const p = wrap(a), q = wrap(b), u = x - (a + (q % 2) / 2 + scatter(p, q, 1) * 0.55), v = z - (b + scatter(p, q, 2) * 0.55);
      const weight = Math.exp(-9 * (u * u + v * v));
      total += weight; dx += u * weight; dz += v * weight;
    }
    const at = (row * size + col) * 4;
    bytes[at] = Math.round(128 + 127 * Math.max(-1, Math.min(1, dx / total)));
    bytes[at + 1] = Math.round(128 + 127 * Math.max(-1, Math.min(1, dz / total)));
    bytes[at + 3] = 255;
  }
  return bytes;
}
