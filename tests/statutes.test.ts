import { describe, expect, it } from 'vitest';
import { checkProvisions, statuteCount, type StatuteEntry } from '@/lib/legal/statutes';
import { guard } from '@/lib/legal/citation-guard';
// @ts-expect-error plain .mjs script
import { parseProvisions } from '../scripts/build-statute.mjs';

// A made-up Act: no real statute text lives in the tests.
const sample: StatuteEntry[] = [{ name: 'Sample Rent Act', year: 2001, aliases: ['SR Act'], unit: 'section', provisions: { '5': 'Notice to quit', '5A': 'Exceptions' } }];

describe('statute index', () => {
  it('ships empty, so the guard behaves as before until official text is added', () => {
    expect(statuteCount()).toBe(0);
    const r = guard('Section 138 of the Negotiable Instruments Act, 1881 applies.', []);
    expect(r.flags.find((f) => f.kind === 'provision')?.verdict).toBeUndefined();
  });
  it('finds an Act by name, year or alias, and says whether each section exists', () => {
    for (const a of ['Sample Rent Act, 2001', 'the Sample Rent Act', 'SR Act']) expect(checkProvisions(['5'], 'section', a, sample)?.results[0].heading).toBe('Notice to quit');
    expect(checkProvisions(['5a', '9'], 'section', 'Sample Rent Act, 2001', sample)?.results).toEqual([{ number: '5a', heading: 'Exceptions' }, { number: '9', heading: null }]);
  });
  it('has no opinion on an Act it does not hold, or when no Act is named', () => {
    expect(checkProvisions(['5'], 'section', 'Other Act, 1999', sample)).toBeNull();
    expect(checkProvisions(['5'], 'section', undefined, sample)).toBeNull();
    expect(checkProvisions(['5'], 'article', 'Sample Rent Act, 2001', sample)).toBeNull();
  });
});

describe('statute text reader', () => {
  it('reads India Code style headings and ignores a table of contents', () => {
    const text = ['CONTENTS', '5. Notice to quit', '6. Eviction', '', '5. Notice to quit.—A landlord shall give one month’s notice.', '5A. Exceptions.— Nothing applies to hotels.', '6. Eviction.—No court shall order it.'].join('\n');
    expect(parseProvisions(text)).toEqual({ '5': 'Notice to quit', '5A': 'Exceptions', '6': 'Eviction' });
  });
});
