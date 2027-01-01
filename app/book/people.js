/** Who owes you, and whom you owe, worked out from the entries themselves. */
const keyOf = (name) => name.trim().toLowerCase();

/** One line per person with open parts. A positive amount is owed to you, a negative one by you. */
export function balances(items) {
  const people = new Map();
  const add = (name, paise, entry) => {
    const person = people.get(keyOf(name)) ?? { name, paise: 0, parts: [] };
    person.paise += paise;
    person.parts.push({ entry, paise });
    people.set(keyOf(name), person);
  };
  for (const entry of items) {
    for (const part of entry.split) if (!part.paid) add(part.name, part.paise, entry);
    if (entry.owed && !entry.settled) add(entry.owed, -entry.paise, entry);
  }
  return [...people.values()].sort((a, b) => Math.abs(b.paise) - Math.abs(a.paise) || a.name.localeCompare(b.name));
}

/** Mark everything between you and that person as paid. Returns the entries as they were, for an undo. */
export function settle(book, name, date) {
  const before = [];
  book.items = book.items.map((entry) => {
    const mine = entry.split.some((part) => !part.paid && keyOf(part.name) === keyOf(name));
    const theirs = entry.owed && !entry.settled && keyOf(entry.owed) === keyOf(name);
    if (!mine && !theirs) return entry;
    before.push(entry);
    return { ...entry, settled: theirs ? date : entry.settled, split: entry.split.map((part) => (!part.paid && keyOf(part.name) === keyOf(name) ? { ...part, paid: date } : part)) };
  });
  book.save();
  return before;
}

/** Names you split with before, the most recent first. */
export function knownPeople(items) {
  const names = new Map();
  for (const entry of items) for (const name of [...entry.split.map((part) => part.name), entry.owed].filter(Boolean)) if (!names.has(keyOf(name))) names.set(keyOf(name), name);
  return [...names.values()];
}
