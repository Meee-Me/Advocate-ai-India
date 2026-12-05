import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/legal/statute-data/index.json', () => ({
  default: [{ name: 'Sample Rent Act', year: 2001, aliases: [], unit: 'section', provisions: { '5': 'Notice to quit' } }],
}));
import { guard } from '@/lib/legal/citation-guard';

describe('guard with an Act on file', () => {
  const flag = (t: string) => guard(t, []).flags.find((f) => f.kind === 'provision')!;
  it('says a section exists, with its official heading, but still asks the advocate to read it', () => {
    const f = flag('Notice is required by Section 5 of the Sample Rent Act, 2001.');
    expect(f.verdict).toBe('exists');
    expect(f.note).toContain('Notice to quit');
    expect(f.note).toContain('only shows the provision exists');
  });
  it('says a section the Act does not have is probably wrong', () => {
    const f = flag('Under Section 99 of the Sample Rent Act, 2001 the tenant may leave.');
    expect(f.verdict).toBe('not_found');
    expect(f.note).toMatch(/has no 99/);
  });
  it('stays silent about an Act it does not hold', () => {
    expect(flag('Section 5 of the Other Act, 1999 applies.').verdict).toBeUndefined();
  });
});
