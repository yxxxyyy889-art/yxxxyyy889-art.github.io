import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';

const root = new URL('../', import.meta.url);

test('the offline copy holds every file the page needs', () => {
  const source = readFileSync(new URL('sw.js', root), 'utf8');
  const files = new Set(new Function(`${/const FILES = \[[\s\S]*?\n\];/.exec(source)[0]} return FILES;`)());
  for (const name of readdirSync(new URL('js/', root))) assert.ok(files.has(`./js/${name}`), `js/${name} is missing in sw.js`);
  const page = readFileSync(new URL('index.html', root), 'utf8');
  for (const [, path] of page.matchAll(/(?:href|src)="(\.\/[^"]+)"/g)) assert.ok(files.has(path), `${path} is missing in sw.js`);
  for (const path of files) assert.doesNotThrow(() => readFileSync(new URL(path === './' ? 'index.html' : path, root)), `${path} does not exist`);
});
