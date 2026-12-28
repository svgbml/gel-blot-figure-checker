// node --test    (only invented data)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const TOOL = require('./tool.js');
for (const f of ['kit-text', 'kit', 'tiff', 'calc', 'example', 'text']) require(`./${f}.js`);
const read = (f) => fs.readFileSync(`${__dirname}/${f}`, 'utf8');

// ---------- the checks, on invented pictures ----------
const { blot, row, lanes } = Example;
const image = (p) => ({ w: p.w, h: p.h, v: p.v, max: 255, step: 1 });
const strip = (h, extra = {}, a = [0.7, 0.6, 0.5, 0.4]) => image(blot({ w: 400, h, seed: 11, bands: row(lanes(4, 400), h / 2, 20, 60, a), ...extra }));
const whole = (img) => ({ x: 0, y: 0, w: img.w, h: img.h });
// The example with every letter drawn as a small block, because there is no canvas here.
function page(change = (f) => f) {
  const f = change(Example.figure()), v = new Float32Array(f.w * f.h).fill(255);
  for (const p of f.pictures) for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) v[(p.y + y) * f.w + p.x + x] = p.v[y * p.w + x];
  for (const s of f.texts) {
    const cw = Math.round(0.5 * s.size), width = cw * s.s.length, x0 = Math.round(s.x - (s.align === 'right' ? width : s.align === 'center' ? width / 2 : 0));
    [...s.s].forEach((c, i) => { if (c !== ' ') for (let y = Math.round(s.y - 0.7 * s.size); y < s.y; y++) for (let x = 0; x < cw - 3; x++) v[y * f.w + x0 + i * cw + x] = 20; });
  }
  return { img: { w: f.w, h: f.h, v, max: 255, step: 1 }, f };
}
function check({ img }) {
  const panels = Check.panels(img), labels = Check.labels(img, panels);
  return panels.map((p, i) => Object.fromEntries(Check.panel(img, i, Check.bands(img, p), labels[i]).map((x) => [x.kind, x.key])));
}

test('finds the pictures in a figure, to the pixel', () => {
  const { img, f } = page();
  assert.deepEqual(Check.panels(img), f.pictures.map(({ x, y, w, h }) => ({ x, y, w, h })));
});
test('a bare photo is one panel', () => {
  const img = strip(300);
  assert.deepEqual(Check.panels(img), [whole(img)]);
});
test('the example gives the findings it was made for', () => {
  const [a, b, c, d] = check(page());
  assert.deepEqual(a, { crop: 'cropOk', clip: 'clipOk', back: 'backOk', size: 'sizeOk', lane: 'laneOk', name: 'nameOk' });
  assert.deepEqual(b, { crop: 'cropTight', clip: 'clipBad', back: 'backOk', size: 'sizeOne', lane: 'laneOk', name: 'nameOk' });
  assert.deepEqual(c, { crop: 'cropOk', clip: 'clipOk', back: 'backOk', size: 'sizeOk', lane: 'laneNone', name: 'nameOk' });
  assert.deepEqual(d, { crop: 'cropOk', clip: 'clipOk', back: 'backWhite', size: 'sizeNone', lane: 'laneNone' });
});
test('counts bands, dark and light', () => {
  for (const light of [false, true]) {
    const img = strip(300, { light }), found = Check.bands(img, whole(img));
    assert.equal(found.dark, !light);
    assert.equal(found.bands.length, 4);
    assert.equal(found.rows.length, 1);
  }
});
test('measures the space in band heights', () => {
  // A band of height 20 in the middle: (h / 2 - 10) / 20 band heights on each side.
  for (const [h, want] of [[60, 1], [140, 3], [260, 6], [400, 9.5]]) {
    const img = strip(h), s = Check.space(Check.bands(img, whole(img)));
    for (const side of [s.above, s.below]) assert.ok(Math.abs(side - want) < 0.12 * want + 0.25, `${h}: ${side}, expected ${want}`);
  }
});
test('sees a band that runs off the edge', () => {
  const img = image(blot({ w: 400, h: 200, bands: row(lanes(4, 400), 2, 20, 60, [0.7, 0.6, 0.5, 0.4]) })), found = Check.bands(img, whole(img));
  assert.ok(found.bands.length && found.bands.every((b) => b.cut.includes('top')));
});
test('saturation: only bands beyond the end of the scale', () => {
  const share = (o) => { const img = strip(260, o, [0.8, 0.6, 0.4, 0.2]); return Check.bands(img, whole(img)).bands.sort((p, q) => p.x - q.x).map((b) => !!b.clipped); };
  assert.deepEqual(share({ gain: 1 }), [false, false, false, false]);
  assert.deepEqual(share({ gain: 1.6 }), [true, true, false, false]);
  assert.deepEqual(share({ gain: 1.6, light: true }), [true, true, false, false]);
});
test('saturation is still seen after the picture was made lighter, and in 16 bit', () => {
  const img = strip(260, { gain: 1.8 });
  const lighter = { ...img, v: img.v.map((x) => Math.round(60 + 0.7 * x)) }, deep = { ...img, v: img.v.map((x) => x * 16), max: 65535 };
  for (const i of [lighter, deep]) assert.ok(Check.bands(i, whole(i)).bands.some((b) => b.clipped));
});
test('a picture without bands, and a drawn frame', () => {
  const empty = image(blot({ w: 400, h: 200, bands: [] }));
  assert.equal(Check.bands(empty, whole(empty)).bands.length, 0);
  const img = strip(260);
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) if (Math.min(x, y, img.w - 1 - x, img.h - 1 - y) < 3) img.v[y * img.w + x] = 0;
  const found = Check.bands(img, whole(img));
  assert.equal(found.bands.length, 4);
  assert.ok(found.bands.every((b) => !b.cut.length && !b.clipped));
});
test('strips under each other share lane names, pictures side by side share sizes', () => {
  const p = (x, y) => ({ x, y, ...blot({ w: 400, h: 200, bands: row(lanes(4, 400), 100, 14, 60, [0.6, 0.6, 0.6, 0.6]) }) });
  const text = (s, x, y) => ({ s, x, y, align: 'center', size: 30 });
  const { img } = page(() => ({ w: 1300, h: 700, pictures: [p(200, 100), p(200, 320), p(700, 320)], texts: [...lanes(4, 400).map((x, i) => text(String(i), 200 + x, 90)), text('55', 160, 370), text('35', 160, 480)] }));
  const l = Check.labels(img, Check.panels(img));
  assert.deepEqual(l.map((x) => [x.lanes, x.from, x.sizes, x.sideFrom]), [[true, null, 0, null], [true, 0, 2, null], [false, null, 2, 1]]);
});
test('strips in one frame are taken apart', () => {
  const p = blot({ w: 400, h: 203, bands: [40, 160].flatMap((y) => row(lanes(4, 400), y, 14, 60, [0.6, 0.5, 0.6, 0.4])), frame: 3 });
  for (let y = 100; y < 103; y++) p.v.fill(0, y * 400, y * 400 + 400);
  const { img } = page(() => ({ w: 800, h: 500, pictures: [{ x: 200, y: 100, ...p }], texts: [] }));
  assert.deepEqual(Check.panels(img), [{ x: 200, y: 103, w: 400, h: 97 }, { x: 200, y: 203, w: 400, h: 97 }]);
});
test('a picture with several colours or a line of text is not a gel, a blue gel is', () => {
  const paint = (f) => { const d = new Uint8ClampedArray(400 * 300 * 4).fill(255); for (let y = 100; y < 200; y++) for (let x = 100; x < 300; x++) d.set(f(x, y), (y * 400 + x) * 4); return Check.gray({ w: 400, h: 300, channels: 4, data: d }); };
  const none = (img) => Check.panels(img).length === 0;
  assert.ok(none(paint((x, y) => (x + y) % 3 ? [220, 40, 40, 255] : [30, 160, 60, 255])));
  assert.ok(none(paint((x) => (x % 8 < 4 ? [20, 20, 20, 255] : [255, 255, 255, 255]))));
  assert.ok(!none(paint((x, y) => (y % 40 < 8 ? [40, 60, 170, 255] : [170, 190, 235, 255]))));
});
test('resolution at the printed width', () => {
  assert.equal(Check.file({ w: 1890 }, 160, false)[0].key, 'dpiOk');
  assert.deepEqual(Check.file({ w: 945 }, 160, true).map((f) => f.key), ['dpiLow', 'jpeg']);
  assert.equal(Check.file({ w: 945 }, 160, false)[0].vars.need, 1890);
});
test('every finding has a text and the reader opens TIFF', async () => {
  for (const [, k] of read('calc.js').matchAll(/'((?:crop|clip|back|size|lane|name|dpi)[A-Z]\w+|noBands|jpeg)'/g)) assert.ok(k in TEXT.nl, k);
  const rgba = new Uint8ClampedArray(4 * 4 * 4).fill(200), file = Tiff.open(Tiff.write(rgba, 4, 4, 300)), img = Check.gray(await Tiff.read(file, 0));
  assert.equal(Math.round(img.v[5]), 200);
});

// ---------- the same in every tool: keep these ----------

test('tables: separators, quotes and numbers', () => {
  assert.deepEqual(Kit.parseCsv('\uFEFFa;b\r\n"x;1";"say ""hi"""\r\n\r\n'), [['a', 'b'], ['x;1', 'say "hi"']]);
  assert.deepEqual(Kit.parseCsv('a,b\n1,\n'), [['a', 'b'], ['1', '']]);
  assert.deepEqual(['12,4', '1.234,5', '1,234.5', '1.234.567', '-0.5', '1e-3', 'A1', '', '1,2,3'].map(Kit.number), [12.4, 1234.5, 1234.5, 1234567, -0.5, 0.001, null, null, null]);
  assert.equal(Kit.toCsv([['a;b', 1.5, '=1+1', '-3', null]], 'nl'), `\uFEFF"a;b";1,5;'=1+1;-3;\r\n`);
  assert.ok(Kit.isNewer('1.10.0', '1.9.3') && !Kit.isNewer('1.0.0', '1.0.0') && !Kit.isNewer('0.9.9', '1.0.0'));
});

test('Dutch and English have the same texts, and every text that is used exists', () => {
  const gaps = (s) => [...JSON.stringify(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  for (const T of [TEXT, KIT_TEXT]) {
    assert.deepEqual(Object.keys(T.nl).sort(), Object.keys(T.en).sort());
    for (const k of Object.keys(T.nl)) {
      assert.deepEqual(gaps(T.nl[k]), gaps(T.en[k]), k);
      assert.equal(Array.isArray(T.nl[k]) && T.nl[k].length, Array.isArray(T.en[k]) && T.en[k].length, k);
    }
  }
  const source = read('index.html') + read('app.js') + read('kit.js');
  for (const [, k] of source.matchAll(/(?:data-t="|\bt\(')(\w+)["']/g)) if (!k.endsWith('_')) assert.ok(k in TEXT.nl || k in KIT_TEXT.nl, k);
});

test('every element that the code asks for is on the page', () => {
  const html = read('index.html');
  for (const [, id] of (read('app.js') + read('kit.js')).matchAll(/\$\('([\w-]+)'\)/g)) assert.ok(html.includes(`id="${id}"`), id);
});

test('the build is one file that loads nothing from elsewhere', () => {
  execFileSync(process.execPath, [`${__dirname}/build.js`]);
  const html = read(`dist/${TOOL.file}`);
  assert.match(html, /Content-Security-Policy" content="default-src 'none'/);
  assert.doesNotMatch(html, /<script[^>]+src=|<link[^>]+href="(?!data:)|@import/);
});
