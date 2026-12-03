(() => {
  const key = 'afterlight-theme';
  const root = document.documentElement;
  const browserColor = document.querySelector('meta[name="theme-color"]');
  let toggle;
  let fadeTimer;

  function savedTheme() {
    try { return localStorage.getItem(key); } catch { return null; }
  }
  function apply(value, animate = false) {
    const dark = value === 'dark';
    const theme = dark ? 'dark' : 'light';
    if (animate && root.dataset.theme !== theme && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const duration = Number(getComputedStyle(root).getPropertyValue('--theme-fade-ms'));
      root.classList.add('theme-changing');
      clearTimeout(fadeTimer);
      fadeTimer = setTimeout(() => root.classList.remove('theme-changing'), duration);
    }
    root.dataset.theme = theme;
    browserColor.content = dark ? '#151618' : '#f7f5ef';
    if (toggle) {
      const next = dark ? '亮色' : '深色';
      toggle.querySelector('.theme-label').textContent = next;
      toggle.setAttribute('aria-label', '切换到' + next + '主题');
    }
  }

  apply(savedTheme());
  document.addEventListener('DOMContentLoaded', () => {
    toggle = document.querySelector('#theme-toggle');
    apply(root.dataset.theme);
    toggle.hidden = false;
    toggle.addEventListener('click', () => {
      const theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
      apply(theme, true);
      try { localStorage.setItem(key, theme); } catch { /* The current page still uses the chosen theme. */ }
    });
  });
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) apply(savedTheme(), true);
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) apply(savedTheme());
  });
})();
