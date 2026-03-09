import OpenAI from 'openai';
import { env } from '@/lib/config';
import { RagOutput, ragOutputSchema } from '@/lib/types';
import { RetrievedChunk } from '@/lib/retrieval/retriever';

function buildContext(chunks: RetrievedChunk[]): string {
  return chunks
    .map((chunk, idx) => {
      const excerpt = chunk.text.slice(0, 700).replace(/\s+/g, ' ');
      return [
        `Chunk ${idx + 1}`,
        `chunkId: ${chunk.id}`,
        `company: ${chunk.filing.company.ticker}`,
        `form: ${chunk.filing.formType}`,
        `filedAt: ${chunk.filing.filedAt.toISOString().slice(0, 10)}`,
        `secUrl: ${chunk.filing.secUrl}`,
        `headingPath: ${chunk.headingPath}`,
        `excerpt: ${excerpt}`,
      ].join('\n');
    })
    .join('\n\n');
}

function unsupportedAnswer(): RagOutput {
  return {
    answer:
      'I could not find enough evidence in the retrieved filings to support a reliable answer. Try narrowing company, forms, or date range.',
    confidence: 'low',
    citations: [],
  };
}

export async function answerWithCitations(input: {
  question: string;
  chunks: RetrievedChunk[];
}): Promise<RagOutput> {
  if (!input.chunks.length || !env.OPENAI_API_KEY) {
    return unsupportedAnswer();
  }

  const topChunks = input.chunks.slice(0, 12);
  const context = buildContext(topChunks);

  const client = new OpenAI({ apiKey: env.OPENAI_API_KEY });
  const completion = await client.chat.completions.create({
    model: env.CHAT_MODEL,
    temperature: 0,
    response_format: { type: 'json_object' },
    messages: [
      {
        role: 'system',
        content:
          'Answer strictly from provided chunks. Every factual claim must map to at least one citation. Return JSON with keys: answer, citations[], confidence. citations[] entries must include company, form, filingDate, secUrl, headingPath, excerpt, chunkId.',
      },
      {
        role: 'user',
        content: `Question:\n${input.question}\n\nEvidence:\n${context}`,
      },
    ],
  });

  const raw = completion.choices[0]?.message?.content;
  if (!raw) return unsupportedAnswer();

  try {
    const parsed = ragOutputSchema.parse(JSON.parse(raw));
    const validChunkIds = new Set(topChunks.map((c) => c.id));
    const filteredCitations = parsed.citations.filter((c) => validChunkIds.has(c.chunkId));
    if (!filteredCitations.length) {
      return unsupportedAnswer();
    }

    return {
      ...parsed,
      citations: filteredCitations.map((c) => {
        const source = topChunks.find((chunk) => chunk.id === c.chunkId);
        if (!source) return c;
        const excerpt = source.text.includes(c.excerpt)
          ? c.excerpt.slice(0, 300)
          : source.text.slice(0, 300).replace(/\s+/g, ' ');
        return {
          ...c,
          company: source.filing.company.ticker,
          form: source.filing.formType,
          filingDate: source.filing.filedAt.toISOString().slice(0, 10),
          secUrl: source.filing.secUrl,
          headingPath: source.headingPath,
          excerpt,
        };
      }),
    };
  } catch {
    return unsupportedAnswer();
  }
}
