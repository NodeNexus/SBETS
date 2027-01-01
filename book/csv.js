/** Quote when needed, and stop spreadsheets from running a cell as a formula. */
function csvCell(value) {
  const text = /^[=+\-@]/.test(value) ? `'${value}` : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export const toCsv = (rows) => rows.map((row) => row.map((value) => csvCell(value ?? '')).join(',')).join('\r\n');

/** Undo what csvCell() did to a cell that looks like a formula. */
export const plainCell = (text = '') => text.replace(/^'(?=[=+\-@])/, '');

/** Reads commas, and also semicolons or tabs when the first line has more of those. */
export function parseCsv(text) {
  const input = text.replace(/^\uFEFF/, '');
  const firstLine = input.slice(0, input.search(/[\r\n]|$/));
  const mark = [',', ';', '\t'].map((char) => [char, firstLine.split(char).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [[]];
  let cell = '', quoted = false;
  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') { cell += '"'; i += 1; } else if (char === '"') quoted = false; else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === mark) { rows.at(-1).push(cell); cell = ''; } else if (char === '\n') { rows.at(-1).push(cell); cell = ''; rows.push([]); } else if (char !== '\r') cell += char;
  }
  rows.at(-1).push(cell);
  return rows.filter((row) => row.length > 1 || row[0] !== '');
}
