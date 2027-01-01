/**
 * New versions. In a browser the service worker fetches them in the background and waits for your "Update".
 * The Android app asks GitHub. After "Update" it downloads the new app, checks it, and opens the installer of the phone.
 */
import { CHANGES, VERSION, isNewer } from '../version.js';
import { ask, askJson, inApp } from './native.js';
import { Icon, Sheet, html } from './parts.js';
import { book, close, open, redraw, say, set, settings, view } from './store.js';

let worker = null, asked = false, switching = false;
export const appVersion = () => (inApp ? askJson('info')?.version ?? VERSION : VERSION);

const show = (update) => { view.update = update; redraw(); };

/** Ask a worker which version it brings. */
const versionOf = (one) => new Promise((resolve) => {
  const channel = new MessageChannel();
  channel.port1.onmessage = (event) => resolve(event.data);
  one.postMessage('version', [channel.port2]);
  setTimeout(() => resolve(null), 3000);
});

async function found(one) {
  const news = await versionOf(one);
  if (!news) return;
  // The page is already this version, for example right after SBETS 2. Then there is nothing to ask.
  if (!isNewer(news.version, VERSION)) { one.postMessage('take over'); return; }
  worker = one;
  show({ state: 'ready', version: news.version, notes: news.notes });
}

export async function watchForUpdates() {
  if (inApp) {
    globalThis.sbetsUpdate = (state) => {
      if (state.state === 'current' || state.state === 'failed') { if (asked) say(state.state === 'current' ? 'You have the latest version.' : state.message); asked = false; }
      // A search that failed is told once. Only a download that failed keeps its line, to try again.
      show(['idle', 'current'].includes(state.state) || (state.state === 'failed' && !state.version) ? null : state);
    };
    ask('checkForUpdate', false);
    return;
  }
  if (!('serviceWorker' in navigator)) return;
  const registration = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => null);
  if (!registration) return;
  let running = navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (switching && running) location.reload(); running = navigator.serviceWorker.controller; });
  const follow = (one) => one?.addEventListener('statechange', () => { if (one.state === 'installed' && navigator.serviceWorker.controller) found(one); });
  if (registration.waiting) found(registration.waiting);
  follow(registration.installing);
  registration.addEventListener('updatefound', () => follow(registration.installing));
  let last = Date.now();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - last > 36e5) { last = Date.now(); registration.update().catch(() => {}); } });
}

export async function checkForUpdate() {
  asked = true;
  if (inApp) { show({ state: 'checking' }); ask('checkForUpdate', true); return; }
  const registration = await navigator.serviceWorker?.getRegistration();
  if (!registration) { say('This browser gets new versions when you open the page again.'); return; }
  show({ state: 'checking' });
  try {
    await registration.update();
    const one = registration.installing ?? registration.waiting;
    if (!one) { show(null); say(`You have the latest version, ${VERSION}.`); } else if (one.state === 'installed') await found(one);
  } catch { show(null); say('I could not ask for a new version. Check the connection.'); }
}

export function installUpdate() {
  if (inApp) { ask('installUpdate'); return; }
  if (!worker) return;
  switching = true;
  show({ ...view.update, state: 'installing' });
  worker.postMessage('take over');
}

const TEXT = {
  ready: 'is ready', available: 'is here', checking: 'Looking for a new version…', downloading: 'is on its way', verifying: 'is being checked', installing: 'is starting…', failed: 'did not arrive',
};

/** The line on the first page when there is a new version. */
export function UpdateNote() {
  const { update } = view;
  if (!update || update.state === 'checking') return null;
  const busy = ['downloading', 'verifying', 'installing'].includes(update.state);
  return html`<p class="note update"><${Icon} name="circle-arrow-up" size=${22} /><span><b>Version ${update.version ?? ''} ${TEXT[update.state] ?? ''}</b>${update.state === 'downloading' ? html`<small>${update.percent >= 0 ? `${update.percent}%` : 'Downloading'}</small>` : update.state === 'failed' ? html`<small>${update.message}</small>` : html`<button type="button" class="link" onClick=${() => open('update')}>What is new</button>`}</span>
    ${!busy && html`<button type="button" class="button strong" onClick=${installUpdate}>${update.state === 'failed' ? 'Try again' : 'Update'}</button>`}</p>`;
}

export function UpdateSheet() {
  const { update } = view;
  if (!update) return html`<${Sheet} title="Update"><p>You have the latest version, ${appVersion()}.</p><//>`;
  const notes = Array.isArray(update.notes) ? update.notes : String(update.notes ?? '').split('\n').filter(Boolean), busy = ['downloading', 'verifying', 'installing'].includes(update.state);
  return html`<${Sheet} title=${`Version ${update.version ?? ''}`} footer=${html`<button type="button" class="button" onClick=${() => { if (inApp) ask('laterUpdate'); close(); }}>Later</button><button type="button" class="button strong" disabled=${busy} onClick=${installUpdate}>${busy ? 'Please wait…' : update.state === 'failed' ? 'Try again' : 'Update now'}</button>`}>
    ${update.state === 'downloading' && html`<p role="status">Downloading ${update.percent >= 0 ? `${update.percent}%` : ''}</p>`}${update.state === 'failed' && html`<p class="error">${update.message}</p>`}
    ${notes.length > 0 && html`<ul class="plain">${notes.map((line) => html`<li key=${line}>${line}</li>`)}</ul>`}
    <p class="hint">Your entries stay as they are. You have version ${appVersion()} now.</p>
  <//>`;
}

export const NewsSheet = () => html`<${Sheet} title="What is new" tall footer=${html`<button type="button" class="button strong wide" onClick=${() => close()}>Open my book</button>`}>
  ${CHANGES.map(({ version, title, items }) => html`<section class="news" key=${version}><h3>${version}<small>${title}</small></h3><ul class="plain">${items.map((line) => html`<li key=${line}>${line}</li>`)}</ul></section>`)}
<//>`;

/** After an update, tell once what changed. New books start without it. */
export function tellNews() {
  const seen = settings.seen;
  if (seen === VERSION) return;
  set({ seen: VERSION });
  if (book.items.length && isNewer(VERSION, seen || '2.0.0')) open('news');
}
