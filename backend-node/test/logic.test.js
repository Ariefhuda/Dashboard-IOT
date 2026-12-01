// Jalankan: npm test
const test = require('node:test');
const assert = require('node:assert');
const { isFire, decideLed, parseConfig } = require('../logic');

test('api saat nilai naik di atas ambang', () => {
  assert.equal(isFire(2000, 500), true);
  assert.equal(isFire(80, 500), false);
  assert.equal(isFire(500, 500), false); // tepat di ambang belum dianggap api
});

test('mode otomatis mengikuti deteksi api, mode manual mengikuti perintah', () => {
  const auto = { mode: 'auto', threshold: 500 };
  assert.equal(decideLed(2000, auto, false), true);
  assert.equal(decideLed(80, auto, true), false);
  const manual = { ...auto, mode: 'manual' };
  assert.equal(decideLed(2000, manual, false), false);
  assert.equal(decideLed(80, manual, true), true);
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
