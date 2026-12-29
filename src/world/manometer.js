/**
 * Central Fjord Manometer station:
 * iron/slate mounting plate, twin-column glass U-tube liquid manometer,
 * intake pipe connected to the fjord, damped analog brass dial,
 * interactive steam release valve wheel, and station stability readout.
 */
(function (root) {
  const FM = (root.FjordManometer = root.FjordManometer || {});

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  class ManometerStation {
    constructor() {
      this.layout = { cx: 0, cy: 0, scale: 1, valveX: 0, valveY: 0, valveR: 30 };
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

      this.valveOpen = 0;         // 0..1
      this.valveAngle = 0;
      this.intakeDamp = 0.72;     // 0.25..1.0 (A/D adjusts damping)
      this.stability = 100;       // 0..100%
      this.warningPulse = 0;
      this.bubbleTimer = 0;
      this.meniscusPhase = 0;
      this.draggingValve = false;
    }

    computeLayout(width, height, viewport) {
      const plateBaseW = 360;
      const plateBaseH = 310;
      const safeTop = viewport ? viewport.safeTop : 76;
      const safeBottom = viewport ? viewport.safeBottom : 56;
      const safeW = viewport ? viewport.safeWidth : Math.max(1, width - 40);
      const safeH = viewport ? viewport.safeHeight : Math.max(1, height - safeTop - safeBottom);

      // Reserve headroom above the plate so glaciers & mountains breathe on taller screens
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

      // Anchor toward lower portion of the safe area while keeping the full station clear of HUD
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
        valveX: cx + 108 * scale,
        valveY: cy + 74 * scale,
        valveR: 34 * scale,
        ventX: cx + 149 * scale,
        ventY: cy - 134 * scale,
      };
      return this.layout;
    }

    hitTestValve(x, y) {
      const dx = x - this.layout.valveX;
      const dy = y - this.layout.valveY;
      return Math.hypot(dx, dy) <= this.layout.valveR * 1.45;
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

      // Intake baffle adjustment (A reduces surge sensitivity, D opens intake)
      if (controls.dampLeft) {
        this.intakeDamp = clamp(this.intakeDamp - dt * 0.85, cfg.intakeDampMin, cfg.intakeDampMax);
      }
      if (controls.dampRight) {
        this.intakeDamp = clamp(this.intakeDamp + dt * 0.85, cfg.intakeDampMin, cfg.intakeDampMax);
      }

      // Valve opens via Space / S / Down / dragging the wheel
      const wantVent = controls.vent || this.draggingValve;
      const targetValve = wantVent ? 1.0 : 0.0;
      this.valveOpen += (targetValve - this.valveOpen) * Math.min(1, dt * 9);
      this.valveAngle += this.valveOpen * dt * 6.5;

      // Baseline pressure driven by live fjord tide & surges
      const fjordTarget =
        cfg.ambientPressureBase + fjord.tideHeight * cfg.tidePressureFactor * this.intakeDamp;

      // Passive equalization toward fjord intake pressure
      this.pressure += (fjordTarget - this.pressure) * cfg.naturalDecay * this.intakeDamp * dt;

      // Active pump & release valve
      if (controls.pump) {
        this.pressure += cfg.pumpRate * dt;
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

      // Twin-column U-tube physics (left tracks fjord intake, right tracks station pressure)
      const leftTarget = clamp((fjordTarget - cfg.minPressure) / cfg.maxPressure, 0.08, 0.94);
      const rightTarget = clamp((this.pressure - cfg.minPressure) / cfg.maxPressure, 0.08, 0.94);

      this.leftVel +=
        ((leftTarget - this.leftCol) * cfg.columnStiffness - this.leftVel * cfg.columnDamping) * dt;
      this.leftCol = clamp(this.leftCol + this.leftVel * dt, 0.06, 0.96);

      this.rightVel +=
        ((rightTarget - this.rightCol) * cfg.columnStiffness - this.rightVel * cfg.columnDamping) * dt;
      this.rightCol = clamp(this.rightCol + this.rightVel * dt, 0.06, 0.96);

      this.meniscusPhase += dt * (2.6 + Math.abs(fjord.surge) * 1.4);

      // Stability feedback for future game loop rules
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

      // Emit steam when venting or over-pressurized
      if (particles) {
        if (this.valveOpen > 0.08 && this.pressure > 12) {
          particles.emitSteam(
            this.layout.ventX,
            this.layout.ventY,
            0.35 + this.valveOpen * 0.85,
            0.75,
            -0.95
          );
        } else if (zone === "danger" && this.pressure > cfg.warnBandHigh && Math.random() < 0.35) {
          particles.emitSteam(this.layout.ventX, this.layout.ventY, 0.5, 0.5, -1.0);
        }

        this.bubbleTimer -= dt;
        if (this.bubbleTimer <= 0) {
          this.bubbleTimer = zone === "danger" ? 0.14 : 0.32;
          particles.emitBubble(Math.random() < 0.5 ? "left" : "right", Math.random());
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
      this._drawValveWheel(ctx, P);
      this._drawIntakeGauge(ctx, P);
      this._drawStabilityBar(ctx, P);

      ctx.restore();
    }

    _drawPipes(ctx, P) {
      // Heavy vertical intake pipe descending into the fjord
      const pipeGrad = ctx.createLinearGradient(-122, 0, -90, 0);
      pipeGrad.addColorStop(0, "#101c22");
      pipeGrad.addColorStop(0.35, "#3a505d");
      pipeGrad.addColorStop(0.7, "#1e2e38");
      pipeGrad.addColorStop(1, "#0d161b");

      ctx.fillStyle = pipeGrad;
      ctx.fillRect(-120, 120, 26, 260);
      // Pipe flange
      ctx.fillStyle = P.brassDark;
      ctx.fillRect(-126, 146, 38, 12);
      ctx.fillStyle = P.brassMid;
      ctx.fillRect(-126, 146, 38, 4);
      // Small icicles clinging under the intake flange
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

      // Right exhaust / steam vent riser
      ctx.fillStyle = pipeGrad;
      ctx.fillRect(138, -124, 22, 190);
      // Vent brass nozzle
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
      const w = 360;
      const h = 310;
      const x = -w / 2;
      const y = -h / 2;
      const r = 16;

      // Grounded drop shadow
      ctx.save();
      ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
      this._roundRect(ctx, x + 6, y + 10, w, h, r);
      ctx.fill();
      ctx.restore();

      // Brushed slate-iron chassis
      const plateGrad = ctx.createLinearGradient(x, y, x, y + h);
      plateGrad.addColorStop(0, "#243540");
      plateGrad.addColorStop(0.5, P.ironPlate);
      plateGrad.addColorStop(1, "#121c22");
      ctx.fillStyle = plateGrad;
      this._roundRect(ctx, x, y, w, h, r);
      ctx.fill();

      // Inner brass trim border
      ctx.strokeStyle = P.brassDark;
      ctx.lineWidth = 4;
      this._roundRect(ctx, x + 3, y + 3, w - 6, h - 6, r - 2);
      ctx.stroke();

      ctx.strokeStyle = "rgba(240, 202, 125, 0.35)";
      ctx.lineWidth = 1.2;
      this._roundRect(ctx, x + 6, y + 6, w - 12, h - 12, r - 4);
      ctx.stroke();

      // Corner brass rivets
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

      // Station nameplate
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

      // Dark backing recess
      ctx.fillStyle = "rgba(6, 12, 16, 0.7)";
      this._roundRect(ctx, leftX - 18, topY - 14, 128, tubeH + 46, 10);
      ctx.fill();

      // Scale tick marks between the two glass columns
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

      // Bottom U-bridge connecting the legs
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

      // Draw each glass column with live liquid height & meniscus
      const cols = [
        { id: "left", x: leftX, level: this.leftCol, color: "#4da3b8", label: "SEA" },
        { id: "right", x: rightX, level: this.rightCol, color: liqColor, label: "STN" },
      ];

      for (const col of cols) {
        // Glass background
        ctx.fillStyle = P.glassTint;
        this._roundRect(ctx, col.x, topY, tubeW, tubeH, 10);
        ctx.fill();

        const liqH = Math.max(12, col.level * (tubeH - 10));
        const liqTop = botY - liqH;
        const wave = Math.sin(this.meniscusPhase + (col.id === "left" ? 0 : 1.5)) * 2.4;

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

        // Bright meniscus surface rim
        ctx.strokeStyle = "rgba(235, 252, 255, 0.72)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(col.x + 2, liqTop + wave);
        ctx.quadraticCurveTo(col.x + tubeW / 2, liqTop - wave + 4, col.x + tubeW - 2, liqTop + wave);
        ctx.stroke();

        // Bubbles inside the column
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

        // Glass specular reflection streak
        ctx.fillStyle = "rgba(255, 255, 255, 0.2)";
        ctx.fillRect(col.x + 6, topY + 10, 4, tubeH - 22);

        // Brass end caps
        ctx.fillStyle = P.brassMid;
        ctx.fillRect(col.x - 2, topY - 4, tubeW + 4, 9);
        ctx.fillRect(col.x - 2, botY - 5, tubeW + 4, 9);

        // Tube label
        ctx.fillStyle = "rgba(205, 224, 230, 0.72)";
        ctx.font = "600 9px Consolas, monospace";
        ctx.textAlign = "center";
        ctx.fillText(col.label, col.x + tubeW / 2, topY - 8);
      }
    }

    _drawPressureDial(ctx, P) {
      const cfg = FM.CONFIG.MANOMETER;
      const dx = 72;
      const dy = -42;
      const r = 74;

      // Brass bezel
      const bezelGrad = ctx.createRadialGradient(dx - 18, dy - 22, 10, dx, dy, r + 10);
      bezelGrad.addColorStop(0, P.brassLight);
      bezelGrad.addColorStop(0.65, P.brassMid);
      bezelGrad.addColorStop(1, P.brassDark);
      ctx.fillStyle = bezelGrad;
      ctx.beginPath();
      ctx.arc(dx, dy, r + 8, 0, Math.PI * 2);
      ctx.fill();

      // Cream dial face
      ctx.fillStyle = P.creamDial;
      ctx.beginPath();
      ctx.arc(dx, dy, r, 0, Math.PI * 2);
      ctx.fill();

      const startAngle = Math.PI * 0.78;
      const endAngle = Math.PI * 2.22;
      const toAngle = (val) =>
        startAngle + ((val - cfg.minPressure) / (cfg.maxPressure - cfg.minPressure)) * (endAngle - startAngle);

      // Arc bands: danger / warn / safe / warn / danger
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

      // Tick marks & numbers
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

      // Unit label
      ctx.fillStyle = "#48545c";
      ctx.font = "600 9px Consolas, monospace";
      ctx.fillText("kPa", dx, dy + 26);

      // Warning lamp inside dial when in danger zone
      const zone = this.getZone();
      if (zone === "danger") {
        const pulse = 0.5 + 0.5 * Math.sin(this.warningPulse);
        ctx.fillStyle = `rgba(224, 90, 77, ${0.4 + pulse * 0.6})`;
        ctx.beginPath();
        ctx.arc(dx, dy + 40, 5.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Damped spring needle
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

      // Brass center cap
      ctx.fillStyle = P.brassDark;
      ctx.beginPath();
      ctx.arc(dx, dy, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = P.brassLight;
      ctx.beginPath();
      ctx.arc(dx - 1.5, dy - 1.5, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    _drawValveWheel(ctx, P) {
      const vx = 108;
      const vy = 74;
      const r = 34;

      // Label
      ctx.fillStyle = "rgba(205, 224, 230, 0.72)";
      ctx.font = "600 9px Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillText("VENT VALVE", vx, vy + r + 14);

      ctx.save();
      ctx.translate(vx, vy);
      ctx.rotate(this.valveAngle);

      // Spokes
      ctx.strokeStyle = "#8a2f26";
      ctx.lineWidth = 5;
      for (let i = 0; i < 4; i += 1) {
        const a = (i * Math.PI) / 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        ctx.stroke();
      }

      // Outer crimson handwheel ring
      ctx.strokeStyle = this.valveOpen > 0.1 ? "#d8594c" : "#a63d32";
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(0, 0, r - 2, 0, Math.PI * 2);
      ctx.stroke();

      // Specular rim
      ctx.strokeStyle = "rgba(255, 210, 198, 0.35)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, r - 4, -Math.PI * 0.8, -Math.PI * 0.1);
      ctx.stroke();

      // Brass center nut
      ctx.fillStyle = P.brassMid;
      ctx.beginPath();
      ctx.arc(0, 0, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = P.brassLight;
      ctx.beginPath();
      ctx.arc(-2, -2, 3.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    _drawIntakeGauge(ctx, P) {
      const x = 6;
      const y = 74;
      const w = 52;
      const h = 10;

      ctx.fillStyle = "rgba(205, 224, 230, 0.72)";
      ctx.font = "600 9px Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillText("INTAKE", x + w / 2, y - 10);

      ctx.fillStyle = "#0e181e";
      this._roundRect(ctx, x, y - h / 2, w, h, 4);
      ctx.fill();

      ctx.fillStyle = P.brassMid;
      this._roundRect(ctx, x + 2, y - h / 2 + 2, (w - 4) * this.intakeDamp, h - 4, 2);
      ctx.fill();
    }

    _drawStabilityBar(ctx, P) {
      const x = -140;
      const y = 128;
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
      ctx.fillText("STATION STABILITY", x, y - 5);
      ctx.textAlign = "right";
      ctx.fillText(`${Math.round(this.stability)}%`, x + w, y - 5);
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
