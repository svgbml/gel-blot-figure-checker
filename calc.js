'use strict';
// Finds the gel and blot images in a figure, the bands in them and the text around them, and checks those.
// Works on { w, h, v, max }: grey values as numbers, where max is white. No screen needed.
const LIMITS = { space: 6, tight: 2, dpi: 300, sizes: 2, clipped: 0.1, spike: 6, emptyBackground: 0.5 };

const Check = {
  // ---------- pictures ----------
  gray({ w, h, channels, data, bits, float }) { // from tiff.js, or RGBA from the browser (channels 4, on white)
    const v = new Float32Array(w * h);
    if (channels === 1) v.set(data);
    else for (let i = 0, p = 0; i < v.length; i++, p += channels) {
      const l = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
      v[i] = channels === 4 ? l * data[p + 3] / 255 + 255 - data[p + 3] : l;
    }
    let max = 2 ** (bits ?? 8) - 1, step = 1;
    if (float) { // no fixed white: use the range of the file
      let low = Infinity, high = -Infinity;
      for (const x of v) if (Number.isFinite(x)) { low = Math.min(low, x); high = Math.max(high, x); }
      for (let i = 0; i < v.length; i++) v[i] = Number.isFinite(v[i]) ? v[i] - low : 0;
      max = high - low || 1; step = 0;
    }
    return { w, h, v, max, step, colour: channels > 1 && !float ? { data, channels } : null };
  },
  percentile(list, p) { const s = Float32Array.from(list).sort(); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : 0; },

  // The figure has white paper around the pictures, or it is one bare photo.
  hasPaper({ w, h, v, max }) {
    let white = 0, n = 0;
    const see = (x, y) => { n++; if (v[y * w + x] >= 0.97 * max) white++; };
    for (let x = 0; x < w; x++) { see(x, 0); see(x, h - 1); }
    for (let y = 0; y < h; y++) { see(0, y); see(w - 1, y); }
    return white / n >= 0.6;
  },

  // Connected areas of a mask, as boxes with the list of pixels.
  areas(mask, w, h) {
    const seen = new Uint8Array(w * h), stack = [], out = [];
    for (let s = 0; s < mask.length; s++) {
      if (!mask[s] || seen[s]) continue;
      const px = [];
      let x0 = w, y0 = h, x1 = 0, y1 = 0;
      seen[s] = 1; stack.push(s);
      while (stack.length) {
        const i = stack.pop(), x = i % w, y = (i - x) / w;
        px.push(i);
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (let yy = Math.max(0, y - 1); yy <= Math.min(h - 1, y + 1); yy++) for (let xx = Math.max(0, x - 1); xx <= Math.min(w - 1, x + 1); xx++) {
          const j = yy * w + xx;
          if (mask[j] && !seen[j]) { seen[j] = 1; stack.push(j); }
        }
      }
      out.push({ x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, px });
    }
    return out;
  },

  // Boxes of the pictures in a figure. Without white paper around it, the whole image is one.
  panels(img) {
    if (!Check.hasPaper(img)) return [{ x: 0, y: 0, w: img.w, h: img.h }];
    const f = Math.max(1, Math.ceil(Math.max(img.w, img.h) / 2500)), W = Math.floor(img.w / f), H = Math.floor(img.h / f), mask = new Uint8Array(W * H);
    const paper = 0.97 * img.max;
    for (let y = 0; y < H * f; y++) for (let x = 0; x < W * f; x++) if (img.v[y * img.w + x] < paper) mask[Math.floor(y / f) * W + Math.floor(x / f)] = 1;
    const found = [];
    for (const a of Check.areas(mask, W, H)) {
      if (a.w < Math.max(24 / f, 0.05 * W) || a.h < Math.max(10 / f, 0.01 * H)) continue;
      // Size marks that touch the picture stick out of it: cut off rows and columns that are mostly paper.
      let x0 = a.x, x1 = a.x + a.w - 1, y0 = a.y, y1 = a.y + a.h - 1;
      for (let again = 0; again < 2; again++) {
        const cols = new Uint32Array(W), rows = new Uint32Array(H);
        for (const i of a.px) { const x = i % W, y = (i - x) / W; if (x >= x0 && x <= x1 && y >= y0 && y <= y1) { cols[x]++; rows[y]++; } }
        while (x0 < x1 && cols[x0] < 0.5 * (y1 - y0 + 1)) x0++;
        while (x1 > x0 && cols[x1] < 0.5 * (y1 - y0 + 1)) x1--;
        while (y0 < y1 && rows[y0] < 0.5 * (x1 - x0 + 1)) y0++;
        while (y1 > y0 && rows[y1] < 0.5 * (x1 - x0 + 1)) y1--;
      }
      const w = x1 - x0 + 1, h = y1 - y0 + 1;
      if (w < Math.max(24 / f, 0.05 * W) || h < Math.max(10 / f, 0.01 * H)) continue;
      const left = new Int32Array(H).fill(W), right = new Int32Array(H).fill(-1);
      for (const i of a.px) { const x = i % W, y = (i - x) / W; if (x >= x0 && x <= x1) { left[y] = Math.min(left[y], x); right[y] = Math.max(right[y], x); } }
      let filled = 0;
      for (let y = y0; y <= y1; y++) if (right[y] >= 0) filled += right[y] - left[y] + 1;
      if (filled < 0.9 * w * h) continue; // not a rectangle: a loose band, a drawing or large text
      // The inside may only be mostly paper if there is a frame around it; otherwise it is a line of text or a table.
      const rows = new Uint32Array(H), cols = new Uint32Array(W);
      let ink = 0;
      for (const i of a.px) { const x = i % W, y = (i - x) / W; if (x >= x0 && x <= x1 && y >= y0 && y <= y1) { ink++; rows[y]++; cols[x]++; } }
      const framed = Math.min(rows[y0], rows[y1]) > 0.9 * w && Math.min(cols[x0], cols[x1]) > 0.9 * h;
      if (ink < 0.75 * w * h && !framed) continue;
      const box = { x: x0 * f, y: y0 * f, w: w * f, h: h * f };
      const part = Check.sample(img, box);
      if (Check.percentile(part, 0.97) - Check.percentile(part, 0.03) <= 0.012 * img.max) continue; // an even block, such as a bar in a graph
      if (Check.manyColours(img, box)) continue; // a heat map, drawing or merged fluorescence picture
      found.push(...Check.strips(img, box));
    }
    const inside = (a, b) => a !== b && a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
    return Check.order(found.filter((a) => !found.some((b) => inside(a, b))));
  },
  // A gel can have one colour, such as Coomassie blue, but not several at once.
  manyColours({ w: W, colour }, { x, y, w, h }) {
    if (!colour) return false;
    const s = Math.max(1, Math.floor(Math.sqrt(w * h / 10000)));
    let n = 0, coloured = 0, a = 0, b = 0;
    for (let yy = y; yy < y + h; yy += s) for (let xx = x; xx < x + w; xx += s) {
      const p = (yy * W + xx) * colour.channels, r = colour.data[p], g = colour.data[p + 1], c = colour.data[p + 2], u = r - (g + c) / 2, v = 0.866 * (g - c), size = Math.hypot(u, v);
      n++;
      if (Math.max(r, g, c) - Math.min(r, g, c) > 50) { coloured++; a += u / size; b += v / size; }
    }
    return coloured > 0.08 * n && Math.hypot(a, b) / coloured < 0.85; // 1 = all the same hue
  },
  sample(img, { x, y, w, h }) {
    const s = Math.max(1, Math.floor(Math.sqrt(w * h / 20000))), out = [];
    for (let yy = y; yy < y + h; yy += s) for (let xx = x; xx < x + w; xx += s) out.push(img.v[yy * img.w + xx]);
    return out;
  },
  order(boxes) { // reading order: rows from top to bottom, each from left to right
    const rows = [];
    for (const b of [...boxes].sort((a, c) => a.y - c.y)) {
      const row = rows.find((r) => b.y < r[0].y + 0.5 * r[0].h);
      if (row) row.push(b); else rows.push([b]);
    }
    return rows.flatMap((r) => r.sort((a, b) => a.x - b.x));
  },

  // Strips that share one frame are cut apart at the lines between them.
  strips(img, { x, y, w, h }) {
    const middle = Check.percentile(Check.sample(img, { x, y, w, h }), 0.5), out = [];
    const isLine = (yy) => {
      const row = img.v.subarray(yy * img.w + x, yy * img.w + x + w), mean = row.reduce((a, b) => a + b, 0) / w;
      return Math.abs(mean - middle) > 0.2 * img.max && row.reduce((n, v) => n + (Math.abs(v - mean) < 0.12 * img.max ? 1 : 0), 0) > 0.96 * w;
    };
    let from = null;
    for (let yy = y; yy <= y + h; yy++) {
      const line = yy === y + h || isLine(yy);
      if (!line && from === null) from = yy;
      if (line && from !== null) { if (yy - from >= Math.max(8, 0.01 * img.h)) out.push({ x, y: from, w, h: yy - from }); from = null; }
    }
    return out.length > 1 ? out : [{ x, y, w, h }];
  },
  // The box without a drawn frame around it.
  inner(img, box) {
    let { x, y, w, h } = box;
    const middle = Check.percentile(Check.sample(img, box), 0.5), most = Math.max(2, Math.min(12, Math.round(0.08 * Math.min(w, h))));
    const line = (n, at) => { // almost one even colour that differs clearly from the picture
      let sum = 0;
      for (let i = 0; i < n; i++) sum += at(i);
      const mean = sum / n;
      let same = 0;
      for (let i = 0; i < n; i++) if (Math.abs(at(i) - mean) < 0.08 * img.max) same++;
      return same > 0.95 * n && Math.abs(mean - middle) > 0.2 * img.max;
    };
    const at = (xx, yy) => img.v[yy * img.w + xx];
    const cut = (test, step) => { let last = 0; for (let k = 0; k < most; k++) if (test(k)) last = k + 1; if (last) step(last + 1); };
    cut((k) => line(w, (i) => at(x + i, y + k)), (n) => { y += n; h -= n; });
    cut((k) => line(w, (i) => at(x + i, y + h - 1 - k)), (n) => { h -= n; });
    cut((k) => line(h, (i) => at(x + k, y + i)), (n) => { x += n; w -= n; });
    cut((k) => line(h, (i) => at(x + w - 1 - k, y + i)), (n) => { w -= n; });
    return w > 8 && h > 4 ? { x, y, w, h } : { ...box };
  },

  // ---------- bands ----------
  // Lowest or highest value in a window around each point of a line.
  slide(a, half, high) {
    const n = a.length, out = new Float32Array(n), q = new Int32Array(n);
    let head = 0, tail = 0, next = 0;
    for (let i = 0; i < n; i++) {
      while (next < n && next <= i + half) { while (tail > head && (high ? a[q[tail - 1]] <= a[next] : a[q[tail - 1]] >= a[next])) tail--; q[tail++] = next++; }
      while (q[head] < i - half) head++;
      out[i] = a[q[head]];
    }
    return out;
  },
  open(a, size) { const half = Math.max(1, Math.round(size / 2)); return Check.slide(Check.slide(a, half, false), half, true); },

  // dark: true for dark bands on a light background, false for light bands, undefined to decide here.
  bands(img, box, dark) {
    const r = Check.inner(img, box), f = Math.max(1, Math.ceil(Math.max(r.w, r.h) / 900)), W = Math.max(1, Math.floor(r.w / f)), H = Math.max(1, Math.floor(r.h / f));
    const a = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let s = 0;
      for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) s += img.v[(r.y + y * f + j) * img.w + r.x + x * f + i];
      a[y * W + x] = s / (f * f);
    }
    if (dark === undefined) { const m = Check.percentile(a, 0.5); dark = m - Check.percentile(a, 0.005) >= Check.percentile(a, 0.995) - m; }
    const none = { inner: r, dark, bands: [], rows: [] };
    if (W < 8 || H < 4) return none;

    // Signal: high in a band, whatever the direction. Smoothed a little against noise.
    const top = Check.percentile(a, dark ? 1 : 0), raw = a.map((x) => (dark ? top - x : x - top)), sig = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let s = 0, n = 0;
      for (let yy = Math.max(0, y - 1); yy <= Math.min(H - 1, y + 1); yy++) for (let xx = Math.max(0, x - 1); xx <= Math.min(W - 1, x + 1); xx++) { s += raw[yy * W + xx]; n++; }
      sig[y * W + x] = s / n;
    }
    const steps = [];
    for (let i = 1; i < sig.length; i += 1 + Math.floor(sig.length / 40000)) if (i % W) steps.push(Math.abs(sig[i] - sig[i - 1]));
    const noise = Check.percentile(steps, 0.5) * 1.5;

    // Background: what remains after removing everything narrower than a lane or shorter than a band, in either direction.
    const base = new Float32Array(W * H);
    for (let y = 0; y < H; y++) base.set(Check.open(sig.subarray(y * W, y * W + W), 0.4 * W), y * W);
    const col = new Float32Array(H);
    for (let x = 0; x < W; x++) {
      for (let y = 0; y < H; y++) col[y] = sig[y * W + x];
      const o = Check.open(col, 0.6 * H);
      for (let y = 0; y < H; y++) base[y * W + x] = Math.min(base[y * W + x], o[y]);
    }
    for (let i = 0; i < sig.length; i++) sig[i] -= base[i];
    const rest = Check.percentile(sig, 0.2);
    for (let i = 0; i < sig.length; i++) sig[i] -= rest;
    const peak = Check.percentile(sig, 0.998);
    if (peak < Math.max(6 * noise, 0.03 * img.max)) return none;

    const least = Math.max(4 * noise, 0.1 * peak), mask = sig.map((s) => (s > least ? 1 : 0)), bands = [];
    for (const c of Check.areas(Uint8Array.from(mask), W, H).flatMap((area) => Check.split(area, sig, W))) {
      if (c.w < Math.max(4, 0.015 * W) || c.h < 2 || c.px.length < 0.4 * c.w * Math.min(c.h, 3)) continue;
      // The profile from top to bottom through the middle of this area; one area can hold several bands.
      const xa = c.x + Math.floor(0.2 * c.w), xb = Math.max(xa + 1, c.x + Math.ceil(0.8 * c.w)), p = new Float32Array(H);
      for (let y = 0; y < H; y++) { let s = 0; for (let x = xa; x < xb; x++) s += sig[y * W + x]; p[y] = s / (xb - xa); }
      const tops = Check.peaks(p, c.y, c.y + c.h - 1, 0.25);
      for (const [k, y] of tops.entries()) {
        if (p[y] < least) continue;
        const low = (from, to) => { let m = from; for (let i = from; i <= to; i++) if (p[i] < p[m]) m = i; return m; };
        const up = k ? low(tops[k - 1], y) : 0, down = k < tops.length - 1 ? low(y, tops[k + 1]) : H - 1;
        let y0 = y, y1 = y;
        while (y0 > up && p[y0 - 1] > 0.25 * p[y]) y0--;
        while (y1 < down && p[y1 + 1] > 0.25 * p[y]) y1++;
        if ((y1 - y0 + 1) > 1.5 * c.w && y1 - y0 > 0.2 * H) continue; // a streak or smear
        const cut = [p[0] > 0.5 * p[y] && y0 === 0 && 'top', p[H - 1] > 0.5 * p[y] && y1 === H - 1 && 'bottom'].filter(Boolean);
        bands.push({ x: r.x + c.x * f, y: r.y + y0 * f, w: c.w * f, h: (y1 - y0 + 1) * f, mid: r.y + (y + 0.5) * f, signal: p[y], cut });
      }
    }
    for (const b of bands) b.clipped = Check.clipped(img, b, dark);
    return { inner: r, dark, bands, rows: Check.rows(bands) };
  },
  // Bands in lanes next to each other can touch: cut the area where the signal dips between them.
  split(area, sig, W) {
    const sum = new Float32Array(area.w), half = Math.max(1, Math.round(0.01 * W));
    for (const i of area.px) sum[i % W - area.x] += sig[i];
    const p = sum.map((_, i) => { const part = sum.subarray(Math.max(0, i - half), i + half + 1); return part.reduce((a, b) => a + b, 0) / part.length; });
    const tops = Check.peaks(p, 0, area.w - 1, 0.35);
    if (tops.length < 2) return [area];
    const cuts = tops.slice(1).map((b, k) => { let m = tops[k]; for (let i = m; i <= b; i++) if (p[i] < p[m]) m = i; return m; });
    return [0, ...cuts].map((from, k) => {
      const to = cuts[k] ?? area.w, px = area.px.filter((i) => i % W - area.x >= from && i % W - area.x < to), ys = px.map((i) => Math.floor(i / W));
      const y0 = ys.reduce((a, b) => Math.min(a, b), Infinity), y1 = ys.reduce((a, b) => Math.max(a, b), 0);
      return { x: area.x + from, y: y0, w: to - from, h: y1 - y0 + 1, px };
    }).filter((a) => a.px.length);
  },
  // Highest points of a profile that rise clearly above the valleys next to them.
  peaks(p, from, to, rise) {
    const tops = [];
    for (let i = from; i <= to; i++) {
      const last = tops.at(-1);
      if (last === undefined) { tops.push(i); continue; }
      let valley = Infinity;
      for (let k = last; k <= i; k++) valley = Math.min(valley, p[k]);
      if (p[last] - valley > rise * p[last] && p[i] - valley > rise * p[i] && p[i] > 0.1 * p[last]) tops.push(i);
      else if (p[i] > p[last]) tops[tops.length - 1] = i;
    }
    return tops;
  },
  // The part of a band that is stuck at one darkest (or lightest) value. In a band that is not clipped
  // the values near the extreme thin out gradually; in a clipped one they pile up at the end.
  clipped(img, b, dark) {
    const vals = [];
    for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) { const v = img.v[y * img.w + x]; vals.push(dark ? img.max - v : v); }
    const end = vals.reduce((m, x) => Math.max(m, x), 0), low = Check.percentile(vals, 0.02), g = Math.max(3 * (img.max === 255 ? 1 : 0), 0.015 * (end - low), img.step);
    if (end - low < 4 * g) return 0;
    let stuck = 0, near = 0, all = 0;
    for (const x of vals) { if (x > low + 0.25 * (end - low)) all++; if (x > end - g) stuck++; else if (x > end - 4 * g) near++; }
    const share = stuck / all;
    return share >= LIMITS.clipped && stuck >= 12 && stuck > LIMITS.spike * near / 3 ? share : 0;
  },
  // Bands at the same height. The first row is the one with the most signal: the likely band of interest.
  rows(bands) {
    const rows = [];
    for (const b of [...bands].sort((p, q) => q.signal * q.w - p.signal * p.w)) {
      const row = rows.find((r) => Math.abs(r.mid - b.mid) < 0.6 * Math.max(r.h, b.h));
      if (row) { row.bands.push(b); row.h = Check.percentile(row.bands.map((q) => q.h), 0.5); } else rows.push({ mid: b.mid, h: b.h, bands: [b] });
    }
    const weight = (r) => r.bands.reduce((s, b) => s + b.signal * b.w, 0);
    return rows.sort((a, b) => weight(b) - weight(a));
  },
  // Free space above and below a row, counted in the height of its bands.
  space({ inner, rows }, target) {
    if (!rows.length) return null;
    const row = target === undefined ? rows[0] : rows.reduce((a, b) => (Math.abs(b.mid - target) < Math.abs(a.mid - target) ? b : a));
    const y0 = Math.min(...row.bands.map((b) => b.y)), y1 = Math.max(...row.bands.map((b) => b.y + b.h));
    return { row, above: Math.max(0, y0 - inner.y) / row.h, below: Math.max(0, inner.y + inner.h - y1) / row.h };
  },
  // Share of the background that is pure white (behind dark bands) or pure black (behind light bands).
  emptyBackground(img, { inner: r, dark, bands }) {
    const s = Math.max(1, Math.floor(Math.sqrt(r.w * r.h / 40000)));
    let n = 0, empty = 0;
    for (let y = r.y; y < r.y + r.h; y += s) for (let x = r.x; x < r.x + r.w; x += s) {
      if (bands.some((b) => x >= b.x - 2 && x < b.x + b.w + 2 && y >= b.y - b.h && y < b.y + 2 * b.h)) continue;
      const v = img.v[y * img.w + x] / img.max;
      n++; if (dark ? v >= 0.99 : v <= 0.01) empty++;
    }
    return n > 50 ? empty / n : 0;
  },

  // ---------- text around the pictures ----------
  // Loose pieces of text on the paper, as boxes. It does not read them.
  texts(img, panels) {
    const { w, h, v, max } = img, mask = new Uint8Array(w * h);
    if (panels.length === 1 && panels[0].w === w && panels[0].h === h) return { size: 0, lines: [] };
    for (let i = 0; i < mask.length; i++) mask[i] = v[i] < 0.7 * max ? 1 : 0;
    for (const p of panels) for (let y = Math.max(0, p.y - 2); y < Math.min(h, p.y + p.h + 2); y++) mask.fill(0, y * w + Math.max(0, p.x - 2), y * w + Math.min(w, p.x + p.w + 2));
    const parts = Check.areas(mask, w, h).filter((c) => c.w < 0.3 * w && c.h < 0.3 * h && c.px.length > 3).map(({ x, y, w: cw, h: ch }) => ({ x, y, w: cw, h: ch }));
    const tall = parts.filter((c) => c.h >= 5);
    if (!tall.length) return { size: 0, lines: [] };
    const size = Check.percentile(tall.map((c) => c.h), 0.5), lines = [];
    for (const c of tall.filter((p) => p.h >= 0.45 * size && p.w <= 8 * p.h).slice(0, 5000).sort((p, q) => p.x - q.x)) {
      const l = lines.find((q) => c.x - (q.x + q.w) < 0.9 * size && c.x + c.w > q.x && Math.min(q.y + q.h, c.y + c.h) - Math.max(q.y, c.y) > 0.4 * Math.min(q.h, c.h));
      if (!l) { lines.push({ ...c }); continue; }
      const x1 = Math.max(l.x + l.w, c.x + c.w), y1 = Math.max(l.y + l.h, c.y + c.h);
      l.x = Math.min(l.x, c.x); l.y = Math.min(l.y, c.y); l.w = x1 - l.x; l.h = y1 - l.y;
    }
    return { size, lines };
  },
  // Which text stands left, right, above and below each picture. Text between two pictures goes to the nearest one.
  labels(img, panels) {
    const { size, lines } = Check.texts(img, panels), out = panels.map(() => ({ left: [], right: [], above: [], below: [] }));
    for (const l of lines) {
      const cx = l.x + l.w / 2, cy = l.y + l.h / 2;
      let best = null;
      panels.forEach((p, i) => {
        const beside = cy > p.y - size && cy < p.y + p.h + size, over = cx > p.x && cx < p.x + p.w;
        const options = [beside && ['left', p.x - l.x - l.w], beside && ['right', l.x - p.x - p.w], over && ['above', p.y - l.y - l.h], over && ['below', l.y - p.y - p.h]];
        for (const o of options) if (o && o[1] >= -3 && o[1] <= Math.max(8 * size, 0.06 * img.w) && (!best || o[1] < best.d)) best = { d: o[1], i, side: o[0] };
      });
      if (best) out[best.i][best.side].push(l);
    }
    const heights = (list) => { const at = []; for (const l of list) { const c = l.y + l.h / 2; if (!at.some((y) => Math.abs(y - c) < 0.7 * size)) at.push(c); } return at.length; };
    const own = out.map((o, i) => {
      const lanes = (list) => list.length > 1 || list.some((l) => l.w > 0.1 * panels[i].w);
      return { ...o, sizes: Math.max(heights(o.left), heights(o.right)), sides: (o.left.length ? 1 : 0) + (o.right.length ? 1 : 0), lanes: lanes(o.above) || lanes(o.below), from: null, sideFrom: null };
    });
    // Strips under each other share the lane names; pictures next to each other share the sizes.
    const near = (a, b) => Math.abs(a - b) < 0.05 * img.w;
    const stack = (p) => { // the pictures in the same column that follow each other closely
      const column = panels.filter((q) => near(q.x, p.x) && near(q.x + q.w, p.x + p.w)).sort((a, b) => a.y - b.y), group = [];
      for (const q of column) { const last = group.at(-1); if (last && q.y - last.y - last.h > 4 * size) { if (group.includes(p)) break; group.length = 0; } group.push(q); }
      return group;
    };
    panels.forEach((p, i) => {
      if (!own[i].lanes) {
        const group = stack(p), k = panels.findIndex((q, j) => own[j].lanes && own[j].from === null && j !== i && group.includes(q));
        if (k >= 0) Object.assign(own[i], { lanes: true, from: k });
      }
      if (!own[i].sides) {
        const k = panels.findIndex((q, j) => own[j].sides && own[j].sideFrom === null && j !== i && Math.abs(q.y - p.y) < 0.1 * p.h && Math.abs(q.h - p.h) < 0.1 * p.h);
        if (k >= 0) Object.assign(own[i], { sizes: own[k].sizes, sides: own[k].sides, sideFrom: k });
      }
    });
    return own;
  },

  // ---------- findings ----------
  // Each finding: { panel, kind, level: 'bad' | 'look' | 'ok', key, vars }. The texts are in text.js.
  panel(img, i, found, label, target) {
    const out = [], add = (kind, level, key, vars = {}) => out.push({ panel: i, kind, level, key, vars });
    const { bands } = found, space = Check.space(found, target);
    if (!bands.length) add('crop', 'look', 'noBands');
    else {
      const cut = space.row.bands.some((b) => b.cut.length), least = Math.min(space.above, space.below), vars = { above: space.above, below: space.below, need: LIMITS.space };
      add('crop', cut || least < LIMITS.tight ? 'bad' : least < LIMITS.space ? 'look' : 'ok', cut ? 'cropCut' : least < LIMITS.space ? 'cropTight' : 'cropOk', vars);
      const other = bands.filter((b) => b.cut.length && !space.row.bands.includes(b)).length;
      if (other) add('edge', 'look', 'cropOther', { n: other });
      const clipped = bands.filter((b) => b.clipped);
      add('clip', clipped.length ? 'bad' : 'ok', clipped.length ? 'clipBad' : 'clipOk', { n: clipped.length, all: bands.length, dark: found.dark });
      const empty = Check.emptyBackground(img, found);
      add('back', empty > LIMITS.emptyBackground ? 'look' : 'ok', empty > LIMITS.emptyBackground ? (found.dark ? 'backWhite' : 'backBlack') : 'backOk', { share: empty });
    }
    const s = label.sizes, shared = label.sideFrom === null ? null : label.sideFrom + 1;
    add('size', s >= LIMITS.sizes ? 'ok' : s ? 'look' : 'bad', s >= LIMITS.sizes ? 'sizeOk' : s ? 'sizeOne' : 'sizeNone', { n: s, shared });
    add('lane', label.lanes ? 'ok' : 'bad', label.lanes ? 'laneOk' : 'laneNone', { shared: label.from === null ? null : label.from + 1 });
    if (s) add('name', label.sides > 1 ? 'ok' : 'look', label.sides > 1 ? 'nameOk' : 'nameNone');
    return out;
  },
  file(img, mm, jpeg) {
    const dpi = img.w / (mm / 25.4), out = [];
    out.push({ panel: null, kind: 'dpi', level: dpi < LIMITS.dpi - 0.5 ? 'look' : 'ok', key: dpi < LIMITS.dpi - 0.5 ? 'dpiLow' : 'dpiOk', vars: { dpi: Math.round(dpi), mm, need: Math.ceil(LIMITS.dpi * mm / 25.4) } });
    if (jpeg) out.push({ panel: null, kind: 'jpeg', level: 'look', key: 'jpeg', vars: {} });
    return out;
  },
};
globalThis.Check = Check;
globalThis.LIMITS = LIMITS;
