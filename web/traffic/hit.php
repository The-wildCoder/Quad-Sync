<?php
// Counts one visit of quadsync.space (called by web.js). No cookie and no IP address is stored: a visitor is a hash with a random salt that
// is thrown away every day, so nobody can be recognized later. The numbers lie outside the public folder.
require __DIR__ . '/store.php';
http_response_code(204);
$agent = $_SERVER['HTTP_USER_AGENT'] ?? '';
if ($_SERVER['REQUEST_METHOD'] !== 'POST' || ($_SERVER['HTTP_SEC_FETCH_SITE'] ?? 'same-origin') !== 'same-origin' || $agent === '' || preg_match('/bot|crawl|spider|headless|preview|curl|wget|python/i', $agent)) exit;
$day = date('Y-m-d');
$salt = change('salt', function ($s) use ($day) { return ($s['day'] ?? '') === $day ? $s : ['day' => $day, 'salt' => bin2hex(random_bytes(16))]; })['salt'];
$who = substr(hash('sha256', $salt . ($_SERVER['REMOTE_ADDR'] ?? '') . $agent), 0, 12);
$device = preg_match('/iPhone|iPad/', $agent) ? 'iPhone / iPad' : (preg_match('/Android/', $agent) ? 'Android' : (preg_match('/Windows/', $agent) ? 'Windows' : (preg_match('/Mac OS/', $agent) ? 'Mac' : 'Linux / andere')));
$from = strtolower((string) parse_url(substr((string) file_get_contents('php://input', false, null, 0, 500), 0, 500), PHP_URL_HOST));
$from = preg_match('/^[a-z0-9.-]{1,60}$/', $from) ? preg_replace('/^(www|l|m|lm)\./', '', $from) : 'direkt';
change("day-$day", function ($d) use ($who, $device, $from) {
  $d += ['views' => 0, 'who' => [], 'device' => [], 'from' => []];
  $d['views']++;
  if (!isset($d['who'][$who]) && count($d['who']) < 50000) {
    $d['who'][$who] = 1;
    $d['device'][$device] = ($d['device'][$device] ?? 0) + 1;
    if (isset($d['from'][$from]) || count($d['from']) < 200) $d['from'][$from] = ($d['from'][$from] ?? 0) + 1;
  }
  return $d;
});
