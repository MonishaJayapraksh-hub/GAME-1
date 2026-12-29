/**
 * DOM HUD & overlay controller paired with an optional canvas debug panel.
 */
(function (root) {
  const FM = (root.FjordManometer = root.FjordManometer || {});

  class HUDController {
    constructor(actions = {}) {
      this.bar = document.getElementById("hud-bar");
      this.controlsBar = document.getElementById("controls-bar");
      this.pressureEl = document.getElementById("hud-pressure");
      this.glacierEl = document.getElementById("hud-glacier");
      this.deltaEl = document.getElementById("hud-delta");
      this.timerEl = document.getElementById("hud-timer");
      this.objectiveLabelEl = document.getElementById("hud-objective-label");
      this.objectiveValueEl = document.getElementById("hud-objective-value");
      this.progressFillEl = document.getElementById("hud-progress-fill");
      this.warningBannerEl = document.getElementById("warning-banner");

      this.overlayTitle = document.getElementById("overlay-title");
      this.overlayPause = document.getElementById("overlay-pause");
      this.overlayHelp = document.getElementById("overlay-help");
      this.overlayComplete = document.getElementById("overlay-complete");
      this.completeSummaryEl = document.getElementById("complete-summary");

      this.btnStart = document.getElementById("btn-start");
      this.btnDual = document.getElementById("btn-dual");
      this.btnCompleteContinue = document.getElementById("btn-complete-continue");
      this.btnCompleteReplay = document.getElementById("btn-complete-replay");
      this.btnHelp = document.getElementById("btn-help");
      this.btnHelpTitle = document.getElementById("btn-help-title");
      this.btnHelpClose = document.getElementById("btn-help-close");
      this.btnTutorial = document.getElementById("btn-tutorial");
      this.btnTutorialExit = document.getElementById("btn-tutorial-exit");
      this.tutorialCard = document.getElementById("tutorial-card");
      this.tutorialStepBadge = document.getElementById("tutorial-step-badge");
      this.tutorialTitle = document.getElementById("tutorial-title");
      this.tutorialBody = document.getElementById("tutorial-body");
      this.tutorialDots = this.tutorialCard
        ? Array.from(this.tutorialCard.querySelectorAll(".t-dot"))
        : [];
      this.btnResume = document.getElementById("btn-resume");
      this.btnReset = document.getElementById("btn-reset");
      this.btnPause = document.getElementById("btn-pause");
      this.btnMute = document.getElementById("btn-mute");

      if (this.btnStart && actions.onStart) {
        this.btnStart.addEventListener("click", actions.onStart);
      }
      if (this.btnDual && actions.onStartDual) {
        this.btnDual.addEventListener("click", actions.onStartDual);
      }
      if (this.btnTutorial && actions.onStartTutorial) {
        this.btnTutorial.addEventListener("click", actions.onStartTutorial);
      }
      if (this.btnTutorialExit && actions.onExitTutorial) {
        this.btnTutorialExit.addEventListener("click", actions.onExitTutorial);
      }
      if (this.btnResume && actions.onResume) {
        this.btnResume.addEventListener("click", actions.onResume);
      }
      if (this.btnReset && actions.onReset) {
        this.btnReset.addEventListener("click", actions.onReset);
      }
      if (this.btnPause && actions.onTogglePause) {
        this.btnPause.addEventListener("click", actions.onTogglePause);
      }
      if (this.btnMute && actions.onToggleMute) {
        this.btnMute.addEventListener("click", actions.onToggleMute);
      }
      if (this.btnHelp && actions.onToggleHelp) {
        this.btnHelp.addEventListener("click", actions.onToggleHelp);
      }
      if (this.btnHelpTitle && actions.onToggleHelp) {
        this.btnHelpTitle.addEventListener("click", actions.onToggleHelp);
      }
      if (this.btnHelpClose && actions.onToggleHelp) {
        this.btnHelpClose.addEventListener("click", actions.onToggleHelp);
      }
      if (this.btnCompleteContinue && actions.onContinueAfterWin) {
        this.btnCompleteContinue.addEventListener("click", actions.onContinueAfterWin);
      }
      if (this.btnCompleteReplay && actions.onReset) {
        this.btnCompleteReplay.addEventListener("click", actions.onReset);
      }
    }

    setCompleteVisible(visible, manometer, resultMeta) {
      if (!this.overlayComplete) return;
      this.overlayComplete.classList.toggle("hidden", !visible);
      if (visible && this.completeSummaryEl && manometer) {
        const eyebrow = this.overlayComplete.querySelector(".eyebrow");
        const title = this.overlayComplete.querySelector(".title");
        const isLoss = resultMeta && resultMeta.outcome === "lose";
        if (eyebrow) {
          eyebrow.textContent =
            (resultMeta && resultMeta.eyebrow) || (isLoss ? "STATION FAILURE" : "LEVEL COMPLETE");
          eyebrow.style.color = isLoss ? "#e05a4d" : "#d4a656";
        }
        if (title) {
          title.textContent =
            (resultMeta && resultMeta.title) ||
            (isLoss ? (manometer.blowoutReason || "PRESSURE LOST") : "STATION STABILIZED");
        }
        if (this.btnCompleteContinue) {
          this.btnCompleteContinue.classList.toggle("hidden", isLoss);
        }
        this.completeSummaryEl.textContent =
          `Score: ${Math.round(manometer.levelScore)} pts  ·  Best Balance: ${manometer.bestBalanceTime.toFixed(1)}s  ·  Stability: ${Math.round(manometer.stability)}%`;
      }
    }

    setHelpVisible(visible) {
      if (this.overlayHelp) {
        this.overlayHelp.classList.toggle("hidden", !visible);
      }
    }

    updateTutorial(visible, stepIndex, steps, done) {
      if (!this.tutorialCard) return;
      this.tutorialCard.classList.toggle("hidden", !visible);
      if (!visible) return;

      if (done) {
        this.tutorialStepBadge.textContent = "TRAINING COMPLETE";
        this.tutorialTitle.textContent = "Alignment Verified";
        this.tutorialBody.textContent =
          "You have mastered pumping, venting, tank linking, and U-tube alignment. Enter the live station whenever ready.";
        this.btnTutorialExit.textContent = "Enter Live Station";
        this.tutorialDots.forEach((dot) => {
          dot.className = "t-dot done";
        });
        return;
      }

      const step = steps[stepIndex];
      this.tutorialStepBadge.textContent = `STEP ${stepIndex + 1} / ${steps.length}`;
      this.tutorialTitle.textContent = step.title;
      this.tutorialBody.textContent = step.body;
      this.btnTutorialExit.textContent = "Skip to Station";
      this.tutorialDots.forEach((dot, i) => {
        dot.className = i < stepIndex ? "t-dot done" : i === stepIndex ? "t-dot active" : "t-dot";
      });
    }

    setState(state) {
      const showTitle = state === "title";
      const showPause = state === "paused";
      const showHud = state === "playing" || state === "paused";

      this.overlayTitle.classList.toggle("hidden", !showTitle);
      this.overlayPause.classList.toggle("hidden", !showPause);
      this.bar.classList.toggle("hidden", !showHud);
      this.controlsBar.classList.toggle("hidden", state !== "playing");
      this.btnPause.textContent = showPause ? "Resume" : "Pause";
    }

    setMutedLabel(enabled) {
      this.btnMute.textContent = enabled ? "Audio: On" : "Audio: Off";
    }

    _setText(el, text) {
      if (el && el.textContent !== text) el.textContent = text;
    }

    _setClass(el, cls) {
      if (el && el.className !== cls) el.className = cls;
    }

    updateReadouts(manometer, fjord, dualState, challengeTimeLeft) {
      const zone = manometer.getZone();
      const floeArrow = manometer.floeRate > 0.35 ? " ▲" : manometer.floeRate < -0.35 ? " ▼" : "";
      const glcArrow = manometer.glacierRate > 0.35 ? " ▲" : manometer.glacierRate < -0.35 ? " ▼" : "";

      this._setText(this.pressureEl, `${manometer.pressure.toFixed(1)} kPa${floeArrow}`);
      this._setClass(this.pressureEl, `hud-value status-${zone}`);

      this._setText(this.glacierEl, `${manometer.glacierPressure.toFixed(1)} kPa${glcArrow}`);

      if (this.timerEl) {
        if (typeof challengeTimeLeft === "number") {
          const secs = Math.max(0, Math.ceil(challengeTimeLeft));
          const m = Math.floor(secs / 60);
          const s = secs % 60;
          this._setText(this.timerEl, `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`);
          this._setClass(
            this.timerEl,
            secs <= 10
              ? "hud-value status-danger"
              : secs <= 20
                ? "hud-value status-warn"
                : "hud-value"
          );
        } else {
          this._setText(this.timerEl, "--:--");
          this._setClass(this.timerEl, "hud-value");
        }
      }

      if (this.deltaEl) {
        const sign = manometer.deltaP >= 0 ? "+" : "";
        const linkTag = manometer.tanksLinked ? "LNK" : "ISO";
        this.deltaEl.textContent = manometer.isBalanced
          ? `BAL · ${linkTag}`
          : `${sign}${manometer.deltaP.toFixed(1)} · ${linkTag}`;
        this.deltaEl.className = manometer.isBalanced
          ? "hud-value status-safe"
          : Math.abs(manometer.deltaP) < 32
            ? "hud-value status-warn"
            : "hud-value status-danger";
      }

      if (dualState && dualState.active) {
        const pct = Math.min(100, (dualState.holdTime / dualState.goalSec) * 100);
        if (this.progressFillEl) this.progressFillEl.style.width = `${pct.toFixed(1)}%`;
        if (this.objectiveLabelEl && this.objectiveValueEl) {
          this.objectiveLabelEl.textContent = dualState.complete
            ? "DUAL TARGET COMPLETE"
            : "DUAL: FLO 42–60 | GLC 56–74";
          const fOk = dualState.floeOk ? "✓" : "·";
          const gOk = dualState.glcOk ? "✓" : "·";
          const tLeft = Math.ceil(dualState.timeLeft || 0);
          this.objectiveValueEl.textContent =
            `FLO ${fOk}  GLC ${gOk} · ${dualState.holdTime.toFixed(1)}/${dualState.goalSec.toFixed(0)}s (${tLeft}s)`;
        }
      } else {
        const goalSec = 10.0;
        const pct = Math.min(100, (manometer.safeHoldTime / goalSec) * 100);
        if (this.progressFillEl) {
          this.progressFillEl.style.width = `${pct.toFixed(1)}%`;
        }
        if (this.objectiveLabelEl && this.objectiveValueEl) {
          if (manometer.level1Complete) {
            this.objectiveLabelEl.textContent = "LEVEL 1 COMPLETE";
            this.objectiveValueEl.textContent = `Score ${Math.round(manometer.levelScore)} pts · Stab ${Math.round(manometer.stability)}%`;
          } else {
            this.objectiveLabelEl.textContent = "LVL 1: SAFE PRESSURE 10s";
            this.objectiveValueEl.textContent = `${manometer.safeHoldTime.toFixed(1)} / ${goalSec.toFixed(1)}s · ${Math.round(manometer.levelScore)} pts`;
          }
        }
      }

      if (this.warningBannerEl) {
        const warning = manometer.getSafetyWarning();
        if (warning.level === "safe") {
          if (!this.warningBannerEl.classList.contains("hidden")) {
            this.warningBannerEl.classList.add("hidden");
          }
        } else {
          this._setText(this.warningBannerEl, warning.message);
          this._setClass(this.warningBannerEl, `warning-banner level-${warning.level}`);
        }
      }
    }

    renderDebug(ctx, engine, fjord, manometer) {
      const vp = engine.viewport;
      const lines = [
        `FPS      : ${engine.fps}`,
        `Viewport : ${engine.width}x${engine.height} @${engine.dpr.toFixed(2)}x`,
        `Layout   : env ${vp.envScale.toFixed(2)}x | stn ${manometer.layout.scale.toFixed(2)}x`,
        `SafeArea : top ${vp.safeTop} / bot ${vp.safeBottom} (${vp.isPortrait ? "port" : "land"})`,
        `GLACIER  : ${manometer.glacierPressure.toFixed(1)} kPa`,
        `FLOE     : ${manometer.pressure.toFixed(1)} kPa (${manometer.getZone()})`,
        `Delta P  : ${(manometer.deltaP >= 0 ? "+" : "") + manometer.deltaP.toFixed(1)} kPa`,
        `Tide     : ${fjord.tideHeight.toFixed(2)} m  (surge ${fjord.surge.toFixed(2)})`,
        `Intake   : ${(manometer.intakeDamp * 100).toFixed(0)}%  | Stab: ${manometer.stability.toFixed(0)}%`,
      ];

      ctx.save();
      const boxW = Math.min(286, Math.max(220, engine.width - 32));
      const boxY = Math.max(12, vp.safeTop + 6);
      ctx.fillStyle = "rgba(8, 16, 22, 0.78)";
      ctx.strokeStyle = "rgba(142, 179, 189, 0.35)";
      ctx.lineWidth = 1;
      ctx.fillRect(16, boxY, boxW, lines.length * 16 + 16);
      ctx.strokeRect(16, boxY, boxW, lines.length * 16 + 16);

      ctx.fillStyle = "#c8e3e8";
      ctx.font = "12px Consolas, monospace";
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      for (let i = 0; i < lines.length; i += 1) {
        ctx.fillText(lines[i], 26, boxY + 8 + i * 16);
      }
      ctx.restore();
    }
  }

  FM.HUDController = HUDController;
})(window);
