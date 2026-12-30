// Polar plot of the sky: zenith at the centre, horizon at the rim,
// north up and east right.

const SVG_NS = 'http://www.w3.org/2000/svg';
const SIZE = 440;
const CENTER = SIZE / 2;
const RADIUS = 190;

/** Position on the plot for an azimuth and elevation in degrees. */
export function project(azimuth, elevation) {
  const r = (RADIUS * (90 - elevation)) / 90;
  const az = (azimuth * Math.PI) / 180;
  return { x: CENTER + r * Math.sin(az), y: CENTER - r * Math.cos(az) };
}

function svg(parent, tag, attributes = {}, text) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  if (text !== undefined) node.textContent = text;
  parent.append(node);
  return node;
}

/**
 * Build an empty plot in the container.
 * @returns {(looks: object[], mask: number) => void} call to redraw. Marks are
 *   kept between calls so hover and keyboard focus survive live updates.
 */
export function createSkyPlot(container) {
  const root = svg(container, 'svg', {
    viewBox: `0 0 ${SIZE} ${SIZE}`,
    role: 'group',
    'aria-label': 'Sky plot of GPS satellites. The table lists the same data.',
  });
  svg(root, 'circle', { class: 'sky-disc', cx: CENTER, cy: CENTER, r: RADIUS });
  for (const az of [0, 45, 90, 135]) {
    const a = project(az, 0);
    const b = project(az + 180, 0);
    svg(root, 'line', { class: 'sky-grid', x1: a.x, y1: a.y, x2: b.x, y2: b.y });
  }
  for (const el of [30, 60]) {
    svg(root, 'circle', { class: 'sky-grid', cx: CENTER, cy: CENTER, r: (RADIUS * (90 - el)) / 90 });
    const { x, y } = project(0, el);
    svg(root, 'text', { class: 'sky-text', x: x + 4, y: y - 4 }, `${el}°`);
  }
  for (const [az, name] of [[0, 'N'], [90, 'E'], [180, 'S'], [270, 'W']]) {
    svg(root, 'text', { class: 'sky-compass', ...project(az, -8) }, name);
  }
  const maskRing = svg(root, 'circle', { class: 'sky-mask', cx: CENTER, cy: CENTER });
  const layer = svg(root, 'g');

  const tooltip = document.createElement('div');
  tooltip.className = 'tooltip';
  tooltip.hidden = true;
  container.append(tooltip);

  const legend = document.createElement('p');
  legend.className = 'legend';
  for (const [name, label] of [['used', 'Used in DOP'], ['unused', 'Below mask'], ['mask', 'Elevation mask']]) {
    const item = document.createElement('span');
    item.className = name;
    item.textContent = label;
    legend.append(item);
  }
  container.append(legend);

  const marks = new Map(); // PRN → { group, look, text }
  let active = null;

  function showTooltip() {
    const mark = marks.get(active);
    tooltip.hidden = !mark;
    if (!mark) return;
    const { x, y } = project(mark.look.azimuth, mark.look.elevation);
    const box = root.getBoundingClientRect();
    const scale = box.width / SIZE;
    const outer = container.getBoundingClientRect();
    tooltip.textContent = mark.text;
    tooltip.style.left = `${box.left - outer.left + x * scale}px`;
    tooltip.style.top = `${box.top - outer.top + y * scale}px`;
  }

  function addMark(prn) {
    const group = svg(layer, 'g', { tabindex: 0, role: 'img' });
    svg(group, 'circle', { class: 'hit', r: 16 });
    svg(group, 'circle', { class: 'dot', r: 12 });
    svg(group, 'text', {}, prn);
    const activate = () => { active = prn; showTooltip(); };
    const deactivate = () => { if (active === prn) { active = null; showTooltip(); } };
    group.addEventListener('pointerenter', activate);
    group.addEventListener('focus', activate);
    group.addEventListener('pointerleave', deactivate);
    group.addEventListener('blur', deactivate);
    const mark = { group };
    marks.set(prn, mark);
    return mark;
  }

  return function update(looks, mask) {
    maskRing.setAttribute('r', (RADIUS * (90 - mask)) / 90);

    const present = new Set(looks.map((l) => l.prn));
    for (const [prn, mark] of marks) {
      if (!present.has(prn)) {
        mark.group.remove();
        marks.delete(prn);
      }
    }
    for (const look of looks) {
      const mark = marks.get(look.prn) ?? addMark(look.prn);
      const { x, y } = project(look.azimuth, look.elevation);
      mark.look = look;
      mark.text = `PRN ${look.prn}\nAzimuth ${look.azimuth.toFixed(1)}°\nElevation ${look.elevation.toFixed(1)}°`;
      mark.group.setAttribute('class', look.elevation >= mask ? 'sat' : 'sat unused');
      mark.group.setAttribute('transform', `translate(${x} ${y})`);
      mark.group.setAttribute('aria-label', mark.text.replaceAll('\n', ', '));
    }
    showTooltip();
  };
}
