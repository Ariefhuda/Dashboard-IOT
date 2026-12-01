// Jalankan: npm test
const test = require('node:test');
const assert = require('node:assert');
const { isFire, decideLed, parseConfig } = require('../logic');

test('api saat nilai turun di bawah ambang', () => {
  assert.equal(isFire(900, 2000), true);
  assert.equal(isFire(3500, 2000), false);
  assert.equal(isFire(2000, 2000), false); // tepat di ambang belum dianggap api
});

test('mode otomatis mengikuti deteksi api, mode manual mengikuti perintah', () => {
  const auto = { mode: 'auto', threshold: 2000 };
  assert.equal(decideLed(900, auto, false), true);
  assert.equal(decideLed(3500, auto, true), false);
  const manual = { ...auto, mode: 'manual' };
  assert.equal(decideLed(900, manual, false), false);
  assert.equal(decideLed(3500, manual, true), true);
});

test('validasi pengaturan dari dashboard', () => {
  assert.deepEqual(parseConfig({ threshold: 1500, mode: 'auto' }).patch, { threshold: 1500, mode: 'auto' });
  assert.ok(parseConfig({ threshold: 5000 }).error);
  assert.ok(parseConfig({ threshold: 12.5 }).error);
  assert.ok(parseConfig({ mode: 'turbo' }).error);
  assert.ok(parseConfig({ direction: 'above' }).error); // arah deteksi sudah tidak bisa diubah
  assert.ok(parseConfig({}).error);
  assert.ok(parseConfig(null).error);
});
