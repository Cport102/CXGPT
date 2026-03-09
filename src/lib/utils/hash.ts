import crypto from 'crypto';

export function hashString(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function toIsoDate(date: Date): string {
  return new Date(date).toISOString().slice(0, 10);
}
