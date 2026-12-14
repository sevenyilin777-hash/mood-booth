// No bundling: preserve module URLs, canvas behavior and MediaPipe's WASM loader.
import { cp, mkdir, rm, copyFile, readdir, lstat, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const out = path.join(root, 'dist');
const entries = ['booth.html', 'booth.css', 'styles.css', 'src', 'assets', 'models', 'vendor/mediapipe', 'vendor/qrcode'];

async function checkTree(target) {
  const stat = await lstat(target);
  if (stat.isSymbolicLink()) throw new Error(`Refusing to publish symlink: ${target}`);
  if (stat.isDirectory()) {
    for (const name of await readdir(target)) await checkTree(path.join(target, name));
  } else if (/^(\.env(?:\..*)?|.*\.(?:pem|key|p12|pfx))$/i.test(path.basename(target))) {
    throw new Error(`Refusing to publish credential file: ${target}`);
  }
}

for (const entry of entries) await checkTree(path.join(root, entry));
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
for (const entry of entries) {
  await cp(path.join(root, entry), path.join(out, entry), {
    recursive: true,
    filter: source => !path.basename(source).startsWith('.'),
  });
}
// Public root opens the existing four-stage booth. Local index.html stays intact.
await copyFile(path.join(root, 'booth.html'), path.join(out, 'index.html'));
await copyFile(path.join(root, 'index.html'), path.join(out, 'prototype.html'));
// Keep Netlify manual uploads equivalent to builds using netlify.toml.
await writeFile(path.join(out, '_headers'), '/*\n  Permissions-Policy: camera=(self), microphone=()\n/vendor/mediapipe/wasm/*.wasm\n  Content-Type: application/wasm\n');
console.log('Built dist/: booth at / and /booth.html; original prototype at /prototype.html');
