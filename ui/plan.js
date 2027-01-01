/** What you want to spend, what comes back every month, and who owes whom. */
import { EVERY, dueText } from '../book/bills.js';
import { addMonths, dayName, daysBetween, monthOf } from '../book/dates.js';
import { calculate, plainAmount } from '../book/money.js';
import { balances, settle } from '../book/people.js';
import { monthPlan, suggestLimit } from '../book/plan.js';
import { buildUpi, isUpiId } from '../book/upi.js';
import { AmountField, CategoryPicker } from './editor.js';
import { Repeats } from './insights.js';
import { share } from './native.js';
import { Code } from './pay.js';
import { Choice, Entry, Icon, Meter, Sheet, Stamp, Switch, Title, html, useState } from './parts.js';
import { PICTURES } from './icons.js';
import { book, close, money, open, say, today } from './store.js';

export function Plan() {
  const now = today(), month = monthOf(now), plan = monthPlan(book, month, now), people = balances(book.items);
  const budgets = Object.entries(book.budgets), owedToYou = people.filter((one) => one.paise > 0).reduce((sum, one) => sum + one.paise, 0);
  return html`<div class="page">
    <header class="page-head"><h1>Plan</h1></header>
    <section><${Title} action=${book.limit ? 'Change' : ''} onAction=${() => open('limit')}>Limit for a month<//>
      ${book.limit ? html`<p class="big">${money(Math.max(0, plan.left))}<small>left of ${money(book.limit)}</small></p><${Meter} used=${plan.spent} of=${book.limit} label="Monthly limit" />
        <p class="hint">${plan.left < 0 ? `${money(-plan.left)} over the limit.` : `${money(plan.perDay)} a day for the ${plan.daysLeft} days that are left${plan.reserved ? `, after ${money(plan.reserved)} for open bills` : ''}.`}</p>` : html`<button type="button" class="line" onClick=${() => open('limit')}><${Icon} name="target" /><span>Set a monthly limit<small>SBETS then shows what is safe to spend each day</small></span></button>`}</section>
    <section><${Title} action="Add" onAction=${() => open('budget', {})}>Budgets<//>
      ${budgets.length ? html`<ul class="list">${budgets.map(([name, budget]) => { const used = plan.byCategory[name] ?? 0; return html`<li key=${name}><button type="button" class="budget" onClick=${() => open('budget', { category: name })}><${Stamp} category=${name} /><span><b>${name}</b><em>${money(used)}<small>of ${money(budget)}</small></em><${Meter} used=${used} of=${budget} label=${`Budget for ${name}`} /><small>${used > budget ? `${money(used - budget)} over` : `${money(budget - used)} left`}</small></span></button></li>`; })}</ul>` : html`<p class="hint">A budget watches one category, such as Food, and warns you at 80%.</p>`}</section>
    <section><${Title} action="Add" onAction=${() => open('bill', { bill: {} })}>Bills and regular payments<//>
      ${book.bills.length ? html`<ul class="list">${book.bills.map((bill) => { const days = daysBetween(now, bill.next); return html`<li key=${bill.id}><button type="button" class="entry-row" onClick=${() => open('bill', { bill })}><${Stamp} category=${bill.category} kind=${bill.kind} /><span class="who"><b>${bill.merchant}</b><small class=${days < 0 && !bill.auto ? 'late' : ''}>${bill.auto ? `By itself, ${dayName(bill.next, now)}` : days <= 5 ? dueText(days) : dayName(bill.next, now)} · ${EVERY[bill.every]}</small></span><span class=${`sum ${bill.kind}`}>${bill.kind === 'in' ? '+' : ''}${money(bill.paise)}</span></button></li>`; })}</ul>` : html`<p class="hint">Rent, recharges, subscriptions, EMIs, a salary. SBETS reminds you and keeps the money aside in your plan.</p>`}</section>
    <${Repeats} />
    <section><${Title}>Friends<//>
      ${people.length ? html`<ul class="list">${people.map((one) => html`<li key=${one.name}><button type="button" class="entry-row" onClick=${() => open('person', { name: one.name })}><span class="stamp letter">${one.name.slice(0, 1).toUpperCase()}</span><span class="who"><b>${one.name}</b><small>${one.parts.length} ${one.parts.length === 1 ? 'payment' : 'payments'}</small></span><span class=${`sum ${one.paise > 0 ? 'in' : ''}`}>${money(Math.abs(one.paise))}<small>${one.paise > 0 ? 'owes you' : one.paise < 0 ? 'you owe' : 'even'}</small></span></button></li>`)}</ul>${owedToYou > 0 && people.length > 1 && html`<p class="hint">${money(owedToYou)} is still to come back to you.</p>`}` : html`<p class="hint">Nobody owes anything. When you write in a payment, switch on "Split with friends" and SBETS keeps count.</p>`}</section>
  </div>`;
}

export function LimitSheet() {
  const idea = suggestLimit(book, today()), [amount, setAmount] = useState(book.limit ? plainAmount(book.limit) : ''), [error, setError] = useState('');
  const save = async (event) => {
    event?.preventDefault();
    const paise = calculate(amount);
    if (!paise) { setError('Write an amount such as 25000.'); return; }
    book.setLimit(paise);
    await close();
  };
  return html`<${Sheet} title="Monthly limit" footer=${html`${book.limit > 0 && html`<button type="button" class="button" onClick=${async () => { book.setLimit(0); await close(); }}>Remove it</button>`}<button type="submit" form="limit" class="button strong">Save</button>`}>
    <form id="limit" onSubmit=${save} novalidate><${AmountField} id="limit-amount" label="I want to stay under" value=${amount} error=${error} auto onInput=${(value) => { setAmount(value); setError(''); }} />
    ${idea > 0 && html`<div class="chips wrap"><button type="button" class="chip" onClick=${() => setAmount(plainAmount(idea))}>Your usual month: ${money(idea)}</button></div>`}
    <p class="hint">It counts everything you spend in a calendar month. Income does not change it.</p></form>
  <//>`;
}

export function BudgetSheet({ category }) {
  const free = book.categories().filter((one) => !book.budgets[one.name]), [name, setName] = useState(category ?? free[0]?.name ?? 'Other');
  const [amount, setAmount] = useState(category ? plainAmount(book.budgets[category]) : ''), [error, setError] = useState('');
  const last = book.month(addMonths(monthOf(today()), -1)).byCategory[name];
  const save = async (event) => {
    event?.preventDefault();
    const paise = calculate(amount);
    if (!paise) { setError('Write an amount such as 5000.'); return; }
    book.setBudget(name, paise);
    await close();
  };
  return html`<${Sheet} title=${category ? `Budget for ${category}` : 'New budget'} footer=${html`${category && html`<button type="button" class="button" onClick=${async () => { book.setBudget(category, 0); await close(); }}>Remove it</button>`}<button type="submit" form="budget" class="button strong">Save</button>`}>
    <form id="budget" onSubmit=${save} novalidate>${!category && html`<div class="chips wrap">${free.map((one) => html`<button type="button" class=${`chip ${one.name === name ? 'on' : ''}`} aria-pressed=${String(one.name === name)} key=${one.name} onClick=${() => setName(one.name)}><${Icon} name=${one.icon} size=${18} />${one.name}</button>`)}</div>`}
    <${AmountField} id="budget-amount" label=${`For ${name} each month`} value=${amount} error=${error} auto=${Boolean(category)} onInput=${(value) => { setAmount(value); setError(''); }} />
    ${last > 0 && html`<p class="hint">Last month it was ${money(last)}.</p>`}</form>
  <//>`;
}

export function BillSheet({ bill }) {
  const known = Boolean(bill.id), now = today();
  const [draft, setDraft] = useState({ merchant: '', category: 'Bills', note: '', upi: '', kind: 'out', method: '', every: 'month', auto: false, ...bill, next: bill.next ?? now, amount: bill.paise ? plainAmount(bill.paise) : '' }), [errors, setErrors] = useState({});
  const change = (changes) => { setDraft({ ...draft, ...changes }); setErrors({}); };
  const save = async (event) => {
    event?.preventDefault();
    const paise = calculate(draft.amount), wrong = {};
    if (!paise) wrong.amount = 'Write an amount such as 499.';
    if (!draft.merchant.trim()) wrong.merchant = 'Give it a name.';
    if (draft.upi.trim() && !isUpiId(draft.upi)) wrong.upi = 'A UPI ID looks like name@bank.';
    setErrors(wrong);
    if (Object.keys(wrong).length) return;
    const moved = draft.next !== bill.next || draft.every !== bill.every;
    const saved = book.putBill({ ...draft, paise, upi: draft.upi.trim(), anchor: moved ? draft.next : bill.anchor });
    book.runAutomatic(now);
    await close();
    say(known ? `${saved.merchant} is changed.` : `${saved.merchant} is in your bills.`, known ? () => book.putBill(bill) : () => book.removeBill(saved.id));
  };
  const erase = async () => { await close(); book.removeBill(bill.id); say(`${bill.merchant} is deleted. What you paid stays in the book.`, () => book.putBill(bill)); };
  const skip = async () => { await close(); book.skipBill(bill.id); say(`Skipped once. Next: ${dayName(book.bills.find((one) => one.id === bill.id).next, now)}.`, () => book.putBill(bill)); };
  return html`<${Sheet} title=${known ? 'Change bill' : 'New bill'} tall action=${known && html`<button type="button" class="round" aria-label="Delete this bill" onClick=${erase}><${Icon} name="trash-2" /></button>`}
    footer=${html`${known && html`<button type="button" class="button" onClick=${skip}><${Icon} name="skip-forward" size=${18} />Skip once</button>`}<button type="submit" form="bill" class="button strong">Save</button>`}>
    <form id="bill" onSubmit=${save} novalidate>
      <${Choice} label="Kind" value=${draft.kind} onPick=${(kind) => change({ kind, category: kind === 'in' ? 'Salary' : 'Bills', auto: kind === 'in' })} options=${[['out', 'I pay', 'arrow-up-right'], ['in', 'I receive', 'arrow-down-left']]} />
      <div class="field"><label for="bill-name">Name</label><input id="bill-name" type="text" maxlength="80" autocomplete="off" value=${draft.merchant} aria-invalid=${String(Boolean(errors.merchant))} onInput=${(event) => change({ merchant: event.target.value, ...(!known && { category: event.target.value.trim() && book.suggestCategory(event.target.value, '', draft.kind) !== book.categories(draft.kind).at(-1).name ? book.suggestCategory(event.target.value, '', draft.kind) : draft.category }) })} />${errors.merchant && html`<p class="error">${errors.merchant}</p>`}</div>
      <${AmountField} id="bill-amount" value=${draft.amount} error=${errors.amount} onInput=${(amount) => change({ amount })} />
      <div class="pair"><div class="field"><label for="bill-every">How often</label><select id="bill-every" value=${draft.every} onChange=${(event) => change({ every: event.target.value })}>${Object.entries(EVERY).map(([name, text]) => html`<option key=${name} value=${name}>${text}</option>`)}</select></div>
      <div class="field"><label for="bill-next">Next time</label><input id="bill-next" type="date" value=${draft.next} onInput=${(event) => { if (event.target.value) change({ next: event.target.value }); }} /></div></div>
      <${CategoryPicker} value=${draft.category} kind=${draft.kind} onPick=${(category) => change({ category })} />
      ${draft.kind === 'out' && html`<div class="field"><label for="bill-upi">UPI ID to pay to</label><input id="bill-upi" type="text" inputmode="email" autocapitalize="off" autocomplete="off" placeholder="name@bank" value=${draft.upi} aria-invalid=${String(Boolean(errors.upi))} onInput=${(event) => change({ upi: event.target.value })} />${errors.upi ? html`<p class="error">${errors.upi}</p>` : html`<p class="hint">With it, the bill gets a Pay button.</p>`}</div>`}
      <${Switch} label="Write it in by itself" hint="For payments that happen on their own, such as a salary or an EMI" on=${draft.auto} onChange=${(auto) => change({ auto })} />
      <button type="submit" hidden></button>
    </form>
  <//>`;
}

export function PersonSheet({ name }) {
  const person = balances(book.items).find((one) => one.name.toLowerCase() === name.toLowerCase());
  const entries = book.items.filter((entry) => entry.owed.toLowerCase() === name.toLowerCase() || entry.split.some((part) => part.name.toLowerCase() === name.toLowerCase()));
  const done = async () => { const before = settle(book, name, today()); await close(); say(`You and ${name} are even.`, () => { for (const entry of before) book.put(entry); }); };
  const owes = person && person.paise > 0;
  return html`<${Sheet} title=${name} tall footer=${person && html`${owes && html`<button type="button" class="button" onClick=${() => open('collect', { name, paise: person.paise })}><${Icon} name="qr-code" size=${18} />Collect</button>`}<button type="button" class="button strong" onClick=${done}><${Icon} name="check" size=${18} />${owes ? 'Paid back' : 'I paid it back'}</button>`}>
    <p class="big">${person ? money(Math.abs(person.paise)) : 'Even'}<small>${!person ? 'nothing is open' : owes ? `${name} owes you` : `you owe ${name}`}</small></p>
    <ul class="list">${entries.slice(0, 60).map((entry) => html`<${Entry} key=${entry.id} entry=${entry} showDay />`)}</ul>
  <//>`;
}

/** Ask a friend for the money: a code on the screen, or a message with a payment link. */
export function CollectSheet({ name, paise }) {
  const [upi, setUpi] = useState(book.me.upi), [mine, setMine] = useState(book.me.name), [wrong, setWrong] = useState(''), ready = isUpiId(book.me.upi);
  const keep = (event) => { event?.preventDefault(); if (!isUpiId(upi)) { setWrong('A UPI ID looks like name@bank. You find yours in your UPI app.'); return; } book.setMe({ upi, name: mine }); };
  if (!ready) return html`<${Sheet} title="Your UPI ID" footer=${html`<button type="submit" form="me" class="button strong wide">Save and go on</button>`}><form id="me" onSubmit=${keep} novalidate>
    <p class="hint">Friends pay to this ID. It stays in your book, and is part of the code you show them.</p>
    <div class="field"><label for="my-upi">UPI ID</label><input id="my-upi" type="text" inputmode="email" autocapitalize="off" autocomplete="off" autofocus placeholder="name@bank" value=${upi} aria-invalid=${String(Boolean(wrong))} onInput=${(event) => { setUpi(event.target.value); setWrong(''); }} />${wrong && html`<p class="error">${wrong}</p>`}</div>
    <div class="field"><label for="my-name">Your name</label><input id="my-name" type="text" maxlength="60" autocomplete="name" value=${mine} onInput=${(event) => setMine(event.target.value)} /></div></form><//>`;
  const link = buildUpi({ upi: book.me.upi, merchant: book.me.name || book.me.upi, paise, note: 'Shared expenses' });
  const send = async () => { const how = await share(`Hi ${name}, your part of our expenses is ${money(paise)}. You can pay it to ${book.me.upi}\n${link}`); if (how === 'copied') say('The message is copied.'); else if (!how) say('Sharing does not work here.'); };
  return html`<${Sheet} title=${`Collect from ${name}`} footer=${html`<button type="button" class="button strong wide" onClick=${send}><${Icon} name="share-2" size=${20} />Send a message</button>`}>
    <p class="pay-to"><b>${money(paise)}</b>to ${book.me.upi}</p><${Code} text=${link} label=${`UPI code for ${money(paise)}`} /><p class="hint">Let ${name} scan it with any UPI app. Then tap "Paid back".</p>
  <//>`;
}

export function CategorySheet({ kind = 'out' }) {
  const [name, setName] = useState(''), [icon, setIcon] = useState('tag'), [wrong, setWrong] = useState('');
  const save = async (event) => { event?.preventDefault(); if (!name.trim()) { setWrong('Give it a name.'); return; } if (!book.addCategory(name, icon, kind)) { setWrong('You already have a category with this name.'); return; } await close(); };
  return html`<${Sheet} title="New category" footer=${html`<button type="submit" form="category" class="button strong wide">Add</button>`}><form id="category" onSubmit=${save} novalidate>
    <div class="field"><label for="category-name">Name</label><input id="category-name" type="text" maxlength="30" autocomplete="off" autofocus value=${name} aria-invalid=${String(Boolean(wrong))} onInput=${(event) => { setName(event.target.value); setWrong(''); }} />${wrong && html`<p class="error">${wrong}</p>`}</div>
    <fieldset class="tiles plain-tiles"><legend>Picture</legend>${PICTURES.map((one) => html`<label key=${one}><input type="radio" name="picture" value=${one} checked=${icon === one} onChange=${() => setIcon(one)} aria-label=${one.replace(/-/g, ' ')} /><span><${Icon} name=${one} /></span></label>`)}</fieldset></form>
  <//>`;
}

