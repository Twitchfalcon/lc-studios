const { chromium } = require('C:/Users/luizc/.gemini/config/skills/luis-alcorta/node_modules/playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch();
  const d = __dirname;
  const url = f => 'file:///' + path.join(d, f).replace(/\\/g, '/');

  const p = await b.newPage({ viewport: { width: 1800, height: 1700 } });
  await p.goto(url('logo.html'));
  await p.waitForFunction(() => document.title === 'ready', null, { timeout: 20000 });
  await p.waitForTimeout(600);
  await p.locator('#a').screenshot({ path: path.join(d, 'fatosnalousa_logo_avatar_1024.png') });
  await p.locator('#w').screenshot({ path: path.join(d, 'fatosnalousa_logo_horizontal.png'), omitBackground: true });

  const q = await b.newPage({ viewport: { width: 2048, height: 1900 } });
  await q.goto(url('banner_thumb.html'));
  await q.waitForFunction(() => document.title === 'ready', null, { timeout: 20000 });
  await q.waitForTimeout(600);
  await q.locator('#b').screenshot({ path: path.join(d, 'youtube_banner_2048x1152.png') });
  await q.locator('#t').screenshot({ path: path.join(d, 'fatosnalousa_thumbnail_1280x720.png') });

  await b.close();
  console.log('done');
})();
