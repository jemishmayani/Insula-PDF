// Runs before anything is drawn: picks light or dark, and explains itself on a phone whose web engine is too old.
(function () {
  var c = {}; try { c = JSON.parse(localStorage.getItem('insula') || '{}'); } catch (e) { }
  var dark = matchMedia('(prefers-color-scheme: dark)'), set = function (v) { var t = v || (dark.matches ? 'dark' : 'light'); document.documentElement.setAttribute('data-theme', t); if (window.InsulaAndroid && InsulaAndroid.look) InsulaAndroid.look(t === 'dark' ? '#171c21' : '#ffffff', t === 'dark'); if (window.insulaDesktop && insulaDesktop.look) insulaDesktop.look(t === 'dark'); };
  var D = window.insulaDesktop, W = window.webkit && webkit.messageHandlers; document.documentElement.setAttribute('data-os', D ? { win32: 'win', darwin: 'mac' }[D.platform] || 'linux' : window.InsulaAndroid ? 'android' : W ? 'ios' : 'web'); if (D && D.look) document.documentElement.classList.add('frame');
  window.insulaText = function (v) { c.ts = v; document.documentElement.style.setProperty('--ts', v || 1); }; if (c.ts) window.insulaText(c.ts);
  window.insulaTheme = function (v) { c.theme = v; set(v); }; set(c.theme);
  // Animations: follows the device until it is switched on or off in Settings.
  window.insulaMotion = function (v) { document.documentElement.classList.toggle('noanim', v === undefined ? matchMedia('(prefers-reduced-motion: reduce)').matches : !v); }; insulaMotion(c.anim);
  if (dark.addEventListener) dark.addEventListener('change', function () { set(c.theme); });
  if (![].at) document.addEventListener('DOMContentLoaded', function () { document.body.innerHTML = '<p style="padding:24px;font:18px sans-serif">Insula PDF needs a newer version of Android System WebView. Please update it in the Play Store, then open the app again.</p>'; });
})();
