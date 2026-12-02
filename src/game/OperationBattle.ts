import type { SoundEffectName } from '../sdk/PlatformSDK';

export type OperationMode = 'hunt' | 'escort';
export const HUNTS = ['熔岩尸王', '铁壁督军', '长夜领主'];
export const ROUTES = ['海堤撤离线', '地下补给线', '黎明灯塔线'];
export const GUNS = ['霰弹枪', '加特林', '火箭筒'];
const FIRE_SOUNDS = ['shotgun', 'gatling', 'rocket'] as const;
const SHOT_INTERVAL = [0.58, 0.16, 0.85];
const SHOT_DAMAGE = [32, 10, 49];
const ROUTE_DURATION = [75, 80, 86];
const COMBAT_STEP = 1 / 60;
const LANES = [220, 360, 500];
export const PLAYER_LINE = 878;
export const CART_LINE = 1010;
export const clampRoad = (x: number) => Math.max(170, Math.min(550, x));

type UnitKind = 'raider' | 'heavy' | 'guard' | 'repair' | 'weapon' | 'switch' | 'signal' | 'short' | 'safe';
export interface Unit { kind: UnitKind; x: number; y: number; hp: number; speed: number; attacking: number }
export interface Warning { x: number; width: number; timer: number; charge: boolean; repeat: boolean }
export const unitLabel: Record<UnitKind, string> = {
  raider: '袭车', heavy: '重盾', guard: '护卫', repair: '维修', weapon: '火力',
  switch: '装货开关', signal: '照明', short: '近路', safe: '维修道',
};
export const hostile = (u: Unit) => u.kind === 'raider' || u.kind === 'heavy' || u.kind === 'guard';
export function recordKey(mode: OperationMode, target: number, elite: boolean, gun: number) {
  const key = `${mode}-${target}-${Number(elite)}`;
  return mode === 'hunt' ? `${key}-${gun}` : key;
}
export function cleared(records: Record<string, number>, mode: OperationMode, target: number, elite: boolean) {
  if (mode === 'escort') return !!records[recordKey(mode, target, elite, 0)];
  for (let gun = 0; gun < GUNS.length; gun++) {
    if (records[recordKey(mode, target, elite, gun)]) return true;
  }
  return false;
}

export class OperationBattle {
  elapsed = 0;
  x = 360;
  hp = 100;
  cart = 100;
  cartX = 360;
  distance = 0;
  stop = 0;
  won: boolean | null = null;
  cause = '';
  kills = 0;
  bossX = 360;
  bossHp: number;
  readonly bossMax: number;
  shield = 0;
  stunned = 0;
  units: Unit[] = [];
  warnings: Warning[] = [];
  shotFlash = 0;
  shotY = 210;
  shotX = 360;
  message = '';
  noticeUntil = 0;
  litLane = -1;
  lastHit = '';
  private shotCd = 0;
  private waveCd = 1.5;
  private wave = 0;
  private stage = 0;
  private enraged = false;
  private powerUntil = 0;
  private attackCd = 3;
  private attack = 0;
  private shortRoute = false;
  private remainingTime = 0;

  constructor(readonly mode: OperationMode, readonly target: number, readonly elite: boolean,
    public gun: number, private sound: (s: SoundEffectName) => void) {
    this.bossMax = (1850 + target * 520) * (elite ? 1.28 : 1);
    this.bossHp = this.bossMax;
  }

  move(dx: number) { this.x = clampRoad(this.x + dx); }
  private notice(text: string) { this.message = text; this.noticeUntil = this.elapsed + 2; }
  private unit(kind: UnitKind, x: number, y: number, hp: number, speed: number) {
    this.units.push({ kind, x, y, hp, speed, attacking: 0 });
  }

  update(dt: number, axis = 0) {
    if (this.won !== null || dt <= 0 || !Number.isFinite(dt)) return;
    this.remainingTime += dt;
    while (this.remainingTime + 1e-10 >= COMBAT_STEP && this.won === null) {
      this.remainingTime = Math.max(0, this.remainingTime - COMBAT_STEP);
      this.move(axis * 500 * COMBAT_STEP);
      this.step(COMBAT_STEP);
    }
  }

  private step(dt: number) {
    this.elapsed += dt;
    this.shotFlash = Math.max(0, this.shotFlash - dt);
    if (this.mode === 'hunt') this.updateBoss(dt);
    else this.updateRoute(dt);
    if (this.won !== null) return;
    this.shotCd -= dt;
    if (this.shotCd <= 0) this.fire();
    if (this.won !== null) return;
    for (const u of this.units) {
      if (u.hp <= 0) continue;
      if (u.kind === 'guard') {
        const dx = this.bossX - u.x;
        u.x += Math.sign(dx) * Math.min(Math.abs(dx), 44 * dt);
        u.y -= 62 * dt;
        if (u.y < 355) {
          this.shield = Math.min(500, this.shield + 140);
          this.notice('护卫到位 · 尸王获得护盾');
          u.hp = 0;
        }
        continue;
      }
      u.y += u.speed * dt;
      if (!hostile(u)) {
        if (u.y > PLAYER_LINE + 20) u.hp = 0;
        continue;
      }
      if (u.y > PLAYER_LINE - 35 && u.y < PLAYER_LINE + 38 && Math.abs(u.x - this.x) < 37) {
        this.damage(11, '受到追兵撞击');
        u.hp = 0;
      } else if (u.y >= CART_LINE - 90) {
        u.y = CART_LINE - 90;
        u.x += Math.sign(this.cartX - u.x) * Math.min(Math.abs(this.cartX - u.x), 180 * dt);
        if (Math.abs(this.cartX - u.x) < 45) u.attacking += dt;
        if (u.attacking >= 0.85) {
          this.cart = Math.max(0, this.cart - (u.kind === 'heavy' ? 16 : 8));
          this.sound('hit');
          u.hp = 0;
          if (!this.cart) { this.cause = '补给车受损报废'; this.won = false; }
        }
      }
      if (this.won !== null) break;
    }
    let liveCount = 0;
    for (const unit of this.units) {
      if (unit.hp > 0) this.units[liveCount++] = unit;
    }
    this.units.length = liveCount;
  }

  private damage(amount: number, cause: string) {
    this.hp = Math.max(0, this.hp - amount);
    this.lastHit = cause;
    this.sound('hit');
    if (!this.hp) { this.won = false; this.cause = cause; }
  }

  private warn(x: number, width: number, delay: number, charge = false, repeat = false) {
    this.warnings.push({ x, width, timer: delay, charge, repeat });
    this.sound('boss_alert');
  }

  private updateBoss(dt: number) {
    this.stunned = Math.max(0, this.stunned - dt);
    if (this.stunned > 0) return;
    this.bossX = 360 + 128 * Math.sin(this.elapsed * (0.55 + this.target * 0.09));
    this.attackCd -= dt;
    if (!this.enraged && this.bossHp <= this.bossMax * 0.45) {
      this.enraged = true;
      this.shield += 180;
      this.notice('破盾可使尸王眩晕');
    }
    if (this.attackCd <= 0) {
      this.attack++;
      this.attackCd = this.enraged ? 3.2 : 4.6;
      if (this.target === 1 && this.attack % 2 === 1) {
        this.unit('guard', 215, this.elite ? 510 : 640, 58, 0);
        this.unit('guard', 505, 650, 58, 0);
        this.notice('拦截靠近尸王的护卫');
      } else if (this.target === 2) {
        const side = this.x < 360 ? 240 : 480;
        // 锁定出招时的位置，预警出现后可以横移躲开。
        this.warn(this.x, 132, 1.15);
        this.warn(720 - side, 80, this.elite ? 1.9 : 2.65, true);
      } else {
        this.warn(this.x, 110, 1.25, true, this.target === 0 && this.elite);
      }
    }
    for (let i = this.warnings.length - 1; i >= 0; i--) {
      const w = this.warnings[i];
      w.timer -= dt;
      if (w.timer > 0) continue;
      if (Math.abs(this.x - w.x) < w.width / 2 + 12)
        this.damage(w.charge ? 23 : 18, w.charge ? '被尸王冲锋击中' : '受到火球伤害');
      this.warnings.splice(i, 1);
      if (w.repeat) this.warn(this.x, 100, 1.05, true);
      if (this.won !== null) break;
    }
  }

  private updateRoute(dt: number) {
    const duration = ROUTE_DURATION[this.target];
    if (this.stop > 0) {
      this.stop = Math.max(0, this.stop - dt);
      if (!this.stop) {
        for (const unit of this.units) if (unit.kind === 'switch') unit.hp = 0;
      }
    }
    else this.distance += dt / duration;
    if (this.distance >= 1) { this.distance = 1; this.won = true; return; }
    this.cartX = 360 + 80 * Math.sin(this.distance * 10);
    if (this.stage === 0 && this.distance >= 0.4) {
      this.stage++;
      if (this.target === 0 && this.elite) {
        this.unit('short', 225, 360, 20, 40);
        this.unit('safe', 495, 360, 20, 40);
        this.notice('击破路牌选择路线');
      }
    }
    if (this.stage === 1 && this.distance >= (this.target === 1 ? 0.58 : 0.82)) {
      this.stage++;
      if (this.target < 2) {
        this.stop = this.target === 1 ? 12 : 6;
        this.notice(this.target === 1 ? '装货中 · 保护车辆' : '闸门开启中');
        if (this.target === 1 && this.elite) this.unit('switch', 220, 430, 110, 0);
      } else this.notice('灯塔在前方 · 拦截追兵');
    }
    this.waveCd -= dt;
    if (this.waveCd > 0) return;
    const lane = this.wave++ % 3;
    this.waveCd = (this.elite ? 2.35 : 2.85) - (this.stage === 2 ? 0.3 : 0);
    const heavy = this.target > 0 && this.wave % 3 === 0;
    this.unit(heavy ? 'heavy' : 'raider', LANES[lane], 210, heavy ? 98 : 48, heavy ? 80 : 126);
    if (this.shortRoute || (this.target === 2 && this.stage === 2))
      this.unit('raider', LANES[(lane + 1) % 3], 120, 42, 145);
    if (this.wave % 5 === 1) this.unit(this.wave % 10 === 1 ? 'weapon' : 'repair', LANES[(lane + 2) % 3], 450, 25, 60);
    if (this.target === 2) {
      if (!this.elite) this.litLane = lane;
      else if (this.wave % 2 === 1) this.unit('signal', LANES[(lane + 1) % 3], 390, 20, 70);
    }
  }

  private fire() {
    const gun = this.gun;
    this.shotCd += SHOT_INTERVAL[gun];
    this.shotFlash = 0.09;
    this.sound(FIRE_SOUNDS[gun]);
    const damage = SHOT_DAMAGE[gun] * (this.powerUntil > this.elapsed ? 1.55 : 1);
    const reach = gun === 0 ? 100 : 48;
    let hit: Unit | undefined;
    for (const u of this.units) {
      if (u.hp > 0 && Math.abs(this.x - u.x) < reach && u.y < CART_LINE && (!hit || u.y > hit.y)) hit = u;
    }
    this.shotY = hit?.y ?? 290;
    this.shotX = hit?.x ?? this.x;
    const bossHit = this.mode === 'hunt' && Math.abs(this.bossX - this.x) < reach + 25;
    if (hit) {
      this.hitUnit(hit, damage);
      if (gun === 2) {
        for (const u of this.units)
          if (u !== hit && u.hp > 0 && Math.hypot(u.x - hit.x, u.y - hit.y) < 145) this.hitUnit(u, damage);
      }
    }
    if (bossHit && (!hit || (gun === 2 && Math.hypot(hit.x - this.bossX, hit.y - 305) < 145))) {
      const dealt = damage * (gun === 0 && Math.abs(this.x - this.bossX) < 45 ? 1.4 : 1);
      if (this.shield > 0) {
        this.shield = Math.max(0, this.shield - dealt);
        if (!this.shield) { this.stunned = 1.8; this.warnings.length = 0; this.notice('破盾 · 集中火力'); }
      } else {
        this.bossHp = Math.max(0, this.bossHp - dealt);
        if (this.bossHp === 0) this.won = true;
      }
    }
  }

  private hitUnit(u: Unit, dmg: number) {
    u.hp -= dmg;
    if (u.hp > 0) return;
    if (hostile(u)) { this.kills++; return; }
    this.sound('break_barrel');
    switch (u.kind) {
      case 'safe': case 'short':
        this.shortRoute = u.kind === 'short';
        if (this.shortRoute) this.distance += 0.12;
        else this.cart = Math.min(100, this.cart + 20);
        this.units.forEach(other => { if (other.kind === 'safe' || other.kind === 'short') other.hp = 0; });
        this.notice(this.shortRoute ? '驶入近路 · 伏击来袭' : '驶入维修道 · 已维修');
        break;
      case 'switch': this.stop = 0; this.notice('装货完成'); break;
      case 'signal': this.litLane = LANES.indexOf(u.x); this.notice('信号灯已亮'); break;
      case 'weapon': this.powerUntil = this.elapsed + 8; this.notice('火力增强八秒'); break;
      case 'repair':
        this.notice(this.cart === 100 ? '耐久已满' : '补给车已维修');
        this.cart = Math.min(100, this.cart + 25); break;
    }
  }
}
