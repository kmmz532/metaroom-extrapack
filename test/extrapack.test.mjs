import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { resolvePluginGroup } from 'metaroom';

// 画面の部品が読み込むCSSは、Nodeでは空として扱う
registerHooks({ load: (url, context, next) => url.endsWith('.css') ? { format: 'module', source: '', shortCircuit: true } : next(url, context) });
const { aiCompanion, EXTRAPACK, extrapackLang, nightHotel, surprised, whichShoji } = await import('../src/index.js');

test('Extrapackは、PluginGroupとして依存関係を解決できる', () => {
  const plugins = [whichShoji({ entrance: {} }), nightHotel({}), surprised({}), aiCompanion()];
  const { ok, problems, pluginIds } = resolvePluginGroup(EXTRAPACK, plugins, { installedPluginIds: ['chat', 'multiplayer', 'portal', 'audio'] });
  assert.equal(ok, true, problems.join());
  assert.deepEqual(new Set(pluginIds), new Set(EXTRAPACK.plugins));
  assert.equal(EXTRAPACK.version, JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version);
});

test('日本語と英語の文言の項目が一致し、プラグイン間で重複しない', () => {
  for (const { ja_jp, en_us } of extrapackLang) assert.deepEqual(Object.keys(ja_jp).sort(), Object.keys(en_us).sort());
  const keys = extrapackLang.flatMap(({ ja_jp }) => Object.keys(ja_jp));
  assert.equal(new Set(keys).size, keys.length);
});
