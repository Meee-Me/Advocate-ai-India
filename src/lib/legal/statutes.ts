import data from './statute-data/index.json';

/** One Act's provisions, built from official text by scripts/build-statute.mjs. Built from India Code by scripts/fetch-india-code.py. */
export interface StatuteEntry {
  name: string; // "Negotiable Instruments Act"
  year: number;
  aliases: string[]; // "NI Act", "N.I. Act"
  unit: 'section' | 'article';
  provisions: Record<string, string>; // "138" -> official heading
  source?: string; // where the text came from
  retrievedOn?: string; // when it was read, YYYY-MM-DD
}
export type Verdict = { act: string; results: { number: string; heading: string | null }[] } | null;

const norm = (s: string) => s.toLowerCase().replace(/[‘’]/g, "'").replace(/\b(the|of)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
const REGISTRY = data as unknown as StatuteEntry[];

export const statuteCount = (index: StatuteEntry[] = REGISTRY) => index.length;

/** Finds the Act the model named ("the Negotiable Instruments Act, 1881", "NI Act"). Unknown Acts return null: no opinion. */
export function findStatute(actText: string, unit: 'section' | 'article', index: StatuteEntry[] = REGISTRY): StatuteEntry | null {
  const t = norm(actText);
  return index.find((e) => e.unit === unit && [`${e.name} ${e.year}`, e.name, ...e.aliases].some((n) => norm(n) === t)) ?? null;
}

/** For each number the model quoted: the official heading if the Act has it, null if the Act we hold has no such provision. */
export function checkProvisions(numbers: string[], unit: 'section' | 'article', actText: string | undefined, index: StatuteEntry[] = REGISTRY): Verdict {
  if (!actText) return null;
  const e = findStatute(actText.replace(/,?\s*(?:of\s+)?\d{4}\s*$/, (y) => ` ${y.replace(/\D/g, '')}`).trim(), unit, index) ?? findStatute(actText.replace(/[\s,]*(?:of\s+)?\d{4}$/, ''), unit, index);
  if (!e) return null;
  return { act: `${e.name}, ${e.year}`, results: numbers.map((n) => ({ number: n, heading: e.provisions[n.toUpperCase()] ?? null })) };
}
