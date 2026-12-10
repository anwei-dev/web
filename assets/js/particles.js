import { createObstacles } from './particle-obstacles.js';
import { createSculptureSilhouette } from './sculpture-silhouette.js';

import { planPaths } from './particle-paths.js';

export function mountParticles(layer) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const silhouette = createSculptureSilhouette();
  const obstacles = createObstacles(silhouette.mask, schedule);
  const hit = {depth: 0, nx: 0, ny: 0};
  const motes = Array.from(layer.children, el => {
    const depth = Math.random(), size = 13 + depth * 14;
    el.style.opacity = (.65 + depth * .32).toFixed(2);
    el.style.setProperty('--glint-delay', (-5.2 * Math.random()).toFixed(2) + 's');
    el.hidden = true;
    return {el, depth, size, radius: size * .15 + 1, x: 0, y: 0, vx: 0, vy: 0,
      attractionStarted: null, heading: Math.random() * Math.PI * 2, phase: Math.random() * Math.PI * 2, placed: false, shineUntil: 0};
  });
  let width = 0, height = 0, count = 0, frame = 0, lastTime = null;
  let lastX = window.scrollX, lastY = window.scrollY;
  const seedDeadline = performance.now() + 250;
  let seeded = false;
  layer.classList.add('simulated');
  let cursor = null, press = null, timer = 0, gathering = false;
  const burstDuration = 1500, burstClearance = 320;
  const attractionRadius = 320, attractionDuration = 1300;
  const maxCursorSpeed = 1400;
  let lastScroll = -Infinity, nextLayout = 0, burstUntil = 0;
  const rays = document.createElement('span');
  rays.className = 'dust-rays';
  for (let i = 0; i < 12; i++) {
    const ray = rays.appendChild(document.createElement('em'));
    ray.style.setProperty('--angle', (i * 30 + Math.sin(i) * 8) + 'deg');
    ray.style.setProperty('--reach', (78 + (i * 37) % 82) + 'px');
  }
  layer.append(rays);

  function cancelHold() {
    clearTimeout(timer);
    press = null;
    gathering = false;
    rays.classList.remove('charging');
  }
  window.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    const time = performance.now();
    const interval = Math.max(8, time - (cursor?.time ?? time));
    const vx = cursor ? (e.clientX - cursor.x) * 1000 / interval : 0;
    const vy = cursor ? (e.clientY - cursor.y) * 1000 / interval : 0;
    const limit = Math.max(1, Math.hypot(vx, vy) / maxCursorSpeed);
    cursor = {x: e.clientX, y: e.clientY, time, vx: vx / limit, vy: vy / limit};
    if (press && !gathering && Math.hypot(cursor.x - press.x, cursor.y - press.y) > 5) cancelHold();
    if (gathering) {
      rays.style.transform = 'translate(' + cursor.x + 'px,' + cursor.y + 'px)';
      schedule();
    }
  }, {passive: true});
  window.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    cancelHold();
    cursor = press = {x: e.clientX, y: e.clientY, time: performance.now(), vx: 0, vy: 0};
    rays.style.transform = 'translate(' + cursor.x + 'px,' + cursor.y + 'px)';
    rays.classList.remove('releasing');
    rays.classList.add('charging');
    timer = setTimeout(() => { if (press) { gathering = true; schedule(); } }, 750);
  }, {passive: true});
  window.addEventListener('pointerup', e => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    if (gathering && cursor) {
      const now = performance.now();
      burstUntil = now + burstDuration;
      const rotation = Math.random() * Math.PI * 2;
      for (let i = 0; i < count; i++) {
        const p = motes[i];
        if (!p.placed) continue;
        const angle = rotation + 2 * Math.PI * i / count;
        const speed = Math.hypot(width, height) * (.63 + .36 * p.depth);
        p.x = cursor.x;
        p.y = cursor.y;
        p.vx = Math.cos(angle) * speed;
        p.vy = Math.sin(angle) * speed;
        p.shineUntil = now + 500;
        if (reduced.matches && p.home) { p.x = p.home.x; p.y = p.home.y; }
      }
      nextLayout = burstUntil;
      rays.classList.add('releasing');
    }
    cancelHold();
    schedule();
  });
  function leave() {
    cursor = null;
    cancelHold();
    for (const p of motes) p.attractionStarted = null;
  }
  window.addEventListener('blur', leave);
  window.addEventListener('pointercancel', leave);
  window.addEventListener('pointerout', e => { if (!e.relatedTarget) leave(); });

  function schedule() {
    if (!frame && !document.hidden) frame = requestAnimationFrame(paint);
  }

  function resize(w, h) {
    if (width && height) {
      for (const p of motes) { p.x *= w / width; p.y *= h / height; }
    }
    width = w;
    height = h;
    const scale = Math.max(.76, Math.min(1, .62 + Math.min(w, h) / 2200));
    for (const p of motes) {
      p.size = (13 + 14 * p.depth) * scale;
      p.radius = p.size * .15 + 1;
      p.el.style.width = p.el.style.height = p.size + 'px';
    }
    count = Math.min(motes.length, Math.max(18, Math.round(8 + w * h / 26000)));
    for (let i = count; i < motes.length; i++) {
      motes[i].el.hidden = true;
      motes[i].placed = false;
    }
    nextLayout = 0;
    obstacles.invalidate();
  }

  function place(p, sx, sy) {
    p.attractionStarted = null;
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

  function enterFromEdge(p, sx, sy, now) {
    // Check the entry corridor so a replacement cannot appear behind a title.
    for (let attempt = 0; attempt < 20; attempt++) {
      const horizontal = Math.random() * (width + height) < height;
      const sign = Math.random() < .5 ? 1 : -1;
      const x = horizontal ? (sign > 0 ? 0 : width) : Math.random() * width;
      const y = horizontal ? Math.random() * height : (sign > 0 ? 0 : height);
      const nx = horizontal ? sign : 0, ny = horizontal ? 0 : sign;
      if (obstacles.contact(x+sx, y+sy, p.radius, hit) ||
          obstacles.contact(x+sx+nx*p.size, y+sy+ny*p.size, p.radius, hit)) continue;
      p.attractionStarted = null;
      p.x = x - nx * .6 * p.size;
      p.y = y - ny * .6 * p.size;
      p.heading = Math.atan2(ny, nx) + (Math.random() - .5) * .8;
      p.vx = Math.cos(p.heading) * 35;
      p.vy = Math.sin(p.heading) * 35;
      p.path = p.home = null;
      p.freeUntil = now + 1600;
      p.shineUntil = p.nextKick = 0;
      p.entering = false;
      p.el.hidden = false;
      return;
    }
    p.entering = true;
    p.el.hidden = true;
    p.retryAt = now + 250;
  }

  function attractionField(now) {
    if (!cursor || now <= burstUntil) return null;
    const decay = Math.exp(-Math.max(0, now - cursor.time) / 110);
    const vx = cursor.vx * decay, vy = cursor.vy * decay;
    const speed = Math.hypot(vx, vy);
    return {x: cursor.x, y: cursor.y, vx, vy, strength: 48 * (1 + speed / maxCursorSpeed)};
  }

  function attract(p, field, dt, now) {
    if (!field) {
      p.attractionStarted = null;
      return;
    }
    const cx = field.x - p.x, cy = field.y - p.y;
    const distance = Math.hypot(cx, cy);
    if (distance >= attractionRadius) {
      p.attractionStarted = null;
      return;
    }
    // Continuous proximity consumes one attraction window, even when the cursor keeps moving.
    if (p.attractionStarted === null) p.attractionStarted = now;
    const remaining = 1 - (now - p.attractionStarted) / attractionDuration;
    if (remaining <= 0) return;
    const weight = dt * (1 - distance / attractionRadius) ** 2 * remaining;
    p.vx += (cx * field.strength + field.vx * 4) * weight;
    p.vy += (cy * field.strength + field.vy * 4) * weight;
  }

  function move(p, dt, now, sx, sy, dx, dy, field) {
    if (!p.placed) { place(p, sx, sy); if (!p.placed) return; }
    if (p.entering) {
      if (now >= p.retryAt) enterFromEdge(p, sx, sy, now);
      return;
    }
    if (gathering && cursor) {
      const blend = reduced.matches ? 1 : -Math.expm1(-9 * dt);
      p.x += (cursor.x - p.x) * blend;
      p.y += (cursor.y - p.y) * blend;
      p.vx = p.vy = 0;
      return;
    }
    const drift = now * .00045 + p.phase;
    const damping = -Math.expm1(-(now < burstUntil ? 1.3 : 2) * dt);
    const coupling = .55 + .65 * p.depth;
    p.heading += dt * .52 * Math.sin(drift);
    const cruise = 22 + 16 * p.depth;
    p.vx += (Math.cos(p.heading) * cruise - p.vx) * damping - dx * coupling;
    p.vy += (Math.sin(p.heading) * cruise - p.vy) * damping - dy * coupling;
    if (now > burstUntil && now - lastScroll > 220 && p.path) {
      let goal = p.path[p.waypoint];
      while (p.waypoint + 1 < p.path.length && Math.hypot(goal.x-p.x, goal.y-p.y) < 12)
        goal = p.path[++p.waypoint];
      const hx = goal.x - p.x, hy = goal.y - p.y;
      // A destination redistributes motes once. It must never anchor their drift.
      if (p.waypoint === p.path.length - 1 && Math.hypot(hx, hy) < 38) p.path = null;
      const pull = p.path ? dt * Math.min(5, 180 / Math.max(1, Math.hypot(hx, hy))) : 0;
      p.vx += hx * pull;
      p.vy += hy * pull;
    }
    attract(p, field, dt, now);
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.x < -p.size || p.x > width + p.size) p.x = p.x < 0 ? width + p.radius : -p.radius;
    if (p.y < -p.size || p.y > height + p.size) p.y = p.y < 0 ? height + p.radius : -p.radius;

    if (now < burstUntil - burstDuration + burstClearance && !reduced.matches) return;

    // Resolve in page coordinates so a moving line of type can also strike a mote.
    for (let pass = 0; pass < 3; pass++) {
      if (!obstacles.contact(p.x + sx, p.y + sy, p.radius, hit)) break;
      const {depth, nx, ny} = hit;
      const model = hit.model, liveModel = hit.liveModel;
      if (model) {
        p.path = p.home = null;
        p.freeUntil = now + 3200;
        // Only slide into nearby free space on this side of the surface.
        // A closed cavity has no such exit. Retire its mote offscreen.
        if (liveModel && !obstacles.slideOnModel(p.x+sx, p.y+sy, p.radius, depth, nx, ny, hit)) {
          enterFromEdge(p, sx, sy, now);
          return;
        }
      }
      const normalX = liveModel ? hit.nx : nx, normalY = liveModel ? hit.ny : ny;
      const correction = liveModel ? hit.depth : depth + .45;
      p.x += normalX * correction;
      p.y += normalY * correction;
      // Carry the new outward heading into free flight after rebound decays.
      const incidence = Math.cos(p.heading)*normalX + Math.sin(p.heading)*normalY;
      if (incidence < .3) p.heading = Math.atan2(Math.sin(p.heading) + (.6 - 2*incidence)*normalY,
        Math.cos(p.heading) + (.6 - 2*incidence)*normalX);
      if (dt > 0) {
        const normalSpeed = p.vx * normalX + p.vy * normalY;
        const wallSpeed = -(dx * normalX + dy * normalY) / dt;
        const rebound = 1.55 * (wallSpeed - normalSpeed);
        const push = Math.min(32, depth / dt) - normalSpeed;
        const kick = liveModel && now >= (p.nextKick || 0) ? 245 + Math.min(260, depth * 55) - normalSpeed : 0;
        const impulse = Math.min(liveModel ? 680 : 320, Math.max(0, rebound, push, kick));
        if (kick > 0) p.nextKick = now + 220;
        p.vx += normalX * impulse;
        p.vy += normalY * impulse;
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
      planPaths(motes.slice(0, count).filter(p => p.placed && !p.entering && !(now < p.freeUntil)), width, height,
        (x,y) => obstacles.contact(x+sx, y+sy, 7, hit) || obstacles.nearModel(x+sx, y+sy, 24));
      nextLayout = now + 6000;
    }
    const field = attractionField(now);
    for (let i = 0; i < count; i++) {
      const p = motes[i];
      const travel = Math.max(Math.abs(travelX + p.vx * dt), Math.abs(travelY + p.vy * dt));
      const clearing = now < burstUntil - burstDuration + burstClearance;
      const steps = clearing ? 1 : Math.min(24, Math.max(1, Math.ceil(travel / (1.5 * p.radius)), Math.ceil(dt * 60)));
      const stepX = travelX / steps, stepY = travelY / steps;
      for (let j = steps - 1; j >= 0; j--)
        move(p, dt / steps, now, sx - j * stepX, sy - j * stepY, stepX, stepY, field);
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
  return {
    invalidate: obstacles.invalidate,
    setStage(stage) {
      lastX = window.scrollX;
      lastY = window.scrollY;
      nextLayout = performance.now() + 225;
      for (const p of motes) p.path = null;
      obstacles.setStage(stage);
    },
    updateSurface(...pose) {
      silhouette.update(...pose);
      if (reduced.matches) schedule();
    }
  };
}
