import { createRenderer } from './sculpture-renderer.js';

export function mountViewer(root, paintBackdrop) {
  const stage = root.querySelector('.model-stage');
  const canvas = root.querySelector('.model-surface');
  const poster = root.querySelector('.model-poster');
  const hint = root.querySelector('.model-hint');
  const controls = root.querySelector('.model-tools');
  const flowButton = root.querySelector('[data-flow]');
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  let playing = !preference.matches;
  let plate = root.dataset.sculpture;
  let renderer = null;
  let visible = false;
  let needsDraw = true;
  let frame = 0;
  let lastDraw = null;
  let time = 0;
  let yaw = 0;
  let pitch = 0;
  let drag = null;

  function sizeBuffer() {
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    if (!width || !height) return;
    // Bound fragment work on high-DPI screens; the CSS viewport keeps its full size.
    const ratio = Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(900000 / (width * height)));
    const w = Math.max(1, Math.round(width * ratio));
    const h = Math.max(1, Math.round(height * ratio));
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
  }

  function setPresentation(live) {
    canvas.hidden = !live;
    poster.hidden = live;
    controls.hidden = !live;
    hint.textContent = live ? '拖动旋转' : '静帧预览';
    hint.hidden = false;
  }

  function schedule() {
    if (!frame && visible && !document.hidden && renderer) frame = requestAnimationFrame(render);
  }

  function render(now) {
    frame = 0;
    const moving = playing && !drag;
    const delta = lastDraw === null ? 0 : now - lastDraw;
    if (needsDraw || lastDraw === null || delta >= 32) {
      if (moving) {
        const step = Math.min(delta, 100) / 1000;
        time += step;
        yaw = (yaw + step * .16) % (2 * Math.PI);
      }
      renderer.draw(time, yaw, pitch);
      if (paintBackdrop) paintBackdrop(time);
      if (canvas.hidden) setPresentation(true);
      lastDraw = now;
      needsDraw = false;
    }
    if (moving) schedule();
  }

  function invalidate() {
    needsDraw = true;
    schedule();
  }

  function syncPlayback() {
    cancelAnimationFrame(frame);
    frame = 0;
    lastDraw = null;
    flowButton.textContent = playing ? '暂停流动' : '开始流动';
    invalidate();
  }

  function fallback() {
    renderer = null;
    drag = null;
    canvas.classList.remove('dragging');
    syncPlayback();
    setPresentation(false);
    poster.src = '/plates/' + plate + '.webp';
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

  function reset() {
    yaw = 0;
    pitch = 0;
    syncPlayback();
  }

  function turn(horizontal, vertical) {
    yaw = (yaw + horizontal) % (2 * Math.PI);
    pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, pitch + vertical));
    invalidate();
  }

  canvas.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    drag = {
      id: event.pointerId, x: event.clientX, y: event.clientY,
      radiansPerPixel: 4.8 / Math.min(stage.clientWidth, stage.clientHeight)
    };
    canvas.setPointerCapture(event.pointerId);
    canvas.classList.add('dragging');
    syncPlayback();
  });
  canvas.addEventListener('pointermove', event => {
    if (!drag || drag.id !== event.pointerId) return;
    turn((event.clientX - drag.x) * drag.radiansPerPixel, (event.clientY - drag.y) * drag.radiansPerPixel);
    drag.x = event.clientX;
    drag.y = event.clientY;
  });
  // Implicit release on pointerup and pointercancel both end here.
  canvas.addEventListener('lostpointercapture', () => {
    drag = null;
    canvas.classList.remove('dragging');
    syncPlayback();
  });
  canvas.addEventListener('keydown', event => {
    const steps = { ArrowLeft: [-.18, 0], ArrowRight: [.18, 0], ArrowUp: [0, -.18], ArrowDown: [0, .18] };
    if (steps[event.key]) turn(...steps[event.key]);
    else if (event.key === 'Home') reset();
    else return;
    event.preventDefault();
  });
  flowButton.addEventListener('click', () => {
    playing = !playing;
    syncPlayback();
  });
  root.querySelector('[data-reset]').addEventListener('click', reset);
  preference.addEventListener('change', () => {
    playing = !preference.matches;
    syncPlayback();
  });

  const switches = root.querySelectorAll('[data-plate]');
  for (const button of switches) {
    button.addEventListener('click', () => {
      if (plate === button.dataset.plate) return;
      plate = button.dataset.plate;
      root.dataset.sculpture = plate;
      poster.alt = button.dataset.title;
      poster.src = '/plates/' + plate + (renderer ? '-sm.webp' : '.webp');
      canvas.setAttribute('aria-label', poster.alt + '，交互三维雕塑。拖动或使用方向键旋转，Home 键复位。');
      root.querySelector('#hero-name').textContent = poster.alt;
      root.querySelector('#hero-link').href = button.dataset.url;
      for (const item of switches) item.setAttribute('aria-pressed', String(item === button));
      if (renderer) renderer.setPlate(plate);
      time = 0;
      reset();
    });
  }

  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    fallback();
  });
  canvas.addEventListener('webglcontextrestored', initialiseGL);
  document.addEventListener('visibilitychange', syncPlayback);
  new ResizeObserver(() => {
    sizeBuffer();
    invalidate();
  }).observe(stage);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncPlayback();
  }).observe(stage);
  initialiseGL();
}
