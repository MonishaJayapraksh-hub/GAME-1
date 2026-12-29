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
      this.tutorialMode = false;
      this.tutorialStep = 0;
      this.tutorialDone = false;
      this.tutorialSteps = [
        {
          title: "Pressurize the Floe Tank",
          body: "Hold W / ↑ or click ▲ PUMP until FLOE pressure rises above 58 kPa.",
        },
        {
          title: "Vent Excess Steam",
          body: "Hold S / ↓ / Space or the red VENT wheel to bring pressure below 52 kPa.",
        },
        {
          title: "Link Connected Tanks",
          body: "Press L or click the top LINK valve to couple the GLACIER and FLOE tanks.",
        },
        {
          title: "Align the U-Tube Columns",
          body: "Hold E or drag either glass column until BALANCED holds for 2.0 seconds.",
        },
      ];
      this.debugVisible = false;
      this.helpVisible = false;
      this.completeShown = false;
      this.dualMode = false;
      this.dualHoldTime = 0;
      this.dualGoalSec = 12.0;
      this.dualTimeLeft = 45.0;
      this.dualFailed = false;
      this.dualComplete = false;
      this.level1TimeLeft = 60.0;
      this.hudTimer = 0;

      this.fjord = new FM.FjordEnvironment();
      this.manometer = new FM.ManometerStation();
      this.particles = new FM.ParticleSystem();
      this.audio = new FM.FjordAudio();

      this.hud = new FM.HUDController({
        onStart: () => this.startGame(),
        onStartDual: () => this.startDualChallenge(),
        onStartTutorial: () => this.startTutorial(),
        onExitTutorial: () => this.exitTutorial(),
        onResume: () => this.setState("playing"),
        onReset: () => this.resetSession(),
        onTogglePause: () => this.togglePause(),
        onToggleMute: () => this.toggleAudio(),
        onToggleHelp: () => this.toggleHelp(),
        onContinueAfterWin: () => this.continueAfterWin(),
      });

      this.input = new FM.InputManager(canvas, {
        onKeyPress: (code) => this._handleKeyPress(code),
        onPointerDown: (x, y) => this._handlePointerDown(x, y),
        onPointerMove: (x, y) => this._handlePointerMove(x, y),
        onPointerUp: () => {
          this.manometer.endPointerInteraction();
          this._syncCursor();
        },
        onWheel: (x, y, deltaY) => this._handleWheel(x, y, deltaY),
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
      this.tutorialMode = false;
      this.dualMode = false;
      this.dualHoldTime = 0;
      this.dualComplete = false;
      this.level1TimeLeft = 60.0;
      this.hud.updateTutorial(false, 0, this.tutorialSteps, false);
      this.setState("playing");
    }

    startDualChallenge() {
      this.fjord.reset();
      this.manometer.reset();
      this.manometer.pressure = 40;
      this.manometer.glacierPressure = 68;
      this.manometer.tanksLinked = true;
      this.tutorialMode = false;
      this.dualMode = true;
      this.dualHoldTime = 0;
      this.dualTimeLeft = 45.0;
      this.dualFailed = false;
      this.dualComplete = false;
      this.completeShown = false;
      this.hud.updateTutorial(false, 0, this.tutorialSteps, false);
      this.setState("playing");
    }

    startTutorial() {
      this.fjord.reset();
      this.manometer.reset();
      this.manometer.pressure = 48;
      this.manometer.glacierPressure = 54;
      this.manometer.tanksLinked = false;
      this.tutorialMode = true;
      this.tutorialStep = 0;
      this.tutorialDone = false;
      this.setState("playing");
      this.hud.updateTutorial(true, 0, this.tutorialSteps, false);
    }

    exitTutorial() {
      this.tutorialMode = false;
      this.hud.updateTutorial(false, 0, this.tutorialSteps, false);
      this.resetSession();
    }

    _updateTutorial() {
      if (!this.tutorialMode || this.tutorialDone) return;
      const m = this.manometer;
      let complete = false;
      if (this.tutorialStep === 0 && m.pressure >= 58) complete = true;
      else if (this.tutorialStep === 1 && m.pressure <= 52) complete = true;
      else if (this.tutorialStep === 2 && m.tanksLinked) complete = true;
      else if (this.tutorialStep === 3 && m.balanceTime >= 2.0) complete = true;

      if (complete) {
        this.tutorialStep += 1;
        this.audio.playDialTap();
        if (this.tutorialStep >= this.tutorialSteps.length) {
          this.tutorialDone = true;
        }
        this.hud.updateTutorial(true, this.tutorialStep, this.tutorialSteps, this.tutorialDone);
      }
    }

    resetSession() {
      this.fjord.reset();
      this.manometer.reset();
      this.particles.steam.length = 0;
      this.particles.bubbles.length = 0;
      this.redlineBeepTimer = 0;
      this.level1TimeLeft = 60.0;
      this.dualTimeLeft = 45.0;
      this.dualHoldTime = 0;
      this.dualFailed = false;
      this.dualComplete = false;
      this.completeShown = false;

      if (this.dualMode) {
        this.manometer.pressure = 40;
        this.manometer.glacierPressure = 68;
        this.manometer.tanksLinked = true;
      } else if (this.tutorialMode) {
        this.manometer.pressure = 48;
        this.manometer.glacierPressure = 54;
        this.manometer.tanksLinked = false;
        this.tutorialStep = 0;
        this.tutorialDone = false;
        this.hud.updateTutorial(true, 0, this.tutorialSteps, false);
      }

      this.hud.setCompleteVisible(false);
      this.hud.updateReadouts(
        this.manometer,
        this.fjord,
        this.dualMode
          ? {
              active: true,
              floeOk: false,
              glcOk: true,
              holdTime: 0,
              goalSec: this.dualGoalSec,
              timeLeft: this.dualTimeLeft,
              complete: false,
            }
          : null,
        this.tutorialMode ? null : this.dualMode ? this.dualTimeLeft : this.level1TimeLeft
      );
      this.setState("playing");
    }

    continueAfterWin() {
      this.hud.setCompleteVisible(false);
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

    toggleHelp() {
      this.helpVisible = !this.helpVisible;
      this.hud.setHelpVisible(this.helpVisible);
    }

    setState(next) {
      this.state = next;
      this.manometer.endPointerInteraction();
      if (next !== "playing") {
        this.manometer.hoverComponent = null;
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

      if (code === "Escape" && this.helpVisible) {
        this.toggleHelp();
        return;
      }

      if (code === "KeyH") {
        this.toggleHelp();
        return;
      }

      if (code === "Escape" || code === "KeyP") {
        this.togglePause();
      } else if (code === "KeyM") {
        this.toggleAudio();
      } else if (code === "KeyR" && this.state !== "title") {
        this.resetSession();
      } else if (code === "KeyC" && this.state === "playing") {
        this.manometer.valveTrim = 0;
      } else if (code === "KeyL" && this.state === "playing") {
        this.manometer.tanksLinked = !this.manometer.tanksLinked;
        this.audio.playDialTap();
      } else if (code === "Digit1" && this.state === "playing") {
        this.manometer.setIntakeNormalized(0.1);
      } else if (code === "Digit2" && this.state === "playing") {
        this.manometer.setIntakeNormalized(0.55);
      } else if (code === "Digit3" && this.state === "playing") {
        this.manometer.setIntakeNormalized(1.0);
      } else if ((code === "Minus" || code === "BracketLeft") && this.state === "playing") {
        const step = this.input.isAnyDown(["ShiftLeft", "ShiftRight"])
          ? FM.CONFIG.MANOMETER.fineStep * 0.25
          : FM.CONFIG.MANOMETER.fineStep;
        this.manometer.nudgePressure(-step, this.particles, this.audio);
      } else if ((code === "Equal" || code === "BracketRight") && this.state === "playing") {
        const step = this.input.isAnyDown(["ShiftLeft", "ShiftRight"])
          ? FM.CONFIG.MANOMETER.fineStep * 0.25
          : FM.CONFIG.MANOMETER.fineStep;
        this.manometer.nudgePressure(step, this.particles, this.audio);
      } else if (code === "Backquote" || code === "F3") {
        this.debugVisible = !this.debugVisible;
      }
    }

    _syncCursor() {
      const hover =
        this.state === "playing" &&
        (this.manometer.hoverComponent !== null || this.hoveringIceberg);
      this.canvas.classList.toggle("is-hover-interactive", hover);
    }

    _handlePointerDown(x, y) {
      if (this.state !== "playing") return;
      const comp = this.manometer.beginPointerInteraction(x, y, this.particles, this.audio);
      if (!comp) {
        const berg = this.fjord.hitTestIceberg(
          x,
          y,
          this.engine.width,
          this.engine.height,
          this.engine.viewport
        );
        if (berg) {
          this.fjord.deflectIceberg(berg);
          this.particles.emitSteam(x, y, 0.45, berg.x >= 0.5 ? 0.6 : -0.6, -0.7);
          this.audio.playIcebergCrack();
        }
      }
      this._syncCursor();
    }

    _handlePointerMove(x, y) {
      if (this.state !== "playing") {
        this.canvas.classList.remove("is-hover-interactive");
        return;
      }
      const onStation = this.manometer.updatePointerMove(x, y);
      this.hoveringIceberg =
        !onStation &&
        Boolean(
          this.fjord.hitTestIceberg(
            x,
            y,
            this.engine.width,
            this.engine.height,
            this.engine.viewport
          )
        );
      this._syncCursor();
    }

    _handleWheel(x, y, deltaY) {
      if (this.state !== "playing") return false;
      const comp = this.manometer.hitTestComponent(x, y);
      const dir = deltaY < 0 ? 1 : -1;
      const fine = this.input.isAnyDown(["ShiftLeft", "ShiftRight"]);
      if (comp === "valve") {
        this.manometer.adjustValveTrim(dir * (fine ? 0.02 : 0.08));
        return true;
      }
      if (comp === "intake") {
        this.manometer.adjustIntake(dir * (fine ? 0.015 : 0.06));
        return true;
      }
      if (comp === "pump" || comp === "dial" || comp === "utube" || comp === "floeTank") {
        const step = fine ? FM.CONFIG.MANOMETER.wheelFineStep : FM.CONFIG.MANOMETER.wheelStep;
        this.manometer.nudgePressure(dir * step, this.particles, this.audio);
        return true;
      }
      return false;
    }

    _getControls() {
      if (this.state !== "playing") {
        return {
          pump: false,
          vent: false,
          equalize: false,
          dampLeft: false,
          dampRight: false,
          precision: false,
        };
      }
      return {
        pump: this.input.isAnyDown(["KeyW", "ArrowUp"]),
        vent: this.input.isAnyDown(["KeyS", "ArrowDown", "Space"]),
        equalize: this.input.isAnyDown(["KeyE"]),
        dampLeft: this.input.isAnyDown(["KeyA", "ArrowLeft"]),
        dampRight: this.input.isAnyDown(["KeyD", "ArrowRight"]),
        precision: this.input.isAnyDown(["ShiftLeft", "ShiftRight"]),
      };
    }

    update(dt) {
      if (this.state === "paused") return;

      this.fjord.update(this.tutorialMode ? dt * 0.25 : dt);
      const controls = this._getControls();
      this.manometer.update(dt, this.fjord, controls, this.particles);
      this.particles.update(dt, this.engine.width, this.engine.height, this.fjord.windFactor);

      this._updateTutorial();

      if (!this.tutorialMode && this.manometer.level1Complete && !this.completeShown) {
        this.completeShown = true;
        this.hud.setCompleteVisible(true, this.manometer, {
          outcome: "win",
          eyebrow: "LEVEL 1 COMPLETE",
          title: "STATION STABILIZED",
        });
        this.audio.playVictoryFanfare();
      }

      if (!this.tutorialMode && this.manometer.blowout && !this.completeShown) {
        this.completeShown = true;
        this.hud.setCompleteVisible(true, this.manometer, {
          outcome: "lose",
          eyebrow: "STATION FAILURE",
          title: this.manometer.blowoutReason || "PRESSURE BLOWOUT",
        });
        this.audio.playFailureTone();
      }

      const zone = this.manometer.getZone();
      const dangerFactor = zone === "danger" ? 1 : zone === "warn" ? 0.4 : 0;
      this.audio.update(this.fjord.tideNormalized, this.manometer.valveOpen, dangerFactor);

      // Periodic subtle warning chime when entering critical redline zone
      if (zone === "danger" && !this.manometer.blowout) {
        this.redlineBeepTimer = (this.redlineBeepTimer || 0) - dt;
        if (this.redlineBeepTimer <= 0) {
          this.redlineBeepTimer = 0.85;
          this.audio.playWarningAlarm();
        }
      } else {
        this.redlineBeepTimer = 0;
      }

      // Simultaneous Dual Target balancing with decay & tight countdown timer
      const floeOk = this.manometer.pressure >= 42 && this.manometer.pressure <= 60;
      const glcOk = this.manometer.glacierPressure >= 56 && this.manometer.glacierPressure <= 74;
      if (this.dualMode && !this.dualComplete && !this.dualFailed && !this.manometer.blowout) {
        this.dualTimeLeft = Math.max(0, this.dualTimeLeft - dt);
        if (floeOk && glcOk) {
          this.dualHoldTime = Math.min(this.dualGoalSec, this.dualHoldTime + dt);
          this.manometer.levelScore += 30 * dt;
          if (this.dualHoldTime >= this.dualGoalSec) {
            this.dualComplete = true;
            this.completeShown = true;
            this.hud.setCompleteVisible(true, this.manometer, {
              outcome: "win",
              eyebrow: "DUAL TARGET COMPLETE",
              title: "BOTH LANES BALANCED",
            });
            this.audio.playVictoryFanfare();
          }
        } else {
          // Slipping off either target lane drains progress smoothly
          this.dualHoldTime = Math.max(0, this.dualHoldTime - dt * 0.55);
        }

        if (this.dualTimeLeft <= 0 && !this.dualComplete) {
          this.dualFailed = true;
          this.manometer.blowout = true;
          this.manometer.blowoutReason = "DUAL TARGET TIME EXPIRED";
        }
      }

      const dualState = this.dualMode
        ? {
            active: true,
            floeOk,
            glcOk,
            holdTime: this.dualHoldTime,
            goalSec: this.dualGoalSec,
            timeLeft: this.dualTimeLeft,
            complete: this.dualComplete,
          }
        : null;
      if (!this.tutorialMode && !this.dualMode && !this.manometer.level1Complete && !this.manometer.blowout) {
        this.level1TimeLeft = Math.max(0, this.level1TimeLeft - dt);
        if (this.level1TimeLeft <= 0) {
          this.manometer.blowout = true;
          this.manometer.blowoutReason = "LEVEL 1 TIME EXPIRED";
        }
      }

      const challengeTimeLeft = this.tutorialMode
        ? null
        : this.dualMode
          ? this.dualTimeLeft
          : this.level1TimeLeft;
      this.hud.updateReadouts(this.manometer, this.fjord, dualState, challengeTimeLeft);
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
