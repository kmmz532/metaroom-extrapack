// 「驚き」は、目を見開き、困り眉にして、開いた口を震わせる。
// 口の部品があるアバターでは、口を動かせる合成の表情を使い、なければアバターが持つ標準の驚きを使う
import { scaredBrows } from 'metaroom/avatar/scared-brows.js';
import { scaredMouth } from 'metaroom/avatar/scared-mouth.js';

export function surpriseWeights(parts, time = 0, reduced = false) {
  const has = (id) => parts.has(id);
  return {
    ...(has('eyeWide') && { eyeWide: 1 }),
    ...scaredBrows({ lift: 1, has }),
    ...scaredMouth({ open: 0.72, time, tremble: reduced ? 0.3 : 1, has })
  };
}

export function surpriseMode(parts, native) {
  if (parts.has('mouthO') || parts.has('mouthOpen')) return 'custom';
  if (native) return 'native';
  return ['eyeWide', 'browUp', 'browSad'].some((id) => parts.has(id)) ? 'custom' : null;
}
