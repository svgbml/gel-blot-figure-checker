// node look-use.js    (needs Playwright, which is not part of the tool)
// Uses the program like a person: draws, moves and removes panels, picks another band, opens a 16-bit TIFF and saves the results.
const { chromium } = require('playwright');
const assert = require('node:assert');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const TOOL = require('./tool.js');
for (const f of ['kit', 'calc', 'example']) require(`./${f}.js`);
const out = `${__dirname}/shots/`;

function tiff16({ w, h, v }) { // an uncompressed 16-bit grey file, 257 steps per grey value
  const b = Buffer.alloc(8 + 2 + 9 * 12 + 4 + w * h * 2), head = 8 + 2 + 9 * 12 + 4;
  b.write('II'); b.writeUInt16LE(42, 2); b.writeUInt32LE(8, 4); b.writeUInt16LE(9, 8);
  [[256, w], [257, h], [258, 16], [259, 1], [262, 1], [273, head], [277, 1], [278, h], [279, w * h * 2]].forEach(([id, value], i) => { const p = 10 + i * 12; b.writeUInt16LE(id, p); b.writeUInt16LE(4, p + 2); b.writeUInt32LE(1, p + 4); b.writeUInt32LE(value, p + 8); });
  v.forEach((x, i) => b.writeUInt16LE(x * 257, head + i * 2));
  return b;
}
(async () => {
  execFileSync(process.execPath, [`${__dirname}/build.js`]);
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch(), page = await (await browser.newContext({ locale: 'nl-NL', viewport: { width: 1280, height: 800 } })).newPage(), errors = [];
  page.setDefaultTimeout(5000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route(/^https?:/, (r) => r.abort());
  await page.goto(`file://${__dirname}/dist/${TOOL.file}`);
  await page.click('#example');
  const heads = () => page.locator('#panels .note').count(), at = async (x, y) => { const r = await page.locator('#marks').boundingBox(); return [r.x + x / 1890 * r.width, r.y + y / 1540 * r.height]; };
  const drag = async (a, b) => { await page.mouse.move(...a); await page.mouse.down(); await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); await page.mouse.move(...b); await page.mouse.up(); };
  const crop = (n) => page.locator('#panels .note').nth(n).locator('li').filter({ hasText: 'Uitsnede.' }).innerText();
  assert.equal(await heads(), 4);

  // Another band: the space is measured from there.
  const before = await crop(0);
  await page.mouse.click(...await at(230 + 45, 250 + 520));
  assert.notEqual(await crop(0), before);
  // A corner: a tighter box gives less space.
  await page.mouse.click(...await at(700, 700));
  await page.mouse.click(...await at(230 + 180, 250 + 300));
  await drag(await at(850, 830), await at(850, 600));
  assert.match(await crop(0), /onder (1,\d|2|2,1) bandhoogtes/);
  await page.screenshot({ path: out + 'use-corner.png' });
  // Remove and draw again.
  await page.getByRole('button', { name: 'Paneel 4 weghalen' }).click();
  assert.equal(await heads(), 3);
  await page.click('#draw');
  await drag(await at(1175, 1005), await at(1665, 1245));
  assert.equal(await heads(), 4);
  assert.match(await crop(3), /In orde|Boven 7|Boven 6/);
  // Accept a finding: one remark less.
  const count = async () => parseInt(await page.textContent('#verdict'), 10), n = await count();
  await page.locator('#panels li.bad input').first().click();
  assert.equal(await count(), n - 1);
  // Saved results.
  const save = async (id) => { const [d] = await Promise.all([page.waitForEvent('download'), page.click(id)]); const p = out + d.suggestedFilename(); await d.saveAs(p); return p; };
  const text = fs.readFileSync(await save('#saveReport'), 'utf8');
  assert.match(text, /Akkoord:/); assert.match(text, /Paneel 4/);
  const png = fs.readFileSync(await save('#savePicture'));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1890, 1540]);

  // A bare 16-bit photo, overexposed.
  const { blot, row, lanes } = Example;
  const photo = blot({ w: 500, h: 320, seed: 2, light: true, gain: 1.7, bands: row(lanes(5, 500), 160, 18, 60, [0.8, 0.7, 0.3, 0.2, 0.8]) });
  await page.setInputFiles('#files', { name: 'gel.tif', mimeType: 'image/tiff', buffer: tiff16(photo) });
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('gel.tif is geopend'));
  assert.equal(await heads(), 1);
  assert.match(await page.textContent('#panels'), /Verzadigde banden: 3 van 5/);
  await page.screenshot({ path: out + 'use-tiff.png' });
  await page.setInputFiles('#files', { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('x') });
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('notes.txt is geen'));
  // Paste an empty white image: nothing found, then the whole image.
  await page.evaluate(async () => {
    const c = Object.assign(document.createElement('canvas'), { width: 300, height: 200 }), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 300, 200);
    const d = new DataTransfer(); d.items.add(new File([await new Promise((r) => c.toBlob(r))], 'plak.png', { type: 'image/png' }));
    dispatchEvent(new ClipboardEvent('paste', { clipboardData: d }));
  });
  await page.waitForFunction(() => document.querySelector('#verdict').textContent.includes('Geen gel'));
  await page.click('#whole');
  assert.equal(await heads(), 1);
  assert.deepEqual(errors, []);
  await browser.close();
  console.log('Everything worked.');
})().catch((e) => { console.error(e); process.exit(1); });
