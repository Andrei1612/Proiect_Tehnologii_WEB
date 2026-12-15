import { describe, it, expect } from 'vitest';
import { classifyStatus, retryDelay, shouldRetry } from '../../src/services/deliveryClient.js';

describe('EXT retry policy', () => {
  it.each([400, 401, 403, 404, 409, 422])('does not retry HTTP %i', status => {
    expect(shouldRetry(classifyStatus(status))).toBe(false);
  });

  it('only retries transient failures', () => {
    for (const type of [classifyStatus(429), classifyStatus(500), classifyStatus(503), 'NETWORK', 'TIMEOUT']) {
      expect(shouldRetry(type)).toBe(true);
    }
    expect(shouldRetry(null)).toBe(false);
    expect(shouldRetry('INVALID_RESPONSE')).toBe(false);
  });

  it('doubles the delay, adds jitter and caps Retry-After', () => {
    expect([1, 2, 3].map(n => retryDelay(n, null, () => 0.5))).toEqual([150, 250, 450]);
    expect(retryDelay(1, '1')).toBe(1000);
    expect(retryDelay(2, '90')).toBe(5000);
    expect(retryDelay(1, 'invalid', () => 0)).toBe(100);
  });
});
