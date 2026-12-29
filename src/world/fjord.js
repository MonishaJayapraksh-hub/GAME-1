/**
 * Frozen Nordic fjord environment:
 * polar twilight sky with alpenglow & aurora, faceted snow-covered mountains,
 * cascading valley & hanging glaciers with crevasse striations, calving ice wall,
 * rotating lighthouse beacon, reflective glacial water with wave strata,
 * drifting icebergs & ice floes, frosted shore ice shelves, snowy pier with icicles,
 * and a bobbing rime-dusted mooring buoy.
 */
(function (root) {
  const FM = (root.FjordManometer = root.FjordManometer || {});

  class FjordEnvironment {
    constructor() {
      this.time = 0;
      this.tideHeight = 0;
      this.tideNormalized = 0;
      this.surge = 0;
      this.surgeTarget = 0;
      this.surgeTimer = 5;
      this.windFactor = 0.25;
      this.icebergImpact = 0; // active surge impulse when an iceberg crosses the intake
      this.icebergWarning = false;
      this.calvingTimer = 9;
      this.calvingBlocks = [];
      this.calvingSplashes = [];
      this.calvingSurge = 0;
      this.collisionSparks = [];
      this.collisionCount = 0;

      // Deterministic stars for upper polar sky
      this.stars = [];
      for (let i = 0; i < 62; i += 1) {
        this.stars.push({
          x: ((i * 73.13 + 11.7) % 100) / 100,
          y: ((i * 37.91 + 3.2) % 42) / 100,
          r: 0.55 + (i % 4) * 0.38,
          phase: i * 0.83,
        });
      }

      // Drifting icebergs & tabular floes (normalized x 0..1)
      this.icebergs = [
        { x: 0.26, depth: 0, speed: 0.0022, w: 66, h: 28, shape: "spire", driftPhase: 0.4 },
        { x: 0.67, depth: 0, speed: -0.0016, w: 84, h: 22, shape: "tabular", driftPhase: 1.9 },
        { x: 0.44, depth: 0, speed: 0.0014, w: 48, h: 19, shape: "ridge", driftPhase: 3.1 },
        { x: 0.14, depth: 1, speed: 0.0036, w: 78, h: 16, shape: "floe", driftPhase: 0.8 },
        { x: 0.83, depth: 1, speed: -0.003, w: 96, h: 24, shape: "spire", driftPhase: 2.6 },
        { x: 0.35, depth: 1, speed: 0.0026, w: 42, h: 10, shape: "floe", driftPhase: 4.2 },
        { x: 0.61, depth: 1, speed: 0.0029, w: 54, h: 11, shape: "floe", driftPhase: 5.1 },
      ];

      // Small brash ice chunks hugging the glacier terminus
      this.brashIce = [];
      for (let i = 0; i < 24; i += 1) {
        this.brashIce.push({
          x: 0.31 + ((i * 19.7) % 38) / 100,
          w: 7 + (i % 5) * 4.5,
          h: 2.4 + (i % 3) * 1.3,
          phase: i * 1.37,
        });
      }

      // Deterministic striations for the calving glacier wall
      this.glacierColumns = [];
      for (let i = 0; i < 20; i += 1) {
        this.glacierColumns.push({
          u: i / 20,
          w: 0.05 + ((i * 7) % 3) * 0.012,
          topJitter: (((i * 17) % 10) - 5) * 0.01,
          shade: (i * 29) % 100 / 100,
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

      this.surge += (this.surgeTarget - this.surge) * Math.min(1, dt * 0.85);
      this.surgeTarget *= Math.pow(0.78, dt);

      const baseWave =
        Math.sin((this.time * Math.PI * 2) / cfg.tidePeriodSeconds) * cfg.baseTideAmplitude;
      const harmonic = Math.sin(this.time * 0.85) * 0.28 + Math.cos(this.time * 1.43) * 0.14;

      this.tideHeight = baseWave + harmonic + this.surge;
      this.tideNormalized = Math.max(-1.6, Math.min(1.6, this.tideHeight / 2.0));
      this.windFactor = 0.22 + Math.min(1.0, Math.abs(this.surge) * 0.45);

      // Slow glacial drift for icebergs & floes + intake channel obstacle detection
      let channelImpact = 0;
      let channelWarn = false;
      for (let i = 0; i < this.icebergs.length; i += 1) {
        const b = this.icebergs[i];
        b.x += b.speed * dt * (1 + Math.abs(this.surge) * 0.25);
        if (b.x > 1.12) b.x = -0.12;
        if (b.x < -0.12) b.x = 1.12;

        if (b.depth === 1) {
          const dist = Math.abs(b.x - 0.5);
          if (dist < 0.14) {
            channelWarn = true;
            if (dist < 0.085) {
              channelImpact = Math.max(channelImpact, (1 - dist / 0.085) * 1.0);
            }
          }
        }
      }
      this.icebergWarning = channelWarn;
      this.icebergImpact += (channelImpact - this.icebergImpact) * Math.min(1, dt * 4);

      // Iceberg-to-iceberg elastic collision detection & separation (same depth layer)
      for (let i = 0; i < this.icebergs.length; i += 1) {
        const a = this.icebergs[i];
        for (let j = i + 1; j < this.icebergs.length; j += 1) {
          const b = this.icebergs[j];
          if (a.depth !== b.depth) continue;
          const minSep = (a.w + b.w) * 0.00042; // normalized horizontal clearance
          const dx = b.x - a.x;
          const absDx = Math.abs(dx);
          if (absDx < minSep && absDx > 0.0001) {
            const dir = dx > 0 ? 1 : -1;
            const overlap = (minSep - absDx) * 0.5;
            a.x -= dir * overlap;
            b.x += dir * overlap;
            const tmp = a.speed;
            a.speed = b.speed;
            b.speed = tmp;
            this.collisionCount += 1;
            this.calvingSplashes.push({
              uX: (a.x + b.x) * 0.5,
              life: 0,
              maxLife: 0.7,
              size: 5,
            });
          }
        }
      }

      // Iceberg-to-pier / buoy boundary bounce so sprites never clip through fixed obstacles
      for (let i = 0; i < this.icebergs.length; i += 1) {
        const b = this.icebergs[i];
        if (b.depth === 1 && b.x < 0.25 && b.speed < 0) {
          b.speed = Math.abs(b.speed);
          b.x = 0.25;
        } else if (b.depth === 1 && Math.abs(b.x - 0.81) < 0.032) {
          b.speed = b.x < 0.81 ? -Math.abs(b.speed) : Math.abs(b.speed);
        }
      }

      // Periodic glacier calving events sending falling ice blocks & shockwave surges
      this.calvingTimer -= dt;
      if (this.calvingTimer <= 0) {
        this.calvingTimer = 11 + Math.random() * 9;
        this.triggerCalving();
      }

      for (let i = this.calvingBlocks.length - 1; i >= 0; i -= 1) {
        const blk = this.calvingBlocks[i];
        blk.vy += 1.65 * dt;
        blk.uY += blk.vy * dt;
        blk.rot += blk.vRot * dt;
        if (blk.uY >= 1.0) {
          this.calvingSplashes.push({ uX: blk.uX, life: 0, maxLife: 1.35, size: blk.size });
          this.calvingSurge = Math.min(1.6, this.calvingSurge + 0.95);
          this.surge = Math.min(FM.CONFIG.FJORD.surgeStrengthMax, this.surge + 0.85);
          this.calvingBlocks.splice(i, 1);
        }
      }

      for (let i = this.calvingSplashes.length - 1; i >= 0; i -= 1) {
        const sp = this.calvingSplashes[i];
        sp.life += dt;
        if (sp.life >= sp.maxLife) {
          this.calvingSplashes.splice(i, 1);
        }
      }
      this.calvingSurge *= Math.pow(0.45, dt);
    }

    triggerCalving() {
      this.calvingBlocks.push({
        uX: 0.34 + Math.random() * 0.32,
        uY: 0.78 + Math.random() * 0.05,
        vy: 0.08,
        size: 10 + Math.random() * 10,
        rot: Math.random() * Math.PI,
        vRot: (Math.random() - 0.5) * 2.4,
      });
    }

    hitTestIceberg(x, y, width, height, viewport) {
      const envScale = viewport ? viewport.envScale : 1;
      const baseWaterY = this.getWaterlineY(height);
      for (let i = this.icebergs.length - 1; i >= 0; i -= 1) {
        const b = this.icebergs[i];
        const yOffset = (b.depth === 0 ? 10 : 42) * envScale;
        const amp = (b.depth === 0 ? 0.8 : 1.15) * envScale;
        const phase = b.depth === 0 ? 1.4 : 3.2;
        const bx = b.x * width;
        const by = this.getWaveSurfaceY(bx, baseWaterY + yOffset, phase, amp);
        const rx = b.w * 0.58 * envScale;
        const ry = b.h * 1.25 * envScale;
        if (Math.abs(x - bx) <= rx && y >= by - ry && y <= by + 12 * envScale) {
          return b;
        }
      }
      return null;
    }

    deflectIceberg(iceberg) {
      if (!iceberg) return false;
      const pushDir = iceberg.x >= 0.5 ? 1 : -1;
      iceberg.speed = pushDir * Math.max(Math.abs(iceberg.speed), 0.0085);
      iceberg.x += pushDir * 0.035;
      this.icebergImpact = Math.max(0, this.icebergImpact - 0.35);
      return true;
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
        Math.sin(x * 0.029 - t * 2.1 + layerOffset * 1.7) * 2.0 * ampScale * swell
      );
    }

    render(ctx, width, height, particles, viewport) {
      const P = FM.CONFIG.PALETTE;
      const envScale = viewport ? viewport.envScale : 1;
      const baseWaterY = this.getWaterlineY(height);
      const horizonY = height * FM.CONFIG.FJORD.waterlineRatio;

      this._drawSky(ctx, width, horizonY, P);
      this._drawAurora(ctx, width, horizonY, P);
      this._drawFarMountains(ctx, width, horizonY, P);
      this._drawCenterGlacier(ctx, width, horizonY, P);
      this._drawMidFjordWalls(ctx, width, horizonY, P);
      this._drawLighthouse(ctx, width, horizonY, P, envScale);

      // Distant drifting snow & low valley mist between glaciers and water
      if (particles) {
        particles.renderSnow(ctx, "far");
        particles.renderMist(ctx);
      }

      this._drawWaterAndReflections(ctx, width, height, baseWaterY, horizonY, P);
      this._drawBrashIce(ctx, width, baseWaterY, P, envScale);
      this._drawIcebergs(ctx, width, baseWaterY, 0, P, envScale);
      this._drawForegroundWaves(ctx, width, height, baseWaterY, P);
      this._drawIcebergs(ctx, width, baseWaterY, 1, P, envScale);
      this._drawPierAndBuoy(ctx, width, height, baseWaterY, horizonY, P, envScale);
      this._drawShoreIceShelves(ctx, width, height, baseWaterY, P);
    }

    _drawSky(ctx, width, horizonY, P) {
      const grad = ctx.createLinearGradient(0, 0, 0, horizonY + 30);
      grad.addColorStop(0, P.skyTop);
      grad.addColorStop(0.45, P.skyMid);
      grad.addColorStop(0.8, P.skyLow);
      grad.addColorStop(1, P.skyHorizon);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, horizonY + 40);

      // Subtle polar alpenglow behind the glacier saddle (sun just below horizon)
      const glowX = width * 0.5;
      const glowY = horizonY * 0.72;
      const glow = ctx.createRadialGradient(
        glowX,
        glowY,
        12,
        glowX,
        glowY,
        Math.max(width * 0.44, 320)
      );
      glow.addColorStop(0, "rgba(244, 214, 198, 0.34)");
      glow.addColorStop(0.32, P.alpenglow);
      glow.addColorStop(0.68, "rgba(130, 186, 206, 0.1)");
      glow.addColorStop(1, "rgba(130, 186, 206, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, horizonY + 20);

      // Crisp upper twilight stars
      for (let i = 0; i < this.stars.length; i += 1) {
        const s = this.stars[i];
        const twinkle = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(this.time * 1.5 + s.phase));
        const fade = Math.max(0, 1 - s.y * 2.1);
        ctx.fillStyle = `rgba(232, 246, 255, ${twinkle * fade})`;
        ctx.beginPath();
        ctx.arc(s.x * width, s.y * horizonY * 1.55, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    _drawAurora(ctx, width, horizonY, P) {
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      for (let band = 0; band < 3; band += 1) {
        ctx.beginPath();
        const baseY = horizonY * (0.18 + band * 0.12);
        ctx.moveTo(0, baseY);
        for (let x = 0; x <= width; x += 36) {
          const y =
            baseY +
            Math.sin(x * 0.0042 + this.time * (0.22 + band * 0.06) + band * 1.9) * 28 +
            Math.cos(x * 0.0095 - this.time * 0.17 + band) * 11;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(width, baseY + 86);
        ctx.lineTo(0, baseY + 86);
        ctx.closePath();

        const grad = ctx.createLinearGradient(0, baseY - 26, 0, baseY + 84);
        grad.addColorStop(0, "rgba(86, 224, 186, 0)");
        grad.addColorStop(0.35, band === 1 ? P.auroraB : P.auroraA);
        grad.addColorStop(0.7, "rgba(116, 198, 232, 0.04)");
        grad.addColorStop(1, "rgba(86, 224, 186, 0)");
        ctx.fillStyle = grad;
        ctx.fill();
      }
      ctx.restore();
    }

    _drawFarMountains(ctx, width, horizonY, P) {
      // Distant alpine crown behind the fjord saddle (faceted sunlit & shadow slopes)
      const range = [
        { x: 0.0, y: 0.56 },
        { x: 0.08, y: 0.31 },
        { x: 0.17, y: 0.43 },
        { x: 0.25, y: 0.22 },
        { x: 0.34, y: 0.38 },
        { x: 0.41, y: 0.29 },
        { x: 0.49, y: 0.46 },
        { x: 0.56, y: 0.26 },
        { x: 0.64, y: 0.36 },
        { x: 0.72, y: 0.18 },
        { x: 0.81, y: 0.37 },
        { x: 0.9, y: 0.27 },
        { x: 1.0, y: 0.45 },
      ];

      // Shadow silhouette body
      ctx.fillStyle = P.mountainFar;
      ctx.beginPath();
      ctx.moveTo(0, horizonY + 12);
      for (let i = 0; i < range.length; i += 1) {
        ctx.lineTo(range[i].x * width, range[i].y * horizonY);
      }
      ctx.lineTo(width, horizonY + 12);
      ctx.closePath();
      ctx.fill();

      // Lit right-facing snow facets catching the polar alpenglow from the center saddle
      for (let i = 1; i < range.length - 1; i += 2) {
        const peak = range[i];
        const prev = range[i - 1];
        const next = range[i + 1];
        const px = peak.x * width;
        const py = peak.y * horizonY;
        const ridgeMidX = px + (next.x - peak.x) * width * 0.18;
        const baseY = horizonY * 0.82;

        // Sunlit snow slope
        const litGrad = ctx.createLinearGradient(px, py, next.x * width, baseY);
        litGrad.addColorStop(0, "rgba(242, 236, 234, 0.72)");
        litGrad.addColorStop(0.45, "rgba(176, 212, 228, 0.42)");
        litGrad.addColorStop(1, "rgba(88, 128, 152, 0.08)");
        ctx.fillStyle = litGrad;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(next.x * width, next.y * horizonY);
        ctx.lineTo(ridgeMidX + (next.x - peak.x) * width * 0.32, baseY);
        ctx.lineTo(ridgeMidX - width * 0.015, py + horizonY * 0.24);
        ctx.closePath();
        ctx.fill();

        // Deep cool shadow slope on opposite face
        const shGrad = ctx.createLinearGradient(px, py, prev.x * width, baseY);
        shGrad.addColorStop(0, "rgba(130, 174, 200, 0.26)");
        shGrad.addColorStop(0.5, "rgba(22, 46, 66, 0.5)");
        shGrad.addColorStop(1, "rgba(14, 30, 44, 0.25)");
        ctx.fillStyle = shGrad;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(prev.x * width, prev.y * horizonY);
        ctx.lineTo(ridgeMidX - width * 0.015, py + horizonY * 0.24);
        ctx.closePath();
        ctx.fill();

        // Crisp snow ridge highlight line
        ctx.strokeStyle = "rgba(240, 248, 255, 0.38)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(ridgeMidX - width * 0.015, py + horizonY * 0.24);
        ctx.stroke();
      }

      // Cold atmospheric valley haze separating far peaks from the glacier
      const haze = ctx.createLinearGradient(0, horizonY * 0.42, 0, horizonY);
      haze.addColorStop(0, "rgba(154, 198, 214, 0)");
      haze.addColorStop(1, "rgba(168, 208, 224, 0.24)");
      ctx.fillStyle = haze;
      ctx.fillRect(0, horizonY * 0.42, width, horizonY * 0.58);
    }

    _drawCenterGlacier(ctx, width, horizonY, P) {
      // Sweeping glacier ice sheet cascading from the mountain saddle down to the fjord
      const leftX = width * 0.29;
      const rightX = width * 0.71;
      const topY = horizonY * 0.52;
      const snoutTopY = horizonY * 0.78;
      const snoutBotY = horizonY + 8;

      // Upper curving glacier tongue (snowy ice flow with crevasse arcs)
      const flowGrad = ctx.createLinearGradient(0, topY, 0, snoutTopY);
      flowGrad.addColorStop(0, "#eef8fc");
      flowGrad.addColorStop(0.55, "#b6e0ef");
      flowGrad.addColorStop(1, "#6eb7cf");
      ctx.fillStyle = flowGrad;
      ctx.beginPath();
      ctx.moveTo(width * 0.41, topY);
      ctx.quadraticCurveTo(width * 0.5, topY - horizonY * 0.04, width * 0.59, topY + horizonY * 0.02);
      ctx.quadraticCurveTo(width * 0.65, snoutTopY - 22, rightX, snoutTopY);
      ctx.lineTo(leftX, snoutTopY);
      ctx.quadraticCurveTo(width * 0.36, snoutTopY - 24, width * 0.41, topY);
      ctx.closePath();
      ctx.fill();

      // Glacial flow lines & blue crevasse shadows across the upper tongue
      ctx.save();
      ctx.strokeStyle = "rgba(32, 102, 134, 0.35)";
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 6; i += 1) {
        const y = topY + (i + 1) * ((snoutTopY - topY) / 7);
        const spread = 0.08 + i * 0.022;
        ctx.beginPath();
        ctx.moveTo(width * (0.5 - spread), y);
        ctx.quadraticCurveTo(width * 0.5, y - 5 + (i % 2) * 3, width * (0.5 + spread), y + 2);
        ctx.stroke();
      }
      ctx.restore();

      // Dramatic vertical calving glacier wall meeting the water
      const wallWidth = rightX - leftX;
      for (let i = 0; i < this.glacierColumns.length; i += 1) {
        const col = this.glacierColumns[i];
        const cx = leftX + col.u * wallWidth;
        const cw = col.w * wallWidth + 2;
        const top = snoutTopY + col.topJitter * horizonY;

        const g = ctx.createLinearGradient(cx, top, cx, snoutBotY);
        if (col.shade > 0.66) {
          g.addColorStop(0, P.glacierLight);
          g.addColorStop(0.55, P.glacierMid);
          g.addColorStop(1, P.glacierDeep);
        } else if (col.shade > 0.33) {
          g.addColorStop(0, "#b8e6f4");
          g.addColorStop(0.55, "#4fa1bf");
          g.addColorStop(1, P.glacierCrevasse);
        } else {
          g.addColorStop(0, "#8ccde2");
          g.addColorStop(0.5, P.glacierDeep);
          g.addColorStop(1, "#0d2f44");
        }
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(cx, top);
        ctx.lineTo(cx + cw * 0.5, top - 4);
        ctx.lineTo(cx + cw, top + 2);
        ctx.lineTo(cx + cw, snoutBotY);
        ctx.lineTo(cx, snoutBotY);
        ctx.closePath();
        ctx.fill();

        // Sharp vertical crystalline highlight edge
        ctx.strokeStyle = "rgba(232, 249, 255, 0.28)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx + cw * 0.5, top - 4);
        ctx.lineTo(cx + cw * 0.5, snoutBotY);
        ctx.stroke();
      }

      // Luminous turquoise ice-cave glow right along the glacier waterline
      const baseGlow = ctx.createLinearGradient(0, snoutBotY - 22, 0, snoutBotY + 4);
      baseGlow.addColorStop(0, "rgba(64, 188, 212, 0)");
      baseGlow.addColorStop(1, "rgba(96, 214, 232, 0.38)");
      ctx.fillStyle = baseGlow;
      ctx.fillRect(leftX, snoutBotY - 22, wallWidth, 26);

      // Calving mist hugging the base of the ice wall
      const mist = ctx.createRadialGradient(
        width * 0.5,
        snoutBotY,
        20,
        width * 0.5,
        snoutBotY,
        wallWidth * 0.62
      );
      mist.addColorStop(0, "rgba(222, 244, 252, 0.32)");
      mist.addColorStop(1, "rgba(222, 244, 252, 0)");
      ctx.fillStyle = mist;
      ctx.fillRect(leftX - 80, snoutBotY - 34, wallWidth + 160, 52);

      // Falling calving ice blocks
      for (let i = 0; i < this.calvingBlocks.length; i += 1) {
        const blk = this.calvingBlocks[i];
        const bx = blk.uX * width;
        const by = blk.uY * horizonY;
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(blk.rot);
        ctx.fillStyle = "#dcf6ff";
        ctx.fillRect(-blk.size * 0.5, -blk.size * 0.5, blk.size, blk.size * 0.85);
        ctx.fillStyle = "#5ba4be";
        ctx.fillRect(-blk.size * 0.5, 0, blk.size, blk.size * 0.35);
        ctx.restore();
      }

      // Expanding splash rings & icy plume where calving blocks hit the water
      for (let i = 0; i < this.calvingSplashes.length; i += 1) {
        const sp = this.calvingSplashes[i];
        const t = sp.life / sp.maxLife;
        const sx = sp.uX * width;
        const sy = snoutBotY;
        const a = (1 - t) * 0.68;

        ctx.save();
        ctx.strokeStyle = `rgba(228, 248, 255, ${a})`;
        ctx.lineWidth = 2.2 * (1 - t) + 0.6;
        ctx.beginPath();
        ctx.ellipse(sx, sy, (14 + t * 72), (3 + t * 12), 0, 0, Math.PI * 2);
        ctx.stroke();

        const plumeH = Math.sin(t * Math.PI) * (sp.size * 3.1);
        ctx.fillStyle = `rgba(228, 248, 255, ${a * 0.6})`;
        ctx.beginPath();
        ctx.arc(sx, sy - plumeH * 0.45, sp.size * (0.9 + t * 0.9), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    _drawMidFjordWalls(ctx, width, horizonY, P) {
      // Left steep basalt fjord wall with hanging glacier & sunlit snow cap
      ctx.fillStyle = P.cliffLeft;
      ctx.beginPath();
      ctx.moveTo(0, horizonY + 80);
      ctx.lineTo(0, horizonY * 0.2);
      ctx.lineTo(width * 0.13, horizonY * 0.31);
      ctx.lineTo(width * 0.21, horizonY * 0.53);
      ctx.lineTo(width * 0.31, horizonY * 0.8);
      ctx.lineTo(width * 0.33, horizonY + 18);
      ctx.lineTo(0, horizonY + 80);
      ctx.closePath();
      ctx.fill();

      // Left wall snow cornice & rock strata highlight
      ctx.fillStyle = P.snowMid;
      ctx.beginPath();
      ctx.moveTo(0, horizonY * 0.2);
      ctx.lineTo(width * 0.13, horizonY * 0.31);
      ctx.lineTo(width * 0.21, horizonY * 0.53);
      ctx.lineTo(width * 0.15, horizonY * 0.51);
      ctx.lineTo(width * 0.09, horizonY * 0.38);
      ctx.lineTo(0, horizonY * 0.34);
      ctx.closePath();
      ctx.fill();

      // Left hanging glacier cascade
      const leftGlacier = ctx.createLinearGradient(width * 0.1, horizonY * 0.42, width * 0.26, horizonY * 0.9);
      leftGlacier.addColorStop(0, "#e6f6fc");
      leftGlacier.addColorStop(0.55, "#83c6dc");
      leftGlacier.addColorStop(1, "#2a718e");
      ctx.fillStyle = leftGlacier;
      ctx.beginPath();
      ctx.moveTo(width * 0.07, horizonY * 0.42);
      ctx.lineTo(width * 0.14, horizonY * 0.48);
      ctx.lineTo(width * 0.24, horizonY * 0.84);
      ctx.lineTo(width * 0.17, horizonY * 0.86);
      ctx.lineTo(width * 0.09, horizonY * 0.58);
      ctx.closePath();
      ctx.fill();

      // Right steep basalt fjord wall
      ctx.fillStyle = P.cliffRight;
      ctx.beginPath();
      ctx.moveTo(width, horizonY + 80);
      ctx.lineTo(width, horizonY * 0.16);
      ctx.lineTo(width * 0.86, horizonY * 0.29);
      ctx.lineTo(width * 0.77, horizonY * 0.5);
      ctx.lineTo(width * 0.69, horizonY * 0.79);
      ctx.lineTo(width * 0.67, horizonY + 18);
      ctx.lineTo(width, horizonY + 80);
      ctx.closePath();
      ctx.fill();

      // Right wall snow cap & lit shoulder
      ctx.fillStyle = P.snowBright;
      ctx.beginPath();
      ctx.moveTo(width, horizonY * 0.16);
      ctx.lineTo(width * 0.86, horizonY * 0.29);
      ctx.lineTo(width * 0.77, horizonY * 0.5);
      ctx.lineTo(width * 0.83, horizonY * 0.52);
      ctx.lineTo(width * 0.91, horizonY * 0.36);
      ctx.lineTo(width, horizonY * 0.3);
      ctx.closePath();
      ctx.fill();

      // Right hanging glacier chute
      const rightGlacier = ctx.createLinearGradient(width * 0.89, horizonY * 0.38, width * 0.72, horizonY * 0.9);
      rightGlacier.addColorStop(0, "#e8f8fe");
      rightGlacier.addColorStop(0.55, "#74bdd6");
      rightGlacier.addColorStop(1, "#215c76");
      ctx.fillStyle = rightGlacier;
      ctx.beginPath();
      ctx.moveTo(width * 0.92, horizonY * 0.38);
      ctx.lineTo(width * 0.84, horizonY * 0.45);
      ctx.lineTo(width * 0.73, horizonY * 0.84);
      ctx.lineTo(width * 0.8, horizonY * 0.86);
      ctx.lineTo(width * 0.89, horizonY * 0.56);
      ctx.closePath();
      ctx.fill();

      // Subtle atmospheric frost rim along cliff silhouettes
      ctx.strokeStyle = "rgba(214, 238, 248, 0.26)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, horizonY * 0.2);
      ctx.lineTo(width * 0.13, horizonY * 0.31);
      ctx.lineTo(width * 0.21, horizonY * 0.53);
      ctx.moveTo(width, horizonY * 0.16);
      ctx.lineTo(width * 0.86, horizonY * 0.29);
      ctx.lineTo(width * 0.77, horizonY * 0.5);
      ctx.stroke();
    }

    _drawLighthouse(ctx, width, horizonY, P, envScale = 1) {
      const lx = width * 0.205;
      const ly = horizonY * 0.53;
      const s = envScale;
      const period = FM.CONFIG.FJORD.lighthousePeriodSeconds;
      const sweep = Math.sin((this.time * Math.PI * 2) / period);
      const beamIntensity = Math.max(0.2, 0.58 + 0.42 * sweep);

      // Rotating volumetric lantern beam cutting through cold air
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      const beamAngle = -0.05 + sweep * 0.15;
      const beamLen = Math.max(width * 0.44, 240 * s);
      const lampX = lx;
      const lampY = ly - 28 * s;

      const grad = ctx.createLinearGradient(
        lampX,
        lampY,
        lampX + Math.cos(beamAngle) * beamLen,
        lampY + Math.sin(beamAngle) * beamLen
      );
      grad.addColorStop(0, `rgba(255, 242, 192, ${0.34 * beamIntensity})`);
      grad.addColorStop(0.55, `rgba(255, 232, 170, ${0.1 * beamIntensity})`);
      grad.addColorStop(1, "rgba(255, 232, 170, 0)");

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

      // Tower silhouette dusted with frost
      ctx.fillStyle = "#e4e3dc";
      ctx.beginPath();
      ctx.moveTo(lx - 6 * s, ly + 4 * s);
      ctx.lineTo(lx - 3.6 * s, ly - 25 * s);
      ctx.lineTo(lx + 3.6 * s, ly - 25 * s);
      ctx.lineTo(lx + 6 * s, ly + 4 * s);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#ae3c32";
      ctx.fillRect(lx - 4.7 * s, ly - 14 * s, 9.4 * s, 6 * s);
      ctx.beginPath();
      ctx.moveTo(lx - 5 * s, ly - 26 * s);
      ctx.lineTo(lx, ly - 33 * s);
      ctx.lineTo(lx + 5 * s, ly - 26 * s);
      ctx.closePath();
      ctx.fill();

      const halo = ctx.createRadialGradient(lampX, lampY, 1, lampX, lampY, 22 * s);
      halo.addColorStop(0, "rgba(255, 248, 214, 0.96)");
      halo.addColorStop(0.35, "rgba(255, 224, 145, 0.48)");
      halo.addColorStop(1, "rgba(255, 224, 145, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(lampX, lampY, 22 * s, 0, Math.PI * 2);
      ctx.fill();
    }

    _drawWaterAndReflections(ctx, width, height, baseWaterY, horizonY, P) {
      // Deep glacial water gradient
      const waterGrad = ctx.createLinearGradient(0, horizonY - 6, 0, height);
      waterGrad.addColorStop(0, "#3a7890");
      waterGrad.addColorStop(0.14, P.waterSurface);
      waterGrad.addColorStop(0.45, P.waterMid);
      waterGrad.addColorStop(1, P.waterDeep);
      ctx.fillStyle = waterGrad;
      ctx.fillRect(0, horizonY - 4, width, height - horizonY + 8);

      // Soft mirrored reflection of the glowing glacier wall & alpenglow sky
      ctx.save();
      const glacierReflGrad = ctx.createLinearGradient(0, horizonY, 0, horizonY + (height - horizonY) * 0.55);
      glacierReflGrad.addColorStop(0, "rgba(186, 232, 244, 0.34)");
      glacierReflGrad.addColorStop(0.45, "rgba(88, 178, 206, 0.16)");
      glacierReflGrad.addColorStop(1, "rgba(16, 62, 86, 0)");
      ctx.fillStyle = glacierReflGrad;
      ctx.beginPath();
      ctx.moveTo(width * 0.29, horizonY);
      ctx.lineTo(width * 0.71, horizonY);
      ctx.lineTo(width * 0.78, height * 0.85);
      ctx.lineTo(width * 0.22, height * 0.85);
      ctx.closePath();
      ctx.fill();

      // Subtle emerald aurora shimmer ripples across the dark fjord water
      const reflectX = width * 0.5;
      for (let i = 0; i < 24; i += 1) {
        const y = baseWaterY + 5 + i * ((height - baseWaterY) / 24);
        const w = 110 + i * 18 + Math.sin(this.time * 1.45 + i * 0.9) * 26;
        const shift = Math.sin(this.time * 1.15 + i * 0.7) * 16;
        const alpha = (0.14 - (i / 24) * 0.1) * (0.85 + 0.15 * Math.sin(this.time * 2.2 + i));
        ctx.fillStyle =
          i % 3 === 0
            ? `rgba(116, 224, 200, ${alpha * 0.9})`
            : `rgba(224, 246, 255, ${alpha})`;
        ctx.fillRect(reflectX - w * 0.5 + shift, y, w, 2);
      }

      // Crisp drifting frozen ice-slush sheen glints on the water surface
      for (let i = 0; i < 12; i += 1) {
        const gx = ((i * 97 + this.time * (14 + (i % 3) * 5)) % (width + 60)) - 30;
        const gy = baseWaterY + 12 + (i % 5) * ((height - baseWaterY) * 0.16);
        const twinkle = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(this.time * 3.1 + i * 1.7));
        ctx.fillStyle = `rgba(232, 250, 255, ${twinkle * 0.38})`;
        ctx.fillRect(gx, gy, 16 + (i % 3) * 10, 1.5);
      }
      ctx.restore();

      // Far subtle wave band
      ctx.beginPath();
      ctx.moveTo(0, height);
      for (let x = 0; x <= width; x += 18) {
        ctx.lineTo(x, this.getWaveSurfaceY(x, baseWaterY - 3, 0.2, 0.6));
      }
      ctx.lineTo(width, height);
      ctx.closePath();
      ctx.fillStyle = "rgba(34, 88, 112, 0.45)";
      ctx.fill();
    }

    _drawBrashIce(ctx, width, baseWaterY, P, envScale = 1) {
      // Scattered glacial ice chunks bobbing near the calving glacier terminus
      for (let i = 0; i < this.brashIce.length; i += 1) {
        const c = this.brashIce[i];
        const x = c.x * width + Math.sin(this.time * 0.45 + c.phase) * 6 * envScale;
        const y = this.getWaveSurfaceY(x, baseWaterY + (2 + (i % 4) * 5) * envScale, c.phase * 0.4, 0.5);
        const rw = c.w * envScale;
        const rh = c.h * envScale;
        ctx.fillStyle = "rgba(216, 242, 252, 0.68)";
        ctx.beginPath();
        ctx.ellipse(x, y, rw, rh, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = P.iceUnder;
        ctx.fillRect(x - rw * 0.7, y + rh * 0.4, rw * 1.4, 2.2 * envScale);
      }
    }

    _drawIcebergs(ctx, width, baseWaterY, depthLayer, P, envScale = 1) {
      const yOffset = (depthLayer === 0 ? 10 : 42) * envScale;
      const amp = (depthLayer === 0 ? 0.8 : 1.15) * envScale;
      const phase = depthLayer === 0 ? 1.4 : 3.2;

      for (let i = 0; i < this.icebergs.length; i += 1) {
        const b = this.icebergs[i];
        if (b.depth !== depthLayer) continue;

        const bx = b.x * width;
        const by = this.getWaveSurfaceY(bx, baseWaterY + yOffset, phase, amp);
        const tilt = Math.cos(bx * 0.011 + this.time * 1.35 + phase) * 0.09;

        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(tilt);

        const hw = b.w * 0.5 * envScale;
        const h = b.h * envScale;

        // Underwater turquoise keel glow
        const keel = ctx.createRadialGradient(0, 4, 2, 0, 6, hw * 1.08);
        keel.addColorStop(0, depthLayer === 0 ? "rgba(52, 168, 198, 0.34)" : "rgba(44, 152, 184, 0.42)");
        keel.addColorStop(1, "rgba(44, 152, 184, 0)");
        ctx.fillStyle = keel;
        ctx.beginPath();
        ctx.ellipse(0, 5, hw * 1.08, h * 0.42 + 6, 0, 0, Math.PI);
        ctx.fill();

        if (b.shape === "floe") {
          // Flat frosted drifting sea-ice floe
          ctx.fillStyle = "#5ba4be";
          ctx.beginPath();
          ctx.moveTo(-hw, 2);
          ctx.lineTo(-hw * 0.82, -h * 0.55);
          ctx.lineTo(hw * 0.78, -h * 0.5);
          ctx.lineTo(hw, 2);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = P.iceTop;
          ctx.beginPath();
          ctx.moveTo(-hw * 0.82, -h * 0.55);
          ctx.lineTo(-hw * 0.45, -h);
          ctx.lineTo(hw * 0.48, -h * 0.92);
          ctx.lineTo(hw * 0.78, -h * 0.5);
          ctx.closePath();
          ctx.fill();
        } else if (b.shape === "tabular") {
          // Flat-topped tabular iceberg with faceted ice cliffs
          ctx.fillStyle = "#2b7391";
          ctx.beginPath();
          ctx.moveTo(-hw, 2);
          ctx.lineTo(-hw * 0.88, -h * 0.85);
          ctx.lineTo(0, -h * 0.92);
          ctx.lineTo(0, 2);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = "#7fc4dc";
          ctx.beginPath();
          ctx.moveTo(0, 2);
          ctx.lineTo(0, -h * 0.92);
          ctx.lineTo(hw * 0.84, -h * 0.78);
          ctx.lineTo(hw, 2);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = P.iceTop;
          ctx.beginPath();
          ctx.moveTo(-hw * 0.88, -h * 0.85);
          ctx.lineTo(-hw * 0.5, -h * 1.12);
          ctx.lineTo(hw * 0.55, -h * 1.06);
          ctx.lineTo(hw * 0.84, -h * 0.78);
          ctx.lineTo(0, -h * 0.92);
          ctx.closePath();
          ctx.fill();
        } else {
          // Dramatic peaked glacial spire / ridge iceberg
          const peakX = b.shape === "spire" ? -hw * 0.12 : hw * 0.18;
          ctx.fillStyle = "#256684";
          ctx.beginPath();
          ctx.moveTo(-hw, 2);
          ctx.lineTo(-hw * 0.52, -h * 0.58);
          ctx.lineTo(peakX, -h * 1.18);
          ctx.lineTo(peakX + 6, 2);
          ctx.closePath();
          ctx.fill();

          const litFace = ctx.createLinearGradient(peakX, -h * 1.18, hw, 2);
          litFace.addColorStop(0, "#effaff");
          litFace.addColorStop(0.55, "#9fd8ea");
          litFace.addColorStop(1, "#4e9ab8");
          ctx.fillStyle = litFace;
          ctx.beginPath();
          ctx.moveTo(peakX, -h * 1.18);
          ctx.lineTo(hw * 0.45, -h * 0.7);
          ctx.lineTo(hw, 2);
          ctx.lineTo(peakX + 6, 2);
          ctx.closePath();
          ctx.fill();
        }

        // Crisp waterline foam & frost rim
        ctx.strokeStyle = "rgba(232, 248, 255, 0.65)";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-hw - 3, 2);
        ctx.lineTo(hw + 3, 2);
        ctx.stroke();

        ctx.restore();
      }
    }

    _drawForegroundWaves(ctx, width, height, baseWaterY, P) {
      const layers = [
        { offsetY: 18, phase: 1.9, amp: 0.95, color: "rgba(16, 56, 78, 0.76)", foam: 0.44 },
        { offsetY: 50, phase: 3.4, amp: 1.25, color: "rgba(9, 32, 48, 0.88)", foam: 0.34 },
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

        // Crisp icy foam crest
        ctx.beginPath();
        for (let x = 0; x <= width; x += 18) {
          const y = this.getWaveSurfaceY(x, y0, layer.phase, layer.amp);
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = `rgba(226, 246, 252, ${layer.foam + Math.abs(this.surge) * 0.08})`;
        ctx.lineWidth = l === 0 ? 1.9 : 1.2;
        ctx.stroke();
      }
    }

    _drawPierAndBuoy(ctx, width, height, baseWaterY, horizonY, P, envScale = 1) {
      const s = envScale;
      // Bobbing iron mooring buoy dusted with rime ice
      const buoyX = width * 0.81;
      const buoyY = this.getWaveSurfaceY(buoyX, baseWaterY + 18 * s, 1.9, s);
      const tilt = Math.cos(buoyX * 0.011 + this.time * 1.35 + 1.9) * 0.16;

      ctx.save();
      ctx.translate(buoyX, buoyY);
      ctx.rotate(tilt);
      ctx.scale(s, s);
      ctx.fillStyle = "#34414a";
      ctx.beginPath();
      ctx.ellipse(0, 0, 14, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#b84f3d";
      ctx.fillRect(-5, -18, 10, 18);
      // Frost rim on buoy collar
      ctx.fillStyle = "rgba(232, 246, 252, 0.82)";
      ctx.fillRect(-10, -3, 20, 2.5);
      // Blinking amber beacon
      const blink = Math.sin(this.time * 2.8) > 0.35 ? 1 : 0.25;
      ctx.fillStyle = `rgba(255, 202, 112, ${blink})`;
      ctx.beginPath();
      ctx.arc(0, -20, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Weathered wooden pier on the left capped with snow and delicate icicles
      const pierW = width * 0.24;
      const pierTopY = Math.max(height * 0.7, horizonY + 18 * s);
      const pilingPositions = [0.055, 0.125, 0.2];
      const beamH = 12 * s;
      const pilingW = 12 * s;

      for (let i = 0; i < pilingPositions.length; i += 1) {
        const px = width * pilingPositions[i];
        ctx.fillStyle = P.woodMid;
        ctx.fillRect(px - pilingW * 0.5, pierTopY - 9 * s, pilingW, height - pierTopY + 16);
        ctx.fillStyle = P.woodDark;
        ctx.fillRect(px + pilingW * 0.16, pierTopY - 9 * s, pilingW * 0.34, height - pierTopY + 16);
        // Snow cap on each piling head
        ctx.fillStyle = P.iceTop;
        ctx.beginPath();
        ctx.ellipse(px, pierTopY - 9 * s, 7.5 * s, 3.2 * s, 0, Math.PI, Math.PI * 2);
        ctx.fill();
      }

      // Pier deck beam
      ctx.fillStyle = P.woodDark;
      ctx.fillRect(0, pierTopY, pierW, beamH);
      ctx.fillStyle = P.woodLight;
      ctx.fillRect(0, pierTopY, pierW, 3 * s);

      // Fresh snow drift sitting along top of pier beam
      ctx.fillStyle = P.snowBright;
      ctx.beginPath();
      ctx.moveTo(0, pierTopY + 1);
      for (let x = 0; x <= pierW; x += 24 * s) {
        ctx.lineTo(x, pierTopY - (3.5 + Math.sin(x * 0.06) * 2.2) * s);
      }
      ctx.lineTo(pierW, pierTopY + 2);
      ctx.closePath();
      ctx.fill();

      // Delicate hanging icicles along the underside of the pier beam
      ctx.fillStyle = "rgba(216, 244, 252, 0.78)";
      const icicleStep = Math.max(12, 19 * s);
      for (let x = 16 * s; x < pierW - 8 * s; x += icicleStep) {
        const len = (7 + ((Math.round(x) * 13) % 12)) * s;
        ctx.beginPath();
        ctx.moveTo(x - 2.2 * s, pierTopY + beamH - 1);
        ctx.lineTo(x, pierTopY + beamH - 1 + len);
        ctx.lineTo(x + 2.2 * s, pierTopY + beamH - 1);
        ctx.closePath();
        ctx.fill();
      }
    }

    _drawShoreIceShelves(ctx, width, height, baseWaterY, P) {
      // Frosted rock & thick shelf ice grounding the bottom corners
      ctx.fillStyle = "#08141e";
      ctx.beginPath();
      ctx.moveTo(0, height);
      ctx.lineTo(0, height * 0.79);
      ctx.lineTo(width * 0.13, height * 0.86);
      ctx.lineTo(width * 0.29, height * 0.92);
      ctx.lineTo(width * 0.71, height * 0.92);
      ctx.lineTo(width * 0.87, height * 0.85);
      ctx.lineTo(width, height * 0.78);
      ctx.lineTo(width, height);
      ctx.closePath();
      ctx.fill();

      // Thick icy snow crust blanketing both rocky foreground shelves
      ctx.fillStyle = "rgba(218, 242, 252, 0.72)";
      ctx.beginPath();
      ctx.moveTo(0, height * 0.785);
      ctx.lineTo(width * 0.13, height * 0.855);
      ctx.lineTo(width * 0.27, height * 0.915);
      ctx.lineTo(width * 0.24, height * 0.935);
      ctx.lineTo(width * 0.11, height * 0.88);
      ctx.lineTo(0, height * 0.82);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(width, height * 0.775);
      ctx.lineTo(width * 0.87, height * 0.845);
      ctx.lineTo(width * 0.73, height * 0.915);
      ctx.lineTo(width * 0.76, height * 0.935);
      ctx.lineTo(width * 0.89, height * 0.87);
      ctx.lineTo(width, height * 0.81);
      ctx.closePath();
      ctx.fill();

      // Subtle glowing ice-blue edge where the shelves meet the water
      ctx.strokeStyle = "rgba(176, 228, 244, 0.35)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, height * 0.785);
      ctx.lineTo(width * 0.13, height * 0.855);
      ctx.lineTo(width * 0.27, height * 0.915);
      ctx.moveTo(width * 0.73, height * 0.915);
      ctx.lineTo(width * 0.87, height * 0.845);
      ctx.lineTo(width, height * 0.775);
      ctx.stroke();
    }
  }

  FM.FjordEnvironment = FjordEnvironment;
})(window);
