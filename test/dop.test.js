import { expect, test } from 'vitest';
import { computeDop } from '../src/dop.js';

const sat = (azimuth, elevation) => ({ azimuth, elevation });

test('matches a geometry solved by hand', () => {
  // One at zenith, three on the horizon 120° apart.
  const dop = computeDop([sat(0, 90), sat(0, 0), sat(120, 0), sat(240, 0)]);
  expect(dop.hdop).toBeCloseTo(Math.sqrt(4 / 3), 10);
  expect(dop.vdop).toBeCloseTo(Math.sqrt(4 / 3), 10);
  expect(dop.pdop).toBeCloseTo(Math.sqrt(8 / 3), 10);
  expect(dop.tdop).toBeCloseTo(Math.sqrt(1 / 3), 10);
  expect(dop.gdop).toBeCloseTo(Math.sqrt(3), 10);
});

test('is unavailable with fewer than 4 satellites', () => {
  expect(computeDop([])).toBeNull();
  expect(computeDop([sat(0, 90), sat(0, 0), sat(120, 0)])).toBeNull();
});

test('is unavailable when geometry is singular', () => {
  // Equal elevations: height and clock error cannot be told apart.
  expect(computeDop([0, 90, 180, 270].map((az) => sat(az, 40)))).toBeNull();
  expect(computeDop([10, 75, 160, 201, 333].map((az) => sat(az, 27)))).toBeNull();
  // All in the same direction.
  expect(computeDop([1, 2, 3, 4].map(() => sat(50, 50)))).toBeNull();
});

test('adding a satellite never makes DOP worse', () => {
  const four = [sat(20, 70), sat(100, 25), sat(220, 40), sat(310, 15)];
  expect(computeDop([...four, sat(160, 12)]).gdop).toBeLessThan(computeDop(four).gdop);
});
