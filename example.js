'use strict';
// An invented figure: no real blot. The grey values are calculated here, so that the tests can use them too.
const Example = (() => {
  const random = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  // light: light bands on black. gain > 1 overexposes: values beyond the end are cut off, as a camera does.
  function blot({ w, h, bands, back = 0.12, noise = 0.02, light = false, gain = 1, seed = 1, offset = 0, frame = 0 }) {
    const rnd = random(seed), v = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = back * (1 + 0.25 * Math.sin(x / w * 2 + y / h));
      for (const b of bands) {
        const dy = (y - b.y - 0.02 * b.w * ((x - b.x) / b.w * 2) ** 2) / (b.h / 3.33);
        if (Math.abs(dy) < 4) s += b.a / (1 + Math.exp((Math.abs(x - b.x) - b.w / 2) / (0.05 * b.w))) * Math.exp(-dy * dy / 2);
      }
      s = s * gain - offset + (rnd() + rnd() + rnd() - 1.5) * 2 * noise;
      if (Math.min(x, y, w - 1 - x, h - 1 - y) < frame) s = light ? 0 : 1;
      s = Math.round(255 * Math.min(1, Math.max(0, s)));
      v[y * w + x] = light ? s : 255 - s;
    }
    return { w, h, v };
  }
  const lanes = (n, w, from = 0) => Array.from({ length: n }, (_, i) => from + (i + 0.5) * (w - from) / n);
  const row = (xs, y, h, w, a) => xs.map((x, i) => ({ x, y, h, w, a: a[i] }));
  const ladder = (x, ys, w, a = 0.35) => ys.map((y) => ({ x, y, h: 12, w, a }));

  function figure() {
    const one = lanes(6, 620, 90), two = lanes(6, 480), gel = lanes(7, 620), four = lanes(5, 480);
    const kda = [55, 130, 215, 320, 440, 520], bp = [70, 125, 190, 270, 350];
    const pictures = [
      { x: 230, y: 250, ...blot({ w: 620, h: 580, seed: 3, bands: [...ladder(45, kda, 46), ...row(one, 300, 20, 62, [0.7, 0.62, 0.5, 0.36, 0.24, 0.15]), ...row(one, 170, 12, 58, [0.09, 0.1, 0.08, 0.1, 0.09, 0.08])] }) },
      { x: 1180, y: 250, ...blot({ w: 480, h: 58, seed: 5, gain: 1.7, bands: row(two, 29, 26, 64, [0.8, 0.82, 0.78, 0.8, 0.84, 0.8]) }) },
      { x: 230, y: 1010, ...blot({ w: 620, h: 420, seed: 7, light: true, back: 0.14, bands: [...ladder(gel[0], bp, 56, 0.5), ...row(gel.slice(1), 230, 15, 58, [0.6, 0.64, 0, 0.55, 0.6, 0.58]), ...row(gel.slice(1), 385, 14, 50, [0.1, 0.1, 0.16, 0.12, 0.1, 0.1])] }) },
      { x: 1180, y: 1010, ...blot({ w: 480, h: 230, seed: 9, offset: 0.22, noise: 0.012, frame: 3, bands: row(four, 115, 16, 70, [0.75, 0.3, 0.7, 0.45, 0.8]) }) },
    ];
    const text = (s, x, y, align = 'left', size = 30, bold = false) => ({ s, x, y, align, size, bold });
    const over = (p, xs, names, at) => names.map((s, i) => text(s, p.x + xs[i], at, 'center', 28));
    const [a, b, c, d] = pictures;
    return {
      w: 1890, h: 1540, pictures,
      texts: [
        text('A', 60, 90, 'left', 48, true), text('B', 1010, 90, 'left', 48, true), text('C', 60, 930, 'left', 48, true), text('D', 1010, 930, 'left', 48, true),
        ...over(a, [45, ...one], ['M', '0', '5', '10', '20', '40', '80'], 225), text('µM', a.x - 30, 225, 'right', 28),
        ...kda.map((y, i) => text(['180', '115', '80', '50', '30', '25'][i] + ' –', a.x - 8, a.y + y + 10, 'right')), text('kDa', 60, 225, 'left', 28),
        text('GFP-X', a.x + a.w + 14, a.y + 310),
        ...over(b, two, ['0', '5', '10', '20', '40', '80'], 225), text('42 –', b.x - 8, b.y + 39, 'right'), text('Actine', b.x + b.w + 14, b.y + 39),
        ...bp.map((y, i) => text(['1000', '700', '500', '300', '100'][i] + ' –', c.x - 8, c.y + y + 10, 'right')), text('342 bp', c.x + c.w + 14, c.y + 240),
      ],
    };
  }
  return { blot, row, lanes, figure };
})();
globalThis.Example = Example;
