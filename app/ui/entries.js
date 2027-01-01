/** All entries, like a page in an account book: the day in the margin, the payments next to the red line. */
import { dayName, monthName, toDate, weekday, WEEKDAYS } from '../book/dates.js';
import { search } from '../book/insights.js';
import { METHODS, ownShare } from '../book/ledger.js';
import { knownPeople } from '../book/people.js';
import { MonthPicker } from './home.js';
import { saveFile } from './native.js';
import { Choice, Empty, Entry, Icon, Sheet, html, useState } from './parts.js';
import { book, close, money, open, redraw, say, today, view } from './store.js';

const change = (filter) => { view.filter = { ...view.filter, ...filter }; redraw(); };

export function Entries() {
  const [most, setMost] = useState(80), { filter } = view;
  const wide = view.all || Boolean(filter.person), pool = wide ? book.items : book.month(view.month).items;
  const found = search(pool, filter), shown = found.slice(0, most), filtered = Object.values(filter).some(Boolean);
  const out = found.reduce((sum, entry) => sum + (entry.kind === 'out' ? ownShare(entry) : 0), 0), into = found.reduce((sum, entry) => sum + (entry.kind === 'in' ? entry.paise : 0), 0);
  const days = [];
  for (const entry of shown) { if (days.at(-1)?.date !== entry.date) days.push({ date: entry.date, items: [] }); days.at(-1).items.push(entry); }
  const chips = [['category', filter.category], ['kind', { in: 'Received', out: 'Spent' }[filter.kind]], ['method', filter.method], ['person', filter.person]].filter(([, text]) => text);
  return html`<div class="page entries">
    <header class="page-head">${wide ? html`<h1 class="all">All entries</h1>` : html`<${MonthPicker} />`}</header>
    <div class="tools">
      <label class="find"><${Icon} name="search" size=${20} /><input id="search" type="search" placeholder="Shop, note, amount" aria-label="Search entries" value=${filter.text ?? ''} onInput=${(event) => change({ text: event.target.value })} /></label>
      <button type="button" class="round fill" aria-label="Filter" onClick=${() => open('filter')}><${Icon} name="sliders-horizontal" /></button>
    </div>
    <div class="chips"><${Choice} small label="Time" value=${wide ? 'all' : 'month'} onPick=${(name) => { view.all = name === 'all'; if (!view.all) change({ person: '' }); redraw(); }} options=${[['month', 'This month'], ['all', 'All time']]} />
      ${chips.map(([name, text]) => html`<button type="button" class="chip on" key=${name} aria-label=${`Remove the filter ${text}`} onClick=${() => change({ [name]: '' })}>${text}<${Icon} name="x" size=${16} /></button>`)}</div>
    ${found.length > 0 && html`<p class="sums"><span>${found.length} ${found.length === 1 ? 'entry' : 'entries'}</span>${out > 0 && html`<span><b>${money(out)}</b> spent</span>`}${into > 0 && html`<span class="in"><b>${money(into)}</b> received</span>`}</p>`}
    <div class="days">${days.map(({ date, items }) => {
      const total = items.reduce((sum, entry) => sum + (entry.kind === 'out' ? ownShare(entry) : 0), 0);
      return html`<section class="day" key=${date}><div class="margin" aria-hidden="true"><b>${toDate(date).getDate()}</b>${wide ? monthName(date, 'short') : WEEKDAYS[weekday(date)]}</div>
        <div><h2>${dayName(date, today())}<span>${total > 0 && money(total)}</span></h2><ul class="list">${items.map((entry) => html`<${Entry} key=${entry.id} entry=${entry} />`)}</ul></div></section>`;
    })}</div>
    ${!found.length && html`<${Empty} icon=${filtered ? 'search' : 'book-open'}>${filtered ? html`No entry matches.${!wide && html` <button type="button" class="link" onClick=${() => { view.all = true; redraw(); }}>Look in all months</button>`}` : `Nothing in ${monthName(view.month)} yet.`}<//>`}
    ${found.length > most && html`<button type="button" class="button wide" onClick=${() => setMost(most + 120)}>Show more</button>`}
    ${found.length > 0 && html`<button type="button" class="button wide" onClick=${async () => { if (await saveFile(`sbets-${filtered || wide ? 'entries' : view.month}.csv`, ['\uFEFF', book.toCsv(found)], 'text/csv')) say('These entries are saved as a CSV file.'); }}><${Icon} name="download" size=${18} />Save these as CSV</button>`}
  </div>`;
}

export function FilterSheet() {
  const { filter } = view, people = knownPeople(book.items), used = [...new Set(book.items.map((entry) => entry.category))].sort();
  return html`<${Sheet} title="Filter" footer=${html`<button type="button" class="button" onClick=${() => { view.filter = {}; close(); }}>Clear</button><button type="button" class="button strong" onClick=${() => close()}>Show</button>`}>
    <h3>Money</h3><${Choice} label="Money" value=${filter.kind ?? ''} onPick=${(kind) => change({ kind })} options=${[['', 'Both'], ['out', 'Spent'], ['in', 'Received']]} />
    <h3>Paid with</h3><${Choice} label="Paid with" value=${filter.method ?? ''} onPick=${(method) => change({ method })} options=${[['', 'Any'], ...METHODS.map((name) => [name, name])]} />
    ${used.length > 0 && html`<h3>Category</h3><div class="chips wrap">${used.map((name) => html`<button type="button" class=${`chip ${filter.category === name ? 'on' : ''}`} key=${name} aria-pressed=${String(filter.category === name)} onClick=${() => change({ category: filter.category === name ? '' : name })}><${Icon} name=${book.iconOf(name)} size=${18} />${name}</button>`)}</div>`}
    ${people.length > 0 && html`<h3>Split with</h3><div class="chips wrap">${people.map((name) => html`<button type="button" class=${`chip ${filter.person === name ? 'on' : ''}`} key=${name} aria-pressed=${String(filter.person === name)} onClick=${() => change({ person: filter.person === name ? '' : name })}>${name}</button>`)}</div>`}
  <//>`;
}

