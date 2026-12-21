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

function computeFileHashes(filePath) {
  return new Promise((resolve, reject) => {
    const hash256 = crypto.createHash('sha256');
    const hash512 = crypto.createHash('sha512');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => {
      hash256.update(chunk);
      hash512.update(chunk);
    });
    stream.on('end', () =>
      resolve({
        sha256: hash256.digest('hex'),
        sha512Base64: hash512.digest('base64'),
      })
    );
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

  const fd = fs.openSync(installerPath, 'r');
  const headerBuf = Buffer.alloc(2);
  fs.readSync(fd, headerBuf, 0, 2, 0);
  fs.closeSync(fd);
  if (headerBuf[0] !== 0x4d || headerBuf[1] !== 0x5a) {
    throw new Error(`Invalid Windows PE executable header on ${EXPECTED_INSTALLER}`);
  }

  const stat = fs.statSync(installerPath);
  if (stat.size < 50 * 1024 * 1024) {
    throw new Error(`Installer size unexpectedly small (${stat.size} bytes)`);
  }

  const { sha256, sha512Base64 } = await computeFileHashes(installerPath);
  const checksumPath = path.join(DIST_DIR, EXPECTED_CHECKSUM_FILE);
  fs.writeFileSync(checksumPath, `${sha256}  ${EXPECTED_INSTALLER}\n`, 'utf8');

  const hyphenUrl = EXPECTED_INSTALLER.replace(/\s+/g, '-');
  const latestYmlContent = [
    `version: ${VERSION}`,
    'files:',
    `  - url: ${hyphenUrl}`,
    `    sha512: ${sha512Base64}`,
    `    size: ${stat.size}`,
    `path: ${hyphenUrl}`,
    `sha512: ${sha512Base64}`,
    `releaseDate: '${new Date().toISOString()}'`,
    '',
  ].join('\n');
  fs.writeFileSync(path.join(DIST_DIR, 'latest.yml'), latestYmlContent, 'utf8');

  const keepNames = new Set([EXPECTED_INSTALLER, EXPECTED_CHECKSUM_FILE, 'latest.yml']);
  const entries = fs.readdirSync(DIST_DIR, { withFileTypes: true });
  let removedCount = 0;

  for (const entry of entries) {
    if (
      keepNames.has(entry.name) ||
      entry.name.endsWith('-offline.bat') ||
      entry.name.endsWith('-offline.js')
    ) continue;
    const target = path.join(DIST_DIR, entry.name);
    try {
      fs.rmSync(target, { recursive: true, force: true, maxRetries: 5, retryDelay: 400 });
      removedCount++;
    } catch (rmErr) {
      console.warn(`[finalize-release] Warning: could not immediately remove locked temp file ${entry.name}: ${rmErr?.code || rmErr}`);
    }
  }

  const sizeMb = (stat.size / (1024 * 1024)).toFixed(2);
  const { sha256: verifiedHash } = await computeFileHashes(installerPath);
  if (verifiedHash !== sha256) {
    throw new Error('SHA-256 verification mismatch after writing checksum file');
  }

  const stagedDir = path.join(ROOT, '.desktop-stage');
  if (fs.existsSync(stagedDir)) {
    try {
      fs.rmSync(stagedDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 300 });
    } catch {}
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
