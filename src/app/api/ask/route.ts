import { NextRequest, NextResponse } from 'next/server';
import { askRequestSchema, queryPlanSchema } from '@/lib/types';
import { createRequestId, logError, logInfo } from '@/lib/utils/logging';
import { buildQueryPlan } from '@/lib/planner/queryPlanner';
import { ingestForPlan } from '@/lib/edgar/ingest';
import { retrieveChunks } from '@/lib/retrieval/retriever';
import { answerWithCitations } from '@/lib/rag/answer';
import { prisma } from '@/lib/db/prisma';

export async function POST(req: NextRequest) {
  const requestId = createRequestId();

  try {
    const body = await req.json();
    const parsed = askRequestSchema.parse(body);

    let conversationId = parsed.conversationId;
    if (!conversationId) {
      const convo = await prisma.conversation.create({ data: {} });
      conversationId = convo.id;
    }

    const latestAssistant = await prisma.message.findFirst({
      where: {
        conversationId,
        role: 'assistant',
      },
      orderBy: { createdAt: 'desc' },
    });

    const parsedPrior = latestAssistant?.planJson ? queryPlanSchema.safeParse(latestAssistant.planJson) : null;
    const priorPlan = parsedPrior?.success ? parsedPrior.data : undefined;
    const plan = await buildQueryPlan({
      question: parsed.question,
      filters: parsed.filters,
      priorPlan,
    });

    logInfo('Plan built', { requestId, conversationId, companies: plan.companies.length, forms: plan.formTypes.join(',') });

    const ingest = await ingestForPlan(plan, requestId);
    const retrieved = await retrieveChunks({ question: parsed.question, plan });
    const answer = await answerWithCitations({
      question: parsed.question,
      chunks: retrieved.chunks,
    });

    const chunkIds = answer.citations.map((c) => c.chunkId);

    await prisma.message.createMany({
      data: [
        {
          conversationId,
          role: 'user',
          content: parsed.question,
          planJson: plan as any,
          retrievedChunkIds: retrieved.chunks.map((c) => c.id) as any,
        },
        {
          conversationId,
          role: 'assistant',
          content: answer.answer,
          planJson: plan as any,
          retrievedChunkIds: chunkIds as any,
        },
      ],
    });

    const relevantFilings = Array.from(
      new Map(
        retrieved.chunks.map((chunk) => [
          chunk.filing.id,
          {
            filingId: chunk.filing.id,
            company: chunk.filing.company.ticker,
            form: chunk.filing.formType,
            filingDate: chunk.filing.filedAt.toISOString().slice(0, 10),
            secUrl: chunk.filing.secUrl,
          },
        ]),
      ).values(),
    ).slice(0, 15);

    return NextResponse.json({
      requestId,
      conversationId,
      plan,
      ingest,
      answer,
      relevantFilings,
      topChunks: retrieved.chunks.slice(0, 12).map((chunk) => ({
        id: chunk.id,
        score: Number(chunk.score.toFixed(4)),
        company: chunk.filing.company.ticker,
        form: chunk.filing.formType,
        filingDate: chunk.filing.filedAt.toISOString().slice(0, 10),
        headingPath: chunk.headingPath,
        secUrl: chunk.filing.secUrl,
        excerpt: chunk.text.slice(0, 300),
      })),
      retrieval: { usedEmbedding: retrieved.usedEmbedding, totalCandidates: retrieved.chunks.length },
    });
  } catch (error) {
    logError('Ask route failed', { requestId, error: error instanceof Error ? error.message : 'unknown' });
    return NextResponse.json(
      {
        requestId,
        error: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 400 },
    );
  }
}
