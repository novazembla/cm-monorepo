import type { AxiosError } from "axios";
import { exponentialDelay, retryAfter } from "axios-retry";

// A server may ask for a long pause with Retry-After; outgoing calls never wait longer than this
// before the next attempt.
export const MAX_RETRY_DELAY_MS = 20_000;

const capRetryDelay = (delayMs: number) =>
  Math.min(Math.max(0, delayMs), MAX_RETRY_DELAY_MS);

// Retry at once unless the server sent Retry-After; then wait as asked, up to the cap.
export const retryAfterDelay = (_retryCount: number, error?: AxiosError) =>
  capRetryDelay(retryAfter(error));

// Exponential back-off; a longer Retry-After wins, up to the cap.
export const cappedExponentialDelay = (
  retryCount: number,
  error?: AxiosError
) => capRetryDelay(exponentialDelay(retryCount, error));
