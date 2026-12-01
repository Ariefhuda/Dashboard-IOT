// Widget panel: cincin nilai sensor dan knob ambang (SVG, tanpa library)
const NS = 'http://www.w3.org/2000/svg';
const polar = (r, deg) => {
  const a = deg * Math.PI / 180;
  return [100 + r * Math.sin(a), 100 - r * Math.cos(a)];
};
const arc = (r, a0, a1) => {
  const [x0, y0] = polar(r, a0), [x1, y1] = polar(r, a1);
  return `M${x0} ${y0}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}`;
};

// Cincin bersegmen: segmen menyala sesuai nilai, segmen putih = ambang, merah gelap = rentang api (di bawah ambang)
export function createRing(svg, ticks = 60) {
  const lines = Array.from({ length: ticks }, (_, i) => {
    const a = (i + 0.5) * 360 / ticks;
    const [x0, y0] = polar(66, a), [x1, y1] = polar(92, a);
    const l = document.createElementNS(NS, 'line');
    Object.entries({ x1: x0, y1: y0, x2: x1, y2: y1, 'stroke-width': 4.5 }).forEach(([k, v]) => l.setAttribute(k, v));
    svg.append(l);
    return l;
  });
  return ({ value, threshold, fire, stale }) => {
    const lit = value == null ? 0 : Math.round(value / 4095 * ticks);
    const th = Math.min(ticks - 1, Math.round(threshold / 4095 * ticks));
    lines.forEach((l, i) => {
      const inFireZone = i < th;
      let c = i < lit ? (stale ? '#7d7d7d' : fire ? '#ff5b4f' : '#4ade80') : inFireZone ? '#3d1612' : '#252729';
      if (i === th) c = '#f4efe3';
      l.setAttribute('stroke', c);
    });
  };
}

// Knob putar 270 derajat. Bisa diseret, atau pakai keyboard (panah ±1, Shift+panah ±50, PageUp/Down ±100)
export function createKnob(root, { min = 0, max = 4095, onInput }) {
  const svg = root.querySelector('svg');
  svg.innerHTML = `
    <defs>
      <radialGradient id="kRing" cx="50%" cy="38%" r="65%"><stop offset="0" stop-color="#f1f1f0"/><stop offset="1" stop-color="#9ea2a6"/></radialGradient>
      <radialGradient id="kBody" cx="38%" cy="30%" r="80%"><stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#d9dbdc"/><stop offset="1" stop-color="#a6aaae"/></radialGradient>
    </defs>
    <path class="knob-track" d="${arc(88, -135, 135)}"/>
    <path class="knob-arc" d=""/>
    <circle cx="100" cy="100" r="72" fill="url(#kRing)"/>
    <circle cx="100" cy="100" r="62" fill="url(#kBody)"/>
    <circle cx="100" cy="100" r="37" fill="#26292c"/>
    <circle class="knob-dot" r="5"/>`;
  const arcPath = svg.querySelector('.knob-arc'), dot = svg.querySelector('.knob-dot');
  const digits = root.querySelector('output');
  let value = min;

  function set(v) {
    value = Math.max(min, Math.min(max, Math.round(v)));
    const angle = -135 + 270 * (value - min) / (max - min);
    arcPath.setAttribute('d', value > min ? arc(88, -135, angle) : '');
    const [x, y] = polar(50, angle);
    dot.setAttribute('cx', x);
    dot.setAttribute('cy', y);
    digits.value = value;
    root.setAttribute('aria-valuenow', value);
  }
  const change = (v) => { const before = value; set(v); if (value !== before) onInput(value); };

  const fromPointer = (e) => {
    const r = root.getBoundingClientRect();
    const a = Math.atan2(e.clientX - (r.left + r.width / 2), -(e.clientY - (r.top + r.height / 2))) * 180 / Math.PI;
    return min + (Math.max(-135, Math.min(135, a)) + 135) / 270 * (max - min);
  };
  root.addEventListener('pointerdown', (e) => { root.setPointerCapture(e.pointerId); root.focus(); change(fromPointer(e)); });
  root.addEventListener('pointermove', (e) => {
    if (!root.hasPointerCapture(e.pointerId)) return;
    const v = fromPointer(e);
    if (Math.abs(v - value) < (max - min) * 0.6) change(v); // abaikan lompatan lewat celah bawah knob
  });
  root.addEventListener('keydown', (e) => {
    const step = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 100, PageDown: -100 }[e.key];
    if (step) change(value + step * (e.shiftKey && Math.abs(step) === 1 ? 50 : 1));
    else if (e.key === 'Home') change(min);
    else if (e.key === 'End') change(max);
    else return;
    e.preventDefault();
  });
  return { set };
}
