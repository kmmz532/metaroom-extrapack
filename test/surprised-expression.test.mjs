import test from 'node:test';
import assert from 'node:assert/strict';
import { surpriseMode, surpriseWeights } from '../src/plugins/surprised/face.js';
import surprised from '../src/plugins/surprised/index.js';
import { createPluginHost, menuItems } from 'metaroom';
import { registerPlayerMenu } from 'metaroom/player/player-menu.js';
import {
  collectExpressions,
  CUSTOM_EXPRESSION,
  getActiveExpression,
  getLocalExpressionInput,
  setCustomExpression
} from '@metaroom/avatar/avatar-expression-state.js';

const translate = (key) => ({
  'surprised.label': '驚き',
  'surprised.unavailable': '驚き（このアバターでは非対応）'
}[key] ?? key.split('.').at(-1));

const knownParts = new Set([
  'aa', 'ih', 'ou', 'ee', 'oh', 'blink', 'blink_l', 'blink_r',
  'joy', 'angry', 'sorrow', 'fun',
  'eyeSmile', 'eyeAngry', 'eyeJito', 'eyeWide',
  'browUp', 'browDown', 'browSad', 'browAngry',
  'mouthSmile', 'mouthGrin', 'mouthFrown', 'mouthTriangle',
  'cheekPuff', 'blush', 'pale', 'sweat'
]);

function createExpressionMenu(expressionNames) {
  collectExpressions({}, {
    expressionManager: {
      getExpression: (name) => expressionNames.has(name) ? {} : null
    }
  });
  setCustomExpression({});

  const host = createPluginHost({
    t: translate,
    input: { controls: { run() {} } }
  });
  const player = { controller: { eyes: { time: 0 } } };
  host.use(surprised({ player }));
  const disposePlayerMenu = registerPlayerMenu({
    host,
    t: translate,
    avatar: {
      heightScale: 1,
      baseHeight: 1.56,
      defaultIds: [],
      defaultName: (id) => id,
      choice: 'legacy',
      availableParts: () => [],
      setHeightScale() {},
      reset() {},
      pickFiles() {},
      togglePart() {}
    },
    movement: { SPEED_LEVELS: [], state: { speedLevel: 0 }, setSpeedLevel() {} },
    view: { state: { mode: 'third' }, setMode() {} },
    photo: { toggle() {} },
    facePreview: { state: { enabled: false }, toggle() {} },
    emote: { id: null },
    emotes: () => null,
    playEmote() {},
    armControl: null,
    sitState: { active: false },
    sitting: { standUp() {}, sitOnFloor() {} },
    keyboardLock: { state: { locked: false } },
    toggleFullscreen() {}
  });
  const expressionItem = menuItems(host.menu, 'root').find((item) => item.label === 'expression');
  return {
    host,
    disposePlayerMenu,
    expressionItem
  };
}

function resetExpressionState() {
  collectExpressions(null, null);
  setCustomExpression({});
}

test('驚き顔は目を見開き、困り眉にして、開いた口を震わせる', () => {
  const parts = new Set(['eyeWide', 'browUp', 'browSad', 'mouthO', 'mouthFrown']);
  const [a, b] = [0, 0.13].map((time) => surpriseWeights(parts, time));
  assert.equal(a.eyeWide, 1);
  assert.equal(a.browSad, 1);
  assert.equal('browUp' in a, false); // 上げた眉を混ぜると、困り眉の形が打ち消される
  assert.ok(a.mouthO > 0 && Math.abs(a.mouthO + a.mouthFrown - 1) < 1e-9);
  assert.notEqual(a.mouthO, b.mouthO);
  assert.deepEqual(surpriseWeights(new Set(['browUp'])), { browUp: 1 });
});

test('mouthO がないモデルでは mouthOpen を使う', () => {
  assert.ok(surpriseWeights(new Set(['mouthOpen'])).mouthOpen > 0);
});

test('口を動かせるなら合成し、なければ標準の驚き、それもなければ目と眉だけで合成する', () => {
  assert.equal(surpriseMode(new Set(['eyeWide', 'mouthO']), true), 'custom');
  assert.equal(surpriseMode(new Set(['mouthOpen']), false), 'custom');
  assert.equal(surpriseMode(new Set(['browSad']), true), 'native');
  assert.equal(surpriseMode(new Set(['browSad']), false), 'custom');
  assert.equal(surpriseMode(new Set(['mouthFrown']), false), null);
});

test('pixel・voxel相当のVRM表情を読み込み、実際のCore表情メニューに驚きを出す', () => {
  const menu = createExpressionMenu(knownParts);
  try {
    assert.ok(menu.expressionItem);
    assert.equal(menu.expressionItem.visible(), true);
    const item = menu.expressionItem.children().find((candidate) => candidate.label === '驚き');
    assert.ok(item, 'Coreの表情メニュー内に驚きが登録される');
    assert.equal(item.disabled, false);
    item.run();
    assert.equal(getActiveExpression(), CUSTOM_EXPRESSION);
    const { face } = getLocalExpressionInput();
    assert.equal(face.eyeWide, 1);
    assert.equal(face.browSad, 1);
    assert.equal(face.browUp ?? 0, 0);
    assert.ok(face.mouthO > 0);
    menu.host.hooks.emit('player:update', 0.13);
    assert.notEqual(getLocalExpressionInput().face.mouthO, face.mouthO);
    item.run();
    assert.equal(getActiveExpression(), null);
  } finally {
    menu.disposePlayerMenu();
    menu.host.dispose();
    resetExpressionState();
  }
});

test('表情モーフがないアバターでも項目を隠さず非対応と表示する', () => {
  const menu = createExpressionMenu(new Set());
  try {
    assert.ok(menu.expressionItem);
    assert.equal(menu.expressionItem.visible(), true);
    const item = menu.expressionItem.children().find((candidate) =>
      candidate.label === '驚き（このアバターでは非対応）'
    );
    assert.ok(item);
    assert.equal(item.disabled, true);
  } finally {
    menu.disposePlayerMenu();
    menu.host.dispose();
    resetExpressionState();
  }
});

test('標準の驚きを持つアバターでも項目は1つで、口を動かせるなら合成の表情を使う', () => {
  for (const [parts, active] of [[[...knownParts, 'surprised'], CUSTOM_EXPRESSION], [['surprised'], 'surprised']]) {
    const menu = createExpressionMenu(new Set(parts));
    try {
      const items = menu.expressionItem.children().filter(({ id, label }) => id === 'surprised' || label === '驚き');
      assert.equal(items.length, 1);
      items[0].run();
      assert.equal(getActiveExpression(), active);
      items[0].run();
      assert.equal(getActiveExpression(), null);
    } finally {
      menu.disposePlayerMenu();
      menu.host.dispose();
      resetExpressionState();
    }
  }
});

test('低モーションの設定では、口の震えを小さくする', () => {
  const swing = (reduced) => {
    const values = Array.from({ length: 60 }, (_, i) => surpriseWeights(new Set(['mouthO']), i / 30, reduced).mouthO);
    return Math.max(...values) - Math.min(...values);
  };
  assert.ok(swing(true) > 0);
  assert.ok(swing(true) < swing(false) / 2);
});
