/**
 * Fixed-timestep game loop and DPR-aware canvas resize manager.
 */
(function (root) {
  const FM = (root.FjordManometer = root.FjordManometer || {});

  class Engine {
    constructor(canvas, callbacks) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.onUpdate = callbacks.onUpdate || (() => {});
      this.onRender = callbacks.onRender || (() => {});
      this.onResize = callbacks.onResize || (() => {});

      this.fixedDt = FM.CONFIG.FIXED_DT;
      this.maxFrameDt = FM.CONFIG.MAX_FRAME_DT;
      this.maxDpr = FM.CONFIG.MAX_DPR;

      this.width = 0;
      this.height = 0;
      this.dpr = 1;

      this.rafId = null;
      this.running = false;
      this.lastTime = 0;
      this.accumulator = 0;
      this.fps = 60;
      this.fpsFrames = 0;
      this.fpsTimer = 0;

      this.handleResize = this.handleResize.bind(this);
      this.loop = this.loop.bind(this);
    }

    start() {
      if (this.running) return;
      this.handleResize();
      window.addEventListener("resize", this.handleResize);
      this.running = true;
      this.lastTime = performance.now();
      this.rafId = requestAnimationFrame(this.loop);
    }

    stop() {
      if (!this.running) return;
      this.running = false;
      window.removeEventListener("resize", this.handleResize);
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    }

    handleResize() {
      const rect = this.canvas.getBoundingClientRect();
      const width = Math.max(320, Math.floor(rect.width || window.innerWidth));
      const height = Math.max(240, Math.floor(rect.height || window.innerHeight));
      const dpr = Math.min(window.devicePixelRatio || 1, this.maxDpr);

      if (width === this.width && height === this.height && dpr === this.dpr) {
        return;
      }

      this.width = width;
      this.height = height;
      this.dpr = dpr;

      this.canvas.width = Math.floor(width * dpr);
      this.canvas.height = Math.floor(height * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      this.onResize(width, height, dpr);
    }

    loop(now) {
      if (!this.running) return;

      const rawDt = (now - this.lastTime) / 1000;
      this.lastTime = now;
      const frameDt = Math.min(Math.max(rawDt, 0), this.maxFrameDt);

      this.accumulator += frameDt;
      while (this.accumulator >= this.fixedDt) {
        this.onUpdate(this.fixedDt);
        this.accumulator -= this.fixedDt;
      }

      this.onRender(this.ctx, this.width, this.height, frameDt);

      this.fpsFrames += 1;
      this.fpsTimer += rawDt;
      if (this.fpsTimer >= 0.5) {
        this.fps = Math.round(this.fpsFrames / this.fpsTimer);
        this.fpsFrames = 0;
        this.fpsTimer = 0;
      }

      this.rafId = requestAnimationFrame(this.loop);
    }
  }

  FM.Engine = Engine;
})(window);
