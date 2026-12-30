// Fetches GPS orbital elements from CelesTrak, going easy on their server.

export const GPS_URL = 'https://celestrak.org/NORAD/elements/gp.php?GROUP=gps-ops&FORMAT=csv';

const HOUR = 3_600_000;
export const MAX_AGE_MS = 24 * HOUR; // GPS elements typically update once a day
export const FAILURE_WAIT_MS = HOUR / 4; // CelesTrak asks for 15 minutes after a server error

const DATA_KEY = 'satnav.gps-ops';
const FAILURE_KEY = 'satnav.gps-ops.failure';

const TEXT_COLUMNS = new Set(['OBJECT_NAME', 'OBJECT_ID', 'EPOCH', 'CLASSIFICATION_TYPE']);
const REQUIRED_COLUMNS = [
  'OBJECT_NAME', 'EPOCH', 'MEAN_MOTION', 'ECCENTRICITY', 'INCLINATION', 'RA_OF_ASC_NODE',
  'ARG_OF_PERICENTER', 'MEAN_ANOMALY', 'NORAD_CAT_ID', 'BSTAR', 'MEAN_MOTION_DOT', 'MEAN_MOTION_DDOT',
];

/** Parse CelesTrak's CSV (which has no quoted fields) into OMM objects. */
export function parseCsv(text) {
  const [header, ...lines] = text.trim().split(/\r?\n/);
  const columns = header.split(',');
  if (lines.length === 0 || REQUIRED_COLUMNS.some((c) => !columns.includes(c))) {
    throw new Error('CelesTrak returned something other than orbital elements.');
  }
  return lines.map((line) => {
    const values = line.split(',');
    return Object.fromEntries(
      columns.map((c, i) => [c, TEXT_COLUMNS.has(c) ? values[i] : Number(values[i])]),
    );
  });
}

function read(storage, key) {
  try {
    return JSON.parse(storage.getItem(key));
  } catch {
    return null; // storage blocked or corrupted
  }
}

function write(storage, key, value) {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage blocked or full: carry on without a cache.
  }
}

/**
 * Get GPS elements, from the cache when it is under 24 hours old.
 * Makes at most one request and never retries.
 *
 * @returns {Promise<{elements: object[], fetchedAt: number, warning: string | null}>}
 * @throws when there is neither fresh nor cached data
 */
export async function loadGpsElements({
  storage = globalThis.localStorage,
  fetchFn = globalThis.fetch,
  now = Date.now(),
} = {}) {
  const cached = read(storage, DATA_KEY);
  if (cached && now - cached.fetchedAt < MAX_AGE_MS) {
    return { elements: parseCsv(cached.csv), fetchedAt: cached.fetchedAt, warning: null };
  }

  let problem;
  const failure = read(storage, FAILURE_KEY);
  if (failure && now - failure.at < FAILURE_WAIT_MS) {
    const minutes = Math.ceil((failure.at + FAILURE_WAIT_MS - now) / 60_000);
    problem = `${failure.message} Waiting ${minutes} min before asking again.`;
  } else {
    try {
      const response = await fetchFn(GPS_URL);
      if (!response.ok) throw new Error(`CelesTrak answered with HTTP ${response.status}.`);
      const csv = await response.text();
      const elements = parseCsv(csv);
      write(storage, DATA_KEY, { csv, fetchedAt: now });
      return { elements, fetchedAt: now, warning: null };
    } catch (error) {
      // fetch() itself rejects with a TypeError when the network is down.
      problem = error instanceof TypeError ? 'Could not reach CelesTrak.' : error.message;
      write(storage, FAILURE_KEY, { at: now, message: problem });
    }
  }

  if (cached) {
    return { elements: parseCsv(cached.csv), fetchedAt: cached.fetchedAt, warning: problem };
  }
  throw new Error(problem);
}
