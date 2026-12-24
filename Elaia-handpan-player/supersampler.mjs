/* Optional supersampling: draw larger than the screen, then average down.
 *
 * The browser's own antialiasing only smooths the outline. Reflections and
 * metal grain are computed once per pixel, so they shimmer and step. Drawing
 * several samples per pixel smooths them too, at a cost only a capable GPU
 * can pay: the level is chosen from measured drawing time.
 */
const LEVELS = [2, 3, 4];
const BUDGET_MS = 4;             // Leaves most of a frame free, even at 144 Hz.
const MAX_PIXELS = 24_000_000;   // About 200 MB of colour and depth.
const TRIALS = 6;                // An idle GPU needs a few frames to clock up.
const SLOW_FRAME_MS = 40;        // Below 25 frames a second, smooth motion matters more.
const SLOW_FRAMES = 20;

const VERTEX = `
attribute vec2 aCorner;
varying vec2 vUv;
void main() { vUv = aCorner * 0.5 + 0.5; gl_Position = vec4(aCorner, 0.0, 1.0); }`;

const fragment = level => `
precision highp float;
varying vec2 vUv;
uniform sampler2D uImage;
uniform vec2 uTexel;
void main() {
  // Colours are premultiplied, so averaging also blends the outline.
  vec4 sum = vec4(0.0);
  for (int y = 0; y < ${level}; y++) for (int x = 0; x < ${level}; x++)
    sum += texture2D(uImage, vUv + (vec2(float(x), float(y)) - ${((level - 1) / 2).toFixed(1)}) * uTexel);
  gl_FragColor = sum / ${(level * level).toFixed(1)};
}`;

export class Supersampler {
  /**
   * @param {WebGLRenderingContext} gl
   * @param {() => number} now milliseconds, replaceable in tests
   */
  constructor(gl, now = () => performance.now()) {
    this.gl = gl; this.now = now; this.programs = new Map();
    this.level = 1;                // Samples per side this device can afford...
    this.active = 1;               // ...and those the current canvas size allows.
    this.measuredPixels = 0; this.slowFrames = 0;
    this.limit = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
  }

  get width() { return this.gl.canvas.width; }
  get height() { return this.gl.canvas.height; }

  /** Whether this many samples per side fit the device and the memory cap. */
  allows(level) {
    return Math.max(this.width, this.height) * level <= this.limit && this.width * this.height * level ** 2 <= MAX_PIXELS;
  }

  /** Direct drawing to the large buffer, or to the canvas at level 1. */
  begin() {
    const { gl } = this;
    this.active = this.level;
    while (this.active > 1 && !this.allows(this.active)) this.active--;
    if (this.active > 1 && !this.allocate()) this.level = this.active = 1;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.active > 1 ? this.framebuffer : null);
    gl.viewport(0, 0, this.width * this.active, this.height * this.active);
  }

  /** Average the large buffer into the canvas. */
  end() {
    const { gl } = this;
    if (this.active === 1) return;
    const { program, image, texel } = this.program(this.active);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);
    gl.useProgram(program);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.uniform1i(image, 1); gl.uniform2f(texel, 1 / this.size[0], 1 / this.size[1]);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.corners);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE);
    gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0);
  }

  /** Find the highest level this device draws within the time budget. */
  calibrate(draw) {
    const pixel = new Uint8Array(4), { gl } = this;
    const time = () => {
      const from = this.now();
      draw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); // Waits for the GPU.
      return this.now() - from;
    };
    const affordable = () => Array(TRIALS).fill().some(() => time() <= BUDGET_MS);
    this.measuredPixels = this.width * this.height; this.slowFrames = 0;
    this.level = 1;
    // A slow device is recognised from one normal frame and left alone.
    let chosen = 1;
    if (time() < BUDGET_MS * 4) {
      for (const level of LEVELS) {
        if (!this.allows(level)) break;
        this.level = level;
        if (!affordable() || this.level !== level) break; // Too slow, or memory refused.
        chosen = level;
      }
    }
    this.level = chosen;
    if (chosen === 1) this.release();
  }

  /** The canvas grew well past the size that was measured. */
  get outdated() { return this.measuredPixels > 0 && this.width * this.height > this.measuredPixels * 1.5; }

  /** Step down after a run of slow frames, such as a warm or busy device. */
  observe(frameMs) {
    this.slowFrames = this.level > 1 && frameMs > SLOW_FRAME_MS && frameMs < 250 ? this.slowFrames + 1 : 0;
    if (this.slowFrames < SLOW_FRAMES) return;
    this.level--; this.slowFrames = 0;
    if (this.level === 1) this.release();
  }

  program(level) {
    if (!this.programs.has(level)) {
      const { gl } = this, program = gl.createProgram();
      for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment(level)]]) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader); gl.deleteShader(shader);
      }
      gl.bindAttribLocation(program, 0, 'aCorner'); gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
      this.programs.set(level, { program, image: gl.getUniformLocation(program, 'uImage'), texel: gl.getUniformLocation(program, 'uTexel') });
    }
    return this.programs.get(level);
  }

  /** Match the buffer to the canvas; false when the device refuses the size. */
  allocate() {
    const { gl } = this, size = [this.width * this.active, this.height * this.active];
    if (this.framebuffer && size.every((n, i) => n === this.size[i])) return true;
    this.release();
    this.size = size;
    this.corners = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.corners);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    this.texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, ...size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, name, value);
    gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0);
    this.depth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.depth);
    // Combined depth and stencil is the only 24-bit depth WebGL 1 guarantees.
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_STENCIL, ...size);
    this.framebuffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texture, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, this.depth);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) return true;
    this.release(); return false;
  }

  release() {
    const { gl } = this;
    if (!this.corners) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(this.framebuffer); gl.deleteTexture(this.texture);
    gl.deleteRenderbuffer(this.depth); gl.deleteBuffer(this.corners);
    this.framebuffer = this.texture = this.depth = this.corners = this.size = null;
  }
}
