import { bindGestures } from './sculpture-gestures.js';
import { createRenderer, detailLevels, morphSeconds } from './sculpture-renderer.js';
import { SculptureOrbit } from './sculpture-orbit.js';

export function mountViewer(root, exhibits) {
  const stage = root.querySelector('.model-stage');
  const canvas = root.querySelector('.model-surface');
  const poster = root.querySelector('.model-poster');
  const grip = root.querySelector('.model-grip');
  const dust = root.parentElement.querySelector('.dust');
  const plateQuery = new URL(poster.src).search;
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  const orbit = new SculptureOrbit();
  orbit.reduced = preference.matches;
  let plate = root.dataset.sculpture;
  let renderer = null;
  let triedGL = false;
  let visible = false;
  let frame = 0;
  let lastDraw = null;
  let time = 0;
  let exhibitTimer = 0;
  let scrollTimer = 0;
  let queued = null;
  let worker = null;
  let workerURL = root.dataset.meshWorker;
  let surfaceWidth = 0, surfaceHeight = 0;
  let detail = orbit.reduced ? detailLevels.length - 1 : 2;
  let sampleTime = 0, sampleFrames = 0, smoothTime = 0;
  let promoteAfter = 0;
  const gestures = bindGestures(root, orbit, schedule, activityChanged);

  function measure(width, height) {
    if (!width || !height) return;
    const shorter = Math.min(width, height);
    stage.style.setProperty('--grip-size', Math.round(.80 * shorter) + 'px');
    // Keep a margin for deformation while avoiding the empty ends of a wide stage.
    surfaceWidth = Math.min(width, shorter * 1.16);
    surfaceHeight = Math.min(height, shorter * 1.16);
    canvas.style.width = surfaceWidth + 'px';
    canvas.style.height = surfaceHeight + 'px';
    sizeBuffer();
  }

  function sizeBuffer() {
    if (!surfaceWidth || !surfaceHeight) return;
    const {density, maxEdge} = detailLevels[detail];
    const nativeDensity = window.devicePixelRatio || 1;
    const targetDensity = detail === detailLevels.length - 1 ? Math.max(1.35, nativeDensity) : nativeDensity;
    const ratio = Math.min(targetDensity, density, maxEdge / Math.max(surfaceWidth, surfaceHeight));
    const w = Math.max(1, Math.round(surfaceWidth * ratio));
    const h = Math.max(1, Math.round(surfaceHeight * ratio));
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    // Reserve the finest tessellation for surfaces large enough to show it.
    const shortEdge = Math.min(w, h);
    const meshDetail = shortEdge < 380 ? 1 : shortEdge < 750 ? 2 : 3;
    renderer?.resize(Math.min(detail, meshDetail));
  }

  function adaptDetail(delta, now) {
    sampleTime += Math.min(delta, 250);
    sampleFrames++;
    if (sampleTime < 600 || sampleFrames < 4) return;
    const average = sampleTime / sampleFrames;
    smoothTime = average < 17.5 ? smoothTime + sampleTime : 0;
    sampleTime = sampleFrames = 0;
    if (average > 19.5 && detail > 0) {
      detail--;
      promoteAfter = now + 20000;
    } else if (smoothTime >= 4000 && detail < detailLevels.length - 1 && now >= promoteAfter && !renderer.transitioning) {
      detail++;
    } else return;
    smoothTime = 0;
    sizeBuffer();
  }

  function setPresentation(live) {
    canvas.hidden = grip.hidden = !live;
    poster.hidden = live;
    if (live) stage.querySelectorAll('.outgoing-poster').forEach(img => img.remove());
  }

  function schedule() {
    if (!frame && visible && !document.hidden && (!scrollTimer || orbit.drag) && renderer)
      frame = requestAnimationFrame(render);
  }

  function render(now) {
    frame = 0;
    const delta = lastDraw === null ? 0 : now - lastDraw;
    if (delta > 0 && !orbit.reduced) adaptDetail(delta, now);
    const step = orbit.reduced || orbit.drag ? 0 : delta / 1000;
    orbit.inertia = renderer.inertia;
    orbit.advance(now);
    time += step;
    const light = document.documentElement.dataset.theme !== 'dark';
    renderer.draw(time, orbit.rotation, step, light ? 1 : 0);
    if (canvas.hidden) setPresentation(true);
    lastDraw = now;
    if (!orbit.reduced || orbit.drag || renderer.transitioning) schedule();
  }

  function stopFrames() {
    cancelAnimationFrame(frame);
    frame = 0;
    sampleTime = sampleFrames = smoothTime = 0;
    lastDraw = orbit.lastTime = null;
  }

  function disableWorker() {
    worker?.terminate();
    worker = null;
    workerURL = null;
  }

  function queueExhibit() {
    const others = exhibits.filter(item => item.plate !== plate);
    queued = {...others[Math.floor(Math.random() * others.length)], mesh: null};
    if (!renderer || !workerURL) return;
    try {
      if (!worker) {
        worker = new Worker(workerURL);
        worker.onmessage = ({data}) => {
          if (queued?.plate === data.plate) queued.mesh = data.mesh;
        };
        worker.onerror = disableWorker;
      }
      worker.postMessage(queued.plate);
    } catch {
      disableWorker();
    }
  }

  function activityChanged() {
    clearTimeout(exhibitTimer);
    const active = visible && !document.hidden && !scrollTimer;
    dust?.classList.toggle('moving', active && !orbit.reduced && !orbit.drag);
    if (exhibits.length > 1 && active && !gestures.held) {
      if (!queued) queueExhibit();
      exhibitTimer = setTimeout(nextExhibit, 5000 + Math.random() * 5000);
    }
    schedule();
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
    if (!visible || document.hidden || scrollTimer || gestures.held || !queued) return;
    const next = queued;
    queued = null;
    plate = next.plate;
    root.dataset.sculpture = plate;
    poster.alt = next.title;
    grip.setAttribute('aria-label', next.title + '，交互三维雕塑。可用方向键旋转，Home 键复位。');
    if (renderer) renderer.setPlate(plate, !orbit.reduced, next.mesh);
    else dissolvePoster(plate);
    activityChanged();
  }

  function syncVisibility() {
    if (document.hidden) gestures.cancel();
    if (!visible || document.hidden) {
      clearTimeout(scrollTimer);
      scrollTimer = 0;
      stopFrames();
    } else if (!triedGL) {
      triedGL = true;
      initialiseGL();
    }
    activityChanged();
  }

  function fallback() {
    renderer = null;
    gestures.cancel();
    stopFrames();
    setPresentation(false);
    poster.src = '/plates/' + plate + '.webp' + plateQuery;
    activityChanged();
  }

  function initialiseGL() {
    try {
      if (!surfaceWidth) measure(stage.clientWidth, stage.clientHeight);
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
      schedule();
    } catch (error) {
      console.warn('三维展品已切换到静帧预览。', error);
      fallback();
    }
  }

  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    fallback();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    triedGL = false;
    syncVisibility();
  });
  preference.addEventListener('change', () => {
    gestures.cancel();
    orbit.reduced = preference.matches;
    stopFrames();
    if (orbit.reduced) {
      orbit.stop();
      detail = detailLevels.length - 1;
      sizeBuffer();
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
  window.addEventListener('scroll', () => {
    if (!visible || document.hidden || orbit.drag) return;
    if (!scrollTimer) {
      stopFrames();
      clearTimeout(exhibitTimer);
      dust?.classList.remove('moving');
    }
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => {
      scrollTimer = 0;
      activityChanged();
    }, 140);
  }, {passive: true});
  new MutationObserver(schedule).observe(document.documentElement, {attributes: true, attributeFilter: ['data-theme']});
  new ResizeObserver(([entry]) => {
    measure(entry.contentRect.width, entry.contentRect.height);
    schedule();
  }).observe(stage);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncVisibility();
  }).observe(stage);
}
