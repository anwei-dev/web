import { bindGestures } from './sculpture-gestures.js';
import { createRenderer, detailLevels, morphSeconds } from './sculpture-renderer.js';
import { SculptureOrbit } from './sculpture-orbit.js';

export function mountViewer(root, exhibits, onSurface) {
  const stage = root.querySelector('.model-stage');
  const canvas = root.querySelector('.model-surface');
  const poster = root.querySelector('.model-poster');
  const grip = root.querySelector('.model-grip');
  const feedback = root.querySelector('.model-feedback');
  const lifetime = new AbortController();
  const {signal} = lifetime;
  const page = document.documentElement;
  const themeFadeMs = Number(getComputedStyle(page).getPropertyValue('--theme-fade-ms'));
  const canSwitch = exhibits.length > 1;
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  const orbit = new SculptureOrbit();
  orbit.reduced = preference.matches;
  let plate = root.dataset.sculpture;
  let renderer = null;
  let gl = null;
  let triedGL = false;
  let visible = false;
  let frame = 0;
  let lastDraw = null;
  let time = 0;
  let daylight = page.dataset.theme === 'dark' ? 0 : 1;
  let exhibitTimer = 0;
  let feedbackTimer = 0;
  let feedbackAnimation = null;
  let queued = null;
  let worker = null;
  let workerURL = root.dataset.meshWorker;
  let surfaceWidth = 0, surfaceHeight = 0;
  let detail = orbit.reduced ? detailLevels.length - 1 : 2;
  let sampleTime = 0, sampleFrames = 0, smoothTime = 0;
  let promoteAfter = 0;
  const gestures = bindGestures(root, orbit, schedule, activityChanged, canSwitch ? () => nextExhibit(true) : null, signal);

  function posterSource(selected, thumbnail = false) {
    return `/plates/${selected}${thumbnail ? '-sm' : ''}.webp?v=${root.dataset.plateRevision}`;
  }

  function labelGrip(live) {
    const controls = [];
    if (live) controls.push('可拖动或用方向键旋转，Home 键复位');
    if (canSwitch) controls.push('双击或按 Enter 键切换作品');
    grip.setAttribute('aria-label', [poster.alt, ...controls].join('。') + '。');
  }

  function selectExhibit(exhibit) {
    plate = root.dataset.sculpture = exhibit.plate;
    poster.alt = exhibit.title;
    if (!grip.hidden) labelGrip(!canvas.hidden);
  }

  function showFeedback(title) {
    const opacity = Number(getComputedStyle(feedback).opacity);
    const duration = morphSeconds * 1000;
    clearTimeout(feedbackTimer);
    feedbackAnimation?.cancel();
    feedback.textContent = title;
    if (!preference.matches && feedback.animate) {
      feedbackAnimation = feedback.animate([
        {opacity, easing: 'ease-out'},
        {opacity: 1, offset: .06},
        {opacity: 1, offset: .52, easing: 'ease-in-out'},
        {opacity: 0}
      ], {duration, fill: 'both'});
    }
    feedbackTimer = setTimeout(() => {
      feedbackAnimation?.cancel();
      feedbackAnimation = null;
      feedback.textContent = '';
    }, duration);
  }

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
    canvas.hidden = !live;
    grip.hidden = !live && !canSwitch;
    poster.hidden = live;
    if (!grip.hidden) labelGrip(live);
    if (live) stage.querySelectorAll('.outgoing-poster').forEach(img => img.remove());
  }

  function schedule() {
    if (!frame && visible && !document.hidden && renderer)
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
    const targetLight = page.dataset.theme === 'dark' ? 0 : 1;
    if (daylight !== targetLight) {
      const fading = themeFadeMs > 0 && !orbit.reduced && page.classList.contains('theme-changing');
      const amount = fading ? delta / themeFadeMs : 1;
      daylight = targetLight ? Math.min(1, daylight + amount) : Math.max(0, daylight - amount);
    }
    renderer.draw(time, orbit.rotation, step, daylight);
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
    const active = visible && !document.hidden;
    if (canSwitch && active && !gestures.held) {
      if (!queued) queueExhibit();
      exhibitTimer = setTimeout(nextExhibit, 8000 + Math.random() * 8000);
    }
    schedule();
  }

  async function dissolvePoster(selected) {
    const next = new Image();
    next.src = posterSource(selected);
    try { await next.decode(); } catch { return; }
    if (signal.aborted || plate !== selected || renderer) return;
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

  function nextExhibit(manual = false) {
    if (!visible || document.hidden || gestures.held || !queued) return;
    const next = queued;
    queued = null;
    selectExhibit(next);
    if (manual && feedback) showFeedback(next.title);
    if (renderer) renderer.setPlate(plate, !orbit.reduced, next.mesh);
    else dissolvePoster(plate);
    activityChanged();
  }

  function syncVisibility() {
    if (document.hidden) gestures.cancel();
    if (!visible || document.hidden) {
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
    poster.src = posterSource(plate);
    activityChanged();
  }

  function initialiseGL() {
    try {
      if (!surfaceWidth) measure(stage.clientWidth, stage.clientHeight);
      gl = canvas.getContext('webgl', {
        alpha: true, depth: true, antialias: true, powerPreference: 'low-power'
      });
      if (!gl) {
        fallback();
        return;
      }
      renderer = createRenderer(gl, onSurface);
      renderer.setPlate(plate);
      orbit.inertia = renderer.inertia;
      sizeBuffer();
      schedule();
    } catch (error) {
      console.warn('三维展品已切换到静帧预览。', error);
      fallback();
    }
  }

  if (poster.hidden) {
    if (exhibits.length) selectExhibit(exhibits[Math.floor(Math.random() * exhibits.length)]);
    poster.src = posterSource(plate, true);
    poster.hidden = false;
  }

  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    fallback();
  }, {signal});
  canvas.addEventListener('webglcontextrestored', () => {
    triedGL = false;
    syncVisibility();
  }, {signal});
  preference.addEventListener('change', () => {
    gestures.cancel();
    orbit.reduced = preference.matches;
    stopFrames();
    if (orbit.reduced) {
      feedbackAnimation?.cancel();
      orbit.stop();
      detail = detailLevels.length - 1;
      sizeBuffer();
      if (renderer?.transitioning) renderer.setPlate(plate);
    }
    activityChanged();
  }, {signal});
  window.addEventListener('blur', () => {
    if (gestures.held) {
      gestures.cancel();
      activityChanged();
    }
  }, {signal});
  document.addEventListener('visibilitychange', syncVisibility, {signal});
  const themeObserver = new MutationObserver(schedule);
  themeObserver.observe(page, {attributes: true, attributeFilter: ['data-theme']});
  const resizeObserver = new ResizeObserver(([entry]) => {
    measure(entry.contentRect.width, entry.contentRect.height);
    schedule();
  });
  resizeObserver.observe(stage);
  const visibilityObserver = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncVisibility();
  });
  visibilityObserver.observe(stage);

  return () => {
    lifetime.abort();
    gestures.cancel();
    themeObserver.disconnect();
    resizeObserver.disconnect();
    visibilityObserver.disconnect();
    stopFrames();
    clearTimeout(exhibitTimer);
    clearTimeout(feedbackTimer);
    disableWorker();
    // Keep the final canvas visible until the outgoing page finishes fading.
    return () => gl?.getExtension('WEBGL_lose_context')?.loseContext();
  };
}
