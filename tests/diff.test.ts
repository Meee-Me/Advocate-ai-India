import { describe, expect, it } from 'vitest';
import { applyChoices, diffWords, type Part } from '@/lib/diff';
import { pageOf } from '@/lib/ai/postprocess';

const changes = (p: Part[]) => p.filter((x) => x.type === 'change');

describe('word diff', () => {
  it('finds each changed passage and nothing else', () => {
    const a = 'The notice dated 5 May was sent to the tenant. Pay the rent within 7 days.';
    const b = 'The notice dated 5 May was served on the tenant. Pay the rent within 15 days.';
    const p = diffWords(a, b);
    expect(changes(p)).toHaveLength(2);
    expect(applyChoices(p, [true, true])).toBe(b);
    expect(applyChoices(p, [false, false])).toBe(a);
    expect(applyChoices(p, [true, false])).toBe('The notice dated 5 May was served on the tenant. Pay the rent within 7 days.');
  });
  it('handles identical, empty and appended text', () => {
    expect(changes(diffWords('same text', 'same text'))).toHaveLength(0);
    expect(applyChoices(diffWords('', 'new'), [true])).toBe('new');
    expect(applyChoices(diffWords('a b', 'a b c d'), [true])).toBe('a b c d');
  });
  it('falls back to one change for a huge rewrite', () => {
    const a = Array.from({ length: 3000 }, (_, i) => `a${i}`).join(' ');
    const b = Array.from({ length: 3000 }, (_, i) => `b${i}`).join(' ');
    expect(changes(diffWords(a, b))).toHaveLength(1);
    expect(applyChoices(diffWords(a, b), [true])).toBe(b);
  });
});

describe('page of a quote', () => {
  const text = '--- page 1 ---\nFirst page words.\n--- page 2 ---\nThe hearing was adjourned\nto 12 March 2024.\n--- page 3 ---\nOther.';
  it('finds the page, even across a line break', () => {
    expect(pageOf('hearing was adjourned to 12 March 2024', text)).toBe(2);
    expect(pageOf('First page words', text)).toBe(1);
  });
  it('gives null when the quote is missing or too short', () => {
    expect(pageOf('not in the text at all', text)).toBeNull();
    expect(pageOf(null, text)).toBeNull();
    expect(pageOf('First', text)).toBeNull();
  });
});
