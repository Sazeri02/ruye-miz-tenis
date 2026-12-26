interface TimerExtension {
  TIME_ELAPSED_EXT: number;
  GPU_DISJOINT_EXT: number;
}

/**
 * Opt-in WebGL2 elapsed-time capture. Owns a bounded pool of queries, never
 * waits for a result. Recreate on webglcontextrestored. The caller must own
 * TIME_ELAPSED_EXT during each successful begin/end pair.
 */
export class GpuTimer {
  private readonly gl: WebGL2RenderingContext;
  private readonly extension: TimerExtension | null;
  private readonly queries: WebGLQuery[] = [];
  private first = 0;
  private pending = 0;
  private active = false;
  private closed = false;
  private readonly deliver: (ms: number) => void;

  skipped = 0;
  invalidated = 0;

  constructor(gl: WebGL2RenderingContext, deliver: (ms: number) => void, depth = 6) {
    if (!Number.isInteger(depth) || depth < 1 || depth > 32) throw new RangeError('Invalid query depth');
    this.gl = gl;
    this.deliver = deliver;
    this.extension = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    if (!this.extension) return;
    for (let i = 0; i < depth; i++) {
      const q = gl.createQuery();
      if (!q) break;
      this.queries.push(q);
    }
  }

  get supported() { return !this.closed && this.queries.length > 0; }
  get outstanding() { return this.pending; }

  private usable() {
    if (!this.supported) return false;
    if (this.gl.isContextLost()) {
      this.invalidated += this.pending + Number(this.active);
      this.pending = 0;
      this.active = false;
      this.closed = true;
      this.queries.length = 0;
      return false;
    }
    return true;
  }

  poll() {
    if (!this.usable() || this.active) return;
    const gl = this.gl;
    if (gl.getParameter(this.extension!.GPU_DISJOINT_EXT)) {
      this.invalidated += this.pending;
      this.pending = 0;
      return;
    }
    while (this.pending) {
      const q = this.queries[this.first]!;
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
      const ns = gl.getQueryParameter(q, gl.QUERY_RESULT);
      this.first = (this.first + 1) % this.queries.length;
      this.pending--;
      if (Number.isFinite(ns) && ns >= 0) this.deliver(ns / 1e6);
      else this.invalidated++;
    }
  }

  begin() {
    if (!this.usable() || this.active) return false;
    this.poll();
    const target = this.extension!.TIME_ELAPSED_EXT;
    if (!this.supported || this.pending === this.queries.length ||
        this.gl.getQuery(target, this.gl.CURRENT_QUERY)) {
      this.skipped++;
      return false;
    }
    this.gl.beginQuery(target, this.queries[(this.first + this.pending) % this.queries.length]!);
    this.active = true;
    return true;
  }

  end() {
    if (!this.active || !this.usable()) return;
    this.gl.endQuery(this.extension!.TIME_ELAPSED_EXT);
    this.pending++;
    this.active = false;
  }

  dispose() {
    if (this.closed) return;
    this.end();
    for (const query of this.queries) this.gl.deleteQuery(query);
    this.queries.length = 0;
    this.pending = 0;
    this.closed = true;
  }
}
