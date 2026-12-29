/**
 * Atmospheric Nordic fjord environment:
 * twilight sky, subtle polar shimmer, snow-dusted mountains, basalt cliffs,
 * rotating lighthouse beacon, animated water swell, pier pilings, and buoy.
 */
(function (root) {
  const FM = (root.FjordManometer = root.FjordManometer || {});

  class FjordEnvironment {
    constructor() {
      this.time = 0;
      this.tideHeight = 0;       // meters relative to mean sea level
      this.tideNormalized = 0;   // roughly -1..1+ during surges
      this.surge = 0;
      this.surgeTarget = 0;
      this.surgeTimer = 5;
      this.windFactor = 0.25;

      // Deterministic stars for polar twilight sky
      this.stars = [];
      for (let i = 0; i < 48; i += 1) {
        this.stars.push({
          x: ((i * 73.13) % 100) / 100,
          y: ((i * 41.77) % 44) / 100,
          r: 0.6 + (i % 3) * 0.45,
          phase: i * 0.9,
        });
      }
    }

    reset() {
      this.time = 0;
      this.tideHeight = 0;
      this.tideNormalized = 0;
      this.surge = 0;
      this.surgeTarget = 0;
      this.surgeTimer = 6;
      this.windFactor = 0.25;
    }

    update(dt) {
      const cfg = FM.CONFIG.FJORD;
      this.time += dt;

      // Periodic coastal surge gusts
      this.surgeTimer -= dt;
      if (this.surgeTimer <= 0) {
        this.surgeTimer =
          cfg.surgeIntervalMin + Math.random() * (cfg.surgeIntervalMax - cfg.surgeIntervalMin);
        this.surgeTarget =
          Math.random() < 0.72
            ? (0.65 + Math.random() * 0.9) * (Math.random() < 0.75 ? 1 : -0.75) * cfg.surgeStrengthMax
            : 0;
      }

      // Smoothly approach then decay surge
      this.surge += (this.surgeTarget - this.surge) * Math.min(1, dt * 0.85);
      this.surgeTarget *= Math.pow(0.78, dt);

      const baseWave =
        Math.sin((this.time * Math.PI * 2) / cfg.tidePeriodSeconds) * cfg.baseTideAmplitude;
      const harmonic = Math.sin(this.time * 0.85) * 0.28 + Math.cos(this.time * 1.43) * 0.14;

      this.tideHeight = baseWave + harmonic + this.surge;
      this.tideNormalized = Math.max(-1.6, Math.min(1.6, this.tideHeight / 2.0));
      this.windFactor = 0.22 + Math.min(1.0, Math.abs(this.surge) * 0.45);
    }

    getWaterlineY(height) {
      return height * FM.CONFIG.FJORD.waterlineRatio - this.tideHeight * 8;
    }

    getWaveSurfaceY(x, baseWaterY, layerOffset = 0, ampScale = 1) {
      const t = this.time;
      const swell = 1 + Math.abs(this.surge) * 0.42;
      return (
        baseWaterY +
        Math.sin(x * 0.011 + t * 1.35 + layerOffset) * 4.5 * ampScale * swell +
        Math.sin(x * 0.029 - t * 2.1 + layerOffset * 1.7) * 2.1 * ampScale * swell
      );
    }

    render(ctx, width, height, particles) {
      const P = FM.CONFIG.PALETTE;
      const baseWaterY = this.getWaterlineY(height);
      const horizonY = height * 0.56;

      this._drawSky(ctx, width, horizonY, P);
      this._drawAurora(ctx, width, horizonY, P);
      this._drawFarMountains(ctx, width, horizonY, P);
      this._drawMidFjordWalls(ctx, width, horizonY, P);
      this._drawLighthouse(ctx, width, horizonY, P);

      // Soft mist between cliffs and water
      if (particles) particles.renderMist(ctx);

      this._drawWater(ctx, width, height, baseWaterY, horizonY, P);
      this._drawPierAndBuoy(ctx, width, height, baseWaterY, P);
      this._drawForegroundRocks(ctx, width, height, baseWaterY, P);
    }

    _drawSky(ctx, width, horizonY, P) {
      const grad = ctx.createLinearGradient(0, 0, 0, horizonY + 40);
      grad.addColorStop(0, P.skyTop);
      grad.addColorStop(0.55, P.skyMid);
      grad.addColorStop(1, P.skyHorizon);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, horizonY + 60);

      // Subtle low twilight sun/moon glow behind the fjord gap
      const glowX = width * 0.48;
      const glowY = horizonY * 0.88;
      const glow = ctx.createRadialGradient(glowX, glowY, 10, glowX, glowY, Math.max(width * 0.36, 260));
      glow.addColorStop(0, "rgba(196, 224, 222, 0.24)");
      glow.addColorStop(0.45, "rgba(120, 172, 180, 0.1)");
      glow.addColorStop(1, "rgba(120, 172, 180, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, horizonY + 40);

      // Dim twinkling stars near upper sky
      for (let i = 0; i < this.stars.length; i += 1) {
        const s = this.stars[i];
        const twinkle = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(this.time * 1.4 + s.phase));
        ctx.fillStyle = `rgba(225, 240, 244, ${twinkle * (1 - s.y * 1.8)})`;
        ctx.beginPath();
        ctx.arc(s.x * width, s.y * horizonY * 1.6, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    _drawAurora(ctx, width, horizonY, P) {
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      for (let band = 0; band < 2; band += 1) {
        ctx.beginPath();
        const baseY = horizonY * (0.28 + band * 0.14);
        ctx.moveTo(0, baseY);
        for (let x = 0; x <= width; x += 40) {
          const y =
            baseY +
            Math.sin(x * 0.004 + this.time * (0.25 + band * 0.08) + band * 2.1) * 26 +
            Math.cos(x * 0.009 - this.time * 0.18) * 10;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(width, baseY + 75);
        ctx.lineTo(0, baseY + 75);
        ctx.closePath();

        const grad = ctx.createLinearGradient(0, baseY - 25, 0, baseY + 70);
        grad.addColorStop(0, "rgba(80, 210, 175, 0)");
        grad.addColorStop(0.42, band === 0 ? P.auroraA : P.auroraB);
        grad.addColorStop(1, "rgba(80, 210, 175, 0)");
        ctx.fillStyle = grad;
        ctx.fill();
      }
      ctx.restore();
    }

    _drawFarMountains(ctx, width, horizonY, P) {
      ctx.fillStyle = P.mountainFar;
      ctx.beginPath();
      ctx.moveTo(0, horizonY + 12);
      const peaks = [
        [0.0, 0.56],
        [0.11, 0.36],
        [0.21, 0.45],
        [0.31, 0.3],
        [0.42, 0.5],
        [0.48, 0.53],
        [0.57, 0.41],
        [0.69, 0.28],
        [0.8, 0.44],
        [0.91, 0.34],
        [1.0, 0.48],
      ];
      for (let i = 0; i < peaks.length; i += 1) {
        ctx.lineTo(peaks[i][0] * width, peaks[i][1] * horizonY * 1.45);
      }
      ctx.lineTo(width, horizonY + 35);
      ctx.lineTo(0, horizonY + 35);
      ctx.closePath();
      ctx.fill();

      // Subtle snow sheen on the far ridge faces
      ctx.fillStyle = P.snowCap;
      for (const [px, py] of [
        [0.31, 0.3],
        [0.69, 0.28],
        [0.91, 0.34],
      ]) {
        const cx = px * width;
        const cy = py * horizonY * 1.45;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx - width * 0.032, cy + horizonY * 0.14);
        ctx.lineTo(cx - width * 0.008, cy + horizonY * 0.11);
        ctx.lineTo(cx + width * 0.022, cy + horizonY * 0.15);
        ctx.closePath();
        ctx.fill();
      }
    }

    _drawMidFjordWalls(ctx, width, horizonY, P) {
      // Left steep basalt fjord wall
      ctx.fillStyle = P.cliffLeft;
      ctx.beginPath();
      ctx.moveTo(0, horizonY + 80);
      ctx.lineTo(0, horizonY * 0.34);
      ctx.lineTo(width * 0.14, horizonY * 0.44);
      ctx.lineTo(width * 0.25, horizonY * 0.68);
      ctx.lineTo(width * 0.34, horizonY + 26);
      ctx.lineTo(0, horizonY + 80);
      ctx.closePath();
      ctx.fill();

      // Right steep basalt fjord wall
      ctx.fillStyle = P.cliffRight;
      ctx.beginPath();
      ctx.moveTo(width, horizonY + 80);
      ctx.lineTo(width, horizonY * 0.28);
      ctx.lineTo(width * 0.86, horizonY * 0.42);
      ctx.lineTo(width * 0.76, horizonY * 0.63);
      ctx.lineTo(width * 0.68, horizonY + 24);
      ctx.lineTo(width, horizonY + 80);
      ctx.closePath();
      ctx.fill();

      // Subtle atmospheric ridge highlight
      ctx.strokeStyle = "rgba(182, 214, 222, 0.14)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, horizonY * 0.34);
      ctx.lineTo(width * 0.14, horizonY * 0.44);
      ctx.lineTo(width * 0.25, horizonY * 0.68);
      ctx.moveTo(width, horizonY * 0.28);
      ctx.lineTo(width * 0.86, horizonY * 0.42);
      ctx.lineTo(width * 0.76, horizonY * 0.63);
      ctx.stroke();
    }

    _drawLighthouse(ctx, width, horizonY, P) {
      const lx = width * 0.22;
      const ly = horizonY * 0.63;
      const period = FM.CONFIG.FJORD.lighthousePeriodSeconds;
      const sweep = Math.sin((this.time * Math.PI * 2) / period);
      const beamIntensity = Math.max(0.18, 0.55 + 0.45 * sweep);

      // Rotating volumetric light beam
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      const beamAngle = -0.06 + sweep * 0.14;
      const beamLen = Math.max(width * 0.42, 280);
      const lampX = lx;
      const lampY = ly - 28;

      const grad = ctx.createLinearGradient(
        lampX,
        lampY,
        lampX + Math.cos(beamAngle) * beamLen,
        lampY + Math.sin(beamAngle) * beamLen
      );
      grad.addColorStop(0, `rgba(255, 240, 185, ${0.32 * beamIntensity})`);
      grad.addColorStop(0.55, `rgba(255, 232, 165, ${0.09 * beamIntensity})`);
      grad.addColorStop(1, "rgba(255, 232, 165, 0)");

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(lampX, lampY);
      ctx.lineTo(
        lampX + Math.cos(beamAngle - 0.085) * beamLen,
        lampY + Math.sin(beamAngle - 0.085) * beamLen
      );
      ctx.lineTo(
        lampX + Math.cos(beamAngle + 0.085) * beamLen,
        lampY + Math.sin(beamAngle + 0.085) * beamLen
      );
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Tower silhouette
      ctx.fillStyle = "#d9d4c7";
      ctx.beginPath();
      ctx.moveTo(lx - 6, ly + 4);
      ctx.lineTo(lx - 3.6, ly - 25);
      ctx.lineTo(lx + 3.6, ly - 25);
      ctx.lineTo(lx + 6, ly + 4);
      ctx.closePath();
      ctx.fill();

      // Red band + lantern cap
      ctx.fillStyle = "#a83c32";
      ctx.fillRect(lx - 4.7, ly - 14, 9.4, 6);
      ctx.beginPath();
      ctx.moveTo(lx - 5, ly - 26);
      ctx.lineTo(lx, ly - 33);
      ctx.lineTo(lx + 5, ly - 26);
      ctx.closePath();
      ctx.fill();

      // Lantern halo
      const halo = ctx.createRadialGradient(lampX, lampY, 1, lampX, lampY, 20);
      halo.addColorStop(0, "rgba(255, 248, 214, 0.95)");
      halo.addColorStop(0.35, "rgba(255, 224, 145, 0.45)");
      halo.addColorStop(1, "rgba(255, 224, 145, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(lampX, lampY, 20, 0, Math.PI * 2);
      ctx.fill();
    }

    _drawWater(ctx, width, height, baseWaterY, horizonY, P) {
      // Base deep fjord body
      const waterGrad = ctx.createLinearGradient(0, horizonY, 0, height);
      waterGrad.addColorStop(0, P.waterSurface);
      waterGrad.addColorStop(0.38, P.waterMid);
      waterGrad.addColorStop(1, P.waterDeep);
      ctx.fillStyle = waterGrad;
      ctx.fillRect(0, horizonY + 10, width, height - horizonY);

      // Shimmering sky & lighthouse reflections on the water
      const reflectX = width * 0.48;
      ctx.save();
      for (let i = 0; i < 16; i += 1) {
        const y = baseWaterY + 8 + i * ((height - baseWaterY) / 18);
        const w = 90 + i * 16 + Math.sin(this.time * 1.6 + i * 0.8) * 18;
        const alpha = 0.08 * (1 - i / 18);
        ctx.fillStyle = `rgba(182, 226, 228, ${alpha})`;
        ctx.fillRect(reflectX - w * 0.5 + Math.sin(this.time + i) * 10, y, w, 2);
      }
      ctx.restore();

      // Animated wave strata
      const layers = [
        { offsetY: -6, phase: 0.0, amp: 0.72, color: "rgba(38, 86, 102, 0.65)", foam: 0.25 },
        { offsetY: 16, phase: 1.9, amp: 0.95, color: "rgba(21, 56, 70, 0.78)", foam: 0.42 },
        { offsetY: 46, phase: 3.4, amp: 1.25, color: "rgba(11, 31, 41, 0.88)", foam: 0.3 },
      ];

      for (let l = 0; l < layers.length; l += 1) {
        const layer = layers[l];
        const y0 = baseWaterY + layer.offsetY;
        ctx.beginPath();
        ctx.moveTo(0, height);
        for (let x = 0; x <= width; x += 18) {
          ctx.lineTo(x, this.getWaveSurfaceY(x, y0, layer.phase, layer.amp));
        }
        ctx.lineTo(width, height);
        ctx.closePath();
        ctx.fillStyle = layer.color;
        ctx.fill();

        // Thin crest foam line
        ctx.beginPath();
        for (let x = 0; x <= width; x += 18) {
          const y = this.getWaveSurfaceY(x, y0, layer.phase, layer.amp);
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = `rgba(217, 238, 242, ${layer.foam + Math.abs(this.surge) * 0.08})`;
        ctx.lineWidth = l === 1 ? 1.8 : 1.1;
        ctx.stroke();
      }
    }

    _drawPierAndBuoy(ctx, width, height, baseWaterY, P) {
      // Distant bobbing iron mooring buoy on the right channel
      const buoyX = width * 0.79;
      const buoyY = this.getWaveSurfaceY(buoyX, baseWaterY + 12, 1.9, 1.0);
      const tilt = Math.cos(buoyX * 0.011 + this.time * 1.35 + 1.9) * 0.18;

      ctx.save();
      ctx.translate(buoyX, buoyY);
      ctx.rotate(tilt);
      ctx.fillStyle = "#3a454a";
      ctx.beginPath();
      ctx.ellipse(0, 0, 14, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#b84f3d";
      ctx.fillRect(-5, -18, 10, 18);
      // Blinking beacon light
      const blink = Math.sin(this.time * 2.8) > 0.35 ? 1 : 0.25;
      ctx.fillStyle = `rgba(255, 196, 102, ${blink})`;
      ctx.beginPath();
      ctx.arc(0, -20, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Weathered wooden pier pilings on the left leading toward the station
      const pierTopY = height * 0.68;
      const pilingPositions = [0.06, 0.13, 0.21];
      ctx.fillStyle = P.woodDark;
      ctx.fillRect(0, pierTopY, width * 0.26, 11);
      ctx.fillStyle = P.woodLight;
      ctx.fillRect(0, pierTopY, width * 0.26, 3);

      for (let i = 0; i < pilingPositions.length; i += 1) {
        const px = width * pilingPositions[i];
        ctx.fillStyle = P.woodMid;
        ctx.fillRect(px - 6, pierTopY - 8, 12, height - pierTopY + 16);
        ctx.fillStyle = P.woodDark;
        ctx.fillRect(px + 2, pierTopY - 8, 4, height - pierTopY + 16);
      }
    }

    _drawForegroundRocks(ctx, width, height, baseWaterY, P) {
      // Subtle sea-wall / basalt apron grounding the bottom edges
      ctx.fillStyle = "#081218";
      ctx.beginPath();
      ctx.moveTo(0, height);
      ctx.lineTo(0, height * 0.8);
      ctx.lineTo(width * 0.12, height * 0.86);
      ctx.lineTo(width * 0.28, height * 0.91);
      ctx.lineTo(width * 0.72, height * 0.91);
      ctx.lineTo(width * 0.88, height * 0.85);
      ctx.lineTo(width, height * 0.79);
      ctx.lineTo(width, height);
      ctx.closePath();
      ctx.fill();

      // Rim highlight where water laps the rocks
      ctx.strokeStyle = "rgba(176, 214, 224, 0.12)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, height * 0.8);
      ctx.lineTo(width * 0.12, height * 0.86);
      ctx.lineTo(width * 0.28, height * 0.91);
      ctx.moveTo(width * 0.72, height * 0.91);
      ctx.lineTo(width * 0.88, height * 0.85);
      ctx.lineTo(width, height * 0.79);
      ctx.stroke();
    }
  }

  FM.FjordEnvironment = FjordEnvironment;
})(window);
