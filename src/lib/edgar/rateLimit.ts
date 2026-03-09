let lastRequestTs = 0;
const minIntervalMs = 220;

export async function enforceRateLimit(): Promise<void> {
  const now = Date.now();
  const wait = Math.max(0, minIntervalMs - (now - lastRequestTs));
  if (wait > 0) {
    await new Promise((resolve) => setTimeout(resolve, wait));
  }
  lastRequestTs = Date.now();
}

export async function withBackoff<T>(fn: () => Promise<T>, retries = 4): Promise<T> {
  let attempt = 0;
  let delay = 250;
  let lastError: unknown;

  while (attempt <= retries) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (attempt === retries) break;
      await new Promise((resolve) => setTimeout(resolve, delay));
      delay *= 2;
      attempt += 1;
    }
  }

  throw lastError;
}
