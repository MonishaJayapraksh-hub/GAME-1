/**
 * Fixed-timestep 2D game loop, DPR-aware canvas scaling, ResizeObserver
 * synchronization, and responsive viewport metrics.
 */
(function (root) {
  const FM = (root.FjordManometer = root.FjordManometer || {});

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  class Engine {
    constructor(canvas, callbacks) {
      this.canvas = canvas;
      this.container = canvas.parentElement || document.body;
      this.ctx = canvas.getContext("2d", { alpha: false });
      this.onUpdate = callbacks.onUpdate || (() => {});
      this.onRender = callbacks.onRender || (() => {});
      this.onResize = callbacks.onResize || (() => {});

      this.fixedDt = FM.CONFIG.FIXED_DT;
      this.maxFrameDt = FM.CONFIG.MAX_FRAME_DT;
      this.maxDpr = FM.CONFIG.MAX_DPR;

      this.width = 0;
      this.height = 0;
      this.dpr = 1;
      this.viewport = this._buildViewportMetrics(1, 1, 1);

      this.rafId = null;
      this.running = false;
      this.lastTime = 0;
      this.accumulator = 0;
      this.fps = 60;
      this.fpsFrames = 0;
      this.fpsTimer = 0;
      this.resizeObserver = null;

      this.handleResize = this.handleResize.bind(this);
      this.loop = this.loop.bind(this);
    }

    _buildViewportMetrics(width, height, dpr) {
      const D = FM.CONFIG.DISPLAY;
      const aspect = width / Math.max(1, height);
      const isPortrait = height > width;
      const isMobileWidth = width <= 640;
      const isShortHeight = height <= 520;
      const envScale = clamp(
        Math.min(width / D.referenceWidth, height / D.referenceHeight),
        D.minEnvScale,
        D.maxEnvScale
      );

      const safeTop = isMobileWidth
        ? D.hudClearanceTopMobile
        : isShortHeight
          ? 56
          : D.hudClearanceTop;
      const safeBottom = isMobileWidth || isShortHeight
        ? D.hudClearanceBottomCompact
        : D.hudClearanceBottom;
      const sideMargin = isMobileWidth ? 12 : D.sideMargin;

      return {
        width,
        height,
        dpr,
        aspect,
        isPortrait,
        isMobileWidth,
        isShortHeight,
        envScale,
        safeTop,
        safeBottom,
        sideMargin,
        safeWidth: Math.max(1, width - sideMargin * 2),
        safeHeight: Math.max(1, height - safeTop - safeBottom),
      };
    }

    start() {
      if (this.running) return;
      this.handleResize(true);

      window.addEventListener("resize", this.handleResize);
      window.addEventListener("orientationchange", this.handleResize);
      if (window.visualViewport) {
        window.visualViewport.addEventListener("resize", this.handleResize);
      }
      if (typeof ResizeObserver !== "undefined") {
        this.resizeObserver = new ResizeObserver(() => this.handleResize(false));
        this.resizeObserver.observe(this.container);
      }

      this.running = true;
      this.lastTime = performance.now();
      this.rafId = requestAnimationFrame(this.loop);
    }

    stop() {
      if (!this.running) return;
      this.running = false;

      window.removeEventListener("resize", this.handleResize);
      window.removeEventListener("orientationchange", this.handleResize);
      if (window.visualViewport) {
        window.visualViewport.removeEventListener("resize", this.handleResize);
      }
      if (this.resizeObserver) {
        this.resizeObserver.disconnect();
        this.resizeObserver = null;
      }
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    }

    handleResize(forceRender = false) {
      const rect = this.container.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect.width || window.innerWidth));
      const height = Math.max(1, Math.round(rect.height || window.innerHeight));
      const dpr = Math.min(Math.max(window.devicePixelRatio || 1, 1), this.maxDpr);

      const changed = width !== this.width || height !== this.height || dpr !== this.dpr;
      if (!changed && !forceRender) return;

      const prevW = this.width;
      const prevH = this.height;
      this.width = width;
      this.height = height;
      this.dpr = dpr;
      this.viewport = this._buildViewportMetrics(width, height, dpr);

      const pixelW = Math.max(1, Math.round(width * dpr));
      const pixelH = Math.max(1, Math.round(height * dpr));
      if (this.canvas.width !== pixelW || this.canvas.height !== pixelH) {
        this.canvas.width = pixelW;
        this.canvas.height = pixelH;
      }

      // Reset transform so all drawing uses crisp CSS-pixel logical coordinates
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.ctx.imageSmoothingEnabled = true;
      if ("imageSmoothingQuality" in this.ctx) {
        this.ctx.imageSmoothingQuality = "high";
      }

      this.onResize(width, height, dpr, this.viewport, prevW, prevH);

      // Draw immediately so resizing never flashes an empty canvas frame
      if (this.running || forceRender) {
        this.onRender(this.ctx, width, height, 0, this.viewport);
      }
    }

    loop(now) {
      if (!this.running) return;

      // Catch DPR changes when dragging the window across displays or zooming
      const currentDpr = Math.min(Math.max(window.devicePixelRatio || 1, 1), this.maxDpr);
      if (currentDpr !== this.dpr) {
        this.handleResize(false);
      }

      const rawDt = (now - this.lastTime) / 1000;
      this.lastTime = now;
      const frameDt = Math.min(Math.max(rawDt, 0), this.maxFrameDt);

      this.accumulator += frameDt;
      while (this.accumulator >= this.fixedDt) {
        this.onUpdate(this.fixedDt);
        this.accumulator -= this.fixedDt;
      }

      this.onRender(this.ctx, this.width, this.height, frameDt, this.viewport);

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
