import { expect, it } from 'vitest';
import { brandColors, contrast, type DraftRow } from '@tablebloom/shared';
import { merge } from '../src/lib/useDraft';

const row = (id: string, name: string) => ({ id, name }) as DraftRow;
it('keeps unsent changes, new dishes and removals when the draft is read again', () => {
  const edited = new Map([['a', row('a', 'typed')], ['n', row('n', 'new')]]);
  expect(merge([row('a', 'old'), row('b', 'other'), row('c', 'gone')], edited, new Set(['c'])).map((r) => r.name)).toEqual(['typed', 'other', 'new']);
  expect(merge([row('a', 'old')], new Map(), new Set())).toEqual([row('a', 'old')]);
});
it('keeps text readable on any brand colour', () => {
  for (const c of ['#ffd400', '#ffffff', '#000000', '#7fd6c2', '#cb3a0c', '#808080']) {
    const { fill, on, text } = brandColors(c, '#fbf7f0');
    expect(contrast(fill, on), c).toBeGreaterThanOrEqual(4.2); expect(contrast(text, '#fbf7f0'), c).toBeGreaterThanOrEqual(4.5);
  }
});
