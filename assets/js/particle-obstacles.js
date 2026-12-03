import { ParticleMask } from './particle-mask.js';

export function createObstacles(liveMask, wake) {
  const stage = document.querySelector('.model-stage');
  const surface = stage.querySelector('.model-surface'), poster = stage.querySelector('.model-poster');
  const tile = document.createElement('canvas');
  const ink = tile.getContext('2d', {willReadFrequently: true});
  const pictures = new Map(), glyphs = new Map();
  const imageBoxes = new WeakMap(), scaling = new Set();
  const grid = document.querySelector('.grid');
  const range = document.createRange();
  let boxes = [], visible = [], hero;
  let dirty = true, oldY = NaN, oldX = NaN;

  function raster(width, height, paint) {
    if (!ink) return null;
    tile.width = width;
    tile.height = height;
    paint(ink);
    const rgba = ink.getImageData(0, 0, width, height).data;
    const mask = new ParticleMask(width, height);
    for (let i = 0; i < mask.solid.length; i++) mask.solid[i] = rgba[i * 4 + 3] > 40 ? 1 : 0;
    mask.rebuild();
    return mask;
  }

  function pictureMask(img) {
    if (!img.complete || !img.naturalWidth) return null;
    const url = img.currentSrc || img.src;
    if (!pictures.has(url)) {
      let mask = null;
      try { mask = raster(56, 56, ctx => ctx.drawImage(img, 0, 0, 56, 56)); }
      catch { /* An unreadable image still has its layout bounds. */ }
      pictures.set(url, mask);
    }
    return pictures.get(url);
  }

  function glyphBox(char, rect, style, sx, sy) {
    const size = parseFloat(style.fontSize), pad = Math.ceil(size * .16);
    const w = rect.width + 2 * pad, h = rect.height + 2 * pad;
    const font = [style.fontStyle, style.fontWeight, style.fontSize, style.fontFamily].join(' ');
    const key = [font, char, w, h].join('|');
    if (!glyphs.has(key)) {
      const cols = Math.ceil(w / 2), rows = Math.ceil(h / 2);
      glyphs.set(key, raster(cols, rows, ctx => {
        ctx.scale(cols / w, rows / h);
        ctx.font = font;
        const metrics = ctx.measureText(char);
        const ascent = metrics.fontBoundingBoxAscent ?? size * .85;
        const descent = metrics.fontBoundingBoxDescent ?? size * .15;
        ctx.fillText(char, pad, pad + (rect.height + ascent - descent) / 2);
      }));
    }
    return {x: rect.left + sx - pad, y: rect.top + sy - pad, w, h, mask: glyphs.get(key)};
  }

  function measure(sx, sy) {
    boxes = [];
    glyphs.clear();
    const box = r => ({x: r.left + sx, y: r.top + sy, w: r.width, h: r.height});
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement;
      if (!node.data.trim() || el.closest('script, style, [hidden], [aria-hidden="true"], button, .cta')) continue;
      if (el.closest('h1,h2')) {
        const style = getComputedStyle(el);
        let start = 0;
        for (const char of node.data) {
          range.setStart(node, start);
          start += char.length;
          range.setEnd(node, start);
          const r = range.getBoundingClientRect();
          if (char.trim() && r.width && r.height) boxes.push(glyphBox(char, r, style, sx, sy));
        }
      } else {
        range.selectNodeContents(node);
        for (const r of range.getClientRects()) if (r.width && r.height) boxes.push(box(r));
      }
    }
    for (const el of document.querySelectorAll('button,.cta,.brand i,.eyebrow b,.frame img')) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const b = box(r);
      if (el.tagName === 'IMG') { b.img = el; imageBoxes.set(el, b); }
      boxes.push(b);
    }
    const r = stage.getBoundingClientRect(), side = Math.min(r.width, r.height);
    hero = {x: sx + r.left + (r.width - side) / 2, y: sy + r.top + (r.height - side) / 2, w: side, h: side};
    boxes.push(hero);
    for (const img of stage.querySelectorAll('.outgoing-poster')) boxes.push({...hero, img});
  }

  function invalidate() { dirty = true; wake(); }
  const resize = new ResizeObserver(invalidate);
  resize.observe(document.body);
  resize.observe(stage);
  const changes = new MutationObserver(invalidate);
  changes.observe(grid, {subtree: true, attributes: true, attributeFilter: ['hidden']});
  changes.observe(stage, {childList: true});
  document.fonts?.addEventListener('loadingdone', invalidate);
  document.addEventListener('load', event => {
    if (event.target.tagName === 'IMG') { oldY = NaN; wake(); }
  }, true);
  function imageBounds(img, sx, sy) {
    const b = imageBoxes.get(img);
    if (!b) return;
    const r = img.getBoundingClientRect();
    b.x = r.left + sx; b.y = r.top + sy; b.w = r.width; b.h = r.height;
  }
  grid.addEventListener('transitionrun', event => {
    if (event.propertyName === 'transform' && imageBoxes.has(event.target)) scaling.add(event.target);
  });
  function finishScale(event) {
    if (event.propertyName === 'transform' && scaling.delete(event.target))
      imageBounds(event.target, window.scrollX, window.scrollY);
  }
  grid.addEventListener('transitionend', finishScale);
  grid.addEventListener('transitioncancel', finishScale);

  function view(sx, sy, width, height) {
    if (dirty) measure(sx, sy);
    for (const img of scaling) imageBounds(img, sx, sy);
    if (dirty || sy !== oldY || sx !== oldX) {
      visible = boxes.filter(b => b.y + b.h >= sy - 120 && b.y <= sy + height + 120
        && b.x + b.w >= sx - 120 && b.x <= sx + width + 120);
      for (const b of visible) if (b.img) {
        b.pending = !b.img.complete || !b.img.naturalWidth;
        b.mask = pictureMask(b.img);
      }
      oldY = sy;
      oldX = sx;
      dirty = false;
    }
    const still = surface.hidden;
    hero.pending = still && (!poster.complete || !poster.naturalWidth);
    hero.mask = still ? pictureMask(poster) : liveMask;
    return !hero.pending || hero.y > sy + height || hero.y + hero.h < sy;
  }

  function contact(x, y, radius, hit) {
    hit.depth = 0;
    for (const b of visible) {
      if (b.pending || !b.w || !b.h) continue;
      const px = x - b.x, py = y - b.y;
      if (px < -radius || py < -radius || px > b.w + radius || py > b.h + radius) continue;
      let depth, nx, ny;
      if (b.mask) {
        const m = b.mask, dx = b.w / m.width, dy = b.h / m.height;
        const u = px / dx - .5, v = py / dy - .5;
        depth = radius - m.sample(u, v) * Math.min(dx, dy);
        if (depth <= hit.depth) continue;
        nx = (m.sample(u + 1, v) - m.sample(u - 1, v)) / dx;
        ny = (m.sample(u, v + 1) - m.sample(u, v - 1)) / dy;
        const length = Math.hypot(nx, ny);
        if (length > .0001) { nx /= length; ny /= length; }
        else { nx = 0; ny = -1; }
      } else {
        const side = Math.min(px, b.w - px, py, b.h - py);
        depth = radius + side;
        if (depth <= hit.depth) continue;
        nx = side === px ? -1 : side === b.w - px ? 1 : 0;
        ny = nx ? 0 : side === py ? -1 : 1;
      }
      hit.model = b === hero;
      hit.liveModel = b === hero && b.mask === liveMask;
      hit.depth = depth;
      hit.nx = nx;
      hit.ny = ny;
    }
    return hit.depth > 0;
  }
  function modelDistance(x, y) {
    const m = hero.mask;
    if (!m || !hero.w) return Infinity;
    const cell = hero.w / m.width;
    const u = (x-hero.x) / cell, v = (y-hero.y) / cell;
    if (u < 0 || v < 0 || u >= m.width || v >= m.height) return Infinity;
    return m.sample(u-.5, v-.5) * cell;
  }
  function nearModel(x, y, radius) { return modelDistance(x, y) < radius; }

  function slideOnModel(x, y, radius, depth, nx, ny, hit) {
    const limit = radius * 1.8;
    if (depth > limit) return false;
    const heading = Math.atan2(ny, nx);
    for (const offset of [0, .45, -.45, .9, -.9]) {
      const ax = Math.cos(heading + offset), ay = Math.sin(heading + offset);
      for (let step = depth + .45; step <= limit + 1; step += 1) {
        // Never cross through the solid to reach clearance on its other side.
        if (modelDistance(x+ax*step*.5, y+ay*step*.5) <= 0) break;
        if (nearModel(x+ax*step, y+ay*step, radius)) continue;
        hit.nx = ax; hit.ny = ay; hit.depth = step;
        return true;
      }
    }
    return false;
  }
  return {view, contact, invalidate, slideOnModel, nearModel};
}
