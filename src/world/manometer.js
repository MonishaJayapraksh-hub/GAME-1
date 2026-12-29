/**
 * Central Fjord Manometer station:
 * iron/slate mounting plate, twin-column glass U-tube liquid manometer,
 * intake pipe connected to the fjord, damped analog brass dial,
 * interactive steam release valve wheel, draggable intake baffle slider,
 * manual brass pump button, and station stability readout.
 */
(function (root) {
  const FM = (root.FjordManometer = root.FjordManometer || {});

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  // Canonical local-space hit regions inside the 360x310 station plate
  const LOCAL = {
    plateW: 360,
    plateH: 310,
    dial: { x: 72, y: -42, r: 78 },
    utube: { x: -126, y: -102, w: 100, h: 196 },
    valve: { x: 108, y: 74, r: 29 },
    intake: { x: -2, y: 68, w: 66, h: 10 },
    pump: { x: -2, y: 92, w: 66, h: 24 },
    ventNozzle: { x: 149, y: -134 },
  };

  class ManometerStation {
    constructor() {
      this.layout = { cx: 0, cy: 0, scale: 1, valveX: 0, valveY: 0, valveR: 29, ventX: 0, ventY: 0 };
      this.reset();
    }

    reset() {
      const cfg = FM.CONFIG.MANOMETER;
      this.pressure = cfg.targetPressure;
      this.needlePressure = cfg.targetPressure;
      this.needleVel = 0;

      // Differential column heights (normalized 0..1)
      this.leftCol = 0.45;
      this.leftVel = 0;
      this.rightCol = 0.45;
      this.rightVel = 0;

      this.valveOpen = 0;         // current actual opening 0..1
      this.valveTrim = 0;         // wheel/drag steady setpoint 0..1
      this.valveAngle = 0;
      this.intakeDamp = 0.72;     // 0.25..1.0
      this.stability = 100;       // 0..100%
      this.warningPulse = 0;
      this.bubbleTimer = 0;
      this.meniscusPhase = 0;

      // Interactive pointer/hover state
      this.hoverComponent = null; // "valve" | "intake" | "pump" | "dial" | "utube" | null
      this.activeComponent = null;
      this.draggingValve = false;
      this.dragStartY = 0;
      this.dragStartTrim = 0;
      this.pumpPressed = 0;       // visual 0..1 depression animation
      this.dialTapFlash = 0;      // visual 0..1 glass tap ring flash
      this.utubeRipple = 0;       // visual impulse on liquid meniscus
    }

    computeLayout(width, height, viewport) {
      const plateBaseW = LOCAL.plateW;
      const plateBaseH = LOCAL.plateH;
      const safeTop = viewport ? viewport.safeTop : 76;
      const safeBottom = viewport ? viewport.safeBottom : 56;
      const safeW = viewport ? viewport.safeWidth : Math.max(1, width - 40);
      const safeH = viewport ? viewport.safeHeight : Math.max(1, height - safeTop - safeBottom);

      const isPortrait = viewport ? viewport.isPortrait : height > width;
      const maxScaleW = safeW / (plateBaseW + 24);
      const maxScaleH = safeH / (plateBaseH + 22);
      const vistaTargetScale = isPortrait
        ? Math.min(safeW / (plateBaseW + 44), height / 690)
        : Math.min(width / 1080, height / 690);
      const scale = clamp(Math.min(maxScaleW, maxScaleH, vistaTargetScale), 0.48, 1.12);

      const plateW = plateBaseW * scale;
      const plateH = plateBaseH * scale;
      const cx = width * 0.5;

      const idealCy = height * 0.65;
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
      if (Math.hypot(p.x - LOCAL.valve.x, p.y - LOCAL.valve.y) <= LOCAL.valve.r * 1.32) {
        return "valve";
      }

      // 2. Intake baffle slider track + generous touch padding
      if (
        p.x >= LOCAL.intake.x - 10 &&
        p.x <= LOCAL.intake.x + LOCAL.intake.w + 10 &&
        p.y >= LOCAL.intake.y - 16 &&
        p.y <= LOCAL.intake.y + 16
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
      if (Math.hypot(p.x - LOCAL.dial.x, p.y - LOCAL.dial.y) <= LOCAL.dial.r + 6) {
        return "dial";
      }

      // 5. Glass U-tube columns
      if (
        p.x >= LOCAL.utube.x &&
        p.x <= LOCAL.utube.x + LOCAL.utube.w &&
        p.y >= LOCAL.utube.y &&
        p.y <= LOCAL.utube.y + LOCAL.utube.h
      ) {
        return "utube";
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
        this.pressure = clamp(this.pressure + 4.5, FM.CONFIG.MANOMETER.minPressure, FM.CONFIG.MANOMETER.maxPressure);
        if (particles) {
          particles.emitBubble("right", 0.3 + Math.random() * 0.4);
          particles.emitBubble("right", 0.3 + Math.random() * 0.4);
        }
        if (audio) audio.playPumpThump();
        return comp;
      }

      if (comp === "dial") {
        // Classic analog gauge glass tap sends a crisp wobble through the needle
        const impulse = (Math.random() < 0.5 ? -1 : 1) * (160 + Math.random() * 90);
        this.needleVel += impulse;
        this.dialTapFlash = 1.0;
        if (audio) audio.playDialTap();
        return comp;
      }

      if (comp === "utube") {
        const local = this.screenToLocal(x, y);
        const tube = local.x < -76 ? "left" : "right";
        this.utubeRipple = 1.0;
        if (tube === "left") this.leftVel += (Math.random() < 0.5 ? -0.9 : 0.9);
        else this.rightVel += (Math.random() < 0.5 ? -0.9 : 0.9);
        if (particles) {
          for (let i = 0; i < 5; i += 1) {
            particles.emitBubble(tube, Math.random());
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
        // Dragging up/down smoothly throttles the valve trim if dragged beyond 6px
        const dy = this.dragStartY - y;
        if (Math.abs(dy) > 6) {
          this.valveTrim = clamp(this.dragStartTrim + dy / 110, 0, 1);
        }
        this.hoverComponent = "valve";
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
      this.activeComponent = null;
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

      // Intake baffle adjustment (A/← reduces surge sensitivity, D/→ opens intake)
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

      // Valve opening combines steady wheel/drag trim and active hold (Space/S/↓ or holding valve)
      const holdValve = controls.vent || this.draggingValve;
      const keyValveTarget = controls.vent ? (controls.precision ? 0.48 : 1.0) : 0;
      const targetValve = Math.max(this.valveTrim, holdValve ? Math.max(keyValveTarget, 1.0) : 0);
      this.valveOpen += (targetValve - this.valveOpen) * Math.min(1, dt * 10);
      this.valveAngle += this.valveOpen * dt * 6.5;

      // Manual pump button active via W/↑ or pressing the brass button
      const pumping = controls.pump || this.activeComponent === "pump";
      this.pumpPressed += ((pumping ? 1 : 0) - this.pumpPressed) * Math.min(1, dt * 18);

      // Baseline pressure driven by live fjord tide & surges
      const fjordTarget =
        cfg.ambientPressureBase + fjord.tideHeight * cfg.tidePressureFactor * this.intakeDamp;

      // Passive equalization toward fjord intake pressure
      this.pressure += (fjordTarget - this.pressure) * cfg.naturalDecay * this.intakeDamp * dt;

      // Active pump & release valve
      if (pumping) {
        this.pressure += cfg.pumpRate * rateScale * dt;
      }
      if (this.valveOpen > 0.02) {
        this.pressure -= cfg.ventRate * this.valveOpen * dt;
      }

      this.pressure = clamp(this.pressure, cfg.minPressure, cfg.maxPressure);

      // Spring-damper analog needle physics
      const needleErr = this.pressure - this.needlePressure;
      const needleAccel =
        needleErr * cfg.needleStiffness - this.needleVel * cfg.needleDamping;
      this.needleVel += needleAccel * dt;
      this.needlePressure += this.needleVel * dt;

      // Twin-column U-tube physics
      const leftTarget = clamp((fjordTarget - cfg.minPressure) / cfg.maxPressure, 0.08, 0.94);
      const rightTarget = clamp((this.pressure - cfg.minPressure) / cfg.maxPressure, 0.08, 0.94);

      this.leftVel +=
        ((leftTarget - this.leftCol) * cfg.columnStiffness - this.leftVel * cfg.columnDamping) * dt;
      this.leftCol = clamp(this.leftCol + this.leftVel * dt, 0.06, 0.96);

      this.rightVel +=
        ((rightTarget - this.rightCol) * cfg.columnStiffness - this.rightVel * cfg.columnDamping) * dt;
      this.rightCol = clamp(this.rightCol + this.rightVel * dt, 0.06, 0.96);

      this.meniscusPhase += dt * (2.6 + Math.abs(fjord.surge) * 1.4 + this.utubeRipple * 7.5);
      this.dialTapFlash = Math.max(0, this.dialTapFlash - dt * 3.2);
      this.utubeRipple = Math.max(0, this.utubeRipple - dt * 2.1);

      // Stability feedback
      const zone = this.getZone();
      if (zone === "danger") {
        this.stability = clamp(this.stability - cfg.stabilityDrainRate * dt, 0, 100);
        this.warningPulse += dt * 7;
      } else if (zone === "warn") {
        this.warningPulse += dt * 3;
      } else {
        this.stability = clamp(this.stability + cfg.stabilityRecoverRate * dt, 0, 100);
        this.warningPulse = 0;
      }

      // Emit steam & bubbles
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
          this.bubbleTimer = pumping ? 0.11 : zone === "danger" ? 0.14 : 0.32;
          particles.emitBubble(pumping ? "right" : Math.random() < 0.5 ? "left" : "right", Math.random());
        }
      }
    }

    render(ctx, particles) {
      const { cx, cy, scale } = this.layout;
      const P = FM.CONFIG.PALETTE;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(scale, scale);

      this._drawPipes(ctx, P);
      this._drawMountingPlate(ctx, P);
      this._drawUTubeManometer(ctx, P, particles);
      this._drawPressureDial(ctx, P);
      this._drawIntakeSlider(ctx, P);
      this._drawPumpButton(ctx, P);
      this._drawValveWheel(ctx, P);
      this._drawStabilityBar(ctx, P);

      ctx.restore();
    }

    _drawPipes(ctx, P) {
      const pipeGrad = ctx.createLinearGradient(-122, 0, -90, 0);
      pipeGrad.addColorStop(0, "#101c22");
      pipeGrad.addColorStop(0.35, "#3a505d");
      pipeGrad.addColorStop(0.7, "#1e2e38");
      pipeGrad.addColorStop(1, "#0d161b");

      ctx.fillStyle = pipeGrad;
      ctx.fillRect(-120, 120, 26, 260);
      ctx.fillStyle = P.brassDark;
      ctx.fillRect(-126, 146, 38, 12);
      ctx.fillStyle = P.brassMid;
      ctx.fillRect(-126, 146, 38, 4);

      ctx.fillStyle = "rgba(218, 244, 252, 0.72)";
      for (const ix of [-121, -110, -96]) {
        const len = ix === -110 ? 11 : 7;
        ctx.beginPath();
        ctx.moveTo(ix - 2, 158);
        ctx.lineTo(ix, 158 + len);
        ctx.lineTo(ix + 2, 158);
        ctx.closePath();
        ctx.fill();
      }

      // Exhaust / steam vent riser
      ctx.fillStyle = pipeGrad;
      ctx.fillRect(138, -124, 22, 190);
      ctx.fillStyle = P.brassMid;
      ctx.beginPath();
      ctx.moveTo(135, -122);
      ctx.lineTo(163, -122);
      ctx.lineTo(158, -134);
      ctx.lineTo(140, -134);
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
      ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
      this._roundRect(ctx, x + 6, y + 10, w, h, r);
      ctx.fill();
      ctx.restore();

      const plateGrad = ctx.createLinearGradient(x, y, x, y + h);
      plateGrad.addColorStop(0, "#243540");
      plateGrad.addColorStop(0.5, P.ironPlate);
      plateGrad.addColorStop(1, "#121c22");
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

      const rivets = [
        [x + 18, y + 18],
        [x + w - 18, y + 18],
        [x + 18, y + h - 18],
        [x + w - 18, y + h - 18],
      ];
      for (const [rx, ry] of rivets) {
        ctx.fillStyle = P.brassDark;
        ctx.beginPath();
        ctx.arc(rx, ry, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = P.brassLight;
        ctx.beginPath();
        ctx.arc(rx - 1.5, ry - 1.5, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = "rgba(240, 202, 125, 0.85)";
      ctx.font = "600 10px Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillText("FJORD STATION IV  ·  MANOMETER", 0, y + 23);

      // Subtle snow/hoarfrost drifts resting on the top brass rim
      ctx.fillStyle = "rgba(232, 246, 252, 0.74)";
      ctx.beginPath();
      ctx.moveTo(x + 28, y + 2);
      ctx.quadraticCurveTo(x + 74, y - 8, x + 126, y + 1);
      ctx.quadraticCurveTo(x + 150, y - 3, x + 178, y + 2);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(x + 232, y + 2);
      ctx.quadraticCurveTo(x + 280, y - 7, x + 328, y + 2);
      ctx.closePath();
      ctx.fill();
    }

    _drawUTubeManometer(ctx, P, particles) {
      const tubeW = 30;
      const tubeH = 186;
      const topY = -98;
      const botY = topY + tubeH;
      const leftX = -122;
      const rightX = -60;
      const bridgeY = botY + 12;

      const isHover = this.hoverComponent === "utube";

      ctx.fillStyle = "rgba(6, 12, 16, 0.7)";
      this._roundRect(ctx, leftX - 18, topY - 14, 128, tubeH + 46, 10);
      ctx.fill();

      if (isHover) {
        ctx.strokeStyle = "rgba(126, 214, 232, 0.42)";
        ctx.lineWidth = 1.6;
        this._roundRect(ctx, leftX - 18, topY - 14, 128, tubeH + 46, 10);
        ctx.stroke();
      }

      ctx.strokeStyle = "rgba(217, 238, 242, 0.35)";
      ctx.lineWidth = 1;
      for (let i = 0; i <= 10; i += 1) {
        const ty = botY - (i / 10) * tubeH;
        const tickLen = i % 5 === 0 ? 10 : 5;
        ctx.beginPath();
        ctx.moveTo(-76 - tickLen / 2, ty);
        ctx.lineTo(-76 + tickLen / 2, ty);
        ctx.stroke();
      }

      ctx.strokeStyle = "#165c6b";
      ctx.lineWidth = 22;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(leftX + tubeW / 2, botY - 4);
      ctx.quadraticCurveTo(leftX + tubeW / 2, bridgeY + 12, -76, bridgeY + 12);
      ctx.quadraticCurveTo(rightX + tubeW / 2, bridgeY + 12, rightX + tubeW / 2, botY - 4);
      ctx.stroke();

      const zone = this.getZone();
      const liqColor =
        zone === "safe" ? P.liquidSafe : zone === "warn" ? P.liquidWarn : P.liquidDanger;

      const cols = [
        { id: "left", x: leftX, level: this.leftCol, color: "#4da3b8", label: "SEA" },
        { id: "right", x: rightX, level: this.rightCol, color: liqColor, label: "STN" },
      ];

      for (const col of cols) {
        ctx.fillStyle = P.glassTint;
        this._roundRect(ctx, col.x, topY, tubeW, tubeH, 10);
        ctx.fill();

        const liqH = Math.max(12, col.level * (tubeH - 10));
        const liqTop = botY - liqH;
        const waveAmp = 2.4 + this.utubeRipple * 4.5;
        const wave = Math.sin(this.meniscusPhase + (col.id === "left" ? 0 : 1.5)) * waveAmp;

        ctx.save();
        this._roundRect(ctx, col.x + 3, topY + 3, tubeW - 6, tubeH - 6, 8);
        ctx.clip();

        const liqGrad = ctx.createLinearGradient(col.x, liqTop, col.x + tubeW, botY);
        liqGrad.addColorStop(0, col.color);
        liqGrad.addColorStop(1, P.liquidDeep);
        ctx.fillStyle = liqGrad;

        ctx.beginPath();
        ctx.moveTo(col.x, botY + 4);
        ctx.lineTo(col.x, liqTop + wave);
        ctx.quadraticCurveTo(col.x + tubeW / 2, liqTop - wave + 4, col.x + tubeW, liqTop + wave);
        ctx.lineTo(col.x + tubeW, botY + 4);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = "rgba(235, 252, 255, 0.72)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(col.x + 2, liqTop + wave);
        ctx.quadraticCurveTo(col.x + tubeW / 2, liqTop - wave + 4, col.x + tubeW - 2, liqTop + wave);
        ctx.stroke();

        if (particles) {
          for (let i = 0; i < particles.bubbles.length; i += 1) {
            const b = particles.bubbles[i];
            if (b.tubeId !== col.id) continue;
            const bx =
              col.x + tubeW / 2 + b.offsetX * tubeW * 0.5 + Math.sin(b.wobblePhase) * 2.2;
            const by = botY - b.progress * (liqH - 6);
            if (by > liqTop + 3) {
              ctx.fillStyle = "rgba(230, 252, 255, 0.52)";
              ctx.beginPath();
              ctx.arc(bx, by, b.radius, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
        ctx.restore();

        ctx.fillStyle = "rgba(255, 255, 255, 0.2)";
        ctx.fillRect(col.x + 6, topY + 10, 4, tubeH - 22);

        ctx.fillStyle = P.brassMid;
        ctx.fillRect(col.x - 2, topY - 4, tubeW + 4, 9);
        ctx.fillRect(col.x - 2, botY - 5, tubeW + 4, 9);

        ctx.fillStyle = "rgba(205, 224, 230, 0.72)";
        ctx.font = "600 9px Consolas, monospace";
        ctx.textAlign = "center";
        ctx.fillText(col.label, col.x + tubeW / 2, topY - 8);
      }
    }

    _drawPressureDial(ctx, P) {
      const cfg = FM.CONFIG.MANOMETER;
      const dx = LOCAL.dial.x;
      const dy = LOCAL.dial.y;
      const r = 74;
      const isHover = this.hoverComponent === "dial";

      if (isHover || this.dialTapFlash > 0.02) {
        ctx.save();
        ctx.strokeStyle =
          this.dialTapFlash > 0.02
            ? `rgba(240, 202, 125, ${0.45 * this.dialTapFlash})`
            : "rgba(240, 202, 125, 0.3)";
        ctx.lineWidth = 3 + (1 - this.dialTapFlash) * 4;
        ctx.beginPath();
        ctx.arc(dx, dy, r + 11, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      const bezelGrad = ctx.createRadialGradient(dx - 18, dy - 22, 10, dx, dy, r + 10);
      bezelGrad.addColorStop(0, P.brassLight);
      bezelGrad.addColorStop(0.65, P.brassMid);
      bezelGrad.addColorStop(1, P.brassDark);
      ctx.fillStyle = bezelGrad;
      ctx.beginPath();
      ctx.arc(dx, dy, r + 8, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = P.creamDial;
      ctx.beginPath();
      ctx.arc(dx, dy, r, 0, Math.PI * 2);
      ctx.fill();

      const startAngle = Math.PI * 0.78;
      const endAngle = Math.PI * 2.22;
      const toAngle = (val) =>
        startAngle + ((val - cfg.minPressure) / (cfg.maxPressure - cfg.minPressure)) * (endAngle - startAngle);

      const bands = [
        [cfg.minPressure, cfg.warnBandLow, P.dangerZone],
        [cfg.warnBandLow, cfg.safeBandLow, P.warnZone],
        [cfg.safeBandLow, cfg.safeBandHigh, P.safeZone],
        [cfg.safeBandHigh, cfg.warnBandHigh, P.warnZone],
        [cfg.warnBandHigh, cfg.maxPressure, P.dangerZone],
      ];
      for (const [lo, hi, color] of bands) {
        ctx.strokeStyle = color;
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.arc(dx, dy, r - 12, toAngle(lo), toAngle(hi));
        ctx.stroke();
      }

      ctx.strokeStyle = P.dialInk;
      ctx.fillStyle = P.dialInk;
      ctx.font = "700 9px Consolas, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      for (let p = 0; p <= cfg.maxPressure; p += 10) {
        const a = toAngle(p);
        const major = p % 20 === 0;
        const inner = major ? r - 24 : r - 18;
        const outer = r - 7;
        ctx.lineWidth = major ? 2 : 1;
        ctx.beginPath();
        ctx.moveTo(dx + Math.cos(a) * inner, dy + Math.sin(a) * inner);
        ctx.lineTo(dx + Math.cos(a) * outer, dy + Math.sin(a) * outer);
        ctx.stroke();

        if (major) {
          ctx.fillText(String(p), dx + Math.cos(a) * (r - 34), dy + Math.sin(a) * (r - 34));
        }
      }

      ctx.fillStyle = "#48545c";
      ctx.font = "600 9px Consolas, monospace";
      ctx.fillText("kPa", dx, dy + 26);

      const zone = this.getZone();
      if (zone === "danger") {
        const pulse = 0.5 + 0.5 * Math.sin(this.warningPulse);
        ctx.fillStyle = `rgba(224, 90, 77, ${0.4 + pulse * 0.6})`;
        ctx.beginPath();
        ctx.arc(dx, dy + 40, 5.5, 0, Math.PI * 2);
        ctx.fill();
      }

      const na = toAngle(clamp(this.needlePressure, cfg.minPressure, cfg.maxPressure));
      ctx.save();
      ctx.translate(dx, dy);
      ctx.rotate(na);
      ctx.fillStyle = "rgba(0,0,0,0.22)";
      ctx.beginPath();
      ctx.moveTo(-14, 4);
      ctx.lineTo(r - 12, 2);
      ctx.lineTo(-14, -1);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#1d2226";
      ctx.beginPath();
      ctx.moveTo(-14, 3);
      ctx.lineTo(r - 12, 0);
      ctx.lineTo(-14, -3);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      ctx.fillStyle = P.brassDark;
      ctx.beginPath();
      ctx.arc(dx, dy, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = P.brassLight;
      ctx.beginPath();
      ctx.arc(dx - 1.5, dy - 1.5, 4, 0, Math.PI * 2);
      ctx.fill();

      if (this.dialTapFlash > 0.05) {
        ctx.fillStyle = `rgba(255, 255, 255, ${0.14 * this.dialTapFlash})`;
        ctx.beginPath();
        ctx.arc(dx, dy, r - 2, 0, Math.PI * 2);
        ctx.fill();
      }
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

      // Grooved track
      ctx.fillStyle = "#0b141a";
      this._roundRect(ctx, x, y - h / 2, w, h, 5);
      ctx.fill();
      ctx.strokeStyle = isActive ? "rgba(240, 202, 125, 0.65)" : "rgba(142, 179, 189, 0.25)";
      ctx.lineWidth = 1;
      this._roundRect(ctx, x, y - h / 2, w, h, 5);
      ctx.stroke();

      // Active fill
      ctx.fillStyle = P.brassMid;
      this._roundRect(ctx, x + 2, y - h / 2 + 2, Math.max(4, (w - 4) * t), h - 4, 3);
      ctx.fill();

      // Draggable brass knob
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

      // Button bezel recess
      ctx.fillStyle = "#0c151b";
      this._roundRect(ctx, x - 2, y - 2, w + 4, h + 4, 6);
      ctx.fill();

      // Raised brass face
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
      ctx.lineWidth = 6.5;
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
      ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = P.brassLight;
      ctx.beginPath();
      ctx.arc(-2, -2, 3, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    _drawStabilityBar(ctx, P) {
      const x = -140;
      const y = 132;
      const w = 280;
      const h = 8;

      ctx.fillStyle = "rgba(8, 15, 20, 0.85)";
      this._roundRect(ctx, x, y, w, h, 4);
      ctx.fill();

      const ratio = clamp(this.stability / 100, 0, 1);
      ctx.fillStyle =
        ratio > 0.6 ? P.safeZone : ratio > 0.3 ? P.warnZone : P.dangerZone;
      this._roundRect(ctx, x + 1, y + 1, (w - 2) * ratio, h - 2, 3);
      ctx.fill();

      ctx.fillStyle = "rgba(217, 238, 242, 0.68)";
      ctx.font = "600 9px Consolas, monospace";
      ctx.textAlign = "left";
      ctx.fillText("STATION STABILITY", x, y - 4);
      ctx.textAlign = "right";
      ctx.fillText(`${Math.round(this.stability)}%`, x + w, y - 4);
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
