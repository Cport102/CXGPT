import { describe, expect, it } from 'vitest';
import { buildQueryPlan } from '../src/lib/planner/queryPlanner';

describe('query planner', () => {
  it('extracts forms, ticker, and last 2 years date range', async () => {
    const plan = await buildQueryPlan({
      question: 'What risks does AAPL cite in the last 2 years from 10-K and 10-Q filings?',
    });

    expect(plan.companies[0]?.ticker).toBe('AAPL');
    expect(plan.formTypes).toEqual(expect.arrayContaining(['10-K', '10-Q']));

    const from = new Date(plan.dateRange.from);
    const to = new Date(plan.dateRange.to);
    expect(to.getTime()).toBeGreaterThan(from.getTime());
    expect(to.getUTCFullYear() - from.getUTCFullYear()).toBeLessThanOrEqual(3);
  });

  it('supports since 2020 inference', async () => {
    const plan = await buildQueryPlan({
      question: 'Summarize material weaknesses since 2020 for regional banks',
    });

    expect(plan.dateRange.from.startsWith('2020-01-01')).toBe(true);
    expect(plan.sectionPreferences.join(' ')).toContain('Controls');
  });
});
