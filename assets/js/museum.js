import { mountViewer } from './sculpture-viewer.js';
import { mountParticles } from './particles.js';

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

setupFilters();
const viewer = document.querySelector('[data-sculpture]');
if (viewer) {
  const exhibits = Array.from(document.querySelectorAll('.card[data-plate]'), card => ({
    plate: card.dataset.plate, title: card.querySelector('h3').textContent
  }));
  const dust = document.querySelector('.dust');
  mountViewer(viewer, exhibits, dust ? mountParticles(dust) : null);
}
