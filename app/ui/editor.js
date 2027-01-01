/** Write or change an entry. */
import { EVERY } from '../book/bills.js';
import { addDays, isRealDate, isoTime } from '../book/dates.js';
import { METHODS } from '../book/ledger.js';
import { calculate, formatAmount, plainAmount, shareOut } from '../book/money.js';
import { knownPeople } from '../book/people.js';
import { tick } from './native.js';
import { payNow } from './pay.js';
import { Choice, Icon, Sheet, Switch, html, remove, useRef, useState } from './parts.js';
import { book, close, open, say, today, view } from './store.js';

export const AmountField = ({ id, value, onInput, auto, label = 'Amount', error }) => {
  const field = useRef(), total = calculate(value), sum = /[-+*/×x÷]/.test(value.slice(1));
  const add = (sign) => { onInput(`${value.trim().replace(/[-+×]\s*$/, '').trim()} ${sign} `); field.current.focus(); };
  return html`<div class=${`amount ${error ? 'wrong' : ''}`}><label for=${id}>${label}</label>
    <div><span aria-hidden="true">₹</span><input id=${id} ref=${field} inputmode="decimal" autocomplete="off" enterkeyhint="next" autofocus=${auto} value=${value} onInput=${(event) => onInput(event.target.value)} placeholder="0" aria-invalid=${String(Boolean(error))} aria-describedby=${error ? `${id}-error` : null} />
      ${value.trim() && html`<span class="signs"><button type="button" aria-label="Add another amount" onClick=${() => add('+')}>+</button><button type="button" aria-label="Times" onClick=${() => add('×')}>×</button></span>`}</div>
    ${error ? html`<p class="error" id=${`${id}-error`}>${error}</p>` : sum && total && html`<p class="adds">= ${formatAmount(total)}</p>`}</div>`;
};

export function CategoryPicker({ value, kind, onPick }) {
  return html`<fieldset class="tiles"><legend>Category</legend>${book.categories(kind).concat(book.categories(kind, true).some((one) => one.name === value) && book.categories(kind).every((one) => one.name !== value) ? [{ name: value, icon: book.iconOf(value) }] : []).map(({ name, icon }) => html`<label key=${name}><input type="radio" name="category" value=${name} checked=${value === name} onChange=${() => onPick(name)} /><span><${Icon} name=${icon} />${name}</span></label>`)}
    <button type="button" onClick=${() => open('category', { kind })}><${Icon} name="plus" />New</button></fieldset>`;
}

/** "Today", "Yesterday" or a date from the calendar. */
export const DatePicker = ({ value, onPick, label = 'Date' }) => {
  const now = today();
  return html`<div class="dates"><${Choice} small label=${label} value=${value} onPick=${onPick} options=${[[now, 'Today'], [addDays(now, -1), 'Yesterday']]} /><input type="date" aria-label=${label} value=${value} onInput=${(event) => { if (isRealDate(event.target.value)) onPick(event.target.value); }} /></div>`;
};

function SplitPart({ draft, paise, change }) {
  const { split, owed, equal } = draft, known = knownPeople(book.items).filter((name) => !split.some((part) => part.name.toLowerCase() === name.toLowerCase()) && owed !== name).slice(0, 6);
  const [name, setName] = useState('');
  const add = (who) => { if (!who.trim()) return; setName(''); if (draft.mode === 'owed') change({ owed: who.trim() }); else change({ split: [...split, { name: who.trim(), paise: 0, paid: '' }] }); };
  const shares = equal && paise ? shareOut(paise, split.length + 1) : null;
  const mine = paise ? paise - (shares ? shares.slice(1).reduce((sum, one) => sum + one, 0) : split.reduce((sum, part) => sum + part.paise, 0)) : 0;
  return html`<div class="split">
    <${Choice} label="Who paid" value=${draft.mode} onPick=${(mode) => change({ mode })} options=${[['mine', 'I paid for us'], ['owed', 'A friend paid for me']]} />
    ${draft.mode === 'owed' ? html`<p class="hint">Write your own part as the amount. ${owed ? html`You owe it to <b>${owed}</b>.` : 'Who paid?'}</p>` : html`
      ${split.length > 0 && html`<${Switch} label="Equal parts" on=${equal} onChange=${(on) => change({ equal: on, split: split.map((part, index) => ({ ...part, paise: shares?.[index + 1] ?? part.paise })) })} />
      <ul class="shares"><li><span>You</span><b>${formatAmount(mine)}</b></li>${split.map((part, index) => html`<li key=${part.name}><span>${part.name}${part.paid && html`<small>paid back</small>`}</span>
        ${equal ? html`<b>${shares ? formatAmount(shares[index + 1]) : '₹0'}</b>` : html`<input inputmode="decimal" aria-label=${`Part of ${part.name}`} value=${part.text ?? (part.paise ? plainAmount(part.paise) : '')} onInput=${(event) => change({ split: split.map((one, at) => (at === index ? { ...one, text: event.target.value, paise: calculate(event.target.value) ?? 0 } : one)) })} />`}
        <button type="button" class="round" aria-label=${`Remove ${part.name}`} onClick=${() => change({ split: split.filter((_, at) => at !== index) })}><${Icon} name="x" size=${18} /></button></li>`)}</ul>`}`}
    <div class="row"><input type="text" aria-label="Name of a friend" placeholder="Name of a friend" maxlength="40" value=${name} onInput=${(event) => setName(event.target.value)} onKeyDown=${(event) => { if (event.key === 'Enter') { event.preventDefault(); add(name); } }} /><button type="button" class="button" disabled=${!name.trim()} onClick=${() => add(name)}>Add</button></div>
    ${known.length > 0 && html`<div class="chips wrap">${known.map((one) => html`<button type="button" class="chip" key=${one} onClick=${() => add(one)}><${Icon} name="plus" size=${16} />${one}</button>`)}</div>`}
  </div>`;
}

export function EntrySheet({ entry }) {
  const known = Boolean(entry.id), scanned = Boolean(entry.upi && !known && entry.kind !== 'in' && !entry.read);
  const [draft, setDraft] = useState(() => ({
    kind: 'out', merchant: '', note: '', method: entry.upi ? 'UPI' : '', date: today(), ...entry,
    amount: entry.paise ? plainAmount(entry.paise) : '', chosen: known || Boolean(entry.category), category: entry.category || book.suggestCategory(entry.merchant ?? '', entry.upi, entry.kind),
    split: entry.split ?? [], owed: entry.owed ?? '', mode: entry.owed ? 'owed' : 'mine', equal: !entry.split?.length || new Set(entry.split.map((part) => part.paise)).size === 1, splitting: Boolean(entry.split?.length || entry.owed), every: '', auto: false,
  }));
  const [errors, setErrors] = useState({}), [near, setNear] = useState(false);
  const change = (changes) => { setDraft((now) => ({ ...now, ...changes })); setErrors({}); };
  const { kind, merchant } = draft, paise = calculate(draft.amount), names = near ? book.suggestPayees(merchant, kind, 4) : [];
  const income = kind === 'in';

  const rename = (name) => change({ merchant: name, ...(!draft.chosen && { category: book.suggestCategory(name, draft.upi, kind) }) });
  const take = (one) => { change({ merchant: one.merchant, category: one.category, chosen: true, method: draft.method || one.method, ...(!draft.amount && { amount: plainAmount(one.paise) }) }); setNear(false); };

  const finish = () => {
    const wrong = {};
    if (!paise) wrong.amount = 'Write an amount such as 120 or 99.50.';
    if (!merchant.trim()) wrong.merchant = income ? 'Who sent it?' : 'Who did you pay?';
    let split = [];
    if (draft.splitting && !income && draft.mode === 'mine' && paise) {
      const shares = shareOut(paise, draft.split.length + 1);
      split = draft.split.map(({ name, paise: part, paid }, index) => ({ name, paid, paise: draft.equal ? shares[index + 1] : part })).filter((part) => part.paise > 0);
      if (split.reduce((sum, part) => sum + part.paise, 0) > paise) wrong.amount = 'The parts of your friends are more than the whole amount.';
    }
    setErrors(wrong);
    if (Object.keys(wrong).length) { document.getElementById(wrong.amount ? 'amount' : 'merchant')?.focus(); return null; }
    const { id, date, category, note, method, upi, ref, bill, settled, link, signed } = draft;
    return { id, date, category, note, method, upi, ref, bill, settled, link, signed, merchant, kind, paise, split, owed: draft.splitting && !income && draft.mode === 'owed' ? draft.owed : '', time: draft.time || (date === today() ? isoTime() : '') };
  };

  const save = async (event) => {
    event?.preventDefault();
    const ready = finish();
    if (!ready) return;
    const saved = book.put(ready);
    let bill = null;
    if (draft.every) {
      bill = book.putBill({ ...saved, id: '', every: draft.every, anchor: saved.date, next: saved.date, auto: draft.auto });
      book.put({ ...saved, bill: bill.id });
      book.skipBill(bill.id);
    }
    view.month = saved.date.slice(0, 7);
    tick();
    await close();
    say(known ? 'The entry is changed.' : `${formatAmount(saved.paise)} ${income ? 'from' : 'to'} ${saved.merchant} is in the book.`, known ? () => book.put(entry) : () => { book.remove(saved.id); if (bill) book.removeBill(bill.id); });
  };
  const pay = () => { const ready = finish(); if (ready) payNow(ready); };

  return html`<${Sheet} title=${known ? 'Change entry' : scanned ? 'Pay and write it in' : 'New entry'} tall
    action=${known && html`<button type="button" class="round" aria-label="Delete this entry" onClick=${async () => { await close(); remove(entry); }}><${Icon} name="trash-2" /></button>`}
    footer=${scanned ? html`<button type="button" class="button" onClick=${save}>Only write it in</button><button type="button" class="button strong" onClick=${pay}><${Icon} name="smartphone" size=${20} />Pay ${paise ? formatAmount(paise) : ''}</button>` : html`<button type="submit" form="entry" class="button strong wide">${known ? 'Save the change' : 'Write it in'}</button>`}>
    <form id="entry" onSubmit=${save} novalidate>
      ${!scanned && html`<${Choice} label="Kind" value=${kind} onPick=${(next) => change({ kind: next, chosen: false, category: book.suggestCategory(merchant, draft.upi, next) })} options=${[['out', 'Spent', 'arrow-up-right'], ['in', 'Received', 'arrow-down-left']]} />`}
      <${AmountField} id="amount" value=${draft.amount} error=${errors.amount} auto=${!entry.paise} onInput=${(amount) => change({ amount })} />
      <div class="field"><label for="merchant">${income ? 'From' : 'Paid to'}</label><input id="merchant" type="text" maxlength="80" autocomplete="off" enterkeyhint="done" value=${merchant} aria-invalid=${String(Boolean(errors.merchant))} onFocus=${() => setNear(true)} onBlur=${() => setTimeout(() => setNear(false), 180)} onInput=${(event) => { setNear(true); rename(event.target.value); }} />
        ${errors.merchant && html`<p class="error">${errors.merchant}</p>`}
        ${draft.upi && html`<p class="hint">${draft.upi}</p>`}
        ${names.length > 0 && html`<div class="chips wrap">${names.map((one) => html`<button type="button" class="chip" key=${one.merchant} onPointerDown=${(event) => event.preventDefault()} onClick=${() => take(one)}><${Icon} name=${book.iconOf(one.category)} size=${16} />${one.merchant}</button>`)}</div>`}</div>
      <${CategoryPicker} value=${draft.category} kind=${kind} onPick=${(category) => change({ category, chosen: true })} />
      <${DatePicker} value=${draft.date} onPick=${(date) => change({ date, time: '' })} />
      ${!scanned && html`<${Choice} label="Paid with" value=${draft.method} onPick=${(method) => change({ method: method === draft.method ? '' : method })} options=${METHODS.map((name) => [name, name])} />`}
      <div class="field"><label for="note">Note</label><input id="note" type="text" maxlength="200" autocomplete="off" enterkeyhint="done" value=${draft.note} onInput=${(event) => change({ note: event.target.value })} /></div>
      ${!income && html`<${Switch} label="Split with friends" on=${draft.splitting} onChange=${(splitting) => change({ splitting })} />${draft.splitting && html`<${SplitPart} draft=${draft} paise=${paise} change=${change} />`}`}
      ${!known && !scanned && html`<div class="field"><label for="every">Comes back</label><select id="every" value=${draft.every} onChange=${(event) => change({ every: event.target.value, auto: income })}><option value="">No</option>${Object.entries(EVERY).map(([name, text]) => html`<option key=${name} value=${name}>${text}</option>`)}</select></div>
        ${draft.every && html`<${Switch} label="Write it in by itself" hint="For payments that happen on their own, such as a salary or an EMI" on=${draft.auto} onChange=${(auto) => change({ auto })} />`}`}
      <button type="submit" hidden></button>
    </form>
  <//>`;
}
