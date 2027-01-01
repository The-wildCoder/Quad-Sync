<?php
// Small JSON files beside the public folder, so an update of the website never touches them and nobody can download them.
date_default_timezone_set('Europe/Vienna');
define('STORE', dirname($_SERVER['DOCUMENT_ROOT']) . '/quadsync-traffic');
if (!is_dir(STORE)) @mkdir(STORE, 0700, true);
function load($name) { $s = @file_get_contents(STORE . "/$name.json"); return $s ? (json_decode($s, true) ?: []) : []; }
/** Reads, changes and writes a file while nobody else can. */
function change($name, $with) {
  $f = fopen(STORE . "/$name.json", 'c+'); flock($f, LOCK_EX);
  $new = $with(json_decode(stream_get_contents($f), true) ?: []);
  ftruncate($f, 0); rewind($f); fwrite($f, json_encode($new)); fflush($f); flock($f, LOCK_UN); fclose($f);
  return $new;
}
