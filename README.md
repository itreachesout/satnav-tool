# satnav-tool

Just a funny little tool to see what GPS satellites are overhead, and how good their geometry is for finding your position.

Give it coordinates (or use your browser's location) and it shows:

- every GPS satellite above the horizon, in a table and on a sky plot
- dilution of precision: GDOP, PDOP, HDOP, VDOP and TDOP
- either live, or for a date and time you choose

## Running it

Needs [Node.js](https://nodejs.org).

```
npm install
npm run dev      # development server
npm test         # tests
npm run build    # static site in dist/
npm run preview  # serve dist/ locally
```

`dist/` can go on any static host. Browsers only share location with pages on HTTPS or localhost.

On Windows, if every test fails with "failed to find the current suite", the shell is using a lowercase drive letter (`d:\`). Run `cd` to the same folder with an uppercase one (`D:\`).

## How it works

1. `src/celestrak.js` downloads GPS orbital elements from [CelesTrak](https://celestrak.org) as CSV. They typically update once a day, so they are cached in the browser for 24 hours. After a failed download it waits 15 minutes before asking again, and uses older data if it has any.
2. `src/orbits.js` propagates each orbit with [satellite.js](https://github.com/shashwatak/satellite-js) and finds its azimuth, elevation and range from you.
3. `src/dop.js` takes the satellites above the elevation mask and computes DOP.

### The DOP math

Each satellite contributes one row to a matrix H, in local east/north/up axes plus receiver clock:

```
[ -cos(el)·sin(az)   -cos(el)·cos(az)   -sin(el)   1 ]
```

With Q = (HᵀH)⁻¹ and its diagonal E, N, U, T:

| Value | Formula | Describes |
|---|---|---|
| GDOP | √(E + N + U + T) | position and time |
| PDOP | √(E + N + U) | 3D position |
| HDOP | √(E + N) | horizontal position |
| VDOP | √U | vertical position |
| TDOP | √T | time |

Lower is better. At least 4 satellites are needed.

## Limitations

- It predicts geometry under a clear sky. Buildings, trees and terrain are not modelled.
- CelesTrak's data does not say whether a satellite is healthy, so a listed one may be temporarily out of service.
- DOP describes satellite geometry only, not your actual position error.
- Positions get less accurate far from the date of the orbital data. The page warns beyond 7 days.
