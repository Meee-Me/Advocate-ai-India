/** Word-level difference between two texts, for showing a revision as accept / reject changes. */
export type Part = { type: 'same'; text: string } | { type: 'change'; old: string; new: string };

const tokens = (s: string) => s.match(/\s+|[^\s]+/g) ?? [];

export function diffWords(a: string, b: string): Part[] {
  const x = tokens(a), y = tokens(b);
  let start = 0;
  while (start < x.length && start < y.length && x[start] === y[start]) start++;
  let ex = x.length, ey = y.length;
  while (ex > start && ey > start && x[ex - 1] === y[ey - 1]) { ex--; ey--; }
  const mid = (xs: string[], ys: string[]): Part[] => {
    const n = xs.length, m = ys.length;
    // shortcut: a very large rewrite is shown as one change instead of a word-by-word comparison, to keep the page fast.
    if (n * m > 4_000_000) return n || m ? [{ type: 'change', old: xs.join(''), new: ys.join('') }] : [];
    const L: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = xs[i] === ys[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const out: Part[] = [];
    let i = 0, j = 0, del = '', add = '';
    const flush = () => { if (del || add) out.push({ type: 'change', old: del, new: add }); del = ''; add = ''; };
    const same = (t: string) => { flush(); const last = out[out.length - 1]; if (last?.type === 'same') last.text += t; else out.push({ type: 'same', text: t }); };
    while (i < n || j < m) {
      if (i < n && j < m && xs[i] === ys[j]) { same(xs[i]); i++; j++; }
      else if (j < m && (i === n || L[i][j + 1] >= L[i + 1][j])) add += ys[j++];
      else del += xs[i++];
    }
    flush();
    return out;
  };
  const parts: Part[] = [];
  if (start) parts.push({ type: 'same', text: x.slice(0, start).join('') });
  for (const p of mid(x.slice(start, ex), y.slice(start, ey))) {
    const last = parts[parts.length - 1];
    if (p.type === 'same' && last?.type === 'same') last.text += p.text; else parts.push(p);
  }
  if (ex < x.length) {
    const tail = x.slice(ex).join('');
    const last = parts[parts.length - 1];
    if (last?.type === 'same') last.text += tail; else parts.push({ type: 'same', text: tail });
  }
  // Two changes with only a space between them read as one change.
  const merged: Part[] = [];
  for (const p of parts) {
    const a = merged[merged.length - 2], gap = merged[merged.length - 1];
    if (p.type === 'change' && gap?.type === 'same' && !gap.text.trim() && a?.type === 'change') {
      merged.splice(-2, 2, { type: 'change', old: a.old + gap.text + p.old, new: a.new + gap.text + p.new });
    } else merged.push(p);
  }
  return merged;
}

/** The text after the person's choices: accepted[i] says whether change number i is taken. */
export function applyChoices(parts: Part[], accepted: boolean[]): string {
  let k = 0;
  return parts.map((p) => (p.type === 'same' ? p.text : accepted[k++] ? p.new : p.old)).join('');
}
