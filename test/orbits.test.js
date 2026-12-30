import { readFileSync } from 'node:fs';
import { propagate } from 'satellite.js';
import { expect, test } from 'vitest';
import { parseCsv } from '../src/celestrak.js';
import { computeDop } from '../src/dop.js';
import { buildSatellites, lookAngles, maxEpochGapDays } from '../src/orbits.js';

const csv = readFileSync(new URL('./fixtures/gps-ops.csv', import.meta.url), 'utf8');
const satellites = buildSatellites(parseCsv(csv));
const date = new Date('2026-12-30T17:00:00Z');

test('reads a unique PRN and clean name for every satellite', () => {
  expect(new Set(satellites.map((s) => s.prn)).size).toBe(32);
  for (const s of satellites) {
    expect(s.prn).toBeGreaterThanOrEqual(1);
    expect(s.prn).toBeLessThanOrEqual(32);
    expect(s.name).not.toMatch('PRN');
  }
});

test('treats element epochs as UTC', () => {
  for (const s of satellites) {
    const satrecEpoch = (s.satrec.jdsatepoch + (s.satrec.jdsatepochF ?? 0) - 2440587.5) * 86_400_000;
    expect(Math.abs(satrecEpoch - s.epoch)).toBeLessThan(1000);
  }
});

test('puts every satellite at GPS orbital radius', () => {
  for (const s of satellites) {
    const { x, y, z } = propagate(s.satrec, date).position;
    expect(Math.abs(Math.hypot(x, y, z) / 26_560 - 1)).toBeLessThan(0.03);
  }
});

test('gives a plausible sky and DOP around the world', () => {
  for (const latitude of [-90, -45, 0, 45, 90]) {
    for (const longitude of [-180, -75, 0, 120]) {
      const { looks, failed } = lookAngles(satellites, { latitude, longitude, altitude: 0 }, date);
      expect(failed).toHaveLength(0);
      const visible = looks.filter((l) => l.elevation >= 5);
      expect(visible.length).toBeGreaterThanOrEqual(6);
      for (const l of visible) {
        expect(l.rangeKm).toBeGreaterThan(19_000);
        expect(l.rangeKm).toBeLessThan(26_500);
      }
      const { gdop, pdop, hdop } = computeDop(visible);
      expect(gdop).toBeGreaterThan(pdop);
      expect(pdop).toBeGreaterThan(hdop);
      expect(pdop).toBeLessThan(6);
    }
  }
});

test('measures distance from the element epochs', () => {
  expect(maxEpochGapDays(satellites, date)).toBeLessThan(7);
  expect(maxEpochGapDays(satellites, new Date('2027-01-30T17:00:00Z'))).toBeGreaterThan(30);
});
