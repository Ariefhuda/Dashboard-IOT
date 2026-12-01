// ESP32 + sensor api + LED alarm lewat MQTT
// Library: PubSubClient (Nick O'Leary) -> install lewat Library Manager

// ===================== PENGATURAN (ubah di sini saja) =====================
const char* WIFI_SSID = "Maulana Arief Ibrahim";   // nama WiFi / hotspot (harus 2.4 GHz)
const char* WIFI_PASS = "Arief2006";
const char* MQTT_HOST = "172.20.10.4";         // IP laptop (Mosquitto lokal). Pakai "broker.hivemq.com" untuk broker publik
const int   MQTT_PORT = 1883;
#define PREFIX "tubesiot/kel1"                 // HARUS sama dengan TOPIC_PREFIX di backend Node.js
const int   PIN_FLAME = 36;                    // A0 sensor api di SVP (GPIO36), hasil cek_pin. Pin ADC1 saja (32-39)
const int   PIN_LED   = 2;                     // LED biru bawaan board (bisa juga LED luar + resistor 220 ohm)
const unsigned long INTERVAL_MS = 1000;        // jeda kirim nilai sensor
// ==========================================================================

#include <WiFi.h>
#include <PubSubClient.h>
#include "esp_wifi.h"
#include "ping/ping_sock.h"

const char* T_SENSOR       = PREFIX "/sensor";        // ESP -> nilai ADC
const char* T_LED_STATE    = PREFIX "/led/state";     // ESP -> status LED aktual
const char* T_CONFIG_STATE = PREFIX "/config/state";  // ESP -> pengaturan yang sudah diterapkan
const char* T_THRESHOLD    = PREFIX "/threshold";     // dashboard -> ESP
const char* T_MODE         = PREFIX "/mode";          // dashboard -> ESP: auto | manual
const char* T_LED          = PREFIX "/led";           // dashboard -> ESP: 1 | 0 (mode manual)
const char* T_MOTION       = PREFIX "/motion";        // ESP -> gerakan dari WiFi CSI (JSON)

int  threshold     = 3200;
bool autoMode      = true;
bool ledCommand    = false;  // perintah LED dari dashboard (mode manual)
bool ledOn         = true;
int  lastValue     = 0;

// ===================== WiFi sensing (CSI), ide dari RuView =====================
// Orang yang bergerak di dekat ESP32 mengubah pantulan sinyal WiFi dari router/hotspot.
// ESP32 mengukur amplitudo tiap paket dari router; makin acak amplitudonya, makin besar skornya.
const int   CALIB_S       = 30;    // detik pertama setelah nyala: ruangan diam untuk mengukur skor dasar
const float MOTION_FACTOR = 2.5;   // gerakan = skor lebih dari 2.5x skor dasar
uint8_t apMac[6];
portMUX_TYPE csiMux = portMUX_INITIALIZER_UNLOCKED;
float csiSum = 0, csiSumSq = 0;    // jumlah amplitudo rata-rata per paket, direset tiap detik
uint32_t csiCount = 0;
float baseSum = 0;
int   baseN = 0;
// ==========================================================================

WiFiClient net;
PubSubClient mqtt(net);

// Logika sama dengan backend-node/logic.js
// Tanpa api nilainya rendah (~80); kena cahaya/inframerah api nilainya naik
bool isFire(int v) { return v > threshold; }

void applyLed(bool forceReport = false) {
  bool want = autoMode ? isFire(lastValue) : ledCommand;
  if (want != ledOn || forceReport) {
    ledOn = want;
    digitalWrite(PIN_LED, ledOn ? HIGH : LOW);
    mqtt.publish(T_LED_STATE, ledOn ? "1" : "0", true);  // laporkan status LED yang sebenarnya
  }
}

void reportConfig() {
  char buf[96];
  snprintf(buf, sizeof buf, "{\"threshold\":%d,\"mode\":\"%s\"}", threshold, autoMode ? "auto" : "manual");
  mqtt.publish(T_CONFIG_STATE, buf, true);  // dashboard memakai ini sebagai konfirmasi "Terapkan"
}

void onMessage(char* topic, byte* payload, unsigned int len) {
  String msg;
  for (unsigned int i = 0; i < len; i++) msg += (char)payload[i];

  if (strcmp(topic, T_THRESHOLD) == 0) {
    threshold = constrain(msg.toInt(), 0, 4095);
    reportConfig();
  } else if (strcmp(topic, T_MODE) == 0) {
    bool a = (msg == "auto");
    if (!a && autoMode) ledCommand = ledOn;  // pindah ke manual: LED tetap seperti sekarang
    autoMode = a;
    reportConfig();
  } else if (strcmp(topic, T_LED) == 0) {
    ledCommand = (msg == "1");
  }
  applyLed();
}

void onCsi(void*, wifi_csi_info_t* info) {
  if (memcmp(info->mac, apMac, 6) != 0 || info->len < 2) return;  // hanya paket dari router/hotspot
  int n = info->len / 2;                                            // tiap subcarrier: 2 byte (imajiner, real)
  float amp = 0;
  for (int i = 0; i < n; i++) {
    int im = info->buf[2 * i], re = info->buf[2 * i + 1];
    amp += sqrtf(re * re + im * im);
  }
  amp /= n;
  portENTER_CRITICAL(&csiMux);
  csiSum += amp; csiSumSq += amp * amp; csiCount++;
  portEXIT_CRITICAL(&csiMux);
}

void setupCsi() {
  memcpy(apMac, WiFi.BSSID(), 6);
  wifi_csi_config_t cfg = {};
  cfg.lltf_en = true;
  cfg.htltf_en = true;
  cfg.stbc_htltf2_en = true;
  cfg.ltf_merge_en = true;
  cfg.channel_filter_en = true;
  esp_wifi_set_csi_config(&cfg);
  esp_wifi_set_csi_rx_cb(onCsi, nullptr);
  esp_wifi_set_csi(true);

  // ping router 20x per detik supaya ada paket balasan yang bisa diukur
  esp_ping_config_t pc = ESP_PING_DEFAULT_CONFIG();
  pc.target_addr.type = IPADDR_TYPE_V4;
  pc.target_addr.u_addr.ip4.addr = (uint32_t)WiFi.gatewayIP();
  pc.count = ESP_PING_COUNT_INFINITE;
  pc.interval_ms = 50;
  esp_ping_callbacks_t cbs = {};
  esp_ping_handle_t ping;
  if (esp_ping_new_session(&pc, &cbs, &ping) == ESP_OK) esp_ping_start(ping);
}

void reportMotion() {
  portENTER_CRITICAL(&csiMux);
  float sum = csiSum, sumSq = csiSumSq;
  uint32_t n = csiCount;
  csiSum = csiSumSq = 0; csiCount = 0;
  portEXIT_CRITICAL(&csiMux);

  float score = 0;
  bool motion = false;
  if (n >= 5) {                                   // kurang dari 5 paket: tidak cukup untuk diukur
    float mean = sum / n;
    score = sqrtf(fmaxf(sumSq / n - mean * mean, 0));  // simpangan baku amplitudo dalam 1 detik
    if (baseN < CALIB_S) { baseSum += score; baseN++; }
    else motion = score > (baseSum / baseN) * MOTION_FACTOR;
  }
  char buf[112];
  snprintf(buf, sizeof buf, "{\"score\":%.2f,\"base\":%.2f,\"pps\":%u,\"motion\":%s,\"calib\":%d}",
           score, baseN ? baseSum / baseN : 0, (unsigned)n, motion ? "true" : "false", CALIB_S - baseN);
  mqtt.publish(T_MOTION, buf);
}

void connectAll() {
  while (WiFi.status() != WL_CONNECTED) {
    Serial.println("Menghubungkan WiFi...");
    delay(1000);
  }
  String clientId = "esp32-" + String((uint32_t)ESP.getEfuseMac(), HEX);
  while (!mqtt.connect(clientId.c_str())) {
    Serial.println("Gagal konek MQTT, coba lagi...");
    delay(2000);
  }
  // pengaturan dikirim retained, jadi langsung diterima begitu subscribe
  mqtt.subscribe(T_THRESHOLD);
  mqtt.subscribe(T_MODE);
  mqtt.subscribe(T_LED);
  reportConfig();
  applyLed(true);
  Serial.println("MQTT terhubung");
}

void setup() {
  Serial.begin(115200);
  pinMode(PIN_LED, OUTPUT);
  analogReadResolution(12);  // 0..4095
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(onMessage);
  connectAll();
  setupCsi();
}

void loop() {
  if (!mqtt.connected()) connectAll();
  mqtt.loop();

  static unsigned long last = 0;
  if (millis() - last >= INTERVAL_MS) {
    last = millis();
    lastValue = analogRead(PIN_FLAME);
    applyLed();
    mqtt.publish(T_SENSOR, String(lastValue).c_str());
    reportMotion();
    Serial.printf("sensor=%d ambang=%d mode=%s api=%d led=%d\n",
                  lastValue, threshold, autoMode ? "auto" : "manual", isFire(lastValue), ledOn);
  }
}
