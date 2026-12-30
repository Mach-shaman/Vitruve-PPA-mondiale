#!/usr/bin/env node
/**
 * Builds the Cloudflare Build Output Specification (.cloudflare/output/v0/)
 * for the standalone `vitruve-feedback` Worker (Resend email relay).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SRC_JS = path.join(ROOT, 'worker', 'feedback.mjs');
const OUT = path.join(ROOT, '.cloudflare', 'output', 'v0');
const DEF = path.join(OUT, 'workers', 'default');
const BUNDLE_OUT = path.join(DEF, 'bundle');

const WORKER_NAME = process.env.CF_FEEDBACK_WORKER_NAME || 'vitruve-feedback';

if (!fs.existsSync(SRC_JS)) {
  console.error('worker/feedback.mjs introuvable.');
  process.exit(1);
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(BUNDLE_OUT, { recursive: true });
fs.copyFileSync(SRC_JS, path.join(BUNDLE_OUT, 'index.mjs'));

fs.writeFileSync(
  path.join(OUT, 'config.json'),
  JSON.stringify({ buildContext: { isPreview: false } }, null, 2),
  'utf8',
);

fs.writeFileSync(
  path.join(DEF, 'worker.config.json'),
  JSON.stringify(
    {
      name: WORKER_NAME,
      compatibilityDate: '2026-12-30',
      observability: {
        enabled: true,
        logs: { enabled: true },
        traces: { enabled: true, headSamplingRate: 0.1 },
      },
      manifest: {
        type: 'complete',
        mainModule: 'index.mjs',
        modules: {
          'index.mjs': { type: 'esm' },
        },
      },
    },
    null,
    2,
  ),
  'utf8',
);

console.log(`Cloudflare feedback Worker prebuilt ready for "${WORKER_NAME}" at ${OUT}`);
