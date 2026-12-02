(() => {
  const stage = document.querySelector('.stage-body');
  if (!stage) return;
  const cards = [...document.querySelectorAll('.card')];
  const filters = [...document.querySelectorAll('[data-series]')];
  for (const button of filters) {
    button.addEventListener('click', () => {
      for (const item of filters) item.setAttribute('aria-pressed', String(item === button));
      let count = 0;
      for (const card of cards) {
        card.hidden = button.dataset.series !== '全部' && card.dataset.family !== button.dataset.series;
        if (!card.hidden) count++;
      }
      document.querySelector('#count').textContent = count;
    });
  }
  const image = document.querySelector('#hero-image');
  const switches = [...document.querySelectorAll('[data-plate]')];
  for (const button of switches) {
    button.addEventListener('click', () => {
      image.src = '/plates/' + button.dataset.plate + '.webp';
      image.alt = button.dataset.title;
      document.querySelector('#hero-name').textContent = button.dataset.title;
      document.querySelector('#hero-link').href = button.dataset.url;
      for (const item of switches) item.setAttribute('aria-pressed', String(item === button));
    });
  }
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  stage.addEventListener('pointermove', event => {
    if (motion.matches || event.pointerType !== 'mouse') return;
    const box = stage.getBoundingClientRect();
    image.style.setProperty('--dx', ((event.clientX-box.left)/box.width-.5)*16+'px');
    image.style.setProperty('--dy', ((event.clientY-box.top)/box.height-.5)*12+'px');
  });
  stage.addEventListener('pointerleave', () => {
    image.style.removeProperty('--dx');
    image.style.removeProperty('--dy');
  });
  const canvas = document.querySelector('#dust');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const motes = Array.from({length:55}, () => ({x:Math.random(),y:Math.random(),s:Math.random()+.3}));
  let frame = 0, visible = false, last = 0;
  function render(now) {
    frame = requestAnimationFrame(render);
    if (now-last < 32) return;
    last = now;
    const {width:w,height:h} = canvas;
    ctx.clearRect(0,0,w,h);
    const t = now/1000;
    for (const p of motes) {
      const x = p.x*w + Math.sin(t*.23 + p.y*15)*12;
      const y = h - (p.y*h + t*p.s*5) % h;
      ctx.fillStyle = 'rgba(248,194,146,' + (.23+.2*Math.sin(t*.5+p.y*18)) + ')';
      ctx.beginPath();ctx.arc(x,y,p.s,0,Math.PI*2);ctx.fill();
    }
  }
  function sync() {
    cancelAnimationFrame(frame);
    ctx.clearRect(0,0,canvas.width,canvas.height);
    if (visible && !motion.matches && !document.hidden) frame = requestAnimationFrame(render);
  }
  new ResizeObserver(() => {canvas.width=canvas.clientWidth;canvas.height=canvas.clientHeight;}).observe(stage);
  new IntersectionObserver(([entry]) => {visible=entry.isIntersecting;sync();}).observe(stage);
  motion.addEventListener('change',sync);
  document.addEventListener('visibilitychange',sync);
})();
