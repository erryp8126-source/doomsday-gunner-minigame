import assert from 'node:assert/strict';
import test from 'node:test';
import { loadTs } from './helpers/loadTs.mjs';

const { OperationBattle, hostile } = loadTs('src/game/OperationBattle.ts');
const { OperationScreen } = loadTs('src/game/OperationScreen.ts');
const noop = () => {};

test('行动失败显示本次进度，可从结算直接按原配置重试', () => {
  for (const mode of ['hunt', 'escort']) {
    const data = { coins: 58, attackLevel: 1, fireRateLevel: 1, squadLevel: 2, operationRecords: {} };
    const save = { getData: () => data, hasEliteTitle: () => true, hasPermanentCoinBonus: () => true,
      addCoins: n => { data.coins += n; }, getUpgradeCost: type => type === 'squad' ? 120 : 60 };
    const texts = [];
    const ctx = new Proxy({ fillText: text => texts.push(text), createLinearGradient: () => ({ addColorStop: noop }) },
      { get: (obj, key) => obj[key] ?? noop });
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
  const data = { operationRecords: {}, coins: 0 };
  const save = { getData: () => data, hasEliteTitle: () => true, hasPermanentCoinBonus: () => true,
    addCoins: n => { data.coins += n; } };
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

test('pause freezes combat and a destroyed truck ends the mission', () => {
  const data = { operationRecords: {} };
  const screen = new OperationScreen({}, {}, { getData: () => data, hasPermanentCoinBonus: () => true, addCoins: noop }, noop, noop, noop, noop);
  screen.pick('escort'); screen.start(); screen.pause();
  screen.move(90); screen.update(.05, 1);
  assert.equal(screen.battle.x, 360); assert.equal(screen.battle.elapsed, 0);
  const b = screen.battle;
  b.cart = 1; b.x = 170;
  b.units.push({kind: 'heavy', x: 360, y: 921, hp: 200, speed: 0, attacking: 1});
  b.update(.05); assert.equal(b.won, false); assert.equal(b.cart, 0);
});
