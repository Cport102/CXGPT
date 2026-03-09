import { describe, expect, it } from 'vitest';
import { buildChunks, splitByHeadings } from '../src/lib/retrieval/chunker';

describe('chunker', () => {
  it('splits by headings and creates bounded chunks', () => {
    const sample = [
      'ITEM 1A. RISK FACTORS',
      'Supply chain disruptions may materially affect operations.',
      'ITEM 7. MANAGEMENT DISCUSSION',
      'Revenue increased year over year due to demand.',
    ].join('\n');

    const sections = splitByHeadings(sample);
    expect(sections.length).toBeGreaterThan(1);

    const chunks = buildChunks(sample, 80);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((c) => c.text.length <= 120)).toBe(true);
  });
});
