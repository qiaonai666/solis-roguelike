// Data definitions for Solis: Weapons, Passives, Enemies, Bosses, Meta Upgrades

export const MAX_LEVEL = 5;

export const ICONS = {
  lance: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 19L19 5"/><path d="M12 5h7v7"/><circle cx="6.5" cy="17.5" r="1.5" fill="currentColor" stroke="none"/></svg>`,
  orbit: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="7" stroke-dasharray="3 3"/><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/><polygon points="12,2 14.2,5 9.8,5" fill="currentColor" stroke="none"/><polygon points="12,22 14.2,19 9.8,19" fill="currentColor" stroke="none"/></svg>`,
  nova: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="9" opacity="0.45"/><circle cx="12" cy="12" r="5.5"/><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/></svg>`,
  arc: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="13 2 5 13 12 13 11 22 19 11 12 11 13 2"/></svg>`,
  zenith: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><line x1="12" y1="2" x2="12" y2="14"/><circle cx="12" cy="17" r="4.5"/><circle cx="12" cy="17" r="1.4" fill="currentColor" stroke="none"/></svg>`,
  sigil: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><polygon points="12,3 20,19 12,15 4,19"/></svg>`,
  swift: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h12"/><path d="M12 7l5 5-5 5"/><path d="M4 8h6M4 16h6" opacity="0.55"/></svg>`,
  edge: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><polygon points="12,3 17,12 12,21 7,12"/></svg>`,
  gravity: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M12 3a9 9 0 1 0 9 9"/><path d="M12 7a5 5 0 1 0 5 5"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/></svg>`,
  vital: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>`,
  cadence: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="8"/><path d="M12 7v5l3.5 2"/></svg>`,
  precision: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="6"/><line x1="12" y1="2" x2="12" y2="6"/><line x1="12" y1="18" x2="12" y2="22"/><line x1="2" y1="12" x2="6" y2="12"/><line x1="18" y1="12" x2="22" y2="12"/></svg>`
};

export const WEAPONS = {
  lance: {
    id: 'lance',
    name: '光矢',
    type: 'weapon',
    desc: '自动瞄准最近敌人发射贯穿光矢',
    levels: [
      { dmg: 18, cd: 0.72, count: 1, pierce: 1, speed: 620, delta: '基础贯穿射击' },
      { dmg: 24, cd: 0.64, count: 2, pierce: 1, speed: 650, delta: '光矢数量 +1 · 伤害提升' },
      { dmg: 30, cd: 0.56, count: 2, pierce: 2, speed: 680, delta: '穿透 +1 · 冷却缩短' },
      { dmg: 38, cd: 0.50, count: 3, pierce: 2, speed: 720, delta: '光矢数量 +1 · 伤害提升' },
      { dmg: 48, cd: 0.42, count: 4, pierce: 3, speed: 760, delta: '满阶：四连强贯光矢' }
    ]
  },
  orbit: {
    id: 'orbit',
    name: '星刃',
    type: 'weapon',
    desc: '环绕周身旋转的几何刃片，持续切割近身敌群',
    levels: [
      { dmg: 15, count: 2, radius: 74, rotSpeed: 2.8, size: 12, delta: '2 枚环轨星刃' },
      { dmg: 20, count: 3, radius: 80, rotSpeed: 3.1, size: 13, delta: '星刃数量 +1 · 伤害提升' },
      { dmg: 26, count: 4, radius: 86, rotSpeed: 3.5, size: 14, delta: '星刃数量 +1 · 转速提升' },
      { dmg: 34, count: 5, radius: 92, rotSpeed: 3.9, size: 15, delta: '星刃数量 +1 · 范围扩大' },
      { dmg: 46, count: 6, radius: 100, rotSpeed: 4.5, size: 16, delta: '满阶：六曜星环' }
    ]
  },
  nova: {
    id: 'nova',
    name: '震环',
    type: 'weapon',
    desc: '周期释放扩散震波，击退并重创周围敌人',
    levels: [
      { dmg: 26, cd: 3.1, radius: 128, knock: 170, delta: '释放环形震波' },
      { dmg: 36, cd: 2.7, radius: 148, knock: 200, delta: '半径 +20 · 伤害提升' },
      { dmg: 48, cd: 2.35, radius: 168, knock: 230, delta: '半径 +20 · 冷却缩短' },
      { dmg: 64, cd: 2.0, radius: 192, knock: 260, delta: '强力击退 · 伤害大幅提升' },
      { dmg: 86, cd: 1.65, radius: 222, knock: 300, delta: '满阶：高频星震波' }
    ]
  },
  arc: {
    id: 'arc',
    name: '链雷',
    type: 'weapon',
    desc: '折光闪电瞬间在敌群之间连续跳跃',
    levels: [
      { dmg: 22, cd: 1.9, chains: 3, range: 260, delta: '3 次折光连锁' },
      { dmg: 30, cd: 1.7, chains: 4, range: 285, delta: '连锁 +1 · 伤害提升' },
      { dmg: 39, cd: 1.5, chains: 5, range: 310, delta: '连锁 +1 · 冷却缩短' },
      { dmg: 50, cd: 1.32, chains: 6, range: 340, delta: '连锁 +1 · 射程扩大' },
      { dmg: 66, cd: 1.12, chains: 8, range: 375, delta: '满阶：八段折光风暴' }
    ]
  },
  zenith: {
    id: 'zenith',
    name: '陨印',
    type: 'weapon',
    desc: '锁定密集区域，片刻后降下高能天罚光柱',
    levels: [
      { dmg: 52, cd: 3.3, count: 1, radius: 64, delta: '1 道天罚光柱' },
      { dmg: 68, cd: 3.0, count: 2, radius: 70, delta: '光柱 +1 · 范围扩大' },
      { dmg: 86, cd: 2.65, count: 2, radius: 78, delta: '伤害 +18 · 冷却缩短' },
      { dmg: 110, cd: 2.35, count: 3, radius: 84, delta: '光柱 +1 · 伤害提升' },
      { dmg: 145, cd: 2.0, count: 4, radius: 92, delta: '满阶：四象落星' }
    ]
  },
  sigil: {
    id: 'sigil',
    name: '飞梭',
    type: 'weapon',
    desc: '投出贯穿棱梭，飞行后回旋归返手中',
    levels: [
      { dmg: 24, cd: 1.85, count: 1, speed: 500, size: 13, delta: '往返贯穿棱梭' },
      { dmg: 32, cd: 1.68, count: 2, speed: 540, size: 14, delta: '数量 +1 · 伤害提升' },
      { dmg: 42, cd: 1.5, count: 2, speed: 580, size: 15, delta: '尺寸扩大 · 冷却缩短' },
      { dmg: 54, cd: 1.32, count: 3, speed: 620, size: 16, delta: '数量 +1 · 伤害提升' },
      { dmg: 70, cd: 1.12, count: 4, speed: 660, size: 18, delta: '满阶：四向回旋梭' }
    ]
  }
};

export const PASSIVES = {
  edge: {
    id: 'edge',
    name: '锋芒',
    type: 'passive',
    desc: '所有武装造成的伤害提升',
    perLevel: 0.16,
    fmt: (lv) => `伤害 +${lv * 16}%`,
    delta: (lv) => `全局伤害 +${(lv - 1) * 16}% → +${lv * 16}%`
  },
  cadence: {
    id: 'cadence',
    name: '共鸣',
    type: 'passive',
    desc: '所有武装的攻击间隔缩短',
    perLevel: 0.09,
    fmt: (lv) => `冷却 -${lv * 9}%`,
    delta: (lv) => `冷却缩减 ${(lv - 1) * 9}% → ${lv * 9}%`
  },
  swift: {
    id: 'swift',
    name: '疾行',
    type: 'passive',
    desc: '提高移动速度并缩短冲刺冷却',
    perLevel: 0.1,
    fmt: (lv) => `移速 +${lv * 10}%`,
    delta: (lv) => `移速 +${(lv - 1) * 10}% → +${lv * 10}%`
  },
  gravity: {
    id: 'gravity',
    name: '引力',
    type: 'passive',
    desc: '大幅扩张星屑拾取范围',
    perLevel: 0.35,
    fmt: (lv) => `吸附 +${lv * 35}%`,
    delta: (lv) => `拾取范围 +${(lv - 1) * 35}% → +${lv * 35}%`
  },
  vital: {
    id: 'vital',
    name: '生机',
    type: 'passive',
    desc: '提升生命上限并立即回复 28% 生命',
    perLevel: 25,
    fmt: (lv) => `生命 +${lv * 25}`,
    delta: (lv) => `生命上限 +${(lv - 1) * 25} → +${lv * 25}（并回复）`
  },
  precision: {
    id: 'precision',
    name: '洞察',
    type: 'passive',
    desc: '提升暴击率与暴击倍率',
    perLevel: 0.09,
    fmt: (lv) => `暴击 +${lv * 9}%`,
    delta: (lv) => `暴击率 +${(lv - 1) * 9}% → +${lv * 9}%`
  }
};

export const META_UPGRADES = [
  { id: 'atk', name: '锋利度', desc: '初始攻击伤害 +8% / 级', max: 5, baseCost: 30, stepCost: 35 },
  { id: 'hp', name: '星壳', desc: '初始生命上限 +18 / 级', max: 5, baseCost: 25, stepCost: 30 },
  { id: 'spd', name: '流风', desc: '基础移动速度 +5% / 级', max: 5, baseCost: 25, stepCost: 30 },
  { id: 'xp', name: '聚灵', desc: '经验获取效率 +10% / 级', max: 5, baseCost: 35, stepCost: 40 },
  { id: 'mag', name: '磁域', desc: '星屑吸附范围 +18% / 级', max: 5, baseCost: 25, stepCost: 30 },
  { id: 'reroll', name: '重塑', desc: '每局额外刷新次数 +1 / 级', max: 3, baseCost: 45, stepCost: 55 }
];

export function metaCost(item, currentLevel) {
  return item.baseCost + currentLevel * item.stepCost;
}

export const ENEMY_TYPES = {
  mote: {
    name: '尘点',
    hp: 20,
    speed: 96,
    radius: 11,
    dmg: 8,
    xp: 1,
    dust: 1,
    color: '#7E8A99',
    shape: 'diamond'
  },
  dart: {
    name: '锐锋',
    hp: 16,
    speed: 158,
    radius: 9,
    dmg: 10,
    xp: 2,
    dust: 1,
    color: '#A5B2C2',
    shape: 'dart'
  },
  monolith: {
    name: '重碑',
    hp: 86,
    speed: 58,
    radius: 18,
    dmg: 16,
    xp: 4,
    dust: 3,
    color: '#5B6574',
    shape: 'square'
  },
  splitter: {
    name: '裂影',
    hp: 46,
    speed: 82,
    radius: 15,
    dmg: 12,
    xp: 3,
    dust: 2,
    color: '#C79B63',
    shape: 'hex'
  },
  ranger: {
    name: '射星',
    hp: 38,
    speed: 74,
    radius: 13,
    dmg: 12,
    xp: 3,
    dust: 2,
    color: '#D97260',
    shape: 'tri',
    ranged: true
  }
};

export const BOSS_DEFS = [
  { id: 'eclipse', name: '日蚀 · 卫士', hp: 1150, speed: 78, radius: 34, dmg: 22, xp: 35, dust: 28, color: '#E05A47' },
  { id: 'arbiter', name: '逆星 · 审判', hp: 2300, speed: 86, radius: 38, dmg: 28, xp: 55, dust: 45, color: '#E05A47' },
  { id: 'crown', name: '烬冕 · 主宰', hp: 3800, speed: 92, radius: 42, dmg: 34, xp: 80, dust: 70, color: '#D6B26E' }
];
