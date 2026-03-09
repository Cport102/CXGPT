import OpenAI from 'openai';
import { env } from '@/lib/config';
import { prisma } from '@/lib/db/prisma';
import { logInfo } from '@/lib/utils/logging';

let client: OpenAI | null = null;

function getClient(): OpenAI | null {
  if (!env.OPENAI_API_KEY) return null;
  if (!client) {
    client = new OpenAI({ apiKey: env.OPENAI_API_KEY });
  }
  return client;
}

export async function embedText(text: string): Promise<number[] | null> {
  const c = getClient();
  if (!c) return null;

  const resp = await c.embeddings.create({
    model: env.EMBEDDING_MODEL,
    input: text.slice(0, 8000),
  });

  return resp.data[0]?.embedding ?? null;
}

export async function embedAndStoreChunks(requestId: string): Promise<number> {
  const c = getClient();
  if (!c) return 0;

  const pending = await prisma.chunk.findMany({
    where: { embedding: null },
    orderBy: { createdAt: 'asc' },
    take: 120,
  });

  let count = 0;
  for (const chunk of pending) {
    const emb = await embedText(chunk.text);
    if (!emb) continue;

    await prisma.chunk.update({
      where: { id: chunk.id },
      data: {
        embedding: emb,
        embeddingModel: env.EMBEDDING_MODEL,
      },
    });
    count += 1;
  }

  if (count > 0) {
    logInfo('Embedded chunks', { requestId, count });
  }

  return count;
}
