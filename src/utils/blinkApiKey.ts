import { createHash } from 'node:crypto';
import { upstreamRejection } from './upstream';

// How long a key that Blink refused is not offered to it again
const REFUSED_KEY_TTL_MS = 10 * 60 * 1000;
const REFUSED_KEYS_MAX = 10_000;

// Digest of each refused key -> when Blink may be offered it again. Digests,
// so that no client key is held beyond the request that carries it.
const refusedKeys = new Map<string, number>();

function keyDigest(apiKey: string): string {
  return createHash('sha256').update(apiKey).digest('hex');
}

function wasRefused(apiKey: string): boolean {
  const digest = keyDigest(apiKey);
  const until = refusedKeys.get(digest);
  if (until === undefined) {
    return false;
  }
  if (until > Date.now()) {
    return true;
  }
  refusedKeys.delete(digest);
  return false;
}

function rememberRefused(apiKey: string): void {
  // Clients can send any key, so the list is bounded. Emptying it costs one
  // more refused request per key.
  if (refusedKeys.size >= REFUSED_KEYS_MAX) {
    refusedKeys.clear();
  }
  refusedKeys.set(keyDigest(apiKey), Date.now() + REFUSED_KEY_TTL_MS);
}

/**
 * Runs `run` with the client's API key, which the SDK sends to Blink for a
 * BLINK quote.
 *
 * Blink keeps its own list of keys: it refuses one it does not know with gRPC
 * code 16, even a key the price API accepts, yet it serves the same request
 * without a key. A client's key must not cost it BLINK, so the work is repeated
 * without the key. Trying the key on every request would double what this
 * server sends to Blink, whose keyless budget is per IP, so a refused key is
 * left out for ten minutes.
 *
 * A keyless request is repeated too: the SDK shares one in-flight fetch of
 * Blink's contract list between callers, so it can be handed the refusal of
 * another client's key.
 */
export async function withBlinkApiKey<T>(
  quote: { type: string },
  apiKey: string | undefined,
  run: (apiKey: string | undefined) => Promise<T>
): Promise<T> {
  if (quote.type !== 'BLINK') {
    return run(apiKey);
  }
  const offeredKey = apiKey && !wasRefused(apiKey) ? apiKey : undefined;
  try {
    return await run(offeredKey);
  } catch (error) {
    if (upstreamRejection(error)?.code !== 16) {
      throw error;
    }
    if (offeredKey) {
      rememberRefused(offeredKey);
      console.warn('Blink does not know an API key: BLINK requests that carry it go without a key for ten minutes');
    }
    return run(undefined);
  }
}
