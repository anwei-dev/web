import { bindGestures } from './sculpture-gestures.js';
import { createRenderer, morphSeconds } from './sculpture-renderer.js';
import { SculptureOrbit } from './sculpture-orbit.js';

export function mountViewer(root, paintBackdrop, exhibits) {
  const stage = root.querySelector('.model-stage');
  const canvas = root.querySelector('.model-surface');
  const poster = root.querySelector('.model-poster');
  const grip = root.querySelector('.model-grip');
  const plateQuery = new URL(poster.src).search;
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  const orbit = new SculptureOrbit();
  orbit.reduced = preference.matches;
  let plate = root.dataset.sculpture;
  let renderer = null;
  let visible = false;
  let needsDraw = true;
  let frame = 0;
  let lastDraw = null;
  let time = 0;
  let exhibitTimer = 0;
  const gestures = bindGestures(root, orbit, invalidate, activityChanged);

  function sizeBuffer() {
    const width = stage.clientWidth, height = stage.clientHeight;
    if (!width || !height) return;
    stage.style.setProperty('--grip-size', Math.round(.80 * Math.min(width, height)) + 'px');
    const density = Math.max(1.35, window.devicePixelRatio || 1);
    const ratio = Math.min(density, 2.5, Math.sqrt(2400000 / (width * height)));
    const w = Math.max(1, Math.round(width * ratio));
    const h = Math.max(1, Math.round(height * ratio));
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
  }

  function setPresentation(live) {
    canvas.hidden = grip.hidden = !live;
    poster.hidden = live;
    if (live) stage.querySelectorAll('.outgoing-poster').forEach(img => img.remove());
  }

  function schedule() {
    if (!frame && visible && !document.hidden && renderer) frame = requestAnimationFrame(render);
  }

  function render(now) {
    frame = 0;
    const delta = lastDraw === null ? 0 : now - lastDraw;
    const interval = orbit.drag || orbit.coasting || renderer.transitioning ? 15 : 32;
    if (needsDraw || lastDraw === null || delta >= interval) {
      const step = Math.min(delta, 100) / 1000;
      orbit.inertia = renderer.inertia;
      orbit.advance(now);
      if (!orbit.reduced && !orbit.drag) time += step;
      const light = document.documentElement.dataset.theme !== 'dark';
      renderer.draw(time, orbit.rotation, orbit.drag ? 0 : step, light ? 1 : 0);
      if (paintBackdrop) paintBackdrop(time, light);
      if (canvas.hidden) setPresentation(true);
      lastDraw = now;
      needsDraw = false;
    }
    if (!orbit.reduced || orbit.drag || renderer.transitioning) schedule();
  }

  function invalidate() {
    needsDraw = true;
    schedule();
  }

  function activityChanged() {
    clearTimeout(exhibitTimer);
    if (exhibits.length > 1 && visible && !document.hidden && !gestures.held) {
      exhibitTimer = setTimeout(nextExhibit, 5000 + Math.random() * 5000);
    }
    invalidate();
  }

  async function dissolvePoster(selected) {
    const next = new Image();
    next.src = '/plates/' + selected + '.webp' + plateQuery;
    try { await next.decode(); } catch { return; }
    if (plate !== selected || renderer) return;
    const outgoing = poster.cloneNode();
    poster.src = next.src;
    if (preference.matches || !poster.animate) return;
    outgoing.classList.add('outgoing-poster');
    outgoing.alt = '';
    stage.insertBefore(outgoing, canvas);
    const timing = {duration: morphSeconds * 1000, easing: 'ease-in-out'};
    poster.animate([{opacity: 0}, {opacity: 1}], timing);
    const fade = outgoing.animate([{opacity: 1}, {opacity: 0}], {...timing, fill: 'forwards'});
    fade.onfinish = () => outgoing.remove();
  }

  function nextExhibit() {
    if (!visible || document.hidden || gestures.held) return;
    const others = exhibits.filter(item => item.plate !== plate);
    const next = others[Math.floor(Math.random() * others.length)];
    plate = next.plate;
    root.dataset.sculpture = plate;
    poster.alt = next.title;
    grip.setAttribute('aria-label', next.title + '，交互三维雕塑。可用方向键旋转，Home 键复位。');
    if (renderer) renderer.setPlate(plate, !orbit.reduced);
    else dissolvePoster(plate);
    activityChanged();
  }

  function syncVisibility() {
    if (document.hidden) gestures.cancel();
    if (!visible || document.hidden) {
      cancelAnimationFrame(frame);
      frame = 0;
      lastDraw = orbit.lastTime = null;
    }
    activityChanged();
  }

  function fallback() {
    renderer = null;
    gestures.cancel();
    cancelAnimationFrame(frame);
    frame = 0;
    lastDraw = orbit.lastTime = null;
    setPresentation(false);
    poster.src = '/plates/' + plate + '.webp' + plateQuery;
    activityChanged();
  }

  function initialiseGL() {
    try {
      const gl = canvas.getContext('webgl', {
        alpha: true, depth: true, antialias: true, powerPreference: 'low-power'
      });
      if (!gl) {
        fallback();
        return;
      }
      renderer = createRenderer(gl);
      renderer.setPlate(plate);
      orbit.inertia = renderer.inertia;
      sizeBuffer();
      invalidate();
    } catch (error) {
      console.warn('三维展品已切换到静帧预览。', error);
      fallback();
    }
  }

  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    fallback();
  });
  canvas.addEventListener('webglcontextrestored', initialiseGL);
  preference.addEventListener('change', () => {
    gestures.cancel();
    orbit.reduced = preference.matches;
    if (orbit.reduced) {
      orbit.stop();
      if (renderer?.transitioning) renderer.setPlate(plate);
    }
    activityChanged();
  });
  window.addEventListener('blur', () => {
    if (gestures.held) {
      gestures.cancel();
      activityChanged();
    }
  });
  document.addEventListener('visibilitychange', syncVisibility);
  new MutationObserver(invalidate).observe(document.documentElement, {attributes: true, attributeFilter: ['data-theme']});
  new ResizeObserver(() => {
    sizeBuffer();
    invalidate();
  }).observe(stage);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncVisibility();
  }).observe(stage);
  initialiseGL();
}
