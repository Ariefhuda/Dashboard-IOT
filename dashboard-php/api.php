<?php
// API untuk dashboard:
// - action=location : ruangan tempat rangkaian ESP32, disimpan PHP di location.json
// - action=state|config|led : diteruskan (proxy) ke backend Node.js
$NODE = getenv('NODE_URL') ?: 'http://localhost:3000';
$ROOMS = ['ruang-tamu', 'dapur', 'kamar-utama', 'kamar-mandi', 'kamar-anak']; // sama dengan ROOMS di app.js

$action = $_GET['action'] ?? 'state';
header('Content-Type: application/json');

if ($action === 'location') {
    $file = __DIR__ . '/location.json';
    if ($_SERVER['REQUEST_METHOD'] === 'POST') {
        $in = json_decode(file_get_contents('php://input'), true);
        if (!is_array($in) || !in_array($in['room'] ?? null, $ROOMS, true)) {
            http_response_code(400);
            echo json_encode(['error' => 'Ruangan tidak dikenal']);
            exit;
        }
        $loc = ['room' => $in['room']];
        file_put_contents($file, json_encode($loc), LOCK_EX);
        echo json_encode($loc);
        exit;
    }
    echo is_file($file) ? file_get_contents($file) : json_encode(['room' => 'dapur']);
    exit;
}

if (!in_array($action, ['state', 'config', 'led'], true)) {
    http_response_code(400);
    echo json_encode(['error' => 'action tidak dikenal']);
    exit;
}

$ctx = stream_context_create(['http' => [
    'method'        => $_SERVER['REQUEST_METHOD'],
    'header'        => "Content-Type: application/json\r\n",
    'content'       => file_get_contents('php://input'),
    'ignore_errors' => true, // tetap baca body walau status 4xx
    'timeout'       => 3,
]]);
$res = @file_get_contents("$NODE/$action", false, $ctx);

if ($res === false) {
    http_response_code(502);
    echo json_encode(['error' => 'Backend Node.js tidak bisa dihubungi']);
    exit;
}
if (preg_match('/\s(\d{3})\s/', $http_response_header[0] ?? '', $m)) {
    http_response_code((int)$m[1]);
}
echo $res;
