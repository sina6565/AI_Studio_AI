/**
 * Release-gate evidence: no real credentials ship in committed configuration.
 * Static audit of the .env examples and the Render blueprint, plus a check that
 * the shipped placeholder JWT secret is rejected by the production config.
 */
import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.resolve(__dirname, '..', '..');
const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const ENV_EXAMPLES = ['.env.example', 'backend/.env.example', 'frontend/.env.example', 'mobile/.env.example'];
const SECRET_NAME = /(SECRET|TOKEN|PASSWORD|API_KEY|ACCESS_KEY|PRIVATE_KEY)/i;
// Vendor-shaped credentials that must never be committed.
const SECRET_SHAPES: RegExp[] = [
  /sk-[A-Za-z0-9]{20,}/,
  /AIza[0-9A-Za-z_-]{30,}/,
  /ghp_[A-Za-z0-9]{30,}/,
  /xox[abp]-[A-Za-z0-9-]{10,}/,
  /AKIA[0-9A-Z]{16}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /mongodb(\+srv)?:\/\/[^\s:@/]+:[^\s@/]+@/,
];

describe('release configuration audit', () => {
  it.each(ENV_EXAMPLES)('%s holds no credential values', (file) => {
    const lines = read(file).split(/\r?\n/);
    const offenders: string[] = [];
    for (const raw of lines) {
      const line = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq < 0) continue;
      const name = line.slice(0, eq).trim();
      const value = line.slice(eq + 1).trim();
      if (SECRET_NAME.test(name) && value !== '' && !/^\d+$/.test(value) && !/^(replace|change|your|example|placeholder)/i.test(value)) {
        offenders.push(`${file}: ${name} has a non-empty value`);
      }
      if (SECRET_SHAPES.some((re) => re.test(value))) offenders.push(`${file}: ${name} looks like a real credential`);
    }
    expect(offenders).toEqual([]);
  });

  it('render.yaml keeps secrets out of the blueprint', () => {
    const text = read('render.yaml');
    expect(SECRET_SHAPES.some((re) => re.test(text))).toBe(false);
    const blocks = text.split(/\n\s*- key: /).slice(1);
    const bad = blocks
      .map((b) => ({ name: b.split(/\s/)[0], body: b }))
      .filter(
        ({ name, body }) =>
          SECRET_NAME.test(name) &&
          /\n\s*value:/.test(body) &&
          !/generateValue|sync: false/.test(body) &&
          !/"(true|false)"/.test(body) &&
          !/value:\s*"?\d+"?\s*$/m.test(body.split('\n').slice(0, 3).join('\n')),
      )
      .map(({ name }) => name);
    expect(bad).toEqual([]);
    expect(text).toMatch(/key: JWT_SECRET\s*\n\s*generateValue: true/);
  });

  it('render.yaml never enables paid providers', () => {
    const text = read('render.yaml');
    expect(text).toMatch(/key: MINIMAX_ALLOW_PAID\s*\n\s*value: "false"/);
    expect(text).toMatch(/key: QWEN_FREE_QUOTA_ONLY_CONFIRMED\s*\n\s*value: "false"/);
  });

  it('the shipped placeholder JWT secret is refused in production', () => {
    const original = { ...process.env };
    try {
      const example = read('backend/.env.example');
      const m = example.match(/^JWT_SECRET=(.*)$/m);
      expect(m).not.toBeNull();
      process.env.NODE_ENV = 'production';
      process.env.JWT_SECRET = (m as RegExpMatchArray)[1].trim() || 'replace-with-unique-local-development-secret';
      process.env.REDIS_URL = 'redis://localhost:6379';
      process.env.MONGODB_URI = 'mongodb://localhost:27017/audit';
      process.env.STORAGE_TYPE = 'local';
      process.env.CORS_ORIGIN = 'https://studio.example.com';
      jest.resetModules();
      expect(() => require('../src/config')).toThrow(/JWT_SECRET/);
    } finally {
      process.env = original;
      jest.resetModules();
    }
  });
});
