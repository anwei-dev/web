import { mountViewer } from './sculpture-viewer.js';
import { mountParticles } from './particles.js';

function setupCollection(collection) {
  const cards = collection.querySelectorAll('.card[data-plate]');
  const filters = collection.querySelectorAll('[data-series]');
  const counter = collection.querySelector('#count');
  const openFromHash = () => {
    if (location.hash === '#collection') collection.open = true;
  };
  openFromHash();
  window.addEventListener('hashchange', openFromHash);
  for (const link of document.querySelectorAll('[href="#collection"], [href="/#collection"]')) {
    link.addEventListener('click', () => { collection.open = true; });
  }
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
  return Array.from(cards, card => ({plate: card.dataset.plate, title: card.querySelector('h3').textContent}));
}

const collection = document.querySelector('#collection');
const exhibits = collection ? setupCollection(collection) : [];
const viewer = document.querySelector('[data-sculpture]');
if (viewer) {
  const dust = document.querySelector('.dust');
  mountViewer(viewer, exhibits, dust ? mountParticles(dust) : null);
}
