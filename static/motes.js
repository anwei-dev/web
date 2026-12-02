(() => {
  const canvas = document.querySelector('.hero canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const points = Array.from({length: 30}, () => ({
    x: Math.random(), y: Math.random(), speed: 0.3 + Math.random(),
    phase: Math.random() * 6.28
  }));
  let visible = false, frame = 0, last = 0;
  function paint(now) {
    frame = requestAnimationFrame(paint);
    if (now - last < 32) return;
    last = now;
    const {width, height} = canvas;
    const t = now / 1000;
    ctx.clearRect(0, 0, width, height);
    for (const p of points) {
      const x = p.x * width + 11 * Math.sin(t * 0.3 + p.phase);
      const y = height - (p.y * height + t * p.speed * 6) % height;
      ctx.fillStyle = 'rgba(228,239,169,' + (0.35 + 0.24 * Math.sin(t + p.phase)) + ')';
      ctx.beginPath();
      ctx.arc(x, y, p.speed + 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  function sync() {
    cancelAnimationFrame(frame);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (visible && !motion.matches && !document.hidden) frame = requestAnimationFrame(paint);
  }
  new ResizeObserver(() => {
    canvas.width = canvas.clientWidth;
    canvas.height = canvas.clientHeight;
  }).observe(canvas);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); }).observe(canvas);
  motion.addEventListener('change', sync);
  document.addEventListener('visibilitychange', sync);
})();
