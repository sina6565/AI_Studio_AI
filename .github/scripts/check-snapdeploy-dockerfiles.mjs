#!/usr/bin/env node
// SnapDeploy Small containers reject a Dockerfile over 3,000 bytes or with
// more than 2 build stages. Fails CI if either SnapDeploy Dockerfile (repo-root
// Dockerfile = api, deploy/snapdeploy/engine.Dockerfile = engine) breaks
// a limit (bytes counted like `wc -c`, comments included).
import fs from 'node:fs';

const MAX_BYTES = 3000;
const MAX_STAGES = 2;
const files = ['Dockerfile', 'deploy/snapdeploy/engine.Dockerfile'];
let failed = false;
for (const file of files) {
  if (!fs.existsSync(file)) { console.error(`FAIL ${file}: missing`); failed = true; continue; }
  const buf = fs.readFileSync(file);
  const stages = buf.toString('utf8').split('\n').filter((l) => /^\s*FROM\s/i.test(l)).length;
  const ok = buf.length <= MAX_BYTES && stages >= 1 && stages <= MAX_STAGES;
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${file}: ${buf.length} bytes (max ${MAX_BYTES}), ${stages} stage(s) (max ${MAX_STAGES})`);
  if (!ok) failed = true;
}
process.exit(failed ? 1 : 0);
