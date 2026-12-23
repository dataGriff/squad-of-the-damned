// Sets the app version in package.json and src-tauri/tauri.conf.json (#83), from a release tag.
import { readFileSync, writeFileSync } from 'node:fs';
const v = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(v ?? '')) throw new Error(`not a semver version: ${v}`);
for (const f of ['package.json', 'src-tauri/tauri.conf.json']) {
  const j = JSON.parse(readFileSync(f, 'utf8'));
  j.version = v;
  writeFileSync(f, JSON.stringify(j, null, 2) + '\n');
}
console.log(`version ${v}`);
