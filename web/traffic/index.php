<?php
// quadsync.space/traffic: how many people visit the website. The first one to open it chooses the password.
require __DIR__ . '/store.php';
session_set_cookie_params(['lifetime' => 30 * 86400, 'path' => '/traffic', 'secure' => true, 'httponly' => true, 'samesite' => 'Strict']);
session_name('traffic'); session_start();
header('Cache-Control: no-store'); header('X-Robots-Tag: noindex'); header("Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'");
$e = function ($s) { return htmlspecialchars((string) $s, ENT_QUOTES); };
$lock = load('password'); $new = empty($lock['hash']); $error = ''; $given = (string) ($_POST['password'] ?? '');
if (isset($_POST['out'])) { $_SESSION = []; session_destroy(); header('Location: /traffic/'); exit; }
if ($given !== '') {
  // Ten wrong passwords lock the page for 15 minutes.
  $tries = load('tries'); $tries = ($tries['until'] ?? 0) > time() ? $tries : ['n' => 0];
  if ($tries['n'] >= 10) $error = 'Zu viele Versuche. Bitte in 15 Minuten noch einmal.';
  elseif ($new && strlen($given) < 8) $error = 'Bitte mindestens 8 Zeichen.';
  else {
    if ($new) $lock = change('password', function ($d) use ($given) { return empty($d['hash']) ? ['hash' => password_hash($given, PASSWORD_DEFAULT)] : $d; });
    if (password_verify($given, $lock['hash'])) { session_regenerate_id(true); $_SESSION['in'] = $lock['hash']; header('Location: /traffic/'); exit; }
    change('tries', function ($t) { $n = ($t['until'] ?? 0) > time() ? $t['n'] : 0; return ['n' => $n + 1, 'until' => time() + 900]; });
    $error = 'Falsches Passwort.'; $new = false;
  }
}
$in = !$new && ($_SESSION['in'] ?? '') === $lock['hash'];
$days = []; $device = []; $from = []; $sum = ['today' => [0, 0], 'week' => [0, 0], 'month' => [0, 0], 'all' => [0, 0]];
if ($in) {
  foreach (glob(STORE . '/day-*.json') as $f) {
    $day = substr(basename($f, '.json'), 4); $d = load("day-$day"); $v = count($d['who'] ?? []); $n = $d['views'] ?? 0; $days[$day] = [$v, $n];
    $ago = (int) round((strtotime(date('Y-m-d') . ' 12:00') - strtotime("$day 12:00")) / 86400);
    foreach (['today' => 1, 'week' => 7, 'month' => 30, 'all' => PHP_INT_MAX] as $k => $limit) if ($ago < $limit) { $sum[$k][0] += $v; $sum[$k][1] += $n; }
    if ($ago < 30) { foreach ($d['device'] ?? [] as $k => $c) $device[$k] = ($device[$k] ?? 0) + $c; foreach ($d['from'] ?? [] as $k => $c) $from[$k] = ($from[$k] ?? 0) + $c; }
  }
  arsort($device); arsort($from); $from = array_slice($from, 0, 10, true);
}
$rows = function ($list) use ($e) { $top = max(1, ...array_values($list ?: [0])); foreach ($list as $k => $c) echo '<li><span>', $e($k), '</span><i><b style="width:', round($c / $top * 100), '%"></b></i><em>', $c, '</em></li>'; };
?><!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Quad Sync Besucher</title>
<style>body{margin:0 auto;max-width:640px;padding:24px 16px 48px;background:#15171b;color:#eef2f7;font:16px/1.45 system-ui,sans-serif;color-scheme:dark}h1{font-size:22px}h2{font-size:16px;margin:28px 0 8px}.cards{display:grid;grid-template-columns:1fr 1fr;gap:10px}.cards div{background:#20242b;border-radius:12px;padding:14px}.cards b{display:block;font-size:28px}small,p{color:#a3adba}ul{list-style:none;margin:0;padding:0}li{display:grid;grid-template-columns:130px 1fr 44px;gap:10px;align-items:center;padding:4px 0}li span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}li i{height:10px;background:#20242b;border-radius:5px}li b{display:block;height:100%;background:#1cc4f7;border-radius:5px}em{font-style:normal;text-align:right}input,button{font:inherit;padding:12px;border-radius:10px;border:1px solid #3a414c;background:#20242b;color:inherit;width:100%;box-sizing:border-box;margin:6px 0}button{background:#1cc4f7;color:#03161d;font-weight:600;border:0}.out{width:auto;background:#20242b;color:#a3adba;font-weight:400;margin-top:28px}.bad{color:#ff9d8a}</style>
<h1>Quad Sync Besucher</h1>
<?php if (!$in) { ?>
<form method="post"><label for="p"><?= $new ? 'Wähle ein Passwort für diese Seite' : 'Passwort' ?></label><input id="p" type="password" name="password" required autofocus autocomplete="<?= $new ? 'new-password' : 'current-password' ?>"><button><?= $new ? 'Speichern' : 'Anmelden' ?></button><?php if ($error) echo '<p class="bad" role="alert">', $e($error), '</p>'; ?></form>
<?php } else { ?>
<div class="cards"><?php foreach (['today' => 'Heute', 'week' => '7 Tage', 'month' => '30 Tage', 'all' => 'Gesamt'] as $k => $name) echo "<div>$name<b>{$sum[$k][0]}</b><small>{$sum[$k][1]} Aufrufe</small></div>"; ?></div>
<h2>Besucher pro Tag</h2><ul><?php $list = []; for ($k = 0; $k < 30; $k++) { $t = strtotime("-$k days 12:00"); $list[date('d.m.Y', $t)] = $days[date('Y-m-d', $t)][0] ?? 0; } $rows($list); ?></ul>
<h2>Geräte (30 Tage)</h2><ul><?php $rows($device); ?></ul>
<h2>Woher (30 Tage)</h2><ul><?php $rows($from); ?></ul>
<p>Wer an mehreren Tagen kommt, zählt an jedem Tag einmal. Gezählt wird nur die Website, nicht die heruntergeladenen Apps.</p>
<form method="post"><button class="out" name="out" value="1">Abmelden</button></form>
<?php } ?></html>
