import { mountViewer } from './sculpture-viewer.js';

function setupFilters() {
  const cards = document.querySelectorAll('.card');
  const filters = document.querySelectorAll('[data-series]');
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
}

function dustPainter(canvas) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const motes = Array.from({length: 55}, () => ({x: Math.random(), y: Math.random(), speed: Math.random() + .3}));
  new ResizeObserver(() => {
    canvas.width = canvas.clientWidth;
    canvas.height = canvas.clientHeight;
  }).observe(canvas);
  return (time, light) => {
    const {width, height} = canvas;
    if (!height) return;
    ctx.clearRect(0, 0, width, height);
    const tint = light ? '145,95,63' : '248,194,146';
    for (const point of motes) {
      const x = point.x * width + Math.sin(time * .23 + point.y * 15) * 12;
      const y = height - (point.y * height + time * point.speed * 5) % height;
      const alpha = .23 + .2 * Math.sin(time * .5 + point.y * 18);
      ctx.fillStyle = 'rgba(' + tint + ',' + alpha + ')';
      ctx.beginPath();
      ctx.arc(x, y, point.speed, 0, Math.PI * 2);
      ctx.fill();
    }
  };
}

setupFilters();
const viewer = document.querySelector('[data-sculpture]');
const dust = document.querySelector('#dust');
if (viewer) {
  const exhibits = Array.from(document.querySelectorAll('.card[data-plate]'), card => ({
    plate: card.dataset.plate, title: card.querySelector('h3').textContent
  }));
  mountViewer(viewer, dust ? dustPainter(dust) : null, exhibits);
}
