// Metaroom Extrapack: 任意で導入する公式のPluginGroup。
//   await createPluginGroupManager(host).install(EXTRAPACK, [aiCompanion({ … }), surprised({ … }), nightHotel({ … }), whichShoji({ … })]);
// 1つだけ使う場合は、./plugins/<ID>/index.js を読み込み、host.use() に渡す。
// ゲームの見た目は、使うアプリが ./plugins/night-hotel/style.css・fonts.css と ./plugins/which-shoji/style.css を読み込む。
import aiCompanion, { lang as aiCompanionLang } from './plugins/ai-companion/index.js';
import nightHotel, { lang as nightHotelLang } from './plugins/night-hotel/index.js';
import surprised, { lang as surprisedLang } from './plugins/surprised/index.js';
import whichShoji, { lang as whichShojiLang } from './plugins/which-shoji/index.js';

export const EXTRAPACK = {
  id: 'metaroom-extrapack',
  version: '0.1.0',
  plugins: ['ai-companion', 'surprised', 'night-hotel', 'which-shoji']
};
// createMetaroom の lang に渡す
export const extrapackLang = [aiCompanionLang, surprisedLang, nightHotelLang, whichShojiLang];
export { aiCompanion, nightHotel, surprised, whichShoji };
