/**
 * Canonical Desktop Release Cleanup & SHA-256 Signer (`desktop/finalize-release.mjs`)
 *
 * Permanent Stage 5 Governance (`ARCHITECTURE_PLAN.md` Stage 5):
 * - Removes old versions, intermediate build artifacts (`win-unpacked`, `.blockmap`, debug YAML),
 *   and duplicate portable executables from `dist-desktop/`.
 * - Guarantees ONE single canonical NSIS installer (`Hafsa Roastery POS Setup <version>.exe`)
 *   and writes a verified `SHA256SUMS-v<version>.txt` checksum file.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT, 'dist-desktop');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const VERSION = String(PKG.version || '1.2.0').trim();
const EXPECTED_INSTALLER = `Hafsa Roastery POS Setup ${VERSION}.exe`;
const EXPECTED_CHECKSUM_FILE = `SHA256SUMS-v${VERSION}.txt`;

function computeFileSha256(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

async function main() {
  if (!fs.existsSync(DIST_DIR)) {
    console.error(`[finalize-release] dist-desktop directory does not exist: ${DIST_DIR}`);
    process.exit(1);
  }

  const installerPath = path.join(DIST_DIR, EXPECTED_INSTALLER);
  if (!fs.existsSync(installerPath)) {
    console.error(`[finalize-release] Expected installer not found: ${EXPECTED_INSTALLER}`);
    process.exit(1);
  }

  const sha256 = await computeFileSha256(installerPath);
  const checksumPath = path.join(DIST_DIR, EXPECTED_CHECKSUM_FILE);
  fs.writeFileSync(checksumPath, `${sha256}  ${EXPECTED_INSTALLER}\n`, 'utf8');

  const keepNames = new Set([EXPECTED_INSTALLER, EXPECTED_CHECKSUM_FILE, 'latest.yml']);
  const entries = fs.readdirSync(DIST_DIR, { withFileTypes: true });
  let removedCount = 0;

  for (const entry of entries) {
    if (keepNames.has(entry.name)) continue;
    const target = path.join(DIST_DIR, entry.name);
    fs.rmSync(target, { recursive: true, force: true });
    removedCount++;
  }

  const stat = fs.statSync(installerPath);
  const sizeMb = (stat.size / (1024 * 1024)).toFixed(2);
  const verifiedHash = await computeFileSha256(installerPath);
  if (verifiedHash !== sha256) {
    throw new Error('SHA-256 verification mismatch after writing checksum file');
  }

  console.log(`[finalize-release] Cleaned ${removedCount} obsolete artifact(s) from dist-desktop/`);
  console.log(`[finalize-release] Canonical Installer : ${EXPECTED_INSTALLER} (${sizeMb} MB)`);
  console.log(`[finalize-release] SHA-256 Verified    : ${sha256}`);
  console.log(`[finalize-release] Checksum Manifest   : ${EXPECTED_CHECKSUM_FILE}`);
}

main().catch((err) => {
  console.error('[finalize-release] Fatal error:', err?.message || err);
  process.exit(1);
});
