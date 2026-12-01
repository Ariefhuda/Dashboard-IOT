// Model 3D: rumah isometrik + rangkaian ESP32 yang melayang di atas ruangan tempat ia dipasang
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ROOMS, roomById } from './rooms.js';

const INK = 0x2b2721;
const HW = 10, HD = 8, WALL_H = 1.2;     // ukuran rumah (meter)
const W = (x) => x - HW / 2;             // koordinat denah -> dunia 3D
const D = (z) => z - HD / 2;

export function createScene({ stage, layer, leaders, isPlacing, onPickRoom }) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  stage.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xf4efe3);

  // Kamera ortografis dari atas-menyamping (isometrik)
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -50, 100);
  const HOME = { target: new THREE.Vector3(0, 0, 0.3), off: new THREE.Vector3(10, 11, 12), zoom: 1 };
  camera.position.copy(HOME.target).add(HOME.off);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(HOME.target);
  controls.enableDamping = true;
  controls.minZoom = 0.7;
  controls.maxZoom = 9;
  controls.maxPolarAngle = 1.25; // jangan sampai melihat dari bawah lantai
  controls.zoomToCursor = true;

  // Supaya halaman tetap mudah digulir: di layar sentuh satu jari = gulir halaman, dua jari = putar & perbesar.
  // Saat tata letak bertumpuk (layar sempit), roda mouse menggulir halaman; Ctrl + roda untuk memperbesar.
  controls.touches = { ONE: null, TWO: THREE.TOUCH.DOLLY_ROTATE };
  renderer.domElement.style.touchAction = 'pan-y';
  const stacked = matchMedia('(max-width: 900px)');
  const coarse = matchMedia('(pointer: coarse)').matches;
  const help = stage.querySelector('#help');
  const helpText = () => coarse
    ? 'Dua jari untuk memutar dan mencubit. Satu jari menggulir halaman.'
    : stacked.matches ? 'Seret untuk memutar, Ctrl + gulir untuk memperbesar' : 'Seret untuk memutar, gulir untuk memperbesar';
  if (help) help.textContent = helpText();
  stacked.addEventListener('change', () => { if (help) help.textContent = helpText(); });
  let nudgeTimer = null;
  stage.addEventListener('wheel', (e) => {
    if (!stacked.matches || e.ctrlKey) return;
    e.stopPropagation(); // jangan sampai ke OrbitControls; biarkan browser menggulir halaman
    if (help) {
      help.classList.add('nudge');
      clearTimeout(nudgeTimer);
      nudgeTimer = setTimeout(() => help.classList.remove('nudge'), 1500);
    }
  }, { capture: true });

  scene.add(new THREE.HemisphereLight(0xffffff, 0xcfc5ad, 2.2));
  const sun = new THREE.DirectionalLight(0xfff8ec, 1.6);
  sun.position.set(-5, 14, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 40 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0004;
  sun.shadow.radius = 4;
  scene.add(sun);

  // ---------- Pembuat bentuk dengan garis tepi tinta ----------
  const mats = new Map();
  const mat = (color) => {
    if (!mats.has(color)) mats.set(color, new THREE.MeshLambertMaterial({ color }));
    return mats.get(color);
  };
  const edgeMat = new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: 0.55 });
  function mesh(geo, color, { parent = scene, outline = true, cast = true, material } = {}) {
    const m = new THREE.Mesh(geo, material || mat(color));
    m.castShadow = cast;
    m.receiveShadow = true;
    if (outline) m.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), edgeMat));
    parent.add(m);
    return m;
  }
  // kotak: (x, z) titik tengah, y alas, dalam satuan parent
  function box(w, h, d, color, x, y, z, opt) {
    const m = mesh(new THREE.BoxGeometry(w, h, d), color, opt);
    m.position.set(x, y + h / 2, z);
    return m;
  }
  const hbox = (w, h, d, color, x, y, z, opt) => box(w, h, d, color, W(x), y, D(z), opt); // koordinat denah
  function cyl(r, len, color, pos, axis = 'y', opt = {}) {
    const m = mesh(new THREE.CylinderGeometry(r, r, len, opt.seg || 20), color, opt);
    m.position.copy(pos);
    if (axis === 'x') m.rotation.z = Math.PI / 2;
    if (axis === 'z') m.rotation.x = Math.PI / 2;
    return m;
  }

  // ---------- Rumah ----------
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.ShadowMaterial({ color: 0x3a3020, opacity: 0.14 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.12;
  ground.receiveShadow = true;
  scene.add(ground);
  hbox(10.6, 0.12, 8.6, 0xe4dccb, 5, -0.12, 4);

  const floors = ROOMS.map((r) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(r.w, r.d), new THREE.MeshLambertMaterial({ color: r.floor }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(W(r.x + r.w / 2), 0.002, D(r.z + r.d / 2));
    m.receiveShadow = true;
    m.userData.room = r;
    scene.add(m);
    return m;
  });

  // Dinding [x1, z1, x2, z2]; celah = pintu. Dibuat rendah supaya isi rumah terlihat.
  const WALLS = [
    [0, 0, 2.5, 0], [3.5, 0, 10, 0], [0, 8, 10, 8], [0, 0, 0, 8], [10, 0, 10, 8],
    [0, 4.5, 1.5, 4.5], [2.5, 4.5, 5, 4.5], [5.8, 4.5, 7.5, 4.5], [8.5, 4.5, 10, 4.5],
    [6, 0, 6, 1.5], [6, 3.5, 6, 4.5], [4.5, 4.5, 4.5, 8], [6.5, 4.5, 6.5, 8],
  ];
  for (const [x1, z1, x2, z2] of WALLS) {
    const horizontal = z1 === z2; // dinding vertikal dipanjangkan supaya menutup sudut
    hbox(horizontal ? x2 - x1 : 0.15, WALL_H, horizontal ? 0.15 : z2 - z1 + 0.15, 0xfbf8f1, (x1 + x2) / 2, 0, (z1 + z2) / 2);
  }

  // Perabot sederhana supaya ruangan mudah dikenali
  hbox(3, 0.02, 2, 0xb9c2a8, 2.5, 0, 2.9, { outline: false, cast: false });           // karpet
  hbox(2.6, 0.45, 0.9, 0x8ea3a8, 2.5, 0, 3.8);                                       // sofa
  hbox(2.6, 0.5, 0.25, 0x7f9499, 2.5, 0.45, 4.2);
  hbox(1.2, 0.4, 0.6, 0xc49a6c, 2.5, 0, 2.6);                                        // meja tamu
  hbox(2, 0.5, 0.4, 0x6d665c, 2.5, 0, 0.35);                                         // rak TV
  hbox(1.6, 0.9, 0.06, 0x3a3631, 2.5, 0.5, 0.3);                                     // TV
  hbox(3.6, 0.9, 0.6, 0xece7dc, 7.9, 0, 0.4);                                        // dapur: meja kompor
  hbox(0.7, 0.03, 0.5, 0x3a3631, 8.4, 0.9, 0.4);
  hbox(0.8, 1.8, 0.7, 0xe2e3df, 9.5, 0, 1.6);                                        // kulkas
  hbox(1.4, 0.75, 0.9, 0xc49a6c, 8, 0, 3.2);                                         // meja makan
  hbox(1.8, 0.45, 2.1, 0xf7f3ea, 1.6, 0, 6.85);                                      // kamar utama: kasur
  hbox(1.8, 0.06, 1.3, 0x9fb2c9, 1.6, 0.45, 6.45);
  hbox(1.9, 0.9, 0.1, 0xa98260, 1.6, 0, 7.88);
  hbox(0.6, 1.8, 1.6, 0xb48d68, 4.05, 0, 5.6);                                       // lemari
  hbox(0.8, 0.5, 1.6, 0xf7f9f9, 6.0, 0, 7.1);                                        // kamar mandi: bak
  hbox(0.45, 0.45, 0.6, 0xf7f9f9, 5.0, 0, 7.55);                                     // kloset
  hbox(0.4, 0.85, 0.5, 0xeef1f1, 4.8, 0, 6.2);                                       // wastafel
  hbox(1.0, 0.45, 2.0, 0xf7f3ea, 9.35, 0, 6.9);                                      // kamar anak: kasur
  hbox(1.0, 0.06, 1.2, 0xb5c59a, 9.35, 0.45, 6.5);

  // ---------- Rangkaian ESP32: melayang di atas ruangan, garis putus-putus menunjuk titik pasangnya ----------
  const station = new THREE.Group();
  scene.add(station);
  const RIG_Y = 3.0;
  const drop = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, RIG_Y - 0.05, 0), new THREE.Vector3(0, 0.02, 0)]),
    new THREE.LineDashedMaterial({ color: INK, dashSize: 0.09, gapSize: 0.07, transparent: true, opacity: 0.55 }));
  drop.computeLineDistances();
  station.add(drop);
  const spotRing = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.235, 48), new THREE.MeshBasicMaterial({ color: INK, transparent: true, opacity: 0.7 }));
  spotRing.rotation.x = -Math.PI / 2;
  spotRing.position.y = 0.015;
  station.add(spotRing);

  // Dibuat dalam satuan cm, lalu diperkecil. Meniru rangkaian asli: ESP32 di atas shield ungu + modul sensor api merah.
  const rig = new THREE.Group();
  rig.scale.setScalar(0.1);
  rig.position.set(0, RIG_Y, -0.14);
  station.add(rig);
  const R = { parent: rig };
  const FLAT = { ...R, outline: false, cast: false };
  const GOLD = 0xd4b04a, SILVER = 0xc3c6ca;
  const tmp = new THREE.Object3D();

  // banyak kotak kecil sejenis (kaki pin, pad) dalam satu draw call
  function studs(list, w, h, d, color) {
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(w, h, d), mat(color), list.length);
    list.forEach(([x, y, z], i) => { tmp.position.set(x, y + h / 2, z); tmp.updateMatrix(); im.setMatrixAt(i, tmp.matrix); });
    rig.add(im);
  }
  // sablon (tulisan putih di PCB). Fungsi draw menerima koordinat cm rig: X(x), Z(z), S(ukuran)
  function silk(w, d, cx, y, cz, draw, px = 70) {
    const c = document.createElement('canvas');
    c.width = Math.round(w * px); c.height = Math.round(d * px);
    const g = c.getContext('2d');
    const X = (x) => (x - cx + w / 2) * px, Z = (z) => (z - cz + d / 2) * px, S = (n) => n * px;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    draw(g, X, Z, S);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshLambertMaterial({ map: tex, transparent: true, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(cx, y, cz);
    rig.add(m);
  }
  const label = (g, text, x, y, size, rot = 0, color = '#f3efe6', weight = 600) => {
    g.save(); g.translate(x, y); g.rotate(rot);
    g.fillStyle = color; g.font = `${weight} ${size}px Arial, sans-serif`;
    g.fillText(text, 0, 0); g.restore();
  };

  // --- Shield ekspansi ungu ---
  const SH = 0.16, EX = 0.9;                                   // tebal shield, posisi tengah ESP32
  const pinX = (i) => EX - 1.778 + i * 0.254;
  const FRONT = ['VIN', 'GND', 'D13', 'D12', 'D14', 'D27', 'D26', 'D25', 'D33', 'D32', 'D35', 'D34', 'VN', 'VP', 'EN'];
  const BACK = ['3V3', 'GND', 'D15', 'D2', 'D4', 'RX2', 'TX2', 'D5', 'D18', 'D19', 'D21', 'RX0', 'TX0', 'D22', 'D23'];
  const ROWZ = { socket: 1.27, sig: 1.9, vcc: 2.2, gnd: 2.5 };
  const ROWC = { sig: 0xf0c419, vcc: 0xd8312a, gnd: 0x1c1c1c };
  box(11, SH, 6.4, 0x5a2d82, 0, 0, 0, R);
  for (const [x, z] of [[-5, -2.75], [-5, 2.75], [5, -2.75], [5, 2.75]]) {
    cyl(0.32, 0.02, 0xd9c27a, new THREE.Vector3(x, SH + 0.01, z), 'y', FLAT);
    cyl(0.17, 0.03, 0x2a1838, new THREE.Vector3(x, SH + 0.015, z), 'y', FLAT);
  }
  const malePins = [];
  for (const s of [-1, 1]) {
    box(3.9, 0.85, 0.26, 0x141414, EX, SH, s * ROWZ.socket, R);   // soket betina tempat ESP32 duduk
    for (const row of ['sig', 'vcc', 'gnd']) {
      box(3.9, 0.25, 0.26, ROWC[row], EX, SH, s * ROWZ[row], R);
      for (let i = 0; i < 15; i++) malePins.push([pinX(i), SH + 0.25, s * ROWZ[row]]);
    }
  }
  studs(malePins, 0.064, 0.6, 0.064, GOLD);
  // komponen catu daya di ujung shield
  box(0.8, 0.32, 0.95, SILVER, -5.1, SH, 1.9, R);                       // USB-C
  box(0.04, 0.12, 0.7, 0x222222, -5.52, SH + 0.1, 1.9, FLAT);
  box(1.4, 1.1, 0.9, 0x1a1a1a, -4.75, SH, -1.8, R);                     // jack DC
  cyl(0.28, 0.3, 0x0d0d0d, new THREE.Vector3(-5.46, SH + 0.55, -1.8), 'x', R);
  box(0.65, 0.16, 0.35, 0x1d1d1d, -3.4, SH, -0.4, R);                   // regulator AMS1117
  box(0.65, 0.05, 0.22, SILVER, -3.4, SH, -0.7, FLAT);
  cyl(0.3, 0.55, 0x23262b, new THREE.Vector3(-3.0, SH + 0.275, 0.95), 'y', R); // kapasitor elco
  cyl(0.27, 0.02, 0xb9bdc1, new THREE.Vector3(-3.0, SH + 0.56, 0.95), 'y', FLAT);
  box(0.36, 0.6, 0.62, 0xf2b01e, -4.2, SH, 0.6, R);                     // jumper 5V / 3.3V
  const pwrShield = new THREE.MeshLambertMaterial({ color: 0xff4a3a, emissive: 0xff2a14, emissiveIntensity: 1.2 });
  box(0.18, 0.07, 0.12, 0, -4.3, SH, -0.35, { ...FLAT, material: pwrShield });
  silk(11, 6.4, 0, SH + 0.002, 0, (g, X, Z, S) => {
    for (const s of [-1, 1]) {
      const names = s > 0 ? FRONT : BACK;
      names.forEach((n, i) => label(g, n.replace(/^D(?=\d)/, 'P'), X(pinX(i)), Z(s * 2.95), S(0.2), -Math.PI / 2));
      [['S', 'sig'], ['V', 'vcc'], ['G', 'gnd']].forEach(([t, row]) => label(g, t, X(pinX(-1.4)), Z(s * ROWZ[row]), S(0.2)));
    }
    label(g, 'ESP32 IO SHIELD', X(-3.6), Z(-2.7), S(0.32), 0, '#f3efe6', 700);
    label(g, '5V', X(-4.2), Z(1.2), S(0.22)); label(g, '3.3V', X(-4.2), Z(0.05), S(0.22));
    label(g, 'JMP', X(-3.65), Z(0.6), S(0.18), -Math.PI / 2);
    label(g, 'PWR', X(-4.3), Z(-0.1), S(0.16));
    g.strokeStyle = '#f3efe6'; g.lineWidth = S(0.03);
    g.strokeRect(X(-5.4), Z(-3.1), S(10.8), S(6.2));
  });

  // --- ESP32 DevKit hitam, duduk di soket shield ---
  const EB = SH + 0.85, PT = EB + 0.16;                       // alas dan permukaan PCB ESP32
  box(5.2, 0.16, 2.8, 0x17181a, EX, EB, 0, R);
  const pinTips = [];
  for (const s of [-1, 1]) for (let i = 0; i < 15; i++) pinTips.push([pinX(i), PT, s * ROWZ.socket]);
  studs(pinTips, 0.16, 0.05, 0.16, GOLD);
  // modul WROOM: tutup logam + antena PCB berliku di ujung
  const MX = EX + 1.25;
  box(2.55, 0.08, 1.8, 0x22252a, MX, PT, 0, R);
  box(1.72, 0.28, 1.6, 0xcfd2d5, MX - 0.33, PT + 0.08, 0, R);
  const castel = [];
  for (let i = 0; i < 14; i++) for (const s of [-1, 1]) castel.push([MX - 1.2 + i * 0.127, PT, s * 0.9]);
  for (let i = 0; i < 10; i++) castel.push([MX - 1.275, PT, -0.57 + i * 0.127]);
  studs(castel, 0.06, 0.085, 0.06, GOLD);
  for (let k = 0; k < 6; k++) {
    const x = MX + 0.62 + k * 0.11;
    box(0.03, 0.006, 1.1, GOLD, x, PT + 0.08, 0, FLAT);
    if (k < 5) box(0.14, 0.006, 0.03, GOLD, x + 0.055, PT + 0.08, k % 2 ? 0.55 : -0.55, FLAT);
  }
  silk(1.72, 1.6, MX - 0.33, PT + 0.362, 0, (g, X, Z, S) => {
    const ink = '#5d6166';
    label(g, 'ESP32-WROOM-32', X(MX - 0.33), Z(-0.45), S(0.17), Math.PI / 2 * 0, ink, 700);
    label(g, 'Espressif', X(MX - 0.33), Z(-0.22), S(0.13), 0, ink, 500);
    label(g, 'FCC ID: 2AC7Z-ESPWROOM32', X(MX - 0.33), Z(-0.02), S(0.08), 0, ink, 500);
    g.fillStyle = ink;                                          // kotak QR kecil
    const q = S(0.05), qx = X(MX - 0.95), qz = Z(0.2);
    for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) if ((i * 7 + j * 13 + i * j) % 3 === 0 || i % 8 === 0 || j % 8 === 0) g.fillRect(qx + i * q, qz + j * q, q, q);
    g.strokeStyle = ink; g.lineWidth = S(0.015);
    g.strokeRect(X(MX - 1.12), Z(-0.72), S(1.58), S(1.44));
  });
  // komponen kecil di sisi USB
  box(0.6, 0.28, 0.78, 0xbfc3c7, EX - 2.4, PT, 0, R);                  // micro USB
  for (const z of [-0.95, 0.95]) {                                         // tombol EN dan BOOT
    box(0.42, 0.18, 0.32, 0xd9dbdd, EX - 1.95, PT, z, R);
    cyl(0.09, 0.07, 0x2a2a2a, new THREE.Vector3(EX - 1.95, PT + 0.215, z), 'y', { ...R, outline: false });
  }
  box(0.5, 0.09, 0.5, 0x1e1e1e, EX - 0.95, PT, 0.35, R);               // chip USB-serial CP2102
  box(0.65, 0.16, 0.35, 0x1e1e1e, EX - 1.0, PT, -0.62, R);             // regulator 3V3
  box(0.65, 0.05, 0.2, SILVER, EX - 1.0, PT, -0.88, FLAT);
  for (const [x, z, c] of [[-1.45, 0.05, 0xc9a87a], [-1.45, 0.25, 0x1b1b1b], [-0.5, -0.2, 0xc9a87a], [-0.5, 0.0, 0xc9a87a], [-1.6, -0.45, 0x1b1b1b], [-0.35, 0.75, 0x1b1b1b]]) {
    box(0.16, 0.06, 0.09, c, EX + x, PT, z, FLAT);                       // resistor & kapasitor SMD
  }
  const pwrEsp = new THREE.MeshLambertMaterial({ color: 0xff4a3a, emissive: 0xff2a14, emissiveIntensity: 1.2 });
  box(0.16, 0.07, 0.1, 0, EX - 1.55, PT, 0.6, { ...FLAT, material: pwrEsp });
  // LED biru bawaan (GPIO2) = LED alarm
  const LEDP = new THREE.Vector3(EX - 1.55, PT, -0.25);
  const ledMat = new THREE.MeshLambertMaterial({ color: 0x2b55c9, emissive: 0x3d8bff, emissiveIntensity: 0 });
  box(0.18, 0.08, 0.12, 0, LEDP.x, LEDP.y, LEDP.z, { ...FLAT, material: ledMat });
  silk(5.2, 2.8, EX, PT + 0.002, 0, (g, X, Z, S) => {
    for (const s of [-1, 1]) (s > 0 ? FRONT : BACK).forEach((n, i) => label(g, n, X(pinX(i)), Z(s * 1.04), S(0.12), -Math.PI / 2));
    label(g, 'EN', X(EX - 1.95), Z(-0.62), S(0.12)); label(g, 'BOOT', X(EX - 1.95), Z(0.62), S(0.12));
    label(g, 'IO2', X(LEDP.x), Z(LEDP.z + 0.2), S(0.1));
  }, 100);

  // --- Modul sensor api merah (A0, G, +, D0) ---
  const SX = 0.6, SZ = 5.3, FT = 0.16;
  box(3.4, FT, 1.45, 0xc6221d, SX, 0, SZ, R);
  box(0.26, 0.26, 1.1, 0x111111, SX - 1.55, FT, SZ, R);
  const SENSOR_PINS = { A0: -0.381, G: -0.127, '+': 0.127, D0: 0.381 };
  for (const z of Object.values(SENSOR_PINS)) box(0.5, 0.06, 0.06, GOLD, SX - 1.92, FT + 0.1, SZ + z, FLAT);
  cyl(0.33, 0.02, 0xdedede, new THREE.Vector3(SX - 0.75, FT + 0.01, SZ + 0.05), 'y', FLAT);   // lubang baut
  cyl(0.17, 0.03, 0x3a1210, new THREE.Vector3(SX - 0.75, FT + 0.015, SZ + 0.05), 'y', FLAT);
  box(0.72, 0.6, 0.72, 0x2f6fd6, SX + 0.2, FT, SZ - 0.25, R);          // potensiometer biru
  cyl(0.17, 0.05, 0xd9b44a, new THREE.Vector3(SX + 0.2, FT + 0.625, SZ - 0.25), 'y', R);
  box(0.28, 0.02, 0.05, 0x7a5c1c, SX + 0.2, FT + 0.65, SZ - 0.25, FLAT);
  box(0.5, 0.16, 0.42, 0x151515, SX + 0.85, FT, SZ + 0.38, R);         // komparator LM393
  for (const [x, z] of [[-0.1, -0.5], [0.45, 0.45], [1.3, -0.45], [1.35, 0.1]]) box(0.2, 0.06, 0.1, 0x1b1b1b, SX + x, FT, SZ + z, FLAT);
  const pwrSensor = new THREE.MeshLambertMaterial({ color: 0xff4a3a, emissive: 0xff2a14, emissiveIntensity: 1.2 });
  box(0.16, 0.07, 0.1, 0, SX - 0.25, FT, SZ + 0.55, { ...FLAT, material: pwrSensor });
  const d0Mat = new THREE.MeshLambertMaterial({ color: 0x3ba55c, emissive: 0x3dff7a, emissiveIntensity: 0 });
  box(0.16, 0.07, 0.1, 0, SX - 0.25, FT, SZ - 0.6, { ...FLAT, material: d0Mat });
  for (const dz of [-0.1, 0.1]) cyl(0.03, 0.5, 0xb8bcc0, new THREE.Vector3(SX + 1.9, FT + 0.3, SZ + dz), 'x', { ...R, outline: false });
  cyl(0.27, 0.5, 0x121212, new THREE.Vector3(SX + 2.4, FT + 0.3, SZ), 'x', R);   // kepala sensor inframerah
  const dome = mesh(new THREE.SphereGeometry(0.27, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), 0x121212, R);
  dome.rotation.z = -Math.PI / 2;
  dome.position.set(SX + 2.65, FT + 0.3, SZ);
  silk(3.4, 1.45, SX, FT + 0.003, SZ, (g, X, Z, S) => {
    Object.entries(SENSOR_PINS).forEach(([n, z]) => label(g, n, X(SX - 1.2), Z(SZ + z), S(0.14)));
    label(g, 'PWR', X(SX - 0.25), Z(SZ + 0.38), S(0.1)); label(g, 'D0', X(SX - 0.25), Z(SZ - 0.44), S(0.1));
    label(g, 'S', X(SX + 1.6), Z(SZ - 0.5), S(0.14)); label(g, '+', X(SX + 1.6), Z(SZ + 0.5), S(0.14));
  });

  // --- Kabel jumper: keluar dari konektor, melengkung, lalu masuk ke konektor tujuan ---
  const UP = new THREE.Vector3(0, 1, 0), LEFT = new THREE.Vector3(-1, 0, 0);
  function dupont(p, dir) {
    if (dir === UP) { box(0.24, 0.55, 0.24, 0x232323, p.x, p.y, p.z, R); return p.clone().setY(p.y + 0.55); }
    box(0.6, 0.24, 0.24, 0x232323, p.x - 0.3, p.y - 0.12, p.z, R);
    return p.clone().setX(p.x - 0.6);
  }
  function wire(from, fromDir, to, toDir, color, lift) {
    const a = dupont(from, fromDir), b = dupont(to, toDir);
    const mid = a.clone().lerp(b, 0.5);
    mid.y = Math.max(a.y, b.y) + lift;
    const curve = new THREE.CatmullRomCurve3([
      a, a.clone().addScaledVector(fromDir, 0.7), mid, b.clone().addScaledVector(toDir, 0.7), b,
    ], false, 'centripetal');
    const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 80, 0.06, 8), mat(color));
    m.castShadow = true;
    rig.add(m);
  }
  // satu kolom shield punya S (sinyal), V dan G: tiga kabel sensor masuk ke kolom yang sama
  const shieldPin = (name, row) => new THREE.Vector3(pinX(FRONT.indexOf(name)), SH + 0.85, ROWZ[row]);
  const sensorPin = (name) => new THREE.Vector3(SX - 2.17, FT + 0.25, SZ + SENSOR_PINS[name]);
  wire(shieldPin('VP', 'sig'), UP, sensorPin('A0'), LEFT, 0xf2c41f, 1.3); // kuning: SVP (GPIO36) -> A0
  wire(shieldPin('VP', 'vcc'), UP, sensorPin('+'), LEFT, 0x7b4bc4, 1.0);  // ungu: V -> +
  wire(shieldPin('VP', 'gnd'), UP, sensorPin('G'), LEFT, 0x2f9a5a, 0.7);  // hijau: G -> G

  // cahaya LED biru bawaan
  const haloTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(90,150,255,0.95)');
    gr.addColorStop(1, 'rgba(90,150,255,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, depthWrite: false }));
  halo.scale.setScalar(1.5);
  halo.position.copy(LEDP).setY(PT + 0.15);
  rig.add(halo);
  const ledLight = new THREE.PointLight(0x4f8bff, 0, 0.5, 2);
  ledLight.position.copy(LEDP).setY(PT + 0.4);
  rig.add(ledLight);

  // ---------- Api: lidah api, asap dan bara sebagai partikel yang terbawa angin ----------
  const fire = new THREE.Group();
  fire.visible = false;
  scene.add(fire);
  const rand = (a, b) => a + Math.random() * (b - a);
  const softTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d'), gr = x.createRadialGradient(32, 36, 0, 32, 36, 30);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.45, 'rgba(255,255,255,0.75)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const puffTex = (() => {                                     // gumpalan asap tidak bulat sempurna
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d');
    for (const [px, py, r] of [[64, 64, 44], [44, 58, 30], [84, 54, 32], [60, 84, 30], [80, 80, 26], [52, 40, 24]]) {
      const gr = x.createRadialGradient(px, py, 0, px, py, r);
      gr.addColorStop(0, 'rgba(255,255,255,0.55)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
    }
    return new THREE.CanvasTexture(c);
  })();
  const scorch = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7), new THREE.MeshBasicMaterial({
    map: (() => {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(40,20,10,0.55)');
      gr.addColorStop(1, 'rgba(40,20,10,0)');
      x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
      return new THREE.CanvasTexture(c);
    })(), transparent: true, depthWrite: false,
  }));
  scorch.rotation.x = -Math.PI / 2;
  scorch.position.y = 0.012;
  fire.add(scorch);

  const wind = new THREE.Vector3();
  function swarm(n, tex, order, spawn) {
    return Array.from({ length: n }, () => {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
      sp.renderOrder = order;
      fire.add(sp);
      const p = { sp };
      spawn(p);
      p.age = Math.random() * p.life;                          // mulai tersebar, bukan serempak
      p.y += p.vy * p.age * 0.7;
      return p;
    });
  }
  function spawnFlame(p) {
    const a = rand(0, Math.PI * 2), r = 0.3 * Math.sqrt(Math.random());
    Object.assign(p, { x: Math.cos(a) * r, z: Math.sin(a) * r, y: 0.03, age: 0, seed: rand(0, 99),
      vy: rand(0.9, 1.5) * (1 - r * 1.4), life: rand(0.45, 0.9), size: rand(0.3, 0.48) * (1 - r) });
  }
  function spawnSmoke(p) {
    Object.assign(p, { x: rand(-0.15, 0.15), z: rand(-0.15, 0.15), y: 0.75, age: 0, seed: rand(0, 99),
      vy: rand(0.4, 0.6), life: rand(3.2, 4.8), size: rand(0.3, 0.45), spin: rand(-0.5, 0.5) });
    p.sp.material.rotation = rand(0, Math.PI * 2);
  }
  function spawnEmber(p) {
    Object.assign(p, { x: rand(-0.2, 0.2), z: rand(-0.2, 0.2), y: 0.3, age: 0, seed: rand(0, 99),
      vy: rand(1.1, 1.8), life: rand(1.0, 1.9) });
  }
  const flames = swarm(44, softTex, 3, spawnFlame);
  const smoke = swarm(26, puffTex, 1, spawnSmoke);
  const embers = swarm(12, softTex, 2, spawnEmber);
  const FLAME_RAMP = [[0, new THREE.Color(0xfff1b0)], [0.3, new THREE.Color(0xffb23f)], [0.65, new THREE.Color(0xef531c)], [1, new THREE.Color(0x8f2614)]];
  const ramp = (stops, u, out) => {
    let i = 1;
    while (i < stops.length - 1 && u > stops[i][0]) i++;
    const [u0, c0] = stops[i - 1], [u1, c1] = stops[i];
    return out.lerpColors(c0, c1, (u - u0) / (u1 - u0));
  };
  const SMOKE_DARK = new THREE.Color(0x3b3631), SMOKE_LIGHT = new THREE.Color(0xb0a89c);
  function step(list, dt, respawn, move) {
    for (const p of list) {
      p.age += dt;
      if (p.age > p.life) respawn(p);
      move(p, p.age / p.life);
      p.sp.position.set(p.x, p.y, p.z);
    }
  }
  const fireLight = new THREE.PointLight(0xff7a2a, 0, 6, 1.6);
  fire.add(fireLight);

  // ---------- Label HTML ----------
  const roomLabels = ROOMS.map((r) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'room-label';
    el.textContent = r.name;
    el.addEventListener('click', () => onPickRoom(r.id, !isPlacing()));
    layer.append(el);
    return { el, room: r, pos: new THREE.Vector3(W(r.x + r.w / 2), 1.3, D(r.z + r.d * 0.25)) };
  });

  // Label komponen dengan garis penunjuk
  const NS = 'http://www.w3.org/2000/svg';
  const callouts = [
    { title: 'ESP32', local: new THREE.Vector3(MX - 0.33, PT + 0.4, 0), dx: 150, dy: -100 },
    { title: 'Sensor Api', local: new THREE.Vector3(SX + 2.7, FT + 0.3, SZ), dx: 140, dy: 70 },
    { title: 'LED Alarm (IO2)', local: LEDP.clone().setY(PT + 0.1), dx: -170, dy: 70 },
  ].map((c) => {
    const el = document.createElement('div');
    el.className = 'callout';
    el.innerHTML = '<strong></strong><span></span>';
    el.querySelector('strong').textContent = c.title;
    layer.append(el);
    const line = document.createElementNS(NS, 'line'), dot = document.createElementNS(NS, 'circle');
    dot.setAttribute('r', 3);
    leaders.append(line, dot);
    return { ...c, el, detail: el.querySelector('span'), line, dot };
  });

  // ---------- Interaksi ----------
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let hovered = null, downAt = null;
  const pick = (e) => {
    const rect = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    return ray.intersectObjects(floors)[0]?.object.userData.room ?? null;
  };
  renderer.domElement.addEventListener('pointermove', (e) => { hovered = isPlacing() ? pick(e) : null; });
  renderer.domElement.addEventListener('pointerdown', (e) => { downAt = [e.clientX, e.clientY]; });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!isPlacing() || !downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 6) return; // seret = memutar
    const room = pick(e);
    if (room) onPickRoom(room.id, false);
  });

  // Kamera bergerak halus ke sasaran
  let goal = null;
  controls.addEventListener('start', () => { goal = null; });
  const roomCenter = (r) => new THREE.Vector3(W(r.x + r.w / 2), 0, D(r.z + r.d / 2));

  let viewH = 10;
  new ResizeObserver(() => {
    const w = stage.clientWidth, h = stage.clientHeight, aspect = w / h;
    renderer.setSize(w, h);
    viewH = Math.max(10, 13.5 / aspect); // layar sempit: tampilkan lebih luas supaya rumah muat
    Object.assign(camera, { left: -viewH * aspect / 2, right: viewH * aspect / 2, top: viewH / 2, bottom: -viewH / 2 });
    camera.updateProjectionMatrix();
  }).observe(stage);

  let roomId = ROOMS[1].id;
  function setRoom(id) {
    const r = roomById(id);
    roomId = r.id;
    station.position.set(W(r.spot.x), 0, D(r.spot.z));
    fire.position.copy(station.position); // api di lantai tepat di bawah ESP32 (titik ini sengaja kosong dari perabot)
  }

  let st = { online: false, fire: false, led: false, sensor: null };
  const clock = new THREE.Clock();
  let last = 0;
  const v = new THREE.Vector3();
  const toScreen = (world) => {
    v.copy(world).project(camera);
    return [(v.x * 0.5 + 0.5) * stage.clientWidth, (-v.y * 0.5 + 0.5) * stage.clientHeight];
  };
  const clamp = (n, lo, hi) => Math.min(Math.max(n, lo), Math.max(lo, hi));

  renderer.setAnimationLoop(() => {
    const t = clock.getElapsedTime();
    const dt = Math.min(0.05, t - last);
    last = t;
    if (goal) {
      const k = reduce ? 1 : 0.08;
      const off = camera.position.clone().sub(controls.target);
      if (goal.off) off.lerp(goal.off, k);
      controls.target.lerp(goal.target, k);
      camera.position.copy(controls.target).add(off);
      camera.zoom += (goal.zoom - camera.zoom) * k;
      camera.updateProjectionMatrix();
      if (controls.target.distanceTo(goal.target) < 0.005 && Math.abs(camera.zoom - goal.zoom) < 0.005) goal = null;
    }
    controls.update();
    if (!reduce) rig.position.y = RIG_Y + 0.04 * Math.sin(t * 1.3); // melayang pelan

    const burning = st.online && st.fire;
    fire.visible = burning;
    if (burning) {
      // angin berubah arah pelan dan sesekali berhembus lebih kencang
      const wa = 0.7 + 0.35 * Math.sin(t * 0.11) + 0.12 * Math.sin(t * 0.43);
      const ws = 0.55 + 0.2 * Math.sin(t * 0.6) + 0.2 * Math.max(0, Math.sin(t * 1.9));
      wind.set(Math.cos(wa) * ws, 0, Math.sin(wa) * ws);
      const fdt = reduce ? 0 : dt;

      step(flames, fdt, spawnFlame, (p, u) => {
        p.y += p.vy * fdt;
        p.x += (wind.x * 0.7 * u + Math.sin(t * 11 + p.seed) * 0.12) * fdt;
        p.z += (wind.z * 0.7 * u + Math.cos(t * 9 + p.seed) * 0.12) * fdt;
        const k = 1 - u;
        p.sp.scale.set(p.size * (0.35 + 0.65 * k) * 0.8, p.size * (0.5 + 0.5 * k) * 1.4, 1);
        ramp(FLAME_RAMP, u, p.sp.material.color);
        p.sp.material.opacity = Math.min(1, u * 8) * Math.pow(k, 0.7) * 0.92;
      });
      step(smoke, fdt, spawnSmoke, (p, u) => {
        p.y += p.vy * fdt * (1 - u * 0.4);
        p.x += (wind.x * (0.25 + u * 1.1) + Math.sin(t * 0.9 + p.seed) * 0.08) * fdt;
        p.z += (wind.z * (0.25 + u * 1.1) + Math.cos(t * 0.7 + p.seed) * 0.08) * fdt;
        const s = p.size * (1 + 4.2 * Math.sqrt(u));
        p.sp.scale.set(s, s, 1);
        p.sp.material.rotation += p.spin * fdt;
        p.sp.material.color.lerpColors(SMOKE_DARK, SMOKE_LIGHT, Math.min(1, u * 1.4));
        p.sp.material.opacity = Math.min(1, u * 7) * Math.pow(1 - u, 1.4) * 0.6;
      });
      step(embers, fdt, spawnEmber, (p, u) => {
        p.y += p.vy * fdt;
        p.x += (wind.x * 1.4 + Math.sin(t * 6 + p.seed) * 0.4) * fdt;
        p.z += (wind.z * 1.4 + Math.cos(t * 5 + p.seed) * 0.4) * fdt;
        p.sp.scale.setScalar(0.05);
        p.sp.material.color.setHex(0xffc04a);
        p.sp.material.opacity = (0.6 + 0.4 * Math.sin(t * 30 + p.seed)) * (1 - u);
      });
      fireLight.position.set(wind.x * 0.15, 0.6, wind.z * 0.15);
      fireLight.intensity = 14 + 5 * Math.sin(t * 17) + 3 * Math.sin(t * 7.3);
    }

    // LED di model mengikuti status LED yang dilaporkan ESP32; LED D0 modul ikut menyala saat ada api
    ledMat.emissiveIntensity = st.led ? 2 : 0;
    halo.visible = st.led;
    halo.material.opacity = reduce ? 1 : 0.85 + 0.15 * Math.sin(t * 6);
    ledLight.intensity = st.led ? 1.5 : 0;
    d0Mat.emissiveIntensity = burning ? 1.4 : 0;

    for (const f of floors) {
      const r = f.userData.room, m = f.material;
      if (burning && r.id === roomId) { m.emissive.setHex(0xff3a10); m.emissiveIntensity = 0.18 + 0.1 * Math.sin(t * 6); }
      else if (isPlacing() && hovered === r) { m.emissive.setHex(0x2b2721); m.emissiveIntensity = 0.12; }
      else m.emissiveIntensity = 0;
    }

    renderer.render(scene, camera);

    const sw = stage.clientWidth, sh = stage.clientHeight;
    rig.updateMatrixWorld();
    const s = Math.min(1, sw / 760);
    const boxes = [];
    for (const c of callouts) {
      const [ax, ay] = toScreen(rig.localToWorld(c.local.clone()));
      const w = c.el.offsetWidth, h = c.el.offsetHeight;
      const lx = clamp(ax + c.dx * s - w / 2, 8, sw - w - 8), ly = clamp(ay + c.dy * s - h / 2, 112, sh - h - 64); // sisakan ruang untuk banner & tombol
      c.el.style.transform = `translate(${lx}px, ${ly}px)`;
      c.line.setAttribute('x1', ax); c.line.setAttribute('y1', ay);
      c.line.setAttribute('x2', clamp(ax, lx, lx + w)); c.line.setAttribute('y2', clamp(ay, ly, ly + h));
      c.dot.setAttribute('cx', ax); c.dot.setAttribute('cy', ay);
      boxes.push([lx - 6, ly - 6, lx + w + 6, ly + h + 6]);
    }
    for (const l of roomLabels) {
      const [x, y] = toScreen(l.pos);
      const hw = l.el.offsetWidth / 2, hh = l.el.offsetHeight / 2;
      // sembunyikan nama ruangan yang sudah ditunjuk label komponen, atau yang tertimpa label komponen
      l.el.hidden = l.room.id === roomId || boxes.some(([x0, y0, x1, y1]) => x + hw > x0 && x - hw < x1 && y + hh > y0 && y - hh < y1);
      l.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
    }
  });

  return {
    setRoom,
    update(next) {
      st = next;
      const burning = st.online && st.fire;
      const [esp, sensor, led] = callouts;
      esp.detail.textContent = st.online ? 'Terhubung' : 'Terputus';
      sensor.detail.textContent = st.sensor == null ? 'Belum ada data' : `${st.sensor} ADC${burning ? ', api!' : ''}`;
      sensor.el.classList.toggle('danger', burning);
      led.detail.textContent = st.led ? 'Menyala' : 'Mati';
      led.el.classList.toggle('on', st.led);
    },
    focusRoom(id) { goal = { target: roomCenter(roomById(id)), zoom: 1.9 }; },
    focusRig() { goal = { target: station.position.clone().setY(RIG_Y), zoom: 6 }; },
    reset() { goal = { target: HOME.target.clone(), off: HOME.off.clone(), zoom: 1 }; },
  };
}
