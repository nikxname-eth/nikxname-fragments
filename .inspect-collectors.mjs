import { chromium } from 'playwright';

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

async function look(url, file) {
  await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForSelector('.ex-orbit-assist', { timeout: 20000 });
  const rows = await page.evaluate(() => {
    const nodes = [...document.querySelectorAll('.ex-orbit-assist > *')];
    return nodes.map((el) => {
      const r = el.getBoundingClientRect();
      return {
        cls: String(el.className),
        x: Math.round(r.x),
        y: Math.round(r.y),
        bottom: Math.round(r.bottom),
        w: Math.round(r.width),
        h: Math.round(r.height),
        text: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 70),
      };
    });
  });
  const overlaps = [];
  for (let i = 0; i < rows.length; i++) {
    for (let j = i + 1; j < rows.length; j++) {
      const a = rows[i];
      const b = rows[j];
      const x = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
      const y = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y));
      if (x > 1 && y > 1) overlaps.push([a.cls, b.cls, x, y]);
    }
  }
  console.log('\n' + url);
  console.log(JSON.stringify(rows, null, 2));
  console.log('overlaps', JSON.stringify(overlaps));
  const assist = await page.$('.ex-orbit-assist');
  await assist.screenshot({ path: file });
}

await look('http://localhost:3001/collectors?view=rings', '/tmp/collectors-assist-rings.png');
await look('http://localhost:3001/collectors?view=field', '/tmp/collectors-assist-field.png');
await browser.close();
