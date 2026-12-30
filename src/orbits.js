// Orbit propagation and look angles. satellite.js works in radians and
// kilometres; everything this module accepts or returns is in degrees and
// metres, except range, which is in kilometres.

import {
  degreesToRadians,
  ecfToLookAngles,
  eciToEcf,
  gstime,
  json2satrec,
  propagate,
  radiansToDegrees,
} from 'satellite.js';

/** Turn CelesTrak elements into satellites ready to propagate. */
export function buildSatellites(elements) {
  return elements.map((omm) => ({
    prn: Number(/PRN (\d+)/.exec(omm.OBJECT_NAME)?.[1] ?? NaN),
    name: omm.OBJECT_NAME.replace(/\s*\(PRN \d+\)/, ''),
    epoch: Date.parse(`${omm.EPOCH}Z`), // CelesTrak epochs are UTC without saying so
    satrec: json2satrec(omm),
  }));
}

/**
 * Where every satellite appears in the sky, highest first.
 *
 * @param {{latitude: number, longitude: number, altitude: number}} observer
 * @returns {{looks: object[], failed: object[]}} `failed` holds satellites
 *   whose orbit could not be propagated to this date
 */
export function lookAngles(satellites, observer, date) {
  const gmst = gstime(date);
  const observerGd = {
    latitude: degreesToRadians(observer.latitude),
    longitude: degreesToRadians(observer.longitude),
    height: observer.altitude / 1000,
  };

  const looks = [];
  const failed = [];
  for (const sat of satellites) {
    const state = propagate(sat.satrec, date);
    if (!state) {
      failed.push(sat);
      continue;
    }
    const look = ecfToLookAngles(observerGd, eciToEcf(state.position, gmst));
    looks.push({
      prn: sat.prn,
      name: sat.name,
      azimuth: radiansToDegrees(look.azimuth),
      elevation: radiansToDegrees(look.elevation),
      rangeKm: look.rangeSat,
    });
  }
  looks.sort((a, b) => b.elevation - a.elevation);
  return { looks, failed };
}

/** Largest gap in days between the date and any satellite's element epoch. */
export function maxEpochGapDays(satellites, date) {
  return Math.max(...satellites.map((s) => Math.abs(date - s.epoch))) / 86_400_000;
}
