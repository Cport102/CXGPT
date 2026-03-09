'use client';

import { useMemo, useState } from 'react';

type AskResponse = {
  requestId: string;
  conversationId: string;
  plan: any;
  ingest: {
    filingsConsidered: number;
    filingsFetched: number;
    chunksCreated: number;
    usedCache: boolean;
  };
  answer: {
    answer: string;
    confidence: 'low' | 'medium' | 'high';
    citations: Array<{
      company: string;
      form: string;
      filingDate: string;
      secUrl: string;
      headingPath: string;
      excerpt: string;
      chunkId: string;
    }>;
  };
  relevantFilings: Array<{
    filingId: string;
    company: string;
    form: string;
    filingDate: string;
    secUrl: string;
  }>;
  topChunks: Array<{
    id: string;
    score: number;
    company: string;
    form: string;
    filingDate: string;
    headingPath: string;
    secUrl: string;
    excerpt: string;
  }>;
};

type Turn = {
  question: string;
  response: AskResponse;
};

const demoQueries = [
  'What risks does Apple cite related to China supply chain disruption in the last 2 years?',
  'Did Tesla change guidance in its most recent 8-K?',
  'Summarize material weaknesses disclosed by regional banks since 2020.',
];

export function QueryWorkbench() {
  const [question, setQuestion] = useState(demoQueries[0]);
  const [tickers, setTickers] = useState('AAPL');
  const [forms, setForms] = useState('10-K,10-Q,8-K');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [planOpen, setPlanOpen] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [conversationId, setConversationId] = useState<string | undefined>();

  const latest = useMemo(() => turns[turns.length - 1], [turns]);

  async function onAsk() {
    setLoading(true);
    setError(null);
    try {
      const payload = {
        question,
        conversationId,
        filters: {
          tickers: tickers
            .split(',')
            .map((t) => t.trim().toUpperCase())
            .filter(Boolean),
          formTypes: forms
            .split(',')
            .map((f) => f.trim().toUpperCase())
            .filter(Boolean),
          from: from || undefined,
          to: to || undefined,
        },
      };

      const res = await fetch('/api/ask', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Request failed');
      }

      setConversationId(data.conversationId);
      setTurns((prev) => [...prev, { question, response: data }]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 md:px-8">
      <section className="card p-6">
        <h1 className="text-2xl font-semibold">SEC EDGAR Q&A with Verifiable Citations</h1>
        <p className="mt-2 text-sm text-slate-600">
          Ask filing questions in natural language. The app ingests on-demand and answers only from retrieved evidence.
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          {demoQueries.map((q) => (
            <button
              key={q}
              className="rounded-md border border-slate-300 bg-white px-3 py-1 text-xs hover:border-accent"
              onClick={() => setQuestion(q)}
            >
              {q}
            </button>
          ))}
        </div>

        <textarea
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          rows={4}
          className="mt-4 w-full rounded-lg border border-slate-300 p-3 text-sm outline-none focus:border-accent"
          placeholder="Ask a question about filings..."
        />

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-4">
          <input
            value={tickers}
            onChange={(e) => setTickers(e.target.value)}
            className="rounded-lg border border-slate-300 p-2 text-sm"
            placeholder="Tickers (AAPL,TSLA)"
          />
          <input
            value={forms}
            onChange={(e) => setForms(e.target.value)}
            className="rounded-lg border border-slate-300 p-2 text-sm"
            placeholder="Forms (10-K,8-K)"
          />
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="rounded-lg border border-slate-300 p-2 text-sm"
          />
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="rounded-lg border border-slate-300 p-2 text-sm"
          />
        </div>

        <button
          onClick={onAsk}
          disabled={loading}
          className="mt-4 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
        >
          {loading ? 'Searching filings...' : 'Ask'}
        </button>

        {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}
      </section>

      {latest ? (
        <section className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <article className="card p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold">Answer</h2>
                <span className="text-xs uppercase tracking-wide text-slate-500">confidence: {latest.response.answer.confidence}</span>
              </div>
              <p className="mt-3 whitespace-pre-wrap text-sm leading-6">{latest.response.answer.answer}</p>
            </article>

            <article className="card p-5">
              <h2 className="text-lg font-semibold">Evidence</h2>
              <div className="mt-4 space-y-3">
                {!latest.response.answer.citations.length ? (
                  <p className="text-sm text-slate-600">
                    No supported excerpts were retrieved for this question. Try tighter company/form/date filters.
                  </p>
                ) : null}
                {latest.response.answer.citations.map((c, idx) => (
                  <div key={`${c.chunkId}-${idx}`} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <p className="text-xs text-slate-600">
                      {c.company} | {c.form} | {c.filingDate}
                    </p>
                    <p className="mt-1 text-xs font-medium text-slate-700">{c.headingPath}</p>
                    <p className="mt-2 text-sm">"{c.excerpt}"</p>
                    <a
                      href={c.secUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-2 inline-block text-xs text-accent underline"
                    >
                      Open SEC filing
                    </a>
                  </div>
                ))}
              </div>
            </article>
          </div>

          <div className="space-y-6">
            <article className="card p-5">
              <h3 className="text-base font-semibold">Ingest status</h3>
              <p className="mt-2 text-sm text-slate-700">
                {latest.response.ingest.usedCache ? 'Used cache' : 'Fetched new filings'}
              </p>
              <ul className="mt-2 text-xs text-slate-600">
                <li>Filings considered: {latest.response.ingest.filingsConsidered}</li>
                <li>Filings fetched: {latest.response.ingest.filingsFetched}</li>
                <li>Chunks created: {latest.response.ingest.chunksCreated}</li>
              </ul>
            </article>

            <article className="card p-5">
              <button className="text-sm font-semibold underline" onClick={() => setPlanOpen((v) => !v)}>
                {planOpen ? 'Hide query plan' : 'Show query plan'}
              </button>
              {planOpen ? (
                <pre className="mt-3 max-h-80 overflow-auto rounded bg-slate-900 p-3 text-xs text-slate-100">
                  {JSON.stringify(latest.response.plan, null, 2)}
                </pre>
              ) : null}
            </article>

            <article className="card p-5">
              <h3 className="text-base font-semibold">Relevant filings</h3>
              <ul className="mt-3 space-y-2 text-xs">
                {latest.response.relevantFilings.map((f) => (
                  <li key={f.filingId}>
                    <a className="text-accent underline" href={f.secUrl} target="_blank" rel="noreferrer">
                      {f.company} {f.form} ({f.filingDate})
                    </a>
                  </li>
                ))}
              </ul>
            </article>

            <article className="card p-5">
              <h3 className="text-base font-semibold">Top matching excerpts</h3>
              <ul className="mt-3 space-y-2 text-xs">
                {latest.response.topChunks.map((chunk) => (
                  <li key={chunk.id} className="rounded border border-slate-200 p-2">
                    <p className="font-medium">{chunk.company} {chunk.form} | score {chunk.score}</p>
                    <p className="mt-1">{chunk.excerpt}</p>
                  </li>
                ))}
              </ul>
            </article>
          </div>
        </section>
      ) : null}

      {turns.length ? (
        <section className="card mt-6 p-5">
          <h2 className="text-lg font-semibold">Conversation history</h2>
          <div className="mt-4 space-y-4">
            {turns.map((turn, idx) => (
              <div key={idx} className="rounded-lg border border-slate-200 p-3">
                <p className="text-xs uppercase text-slate-500">User</p>
                <p className="text-sm">{turn.question}</p>
                <p className="mt-2 text-xs uppercase text-slate-500">Assistant</p>
                <p className="text-sm">{turn.response.answer.answer}</p>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </main>
  );
}
