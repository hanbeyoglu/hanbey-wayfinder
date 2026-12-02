import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const tempDir = mkdtempSync(join(tmpdir(), 'wayfinder-pack-check-'));
let pack;
try {
  pack = JSON.parse(execFileSync('npm', [
    'pack', '--dry-run', '--json', '--cache', join(tempDir, 'cache'), '--logs-dir', join(tempDir, 'logs')
  ], { encoding: 'utf8' }))[0];
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}
const packedFiles = new Set(pack.files.map(({ path }) => path));

if (pack.name !== packageJson.name || pack.version !== packageJson.version) {
  throw new Error(`Packed identity mismatch: ${pack.name}@${pack.version}`);
}

const exportTargets = [];
function collectTargets(value) {
  if (typeof value === 'string' && value.startsWith('./')) exportTargets.push(value.slice(2));
  else if (value && typeof value === 'object') Object.values(value).forEach(collectTargets);
}
collectTargets(packageJson.exports);

const missing = [...new Set(exportTargets)].filter((target) => !packedFiles.has(target));
if (missing.length > 0) {
  throw new Error(`Package exports point to files missing from npm pack: ${missing.join(', ')}`);
}

const forbidden = [...packedFiles].filter((path) =>
  /(^|\/)(?:\.env(?:\.[^/]*)?|\.git|\.npm|\.cache|node_modules)(?:\/|$)/i.test(path)
);
if (forbidden.length > 0) {
  throw new Error(`Unexpected private/cache files in package: ${forbidden.join(', ')}`);
}

console.log(`Verified ${pack.name}@${pack.version}: ${pack.entryCount} files; all ${new Set(exportTargets).size} export targets are present.`);
