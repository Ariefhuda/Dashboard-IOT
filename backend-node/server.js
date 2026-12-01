// Backend Node.js: jembatan antara MQTT (ESP32) dan HTTP API (dipanggil oleh api.php)
const http = require('http');
const mqtt = require('mqtt');
const { MODES, isAdc, isFire, parseConfig } = require('./logic');

const BROKER = process.env.MQTT_URL || 'mqtt://broker.hivemq.com';
const P = process.env.TOPIC_PREFIX || 'tubesiot/kel1'; // harus sama dengan PREFIX di ESP32
const PORT = Number(process.env.PORT) || 3000;
const T = {
  sensor: `${P}/sensor`,             // ESP32 -> nilai ADC
  ledState: `${P}/led/state`,        // ESP32 -> status LED aktual (retained)
  configState: `${P}/config/state`,  // ESP32 -> pengaturan yang sudah diterapkan (retained, JSON)
  threshold: `${P}/threshold`,       // dashboard -> ESP32 (retained)
  mode: `${P}/mode`,                 // dashboard -> ESP32 (retained): auto | manual
  led: `${P}/led`,                   // dashboard -> ESP32: 1 | 0 (hanya dipakai di mode manual)
  motion: `${P}/motion`,             // ESP32 -> gerakan dari WiFi CSI (JSON)
};

// Pengaturan yang diminta dashboard. Disimpan retained di broker, jadi tetap ada walau Node restart.
const desired = { threshold: 3200, mode: 'auto' };
// Laporan dari ESP32 (tanpa database, cukup di memori)
const device = { sensor: null, led: false, updatedAt: null, config: null, motion: null };

const client = mqtt.connect(BROKER);
client.on('connect', () => {
  console.log('MQTT terhubung ke', BROKER);
  client.subscribe(Object.values(T).filter((t) => t !== T.led));
});
client.on('error', (err) => console.error('MQTT error:', err.message));
client.on('message', (topic, buf) => {
  const msg = buf.toString();
  if (topic === T.sensor) {
    const v = Number(msg);
    if (isAdc(v)) { device.sensor = v; device.updatedAt = Date.now(); }
  } else if (topic === T.ledState) {
    device.led = msg === '1';
  } else if (topic === T.configState) {
    try { device.config = JSON.parse(msg); } catch { /* abaikan pesan rusak */ }
  } else if (topic === T.motion) {
    try { device.motion = JSON.parse(msg); } catch { /* abaikan pesan rusak */ }
  } else if (topic === T.threshold && isAdc(Number(msg))) {
    desired.threshold = Number(msg);
  } else if (topic === T.mode && MODES.includes(msg)) {
    desired.mode = msg;
  }
});

function publicState() {
  const cfg = device.config || desired; // status api dihitung dengan pengaturan yang benar-benar dipakai ESP32
  return {
    desired, sensor: device.sensor, led: device.led,
    fire: device.sensor !== null && isFire(device.sensor, cfg.threshold),
    online: device.updatedAt !== null && Date.now() - device.updatedAt < 5000,
    updatedAt: device.updatedAt, applied: device.config, motion: device.motion,
  };
}

function readJson(req) {
  return new Promise((resolve) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      try { resolve(JSON.parse(body || '{}')); } catch { resolve(null); }
    });
  });
}

function send(res, code, data) {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
}

http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/state') return send(res, 200, publicState());

  if (req.method === 'POST' && req.url === '/config') {
    const { patch, error } = parseConfig(await readJson(req));
    if (error) return send(res, 400, { error });
    for (const [key, value] of Object.entries(patch)) {
      client.publish(T[key], String(value), { retain: true }); // retained: ESP32 dapat nilai ini walau baru tersambung
      desired[key] = value;
    }
    return send(res, 200, { ok: true, desired });
  }

  if (req.method === 'POST' && req.url === '/led') {
    const body = await readJson(req);
    if (!body || typeof body.on !== 'boolean') return send(res, 400, { error: 'on harus true/false' });
    if (desired.mode !== 'manual') return send(res, 409, { error: 'LED hanya bisa dikendalikan dalam mode Manual' });
    client.publish(T.led, body.on ? '1' : '0');
    return send(res, 200, { ok: true });
  }

  send(res, 404, { error: 'not found' });
}).listen(PORT, () => console.log(`Backend jalan di http://localhost:${PORT}`));
