import { prisma } from '@/lib/db/prisma';
import { getOrFetchFilingDocument, listFilings, resolveTickerToCik } from '@/lib/edgar/client';
import { extractFilingText } from '@/lib/edgar/extract';
import { QueryPlan } from '@/lib/types';
import { hashString } from '@/lib/utils/hash';
import { logInfo } from '@/lib/utils/logging';
import { buildChunks } from '@/lib/retrieval/chunker';
import { embedAndStoreChunks } from '@/lib/retrieval/embeddings';

export type IngestResult = {
  filingsConsidered: number;
  filingsFetched: number;
  chunksCreated: number;
  usedCache: boolean;
};

export async function ingestForPlan(plan: QueryPlan, requestId: string): Promise<IngestResult> {
  let filingsConsidered = 0;
  let filingsFetched = 0;
  let chunksCreated = 0;
  let usedCache = true;

  for (const companyQuery of plan.companies) {
    let resolved: { cik: string; name: string } | null = null;
    if (companyQuery.ticker) {
      resolved = await resolveTickerToCik(companyQuery.ticker);
    } else if (companyQuery.cik) {
      resolved = { cik: companyQuery.cik, name: companyQuery.cik };
    }
    if (!resolved) continue;

    const company = await prisma.company.upsert({
      where: { ticker: (companyQuery.ticker || `CIK-${resolved.cik}`).toUpperCase() },
      update: { cik: resolved.cik, name: resolved.name },
      create: { ticker: (companyQuery.ticker || `CIK-${resolved.cik}`).toUpperCase(), cik: resolved.cik, name: resolved.name },
    });

    const filings = await listFilings({
      cik: resolved.cik,
      formTypes: plan.formTypes,
      from: new Date(plan.dateRange.from),
      to: new Date(plan.dateRange.to),
      maxDocs: plan.maxDocs,
    });

    filingsConsidered += filings.length;

    for (const filing of filings) {
      const filingRecord = await prisma.filing.upsert({
        where: {
          companyId_accession: {
            companyId: company.id,
            accession: filing.accessionNumber,
          },
        },
        update: {
          formType: filing.form,
          filedAt: new Date(filing.filingDate),
          secUrl: filing.secUrl,
          primaryDocUrl: filing.primaryDocUrl,
        },
        create: {
          companyId: company.id,
          accession: filing.accessionNumber,
          formType: filing.form,
          filedAt: new Date(filing.filingDate),
          secUrl: filing.secUrl,
          primaryDocUrl: filing.primaryDocUrl,
        },
      });

      const existingDoc = await prisma.filingDocument.findUnique({ where: { filingId: filingRecord.id } });
      if (existingDoc) continue;

      usedCache = false;
      filingsFetched += 1;
      const raw = await getOrFetchFilingDocument(filing.primaryDocUrl);
      const extractedText = extractFilingText(raw);
      const extractedHash = hashString(extractedText);

      await prisma.filing.update({
        where: { id: filingRecord.id },
        data: { rawHash: raw.rawHash },
      });

      await prisma.filingDocument.create({
        data: {
          filingId: filingRecord.id,
          html: raw.html,
          text: raw.text,
          extractedText,
          extractedHash,
        },
      });

      const chunkRows = buildChunks(extractedText).map((chunk, idx) => ({
        filingId: filingRecord.id,
        headingPath: chunk.headingPath,
        chunkIndex: idx,
        text: chunk.text,
        tokenCount: chunk.tokenCount,
        sourceUrl: filingRecord.primaryDocUrl,
        formType: filingRecord.formType,
        filedAt: filingRecord.filedAt,
      }));

      if (chunkRows.length) {
        await prisma.chunk.createMany({ data: chunkRows, skipDuplicates: true });
        chunksCreated += chunkRows.length;
      }

      logInfo('Ingested filing', {
        requestId,
        ticker: company.ticker,
        formType: filing.form,
        accession: filing.accessionNumber,
        chunks: chunkRows.length,
      });
    }
  }

  await embedAndStoreChunks(requestId);

  return { filingsConsidered, filingsFetched, chunksCreated, usedCache };
}
