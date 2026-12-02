import { createRenderer } from './sculpture-renderer.js';
import { SculptureOrbit } from './sculpture-orbit.js';

export function mountViewer(root, paintBackdrop) {
  const stage = root.querySelector('.model-stage');
  const canvas = root.querySelector('.model-surface');
  const poster = root.querySelector('.model-poster');
  const hint = root.querySelector('.model-hint');
  const plateQuery = new URL(poster.src).search;
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  const orbit = new SculptureOrbit();
  let plate = root.dataset.sculpture;
  let renderer = null;
  let visible = false;
  let needsDraw = true;
  let frame = 0;
  let lastDraw = null;
  let time = 0;

  function sizeBuffer() {
    const width = stage.clientWidth, height = stage.clientHeight;
    if (!width || !height) return;
    const density = Math.max(1.35, window.devicePixelRatio || 1);
    const ratio = Math.min(density, 2.5, Math.sqrt(2400000 / (width * height)));
    const w = Math.max(1, Math.round(width * ratio));
    const h = Math.max(1, Math.round(height * ratio));
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
  }

  function setPresentation(live) {
    canvas.hidden = !live;
    poster.hidden = live;
    hint.textContent = live ? '拖动旋转' : '静帧预览';
    hint.hidden = false;
    if (live) stage.querySelectorAll('.outgoing-poster').forEach(img => img.remove());
  }

  function schedule() {
    if (!frame && visible && !document.hidden && renderer) frame = requestAnimationFrame(render);
  }

  function render(now) {
    frame = 0;
    const drifting = !preference.matches && !orbit.drag;
    const delta = lastDraw === null ? 0 : now - lastDraw;
    const interval = orbit.coasting || renderer.transitioning ? 15 : 32;
    if (needsDraw || lastDraw === null || delta >= interval) {
      const step = Math.min(delta, 100) / 1000;
      if (drifting) {
        time += step;
        orbit.advance(step);
      }
      const light = document.documentElement.dataset.theme !== 'dark';
      renderer.draw(time, orbit.yaw, orbit.pitch, step, light ? 1 : 0);
      if (paintBackdrop) paintBackdrop(time, light);
      if (canvas.hidden) setPresentation(true);
      lastDraw = now;
      needsDraw = false;
    }
    if (drifting || renderer.transitioning) schedule();
  }

  function invalidate() {
    needsDraw = true;
    schedule();
  }

  function syncPlayback() {
    cancelAnimationFrame(frame);
    frame = 0;
    lastDraw = null;
    invalidate();
  }

  function stopGesture() {
    const id = orbit.drag?.id;
    orbit.stop();
    if (id !== undefined && canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    canvas.classList.remove('dragging');
  }

  function fallback() {
    renderer = null;
    stopGesture();
    syncPlayback();
    setPresentation(false);
    poster.src = '/plates/' + plate + '.webp' + plateQuery;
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
      sizeBuffer();
      syncPlayback();
    } catch (error) {
      console.warn('三维展品已切换到静帧预览。', error);
      fallback();
    }
  }

  canvas.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    orbit.grab(event, Math.min(stage.clientWidth, stage.clientHeight));
    canvas.setPointerCapture(event.pointerId);
    canvas.classList.add('dragging');
    syncPlayback();
  });
  canvas.addEventListener('pointermove', event => {
    if (orbit.drag?.id !== event.pointerId) return;
    orbit.track(event);
    invalidate();
  });
  function finishGesture(event) {
    if (orbit.drag?.id !== event.pointerId) return;
    const released = event.type === 'pointerup';
    if (released) orbit.track(event);
    orbit.release(event, released && !preference.matches);
    canvas.classList.remove('dragging');
    syncPlayback();
  }
  canvas.addEventListener('pointerup', finishGesture);
  canvas.addEventListener('pointercancel', finishGesture);
  canvas.addEventListener('lostpointercapture', finishGesture);
  canvas.addEventListener('keydown', event => {
    const steps = { ArrowLeft: [-.18, 0], ArrowRight: [.18, 0], ArrowUp: [0, -.18], ArrowDown: [0, .18] };
    if (steps[event.key]) orbit.turn(...steps[event.key]);
    else if (event.key === 'Home') { orbit.stop(); orbit.pitch = orbit.yaw = 0; }
    else return;
    event.preventDefault();
    invalidate();
  });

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
    poster.animate([{opacity: 0}, {opacity: 1}], {duration: 260});
    const fade = outgoing.animate([{opacity: 1}, {opacity: 0}], {duration: 260, fill: 'forwards'});
    fade.onfinish = () => outgoing.remove();
  }

  const switches = root.querySelectorAll('[data-plate]');
  for (const button of switches) {
    button.addEventListener('click', () => {
      if (plate === button.dataset.plate) return;
      plate = button.dataset.plate;
      root.dataset.sculpture = plate;
      poster.alt = button.dataset.title;
      canvas.setAttribute('aria-label', poster.alt + '，交互三维雕塑。拖动或使用方向键旋转，Home 键复位。');
      root.querySelector('#hero-name').textContent = poster.alt;
      root.querySelector('#hero-link').href = button.dataset.url;
      for (const item of switches) item.setAttribute('aria-pressed', String(item === button));
      if (renderer) {
        renderer.setPlate(plate, !preference.matches);
        invalidate();
      } else {
        dissolvePoster(plate);
      }
    });
  }

  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    fallback();
  });
  canvas.addEventListener('webglcontextrestored', initialiseGL);
  preference.addEventListener('change', () => {
    stopGesture();
    if (preference.matches && renderer?.transitioning) renderer.setPlate(plate);
    syncPlayback();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopGesture();
    syncPlayback();
  });
  new MutationObserver(invalidate).observe(document.documentElement, {attributes: true, attributeFilter: ['data-theme']});
  new ResizeObserver(() => {
    sizeBuffer();
    invalidate();
  }).observe(stage);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (!visible) stopGesture();
    syncPlayback();
  }).observe(stage);
  initialiseGL();
}
