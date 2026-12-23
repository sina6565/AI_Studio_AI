/**
 * OpenAI, Stability AI and Replicate are PAID APIs. They must stay off unless the
 * owner sets <NAME>_ENABLED=true explicitly — a key alone must never turn one on.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const PAID = [
  { flag: 'OPENAI_ENABLED', key: 'OPENAI_API_KEY', name: 'openai' },
  { flag: 'STABILITY_ENABLED', key: 'STABILITY_API_KEY', name: 'stability' },
  { flag: 'REPLICATE_ENABLED', key: 'REPLICATE_API_TOKEN', name: 'replicate' },
] as const;

describe('paid providers (OpenAI, Stability, Replicate) are off by default', () => {
  const saved: Record<string, string | undefined> = {};
  beforeAll(() => {
    for (const p of PAID) { saved[p.flag] = process.env[p.flag]; saved[p.key] = process.env[p.key]; }
  });
  afterAll(() => {
    for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  });

  it('config reports every paid provider disabled when its flag is unset, even with a key present', () => {
    for (const p of PAID) { delete process.env[p.flag]; process.env[p.key] = 'present-but-not-enabled'; }
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const config = require('../src/config').default;
      expect(config.providers.openai?.enabled).toBe(false);
      expect(config.providers.stability?.enabled).toBe(false);
      expect(config.providers.replicate?.enabled).toBe(false);
    });
  });

  it('the registry only constructs a paid adapter behind its explicit =="true" flag', () => {
    const src = readFileSync(join(__dirname, '../src/providers/registry.ts'), 'utf8');
    for (const p of PAID) {
      const ctor = src.indexOf(`this.providers.set('${p.name}'`);
      expect(ctor).toBeGreaterThan(-1);
      const gate = src.lastIndexOf(`if (process.env.${p.flag} === 'true')`, ctor);
      expect(gate).toBeGreaterThan(-1);
      // the gate is the nearest `if` above the registration (nothing else can switch it on)
      expect(src.slice(gate + 1, ctor)).not.toMatch(/\bif \(/);
    }
  });

  it('.env.example ships every paid provider disabled', () => {
    const env = readFileSync(join(__dirname, '../.env.example'), 'utf8');
    for (const p of PAID) expect(env).toMatch(new RegExp(`^${p.flag}=false$`, 'm'));
  });
});
