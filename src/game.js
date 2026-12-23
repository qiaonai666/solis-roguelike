import { SoundEngine } from './audio.js';
import {
  BOSS_DEFS,
  ENEMY_TYPES,
  ICONS,
  MAX_LEVEL,
  META_UPGRADES,
  PASSIVES,
  WEAPONS,
  metaCost
} from './data.js';

const SAVE_KEY = 'solis_save_v1';
const RING_CIRCUMFERENCE = 2 * Math.PI * 28; // matches r="28" in SVG
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function distSq(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function loadSave() {
  const fallback = {
    bestTime: 0,
    bestKills: 0,
    dust: 0,
    meta: { atk: 0, hp: 0, spd: 0, xp: 0, mag: 0, reroll: 0 }
  };
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return {
      bestTime: Number(parsed.bestTime) || 0,
      bestKills: Number(parsed.bestKills) || 0,
      dust: Number(parsed.dust) || 0,
      meta: { ...fallback.meta, ...(parsed.meta || {}) }
    };
  } catch {
    return fallback;
  }
}

function saveData(data) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(data));
  } catch {
    // ignore storage errors
  }
}

class SolisGame {
  constructor() {
    this.canvas = document.getElementById('gameCanvas');
    this.ctx = this.canvas.getContext('2d');
    this.sound = new SoundEngine();
    this.save = loadSave();

    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.mode = 'title'; // 'title' | 'playing' | 'levelup' | 'paused' | 'gameover'
    this.metaReturnMode = 'title';
    this.lastFrame = 0;
    this.rafId = null;
    this.hitstop = 0;
    this.ambientTime = 0;
    this.toastTimer = null;

    // Input state
    this.keys = new Set();
    this.joystick = {
      active: false,
      pointerId: null,
      originX: 0,
      originY: 0,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      maxRadius: 56
    };

    // Cached DOM refs
    this.el = {
      hud: document.getElementById('hud'),
      xpFill: document.getElementById('xpFill'),
      hudLevel: document.getElementById('hudLevel'),
      hudKills: document.getElementById('hudKills'),
      hudTime: document.getElementById('hudTime'),
      hudWave: document.getElementById('hudWave'),
      hpText: document.getElementById('hpText'),
      hpFill: document.getElementById('hpFill'),
      hpGhost: document.getElementById('hpGhost'),
      hudDust: document.getElementById('hudDust'),
      slotBar: document.getElementById('slotBar'),
      bossBar: document.getElementById('bossBar'),
      bossName: document.getElementById('bossName'),
      bossHpText: document.getElementById('bossHpText'),
      bossHpFill: document.getElementById('bossHpFill'),
      bossWarn: document.getElementById('bossWarn'),
      bossWarnText: document.getElementById('bossWarnText'),
      btnDash: document.getElementById('btnDash'),
      dashRing: document.getElementById('dashRingProgress'),
      titleScreen: document.getElementById('titleScreen'),
      bestTime: document.getElementById('bestTime'),
      bestKills: document.getElementById('bestKills'),
      totalDust: document.getElementById('totalDust'),
      levelUpScreen: document.getElementById('levelUpScreen'),
      levelUpTitle: document.getElementById('levelUpTitle'),
      upgradeCards: document.getElementById('upgradeCards'),
      btnReroll: document.getElementById('btnReroll'),
      rerollCount: document.getElementById('rerollCount'),
      pauseScreen: document.getElementById('pauseScreen'),
      pauseStats: document.getElementById('pauseStats'),
      pauseBuild: document.getElementById('pauseBuild'),
      gameOverScreen: document.getElementById('gameOverScreen'),
      overStats: document.getElementById('overStats'),
      overBuild: document.getElementById('overBuild'),
      newRecordBadge: document.getElementById('newRecordBadge'),
      metaScreen: document.getElementById('metaScreen'),
      metaDust: document.getElementById('metaDust'),
      metaList: document.getElementById('metaList'),
      toast: document.getElementById('toast')
    };

    // Ambient floating stars for depth
    this.stars = Array.from({ length: 42 }, () => ({
      x: (Math.random() - 0.5) * 1600,
      y: (Math.random() - 0.5) * 1600,
      size: 0.9 + Math.random() * 1.4,
      alpha: 0.08 + Math.random() * 0.22,
      parallax: 0.22 + Math.random() * 0.35
    }));

    this._resetRunState();
    this._bindEvents();
    this._resize();
    this._syncSoundIcons();
    this._renderTitleRecords();
    this._registerSW();
    this.startLoop();
  }

  _registerSW() {
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  _resetRunState() {
    const m = this.save.meta;
    const baseMaxHp = 100 + m.hp * 18;
    this.state = {
      time: 0,
      kills: 0,
      dustEarned: 0,
      xp: 0,
      xpToNext: 8,
      level: 1,
      wave: 1,
      pendingLevelUps: 0,
      rerolls: 1 + m.reroll,
      spawnTimer: 0.5,
      nextBossTime: 75,
      bossIndex: 0,
      bossWarnTimer: 0,
      cameraX: 0,
      cameraY: 0,
      shakeMag: 0,
      currentChoices: [],
      player: {
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        aimX: 1,
        aimY: 0,
        hp: baseMaxHp,
        maxHp: baseMaxHp,
        radius: 13,
        invuln: 0,
        dashTimer: 0,
        dashCooldown: 0,
        dashDirX: 1,
        dashDirY: 0,
        hitFlash: 0,
        afterimages: []
      },
      weapons: { lance: 1 },
      passives: {},
      weaponTimers: { lance: 0.25, nova: 1.2, arc: 0.9, zenith: 1.5, sigil: 0.8 },
      orbitAngle: 0,
      orbitHitCooldowns: new Map(),
      enemies: [],
      projectiles: [],
      enemyProjectiles: [],
      sigils: [],
      gems: [],
      pickups: [],
      particles: [],
      rings: [],
      arcs: [],
      strikes: [],
      texts: [],
      boss: null,
      uid: 1
    };
  }

  _getStats() {
    const m = this.save.meta;
    const p = this.state.passives;
    const dmgMult = 1 + m.atk * 0.08 + (p.edge || 0) * PASSIVES.edge.perLevel;
    const cdMult = Math.max(0.45, 1 - (p.cadence || 0) * PASSIVES.cadence.perLevel);
    const speed = 212 * (1 + m.spd * 0.05 + (p.swift || 0) * PASSIVES.swift.perLevel);
    const dashCd = Math.max(1.1, 2.35 * (1 - (p.swift || 0) * 0.09));
    const magnet = 92 * (1 + m.mag * 0.18 + (p.gravity || 0) * PASSIVES.gravity.perLevel);
    const xpMult = 1 + m.xp * 0.1;
    const critChance = 0.08 + (p.precision || 0) * PASSIVES.precision.perLevel;
    const critMult = 1.7 + (p.precision || 0) * 0.16;
    return { dmgMult, cdMult, speed, dashCd, magnet, xpMult, critChance, critMult };
  }

  _bindEvents() {
    window.addEventListener('resize', () => this._resize());
    window.addEventListener('orientationchange', () => setTimeout(() => this._resize(), 80));

    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.mode === 'playing') {
        this.pause();
      }
    });

    // Keyboard controls
    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) {
        e.preventDefault();
      }
      this.keys.add(k);

      if (this.mode === 'playing') {
        if (k === ' ') this.triggerDash();
        if (k === 'escape' || k === 'p') this.pause();
      } else if (this.mode === 'paused') {
        if (k === 'escape' || k === 'p') this.resume();
      } else if (this.mode === 'levelup') {
        if (k === '1' || k === '2' || k === '3') {
          const idx = Number(k) - 1;
          if (this.state.currentChoices[idx]) this._pickUpgrade(this.state.currentChoices[idx]);
        } else if (k === 'r') {
          this._rerollUpgrades();
        }
      }
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.key.toLowerCase());
    });

    // Touch / pointer virtual joystick
    this.canvas.addEventListener('pointerdown', (e) => {
      this.sound.unlock();
      if (this.mode !== 'playing') return;
      if (this.joystick.active) return;
      this.joystick.active = true;
      this.joystick.pointerId = e.pointerId;
      this.joystick.originX = e.clientX;
      this.joystick.originY = e.clientY;
      this.joystick.x = e.clientX;
      this.joystick.y = e.clientY;
      this.joystick.vx = 0;
      this.joystick.vy = 0;
      this.canvas.setPointerCapture?.(e.pointerId);
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.joystick.active || e.pointerId !== this.joystick.pointerId) return;
      const dx = e.clientX - this.joystick.originX;
      const dy = e.clientY - this.joystick.originY;
      const d = Math.hypot(dx, dy);
      const maxR = this.joystick.maxRadius;
      if (d > maxR) {
        const excess = d - maxR;
        // Subtle anchor follow so long thumb drags stay effortless
        const nx = dx / d;
        const ny = dy / d;
        this.joystick.originX += nx * excess * 0.55;
        this.joystick.originY += ny * excess * 0.55;
        this.joystick.x = this.joystick.originX + nx * maxR;
        this.joystick.y = this.joystick.originY + ny * maxR;
        this.joystick.vx = nx;
        this.joystick.vy = ny;
      } else {
        this.joystick.x = e.clientX;
        this.joystick.y = e.clientY;
        const dead = 6;
        if (d < dead) {
          this.joystick.vx = 0;
          this.joystick.vy = 0;
        } else {
          this.joystick.vx = dx / maxR;
          this.joystick.vy = dy / maxR;
        }
      }
    });

    const endJoy = (e) => {
      if (this.joystick.active && e.pointerId === this.joystick.pointerId) {
        this.joystick.active = false;
        this.joystick.pointerId = null;
        this.joystick.vx = 0;
        this.joystick.vy = 0;
      }
    };
    this.canvas.addEventListener('pointerup', endJoy);
    this.canvas.addEventListener('pointercancel', endJoy);

    // UI buttons
    document.getElementById('btnStart').addEventListener('click', () => {
      this.sound.unlock();
      this.sound.playSelect();
      this.startRun();
    });
    document.getElementById('btnRetry').addEventListener('click', () => {
      this.sound.unlock();
      this.sound.playSelect();
      this.startRun();
    });
    document.getElementById('btnPause').addEventListener('click', () => this.pause());
    document.getElementById('btnResume').addEventListener('click', () => {
      this.sound.playSelect();
      this.resume();
    });
    document.getElementById('btnRestartFromPause').addEventListener('click', () => {
      this.sound.playSelect();
      this.startRun();
    });
    document.getElementById('btnHomeFromPause').addEventListener('click', () => this.goHome());
    document.getElementById('btnHomeFromOver').addEventListener('click', () => this.goHome());
    document.getElementById('btnDash').addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.sound.unlock();
      this.triggerDash();
    });
    document.getElementById('btnReroll').addEventListener('click', () => this._rerollUpgrades());

    const muteHandler = () => {
      this.sound.unlock();
      this.sound.toggleMute();
      this._syncSoundIcons();
    };
    document.getElementById('btnMuteHud').addEventListener('click', muteHandler);
    document.getElementById('btnMuteTitle').addEventListener('click', muteHandler);

    document.getElementById('btnOpenMeta').addEventListener('click', () => {
      this.sound.unlock();
      this.sound.playSelect();
      this.openMeta('title');
    });
    document.getElementById('btnMetaFromOver').addEventListener('click', () => {
      this.sound.playSelect();
      this.openMeta('gameover');
    });
    document.getElementById('btnCloseMeta').addEventListener('click', () => {
      this.sound.playSelect();
      this.closeMeta();
    });
  }

  _resize() {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  _syncSoundIcons() {
    const muted = this.sound.muted;
    document.querySelectorAll('.icon-sound-on').forEach((el) => el.classList.toggle('hidden', muted));
    document.querySelectorAll('.icon-sound-off').forEach((el) => el.classList.toggle('hidden', !muted));
  }

  _renderTitleRecords() {
    this.el.bestTime.textContent = formatTime(this.save.bestTime);
    this.el.bestKills.textContent = String(this.save.bestKills);
    this.el.totalDust.textContent = String(this.save.dust);
  }

  _showToast(msg) {
    this.el.toast.textContent = msg;
    this.el.toast.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.el.toast.classList.remove('show');
    }, 1800);
  }

  _setOverlays({ title = false, hud = false, levelup = false, pause = false, gameover = false, meta = false }) {
    this.el.titleScreen.classList.toggle('hidden', !title);
    this.el.hud.classList.toggle('hidden', !hud);
    this.el.levelUpScreen.classList.toggle('hidden', !levelup);
    this.el.pauseScreen.classList.toggle('hidden', !pause);
    this.el.gameOverScreen.classList.toggle('hidden', !gameover);
    this.el.metaScreen.classList.toggle('hidden', !meta);
  }

  startRun() {
    this._resetRunState();
    this.joystick.active = false;
    this.joystick.vx = 0;
    this.joystick.vy = 0;
    this.mode = 'playing';
    this._setOverlays({ hud: true });
    this._updateSlotBar();
    this._updateHud(true);
    // Gentle opening wave right away so there's instant action
    for (let i = 0; i < 5; i++) this._spawnEnemy('mote');
  }

  goHome() {
    this.mode = 'title';
    this.joystick.active = false;
    this._renderTitleRecords();
    this._setOverlays({ title: true });
  }

  pause() {
    if (this.mode !== 'playing') return;
    this.mode = 'paused';
    this.joystick.active = false;
    this.el.pauseStats.innerHTML = this._statsCellsHtml(true);
    this.el.pauseBuild.innerHTML = this._buildTagsHtml();
    this._setOverlays({ hud: true, pause: true });
  }

  resume() {
    if (this.mode !== 'paused') return;
    this.mode = 'playing';
    this.lastFrame = performance.now();
    this._setOverlays({ hud: true });
  }

  openMeta(returnMode) {
    this.metaReturnMode = returnMode;
    this._renderMeta();
    this.el.metaScreen.classList.remove('hidden');
  }

  closeMeta() {
    this.el.metaScreen.classList.add('hidden');
    if (this.metaReturnMode === 'title') {
      this._renderTitleRecords();
    }
  }

  _renderMeta() {
    this.el.metaDust.textContent = String(this.save.dust);
    this.el.metaList.innerHTML = '';
    for (const item of META_UPGRADES) {
      const lv = this.save.meta[item.id] || 0;
      const isMax = lv >= item.max;
      const cost = metaCost(item, lv);
      const canBuy = !isMax && this.save.dust >= cost;

      const row = document.createElement('div');
      row.className = 'meta-item';

      const pips = Array.from({ length: item.max }, (_, i) =>
        `<span class="meta-pip ${i < lv ? 'filled' : ''}"></span>`
      ).join('');

      row.innerHTML = `
        <div class="meta-info">
          <div class="meta-name">${item.name} <span class="meta-lv">LV.${lv}/${item.max}</span></div>
          <div class="meta-desc">${item.desc}</div>
          <div class="meta-pips">${pips}</div>
        </div>
        <button class="meta-buy" ${canBuy ? '' : 'disabled'}>${isMax ? '已满级' : `◆ ${cost}`}</button>
      `;

      const btn = row.querySelector('.meta-buy');
      if (canBuy) {
        btn.addEventListener('click', () => {
          this.save.dust -= cost;
          this.save.meta[item.id] = lv + 1;
          saveData(this.save);
          this.sound.playSelect();
          this._renderMeta();
          this._renderTitleRecords();
        });
      }
      this.el.metaList.appendChild(row);
    }
  }

  triggerDash() {
    if (this.mode !== 'playing') return;
    const p = this.state.player;
    if (p.dashCooldown > 0) return;
    const stats = this._getStats();

    let dx = 0;
    let dy = 0;
    if (this.joystick.active && (this.joystick.vx !== 0 || this.joystick.vy !== 0)) {
      dx = this.joystick.vx;
      dy = this.joystick.vy;
    } else {
      const kb = this._getKeyboardDir();
      if (kb.x !== 0 || kb.y !== 0) {
        dx = kb.x;
        dy = kb.y;
      } else {
        dx = p.aimX;
        dy = p.aimY;
      }
    }
    const len = Math.hypot(dx, dy) || 1;
    p.dashDirX = dx / len;
    p.dashDirY = dy / len;
    p.dashTimer = 0.16;
    p.invuln = Math.max(p.invuln, 0.28);
    p.dashCooldown = stats.dashCd;
    this.state.shakeMag = Math.max(this.state.shakeMag, 4.5);
    this.state.rings.push({ x: p.x, y: p.y, r: 10, maxR: 62, life: 0.24, maxLife: 0.24, color: '#D6B26E', width: 2 });
    this._burst(p.x, p.y, 10, '#F2EFE9', 160);
    this.sound.playDash();

    // Gentle knockback on nearby enemies during dash takeoff
    for (const e of this.state.enemies) {
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      if (d < 78 && d > 0.01) {
        e.kx += ((e.x - p.x) / d) * 190;
        e.ky += ((e.y - p.y) / d) * 190;
      }
    }
  }

  _getKeyboardDir() {
    let x = 0;
    let y = 0;
    if (this.keys.has('w') || this.keys.has('arrowup')) y -= 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) y += 1;
    if (this.keys.has('a') || this.keys.has('arrowleft')) x -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) x += 1;
    if (x !== 0 && y !== 0) {
      const inv = 1 / Math.SQRT2;
      x *= inv;
      y *= inv;
    }
    return { x, y };
  }

  startLoop() {
    this.lastFrame = performance.now();
    const tick = (now) => {
      const rawDt = (now - this.lastFrame) / 1000;
      this.lastFrame = now;
      const dt = Math.min(rawDt, 0.05);

      this.ambientTime += dt;
      if (this.mode === 'playing') {
        if (this.hitstop > 0) {
          this.hitstop -= dt;
        } else {
          this.update(dt);
        }
      }
      this.render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  update(dt) {
    const s = this.state;
    const p = s.player;
    const stats = this._getStats();

    s.time += dt;
    s.wave = 1 + Math.floor(s.time / 30);

    // Decay timers
    if (p.invuln > 0) p.invuln -= dt;
    if (p.dashCooldown > 0) p.dashCooldown -= dt;
    if (p.hitFlash > 0) p.hitFlash -= dt;
    if (s.shakeMag > 0) s.shakeMag = Math.max(0, s.shakeMag - dt * 28);
    if (s.bossWarnTimer > 0) {
      s.bossWarnTimer -= dt;
      this.el.bossWarn.classList.toggle('hidden', s.bossWarnTimer <= 0);
    }

    // Player movement
    if (p.dashTimer > 0) {
      p.dashTimer -= dt;
      const dashSpeed = stats.speed * 3.1;
      p.vx = p.dashDirX * dashSpeed;
      p.vy = p.dashDirY * dashSpeed;
      p.afterimages.push({ x: p.x, y: p.y, life: 0.22, maxLife: 0.22 });
    } else {
      let mx = 0;
      let my = 0;
      if (this.joystick.active && (this.joystick.vx !== 0 || this.joystick.vy !== 0)) {
        mx = this.joystick.vx;
        my = this.joystick.vy;
      } else {
        const kb = this._getKeyboardDir();
        mx = kb.x;
        my = kb.y;
      }
      const targetVx = mx * stats.speed;
      const targetVy = my * stats.speed;
      const accel = 1 - Math.exp(-16 * dt);
      p.vx += (targetVx - p.vx) * accel;
      p.vy += (targetVy - p.vy) * accel;

      if (Math.hypot(mx, my) > 0.15) {
        const len = Math.hypot(mx, my);
        p.aimX = mx / len;
        p.aimY = my / len;
      }
    }

    p.x += p.vx * dt;
    p.y += p.vy * dt;

    // Update afterimages
    for (let i = p.afterimages.length - 1; i >= 0; i--) {
      p.afterimages[i].life -= dt;
      if (p.afterimages[i].life <= 0) p.afterimages.splice(i, 1);
    }

    // Smooth camera follow
    const camLerp = 1 - Math.exp(-10 * dt);
    s.cameraX += (p.x - s.cameraX) * camLerp;
    s.cameraY += (p.y - s.cameraY) * camLerp;

    // Enemy spawning
    this._updateSpawning(dt);

    // Weapons
    this._updateWeapons(dt, stats);

    // Projectiles
    this._updateProjectiles(dt);
    this._updateSigils(dt);
    this._updateStrikes(dt);
    this._updateEnemyProjectiles(dt);

    // Enemies
    this._updateEnemies(dt);

    // Gems & Pickups
    this._updateGems(dt, stats);
    this._updatePickups(dt);

    // FX
    this._updateEffects(dt);

    // Trigger pending level ups cleanly
    if (s.pendingLevelUps > 0 && this.mode === 'playing') {
      this._openLevelUp();
      return;
    }

    this._updateHud(false);
  }

  _updateSpawning(dt) {
    const s = this.state;
    // Boss schedule
    if (!s.boss && s.time >= s.nextBossTime) {
      this._spawnBoss();
      s.nextBossTime += 75;
    }

    s.spawnTimer -= dt;
    if (s.spawnTimer > 0) return;

    const maxEnemies = Math.min(95, 28 + Math.floor(s.time * 0.65));
    if (s.enemies.length >= maxEnemies) {
      s.spawnTimer = 0.25;
      return;
    }

    const baseInterval = Math.max(0.28, 1.05 - s.time * 0.0055);
    s.spawnTimer = baseInterval;

    const burstCount = s.time < 25 ? 2 : s.time < 65 ? 3 : s.time < 120 ? 4 : 5;
    for (let i = 0; i < burstCount; i++) {
      if (s.enemies.length >= maxEnemies) break;
      this._spawnEnemy(this._rollEnemyType());
    }
  }

  _rollEnemyType() {
    const t = this.state.time;
    const r = Math.random();
    if (t < 20) return r < 0.85 ? 'mote' : 'dart';
    if (t < 45) {
      if (r < 0.58) return 'mote';
      if (r < 0.86) return 'dart';
      return 'monolith';
    }
    if (t < 85) {
      if (r < 0.42) return 'mote';
      if (r < 0.64) return 'dart';
      if (r < 0.82) return 'monolith';
      return 'splitter';
    }
    if (r < 0.34) return 'mote';
    if (r < 0.52) return 'dart';
    if (r < 0.68) return 'monolith';
    if (r < 0.84) return 'splitter';
    return 'ranger';
  }

  _spawnEnemy(typeKey, customX = null, customY = null, isChild = false) {
    const s = this.state;
    const def = ENEMY_TYPES[typeKey];
    const scale = 1 + s.time * 0.011;
    let x = customX;
    let y = customY;
    if (x === null || y === null) {
      const angle = Math.random() * Math.PI * 2;
      const halfDiag = Math.hypot(this.width, this.height) * 0.5;
      const dist = halfDiag + 55 + Math.random() * 50;
      x = s.player.x + Math.cos(angle) * dist;
      y = s.player.y + Math.sin(angle) * dist;
    }

    s.enemies.push({
      id: s.uid++,
      type: typeKey,
      name: def.name,
      shape: def.shape,
      color: def.color,
      x,
      y,
      kx: 0,
      ky: 0,
      hp: Math.round(def.hp * scale * (isChild ? 0.6 : 1)),
      maxHp: Math.round(def.hp * scale * (isChild ? 0.6 : 1)),
      speed: def.speed * (0.94 + Math.random() * 0.14),
      radius: isChild ? Math.max(7, def.radius * 0.78) : def.radius,
      dmg: Math.round(def.dmg * (1 + s.time * 0.004)),
      xp: def.xp,
      dust: def.dust,
      ranged: !!def.ranged,
      fireCd: 1.6 + Math.random() * 1.4,
      telegraph: 0,
      aimAngle: 0,
      hitFlash: 0,
      rot: Math.random() * Math.PI * 2,
      isBoss: false,
      isChild
    });
  }

  _spawnBoss() {
    const s = this.state;
    const idx = Math.min(s.bossIndex, BOSS_DEFS.length - 1);
    const def = BOSS_DEFS[idx];
    const cycleMult = 1 + Math.max(0, s.bossIndex - (BOSS_DEFS.length - 1)) * 0.65;
    s.bossIndex += 1;

    const angle = Math.random() * Math.PI * 2;
    const dist = Math.hypot(this.width, this.height) * 0.5 + 90;
    const boss = {
      id: s.uid++,
      type: 'boss',
      name: def.name,
      shape: 'boss',
      color: def.color,
      x: s.player.x + Math.cos(angle) * dist,
      y: s.player.y + Math.sin(angle) * dist,
      kx: 0,
      ky: 0,
      hp: Math.round(def.hp * cycleMult),
      maxHp: Math.round(def.hp * cycleMult),
      speed: def.speed,
      radius: def.radius,
      dmg: Math.round(def.dmg * (1 + (cycleMult - 1) * 0.4)),
      xp: def.xp,
      dust: def.dust,
      hitFlash: 0,
      rot: 0,
      isBoss: true,
      attackCd: 2.2,
      attackPattern: 0,
      dashTimer: 0,
      dashVx: 0,
      dashVy: 0
    };
    s.enemies.push(boss);
    s.boss = boss;
    s.bossWarnTimer = 2.6;
    this.el.bossWarnText.textContent = `${def.name} 降临`;
    this.el.bossWarn.classList.remove('hidden');
    this.el.bossBar.classList.remove('hidden');
    this.el.bossName.textContent = def.name;
    this.sound.playBossWarn();
  }

  _findNearestEnemies(x, y, maxRange, count = 1, excludeIds = null) {
    const list = [];
    const maxSq = maxRange * maxRange;
    for (const e of this.state.enemies) {
      if (excludeIds && excludeIds.has(e.id)) continue;
      const d2 = distSq(x, y, e.x, e.y);
      if (d2 <= maxSq) list.push({ e, d2 });
    }
    list.sort((a, b) => a.d2 - b.d2);
    return list.slice(0, count).map((o) => o.e);
  }

  _updateWeapons(dt, stats) {
    const s = this.state;
    const p = s.player;
    const w = s.weapons;
    const timers = s.weaponTimers;

    // 1. Pulse Lance
    if (w.lance) {
      timers.lance -= dt;
      if (timers.lance <= 0) {
        const cfg = WEAPONS.lance.levels[w.lance - 1];
        const targets = this._findNearestEnemies(p.x, p.y, 560, cfg.count);
        if (targets.length > 0) {
          timers.lance = cfg.cd * stats.cdMult;
          const baseAngle = Math.atan2(targets[0].y - p.y, targets[0].x - p.x);
          p.aimX = Math.cos(baseAngle);
          p.aimY = Math.sin(baseAngle);
          for (let i = 0; i < cfg.count; i++) {
            const target = targets[i] || targets[0];
            let angle = Math.atan2(target.y - p.y, target.x - p.x);
            if (cfg.count > 1 && targets.length < cfg.count) {
              const offset = (i - (cfg.count - 1) / 2) * 0.16;
              angle = baseAngle + offset;
            }
            s.projectiles.push({
              x: p.x + Math.cos(angle) * 14,
              y: p.y + Math.sin(angle) * 14,
              vx: Math.cos(angle) * cfg.speed,
              vy: Math.sin(angle) * cfg.speed,
              dmg: cfg.dmg * stats.dmgMult,
              pierce: cfg.pierce,
              life: 1.05,
              hitIds: new Set(),
              angle
            });
          }
          this.sound.playShoot();
        } else {
          timers.lance = 0.1;
        }
      }
    }

    // 2. Orbiting Glaives
    if (w.orbit) {
      const cfg = WEAPONS.orbit.levels[w.orbit - 1];
      s.orbitAngle += cfg.rotSpeed * dt;
      for (const [id, cd] of s.orbitHitCooldowns.entries()) {
        if (cd - dt <= 0) s.orbitHitCooldowns.delete(id);
        else s.orbitHitCooldowns.set(id, cd - dt);
      }
      for (let i = 0; i < cfg.count; i++) {
        const a = s.orbitAngle + (i * Math.PI * 2) / cfg.count;
        const bx = p.x + Math.cos(a) * cfg.radius;
        const by = p.y + Math.sin(a) * cfg.radius;
        for (const e of s.enemies) {
          if (s.orbitHitCooldowns.has(e.id)) continue;
          const hitR = e.radius + cfg.size;
          if (distSq(bx, by, e.x, e.y) <= hitR * hitR) {
            s.orbitHitCooldowns.set(e.id, 0.28);
            this._damageEnemy(e, cfg.dmg * stats.dmgMult, bx, by, 105);
          }
        }
      }
    }

    // 3. Echo Nova
    if (w.nova) {
      timers.nova -= dt;
      if (timers.nova <= 0) {
        const cfg = WEAPONS.nova.levels[w.nova - 1];
        timers.nova = cfg.cd * stats.cdMult;
        s.rings.push({ x: p.x, y: p.y, r: 16, maxR: cfg.radius, life: 0.34, maxLife: 0.34, color: '#F2EFE9', width: 2.2 });
        s.rings.push({ x: p.x, y: p.y, r: 10, maxR: cfg.radius * 0.78, life: 0.28, maxLife: 0.28, color: '#D6B26E', width: 1.2 });
        this.sound.playNova();
        this.state.shakeMag = Math.max(this.state.shakeMag, 3);
        const r2 = cfg.radius * cfg.radius;
        for (const e of s.enemies) {
          if (distSq(p.x, p.y, e.x, e.y) <= r2) {
            this._damageEnemy(e, cfg.dmg * stats.dmgMult, p.x, p.y, cfg.knock);
          }
        }
      }
    }

    // 4. Arc Prism (Chain Lightning)
    if (w.arc) {
      timers.arc -= dt;
      if (timers.arc <= 0) {
        const cfg = WEAPONS.arc.levels[w.arc - 1];
        const first = this._findNearestEnemies(p.x, p.y, cfg.range, 1)[0];
        if (first) {
          timers.arc = cfg.cd * stats.cdMult;
          const visited = new Set([first.id]);
          const pts = [{ x: p.x, y: p.y }, { x: first.x, y: first.y }];
          this._damageEnemy(first, cfg.dmg * stats.dmgMult, p.x, p.y, 40);
          let cur = first;
          for (let i = 1; i < cfg.chains; i++) {
            const next = this._findNearestEnemies(cur.x, cur.y, 210, 1, visited)[0];
            if (!next) break;
            visited.add(next.id);
            pts.push({ x: next.x, y: next.y });
            this._damageEnemy(next, cfg.dmg * stats.dmgMult * (0.94 ** i), cur.x, cur.y, 35);
            cur = next;
          }
          s.arcs.push({ pts, life: 0.2, maxLife: 0.2 });
          this.sound.playLightning();
        } else {
          timers.arc = 0.14;
        }
      }
    }

    // 5. Zenith Strike
    if (w.zenith) {
      timers.zenith -= dt;
      if (timers.zenith <= 0) {
        const cfg = WEAPONS.zenith.levels[w.zenith - 1];
        const targets = this._findNearestEnemies(p.x, p.y, 460, cfg.count);
        if (targets.length > 0) {
          timers.zenith = cfg.cd * stats.cdMult;
          for (let i = 0; i < cfg.count; i++) {
            const t = targets[i] || targets[Math.floor(Math.random() * targets.length)];
            const jitterX = targets[i] ? 0 : (Math.random() - 0.5) * 90;
            const jitterY = targets[i] ? 0 : (Math.random() - 0.5) * 90;
            s.strikes.push({
              x: t.x + jitterX,
              y: t.y + jitterY,
              radius: cfg.radius,
              dmg: cfg.dmg * stats.dmgMult,
              delay: 0.62,
              maxDelay: 0.62,
              flash: 0
            });
          }
        } else {
          timers.zenith = 0.2;
        }
      }
    }

    // 6. Boomerang Sigil
    if (w.sigil) {
      timers.sigil -= dt;
      if (timers.sigil <= 0) {
        const cfg = WEAPONS.sigil.levels[w.sigil - 1];
        const target = this._findNearestEnemies(p.x, p.y, 480, 1)[0];
        if (target) {
          timers.sigil = cfg.cd * stats.cdMult;
          const base = Math.atan2(target.y - p.y, target.x - p.x);
          for (let i = 0; i < cfg.count; i++) {
            const a = base + (i * Math.PI * 2) / cfg.count;
            s.sigils.push({
              x: p.x,
              y: p.y,
              vx: Math.cos(a) * cfg.speed,
              vy: Math.sin(a) * cfg.speed,
              speed: cfg.speed,
              size: cfg.size,
              dmg: cfg.dmg * stats.dmgMult,
              age: 0,
              returning: false,
              rot: a,
              hitCooldowns: new Map()
            });
          }
          this.sound.playShoot();
        } else {
          timers.sigil = 0.16;
        }
      }
    }
  }

  _updateProjectiles(dt) {
    const s = this.state;
    for (let i = s.projectiles.length - 1; i >= 0; i--) {
      const pr = s.projectiles[i];
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.life -= dt;

      let remove = pr.life <= 0;
      if (!remove) {
        for (const e of s.enemies) {
          if (pr.hitIds.has(e.id)) continue;
          const hitR = e.radius + 7;
          if (distSq(pr.x, pr.y, e.x, e.y) <= hitR * hitR) {
            pr.hitIds.add(e.id);
            this._damageEnemy(e, pr.dmg, pr.x, pr.y, 90);
            pr.pierce -= 1;
            if (pr.pierce <= 0) {
              remove = true;
              break;
            }
          }
        }
      }
      if (remove) s.projectiles.splice(i, 1);
    }
  }

  _updateSigils(dt) {
    const s = this.state;
    const p = s.player;
    for (let i = s.sigils.length - 1; i >= 0; i--) {
      const g = s.sigils[i];
      g.age += dt;
      g.rot += 12 * dt;

      if (g.age > 0.42) g.returning = true;
      if (g.returning) {
        const dx = p.x - g.x;
        const dy = p.y - g.y;
        const d = Math.hypot(dx, dy) || 1;
        g.vx += ((dx / d) * g.speed * 1.25 - g.vx) * Math.min(1, dt * 8);
        g.vy += ((dy / d) * g.speed * 1.25 - g.vy) * Math.min(1, dt * 8);
        if (d < 22 || g.age > 2.6) {
          s.sigils.splice(i, 1);
          continue;
        }
      }
      g.x += g.vx * dt;
      g.y += g.vy * dt;

      for (const [id, cd] of g.hitCooldowns.entries()) {
        if (cd - dt <= 0) g.hitCooldowns.delete(id);
        else g.hitCooldowns.set(id, cd - dt);
      }
      for (const e of s.enemies) {
        if (g.hitCooldowns.has(e.id)) continue;
        const hitR = e.radius + g.size;
        if (distSq(g.x, g.y, e.x, e.y) <= hitR * hitR) {
          g.hitCooldowns.set(e.id, 0.25);
          this._damageEnemy(e, g.dmg, g.x, g.y, 70);
        }
      }
    }
  }

  _updateStrikes(dt) {
    const s = this.state;
    for (let i = s.strikes.length - 1; i >= 0; i--) {
      const st = s.strikes[i];
      if (st.flash > 0) {
        st.flash -= dt;
        if (st.flash <= 0) s.strikes.splice(i, 1);
        continue;
      }
      st.delay -= dt;
      if (st.delay <= 0) {
        st.flash = 0.22;
        s.rings.push({ x: st.x, y: st.y, r: 8, maxR: st.radius * 1.15, life: 0.28, maxLife: 0.28, color: '#D6B26E', width: 2.2 });
        this._burst(st.x, st.y, 12, '#D6B26E', 210);
        this.state.shakeMag = Math.max(this.state.shakeMag, 4.2);
        this.sound.playNova();
        const r2 = st.radius * st.radius;
        for (const e of s.enemies) {
          if (distSq(st.x, st.y, e.x, e.y) <= r2) {
            this._damageEnemy(e, st.dmg, st.x, st.y, 120);
          }
        }
      }
    }
  }

  _updateEnemyProjectiles(dt) {
    const s = this.state;
    const p = s.player;
    for (let i = s.enemyProjectiles.length - 1; i >= 0; i--) {
      const ep = s.enemyProjectiles[i];
      ep.x += ep.vx * dt;
      ep.y += ep.vy * dt;
      ep.life -= dt;
      if (ep.life <= 0) {
        s.enemyProjectiles.splice(i, 1);
        continue;
      }
      const hitR = p.radius + ep.r;
      if (distSq(ep.x, ep.y, p.x, p.y) <= hitR * hitR) {
        this._damagePlayer(ep.dmg);
        s.enemyProjectiles.splice(i, 1);
      }
    }
  }

  _updateEnemies(dt) {
    const s = this.state;
    const p = s.player;
    const enemies = s.enemies;

    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if (e.hp <= 0) {
        this._onEnemyKilled(e);
        enemies.splice(i, 1);
        continue;
      }

      if (e.hitFlash > 0) e.hitFlash -= dt;

      const dx = p.x - e.x;
      const dy = p.y - e.y;
      const d = Math.hypot(dx, dy) || 1;
      const nx = dx / d;
      const ny = dy / d;

      // Movement logic
      if (e.isBoss) {
        e.rot += dt * 0.9;
        this._updateBossAI(e, nx, ny, d, dt);
      } else if (e.ranged) {
        e.aimAngle = Math.atan2(dy, dx);
        e.rot = e.aimAngle;
        if (e.telegraph > 0) {
          e.telegraph -= dt;
          if (e.telegraph <= 0) {
            s.enemyProjectiles.push({
              x: e.x + Math.cos(e.aimAngle) * (e.radius + 4),
              y: e.y + Math.sin(e.aimAngle) * (e.radius + 4),
              vx: Math.cos(e.aimAngle) * 235,
              vy: Math.sin(e.aimAngle) * 235,
              r: 5.5,
              dmg: e.dmg,
              life: 3.2
            });
            e.fireCd = 2.6 + Math.random() * 0.9;
          }
        } else {
          if (d > 240) {
            e.x += nx * e.speed * dt;
            e.y += ny * e.speed * dt;
          } else if (d < 150) {
            e.x -= nx * e.speed * 0.65 * dt;
            e.y -= ny * e.speed * 0.65 * dt;
          }
          e.fireCd -= dt;
          if (e.fireCd <= 0 && d < 460) {
            e.telegraph = 0.65;
          }
        }
      } else {
        e.x += nx * e.speed * dt;
        e.y += ny * e.speed * dt;
        e.rot = e.shape === 'dart' ? Math.atan2(dy, dx) : e.rot + dt * (e.shape === 'hex' ? 1.1 : 0.45);
      }

      // Knockback decay
      e.x += e.kx * dt;
      e.y += e.ky * dt;
      const kbDecay = Math.exp(-8 * dt);
      e.kx *= kbDecay;
      e.ky *= kbDecay;

      // Soft separation so crowds stay crisp & readable
      for (let j = i - 1; j >= Math.max(0, i - 12); j--) {
        const o = enemies[j];
        const sdx = e.x - o.x;
        const sdy = e.y - o.y;
        const minD = e.radius + o.radius;
        const sd2 = sdx * sdx + sdy * sdy;
        if (sd2 > 0.01 && sd2 < minD * minD) {
          const sd = Math.sqrt(sd2);
          const push = (minD - sd) * 0.35;
          const px = (sdx / sd) * push;
          const py = (sdy / sd) * push;
          if (!e.isBoss) { e.x += px; e.y += py; }
          if (!o.isBoss) { o.x -= px; o.y -= py; }
        }
      }

      // Player contact damage
      const touchR = e.radius + p.radius - 3;
      if (d < touchR) {
        this._damagePlayer(e.dmg);
        if (!e.isBoss) {
          e.kx -= nx * 130;
          e.ky -= ny * 130;
        }
      }

      // Keep very distant non-boss enemies wrapped closer so action stays dense
      if (!e.isBoss && d > Math.max(this.width, this.height) * 1.15 + 160) {
        const a = Math.random() * Math.PI * 2;
        const rd = Math.hypot(this.width, this.height) * 0.5 + 45;
        e.x = p.x + Math.cos(a) * rd;
        e.y = p.y + Math.sin(a) * rd;
      }
    }
  }

  _updateBossAI(b, nx, ny, dist, dt) {
    if (b.dashTimer > 0) {
      b.dashTimer -= dt;
      b.x += b.dashVx * dt;
      b.y += b.dashVy * dt;
      return;
    }

    b.x += nx * b.speed * dt;
    b.y += ny * b.speed * dt;
    b.attackCd -= dt;
    if (b.attackCd <= 0) {
      b.attackPattern = (b.attackPattern + 1) % 3;
      if (b.attackPattern === 0) {
        // Radial geometric volley
        const count = 10;
        const offset = Math.atan2(ny, nx);
        for (let i = 0; i < count; i++) {
          const a = offset + (i * Math.PI * 2) / count;
          this.state.enemyProjectiles.push({
            x: b.x + Math.cos(a) * b.radius,
            y: b.y + Math.sin(a) * b.radius,
            vx: Math.cos(a) * 195,
            vy: Math.sin(a) * 195,
            r: 6,
            dmg: Math.round(b.dmg * 0.7),
            life: 3.8
          });
        }
        this.state.rings.push({ x: b.x, y: b.y, r: b.radius, maxR: b.radius + 54, life: 0.3, maxLife: 0.3, color: '#E05A47', width: 2 });
        b.attackCd = 2.6;
      } else if (b.attackPattern === 1) {
        // Telegraphed surge lunge
        b.dashTimer = 0.38;
        b.dashVx = nx * 320;
        b.dashVy = ny * 320;
        this.state.rings.push({ x: b.x, y: b.y, r: b.radius * 0.7, maxR: b.radius + 36, life: 0.25, maxLife: 0.25, color: '#D6B26E', width: 1.8 });
        b.attackCd = 2.4;
      } else {
        // Summon escort motes
        for (let i = 0; i < 4; i++) {
          const a = (i * Math.PI) / 2 + b.rot;
          this._spawnEnemy('dart', b.x + Math.cos(a) * 58, b.y + Math.sin(a) * 58, true);
        }
        b.attackCd = 3.0;
      }
    }
  }

  _damageEnemy(e, rawDmg, srcX, srcY, knock = 0) {
    const stats = this._getStats();
    const isCrit = Math.random() < stats.critChance;
    const dmg = Math.max(1, Math.round(rawDmg * (isCrit ? stats.critMult : 1)));
    e.hp -= dmg;
    e.hitFlash = 0.08;

    if (knock > 0 && !e.isBoss) {
      const dx = e.x - srcX;
      const dy = e.y - srcY;
      const d = Math.hypot(dx, dy) || 1;
      e.kx += (dx / d) * knock;
      e.ky += (dy / d) * knock;
    }

    if (this.state.texts.length < 48) {
      this.state.texts.push({
        x: e.x + (Math.random() - 0.5) * 14,
        y: e.y - e.radius - 4,
        vy: -52,
        text: String(dmg),
        color: isCrit ? '#D6B26E' : '#F2EFE9',
        size: isCrit ? 15 : 11,
        life: 0.52,
        maxLife: 0.52
      });
    }

    if (isCrit) {
      this.state.shakeMag = Math.max(this.state.shakeMag, 2.2);
      this._burst(e.x, e.y, 4, '#D6B26E', 120);
    }
    this.sound.playHit(isCrit);
  }

  _onEnemyKilled(e) {
    const s = this.state;
    s.kills += 1;
    s.dustEarned += e.dust;

    const heavy = e.isBoss || e.type === 'monolith' || e.type === 'splitter';
    this.sound.playKill(heavy);
    this._burst(e.x, e.y, e.isBoss ? 34 : heavy ? 12 : 6, e.isBoss ? '#D6B26E' : e.color, e.isBoss ? 280 : 150);

    // Splitter bursts into mini motes
    if (e.type === 'splitter' && !e.isChild) {
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI * 2) / 3 + Math.random() * 0.5;
        this._spawnEnemy('mote', e.x + Math.cos(a) * 16, e.y + Math.sin(a) * 16, true);
      }
    }

    // Drop XP gem
    s.gems.push({
      x: e.x,
      y: e.y,
      value: e.xp,
      color: e.xp >= 4 ? '#D6B26E' : '#9AA7B8',
      size: e.xp >= 4 ? 6.5 : 4.6,
      mag: false,
      vx: (Math.random() - 0.5) * 40,
      vy: (Math.random() - 0.5) * 40
    });

    // Rare heal drop from monolith / random chance
    if ((e.type === 'monolith' && Math.random() < 0.16) || Math.random() < 0.014) {
      s.pickups.push({ x: e.x, y: e.y, kind: 'heal', pulse: 0 });
    }

    if (e.isBoss) {
      s.boss = null;
      this.el.bossBar.classList.add('hidden');
      this.hitstop = 0.05;
      s.shakeMag = 10;
      s.rings.push({ x: e.x, y: e.y, r: 14, maxR: 210, life: 0.5, maxLife: 0.5, color: '#D6B26E', width: 3 });
      s.pickups.push({ x: e.x, y: e.y, kind: 'chest', pulse: 0 });
      this._showToast(`已讨伐 ${e.name}`);
    }
  }

  _damagePlayer(amount) {
    const p = this.state.player;
    if (p.invuln > 0 || this.mode !== 'playing') return;
    p.hp = Math.max(0, p.hp - amount);
    p.invuln = 0.65;
    p.hitFlash = 0.16;
    this.state.shakeMag = Math.max(this.state.shakeMag, 6.5);
    this._burst(p.x, p.y, 10, '#E05A47', 175);
    this.sound.playDamage();

    if (p.hp <= 0) {
      this._gameOver();
    }
  }

  _updateGems(dt, stats) {
    const s = this.state;
    const p = s.player;
    const magSq = stats.magnet * stats.magnet;

    for (let i = s.gems.length - 1; i >= 0; i--) {
      const g = s.gems[i];
      const dx = p.x - g.x;
      const dy = p.y - g.y;
      const d2 = dx * dx + dy * dy;

      if (d2 <= magSq) g.mag = true;

      if (g.mag) {
        const d = Math.sqrt(d2) || 1;
        const pullSpeed = 480;
        g.vx += ((dx / d) * pullSpeed - g.vx) * Math.min(1, dt * 11);
        g.vy += ((dy / d) * pullSpeed - g.vy) * Math.min(1, dt * 11);
      } else {
        g.vx *= Math.exp(-6 * dt);
        g.vy *= Math.exp(-6 * dt);
      }

      g.x += g.vx * dt;
      g.y += g.vy * dt;

      if (d2 <= (p.radius + 12) * (p.radius + 12)) {
        this._gainXp(g.value * stats.xpMult);
        this.sound.playXp();
        s.gems.splice(i, 1);
      }
    }

    // Merge excess gems gently if screen ever gets very crowded
    if (s.gems.length > 180) {
      const g0 = s.gems.shift();
      s.gems[0].value += g0.value;
      s.gems[0].color = '#D6B26E';
      s.gems[0].size = 6.5;
    }
  }

  _updatePickups(dt) {
    const s = this.state;
    const p = s.player;
    for (let i = s.pickups.length - 1; i >= 0; i--) {
      const pk = s.pickups[i];
      pk.pulse += dt * 4;
      const d2 = distSq(p.x, p.y, pk.x, pk.y);
      if (d2 < 34 * 34) {
        if (pk.kind === 'heal') {
          const heal = Math.round(p.maxHp * 0.28);
          p.hp = Math.min(p.maxHp, p.hp + heal);
          this._burst(p.x, p.y, 10, '#F2EFE9', 120);
          s.texts.push({ x: p.x, y: p.y - 24, vy: -42, text: `+${heal}`, color: '#F2EFE9', size: 13, life: 0.75, maxLife: 0.75 });
          this.sound.playSelect();
        } else if (pk.kind === 'chest') {
          const bonusDust = 25 + s.wave * 4;
          s.dustEarned += bonusDust;
          p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * 0.35));
          s.pendingLevelUps += 1;
          this.sound.playChest();
          this._showToast(`星匣开启 · 余辉 +${bonusDust}`);
          this._burst(pk.x, pk.y, 24, '#D6B26E', 240);
        }
        s.pickups.splice(i, 1);
      }
    }
  }

  _gainXp(amount) {
    const s = this.state;
    s.xp += amount;
    while (s.xp >= s.xpToNext) {
      s.xp -= s.xpToNext;
      s.level += 1;
      s.pendingLevelUps += 1;
      s.xpToNext = Math.round(8 + s.level * 5.2 + Math.pow(s.level, 1.38) * 1.15);
    }
  }

  _openLevelUp() {
    const s = this.state;
    s.pendingLevelUps -= 1;
    this.mode = 'levelup';
    this.joystick.active = false;
    this.el.levelUpTitle.textContent = `升至 Lv.${s.level}`;
    this.sound.playLevelUp();
    this._rollAndRenderChoices();
    this._setOverlays({ hud: true, levelup: true });
  }

  _rollUpgradeChoices() {
    const s = this.state;
    const pool = [];

    for (const def of Object.values(WEAPONS)) {
      const lv = s.weapons[def.id] || 0;
      if (lv < MAX_LEVEL) {
        const nextLv = lv + 1;
        pool.push({
          id: def.id,
          type: 'weapon',
          name: def.name,
          desc: def.desc,
          lv,
          nextLv,
          isNew: lv === 0,
          delta: def.levels[nextLv - 1].delta,
          weight: lv === 0 ? 1.15 : 1.4
        });
      }
    }

    for (const def of Object.values(PASSIVES)) {
      const lv = s.passives[def.id] || 0;
      if (lv < MAX_LEVEL) {
        const nextLv = lv + 1;
        pool.push({
          id: def.id,
          type: 'passive',
          name: def.name,
          desc: def.desc,
          lv,
          nextLv,
          isNew: lv === 0,
          delta: def.delta(nextLv),
          weight: lv === 0 ? 0.95 : 1.15
        });
      }
    }

    if (pool.length === 0) {
      return [
        { id: '__heal', type: 'bonus', name: '星光回复', desc: '立即回复 50% 生命上限', isNew: false, lv: 0, nextLv: 0, delta: '续航强化' },
        { id: '__dust', type: 'bonus', name: '余辉结晶', desc: '额外获得 30 枚余辉用于永久强化', isNew: false, lv: 0, nextLv: 0, delta: '局外成长' }
      ];
    }

    const picked = [];
    const available = [...pool];
    while (picked.length < 3 && available.length > 0) {
      const total = available.reduce((sum, it) => sum + it.weight, 0);
      let r = Math.random() * total;
      let idx = 0;
      for (let i = 0; i < available.length; i++) {
        r -= available[i].weight;
        if (r <= 0) { idx = i; break; }
      }
      picked.push(available.splice(idx, 1)[0]);
    }
    return picked;
  }

  _rollAndRenderChoices() {
    const choices = this._rollUpgradeChoices();
    this.state.currentChoices = choices;
    this.el.rerollCount.textContent = String(this.state.rerolls);
    this.el.btnReroll.disabled = this.state.rerolls <= 0;
    this.el.upgradeCards.innerHTML = '';

    choices.forEach((choice) => {
      const btn = document.createElement('button');
      btn.className = `upgrade-card ${choice.type} ${choice.isNew ? 'is-new' : ''}`;
      const badgeText = choice.type === 'bonus'
        ? '补给'
        : choice.isNew
          ? (choice.type === 'weapon' ? '新武装' : '新铭文')
          : `Lv.${choice.lv} → Lv.${choice.nextLv}`;
      const iconHtml = ICONS[choice.id] || ICONS.edge;

      btn.innerHTML = `
        <div class="card-icon">${iconHtml}</div>
        <div class="card-body">
          <div class="card-top">
            <span class="card-name">${choice.name}</span>
            <span class="card-badge ${choice.isNew ? 'new' : ''}">${badgeText}</span>
          </div>
          <p class="card-desc">${choice.desc}</p>
          <div class="card-delta">${choice.delta}</div>
        </div>
      `;
      btn.addEventListener('click', () => this._pickUpgrade(choice));
      this.el.upgradeCards.appendChild(btn);
    });
  }

  _rerollUpgrades() {
    if (this.state.rerolls <= 0 || this.mode !== 'levelup') return;
    this.state.rerolls -= 1;
    this.sound.playSelect();
    this._rollAndRenderChoices();
  }

  _pickUpgrade(choice) {
    const s = this.state;
    const p = s.player;
    this.sound.playSelect();

    if (choice.type === 'weapon') {
      s.weapons[choice.id] = choice.nextLv;
    } else if (choice.type === 'passive') {
      s.passives[choice.id] = choice.nextLv;
      if (choice.id === 'vital') {
        p.maxHp += PASSIVES.vital.perLevel;
        p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * 0.28));
      }
    } else if (choice.id === '__heal') {
      p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * 0.5));
    } else if (choice.id === '__dust') {
      s.dustEarned += 30;
    }

    this._updateSlotBar();
    this._updateHud(false);

    if (s.pendingLevelUps > 0) {
      this._openLevelUp();
    } else {
      this.mode = 'playing';
      this.lastFrame = performance.now();
      this._setOverlays({ hud: true });
    }
  }

  _updateEffects(dt) {
    const s = this.state;
    for (let i = s.particles.length - 1; i >= 0; i--) {
      const pt = s.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= Math.exp(-5 * dt);
      pt.vy *= Math.exp(-5 * dt);
      pt.life -= dt;
      if (pt.life <= 0) s.particles.splice(i, 1);
    }
    for (let i = s.rings.length - 1; i >= 0; i--) {
      const rg = s.rings[i];
      rg.life -= dt;
      const t = 1 - Math.max(0, rg.life / rg.maxLife);
      rg.r = rg.maxR * (1 - Math.pow(1 - t, 3));
      if (rg.life <= 0) s.rings.splice(i, 1);
    }
    for (let i = s.arcs.length - 1; i >= 0; i--) {
      s.arcs[i].life -= dt;
      if (s.arcs[i].life <= 0) s.arcs.splice(i, 1);
    }
    for (let i = s.texts.length - 1; i >= 0; i--) {
      const tx = s.texts[i];
      tx.y += tx.vy * dt;
      tx.vy *= Math.exp(-4 * dt);
      tx.life -= dt;
      if (tx.life <= 0) s.texts.splice(i, 1);
    }
  }

  _burst(x, y, count, color, speed = 150) {
    const s = this.state;
    if (s.particles.length > 160) return;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.35 + Math.random() * 0.75);
      s.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        size: 1.8 + Math.random() * 2.8,
        color,
        life: 0.24 + Math.random() * 0.22,
        maxLife: 0.46
      });
    }
  }

  _gameOver() {
    this.mode = 'gameover';
    this.joystick.active = false;
    const s = this.state;
    const timeInt = Math.floor(s.time);
    const survivalBonus = Math.floor(s.time / 10) * 2;
    const totalDust = s.dustEarned + survivalBonus;

    let isNewRecord = false;
    if (timeInt > this.save.bestTime) {
      this.save.bestTime = timeInt;
      isNewRecord = true;
    }
    if (s.kills > this.save.bestKills) {
      this.save.bestKills = s.kills;
      isNewRecord = true;
    }
    this.save.dust += totalDust;
    saveData(this.save);

    this.el.newRecordBadge.classList.toggle('hidden', !isNewRecord);
    this.el.overStats.innerHTML = `
      <div class="summary-cell"><span class="s-label">生存时长</span><span class="s-val tabular">${formatTime(s.time)}</span></div>
      <div class="summary-cell"><span class="s-label">击杀数量</span><span class="s-val tabular">${s.kills}</span></div>
      <div class="summary-cell"><span class="s-label">达到等级</span><span class="s-val tabular">Lv.${s.level}</span></div>
      <div class="summary-cell"><span class="s-label">获得余辉</span><span class="s-val gold tabular">+${totalDust}</span></div>
    `;
    this.el.overBuild.innerHTML = this._buildTagsHtml();
    this._setOverlays({ gameover: true });
  }

  _statsCellsHtml(compact) {
    const s = this.state;
    if (compact) {
      return `
        <div class="summary-cell"><span class="s-label">时长</span><span class="s-val tabular">${formatTime(s.time)}</span></div>
        <div class="summary-cell"><span class="s-label">击杀</span><span class="s-val tabular">${s.kills}</span></div>
        <div class="summary-cell"><span class="s-label">等级</span><span class="s-val tabular">${s.level}</span></div>
      `;
    }
    return '';
  }

  _buildTagsHtml() {
    const tags = [];
    for (const [id, lv] of Object.entries(this.state.weapons)) {
      tags.push(`<span class="build-tag">${WEAPONS[id].name} Lv.${lv}</span>`);
    }
    for (const [id, lv] of Object.entries(this.state.passives)) {
      tags.push(`<span class="build-tag passive">${PASSIVES[id].name} Lv.${lv}</span>`);
    }
    return tags.join('');
  }

  _updateSlotBar() {
    const items = [];
    for (const [id, lv] of Object.entries(this.state.weapons)) {
      items.push(`<span class="slot-chip" title="${WEAPONS[id].name}">${ICONS[id]}<span class="slot-lvl">${lv}</span></span>`);
    }
    for (const [id, lv] of Object.entries(this.state.passives)) {
      items.push(`<span class="slot-chip passive" title="${PASSIVES[id].name}">${ICONS[id]}<span class="slot-lvl">${lv}</span></span>`);
    }
    this.el.slotBar.innerHTML = items.join('');
  }

  _updateHud(force) {
    const s = this.state;
    const p = s.player;
    const stats = this._getStats();

    this.el.hudLevel.textContent = String(s.level);
    this.el.hudKills.textContent = String(s.kills);
    this.el.hudTime.textContent = formatTime(s.time);
    this.el.hudWave.textContent = `WAVE ${ROMAN[Math.min(s.wave - 1, ROMAN.length - 1)] || s.wave}`;
    this.el.hudDust.textContent = `◆ +${s.dustEarned}`;

    const xpPct = clamp((s.xp / s.xpToNext) * 100, 0, 100);
    this.el.xpFill.style.width = `${xpPct}%`;

    const hpPct = clamp((p.hp / p.maxHp) * 100, 0, 100);
    this.el.hpText.textContent = `${Math.ceil(p.hp)} / ${p.maxHp}`;
    this.el.hpFill.style.width = `${hpPct}%`;
    this.el.hpGhost.style.width = `${hpPct}%`;
    this.el.hpFill.classList.toggle('low', hpPct < 30);

    // Dash cooldown ring
    const cdRatio = clamp(p.dashCooldown / stats.dashCd, 0, 1);
    this.el.dashRing.style.strokeDashoffset = String(RING_CIRCUMFERENCE * cdRatio);
    this.el.btnDash.classList.toggle('cooling', p.dashCooldown > 0.02);

    if (s.boss) {
      const bPct = clamp((s.boss.hp / s.boss.maxHp) * 100, 0, 100);
      this.el.bossHpFill.style.width = `${bPct}%`;
      this.el.bossHpText.textContent = `${Math.max(0, Math.ceil(s.boss.hp))} / ${s.boss.maxHp}`;
    } else if (force) {
      this.el.bossBar.classList.add('hidden');
      this.el.bossWarn.classList.add('hidden');
    }
  }

  // ==================== RENDERING ====================

  render() {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const s = this.state;

    // Background base
    ctx.fillStyle = '#0F1115';
    ctx.fillRect(0, 0, w, h);

    if (this.mode === 'title') {
      this._renderTitleBackdrop(ctx, w, h);
      return;
    }

    // Camera shake offset
    const shakeX = s.shakeMag > 0.1 ? (Math.random() - 0.5) * s.shakeMag * 2 : 0;
    const shakeY = s.shakeMag > 0.1 ? (Math.random() - 0.5) * s.shakeMag * 2 : 0;
    const camX = s.cameraX - w / 2 + shakeX;
    const camY = s.cameraY - h / 2 + shakeY;

    this._renderGrid(ctx, w, h, camX, camY);
    this._renderStars(ctx, w, h, camX, camY);

    ctx.save();
    ctx.translate(-camX, -camY);

    // Subtle concentric compass rings around player
    const p = s.player;
    ctx.strokeStyle = 'rgba(242, 239, 233, 0.04)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 128, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(214, 178, 110, 0.06)';
    ctx.setLineDash([4, 8]);
    ctx.beginPath();
    ctx.arc(p.x, p.y, this._getStats().magnet, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Shockwave rings
    for (const rg of s.rings) {
      const a = Math.max(0, rg.life / rg.maxLife);
      ctx.globalAlpha = a;
      ctx.strokeStyle = rg.color;
      ctx.lineWidth = rg.width;
      ctx.beginPath();
      ctx.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Zenith strikes (telegraph + beam)
    for (const st of s.strikes) {
      if (st.flash > 0) {
        const a = st.flash / 0.22;
        ctx.save();
        ctx.globalAlpha = a;
        const grad = ctx.createLinearGradient(st.x, st.y - 360, st.x, st.y);
        grad.addColorStop(0, 'rgba(214,178,110,0)');
        grad.addColorStop(1, 'rgba(242,239,233,0.92)');
        ctx.fillStyle = grad;
        ctx.fillRect(st.x - st.radius * 0.42, st.y - 360, st.radius * 0.84, 360);
        ctx.fillStyle = 'rgba(214, 178, 110, 0.28)';
        ctx.beginPath();
        ctx.arc(st.x, st.y, st.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        const prog = 1 - st.delay / st.maxDelay;
        ctx.strokeStyle = 'rgba(214, 178, 110, 0.72)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(st.x, st.y, st.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = `rgba(214, 178, 110, ${0.06 + prog * 0.14})`;
        ctx.beginPath();
        ctx.arc(st.x, st.y, st.radius * prog, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // XP Gems
    for (const g of s.gems) {
      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = g.color;
      ctx.fillRect(-g.size * 0.72, -g.size * 0.72, g.size * 1.44, g.size * 1.44);
      ctx.restore();
    }

    // Pickups (heal & chest)
    for (const pk of s.pickups) {
      const bob = Math.sin(pk.pulse) * 2.5;
      ctx.save();
      ctx.translate(pk.x, pk.y + bob);
      if (pk.kind === 'heal') {
        ctx.strokeStyle = 'rgba(242,239,233,0.45)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(0, 0, 12, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#F2EFE9';
        ctx.fillRect(-2, -6, 4, 12);
        ctx.fillRect(-6, -2, 12, 4);
      } else {
        ctx.rotate(pk.pulse * 0.2);
        ctx.strokeStyle = '#D6B26E';
        ctx.lineWidth = 2;
        ctx.fillStyle = 'rgba(214,178,110,0.22)';
        ctx.fillRect(-11, -11, 22, 22);
        ctx.strokeRect(-11, -11, 22, 22);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = '#D6B26E';
        ctx.fillRect(-4, -4, 8, 8);
      }
      ctx.restore();
    }

    // Enemies
    for (const e of s.enemies) {
      this._drawEnemy(ctx, e);
    }

    // Dash afterimages
    for (const img of p.afterimages) {
      ctx.save();
      ctx.globalAlpha = (img.life / img.maxLife) * 0.35;
      ctx.translate(img.x, img.y);
      ctx.fillStyle = '#D6B26E';
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(11, 0);
      ctx.lineTo(0, 14);
      ctx.lineTo(-11, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Orbiting glaives
    if (s.weapons.orbit) {
      const cfg = WEAPONS.orbit.levels[s.weapons.orbit - 1];
      ctx.strokeStyle = 'rgba(214, 178, 110, 0.14)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(p.x, p.y, cfg.radius, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < cfg.count; i++) {
        const a = s.orbitAngle + (i * Math.PI * 2) / cfg.count;
        const bx = p.x + Math.cos(a) * cfg.radius;
        const by = p.y + Math.sin(a) * cfg.radius;
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(a + Math.PI / 2);
        ctx.fillStyle = '#F2EFE9';
        ctx.beginPath();
        ctx.moveTo(0, -cfg.size * 1.15);
        ctx.lineTo(cfg.size * 0.55, 0);
        ctx.lineTo(0, cfg.size * 0.9);
        ctx.lineTo(-cfg.size * 0.55, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    // Player core
    this._drawPlayer(ctx, p);

    // Player projectiles (Lance)
    ctx.strokeStyle = '#F2EFE9';
    ctx.lineCap = 'round';
    for (const pr of s.projectiles) {
      const tx = Math.cos(pr.angle) * 20;
      const ty = Math.sin(pr.angle) * 20;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(pr.x - tx, pr.y - ty);
      ctx.lineTo(pr.x, pr.y);
      ctx.stroke();
      ctx.fillStyle = '#D6B26E';
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Boomerang sigils
    for (const g of s.sigils) {
      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.rotate(g.rot);
      ctx.strokeStyle = '#F2EFE9';
      ctx.fillStyle = 'rgba(214, 178, 110, 0.25)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(0, -g.size);
      ctx.lineTo(g.size * 0.85, g.size * 0.7);
      ctx.lineTo(0, g.size * 0.35);
      ctx.lineTo(-g.size * 0.85, g.size * 0.7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Enemy projectiles
    for (const ep of s.enemyProjectiles) {
      ctx.fillStyle = '#E05A47';
      ctx.beginPath();
      ctx.arc(ep.x, ep.y, ep.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#F2EFE9';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(ep.x, ep.y, ep.r * 0.42, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Chain lightning arcs
    for (const arc of s.arcs) {
      const a = Math.max(0, arc.life / arc.maxLife);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.strokeStyle = '#D6B26E';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      arc.pts.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else {
          const prev = arc.pts[idx - 1];
          const mx = (prev.x + pt.x) / 2 + (Math.random() - 0.5) * 18;
          const my = (prev.y + pt.y) / 2 + (Math.random() - 0.5) * 18;
          ctx.lineTo(mx, my);
          ctx.lineTo(pt.x, pt.y);
        }
      });
      ctx.stroke();
      ctx.restore();
    }

    // Particles
    for (const pt of s.particles) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
    }
    ctx.globalAlpha = 1;

    // Floating damage numbers
    ctx.textAlign = 'center';
    for (const tx of s.texts) {
      ctx.globalAlpha = Math.max(0, tx.life / tx.maxLife);
      ctx.font = `600 ${tx.size}px -apple-system, BlinkMacSystemFont, sans-serif`;
      ctx.fillStyle = tx.color;
      ctx.fillText(tx.text, tx.x, tx.y);
    }
    ctx.globalAlpha = 1;

    ctx.restore();

    // Virtual Joystick overlay (screen space)
    if (this.joystick.active) {
      const j = this.joystick;
      ctx.save();
      ctx.strokeStyle = 'rgba(242, 239, 233, 0.24)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(j.originX, j.originY, j.maxRadius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(214, 178, 110, 0.45)';
      ctx.beginPath();
      ctx.moveTo(j.originX, j.originY);
      ctx.lineTo(j.x, j.y);
      ctx.stroke();

      ctx.fillStyle = '#F2EFE9';
      ctx.beginPath();
      ctx.arc(j.x, j.y, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0F1115';
      ctx.beginPath();
      ctx.arc(j.x, j.y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  _renderGrid(ctx, w, h, camX, camY) {
    const step = 64;
    const offsetX = ((-camX % step) + step) % step;
    const offsetY = ((-camY % step) + step) % step;
    ctx.strokeStyle = 'rgba(242, 239, 233, 0.042)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = offsetX; x < w; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    for (let y = offsetY; y < h; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();
  }

  _renderStars(ctx, w, h, camX, camY) {
    for (const st of this.stars) {
      const sx = (((st.x - camX * st.parallax) % w) + w) % w;
      const sy = (((st.y - camY * st.parallax) % h) + h) % h;
      ctx.fillStyle = `rgba(242, 239, 233, ${st.alpha})`;
      ctx.fillRect(sx, sy, st.size, st.size);
    }
  }

  _renderTitleBackdrop(ctx, w, h) {
    const drift = this.ambientTime * 14;
    this._renderGrid(ctx, w, h, drift, drift * 0.6);
    this._renderStars(ctx, w, h, drift, drift * 0.6);

    const cx = w / 2;
    const cy = h * 0.42;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = 'rgba(242, 239, 233, 0.05)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, Math.min(w, h) * 0.3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, Math.min(w, h) * 0.44, 0, Math.PI * 2);
    ctx.stroke();

    // Subtle drifting orbiting diamonds
    const r = Math.min(w, h) * 0.3;
    for (let i = 0; i < 3; i++) {
      const a = this.ambientTime * 0.25 + (i * Math.PI * 2) / 3;
      ctx.fillStyle = i === 0 ? 'rgba(214,178,110,0.45)' : 'rgba(242,239,233,0.18)';
      ctx.beginPath();
      ctx.arc(Math.cos(a) * r, Math.sin(a) * r, i === 0 ? 3.2 : 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawPlayer(ctx, p) {
    ctx.save();
    ctx.translate(p.x, p.y);
    const angle = Math.atan2(p.aimY, p.aimX);

    // Subtle aiming reticle tick
    ctx.save();
    ctx.rotate(angle);
    ctx.strokeStyle = 'rgba(214, 178, 110, 0.55)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(20, -3.5);
    ctx.lineTo(25, 0);
    ctx.lineTo(20, 3.5);
    ctx.stroke();
    ctx.restore();

    // Outer halo when invulnerable after hit
    if (p.invuln > 0 && Math.floor(this.ambientTime * 16) % 2 === 0) {
      ctx.globalAlpha = 0.55;
    }

    ctx.rotate(angle + Math.PI / 2);
    ctx.fillStyle = p.hitFlash > 0 ? '#E05A47' : '#F2EFE9';
    ctx.beginPath();
    ctx.moveTo(0, -15);
    ctx.lineTo(11, 4);
    ctx.lineTo(0, 12);
    ctx.lineTo(-11, 4);
    ctx.closePath();
    ctx.fill();

    // Inner brass core
    ctx.fillStyle = '#D6B26E';
    ctx.beginPath();
    ctx.arc(0, 0, 3.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  _drawEnemy(ctx, e) {
    // Ranged telegraph dotted line
    if (e.ranged && e.telegraph > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(224, 90, 71, 0.48)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.moveTo(e.x, e.y);
      ctx.lineTo(e.x + Math.cos(e.aimAngle) * 260, e.y + Math.sin(e.aimAngle) * 260);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.rotate(e.rot);
    const r = e.radius;
    const fill = e.hitFlash > 0 ? '#FFFFFF' : e.color;

    if (e.shape === 'diamond') {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(r, 0);
      ctx.lineTo(0, r);
      ctx.lineTo(-r, 0);
      ctx.closePath();
      ctx.fill();
    } else if (e.shape === 'dart') {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(r * 1.25, 0);
      ctx.lineTo(-r * 0.9, -r * 0.68);
      ctx.lineTo(-r * 0.45, 0);
      ctx.lineTo(-r * 0.9, r * 0.68);
      ctx.closePath();
      ctx.fill();
    } else if (e.shape === 'square') {
      ctx.fillStyle = e.hitFlash > 0 ? '#FFFFFF' : 'rgba(91, 101, 116, 0.35)';
      ctx.strokeStyle = fill;
      ctx.lineWidth = 2.2;
      ctx.fillRect(-r * 0.85, -r * 0.85, r * 1.7, r * 1.7);
      ctx.strokeRect(-r * 0.85, -r * 0.85, r * 1.7, r * 1.7);
    } else if (e.shape === 'hex') {
      ctx.strokeStyle = fill;
      ctx.fillStyle = e.hitFlash > 0 ? '#FFFFFF' : 'rgba(199, 155, 99, 0.25)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (e.shape === 'tri') {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(r * 1.1, 0);
      ctx.lineTo(-r * 0.85, -r * 0.8);
      ctx.lineTo(-r * 0.85, r * 0.8);
      ctx.closePath();
      ctx.fill();
    } else if (e.shape === 'boss') {
      // Multi-layered geometric boss silhouette
      ctx.strokeStyle = fill;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        const rr = i % 2 === 0 ? r : r * 0.72;
        if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
        else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.fillStyle = e.hitFlash > 0 ? 'rgba(255,255,255,0.6)' : 'rgba(224,90,71,0.16)';
      ctx.fill();
      ctx.stroke();

      ctx.rotate(-e.rot * 2.2);
      ctx.strokeStyle = '#F2EFE9';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(-r * 0.38, -r * 0.38, r * 0.76, r * 0.76);
      ctx.fillStyle = e.hitFlash > 0 ? '#FFFFFF' : '#D6B26E';
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new SolisGame();
});
