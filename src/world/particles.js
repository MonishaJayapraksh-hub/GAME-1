/**
 * Particle system for drifting glacial mist, multi-depth snowfall,
 * coastal spray, steam vents, and glass-tube bubbles inside the manometer.
 */
(function (root) {
  const FM = (root.FjordManometer = root.FjordManometer || {});

  class ParticleSystem {
    constructor() {
      this.mist = [];
      this.spray = [];
      this.snowFar = [];
      this.snowNear = [];
      this.steam = [];
      this.bubbles = [];
      this.initialized = false;
    }

    resize(width, height, prevWidth = 0, prevHeight = 0) {
      if (!this.initialized || prevWidth <= 0 || prevHeight <= 0) {
        this.initAmbient(width, height);
        return;
      }

      const sx = width / prevWidth;
      const sy = height / prevHeight;
      const rescale = (arr) => {
        for (let i = 0; i < arr.length; i += 1) {
          arr[i].x *= sx;
          arr[i].y *= sy;
        }
      };

      rescale(this.mist);
      rescale(this.spray);
      rescale(this.snowFar);
      rescale(this.snowNear);
      rescale(this.steam);
    }

    initAmbient(width, height) {
      const cfg = FM.CONFIG.PARTICLES;
      const waterline = height * FM.CONFIG.FJORD.waterlineRatio;
      this.mist.length = 0;
      this.spray.length = 0;
      this.snowFar.length = 0;
      this.snowNear.length = 0;

      for (let i = 0; i < cfg.maxMist; i += 1) {
        this.mist.push({
          x: Math.random() * width,
          y: waterline - 95 + Math.random() * 110,
          radiusX: 75 + Math.random() * 145,
          radiusY: 16 + Math.random() * 28,
          vx: 5 + Math.random() * 13,
          alpha: 0.04 + Math.random() * 0.09,
          phase: Math.random() * Math.PI * 2,
        });
      }

      for (let i = 0; i < cfg.maxSpray; i += 1) {
        this.spray.push({
          x: Math.random() * width,
          y: waterline - 20 + Math.random() * (height - waterline + 20),
          vx: 10 + Math.random() * 18,
          vy: 14 + Math.random() * 26,
          size: 0.7 + Math.random() * 1.2,
          alpha: 0.1 + Math.random() * 0.18,
        });
      }

      for (let i = 0; i < cfg.maxSnowFar; i += 1) {
        this.snowFar.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: 8 + Math.random() * 12,
          vy: 16 + Math.random() * 18,
          size: 0.9 + Math.random() * 1.3,
          alpha: 0.28 + Math.random() * 0.34,
          swayPhase: Math.random() * Math.PI * 2,
          swaySpeed: 1.0 + Math.random() * 1.4,
          swayAmp: 8 + Math.random() * 12,
        });
      }

      for (let i = 0; i < cfg.maxSnowNear; i += 1) {
        this.snowNear.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: 14 + Math.random() * 20,
          vy: 28 + Math.random() * 26,
          size: 1.8 + Math.random() * 2.1,
          alpha: 0.42 + Math.random() * 0.42,
          swayPhase: Math.random() * Math.PI * 2,
          swaySpeed: 1.4 + Math.random() * 1.8,
          swayAmp: 14 + Math.random() * 16,
        });
      }

      this.initialized = true;
    }

    emitSteam(x, y, intensity, dirX = 1, dirY = -1) {
      const cfg = FM.CONFIG.PARTICLES;
      if (this.steam.length >= cfg.maxSteam) return;
      const count = Math.ceil(intensity * 3);
      for (let i = 0; i < count; i += 1) {
        if (this.steam.length >= cfg.maxSteam) break;
        const spread = (Math.random() - 0.5) * 0.7;
        const speed = 55 + Math.random() * 110 * intensity;
        this.steam.push({
          x: x + (Math.random() - 0.5) * 6,
          y: y + (Math.random() - 0.5) * 6,
          vx: (dirX + spread) * speed,
          vy: (dirY - Math.random() * 0.4) * speed,
          radius: 4 + Math.random() * 5,
          life: 0,
          maxLife: 0.55 + Math.random() * 0.7,
          alpha: 0.3 + Math.random() * 0.28,
        });
      }
    }

    emitBubble(tubeId, normX) {
      const cfg = FM.CONFIG.PARTICLES;
      if (this.bubbles.length >= cfg.maxBubbles) return;
      this.bubbles.push({
        tubeId,
        offsetX: (normX - 0.5) * 0.65,
        progress: 0,
        speed: 0.45 + Math.random() * 0.6,
        radius: 1.4 + Math.random() * 2.2,
        wobblePhase: Math.random() * Math.PI * 2,
      });
    }

    _updateFlakeArray(arr, dt, width, height, windFactor) {
      for (let i = 0; i < arr.length; i += 1) {
        const f = arr[i];
        f.swayPhase += f.swaySpeed * dt;
        f.x += (f.vx * (0.65 + windFactor * 1.1) + Math.sin(f.swayPhase) * f.swayAmp) * dt;
        f.y += f.vy * dt;
        if (f.x > width + 14) f.x = -14;
        if (f.x < -14) f.x = width + 14;
        if (f.y > height + 10) {
          f.y = -10;
          f.x = Math.random() * width;
        }
      }
    }

    update(dt, width, height, windFactor) {
      if (!this.initialized) this.initAmbient(width, height);

      for (let i = 0; i < this.mist.length; i += 1) {
        const m = this.mist[i];
        m.x += m.vx * (0.7 + windFactor * 0.85) * dt;
        m.phase += dt * 0.5;
        if (m.x - m.radiusX > width + 50) {
          m.x = -m.radiusX - 50;
          m.y = height * FM.CONFIG.FJORD.waterlineRatio - 100 + Math.random() * 115;
        }
      }

      for (let i = 0; i < this.spray.length; i += 1) {
        const s = this.spray[i];
        s.x += s.vx * (0.8 + windFactor * 1.1) * dt;
        s.y += s.vy * dt;
        if (s.x > width + 10) s.x = -10;
        if (s.y > height + 10) {
          s.y = height * FM.CONFIG.FJORD.waterlineRatio - 15;
          s.x = Math.random() * width;
        }
      }

      this._updateFlakeArray(this.snowFar, dt, width, height, windFactor);
      this._updateFlakeArray(this.snowNear, dt, width, height, windFactor);

      for (let i = this.steam.length - 1; i >= 0; i -= 1) {
        const p = this.steam[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          this.steam.splice(i, 1);
          continue;
        }
        p.vx *= 0.96;
        p.vy -= 22 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.radius += 18 * dt;
      }

      for (let i = this.bubbles.length - 1; i >= 0; i -= 1) {
        const b = this.bubbles[i];
        b.progress += b.speed * dt;
        b.wobblePhase += dt * 6;
        if (b.progress >= 1) {
          this.bubbles.splice(i, 1);
        }
      }
    }

    renderMist(ctx) {
      for (let i = 0; i < this.mist.length; i += 1) {
        const m = this.mist[i];
        const y = m.y + Math.sin(m.phase) * 5;
        const grad = ctx.createRadialGradient(m.x, y, 4, m.x, y, m.radiusX);
        grad.addColorStop(0, `rgba(210, 232, 242, ${m.alpha})`);
        grad.addColorStop(1, "rgba(210, 232, 242, 0)");
        ctx.save();
        ctx.translate(m.x, y);
        ctx.scale(1, m.radiusY / m.radiusX);
        ctx.translate(-m.x, -y);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(m.x, y, m.radiusX, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    renderSnow(ctx, layer = "near") {
      const arr = layer === "far" ? this.snowFar : this.snowNear;
      ctx.save();
      for (let i = 0; i < arr.length; i += 1) {
        const f = arr[i];
        if (layer === "near" && f.size > 2.6) {
          const g = ctx.createRadialGradient(f.x, f.y, 0.2, f.x, f.y, f.size * 1.45);
          g.addColorStop(0, `rgba(242, 250, 255, ${f.alpha})`);
          g.addColorStop(1, "rgba(242, 250, 255, 0)");
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.size * 1.45, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = `rgba(235, 246, 252, ${f.alpha})`;
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.size, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    renderSpray(ctx) {
      ctx.save();
      for (let i = 0; i < this.spray.length; i += 1) {
        const s = this.spray[i];
        ctx.fillStyle = `rgba(220, 240, 248, ${s.alpha})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    renderSteam(ctx) {
      ctx.save();
      for (let i = 0; i < this.steam.length; i += 1) {
        const p = this.steam[i];
        const t = p.life / p.maxLife;
        const a = p.alpha * (1 - t);
        const grad = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, p.radius);
        grad.addColorStop(0, `rgba(236, 246, 250, ${a})`);
        grad.addColorStop(1, "rgba(212, 232, 240, 0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  FM.ParticleSystem = ParticleSystem;
})(window);
