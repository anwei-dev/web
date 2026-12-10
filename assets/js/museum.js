import { mountViewer } from './sculpture-viewer.js';
import { mountParticles } from './particles.js';
import { setupNavigation } from './page-navigation.js';

function setupCollection(collection) {
  const cards = collection.querySelectorAll('.card');
  const filters = collection.querySelectorAll('[data-series]');
  const counter = collection.querySelector('#count');
  for (const button of filters) {
    button.addEventListener('click', () => {
      for (const item of filters) item.setAttribute('aria-pressed', String(item === button));
      let count = 0;
      for (const card of cards) {
        card.hidden = button.dataset.series !== '全部' && card.dataset.family !== button.dataset.series;
        if (!card.hidden) count++;
      }
      counter.textContent = count;
    });
  }
}

const particles = mountParticles(document.querySelector('.dust'));
setupNavigation(main => {
  const collection = main.querySelector('#collection');
  if (collection) setupCollection(collection);
  particles.setStage(main.querySelector('.model-stage'));
  const viewer = main.querySelector('[data-sculpture]');
  if (!viewer) return;
  const exhibits = JSON.parse(viewer.dataset.exhibits || '[]');
  return mountViewer(viewer, exhibits, particles.updateSurface);
}, particles.invalidate);
