/**
 * Procedural Web Audio ambience for the fjord and manometer steam valve.
 * Gracefully stays silent until explicitly enabled by a user gesture.
 */
(function (root) {
  const FM = (root.FjordManometer = root.FjordManometer || {});

  class FjordAudio {
    constructor() {
      this.ctx = null;
      this.enabled = false;
      this.masterGain = null;
      this.seaGain = null;
      this.seaFilter = null;
      this.steamGain = null;
      this.steamFilter = null;
    }

    _ensureContext() {
      if (this.ctx) return true;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;

      const ctx = new AudioCtx();
      this.ctx = ctx;

      const masterGain = ctx.createGain();
      masterGain.gain.value = 0.0;
      masterGain.connect(ctx.destination);
      this.masterGain = masterGain;

      // Create reusable 2s white noise buffer
      const bufferSize = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }

      // Low-pass filtered sea wind & swell bed
      const seaSource = ctx.createBufferSource();
      seaSource.buffer = buffer;
      seaSource.loop = true;

      const seaFilter = ctx.createBiquadFilter();
      seaFilter.type = "lowpass";
      seaFilter.frequency.value = 260;

      const seaGain = ctx.createGain();
      seaGain.gain.value = 0.16;

      seaSource.connect(seaFilter);
      seaFilter.connect(seaGain);
      seaGain.connect(masterGain);
      seaSource.start();

      // Band-pass steam hiss for release valve
      const steamSource = ctx.createBufferSource();
      steamSource.buffer = buffer;
      steamSource.loop = true;

      const steamFilter = ctx.createBiquadFilter();
      steamFilter.type = "bandpass";
      steamFilter.frequency.value = 2200;
      steamFilter.Q.value = 1.4;

      const steamGain = ctx.createGain();
      steamGain.gain.value = 0.0;

      steamSource.connect(steamFilter);
      steamFilter.connect(steamGain);
      steamGain.connect(masterGain);
      steamSource.start();

      this.seaFilter = seaFilter;
      this.seaGain = seaGain;
      this.steamFilter = steamFilter;
      this.steamGain = steamGain;

      return true;
    }

    toggle() {
      this.setEnabled(!this.enabled);
      return this.enabled;
    }

    setEnabled(next) {
      if (next) {
        if (!this._ensureContext()) {
          this.enabled = false;
          return;
        }
        if (this.ctx.state === "suspended") {
          this.ctx.resume().catch(() => {});
        }
        this.enabled = true;
        this.masterGain.gain.setTargetAtTime(0.55, this.ctx.currentTime, 0.15);
      } else {
        this.enabled = false;
        if (this.ctx && this.masterGain) {
          this.masterGain.gain.setTargetAtTime(0.0, this.ctx.currentTime, 0.1);
        }
      }
    }

    update(tideNorm, valveOpen, dangerFactor) {
      if (!this.enabled || !this.ctx) return;
      const now = this.ctx.currentTime;

      const seaCutoff = 200 + Math.abs(tideNorm) * 240 + dangerFactor * 180;
      const seaVol = 0.13 + Math.abs(tideNorm) * 0.08;
      this.seaFilter.frequency.setTargetAtTime(seaCutoff, now, 0.12);
      this.seaGain.gain.setTargetAtTime(seaVol, now, 0.12);

      const steamVol = valveOpen * 0.22;
      this.steamGain.gain.setTargetAtTime(steamVol, now, 0.06);
      this.steamFilter.frequency.setTargetAtTime(1600 + valveOpen * 1600, now, 0.08);
    }

    playDialTap() {
      if (!this.enabled || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(920, now);
      osc.frequency.exponentialRampToValueAtTime(340, now + 0.055);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.07);
    }

    playPumpThump() {
      if (!this.enabled || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(145, now);
      osc.frequency.exponentialRampToValueAtTime(58, now + 0.09);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.11);
    }

    playGlassPing() {
      if (!this.enabled || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(1320, now);
      osc.frequency.exponentialRampToValueAtTime(1180, now + 0.12);
      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.15);
    }

    playWarningAlarm() {
      if (!this.enabled || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(620, now);
      osc.frequency.setValueAtTime(480, now + 0.08);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.19);
    }

    playIcebergCrack() {
      if (!this.enabled || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(110, now);
      osc.frequency.exponentialRampToValueAtTime(38, now + 0.28);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.31);
    }

    playVictoryFanfare() {
      if (!this.enabled || !this.ctx) return;
      const now = this.ctx.currentTime;
      const notes = [523.25, 659.25, 783.99]; // C5, E5, G5
      notes.forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = "triangle";
        const t = now + i * 0.11;
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.11, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(t);
        osc.stop(t + 0.4);
      });
    }

    playFailureTone() {
      if (!this.enabled || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(190, now);
      osc.frequency.exponentialRampToValueAtTime(72, now + 0.42);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.46);
    }
  }

  FM.FjordAudio = FjordAudio;
})(window);
