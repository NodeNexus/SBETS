/** The charts: one ink colour for what you spent, grey for what it is compared with. Each one can also be read as a table. */
import { addMonths, daysIn, monthName } from '../book/dates.js';
import { runningTotal } from '../book/insights.js';
import { html, useLayoutEffect, useRef, useState } from './parts.js';
import { book, money, shortMoney } from './store.js';

/** The width of the chart in pixels, also after the screen was turned. */
function useWidth() {
  const box = useRef(), [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const watcher = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    watcher.observe(box.current);
    return () => watcher.disconnect();
  }, []);
  return [box, width];
}

/** Round steps for the scale: 1, 2 or 5 with zeros. */
export function steps(most, count = 3) {
  const rough = most / count, power = 10 ** Math.floor(Math.log10(rough || 1));
  const step = [1, 2, 5, 10].map((one) => one * power).find((one) => one >= rough) || 1;
  const lines = [];
  for (let value = step; value < most + step; value += step) lines.push(value);
  return lines;
}

const Table = ({ head, rows }) => html`<details class="twin"><summary>Show as a table</summary><div class="scroll"><table><thead><tr>${head.map((name) => html`<th key=${name}>${name}</th>`)}</tr></thead><tbody>${rows.map((row, index) => html`<tr key=${index}>${row.map((cell, at) => html`<td key=${at}>${cell}</td>`)}</tr>`)}</tbody></table></div></details>`;

/** What a pointer, a finger or the arrow keys point at. */
function usePick(count, at) {
  const [pick, setPick] = useState(null);
  const point = (event) => { const box = event.currentTarget.getBoundingClientRect(); setPick(Math.max(0, Math.min(count - 1, at(event.clientX - box.left)))); };
  const keys = (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (step) { event.preventDefault(); setPick((now) => Math.max(0, Math.min(count - 1, (now ?? (step > 0 ? -1 : count)) + step))); }
    if (event.key === 'Escape') setPick(null);
  };
  return [pick, { tabIndex: 0, onPointerMove: point, onPointerDown: point, onPointerLeave: () => setPick(null), onKeyDown: keys, onBlur: () => setPick(null) }];
}

const Tip = ({ x, width, children }) => html`<div class="tip" role="status" style=${{ left: `${Math.max(74, Math.min(width - 74, x))}px` }}>${children}</div>`;

/** The total of the month as it grows, next to the month before and the limit. */
export function PaceLine({ month, until }) {
  const [box, width] = useWidth(), days = daysIn(month), before = addMonths(month, -1);
  const now = runningTotal(book, month, until), last = book.month(before).spent ? runningTotal(book, before) : [];
  const height = 168, left = 46, right = 14, top = 14, bottom = 22, limit = book.limit;
  const most = Math.max(now.at(-1) ?? 0, last.at(-1) ?? 0, limit, 10000), lines = steps(most), high = lines.at(-1);
  const inner = Math.max(1, width - left - right), x = (day) => left + (day / (Math.max(days, last.length) - 1)) * inner, y = (paise) => height - bottom - (paise / high) * (height - top - bottom);
  const [pick, events] = usePick(Math.max(days, last.length), (at) => Math.round(((at - left) / inner) * (Math.max(days, last.length) - 1)));
  const path = (values) => values.map((paise, day) => `${day ? 'L' : 'M'}${x(day).toFixed(1)} ${y(paise).toFixed(1)}`).join('');
  const name = monthName(month, 'short'), lastName = monthName(before, 'short');
  return html`<div class="chart" ref=${box}>
    ${last.length > 0 && html`<p class="legend"><span class="key now"></span>${name}<span class="key before"></span>${lastName}</p>`}
    ${width > 0 && html`<div class="plot" ...${events} role="img" aria-label=${`Running total for ${monthName(month)}: ${money(now.at(-1) ?? 0)}.${last.length ? ` ${monthName(before)} ended at ${money(last.at(-1))}.` : ''}`}>
      <svg width=${width} height=${height}>
        ${lines.map((value) => html`<g key=${value}><line class="grid" x1=${left} x2=${width - right} y1=${y(value)} y2=${y(value)} /><text x=${left - 8} y=${y(value) + 4} text-anchor="end">${shortMoney(value)}</text></g>`)}
        <line class="base" x1=${left} x2=${width - right} y1=${y(0)} y2=${y(0)} />
        ${[1, 10, 20, days].map((day) => html`<text key=${day} x=${x(day - 1)} y=${height - 5} text-anchor=${day === 1 ? 'start' : day === days ? 'end' : 'middle'}>${day}</text>`)}
        ${limit > 0 && html`<g><line class="limit" x1=${left} x2=${width - right} y1=${y(limit)} y2=${y(limit)} /><text class="strong halo" x=${left + 6} y=${y(limit) - 6}>Limit ${shortMoney(limit)}</text></g>`}
        ${last.length > 0 && html`<path class="line before" d=${path(last)} />`}
        <path class="wash" d=${now.length > 1 ? `${path(now)}L${x(now.length - 1)} ${y(0)}L${x(0)} ${y(0)}Z` : ''} />
        <path class="line now" d=${path(now)} />
        ${now.length > 0 && html`<circle class="dot" cx=${x(now.length - 1)} cy=${y(now.at(-1))} r="5" />`}
        ${pick !== null && html`<line class="cross" x1=${x(pick)} x2=${x(pick)} y1=${top} y2=${y(0)} />`}
      </svg>
      ${pick !== null && html`<${Tip} x=${x(pick)} width=${width}><small>By day ${pick + 1}</small>${pick < now.length && html`<span><i class="key now"></i><b>${money(now[pick])}</b> ${name}</span>`}${pick < last.length && html`<span><i class="key before"></i><b>${money(last[pick])}</b> ${lastName}</span>`}<//>`}
    </div>`}
    <${Table} head=${['Day', name, ...(last.length ? [lastName] : [])]} rows=${Array.from({ length: Math.max(now.length, last.length) }, (_, day) => [day + 1, day < now.length ? money(now[day]) : '', ...(last.length ? [day < last.length ? money(last[day]) : ''] : [])])} />
  </div>`;
}

/**
 * Columns for days, months or weekdays. "strong" is the one that matters and keeps the full colour,
 * "average" draws a line across, "onPick" opens what is behind a column.
 */
export function Columns({ values, names, full, strong = null, average = 0, label, height = 156, every = 1, onPick }) {
  const [box, width] = useWidth(), most = Math.max(...values, average, 10000), lines = steps(most, 2), high = lines.at(-1);
  const left = 46, right = 4, top = 20, bottom = 22, slot = Math.max(1, width - left - right) / values.length, thick = Math.min(24, Math.max(3, slot - Math.max(2, slot * 0.3)));
  const y = (paise) => height - bottom - (paise / high) * (height - top - bottom), x = (index) => left + index * slot + (slot - thick) / 2;
  const [pick, events] = usePick(values.length, (at) => Math.floor((at - left) / slot));
  const peak = values.indexOf(Math.max(...values)), marked = strong ?? peak;
  const column = (paise, index) => { const h = y(0) - y(paise), r = Math.min(4, thick / 2, h); return `M${x(index)} ${y(0)}v${-(h - r)}q0 ${-r} ${r} ${-r}h${thick - 2 * r}q${r} 0 ${r} ${r}v${h - r}z`; };
  return html`<div class="chart" ref=${box}>
    ${width > 0 && html`<div class=${`plot ${onPick ? 'press' : ''}`} ...${events} role="img" aria-label=${label} onClick=${() => pick !== null && onPick?.(pick)}>
      <svg width=${width} height=${height}>
        ${lines.map((value) => html`<g key=${value}><line class="grid" x1=${left} x2=${width - right} y1=${y(value)} y2=${y(value)} /><text x=${left - 8} y=${y(value) + 4} text-anchor="end">${shortMoney(value)}</text></g>`)}
        ${pick !== null && html`<rect class="band" x=${left + pick * slot} y=${top - 6} width=${slot} height=${y(0) - top + 6} />`}
        ${values.map((paise, index) => paise > 0 && html`<path key=${index} class=${`column ${strong !== null && index !== strong ? 'quiet' : ''}`} d=${column(paise, index)} />`)}
        <line class="base" x1=${left} x2=${width - right} y1=${y(0)} y2=${y(0)} />
        ${average > 0 && html`<g><line class="limit" x1=${left} x2=${width - right} y1=${y(average)} y2=${y(average)} /><text class="strong halo" x=${left + 6} y=${y(average) - 6}>Average ${shortMoney(average)}</text></g>`}
        ${values[marked] > 0 && html`<text class="strong halo" x=${Math.max(left + 18, Math.min(width - 22, x(marked) + thick / 2))} y=${(average > 0 && y(values[marked]) > y(average) - 4 && y(values[marked]) < y(average) + 22 ? y(average) : y(values[marked])) - 6} text-anchor="middle">${shortMoney(values[marked])}</text>`}
        ${names.map((name, index) => (index % every === 0 || index === names.length - 1) && !(every > 1 && index !== names.length - 1 && names.length - 1 - index < every / 2) && html`<text key=${index} x=${left + (index + 0.5) * slot} y=${height - 5} text-anchor="middle">${name}</text>`)}
      </svg>
      ${pick !== null && html`<${Tip} x=${left + (pick + 0.5) * slot} width=${width}><small>${(full ?? names)[pick]}</small><span><b>${money(values[pick])}</b></span><//>`}
    </div>`}
    <${Table} head=${['', 'Amount']} rows=${values.map((paise, index) => [(full ?? names)[index], money(paise)])} />
  </div>`;
}

export const DayColumns = ({ month, onPick }) => {
  const values = book.days(month), name = monthName(month, 'short');
  return html`<${Columns} values=${values} names=${values.map((_, index) => index + 1)} full=${values.map((_, index) => `${index + 1} ${name}`)} every=${5} label=${`Spending on each day of ${monthName(month)}. The highest day is ${money(Math.max(...values))}.`} onPick=${onPick} />`;
};

export const MonthColumns = ({ series, field, strong }) => {
  const values = series.map((one) => one[field]), done = values.slice(0, -1).filter(Boolean);
  const average = done.length > 1 ? Math.round(done.reduce((sum, paise) => sum + paise, 0) / done.length) : 0;
  return html`<${Columns} values=${values} names=${series.map((one) => monthName(one.month, 'short').slice(0, 3))} full=${series.map((one) => monthName(one.month))} strong=${strong} average=${average} every=${series.length > 8 ? 2 : 1} label=${`${field === 'spent' ? 'Spent' : 'Received'} in each of ${series.length} months${average ? `, ${money(average)} on average` : ''}.`} />`;
};

/** Ranked bars with the name above: categories, shops. All in one colour, because the length tells the amount. */
export const Ranked = ({ rows, onPick }) => {
  const most = Math.max(...rows.map((row) => row.paise), 1);
  return html`<ul class="ranked">${rows.map((row) => html`<li key=${row.name}><button type="button" onClick=${() => onPick?.(row)}>${row.stamp}<span><b>${row.name}</b><em>${money(row.paise)}</em><small>${row.note}</small><i style=${{ width: `${Math.max(1.5, (row.paise / most) * 100)}%` }}></i></span></button></li>`)}</ul>`;
};

