(() => {
  const key = 'afterlight-theme';
  const root = document.documentElement;
  const browserColor = document.querySelector('meta[name="theme-color"]');
  let toggle;

  function savedTheme() {
    try { return localStorage.getItem(key); } catch { return null; }
  }
  function apply(value) {
    const dark = value === 'dark';
    root.dataset.theme = dark ? 'dark' : 'light';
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
      apply(theme);
      try { localStorage.setItem(key, theme); } catch { /* The current page still uses the chosen theme. */ }
    });
  });
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) apply(savedTheme());
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) apply(savedTheme());
  });
})();
