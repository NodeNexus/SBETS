/** Longer views over the book. */
import { EVERY } from '../book/bills.js';
import { daysBetween, monthName, monthOf } from '../book/dates.js';
import { changes, monthSeries, repeating, since, topPayees, weekdayAverages } from '../book/insights.js';
import { wholeRupees } from '../book/money.js';
import { Columns, MonthColumns, Ranked } from './charts.js';
import { Choice, Empty, Icon, Stamp, Title, html, useState } from './parts.js';
import { book, go, money, say, today } from './store.js';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** Payments that came back three months in a row. One tap makes a bill of them. */
export function Repeats() {
  const found = repeating(book, today()).slice(0, 3);
  if (!found.length) return null;
  const add = (one) => { const bill = book.putBill(one); say(`${bill.merchant} is in your bills.`, () => book.removeBill(bill.id)); };
  const ignore = (one) => { book.ignored.push(one.key); book.save(); };
  return html`<section><${Title}>These come back every month<//><ul class="list">${found.map((one) => html`<li class="due" key=${one.key}><div class="entry-row"><${Stamp} category=${one.category} /><span class="who"><b>${one.merchant}</b><small>${EVERY[one.every]} around day ${Number(one.next.slice(8))}</small></span><span class="sum">${money(one.paise)}</span></div>
    <div class="row"><button type="button" class="button" onClick=${() => ignore(one)}>No</button><button type="button" class="button strong" onClick=${() => add(one)}><${Icon} name="repeat" size=${18} />Add to bills</button></div></li>`)}</ul></section>`;
}

export function Insights() {
  const [months, setMonths] = useState(6), [field, setField] = useState('spent');
  const now = today(), month = monthOf(now), items = since(book, now, months), series = monthSeries(book, month, months);
  const spending = items.filter((entry) => entry.kind === 'out');
  if (!book.items.length) return html`<div class="page"><header class="page-head"><h1>Insights</h1></header><${Empty} icon="chart-column">Insights appear when there are entries in the book.<//></div>`;
  const full = series.slice(0, -1).filter((one) => one.spent), average = full.length ? wholeRupees(full.reduce((sum, one) => sum + one.spent, 0) / full.length) : 0;
  const first = spending.at(-1)?.date ?? now, days = daysBetween(first, now) + 1, perDay = spending.length ? wholeRupees(total(spending) / days) : 0;
  const active = new Set(spending.map((entry) => entry.date)).size, moved = changes(book, month, now).slice(0, 5), weekdays = weekdayAverages(items, now), shops = topPayees(items);
  const received = series.some((one) => one.received);
  return html`<div class="page">
    <header class="page-head"><h1>Insights</h1></header>
    <div class="chips"><${Choice} small label="Range" value=${months} onPick=${setMonths} options=${[[6, '6 months'], [12, '12 months']]} />${received && html`<${Choice} small label="Money" value=${field} onPick=${setField} options=${[['spent', 'Spent'], ['received', 'Received']]} />`}</div>
    <section><${Title}>Month by month<//><${MonthColumns} series=${series} field=${field} strong=${series.length - 1} /></section>
    <dl class="facts-row"><div><dt>Average month</dt><dd>${average ? money(average) : 'Not yet'}</dd></div><div><dt>Each day</dt><dd>${money(perDay)}</dd></div><div><dt>Days without spending</dt><dd>${Math.max(0, days - active)}<small>of ${days}</small></dd></div></dl>
    ${moved.length > 0 && html`<section><${Title}>What changed<//><p class="hint">${monthName(month, 'short')} up to today, next to the same days of the three months before</p>
      <ul class="list">${moved.map((one) => html`<li key=${one.category}><button type="button" class="entry-row" onClick=${() => go('entries', { month, filter: { category: one.category } })}><${Stamp} category=${one.category} /><span class="who"><b>${one.category}</b><small>${money(one.spent)}, usually ${money(one.usual)}</small></span><span class=${`moved ${one.difference > 0 ? 'up' : 'down'}`}><${Icon} name=${one.difference > 0 ? 'trending-up' : 'trending-down'} size=${18} />${money(Math.abs(one.difference))}<small>${one.difference > 0 ? 'more' : 'less'}</small></span></button></li>`)}</ul></section>`}
    <${Repeats} />
    ${shops.length > 0 && html`<section><${Title}>Where you pay most<//><${Ranked} rows=${shops.map((one) => ({ name: one.merchant, paise: one.paise, note: `${one.times} ${one.times === 1 ? 'payment' : 'payments'}`, stamp: html`<${Stamp} category=${one.category} />` }))} onPick=${(row) => go('entries', { all: true, filter: { text: row.name } })} /></section>`}
    ${spending.length > 6 && html`<section><${Title}>A usual week<//><p class="hint">What you spend on average on each day of the week</p><${Columns} values=${weekdays} names=${DAYS.map((name) => name.slice(0, 3))} full=${DAYS} label=${`Average spending by weekday. The highest is ${DAYS[weekdays.indexOf(Math.max(...weekdays))]} with ${money(Math.max(...weekdays))}.`} height=${140} /></section>`}
  </div>`;
}

const total = (entries) => entries.reduce((sum, entry) => sum + entry.paise - entry.split.reduce((part, one) => part + one.paise, 0), 0);
