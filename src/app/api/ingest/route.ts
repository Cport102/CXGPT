import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { buildQueryPlan } from '@/lib/planner/queryPlanner';
import { ingestForPlan } from '@/lib/edgar/ingest';
import { createRequestId } from '@/lib/utils/logging';

const ingestSchema = z.object({
  question: z.string().optional(),
  plan: z.any().optional(),
  filters: z.object({
    tickers: z.array(z.string()).optional(),
    formTypes: z.array(z.string()).optional(),
    from: z.string().optional(),
    to: z.string().optional(),
  }).optional(),
});

export async function POST(req: NextRequest) {
  const requestId = createRequestId();
  const body = await req.json();
  const parsed = ingestSchema.parse(body);

  const plan = parsed.plan
    ? parsed.plan
    : await buildQueryPlan({
        question: parsed.question || 'Recent SEC filings',
        filters: parsed.filters as any,
      });

  const result = await ingestForPlan(plan, requestId);
  return NextResponse.json({ requestId, plan, result });
}
