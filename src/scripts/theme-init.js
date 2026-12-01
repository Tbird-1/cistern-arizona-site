/*
 * Theme pre-paint (loaded as a render-blocking classic script in <head>, after the
 * two theme-color metas, so the Content-Security-Policy can be script-src 'self'
 * with no inline scripts). It applies a saved theme choice before first paint (no
 * flash), points both theme-color metas at that theme so the mobile browser bar
 * matches the page, and marks JavaScript as available. ThemeToggle.astro calls
 * window.__applyTheme too. The two colors are read from the metas, which Base.astro
 * fills from tokens.css, so the palette still lives in one place.
 */
(function () {
  var d = document.documentElement;
  d.classList.add('js');
  var metas = document.querySelectorAll('meta[data-theme-color]');
  var colors = {};
  for (var i = 0; i < metas.length; i++) colors[metas[i].getAttribute('data-theme-color')] = metas[i].getAttribute('content');
  window.__applyTheme = function (t) {
    d.dataset.theme = t;
    var c = t === 'dark' ? colors.dark : colors.light;
    for (var j = 0; j < metas.length; j++) metas[j].setAttribute('content', c);
  };
  try {
    var t = localStorage.getItem('theme');
    if (t === 'light' || t === 'dark') window.__applyTheme(t);
  } catch (e) {
    // Storage blocked (private mode): the OS theme applies.
  }
})();
