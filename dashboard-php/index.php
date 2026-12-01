<?php $judul = 'Pantau Api Rumah'; ?>
<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title><?= htmlspecialchars($judul) ?></title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600;700&family=IBM+Plex+Serif:ital@1&family=Share+Tech+Mono&display=swap" rel="stylesheet">
<link rel="stylesheet" href="style.css">
<script type="importmap">
{ "imports": {
    "three": "./vendor/three/build/three.module.js",
    "three/addons/": "./vendor/three/examples/jsm/"
} }
</script>
</head>
<body>
<div class="app">
  <main id="stage" class="stage" aria-label="Model 3D rumah dan rangkaian ESP32">
    <div id="labels" class="labels"><svg id="leaders" class="leaders" aria-hidden="true"></svg></div>

    <div id="alert" class="alert" role="alert" hidden>
      <strong id="alertText">Ada api</strong>
      <button id="alertFocus" type="button">Lihat</button>
    </div>
    <p id="placeHint" class="place-hint" hidden>Klik lantai ruangan tempat ESP32 dipasang. Esc untuk batal.</p>

    <div class="stage-tools">
      <button id="zoomRig" class="btn quiet" type="button">Lihat rangkaian</button>
      <button id="resetView" class="btn quiet" type="button">Kembalikan sudut pandang</button>
    </div>
    <p id="help" class="help">Seret untuk memutar, gulir untuk memperbesar</p>
    <p id="stageError" class="stage-error" hidden>Model 3D tidak bisa dimuat di browser ini. Panel kontrol tetap berfungsi.</p>
  </main>

  <aside class="panel">
    <header class="head">
      <h1><?= htmlspecialchars($judul) ?></h1>
      <p id="conn" class="conn" data-state="off">Menghubungkan…</p>
    </header>

    <section id="valueCard" class="card" aria-live="polite">
      <div class="card-head">
        <h2>Nilai Sensor Saat Ini</h2>
        <span id="staleTag" class="tag" hidden>Data terakhir</span>
      </div>
      <div class="gauge-row">
        <div id="gauge" class="gauge">
          <svg id="ring" viewBox="0 0 200 200" aria-hidden="true"></svg>
          <div class="gauge-digits"><span id="value">----</span><small>ADC</small></div>
        </div>
        <div class="gauge-info">
          <p id="fireState" class="fire-state">Menunggu data dari ESP32</p>
          <p id="readAt" class="meta">Belum ada pembacaan</p>
          <p class="legend"><i class="sw lit"></i>nilai sekarang</p>
          <p class="legend"><i class="sw th"></i>ambang</p>
          <p class="legend"><i class="sw zone"></i>dihitung sebagai api</p>
        </div>
      </div>
    </section>

    <section class="card">
      <h2>Gerakan (sinyal WiFi)</h2>
      <p id="motionState" class="fire-state">Menunggu data CSI dari ESP32</p>
      <p id="motionMeta" class="meta"></p>
    </section>

    <section class="card">
      <h2 id="thLabel">Ambang Sensor</h2>
      <div class="knob-area">
        <div id="knob" class="knob" role="slider" tabindex="0" aria-labelledby="thLabel"
             aria-valuemin="0" aria-valuemax="4095" aria-valuenow="2000" aria-describedby="knobHint">
          <svg viewBox="0 0 200 200" aria-hidden="true"></svg>
          <output id="thOut" class="knob-digits">----</output>
        </div>
        <div>
          <input type="range" id="th" min="0" max="4095" step="1" aria-label="Ambang sensor (penggeser)">
          <p id="knobHint" class="meta">Putar knob atau geser. Panah keyboard mengubah 1 angka.</p>
        </div>
      </div>
      <p class="meta">Api terdeteksi saat nilai sensor <strong>naik di atas</strong> ambang. Tanpa api nilainya sekitar 80.</p>
      <div class="apply-row">
        <button id="apply" class="btn primary" type="button" disabled>Terapkan</button>
        <p id="applyMsg" class="msg" role="status"></p>
      </div>
    </section>

    <section class="card">
      <h2>Kendali LED</h2>
      <fieldset class="seg">
        <legend>Mode</legend>
        <label><input type="radio" name="mode" value="auto" checked><span>Otomatis</span></label>
        <label><input type="radio" name="mode" value="manual"><span>Manual</span></label>
      </fieldset>
      <div class="switch-row">
        <button id="ledSwitch" class="rotary" type="button" role="switch" aria-checked="false" aria-label="Saklar LED" disabled>
          <span class="mark off">0</span><span class="mark on">I</span>
          <span class="rotary-cap"></span>
        </button>
        <div>
          <p class="led-actual">LED sekarang: <strong id="ledActual" data-on="false">----</strong></p>
          <p id="modeNote" class="meta">LED nyala sendiri begitu nilai naik di atas ambang.</p>
          <p id="ledMsg" class="msg" role="status"></p>
        </div>
      </div>
    </section>

    <section class="card">
      <h2>Lokasi ESP32</h2>
      <div class="loc">
        <select id="roomSelect" aria-label="Ruangan tempat ESP32 dipasang"></select>
        <button id="placeBtn" class="btn" type="button" aria-pressed="false">Pilih di peta</button>
      </div>
    </section>

    <section class="card">
      <h2>Kejadian terakhir</h2>
      <p id="logEmpty" class="meta">Belum ada kejadian sejak halaman dibuka.</p>
      <ol id="log" class="log"></ol>
    </section>
  </aside>
</div>
<script type="module" src="app.js"></script>
</body>
</html>
