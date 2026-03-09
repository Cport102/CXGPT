import { z } from 'zod';

const envSchema = z.object({
  SEC_USER_AGENT: z.string().min(5),
  OPENAI_API_KEY: z.string().optional(),
  USE_LLM_PLANNER: z.string().optional().default('false'),
  DATABASE_URL: z.string().min(1),
  DATABASE_PROVIDER: z.enum(['sqlite', 'postgresql']).default('sqlite'),
  EMBEDDING_MODEL: z.string().default('text-embedding-3-small'),
  CHAT_MODEL: z.string().default('gpt-4.1-mini'),
});

export const env = envSchema.parse({
  SEC_USER_AGENT: process.env.SEC_USER_AGENT ?? (process.env.NODE_ENV === 'test' ? 'Test User test@example.com' : undefined),
  OPENAI_API_KEY: process.env.OPENAI_API_KEY,
  USE_LLM_PLANNER: process.env.USE_LLM_PLANNER,
  DATABASE_URL: process.env.DATABASE_URL ?? (process.env.NODE_ENV === 'test' ? 'file:./test.db' : undefined),
  DATABASE_PROVIDER: process.env.DATABASE_PROVIDER,
  EMBEDDING_MODEL: process.env.EMBEDDING_MODEL,
  CHAT_MODEL: process.env.CHAT_MODEL,
});

export const featureFlags = {
  llmPlanner: env.USE_LLM_PLANNER.toLowerCase() === 'true',
};
