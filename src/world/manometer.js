/**
 * Glacier–Floe Manometer Assembly:
 * Connected vertical GLACIER cryo-pressure tank and FLOE chamber pressure tank
 * linked via top & bottom brass manifold pipes to a central twin-column glass
 * U-tube differential manometer, flanked by the analog brass dial, intake baffle
 * slider, manual pump plunger, and interactive steam vent valve wheel.
 */
(function (root) {
  const FM = (root.FjordManometer = root.FjordManometer || {});

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  // Canonical local-space geometry inside the 520x310 hydro-engineering deck
  const LOCAL = {
    plateW: 520,
    plateH: 310,
    glacierTank: { cx: -204, w: 64, bodyTop: -82, bodyBot: 64, domeR: 15 },
    floeTank: { cx: 10, w: 64, bodyTop: -82, bodyBot: 64, domeR: 15 },
    utube: {
      leftCx: -124,
      rightCx: -68,
      midCx: -96,
      tubeW: 26,
      topY: -90,
      botY: 66,
      bridgeY: 84,
      hitX: -142,
      hitY: -102,
      hitW: 92,
      hitH: 196,
    },
    dial: { x: 162, y: -46, r: 62, bezelR: 70 },
    intake: { x: 92, y: 58, w: 68, h: 10 },
    pump: { x: 92, y: 82, w: 68, h: 24 },
    valve: { x: 206, y: 72, r: 28 },
    ventNozzle: { x: 233, y: -134 },
  };

  class ManometerStation {
    constructor() {
      this.layout = {
        cx: 0,
        cy: 0,
        scale: 1,
        plateW: LOCAL.plateW,
        plateH: LOCAL.plateH,
        valveX: 0,
        valveY: 0,
        valveR: LOCAL.valve.r,
        ventX: 0,
        ventY: 0,
      };
      this.reset();
    }

    reset() {
      const cfg = FM.CONFIG.MANOMETER;
      this.pressure = cfg.targetPressure;        // FLOE / Station pressure (kPa)
      this.glacierPressure = cfg.glacierBasePressure; // GLACIER tank pressure (kPa)
      this.deltaP = this.pressure - this.glacierPressure;
      this.floeRate = 0;    // smoothed kPa/s change
      this.glacierRate = 0; // smoothed kPa/s change

      this.needlePressure = cfg.targetPressure;
      this.needleVel = 0;
      this.peakPressure = cfg.targetPressure; // redline tell-tale marker
      this.peakHoldTimer = 0;

      // Hydrostatic differential U-tube columns (leftCol + rightCol = 1.0)
      this.leftCol = 0.5;
      this.leftVel = 0;
      this.rightCol = 0.5;
      this.rightVel = 0;

      // Tank sight-glass levels (normalized 0..1)
      this.glacierLevel = 0.45;
      this.glacierLevelVel = 0;
      this.floeLevel = 0.45;
      this.floeLevelVel = 0;

      this.valveOpen = 0;
      this.valveTrim = 0;
      this.valveAngle = 0;
      this.intakeDamp = 0.72;
      this.stability = 100;
      this.isBalanced = false;
      this.equalizing = false;
      this.tanksLinked = false; // linked cross-manifold between GLACIER & FLOE tanks
      this.balanceTime = 0;
      this.bestBalanceTime = 0;
      this.safeHoldTime = 0;
      this.levelScore = 0;
      this.level1Complete = false;
      this.warningPulse = 0;
      this.unsafeTimer = 0;
      this.blowout = false;
      this.blowoutReason = "";
      this.glacierUnsafe = false;
      this.bubbleTimer = 0;
      this.meniscusPhase = 0;
      this.flowPhase = 0;
      this.time = 0;

      // Interactive pointer/hover state
      this.hoverComponent = null;
      this.activeComponent = null;
      this.draggingValve = false;
      this.dragStartY = 0;
      this.dragStartTrim = 0;
      this.pumpPressed = 0;
      this.pumpAmount = 0;
      this.dialTapFlash = 0;
      this.utubeRipple = 0;
      this.utubeDragSide = null; // "left" | "right" when dragging a liquid column
      this.glacierRipple = 0;
      this.floeRipple = 0;
    }

    computeLayout(width, height, viewport) {
      const plateBaseW = LOCAL.plateW;
      const plateBaseH = LOCAL.plateH;
      const safeTop = viewport ? viewport.safeTop : 76;
      const safeBottom = viewport ? viewport.safeBottom : 56;
      const safeW = viewport ? viewport.safeWidth : Math.max(1, width - 40);
      const safeH = viewport ? viewport.safeHeight : Math.max(1, height - safeTop - safeBottom);

      const isPortrait = viewport ? viewport.isPortrait : height > width;
      const maxScaleW = safeW / (plateBaseW + 18);
      const maxScaleH = safeH / (plateBaseH + 22);
      const vistaTargetScale = isPortrait
        ? Math.min(safeW / (plateBaseW + 18), height / 680)
        : Math.min(width / 1180, height / 690);
      const scale = clamp(Math.min(maxScaleW, maxScaleH, vistaTargetScale), 0.46, 1.12);

      const plateW = plateBaseW * scale;
      const plateH = plateBaseH * scale;
      const cx = width * 0.5;

      const idealCy = height * 0.66;
      const minCy = safeTop + plateH * 0.5 + 6;
      const maxCy = height - safeBottom - plateH * 0.5 - 6;
      const cy = maxCy >= minCy ? clamp(idealCy, minCy, maxCy) : safeTop + safeH * 0.5;

      this.layout = {
        cx,
        cy,
        scale,
        plateW,
        plateH,
        valveX: cx + LOCAL.valve.x * scale,
        valveY: cy + LOCAL.valve.y * scale,
        valveR: LOCAL.valve.r * scale,
        ventX: cx + LOCAL.ventNozzle.x * scale,
        ventY: cy + LOCAL.ventNozzle.y * scale,
      };
      return this.layout;
    }

    screenToLocal(x, y) {
      const { cx, cy, scale } = this.layout;
      return {
        x: (x - cx) / scale,
        y: (y - cy) / scale,
      };
    }

    hitTestComponent(x, y) {
      const p = this.screenToLocal(x, y);

      // 1. Vent valve wheel
      if (Math.hypot(p.x - LOCAL.valve.x, p.y - LOCAL.valve.y) <= LOCAL.valve.r * 1.3) {
        return "valve";
      }

      // 2. Intake baffle slider
      if (
        p.x >= LOCAL.intake.x - 10 &&
        p.x <= LOCAL.intake.x + LOCAL.intake.w + 10 &&
        p.y >= LOCAL.intake.y - 14 &&
        p.y <= LOCAL.intake.y + 14
      ) {
        return "intake";
      }

      // 3. Manual brass pump plunger button
      if (
        p.x >= LOCAL.pump.x - 6 &&
        p.x <= LOCAL.pump.x + LOCAL.pump.w + 6 &&
        p.y >= LOCAL.pump.y - 4 &&
        p.y <= LOCAL.pump.y + LOCAL.pump.h + 4
      ) {
        return "pump";
      }

      // 4. Analog brass pressure dial
      if (Math.hypot(p.x - LOCAL.dial.x, p.y - LOCAL.dial.y) <= LOCAL.dial.bezelR + 2) {
        return "dial";
      }

      // 4.5. Cross-link manifold valve joining GLACIER & FLOE tanks
      if (Math.hypot(p.x - LOCAL.utube.midCx, p.y - -116) <= 13) {
        return "crossLink";
      }

      // 5. U-bend equalizer petcock beneath the center of the U-tube
      const u = LOCAL.utube;
      if (Math.hypot(p.x - u.midCx, p.y - (u.bridgeY + 10)) <= 16) {
        return "equalizer";
      }

      // 6. Glass U-tube columns
      if (p.x >= u.hitX && p.x <= u.hitX + u.hitW && p.y >= u.hitY && p.y <= u.hitY + u.hitH) {
        return "utube";
      }

      // 6. Glacier pressure tank
      const gt = LOCAL.glacierTank;
      if (
        p.x >= gt.cx - gt.w / 2 &&
        p.x <= gt.cx + gt.w / 2 &&
        p.y >= gt.bodyTop - gt.domeR &&
        p.y <= gt.bodyBot + gt.domeR
      ) {
        return "glacierTank";
      }

      // 7. Floe chamber pressure tank
      const ft = LOCAL.floeTank;
      if (
        p.x >= ft.cx - ft.w / 2 &&
        p.x <= ft.cx + ft.w / 2 &&
        p.y >= ft.bodyTop - ft.domeR &&
        p.y <= ft.bodyBot + ft.domeR
      ) {
        return "floeTank";
      }

      return null;
    }

    hitTestValve(x, y) {
      return this.hitTestComponent(x, y) === "valve";
    }

    setIntakeFromScreenX(x) {
      const cfg = FM.CONFIG.MANOMETER;
      const p = this.screenToLocal(x, 0);
      const t = clamp((p.x - LOCAL.intake.x) / LOCAL.intake.w, 0, 1);
      this.intakeDamp = cfg.intakeDampMin + t * (cfg.intakeDampMax - cfg.intakeDampMin);
    }

    setIntakeNormalized(t) {
      const cfg = FM.CONFIG.MANOMETER;
      this.intakeDamp = cfg.intakeDampMin + clamp(t, 0, 1) * (cfg.intakeDampMax - cfg.intakeDampMin);
    }

    adjustValveTrim(delta) {
      this.valveTrim = clamp(this.valveTrim + delta, 0, 1);
    }

    adjustIntake(delta) {
      const cfg = FM.CONFIG.MANOMETER;
      this.intakeDamp = clamp(this.intakeDamp + delta, cfg.intakeDampMin, cfg.intakeDampMax);
    }

    nudgePressure(delta, particles, audio) {
      const cfg = FM.CONFIG.MANOMETER;
      const next = clamp(this.pressure + delta, cfg.minPressure, cfg.maxPressure);
      if (next === this.pressure) return;
      this.pressure = next;
      this.needleVel += Math.sign(delta) * 28;
      if (particles && delta > 0) {
        particles.emitBubble("right", 0.35 + Math.random() * 0.3);
      }
      if (audio) audio.playDialTap();
    }

    beginPointerInteraction(x, y, particles, audio) {
      const comp = this.hitTestComponent(x, y);
      this.activeComponent = comp;
      this.hoverComponent = comp;

      if (comp === "valve") {
        this.draggingValve = true;
        this.dragStartY = y;
        this.dragStartTrim = this.valveTrim;
        return comp;
      }

      if (comp === "intake") {
        this.setIntakeFromScreenX(x);
        return comp;
      }

      if (comp === "pump") {
        this.pressure = clamp(
          this.pressure + 4.5,
          FM.CONFIG.MANOMETER.minPressure,
          FM.CONFIG.MANOMETER.maxPressure
        );
        this.floeLevelVel += 0.35;
        if (particles) {
          particles.emitBubble("floe", Math.random());
          particles.emitBubble("right", Math.random());
        }
        if (audio) audio.playPumpThump();
        return comp;
      }

      if (comp === "dial") {
        const impulse = (Math.random() < 0.5 ? -1 : 1) * (160 + Math.random() * 90);
        this.needleVel += impulse;
        this.dialTapFlash = 1.0;
        if (audio) audio.playDialTap();
        return comp;
      }

      if (comp === "crossLink") {
        this.tanksLinked = !this.tanksLinked;
        this.utubeRipple = 0.65;
        if (audio) audio.playDialTap();
        return comp;
      }

      if (comp === "equalizer") {
        this.utubeRipple = 0.7;
        if (particles) {
          particles.emitBubble("left", Math.random());
          particles.emitBubble("right", Math.random());
        }
        if (audio) audio.playGlassPing();
        return comp;
      }

      if (comp === "utube") {
        const local = this.screenToLocal(x, y);
        const tube = local.x < LOCAL.utube.midCx ? "left" : "right";
        this.utubeDragSide = tube;
        this.utubeRipple = 1.0;
        const kick = (Math.random() < 0.5 ? -1 : 1) * 0.75;
        this.leftVel += tube === "left" ? kick : -kick;
        if (particles) {
          for (let i = 0; i < 5; i += 1) {
            particles.emitBubble(tube, Math.random());
          }
        }
        if (audio) audio.playGlassPing();
        return comp;
      }

      if (comp === "glacierTank") {
        this.glacierRipple = 1.0;
        this.glacierLevelVel += (Math.random() < 0.5 ? -1 : 1) * 0.65;
        this.leftVel -= 0.55; // small pressure wave into GLC leg
        if (particles) {
          for (let i = 0; i < 6; i += 1) {
            particles.emitBubble("glacier", Math.random());
          }
        }
        if (audio) audio.playGlassPing();
        return comp;
      }

      if (comp === "floeTank") {
        this.floeRipple = 1.0;
        this.floeLevelVel += (Math.random() < 0.5 ? -1 : 1) * 0.65;
        this.leftVel += 0.55; // small pressure wave into FLO leg
        if (particles) {
          for (let i = 0; i < 6; i += 1) {
            particles.emitBubble("floe", Math.random());
          }
        }
        if (audio) audio.playGlassPing();
        return comp;
      }

      return null;
    }

    updatePointerMove(x, y) {
      if (this.activeComponent === "intake") {
        this.setIntakeFromScreenX(x);
        this.hoverComponent = "intake";
        return true;
      }

      if (this.activeComponent === "valve") {
        const dy = this.dragStartY - y;
        if (Math.abs(dy) > 6) {
          this.valveTrim = clamp(this.dragStartTrim + dy / 110, 0, 1);
        }
        this.hoverComponent = "valve";
        return true;
      }

      if (this.activeComponent === "utube" && this.utubeDragSide) {
        const u = LOCAL.utube;
        const local = this.screenToLocal(x, y);
        const norm = clamp((u.botY - local.y) / (u.botY - u.topY), 0.14, 0.86);
        const targetLeft = this.utubeDragSide === "left" ? norm : 1.0 - norm;
        const cfg = FM.CONFIG.MANOMETER;
        const diffNorm = clamp((targetLeft - 0.5) / 0.42, -0.78, 0.78);
        this.pressure = clamp(
          this.glacierPressure + diffNorm * cfg.diffScaleMax,
          cfg.minPressure,
          cfg.maxPressure
        );
        this.utubeRipple = Math.max(this.utubeRipple, 0.45);
        this.hoverComponent = "utube";
        return true;
      }

      if (this.activeComponent === "pump") {
        this.hoverComponent = "pump";
        return true;
      }

      this.hoverComponent = this.hitTestComponent(x, y);
      return this.hoverComponent !== null;
    }

    endPointerInteraction() {
      this.draggingValve = false;
      this.utubeDragSide = null;
      this.activeComponent = null;
    }

    getSafetyWarning() {
      const cfg = FM.CONFIG.MANOMETER;
      if (this.blowout) {
        return { level: "blowout", message: `BLOWOUT: ${this.blowoutReason} — PRESS R TO RESET` };
      }
      if (this.pressure >= cfg.blowoutHigh) {
        return { level: "danger", message: "CRITICAL OVERPRESSURE — VENT VALVE NOW (S / SPACE)" };
      }
      if (this.pressure <= cfg.blowoutLow) {
        return { level: "danger", message: "CRITICAL LOW PRESSURE — PUMP NOW (W / ↑)" };
      }
      if (this.getZone() === "danger") {
        return {
          level: "danger",
          message:
            this.pressure > cfg.warnBandHigh
              ? "DANGER: FLOE PRESSURE REDLINE — VENT TO STABILIZE"
              : "DANGER: FLOE PRESSURE TOO LOW — PUMP TO STABILIZE",
        };
      }
      if (this.pressure >= cfg.warnBandHigh - 8) {
        const margin = Math.max(0, Math.round(cfg.warnBandHigh - this.pressure));
        return {
          level: "warn",
          message: `REDLINE PROXIMITY: +${margin} kPa TO HIGH LIMIT — PREPARE TO VENT`,
        };
      }
      if (this.pressure <= cfg.warnBandLow + 8) {
        const margin = Math.max(0, Math.round(this.pressure - cfg.warnBandLow));
        return {
          level: "warn",
          message: `REDLINE PROXIMITY: ${margin} kPa ABOVE LOW LIMIT — PREPARE TO PUMP`,
        };
      }
      if (this.glacierUnsafe) {
        return {
          level: "warn",
          message: "WARNING: GLACIER TANK UNSAFE — LINK (L) OR EQUALIZE (E)",
        };
      }
      if (this.getZone() === "warn") {
        return { level: "warn", message: "CAUTION: PRESSURE APPROACHING LIMIT" };
      }
      return { level: "safe", message: "" };
    }

    getZone() {
      const cfg = FM.CONFIG.MANOMETER;
      if (this.pressure >= cfg.safeBandLow && this.pressure <= cfg.safeBandHigh) {
        return "safe";
      }
      if (this.pressure >= cfg.warnBandLow && this.pressure <= cfg.warnBandHigh) {
        return "warn";
      }
      return "danger";
    }

    update(dt, fjord, controls, particles) {
      const cfg = FM.CONFIG.MANOMETER;
      const rateScale = controls.precision ? 0.4 : 1.0;
      this.time += dt;

      if (controls.dampLeft) {
        this.intakeDamp = clamp(
          this.intakeDamp - dt * 0.85 * rateScale,
          cfg.intakeDampMin,
          cfg.intakeDampMax
        );
      }
      if (controls.dampRight) {
        this.intakeDamp = clamp(
          this.intakeDamp + dt * 0.85 * rateScale,
          cfg.intakeDampMin,
          cfg.intakeDampMax
        );
      }

      const holdValve = controls.vent || this.draggingValve;
      const keyValveTarget = controls.vent ? (controls.precision ? 0.48 : 1.0) : 0;
      const targetValve = Math.max(this.valveTrim, holdValve ? Math.max(keyValveTarget, 1.0) : 0);
      this.valveOpen += (targetValve - this.valveOpen) * Math.min(1, dt * 10);
      this.valveAngle += this.valveOpen * dt * 6.5;

      const pumping = controls.pump || this.activeComponent === "pump";
      this.pumpPressed += ((pumping ? 1 : 0) - this.pumpPressed) * Math.min(1, dt * 18);
      this.pumpAmount += ((pumping ? 1 : 0) - this.pumpAmount) * Math.min(1, dt * cfg.pumpRampSpeed);

      const prevFloe = this.pressure;
      const prevGlacier = this.glacierPressure;

      // GLACIER head-tank pressure: slow meltwater wave + glacial surge coupling
      const meltWave =
        Math.sin((this.time * Math.PI * 2) / cfg.glacierPeriodSeconds) * cfg.glacierMeltFactor;
      const glacierTarget =
        cfg.glacierBasePressure + meltWave + fjord.surge * 8.5 * (0.4 + 0.6 * this.intakeDamp);
      this.glacierPressure += (glacierTarget - this.glacierPressure) * Math.min(1, dt * 1.4);
      this.glacierPressure = clamp(this.glacierPressure, cfg.minPressure, cfg.maxPressure);

      // FLOE chamber pressure driven by live fjord tide, iceberg wakes, calving waves & player controls
      const icebergSurge = (fjord.icebergImpact || 0) * 18 * this.intakeDamp;
      const calvingWave = (fjord.calvingSurge || 0) * 14 * this.intakeDamp;
      const fjordTarget =
        cfg.ambientPressureBase +
        fjord.tideHeight * cfg.tidePressureFactor * this.intakeDamp +
        icebergSurge +
        calvingWave;
      this.pressure += (fjordTarget - this.pressure) * cfg.naturalDecay * this.intakeDamp * dt;

      if (this.pumpAmount > 0.01) {
        this.pressure += cfg.pumpRate * this.pumpAmount * rateScale * dt;
      }
      if (this.valveOpen > 0.02) {
        this.pressure -= cfg.ventRate * this.valveOpen * dt;
      }

      // Core pressure equalization mechanic (hold E or U-bend equalizer petcock)
      this.equalizing = Boolean(controls.equalize || this.activeComponent === "equalizer");
      if (this.equalizing && Math.abs(this.glacierPressure - this.pressure) > 0.05) {
        const diff = this.glacierPressure - this.pressure;
        const step = Math.sign(diff) * Math.min(Math.abs(diff), cfg.equalizeRate * rateScale * dt);
        this.pressure += step;
        this.utubeRipple = Math.max(this.utubeRipple, 0.3);
      }

      // Linked tank cross-manifold management (transfers pressure between GLACIER & FLOE tanks)
      if (this.tanksLinked) {
        const diff = this.pressure - this.glacierPressure;
        const flow = diff * Math.min(1, dt * 1.15);
        this.pressure -= flow * 0.5;
        this.glacierPressure += flow * 0.5;
      }

      this.pressure = clamp(this.pressure, cfg.minPressure, cfg.maxPressure);
      this.glacierPressure = clamp(this.glacierPressure, cfg.minPressure, cfg.maxPressure);

      // Continuous smoothed pressure rate-of-change (kPa/s) for both connected tanks
      const rawFloeRate = (this.pressure - prevFloe) / Math.max(dt, 1e-4);
      const rawGlacierRate = (this.glacierPressure - prevGlacier) / Math.max(dt, 1e-4);
      const alpha = Math.min(1, dt * 8);
      this.floeRate += (rawFloeRate - this.floeRate) * alpha;
      this.glacierRate += (rawGlacierRate - this.glacierRate) * alpha;

      // Differential pressure ΔP = FLOE - GLACIER
      this.deltaP = this.pressure - this.glacierPressure;
      this.isBalanced = Math.abs(this.deltaP) <= cfg.equalizeBand;
      if (this.isBalanced) {
        this.balanceTime += dt;
        if (this.balanceTime > this.bestBalanceTime) {
          this.bestBalanceTime = this.balanceTime;
        }
      } else {
        this.balanceTime = 0;
      }

      // Level 1 safe-pressure tracking & score rewards
      const inSafeZone = this.getZone() === "safe" && !this.glacierUnsafe && !this.blowout;
      if (inSafeZone) {
        this.safeHoldTime = Math.min(10.0, this.safeHoldTime + dt);
        this.levelScore += (this.isBalanced ? 20 : 10) * dt;
        if (this.safeHoldTime >= 10.0 && !this.level1Complete) {
          this.level1Complete = true;
          this.levelScore += Math.round(this.stability * 2 + this.bestBalanceTime * 15);
        }
      }

      // Spring-damper analog needle tracks FLOE/station pressure
      const needleErr = this.pressure - this.needlePressure;
      const needleAccel = needleErr * cfg.needleStiffness - this.needleVel * cfg.needleDamping;
      this.needleVel += needleAccel * dt;
      this.needlePressure += this.needleVel * dt;

      // Peak-hold redline tell-tale marker
      if (this.pressure >= this.peakPressure) {
        this.peakPressure = this.pressure;
        this.peakHoldTimer = 2.6;
      } else if (this.peakHoldTimer > 0) {
        this.peakHoldTimer -= dt;
      } else {
        this.peakPressure += (this.pressure - this.peakPressure) * Math.min(1, dt * 0.45);
      }

      // True differential U-tube hydrostatics (conserves total liquid volume: left + right = 1)
      // Higher FLOE pressure pushes the right (FLO) leg down and lifts the left (GLC) leg up.
      const diffNorm = clamp(this.deltaP / cfg.diffScaleMax, -0.78, 0.78);
      const leftTarget = clamp(0.5 + diffNorm * 0.42, 0.14, 0.86);
      this.leftVel +=
        ((leftTarget - this.leftCol) * cfg.columnStiffness - this.leftVel * cfg.columnDamping) * dt;
      this.leftCol = clamp(this.leftCol + this.leftVel * dt, 0.12, 0.88);
      this.rightCol = 1.0 - this.leftCol;

      // Tank sight-glass levels
      const glcLvlTarget = clamp(this.glacierPressure / cfg.maxPressure, 0.12, 0.92);
      const floeLvlTarget = clamp(this.pressure / cfg.maxPressure, 0.12, 0.92);
      this.glacierLevelVel +=
        ((glcLvlTarget - this.glacierLevel) * 48 - this.glacierLevelVel * 8) * dt;
      this.glacierLevel = clamp(this.glacierLevel + this.glacierLevelVel * dt, 0.1, 0.94);

      this.floeLevelVel +=
        ((floeLvlTarget - this.floeLevel) * 52 - this.floeLevelVel * 8) * dt;
      this.floeLevel = clamp(this.floeLevel + this.floeLevelVel * dt, 0.1, 0.94);

      // Animate fluid flow direction inside manifold pipes based on ΔP
      this.flowPhase += dt * (diffNorm * 2.2 + (pumping ? 2.4 : 0));
      this.meniscusPhase += dt * (2.5 + Math.abs(fjord.surge) * 1.4 + this.utubeRipple * 7);
      this.dialTapFlash = Math.max(0, this.dialTapFlash - dt * 3.2);
      this.utubeRipple = Math.max(0, this.utubeRipple - dt * 2.1);
      this.glacierRipple = Math.max(0, this.glacierRipple - dt * 1.9);
      this.floeRipple = Math.max(0, this.floeRipple - dt * 1.9);

      const zone = this.getZone();
      this.glacierUnsafe =
        this.glacierPressure >= cfg.warnBandHigh || this.glacierPressure <= cfg.warnBandLow;

      const overLimit = this.pressure >= cfg.blowoutHigh || this.pressure <= cfg.blowoutLow;
      if (this.blowout) {
        this.warningPulse += dt * 10;
      } else if (zone === "danger" || this.glacierUnsafe) {
        this.stability = clamp(
          this.stability - cfg.stabilityDrainRate * (overLimit ? 1.8 : 1.0) * dt,
          0,
          100
        );
        this.warningPulse += dt * (overLimit ? 10 : 7);
        this.unsafeTimer += dt * (overLimit ? 1.6 : 0.6);

        if (this.stability <= 0 || this.unsafeTimer >= cfg.blowoutHoldSeconds) {
          this.blowout = true;
          this.blowoutReason =
            this.pressure >= cfg.blowoutHigh
              ? "FLOE OVERPRESSURE BLOWOUT"
              : this.pressure <= cfg.blowoutLow
                ? "FLOE VACUUM COLLAPSE"
                : this.glacierPressure >= cfg.warnBandHigh
                  ? "GLACIER HEAD OVERPRESSURE"
                  : "STATION STABILITY FAILURE";
          if (particles) {
            for (let i = 0; i < 6; i += 1) {
              particles.emitSteam(this.layout.ventX, this.layout.ventY, 1.2, 0.85, -1.0);
            }
          }
        }
      } else if (zone === "warn") {
        this.unsafeTimer = Math.max(0, this.unsafeTimer - dt * 0.6);
        this.warningPulse += dt * 3;
      } else {
        this.stability = clamp(this.stability + cfg.stabilityRecoverRate * dt, 0, 100);
        this.unsafeTimer = Math.max(0, this.unsafeTimer - dt * 1.2);
        this.warningPulse = 0;
      }

      if (particles) {
        if (this.valveOpen > 0.06 && this.pressure > 10) {
          particles.emitSteam(
            this.layout.ventX,
            this.layout.ventY,
            0.3 + this.valveOpen * 0.9,
            0.75,
            -0.95
          );
        } else if (zone === "danger" && this.pressure > cfg.warnBandHigh && Math.random() < 0.35) {
          particles.emitSteam(this.layout.ventX, this.layout.ventY, 0.5, 0.5, -1.0);
        }

        this.bubbleTimer -= dt;
        if (this.bubbleTimer <= 0) {
          this.bubbleTimer = pumping ? 0.1 : zone === "danger" ? 0.14 : 0.24;
          const pool = pumping
            ? ["floe", "right"]
            : ["left", "right", "glacier", "floe"];
          particles.emitBubble(pool[Math.floor(Math.random() * pool.length)], Math.random());
        }
      }
    }

    render(ctx, particles) {
      const { cx, cy, scale } = this.layout;
      const P = FM.CONFIG.PALETTE;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(scale, scale);

      this._drawExternalRisers(ctx, P);
      this._drawMountingPlate(ctx, P);
      this._drawManifoldPipes(ctx, P);
      this._drawPressureTank(ctx, P, particles, "glacier");
      this._drawUTubeManometer(ctx, P, particles);
      this._drawPressureTank(ctx, P, particles, "floe");
      this._drawPressureDial(ctx, P);
      this._drawIntakeSlider(ctx, P);
      this._drawPumpButton(ctx, P);
      this._drawValveWheel(ctx, P);
      this._drawBottomStatusDeck(ctx, P);

      ctx.restore();
    }

    _drawExternalRisers(ctx, P) {
      const drawRiser = (cx, withIcicles) => {
        const pipeGrad = ctx.createLinearGradient(cx - 12, 0, cx + 12, 0);
        pipeGrad.addColorStop(0, "#101c22");
        pipeGrad.addColorStop(0.35, "#3a505d");
        pipeGrad.addColorStop(0.7, "#1e2e38");
        pipeGrad.addColorStop(1, "#0d161b");
        ctx.fillStyle = pipeGrad;
        ctx.fillRect(cx - 11, 146, 22, 240);

        ctx.fillStyle = P.brassDark;
        ctx.fillRect(cx - 17, 152, 34, 11);
        ctx.fillStyle = P.brassMid;
        ctx.fillRect(cx - 17, 152, 34, 3.5);

        if (withIcicles) {
          ctx.fillStyle = "rgba(218, 244, 252, 0.72)";
          for (const dx of [-12, -2, 10]) {
            const len = dx === -2 ? 11 : 7;
            ctx.beginPath();
            ctx.moveTo(cx + dx - 2, 163);
            ctx.lineTo(cx + dx, 163 + len);
            ctx.lineTo(cx + dx + 2, 163);
            ctx.closePath();
            ctx.fill();
          }
        }
      };

      // Left riser feeds GLACIER tank from the glacial terminus; right riser feeds FLOE tank from the fjord
      drawRiser(LOCAL.glacierTank.cx, true);
      drawRiser(LOCAL.floeTank.cx, false);

      // Exhaust steam vent stack behind the right instrument deck
      const exX = LOCAL.ventNozzle.x;
      const pipeGrad = ctx.createLinearGradient(exX - 11, 0, exX + 11, 0);
      pipeGrad.addColorStop(0, "#101c22");
      pipeGrad.addColorStop(0.35, "#425b68");
      pipeGrad.addColorStop(0.75, "#1d2d37");
      pipeGrad.addColorStop(1, "#0d161b");
      ctx.fillStyle = pipeGrad;
      ctx.fillRect(exX - 10, -124, 20, 195);

      ctx.fillStyle = P.brassMid;
      ctx.beginPath();
      ctx.moveTo(exX - 13, -122);
      ctx.lineTo(exX + 13, -122);
      ctx.lineTo(exX + 9, -134);
      ctx.lineTo(exX - 9, -134);
      ctx.closePath();
      ctx.fill();
    }

    _drawMountingPlate(ctx, P) {
      const w = LOCAL.plateW;
      const h = LOCAL.plateH;
      const x = -w / 2;
      const y = -h / 2;
      const r = 16;

      ctx.save();
      ctx.fillStyle = "rgba(0, 0, 0, 0.48)";
      this._roundRect(ctx, x + 6, y + 10, w, h, r);
      ctx.fill();
      ctx.restore();

      const plateGrad = ctx.createLinearGradient(x, y, x, y + h);
      plateGrad.addColorStop(0, "#243642");
      plateGrad.addColorStop(0.5, P.ironPlate);
      plateGrad.addColorStop(1, "#111b21");
      ctx.fillStyle = plateGrad;
      this._roundRect(ctx, x, y, w, h, r);
      ctx.fill();

      ctx.strokeStyle = P.brassDark;
      ctx.lineWidth = 4;
      this._roundRect(ctx, x + 3, y + 3, w - 6, h - 6, r - 2);
      ctx.stroke();

      ctx.strokeStyle = "rgba(240, 202, 125, 0.35)";
      ctx.lineWidth = 1.2;
      this._roundRect(ctx, x + 6, y + 6, w - 12, h - 12, r - 4);
      ctx.stroke();

      // Divider seam between tank-manometer bay and instrument deck
      ctx.strokeStyle = "rgba(142, 179, 189, 0.16)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(68, y + 30);
      ctx.lineTo(68, y + h - 46);
      ctx.stroke();

      // Corner brass rivets
      const rivets = [
        [x + 18, y + 18],
        [x + w - 18, y + 18],
        [x + 18, y + h - 18],
        [x + w - 18, y + h - 18],
        [68, y + 18],
      ];
      for (const [rx, ry] of rivets) {
        ctx.fillStyle = P.brassDark;
        ctx.beginPath();
        ctx.arc(rx, ry, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = P.brassLight;
        ctx.beginPath();
        ctx.arc(rx - 1.4, ry - 1.4, 2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Station nameplate
      ctx.fillStyle = "rgba(240, 202, 125, 0.88)";
      ctx.font = "600 10px Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillText("GLACIER – FLOE MANOMETER ASSEMBLY", -84, y + 22);
      ctx.fillText("STATION IV", 162, y + 22);

      // Subtle snow/hoarfrost drifts on the top brass rim
      ctx.fillStyle = "rgba(232, 246, 252, 0.72)";
      ctx.beginPath();
      ctx.moveTo(x + 28, y + 2);
      ctx.quadraticCurveTo(x + 90, y - 9, x + 160, y + 1);
      ctx.quadraticCurveTo(x + 195, y - 3, x + 226, y + 2);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(x + 356, y + 2);
      ctx.quadraticCurveTo(x + 412, y - 7, x + 464, y + 2);
      ctx.closePath();
      ctx.fill();
    }

    _drawBrassPipe(ctx, points, width = 10, P) {
      ctx.save();
      ctx.lineJoin = "round";
      ctx.lineCap = "round";

      // Dark outer shadow
      ctx.strokeStyle = "#0a1217";
      ctx.lineWidth = width + 4;
      ctx.beginPath();
      points.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
      ctx.stroke();

      // Main brass tube body
      ctx.strokeStyle = P.brassDark;
      ctx.lineWidth = width;
      ctx.beginPath();
      points.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
      ctx.stroke();

      // Warm metallic center highlight
      ctx.strokeStyle = P.brassMid;
      ctx.lineWidth = Math.max(2, width * 0.56);
      ctx.beginPath();
      points.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
      ctx.stroke();

      ctx.strokeStyle = "rgba(248, 224, 160, 0.45)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      points.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py - 1.5) : ctx.lineTo(px, py - 1.5)));
      ctx.stroke();

      ctx.restore();
    }

    _drawFlange(ctx, x, y, vertical, P) {
      ctx.save();
      ctx.translate(x, y);
      if (!vertical) ctx.rotate(Math.PI / 2);
      ctx.fillStyle = P.brassDark;
      ctx.fillRect(-3.5, -8, 7, 16);
      ctx.fillStyle = P.brassLight;
      ctx.fillRect(-2, -7, 2.2, 14);
      ctx.restore();
    }

    _drawManifoldPipes(ctx, P) {
      const gt = LOCAL.glacierTank;
      const ft = LOCAL.floeTank;
      const u = LOCAL.utube;

      // Top gas/pressure-head pipes connecting tank domes directly to U-tube top ports
      this._drawBrassPipe(
        ctx,
        [
          [gt.cx, gt.bodyTop - gt.domeR],
          [gt.cx, -116],
          [ft.cx, -116],
          [ft.cx, ft.bodyTop - ft.domeR],
        ],
        8,
        P
      );
      this._drawBrassPipe(
        ctx,
        [
          [u.leftCx, -116],
          [u.leftCx, u.topY - 2],
        ],
        8,
        P
      );
      this._drawBrassPipe(
        ctx,
        [
          [u.rightCx, -116],
          [u.rightCx, u.topY - 2],
        ],
        8,
        P
      );

      // Animated cross-link flow stream when tanks are linked
      if (this.tanksLinked) {
        ctx.save();
        ctx.strokeStyle = "rgba(107, 224, 189, 0.85)";
        ctx.lineWidth = 2.4;
        ctx.setLineDash([5, 6]);
        ctx.lineDashOffset = -(this.flowPhase * 18);
        ctx.beginPath();
        ctx.moveTo(gt.cx + 8, -116);
        ctx.lineTo(ft.cx - 8, -116);
        ctx.stroke();
        ctx.restore();
      }

      // Interactive Cross-Link valve centered on the top tank manifold
      const linkHover = this.hoverComponent === "crossLink";
      ctx.fillStyle = this.tanksLinked ? "#3fbf9b" : linkHover ? P.brassLight : P.brassDark;
      ctx.beginPath();
      ctx.arc(u.midCx, -116, linkHover ? 8.5 : 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = this.tanksLinked ? "#aef2de" : P.brassMid;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = this.tanksLinked ? "#8ef0d2" : "rgba(210, 232, 240, 0.78)";
      ctx.font = "700 7px Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillText(this.tanksLinked ? "LINKED" : "LINK", u.midCx, -128);

      // Lower flanged liquid manifold lines coupling both tanks into the U-tube bay
      this._drawBrassPipe(
        ctx,
        [
          [gt.cx + gt.w / 2 - 2, 42],
          [u.leftCx - u.tubeW / 2 + 2, 42],
        ],
        9,
        P
      );
      this._drawFlange(ctx, gt.cx + gt.w / 2 + 4, 42, true, P);
      this._drawFlange(ctx, u.leftCx - u.tubeW / 2 - 4, 42, true, P);

      this._drawBrassPipe(
        ctx,
        [
          [ft.cx - ft.w / 2 + 2, 42],
          [u.rightCx + u.tubeW / 2 - 2, 42],
        ],
        9,
        P
      );
      this._drawFlange(ctx, ft.cx - ft.w / 2 - 4, 42, true, P);
      this._drawFlange(ctx, u.rightCx + u.tubeW / 2 + 4, 42, true, P);

      // Subtle animated directional flow ticks inside the lower manifold lines
      ctx.save();
      const dash = (this.flowPhase * 12) % 10;
      ctx.strokeStyle = "rgba(182, 238, 248, 0.5)";
      ctx.lineWidth = 2;
      ctx.setLineDash([3, 7]);
      ctx.lineDashOffset = -dash;
      ctx.beginPath();
      ctx.moveTo(gt.cx + gt.w / 2 + 5, 42);
      ctx.lineTo(u.leftCx - u.tubeW / 2 - 5, 42);
      ctx.moveTo(u.rightCx + u.tubeW / 2 + 5, 42);
      ctx.lineTo(ft.cx - ft.w / 2 - 5, 42);
      ctx.stroke();
      ctx.restore();

      // Horizontal brass feed bus linking FLOE tank over to the Analog Pressure Dial & Valve deck
      this._drawBrassPipe(
        ctx,
        [
          [ft.cx + ft.w / 2 - 2, -46],
          [LOCAL.dial.x - LOCAL.dial.bezelR + 2, -46],
        ],
        11,
        P
      );
      this._drawFlange(ctx, ft.cx + ft.w / 2 + 6, -46, true, P);
      this._drawFlange(ctx, 68, -46, true, P);

      // Feed drop from dial manifold down to the red Vent Valve wheel
      this._drawBrassPipe(
        ctx,
        [
          [ft.cx + ft.w / 2 - 2, 26],
          [68, 26],
          [LOCAL.valve.x, 26],
          [LOCAL.valve.x, LOCAL.valve.y],
        ],
        8,
        P
      );
      this._drawFlange(ctx, ft.cx + ft.w / 2 + 6, 26, true, P);
    }

    _drawPressureTank(ctx, P, particles, type) {
      const isGlacier = type === "glacier";
      const cfg = isGlacier ? LOCAL.glacierTank : LOCAL.floeTank;
      const cx = cfg.cx;
      const w = cfg.w;
      const x = cx - w / 2;
      const top = cfg.bodyTop;
      const bot = cfg.bodyBot;
      const h = bot - top;
      const domeR = cfg.domeR;

      const level = isGlacier ? this.glacierLevel : this.floeLevel;
      const pressureVal = isGlacier ? this.glacierPressure : this.pressure;
      const ripple = isGlacier ? this.glacierRipple : this.floeRipple;
      const isHover =
        this.hoverComponent === (isGlacier ? "glacierTank" : "floeTank");

      // Hover rim halo
      if (isHover) {
        ctx.save();
        ctx.strokeStyle = isGlacier
          ? "rgba(154, 228, 248, 0.55)"
          : "rgba(96, 212, 186, 0.55)";
        ctx.lineWidth = 3;
        this._roundRect(ctx, x - 4, top - domeR - 3, w + 8, h + domeR * 2 + 6, 18);
        ctx.stroke();
        ctx.restore();
      }

      // Cylindrical metallic cryo-tank shell
      const shellGrad = ctx.createLinearGradient(x, 0, x + w, 0);
      if (isGlacier) {
        shellGrad.addColorStop(0, "#1c3442");
        shellGrad.addColorStop(0.28, "#4c7488");
        shellGrad.addColorStop(0.6, "#2c4c5e");
        shellGrad.addColorStop(1, "#12232e");
      } else {
        shellGrad.addColorStop(0, "#142a30");
        shellGrad.addColorStop(0.28, "#38626c");
        shellGrad.addColorStop(0.6, "#214048");
        shellGrad.addColorStop(1, "#0d1c22");
      }
      ctx.fillStyle = shellGrad;
      this._roundRect(ctx, x, top - domeR, w, h + domeR * 2, 18);
      ctx.fill();

      // Shell outer edge
      ctx.strokeStyle = isGlacier ? "rgba(196, 234, 246, 0.34)" : "rgba(156, 214, 210, 0.28)";
      ctx.lineWidth = 1.4;
      this._roundRect(ctx, x, top - domeR, w, h + domeR * 2, 18);
      ctx.stroke();

      // Hoarfrost cap dusting the GLACIER tank top dome
      if (isGlacier) {
        ctx.fillStyle = "rgba(226, 246, 255, 0.65)";
        ctx.beginPath();
        ctx.ellipse(cx, top - domeR + 6, w * 0.38, 6, 0, Math.PI, Math.PI * 2);
        ctx.fill();
      }

      // Brass compression strap bands + rivets
      for (const bandY of [top + 8, bot - 8]) {
        ctx.fillStyle = P.brassDark;
        ctx.fillRect(x - 1, bandY - 4, w + 2, 8);
        ctx.fillStyle = P.brassMid;
        ctx.fillRect(x - 1, bandY - 3, w + 2, 3);
        ctx.fillStyle = P.brassLight;
        ctx.beginPath();
        ctx.arc(x + 7, bandY, 1.8, 0, Math.PI * 2);
        ctx.arc(x + w - 7, bandY, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }

      // Vertical cutaway glass sight window inside the pressure tank
      const sw = 28;
      const sx = cx - sw / 2;
      const sy = top + 16;
      const sh = h - 32;

      ctx.fillStyle = "#08141c";
      this._roundRect(ctx, sx - 2, sy - 2, sw + 4, sh + 4, 7);
      ctx.fill();

      ctx.save();
      this._roundRect(ctx, sx, sy, sw, sh, 5);
      ctx.clip();

      const liqH = Math.max(8, level * (sh - 4));
      const liqTop = sy + sh - liqH;
      const wave =
        Math.sin(this.meniscusPhase + (isGlacier ? 0.5 : 2.2)) * (1.8 + ripple * 4.2);

      const zone = this.getZone();
      const liqGrad = ctx.createLinearGradient(sx, liqTop, sx + sw, sy + sh);
      if (isGlacier) {
        liqGrad.addColorStop(0, "#b8f0ff");
        liqGrad.addColorStop(0.45, "#59b8d4");
        liqGrad.addColorStop(1, "#18516e");
      } else {
        const topColor =
          zone === "safe" ? P.liquidSafe : zone === "warn" ? P.liquidWarn : P.liquidDanger;
        liqGrad.addColorStop(0, topColor);
        liqGrad.addColorStop(1, "#0f424f");
      }

      ctx.fillStyle = liqGrad;
      ctx.beginPath();
      ctx.moveTo(sx, sy + sh + 4);
      ctx.lineTo(sx, liqTop + wave);
      ctx.quadraticCurveTo(cx, liqTop - wave + 3, sx + sw, liqTop + wave);
      ctx.lineTo(sx + sw, sy + sh + 4);
      ctx.closePath();
      ctx.fill();

      // Bright icy meniscus line
      ctx.strokeStyle = "rgba(240, 253, 255, 0.78)";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(sx, liqTop + wave);
      ctx.quadraticCurveTo(cx, liqTop - wave + 3, sx + sw, liqTop + wave);
      ctx.stroke();

      // Rising bubbles inside tank sight glass
      if (particles) {
        for (let i = 0; i < particles.bubbles.length; i += 1) {
          const b = particles.bubbles[i];
          if (b.tubeId !== type) continue;
          const bx = cx + b.offsetX * sw * 0.45 + Math.sin(b.wobblePhase) * 1.8;
          const by = sy + sh - b.progress * (liqH - 5);
          if (by > liqTop + 3) {
            ctx.fillStyle = "rgba(235, 252, 255, 0.52)";
            ctx.beginPath();
            ctx.arc(bx, by, b.radius, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // Sight-glass specular streak
      ctx.fillStyle = "rgba(255, 255, 255, 0.2)";
      ctx.fillRect(sx + 4, sy + 6, 3.5, sh - 12);
      ctx.restore();

      // Brass sight-glass frame
      ctx.strokeStyle = P.brassMid;
      ctx.lineWidth = 1.4;
      this._roundRect(ctx, sx, sy, sw, sh, 5);
      ctx.stroke();

      // Sight-glass tick notches
      ctx.strokeStyle = "rgba(220, 240, 246, 0.45)";
      ctx.lineWidth = 1;
      for (let i = 1; i < 4; i += 1) {
        const ty = sy + (i / 4) * sh;
        ctx.beginPath();
        ctx.moveTo(sx + sw - 5, ty);
        ctx.lineTo(sx + sw, ty);
        ctx.stroke();
      }

      // Tank nameplate & live kPa readout
      ctx.fillStyle = isGlacier ? "#d8f3fc" : "#d0f2ea";
      ctx.font = "700 9px Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillText(isGlacier ? "GLACIER" : "FLOE", cx, bot + domeR + 14);
      ctx.fillStyle = "rgba(218, 236, 242, 0.78)";
      ctx.font = "600 9px Consolas, monospace";
      const rate = isGlacier ? this.glacierRate : this.floeRate;
      const arrow = rate > 0.35 ? " ▲" : rate < -0.35 ? " ▼" : "";
      ctx.fillText(`${pressureVal.toFixed(0)} kPa${arrow}`, cx, bot + domeR + 25);
    }

    _drawUTubeManometer(ctx, P, particles) {
      const u = LOCAL.utube;
      const tubeW = u.tubeW;
      const tubeH = u.botY - u.topY;
      const leftX = u.leftCx - tubeW / 2;
      const rightX = u.rightCx - tubeW / 2;
      const isHover = this.hoverComponent === "utube";

      // Recessed dark slate backing behind U-tube
      ctx.fillStyle = "rgba(6, 12, 16, 0.76)";
      this._roundRect(ctx, u.hitX, u.hitY, u.hitW, u.hitH, 10);
      ctx.fill();

      if (isHover) {
        ctx.strokeStyle = "rgba(126, 214, 232, 0.5)";
        ctx.lineWidth = 1.6;
        this._roundRect(ctx, u.hitX, u.hitY, u.hitW, u.hitH, 10);
        ctx.stroke();
      }

      // Center ΔP graduated brass vernier scale between columns
      ctx.strokeStyle = "rgba(240, 202, 125, 0.42)";
      ctx.lineWidth = 1;
      for (let i = 0; i <= 10; i += 1) {
        const ty = u.botY - (i / 10) * tubeH;
        const isZero = i === 5;
        const len = isZero ? 18 : i % 2 === 0 ? 10 : 5;
        ctx.strokeStyle = isZero ? "rgba(240, 202, 125, 0.85)" : "rgba(217, 238, 242, 0.35)";
        ctx.beginPath();
        ctx.moveTo(u.midCx - len / 2, ty);
        ctx.lineTo(u.midCx + len / 2, ty);
        ctx.stroke();
      }
      ctx.fillStyle = "rgba(240, 202, 125, 0.85)";
      ctx.font = "700 8px Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillText("ΔP", u.midCx, u.topY - 2);

      // Glass U-bend liquid bridge joining the bottom of both columns
      ctx.save();
      ctx.strokeStyle = "rgba(176, 224, 234, 0.2)";
      ctx.lineWidth = 22;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(u.leftCx, u.botY - 2);
      ctx.quadraticCurveTo(u.leftCx, u.bridgeY, u.midCx, u.bridgeY);
      ctx.quadraticCurveTo(u.rightCx, u.bridgeY, u.rightCx, u.botY - 2);
      ctx.stroke();

      ctx.strokeStyle = "#165c6b";
      ctx.lineWidth = 16;
      ctx.beginPath();
      ctx.moveTo(u.leftCx, u.botY - 2);
      ctx.quadraticCurveTo(u.leftCx, u.bridgeY, u.midCx, u.bridgeY);
      ctx.quadraticCurveTo(u.rightCx, u.bridgeY, u.rightCx, u.botY - 2);
      ctx.stroke();
      ctx.restore();

      // Interactive brass equalizer / drain petcock centered beneath the U-bend
      const eqHover = this.hoverComponent === "equalizer" || this.equalizing;
      ctx.fillStyle = eqHover ? P.brassLight : P.brassDark;
      ctx.fillRect(u.midCx - 3, u.bridgeY + 7, 6, 7);
      ctx.fillStyle = eqHover ? "#6be0bd" : P.brassMid;
      ctx.fillRect(u.midCx - 8, u.bridgeY + 12, 16, 4);
      if (eqHover) {
        ctx.fillStyle = "rgba(107, 224, 189, 0.9)";
        ctx.font = "700 7px Consolas, monospace";
        ctx.textAlign = "center";
        ctx.fillText("EQ", u.midCx, u.bridgeY + 23);
      }

      const zone = this.getZone();
      const rightColor =
        zone === "safe" ? P.liquidSafe : zone === "warn" ? P.liquidWarn : P.liquidDanger;

      const cols = [
        { id: "left", x: leftX, cx: u.leftCx, level: this.leftCol, color: "#6ec9e2", label: "GLC" },
        { id: "right", x: rightX, cx: u.rightCx, level: this.rightCol, color: rightColor, label: "FLO" },
      ];

      const meniscusY = {};
      for (const col of cols) {
        ctx.fillStyle = P.glassTint;
        this._roundRect(ctx, col.x, u.topY, tubeW, tubeH, 9);
        ctx.fill();

        const liqH = Math.max(12, col.level * (tubeH - 10));
        const liqTop = u.botY - liqH;
        meniscusY[col.id] = liqTop;

        const waveAmp = 2.0 + this.utubeRipple * 4.5;
        const wave = Math.sin(this.meniscusPhase + (col.id === "left" ? 0 : Math.PI)) * waveAmp;

        ctx.save();
        this._roundRect(ctx, col.x + 2.5, u.topY + 2.5, tubeW - 5, tubeH - 5, 7);
        ctx.clip();

        const liqGrad = ctx.createLinearGradient(col.x, liqTop, col.x + tubeW, u.botY);
        liqGrad.addColorStop(0, col.color);
        liqGrad.addColorStop(1, P.liquidDeep);
        ctx.fillStyle = liqGrad;

        ctx.beginPath();
        ctx.moveTo(col.x, u.botY + 4);
        ctx.lineTo(col.x, liqTop + wave);
        ctx.quadraticCurveTo(col.cx, liqTop - wave + 3, col.x + tubeW, liqTop + wave);
        ctx.lineTo(col.x + tubeW, u.botY + 4);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = "rgba(235, 252, 255, 0.84)";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(col.x + 2, liqTop + wave);
        ctx.quadraticCurveTo(col.cx, liqTop - wave + 3, col.x + tubeW - 2, liqTop + wave);
        ctx.stroke();

        // Subtle secondary inner wave crest for richer liquid depth
        ctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(col.x + 3, liqTop + wave + 5);
        ctx.quadraticCurveTo(col.cx, liqTop - wave + 9, col.x + tubeW - 3, liqTop + wave + 5);
        ctx.stroke();

        if (particles) {
          for (let i = 0; i < particles.bubbles.length; i += 1) {
            const b = particles.bubbles[i];
            if (b.tubeId !== col.id) continue;
            const bx = col.cx + b.offsetX * tubeW * 0.48 + Math.sin(b.wobblePhase) * 1.8;
            const by = u.botY - b.progress * (liqH - 6);
            if (by > liqTop + 3) {
              ctx.fillStyle = "rgba(230, 252, 255, 0.55)";
              ctx.beginPath();
              ctx.arc(bx, by, b.radius, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
        ctx.restore();

        // Glass specular streak
        ctx.fillStyle = "rgba(255, 255, 255, 0.22)";
        ctx.fillRect(col.x + 5, u.topY + 10, 3.5, tubeH - 22);

        // Brass top & bottom collars
        ctx.fillStyle = P.brassMid;
        ctx.fillRect(col.x - 2, u.topY - 4, tubeW + 4, 8);
        ctx.fillRect(col.x - 2, u.botY - 4, tubeW + 4, 8);

        ctx.fillStyle = "rgba(205, 224, 230, 0.8)";
        ctx.font = "600 8px Consolas, monospace";
        ctx.textAlign = "center";
        ctx.fillText(col.label, col.cx, u.topY - 12);
      }

      // Center ΔP zero-balance datum line across the U-tube bay
      const zeroY = (u.topY + u.botY) * 0.5;
      ctx.save();
      ctx.strokeStyle = this.isBalanced
        ? "rgba(87, 199, 168, 0.92)"
        : "rgba(240, 202, 125, 0.42)";
      ctx.lineWidth = this.isBalanced ? 2 : 1;
      ctx.setLineDash(this.isBalanced ? [] : [3, 3]);
      ctx.beginPath();
      ctx.moveTo(u.leftCx - tubeW / 2 - 2, zeroY);
      ctx.lineTo(u.rightCx + tubeW / 2 + 2, zeroY);
      ctx.stroke();
      ctx.restore();

      // Live meniscus differential bracket, directional arrow & Δh badge
      const diffPx = Math.abs(meniscusY.left - meniscusY.right);
      if (diffPx > 4) {
        const absDiff = Math.abs(this.deltaP);
        const diffColor =
          absDiff < 16 ? P.safeZone : absDiff < 32 ? P.warnZone : P.dangerZone;
        const midY = (meniscusY.left + meniscusY.right) * 0.5;

        ctx.save();
        ctx.strokeStyle = diffColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(u.midCx, meniscusY.left);
        ctx.lineTo(u.midCx, meniscusY.right);
        ctx.stroke();

        // Horizontal ticks pointing into each meniscus
        ctx.beginPath();
        ctx.moveTo(u.leftCx + tubeW / 2, meniscusY.left);
        ctx.lineTo(u.midCx, meniscusY.left);
        ctx.moveTo(u.midCx, meniscusY.right);
        ctx.lineTo(u.rightCx - tubeW / 2, meniscusY.right);
        ctx.stroke();

        ctx.fillStyle = diffColor;
        ctx.beginPath();
        ctx.arc(u.midCx, meniscusY.left, 2.4, 0, Math.PI * 2);
        ctx.arc(u.midCx, meniscusY.right, 2.4, 0, Math.PI * 2);
        ctx.fill();

        // Compact floating ΔP badge when columns have clear separation
        if (diffPx > 18) {
          const badgeText = `${this.deltaP >= 0 ? "+" : ""}${Math.round(this.deltaP)}`;
          ctx.fillStyle = "rgba(8, 16, 22, 0.9)";
          this._roundRect(ctx, u.midCx - 13, midY - 7, 26, 14, 3);
          ctx.fill();
          ctx.strokeStyle = diffColor;
          ctx.lineWidth = 1;
          this._roundRect(ctx, u.midCx - 13, midY - 7, 26, 14, 3);
          ctx.stroke();

          ctx.fillStyle = diffColor;
          ctx.font = "700 8px Consolas, monospace";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(badgeText, u.midCx, midY + 0.5);
          ctx.textBaseline = "alphabetic";
        }
        ctx.restore();
      }
    }

    _drawPressureDial(ctx, P) {
      const cfg = FM.CONFIG.MANOMETER;
      const dx = LOCAL.dial.x;
      const dy = LOCAL.dial.y;
      const r = LOCAL.dial.r;
      const isHover = this.hoverComponent === "dial";
      const zone = this.getZone();
      const isCritical = zone === "danger";
      const pulse = 0.5 + 0.5 * Math.sin(this.warningPulse);

      // Pulsing critical redline outer aura
      if (isCritical) {
        ctx.save();
        ctx.strokeStyle = `rgba(224, 90, 77, ${0.32 + pulse * 0.58})`;
        ctx.lineWidth = 4 + pulse * 3;
        ctx.beginPath();
        ctx.arc(dx, dy, LOCAL.dial.bezelR + 5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (isHover || this.dialTapFlash > 0.02) {
        ctx.save();
        ctx.strokeStyle =
          this.dialTapFlash > 0.02
            ? `rgba(240, 202, 125, ${0.48 * this.dialTapFlash})`
            : "rgba(240, 202, 125, 0.34)";
        ctx.lineWidth = 3 + (1 - this.dialTapFlash) * 4;
        ctx.beginPath();
        ctx.arc(dx, dy, LOCAL.dial.bezelR + 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      const bezelGrad = ctx.createRadialGradient(dx - 16, dy - 18, 8, dx, dy, LOCAL.dial.bezelR + 2);
      bezelGrad.addColorStop(0, P.brassLight);
      bezelGrad.addColorStop(0.65, P.brassMid);
      bezelGrad.addColorStop(1, P.brassDark);
      ctx.fillStyle = bezelGrad;
      ctx.beginPath();
      ctx.arc(dx, dy, LOCAL.dial.bezelR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = P.creamDial;
      ctx.beginPath();
      ctx.arc(dx, dy, r, 0, Math.PI * 2);
      ctx.fill();

      const startAngle = Math.PI * 0.78;
      const endAngle = Math.PI * 2.22;
      const toAngle = (val) =>
        startAngle + ((val - cfg.minPressure) / (cfg.maxPressure - cfg.minPressure)) * (endAngle - startAngle);

      // Colored pressure bands: danger / warn / safe / warn / danger
      const bands = [
        [cfg.minPressure, cfg.warnBandLow, P.dangerZone],
        [cfg.warnBandLow, cfg.safeBandLow, P.warnZone],
        [cfg.safeBandLow, cfg.safeBandHigh, P.safeZone],
        [cfg.safeBandHigh, cfg.warnBandHigh, P.warnZone],
        [cfg.warnBandHigh, cfg.maxPressure, P.dangerZone],
      ];
      for (const [lo, hi, color] of bands) {
        ctx.strokeStyle = color;
        ctx.lineWidth = 7.5;
        ctx.beginPath();
        ctx.arc(dx, dy, r - 10, toAngle(lo), toAngle(hi));
        ctx.stroke();
      }

      // Prominent crimson REDLINE threshold pins (low & high)
      for (const threshold of [cfg.warnBandLow, cfg.warnBandHigh]) {
        const ta = toAngle(threshold);
        ctx.strokeStyle = "#b8291f";
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(dx + Math.cos(ta) * (r - 19), dy + Math.sin(ta) * (r - 19));
        ctx.lineTo(dx + Math.cos(ta) * (r - 3), dy + Math.sin(ta) * (r - 3));
        ctx.stroke();
      }

      // Tick marks & numbers
      ctx.strokeStyle = P.dialInk;
      ctx.fillStyle = P.dialInk;
      ctx.font = "700 8.5px Consolas, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      for (let p = 0; p <= cfg.maxPressure; p += 10) {
        const a = toAngle(p);
        const major = p % 20 === 0;
        const inner = major ? r - 20 : r - 15;
        const outer = r - 6;
        ctx.lineWidth = major ? 1.8 : 1;
        ctx.beginPath();
        ctx.moveTo(dx + Math.cos(a) * inner, dy + Math.sin(a) * inner);
        ctx.lineTo(dx + Math.cos(a) * outer, dy + Math.sin(a) * outer);
        ctx.stroke();

        if (major) {
          ctx.fillStyle = p >= cfg.warnBandHigh || p <= cfg.warnBandLow ? "#9e261d" : P.dialInk;
          ctx.fillText(String(p), dx + Math.cos(a) * (r - 29), dy + Math.sin(a) * (r - 29));
        }
      }

      // Recessed digital pressure readout window inside lower dial face
      const winW = 46;
      const winH = 15;
      const winX = dx - winW / 2;
      const winY = dy + 16;
      ctx.fillStyle = "#111b21";
      this._roundRect(ctx, winX, winY, winW, winH, 3);
      ctx.fill();
      ctx.strokeStyle = isCritical ? P.dangerZone : "rgba(212, 166, 86, 0.55)";
      ctx.lineWidth = 1;
      this._roundRect(ctx, winX, winY, winW, winH, 3);
      ctx.stroke();

      ctx.fillStyle =
        zone === "safe" ? "#6be0bd" : zone === "warn" ? "#f5be5b" : "#ff7b6b";
      ctx.font = "700 9.5px Consolas, monospace";
      ctx.fillText(this.pressure.toFixed(1), dx, winY + winH / 2 + 0.5);

      ctx.fillStyle = "#48545c";
      ctx.font = "700 7px Consolas, monospace";
      ctx.fillText("FLOE kPa", dx, dy - 16);

      // Dual pilot indicator lamps (SAFE / CRIT)
      const lampY = dy + 39;
      ctx.fillStyle = zone === "safe" ? "#48d4aa" : "#22403a";
      ctx.beginPath();
      ctx.arc(dx - 11, lampY, 3.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = isCritical ? `rgba(255, 86, 70, ${0.55 + pulse * 0.45})` : "#45211e";
      ctx.beginPath();
      ctx.arc(dx + 11, lampY, 3.8, 0, Math.PI * 2);
      ctx.fill();

      // Peak-hold crimson tell-tale needle
      const pa = toAngle(clamp(this.peakPressure, cfg.minPressure, cfg.maxPressure));
      ctx.save();
      ctx.translate(dx, dy);
      ctx.rotate(pa);
      ctx.strokeStyle = "rgba(196, 48, 38, 0.85)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(8, 0);
      ctx.lineTo(r - 11, 0);
      ctx.stroke();
      ctx.restore();

      // Primary damped spring needle
      const na = toAngle(clamp(this.needlePressure, cfg.minPressure, cfg.maxPressure));
      ctx.save();
      ctx.translate(dx, dy);
      ctx.rotate(na);
      ctx.fillStyle = "rgba(0,0,0,0.22)";
      ctx.beginPath();
      ctx.moveTo(-12, 3.5);
      ctx.lineTo(r - 10, 2);
      ctx.lineTo(-12, -1);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = isCritical ? "#a8241c" : "#1d2226";
      ctx.beginPath();
      ctx.moveTo(-12, 2.6);
      ctx.lineTo(r - 10, 0);
      ctx.lineTo(-12, -2.6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = P.brassDark;
      ctx.beginPath();
      ctx.arc(dx, dy, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = P.brassLight;
      ctx.beginPath();
      ctx.arc(dx - 1.5, dy - 1.5, 3.5, 0, Math.PI * 2);
      ctx.fill();

      if (this.dialTapFlash > 0.05) {
        ctx.fillStyle = `rgba(255, 255, 255, ${0.14 * this.dialTapFlash})`;
        ctx.beginPath();
        ctx.arc(dx, dy, r - 2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Critical redline alert badge directly beneath the dial when in danger zone
      if (isCritical) {
        const label = this.pressure > cfg.warnBandHigh ? "HIGH REDLINE" : "LOW PRESSURE";
        ctx.fillStyle = `rgba(180, 42, 34, ${0.72 + pulse * 0.25})`;
        this._roundRect(ctx, dx - 40, dy + LOCAL.dial.bezelR - 14, 80, 15, 4);
        ctx.fill();
        ctx.fillStyle = "#fff1ee";
        ctx.font = "700 8.5px Consolas, monospace";
        ctx.fillText(label, dx, dy + LOCAL.dial.bezelR - 6);
      }
      ctx.textBaseline = "alphabetic";
    }

    _drawIntakeSlider(ctx, P) {
      const cfg = FM.CONFIG.MANOMETER;
      const { x, y, w, h } = LOCAL.intake;
      const t = (this.intakeDamp - cfg.intakeDampMin) / (cfg.intakeDampMax - cfg.intakeDampMin);
      const knobX = x + t * w;
      const isActive = this.hoverComponent === "intake" || this.activeComponent === "intake";

      ctx.fillStyle = isActive ? P.brassLight : "rgba(205, 224, 230, 0.78)";
      ctx.font = "600 9px Consolas, monospace";
      ctx.textAlign = "left";
      ctx.fillText("INTAKE", x, y - 12);
      ctx.textAlign = "right";
      ctx.fillText(`${Math.round(this.intakeDamp * 100)}%`, x + w, y - 12);

      ctx.fillStyle = "#0b141a";
      this._roundRect(ctx, x, y - h / 2, w, h, 5);
      ctx.fill();
      ctx.strokeStyle = isActive ? "rgba(240, 202, 125, 0.65)" : "rgba(142, 179, 189, 0.25)";
      ctx.lineWidth = 1;
      this._roundRect(ctx, x, y - h / 2, w, h, 5);
      ctx.stroke();

      ctx.fillStyle = P.brassMid;
      this._roundRect(ctx, x + 2, y - h / 2 + 2, Math.max(4, (w - 4) * t), h - 4, 3);
      ctx.fill();

      ctx.fillStyle = isActive ? P.brassLight : P.brassMid;
      ctx.beginPath();
      ctx.arc(knobX, y, isActive ? 7.5 : 6.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = P.brassDark;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    _drawPumpButton(ctx, P) {
      const { x, y, w, h } = LOCAL.pump;
      const pressOffset = this.pumpPressed * 2.5;
      const isHover = this.hoverComponent === "pump";
      const isDown = this.pumpPressed > 0.2;

      ctx.fillStyle = "#0c151b";
      this._roundRect(ctx, x - 2, y - 2, w + 4, h + 4, 6);
      ctx.fill();

      const grad = ctx.createLinearGradient(x, y + pressOffset, x, y + h);
      if (isDown) {
        grad.addColorStop(0, "#b8822e");
        grad.addColorStop(1, "#7c561f");
      } else if (isHover) {
        grad.addColorStop(0, "#f5d78f");
        grad.addColorStop(1, "#c89238");
      } else {
        grad.addColorStop(0, "#e3b864");
        grad.addColorStop(1, "#9d702a");
      }

      ctx.fillStyle = grad;
      this._roundRect(ctx, x, y + pressOffset, w, h - pressOffset * 0.6, 5);
      ctx.fill();

      ctx.strokeStyle = isHover || isDown ? "#f7e0a3" : "rgba(240, 202, 125, 0.5)";
      ctx.lineWidth = 1.1;
      this._roundRect(ctx, x + 0.5, y + pressOffset + 0.5, w - 1, h - pressOffset * 0.6 - 1, 4.5);
      ctx.stroke();

      ctx.fillStyle = "#171108";
      ctx.font = "700 10px Consolas, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("▲ PUMP", x + w / 2, y + h * 0.5 + pressOffset * 0.6);
      ctx.textBaseline = "alphabetic";
    }

    _drawValveWheel(ctx, P) {
      const vx = LOCAL.valve.x;
      const vy = LOCAL.valve.y;
      const r = LOCAL.valve.r;
      const isActive = this.hoverComponent === "valve" || this.draggingValve;

      if (isActive || this.valveTrim > 0.02) {
        ctx.save();
        ctx.strokeStyle = isActive
          ? "rgba(235, 118, 102, 0.55)"
          : "rgba(235, 118, 102, 0.28)";
        ctx.lineWidth = isActive ? 3 : 2;
        ctx.beginPath();
        ctx.arc(vx, vy, r + 6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      ctx.fillStyle = isActive ? "#ffd1c8" : "rgba(205, 224, 230, 0.78)";
      ctx.font = "600 9px Consolas, monospace";
      ctx.textAlign = "center";
      const pct = Math.round(this.valveOpen * 100);
      ctx.fillText(this.valveTrim > 0.01 ? `VENT ${pct}%*` : `VENT ${pct}%`, vx, vy + r + 14);

      ctx.save();
      ctx.translate(vx, vy);
      ctx.rotate(this.valveAngle);

      ctx.strokeStyle = "#8a2f26";
      ctx.lineWidth = 4.6;
      for (let i = 0; i < 4; i += 1) {
        const a = (i * Math.PI) / 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        ctx.stroke();
      }

      ctx.strokeStyle = this.valveOpen > 0.1 || isActive ? "#de5d50" : "#a63d32";
      ctx.lineWidth = 6.2;
      ctx.beginPath();
      ctx.arc(0, 0, r - 2, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = "rgba(255, 214, 200, 0.4)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, r - 4, -Math.PI * 0.8, -Math.PI * 0.1);
      ctx.stroke();

      ctx.fillStyle = P.brassMid;
      ctx.beginPath();
      ctx.arc(0, 0, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = P.brassLight;
      ctx.beginPath();
      ctx.arc(-2, -2, 3, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    _drawBottomStatusDeck(ctx, P) {
      // Left: ΔP (FLOE - GLACIER) differential readout pill
      const dpX = -236;
      const dpY = 122;
      const dpW = 246;
      const dpH = 22;

      ctx.fillStyle = "rgba(8, 15, 20, 0.85)";
      this._roundRect(ctx, dpX, dpY, dpW, dpH, 5);
      ctx.fill();
      ctx.strokeStyle = "rgba(240, 202, 125, 0.28)";
      ctx.lineWidth = 1;
      this._roundRect(ctx, dpX, dpY, dpW, dpH, 5);
      ctx.stroke();

      const sign = this.deltaP >= 0 ? "+" : "";
      const absDiff = Math.abs(this.deltaP);
      const diffColor = absDiff < 16 ? P.safeZone : absDiff < 32 ? P.warnZone : P.dangerZone;

      ctx.font = "600 9.5px Consolas, monospace";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(210, 232, 240, 0.78)";
      ctx.fillText("ΔP  FLOE − GLACIER", dpX + 10, dpY + dpH / 2);

      ctx.textAlign = "right";
      ctx.fillStyle = this.isBalanced ? P.safeZone : diffColor;
      const statusText = this.isBalanced
        ? `BALANCED · ${this.balanceTime.toFixed(1)}s`
        : `${sign}${this.deltaP.toFixed(1)} kPa`;
      ctx.fillText(statusText, dpX + dpW - 10, dpY + dpH / 2);
      ctx.textBaseline = "alphabetic";

      // Right: Station stability bar
      const sx = 32;
      const sy = 132;
      const sw = 204;
      const sh = 8;

      ctx.fillStyle = "rgba(8, 15, 20, 0.85)";
      this._roundRect(ctx, sx, sy, sw, sh, 4);
      ctx.fill();

      const ratio = clamp(this.stability / 100, 0, 1);
      ctx.fillStyle =
        ratio > 0.6 ? P.safeZone : ratio > 0.3 ? P.warnZone : P.dangerZone;
      this._roundRect(ctx, sx + 1, sy + 1, (sw - 2) * ratio, sh - 2, 3);
      ctx.fill();

      ctx.fillStyle = "rgba(217, 238, 242, 0.68)";
      ctx.font = "600 9px Consolas, monospace";
      ctx.textAlign = "left";
      ctx.fillText("STABILITY", sx, sy - 4);
      ctx.textAlign = "right";
      ctx.fillText(`${Math.round(this.stability)}%`, sx + sw, sy - 4);
    }

    _roundRect(ctx, x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    }
  }

  FM.ManometerStation = ManometerStation;
})(window);
