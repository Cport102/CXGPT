export type LoggerContext = Record<string, string | number | boolean | null | undefined>;

export function createRequestId(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function logInfo(message: string, context: LoggerContext = {}): void {
  console.info(JSON.stringify({ level: 'info', message, ...context, ts: new Date().toISOString() }));
}

export function logError(message: string, context: LoggerContext = {}): void {
  console.error(JSON.stringify({ level: 'error', message, ...context, ts: new Date().toISOString() }));
}
