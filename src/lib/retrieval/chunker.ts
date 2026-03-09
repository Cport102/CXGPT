import { estimateTokenCount } from '@/lib/utils/math';

export type ChunkInput = {
  headingPath: string;
  text: string;
};

export type BuiltChunk = {
  headingPath: string;
  text: string;
  tokenCount: number;
};

const headingRegex = /^(item\s+\d+[a-z]?\.?|risk factors|management\'s discussion|md&a|controls and procedures|quantitative and qualitative disclosures)/i;

export function splitByHeadings(text: string): ChunkInput[] {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const out: ChunkInput[] = [];
  let currentHeading = 'Document';
  let currentText: string[] = [];

  for (const line of lines) {
    if (headingRegex.test(line) || (/^[A-Z][A-Z\s\-&]{6,}$/.test(line) && line.length < 120)) {
      if (currentText.length) {
        out.push({ headingPath: currentHeading, text: currentText.join(' ') });
        currentText = [];
      }
      currentHeading = line;
      continue;
    }
    currentText.push(line);
  }

  if (currentText.length) {
    out.push({ headingPath: currentHeading, text: currentText.join(' ') });
  }

  return out.length ? out : [{ headingPath: 'Document', text }];
}

export function buildChunks(text: string, maxChars = 1800): BuiltChunk[] {
  const sections = splitByHeadings(text);
  const chunks: BuiltChunk[] = [];

  for (const section of sections) {
    const sentences = section.text.split(/(?<=[.!?])\s+/);
    let acc = '';
    for (const sentence of sentences) {
      const candidate = acc ? `${acc} ${sentence}` : sentence;
      if (candidate.length > maxChars && acc) {
        chunks.push({
          headingPath: section.headingPath,
          text: acc,
          tokenCount: estimateTokenCount(acc),
        });
        acc = sentence;
      } else {
        acc = candidate;
      }
    }
    if (acc) {
      chunks.push({
        headingPath: section.headingPath,
        text: acc,
        tokenCount: estimateTokenCount(acc),
      });
    }
  }

  return chunks;
}
