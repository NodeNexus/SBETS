/** Settings, files, and the update. */
import { dayName, daysBetween, isoDate } from '../book/dates.js';
import { isUpiId } from '../book/upi.js';
import { ask, askJson, inApp, saveFile } from './native.js';
import { Choice, Icon, Line, Sheet, Switch, Title, html, useState } from './parts.js';
import { addSamples, dropSamples, hasSamples } from './samples.js';
import { applyTheme } from './theming.js';
import { book, close, go, open, say, set, settings, today, view } from './store.js';
import { appVersion, checkForUpdate } from './update.js';

const backUp = async () => { if (await saveFile(`sbets-backup-${isoDate()}.json`, [book.toBackup()], 'application/json')) { set({ backedUp: today() }); say(inApp ? 'The backup is saved.' : 'The backup is in your downloads.'); } };

export function Settings() {
  const { update } = view, checking = update?.state === 'checking', canLock = inApp && ask('canLock') === true;
  const age = settings.backedUp ? daysBetween(settings.backedUp, today()) : null;
  return html`<div class="page">
    <header class="page-head"><button type="button" class="round" aria-label="Back" onClick=${() => go('home')}><${Icon} name="chevron-left" /></button><h1>Settings</h1></header>
    <section><${Title}>Look<//>
      <${Choice} label="Theme" value=${settings.theme} onPick=${(theme) => { set({ theme }); applyTheme(); }} options=${[['auto', 'Automatic', 'monitor'], ['light', 'Light', 'sun'], ['dark', 'Dark', 'moon']]} />
      <${Switch} label="Hide amounts" hint="Also with the eye on the first page" on=${settings.hide} onChange=${(hide) => set({ hide })} /></section>
    <section><${Title}>You<//><div class="list"><${Line} icon="user-round" label=${book.me.upi || 'Your UPI ID'} hint=${book.me.upi ? book.me.name || 'Friends pay you to this ID' : 'To collect money from friends'} onClick=${() => open('me')} /><${Line} icon="tag" label="Categories" hint=${`${book.categories().length} for spending, ${book.categories('in').length} for income`} onClick=${() => open('categories')} /></div></section>
    ${inApp && html`<section><${Title}>This phone<//>
      <${Switch} label="Lock the book" hint=${canLock ? 'Opens with your fingerprint, your face or the PIN of the phone' : 'Set a screen lock on the phone first'} disabled=${!canLock} on=${settings.lock && canLock} onChange=${(lock) => { set({ lock }); ask('setLock', lock); }} />
      <${Switch} label="Remind me of bills" hint="A notification on the morning a bill is due" on=${settings.remind} onChange=${(remind) => { set({ remind }); ask('setReminders', remind); }} />
      <div class="list"><${Line} icon="layout-grid" label="Put SBETS on the home screen" hint="A widget with what is safe to spend today" onClick=${() => { if (ask('addWidget') !== true) say('Hold an empty place on your home screen and choose Widgets.'); }} /></div></section>`}
    <section><${Title}>Files<//><div class="list">
      <${Line} icon="archive" label="Save a backup" hint=${age === null ? 'You have no backup yet' : age === 0 ? 'Saved today' : `Last one ${dayName(settings.backedUp, today()).toLowerCase()}`} onClick=${backUp} />
      <${Line} icon="upload" label="Load a file" hint="Bank statement, CSV file or backup" onClick=${() => open('load')} />
      <${Line} icon="table-2" label="Save all entries as CSV" hint="For Excel or Google Sheets" onClick=${async () => { if (await saveFile(`sbets-${isoDate()}.csv`, ['\uFEFF', book.toCsv()], 'text/csv')) say(inApp ? 'The CSV file is saved.' : 'The CSV file is in your downloads.'); }} />
      ${inApp && html`<${Line} icon="archive-restore" label="Automatic backups" hint="The app keeps one for each of the last 14 days you used it" onClick=${() => open('copies')} />`}
    </div><p class="hint">The book is only on this device. Nobody else can read it, and nobody else can bring it back. Save a backup now and then.</p></section>
    <section><${Title}>SBETS<//><div class="list">
      <${Line} icon="refresh-cw" label=${checking ? 'Looking for a new version…' : update?.version ? `Version ${update.version} is here` : 'Check for updates'} hint=${`You have version ${appVersion()}`} onClick=${() => (update?.version ? open('update') : checkForUpdate())} />
      <${Line} icon="sparkles" label="What is new" onClick=${() => open('news')} />
      ${!inApp && html`<${Line} icon="smartphone" label="Android app" hint="With a widget, reminders and a fingerprint lock" href="https://github.com/NodeNexus/SBETS/releases/latest" />`}
      <${Line} icon="external-link" label="How it works, and the code" href="https://nodenexus.github.io/SBETS/" />
    </div></section>
    <section><div class="list">${hasSamples() ? html`<${Line} icon="book-open" label="Remove the sample entries" onClick=${dropSamples} />` : !book.items.length && html`<${Line} icon="book-open" label="Show sample entries" onClick=${() => { addSamples(); go('home'); }} />`}<${Line} icon="trash-2" label="Erase the book" hint="Entries, budgets and bills" danger onClick=${() => open('erase')} /></div></section>
  </div>`;
}

export function MeSheet() {
  const [me, setMe] = useState(book.me), [wrong, setWrong] = useState('');
  const save = async (event) => { event?.preventDefault(); if (me.upi && !isUpiId(me.upi)) { setWrong('A UPI ID looks like name@bank. You find yours in your UPI app.'); return; } book.setMe(me); await close(); };
  return html`<${Sheet} title="You" footer=${html`<button type="submit" form="me" class="button strong wide">Save</button>`}><form id="me" onSubmit=${save} novalidate>
    <div class="field"><label for="my-name">Name</label><input id="my-name" type="text" maxlength="60" autocomplete="name" value=${me.name} onInput=${(event) => setMe({ ...me, name: event.target.value })} /></div>
    <div class="field"><label for="my-upi">UPI ID</label><input id="my-upi" type="text" inputmode="email" autocapitalize="off" autocomplete="off" placeholder="name@bank" value=${me.upi} aria-invalid=${String(Boolean(wrong))} onInput=${(event) => { setMe({ ...me, upi: event.target.value }); setWrong(''); }} />${wrong ? html`<p class="error">${wrong}</p>` : html`<p class="hint">Used for the codes you show to friends. It is not sent anywhere.</p>`}</div></form>
  <//>`;
}

export function CategoriesSheet() {
  const [kind, setKind] = useState('out'), all = book.categories(kind, true), last = all.at(-1);
  return html`<${Sheet} title="Categories" tall footer=${html`<button type="button" class="button strong wide" onClick=${() => open('category', { kind })}><${Icon} name="plus" size=${20} />New category</button>`}>
    <${Choice} label="Kind" value=${kind} onPick=${setKind} options=${[['out', 'Spending'], ['in', 'Income']]} />
    <ul class="list">${all.map(({ name, icon }) => { const hidden = book.hidden.includes(name), mine = book.own.some((one) => one.name === name); return html`<li class="line flat" key=${name}><${Icon} name=${icon} /><span class=${hidden ? 'faded' : ''}>${name}</span>${name !== last.name && html`<button type="button" class="button" onClick=${() => (hidden ? book.showCategory(name) : book.dropCategory(name))}>${hidden ? 'Show' : mine ? 'Remove' : 'Hide'}</button>`}</li>`; })}</ul>
    <p class="hint">Entries keep the category they have, also when you hide or remove it.</p>
  <//>`;
}

export function RestoreSheet({ text }) {
  const [error, setError] = useState('');
  let count = null, saved = '';
  try { const file = JSON.parse(text); if (file.app === 'SBETS') { count = file.book.items.length; saved = file.saved; } } catch { /* told below */ }
  const restore = async (merge) => {
    const before = book.toJson();
    try { const { added } = book.restore(text, merge); await close(); say(merge ? `${added} entries are added.` : `The backup with ${added} entries is open.`, () => { book.take(before); book.save(); }); } catch (problem) { setError(problem.message); }
  };
  if (count === null) return html`<${Sheet} title="Backup"><p class="error">This is not an SBETS backup.</p><//>`;
  return html`<${Sheet} title="Open this backup?" footer=${html`<button type="button" class="button" onClick=${() => restore(false)}>Replace my book</button><button type="button" class="button strong" onClick=${() => restore(true)}>Add what is missing</button>`}>
    <p>It has ${count} entries${saved ? ` and was saved on ${new Date(saved).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}` : ''}. Your book has ${book.items.length}.</p>${error && html`<p class="error">${error}</p>`}
  <//>`;
}

/** The copies the Android app keeps by itself. */
export function CopiesSheet() {
  const copies = askJson('copies') ?? [];
  return html`<${Sheet} title="Automatic backups"><p class="hint">Choose a day to open the book as it was at the end of that day.</p>
    <ul class="list">${copies.map((day) => html`<li key=${day}><${Line} icon="calendar-days" label=${dayName(day, today())} onClick=${() => open('restore', { text: ask('copy', day) ?? '' })} /></li>`)}</ul>${!copies.length && html`<p class="hint">There is none yet. The first one is written after your next entry.</p>`}<//>`;
}

export function EraseSheet() {
  const erase = async () => { const before = book.toJson(); book.clear(); await close(); await go('home'); say('The book is empty.', () => { book.take(before); book.save(); }); };
  return html`<${Sheet} title="Erase the whole book?" footer=${html`<button type="button" class="button" onClick=${() => close()}>Keep it</button><button type="button" class="button bad" onClick=${erase}>Erase ${book.items.length} entries</button>`}>
    <p>This removes every entry, budget and bill on this device. Save a backup first if you may want them again.</p>
    <button type="button" class="button wide" onClick=${backUp}><${Icon} name="archive" size=${20} />Save a backup</button>
  <//>`;
}
