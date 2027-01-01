/** The parts that have to agree before a version goes out. */
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { CHANGES, VERSION, isNewer } from '../version.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (name) => readFileSync(join(root, name), 'utf8');
const filesIn = (folder, kind) => readdirSync(join(root, folder)).filter((name) => kind.test(name)).map((name) => `${folder}/${name}`);

test('every part carries the same version', () => {
  const worker = read('sw.js');
  assert.match(worker, new RegExp(`const VERSION = '${VERSION}'`));
  assert.equal(JSON.parse(read('package.json')).version, VERSION);
  assert.equal(CHANGES[0].version, VERSION);
});

test('the Android app takes the version and every file of the page from here', () => {
  const build = read('android/app/build.gradle.kts');
  assert.match(build, /file\("\.\.\/\.\.\/package\.json"\)/);
  assert.match(build, /versionName = version\[1\]/);
  const taken = [...build.match(/fileTree\(root\) \{ include\((.*?)\) \}/)[1].matchAll(/"([^"]+)"/g)].map(([, pattern]) => new RegExp(`^${pattern.replace(/[.]/g, '\\.').replaceAll('*', '[^/]*')}$`));
  const files = new Function(`${read('sw.js').match(/const FILES = \[[\s\S]*?\n\];/)[0]} return FILES;`)().filter((name) => name !== './');
  for (const file of files) assert.ok(taken.some((pattern) => pattern.test(file)), `the app would miss ${file}`);
});

test('the worker keeps every file of the app, and no file that is missing', () => {
  const list = read('sw.js').match(/const FILES = \[[\s\S]*?\n\];/)[0];
  const files = new Function(`${list} return FILES;`)().filter((name) => name !== './');
  const wanted = ['index.html', 'app.css', 'theme.js', 'version.js', 'icon.svg', 'manifest.webmanifest', ...filesIn('book', /\.js$/), ...filesIn('ui', /\.js$/), ...filesIn('vendor', /\.js$/), ...filesIn('icons', /\.png$/), ...filesIn('fonts', /\.woff2$/)];
  assert.deepEqual([...files].sort(), wanted.sort());
});

test('every import leads to a file of the app', () => {
  for (const file of [...filesIn('book', /\.js$/), ...filesIn('ui', /\.js$/)]) {
    for (const [, from] of read(file).matchAll(/(?:^(?:import|export) [^;']*from|import\()\s*'([^']+)'/gm)) assert.ok(existsSync(join(root, normalize(join(dirname(file), from)))), `${file} asks for ${from}`);
  }
});

test('the page loads nothing from other servers', () => {
  const page = read('index.html');
  assert.match(page, /default-src 'self'/);
  assert.doesNotMatch(page, /(src|href)="https?:/);
  assert.doesNotMatch(page, /<script>|<style>| style="| on\w+="/);
  assert.doesNotMatch(read('app.css'), /url\(['"]?https?:/);
});

test('versions are compared as numbers', () => {
  assert.equal(isNewer('3.10.0', '3.9.1'), true);
  assert.equal(isNewer('3.0.0', '3.0.0'), false);
  assert.equal(isNewer('2.9.9', '3.0.0'), false);
  assert.equal(isNewer('3.0.1', '3.0'), true);
});
