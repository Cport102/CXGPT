import { env } from '@/lib/config';
import { prisma } from '@/lib/db/prisma';
import { enforceRateLimit, withBackoff } from '@/lib/edgar/rateLimit';
import { hashString } from '@/lib/utils/hash';

const SEC_BASE = 'https://www.sec.gov';
const SEC_DATA = 'https://data.sec.gov';

type TickerMapItem = {
  cik_str: number;
  ticker: string;
  title: string;
};

type FilingMeta = {
  accessionNumber: string;
  filingDate: string;
  form: string;
  primaryDocument: string;
};

type SubmissionsRecent = {
  accessionNumber: string[];
  filingDate: string[];
  form: string[];
  primaryDocument: string[];
};

async function secFetch(url: string): Promise<Response> {
  return withBackoff(async () => {
    await enforceRateLimit();
    const res = await fetch(url, {
      headers: {
        'User-Agent': env.SEC_USER_AGENT,
        Accept: 'application/json,text/plain,text/html,*/*',
      },
      next: { revalidate: 60 * 60 * 24 },
    });
    if (!res.ok) {
      throw new Error(`SEC request failed ${res.status} for ${url}`);
    }
    return res;
  });
}

function cik10(cik: string | number): string {
  return String(cik).replace(/^0+/, '').padStart(10, '0');
}

function accessionNoDash(accession: string): string {
  return accession.replace(/-/g, '');
}

export async function resolveTickerToCik(ticker: string): Promise<{ cik: string; name: string } | null> {
  const upper = ticker.toUpperCase();
  const cached = await prisma.company.findUnique({ where: { ticker: upper } });
  if (cached && Date.now() - cached.updatedAt.getTime() < 1000 * 60 * 60 * 24) {
    return { cik: cached.cik, name: cached.name };
  }

  const res = await secFetch(`${SEC_BASE}/files/company_tickers.json`);
  const json = (await res.json()) as Record<string, TickerMapItem>;
  const item = Object.values(json).find((v) => v.ticker.toUpperCase() === upper);
  if (!item) return null;

  const cik = cik10(item.cik_str);
  await prisma.company.upsert({
    where: { ticker: upper },
    update: { cik, name: item.title },
    create: { ticker: upper, cik, name: item.title },
  });

  return { cik, name: item.title };
}

export async function listFilings(params: {
  cik: string;
  formTypes: string[];
  from: Date;
  to: Date;
  maxDocs: number;
}): Promise<Array<FilingMeta & { secUrl: string; primaryDocUrl: string }>> {
  const res = await secFetch(`${SEC_DATA}/submissions/CIK${cik10(params.cik)}.json`);
  const json = await res.json();
  const recent = json?.filings?.recent as SubmissionsRecent | undefined;
  if (!recent) return [];

  return filterAndBuildFilingUrls({
    cik: params.cik,
    recent,
    formTypes: params.formTypes,
    from: params.from,
    to: params.to,
    maxDocs: params.maxDocs,
  });
}

export async function getOrFetchFilingDocument(primaryDocUrl: string): Promise<{ html?: string; text?: string; rawHash: string }> {
  const res = await secFetch(primaryDocUrl);
  const contentType = res.headers.get('content-type')?.toLowerCase() || '';
  const body = await res.text();
  const rawHash = hashString(body);

  if (contentType.includes('text/html') || /<html/i.test(body)) {
    return { html: body, rawHash };
  }
  return { text: body, rawHash };
}

export function filterAndBuildFilingUrls(params: {
  cik: string;
  recent: SubmissionsRecent;
  formTypes: string[];
  from: Date;
  to: Date;
  maxDocs: number;
}): Array<FilingMeta & { secUrl: string; primaryDocUrl: string }> {
  const rows: FilingMeta[] = params.recent.accessionNumber.map((accession: string, i: number) => ({
    accessionNumber: accession,
    filingDate: params.recent.filingDate[i],
    form: params.recent.form[i],
    primaryDocument: params.recent.primaryDocument[i],
  }));

  return rows
    .filter((row) => params.formTypes.includes(row.form))
    .filter((row) => {
      const filed = new Date(row.filingDate);
      return filed >= params.from && filed <= params.to;
    })
    .slice(0, params.maxDocs)
    .map((row) => {
      const accessionFlat = accessionNoDash(row.accessionNumber);
      const base = `${SEC_BASE}/Archives/edgar/data/${String(Number(params.cik))}/${accessionFlat}`;
      return {
        ...row,
        secUrl: `${base}/${row.primaryDocument}`,
        primaryDocUrl: `${base}/${row.primaryDocument}`,
      };
    });
}
