// Dilution of precision from satellite directions. No DOM, no dependencies.

const DEG = Math.PI / 180;

// Reciprocal condition number (1-norm) below which HᵀH counts as singular.
const MIN_RCOND = 1e-10;

/** Invert a square matrix by Gauss-Jordan elimination. Returns null if singular. */
export function invert(matrix) {
  const n = matrix.length;
  const a = matrix.map((row, i) => [...row, ...row.map((_, j) => (i === j ? 1 : 0))]);

  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(a[r][col]) > Math.abs(a[pivot][col])) pivot = r;
    }
    if (a[pivot][col] === 0) return null;
    [a[col], a[pivot]] = [a[pivot], a[col]];

    const p = a[col][col];
    a[col] = a[col].map((v) => v / p);
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = a[r][col];
      a[r] = a[r].map((v, k) => v - f * a[col][k]);
    }
  }

  const inverse = a.map((row) => row.slice(n));
  const rcond = 1 / (norm1(matrix) * norm1(inverse));
  return rcond > MIN_RCOND ? inverse : null;
}

function norm1(m) {
  return Math.max(...m[0].map((_, j) => m.reduce((sum, row) => sum + Math.abs(row[j]), 0)));
}

/**
 * @param {{azimuth: number, elevation: number}[]} satellites angles in degrees
 * @returns {{gdop, pdop, hdop, vdop, tdop} | null} null when there are fewer
 *   than 4 satellites or their geometry cannot give a position fix
 */
export function computeDop(satellites) {
  if (satellites.length < 4) return null;

  // Each row is the unit vector from satellite to receiver in east/north/up,
  // plus 1 for the receiver clock.
  const H = satellites.map(({ azimuth, elevation }) => {
    const az = azimuth * DEG;
    const el = elevation * DEG;
    return [-Math.cos(el) * Math.sin(az), -Math.cos(el) * Math.cos(az), -Math.sin(el), 1];
  });

  const HtH = [0, 1, 2, 3].map((i) =>
    [0, 1, 2, 3].map((j) => H.reduce((sum, row) => sum + row[i] * row[j], 0)),
  );
  const Q = invert(HtH);
  if (!Q) return null;

  const [e, n, u, t] = Q.map((row, i) => row[i]);
  return {
    gdop: Math.sqrt(e + n + u + t),
    pdop: Math.sqrt(e + n + u),
    hdop: Math.sqrt(e + n),
    vdop: Math.sqrt(u),
    tdop: Math.sqrt(t),
  };
}
