type Bucket = { timestamps: number[] };

/**
 * Process-local sliding window limiter. Settings mutations, test pings, and
 * Discord posts each use their own limiter instance.
 */
export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, Bucket>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  tryAcquire(key: string, now = Date.now()): boolean {
    const cutoff = now - this.windowMs;
    const bucket = this.buckets.get(key) ?? { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((stamp) => stamp > cutoff);
    if (bucket.timestamps.length >= this.limit) {
      this.buckets.set(key, bucket);
      return false;
    }
    bucket.timestamps.push(now);
    this.buckets.set(key, bucket);
    return true;
  }

  reset(): void {
    this.buckets.clear();
  }
}

export const settingsRateLimiter = new SlidingWindowRateLimiter(10, 60_000);
export const testPingRateLimiter = new SlidingWindowRateLimiter(1, 30_000);
export const discordPostRateLimiter = new SlidingWindowRateLimiter(5, 2_000);
