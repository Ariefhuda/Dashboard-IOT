// Panel kontrol dashboard. Data diambil dari api.php (PHP) yang meneruskan ke backend Node.js.
import { ROOMS, roomById } from './rooms.js';
import { createRing, createKnob } from './widgets.js';

const $ = (id) => document.getElementById(id);
const fmtTime = (t) => new Date(t).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

let s = null;            // state terakhir dari server
let room = 'dapur';      // ruangan tempat ESP32 dipasang
let view = null;         // model 3D (null jika WebGL tidak tersedia)
let placing = false;     // mode "Pilih di peta"
let thTouched = false;   // ambang sudah diubah tapi belum diterapkan
let pendingApply = null; // ambang yang menunggu konfirmasi ESP32
let pendingLed = null;   // true/false menunggu konfirmasi ESP32
let ledTimer = null;

async function api(action, body) {
  const res = await fetch('api.php?action=' + action, body ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  } : {});
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'HTTP ' + res.status);
  return data;
}

function msg(id, text, kind = '') {
  $(id).textContent = text;
  $(id).dataset.kind = kind;
}

function log(text, kind = '') {
  const li = document.createElement('li');
  li.className = kind;
  li.innerHTML = `<time>${fmtTime(Date.now())}</time><span></span>`;
  li.querySelector('span').textContent = text;
  $('log').prepend(li);
  while ($('log').children.length > 6) $('log').lastChild.remove();
  $('logEmpty').hidden = true;
}

const ring = createRing($('ring'));
const onThresholdEdit = () => { thTouched = true; drawGauges(); msg('applyMsg', ''); };
const knob = createKnob($('knob'), { onInput: (v) => { $('th').value = v; onThresholdEdit(); } });
const isDirty = () => s && +$('th').value !== s.desired.threshold;

function drawGauges() {
  const th = +$('th').value;
  knob.set(th);
  const burning = !!(s?.online && s?.fire);
  ring({ value: s?.sensor ?? null, threshold: th, fire: burning, stale: !!s && !s.online });
  $('gauge').className = 'gauge' + (s?.online ? (burning ? ' fire' : ' ok') : '');
  $('apply').disabled = !isDirty();
}

function render(n) {
  const prev = s;
  s = n;
  const roomName = roomById(room).name;
  const burning = n.online && n.fire;

  // Koneksi
  $('conn').dataset.state = n.online ? 'on' : 'off';
  $('conn').textContent = n.online ? 'ESP32 terhubung' : 'ESP32 terputus';

  // Nilai sensor saat ini
  $('value').textContent = n.sensor ?? '----';
  const stale = !n.online && n.sensor != null;
  $('valueCard').classList.toggle('stale', stale);
  $('staleTag').hidden = !stale;
  $('readAt').textContent = n.updatedAt ? `Dibaca pukul ${fmtTime(n.updatedAt)}` : 'Belum ada pembacaan';
  $('fireState').textContent = n.sensor == null ? 'Menunggu data dari ESP32'
    : !n.online ? 'Koneksi putus, status api belum bisa dipastikan'
    : burning ? `Ada api di ${roomName}` : 'Aman, tidak ada api';
  $('fireState').dataset.fire = burning;

  // Gerakan dari WiFi CSI
  const m = n.motion;
  $('motionState').textContent = !m ? 'Menunggu data CSI dari ESP32'
    : !n.online ? 'Koneksi putus'
    : m.pps < 5 ? 'Paket WiFi terlalu sedikit untuk diukur'
    : m.calib > 0 ? `Kalibrasi, jangan bergerak di dekat ESP32 (${m.calib} detik lagi)`
    : m.motion ? 'Ada gerakan di dekat ESP32' : 'Tidak ada gerakan';
  $('motionState').dataset.fire = n.online && !!m?.motion;
  $('motionMeta').textContent = m ? `Skor ${m.score} (dasar ${m.base}), ${m.pps} paket/detik` : '';

  // Ambang sensor
  if (!thTouched) $('th').value = n.desired.threshold;
  drawGauges();
  if (pendingApply !== null && n.applied?.threshold === pendingApply) {
    pendingApply = null;
    msg('applyMsg', `Diterima ESP32 pukul ${fmtTime(Date.now())}`, 'ok');
  }

  // Mode dan LED
  document.querySelector(`input[name=mode][value=${n.desired.mode}]`).checked = true;
  const manual = n.desired.mode === 'manual';
  $('ledSwitch').disabled = !manual;
  $('ledSwitch').setAttribute('aria-checked', n.led);
  $('modeNote').textContent = manual
    ? 'LED hanya berubah kalau saklar diputar.'
    : 'LED nyala sendiri begitu nilai naik di atas ambang. Pilih Manual untuk memakai saklar.';
  $('ledActual').textContent = n.led ? 'menyala' : 'mati';
  $('ledActual').dataset.on = n.led;
  if (pendingLed !== null && n.led === pendingLed) {
    clearTimeout(ledTimer);
    msg('ledMsg', 'Dikonfirmasi ESP32', 'ok');
    pendingLed = null;
  }

  // Peringatan di atas model 3D
  $('alert').hidden = !burning;
  $('alertText').textContent = `Ada api di ${roomName}`;
  document.title = burning ? '(!) Ada api · Pantau Api Rumah' : 'Pantau Api Rumah';

  if (prev) {
    const wasBurning = prev.online && prev.fire;
    if (burning && !wasBurning) { log(`Api terdeteksi di ${roomName} (${n.sensor} ADC)`, 'fire'); view?.focusRoom(room); }
    if (wasBurning && n.online && !n.fire) log('Api sudah padam');
    if (n.led !== prev.led) log(n.led ? 'LED menyala' : 'LED mati');
    if (n.online !== prev.online) log(n.online ? 'ESP32 tersambung' : 'ESP32 terputus', n.online ? '' : 'fire');
  }
  view?.update(n);
}

async function refresh() {
  try {
    render(await api('state'));
  } catch {
    $('conn').dataset.state = 'off';
    $('conn').textContent = 'Server Node.js tidak menjawab';
    if (s) { s = { ...s, online: false }; $('staleTag').hidden = s.sensor == null; $('valueCard').classList.add('stale'); view?.update(s); }
  }
}

// ---------- Ambang ----------
$('th').addEventListener('input', onThresholdEdit);
$('apply').addEventListener('click', async () => {
  const want = +$('th').value;
  $('apply').disabled = true;
  msg('applyMsg', 'Mengirim…');
  try {
    await api('config', { threshold: want });
    pendingApply = want;
    thTouched = false;
    msg('applyMsg', 'Terkirim, menunggu ESP32…');
    setTimeout(() => {
      if (pendingApply === want) msg('applyMsg', 'ESP32 belum menerima. Pengaturan tersimpan dan dipakai begitu ESP32 tersambung.', 'warn');
    }, 8000);
    refresh();
  } catch (e) {
    msg('applyMsg', 'Gagal: ' + e.message, 'warn');
    $('apply').disabled = false;
  }
});

// ---------- Mode & LED ----------
document.querySelectorAll('input[name=mode]').forEach((r) => r.addEventListener('change', async () => {
  try { await api('config', { mode: r.value }); log(`Mode LED: ${r.value === 'auto' ? 'Otomatis' : 'Manual'}`); msg('ledMsg', ''); }
  catch (e) { msg('ledMsg', 'Gagal mengganti mode: ' + e.message, 'warn'); }
  refresh();
}));
$('ledSwitch').addEventListener('click', async () => {
  const on = !s?.led;
  try {
    await api('led', { on });
    pendingLed = on;
    msg('ledMsg', 'Menunggu ESP32…');
    clearTimeout(ledTimer);
    ledTimer = setTimeout(() => { if (pendingLed === on) msg('ledMsg', 'ESP32 belum membalas. Cek koneksinya.', 'warn'); }, 5000);
    refresh();
  } catch (e) { msg('ledMsg', 'Gagal: ' + e.message, 'warn'); }
});

// ---------- Lokasi ESP32 ----------
ROOMS.forEach((r) => $('roomSelect').add(new Option(r.name, r.id)));
function setPlacing(on) {
  placing = on;
  $('stage').classList.toggle('placing', on);
  $('placeBtn').setAttribute('aria-pressed', on);
  $('placeBtn').textContent = on ? 'Batal' : 'Pilih di peta';
  $('placeHint').hidden = !on;
}
async function moveTo(id) {
  room = id;
  $('roomSelect').value = id;
  setPlacing(false);
  view?.setRoom(id);
  view?.focusRoom(id);
  log(`ESP32 dipindah ke ${roomById(id).name}`);
  if (s) render(s);
  try { await api('location', { room: id }); } catch (e) { log('Lokasi gagal disimpan: ' + e.message, 'fire'); }
}
$('roomSelect').addEventListener('change', () => moveTo($('roomSelect').value));
$('placeBtn').addEventListener('click', () => setPlacing(!placing));
addEventListener('keydown', (e) => { if (e.key === 'Escape' && placing) setPlacing(false); });
$('alertFocus').addEventListener('click', () => view?.focusRoom(room));
$('resetView').addEventListener('click', () => view?.reset());
$('zoomRig').addEventListener('click', () => view?.focusRig());

// ---------- Mulai ----------
try { room = (await api('location')).room; } catch { /* pakai default */ }
$('roomSelect').value = room;
drawGauges();
refresh();
setInterval(refresh, 1000);

try {
  const { createScene } = await import('./scene.js');
  view = createScene({
    stage: $('stage'), layer: $('labels'), leaders: $('leaders'),
    isPlacing: () => placing,
    onPickRoom: (id, focusOnly) => (focusOnly ? view.focusRoom(id) : moveTo(id)),
  });
  view.setRoom(room);
  if (s) view.update(s);
} catch (e) {
  console.error(e);
  $('stageError').hidden = false;
}
