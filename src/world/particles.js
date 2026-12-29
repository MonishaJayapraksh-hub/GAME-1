/**
 * Particle system for drifting sea mist, coastal spray, steam vents, and
 * glass-tube bubbles inside the manometer.
 */
(function (root) {
  const FM = (root.FjordManometer = root.FjordManometer || {});

  class ParticleSystem {
    constructor() {
      this.mist = [];
      this.spray = [];
      this.steam = [];
      this.bubbles = [];
      this.initialized = false;
    }

    initAmbient(width, height) {
      const cfg = FM.CONFIG.PARTICLES;
      const waterline = height * FM.CONFIG.FJORD.waterlineRatio;
      this.mist.length = 0;
      this.spray.length = 0;

      for (let i = 0; i < cfg.maxMist; i += 1) {
        this.mist.push({
          x: Math.random() * width,
          y: waterline - 90 + Math.random() * 115,
          radiusX: 70 + Math.random() * 120,
          radiusY: 16 + Math.random() * 24,
          vx: 6 + Math.random() * 14,
          alpha: 0.04 + Math.random() * 0.08,
          phase: Math.random() * Math.PI * 2,
        });
      }

      for (let i = 0; i < cfg.maxSpray; i += 1) {
        this.spray.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: 14 + Math.random() * 22,
          vy: 18 + Math.random() * 34,
          size: 0.9 + Math.random() * 1.7,
          alpha: 0.14 + Math.random() * 0.28,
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
        progress: 0, // 0 = bottom of column, 1 = liquid surface
        speed: 0.45 + Math.random() * 0.6,
        radius: 1.4 + Math.random() * 2.2,
        wobblePhase: Math.random() * Math.PI * 2,
      });
    }

    update(dt, width, height, windFactor) {
      if (!this.initialized) this.initAmbient(width, height);

      // Update drifting mist banks
      for (let i = 0; i < this.mist.length; i += 1) {
        const m = this.mist[i];
        m.x += m.vx * (0.7 + windFactor * 0.8) * dt;
        m.phase += dt * 0.5;
        if (m.x - m.radiusX > width + 40) {
          m.x = -m.radiusX - 40;
          m.y = height * FM.CONFIG.FJORD.waterlineRatio - 95 + Math.random() * 120;
        }
      }

      // Update diagonal coastal spray / light sleet
      for (let i = 0; i < this.spray.length; i += 1) {
        const s = this.spray[i];
        s.x += s.vx * (0.8 + windFactor * 1.1) * dt;
        s.y += s.vy * dt;
        if (s.x > width + 10) s.x = -10;
        if (s.y > height + 10) {
          s.y = -10;
          s.x = Math.random() * width;
        }
      }

      // Update steam puffs
      for (let i = this.steam.length - 1; i >= 0; i -= 1) {
        const p = this.steam[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          this.steam.splice(i, 1);
          continue;
        }
        p.vx *= 0.96;
        p.vy -= 22 * dt; // buoyancy
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.radius += 18 * dt;
      }

      // Update tube bubbles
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
        grad.addColorStop(0, `rgba(198, 222, 228, ${m.alpha})`);
        grad.addColorStop(1, "rgba(198, 222, 228, 0)");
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

    renderSpray(ctx) {
      ctx.save();
      for (let i = 0; i < this.spray.length; i += 1) {
        const s = this.spray[i];
        ctx.fillStyle = `rgba(220, 238, 244, ${s.alpha})`;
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
        grad.addColorStop(0, `rgba(232, 244, 246, ${a})`);
        grad.addColorStop(1, "rgba(210, 230, 236, 0)");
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
