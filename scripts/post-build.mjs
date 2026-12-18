import fs from 'node:fs';
import path from 'node:path';

function copyRecursiveSync(src, dest) {
  if (!fs.existsSync(src)) return;
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    if (!fs.existsSync(dest)) {
      fs.mkdirSync(dest, { recursive: true });
    }
    const entries = fs.readdirSync(src);
    for (const entry of entries) {
      copyRecursiveSync(path.join(src, entry), path.join(dest, entry));
    }
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

const srcAssets = path.resolve(import.meta.dirname, '../src/assets');
const distAssets = path.resolve(import.meta.dirname, '../dist/src/assets');

copyRecursiveSync(srcAssets, distAssets);
console.log('[FINDIT] Unbundled src assets successfully synced to dist/src/assets.');
