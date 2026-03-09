import { prisma } from '@/lib/db/prisma';
import { QueryPlan } from '@/lib/types';
import { cosineSimilarity } from '@/lib/utils/math';
import { embedText } from '@/lib/retrieval/embeddings';

export type RetrievedChunk = {
  id: string;
  score: number;
  text: string;
  headingPath: string;
  filing: {
    id: string;
    formType: string;
    filedAt: Date;
    secUrl: string;
    company: { ticker: string; name: string };
  };
};

function keywordOverlapScore(text: string, terms: string[]): number {
  const lower = text.toLowerCase();
  const hits = terms.filter((t) => lower.includes(t.toLowerCase())).length;
  return terms.length ? hits / terms.length : 0;
}

function sectionPreferenceBonus(headingPath: string, preferredSections: string[]): number {
  if (!preferredSections.length) return 0;
  const lower = headingPath.toLowerCase();
  return preferredSections.some((section) => lower.includes(section.toLowerCase().slice(0, 18))) ? 0.08 : 0;
}

export async function retrieveChunks(input: {
  question: string;
  plan: QueryPlan;
}): Promise<{ chunks: RetrievedChunk[]; usedEmbedding: boolean }> {
  const companyTickers = input.plan.companies.map((c) => c.ticker?.toUpperCase()).filter(Boolean) as string[];
  const ciks = input.plan.companies.map((c) => c.cik).filter(Boolean) as string[];
  const from = new Date(input.plan.dateRange.from);
  const to = new Date(input.plan.dateRange.to);

  const baseChunks = await prisma.chunk.findMany({
    where: {
      filing: {
        formType: { in: input.plan.formTypes },
        filedAt: { gte: from, lte: to },
        company: companyTickers.length
          ? {
              ticker: { in: companyTickers },
            }
          : ciks.length
          ? {
              cik: { in: ciks },
            }
          : undefined,
      },
    },
    include: {
      filing: {
        include: {
          company: true,
        },
      },
    },
    take: 800,
  });

  if (!baseChunks.length) {
    return { chunks: [], usedEmbedding: false };
  }

  const queryEmbedding = await embedText(input.question);

  const scored = baseChunks.map((chunk) => {
    const embedding = Array.isArray(chunk.embedding) ? (chunk.embedding as number[]) : null;
    const semanticScore = queryEmbedding && embedding ? cosineSimilarity(queryEmbedding, embedding) : 0;
    const keywordScore = keywordOverlapScore(chunk.text, input.plan.topicTerms);
    const recencyScore = 1 / (1 + (Date.now() - chunk.filing.filedAt.getTime()) / (1000 * 60 * 60 * 24 * 365));
    const formBonus = input.plan.formTypes.includes(chunk.filing.formType as QueryPlan['formTypes'][number]) ? 0.05 : 0;
    const sectionBonus = sectionPreferenceBonus(chunk.headingPath, input.plan.sectionPreferences);

    return {
      id: chunk.id,
      text: chunk.text,
      headingPath: chunk.headingPath,
      filing: chunk.filing,
      score: semanticScore * 0.62 + keywordScore * 0.23 + recencyScore * 0.1 + formBonus + sectionBonus,
    };
  });

  scored.sort((a, b) => b.score - a.score);

  return {
    chunks: scored.slice(0, input.plan.maxChunks),
    usedEmbedding: Boolean(queryEmbedding),
  };
}
