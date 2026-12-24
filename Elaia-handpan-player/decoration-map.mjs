/* Decorations on the graphics card: both shells' drawings in one texture, the
 * top shell above the bottom one, plus the repeating hammer marks. */
import { drawDecoration, hammerMarks } from './decorations.mjs';

const MARKS = 512; // Pixels per side of the hammer marks.

export class DecorationMap {
  /** @param {WebGLRenderingContext} gl */
  constructor(gl) {
    this.gl = gl; this.key = ''; this.size = 0;
    this.sharp = gl.getExtension('EXT_texture_filter_anisotropic');
    this.texture = this.create(1, 1, new Uint8Array(1), gl.LUMINANCE);
    this.marks = this.create(1, 1, new Uint8Array([128, 128, 0, 255]), gl.RGBA);
  }

  /**
   * Redraw when the pattern, the notes or the wanted size changed.
   * @param {{id: string, mode: number}} pattern
   * @param {string} geometry identifies the notes and their places
   * @param {import('./surface.mjs').HandpanSurface} surface
   * @param {number} size pixels per side of each shell, a power of two
   */
  sync(pattern, geometry, surface, size) {
    const key = pattern.mode ? `${pattern.id}/${size}/${geometry}` : '';
    if (key === this.key) return;
    this.key = key;
    if (!pattern.mode) { this.resize(1); return; } // A plain shell keeps no memory for it.
    if (pattern.mode === 3 && !this.marked) this.mark();
    this.resize(size);
    const { gl } = this, canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d', { alpha: false });
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.texture);
    for (const side of ['top', 'bottom']) {
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, size, size);
      ctx.setTransform(size / 2, 0, 0, size / 2, size / 2, size / 2);
      drawDecoration(ctx, pattern.id, { fields: surface.fields.filter(f => f.side === side), port: side === 'bottom' ? surface.port : 0 });
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, side === 'bottom' ? size : 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, canvas);
    }
    canvas.width = canvas.height = 0; // Frees the drawing at once; browsers may keep it for long.
    gl.generateMipmap(gl.TEXTURE_2D); gl.activeTexture(gl.TEXTURE0);
  }

  /** Make both pictures available to a program's samplers. */
  bind(decoration, marks) {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.texture); gl.uniform1i(decoration, 2);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, this.marks); gl.uniform1i(marks, 3);
    gl.activeTexture(gl.TEXTURE0);
  }

  resize(size) {
    if (size === this.size) return;
    this.size = size; this.gl.deleteTexture(this.texture);
    this.texture = this.create(size, size === 1 ? 1 : size * 2, size === 1 ? new Uint8Array(1) : null, this.gl.LUMINANCE);
  }

  mark() {
    this.gl.deleteTexture(this.marks); this.marked = true;
    this.marks = this.create(MARKS, MARKS, hammerMarks(MARKS), this.gl.RGBA, this.gl.REPEAT);
  }

  create(width, height, pixels, format, wrap = this.gl.CLAMP_TO_EDGE) {
    const { gl } = this, texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, format, width, height, 0, format, gl.UNSIGNED_BYTE, pixels);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, wrap], [gl.TEXTURE_WRAP_T, wrap]]) gl.texParameteri(gl.TEXTURE_2D, name, value);
    // Keeps lines crisp where the shell curves away from the viewer.
    if (this.sharp) gl.texParameterf(gl.TEXTURE_2D, this.sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    gl.generateMipmap(gl.TEXTURE_2D); gl.activeTexture(gl.TEXTURE0);
    return texture;
  }
}
