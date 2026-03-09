import { describe, expect, it } from 'vitest';
import { filterAndBuildFilingUrls, getOrFetchFilingDocument } from '../src/lib/edgar/client';

describe('edgar client', () => {
  it('filters forms and date range and builds SEC urls', () => {
    const rows = filterAndBuildFilingUrls({
      cik: '0000320193',
      recent: {
        accessionNumber: ['0000320193-24-000001', '0000320193-24-000002'],
        filingDate: ['2024-02-01', '2024-05-10'],
        form: ['10-K', '8-K'],
        primaryDocument: ['a10k.htm', 'a8k.htm'],
      },
      formTypes: ['10-K'],
      from: new Date('2024-01-01T00:00:00.000Z'),
      to: new Date('2024-12-31T23:59:59.000Z'),
      maxDocs: 10,
    });

    expect(rows).toHaveLength(1);
    expect(rows[0].form).toBe('10-K');
    expect(rows[0].primaryDocUrl).toContain('/Archives/edgar/data/320193/000032019324000001/a10k.htm');
  });

  it('fetches filing document with mocked fetch', async () => {
    const originalFetch = global.fetch;
    global.fetch = (async () =>
      new Response('<html><body>Test filing</body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      })) as typeof fetch;

    try {
      const result = await getOrFetchFilingDocument('https://www.sec.gov/mock-doc');
      expect(result.html).toContain('Test filing');
      expect(result.rawHash.length).toBeGreaterThan(10);
    } finally {
      global.fetch = originalFetch;
    }
  });
});
