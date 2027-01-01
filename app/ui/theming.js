/** The theme you chose, or the one of the device. */
import { ask, inApp } from './native.js';
import { settings, view } from './store.js';

const dark = matchMedia('(prefers-color-scheme: dark)');
let told = '';

/** The bar of the phone above the page takes the colour of what is below it. */
export function applyTheme() {
  const night = inApp ? ask('night') === true : dark.matches, theme = settings.theme === 'auto' ? (night ? 'dark' : 'light') : settings.theme;
  document.documentElement.dataset.theme = theme;
  const cloth = view.tab === 'home' && !view.sheets.length, style = getComputedStyle(document.documentElement);
  document.querySelector('meta[name="theme-color"]').content = style.getPropertyValue(cloth ? '--cloth' : '--page').trim();
  const bars = [theme === 'dark' || view.tab === 'home', theme === 'dark'];
  if (told !== String(bars)) { ask('bars', ...bars); told = String(bars); }
}
dark.addEventListener('change', applyTheme);
globalThis.sbetsNight = applyTheme;
