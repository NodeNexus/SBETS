/** Small pieces that several pages use. */
import { html, useEffect, useLayoutEffect, useRef, useState } from '../vendor/preact.js';
import { dayName } from '../book/dates.js';
import { ownShare } from '../book/ledger.js';
import { Icon } from './icons.js';
import { book, close, money, open, say, today } from './store.js';

export { Icon, html, useEffect, useLayoutEffect, useRef, useState };

/** A panel over the page: from the bottom on a phone, in the middle on a computer. */
export function Sheet({ title, children, footer, action, tall }) {
  const box = useRef(), leaving = useRef(false), pressed = useRef(false);
  useLayoutEffect(() => {
    const dialog = box.current;
    dialog.showModal();
    // Without a field to start in, the focus goes to the sheet and not to its close button.
    if (!dialog.querySelector('[autofocus]')) dialog.focus();
    return () => { leaving.current = true; dialog.close(); };
  }, []);
  return html`<dialog class=${`sheet ${tall ? 'tall' : ''}`} ref=${box} tabindex="-1" aria-label=${title}
    onCancel=${(event) => { if (event.target === box.current) { event.preventDefault(); close(); } }}
    onClose=${(event) => { if (event.target === box.current && !leaving.current) close(); }}
    onPointerDown=${(event) => { pressed.current = event.target === box.current; }}
    onClick=${(event) => { if (event.target === box.current && pressed.current) close(); }}>
    <div class="sheet-in">
      <header class="sheet-head"><h2>${title}</h2>${action}<button type="button" class="round" aria-label="Close" onClick=${() => close()}><${Icon} name="x" /></button></header>
      <div class="sheet-body">${children}</div>
      ${footer && html`<footer class="sheet-foot">${footer}</footer>`}
    </div>
  </dialog>`;
}

/** A row of buttons of which one is on. */
export const Choice = ({ label, options, value, onPick, small }) => html`<div class=${`choice ${small ? 'small' : ''}`} role="radiogroup" aria-label=${label}>
  ${options.map(([name, text, icon]) => html`<button type="button" role="radio" key=${name} aria-checked=${String(value === name)} onClick=${() => onPick(name)}>${icon && html`<${Icon} name=${icon} size=${18} />`}${text}</button>`)}
</div>`;

export const Switch = ({ label, hint, on, onChange, disabled }) => html`<label class="switch"><span>${label}${hint && html`<small>${hint}</small>`}</span><input type="checkbox" role="switch" checked=${on} disabled=${disabled} onChange=${(event) => onChange(event.target.checked)} /></label>`;

/** A line in a list of settings or tools. */
export const Line = ({ icon, label, hint, value, onClick, href, danger }) => {
  const inside = html`${icon && html`<${Icon} name=${icon} />`}<span>${label}${hint && html`<small>${hint}</small>`}</span>${value && html`<em>${value}</em>`}`;
  return href ? html`<a class="line" href=${href} target="_blank" rel="noopener">${inside}<${Icon} name="external-link" size=${18} /></a>` : html`<button type="button" class=${`line ${danger ? 'danger' : ''}`} onClick=${onClick}>${inside}</button>`;
};

export const Stamp = ({ category, kind }) => html`<span class=${`stamp ${kind === 'in' ? 'in' : ''}`}><${Icon} name=${book.iconOf(category)} size=${20} /></span>`;

/** A single entry. Swipe it to the left to delete it, tap it to change it. */
export function Entry({ entry, showDay }) {
  const row = useRef(), start = useRef(null), mine = ownShare(entry);
  const move = (event) => {
    const from = start.current;
    if (!from) return;
    const x = event.clientX - from.x, y = event.clientY - from.y;
    if (!from.sliding && (Math.abs(y) > 10 || x > 10)) { start.current = null; return; }
    if (!from.sliding && x < -12) { from.sliding = true; row.current.setPointerCapture(event.pointerId); }
    if (from.sliding) { from.x0 = Math.min(0, x); row.current.style.transform = `translateX(${from.x0}px)`; row.current.parentNode.classList.toggle('ready', from.x0 < -110); }
  };
  const end = (event) => {
    const from = start.current;
    start.current = null;
    if (!from?.sliding) return;
    event.preventDefault();
    row.current.style.transform = '';
    row.current.parentNode.classList.remove('ready');
    row.current.dataset.slid = '1';
    setTimeout(() => { if (row.current) delete row.current.dataset.slid; }, 60);
    if (event.type === 'pointerup' && from.x0 < -110) remove(entry);
  };
  const details = [showDay && dayName(entry.date, today()), entry.category, entry.owed ? `${entry.owed} paid` : entry.method, entry.note].filter(Boolean).join(' · ');
  return html`<li class="entry"><span class="behind" aria-hidden="true"><${Icon} name="trash-2" />Delete</span>
    <button type="button" class="entry-row" ref=${row} onPointerDown=${(event) => { if (event.pointerType !== 'mouse') start.current = { x: event.clientX, y: event.clientY }; }} onPointerMove=${move} onPointerUp=${end} onPointerCancel=${end}
      onClick=${() => { if (!row.current.dataset.slid) open('entry', { entry }); }}>
      <${Stamp} category=${entry.category} kind=${entry.kind} />
      <span class="who"><b>${entry.merchant}</b><small>${details}</small></span>
      <span class=${`sum ${entry.kind}`}>${entry.kind === 'in' ? '+' : ''}${money(mine)}${entry.split.length > 0 && html`<small>of ${money(entry.paise)}</small>`}</span>
    </button></li>`;
}

export function remove(entry) {
  const removed = book.remove(entry.id);
  say(`${removed.merchant} is deleted.`, () => book.put(removed));
}

/** Heading of a part of the page, with something to press on the right. */
export const Title = ({ children, action, onAction }) => html`<div class="title"><h2>${children}</h2>${action && html`<button type="button" class="link" onClick=${onAction}>${action}</button>`}</div>`;

export const Empty = ({ icon, children }) => html`<div class="empty"><${Icon} name=${icon} size=${30} /><p>${children}</p></div>`;

/** A bar that fills up, for budgets. It changes colour and says so when it is nearly used or over. */
export function Meter({ used, of, label }) {
  const share = of ? used / of : 0, state = share > 1 ? 'over' : share >= 0.8 ? 'near' : '';
  return html`<div class=${`meter ${state}`} role="meter" aria-label=${label} aria-valuemin="0" aria-valuemax="100" aria-valuenow=${Math.round(Math.min(1, share) * 100)}><i style=${{ width: `${Math.min(100, share * 100)}%` }}></i></div>`;
}

/** The thread on the cover. Every stitch is a part of the limit, and the needle shows how far the month is. */
export function Stitches({ used, pace, count }) {
  const sewn = used > 0 ? Math.max(1, Math.round(Math.min(1, used) * count)) : 0;
  return html`<div class="stitches" role="meter" aria-label="Part of the monthly limit that is used" aria-valuemin="0" aria-valuemax="100" aria-valuenow=${Math.round(Math.min(1, used) * 100)}>
    ${Array.from({ length: count }, (_, index) => html`<i key=${index} class=${index < sewn ? 'sewn' : ''}></i>`)}
    ${pace !== null && html`<span class="needle" style=${{ left: `${pace * 100}%` }}></span>`}
  </div>`;
}
