const path = require('path');
const { chromium } = require('../../node_modules/playwright-core');
(async () => {
  const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const file = 'file://' + path.resolve(__dirname, 'concept.html');
  for (const name of ['dashboard', 'environments', 'studio', 'newtab']) {
    await page.goto(file + '#' + name, { waitUntil: 'load' });
    await page.waitForTimeout(350);
    const active = await page.evaluate(() => document.querySelector('.screen.active')?.id);
    if (active !== name) continue;
    await page.screenshot({ path: path.resolve(__dirname, name + '.png'), clip: { x: 0, y: 0, width: 1440, height: 900 } });
    console.log('rendered', name, active);
  }
  await browser.close();
})();
