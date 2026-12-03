/**
 * Unified Official Test Suite Runner (`tests/run-all.mjs`)
 * Wired to `npm test` per `AGENTS.md` §4 & `ARCHITECTURE_PLAN.md` Stage 3.
 *
 * Executes all 4 canonical suites sequentially in isolated temp environments:
 *   1. tests/01-domain-invariants.mjs
 *   2. tests/02-auth-rbac.mjs
 *   3. tests/03-unified-engine-e2e.mjs
 *   4. tests/04-smoke-routes.mjs
 */

import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SUITES = [
  '01-domain-invariants.mjs',
  '02-auth-rbac.mjs',
  '03-unified-engine-e2e.mjs',
  '04-smoke-routes.mjs',
];

const startedAt = performance.now();
let failedSuites = 0;

console.log('\n╔══════════════════════════════════════════════════════════════════╗');
console.log('║   Hafsa Roastery ERP — Official 4-Suite Verification Runner     ║');
console.log('╚══════════════════════════════════════════════════════════════════╝');

for (const suiteFile of SUITES) {
  const fullPath = path.join(__dirname, suiteFile);
  const res = spawnSync(process.execPath, [fullPath], {
    stdio: 'inherit',
    env: process.env,
  });
  if (res.status !== 0) {
    failedSuites++;
    console.error(`\n\x1b[31m✗ Suite failed: ${suiteFile} (exit code ${res.status ?? 1})\x1b[0m`);
  }
}

const elapsedSec = ((performance.now() - startedAt) / 1000).toFixed(2);
console.log('\n════════════════════════════════════════════════════════════════════');
if (failedSuites === 0) {
  console.log(`\x1b[32m✓ ALL ${SUITES.length} OFFICIAL SUITES PASSED in ${elapsedSec}s\x1b[0m`);
  console.log('════════════════════════════════════════════════════════════════════\n');
  process.exit(0);
} else {
  console.error(`\x1b[31m✗ ${failedSuites} of ${SUITES.length} OFFICIAL SUITES FAILED (${elapsedSec}s)\x1b[0m`);
  console.log('════════════════════════════════════════════════════════════════════\n');
  process.exit(1);
}
