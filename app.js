'use strict';
// The screen. kit.js supplies $, el, t, num, download, onFiles, seal, recall, remember and start.
const HEREDITY = 'https://www.nature.com/documents/hdy-gta.pdf', NATURE = 'https://www.nature.com/authors/policies/image.html', GUIDE = 'https://research-figure-guide.nature.com/figures/image-integrity';
const JCB = 'https://rupress.org/jcb/pages/fig-vid-guidelines', ASBMB = 'https://www.asbmb.org/journals/author-resources/collecting-and-presenting-data', KROON = 'https://doi.org/10.1371/journal.pbio.3001783';
const SOURCE = { crop: [HEREDITY, 'Heredity'], edge: [NATURE, 'Nature'], clip: [ASBMB, 'ASBMB'], back: [KROON, 'Kroon et al. 2022'], size: [KROON, 'Kroon et al. 2022'], lane: [GUIDE, 'Nature'], name: [GUIDE, 'Nature'], dpi: [JCB, 'JCB'], jpeg: [JCB, 'JCB'] };
const ASK_SOURCE = [[JCB, 'JCB'], [GUIDE, 'Nature'], [NATURE, 'Nature'], [NATURE, 'Nature'], [NATURE, 'Nature'], [HEREDITY, 'Heredity'], [NATURE, 'Nature']];
const RED = '#c01f2e', BLUE = '#1c6fa8', PALE = '#5ab4e0'; // on the white sheet, so the same in both themes

let doc = null, message = null; // doc: { name, img, jpeg, panels: [{ x, y, w, h, dark, target, found, accepted }], labels, on, asked, accepted }
let drawing = false, big = false, drag = null;
let mm = recall('mm', 160);

// ---------- opening ----------
async function decode(file) {
  const buffer = await file.arrayBuffer(), bytes = new Uint8Array(buffer);
  if (Tiff.isTiff(bytes) || Tiff.isBigTiff(bytes)) {
    const f = Tiff.open(buffer), p = await Tiff.read(f, 0), img = Check.gray(p);
    // On screen a 16-bit photo is stretched to its own range; the checks use the numbers in the file.
    const s = Check.sample(img, { x: 0, y: 0, w: img.w, h: img.h }), lo = p.bits === 8 ? 0 : Check.percentile(s, 0.001), hi = p.bits === 8 ? 255 : Math.max(lo + 1e-9, Check.percentile(s, 0.999));
    const out = new ImageData(p.w, p.h);
    for (let i = 0; i < p.w * p.h; i++) for (let c = 0; c < 4; c++) out.data[i * 4 + c] = c === 3 ? 255 : p.channels === 3 && p.bits === 8 ? p.data[i * 3 + c] : (img.v[i] - lo) / (hi - lo) * 255;
    return { img, picture: out };
  }
  const bmp = await createImageBitmap(file, { colorSpaceConversion: 'none' });
  if (bmp.width * bmp.height > 6e7) throw new TiffError('large');
  const x = Object.assign(document.createElement('canvas'), { width: bmp.width, height: bmp.height }).getContext('2d', { willReadFrequently: true });
  x.drawImage(bmp, 0, 0);
  const data = x.getImageData(0, 0, bmp.width, bmp.height);
  return { img: Check.gray({ w: bmp.width, h: bmp.height, channels: 4, data: data.data }), picture: data, jpeg: bytes[0] === 0xff && bytes[1] === 0xd8 };
}
function show(name, { img, picture, jpeg = false }) {
  $('pic').width = img.w; $('pic').height = img.h;
  $('pic').getContext('2d').putImageData(picture, 0, 0);
  doc = { name, img, jpeg, panels: Check.panels(img).map((b) => ({ ...b, accepted: new Set() })), on: 0, asked: new Set(), accepted: new Set() };
  drawing = false; big = false;
  doc.panels.forEach(measure);
  relabel();
  doc.on = Math.max(0, findings().find((f) => f.panel !== null && f.level === 'bad')?.panel ?? 0);
}
function measure(p) { p.found = Check.bands(doc.img, p, p.dark); }
function relabel() { doc.labels = Check.labels(doc.img, doc.panels); }
async function open([file, ...more]) {
  message = ['reading']; $('status').textContent = t(...message);
  await new Promise((r) => setTimeout(r, 30)); // so that the message is on screen before the work starts
  try { show(file.name, await decode(file)); message = [more.length ? 'onlyFirst' : 'opened', { name: file.name }]; }
  catch (e) { message = [e.code === 'large' ? 'bad_large' : 'bad_kind', { name: file.name }]; }
  render();
}
function openExample() {
  const f = Example.figure(), c = Object.assign(document.createElement('canvas'), { width: f.w, height: f.h }), x = c.getContext('2d', { willReadFrequently: true });
  x.fillStyle = '#fff'; x.fillRect(0, 0, f.w, f.h);
  for (const p of f.pictures) {
    const d = new ImageData(p.w, p.h);
    p.v.forEach((v, i) => { d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = v; d.data[i * 4 + 3] = 255; });
    x.putImageData(d, p.x, p.y);
  }
  x.fillStyle = '#111';
  for (const s of f.texts) { x.font = `${s.bold ? 'bold ' : ''}${s.size}px Arial, Helvetica, sans-serif`; x.textAlign = s.align; x.fillText(s.s, s.x, s.y); }
  const picture = x.getImageData(0, 0, f.w, f.h);
  show(t('exampleName'), { img: Check.gray({ w: f.w, h: f.h, channels: 4, data: picture.data }), picture });
  message = ['opened', { name: t('exampleName') }];
  render();
}

// ---------- findings ----------
function findings() {
  const list = doc.panels.flatMap((p, i) => Check.panel(doc.img, i, p.found, doc.labels[i], p.target).map((f) => ({ ...f, set: p.accepted })));
  return [...list, ...Check.file(doc.img, mm, doc.jpeg).map((f) => ({ ...f, set: doc.accepted }))].map((f) => ({ ...f, done: f.level !== 'ok' && f.set.has(f.key) }));
}
function words(f) {
  const v = { ...f.vars };
  for (const k of ['above', 'below']) if (k in v) v[k] = num(v[k], 1);
  if ('share' in v) v.share = num(100 * v.share, 0);
  return t(f.key, v) + (v.shared ? ' ' + t('shared', { n: v.shared }) : '');
}
const svg = (tag, props, ...kids) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in props) e.setAttribute(k, props[k]); e.append(...kids); return e; };
const ICON = { bad: 'M5 5L19 19M19 5L5 19', look: 'M8 8.5C8 4 16 4 16 8.5C16 12 12 11.5 12 15.5M12 20V20.2', ok: 'M4 13L10 19L20 5', done: 'M4 13L10 19L20 5' };
function item(f) {
  const level = f.done ? 'done' : f.level, foot = el('div', { className: 'foot' });
  if (f.level !== 'ok') {
    const box = el('input', { type: 'checkbox', checked: f.done });
    box.onchange = () => { if (box.checked) f.set.add(f.key); else f.set.delete(f.key); render(); };
    box.dataset.focus = `${f.panel}:${f.key}`;
    foot.append(el('label', { className: 'check' }, box, t('accept')));
    if (SOURCE[f.kind]) foot.append(link(SOURCE[f.kind]));
  }
  return el('li', { className: level }, svg('svg', { viewBox: '0 0 24 24', role: 'img', 'aria-label': t('level_' + level) }, svg('path', { d: ICON[level] })),
    el('div', {}, el('p', {}, el('b', {}, `${t('kind_' + f.kind)}. `), words(f)), foot));
}
const link = ([href, name]) => el('a', { href, target: '_blank', rel: 'noreferrer' }, `${t('source')}: ${name}`);

function panelNote(p, i, list) {
  const n = i + 1, pick = el('button', { type: 'button' }, t('panel', { n })), away = el('button', { type: 'button', ariaLabel: t('remove', { n }) }, t('removeShort'));
  pick.dataset.focus = `pick${i}`;
  pick.setAttribute('aria-pressed', doc.on === i);
  pick.style.boxShadow = 'none';
  pick.onclick = () => { doc.on = i; render(); toPanel(); };
  away.onclick = () => { doc.panels.splice(i, 1); doc.on = Math.max(0, Math.min(doc.on, doc.panels.length - 1)); relabel(); render(); };
  const only = el('button', { type: 'button' }, t('only'));
  only.onclick = () => { doc.panels = [p]; doc.on = 0; relabel(); render(); toPanel(); };
  const note = el('section', { className: 'note' + (doc.on === i ? ' on' : '') }, el('div', { className: 'top' }, el('h3', {}, pick), el('div', { className: 'row' }, ...(doc.on === i && doc.panels.length > 1 ? [only] : []), away)));
  const order = { bad: 0, look: 1, ok: 2 };
  note.append(el('ul', { className: 'findings' }, ...list.sort((a, b) => a.done - b.done || order[a.level] - order[b.level]).map(item)));
  if (doc.on !== i) return note;
  if (p.found.rows.length > 1) note.append(el('p', { className: 'dim' }, t('targetHelp')));
  const dir = el('select', {}, ...['auto', 'dark', 'light'].map((k) => el('option', { value: k }, t('dir_' + k))));
  dir.dataset.focus = 'dir';
  dir.value = p.dark === undefined ? 'auto' : p.dark ? 'dark' : 'light';
  dir.onchange = () => { p.dark = { auto: undefined, dark: true, light: false }[dir.value]; p.target = undefined; measure(p); render(); };
  note.append(el('label', { className: 'field' }, el('span', {}, t('direction')), dir, el('span', { className: 'dim' }, t('bandsFound', { n: p.found.bands.length }))));
  const place = el('details', { open: p.open ?? false }, el('summary', {}, t('place')), el('div', { className: 'grid' }, ...['x', 'y', 'w', 'h'].map((k) => {
    const input = el('input', { type: 'number', value: p[k], min: 0, step: 1 });
    input.dataset.focus = 'box' + k;
    input.onchange = () => { const v = Math.round(input.valueAsNumber); if (Number.isFinite(v)) move(p, { ...p, [k]: v }); };
    return el('label', {}, t('px_' + k), input);
  })));
  place.ontoggle = () => { p.open = place.open; };
  note.append(place);
  return note;
}
function move(p, b) { // a new place for a panel, kept inside the figure
  const { w: W, h: H } = doc.img;
  p.x = Math.max(0, Math.min(W - 10, Math.round(b.x))); p.y = Math.max(0, Math.min(H - 6, Math.round(b.y)));
  p.w = Math.max(10, Math.min(W - p.x, Math.round(b.w))); p.h = Math.max(6, Math.min(H - p.y, Math.round(b.h)));
  p.target = undefined;
  measure(p); relabel(); render();
}

// ---------- marks on the figure ----------
function marks() {
  const { w, h } = doc.img, k = big ? 1 : Math.max(1, w / Math.max(300, $('scroll').clientWidth - 40)), out = [], line = 2 * k; // k: figure pixels per screen pixel
  const rect = (b, props) => svg('rect', { x: b.x, y: b.y, width: b.w, height: b.h, fill: 'none', ...props });
  doc.panels.forEach((p, i) => {
    const on = i === doc.on, g = svg('g', {}), space = Check.space(p.found, p.target);
    const body = rect(p, { stroke: on ? BLUE : PALE, 'stroke-width': on ? 1.5 * line : line, fill: '#fff', 'fill-opacity': 0, class: 'hit' });
    body.onclick = () => { doc.on = i; render(); toNote(); };
    g.append(body);
    for (const l of new Set([...doc.labels[i].left, ...doc.labels[i].right, ...doc.labels[i].above, ...doc.labels[i].below])) g.append(svg('path', { d: `M${l.x} ${l.y + l.h + 3 * k}h${l.w}`, stroke: PALE, 'stroke-width': line }));
    for (const b of p.found.bands) {
      const chosen = space.row.bands.includes(b);
      if (b.clipped) g.append(rect(b, { fill: 'url(#hatch)' }));
      const e = rect(b, { stroke: b.clipped || b.cut.length ? RED : chosen ? BLUE : PALE, 'stroke-width': chosen ? line : line / 2, fill: '#fff', 'fill-opacity': 0, class: 'hit' });
      e.onclick = () => { if (!drawing) { doc.on = i; p.target = b.mid; render(); toNote(); } };
      g.append(e);
    }
    if (space && on && Math.min(space.above, space.below) < LIMITS.space) { // how far the crop should reach
      const top = p.found.inner.y + (space.above - LIMITS.space) * space.row.h, bottom = p.found.inner.y + p.found.inner.h + (LIMITS.space - space.below) * space.row.h;
      const y0 = Math.min(p.y, top), y1 = Math.max(p.y + p.h, bottom);
      g.append(rect({ x: p.x, y: y0, w: p.w, h: y1 - y0 }, { stroke: RED, 'stroke-width': line, 'stroke-dasharray': `${6 * k} ${5 * k}`, 'pointer-events': 'none' }));
    }
    const size = 13 * k, tx = Math.max(0, p.x - 1.5 * size), ty = Math.max(0, p.y - 1.4 * size), tag = svg('g', { 'pointer-events': 'none' }, svg('rect', { x: tx, y: ty, width: 1.5 * size, height: 1.4 * size, fill: on ? BLUE : '#2f6f94' }),
      svg('text', { x: tx + 0.75 * size, y: ty + 1.05 * size, 'font-size': size, 'font-family': 'Arial, sans-serif', 'font-weight': 'bold', 'text-anchor': 'middle', fill: '#fff' }, String(i + 1)));
    g.append(tag);
    if (on) for (const [cx, cy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const c = svg('circle', { cx: p.x + cx * p.w, cy: p.y + cy * p.h, r: 6 * k, fill: '#fff', stroke: BLUE, 'stroke-width': line, class: 'handle' });
      c.onpointerdown = (e) => {
        if (drawing) return;
        e.preventDefault(); e.stopPropagation();
        drag = { p, ax: p.x + (1 - cx) * p.w, ay: p.y + (1 - cy) * p.h, box: null };
      };
      g.append(c);
    }
    out.push(g);
  });
  const hatch = svg('defs', {}, svg('pattern', { id: 'hatch', width: 7 * k, height: 7 * k, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, svg('rect', { width: 3 * k, height: 7 * k, fill: RED, 'fill-opacity': 0.8 })));
  const m = $('marks');
  m.setAttribute('viewBox', `0 0 ${w} ${h}`);
  m.replaceChildren(hatch, ...out);
  m.classList.toggle('drawing', drawing);
}
const point = (e) => { const r = $('marks').getBoundingClientRect(); return [Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * doc.img.w, Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) * doc.img.h]; };
$('marks').onpointerdown = (e) => { if (!drawing) return; e.preventDefault(); const [ax, ay] = point(e); drag = { p: null, ax, ay, box: null }; };
addEventListener('pointermove', (e) => {
  if (!drag || !doc) return;
  const [x, y] = point(e);
  drag.box = { x: Math.min(x, drag.ax), y: Math.min(y, drag.ay), w: Math.abs(x - drag.ax), h: Math.abs(y - drag.ay) };
  $('marks').querySelector('#rubber')?.remove();
  $('marks').append(svg('rect', { id: 'rubber', x: drag.box.x, y: drag.box.y, width: drag.box.w, height: drag.box.h, fill: 'none', stroke: BLUE, 'stroke-width': 2, 'vector-effect': 'non-scaling-stroke' }));
});
addEventListener('pointerup', () => {
  if (!drag || !doc) return;
  const { p, box } = drag;
  drag = null;
  if (!box || box.w < 10 || box.h < 6) return marks();
  if (p) return move(p, box);
  const fresh = { accepted: new Set() };
  doc.panels.push(fresh); doc.on = doc.panels.length - 1; drawing = false;
  move(fresh, box);
});
addEventListener('pointercancel', () => { if (drag) { drag = null; marks(); } });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && drawing) { drawing = false; drag = null; render(); } });
const toNote = () => { if (innerWidth >= 900) document.querySelector('.note.on')?.scrollIntoView({ block: 'nearest' }); };
function toPanel() {
  const p = doc.panels[doc.on];
  if (!p) return;
  const s = $('sheet').clientWidth / doc.img.w;
  $('scroll').scrollTo({ left: (p.x + p.w / 2) * s - $('scroll').clientWidth / 2, top: (p.y + p.h / 2) * s - $('scroll').clientHeight / 2 });
}

// ---------- the page ----------
function render() {
  $('start').hidden = !!doc;
  $('work').hidden = !doc;
  $('clear').disabled = !doc;
  $('status').textContent = message ? t(...message) : '';
  if (!doc) return;
  const focus = document.activeElement?.dataset?.focus, list = findings(), open = list.filter((f) => f.level !== 'ok' && !f.done), bad = open.filter((f) => f.level === 'bad').length;
  $('verdict').textContent = t(!doc.panels.length ? 'verdictNone' : open.length > 1 ? 'verdict_n' : open.length ? 'verdict_1' : 'verdict_0', { n: open.length });
  $('verdictSub').textContent = t(doc.panels.length ? 'verdictSub' : 'noPanel', { bad, look: open.length - bad });
  $('whole').hidden = doc.panels.length > 0;
  $('panels').replaceChildren(...doc.panels.map((p, i) => panelNote(p, i, list.filter((f) => f.panel === i))));
  $('fileNotes').replaceChildren(...list.filter((f) => f.panel === null).map(item));
  $('mm').value = mm;
  $('ask').replaceChildren(...TEXT[lang].ask.map((q, i) => {
    const box = el('input', { type: 'checkbox', checked: doc.asked.has(i) });
    box.onchange = () => { if (box.checked) doc.asked.add(i); else doc.asked.delete(i); };
    return el('div', {}, el('label', { className: 'check' }, box, q), link(ASK_SOURCE[i]));
  }));
  $('draw').setAttribute('aria-pressed', drawing);
  $('drawHint').hidden = !drawing;
  $('zoom').textContent = t(big ? 'zoomOut' : 'zoomIn');
  $('scroll').setAttribute('aria-label', t('figure'));
  $('sheet').style.width = big ? `${doc.img.w}px` : '100%';
  $('sheet').style.maxWidth = big ? 'none' : `${doc.img.w}px`;
  $('sheet').style.aspectRatio = `${doc.img.w} / ${doc.img.h}`;
  marks();
  if (focus) document.querySelector(`[data-focus="${focus}"]`)?.focus();
}
function report() {
  const list = findings(), line = (f) => `- ${t('level_' + (f.done ? 'done' : f.level))}: ${t('kind_' + f.kind)}. ${words(f)}${f.level === 'ok' ? '' : ` (${SOURCE[f.kind][0]})`}`;
  return [`${t('app')} ${TOOL.version}`, doc.name, `${$('verdict').textContent}. ${$('verdictSub').textContent}`, '',
    ...doc.panels.flatMap((_, i) => [t('panel', { n: i + 1 }), ...list.filter((f) => f.panel === i).map(line), '']),
    t('fileTitle'), ...list.filter((f) => f.panel === null).map(line), '',
    t('askTitle'), ...TEXT[lang].ask.map((q, i) => `${t(doc.asked.has(i) ? 'askedYes' : 'askedNo')} ${q} (${ASK_SOURCE[i][0]})`), '', t('reportNote'), ''].join('\r\n');
}
$('saveReport').onclick = () => download(t('reportFile'), '\uFEFF' + report(), 'text/plain');
$('savePicture').onclick = async () => {
  const copy = $('marks').cloneNode(true), { w, h } = doc.img;
  copy.querySelectorAll('.handle').forEach((e) => e.remove());
  copy.setAttribute('width', w); copy.setAttribute('height', h);
  const over = new Image();
  over.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(copy));
  await over.decode();
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);
  x.drawImage($('pic'), 0, 0); x.drawImage(over, 0, 0);
  // toBlob waits until the browser is idle, which took up to 7 seconds; this does not.
  download(t('pictureFile'), Uint8Array.from(atob(c.toDataURL('image/png').split(',')[1]), (b) => b.charCodeAt(0)), 'image/png');
};
$('mm').onchange = () => { const v = $('mm').valueAsNumber; if (v >= 20 && v <= 1000) { mm = v; remember('mm', mm); } render(); };
$('draw').onclick = () => { drawing = !drawing; render(); };
$('whole').onclick = () => { const p = { accepted: new Set() }; doc.panels = [p]; doc.on = 0; move(p, { x: 0, y: 0, w: doc.img.w, h: doc.img.h }); };
$('zoom').onclick = () => { big = !big; render(); if (doc.panels.length) toPanel(); };
$('example').onclick = openExample;
addEventListener('resize', () => { if (doc) marks(); });
addEventListener('paste', (e) => { const f = [...e.clipboardData?.files ?? []].filter((x) => x.type.startsWith('image/')); if (f.length) { e.preventDefault(); seal(); open(f); } });
onFiles(open);
start();
