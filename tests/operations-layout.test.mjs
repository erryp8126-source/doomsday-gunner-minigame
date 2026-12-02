import assert from 'node:assert/strict';
import test from 'node:test';
import { loadTs } from './helpers/loadTs.mjs';

const { OperationScreen } = loadTs('src/game/OperationScreen.ts');
const { SaveManager } = loadTs('src/game/SaveManager.ts');
const noop = () => {};

function createCanvasProbe() {
  const labels = new Map();
  const rects = [];
  const stack = [];
  let state = { x: 0, y: 0, scale: 1 };
  const ctx = new Proxy({
    save() { stack.push({ ...state }); },
    restore() { state = stack.pop(); },
    translate(x, y) { state.x += state.scale * x; state.y += state.scale * y; },
    scale(x, y) { assert.equal(x, y); state.scale *= x; },
    createLinearGradient() { return { addColorStop: noop }; },
    fillText(label, x, y, maxWidth) {
      const size = Number(/(\d+)px/.exec(this.font)[1]);
      const halfHeight = state.scale * size / 2;
      const cy = state.y + state.scale * y;
      const cx = state.x + state.scale * x;
      labels.set(label, { x: cx, y: cy, top: cy - halfHeight, bottom: cy + halfHeight,
        leftLimit: cx - maxWidth * state.scale / 2 });
    },
    fillRect(x, y, w, h) {
      rects.push({ x: state.x + state.scale * x, y: state.y + state.scale * y,
        right: state.x + state.scale * (x + w), bottom: state.y + state.scale * (y + h),
        color: this.fillStyle });
    },
  }, { get: (obj, key) => obj[key] ?? noop });
  return { ctx, labels, rects };
}

test('高胶囊与底部安全区下可点选、重试，战斗顶栏不会挡住护盾', () => {
  for (const [top, bottom] of [[22, 0], [124, 36], [200, 90]]) {
    const { ctx, labels, rects } = createCanvasProbe();
    const save = new SaveManager({ getStorage: () => null, setStorage: noop });
    save.getData().unlockedLevel = 12;
    const screen = new OperationScreen(ctx, { sprites: {} }, save, noop, noop, noop, noop);
    function draw() {
      labels.clear(); rects.length = 0; screen.draw(top, bottom);
      for (const [text, bounds] of labels) {
        assert.ok(bounds.top >= top && bounds.bottom <= 1280 - bottom, text + ' 侵入安全区');
      }
    }
    function tap(label) {
      const point = labels.get(label);
      assert.ok(point, label);
      assert.ok(screen.tap(point.x, point.y), label + ' 触摸坐标应与绘制一致');
    }
    draw();
    assert.ok(labels.get('模式选择').bottom < labels.get('连续迎战尸潮，挑战最高波次').top);
    tap('尸王讨伐'); draw();
    assert.ok(labels.get('尸王讨伐').bottom < labels.get('熔岩尸王').top);
    tap('开始行动');
    screen.battle.shield = 100; draw();
    const hud = rects.find(r => r.color === 'rgba(12,23,33,.94)');
    assert.ok(labels.get('护盾 100').top > hud.bottom);
    assert.ok(labels.get('生命 100   ·   尸王 100%').leftLimit > labels.get('暂停').x + 55 * screen.viewScale);
    tap('暂停'); draw(); tap('继续行动'); draw();
    screen.battle.won = false;
    screen.battle.cause = '受到追兵撞击';
    screen.update(.05, 0); draw();
    assert.ok(labels.get('行动失败').bottom < labels.get('熔岩尸王 · 标准').top);
    tap('再试一次');
    assert.equal(screen.phase, 'fight');
  }
});
