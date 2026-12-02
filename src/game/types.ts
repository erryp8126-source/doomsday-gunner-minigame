import type { SpriteKey } from './AssetLoader';

export const LOGICAL_WIDTH = 720;
export const LOGICAL_HEIGHT = 1280;

/** 2D 精绘街道几何常量（严格对齐 bg_road.jpg 与 prototype_reference.html） */
export const ROAD_LEFT = 192;
export const ROAD_RIGHT = 528;
export const ROAD_W = ROAD_RIGHT - ROAD_LEFT;
export const PLAYER_Y = 980;

/** 底部 Banner 安全区（严格防止按钮误触） */
export const BANNER_ZONE_TOP = 1145;
export const SAFE_BUTTON_MAX_BOTTOM = 1095;

export type GameMode = 'campaign' | 'endless';

export function isBossWave(mode: GameMode, endlessWave: number): boolean {
  return mode === 'campaign' || endlessWave % 2 === 0;
}

export type GameState =
  | 'MENU'
  | 'OPERATIONS'
  | 'PRE_BATTLE'
  | 'PLAYING'
  | 'PAUSED'
  | 'AIRDROP_MODAL'
  | 'REVIVE_MODAL'
  | 'RESULT'
  | 'RESULT_UPGRADES'
  | 'ARMORY'
  | 'AGE_MODAL';

export type WeaponId = 'pistol' | 'shotgun' | 'gatling' | 'rocket';

export type SkinId = 'standard' | 'crimson' | 'pulse' | 'dragon';

export type ZombieKind = 'normal' | 'runner' | 'tank' | 'boss';

export type BarrelRewardType = 'weapon' | 'squad' | 'rate' | 'signal' | 'crane';

export type GateBuffKind = 'squad' | 'rate';

export type GuideStageKey = 'barrel' | 'gate' | 'boss';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  desc: string;
  iconKey: SpriteKey;
  damage: number;
  fireRate: number;
  bulletSpeed: number;
  pellets: number;
  spread: number;
  color: string;
  radius: number;
  splash: number;
}

export interface SkinDef {
  id: SkinId;
  name: string;
  desc: string;
  unlockAds: number;
  primaryColor: string;
  accentColor: string;
  bulletTint: string;
  damageBonus: number;
  fireRateBonus: number;
  startSquadBonus: number;
}

export type LevelTheme = 'normal' | 'speed' | 'shield' | 'gold';

type Encounter = 'crossfire' | 'armored' | 'supply' | 'blackout' | 'crane' | 'fork';
export interface LevelConfig {
  encounter?: Encounter;
  encounters?: readonly [Encounter, Encounter, Encounter];
  id: number;
  name: string;
  subtitle: string;
  theme: LevelTheme;
  duration: number;
  hpMult: number;
  bossHp: number;
  bossName: string;
  bossFireballMin: number;
  bossFireballMax: number;
  bossPatrolSpeed: number;
  runnerRate: number;
  tankRate: number;
  clearCoins: number;
}

export interface MilestoneDef {
  clearLevel: number;
  titleText: string;
  descText: string;
  rewardCoins: number;
  badgeText: string;
}

export interface PoolItem {
  active: boolean;
}

export interface Bullet extends PoolItem {
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  radius: number;
  color: string;
  splash: number;
}

export interface Zombie extends PoolItem {
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  speed: number;
  radius: number;
  scale: number;
  kind: ZombieKind;
  hitFlash: number;
  phase: number;
  isBoss: boolean;
  dying: boolean;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  dieLife: number;
  rageStage: number;
  rageTimer: number;
}

export interface Barrel extends PoolItem {
  startsPracticeWave?: boolean;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  speed: number;
  radius: number;
  rewardType: BarrelRewardType;
  rewardWeapon: WeaponId;
  rewardVal: number;
  rewardLabel: string;
  iconKey: SpriteKey | '';
  hitScale: number;
  hitFlash: number;
  highlightGuide: boolean;
}

export interface Gate extends PoolItem {
  x: number;
  y: number;
  w: number;
  h: number;
  speed: number;
  kind: GateBuffKind;
  value: number;
  pairId: number;
  used: boolean;
  hitFlash: number;
  hitAccum: number;
}

export interface Particle extends PoolItem {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

export interface DamageText extends PoolItem {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  size: number;
}

export interface BossFireball extends PoolItem {
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  radius: number;
  timer: number;
  duration: number;
  explodeFlash: number;
  exploded: boolean;
}

export type BossActionMode =
  | 'ENTERING'
  | 'PATROL'
  | 'CHARGE_WARN'
  | 'CHARGE_DASH'
  | 'CHARGE_RETURN'
  | 'STUNNED';

export interface BossCombatState {
  alertPending: boolean;
  alertTimer: number;
  alertDuration: number;
  action: BossActionMode;
  patrolDir: number;
  patrolSpeed: number;
  baseY: number;
  advanceTimer: number;
  fireballCd: number;
  chargeCd: number;
  chargeTargetX: number;
  chargeHalfWidth: number;
  chargeTimer: number;
  chargeDuration: number;
  chargeHitApplied: boolean;
  chargeReturnY: number;
  shieldTriggered: boolean;
  shieldActive: boolean;
  shieldHp: number;
  shieldMaxHp: number;
  shieldTimer: number;
  shieldDuration: number;
  stunTimer: number;
  shockwaveFlash: number;
}

export interface AirdropCrate {
  active: boolean;
  x: number;
  y: number;
  speed: number;
  claimed: boolean;
  timer: number;
  duration: number;
}

export interface HitRect {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  onClick: () => void;
}

export interface SaveData {
  operationRecords: Record<string, number>;
  pendingEscortBonuses: string[];
  operationRewardDate: string;
  operationRewardsUsed: number;
  coins: number;
  bestKills: number;
  unlockedLevel: number;
  selectedLevel: number;
  attackLevel: number;
  fireRateLevel: number;
  squadLevel: number;
  equippedSkin: SkinId;
  skinAdProgress: Record<SkinId, number>;
  totalRunsPlayed: number;
  totalRewardedAds: number;
  muted: boolean;
  vibrateEnabled: boolean;
  tutorialDone: boolean;
  guideSeen: Record<GuideStageKey, boolean>;
  lastVideoShareRewardDate: string;
  lastSidebarRewardDate: string;
  endlessBestWave: number;
  endlessBestKills: number;
  endlessBestTimeSec: number;
  claimedMilestones: number[];
  stuckLevelId: number;
  consecutiveFailures: number;
  stuckAssistPending: boolean;
}

export interface ToastMessage {
  text: string;
  color: string;
  timer: number;
  duration: number;
}

export interface WeaponBannerState {
  active: boolean;
  timer: number;
  duration: number;
  weaponName: string;
  iconKey: SpriteKey | '';
  accentColor: string;
}

export interface GuideBannerState {
  active: boolean;
  stage: GuideStageKey | '';
  text: string;
  accentColor: string;
  timer: number;
  duration: number;
}

export interface ThemeBannerState {
  active: boolean;
  theme: LevelTheme;
  label: string;
  subLabel: string;
  accentColor: string;
  timer: number;
  duration: number;
}

export interface UpgradeGapInfo {
  minCost: number;
  canUpgradeNow: boolean;
  gap: number;
  allMaxed: boolean;
}

export const MAX_SQUAD_CAP = 36;
export const MAX_OVERFLOW_ATTACK_BONUS = 0.8;
export const OVERFLOW_ATTACK_PER_TROOPER = 0.04;
export const OVERFLOW_COINS_PER_TROOPER = 20;

export interface SquadOverflowResult {
  nextSquad: number;
  overflowCount: number;
  nextAttackBonus: number;
  coinGain: number;
}

export function applySquadOverflowBonus(
  currentSquad: number,
  delta: number,
  currentAttackBonus: number,
): SquadOverflowResult {
  if (delta <= 0) {
    return {
      nextSquad: Math.max(0, currentSquad + delta),
      overflowCount: 0,
      nextAttackBonus: currentAttackBonus,
      coinGain: 0,
    };
  }
  const rawNext = currentSquad + delta;
  if (rawNext <= MAX_SQUAD_CAP) {
    return {
      nextSquad: rawNext,
      overflowCount: 0,
      nextAttackBonus: currentAttackBonus,
      coinGain: 0,
    };
  }
  const room = Math.max(0, MAX_SQUAD_CAP - currentSquad);
  const overflowCount = Math.max(0, delta - room);
  const nextAttackBonus = Math.min(
    MAX_OVERFLOW_ATTACK_BONUS,
    Number((currentAttackBonus + overflowCount * OVERFLOW_ATTACK_PER_TROOPER).toFixed(4)),
  );
  return {
    nextSquad: MAX_SQUAD_CAP,
    overflowCount,
    nextAttackBonus,
    coinGain: overflowCount * OVERFLOW_COINS_PER_TROOPER,
  };
}

export function clamp(val: number, min: number, max: number): number {
  return val < min ? min : val > max ? max : val;
}
