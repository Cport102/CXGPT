import { load } from 'cheerio';

function normalizeWhitespace(text: string): string {
  return text.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}

export function extractFilingText(input: { html?: string; text?: string }): string {
  if (input.text && !input.html) {
    return normalizeWhitespace(input.text);
  }

  if (!input.html) return '';

  const $ = load(input.html);
  $('script, style, noscript, table, svg, img').remove();

  const lines: string[] = [];
  $('h1, h2, h3, h4, p, li, div').each((_, el) => {
    const text = normalizeWhitespace($(el).text());
    if (!text || text.length < 2) return;
    if (text.length > 4000) return;
    lines.push(text);
  });

  return normalizeWhitespace(lines.join('\n'));
}
