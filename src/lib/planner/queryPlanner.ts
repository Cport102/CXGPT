import { featureFlags } from '@/lib/config';
import { QueryPlan, queryPlanSchema } from '@/lib/types';
import OpenAI from 'openai';

const FORM_REGEX = /(10-k|10-q|8-k|s-1|def\s*14a)/gi;
const SECTION_MAP: Record<string, string> = {
  'risk factors': 'Item 1A. Risk Factors',
  'md&a': "Item 7. Management's Discussion and Analysis",
  'management discussion': "Item 7. Management's Discussion and Analysis",
  'material weakness': 'Item 9A. Controls and Procedures',
};

function parseDateRange(question: string): { from: Date; to: Date } {
  const now = new Date();
  const lower = question.toLowerCase();
  if (lower.includes('last 2 years')) {
    const from = new Date(now);
    from.setFullYear(now.getFullYear() - 2);
    return { from, to: now };
  }
  if (lower.includes('since 2020')) {
    return { from: new Date('2020-01-01T00:00:00.000Z'), to: now };
  }
  if (lower.includes('most recent')) {
    const from = new Date(now);
    from.setFullYear(now.getFullYear() - 1);
    return { from, to: now };
  }

  const yearMatches = [...question.matchAll(/(20\d{2})/g)].map((m) => Number(m[1]));
  if (yearMatches.length) {
    const minYear = Math.min(...yearMatches);
    const maxYear = Math.max(...yearMatches);
    return {
      from: new Date(`${minYear}-01-01T00:00:00.000Z`),
      to: new Date(`${maxYear}-12-31T23:59:59.000Z`),
    };
  }

  const from = new Date(now);
  from.setFullYear(now.getFullYear() - 2);
  return { from, to: now };
}

function hasExplicitDateCue(question: string): boolean {
  const lower = question.toLowerCase();
  return (
    lower.includes('last 2 years') ||
    lower.includes('since 2020') ||
    lower.includes('most recent') ||
    /(20\d{2})/.test(question)
  );
}

function parseTickers(question: string, explicitTickers: string[] = []): string[] {
  const fromQuestion = (question.match(/\b[A-Z]{1,5}\b/g) ?? [])
    .filter((t) => !['SEC', 'Q', 'K', 'A'].includes(t));
  return [...new Set([...explicitTickers.map((x) => x.toUpperCase()), ...fromQuestion])];
}

function parseCiks(question: string): string[] {
  return [...new Set((question.match(/\b\d{10}\b/g) ?? []).map((cik) => cik.padStart(10, '0')))];
}

function parseForms(question: string, explicitForms: QueryPlan['formTypes'] = []): QueryPlan['formTypes'] {
  const matches = [...question.matchAll(FORM_REGEX)].map((m) => m[1].toUpperCase().replace(/\s+/g, ' '));
  const merged = [...new Set([...(explicitForms ?? []), ...matches])] as QueryPlan['formTypes'];
  return merged.length ? merged : ['10-K', '10-Q', '8-K'];
}

function parseSections(question: string): string[] {
  const lower = question.toLowerCase();
  return Object.entries(SECTION_MAP)
    .filter(([k]) => lower.includes(k))
    .map(([, v]) => v);
}

function parseTopicTerms(question: string): string[] {
  return question
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 3)
    .slice(0, 20);
}

export async function buildQueryPlan(input: {
  question: string;
  filters?: { tickers?: string[]; formTypes?: QueryPlan['formTypes']; from?: string; to?: string };
  priorPlan?: QueryPlan;
}): Promise<QueryPlan> {
  const dateRange = parseDateRange(input.question);
  const explicitFormMatches = [...input.question.matchAll(FORM_REGEX)];
  const tickers = parseTickers(input.question, input.filters?.tickers);
  const ciks = parseCiks(input.question);
  const companies = [
    ...tickers.map((ticker) => ({ ticker })),
    ...ciks.map((cik) => ({ cik })),
  ];

  const basePlan: QueryPlan = {
    companies,
    formTypes: parseForms(input.question, input.filters?.formTypes),
    dateRange: {
      from: input.filters?.from ? new Date(input.filters.from).toISOString() : dateRange.from.toISOString(),
      to: input.filters?.to ? new Date(input.filters.to).toISOString() : dateRange.to.toISOString(),
    },
    topicTerms: parseTopicTerms(input.question),
    sectionPreferences: parseSections(input.question),
    retrievalMode: 'qa',
    maxDocs: 8,
    maxChunks: 40,
    rawQuestion: input.question,
  };

  let plan = basePlan;

  if (input.priorPlan && !input.filters?.tickers && !basePlan.companies.length) {
    plan.companies = input.priorPlan.companies;
  }
  if (input.priorPlan && !input.filters?.formTypes && explicitFormMatches.length === 0) {
    plan.formTypes = input.priorPlan.formTypes;
  }
  if (input.priorPlan && !input.filters?.from && !input.filters?.to && !hasExplicitDateCue(input.question)) {
    plan.dateRange = input.priorPlan.dateRange;
  }

  if (featureFlags.llmPlanner && process.env.OPENAI_API_KEY) {
    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const response = await client.chat.completions.create({
      model: process.env.CHAT_MODEL || 'gpt-4.1-mini',
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            'Enhance this query plan JSON. Keep deterministic behavior. Do not remove existing fields. Return JSON only.',
        },
        {
          role: 'user',
          content: JSON.stringify(basePlan),
        },
      ],
    });

    const raw = response.choices[0]?.message?.content;
    if (raw) {
      const parsed = JSON.parse(raw);
      plan = { ...basePlan, ...parsed };
    }
  }

  return queryPlanSchema.parse(plan);
}
