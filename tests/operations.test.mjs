import assert from 'node:assert/strict';
import test from 'node:test';
import { loadTs } from './helpers/loadTs.mjs';

const { OperationBattle, hostile } = loadTs('src/game/OperationBattle.ts');
const { OperationScreen } = loadTs('src/game/OperationScreen.ts');
const { SaveManager } = loadTs('src/game/SaveManager.ts');
const noop = () => {};

function createActionSave(unlockedLevel, coins = 0) {
  let raw = JSON.stringify({ unlockedLevel, coins });
  const sdk = { getStorage: () => raw, setStorage: (_, value) => { raw = value; } };
  return { save: new SaveManager(sdk), reload: () => new SaveManager(sdk).getData() };
}

function createTextCanvas(texts) {
  return new Proxy({ fillText: text => texts.push(text), createLinearGradient: () => ({ addColorStop: noop }) },
    { get: (obj, key) => obj[key] ?? noop });
}

test('护送在不同帧率与波动帧间隔下，同一输入产生相同结果', () => {
  for (const moving of [false, true]) {
    let expected;
    for (const frameTicks of [[1], [0.5], [2], [3], [4], [1, 3, 2]]) {
      const b = new OperationBattle('escort', 0, false, 1, noop);
      let ticks = 0;
      for (let frame = 0; ticks < 60 * 130 && b.won === null; frame++) {
        const n = frameTicks[frame % frameTicks.length];
        // Change direction every second; all schedules land on these boundaries.
        const axis = moving ? (Math.floor(ticks / 60) % 2 ? -1 : 1) : 0;
        b.update(n / 60, axis);
        ticks += n;
      }
      const result = [b.won, b.cart, b.hp, b.kills, b.elapsed, b.x];
      assert.notEqual(b.won, null);
      if (!moving) { assert.equal(b.won, true); assert.equal(b.cart, 20); }
      if (expected) assert.deepEqual(result, expected);
      expected = result;
    }
  }
});

test('低耐久首通解锁、跨模式限领、补发首奖与跨日重置', async () => {
  const { save, reload } = createActionSave(11);
  const texts = [];
  let videos = 0;
  const screen = new OperationScreen(createTextCanvas(texts), {}, save, noop, noop, async () => { videos++; return true; }, noop);
  function finish(mode, cart, won = true) {
    screen.pick(mode); screen.start();
    Object.assign(screen.battle, { won, cart, elapsed: 30 });
    screen.update(1 / 60, 0);
  }
  finish('escort', 20);
  assert.equal(reload().coins, 18);
  assert.equal(reload().operationRecords['escort-0-0'], 20);
  assert.deepEqual(reload().pendingEscortBonuses, ['escort-0-0']);
  await screen.claim();
  assert.equal(reload().coins, 36);
  assert.equal(save.remainingActionRewards(), 2);
  finish('hunt', 100);
  assert.equal(save.remainingActionRewards(), 2);
  finish('hunt', 100);
  finish('escort', 39);
  assert.equal(save.remainingActionRewards(), 0);
  finish('escort', 39);
  const cappedBalance = reload().coins;
  screen.draw(22); await screen.claim();
  assert.ok(texts.includes('今日普通奖励已领完'));
  assert.equal(videos, 1);
  assert.equal(reload().coins, cappedBalance);
  finish('escort', 40);
  assert.equal(reload().coins - cappedBalance, 36 + 230);
  assert.deepEqual(reload().pendingEscortBonuses, []);
  finish('escort', 95);
  assert.equal(reload().coins - cappedBalance, 266);
  assert.equal(reload().operationRecords['escort-0-0'], 95);
  save.getData().operationRewardDate = '2020-01-01';
  assert.equal(save.remainingActionRewards(), 3);
  finish('hunt', 100, false);
  assert.equal(reload().operationRewardsUsed, 1);
  assert.equal(save.remainingActionRewards(), 2);
});

test('旧存档中低耐久已领的护送首奖不能再领', () => {
  const old = { unlockedLevel: 11, operationRecords: { 'escort-0-0': 20 } };
  const save = new SaveManager({ getStorage: () => JSON.stringify(old), setStorage: noop });
  const battle = new OperationBattle('escort', 0, false, 1, noop);
  battle.won = true;
  assert.equal(save.settleOperation(battle).first, 0);
  assert.equal(save.getData().coins, 92);
});

test('长夜领主的预警锁定出招位置，两个难度都无法原地通关', () => {
  for (const elite of [false, true]) {
    const b = new OperationBattle('hunt', 2, elite, 0, noop);
    for (let frame = 0; frame < 100 && !b.warnings.length; frame++) b.update(.05);
    const fire = b.warnings.find(w => !w.charge);
    assert.equal(fire.x, b.x);
    assert.ok(fire.timer > 1);
    b.move(-180);
    for (let frame = 0; frame < 60; frame++) b.update(.05);
    assert.equal(b.hp, 100);
    const idle = new OperationBattle('hunt', 2, elite, 0, noop);
    for (let frame = 0; frame < 3600 && idle.won === null; frame++) idle.update(.05);
    assert.equal(idle.won, false);
  }
});

test('行动失败显示本次进度，可从结算直接按原配置重试', () => {
  for (const mode of ['hunt', 'escort']) {
    const { save } = createActionSave(11, 58);
    const data = save.getData();
    const texts = [];
    const ctx = createTextCanvas(texts);
    const screen = new OperationScreen(ctx, {}, save, noop, noop, noop, noop);
    screen.pick(mode); screen.start();
    const round = screen.battle;
    round.bossHp = round.bossMax * 0.08; round.distance = 0.869; round.elapsed = 5;
    round.won = false; screen.update(.05, 0); screen.draw(20);
    assert.ok(texts.includes(mode === 'hunt' ? '尸王剩余 8% 生命' : '已完成 86% 路程'));
    assert.ok(texts.includes('看完可升攻击'));
    assert.equal(data.coins, 59);
    screen.tap(360, 823);
    assert.equal(screen.phase, 'fight');
    assert.notEqual(screen.battle, round);
    assert.equal(screen.battle.gun, round.gun);
    assert.equal(screen.battle.elapsed, 0);
  }
});

for (const mode of ['hunt', 'escort']) {
  for (let target = 0; target < 3; target++) {
    for (const elite of [false, true]) {
      test(mode + ' ' + target + (elite ? ' elite' : ' standard') + ' can be cleared', () => {
        for (const gun of mode === 'hunt' ? [0, 1, 2] : [1]) {
          const b = new OperationBattle(mode, target, elite, gun, noop);
          for (let frame = 0; frame < 3600 && b.won === null; frame++) {
            let aim = b.bossX;
            if (mode === 'hunt') {
              const safe = [170, 220, 270, 320, 370, 420, 470, 520, 550].filter(
                x => b.warnings.every(w => w.timer > 0.65 || Math.abs(x - w.x) > w.width / 2 + 20));
              if (safe.length) aim = safe.sort((a, c) => Math.abs(a - aim) - Math.abs(c - aim))[0];
            } else {
              const nearest = b.units.filter(hostile).sort((a, c) => c.y - a.y)[0];
              aim = nearest?.x ?? b.cartX;
            }
            b.move(Math.min(25, Math.max(-25, aim - b.x)));
            b.update(0.05);
          }
          assert.equal(b.won, true, 'gun ' + gun + ' ' + b.cause);
        }
      });
    }
  }
}

test('first clear, weapon records and optional video have independent payouts', async () => {
  const { save } = createActionSave(6);
  const data = save.getData();
  let complete;
  const screen = new OperationScreen({}, {}, save, noop, noop, () => new Promise(resolve => { complete = resolve; }), noop);
  screen.pick('hunt');
  screen.target = 1; screen.start();
  assert.equal(screen.battle, undefined);
  screen.target = 0;
  function win() {
    screen.start(); screen.battle.elapsed = 25; screen.battle.bossHp = 0; screen.battle.won = true;
    screen.update(0.05, 0); screen.update(0.05, 0);
  }
  win();
  assert.equal(data.coins, 280);
  const cancel = screen.claim(); complete(false); await cancel;
  assert.equal(data.coins, 280);
  const retry = screen.claim(); await screen.claim(); complete(true); await retry; await screen.claim();
  assert.equal(data.coins, 360);
  screen.gun = 2; win();
  assert.equal(data.coins, 440); assert.equal(Object.keys(data.operationRecords).length, 2);
  const stale = screen.claim(); screen.open(); complete(true); await stale;
  assert.equal(data.coins, 440);
});

test('第十关永久加成计入行动收入，领取后的显示、余额和重载纪录一致', async () => {
  const { save, reload } = createActionSave(11);
  const texts = [];
  const screen = new OperationScreen(createTextCanvas(texts), {}, save, noop, noop, async () => true, noop);
  screen.pick('escort'); screen.start();
  screen.battle.won = true; screen.battle.cart = 87;
  screen.update(.05, 0); screen.draw(20);
  assert.ok(texts.includes('已入账 310 金币（含首通 230）'));
  assert.equal(reload().coins, 310);
  assert.equal(reload().operationRecords['escort-0-0'], 87);
  await screen.claim(); await screen.claim();
  screen.draw(20);
  assert.ok(texts.includes('已入账 390 金币（含首通 230）'));
  assert.equal(reload().coins, 390);
  screen.start();
  screen.battle.won = true; screen.battle.cart = 75;
  screen.update(.05, 0);
  assert.equal(reload().coins, 459);
  assert.equal(reload().operationRecords['escort-0-0'], 87);
});

test('pause freezes combat and a destroyed truck ends the mission', () => {
  const { save } = createActionSave(11);
  const screen = new OperationScreen({}, {}, save, noop, noop, noop, noop);
  screen.pick('escort'); screen.start(); screen.pause();
  screen.move(90); screen.update(.05, 1);
  assert.equal(screen.battle.x, 360); assert.equal(screen.battle.elapsed, 0);
  const b = screen.battle;
  b.cart = 1; b.x = 170;
  b.units.push({kind: 'heavy', x: 360, y: 921, hp: 200, speed: 0, attacking: 1});
  b.update(.05); assert.equal(b.won, false); assert.equal(b.cart, 0);
});
