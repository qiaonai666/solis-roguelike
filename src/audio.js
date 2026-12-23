// Minimalist procedural Web Audio synthesizer for Solis

const PENTATONIC = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = localStorage.getItem('solis_muted') === '1';
    this.xpCombo = 0;
    this.lastXpTime = 0;
    this.lastHitTime = 0;
    this.lastShootTime = 0;
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    localStorage.setItem('solis_muted', this.muted ? '1' : '0');
    return this.muted;
  }

  _ready() {
    return !this.muted && this.ctx && this.ctx.state === 'running';
  }

  playTone(freq, duration = 0.12, type = 'sine', volume = 0.06, slideTo = null, delay = 0) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playShoot() {
    if (!this._ready()) return;
    const now = performance.now();
    if (now - this.lastShootTime < 85) return;
    this.lastShootTime = now;
    this.playTone(620 + Math.random() * 90, 0.055, 'triangle', 0.022, 260);
  }

  playHit(isCrit = false) {
    if (!this._ready()) return;
    const now = performance.now();
    if (!isCrit && now - this.lastHitTime < 55) return;
    this.lastHitTime = now;
    if (isCrit) {
      this.playTone(460, 0.075, 'triangle', 0.045, 920);
    } else {
      this.playTone(170 + Math.random() * 40, 0.045, 'sine', 0.026, 75);
    }
  }

  playKill(isHeavy = false) {
    if (!this._ready()) return;
    if (isHeavy) {
      this.playTone(140, 0.22, 'sawtooth', 0.04, 48);
      this.playTone(330, 0.14, 'sine', 0.03, 180);
    } else {
      this.playTone(260 + Math.random() * 60, 0.07, 'sine', 0.025, 110);
    }
  }

  playXp() {
    if (!this._ready()) return;
    const now = performance.now();
    if (now - this.lastXpTime > 900) {
      this.xpCombo = 0;
    } else {
      this.xpCombo = Math.min(PENTATONIC.length - 1, this.xpCombo + 1);
    }
    this.lastXpTime = now;
    const freq = PENTATONIC[this.xpCombo];
    this.playTone(freq, 0.11, 'sine', 0.035);
  }

  playDash() {
    if (!this._ready()) return;
    this.playTone(280, 0.14, 'sine', 0.05, 580);
    this.playTone(140, 0.16, 'triangle', 0.03, 90);
  }

  playNova() {
    if (!this._ready()) return;
    this.playTone(220, 0.28, 'sine', 0.045, 88);
    this.playTone(440, 0.18, 'triangle', 0.022, 160);
  }

  playLightning() {
    if (!this._ready()) return;
    this.playTone(980, 0.08, 'sawtooth', 0.022, 340);
  }

  playLevelUp() {
    if (!this._ready()) return;
    [392.0, 493.88, 587.33, 783.99].forEach((freq, i) => {
      this.playTone(freq, 0.34, 'sine', 0.048, null, i * 0.065);
    });
  }

  playSelect() {
    if (!this._ready()) return;
    this.playTone(587.33, 0.09, 'sine', 0.04, 880);
  }

  playDamage() {
    if (!this._ready()) return;
    this.playTone(125, 0.2, 'sawtooth', 0.055, 52);
  }

  playBossWarn() {
    if (!this._ready()) return;
    this.playTone(110, 0.45, 'triangle', 0.06, 98, 0);
    this.playTone(110, 0.55, 'triangle', 0.065, 82, 0.5);
  }

  playChest() {
    if (!this._ready()) return;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.playTone(f, 0.28, 'triangle', 0.042, null, i * 0.055);
    });
  }
}
