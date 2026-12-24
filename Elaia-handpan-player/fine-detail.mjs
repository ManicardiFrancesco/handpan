/* Sharper edges for the domes and dimples, prepared in the background.
 *
 * Those edges are about a millimetre wide. The mesh and normal map used while
 * editing give them less than one vertex or texel, so they look stepped
 * however smoothly the scene is drawn. This version follows them closely, but
 * takes seconds of work: it is made once the instrument stops changing.
 */
const SIZE = 4096, ROWS = 128, MAX_WORKERS = 6, QUIET_MS = 500;

export class FineDetail {
  /**
   * @param {WebGLRenderingContext} gl
   * @param {() => void} onReady
   */
  constructor(gl, onReady) {
    this.gl = gl; this.onReady = onReady;
    this.size = SIZE; this.workers = [];
    this.key = null;    // The instrument this detail belongs to, once complete.
    this.wanted = null; // The instrument being prepared.
    this.supported = typeof Worker === 'function' && gl.getParameter(gl.MAX_TEXTURE_SIZE) >= SIZE * 2
      && (navigator.hardwareConcurrency || 1) >= 4;
  }

  /** Prepare this layout after a quiet moment, unless it is ready or on its way. */
  request(layout, key) {
    if (!this.supported || key === this.wanted || (key === this.key && !this.wanted)) return;
    this.cancel();
    if (key === this.key) return;
    this.wanted = key;
    this.timer = setTimeout(() => this.prepare(layout, key), QUIET_MS);
  }

  cancel() {
    clearTimeout(this.timer); this.wanted = null;
    this.workers.forEach(worker => worker.terminate()); this.workers = [];
  }

  prepare(layout, key) {
    this.key = null; // The buffers are about to be overwritten.
    if (!this.texture) this.allocate();
    const jobs = [{ mesh: true }, ...['top', 'bottom'].flatMap(side => Array.from({ length: SIZE / ROWS },
      (_, i) => ({ side, size: SIZE, area: { left: 0, right: SIZE, top: i * ROWS, bottom: (i + 1) * ROWS } })))];
    let left = jobs.length;
    this.workers = Array.from({ length: Math.min(MAX_WORKERS, navigator.hardwareConcurrency - 2) }, () => {
      const worker = new Worker(new URL('./fine-worker.js', import.meta.url), { type: 'module' });
      const next = extra => { if (jobs.length) worker.postMessage({ ...jobs.shift(), ...extra }); };
      worker.onmessage = ({ data }) => {
        this.upload(data);
        if (--left) next();
        else { this.cancel(); this.key = key; this.onReady(); }
      };
      // Without module workers the instrument keeps its usual detail.
      worker.onerror = () => { this.release(); this.supported = false; };
      next({ layout });
      return worker;
    });
  }

  allocate() {
    const { gl } = this;
    this.vertices = gl.createBuffer(); this.indices = gl.createBuffer(); this.texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, SIZE, SIZE * 2, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, name, value);
  }

  upload({ vertices, indices, side, area, bytes }) {
    const { gl } = this;
    if (vertices) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vertices); gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.indices); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
      this.indexCount = indices.length;
      return;
    }
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, area.left, area.top + (side === 'bottom' ? SIZE : 0),
      area.right - area.left, area.bottom - area.top, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
  }

  release() {
    this.cancel(); this.key = null;
    if (!this.texture) return;
    this.gl.deleteTexture(this.texture); this.gl.deleteBuffer(this.vertices); this.gl.deleteBuffer(this.indices);
    this.texture = this.vertices = this.indices = null;
  }
}
