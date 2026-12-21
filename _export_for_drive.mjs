import fs from 'node:fs';
import path from 'node:path';

const OUT = '_hkh_drive_readable';
const INCLUDE_DIRS = ['src', 'docs', 'tests'];
const INCLUDE_ROOT = [
  'AGENTS.md', '.dependency-cruiser.cjs', 'firestore.rules',
  'firebase.json', 'package.json', 'eslint.config.js', 'knip.json'
];
const TEXT_EXT = new Set([
  '.ts', '.vue', '.js', '.mjs', '.cjs', '.json', '.jsonl', '.md', '.rules', '.css', '.html'
]);

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const tree = [];

function copyAsTxt(relPath, maxBytes = Infinity) {
  if (!fs.existsSync(relPath)) return;
  const stat = fs.statSync(relPath);
  tree.push(`${relPath} (${stat.size} B)`);
  if (stat.size > maxBytes) return;
  const dest = path.join(OUT, relPath + '.txt');
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(relPath, dest);
}

function walk(dir, onlyExt = TEXT_EXT, maxBytes = Infinity) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = path.join(dir, entry.name).replace(/\\/g, '/');
    if (entry.isDirectory()) walk(rel, onlyExt, maxBytes);
    else if (onlyExt.has(path.extname(entry.name).toLowerCase())) copyAsTxt(rel, maxBytes);
  }
}

for (const f of INCLUDE_ROOT) copyAsTxt(f);
for (const d of INCLUDE_DIRS) walk(d);
// Lấy thêm các manifest JSON nhỏ (<250KB) trong public/assets để phục vụ Cụm 4 & Cụm 8
walk('public/assets', new Set(['.json']), 250 * 1024);

fs.writeFileSync(path.join(OUT, '_INDEX_TREE.txt'), tree.sort().join('\n'), 'utf8');
console.log(`Hoan tat! Da xuat ${tree.length} tep vao ./${OUT}`);
