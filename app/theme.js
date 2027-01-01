/* Runs before the page is drawn, so the dark theme does not flash white. */
(function theme() {
  var phone = window.SbetsNative, root = document.documentElement, wanted = 'auto';
  var dark = phone ? phone.night() : matchMedia('(prefers-color-scheme: dark)').matches;
  try { wanted = JSON.parse(phone ? phone.read('sbets-settings') : localStorage.getItem('sbets-settings')).theme || 'auto'; } catch (error) { /* no settings yet */ }
  root.dataset.theme = wanted === 'auto' ? (dark ? 'dark' : 'light') : wanted;
  /* The space the bars of the phone take at the top and at the bottom. */
  window.sbetsSpace = function space(top, bottom) { root.style.setProperty('--top', top + 'px'); root.style.setProperty('--bottom', bottom + 'px'); };
  if (phone) window.sbetsSpace.apply(null, JSON.parse(phone.space()));
}());
