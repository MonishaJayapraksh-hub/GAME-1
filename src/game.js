/**
 * Main game state coordinator for Fjord Manometer.
 * Connects the fixed-timestep engine, input, audio, fjord world,
 * manometer station, particle system, and HUD.
 */
(function (root) {
  const FM = (root.FjordManometer = root.FjordManometer || {});

  class FjordManometerGame {
    constructor(canvas) {
      this.canvas = canvas;
      this.state = "title"; // "title" | "playing" | "paused"
      this.debugVisible = false;
      this.hudTimer = 0;

      this.fjord = new FM.FjordEnvironment();
      this.manometer = new FM.ManometerStation();
      this.particles = new FM.ParticleSystem();
      this.audio = new FM.FjordAudio();

      this.hud = new FM.HUDController({
        onStart: () => this.startGame(),
        onResume: () => this.setState("playing"),
        onReset: () => this.resetSession(),
        onTogglePause: () => this.togglePause(),
        onToggleMute: () => this.toggleAudio(),
      });

      this.input = new FM.InputManager(canvas, {
        onKeyPress: (code) => this._handleKeyPress(code),
        onPointerDown: (x, y) => this._handlePointerDown(x, y),
        onPointerMove: (x, y) => this._handlePointerMove(x, y),
        onPointerUp: () => {
          this.manometer.draggingValve = false;
        },
      });

      this.engine = new FM.Engine(canvas, {
        onResize: (w, h, dpr, viewport, prevW, prevH) =>
          this._handleResize(w, h, dpr, viewport, prevW, prevH),
        onUpdate: (dt) => this.update(dt),
        onRender: (ctx, w, h, dt, viewport) => this.render(ctx, w, h, viewport),
      });

      this.hud.setState(this.state);
      this.hud.setMutedLabel(false);
    }

    boot() {
      this.engine.start();
    }

    startGame() {
      this.setState("playing");
    }

    resetSession() {
      this.fjord.reset();
      this.manometer.reset();
      this.setState("playing");
    }

    togglePause() {
      if (this.state === "playing") this.setState("paused");
      else if (this.state === "paused") this.setState("playing");
    }

    toggleAudio() {
      const enabled = this.audio.toggle();
      this.hud.setMutedLabel(enabled);
    }

    setState(next) {
      this.state = next;
      this.manometer.draggingValve = false;
      if (next !== "playing") {
        this.canvas.classList.remove("is-hover-interactive");
      }
      this.hud.setState(next);
    }

    _handleResize(width, height, dpr, viewport, prevW, prevH) {
      this.particles.resize(width, height, prevW, prevH);
      this.manometer.computeLayout(width, height, viewport);
    }

    _handleKeyPress(code) {
      if (this.state === "title" && (code === "Enter" || code === "Space")) {
        this.startGame();
        return;
      }

      if (code === "Escape" || code === "KeyP") {
        this.togglePause();
      } else if (code === "KeyM") {
        this.toggleAudio();
      } else if (code === "KeyR" && this.state !== "title") {
        this.resetSession();
      } else if (code === "Backquote" || code === "F3") {
        this.debugVisible = !this.debugVisible;
      }
    }

    _handlePointerDown(x, y) {
      if (this.state !== "playing") return;
      if (this.manometer.hitTestValve(x, y)) {
        this.manometer.draggingValve = true;
      }
    }

    _handlePointerMove(x, y) {
      const hoverValve =
        this.state === "playing" &&
        (this.manometer.draggingValve || this.manometer.hitTestValve(x, y));
      this.canvas.classList.toggle("is-hover-interactive", hoverValve);
    }

    _getControls() {
      if (this.state !== "playing") {
        return { pump: false, vent: false, dampLeft: false, dampRight: false };
      }
      return {
        pump: this.input.isAnyDown(["KeyW", "ArrowUp"]),
        vent: this.input.isAnyDown(["KeyS", "ArrowDown", "Space"]),
        dampLeft: this.input.isAnyDown(["KeyA", "ArrowLeft"]),
        dampRight: this.input.isAnyDown(["KeyD", "ArrowRight"]),
      };
    }

    update(dt) {
      if (this.state === "paused") return;

      this.fjord.update(dt);
      const controls = this._getControls();
      this.manometer.update(dt, this.fjord, controls, this.particles);
      this.particles.update(dt, this.engine.width, this.engine.height, this.fjord.windFactor);

      const zone = this.manometer.getZone();
      const dangerFactor = zone === "danger" ? 1 : zone === "warn" ? 0.4 : 0;
      this.audio.update(this.fjord.tideNormalized, this.manometer.valveOpen, dangerFactor);

      this.hudTimer += dt;
      if (this.hudTimer >= 0.08) {
        this.hudTimer = 0;
        this.hud.updateReadouts(this.manometer, this.fjord);
      }
    }

    render(ctx, width, height, viewport) {
      ctx.fillStyle = FM.CONFIG.PALETTE.skyTop;
      ctx.fillRect(0, 0, width, height);

      this.fjord.render(ctx, width, height, this.particles, viewport);
      this.manometer.render(ctx, this.particles);
      this.particles.renderSteam(ctx);
      this.particles.renderSpray(ctx);
      this.particles.renderSnow(ctx, "near");

      if (this.debugVisible) {
        this.hud.renderDebug(ctx, this.engine, this.fjord, this.manometer);
      }
    }
  }

  FM.FjordManometerGame = FjordManometerGame;
})(window);
