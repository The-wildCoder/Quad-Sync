// Builds the Android APK with the SDK tools alone: node android/build.js
// Needs ANDROID_HOME, KEYSTORE and KEYSTORE_PASSWORD (without a keystore: create one with keytool).
const { execFileSync } = require('child_process'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), out = path.join(root, 'dist', 'android'), version = require('../package.json').version;
const { ANDROID_HOME: sdk, KEYSTORE: key, KEYSTORE_PASSWORD } = process.env;
if (!sdk || !key || !KEYSTORE_PASSWORD) throw new Error('Set ANDROID_HOME, KEYSTORE and KEYSTORE_PASSWORD.');
const newest = d => path.join(d, fs.readdirSync(d).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).pop());
const tools = newest(path.join(sdk, 'build-tools')), jar = path.join(newest(path.join(sdk, 'platforms')), 'android.jar');
const run = (cmd, args, cwd = root) => execFileSync(cmd, args, { cwd, stdio: 'inherit' });
const exe = n => path.join(tools, process.platform === 'win32' ? `${n}.exe` : n), java = (lib, args) => run('java', ['-jar', path.join(tools, 'lib', lib), ...args]);

fs.rmSync(out, { recursive: true, force: true });
for (const d of ['res/mipmap-xxxhdpi', 'classes', 'dex']) fs.mkdirSync(path.join(out, d), { recursive: true });
run('node', ['scripts/build-web.js']);
fs.copyFileSync(path.join(root, 'src/icon-192.png'), path.join(out, 'res/mipmap-xxxhdpi/ic_launcher.png'));
run(exe('aapt2'), ['compile', '--dir', path.join(out, 'res'), '-o', path.join(out, 'res.zip')]);
run(exe('aapt2'), ['link', '-I', jar, '--version-name', version, '--version-code', version.split('.').reduce((a, v) => a * 100 + +v, 0) + '', '--manifest', 'android/AndroidManifest.xml', '-o', path.join(out, 'unsigned.apk'), path.join(out, 'res.zip')]);
run('javac', ['--release', '17', '-Xlint:-options', '-classpath', jar, '-d', path.join(out, 'classes'), 'android/MainActivity.java', 'android/WorkService.java']);
const classes = fs.readdirSync(path.join(out, 'classes/at/quadsync/app')).map(f => path.join(out, 'classes/at/quadsync/app', f));
run('java', ['-cp', path.join(tools, 'lib', 'd8.jar'), 'com.android.tools.r8.D8', '--release', '--min-api', '29', '--lib', jar, '--output', path.join(out, 'dex'), ...classes]);
// aapt2 on Windows writes subfolders of assets with backslashes, so the web files go in with jar.
fs.cpSync(path.join(root, 'web-upload'), path.join(out, 'dex', 'assets'), { recursive: true, filter: f => path.basename(f) !== 'traffic' });
run('jar', ['uf', path.join(out, 'unsigned.apk'), '-C', path.join(out, 'dex'), 'classes.dex', '-C', path.join(out, 'dex'), 'assets']);
run(exe('zipalign'), ['-f', '-p', '4', path.join(out, 'unsigned.apk'), path.join(out, 'aligned.apk')]);
const apk = path.join(root, 'dist', `Quad-Sync-${version}-android.apk`);
java('apksigner.jar', ['sign', '--ks', key, '--ks-pass', 'env:KEYSTORE_PASSWORD', '--out', apk, path.join(out, 'aligned.apk')]);
java('apksigner.jar', ['verify', apk]);
console.log(apk);
