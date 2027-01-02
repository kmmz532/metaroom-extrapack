# Metaroom Extrapack

[Metaroom](https://github.com/kmmz532/metaroom) に任意で導入する、公式の[PluginGroup](https://github.com/kmmz532/metaroom/blob/main/docs/plugin-api.md)である。Metaroomのsampleと[nighthotel](https://github.com/kmmz532/nighthotel)が、Gitのサブモジュールとして使用する。

| プラグイン | 内容 |
| --- | --- |
| [`ai-companion`](src/plugins/ai-companion/README.md) | AIの仲間 MetAI。会話、移動、表情、ゲームへの参加 |
| `surprised` | 驚きの表情 |
| [`night-hotel`](src/plugins/night-hotel/README.md) | 探索ホラーゲーム Night Hotel |
| `which-shoji`（[部屋](src/rooms/which-shoji/README.md)） | 和風旅館のゲーム Which Shoji |

`src/rooms/` に部屋の形状、`src/rooms/shared/` に共通の質感・照明・扉の寸法を置く。

## 依存の方向

`metaroom` ← `metaroom-extrapack` ← アプリ（sample、nighthotel）の一方向とする。アプリ固有のロビーや庭園は参照せず、入口の位置や保存先の名前は引数で受け取る。複数のアプリで使用するプラグインだけを置く。

## 使用方法

```sh
git submodule add https://github.com/kmmz532/metaroom-extrapack.git extrapack
```

```js
import { createPluginGroupManager } from 'metaroom';
import { aiCompanion, EXTRAPACK, extrapackLang, nightHotel, surprised, whichShoji } from './extrapack/src/index.js';

const app = createMetaroom({ lang: extrapackLang });
// chat・multiplayer・audio・portalとplayerを登録した後に導入する
await createPluginGroupManager(app.host).install(EXTRAPACK, [
  aiCompanion({ avatars }), surprised({ player }), nightHotel({ roomGroup, entrance, returnPosition }), whichShoji({ entrance })
]);
```

MetAIの会話機能をViteなどでビルドする場合は、`https://esm.sh/@huggingface/transformers@…` を、導入済みの `@huggingface/transformers` に置き換えられる。

## 開発

Node.js 22.15.0以上を使用する。テストで利用するNode.jsの`module.registerHooks()`に対応したバージョンが必要になる。

サブモジュールのフォルダーで変更し、このリポジトリへpushした後、使用する側で参照先のコミットを更新する。

```sh
npm ci
npm run lint
npm test
```

使用する側のフォルダー内では `npm ci` を実行しない。`three` などが二重に読み込まれるためである。Metaroomのsampleでは `npm test` が、Extrapackのテストも実行する。
