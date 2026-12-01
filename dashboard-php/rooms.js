// Denah rumah dalam meter (dipakai app.js dan scene.js).
// Id ruangan harus sama dengan daftar $ROOMS di api.php.
// spot = posisi meja tempat rangkaian ESP32 diletakkan di ruangan itu.
export const ROOMS = [
  { id: 'ruang-tamu',  name: 'Ruang Tamu',  x: 0,   z: 0,   w: 6,   d: 4.5, floor: 0xe2d5bd, spot: { x: 4.9, z: 2.0 } },
  { id: 'dapur',       name: 'Dapur',       x: 6,   z: 0,   w: 4,   d: 4.5, floor: 0xd9dad3, spot: { x: 7.4, z: 1.6 } },
  { id: 'kamar-utama', name: 'Kamar Utama', x: 0,   z: 4.5, w: 4.5, d: 3.5, floor: 0xdcc6a6, spot: { x: 3.3, z: 7.4 } },
  { id: 'kamar-mandi', name: 'Kamar Mandi', x: 4.5, z: 4.5, w: 2,   d: 3.5, floor: 0xcfdad9, spot: { x: 5.5, z: 5.0 } },
  { id: 'kamar-anak',  name: 'Kamar Anak',  x: 6.5, z: 4.5, w: 3.5, d: 3.5, floor: 0xdcc9a8, spot: { x: 7.4, z: 7.45 } },
];

export const roomById = (id) => ROOMS.find((r) => r.id === id) || ROOMS[1];
