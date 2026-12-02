# Dashboard IoT: Pantau Api Rumah

Tugas besar IoT kelompok 1. ESP32 membaca sensor api, mengirim nilainya lewat MQTT, lalu dashboard web menampilkannya di denah rumah 3D. Dari dashboard kita bisa mengatur ambang sensor dan menyalakan atau mematikan LED alarm.

```
ESP32 + sensor api  <--MQTT-->  Mosquitto (laptop)  <--MQTT-->  Node.js (backend-node)
                                                                    ^ HTTP
Browser  <-->  PHP (dashboard-php: index.php + api.php) ------------+
```

PHP menyajikan halaman dan meneruskan permintaan ke Node.js. Node.js yang bicara dengan ESP32 lewat MQTT. Tidak ada database; nilai terakhir cukup disimpan di memori.

## Isi dashboard

Kartu Nilai Sensor Saat Ini menampilkan angka ADC (0 sampai 4095) di dalam cincin bersegmen, jam pembacaan terakhir, dan status koneksi ESP32. Angkanya diperbarui tiap detik. Kalau ESP32 putus lebih dari 5 detik, angka terakhir tetap tampil dengan tanda "Data terakhir".

Ambang Sensor diatur lewat knob atau slider, lalu dikirim dengan tombol Terapkan. Dashboard baru menulis "Diterima ESP32 pukul ..." setelah ESP32 benar-benar melaporkan ambang baru itu, jadi kita tahu pengaturannya sampai. Api dianggap ada kalau nilai sensor naik di atas ambang. Sensor kami membaca sekitar 80 di ruang terbuka tanpa api, dan angkanya naik saat kena cahaya atau inframerah dari nyala api.

Kendali LED punya dua mode. Di mode Otomatis, ESP32 menyalakan LED sendiri begitu ada api. Di mode Manual, LED hanya ikut saklar putar di dashboard. Status LED yang tampil adalah status yang dilaporkan ESP32, bukan sekadar perintah terakhir yang kita kirim.

Model 3D memperlihatkan denah rumah dengan rangkaian ESP32 melayang di atas ruangan tempat alat dipasang. Ruangan bisa dipilih dari daftar atau dengan klik lantai di peta. Saat ada api, ruangan itu memerah dan muncul api dengan asap. Di laptop, model diputar dengan seret mouse dan diperbesar dengan roda. Di HP, satu jari tetap menggulir halaman, dan dua jari dipakai untuk memutar atau mencubit.

## Menjalankan proyek

Laptop jadi broker MQTT sendiri memakai Mosquitto, jadi proyek ini tetap jalan tanpa internet. Laptop dan ESP32 harus tersambung ke WiFi yang sama. Pakai hotspot HP 2.4 GHz, karena WiFi kampus sering memblokir koneksi antarperangkat.

### Persiapan (sekali saja)

1. Pasang Node.js 18 atau lebih baru, PHP 8, dan Mosquitto dari https://mosquitto.org/download.
2. Buka PowerShell sebagai Administrator, lalu matikan service Mosquitto bawaan (service itu hanya mendengarkan localhost dan akan bentrok di port 1883) dan buka firewall untuk ESP32:

   ```powershell
   net stop mosquitto
   Set-Service mosquitto -StartupType Manual
   New-NetFirewallRule -DisplayName "Mosquitto 1883" -Direction Inbound -Protocol TCP -LocalPort 1883 -Action Allow
   ```

3. Pasang library backend:

   ```powershell
   cd backend-node
   npm install
   npm test      # 3 tes logika deteksi api harus lulus
   ```

### Tiap kali menjalankan

Buka 3 terminal PowerShell (bukan Command Prompt) dari folder proyek ini, urut seperti ini:

```powershell
# terminal 1: broker MQTT
& "C:\Program Files (x86)\Mosquitto\mosquitto.exe" -c lokal.conf -v

# terminal 2: backend
cd backend-node
$env:MQTT_URL = "mqtt://localhost"; npm start

# terminal 3: dashboard
cd dashboard-php
php -S 0.0.0.0:8000
```

Backend berhasil kalau menulis `MQTT terhubung ke mqtt://localhost`. Dashboard ada di http://localhost:8000. Dari HP, buka `http://IP-LAPTOP:8000`.

Setelah itu:

1. Cek IP laptop dengan `ipconfig`, di bagian adapter Wi-Fi (contoh: `172.20.10.3`). Kalau berbeda dengan `MQTT_HOST` di `.ino`, ganti lalu upload ulang ke ESP32. Hotspot HP bisa memberi IP baru setiap kali laptop tersambung ulang.
2. Nyalakan ESP32. Di jendela Mosquitto muncul `New client connected ... as esp32-...`, dan dashboard menulis "ESP32 terhubung".
3. Lihat nilai sensor saat tidak ada api. Nilainya ikut terang ruangan (sekitar 80 di tempat gelap, bisa sampai 2500 di ruangan terang). Atur ambang sekitar 500 di atas nilai itu, lalu tekan Terapkan.

Jangan tutup ketiga terminal selama demo. Mosquitto tidak menyimpan data ke disk, jadi ambang dan mode kembali ke bawaan (3200, Otomatis) setiap kali Mosquitto dijalankan ulang.

Untuk melihat pesan MQTT yang lewat:

```powershell
& "C:\Program Files (x86)\Mosquitto\mosquitto_sub.exe" -h localhost -t "tubesiot/kel1/#" -v
```

Folder `dashboard-php` juga bisa ditaruh di `htdocs` XAMPP. Kalau begitu, terminal 3 tidak perlu.

### Pakai broker publik HiveMQ

Kalau tidak mau menjalankan Mosquitto, isi `MQTT_HOST` di `.ino` dengan `"broker.hivemq.com"`, upload ulang, dan jalankan backend dengan `npm start` saja. Laptop dan ESP32 sama-sama butuh internet. Kalau port 1883 diblokir di jaringan kampus, jalankan backend lewat WebSocket: `$env:MQTT_URL = "wss://broker.hivemq.com:8884/mqtt"; npm start`.

## Menyiapkan ESP32

1. Isi `WIFI_SSID` dan `WIFI_PASS` di bagian PENGATURAN `esp32/esp32_flame/esp32_flame.ino`. Hotspot HP harus 2.4 GHz.
2. Buka `esp32/esp32_flame/esp32_flame.ino` di Arduino IDE, pilih board ESP32 Dev Module, dan pasang library PubSubClient dari Library Manager.
3. Isi `MQTT_HOST` dengan IP WiFi laptop (cek lewat `ipconfig`), atau `"broker.hivemq.com"` kalau memakai HiveMQ.
4. Upload. Di Serial Monitor (115200) akan muncul baris `sensor=... ambang=... mode=... api=... led=...` tiap detik.

Rangkaian kami memakai shield ekspansi ESP32, jadi tiap pin punya baris S, V, dan G sendiri:

| Modul sensor api | Shield ESP32 |
|---|---|
| A0 | S di kolom SVP (GPIO36) |
| + | V di kolom yang sama |
| G | G di kolom yang sama |

LED alarm memakai LED biru bawaan board di GPIO2, jadi tidak perlu LED tambahan. Kalau mau LED luar, sambungkan GPIO2 ke resistor 220 ohm, lalu ke kaki panjang LED, dan kaki pendeknya ke GND.

Sensor harus dipasang di pin ADC1 (GPIO32 sampai 39). Pin ADC2 tidak bisa membaca analog selama WiFi aktif.

`PREFIX` di file `.ino` harus sama dengan `TOPIC_PREFIX` di backend (bawaannya `tubesiot/kel1`). Ganti kalau ada kelompok lain yang memakai broker yang sama.

### Topik MQTT

| Topik (`tubesiot/kel1/...`) | Arah | Isi |
|---|---|---|
| `sensor` | ESP32 ke server | nilai 0-4095 |
| `led/state` | ESP32 ke server | status LED `1`/`0` (retained) |
| `config/state` | ESP32 ke server | pengaturan yang sedang dipakai, JSON (retained) |
| `threshold` | server ke ESP32 | 0-4095 (retained) |
| `mode` | server ke ESP32 | `auto` atau `manual` (retained) |
| `led` | server ke ESP32 | `1`/`0`, hanya dipakai di mode Manual |

Pengaturan dikirim sebagai pesan retained, jadi ESP32 yang baru menyala langsung mendapat ambang dan mode terakhir.

## Eksperimen: deteksi gerakan lewat WiFi

Orang yang bergerak mengubah pantulan sinyal WiFi. ESP32 membaca CSI (Channel State Information) dari paket yang dikirim router atau hotspot, jadi tidak perlu sensor tambahan.

- ESP32 mem-ping router 20 kali per detik supaya ada paket balasan untuk diukur.
- Tiap detik ESP32 menghitung simpangan baku amplitudo sinyal. Itu skor gerakannya.
- Selama 30 detik pertama setelah menyala, ESP32 mengukur skor dasar. Jangan bergerak di dekat ESP32 selama itu.
- Setelah itu, skor di atas 2.5 kali skor dasar dianggap ada gerakan. Angka ini bisa diubah di `MOTION_FACTOR` pada `.ino`.
- Hasilnya dikirim ke topik `motion` dan tampil di kartu Gerakan (sinyal WiFi) di dashboard.

Ini versi paling sederhana dengan satu ESP32 dan satu router. Hasilnya bisa terganggu kipas angin, orang di ruangan sebelah, atau hotspot yang ikut berpindah. Kalau kartu menulis "Paket WiFi terlalu sedikit", router tidak membalas ping, atau membalas dengan kecepatan 802.11b yang tidak menghasilkan CSI.

## Pembagian tugas

| Bagian | File | Yang ditunjukkan saat presentasi |
|---|---|---|
| Frontend | `dashboard-php/index.php`, `app.js` (panel, polling tiap detik), `widgets.js` (cincin dan knob), `scene.js` (model 3D Three.js), `rooms.js` (denah), `style.css`, `api.php` (proxy ke Node dan penyimpanan lokasi) | Dekatkan korek api ke sensor. Angka naik di atas ambang, ruangan di denah memerah dan muncul api. Lalu klik Lihat rangkaian dan Kembalikan sudut pandang. |
| Backend | `backend-node/server.js` (MQTT ke HTTP), `logic.js` (aturan api dan LED), `test/logic.test.js` | Jalankan `npm test` sampai 3 tes lulus. Buka `http://localhost:3000/state` dan tunjukkan JSON-nya berubah mengikuti sensor. |
| IoT | `esp32/esp32_flame/esp32_flame.ino` | Dekatkan korek api: angka di dashboard naik dan LED di board menyala (mode Otomatis). Pindah ke Manual, putar saklar ke 0: LED di board mati dan dashboard menulis "Dikonfirmasi ESP32". |
