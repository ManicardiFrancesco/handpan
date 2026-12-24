/* Optional supersampling: draw many samples per pixel, then average them.
 *
 * The browser's own antialiasing only smooths the outline. Reflections are
 * computed once per pixel, so they shimmer and step. Here the picture is drawn
 * larger than the screen, several times with tiny shifts, and averaged with a
 * soft filter. The number of samples is chosen from measured drawing time, so
 * only a capable GPU pays for it.
 *
 * Averages are taken in linear light. Averaging display values instead makes a
 * thin bright line darker wherever it straddles two pixels, which reads as a
 * dashed line however many samples are drawn.
 */
const SAMPLES = [1, 4, 9, 16, 32, 64];
const BUDGET_MS = 4;             // Leaves most of a frame free, even at 144 Hz.
const MAX_PIXELS = 36_000_000;   // About 290 MB of colour and depth.
const MAX_SCALE = 4;
const PATIENCE_MS = 100;         // An idle GPU needs a moment to clock up, and a page to finish loading.
const SLOW_FRAME_MS = 40;        // Below 25 frames a second, smooth motion matters more.
const SLOW_FRAMES = 20;
const GOLDEN = 0.618034;
const SOFTWARE = /swiftshader|llvmpipe|softpipe|basic render/i; // Drawn by the processor, without a GPU.

const VERTEX = `
attribute vec2 aCorner;
void main() { gl_Position = vec4(aCorner, 0.0, 1.0); }`;

// The square root stands in for the display's gamma curve, both ways.
const PRESENT = `
uniform vec3 uBackdrop;
vec4 present(vec4 light) {
  // The page blends the canvas over its backdrop in display values. Shape the
  // colour so an edge pixel still ends up as the average light of both.
  float open = 1.0 - light.a;
  vec3 seen = sqrt(light.rgb + open * uBackdrop * uBackdrop) - open * uBackdrop;
  // Half a step of noise hides the bands of an 8-bit gradient.
  float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  return light.a > 0.0 ? vec4(seen + noise / 255.0, light.a) : vec4(0.0);
}`;

const gather = (scale, direct) => `
precision highp float;
uniform sampler2D uImage;
uniform vec2 uTexel;
uniform vec2 uShift;
uniform float uShare;
${direct ? PRESENT : ''}
void main() {
  vec2 corner = floor(gl_FragCoord.xy) * ${scale}.0 + 0.5;
  vec4 sum = vec4(0.0);
  float total = 0.0;
  for (int y = ${-Math.ceil((scale + 1) / 2)}; y <= ${Math.ceil(scale * 1.5)}; y++)
  for (int x = ${-Math.ceil((scale + 1) / 2)}; x <= ${Math.ceil(scale * 1.5)}; x++) {
    vec2 at = vec2(float(x), float(y));
    // Distance from the pixel's centre, in pixels. The filter reaches one
    // pixel each way, so neighbours share the samples along an edge.
    vec2 d = (at + 0.5) / ${scale}.0 - 0.5 - uShift;
    vec2 w = max(vec2(0.0), 1.0 - d * d);
    float weight = w.x * w.x * w.y * w.y;
    vec4 c = texture2D(uImage, (corner + at) * uTexel);
    sum += vec4(c.rgb * c.rgb, c.a) * weight; total += weight;
  }
  ${direct ? 'gl_FragColor = present(sum / total);' : 'gl_FragColor = sum / total * uShare;'}
}`;

const SHOW = `
precision highp float;
uniform sampler2D uImage;
uniform vec2 uTexel;
${PRESENT}
void main() { gl_FragColor = present(texture2D(uImage, gl_FragCoord.xy * uTexel)); }`;

export class Supersampler {
  /**
   * @param {WebGLRenderingContext} gl
   * @param {{now?: () => number, backdrop?: number[]}} options
   *   now: milliseconds, replaceable in tests; backdrop: page colour behind the canvas, 0 to 1
   */
  constructor(gl, { now = () => performance.now(), backdrop = [0, 0, 0] } = {}) {
    this.gl = gl; this.now = now; this.backdrop = backdrop; this.programs = new Map();
    this.samples = 1;              // Per pixel: what this device was measured to afford.
    this.best = 1;                 // The most it ever afforded.
    this.plan = { scale: 1, passes: 1 }; // How the current canvas size reaches it.
    this.measuredPixels = 0; this.slowFrames = 0;
    this.limit = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    this.software = !!info && SOFTWARE.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
    // Several shifted drawings need a buffer finer than 8 bits to add up in.
    this.half = gl.getExtension('OES_texture_half_float');
    this.canAdd = !!(this.half && (gl.getExtension('EXT_color_buffer_half_float') || gl.getExtension('WEBGL_color_buffer_float')));
  }

  get width() { return this.gl.canvas.width; }
  get height() { return this.gl.canvas.height; }

  /** Whether a buffer this many times larger per side fits the device and the memory cap. */
  allows(scale) {
    return Math.max(this.width, this.height) * scale <= this.limit && this.width * this.height * scale ** 2 <= MAX_PIXELS;
  }

  /** Largest buffer that fits, repeated until the samples add up. */
  planFor(samples) {
    let scale = Math.min(MAX_SCALE, Math.floor(Math.sqrt(samples)));
    while (scale > 1 && !this.allows(scale)) scale--;
    return { scale, passes: this.canAdd ? Math.ceil(samples / scale ** 2) : 1 };
  }

  /**
   * Draw a frame with the chosen number of samples.
   * @param {(shift: number[]) => void} paint draws the scene into the bound
   *   buffer, moved by this much in clip coordinates
   */
  render(paint) {
    const { gl } = this;
    this.plan = this.planFor(this.samples);
    if (this.plan.scale * this.plan.passes > 1 && !this.allocate()) { this.samples = 1; this.plan = this.planFor(1); }
    const { scale, passes } = this.plan, sampled = scale * passes > 1;
    for (let pass = 0; pass < passes; pass++) {
      // Every pass covers different rows and columns between the samples.
      const shift = [(pass + 0.5) / passes, ((pass + 0.5) * GOLDEN) % 1].map(v => (passes > 1 ? v - 0.5 : 0) / scale);
      gl.bindFramebuffer(gl.FRAMEBUFFER, sampled ? this.scene.framebuffer : null);
      gl.viewport(0, 0, this.width * scale, this.height * scale);
      paint([shift[0] * 2 / this.width, shift[1] * 2 / this.height]);
      if (sampled) this.gather(scale, passes, pass, shift);
    }
    if (passes > 1) this.fill(this.program('show', SHOW), this.sum, null);
  }

  /** Average the large buffer into the canvas, or into the running sum. */
  gather(scale, passes, pass, shift) {
    const { gl } = this, direct = passes === 1;
    const program = this.program(`${scale} ${direct}`, gather(scale, direct));
    if (!direct && pass) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); }
    this.fill(program, this.scene, direct ? null : this.sum, () => {
      gl.uniform2fv(program.uShift, shift); gl.uniform1f(program.uShare, 1 / passes);
    });
    gl.disable(gl.BLEND);
  }

  /** Run a full-canvas program from one buffer into another, or the canvas. */
  fill(program, from, to, prepare) {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, to?.framebuffer ?? null);
    gl.viewport(0, 0, this.width, this.height);
    gl.useProgram(program.program);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, from.texture);
    gl.uniform1i(program.uImage, 1); gl.uniform2f(program.uTexel, 1 / from.size[0], 1 / from.size[1]);
    gl.uniform3fv(program.uBackdrop, this.backdrop);
    prepare?.();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.corners);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE);
    gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0);
  }

  /**
   * Find the most samples this device draws within the time budget.
   *
   * Measuring again can only raise the number. An idle GPU runs at a fraction
   * of its speed, so one slow measurement does not undo a better one; real
   * slowness shows while the picture moves, and `observe` acts on it.
   */
  calibrate(draw) {
    const pixel = new Uint8Array(4), { gl } = this;
    const time = () => {
      const from = this.now();
      draw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); // Waits for the GPU.
      return this.now() - from;
    };
    const within = budget => {
      const until = this.now() + PATIENCE_MS;
      do if (time() <= budget) return true; while (this.now() < until);
      return false;
    };
    let chosen = this.measuredPixels && !this.outdated ? this.samples : 1;
    this.measuredPixels = this.width * this.height; this.slowFrames = 0;
    this.samples = chosen;
    // Measuring waits for every frame still queued. Software rendering can be
    // seconds behind after a few glowing notes, and never has time to spare.
    if (this.software) { this.release(); return; }
    // A slow device is recognised from normal drawing and left alone.
    if (chosen > 1 || within(BUDGET_MS * 4)) {
      for (const samples of SAMPLES.filter(n => n > chosen)) {
        const { scale, passes } = this.planFor(samples);
        if (scale ** 2 * passes < samples) break; // The buffers cannot hold more.
        this.samples = samples;
        if (!within(BUDGET_MS) || this.samples !== samples) break; // Too slow, or memory refused.
        chosen = samples;
      }
    }
    this.samples = chosen; this.best = Math.max(this.best, chosen);
    if (chosen === 1) this.release();
  }

  /** The canvas grew well past the size that was measured. */
  get outdated() { return this.measuredPixels > 0 && this.width * this.height > this.measuredPixels * 1.5; }

  /** Whether a later measurement may find more: the device was perhaps only busy. */
  get improvable() { return this.samples < this.best || (this.samples > 1 && this.samples < SAMPLES.at(-1)); }

  /**
   * Step down after a run of slow frames, such as a warm or busy device.
   * @param {number} frameMs time since the previous frame, or 0 when that one had nothing to draw
   * @returns {boolean} whether the quality dropped
   */
  observe(frameMs) {
    this.slowFrames = this.samples > 1 && frameMs > SLOW_FRAME_MS && frameMs < 250 ? this.slowFrames + 1 : 0;
    if (this.slowFrames < SLOW_FRAMES) return false;
    this.samples = SAMPLES[SAMPLES.indexOf(this.samples) - 1]; this.slowFrames = 0;
    if (this.samples === 1) this.release();
    return true;
  }

  program(key, source) {
    if (!this.programs.has(key)) {
      const { gl } = this, program = gl.createProgram();
      for (const [type, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, source]]) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, text); gl.compileShader(shader); gl.attachShader(program, shader); gl.deleteShader(shader);
      }
      gl.bindAttribLocation(program, 0, 'aCorner'); gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
      this.programs.set(key, { program, ...Object.fromEntries(['uImage', 'uTexel', 'uShift', 'uShare', 'uBackdrop']
        .map(name => [name, gl.getUniformLocation(program, name)])) });
    }
    return this.programs.get(key);
  }

  /** Match the buffers to the plan; false when the device refuses the size. */
  allocate() {
    const { gl } = this, { scale, passes } = this.plan, size = [this.width * scale, this.height * scale];
    const fits = (target, wanted) => target && wanted.every((n, i) => n === target.size[i]);
    if (fits(this.scene, size) && (passes === 1 || fits(this.sum, [this.width, this.height]))) return true;
    this.release();
    this.corners = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.corners);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    this.scene = this.target(size, gl.UNSIGNED_BYTE, true);
    this.sum = passes > 1 ? this.target([this.width, this.height], this.half.HALF_FLOAT_OES, false) : null;
    if (this.scene.complete && (this.sum?.complete ?? true)) return true;
    this.release(); return false;
  }

  target(size, type, depth) {
    const { gl } = this, target = { size, texture: gl.createTexture(), framebuffer: gl.createFramebuffer() };
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, target.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, ...size, 0, gl.RGBA, type, null);
    for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, name, value);
    gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target.texture, 0);
    if (depth) {
      target.depth = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, target.depth);
      // Combined depth and stencil is the only 24-bit depth WebGL 1 guarantees.
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_STENCIL, ...size);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, target.depth);
    }
    target.complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    return target;
  }

  release() {
    const { gl } = this;
    if (!this.corners) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    for (const target of [this.scene, this.sum].filter(Boolean)) {
      gl.deleteFramebuffer(target.framebuffer); gl.deleteTexture(target.texture);
      if (target.depth) gl.deleteRenderbuffer(target.depth);
    }
    gl.deleteBuffer(this.corners);
    this.scene = this.sum = this.corners = null;
  }
}
