// Frame-time and input-latency stats for the dev overlay and the Playwright
// perf test (docs/CUBE_ENGINE.md § 9). Fixed-size buffers: no allocation per frame.

const SIZE = 512;

export interface PerfSnapshot {
  fps: number;
  maxFrameMs: number;
  p95LatencyMs: number;
  samples: number;
}

export class PerfStats {
  private readonly frames = new Float64Array(SIZE);
  private frameCount = 0;
  private lastFrame = 0;
  private readonly latencies = new Float64Array(SIZE);
  private latencyCount = 0;
  private pendingInput = -1;

  /** A keydown whose move should appear on the next drawn frame. */
  input(eventTimeStamp: number): void {
    if (this.pendingInput < 0) this.pendingInput = eventTimeStamp;
  }

  /**
   * Called after each drawn frame. `continuous` = the loop is running every
   * frame (timer visible); only those gaps count as frame times, since idle
   * frames are drawn on demand.
   */
  frame(now: number, continuous: boolean): void {
    if (continuous && this.lastFrame > 0) this.frames[this.frameCount++ % SIZE] = now - this.lastFrame;
    this.lastFrame = continuous ? now : 0;
    if (this.pendingInput >= 0) {
      this.latencies[this.latencyCount++ % SIZE] = performance.now() - this.pendingInput;
      this.pendingInput = -1;
    }
  }

  /** Forget history (e.g. at the start of a measured run). */
  reset(): void {
    this.frameCount = 0;
    this.latencyCount = 0;
    this.lastFrame = 0;
    this.pendingInput = -1;
  }

  snapshot(): PerfSnapshot {
    const nf = Math.min(this.frameCount, SIZE);
    let sum = 0;
    let max = 0;
    for (let i = 0; i < nf; i++) {
      sum += this.frames[i];
      max = Math.max(max, this.frames[i]);
    }
    const nl = Math.min(this.latencyCount, SIZE);
    const sorted = Array.from(this.latencies.subarray(0, nl)).sort((a, b) => a - b);
    return {
      fps: sum > 0 ? (nf * 1000) / sum : 0,
      maxFrameMs: max,
      p95LatencyMs: nl > 0 ? sorted[Math.min(nl - 1, Math.floor(nl * 0.95))] : 0,
      samples: nl,
    };
  }
}
