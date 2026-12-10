function animatePages(previous, main, bounds, direction, release) {
  const exit = document.createElement('div');
  exit.className = 'page-exit';
  exit.inert = true;
  exit.setAttribute('aria-hidden', 'true');
  previous.removeAttribute('id');
  previous.style.top = `${bounds.top}px`;
  previous.style.left = `${bounds.left}px`;
  previous.style.width = `${bounds.width}px`;
  exit.append(previous);
  document.body.append(exit);

  const outgoing = exit.animate([
    {opacity: 1, transform: 'translateY(0) scale(1)'},
    {opacity: 0, transform: `translateY(${-12 * direction}px) scale(.985)`}
  ], {duration: 245, easing: 'cubic-bezier(.4, 0, .7, .8)', fill: 'forwards'});
  const incoming = main.animate([
    {opacity: 0, transform: `translateY(${18 * direction}px)`},
    {opacity: 1, transform: 'translateY(0)'}
  ], {duration: 420, delay: 30, easing: 'cubic-bezier(.2, .72, .24, 1)', fill: 'backwards'});

  function finish() {
    if (!exit.isConnected) return;
    exit.remove();
    outgoing.cancel();
    incoming.cancel();
    release();
  }
  incoming.onfinish = finish;
  return finish;
}

function samePage(a, b) {
  return a.pathname === b.pathname && a.search === b.search;
}

function scrollToPage(main, url, position, smooth) {
  let id = url.hash.slice(1);
  try { id = decodeURIComponent(id); } catch { /* Use the literal fragment. */ }
  const fragment = id && document.getElementById(id);
  const target = main.contains(fragment || null) ? fragment : null;
  if (target && !target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
  (target || main).focus({preventScroll: true});
  if (position) {
    window.scrollTo({left: position[0], top: position[1], behavior: 'instant'});
  } else if (target) {
    target.scrollIntoView({behavior: smooth ? 'auto' : 'instant'});
  } else {
    window.scrollTo({left: 0, top: 0, behavior: 'instant'});
  }
}

export function setupNavigation(mountPage, refreshObstacles) {
  const key = 'afterlightEntry';
  const bundle = document.querySelector('[data-page-script]').getAttribute('src');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const positions = new Map();
  let main = document.querySelector('#main');
  let unmount = mountPage(main);
  let urlShown = new URL(location.href);
  let entryShown = history.state?.[key] ?? 0;
  let request;
  let finishTransition;
  history.scrollRestoration = 'manual';
  history.replaceState({...history.state, [key]: entryShown}, '');

  function showLocation(url, entry, traversing, startsNewEntry, withinPage = false) {
    if (startsNewEntry) {
      positions.delete(entry);
      history.pushState({[key]: entry}, '', url);
    }
    urlShown = url;
    entryShown = entry;
    scrollToPage(main, url, traversing ? positions.get(entry) : null, withinPage && !traversing);
  }

  async function navigate(url, restoredEntry = null) {
    request?.abort();
    const traversing = restoredEntry !== null;
    const startsNewEntry = !traversing && url.href !== location.href;
    const currentEntry = history.state?.[key] ?? entryShown;
    const entry = restoredEntry ?? currentEntry + Number(startsNewEntry);
    if (samePage(url, urlShown)) {
      positions.set(entryShown, [window.scrollX, window.scrollY]);
      showLocation(url, entry, traversing, startsNewEntry, true);
      return;
    }

    const controller = new AbortController();
    request = controller;
    try {
      const response = await fetch(url, {signal: controller.signal, headers: {Accept: 'text/html'}});
      if (!response.ok || response.redirected) throw new Error('Load page normally');
      const page = new DOMParser().parseFromString(await response.text(), 'text/html');
      if (controller.signal.aborted) return;
      const next = page.querySelector('#main');
      if (!next || page.querySelector('[data-page-script]')?.getAttribute('src') !== bundle) {
        throw new Error('Load page with its own script');
      }

      finishTransition?.();
      const animated = !motion.matches && typeof main.animate === 'function';
      const previous = main;
      const bounds = animated ? previous.getBoundingClientRect() : null;
      const direction = entry < entryShown ? -1 : 1;
      positions.set(entryShown, [window.scrollX, window.scrollY]);
      const release = unmount?.();
      main.replaceWith(next);
      main = next;
      document.title = page.title;
      showLocation(url, entry, traversing, startsNewEntry);
      unmount = mountPage(main);
      if (animated) {
        finishTransition = animatePages(previous, main, bounds, direction, () => {
          finishTransition = null;
          release?.();
          refreshObstacles();
        });
      } else {
        release?.();
      }
    } catch {
      if (controller.signal.aborted) return;
      if (traversing) location.reload();
      else location.assign(url);
    } finally {
      if (request === controller) request = null;
    }
  }

  document.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest?.('a[href]');
    if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self')) return;
    const url = new URL(link.href);
    if (url.origin !== location.origin || !/^https?:$/.test(url.protocol) || !url.pathname.endsWith('/')) return;
    event.preventDefault();
    navigate(url);
  });
  window.addEventListener('popstate', event => {
    const entry = event.state?.[key];
    if (typeof entry === 'number') navigate(new URL(location.href), entry);
    else location.reload();
  });
  motion.addEventListener('change', () => { if (motion.matches) finishTransition?.(); });
}
