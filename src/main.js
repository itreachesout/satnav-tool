import { loadGpsElements } from './celestrak.js';
import { computeDop } from './dop.js';
import { buildSatellites, lookAngles, maxEpochGapDays } from './orbits.js';
import { createSkyPlot } from './skyplot.js';

const MAX_EPOCH_GAP_DAYS = 7;
const DOP_LABELS = [
  ['gdop', 'GDOP', 'Position and time'],
  ['pdop', 'PDOP', '3D position'],
  ['hdop', 'HDOP', 'Horizontal'],
  ['vdop', 'VDOP', 'Vertical'],
  ['tdop', 'TDOP', 'Time'],
];

const $ = (id) => document.getElementById(id);
const inputs = {
  latitude: $('latitude'), longitude: $('longitude'), altitude: $('altitude'), mask: $('mask'),
};
const updateSkyPlot = createSkyPlot($('skyplot'));
const dopValues = {};
for (const [key, name, description] of DOP_LABELS) {
  const tile = document.createElement('div');
  const term = document.createElement('dt');
  const detail = document.createElement('span');
  detail.textContent = description;
  term.append(name, detail);
  dopValues[key] = document.createElement('dd');
  tile.append(term, dopValues[key]);
  $('dop').append(tile);
}

let satellites = null;
let fetchedAt = null;
let dataWarning = null;
let loadError = null;
let locationError = null;

const isLive = () => document.querySelector('input[name="mode"]:checked').value === 'live';

function setText(node, text) {
  // Unchanged text is left alone so screen readers don't repeat it every second.
  if (node.textContent !== text) node.textContent = text;
}

function showWarnings(list) {
  const warnings = list.filter(Boolean);
  if (warnings.join('\n') === [...$('warnings').children].map((li) => li.textContent).join('\n')) return;
  $('warnings').replaceChildren(...warnings.map((text) => {
    const li = document.createElement('li');
    li.textContent = text;
    return li;
  }));
}

/** What stops us computing, as a message for the user, or null. */
function obstacle(date) {
  if (loadError) return `No satellite data: ${loadError}`;
  if (!satellites) return 'Loading satellite data…';
  const { latitude, longitude, altitude, mask } = inputs;
  if (latitude.validity.valueMissing || longitude.validity.valueMissing) {
    return 'Enter a latitude and longitude, or use your location.';
  }
  if (!latitude.validity.valid) return 'Latitude must be between -90 and 90.';
  if (!longitude.validity.valid) return 'Longitude must be between -180 and 180.';
  if (!altitude.validity.valid) return 'Altitude must be between -500 and 100,000 m.';
  if (!mask.validity.valid) return 'Elevation mask must be between 0 and 89.';
  if (Number.isNaN(date.getTime())) return 'Choose a date and time.';
  return null;
}

function render() {
  const date = isLive() ? new Date() : new Date($('time').value);
  const problem = obstacle(date);
  setText($('message'), problem ?? '');
  $('results').hidden = problem !== null;
  if (fetchedAt !== null) {
    const hours = Math.floor((Date.now() - fetchedAt) / 3_600_000);
    setText($('data-age'), `Data downloaded ${hours < 1 ? 'less than an hour' : `${hours} h`} ago.`);
  }
  if (problem) {
    showWarnings([locationError, dataWarning]);
    return;
  }

  const observer = {
    latitude: inputs.latitude.valueAsNumber,
    longitude: inputs.longitude.valueAsNumber,
    altitude: inputs.altitude.valueAsNumber,
  };
  const mask = inputs.mask.valueAsNumber;
  const { looks, failed } = lookAngles(satellites, observer, date);
  const above = looks.filter((l) => l.elevation >= 0);
  const used = above.filter((l) => l.elevation >= mask);
  const dop = computeDop(used);
  const gap = maxEpochGapDays(satellites, date);

  showWarnings([
    locationError,
    dataWarning && `Using older satellite data. ${dataWarning}`,
    gap > MAX_EPOCH_GAP_DAYS &&
      `This time is up to ${Math.round(gap)} days from the orbital data, so positions are less accurate.`,
    failed.length > 0 && `Could not compute positions for PRN ${failed.map((s) => s.prn).join(', ')}.`,
  ]);

  const utc = date.toISOString().slice(0, 19).replace('T', ' ');
  setText($('when'), `${date.toLocaleString()} local · ${utc} UTC`);
  for (const [key] of DOP_LABELS) setText(dopValues[key], dop ? dop[key].toFixed(2) : '–');
  setText($('dop-note'), dop ? '' : used.length < 4
    ? `DOP is not available: it needs at least 4 satellites above the mask, and there ${used.length === 1 ? 'is' : 'are'} ${used.length}.`
    : 'DOP is not available: these satellites are arranged so that a position cannot be solved.');
  setText($('table-title'), `Satellites (${used.length} above the mask)`);

  $('rows').replaceChildren(...above.map((l) => {
    const row = document.createElement('tr');
    const isUsed = l.elevation >= mask;
    row.className = isUsed ? '' : 'unused';
    for (const text of [
      l.prn, l.name, `${l.azimuth.toFixed(1)}°`, `${l.elevation.toFixed(1)}°`,
      Math.round(l.rangeKm).toLocaleString(), isUsed ? 'Yes' : 'No',
    ]) {
      row.insertCell().textContent = text;
    }
    return row;
  }));
  updateSkyPlot(above, mask);
}

/** Format a date the way a datetime-local input expects, in local time. */
function toLocalInput(date) {
  return new Date(date - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 19);
}

$('controls').addEventListener('submit', (event) => event.preventDefault());
$('controls').addEventListener('input', (event) => {
  if (event.target.name === 'mode') {
    $('time').disabled = isLive();
    if (!isLive() && !$('time').value) $('time').value = toLocalInput(new Date());
  }
  render();
});

$('locate').addEventListener('click', () => {
  const button = $('locate');
  const finish = (error) => {
    locationError = error;
    button.disabled = false;
    button.textContent = 'Use my location';
    render();
  };
  if (!navigator.geolocation) {
    finish('This browser cannot provide your location. Enter it by hand.');
    return;
  }
  button.disabled = true;
  button.textContent = 'Locating…';
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => {
      inputs.latitude.value = coords.latitude.toFixed(5);
      inputs.longitude.value = coords.longitude.toFixed(5);
      inputs.altitude.value = Math.round(coords.altitude ?? 0);
      finish(null);
    },
    (error) => finish(error.code === error.PERMISSION_DENIED
      ? 'Location permission was denied. Enter your location by hand.'
      : 'Your location could not be determined. Enter it by hand.'),
    { timeout: 15_000, maximumAge: 60_000 },
  );
});

setInterval(() => { if (isLive()) render(); }, 1000);
render();

try {
  const data = await loadGpsElements();
  satellites = buildSatellites(data.elements);
  fetchedAt = data.fetchedAt;
  dataWarning = data.warning;
} catch (error) {
  loadError = error.message;
}
render();
