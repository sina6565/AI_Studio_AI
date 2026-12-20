/**
 * Release gate item 7 (secrets review): no credential material may be
 * committed. Scans every tracked text file for well-known secret shapes and
 * ensures only example files are tracked for dotenv-style configuration.
 */
import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const repoRoot = path.resolve(__dirname, '..', '..');

const trackedFiles = (): string[] =>
  execFileSync('git', ['ls-files', '-z'], { cwd: repoRoot, maxBuffer: 64 * 1024 * 1024 })
    .toString('utf8')
    .split('\0')
    .filter(Boolean);

const SECRET_PATTERNS: Array<[string, RegExp]> = [
  ['AWS access key id', /\bAKIA[0-9A-Z]{16}\b/],
  ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{30,}\b/],
  ['OpenAI-style key', /\bsk-[A-Za-z0-9]{32,}\b/],
  ['Slack token', /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/],
  ['Private key block', /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/],
];

const TEXT_EXT = /\.(ts|tsx|js|jsx|json|md|yml|yaml|txt|py|gd|toml|html|css|sh|cfg|ini|example)$/i;

describe('no committed secrets', () => {
  const files = trackedFiles();

  it('tracks no real dotenv files (only example/sample/template)', () => {
    const offenders = files.filter((f) => {
      const base = path.basename(f);
      return /^\.env(\..+)?$/.test(base) && !/\.(example|sample|template)$/.test(base);
    });
    expect(offenders).toEqual([]);
  });

  it('contains no well-known credential patterns in tracked text files', () => {
    const hits: string[] = [];
    for (const rel of files) {
      if (!TEXT_EXT.test(rel) || /(^|\/)package-lock\.json$/.test(rel)) continue;
      const abs = path.join(repoRoot, rel);
      let stat: fs.Stats;
      try {
        stat = fs.statSync(abs);
      } catch {
        continue;
      }
      if (!stat.isFile() || stat.size > 2 * 1024 * 1024) continue;
      const text = fs.readFileSync(abs, 'utf8');
      for (const [label, re] of SECRET_PATTERNS) {
        if (re.test(text)) hits.push(`${rel}: ${label}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it('example config files hold no filled-in secret values', () => {
    const examples = files.filter((f) => /\.env\.example$/.test(f));
    expect(examples.length).toBeGreaterThan(0);
    const placeholder =
      /^(|your[-_].*|replace.*|change.*|example.*|xxx+|<.*>|\$\{.*\}|dev-secret-key|test.*|local.*|none|false|true|\d+)$/i;
    for (const rel of examples) {
      const lines = fs.readFileSync(path.join(repoRoot, rel), 'utf8').split(/\r?\n/);
      for (const line of lines) {
        const m = /^\s*([A-Z0-9_]*(?:SECRET|PASSWORD|TOKEN|API_KEY|PRIVATE_KEY)[A-Z0-9_]*)\s*=\s*(.+?)\s*$/.exec(line);
        if (!m) continue;
        const value = m[2].replace(/^["']|["']$/g, '');
        expect({ rel, key: m[1], ok: placeholder.test(value) }).toEqual({ rel, key: m[1], ok: true });
      }
    }
  });
});
