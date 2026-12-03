import { createObstacles } from './particle-obstacles.js';
import { createSculptureSilhouette } from './sculpture-silhouette.js';

export function mountParticles(layer) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const silhouette = createSculptureSilhouette();
  const obstacles = createObstacles(silhouette.mask, schedule);
  const hit = {depth: 0, nx: 0, ny: 0};
  const motes = Array.from(layer.children, el => {
    const depth = Math.random(), size = 13 + depth * 14;
    el.style.width = el.style.height = size + 'px';
    el.style.opacity = (.65 + depth * .32).toFixed(2);
    el.style.setProperty('--glint-delay', (-5.2 * Math.random()).toFixed(2) + 's');
    el.hidden = true;
    return {el, depth, size, radius: size * .15 + 1, x: 0, y: 0, vx: 0, vy: 0,
      phase: Math.random() * Math.PI * 2, placed: false, shineUntil: 0};
  });
  let width = 0, height = 0, count = 0, frame = 0, lastTime = null;
  let lastX = window.scrollX, lastY = window.scrollY;
  const seedDeadline = performance.now() + 250;
  let seeded = false;
  layer.classList.add('simulated');
  let cursor = null, press = null, timer = 0, gathering = false;
  let lastScroll = -Infinity, nextLayout = 0, burstUntil = 0;
  const ring = document.createElement('span');
  ring.className = 'dust-ring';
  layer.append(ring);

  function cancelHold() {
    clearTimeout(timer);
    press = null;
    gathering = false;
    ring.classList.remove('charging');
  }
  window.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    cursor = {x: e.clientX, y: e.clientY};
    if (press && !gathering && Math.hypot(cursor.x - press.x, cursor.y - press.y) > 5) cancelHold();
    if (gathering) {
      ring.style.transform = 'translate(' + cursor.x + 'px,' + cursor.y + 'px)';
      schedule();
    }
  }, {passive: true});
  window.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    cancelHold();
    cursor = press = {x: e.clientX, y: e.clientY};
    ring.style.transform = 'translate(' + cursor.x + 'px,' + cursor.y + 'px)';
    ring.classList.add('charging');
    timer = setTimeout(() => { if (press) { gathering = true; schedule(); } }, 1500);
  }, {passive: true});
  window.addEventListener('pointerup', e => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    if (gathering && cursor) {
      burstUntil = performance.now() + 950;
      for (const p of motes.slice(0, count)) {
        if (!p.placed || !p.home) continue;
        p.x = cursor.x;
        p.y = cursor.y;
        p.vx = (p.home.x - p.x) * 2.5;
        p.vy = (p.home.y - p.y) * 2.5;
        p.shineUntil = performance.now() + 380;
        if (reduced.matches) { p.x = p.home.x; p.y = p.home.y; }
      }
      if (!reduced.matches) {
        ring.firstElementChild?.remove();
        const wave = ring.appendChild(document.createElement('b'));
        wave.addEventListener('animationend', () => wave.remove(), {once:true});
      }
    }
    cancelHold();
    schedule();
  });
  function leave() { cursor = null; cancelHold(); }
  window.addEventListener('blur', leave);
  window.addEventListener('pointercancel', leave);
  window.addEventListener('pointerout', e => { if (!e.relatedTarget) leave(); });

  // Give each particle a different patch of open paper to drift toward.
  function distribute(sx, sy) {
    const cols = Math.min(count, Math.max(1, Math.round(Math.sqrt(count * width / height))));
    const rows = Math.ceil(count / cols);
    const available = motes.slice(0, count);
    for (let row = 0, assigned = 0; row < rows; row++) {
      const cells = Math.round((row + 1) * count / rows) - assigned;
      for (let col = 0; col < cells; col++) {
        let x, y, clear = false;
        for (let n = 0; n < 24 && !clear; n++) {
          x = (col + .12 + Math.random() * .76) * width / cells;
          y = (row + .12 + Math.random() * .76) * height / rows;
          clear = !obstacles.contact(x + sx, y + sy, 7, hit);
        }
        let nearest = 0;
        for (let i = 1; i < available.length; i++) {
          const a = available[i], b = available[nearest];
          if (Math.hypot(a.x-x,a.y-y) < Math.hypot(b.x-x,b.y-y)) nearest = i;
        }
        const [p] = available.splice(nearest, 1);
        p.home = clear ? {x,y} : {x:p.x,y:p.y};
      }
      assigned += cells;
    }
  }

  function schedule() {
    if (!frame && !document.hidden) frame = requestAnimationFrame(paint);
  }

  function resize(w, h) {
    if (width && height) {
      for (const p of motes) { p.x *= w / width; p.y *= h / height; }
    }
    width = w;
    height = h;
    count = Math.min(motes.length, Math.max(18, Math.round(8 + w * h / 26000)));
    for (let i = count; i < motes.length; i++) {
      motes[i].el.hidden = true;
      motes[i].placed = false;
    }
    nextLayout = 0;
    obstacles.invalidate();
  }

  function place(p, sx, sy) {
    let best = -1;
    const spacing = Math.min(90, width / 7);
    for (let attempt = 0; attempt < 32; attempt++) {
      const x = Math.random() * width, y = Math.random() * height;
      if (obstacles.contact(x + sx, y + sy, p.radius + 5, hit)) continue;
      let nearest = spacing * spacing;
      for (const other of motes) if (other.placed && other !== p) {
        nearest = Math.min(nearest, (other.x - x) ** 2 + (other.y - y) ** 2);
      }
      if (nearest > best) { p.x = x; p.y = y; best = nearest; }
      if (best >= spacing * spacing) break;
    }
    p.placed = best >= 0;
    p.vx = p.vy = 0;
    p.el.hidden = !p.placed;
  }

  function move(p, dt, now, sx, sy, dx, dy) {
    if (!p.placed) { place(p, sx, sy); if (!p.placed) return; }
    if (gathering && cursor) {
      const blend = reduced.matches ? 1 : -Math.expm1(-9 * dt);
      p.x += (cursor.x - p.x) * blend;
      p.y += (cursor.y - p.y) * blend;
      p.vx = p.vy = 0;
      return;
    }
    const drift = now * .00045 + p.phase;
    const damping = -Math.expm1(-2 * dt);
    const coupling = .55 + .65 * p.depth;
    p.vx += (Math.cos(drift) * (5 + 6 * p.depth) - p.vx) * damping - dx * coupling;
    p.vy += (-7 - 8 * p.depth + 3 * Math.sin(drift) - p.vy) * damping - dy * coupling;
    if (now - lastScroll > 220 && p.home) {
      const hx = p.home.x - p.x, hy = p.home.y - p.y;
      const pull = dt * Math.min(1.25, 115 / Math.max(1, Math.hypot(hx, hy)));
      p.vx += hx * pull;
      p.vy += hy * pull;
    }
    if (cursor && now > burstUntil) {
      const cx = cursor.x - p.x, cy = cursor.y - p.y, distance = Math.hypot(cx, cy);
      const pull = dt * 10 * Math.max(0, 1 - distance / 165) ** 2;
      p.vx += cx * pull;
      p.vy += cy * pull;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.x < -p.size || p.x > width + p.size) p.x = p.x < 0 ? width + p.radius : -p.radius;
    if (p.y < -p.size || p.y > height + p.size) p.y = p.y < 0 ? height + p.radius : -p.radius;

    if (now < burstUntil - 800 && !reduced.matches) return;

    // Resolve in page coordinates so a moving line of type can also strike a mote.
    for (let pass = 0; pass < 3; pass++) {
      if (!obstacles.contact(p.x + sx, p.y + sy, p.radius, hit)) break;
      const {depth, nx, ny} = hit;
      p.x += nx * (depth + .45);
      p.y += ny * (depth + .45);
      if (dt > 0) {
        const normalSpeed = p.vx * nx + p.vy * ny;
        const wallSpeed = -(dx * nx + dy * ny) / dt;
        const rebound = 1.55 * (wallSpeed - normalSpeed);
        const push = Math.min(32, depth / dt) - normalSpeed;
        const impulse = Math.min(320, Math.max(0, rebound, push));
        p.vx += nx * impulse;
        p.vy += ny * impulse;
        if (impulse > 8) p.shineUntil = now + 190;
      }
    }
  }

  function paint(now) {
    frame = 0;
    if (!width || !height || document.hidden) return;
    const sx = window.scrollX, sy = window.scrollY;
    const elapsed = lastTime === null ? 0 : Math.min(.06, (now - lastTime) / 1000);
    const dt = reduced.matches ? 0 : elapsed;
    const dx = sx - lastX, dy = sy - lastY;
    // For an anchor jump, resolve at the destination without a screen-sized impulse.
    const pan = dt > 0 && Math.abs(dx) < width * .55 && Math.abs(dy) < height * .55;
    const travelX = pan ? dx : 0, travelY = pan ? dy : 0;
    const ready = obstacles.view(sx, sy, width, height);
    if (!seeded && !ready && now < seedDeadline) { schedule(); return; }
    seeded = true;
    if (dx || dy) { lastScroll = now; nextLayout = now + 225; if (press) cancelHold(); }
    if (now >= nextLayout && !gathering) {
      for (const p of motes.slice(0, count)) if (!p.placed) place(p, sx, sy);
      distribute(sx, sy);
      nextLayout = now + 6000;
    }
    for (let i = 0; i < count; i++) {
      const p = motes[i];
      const travel = Math.max(Math.abs(travelX + p.vx * dt), Math.abs(travelY + p.vy * dt));
      const steps = Math.min(24, Math.max(1, Math.ceil(travel / (1.5 * p.radius)), Math.ceil(dt * 60)));
      const stepX = travelX / steps, stepY = travelY / steps;
      for (let j = steps - 1; j >= 0; j--)
        move(p, dt / steps, now, sx - j * stepX, sy - j * stepY, stepX, stepY);
      if (!p.placed) continue;
      p.el.classList.toggle('contact', !reduced.matches && now < p.shineUntil);
      p.el.style.transform = 'translate3d(' + (p.x - p.size / 2).toFixed(2) + 'px,' + (p.y - p.size / 2).toFixed(2) + 'px,0)';
    }
    lastTime = now;
    lastX = sx;
    lastY = sy;
    if (!reduced.matches) schedule();
  }

  new ResizeObserver(([entry]) => resize(entry.contentRect.width, entry.contentRect.height)).observe(layer);
  window.addEventListener('scroll', schedule, {passive: true});
  function reset() {
    leave();
    cancelAnimationFrame(frame);
    frame = 0;
    lastTime = null;
    lastX = window.scrollX;
    lastY = window.scrollY;
    for (const p of motes) { p.vx = p.vy = p.shineUntil = 0; }
    schedule();
  }
  document.addEventListener('visibilitychange', reset);
  reduced.addEventListener('change', reset);
  return (...pose) => {
    silhouette.update(...pose);
    if (reduced.matches) schedule();
  };
}
