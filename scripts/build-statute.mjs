// Adds one Act to src/lib/legal/statute-data/index.json from OFFICIAL text (e.g. a PDF from indiacode.nic.in turned into text with `pdftotext -layout`).
// Usage: node scripts/build-statute.mjs act.txt --name "Negotiable Instruments Act" --year 1881 --alias "NI Act" --alias "N.I. Act" [--unit article]
// It reads headings in the India Code layout, "138. Dishonour of cheque for insufficiency of funds.—Where any cheque ...",
// so check the printed count and sample against the official table of contents before you commit the result.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export function parseProvisions(text) {
  const out = {};
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(\d{1,4}[A-Z]{0,2})\.\s+(.{3,250}?)\.\s*[—–-]/.exec(line);
    if (m && !(m[1] in out)) out[m[1]] = m[2].replace(/\s+/g, ' ').trim(); // first occurrence only: a table of contents repeats headings without the dash
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const file = args[0];
  const opt = (k) => args.flatMap((a, i) => (a === `--${k}` ? [args[i + 1]] : []));
  const name = opt('name')[0]; const year = Number(opt('year')[0]); const unit = opt('unit')[0] ?? 'section';
  if (!file || !name || !year || !['section', 'article'].includes(unit)) { console.error('Usage: node scripts/build-statute.mjs act.txt --name "Act name" --year 1881 [--alias "NI Act"] [--unit article]'); process.exit(1); }
  const provisions = parseProvisions(readFileSync(file, 'utf8'));
  const n = Object.keys(provisions).length;
  if (n < 1) { console.error('No provisions found: the text is not in the expected layout. Nothing written.'); process.exit(1); }
  const path = new URL('../src/lib/legal/statute-data/index.json', import.meta.url);
  const all = JSON.parse(readFileSync(path, 'utf8')).filter((e) => !(e.name === name && e.year === year));
  all.push({ name, year, aliases: opt('alias'), unit, provisions });
  writeFileSync(path, JSON.stringify(all, null, 1) + '\n');
  const sample = Object.entries(provisions).slice(0, 3).map(([k, v]) => `  ${k}: ${v}`).join('\n');
  console.log(`${name}, ${year}: ${n} provisions written.\nFirst three:\n${sample}\nCompare the count and these headings with the official table of contents.`);
}
