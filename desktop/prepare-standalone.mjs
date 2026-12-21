/**
 * Next.js Standalone Desktop Bundle Stager (`desktop/prepare-standalone.mjs` — <= 110 lines)
 *
 * Builds Next.js in `output: 'standalone'` mode and assembles `.desktop-stage/` containing ONLY
 * the traced runtime server (`server.js`), `.next/static`, `public/`, `data/`, and `desktop/`,
 * eliminating 30,000+ devDependency files so old Cashier PCs boot & install dramatically faster.
 */

import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const STAGE_DIR = path.join(ROOT, '.desktop-stage');
const STANDALONE_DIR = path.join(ROOT, '.next', 'standalone');
const STATIC_DIR = path.join(ROOT, '.next', 'static');

function copyDirIfExists(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(src, dest, { recursive: true, force: true });
}

function stripSourceMaps(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) stripSourceMaps(full);
    else if (entry.name.endsWith('.map') || entry.name.endsWith('.d.ts')) {
      try { fs.unlinkSync(full); } catch {}
    }
  }
}

function main() {
  if (process.argv.includes('--build')) {
    console.log('[prepare-standalone] Building Next.js with HAFSA_DESKTOP_STANDALONE=1...');
    execSync('npx next build', {
      cwd: ROOT,
      stdio: 'inherit',
      env: {
        ...process.env,
        HAFSA_DESKTOP_STANDALONE: '1',
        NEXT_TELEMETRY_DISABLED: '1',
      },
    });
  }

  if (!fs.existsSync(path.join(STANDALONE_DIR, 'server.js'))) {
    throw new Error('Missing .next/standalone/server.js — ensure HAFSA_DESKTOP_STANDALONE=1 next build succeeded.');
  }

  fs.rmSync(STAGE_DIR, { recursive: true, force: true });
  fs.mkdirSync(STAGE_DIR, { recursive: true });

  copyDirIfExists(STANDALONE_DIR, STAGE_DIR);
  // Ensure complete Next.js runtime dist files on Windows non-ASCII workspace paths (where @vercel/nft omits internal Next modules)
  copyDirIfExists(
    path.join(ROOT, 'node_modules', 'next', 'dist'),
    path.join(STAGE_DIR, 'node_modules', 'next', 'dist')
  );
  stripSourceMaps(path.join(STAGE_DIR, 'node_modules'));
  copyDirIfExists(STATIC_DIR, path.join(STAGE_DIR, '.next', 'static'));
  copyDirIfExists(path.join(ROOT, 'public'), path.join(STAGE_DIR, 'public'));
  copyDirIfExists(path.join(ROOT, 'data'), path.join(STAGE_DIR, 'data'));
  copyDirIfExists(path.join(ROOT, 'desktop'), path.join(STAGE_DIR, 'desktop'));

  // Remove any leftover local sqlite test files from staged data folder while keeping seed store-db.json
  const stagedDataDir = path.join(STAGE_DIR, 'data');
  if (fs.existsSync(stagedDataDir)) {
    for (const f of fs.readdirSync(stagedDataDir)) {
      if (f !== 'store-db.json') {
        fs.rmSync(path.join(stagedDataDir, f), { recursive: true, force: true });
      }
    }
  }

  const markerDir = path.join(STAGE_DIR, 'node_modules', 'hafsa-runtime-marker');
  fs.mkdirSync(markerDir, { recursive: true });
  fs.writeFileSync(
    path.join(markerDir, 'package.json'),
    JSON.stringify({ name: 'hafsa-runtime-marker', version: '1.0.0', main: 'index.js' }),
    'utf8'
  );
  fs.writeFileSync(path.join(markerDir, 'index.js'), 'module.exports = true;\n', 'utf8');

  // Remove unnecessary 130MB @next/swc compiler binary if traced into standalone node_modules (not needed at runtime!)
  const swcDir = path.join(STAGE_DIR, 'node_modules', '@next');
  if (fs.existsSync(swcDir)) {
    for (const entry of fs.readdirSync(swcDir)) {
      if (entry.startsWith('swc-')) {
        fs.rmSync(path.join(swcDir, entry), { recursive: true, force: true });
      }
    }
  }

  const rootPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const stagedPkg = {
    name: rootPkg.name,
    version: rootPkg.version,
    description: 'Hafsa Roastery & Nuts — Standalone Local POS & ERP Desktop System',
    author: 'Hafsa Roastery',
    private: true,
    main: 'desktop/main.js',
    dependencies: {
      'hafsa-runtime-marker': '1.0.0',
    },
  };
  fs.writeFileSync(path.join(STAGE_DIR, 'package.json'), JSON.stringify(stagedPkg, null, 2), 'utf8');

  console.log(`[prepare-standalone] Staged minimal standalone runtime v${rootPkg.version} into .desktop-stage/`);
}

main();
