import type { AssetLoader, SpriteKey } from './AssetLoader';
import { DAILY_ACTION_REWARDS, ESCORT_BONUS_DURABILITY, getVideoUpgradeHint, type SaveManager } from './SaveManager';
import type { SoundEffectName } from '../sdk/PlatformSDK';
import { drawButton, HitBoxRegistry, type ButtonStyle } from './CanvasUI';
import { LOGICAL_WIDTH, LOGICAL_HEIGHT } from './types';
import { OperationBattle, HUNTS, ROUTES, GUNS, cleared, recordKey, hostile, unitLabel, PLAYER_LINE, CART_LINE, type OperationMode } from './OperationBattle';

const BRIEFS = {
  hunt: [
    ['看红线躲开冲锋，再贴近尸王输出。', '冲锋后会折返，再次瞄准你的位置。'],
    ['两侧护卫会给督军加盾，优先拦截。', '左侧护卫更早抵达，注意拦截顺序。'],
    ['先避开火区，再躲对侧的冲锋。', '第二次攻击更快，提前向空隙移动。'],
  ],
  escort: [
    ['守住闸门前的车队，射击维修箱恢复耐久。', '射击路牌选路：近路有伏兵，维修道能修车。'],
    ['车队会停车装货，清理靠近车尾的敌人。', '装货时射击左侧开关，车辆即可提前出发。'],
    ['跟随灯塔照亮的车道，提前拦截追兵。', '射亮信号灯，能提前看见该车道的追兵。'],
  ],
};
type Phase = 'menu' | 'pick' | 'fight' | 'paused' | 'result';
interface OperationLifecycle {
  start: () => void;
  stop: () => void;
  setPaused: (paused: boolean) => void;
}
const MODE_NAMES = ['无尽狂潮', '尸王讨伐', '车队护送'];
const MODE_DETAILS = ['连续迎战尸潮，挑战最高波次', '追踪弱点，刷新三种武器的讨伐用时', '沿线拦截追兵，让补给车完整抵达'];
const MODE_LOCKS = ['无尽狂潮 · 通关第1关解锁', '尸王讨伐 · 通关第5关解锁', '车队护送 · 通关第10关解锁'];
const NORMAL_BUTTON: ButtonStyle = { fillTop: '#36506b', fillBottom: '#203248', fontSize: 24 };
const ACTIVE_BUTTON: ButtonStyle = { fillTop: '#11836e', fillBottom: '#145848', fontSize: 24 };
const LOCKED_BUTTON: ButtonStyle = { ...NORMAL_BUTTON, disabled: true };

export class OperationScreen {
  private boxes = new HitBoxRegistry();
  private viewX = 0;
  private viewY = 0;
  private viewScale = 1;
  private readonly modeActions = [() => this.endless(), () => this.pick('hunt'), () => this.pick('escort')];
  private readonly targetActions = HUNTS.map((_, i) => () => {
    this.target = i; this.elite = false; this.boxes.clear();
  });
  private readonly gunActions = GUNS.map((_, i) => () => { this.gun = i; });
  private readonly chooseStandard = () => { this.elite = false; this.boxes.clear(); };
  private readonly chooseElite = () => { this.elite = true; this.boxes.clear(); };
  private readonly startAction = () => this.start();
  private readonly pauseAction = () => this.pause();
  private readonly modesAction = () => this.open();
  private readonly resumeAction = () => this.page('fight');
  private readonly pickAction = () => this.page('pick');
  private readonly claimAction = () => void this.claim();
  private phase: Phase = 'menu';
  private mode: OperationMode = 'hunt';
  private target = 0;
  private elite = false;
  private gun = 0;
  private battle?: OperationBattle;
  private base = 0;
  private first = 0;
  private improved = false;
  private rewardCapped = false;
  private adState: 'ready' | 'busy' | 'claimed' | 'failed' = 'ready';

  constructor(private ctx: CanvasRenderingContext2D, private assets: AssetLoader,
    private save: SaveManager, private back: () => void, private endless: () => void,
    private video: () => Promise<boolean>, private sound: (s: SoundEffectName) => void,
    private lifecycle?: OperationLifecycle) {}

  get isPaused() { return this.phase === 'paused'; }
  private page(next: Phase) {
    const previous = this.phase;
    this.phase = next;
    this.boxes.clear();
    if ((previous === 'fight' || previous === 'paused') && next !== 'fight' && next !== 'paused')
      this.lifecycle?.stop();
    if ((previous === 'paused') !== this.isPaused) this.lifecycle?.setPaused(this.isPaused);
  }
  open() { this.battle = undefined; this.page('menu'); }
  pause() {
    if (this.phase !== 'fight') return false;
    this.page('paused');
    return true;
  }
  tap(x: number, y: number) {
    return this.boxes.handleTap((x - this.viewX) / this.viewScale, (y - this.viewY) / this.viewScale);
  }
  move(dx: number) { if (this.phase === 'fight') this.battle?.move(dx / this.viewScale); }
  get resultToastY() { return this.viewY + 1010 * this.viewScale; }

  private get records() { return this.save.getData().operationRecords; }
  private get names() { return this.mode === 'hunt' ? HUNTS : ROUTES; }
  private available(mode: OperationMode) {
    return mode === 'hunt' ? this.save.hasEliteTitle() : this.save.hasPermanentCoinBonus();
  }
  private pick(mode: OperationMode) {
    if (!this.available(mode)) return;
    this.mode = mode; this.target = 0; this.elite = false; this.gun = mode === 'hunt' ? 0 : 1;
    this.page('pick');
  }
  private start() {
    if (!this.available(this.mode) ||
      (this.target > 0 && !cleared(this.records, this.mode, this.target - 1, false)) ||
      (this.elite && !cleared(this.records, this.mode, this.target, false))) return;
    if (this.isPaused) this.lifecycle?.stop();
    this.battle = new OperationBattle(this.mode, this.target, this.elite, this.gun, this.sound);
    this.lifecycle?.start();
    this.adState = 'ready'; this.page('fight');
  }
  update(dt: number, axis: number) {
    const b = this.battle;
    if (this.phase !== 'fight' || !b) return;
    b.update(dt, axis);
    if (b.won === null) return;
    const reward = this.save.settleOperation(b);
    this.base = reward.base;
    this.first = reward.first;
    this.improved = reward.improved;
    this.rewardCapped = reward.capped;
    this.page('result');
  }
  private async claim() {
    if (this.phase !== 'result' || !this.base || this.adState === 'busy' || this.adState === 'claimed') return;
    const round = this.battle;
    this.adState = 'busy'; this.boxes.clear();
    let ok = false;
    try { ok = await this.video(); } catch { ok = false; }
    if (this.phase !== 'result' || this.battle !== round) return;
    this.adState = ok ? 'claimed' : 'failed';
    if (ok) this.save.addCoins(this.base);
  }
  private rect(x: number, y: number, w: number, h: number, color: string) {
    this.ctx.fillStyle = color; this.ctx.fillRect(x, y, w, h);
  }
  private label(s: string, x: number, y: number, size = 28, color = '#f1f5f9', maxWidth = 680) {
    const c = this.ctx;
    c.fillStyle = color; c.font = 'bold ' + size + 'px "PingFang SC", "Microsoft YaHei", sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(s, x, y, maxWidth);
  }
  private sprite(k: SpriteKey, x: number, y: number, w: number, h: number) {
    const image = this.assets.sprites[k];
    if (image) this.ctx.drawImage(image, x - w / 2, y - h / 2, w, h);
    else this.rect(x - w / 4, y - h / 4, w / 2, h / 2, '#7dd3fc');
  }
  private btn(x: number, y: number, w: number, title: string, onTap: () => void, disabled = false, active = false) {
    drawButton(this.ctx, this.boxes, title, x, y, w, 68, title, onTap,
      disabled ? LOCKED_BUTTON : active ? ACTIVE_BUTTON : NORMAL_BUTTON);
  }
  private record(value: number) { return value ? (this.mode === 'hunt' ? (value / 10).toFixed(1) + ' 秒' : value + '% 耐久') : '暂无'; }
  draw(safeTop: number, safeBottom = 0) {
    this.boxes.clear();
    // Ordinary screens already have 24 logical pixels of breathing room at each edge.
    this.viewY = Math.max(0, safeTop - 24);
    const bottom = Math.max(0, safeBottom - 24);
    this.viewScale = Math.max(1, LOGICAL_HEIGHT - this.viewY - bottom) / LOGICAL_HEIGHT;
    this.viewX = (LOGICAL_WIDTH - LOGICAL_WIDTH * this.viewScale) / 2;
    this.rect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT, '#101c28');
    this.ctx.save();
    this.ctx.translate(this.viewX, this.viewY);
    this.ctx.scale(this.viewScale, this.viewScale);
    this.drawPage();
    this.ctx.restore();
  }

  private drawPage() {
    const top = 52;
    if (this.phase === 'fight' && this.battle) { this.drawFight(this.battle, top); return; }
    if (this.phase === 'menu') {
      this.label('模式选择', 360, top + 70, 52);
      const data = this.save.getData();
      for (let i = 0; i < MODE_NAMES.length; i++) {
        const y = 255 + i * 220;
        const unlocked = i === 0 ? this.save.isEndlessUnlocked() : this.available(i === 1 ? 'hunt' : 'escort');
        const detail = i === 0 && data.endlessBestWave
          ? '最高第 ' + data.endlessBestWave + ' 波 · 最高击杀 ' + data.endlessBestKills : MODE_DETAILS[i];
        this.label(detail, 360, y, 25, '#abd2d3');
        this.btn(95, y + 38, 530, unlocked ? MODE_NAMES[i] : MODE_LOCKS[i], this.modeActions[i], !unlocked, unlocked);
      }
      this.btn(165, 1020, 390, '返回主界面', this.back); return;
    }
    const b = this.battle;
    if (this.phase === 'paused') {
      this.label('行动暂停', 360, 340, 50);
      this.btn(135, 480, 450, '继续行动', this.resumeAction, false, true);
      this.btn(135, 590, 450, '重新开始', this.startAction);
      this.btn(135, 700, 450, '放弃本次行动', this.pickAction); return;
    }
    if (this.phase === 'result' && b) {
      this.label(b.won ? '行动成功' : '行动失败', 360, top + 100, 52, b.won ? '#85efbf' : '#ffad99');
      this.label(this.names[this.target] + (this.elite ? ' · 精英' : ' · 标准'), 360, 285, 34);
      this.label(b.won ? (this.mode === 'hunt' ? '讨伐用时 ' + b.elapsed.toFixed(1) + ' 秒' : '车辆剩余耐久 ' + b.cart + '%') : b.cause, 360, 400);
      const best = this.records[recordKey(this.mode, this.target, this.elite, this.gun)];
      this.label((this.improved ? '新纪录  ' : '个人最佳  ') + this.record(best), 360, 468, 27, '#93dcd5');
      const paid = this.base + this.first + (this.adState === 'claimed' ? this.base : 0);
      this.label(this.rewardCapped ? '今日普通奖励已领完' :
        '已入账 ' + paid + ' 金币' + (this.first ? '（含首通 ' + this.first + '）' : ''), 360, 565, 28, '#ffdb81');
      if (b.won && this.mode === 'escort' && this.save.getData().pendingEscortBonuses.includes(recordKey('escort', b.target, b.elite, b.gun))) {
        this.label('已通关 · 耐久达到 ' + ESCORT_BONUS_DURABILITY + '% 送达可补领首通奖', 360, 514, 22);
      }
      const busy = this.adState === 'busy';
      if (this.base && !busy && this.adState !== 'claimed') {
        const data = this.save.getData();
        const hint = getVideoUpgradeHint(data, {
          attack: this.save.getUpgradeCost('attack'), firerate: this.save.getUpgradeCost('firerate'),
          squad: this.save.getUpgradeCost('squad'),
        }, data.coins, data.coins + this.base, true);
        if (hint) this.label(hint, 360, 617, 23, '#ffdb81');
      }
      if (this.base) this.btn(95, 660, 530, this.adState === 'claimed' ? '额外金币已领取' : busy ? '视频加载中' :
        (this.adState === 'failed' ? '重新观看' : '自选视频') + ' · 再领 ' + this.base + ' 金币', this.claimAction, busy || this.adState === 'claimed');
      if (!b.won) {
        const progress = this.mode === 'hunt' ? '尸王剩余 ' + Math.ceil(100 * b.bossHp / b.bossMax) + '% 生命'
          : '已完成 ' + Math.floor(100 * b.distance) + '% 路程';
        this.label(progress, 360, 761, 26);
      }
      this.btn(95, 790, 530, '再试一次', this.startAction, busy, true);
      this.btn(95, 896, 530, '选择其他挑战', this.pickAction, busy); return;
    }
    this.label(this.mode === 'hunt' ? '尸王讨伐' : '车队护送', 360, top + 50, 46);
    for (let i = 0; i < this.names.length; i++) {
      const locked = i > 0 && !cleared(this.records, this.mode, i - 1, false);
      this.btn(66, 200 + 88 * i, 588, this.names[i] + (locked ? ' · 先完成上一项标准挑战' : ''),
        this.targetActions[i], locked, this.target === i);
    }
    const unlockElite = cleared(this.records, this.mode, this.target, false);
    this.btn(66, 495, 278, '标准', this.chooseStandard, false, !this.elite);
    this.btn(376, 495, 278, unlockElite ? '精英' : '精英 · 标准首通解锁', this.chooseElite, !unlockElite, this.elite);
    this.label(BRIEFS[this.mode][this.target][Number(this.elite)], 360, 624, 24);
    if (this.mode === 'hunt') {
      for (let i = 0; i < GUNS.length; i++)
        this.btn(66 + 202 * i, 689, 184, GUNS[i], this.gunActions[i], false, i === this.gun);
    } else {
      this.label('加特林 · 按剩余耐久发金币', 360, 698, 24, '#a8c8c9');
      this.label('耐久达到 ' + ESCORT_BONUS_DURABILITY + '% 送达可领一次首通奖', 360, 739, 22);
    }
    this.label('两种行动今日共余 ' + this.save.remainingActionRewards() + '/' + DAILY_ACTION_REWARDS + ' 次普通奖励（含败局，首奖另计）',
      360, 786, 22, '#ffdb81');
    this.label('最佳成绩  ' + this.record(this.records[recordKey(this.mode, this.target, this.elite, this.gun)]), 360, 827);
    const mastered = this.names.every((_, i) => cleared(this.records, this.mode, i, false));
    if (mastered) this.label(this.mode === 'hunt' ? '称号 · 尸王猎手' : '称号 · 王牌护卫', 360, 884, 25, '#ffcf70');
    this.btn(95, 949, 530, '开始行动', this.startAction, false, true);
    this.btn(165, 1055, 390, '返回模式选择', this.modesAction);
  }
  private drawFight(b: OperationBattle, top: number) {
    const c = this.ctx;
    this.sprite('bg_road', 360, 640, 720, 1280);
    this.rect(145, 0, 430, 1280, 'rgba(22,36,45,.45)');
    if (b.mode === 'hunt') {
      for (const w of b.warnings) {
        this.rect(w.x - w.width / 2, 285, w.width, 660, 'rgba(244,68,50,.48)');
        this.label(w.charge ? '冲锋' : '火区', w.x, 795, 22);
      }
      this.sprite('boss', b.bossX, 305, 170, 170);
      if (b.shield || b.stunned) this.label(b.shield ? '护盾 ' + Math.ceil(b.shield) : '眩晕', b.bossX, 208, 24, '#8fe9ff');
    } else {
      if (b.target === 2) {
        this.rect(145, 190, 430, 235, 'rgba(0,8,18,.8)');
        if (b.litLane >= 0) this.rect(161 + 140 * b.litLane, 190, 118, 235, 'rgba(255,221,116,.48)');
      }
      const x = b.cartX;
      this.rect(x - 43, CART_LINE - 48, 86, 108, '#151b22');
      this.rect(x - 35, CART_LINE - 58, 70, 116, '#718568');
      this.rect(x - 29, CART_LINE - 46, 58, 24, '#a9dce1');
      this.rect(x - 26, CART_LINE - 7, 52, 52, '#4b6249');
      this.label('补给', x, CART_LINE + 18, 19);
    }
    for (const u of b.units) {
      if (b.mode === 'escort' && b.target === 2 && hostile(u) && u.y < 425 && Math.abs(u.x - (220 + 140 * b.litLane)) > 55) continue;
      if (hostile(u)) this.sprite(u.kind === 'raider' ? 'zombie_runner' : 'zombie_tank', u.x, u.y, 65, 80);
      else { this.sprite('barrel', u.x, u.y, 72, 64); this.label(unitLabel[u.kind], u.x, u.y - 36, 21, '#fff4a3'); }
    }
    if (b.shotFlash > 0) {
      c.strokeStyle = '#ffdc85'; c.lineWidth = b.gun === 2 ? 8 : 3;
      c.beginPath(); c.moveTo(b.x, PLAYER_LINE - 30); c.lineTo(b.shotX, b.shotY); c.stroke();
    }
    this.sprite('player', b.x, PLAYER_LINE, 68, 94);
    this.rect(0, 0, 720, top + 112, 'rgba(12,23,33,.94)');
    this.label(this.names[b.target] + (b.elite ? ' · 精英' : ''), 425, top + 12, 32, '#f1f5f9', 530);
    this.label('生命 ' + b.hp + '   ·   ' + (b.mode === 'hunt' ? '尸王 ' + Math.ceil(b.bossHp / b.bossMax * 100) + '%' :
      '耐久 ' + b.cart + '%   ·   路程 ' + Math.floor(b.distance * 100) + '%'), 425, top + 72, 26, '#f1f5f9', 530);
    this.btn(22, top, 110, '暂停', this.pauseAction);
    const hint = b.noticeUntil > b.elapsed ? b.message : b.stop ? '守住补给车 · ' + Math.ceil(b.stop) + ' 秒' : '左右滑动 · 对准目标自动射击';
    this.rect(68, 1120, 584, 67, 'rgba(12,23,33,.84)');
    this.label(hint, 360, 1154, 25);
  }
}
