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
    const drift = now * .00045 + p.phase;
    const damping = -Math.expm1(-2 * dt);
    const coupling = .55 + .65 * p.depth;
    p.vx += (Math.cos(drift) * (5 + 6 * p.depth) - p.vx) * damping - dx * coupling;
    p.vy += (-7 - 8 * p.depth + 3 * Math.sin(drift) - p.vy) * damping - dy * coupling;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.x < -p.size || p.x > width + p.size) p.x = p.x < 0 ? width + p.radius : -p.radius;
    if (p.y < -p.size || p.y > height + p.size) p.y = p.y < 0 ? height + p.radius : -p.radius;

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
