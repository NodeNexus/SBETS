/** The first page: the cover with this month, then what needs you, then where the money went. */
import { dueSoon, dueText } from '../book/bills.js';
import { addMonths, dayOf, daysIn, isoTime, monthName, monthOf } from '../book/dates.js';
import { againstLastMonth, monthPlan, notices } from '../book/plan.js';
import { DayColumns, PaceLine, Ranked } from './charts.js';
import { payNow } from './pay.js';
import { Choice, Entry, Icon, Stamp, Stitches, Title, html, useState } from './parts.js';
import { addSamples, dropSamples, hasSamples } from './samples.js';
import { book, go, money, open, redraw, say, set, settings, today, view } from './store.js';
import { UpdateNote } from './update.js';

export function MonthPicker() {
  const turn = (step) => { view.month = addMonths(view.month, step); redraw(); };
  const last = monthOf([today(), book.items[0]?.date ?? ''].sort().at(-1));
  return html`<div class="month"><button type="button" class="round" aria-label="Previous month" onClick=${() => turn(-1)}><${Icon} name="chevron-left" /></button><h1>${monthName(view.month)}</h1><button type="button" class="round" aria-label="Next month" disabled=${view.month >= last} onClick=${() => turn(1)}><${Icon} name="chevron-right" /></button></div>`;
}

function Cover({ plan }) {
  const { spent, received, limit, left, current, leftToday, perDay, reserved } = plan;
  const days = daysIn(view.month), compared = againstLastMonth(book, view.month, today());
  return html`<section class="cover">
    <svg class="seam" aria-hidden="true"><rect width="100%" height="100%" rx="20" /></svg>
    <div class="cover-top"><b class="brand">SBETS</b>
      <button type="button" class="round" aria-label=${settings.hide ? 'Show amounts' : 'Hide amounts'} aria-pressed=${String(settings.hide)} onClick=${() => set({ hide: !settings.hide })}><${Icon} name=${settings.hide ? 'eye-off' : 'eye'} /></button>
      <button type="button" class="round" aria-label="Settings" onClick=${() => go('settings')}><${Icon} name="settings" /></button></div>
    <${MonthPicker} />
    <p class="figure"><small>Spent</small>${money(spent)}</p>
    <div class="beside">
      ${compared && html`<span><${Icon} name=${compared.difference > 0 ? 'trending-up' : 'trending-down'} size=${18} />${money(Math.abs(compared.difference))} ${compared.difference > 0 ? 'more' : 'less'} than ${compared.sameDay ? `by ${dayOf(today())} ${monthName(compared.before, 'short')}` : `in ${monthName(compared.before, 'short')}`}</span>`}
      ${received > 0 && html`<button type="button" onClick=${() => go('entries', { filter: { kind: 'in' } })}><${Icon} name="arrow-down-left" size=${18} />${money(received)} received</button>`}
    </div>
    ${limit ? html`<button type="button" class="thread" onClick=${() => open('limit')} aria-label="Change the monthly limit">
      <${Stitches} used=${spent / limit} pace=${current ? dayOf(today()) / days : null} count=${days} />
      <span class="facts">
        <span><b>${money(Math.abs(left))}</b>${left < 0 ? 'over' : 'left of'} ${left < 0 ? 'your limit of ' : ''}${money(limit)}</span>
        ${current && left >= 0 && html`<span><b>${money(Math.abs(leftToday))}</b>${leftToday < 0 ? `over today's ${money(perDay)}` : 'safe to spend today'}</span>`}
      </span>
      ${reserved > 0 && html`<small>${money(reserved)} of this is kept aside for bills</small>`}
    </button>` : html`<button type="button" class="set-limit" onClick=${() => open('limit')}><${Icon} name="target" />Set a monthly limit<small>and see what is safe to spend each day</small></button>`}
  </section>`;
}

function Due() {
  const due = dueSoon(book.bills, today());
  if (!due.length) return null;
  const done = (bill) => {
    const entry = book.payBill(bill.id, { date: today(), time: isoTime() });
    say(`${entry.merchant} is in the book.`, () => { book.remove(entry.id); book.putBill(bill); });
  };
  return html`<section><${Title} action="All bills" onAction=${() => go('plan')}>Due soon<//><ul class="list">${due.map(({ bill, days }) => html`<li class="due" key=${bill.id}>
    <button type="button" class="entry-row" onClick=${() => open('bill', { bill })}><${Stamp} category=${bill.category} kind=${bill.kind} /><span class="who"><b>${bill.merchant}</b><small class=${days < 0 ? 'late' : ''}>${dueText(days)}</small></span><span class="sum">${money(bill.paise)}</span></button>
    <div class="row">${bill.upi && bill.kind === 'out' && html`<button type="button" class="button" onClick=${() => payNow({ ...bill, id: '', bill: bill.id, date: today() })}><${Icon} name="smartphone" size=${18} />Pay</button>`}<button type="button" class="button strong" onClick=${() => done(bill)}><${Icon} name="check" size=${18} />${bill.kind === 'in' ? 'Received' : 'Paid'}</button></div>
  </li>`)}</ul></section>`;
}

const SIGNS = { over: 'circle-alert', near: 'triangle-alert', spike: 'trending-up' };

function Notices() {
  const found = notices(book, view.month, today()).slice(0, 4);
  if (!found.length) return null;
  return html`<section><ul class="notices">${found.map((one) => html`<li key=${one.text}><button type="button" class=${one.kind} onClick=${() => (one.id ? open('entry', { entry: book.get(one.id) }) : one.category ? go('entries', { filter: { category: one.category } }) : open('limit'))}><${Icon} name=${SIGNS[one.kind]} size=${20} />${settings.hide ? one.text.replace(/₹[\d,.]*\d/g, '₹•••') : one.text}</button></li>`)}</ul></section>`;
}

const Start = () => html`<section class="start"><h2>Your book is empty</h2><p>Start with the next thing you pay for.</p>
  <ul class="list">
    <li><button type="button" class="line" onClick=${() => open('scan')}><${Icon} name="scan-qr-code" /><span>Scan a UPI code<small>Pay as always, and the entry writes itself</small></span></button></li>
    <li><button type="button" class="line" onClick=${() => open('entry', { entry: {} })}><${Icon} name="pencil" /><span>Write one in<small>Cash, card, or a payment from before</small></span></button></li>
    <li><button type="button" class="line" onClick=${() => open('paste')}><${Icon} name="message-square-text" /><span>Paste a bank message<small>It reads the amount, the shop and the date</small></span></button></li>
    <li><button type="button" class="line" onClick=${() => open('load')}><${Icon} name="file-spreadsheet" /><span>Load a bank statement<small>The CSV file from your bank's website</small></span></button></li>
    <li><button type="button" class="line" onClick=${addSamples}><${Icon} name="book-open" /><span>Look around with sample entries<small>One tap removes them again</small></span></button></li>
  </ul></section>`;

export function Home() {
  const [shape, setShape] = useState('line');
  const now = today(), plan = monthPlan(book, view.month, now), { items, byCategory, spent } = book.month(view.month);
  // On the first days of a month the newest entries are still in the month before.
  const latest = (plan.current && items.length < 5 ? book.items : items).slice(0, 5);
  const categories = Object.entries(byCategory).sort((a, b) => b[1] - a[1]), shown = categories.slice(0, 6);
  return html`<div class="home">
    <${Cover} plan=${plan} />
    <div class="page">
      <${UpdateNote} />
      ${hasSamples() && html`<p class="note"><${Icon} name="info" size=${20} /><span>Sample entries</span><button type="button" class="button" onClick=${dropSamples}>Remove them</button></p>`}
      ${!book.items.length ? html`<${Start} />` : html`
        <${Due} />
        <${Notices} />
        ${spent > 0 && html`<section><div class="title"><h2>${shape === 'line' ? 'Running total' : 'Each day'}</h2><${Choice} small label="Chart" value=${shape} onPick=${setShape} options=${[['line', 'Total'], ['days', 'Days']]} /></div>
          ${shape === 'line' ? html`<${PaceLine} month=${view.month} until=${plan.current ? dayOf(now) : 31} />` : html`<${DayColumns} month=${view.month} onPick=${(index) => go('entries', { filter: { text: `${view.month}-${String(index + 1).padStart(2, '0')}` } })} />`}
          ${plan.endsNear > 0 && html`<p class="hint">At this pace the month ends near ${money(Math.round(plan.endsNear / 1e4) * 1e4)}.</p>`}</section>`}
        ${categories.length > 0 && html`<section><${Title} action="Insights" onAction=${() => go('insights')}>Where it went<//>
          <${Ranked} rows=${shown.map(([name, paise]) => ({ name, paise, note: `${Math.round((paise / spent) * 100)}%${book.budgets[name] ? ` · budget ${money(book.budgets[name])}` : ''}`, stamp: html`<${Stamp} category=${name} />` }))} onPick=${(row) => go('entries', { filter: { category: row.name } })} />
          ${categories.length > shown.length && html`<p class="hint">and ${categories.length - shown.length} more with ${money(categories.slice(6).reduce((sum, [, paise]) => sum + paise, 0))}</p>`}</section>`}
        <section><${Title} action=${items.length > 5 ? 'All entries' : ''} onAction=${() => go('entries', { filter: {} })}>Latest entries<//>
          ${latest.length ? html`<ul class="list">${latest.map((entry) => html`<${Entry} key=${entry.id} entry=${entry} showDay />`)}</ul>` : html`<p class="hint">Nothing in ${monthName(view.month)} yet.</p>`}</section>`}
    </div></div>`;
}
