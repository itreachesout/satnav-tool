import { readFileSync } from 'node:fs';
import { expect, test, vi } from 'vitest';
import { FAILURE_WAIT_MS, loadGpsElements, MAX_AGE_MS, parseCsv } from '../src/celestrak.js';

const csv = readFileSync(new URL('./fixtures/gps-ops.csv', import.meta.url), 'utf8');
const T0 = Date.UTC(2026, 11, 30, 17);

function memoryStorage() {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
}
const ok = () => vi.fn(async () => new Response(csv));
const status = (code) => vi.fn(async () => new Response('no', { status: code }));

test('parses numbers and text', () => {
  const elements = parseCsv(csv);
  expect(elements).toHaveLength(32);
  expect(elements[0].OBJECT_NAME).toMatch(/^GPS .*PRN \d+/);
  for (const e of elements) {
    expect(e.ECCENTRICITY).toBeGreaterThan(0);
    expect(Number.isFinite(e.MEAN_MOTION_DOT)).toBe(true);
  }
});

test('rejects a response that is not element data', () => {
  expect(() => parseCsv('<html>oops</html>')).toThrow();
  expect(() => parseCsv('')).toThrow();
});

test('fetches once per 24 hours', async () => {
  const storage = memoryStorage();
  const fetchFn = ok();
  await loadGpsElements({ storage, fetchFn, now: T0 });
  await loadGpsElements({ storage, fetchFn, now: T0 + MAX_AGE_MS - 1 });
  expect(fetchFn).toHaveBeenCalledTimes(1);
  await loadGpsElements({ storage, fetchFn, now: T0 + MAX_AGE_MS });
  expect(fetchFn).toHaveBeenCalledTimes(2);
});

test('falls back to old data on a 403, without retrying for 15 minutes', async () => {
  const storage = memoryStorage();
  await loadGpsElements({ storage, fetchFn: ok(), now: T0 });

  const later = T0 + 2 * MAX_AGE_MS;
  const fetchFn = status(403);
  const result = await loadGpsElements({ storage, fetchFn, now: later });
  expect(result.elements).toHaveLength(32);
  expect(result.fetchedAt).toBe(T0);
  expect(result.warning).toMatch('403');

  await loadGpsElements({ storage, fetchFn, now: later + FAILURE_WAIT_MS - 1 });
  expect(fetchFn).toHaveBeenCalledTimes(1);
  await loadGpsElements({ storage, fetchFn, now: later + FAILURE_WAIT_MS });
  expect(fetchFn).toHaveBeenCalledTimes(2);
});

test('throws when it fails with nothing cached, and still waits', async () => {
  const storage = memoryStorage();
  const fetchFn = vi.fn(async () => { throw new TypeError('Failed to fetch'); });
  await expect(loadGpsElements({ storage, fetchFn, now: T0 })).rejects.toThrow('Could not reach');
  await expect(loadGpsElements({ storage, fetchFn, now: T0 + 1000 })).rejects.toThrow('Waiting 15 min');
  expect(fetchFn).toHaveBeenCalledTimes(1);
});
