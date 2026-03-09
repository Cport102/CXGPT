import { z } from 'zod';

export const formTypes = ['10-K', '10-Q', '8-K', 'S-1', 'DEF 14A'] as const;

export const dateRangeSchema = z.object({
  from: z.string().datetime(),
  to: z.string().datetime(),
});

export const queryPlanSchema = z.object({
  companies: z.array(
    z
      .object({
        ticker: z.string().min(1).optional(),
        cik: z.string().optional(),
      })
      .refine((v) => Boolean(v.ticker || v.cik), { message: 'ticker or cik required' }),
  ).default([]),
  formTypes: z.array(z.enum(formTypes)).default(['10-K', '10-Q', '8-K']),
  dateRange: dateRangeSchema,
  topicTerms: z.array(z.string().min(1)).default([]),
  sectionPreferences: z.array(z.string()).default([]),
  retrievalMode: z.literal('qa').default('qa'),
  maxDocs: z.number().int().min(1).max(30).default(8),
  maxChunks: z.number().int().min(4).max(80).default(40),
  rawQuestion: z.string().min(1),
});

export type QueryPlan = z.infer<typeof queryPlanSchema>;

export const askRequestSchema = z.object({
  question: z.string().min(3),
  conversationId: z.string().optional(),
  filters: z.object({
    tickers: z.array(z.string()).optional(),
    formTypes: z.array(z.enum(formTypes)).optional(),
    from: z.string().optional(),
    to: z.string().optional(),
  }).optional(),
});

export const citationSchema = z.object({
  company: z.string(),
  form: z.string(),
  filingDate: z.string(),
  secUrl: z.string().url(),
  headingPath: z.string(),
  excerpt: z.string().min(1),
  chunkId: z.string(),
});

export const ragOutputSchema = z.object({
  answer: z.string(),
  citations: z.array(citationSchema),
  confidence: z.enum(['low', 'medium', 'high']),
});

export type RagOutput = z.infer<typeof ragOutputSchema>;
