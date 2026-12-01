// Logika deteksi api. HARUS sama dengan firmware ESP32 (esp32_flame.ino): ubah keduanya bersamaan.
const ADC_MAX = 4095;
const MODES = ['auto', 'manual'];

const isAdc = (v) => Number.isInteger(v) && v >= 0 && v <= ADC_MAX;
// Sensor api: tanpa api nilainya rendah (~80), kena cahaya/inframerah api nilainya naik
const isFire = (value, threshold) => value > threshold;
// Mode otomatis: LED = ada api. Mode manual: LED = perintah dari dashboard.
const decideLed = (value, cfg, ledCommand) => (cfg.mode === 'auto' ? isFire(value, cfg.threshold) : ledCommand);

// Validasi pengaturan dari dashboard; hanya kunci yang dikirim yang diubah
function parseConfig(body) {
  if (!body || typeof body !== 'object') return { error: 'Body harus JSON' };
  const patch = {};
  if ('threshold' in body) {
    if (!isAdc(body.threshold)) return { error: 'threshold harus bilangan bulat 0-4095' };
    patch.threshold = body.threshold;
  }
  if ('mode' in body) {
    if (!MODES.includes(body.mode)) return { error: "mode harus 'auto' atau 'manual'" };
    patch.mode = body.mode;
  }
  if (!Object.keys(patch).length) return { error: 'Tidak ada pengaturan yang dikirim' };
  return { patch };
}

module.exports = { ADC_MAX, MODES, isAdc, isFire, decideLed, parseConfig };
